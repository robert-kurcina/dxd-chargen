import './test-typescript-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const {default:data}=await import('../src/data/index.ts');
const {createEmptyCharacterDraft}=await import('../src/lib/character-draft.ts');
const {additionalSkillCost,additionalSkillSpent,assessProficiencyStep}=await import('../src/lib/rules/proficiencies.ts');
function fixture(grantLevel,levels){
 const draft=createEmptyCharacterDraft();
 draft.background.ageYears=24;
 draft.proficiencies.granted=[{id:'g',name:'Barter X',source:'heritage',level:grantLevel}];
 draft.proficiencies.additionalSkills=levels.map((level,i)=>({id:'p'+i,name:'Barter X',source:'player',level}));
 return draft;
}
test('price newly reached unsupported levels rather than the purchase row',()=>{
 const draft=fixture(3,[1,1,1]);
 const costs=draft.proficiencies.additionalSkills.map(s=>additionalSkillCost(s,draft,data));
 assert.deepEqual(costs.map(c=>c.after),[4,5,6]);
 assert.deepEqual(costs.map(c=>c.surcharge),[5,5,0]);
 assert.equal(additionalSkillSpent(draft,data),13);
 assert.match(assessProficiencyStep('proficiencies-additional-traits-skills',draft,data).messages.join(' '),/GM approval/);
});
test('ordinary creation retains linear base cost',()=>{
 const draft=fixture(1,[2]);
 draft.proficiencies.granted=[];
 assert.equal(additionalSkillSpent(draft,data),2);
});
