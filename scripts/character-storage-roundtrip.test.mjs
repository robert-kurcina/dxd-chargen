import './test-typescript-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { default: data } = await import('../src/data/index.ts');
const { createEmptyCharacterDraft, migrateCharacterDraft } = await import('../src/lib/character-draft.ts');
const { normalizeCharacterDraftForStorage } = await import('../src/lib/import-character-creator.ts');
const { generatePreset, mechanicalPresets, normalizeGeneratedDraft, LOCK_SECTIONS } = await import('../src/lib/rules/preset-generation.ts');
const { projectCharacterSheet } = await import('../src/lib/character-sheet-projection.ts');
// Exercise the actual save normalization and file-load migration without writing user files.
for (const preset of mechanicalPresets(data)) {
  test(`${preset.name}: stored JSON preserves editable metadata and sheet projection`, () => {
    const draft = generatePreset(normalizeGeneratedDraft(createEmptyCharacterDraft(), data), data, { presetId: preset.id });
    draft.characterId = 'abcd1234';
    draft.campaignId = '7841aa01-33f4-4a90-8d13-000000000002';
    draft.creation.locks = [...LOCK_SECTIONS.Origin];
    draft.utilities.name = 'Camilla'; // A historical repair name must remain ordinary player input.
    draft.utilities.notes = 'Round-trip story: é / 星 / 🧙';
    draft.utilities.libraryTags = ['NPC', 'Round trip'];
    const saved = normalizeCharacterDraftForStorage(draft);
    assert.deepEqual(JSON.parse(JSON.stringify(saved)), JSON.parse(JSON.stringify(draft)));
    const loaded = migrateCharacterDraft(JSON.parse(JSON.stringify(saved)));
    assert.deepEqual(JSON.parse(JSON.stringify(loaded)), JSON.parse(JSON.stringify(saved)));
    for (const field of ['characterId', 'campaignId', 'creation']) assert.deepEqual(loaded[field], draft[field]);
    assert.equal(loaded.utilities.notes, draft.utilities.notes);
    assert.deepEqual(loaded.utilities.libraryTags, draft.utilities.libraryTags);
    assert.deepEqual(projectCharacterSheet(loaded, data), projectCharacterSheet(saved, data));
    assert.deepEqual(JSON.parse(JSON.stringify(normalizeCharacterDraftForStorage(loaded))), JSON.parse(JSON.stringify(saved)));
  });
}

