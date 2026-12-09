import './test-typescript-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { default: data } = await import('../src/data/index.ts');
const { createEmptyCharacterDraft, migrateCharacterDraft } = await import('../src/lib/character-draft.ts');
const { normalizeCharacterDraftForStorage } = await import('../src/lib/import-character-creator.ts');
const { projectCharacterSheet } = await import('../src/lib/character-sheet-projection.ts');
const { parseTrait } = await import('../src/lib/character-logic.ts');
const { addFamiliarSkill, removeFamiliarSkill, familiarSkillEligible, familiarSkillSelfTaught, familiarSkillLimit, familiarSkillIssue, compressedCapabilities, skillpointBudget, addAdditionalSkill, capabilityDispositionCounts, specializationRanksForSelection, importedCapabilityReconciliation } = await import('../src/lib/rules/proficiencies.ts');

const barter = data.traits.find(t => t.trait === 'Barter X');
const eligible = data.traits.filter(familiarSkillEligible);
const input = { acquisition: 'collaborator', sourceDetail: 'Companion subject Level 3; GM approved', trainingMonths: 1, specialization: 'Trade', confirmedInPlay: true };

test('absent, Familiar, and Trained are distinct; Familiarity does not spend creation Skillpoints', () => {
  const empty = createEmptyCharacterDraft();
  assert.ok(barter && familiarSkillEligible(barter));
  assert.equal(compressedCapabilities(empty, data).length, 0);
  const draft = addFamiliarSkill(empty, barter.catalogId, input, data);
  const [capability] = compressedCapabilities(draft, data);
  assert.equal(capability.level, 0);
  assert.match(capability.display, /^!Barter/);
  assert.deepEqual(capability.specializations, {});
  assert.equal(draft.proficiencies.familiarSkills[0].baseSkillpoints, 0);
  assert.equal(skillpointBudget(draft, data).spent, skillpointBudget(empty, data).spent);
  assert.deepEqual(capabilityDispositionCounts(draft, data), capabilityDispositionCounts(empty, data));
  assert.equal(parseTrait('!Barter').level, 0);
  assert.equal(parseTrait('Barter').level, 1);
  assert.equal(parseTrait('Barter 2').level, 2);
  assert.equal(addFamiliarSkill(draft, barter.catalogId, input, data), draft);
  assert.equal(addAdditionalSkill(draft, barter.catalogId, data), draft);
  const dropped = removeFamiliarSkill(draft, draft.proficiencies.familiarSkills[0].id);
  assert.equal(compressedCapabilities(dropped, data).length, 0);
  assert.equal(compressedCapabilities(addAdditionalSkill(empty, barter.catalogId, data), data)[0].level, 1);
});

test('Familiarity enforces IM eligibility, explicit in-play approval, self-taught exception, and capacity', () => {
  const empty = createEmptyCharacterDraft();
  const invalid = data.traits.find(t => t.isSkill && Number(t.im) >= 3);
  assert.ok(invalid);
  assert.equal(addFamiliarSkill(empty, invalid.catalogId, input, data), empty);
  assert.equal(addFamiliarSkill(empty, barter.catalogId, {...input, confirmedInPlay:false}, data), empty);
  const self = eligible.find(familiarSkillSelfTaught);
  const nonself = eligible.find(t => !familiarSkillSelfTaught(t));
  assert.ok(self && nonself);
  assert.equal(addFamiliarSkill(empty, nonself.catalogId, {...input, acquisition:'self-taught'}, data), empty);
  assert.notEqual(addFamiliarSkill(empty, self.catalogId, {...input, acquisition:'self-taught'}, data), empty);
  let full = empty;
  for (const trait of eligible.slice(0, familiarSkillLimit(empty))) full = addFamiliarSkill(full, trait.catalogId, input, data);
  assert.equal(full.proficiencies.familiarSkills.length, familiarSkillLimit(empty));
  assert.match(familiarSkillIssue(full, eligible[familiarSkillLimit(empty)].catalogId, input, data), /Maximum/);
});

test('recorded scope grants no specialization rank and survives save/load and sheet projection', () => {
  const trait = eligible.find(t => Number(t.im) === 2);
  assert.ok(trait);
  const draft = addFamiliarSkill(createEmptyCharacterDraft(), trait.catalogId, input, data);
  const record = draft.proficiencies.familiarSkills[0];
  assert.equal(record.baseSkillpoints, 1);
  assert.deepEqual(specializationRanksForSelection(record, draft, data), {});
  const saved = normalizeCharacterDraftForStorage(draft);
  const loaded = migrateCharacterDraft(JSON.parse(JSON.stringify(saved)));
  assert.deepEqual(loaded.proficiencies.familiarSkills, draft.proficiencies.familiarSkills);
  const cap = compressedCapabilities(loaded, data)[0];
  assert.equal(cap.level, 0);
  const history = projectCharacterSheet(loaded, data).history;
  assert.ok([history.skills, history.languages].some(text => text.includes(cap.display)));
  loaded.proficiencies.importedCapabilities = [{ ...record, id: 'imported', name: '!' + cap.name }];
  assert.equal(importedCapabilityReconciliation(loaded, data)[0].status, 'match');
});
