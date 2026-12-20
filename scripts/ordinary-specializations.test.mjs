import './test-typescript-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const { default: data } = await import('../src/data/index.ts');
const { createEmptyCharacterDraft, migrateCharacterDraft } = await import('../src/lib/character-draft.ts');
const { specializationRequirement, specializationIssue, specializationRanksForSelection, specializationEditingRequirement, syncOrdinarySpecializationDefaults, compressedCapabilities, setGrantSpecializationRanks, skillpointBudget } = await import('../src/lib/rules/proficiencies.ts');
const { projectCharacterSheet } = await import('../src/lib/character-sheet-projection.ts');
const { resolvedQualifier, setGrantSpecialization, updateAdditionalSkill } = await import('../src/lib/rules/proficiencies.ts');

test('clearing a dropdown preserves ranks and stays cleared across default sync and reload', () => {
  const poison = { id: 'poison', name: 'Poison X > Type', source: 'player', level: 4, specialization: 'Dread Lotus' };
  const riding = { id: 'riding', name: 'Riding X > Type', source: 'trade', level: 2, specialization: 'Horse' };
  let draft = createEmptyCharacterDraft();
  draft.proficiencies.granted = [riding];
  draft.proficiencies.additionalSkills = [poison];
  draft.proficiencies.importedCapabilities = [{ ...poison, id: 'import-poison', specialization: '' }];
  assert.equal(resolvedQualifier(poison, draft, data), 'Dread Lotus');
  draft = updateAdditionalSkill(draft, poison.id, { specialization: '' });
  draft = setGrantSpecialization(draft, riding.id, '');
  draft = syncOrdinarySpecializationDefaults(migrateCharacterDraft(JSON.parse(JSON.stringify(draft))), data);
  const { granted, additionalSkills, importedCapabilities } = draft.proficiencies;
  for (const row of [granted[0], additionalSkills[0], importedCapabilities[0]]) {
    assert.equal(resolvedQualifier(row, draft, data), null);
    assert.ok(specializationIssue(row, draft, data));
  }
  assert.equal(additionalSkills[0].level, 4);
  assert.equal(importedCapabilities[0].level, 4);
  draft = setGrantSpecialization(draft, riding.id, 'Horse');
  assert.equal(resolvedQualifier(riding, draft, data), 'Horse');
});
const herbal = (patch = {}) => ({ id:'herbal', name:'Herbalism X > Environ', catalogId:'trait-herbalism-x-environ', source:'player', level:4, ...patch });

test('a reference review survives reload and expires when either rank changes', async () => {
  const { importReviews, assessProficiencyStep } = await import('../src/lib/rules/proficiencies.ts');
  const step = 'proficiencies-imported-traits-skills-talents';
  const draft = createEmptyCharacterDraft();
  draft.proficiencies.granted = [{ id: 'grant', name: 'Climb X', source: 'trade', level: 1 }];
  draft.proficiencies.importedCapabilities = [{ id: 'old', name: 'Climb X', source: 'player', level: 3 }];
  const before = skillpointBudget(draft, data);
  assert.equal(assessProficiencyStep(step, draft, data).status, 'warning');
  draft.proficiencies.importReviews = { old: { comparison: importReviews(draft, data)[0].comparison, note: 'Historical rank' } };
  const saved = migrateCharacterDraft(JSON.parse(JSON.stringify(draft)));
  assert.equal(assessProficiencyStep(step, saved, data).status, 'complete');
  assert.equal(importReviews(saved, data)[0].note, 'Historical rank');
  assert.deepEqual(skillpointBudget(saved, data), before);
  saved.proficiencies.granted[0].level = 2;
  assert.equal(assessProficiencyStep(step, saved, data).status, 'warning');
  saved.proficiencies.granted[0].level = 1;
  saved.proficiencies.importedCapabilities[0].level = 4;
  assert.equal(assessProficiencyStep(step, saved, data).status, 'warning');
});

test('Expert uses one weapon qualifier at every rank and preserves extra saved choices for review', () => {
  const draft = createEmptyCharacterDraft();
  for (const label of ['Weapon', 'Technical Weapon']) {
    for (const level of [1, 2, 9]) {
      const row = { id: 'expert', name: 'Expert X > ' + label, source: 'trade', level };
      const req = specializationEditingRequirement(row, draft, data);
      assert.equal(req.qualifierLabel, label);
      assert.ok(req.qualifierOptions.includes('Swords'));
      assert.equal(req.specializationMaximum, 0);
      assert.deepEqual(req.specializationOptions, []);
      assert.ok(specializationIssue(row, draft, data));
      draft.proficiencies.grantSpecializations[row.id] = 'Swords';
      assert.equal(specializationIssue(row, draft, data), null);
      assert.deepEqual(specializationRanksForSelection(row, draft, data), { Swords: 1 });
      const old = { ...row, specializationRanks: { Axes: 1 } };
      assert.match(specializationIssue(old, draft, data), /excess/);
      assert.deepEqual(old.specializationRanks, { Axes: 1 });
      delete draft.proficiencies.grantSpecializations[row.id];
    }
  }
});

