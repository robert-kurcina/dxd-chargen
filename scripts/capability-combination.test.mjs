import './test-typescript-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { default: data } = await import('../src/data/index.ts');
const { createEmptyCharacterDraft } = await import('../src/lib/character-draft.ts');
const { compressedCapabilities, combinedGrantedTraits, grantedTalentLimitIssues, assessProficiencyStep, skillpointBudget } = await import('../src/lib/rules/proficiencies.ts');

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

test('duplicate Talent excess is reviewed without silently changing grants or budget',()=>{
 const draft=draftWith([{name:'Barter X',level:2},{name:'Barter X',level:2}]);
 draft.background.ageYears=24;
 const before=structuredClone(draft);
 const issues=grantedTalentLimitIssues(draft,data);
 assert.equal(issues.length,1);
 assert.equal(issues[0].level,3);
 assert.equal(issues[0].limit,2);
 assert.match(assessProficiencyStep('proficiencies-granted-skills-traits-talents',draft,data).messages.join(' '),/GM review/);
 assert.equal(compressedCapabilities(draft,data)[0].level,3);
 assert.equal(skillpointBudget(draft,data).spent,0);
 assert.deepEqual(draft,before);
});
test('explicit high grant and distinct specialties do not manufacture duplicate review',()=>{
 assert.equal(grantedTalentLimitIssues(draftWith([{name:'Barter X',level:4}]),data).length,0);
 const draft=draftWith([{name:'Expert X > Weapon',level:4,specialization:'Swords'},{name:'Expert X > Weapon',level:2,specialization:'Axes'}]);
 assert.equal(grantedTalentLimitIssues(draft,data).length,0);
});
test('professional source can support a duplicate within its limit',()=>{
 const draft=draftWith([{name:'Barter X',level:2,source:'trade'},{name:'Barter X',level:2}]);
 assert.equal(grantedTalentLimitIssues(draft,data).length,0);
});

test('actual Trait Levels stop at 9 for single and combined grants',()=>{
 for(const levels of [[10],[9,1],[8,1,1]]) {
  const draft=draftWith(levels.map(level=>({name:'Barter X',level})));
  assert.equal(compressedCapabilities(draft,data)[0].level,9);
  assert.equal(combinedGrantedTraits(draft,data)[0].level,9);
  assert.equal(draft.proficiencies.granted[0].level,levels[0]);
 }
});
test('purchase editing caps the requested Trait Level without changing unrelated ratings',async()=>{
 const {updateAdditionalSkill,specializationRequirement}=await import('../src/lib/rules/proficiencies.ts');
 const draft=draftWith([]);
 draft.proficiencies.additionalSkills=[{id:'purchase',source:'player',name:'Barter X',level:1,purchaseMode:'increment'}];
 assert.equal(updateAdditionalSkill(draft,'purchase',{level:12}).proficiencies.additionalSkills[0].level,9);
 const poison=specializationRequirement({id:'p',source:'player',name:'Poison X > Type',level:1},draft,data);
 assert.equal(poison.qualifierLabel,'Substance');
 assert.deepEqual(poison.qualifierOptions,['Ashbloom','Blackroot','Dread Lotus','Dreamthorn','Silverthorn']);
 assert.ok(!specializationRequirement({id:'s',source:'player',name:'Poisons X > Type',level:1},draft,data).qualifierOptions.includes('Blackroot'));
 assert.ok(data.traits.some(t=>t.trait==='Regeneration X'&&t.isGenetic&&!t.isVirtuosity));
 assert.ok(data.itemWeapons.some(w=>w.traits?.includes('Manastore 10')));
});
