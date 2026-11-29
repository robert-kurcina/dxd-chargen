import 'server-only';
import type { createSecurityJournal } from './security-journal';
import { securityOperation } from './operation-context';
import { readBoundedJson } from './read-bounded-json';

// Internal adapter for the existing development API, not a cross-service API.
// Call inside journal.run after resolving a validated server session. Never
// derive actor identity from request headers, query parameters, or JSON fields.
export function createAdminReviewHandler(journal: ReturnType<typeof createSecurityJournal>, trustedOrigin: string) {
  return async (request: Request): Promise<Response | null> => {
    const route = new URL(request.url).pathname;
    if (route !== '/api/auth/admin' && !route.startsWith('/api/auth/admin/')) return null;
    const adminActor = securityOperation.getStore()?.actorId ?? null;
    const reviewListPath = '/api/auth/admin/security-operations';
    const reviewMatch = route.match(/^\/api\/auth\/admin\/security-operations\/([0-9a-f-]{36})\/review$/i);
    if (request.method === 'GET' && route === reviewListPath) {
      if (!journal.isSiteAdministrator(adminActor)) return Response.json({ error: 'Forbidden.' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
      const rawLimit = new URL(request.url).searchParams.get('limit') ?? '100';
      if (!/^\d{1,3}$/.test(rawLimit) || Number(rawLimit) < 1 || Number(rawLimit) > 100) return Response.json({ error: 'Invalid limit.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
      return Response.json(journal.reviewCandidates({ limit: Number(rawLimit) }), { headers: { 'Cache-Control': 'no-store' } });
    }
    if (request.method === 'POST' && reviewMatch) {
      if (!journal.isSiteAdministrator(adminActor)) return Response.json({ error: 'Forbidden.' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
      if (request.headers.get('origin') !== trustedOrigin) return Response.json({ error: 'Untrusted origin.' }, { status: 403, headers: { 'Cache-Control': 'no-store' } });
      if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return Response.json({ error: 'JSON required.' }, { status: 415, headers: { 'Cache-Control': 'no-store' } });
      const parsed = await readBoundedJson(request, 1024);
      if (parsed.error) return parsed.error;
      if (!parsed.value || typeof parsed.value !== 'object' || Array.isArray(parsed.value)) return Response.json({ error: 'Invalid review disposition.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
      const body = parsed.value as Record<string, unknown>;
      const disposition = body.disposition;
      if (Object.keys(body).length !== 1 || typeof disposition !== 'string' || !['reviewed-no-automatic-retry', 'follow-up-required'].includes(disposition)) return Response.json({ error: 'Invalid review disposition.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
      try {
        const decision = journal.recordStaffReviewDecision(reviewMatch[1], disposition as 'reviewed-no-automatic-retry' | 'follow-up-required');
        return Response.json(decision, { headers: { 'Cache-Control': 'no-store' } });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Review could not be recorded.';
        return Response.json({ error: message }, { status: 409, headers: { 'Cache-Control': 'no-store' } });
      }
    }
    return Response.json({ error: 'Not found.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  };
}