test('Camilla: missing historical specialization defaults to Swamp without raising a validation warning', () => {
  const raw = migrateCharacterDraft(JSON.parse(readFileSync(new URL('../data/characters/87fcb323-camilla/character.json', import.meta.url))));
  const draft = syncOrdinarySpecializationDefaults(raw, data);
  const entry = draft.proficiencies.importedCapabilities.find(x=>x.id==='import-herbalism');
  assert.equal(entry.level, 4);
  assert.deepEqual(entry.specializationRanks, { Swamp:1 });
  assert.equal(specializationIssue(entry,draft,data), null);
  const term = projectCharacterSheet(draft,data).history.skillTerms.find(x=>x.text.startsWith('Herbalism'));
  assert.deepEqual(term, {text:'Herbalism 4 > Swamp',unresolved:false});
  assert.equal(syncOrdinarySpecializationDefaults(draft,data), draft);
  assert.deepEqual(skillpointBudget(draft,data),skillpointBudget(raw,data));
});

test('ordinary specialization assignments from zero to X are valid; repeated and excess choices are not', () => {
  const draft = createEmptyCharacterDraft();
  const req = specializationRequirement(herbal(),draft,data);
  assert.equal(req.specializationMinimum,0);
  assert.equal(req.specializationMaximum,4);
  const names=['Swamp','Forests','Hills','Marsh','Coastal'];
  for(let n=0;n<=5;n++) {
    const entry=herbal({specializationRanks:Object.fromEntries(names.slice(0,n).map(name=>[name,1]))});
    assert.equal(specializationIssue(entry,draft,data)===null,n<=4);
  }
  assert.match(specializationIssue(herbal({specializationRanks:{Swamp:2}}),draft,data),/distinct/);
  assert.match(specializationIssue(herbal({specializationRanks:{Swamp:1,swamp:1}}),draft,data),/distinct/);
  const science={id:'sci',name:'Science X > Field',source:'player',level:4,specializationRanks:{Chemistry:1,Biology:1}};
  assert.equal(specializationRequirement(science,draft,data).specializationMaximum,4);
  assert.equal(specializationIssue(science,draft,data),null);
});

test('context defaults persist through Background changes; Forge may explicitly override or clear', () => {
  const base=createEmptyCharacterDraft();
  base.background.environHeritageId='heritage-environs-swamp';
  base.proficiencies.granted=[herbal({source:'heritage'})];
  let draft=syncOrdinarySpecializationDefaults(base,data);
  assert.deepEqual(draft.proficiencies.grantSpecializationRanks.herbal,{Swamp:1});
  draft={...draft,background:{...draft.background,environHeritageId:'heritage-environs-river'}};
  draft=syncOrdinarySpecializationDefaults(draft,data);
  assert.deepEqual(specializationRanksForSelection(draft.proficiencies.granted[0],draft,data),{Swamp:1});
  draft=setGrantSpecializationRanks(draft,'herbal',{Forests:1,Swamp:1});
  assert.equal(projectCharacterSheet(draft,data).history.skillTerms.find(x=>x.text.startsWith('Herbalism')).text,'Herbalism 4 > { Forests, Swamp }');
  draft=setGrantSpecializationRanks(draft,'herbal',{});
  draft=syncOrdinarySpecializationDefaults(draft,data);
  assert.deepEqual(specializationRanksForSelection(draft.proficiencies.granted[0],draft,data),{});
});

test('combined optional Skill entitlement uses effective level; duplicate sources never add specialization ranks', () => {
  const draft=createEmptyCharacterDraft();
  draft.proficiencies.granted=[herbal({level:2,source:'heritage',specializationRanks:{Swamp:1}}),herbal({id:'second',level:2,source:'trade',specializationRanks:{Swamp:1,Forests:1}})];
  let result=compressedCapabilities(draft,data).find(x=>x.name==='Herbalism');
  assert.equal(result.level,3);
  assert.deepEqual(result.specializations,{Swamp:1,Forests:1});
  assert.equal(specializationEditingRequirement(draft.proficiencies.granted[0],draft,data).specializationMaximum,2);
  draft.proficiencies.granted[0].specializationRanks={Swamp:1,Hills:1,Marsh:1};
  assert.match(specializationIssue(draft.proficiencies.granted[0],draft,data),/combined Skill entitlement/);
  result=compressedCapabilities(draft,data).find(x=>x.name==='Herbalism');
  assert.equal(result.level,3);
});