test('Library maintenance preserves current drafts on disk and still repairs legacy imports', async () => {
  const { mkdtemp, mkdir, writeFile, readFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const { normalizeCharacterLibrary } = await import('../src/lib/import-character-creator.ts');
  const root = await mkdtemp(path.join(tmpdir(), 'dxd-roundtrip-'));
  try {
    const preset = mechanicalPresets(data).find(item => item.name === 'Mariner');
    const draft = generatePreset(normalizeGeneratedDraft(createEmptyCharacterDraft(), data), data, { presetId: preset.id });
    const folder = path.join(root, 'abcd1234-fixture');
    await mkdir(folder);
    const filename = path.join(folder, 'character.json');
    const serialized = `${JSON.stringify(draft, null, 2)}\n`;
    await writeFile(filename, serialized);
    await normalizeCharacterLibrary(root);
    assert.equal(await readFile(filename, 'utf8'), serialized);
    const legacy = createEmptyCharacterDraft();
    legacy.background.culturalHeritageId = 'heritage-culture-herder';
    assert.equal(normalizeCharacterDraftForStorage(legacy).background.culturalHeritageId, 'heritage-culture-herding');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('browser character storage keys separate accounts and preserve the legacy guest namespace', async () => {
  const { CHARACTER_LIBRARY_STORAGE_KEY, LEGACY_DRAFT_STORAGE_KEY, characterLibraryStorageKey, legacyDraftStorageKey, characterHistoryStoragePrefix } = await import('../src/lib/character-library.ts');
  assert.equal(characterLibraryStorageKey(null), CHARACTER_LIBRARY_STORAGE_KEY);
  assert.equal(legacyDraftStorageKey(null), LEGACY_DRAFT_STORAGE_KEY);
  assert.notEqual(characterLibraryStorageKey('account-a'), characterLibraryStorageKey('account-b'));
  assert.equal(characterLibraryStorageKey('account:a'), `${CHARACTER_LIBRARY_STORAGE_KEY}:account:account%3Aa`);
  assert.notEqual(legacyDraftStorageKey('account-a'), legacyDraftStorageKey('account-b'));
  assert.notEqual(characterHistoryStoragePrefix('account-a'), characterHistoryStoragePrefix('account-b'));
  assert.equal(characterLibraryStorageKey(''), CHARACTER_LIBRARY_STORAGE_KEY, 'invalid empty identities cannot select an account cache');
});

test('stale Account Library edits detach into a durable local copy without their server identity', async () => {
  const { createLibraryEntry, preserveAccountConflict } = await import('../src/lib/character-library.ts');
  const draft = createEmptyCharacterDraft();
  draft.characterId = 'server-character-key';
  draft.utilities.name = 'Unsaved conflict edits';
  draft.utilities.notes = 'Keep every local edit when the server version has advanced.';
  const server = createLibraryEntry(draft, 'account:7841aa01-33f4-4a90-8d13-000000000099');
  server.serverRecord = { id: '7841aa01-33f4-4a90-8d13-000000000099', version: 2, isPrivate: true, mode: 'server' };
  const untouched = createLibraryEntry(createEmptyCharacterDraft(), 'local:untouched');
  const library = { schemaVersion: 1, activeId: server.id, entries: [server, untouched] };
  const preserved = preserveAccountConflict(library, server.id, true);
  assert.ok(preserved);
  assert.notEqual(preserved.activeId, server.id);
  assert.equal(preserved.entries.length, 2);
  const detached = preserved.entries.find(entry => entry.id === preserved.activeId);
  assert.ok(detached);
  assert.notEqual(detached.id, server.id);
  assert.equal(detached.serverRecord, undefined);
  assert.equal(detached.accountCopyPrivate, true, 'the intended Account Library privacy choice remains available on the detached copy');
  assert.equal(detached.fileId, undefined);
  assert.equal(detached.draft.characterId, null);
  assert.equal(detached.draft.utilities.name, 'Unsaved conflict edits');
  assert.equal(detached.draft.utilities.notes, 'Keep every local edit when the server version has advanced.');
  assert.equal(preserved.entries.find(entry => entry.id === untouched.id), untouched);
  assert.equal(library.entries[0], server, 'the original library remains unchanged');
  assert.equal(preserveAccountConflict(library, 'missing'), null);
  const latestServer = createLibraryEntry(createEmptyCharacterDraft(), server.id);
  latestServer.serverRecord = { id: server.serverRecord.id, version: 3, isPrivate: false, mode: 'server' };
  const browserDurable = (await import('../src/lib/character-library.ts')).browserPersistedLibrary(preserved);
  assert.equal(browserDurable.entries.some(entry => entry.id === detached.id), true, 'conflicted local edits survive reload');
  assert.equal(browserDurable.entries.find(entry => entry.id === detached.id)?.accountCopyPrivate, true);
  const bothCopies = { ...preserved, entries: [...preserved.entries, latestServer] };
  assert.equal(bothCopies.entries.some(entry => entry.id === detached.id), true);
  assert.equal(bothCopies.entries.some(entry => entry.serverRecord?.version === 3), true);
});

test('backup envelope round-trip detaches file identity and rejects invalid formats', async () => {
  const { exportCharacter, importCharacter, createLibraryEntry, migrateCharacterLibrary, browserPersistedLibrary } = await import('../src/lib/character-library.ts');
  const source = createLibraryEntry(createEmptyCharacterDraft());
  source.fileId = 'abcd1234-source'; source.draft.characterId = 'abcd1234';
  source.accountTargetCampaignId = '7841aa01-33f4-4a90-8d13-000000000098';
  source.accountTargetCampaignName = 'Test campaign';
  source.serverRecord = { id: '7841aa01-33f4-4a90-8d13-000000000099', version: 4, isPrivate: true, mode: 'copy' };
  const serverEntry = { ...createLibraryEntry(createEmptyCharacterDraft(), 'account:7841aa01-33f4-4a90-8d13-000000000099'), serverRecord: { ...source.serverRecord, mode: 'server' } };
  const mixedLibrary = { schemaVersion: 1, activeId: serverEntry.id, entries: [source, serverEntry] };
  const browserCopy = browserPersistedLibrary(mixedLibrary);
  assert.deepEqual(browserCopy.entries.map(entry => entry.id), [source.id]);
  assert.equal(browserCopy.activeId, source.id);
  const serverOnly = browserPersistedLibrary({ ...mixedLibrary, entries: [serverEntry] });
  assert.equal(serverOnly.entries.some(entry => entry.serverRecord?.mode === 'server'), false);
  const migrated = migrateCharacterLibrary({ schemaVersion: 1, activeId: source.id, entries: [source] });
  assert.deepEqual(migrated.entries[0].serverRecord, source.serverRecord, 'account version link survives local storage migration');
  assert.equal(migrated.entries[0].accountTargetCampaignId, source.accountTargetCampaignId, 'selected account campaign survives local storage migration');
  assert.equal(migrated.entries[0].accountTargetCampaignName, source.accountTargetCampaignName, 'selected campaign name survives local storage migration');
  const envelope = exportCharacter(source);
  assert.equal('serverRecord' in envelope.character, false, 'backup is a detached copy, not a link to the account record');
  assert.equal('accountTargetCampaignId' in envelope.character, false, 'backup is not coupled to an account campaign');
  assert.equal('accountTargetCampaignName' in envelope.character, false, 'backup is not coupled to an account campaign');
  assert.equal('accountCopyPrivate' in envelope.character, false, 'backup is not coupled to an Account Library privacy setting');
  const snapshot = structuredClone(envelope);
  const imported = importCharacter(JSON.parse(JSON.stringify(envelope)));
  assert.notEqual(imported.id, source.id);
  assert.equal(imported.fileId, undefined);
  assert.equal(imported.draft.characterId, null);
  assert.deepEqual(envelope, snapshot);
  for (const invalid of [null, {}, { Name: 'Sheet' }, { ...envelope, version: 2 }, { schemaVersion: 12 }, { schemaVersion: 11 }]) assert.throws(() => importCharacter(invalid));
});


test('Optional Desires use the eight-entry scale and preserve narrative context without changing mechanics', async () => {
  const { DESIRES, desireFromRoll, normalizeDesires } = await import('../src/lib/rules/desires.ts');
  const { assessBackgroundStep } = await import('../src/lib/rules/background.ts');
  assert.equal(DESIRES.length, 8);
  assert.deepEqual([1,2,3,4,5,6].map(die => desireFromRoll(die, -2)), ['Dominion','Dominion','Acquisition','Ambition','Security','Fellowship']);
  assert.deepEqual([1,2,3,4,5,6].map(die => desireFromRoll(die)), ['Acquisition','Ambition','Security','Fellowship','Duty','Compassion']);
  assert.deepEqual([1,2,3,4,5,6].map(die => desireFromRoll(die, 2)), ['Security','Fellowship','Duty','Compassion','Sacrifice','Sacrifice']);
  assert.equal(assessBackgroundStep('background-desires', createEmptyCharacterDraft(), data).status, 'complete');
  assert.deepEqual(normalizeDesires(undefined), []);
  assert.deepEqual(normalizeDesires([{name:'Unknown'}, {name:'Duty',context:'keep a promise'}, {name:'Compassion',context:'help a friend'}, {name:'Security'}]), [{name:'Duty',context:'keep a promise'}, {name:'Compassion',context:'help a friend'}]);
  const preset = mechanicalPresets(data).find(item => item.name === 'Mariner');
  assert.ok(preset);
  const draft = generatePreset(normalizeGeneratedDraft(createEmptyCharacterDraft(), data), data, {presetId:preset.id});
  const baseline = projectCharacterSheet(draft, data);
  draft.background.desires = [{name:'Duty',context:'keep a promise'}, {name:'Compassion',context:'help a friend'}];
  const saved = normalizeCharacterDraftForStorage(draft);
  const loaded = migrateCharacterDraft(JSON.parse(JSON.stringify(saved)));
  assert.deepEqual(loaded.background.desires, draft.background.desires);
  const sheet = projectCharacterSheet(loaded, data);
  assert.equal(sheet.background.desires, 'Duty — keep a promise; Compassion — help a friend');
  assert.deepEqual({...sheet, background:{...sheet.background, desires:''}}, baseline);
  const old = structuredClone(draft);
  delete old.background.desires;
  assert.equal(projectCharacterSheet(migrateCharacterDraft(old), data).background.desires, '');
  const regenerated = generatePreset(loaded, data, {presetId:preset.id});
  assert.deepEqual(regenerated.background.desires, draft.background.desires);
});

test('imported recorded values and rolls survive saving with Override both on and off', async () => {
  const { editImportedAttributes, reconstructImportedAttributeRolls, syncIntrinsics, getFinalAttributeValue } = await import('../src/lib/rules/intrinsics.ts');
  const draft = createEmptyCharacterDraft();
  draft.intrinsics.attributeMethod = 'imported';
  draft.intrinsics.attributes = ['INT', 'STR'].map(name => ({ name, base: 10, recordedValue: 10, adjustments: [] }));
  const original = reconstructImportedAttributeRolls(draft, data);
  const attr = (character, name = 'INT') => character.intrinsics.attributes.find(entry => entry.name === name);
  const reload = character => syncIntrinsics(migrateCharacterDraft(JSON.parse(JSON.stringify(normalizeCharacterDraftForStorage(character)))), data);
  const increase = { name: 'INT', delta: 1 };
  assert.equal(editImportedAttributes(original, increase), original);
  let edited = editImportedAttributes(original, true);
  edited = editImportedAttributes(edited, increase);
  edited = editImportedAttributes(edited, { name: 'STR', delta: -1 });
  const on = reload(edited);
  assert.equal(on.intrinsics.overrideImportedAttributes, true);
  assert.equal(attr(on).recordedValue, 11);
  assert.equal(attr(on, 'STR').recordedValue, 9);
  assert.equal(attr(on).base, attr(original).base + 1);
  assert.equal(getFinalAttributeValue('INT', on), getFinalAttributeValue('INT', original) + 1);
  const off = reload(editImportedAttributes(on, false));
  assert.equal(off.intrinsics.overrideImportedAttributes, false);
  assert.equal(attr(off).recordedValue, 10);
  assert.equal(attr(off).base, attr(original).base);
  assert.equal(attr(off, 'STR').recordedValue, 10);
  const restored = editImportedAttributes(off, true);
  assert.deepEqual(attr(restored), attr(on));
  assert.deepEqual(attr(restored, 'STR'), attr(on, 'STR'));
  assert.equal(attr(original).recordedValue, 10);
});

test('legacy Wealth and ZED overrides persist independently, including Affinity', async () => {
  const { editImportedWealth, editImportedZed, syncIntrinsics } = await import('../src/lib/rules/intrinsics.ts');
  const reload = draft => syncIntrinsics(migrateCharacterDraft(JSON.parse(JSON.stringify(normalizeCharacterDraftForStorage(draft)))), data);
  const original = createEmptyCharacterDraft();
  Object.assign(original.intrinsics, { attributeMethod: 'imported', wealthRank: 7, zed: 12, affinityAttribute: 'INT' });
  const values = ({ intrinsics: i }) => [i.wealthRank, i.zed, i.affinityAttribute];
  const loaded = reload(original);
  assert.deepEqual(values(loaded), [7, 12, 'INT']);
  assert.equal(editImportedWealth(loaded, 1), loaded);
  assert.equal(editImportedZed(loaded, 'STR'), loaded);
  let edited = editImportedWealth(editImportedWealth(loaded, true), -1);
  edited = editImportedZed(editImportedZed(editImportedZed(edited, true), 1), 'STR');
  const on = reload(edited);
  assert.deepEqual(values(on), [6, 13, 'STR']);
  const wealthOff = reload(editImportedWealth(on, false));
  assert.deepEqual(values(wealthOff), [7, 13, 'STR']);
  const off = reload(editImportedZed(wealthOff, false));
  assert.deepEqual(values(off), [7, 12, 'INT']);
  const restored = editImportedZed(editImportedWealth(off, true), true);
  assert.deepEqual(values(restored), [6, 13, 'STR']);
  assert.deepEqual(values(original), [7, 12, 'INT']);
  const native = createEmptyCharacterDraft();
  assert.equal(editImportedWealth(native, true), native);
  assert.equal(editImportedZed(native, true), native);
});

test('age comparison keeps the original values across edits and browser reloads', async () => {
  const { createCharacterLibrary, updateActiveDraft, migrateCharacterLibrary, activeLibraryEntry, exportCharacter } = await import('../src/lib/character-library.ts');
  const { syncIntrinsics, getFinalAttributeValue } = await import('../src/lib/rules/intrinsics.ts');
  const draft = createEmptyCharacterDraft();
  draft.background.ageGroup = 'Adult';
  draft.intrinsics.attributes = ['INT', 'KNO'].map(name => ({ name, base: 9, adjustments: [] }));
  Object.assign(draft.intrinsics, { speciesId: 'species-human', lineageId: 'lineage-baminati', attributeMethod: 'roll' });
  const adult = syncIntrinsics(draft, data);
  const elder = syncIntrinsics({ ...adult, background: { ...adult.background, ageGroup: 'Elder' } }, data);
  const changed = updateActiveDraft(createCharacterLibrary(adult), elder);
  const restored = migrateCharacterLibrary(JSON.parse(JSON.stringify(changed)));
  const entry = activeLibraryEntry(restored);
  assert.equal(entry.attributeBaseline.ageGroup, 'Adult');
  assert.equal(entry.attributeBaseline.values.KNO, getFinalAttributeValue('KNO', adult));
  assert.notEqual(entry.attributeBaseline.values.KNO, getFinalAttributeValue('KNO', elder));
  assert.equal(entry.attributeBaseline.values.INT, getFinalAttributeValue('INT', elder));
  assert.deepEqual(activeLibraryEntry(updateActiveDraft(restored, adult)).attributeBaseline, entry.attributeBaseline);
  assert.equal(exportCharacter(entry).character.attributeBaseline, undefined);
});

test('changing imported age updates the sheet and scores without stacking on reload or repeated changes', async () => {
  const { syncIntrinsics, ROLLED_ATTRIBUTES, editImportedZed } = await import('../src/lib/rules/intrinsics.ts');
  const { applyImportedAgeChange, syncProperties, calculateProperties } = await import('../src/lib/rules/properties.ts');
  const seed = createEmptyCharacterDraft();
  Object.assign(seed.background, { ageGroup: 'Adult', ageYears: 29 });
  Object.assign(seed.intrinsics, {
    attributeMethod: 'imported', speciesId: 'species-human', lineageId: 'lineage-baminati', zed: 12,
    attributes: [...ROLLED_ATTRIBUTES.map(name => ({ name, base: 10, recordedValue: 10, adjustments: [] })),
      { name: 'MOV', base: 17, adjustments: [] }],
  });
  seed.completedSteps.push('properties-calculations');
  seed.properties.calculated = { xp: 123, hitpoints: 31, manapool: 14 };
  Object.assign(seed.properties, { build: 52, stature: 51, siz: 10, heightInches: 73, weightPounds: 185 });
  const sync = draft => syncProperties(syncIntrinsics(draft, data), data);
  const change = (draft, ageGroup) => sync(applyImportedAgeChange(draft, {
    ...draft, background: { ...draft.background, ageGroup, ageYears: null },
  }, data));
  const adult = sync(seed);
  const elder = change(adult, 'Elder');
  const sheet = projectCharacterSheet(elder, data);
  assert.equal(sheet.attributes.find(a => a.name === 'KNO').value, 13);
  assert.equal(sheet.attributes.find(a => a.name === 'STR').value, 9);
  assert.equal(sheet.attributes.find(a => a.name === 'ZED').value, 13);
  assert.equal(elder.intrinsics.attributes.find(a => a.name === 'KNO').recordedValue, 10);
  const scores = calculateProperties(elder, data);
  assert.equal(sheet.performance.find(a => a.name === 'Hitpoints').value, scores.hitpoints);
  assert.equal(sheet.performance.find(a => a.name === 'Resilience').value, scores.resilience);
  assert.equal(sheet.miscellaneous.find(a => a.name === 'Manapool').value, scores.manapool);
  assert.equal(elder.properties.calculated.xp, 123);
  const reloaded = sync(migrateCharacterDraft(JSON.parse(JSON.stringify(normalizeCharacterDraftForStorage(elder)))));
  assert.deepEqual(reloaded.properties, elder.properties);
  const again = change(change(reloaded, 'Youth'), 'Elder');
  assert.equal(again.intrinsics.zed, 13);
  assert.deepEqual(again.properties, elder.properties);
  const restored = change(again, 'Adult');
  assert.equal(restored.background.ageYears, 29);
  assert.equal(restored.intrinsics.zed, 12);
  assert.deepEqual(restored.properties, adult.properties);
  const overridden = editImportedZed(editImportedZed(again, true), 1);
  assert.equal(overridden.intrinsics.zed, 14);
  assert.equal(change(overridden, 'Adult').intrinsics.zed, 13);
});
