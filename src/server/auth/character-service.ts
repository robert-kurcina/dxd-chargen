import 'server-only';
import { randomUUID } from 'node:crypto';
import type { openDatabase } from '../db/connection';
import { migrateCharacterDraft } from '@/lib/character-draft';
import { normalizeCharacterDraftForStorage } from '@/lib/import-character-creator';
import { isAuthorized } from './access-policy';
import { resolveAuthorizationPrincipal } from './authorization-context';

type Connection = ReturnType<typeof openDatabase>;
type CharacterRow = { id: string; owner_id: string; campaign_id: string | null; is_private: number; is_locked: number; current_version: number; lifecycle: string | null; campaign_is_default?: number };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const response = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

function canonicalDraft(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid draft.');
  const parsed = value as Record<string, unknown>;
  if (!Number.isSafeInteger(parsed.schemaVersion) || Number(parsed.schemaVersion) < 1 || Number(parsed.schemaVersion) > 11) throw new Error('Invalid draft schema.');
  return normalizeCharacterDraftForStorage(migrateCharacterDraft(parsed));
}
function readDraft(raw: string) { return canonicalDraft(JSON.parse(raw)); }
function rawRecord(connection: Connection, id: string): CharacterRow | undefined {
  return connection.sqlite.prepare(`SELECT c.id, c.owner_id, c.campaign_id, c.is_private, c.is_locked, c.current_version, p.lifecycle, p.is_default AS campaign_is_default
    FROM characters c LEFT JOIN campaigns p ON p.id=c.campaign_id WHERE c.id=?`).get(id) as CharacterRow | undefined;
}
function record(connection: Connection, id: string): CharacterRow | undefined {
  const row = rawRecord(connection, id);
  if (!row || connection.sqlite.prepare("SELECT 1 FROM character_deletion_records WHERE character_id=? AND status='active'").get(id)) return undefined;
  return row;
}
function utcMonthsAfter(timestamp: number, months: number) {
  const date = new Date(timestamp);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const finalDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, finalDay));
  return date.getTime();
}
function canRead(connection: Connection, actorId: string, row: CharacterRow) {
  const principal = resolveAuthorizationPrincipal(connection, actorId);
  return principal && isAuthorized(principal, 'character.read', { campaignId: row.campaign_id, campaignIsDefault: row.campaign_is_default === 1, characterOwnerId: row.owner_id, private: row.is_private === 1 }) ? principal : null;
}
function canEdit(connection: Connection, actorId: string, row: CharacterRow) {
  const principal = resolveAuthorizationPrincipal(connection, actorId);
  return principal && isAuthorized(principal, 'character.edit', {
    campaignId: row.campaign_id, campaignIsDefault: row.campaign_is_default === 1, characterOwnerId: row.owner_id,
    ownerEditAllowed: row.is_locked !== 1 && (!row.campaign_id || row.lifecycle === 'preparing'),
  }) ? principal : null;
}
function insertVersion(connection: Connection, input: { id: string; version: number; draft: unknown; actorId: string; idempotencyKey: string; now: number }) {
  connection.sqlite.prepare(`INSERT INTO character_versions (id, character_id, version, draft_json, schema_version, edited_by, idempotency_key, created_at)
    VALUES (?, ?, ?, ?, 11, ?, ?, ?)`).run(randomUUID(), input.id, input.version, JSON.stringify(input.draft), input.actorId, input.idempotencyKey, input.now);
}

