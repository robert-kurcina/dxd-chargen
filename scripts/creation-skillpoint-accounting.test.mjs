import './test-typescript-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const {default:data}=await import('../src/data/index.ts');
const {createEmptyCharacterDraft}=await import('../src/lib/character-draft.ts');
const {additionalSkillCost,additionalSkillSpent,assessProficiencyStep,purchaseSourceLimit,disabilityBonusSkillpoints,tradeRankQualification,compressedCapabilities,addAdditionalSkill,removeAdditionalSkill}=await import('../src/lib/rules/proficiencies.ts');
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

test('explicit purchases add each paid level without duplicate grant bonuses',()=>{
 const draft=fixture(3,[2]);
 draft.proficiencies.additionalSkills[0].purchaseMode='increment';
 const cost=additionalSkillCost(draft.proficiencies.additionalSkills[0],draft,data);
 assert.equal(cost.before,3);
 assert.equal(cost.after,5);
 assert.equal(cost.base,2);
 assert.equal(cost.surcharge,10);
 assert.equal(compressedCapabilities(draft,data)[0].level,5);
});
test('increments beyond the ceiling are not charged and require review',()=>{
 const draft=fixture(9,[3]);
 draft.proficiencies.additionalSkills[0].purchaseMode='increment';
 const cost=additionalSkillCost(draft.proficiencies.additionalSkills[0],draft,data);
 assert.equal(cost.after,10);
 assert.equal(cost.base,1);
 assert.match(assessProficiencyStep('proficiencies-additional-traits-skills',draft,data).messages.join(' '),/exceed Skill level 10/);
});
test('new purchase identifiers remain unique after deletion',()=>{
 let draft=createEmptyCharacterDraft();
 const trait=data.traits.find(t=>t.trait==='Barter X');
 draft=addAdditionalSkill(draft,trait.catalogId,data);
 draft=addAdditionalSkill(draft,trait.catalogId,data);
 draft=removeAdditionalSkill(draft,draft.proficiencies.additionalSkills[0].id);
 draft=addAdditionalSkill(draft,trait.catalogId,data);
 assert.equal(new Set(draft.proficiencies.additionalSkills.map(s=>s.id)).size,2);
 assert.ok(draft.proficiencies.additionalSkills.every(s=>s.purchaseMode==='increment'));
});

test('professional source offsets apply only to matching weapon training',()=>{
 const draft=createEmptyCharacterDraft();
 draft.intrinsics.tradeRank=3;
 draft.proficiencies.granted=[{id:'g',name:'Expert X > Weapon',source:'trade',level:3,specialization:'Swords'}];
 const purchase={id:'p',name:'Expert X > Weapon',source:'player',level:1,purchaseMode:'increment',specialization:'Swords'};
 draft.proficiencies.additionalSkills=[purchase];
 const supported=additionalSkillCost(purchase,draft,data);
 assert.equal(supported.after,4);
 assert.equal(supported.strength,'professional');
 assert.equal(supported.limit,4);
 assert.equal(supported.surcharge,0);
 const unrelated={...purchase,specialization:'Axes'};
 draft.proficiencies.additionalSkills=[unrelated];
 const unsupported=additionalSkillCost(unrelated,draft,data);
 assert.equal(unsupported.after,4);
 assert.equal(unsupported.strength,'ordinary');
 assert.equal(unsupported.limit,1);
 assert.equal(unsupported.surcharge,5);
});
test('unresolved required weapon choice cannot claim professional support',()=>{
 const draft=createEmptyCharacterDraft();
 draft.proficiencies.granted=[{id:'g',name:'Expert X > Weapon',source:'trade',level:3}];
 const purchase={id:'p',name:'Expert X > Weapon',source:'player',level:1};
 assert.equal(purchaseSourceLimit(purchase,draft,data).strength,'ordinary');
});

test('Disabilities do not fund creation unless voluntary compensation is confirmed',()=>{
 const draft=createEmptyCharacterDraft();
 const entry=data.disabilities.find(d=>d.d66==='36');
 const item={id:entry.catalogId,name:entry.disability,source:'player',level:2};
 draft.background.disabilities=[item];
 assert.equal(disabilityBonusSkillpoints(draft,data),0);
 draft.background.disabilities=[{...item,tradeOffApproved:true}];
 assert.equal(disabilityBonusSkillpoints(draft,data),6);
 draft.background.disabilities=[{...item,source:'heritage',tradeOffApproved:true}];
 assert.equal(disabilityBonusSkillpoints(draft,data),0);
});

test('Warrior Rank 5 requires distinct career Skills and both mandatory lists',()=>{
 const draft=createEmptyCharacterDraft();
 draft.intrinsics.tradeId='trade-warrior';
 draft.intrinsics.tradeRank=5;
 const grant=(name,i)=>({id:'career-'+i,name,source:'trade',level:2});
 draft.proficiencies.granted=['Athletics X','Expert X > Weapon','Parry X','Leadership X','Tactics X > Type'].map(grant);
 let q=tradeRankQualification(draft,data);
 assert.equal(q.qualified,false);
 assert.deepEqual(q.checks.map(c=>c.matched),[5,2,0]);
 draft.proficiencies.granted.push(grant('Warfare X > Category',5),grant('Read X > Language',6));
 q=tradeRankQualification(draft,data);
 assert.equal(q.qualified,true);
 assert.deepEqual(q.checks.map(c=>c.matched),[7,3,1]);
});
test('specializations do not count as separate Career Skills',()=>{
 const draft=createEmptyCharacterDraft();
 draft.intrinsics.tradeId='trade-warrior';
 draft.intrinsics.tradeRank=3;
 draft.proficiencies.granted=['Swords','Axes','Spears'].map((specialization,i)=>({id:'weapon-'+i,name:'Expert X > Weapon',source:'trade',level:2,specialization}));
 assert.equal(tradeRankQualification(draft,data).checks[0].matched,1);
 assert.equal(tradeRankQualification(draft,data).qualified,false);
});
