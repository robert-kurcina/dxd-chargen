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

test('Regeneration and v-Regenerate give a separate non-stacking Recovery decal',()=>{
 const preset=mechanicalPresets(data).find(p=>p.name==='Wizard > Necromancer');
 const human=data.species.flatMap(f=>f.groups).find(g=>g.name==='Human');
 const draft=generatePreset(normalizeGeneratedDraft(createEmptyCharacterDraft(),data),data,{presetId:preset.id,speciesId:human.catalogId});
 const matches=s=>/^(?:v-Regenerate|Regeneration)(?: X)?$/i.test(s.name);
 for(const key of ['granted','additionalSkills']) draft.proficiencies[key]=draft.proficiencies[key].filter(s=>!matches(s));
 draft.background.disabilities=draft.background.disabilities.filter(s=>!matches(s));
 const base=calculateProperties(draft,data);
 const withTraits=(...traits)=>{
  const next=structuredClone(draft);
  next.proficiencies.granted.push(...traits.map(([name,level],i)=>({id:'regen-'+i,source:'heritage',name,level})));
  return next;
 };
 const genetic=calculateProperties(withTraits(['Regeneration X',3]),data);
 const magical=calculateProperties(withTraits(['v-Regenerate X',2]),data);
 const both=calculateProperties(withTraits(['Regeneration X',3],['v-Regenerate X',2]),data);
 assert.equal(genetic.recovery,base.recovery);
 assert.equal(magical.recovery,base.recovery);
 assert.equal(both.recovery,base.recovery);
 assert.deepEqual([genetic,magical,both].map(c=>c.adjustments.filter(a=>a.target==='Recovery Rate').map(a=>a.amount)),[[3],[2],[3]]);
 assert.equal(both.attentiveRegenerationBonus,2*(draft.proficiencies.pml??1));
 assert.equal(both.hitpoints,base.hitpoints);
 assert.equal(syncProperties(withTraits(['Regeneration X',3]),data).properties.calculated.Recovery,genetic.recovery);
});

test('Calculated Trait levels distinguish purchased increments from duplicate grants',()=>{
 const draft=createEmptyCharacterDraft();
 draft.proficiencies.granted=[{id:'g1',name:'Grit X',level:2,source:'heritage'},{id:'g2',name:'Grit X',level:1,source:'trade'},{id:'g0',name:'Grit X',level:0,source:'trade'}];
 draft.proficiencies.additionalSkills=[{id:'p1',name:'Grit X',level:3,source:'player',purchaseMode:'increment'}];
 assert.equal(effectiveTraitLevel(draft,'Grit'),6);
 draft.proficiencies.additionalSkills[0].level=9;
 assert.equal(effectiveTraitLevel(draft,'Grit'),9);
});

test('Intrinsic and Skill Sprint contribute separately to situational MOV',()=>{
 const preset=mechanicalPresets(data).find(p=>p.name==='Wizard > Necromancer');
 const human=data.species.flatMap(f=>f.groups).find(g=>g.name==='Human');
 const draft=generatePreset(normalizeGeneratedDraft(createEmptyCharacterDraft(),data),data,{presetId:preset.id,speciesId:human.catalogId});
 const isSprint=s=>/^Sprint(?: X)?(?: >.*)?$/i.test(s.name);
 for(const key of ['granted','additionalSkills']) draft.proficiencies[key]=draft.proficiencies[key].filter(s=>!isSprint(s));
 draft.background.disabilities=draft.background.disabilities.filter(s=>!isSprint(s));
 const base=calculateProperties(draft,data);
 draft.proficiencies.granted.push({id:'native-sprint',name:'Sprint X',level:5,source:'species'});
 draft.proficiencies.additionalSkills.push({id:'trained-sprint',name:'Sprint X',level:9,source:'player',purchaseMode:'increment'});
 const result=calculateProperties(draft,data);
 assert.equal(result.intrinsicSprint,5);
 assert.equal(result.skilledSprint,9);
 assert.equal(result.sprintMovBonus,8);
 assert.equal(result.mov,base.mov);
 assert.equal(result.run,base.run);
 assert.equal(result.jog,base.jog);
 assert.equal(result.endurance,base.endurance);
 assert.equal(result.adjustments.find(a=>a.target==='Endurance'&&a.source==='Sprint').amount,14);
});