export function createCharacterService(connection: Connection, clock: () => number = Date.now) {
  const db = connection.sqlite;
  return {
    list(actorId: string | null, campaignId: string | null) {
      if (!actorId) return response({ error: 'Authentication required.' }, 401);
      const principal = resolveAuthorizationPrincipal(connection, actorId);
      if (!principal) return response({ error: 'Authentication required.' }, 401);
      if (campaignId) {
        const campaign = db.prepare('SELECT is_default AS isDefault FROM campaigns WHERE id=?').get(campaignId) as { isDefault: number } | undefined;
        if (!campaign || !isAuthorized(principal, 'campaign.read', { campaignId, campaignIsDefault: campaign.isDefault === 1 })) return response({ error: 'Forbidden.' }, 403);
      }
      const rows = db.prepare(`SELECT c.id, c.owner_id, c.campaign_id, c.is_private, c.is_locked, c.current_version, p.lifecycle, p.name AS campaign_name, p.is_default AS campaign_is_default,
        v.draft_json, v.created_at AS version_created_at FROM characters c
        LEFT JOIN campaigns p ON p.id=c.campaign_id
        JOIN character_versions v ON v.character_id=c.id AND v.version=c.current_version
        WHERE (? IS NULL OR c.campaign_id=?) AND NOT EXISTS (SELECT 1 FROM character_deletion_records d WHERE d.character_id=c.id AND d.status='active') ORDER BY c.updated_at DESC, c.id`).all(campaignId, campaignId) as Array<CharacterRow & { draft_json: string; version_created_at: number; campaign_name: string | null }>;
      const items = rows.filter(row => canRead(connection, actorId, row)).map(row => {
        let name = '';
        let libraryTags: string[] = [];
        try { const draft = JSON.parse(row.draft_json); name = typeof draft.utilities?.name === 'string' && draft.utilities.name ? draft.utilities.name : typeof draft.background?.properName === 'string' ? draft.background.properName : ''; libraryTags = Array.isArray(draft.utilities?.libraryTags) ? draft.utilities.libraryTags.filter((tag: unknown): tag is string => typeof tag === 'string') : []; } catch { /* stored integrity is checked on detail reads */ }
        return { id: row.id, campaignId: row.campaign_id, campaignName: row.campaign_name, private: row.is_private === 1, canEdit: Boolean(canEdit(connection, actorId, row)), version: row.current_version, updatedAt: row.version_created_at, name, libraryTags };
      });
      return response({ characters: items });
    },
    create(actorId: string | null, body: any) {
      if (!actorId) return response({ error: 'Authentication required.' }, 401);
      if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => !['draft', 'campaignId', 'private', 'idempotencyKey'].includes(key)) || !uuid.test(body.idempotencyKey ?? '') || typeof body.private !== 'boolean' || !body.draft || typeof body.draft !== 'object') return response({ error: 'Invalid character request.' }, 400);
      const campaignId = body.campaignId ?? null;
      if (campaignId !== null && (typeof campaignId !== 'string' || !uuid.test(campaignId))) return response({ error: 'Invalid campaign.' }, 400);
      const principal = resolveAuthorizationPrincipal(connection, actorId);
      if (!principal) return response({ error: 'Authentication required.' }, 401);
      const campaign = campaignId ? db.prepare('SELECT lifecycle, is_default AS isDefault FROM campaigns WHERE id=?').get(campaignId) as { lifecycle: string; isDefault: number } | undefined : undefined;
      if (campaignId && (!campaign || campaign.lifecycle === 'archived')) return response({ error: 'Campaign unavailable.' }, 404);
      if (!isAuthorized(principal, 'character.create', { campaignId, campaignIsDefault: campaign?.isDefault === 1 })) return response({ error: 'Forbidden.' }, 403);
      if (campaignId && campaign) {
        const membership = principal.memberships.find(item => item.campaignId === campaignId && item.state === 'active');
        if (campaign.lifecycle === 'active' && !campaign.isDefault && !principal.siteAdministrator && membership?.role !== 'gm' && membership?.role !== 'campaign-administrator') {
          return response({ error: 'Player characters must be reviewed before entering an active campaign.' }, 403);
        }
      }
      let draft;
      try { draft = canonicalDraft(body.draft); }
      catch { return response({ error: 'Invalid character draft.' }, 400); }
      const now = Date.now();
      const id = randomUUID();
      draft.characterId = id; draft.campaignId = campaignId; draft.updatedAt = new Date(now).toISOString();
      try {
        const create = db.transaction(() => {
          const existing = db.prepare('SELECT id, current_version FROM characters WHERE owner_id=? AND create_idempotency_key=?').get(actorId, body.idempotencyKey) as { id: string; current_version: number } | undefined;
          if (existing) return { id: existing.id, version: existing.current_version, replayed: true };
          db.prepare(`INSERT INTO characters (id, owner_id, campaign_id, is_private, current_version, create_idempotency_key, created_at, updated_at)
            VALUES (?, ?, ?, ?, 1, ?, ?, ?)`).run(id, actorId, campaignId, body.private ? 1 : 0, body.idempotencyKey, now, now);
          insertVersion(connection, { id, version: 1, draft, actorId, idempotencyKey: body.idempotencyKey, now });
          return { id, version: 1, replayed: false };
        }).immediate();
        return response(create, create.replayed ? 200 : 201);
      } catch (error) {
        if (String(error).includes('character_owner_create_idempotency')) {
          const existing = db.prepare('SELECT id, current_version FROM characters WHERE owner_id=? AND create_idempotency_key=?').get(actorId, body.idempotencyKey) as { id: string; current_version: number } | undefined;
          if (existing) return response({ id: existing.id, version: existing.current_version, replayed: true });
        }
        throw error;
      }
    },
    read(actorId: string | null, id: string, version?: number) {
      if (!actorId) return response({ error: 'Authentication required.' }, 401);
      if (!uuid.test(id)) return response({ error: 'Not found.' }, 404);
      const row = record(connection, id);
      if (!row || !canRead(connection, actorId, row)) return response({ error: 'Not found.' }, 404);
      const targetVersion = version ?? row.current_version;
      if (!Number.isSafeInteger(targetVersion) || targetVersion < 1) return response({ error: 'Invalid version.' }, 400);
      const saved = db.prepare('SELECT version, draft_json, created_at, edited_by FROM character_versions WHERE character_id=? AND version=?').get(id, targetVersion) as { version: number; draft_json: string; created_at: number; edited_by: string } | undefined;
      if (!saved) return response({ error: 'Not found.' }, 404);
      try { return response({ id, version: saved.version, currentVersion: row.current_version, editedAt: saved.created_at, editedBy: saved.edited_by, private: row.is_private === 1, canEdit: Boolean(canEdit(connection, actorId, row)), draft: readDraft(saved.draft_json) }); }
      catch { return response({ error: 'Stored character draft is invalid.' }, 500); }
    },
    history(actorId: string | null, id: string) {
      if (!actorId) return response({ error: 'Authentication required.' }, 401);
      if (!uuid.test(id)) return response({ error: 'Not found.' }, 404);
      const row = record(connection, id);
      if (!row || !canRead(connection, actorId, row)) return response({ error: 'Not found.' }, 404);
      const versions = db.prepare('SELECT version, created_at AS editedAt, edited_by AS editedBy FROM character_versions WHERE character_id=? ORDER BY version DESC').all(id);
      return response({ id, currentVersion: row.current_version, versions });
    },
    archive(actorId: string | null, id: string, input: { expectedVersion: number; idempotencyKey: string; reason: string }) {
      if (!actorId) return response({ error: 'Authentication required.' }, 401);
      if (!uuid.test(id) || !input || !Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 1 || !uuid.test(input.idempotencyKey ?? '') || typeof input.reason !== 'string' || input.reason.trim().length < 1 || input.reason.trim().length > 500) return response({ error: 'Invalid recovery request.' }, 400);
      try {
        const result = db.transaction(() => {
          const replay = db.prepare('SELECT id, status, deleted_at, compress_after, notify_after, purge_after FROM character_deletion_records WHERE character_id=? AND deleted_by=? AND idempotency_key=?').get(id, actorId, input.idempotencyKey) as { id: string; status: string; deleted_at: number; compress_after: number; notify_after: number; purge_after: number } | undefined;
          if (replay) return response({ deletionId: replay.id, status: replay.status, deletedAt: replay.deleted_at, compressAfter: replay.compress_after, notifyAfter: replay.notify_after, purgeAfter: replay.purge_after, replayed: true });
          const row = rawRecord(connection, id);
          if (!row) return response({ error: 'Not found.' }, 404);
          if (!canEdit(connection, actorId, row)) return response({ error: 'Forbidden.' }, 403);
          if (record(connection, id)) {
            if (row.current_version !== input.expectedVersion) return response({ error: 'Version conflict.', currentVersion: row.current_version }, 409);
          } else return response({ error: 'Character is already in recoverable deletion.' }, 409);
          const character = db.prepare('SELECT create_idempotency_key, created_at, updated_at FROM characters WHERE id=?').get(id) as { create_idempotency_key: string; created_at: number; updated_at: number };
          const versionCount = (db.prepare('SELECT count(*) AS count FROM character_versions WHERE character_id=?').get(id) as { count: number }).count;
          const now = clock();
          const compressAfter = utcMonthsAfter(now, 6);
          const notifyAfter = utcMonthsAfter(now, 18);
          const purgeAfter = utcMonthsAfter(now, 24);
          const deletionId = randomUUID();
          db.prepare(`INSERT INTO character_deletion_records
            (id, character_id, owner_id, campaign_id, is_private, is_locked, current_version, create_idempotency_key, character_created_at, character_updated_at,
             deleted_by, deleted_at, reason, compress_after, notify_after, purge_after, version_count, idempotency_key)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(deletionId, id, row.owner_id, row.campaign_id, row.is_private, row.is_locked, row.current_version, character.create_idempotency_key,
              character.created_at, character.updated_at, actorId, now, input.reason.trim(), compressAfter, notifyAfter, purgeAfter, versionCount, input.idempotencyKey);
          db.prepare(`INSERT INTO character_deletion_versions (deletion_id, version, draft_json, schema_version, edited_by, idempotency_key, created_at)
            SELECT ?, version, draft_json, schema_version, edited_by, idempotency_key, created_at FROM character_versions WHERE character_id=? ORDER BY version`).run(deletionId, id);
          return response({ deletionId, status: 'active', deletedAt: now, compressAfter, notifyAfter, purgeAfter, versionCount, replayed: false }, 201);
        }).immediate();
        return result;
      } catch (error) {
        if (String(error).includes('character_deletion_one_active')) return response({ error: 'Character is already in recoverable deletion.' }, 409);
        throw error;
      }
    },
    restore(actorId: string | null, deletionId: string, input: { idempotencyKey: string; reason: string }) {
      if (!actorId) return response({ error: 'Authentication required.' }, 401);
      if (!uuid.test(deletionId) || !input || !uuid.test(input.idempotencyKey ?? '') || typeof input.reason !== 'string' || input.reason.trim().length < 1 || input.reason.trim().length > 500) return response({ error: 'Invalid recovery request.' }, 400);
      return db.transaction(() => {
        const deletion = db.prepare('SELECT * FROM character_deletion_records WHERE id=?').get(deletionId) as {
          id: string; character_id: string; owner_id: string; campaign_id: string | null; is_private: number; is_locked: number;
          current_version: number; create_idempotency_key: string; character_created_at: number; character_updated_at: number;
          deleted_at: number; restored_by: string | null; purge_after: number; version_count: number; status: string; restore_idempotency_key: string | null;
        } | undefined;
        if (!deletion) return response({ error: 'Not found.' }, 404);
        if (deletion.status === 'recovered') return deletion.restored_by === actorId && deletion.restore_idempotency_key === input.idempotencyKey
          ? response({ deletionId, status: 'recovered', replayed: true })
          : response({ error: 'Deletion has already been resolved.' }, 409);
        const row = rawRecord(connection, deletion.character_id);
        if (!row || !canEdit(connection, actorId, row)) return response({ error: 'Not found.' }, 404);
        const now = clock();
        if (now >= deletion.purge_after) return response({ error: 'The recovery period has expired.' }, 410);
        if (row.current_version !== deletion.current_version || row.owner_id !== deletion.owner_id || row.campaign_id !== deletion.campaign_id || row.is_private !== deletion.is_private || row.is_locked !== deletion.is_locked) return response({ error: 'Stored character no longer matches the recoverable snapshot.' }, 409);
        const versionCount = (db.prepare('SELECT count(*) AS count FROM character_deletion_versions WHERE deletion_id=?').get(deletionId) as { count: number }).count;
        if (versionCount !== deletion.version_count) return response({ error: 'Stored version history is incomplete.' }, 409);
        const restored = db.prepare(`UPDATE character_deletion_records SET status='recovered', restored_at=?, restored_by=?, restored_campaign_id=?, restore_reason=?, restore_idempotency_key=? WHERE id=? AND status='active'`)
          .run(now, actorId, deletion.campaign_id, input.reason.trim(), input.idempotencyKey, deletionId);
        if (restored.changes !== 1) return response({ error: 'Deletion has already been resolved.' }, 409);
        return response({ deletionId, status: 'recovered', recoveredAt: now, campaignId: deletion.campaign_id, replayed: false });
      }).immediate();
    },
    update(actorId: string | null, id: string, body: any) {
      if (!actorId) return response({ error: 'Authentication required.' }, 401);
      if (!uuid.test(id)) return response({ error: 'Not found.' }, 404);
      if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => !['draft', 'expectedVersion', 'idempotencyKey', 'private'].includes(key)) || !Number.isSafeInteger(body.expectedVersion) || body.expectedVersion < 1 || !uuid.test(body.idempotencyKey ?? '') || typeof body.private !== 'boolean' || !body.draft || typeof body.draft !== 'object') return response({ error: 'Invalid character update.' }, 400);
      const now = Date.now();
      try {
        const result = db.transaction(() => {
          const row = record(connection, id);
          if (!row) return { response: response({ error: 'Not found.' }, 404) };
          if (!canEdit(connection, actorId, row)) return { response: response({ error: 'Forbidden.' }, 403) };
          const replay = db.prepare('SELECT version, edited_by FROM character_versions WHERE character_id=? AND idempotency_key=?').get(id, body.idempotencyKey) as { version: number; edited_by: string } | undefined;
          if (replay) return { response: replay.edited_by === actorId ? response({ id, version: replay.version, replayed: true }) : response({ error: 'Conflict.' }, 409) };
          if (row.current_version !== body.expectedVersion) return { response: response({ error: 'Version conflict.', currentVersion: row.current_version }, 409) };
          let draft;
          try { draft = canonicalDraft(body.draft); }
          catch { return { response: response({ error: 'Invalid character draft.' }, 400) }; }
          const nextVersion = row.current_version + 1;
          draft.characterId = id; draft.campaignId = row.campaign_id; draft.updatedAt = new Date(now).toISOString();
          insertVersion(connection, { id, version: nextVersion, draft, actorId, idempotencyKey: body.idempotencyKey, now });
          db.prepare('UPDATE characters SET current_version=?, is_private=?, updated_at=? WHERE id=?').run(nextVersion, body.private ? 1 : 0, now, id);
          return { response: response({ id, version: nextVersion, replayed: false }) };
        }).immediate();
        return result.response;
      } catch (error) {
        if (String(error).includes('character_version_number')) {
          const current = record(connection, id);
          return response({ error: 'Version conflict.', ...(current ? { currentVersion: current.current_version } : {}) }, 409);
        }
        throw error;
      }
    },
  };
}
