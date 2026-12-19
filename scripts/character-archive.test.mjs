import './test-typescript-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

test('filesystem archive keeps character data and history intact and is reversible', async () => {
  const { createEmptyCharacterDraft } = await import('../src/lib/character-draft.ts');
  const root = await mkdtemp(path.join(tmpdir(), 'dxd-library-'));
  const cwd = process.cwd();
  const mode = process.env.DXD_STORAGE_MODE;
  const hook = registerHooks({ resolve(specifier, context, next) {
    if (specifier === 'server-only') return next(specifier, { ...context, conditions: [...context.conditions, 'react-server'] });
    return next(specifier === 'next/server' ? 'next/server.js' : specifier, context);
  } });
  try {
    process.env.DXD_STORAGE_MODE = 'legacy-local';
    process.chdir(root);
    const { GET, PATCH } = await import('../src/app/api/character-files/route.ts');
    const idName = 'abcdef12-example';
    const folder = path.join(root, 'data', 'characters', idName);
    await mkdir(path.join(folder, 'versions'), { recursive: true });
    const draft = createEmptyCharacterDraft();
    draft.characterId = 'abcdef12';
    draft.utilities.name = 'Example';
    draft.creation = { version: 1, locks: [], seed: 1, sequence: 0, presetId: null };
    const history = path.join(folder, 'versions', 'original.json');
    const file = path.join(folder, 'character.json');
    await writeFile(file, JSON.stringify(draft));
    await writeFile(history, JSON.stringify(draft));
    const patch = (archived, id = idName) => PATCH(new Request('http://localhost/api/character-files', { method: 'PATCH', body: JSON.stringify({ idName: id, archived }) }));
    const entry = async () => (await (await GET()).json()).characters[0];
    assert.equal((await entry()).archived, false);
    const before = await readFile(file, 'utf8');
    assert.equal((await patch(true, '../example')).status, 400);
    assert.equal((await patch(true, 'not-found')).status, 404);
    for (const archived of [true, true, false]) {
      assert.equal((await patch(archived)).status, 200);
      assert.equal((await entry()).archived, archived);
      assert.equal(await readFile(file, 'utf8'), before);
      assert.equal(await readFile(history, 'utf8'), JSON.stringify(draft));
    }
    process.env.DXD_STORAGE_MODE = 'accounts';
    assert.equal((await patch(true)).status, 503);
  } finally {
    hook.deregister();
    process.chdir(cwd);
    if (mode === undefined) delete process.env.DXD_STORAGE_MODE;
    else process.env.DXD_STORAGE_MODE = mode;
    await rm(root, { recursive: true, force: true });
  }
});

test('archiving browser entries survives reload and stays out of character exports', async () => {
  const { createCharacterLibrary, browserPersistedLibrary, migrateCharacterLibrary, exportCharacter } = await import('../src/lib/character-library.ts');
  const library = createCharacterLibrary();
  const keys = [`draft:${library.activeId}`, 'account:other'];
  library.archivedEntries = keys;
  const reloaded = migrateCharacterLibrary(JSON.parse(JSON.stringify(browserPersistedLibrary(library))));
  assert.deepEqual(reloaded.archivedEntries, keys);
  assert.equal(reloaded.entries.length, 1);
  assert.equal(JSON.stringify(exportCharacter(reloaded.entries[0])).includes('archivedEntries'), false);
  assert.equal(createCharacterLibrary().archivedEntries, undefined);
});

test('the combined Override preserves partial legacy edits and toggles all three sections', async () => {
  const { createEmptyCharacterDraft } = await import('../src/lib/character-draft.ts');
  const { editImportedAttributes, editImportedWealth, editImportedZed, setImportedOverrides } = await import('../src/lib/rules/intrinsics.ts');
  const draft = createEmptyCharacterDraft();
  assert.equal(setImportedOverrides(draft, true), draft);
  Object.assign(draft.intrinsics, {
    attributeMethod: 'imported', zed: 10, wealthRank: 4, affinityAttribute: 'INT',
    attributes: [{ name: 'KNO', base: 4, recordedValue: 3, recordedRollDerived: true, adjustments: [] }],
  });
  const partial = editImportedAttributes(editImportedAttributes(draft, true), { name: 'KNO', delta: 1 });
  const all = setImportedOverrides(partial, true);
  assert.equal(all.intrinsics.attributes[0].recordedValue, 4);
  assert.ok(all.intrinsics.wealthOverride.enabled && all.intrinsics.zedOverride.enabled);
  const edited = editImportedZed(editImportedZed(editImportedWealth(all, 1), 'STR'), -1);
  const off = setImportedOverrides(edited, false);
  assert.equal(off.intrinsics.attributes[0].recordedValue, 3);
  assert.equal(off.intrinsics.wealthRank, 4);
  assert.equal(off.intrinsics.zed, 10);
  assert.equal(off.intrinsics.affinityAttribute, 'INT');
  assert.deepEqual(setImportedOverrides(JSON.parse(JSON.stringify(off)), true), edited);
});
