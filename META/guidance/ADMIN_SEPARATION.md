# Administrator separation

Status: inventory complete; development review handlers isolated; cross-service integration pending.

The [cross-repository decision](../../../meta-dxd/decisions/META-DXD-DEC-2026-0928-001_ADMIN_APPLICATION_BOUNDARY.md) assigns the gamer/GM experience and domain services to `dxd-chargen`, the platform administrator client and BFFE to `dxd-admin`, and coordination to `meta-dxd`.

## Capability inventory — 2026-09-28

| Current implementation | Actual scope | Destination and migration requirement |
| --- | --- | --- |
| `src/app/admin/characters/page.tsx`, `src/app/character-library-panel.tsx` | Legacy filesystem library; selection, tag edits, version loading, batch PDF export | Keep local library capabilities in chargen. A future site-wide character console belongs in admin and must use authorized domain operations, not these filesystem endpoints. |
| `src/app/admin/global-panel.tsx`, `src/lib/admin-settings.ts` | Browser-local seed/sequence and tag vocabulary; filesystem tag counts | Keep local preferences in chargen. These are not server-global settings and must not be copied as platform controls. |
| `src/app/admin/tests/page.tsx`, `src/app/tests.tsx` | Rules diagnostics and developer smoke tools | Keep with chargen's implementation and developer tooling. Expose only a deliberately bounded health summary to an operational console if needed. |
| `src/app/admin/info/page.tsx`, `src/app/info.tsx` | Application reference/catalogue information | Keep with chargen; it does not require platform authority merely because its route contains `admin`. |
| `src/app/(workspace)/account-campaigns-panel.tsx` | Campaign membership/invitations plus privileged campaign creation | Keep player/GM campaign workflows in chargen. Extract site-administrator-only creation controls after an equivalent admin workflow exists. Preserve domain authorization. |
| `src/app/account/panel.tsx` | Account self-service, recovery, MFA | Keep gamer self-service in chargen. Administrative access to another account is a separate operation. |
| `src/server/auth/local-harness.ts`: security-operation list/review handlers | Site Administrator reconciliation and review; development-only HTTP access | First candidate for admin integration: bounded read-only review list, then audited disposition writes after the administrative session/MFA boundary is implemented. |
| `src/server/auth/character-service.ts`: `archive` / `restore` | Internal recoverable-deletion operations using current character edit policy | Remain in the domain service. No public recovery routes exist. Define an explicit platform-recovery policy before adding an administrative UI. |
| `scripts/bootstrap-site-admin.mjs`, maintenance/mail/migration scripts | Local operator/bootstrap tooling | Keep alongside the service they operate. Do not turn shell commands or database credentials into browser capabilities. |

`src/app/admin/layout.tsx` currently wraps a client navigation shell; it is not a server-side Site Administrator gate. `adminMode` is a presentation flag, not authorization. The legacy character APIs are development-only and disabled in accounts/production mode. The account harness is also development-only. These are local tools, not a deployable platform administrator console.

## Service boundary

Character, campaign, account-policy, audit, and persistence implementations remain here. Their migrations have one owner. The admin BFFE must call an explicitly versioned service API and must not import this repository through sibling filesystem paths, open its SQLite database, proxy arbitrary URLs, or accept a browser-supplied actor as trusted identity.

Existing `/api/auth/admin/security-operations` routes are inventory evidence, not a production integration contract. Separate administrative sessions, trusted actor propagation, request scope, MFA, network restrictions, and negative authorization tests are release gates. The [admin delivery plan](../../../dxd-admin/PLAN.md) owns the consumer implementation sequence.

## Execution

- DONE: classify existing Admin capabilities and identify the first integration candidate.
- DONE: repair the unpublished duplicate recovery migration. Keep the hand-authored `0014` SQL with audit/immutability triggers; align the generated schema snapshot as `0014_snapshot.json`; remove duplicate `0015` SQL and journal entry. No existing user database is migrated by this repair.
- DONE: isolate privileged HTTP handlers in `src/server/auth/admin-review-handler.ts`, sharing bounded JSON parsing through `read-bounded-json.ts`. The development harness still resolves validated sessions and wraps requests in the journal. Unknown admin routes/methods return uncached 404 responses rather than falling through to the authentication library.
- DONE: enforce fresh active/verified Site Administrator authorization in the journal's review mutation itself, in addition to the HTTP adapter. Tests cover forged actor headers, GM-only access, revoked sessions, and direct disabled/unverified staff mutation attempts.
- TODO: define and test the admin-specific session and actor-propagation contract before enabling cross-service requests.

The [proposed authentication contract](../../../meta-dxd/decisions/META-DXD-DEC-2026-0928-002_ADMIN_AUTHENTICATION_CONTRACT.md) defines session isolation, service identity, revocation, a read-only v1 endpoint, and failure semantics. Issuer/transport selection and integration tests remain open. The existing adapter preserves the legacy development API; no production admin endpoint or cross-origin access was added.
- TODO: deliver read-only security-operation review in `dxd-admin`, with permission denial, expired session, unavailable service, and empty-list states.
- TODO: enable reviewed mutations with fresh MFA, actor attribution, input bounds, retry semantics, and audit evidence.
- TODO: relocate navigation only after replacement flows pass regression checks; preserve local library utilities and player/GM flows.

Verification for the migration repair uses disposable databases: `npm run test:db` and `npm run test:accounts`. Backend test success does not enable or certify hosted account operation.

Verified 2026-09-28: both database/audit tests and all 25 account/security tests pass; `npm run typecheck` passes; `npm run test:db:bundle` confirms that the production Next bundle executes native SQLite migrations and the auth adapter. The local generator preview remains on port 3000. No existing account database was migrated or account service started.

After handler extraction, all 25 account/security tests pass with the added denial cases, standalone TypeScript checking passes, and the production application build passes. The browser UI and existing API paths are unchanged; unknown admin operations now fail closed in the dedicated adapter.
