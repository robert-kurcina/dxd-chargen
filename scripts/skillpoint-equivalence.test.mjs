import './test-typescript-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const { default: data } = await import('../src/data/index.ts');
const { createEmptyCharacterDraft } = await import('../src/lib/character-draft.ts');
const { skillpointBudget } = await import('../src/lib/rules/proficiencies.ts');
const { buildHeritageGrantedSelections } = await import('../src/lib/rules/background.ts');

test('package grants and author calibration do not fund the creation Skillpoint pool', () => {
  const draft = createEmptyCharacterDraft();
  draft.background.ageYears = 20;
  draft.background.ageGroup = 'Young Adult';
  draft.background.environHeritageId = 'heritage-environs-badlands';
  draft.background.societalHeritageId = 'heritage-society-tribal';
  draft.background.culturalHeritageId = 'heritage-culture-nomadic';
  draft.proficiencies.pml = 1;
  draft.intrinsics.tradeRank = 1;
  const before = skillpointBudget(draft, data);
  assert.equal(before.available, 20);
  draft.proficiencies.granted = buildHeritageGrantedSelections(draft, data);
  assert.ok(draft.proficiencies.granted.length > 0);
  assert.deepEqual(skillpointBudget(draft, data), before);
  const altered = structuredClone(data);
  for (const pkg of altered.heritagePackages) {
    pkg.skillpointEquivalence = 999;
    for (const grant of pkg.grants) {
      grant.authorCalibration.skillpoints = 999;
    }
  }
  assert.deepEqual(skillpointBudget(draft, altered), before);
  draft.proficiencies.pml = 3;
  draft.intrinsics.tradeRank = 2;
  assert.equal(skillpointBudget(draft, altered).available, 50);
});