test('required qualifiers, special acquisition cadences and repeated Power/elective selections are preserved',()=>{
  const draft=createEmptyCharacterDraft();
  const req=name=>specializationRequirement({id:name,name,source:'player',level:4},draft,data);
  assert.equal(req('Expert X > Weapon').qualifierRequired,true);
  assert.equal(req('Craft X > Tradecraft').specializationMaximum,1);
  assert.equal(req('Perform X > Form').specializationMinimum,0);
  assert.equal(req('v-Psionics X > Type').ordinaryDistinct,undefined);
  assert.equal(req('v-Psionics X > Type').specializationMaximum,4);
  const group=data.interdisciplinarySkills.groups[0];
  const elective=group.electives[0];
  const selection={id:'elective',name:group.trait,source:'player',level:2,specialization:'Any',specializationRanks:{[elective]:2}};
  assert.equal(specializationRequirement(selection,draft,data).specializationRankMaximum,2);
  assert.equal(specializationIssue(selection,draft,data),null);
});

test('Read context default is consistent with validation, persists, and can be overridden', async () => {
  const { resolvedQualifier, setGrantSpecialization } = await import('../src/lib/rules/proficiencies.ts');
  let draft=createEmptyCharacterDraft();
  draft.proficiencies.languages=[{id:'default-coro',name:'Coro',kind:'default',level:3,source:'rule'}];
  const entry={id:'read',name:'Read X > Language',source:'heritage',level:2,specialization:'Any'};
  draft.proficiencies.granted=[entry];
  assert.equal(resolvedQualifier(entry,draft,data),'Coro');
  assert.equal(specializationIssue(entry,draft,data),null);
  assert.deepEqual(specializationRanksForSelection(entry,draft,data),{Coro:1});
  draft=syncOrdinarySpecializationDefaults(draft,data);
  assert.equal(draft.proficiencies.grantSpecializations.read,'Coro');
  draft.proficiencies.languages[0].name='Kahadi';
  assert.equal(resolvedQualifier(entry,draft,data),'Coro');
  draft=setGrantSpecialization(draft,'read','Kahadi');
  assert.equal(resolvedQualifier(entry,draft,data),'Kahadi');
  assert.equal(specializationIssue(entry,draft,data),null);
});

test('unproven qualifiers remain unresolved, and disability labels omit bracket punctuation', async () => {
  const { resolvedQualifier } = await import('../src/lib/rules/proficiencies.ts');
  const draft=createEmptyCharacterDraft();
  for(const name of ['Title X > Region','Expert X > Weapon','Poison X > Type','[Enemies X > Settlement]']) {
    const entry={id:name,name,source:'player',level:2};
    assert.equal(resolvedQualifier(entry,draft,data),null);
    assert.ok(specializationIssue(entry,draft,data));
  }
  const enemy={id:'enemy',name:'[Enemies X > Settlement]',source:'player',level:2};
  assert.equal(specializationIssue(enemy,draft,data),'Choose Settlement.');
});

test('canonical defaults resolve Riding and Medic without inventing specialist training', async () => {
  const { resolvedQualifier } = await import('../src/lib/rules/proficiencies.ts');
  let draft=createEmptyCharacterDraft();
  const riding={id:'ride',name:'Riding X > Type',source:'player',level:2};
  const medic={id:'medic',name:'Medic X > Type',source:'player',level:3};
  draft.proficiencies.importedCapabilities=[riding,medic];
  assert.equal(resolvedQualifier(riding,draft,data),'Horse');
  assert.equal(resolvedQualifier(medic,draft,data),'Generalist');
  assert.equal(specializationIssue(riding,draft,data),null);
  assert.equal(specializationIssue(medic,draft,data),null);
  draft=syncOrdinarySpecializationDefaults(draft,data);
  assert.deepEqual(draft.proficiencies.importedCapabilities.map(entry=>entry.specialization),['Horse','Generalist']);
  assert.equal(resolvedQualifier({...riding,specialization:'Tarn'},draft,data),'Tarn');
  assert.equal(resolvedQualifier({...medic,specialization:'Battlefield'},draft,data),'Battlefield');
});