test('Tall and Lumbering adjust Agility Index without changing MOV',()=>{
 const preset=mechanicalPresets(data).find(p=>p.name==='Wizard > Necromancer');
 const human=data.species.flatMap(f=>f.groups).find(g=>g.name==='Human');
 const draft=generatePreset(normalizeGeneratedDraft(createEmptyCharacterDraft(),data),data,{presetId:preset.id,speciesId:human.catalogId});
 const matches=s=>/^\[?(?:Tall|Lumbering)(?: X)?\]?$/i.test(s.name);
 for(const key of ['granted','additionalSkills']) draft.proficiencies[key]=draft.proficiencies[key].filter(s=>!matches(s));
 draft.background.disabilities=draft.background.disabilities.filter(s=>!matches(s));
 const before=calculateProperties(draft,data);
 draft.proficiencies.granted.push({id:'tall-test',name:'Tall X',level:5,source:'species'});
 const tall=calculateProperties(draft,data);
 assert.equal(tall.agilityIndex,before.agilityIndex+2);
 draft.proficiencies.granted.push({id:'lumbering-test',name:'[Lumbering X]',level:2,source:'species'});
 const both=calculateProperties(draft,data);
 assert.equal(both.agilityIndex,before.agilityIndex-4);
 assert.equal(both.mov,before.mov);
});

test('Mixed Leap sources retain conditional learned Jump bonus',()=>{
 const preset=mechanicalPresets(data).find(p=>p.name==='Wizard > Necromancer');
 const human=data.species.flatMap(f=>f.groups).find(g=>g.name==='Human');
 const draft=generatePreset(normalizeGeneratedDraft(createEmptyCharacterDraft(),data),data,{presetId:preset.id,speciesId:human.catalogId});
 const matches=s=>/^Leap(?: X)?$/i.test(s.name);
 for(const key of ['granted','additionalSkills']) draft.proficiencies[key]=draft.proficiencies[key].filter(s=>!matches(s));
 draft.background.disabilities=draft.background.disabilities.filter(s=>!matches(s));
 const before=calculateProperties(draft,data);
 draft.proficiencies.granted.push({id:'genetic-leap-test',name:'Leap X',level:3,source:'species'});
 draft.proficiencies.additionalSkills.push({id:'learned-leap-test',name:'Leap X',level:6,source:'player',purchaseMode:'increment'});
 const mixed=calculateProperties(draft,data);
 assert.equal(mixed.geneticLeap,3);
 assert.equal(mixed.conditionalLeap,2);
 assert.equal(mixed.upward,before.upward);
});

test('Respiration Adaptation and Weakness adjust Gasp Turns once without changing Sleep Limit',()=>{
 const preset=mechanicalPresets(data).find(p=>p.name==='Wizard > Necromancer');
 const human=data.species.flatMap(f=>f.groups).find(g=>g.name==='Human');
 const draft=generatePreset(normalizeGeneratedDraft(createEmptyCharacterDraft(),data),data,{presetId:preset.id,speciesId:human.catalogId});
 const matches=s=>/^(?:v-Adaptation|\[?Weakness)(?: X)?(?: >.*)?$/i.test(s.name);
 for(const key of ['granted','additionalSkills']) draft.proficiencies[key]=draft.proficiencies[key].filter(s=>!matches(s));
 draft.background.disabilities=draft.background.disabilities.filter(s=>!matches(s));
 const base=calculateProperties(draft,data);
 draft.proficiencies.granted.push({id:'cold-test',name:'v-Adaptation X > Type',level:3,source:'species',specialization:'Cold'});
 assert.equal(calculateProperties(draft,data).gaspTurns,base.gaspTurns);
 draft.proficiencies.granted.push({id:'resp-test',name:'v-Adaptation X > Type',level:3,source:'species',specialization:'Respiration'});
 const adapted=calculateProperties(draft,data);
 assert.equal(adapted.gaspTurns,base.gaspTurns+3);
 assert.equal(adapted.sleepHours,base.sleepHours);
 draft.background.disabilities.push({id:'resp-weak-test',name:'[Weakness X > Type]',level:2,source:'player',specialization:'Respiration'});
 assert.equal(calculateProperties(draft,data).gaspTurns,base.gaspTurns+1);
});

test('Nimble offers a situational Agility increase without changing recorded Agility',()=>{
 const preset=mechanicalPresets(data).find(p=>p.name==='Wizard > Necromancer');
 const human=data.species.flatMap(f=>f.groups).find(g=>g.name==='Human');
 const draft=generatePreset(normalizeGeneratedDraft(createEmptyCharacterDraft(),data),data,{presetId:preset.id,speciesId:human.catalogId});
 const matches=s=>/^Nimble(?: X)?$/i.test(s.name);
 for(const key of ['granted','additionalSkills']) draft.proficiencies[key]=draft.proficiencies[key].filter(s=>!matches(s));
 draft.background.disabilities=draft.background.disabilities.filter(s=>!matches(s));
 const base=calculateProperties(draft,data);
 draft.proficiencies.granted.push({id:'nimble-test',name:'Nimble X',level:3,source:'species'});
 const nimble=calculateProperties(draft,data);
 assert.equal(nimble.agilityIndex,base.agilityIndex);
 assert.equal(nimble.nimbleAgilityBonus,3);
});
