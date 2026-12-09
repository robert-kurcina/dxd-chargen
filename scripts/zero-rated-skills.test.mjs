import './test-typescript-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { default: data } = await import('../src/data/index.ts');
const { createEmptyCharacterDraft, migrateCharacterDraft } = await import('../src/lib/character-draft.ts');
const { inspectZeroRatedSkills, maximumZeroRatedSkills, zeroRatedSkillCost } = await import('../src/lib/rules/zero-rated-skills.ts');
const { compressedCapabilities, skillpointBudget, tradeRankQualification, addAdditionalSkill, updateAdditionalSkill } = await import('../src/lib/rules/proficiencies.ts');
const { validateCharacterDraft } = await import('../src/lib/rules/finalization.ts');
const { projectCharacterSheet } = await import('../src/lib/character-sheet-projection.ts');
const { normalizeCharacterDraftForStorage } = await import('../src/lib/import-character-creator.ts');
const { createLibraryEntry, exportCharacter, importCharacter } = await import('../src/lib/character-library.ts');
const { generatePreset } = await import('../src/lib/rules/preset-generation.ts');

const trait = name => {
  const found = data.traits.find(entry => entry.trait === name);
  assert.ok(found, name);
  return found;
};
const navigation = trait('Navigation X');
const trained = trait('Trained > Type');
const entry = (definition = navigation, fields = {}) => ({
  catalogId: definition.catalogId, level: 0,
  baseSkillpointsSpent: Math.floor(definition.im / 2), monthsTrained: definition.im / 2,
  sessionId: 'session-1', sessionType: 'Storytelling', narrative: 'Practiced under a mentor.', ...fields,
});
function draftWith(entries = [entry()]) {
  const draft = createEmptyCharacterDraft();
  draft.intrinsics.attributes = ['CCA', 'RCA', 'REF', 'INT', 'KNO', 'PRE', 'POW', 'STR', 'FOR'].map(name => ({ name, base: 7, adjustments: [] }));
  draft.background.ageYears = 24;
  draft.zeroRatedSkills = { characterKind: 'Pivoton', entries };
  return draft;
}

test('costs and allowances match the Core and Sarna Len rules', () => {
  assert.deepEqual([1,2,3,4,5].map(zeroRatedSkillCost), [
    {baseSkillpoints:0,months:0.5}, {baseSkillpoints:1,months:1},
    {baseSkillpoints:1,months:1.5}, {baseSkillpoints:2,months:2}, {baseSkillpoints:2,months:2.5},
  ]);
  assert.deepEqual([-4,-2,0,2].map(dm => maximumZeroRatedSkills(dm, dm-1)), [1,1,3,5]);
  assert.equal(maximumZeroRatedSkills(1,2), 5);
});

test('explicit records appear on the sheet but not in the creation budget or positive Skill calculations', () => {
  const draft = draftWith([entry(), entry(trained, { scope: 'Mail' })]);
  const baseline = structuredClone(draft); delete baseline.zeroRatedSkills;
  const result = inspectZeroRatedSkills(draft, data);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.terms.map(term => term.text), ['!Navigation', '!Trained > Mail']);
  assert.equal(result.maximum, 3);
  assert.deepEqual(compressedCapabilities(draft,data), compressedCapabilities(baseline,data));
  assert.deepEqual(skillpointBudget(draft,data), skillpointBudget(baseline,data));
  assert.deepEqual(tradeRankQualification(draft,data), tradeRankQualification(baseline,data));
  const sheet = projectCharacterSheet(draft,data);
  assert.ok(sheet.history.skillTerms.some(term => term.text === '!Navigation'));
  assert.ok(sheet.history.skillTerms.some(term => term.text === '!Trained > Mail'));
  assert.equal(sheet.history.traits, projectCharacterSheet(baseline,data).history.traits);
  assert.deepEqual(sheet.performance, projectCharacterSheet(baseline,data).performance);
});

