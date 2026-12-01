import './test-typescript-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { default: data } = await import('../src/data/index.ts');
const { createEmptyCharacterDraft } = await import('../src/lib/character-draft.ts');
const { compressedCapabilities, combinedGrantedTraits } = await import('../src/lib/rules/proficiencies.ts');

function draftWith(grants) {
  const draft = createEmptyCharacterDraft();
  draft.proficiencies.granted = grants.map((grant, i) => ({ id: 'fixture-' + i, source: 'heritage', ...grant }));
  return draft;
}

test('ordinary duplicate levels do not depend on grant order', () => {
  for (const levels of [[1,1,4], [4,1,1], [1,4,1]]) {
    const draft = draftWith(levels.map(level => ({name:'Barter X',level})));
    assert.equal(compressedCapabilities(draft,data)[0].level,6);
    assert.equal(combinedGrantedTraits(draft,data)[0].level,6);
  }
});

test('different weapon choices preserve specialties without increasing base level', () => {
  const draft = draftWith(['Axes','Swords','Spears','Daggers & Knives'].map((specialization,i) => ({name:'Expert X > Weapon',level:[1,4,2,2][i],specialization})));
  const result = compressedCapabilities(draft,data)[0];
  assert.equal(result.level,4);
  assert.equal(combinedGrantedTraits(draft,data).length,4);
  assert.equal(Object.keys(result.specializations).length,4);
});

test('unresolved weapon choices are not duplicates', () => {
  const draft = draftWith([1,4,2,2].map(level => ({name:'Expert X > Weapon',level})));
  assert.equal(compressedCapabilities(draft,data)[0].level,4);
  assert.equal(combinedGrantedTraits(draft,data).length,4);
});

test('same specialization combines deterministically', () => {
  const draft = draftWith([1,1,4].map(level => ({name:'Expert X > Weapon',level,specialization:'Swords'})));
  assert.equal(compressedCapabilities(draft,data)[0].level,6);
  assert.equal(combinedGrantedTraits(draft,data)[0].level,6);
});
