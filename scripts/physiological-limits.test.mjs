import './test-typescript-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const {default:data}=await import('../src/data/index.ts');
const {humanPhysiologicalLimits}=await import('../src/lib/rules/properties.ts');

test('Human physiological reference values use actual turns and hours',()=>{
 for(const [fort,gaspTurns,sleepHours] of [[1,1,13],[4,1,14],[7,3,16],[10,6,18],[13,12,19],[16,25,21],[19,50,22]])
  assert.deepEqual(humanPhysiologicalLimits(fort,data),{gaspTurns,sleepHours});
});
test('only the higher relevant training bonus applies',()=>{
 assert.deepEqual(humanPhysiologicalLimits(7,data,{athletics:3,swim:2}),{gaspTurns:6,sleepHours:16});
 assert.deepEqual(humanPhysiologicalLimits(10,data,{athletics:2,swim:3}),{gaspTurns:12,sleepHours:18});
});
test('Concern Degrees reduce Sleep Limit without reducing resting Gasp reference',()=>{
 assert.deepEqual(humanPhysiologicalLimits(7,data,{wearinessDegrees:5}),{gaspTurns:3,sleepHours:11});
 assert.equal(humanPhysiologicalLimits(7,data,{stressDegrees:1,wearinessDegrees:1}).sleepHours,14);
 assert.equal(humanPhysiologicalLimits(19,data,{stressDegrees:2,wearinessDegrees:2}).sleepHours,18);
 assert.equal(humanPhysiologicalLimits(7,data,{wearinessDegrees:16}).sleepHours,0);
 assert.equal(humanPhysiologicalLimits(7,data,{wearinessDegrees:30}).sleepHours,-14);
});

const {calculateProperties,syncProperties,effectiveTraitLevel}=await import('../src/lib/rules/properties.ts');
const {createEmptyCharacterDraft}=await import('../src/lib/character-draft.ts');
const {generatePreset,mechanicalPresets,normalizeGeneratedDraft}=await import('../src/lib/rules/preset-generation.ts');
const {setPml,setPmlVirtuosityChoice}=await import('../src/lib/rules/proficiencies.ts');

test('Infatigible uses R10 scalar and leaves resting Gasp Limit unchanged',()=>{
 for(const [level,hours] of [[0,16],[1,18],[2,21],[3,26],[4,31],[5,36],[6,46],[7,56],[8,66],[9,86],[10,106]])
  assert.deepEqual(humanPhysiologicalLimits(7,data,{infatigible:level}),{gaspTurns:3,sleepHours:hours});
 assert.equal(humanPhysiologicalLimits(19,data,{infatigible:3,stressDegrees:1,wearinessDegrees:2}).sleepHours,29);
});

test('Infatigible is selectable at a PML milestone and updates the derived sheet',()=>{
 const trait=data.traits.find(t=>t.trait==='v-Infatigible X');
 assert.ok(trait?.isVirtuosity && trait.isSkill && !trait.isDisability);
 assert.equal(trait.im,5);
 const preset=mechanicalPresets(data).find(p=>p.name==='Wizard > Necromancer');
 const human=data.species.flatMap(f=>f.groups).find(g=>g.name==='Human');
 const before=generatePreset(normalizeGeneratedDraft(createEmptyCharacterDraft(),data),data,{presetId:preset.id,speciesId:human.catalogId});
 const eligible=setPml(before,4,data);
 const baseline=calculateProperties(eligible,data);
 assert.equal(baseline.species,'Human');
 const selected=setPmlVirtuosityChoice(eligible,4,trait.catalogId,data);
 assert.equal(effectiveTraitLevel(selected,'v-Infatigible'),1);
 const after=calculateProperties(selected,data);
 assert.equal(after.sleepHours,baseline.sleepHours+2);
 assert.equal(after.gaspTurns,baseline.gaspTurns);
 assert.equal(syncProperties(selected,data).properties.calculated.SleepLimitHours,after.sleepHours);
 assert.equal(effectiveTraitLevel(eligible,'v-Infatigible'),0);
 const removed=setPml(selected,1,data);
 assert.equal(effectiveTraitLevel(removed,'v-Infatigible'),0);
 assert.equal(calculateProperties(removed,data).sleepHours,calculateProperties(before,data).sleepHours);
});