test('structured backups and storage preserve explicit zero and actual training credit', () => {
  const draft = draftWith([entry(navigation,{sessionType:'Downtime',monthsTrained:0.25})]);
  draft.creation = {version:1,presetId:null,locks:[],seed:0,sequence:0};
  const saved = normalizeCharacterDraftForStorage(draft);
  const imported = importCharacter(JSON.parse(JSON.stringify(exportCharacter(createLibraryEntry(saved))))).draft;
  assert.deepEqual(imported.zeroRatedSkills, draft.zeroRatedSkills);
  assert.equal(imported.zeroRatedSkills.entries[0].level, 0);
  assert.match(inspectZeroRatedSkills(imported,data).warnings.join(' '), /GM Fiat/);
  assert.equal(migrateCharacterDraft(createEmptyCharacterDraft()).zeroRatedSkills, undefined);
  assert.deepEqual(migrateCharacterDraft(JSON.parse(JSON.stringify(draft))).zeroRatedSkills, draft.zeroRatedSkills);
});

test('creation cannot assign zero or convert a positive purchase to Familiarization', () => {
  let draft = createEmptyCharacterDraft();
  draft = addAdditionalSkill(draft,navigation.catalogId,data);
  const selection = draft.proficiencies.additionalSkills[0];
  assert.equal(selection.level, 1);
  assert.equal(updateAdditionalSkill(draft,selection.id,{level:0}), draft);
  draft.proficiencies.additionalSkills[0].level = 0;
  assert.throws(() => migrateCharacterDraft(draft), /Zero-rated Skills/);
  assert.ok(validateCharacterDraft(draft,data).issues.some(issue => issue.severity === 'error' && issue.stepTitle === 'Zero-rated Skills'));
  const record = draftWith();
  assert.throws(() => generatePreset(record,data,{presetId:'unused'}), /acquired during play/);
  const legacy = createEmptyCharacterDraft();
  legacy.proficiencies.importedCapabilities = [{id:'old',name:'Navigation',level:0,source:'player'}];
  const migrated = migrateCharacterDraft(legacy);
  assert.equal(migrated.proficiencies.importedCapabilities[0].level,1);
  assert.equal(migrated.zeroRatedSkills,undefined);
  legacy.proficiencies.importedCapabilities[0].name = '!Navigation';
  assert.throws(() => migrateCharacterDraft(legacy), /Zero-rated Skills/);
});

test('malformed records, duplicate entries, missing scope and positive overlap are not valid awards', () => {
  const invalid = draftWith();
  invalid.zeroRatedSkills.characterKind = 'Minor NPC';
  assert.throws(() => migrateCharacterDraft(invalid), /eligible character/);
  for (const patch of [{level:1},{baseSkillpointsSpent:-1},{monthsTrained:-1},{specializationRanks:{Mail:1}},{sessionType:'Fast-tracking'}]) {
    assert.throws(() => migrateCharacterDraft(draftWith([entry(navigation,patch)])), /explicit in-play training/);
  }
  const missing = inspectZeroRatedSkills(draftWith([entry(trained)]),data);
  assert.match(missing.errors.join(' '), /required Type/);
  const dup = inspectZeroRatedSkills(draftWith([entry(),entry()]),data);
  assert.match(dup.errors.join(' '), /duplicate/);
  assert.equal(dup.terms.length,1);
  const overlap = draftWith();
  overlap.proficiencies.granted.push({id:'positive',catalogId:navigation.catalogId,name:navigation.trait,source:'trade',level:1});
  assert.match(inspectZeroRatedSkills(overlap,data).errors.join(' '), /positive Skill Level/);
  assert.equal(inspectZeroRatedSkills(overlap,data).terms.length,0);
  const scoped = draftWith([entry(trained,{scope:'Mail'})]);
  scoped.proficiencies.granted.push({id:'positive',catalogId:trained.catalogId,name:trained.trait,source:'trade',level:1,specialization:'Plate'});
  assert.equal(inspectZeroRatedSkills(scoped,data).errors.length,0);
});

test('an Attribute reduction may leave existing records over the allowance without erasing them', () => {
  const draft = draftWith([entry(), entry(trained,{scope:'Mail'})]);
  draft.intrinsics.attributes.filter(a => a.name === 'KNO' || a.name === 'INT').forEach(a => a.base = 3);
  const result = inspectZeroRatedSkills(draft,data);
  assert.equal(result.maximum,1);
  assert.equal(result.terms.length,2);
  assert.match(result.warnings.join(' '), /exceed the allowance/);
  assert.equal(draft.zeroRatedSkills.entries.length,2);
});
