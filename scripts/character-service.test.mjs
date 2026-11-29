import './test-typescript-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
const { openDatabase, migrateDatabase } = await import('../src/server/db/connection.ts');
const { createLocalAccountHarness } = await import('../src/server/auth/local-harness.ts');
const { createEmptyCharacterDraft } = await import('../src/lib/character-draft.ts');
const { createCharacterService } = await import('../src/server/auth/character-service.ts');
const { securityOperation } = await import('../src/server/auth/operation-context.ts');

const origin = 'http://127.0.0.1:3000';
const cookies = response => response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');

test('development character API enforces ownership, privacy, campaign scope and immutable version concurrency', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'dxd-character-service-'));
  const connection = openDatabase(path.join(root, 'accounts.sqlite'));
  try {
    migrateDatabase(connection, path.resolve('migrations/auth'));
    const { handle, takeMail } = createLocalAccountHarness(connection, origin, randomUUID() + randomUUID(), { disableRateLimitsForTests: true });
    const auth = async (route, { method = 'GET', body, cookie = '', requestOrigin = origin } = {}) => handle(new Request(`${origin}/api/auth/${route}`, {
      method, headers: { ...(requestOrigin ? { origin: requestOrigin } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    }));
    async function user(username) {
      const email = `${username}@example.test`;
      const signed = await auth('sign-up/email', { method: 'POST', body: { email, password: 'Temporary-character-password-123!', name: username, username } });
      assert.equal(signed.status, 200);
      const verify = takeMail().find(mail => mail.kind === 'verify-email');
      await handle(new Request(verify.url));
      const login = await auth('sign-in/email', { method: 'POST', body: { email, password: 'Temporary-character-password-123!' } });
      assert.equal(login.status, 200);
      return { id: connection.sqlite.prepare('SELECT id FROM user WHERE username=?').get(username).id, cookie: cookies(login) };
    }
    const alice = await user('alice');
    const bob = await user('bob');
    const gm = await user('gamemaster');
    const campaign = randomUUID();
    connection.sqlite.prepare("INSERT INTO campaigns (id,name,lifecycle,is_default,created_at,created_by) VALUES (?,'Test','preparing',0,?,?)").run(campaign, Date.now(), gm.id);
    const member = connection.sqlite.prepare("INSERT INTO campaign_memberships (campaign_id,user_id,role,state,joined_at) VALUES (?,?,'player','active',?)");
    member.run(campaign, alice.id, Date.now()); member.run(campaign, bob.id, Date.now());
    const defaultId = '7841aa01-33f4-4a90-8d13-000000000001';
    const defaultDraft = createEmptyCharacterDraft(); defaultDraft.background.properName = 'Default shared';
    const defaultCreated = await auth('characters', { method: 'POST', cookie: alice.cookie, body: { draft: defaultDraft, campaignId: defaultId, private: false, idempotencyKey: randomUUID() } });
    assert.equal(defaultCreated.status, 201, await defaultCreated.clone().text());
    const defaultCharacterId = (await defaultCreated.json()).id;
    const defaultDetail = await auth(`characters/${defaultCharacterId}`, { cookie: bob.cookie });
    assert.equal(defaultDetail.status, 200);
    assert.equal((await defaultDetail.json()).canEdit, false);
    const aliceList = await (await auth('characters', { cookie: alice.cookie })).json();
    assert.equal(aliceList.characters.find(item => item.id === defaultCharacterId).canEdit, true);
    const defaultPrivate = await auth('characters', { method: 'POST', cookie: alice.cookie, body: { draft: defaultDraft, campaignId: defaultId, private: true, idempotencyKey: randomUUID() } });
    assert.equal(defaultPrivate.status, 201);
    assert.equal((await auth(`characters/${(await defaultPrivate.json()).id}`, { cookie: bob.cookie })).status, 404);
    connection.sqlite.prepare("INSERT INTO campaign_memberships (campaign_id,user_id,role,state,joined_at) VALUES (?,?,'gm','active',?)").run(campaign, gm.id, Date.now());

    const draft = createEmptyCharacterDraft(); draft.background.properName = 'Private Alice';
    const preparingCreated = await auth('characters', { method: 'POST', cookie: alice.cookie, body: { draft, campaignId: campaign, private: false, idempotencyKey: randomUUID() } });
    assert.equal(preparingCreated.status, 201, 'a player may create a character in a preparing campaign they joined');
    const unassignedCreated = await auth('characters', { method: 'POST', cookie: alice.cookie, body: { draft, campaignId: null, private: false, idempotencyKey: randomUUID() } });
    assert.equal(unassignedCreated.status, 201, 'players may save an unassigned character while active-campaign admission is pending');
    connection.sqlite.prepare("UPDATE campaigns SET lifecycle='active' WHERE id=?").run(campaign);
    const activePlayerCreated = await auth('characters', { method: 'POST', cookie: alice.cookie, body: { draft, campaignId: campaign, private: false, idempotencyKey: randomUUID() } });
    assert.equal(activePlayerCreated.status, 403, 'players cannot bypass review by creating directly inside an active campaign');
    const activeStaffCreated = await auth('characters', { method: 'POST', cookie: gm.cookie, body: { draft, campaignId: campaign, private: false, idempotencyKey: randomUUID() } });
    assert.equal(activeStaffCreated.status, 201, 'campaign staff may create directly inside their active campaign');
    connection.sqlite.prepare("UPDATE campaigns SET lifecycle='preparing' WHERE id=?").run(campaign);
    const createKey = randomUUID();
    const created = await auth('characters', { method: 'POST', cookie: alice.cookie, body: { draft, campaignId: campaign, private: true, idempotencyKey: createKey } });
    assert.equal(created.status, 201, await created.clone().text());
    const character = await created.json();
    assert.throws(() => connection.sqlite.prepare('UPDATE characters SET current_version=2 WHERE id=?').run(character.id), /must advance to an existing next version/);
    const replayCreate = await auth('characters', { method: 'POST', cookie: alice.cookie, body: { draft, campaignId: campaign, private: true, idempotencyKey: createKey } });
    assert.equal(replayCreate.status, 200); assert.equal((await replayCreate.json()).id, character.id);
    assert.equal((await auth(`characters/${character.id}`, { cookie: bob.cookie })).status, 404);
    assert.equal((await auth('characters?campaignId=' + campaign, { cookie: bob.cookie })).status, 200);
    const bobCampaignCharacters = (await (await auth('characters?campaignId=' + campaign, { cookie: bob.cookie })).json()).characters;
    assert.equal(bobCampaignCharacters.length, 2, 'Bob sees shared characters in the campaign');
    assert.equal(bobCampaignCharacters.some(item => item.id === character.id), false, 'Bob does not see Alice’s private campaign character');
    const gmDetail = await auth(`characters/${character.id}`, { cookie: gm.cookie });
    assert.equal(gmDetail.status, 200);
    assert.equal((await gmDetail.json()).private, true);
    assert.equal((await auth(`characters/${character.id}`, { cookie: gm.cookie })).status, 200);

    const updateDraft = createEmptyCharacterDraft(); updateDraft.background.properName = 'Updated by GM';
    const updateKey = randomUUID();
    const changed = await auth(`characters/${character.id}`, { method: 'PUT', cookie: gm.cookie, body: { draft: updateDraft, expectedVersion: 1, idempotencyKey: updateKey, private: false } });
    assert.equal(changed.status, 200, await changed.clone().text()); assert.equal((await changed.json()).version, 2);
    const replay = await auth(`characters/${character.id}`, { method: 'PUT', cookie: gm.cookie, body: { draft: updateDraft, expectedVersion: 1, idempotencyKey: updateKey, private: false } });
    assert.equal(replay.status, 200); assert.equal((await replay.json()).replayed, true);
    const stale = await auth(`characters/${character.id}`, { method: 'PUT', cookie: alice.cookie, body: { draft: updateDraft, expectedVersion: 1, idempotencyKey: randomUUID(), private: false } });
    assert.equal(stale.status, 409); assert.equal((await stale.json()).currentVersion, 2);
    const history = await auth(`characters/${character.id}/versions`, { cookie: alice.cookie });
    assert.deepEqual((await history.json()).versions.map(version => version.version), [2, 1]);
    const oldVersion = await auth(`characters/${character.id}/versions/1`, { cookie: alice.cookie });
    assert.equal((await oldVersion.json()).draft.background.properName, 'Private Alice');
    assert.throws(() => connection.sqlite.prepare("UPDATE character_versions SET draft_json='{}'").run(), /immutable/);
    assert.throws(() => connection.sqlite.prepare('DELETE FROM characters WHERE id=?').run(character.id), /retention recovery is implemented/);
    const events = connection.sqlite.prepare("SELECT actor_id,entity,entity_id FROM security_changes WHERE entity IN ('character','character_version') AND entity_id=?").all(character.id);
    assert.ok(events.some(row => row.actor_id === alice.id && row.entity === 'character'));
    assert.ok(events.some(row => row.actor_id === gm.id && row.entity === 'character_version'));

    const activeCampaign = randomUUID();
    connection.sqlite.prepare("INSERT INTO campaigns (id,name,lifecycle,is_default,created_at,created_by) VALUES (?,'Active','active',0,?,?)").run(activeCampaign, Date.now(), gm.id);
    member.run(activeCampaign, alice.id, Date.now());
    connection.sqlite.prepare("INSERT INTO campaign_memberships (campaign_id,user_id,role,state,joined_at) VALUES (?,?,'gm','active',?)").run(activeCampaign, gm.id, Date.now());
    const blockedCampaignDraft = createEmptyCharacterDraft();
    const bypassReview = await auth('characters', { method: 'POST', cookie: alice.cookie, body: { draft: blockedCampaignDraft, campaignId: activeCampaign, private: false, idempotencyKey: randomUUID() } });
    assert.equal(bypassReview.status, 403);
    const staffCreate = await auth('characters', { method: 'POST', cookie: gm.cookie, body: { draft: blockedCampaignDraft, campaignId: activeCampaign, private: false, idempotencyKey: randomUUID() } });
    assert.equal(staffCreate.status, 201);

    const shared = createEmptyCharacterDraft(); shared.background.properName = 'Shared';
    const sharedResult = await auth('characters', { method: 'POST', cookie: alice.cookie, body: { draft: shared, private: false, idempotencyKey: randomUUID() } });
    const sharedId = (await sharedResult.json()).id;
    const sharedDetail = await auth(`characters/${sharedId}`, { cookie: bob.cookie });
    assert.equal(sharedDetail.status, 200);
    assert.equal((await sharedDetail.json()).canEdit, false);
    let now = Date.now();
    const recovery = createCharacterService(connection, () => now);
    const archiveOperationId = randomUUID();
    const archived = await securityOperation.run({ operationId: archiveOperationId, action: 'TEST character archive', actorId: alice.id }, () =>
      recovery.archive(alice.id, sharedId, { expectedVersion: 1, idempotencyKey: randomUUID(), reason: 'Player requested character retirement.' }));
    assert.equal(archived.status, 201, await archived.clone().text());
    const archivedBody = await archived.json();
    assert.equal(archivedBody.versionCount, 1);
    const deletion = connection.sqlite.prepare('SELECT * FROM character_deletion_records WHERE id=?').get(archivedBody.deletionId);
    assert.equal(new Date(deletion.compress_after).getUTCMonth(), (new Date(deletion.deleted_at).getUTCMonth() + 6) % 12);
    const addUtcMonths = (timestamp, months) => {
      const date = new Date(timestamp); const day = date.getUTCDate(); date.setUTCDate(1); date.setUTCMonth(date.getUTCMonth() + months);
      date.setUTCDate(Math.min(day, new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate())); return date.getTime();
    };
    assert.equal(deletion.compress_after, addUtcMonths(deletion.deleted_at, 6));
    assert.equal(deletion.notify_after, addUtcMonths(deletion.deleted_at, 18));
    assert.equal(deletion.purge_after, addUtcMonths(deletion.deleted_at, 24));
    assert.equal(connection.sqlite.prepare('SELECT count(*) AS count FROM character_deletion_versions WHERE deletion_id=?').get(deletion.id).count, 1);
    assert.equal((await recovery.archive(bob.id, sharedId, { expectedVersion: 1, idempotencyKey: randomUUID(), reason: 'Unauthorized.' })).status, 403, 'only an authorized editor can archive a character');
    assert.equal((await recovery.restore(bob.id, archivedBody.deletionId, { idempotencyKey: randomUUID(), reason: 'Unauthorized.' })).status, 404, 'unauthorized recovery does not reveal archived content');
    assert.equal((await auth(`characters/${sharedId}`, { cookie: alice.cookie })).status, 404, 'active deletion hides the original record from normal reads');
    const afterArchiveList = await (await auth('characters', { cookie: alice.cookie })).json();
    assert.equal(afterArchiveList.characters.some(item => item.id === sharedId), false, 'active deletion hides the character from the normal Library list');
    assert.equal((await auth(`characters/${sharedId}/recovery`, { method: 'POST', cookie: alice.cookie, body: {} })).status, 404, 'archive and restore are not exposed as public routes');
    assert.ok(connection.sqlite.prepare("SELECT 1 FROM security_changes WHERE operation_id=? AND actor_id=? AND entity='character_deletion' AND entity_id=?").get(archiveOperationId, alice.id, archivedBody.deletionId));
    const restoreOperationId = randomUUID(), restoreKey = randomUUID();
    const restored = await securityOperation.run({ operationId: restoreOperationId, action: 'TEST character restore', actorId: alice.id }, () =>
      recovery.restore(alice.id, archivedBody.deletionId, { idempotencyKey: restoreKey, reason: 'Restore requested by the owner.' }));
    assert.equal(restored.status, 200, await restored.clone().text());
    assert.equal(connection.sqlite.prepare('SELECT restore_reason FROM character_deletion_records WHERE id=?').get(archivedBody.deletionId).restore_reason, 'Restore requested by the owner.');
    assert.equal((await auth(`characters/${sharedId}`, { cookie: alice.cookie })).status, 200, 'restoring makes the retained character available again');
    const restoreReplay = await recovery.restore(alice.id, archivedBody.deletionId, { idempotencyKey: restoreKey, reason: 'Restore requested by the owner.' });
    assert.equal((await restoreReplay.json()).replayed, true, 'the same restore request is idempotent');
    assert.equal((await recovery.restore(alice.id, archivedBody.deletionId, { idempotencyKey: randomUUID(), reason: 'Second attempt.' })).status, 409, 'a deletion record resolves only once');

    const expiredArchive = await recovery.archive(alice.id, sharedId, { expectedVersion: 1, idempotencyKey: randomUUID(), reason: 'Second retirement for expiry test.' });
    assert.equal(expiredArchive.status, 201);
    const expiredId = (await expiredArchive.json()).deletionId;
    const expiredRecord = connection.sqlite.prepare('SELECT purge_after FROM character_deletion_records WHERE id=?').get(expiredId);
    now = expiredRecord.purge_after;
    assert.equal((await recovery.restore(alice.id, expiredId, { idempotencyKey: randomUUID(), reason: 'Too late.' })).status, 410, 'restore closes exactly at the 24-month expiry boundary');
    assert.throws(() => connection.sqlite.prepare('DELETE FROM character_deletion_versions WHERE deletion_id=?').run(expiredId), /reviewed expiry/);
    assert.throws(() => connection.sqlite.prepare('DELETE FROM character_deletion_records WHERE id=?').run(expiredId), /reviewed expiry/);
    const wrongOrigin = await auth('characters', { method: 'POST', cookie: alice.cookie, requestOrigin: 'https://untrusted.example', body: { draft: shared, private: false, idempotencyKey: randomUUID() } });
    assert.equal(wrongOrigin.status, 403);
    const oversized = await handle(new Request(`${origin}/api/auth/characters`, { method: 'POST', headers: { origin, 'content-type': 'application/json', cookie: alice.cookie }, body: ' '.repeat(6 * 1024 * 1024 + 1) }));
    assert.equal(oversized.status, 413);
  } finally { connection.close(); await rm(root, { recursive: true, force: true }); }
});