test('Trained armor and Nightvision spectrum choices are optional at positive level', () => {
  const draft=createEmptyCharacterDraft();
  const trained={id:'armor',name:'Trained > Type',source:'player',level:3};
  const night={id:'night',name:'Nightvision X > Type',source:'species',level:2};
  for(const entry of [trained,night]) {
    const req=specializationRequirement(entry,draft,data);
    assert.equal(req.qualifierRequired,false);
    assert.equal(req.specializationMinimum,0);
    assert.equal(req.specializationMaximum,entry.level);
    assert.equal(specializationIssue(entry,draft,data),null);
    assert.deepEqual(specializationRanksForSelection(entry,draft,data),{});
  }
  assert.deepEqual(specializationRanksForSelection({...trained,specialization:'Mail'},draft,data),{Mail:1});
  assert.deepEqual(specializationRanksForSelection({...night,specialization:'Darkvision'},draft,data),{Darkvision:1});
  assert.equal(specializationIssue({...trained,specializationRanks:{Mail:2}},draft,data).includes('distinct'),true);
  // Preserve the already qualified scope convention of Familiar armor records.
  assert.equal(specializationRequirement({...trained,level:0},draft,data).qualifierRequired,true);
  assert.ok(specializationIssue({...trained,level:0},draft,data));
  assert.equal(specializationIssue({...trained,level:0,specialization:'Mail'},draft,data),null);
});

test('unknown Expert, Lore and Title are not resolved by optional scope rules', () => {
  const draft=createEmptyCharacterDraft();
  for(const name of ['Expert X > Weapon','Lore X > Field','Title X > Region','Pidgin X > Type & Region']) {
    assert.ok(specializationIssue({id:name,name,source:'player',level:2},draft,data));
  }
});

test('historical scope recovery is unique, conservative, idempotent and reference-only', async()=>{
  const {recoverHistoricalCapabilityScopes}=await import('../src/lib/legacy-sheet-front-repair.ts');
  const draft=createEmptyCharacterDraft();
  const row=(name,level,id=name)=>({id,name,level,source:'player'});
  draft.proficiencies.importedCapabilities=[
    row('Lore X > Field',3),row('Read X > Language',2),
    {...row('Domus X > Domain',3),specialization:'Estate'},
    row('Expert X > Technical Weapon',2),
    row('Pidgin X > Type & Region',3,'p1'),row('Pidgin X > Type & Region',3,'p2'),
    {...row('Trained > Type',1),specializationRanks:{}},
    row('Title X > Region',1)
  ];
  draft.proficiencies.granted=[row('Lore X > Field',3,'grant')];
  const historical=(name,rank,scope)=>({name,rank,specializations:[{name:scope,rank:0}]});
  const source={historyNotes:{skills:[
    historical('Lore',3,'Human Cultures'),historical('Read',2,'Khardik'),
    historical('Domus',3,'Fisher'),historical('Expert',2,'Daggers'),
    historical('Pidgin',3,'War Vasikha'),historical('Trained',1,'Mail'),
    historical('Title',1,'Region')
  ]}};
  const before=structuredClone(draft);
  const next=recoverHistoricalCapabilityScopes(draft,source);
  assert.deepEqual(draft,before);
  assert.deepEqual(next.proficiencies.granted,draft.proficiencies.granted);
  assert.deepEqual(next.proficiencies.importedCapabilities.map(x=>x.specialization),['Human Cultures','Khardik','Estate',undefined,undefined,undefined,undefined,undefined]);
  assert.deepEqual(next.proficiencies.importedCapabilities.map(x=>x.level),draft.proficiencies.importedCapabilities.map(x=>x.level));
  assert.equal(recoverHistoricalCapabilityScopes(next,source),next);
  assert.deepEqual(skillpointBudget(next,data),skillpointBudget(draft,data));
});

test('Iskender historical source restores recorded scopes, not ambiguous Expert rows', async()=>{
  const {recoverHistoricalCapabilityScopes}=await import('../src/lib/legacy-sheet-front-repair.ts');
  const load=name=>JSON.parse(readFileSync(new URL('../data/characters/4cc1b205-iskender/'+name+'.json',import.meta.url)));
  const draft=migrateCharacterDraft(load('character'));
  const next=recoverHistoricalCapabilityScopes(draft,load('source-character'));
  const entries=next.proficiencies.importedCapabilities;
  for(const [name,scope] of [['Lore','Human Cultures'],['Domus','Fisher'],['Pidgin','War Vasikha'],['Read','Khardik']]){
    const entry=entries.find(x=>x.name.startsWith(name+' '));
    assert.equal(entry.specialization,scope);
    assert.equal(specializationIssue(entry,next,data),null);
  }
  assert.deepEqual(entries.filter(x=>x.name.startsWith('Expert ')),draft.proficiencies.importedCapabilities.filter(x=>x.name.startsWith('Expert ')));
});
