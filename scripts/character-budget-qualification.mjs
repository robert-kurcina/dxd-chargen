import './test-typescript-loader.mjs';
import assert from 'node:assert/strict';
const {default:data}=await import('../src/data/index.ts');
const { createEmptyCharacterDraft }=await import('../src/lib/character-draft.ts');
const { makeCatalogId }=await import('../src/data/catalog-policy.ts');
const { syncHeritageGrantedSelections, requiredDisabilityCount }=await import('../src/lib/rules/background.ts');
const { syncIntrinsics, setAttributeBaseValues, tradeCandidacy, getFinalAttributeValue, setPurchasedAttributeIncrease, getPurchasedAttributeIncrease, totalPurchasedAttributeIncreases, assessIntrinsicStep }=await import('../src/lib/rules/intrinsics.ts');
const { syncProficiencies, skillpointBudget, compressedCapabilities, tradeRankQualification, additionalSkillCost, addAdditionalSkill, updateAdditionalSkill, specializationRequirement, specializationIssue, grantedTalentLimitIssues, setCoreLanguage, defaultLanguageSuggestion, assessProficiencyStep }=await import('../src/lib/rules/proficiencies.ts');


// Author-approved custom Suit aggregate: a stronger back does not become the primary.
const { aggregateSuitRatings } = await import('../src/lib/rules/armor.ts');
const protection = (armorRating, deflect) => ({armorRating, deflect});
assert.deepEqual(aggregateSuitRatings(protection(15,5), [protection(21,8), protection(12,4), protection(12,4), protection(9,2), protection(9,2)]), protection(18,8));
assert.deepEqual(aggregateSuitRatings(protection(3,1), [protection(0,0), protection(1,1)]), protection(4,2));
assert.deepEqual(aggregateSuitRatings(protection(0,5), [protection(21,8)]), protection(0,6));
assert.deepEqual(aggregateSuitRatings(protection(15,0), [protection(21,8)]), protection(16,0));

const normalize = s=>s.split(' > ')[0].replace(/\s+X$/,'').replace(/[\[\]]/g,'').trim().toLowerCase();
const rows=[];
for (const [rank,age,group,available] of [[1,24,'Adult',24],[3,56,'Middle Age',52],[5,100,'Aged',80]]) {
 let draft=createEmptyCharacterDraft();
 Object.assign(draft.background,{ageYears:age,ageGroup:group,sex:'Male',gender:'Male',environHeritageId:'heritage-environs-river',societalHeritageId:'heritage-society-cityfolk',culturalHeritageId:'heritage-culture-fishing'});
 Object.assign(draft.intrinsics,{speciesId:makeCatalogId('species','Human'),lineageId:makeCatalogId('lineage','Eniyaski'),tradeId:makeCatalogId('trade','Warrior'),specializationId:makeCatalogId('specialization','Warrior-Soldier'),tradeRank:rank});
 draft.proficiencies.pml=1;
 draft=setAttributeBaseValues(draft,'array',{CCA:10,RCA:8,REF:9,INT:9,KNO:7,PRE:7,POW:10,STR:10,FOR:6},'C');
 draft=syncHeritageGrantedSelections(draft,data);
 draft=syncIntrinsics(draft,data);
 draft=syncProficiencies(draft,data);
 const lang=defaultLanguageSuggestion(draft,data) ?? data.languages.find(l=>!l.retired);
 draft=setCoreLanguage(draft,'default',lang.id,data);
 const other=data.languages.find(l=>!l.retired&&l.id!==lang.id);
 draft=setCoreLanguage(draft,'heritage',other.id,data);
 draft.background.disabilities=data.disabilities.slice(0,requiredDisabilityCount(draft,data)).map(d=>({id:d.catalogId,name:d.disability,source:'rule',level:1}));
 draft.background.disabilitiesReviewed=true;
 // Explicit deterministic choices for this controlled mechanical fixture.
 const used=new Map();
 for(const g of draft.proficiencies.granted){
  const req=specializationRequirement(g,draft,data);
  const family=normalize(g.name);
  const seen=used.get(family)??new Set();
  const choices=req.qualifierOptions.length?req.qualifierOptions:['Common'];
  if(req.qualifierRequired&&(!g.specialization||['any','region','type','target','weapon','field','language'].includes(g.specialization.toLowerCase()))){
   const chosen=choices.find(x=>!seen.has(x))??choices[0];
   draft.proficiencies.grantSpecializations[g.id]=chosen;
   // Explicit 'Any' in a catalogue record takes precedence over UI override:
   // retain that defect in the report rather than rewriting the grant.
   seen.add(chosen);
  } else if(g.specialization) seen.add(g.specialization);
  used.set(family,seen);
  if(req.specializationMinimum>0){
   const options=req.specializationOptions.length?req.specializationOptions:['Land'];
   const ranks={};
   for(let j=0;j<req.specializationMinimum;j++){const name=options[j%options.length];ranks[name]=(ranks[name]??0)+1;}
   draft.proficiencies.grantSpecializationRanks[g.id]=ranks;
  }
 }
 const initial=skillpointBudget(draft,data);
 const initialQual=tradeRankQualification(draft,data);
 assert.equal(initial.available,available);
 assert.equal(draft.intrinsics.tradeRank,rank);
 assert.equal(initial.spent,0);
 assert.ok(draft.proficiencies.granted.some(g=>g.source==='trade'&&g.sourceDetail?.includes('Soldier')));
 assert.ok(draft.proficiencies.granted.some(g=>g.source==='heritage'));
 assert.ok(draft.proficiencies.granted.some(g=>g.source==='lineage'));
 const choices=[['Leadership',null],['Tactics',null],['Riding','Horse'],['Read',lang.name],['Warfare','Tactics'],['Athletics',null],['Fight',null],['Navigation',null],['Survival','River'],['Medic','Battlefield'],['Grit',null],['Discipline',null],['Barter',null],['Suss',null]];
 const ledger=[];
 function candidate(name,spec,oneLevel=false){
  const existing=compressedCapabilities(draft,data).find(g=>normalize(g.name)===name.toLowerCase());
  const trait=data.traits.find(t=>normalize(t.trait)===name.toLowerCase()&&t.isSkill&&!t.isDisability&&Number(t.im)>0);
  if(!trait)return null;
  let next=addAdditionalSkill(draft,trait.catalogId,data);
  if(next===draft)return null;
  let p=next.proficiencies.additionalSkills.at(-1);
  const delta=oneLevel?1:Math.max(1,2-(existing?.level??0));
  const req=specializationRequirement({...p,level:delta},next,data);
  const ranks={};
  for(let j=0;j<req.specializationMinimum;j++){const opts=req.specializationOptions.length?req.specializationOptions:['Land'];const name=opts[j%opts.length];ranks[name]=(ranks[name]??0)+1;}
  const qualifier=spec??(req.qualifierRequired?req.qualifierOptions[0]:undefined);
  next=updateAdditionalSkill(next,p.id,{level:delta,specialization:qualifier,specializationRanks:ranks});
  p=next.proficiencies.additionalSkills.at(-1);
  const cost=additionalSkillCost(p,next,data);
  if(cost.after<=cost.before||cost.after>5||cost.after>cost.limit||specializationIssue(p,next,data)||skillpointBudget(next,data).remaining<0)return null;
  return {next,entry:{name:p.name,qualifier:p.specialization,levels:delta,...cost},qualification:tradeRankQualification(next,data)};
 }
 const deficit=q=>q?.checks.reduce((sum,c)=>sum+Math.max(0,c.required-c.matched),0)??Infinity;
 // Select the least expensive eligible next improvement that reduces rank deficit.
 while(deficit(tradeRankQualification(draft,data))>0){
  const before=deficit(tradeRankQualification(draft,data));
  const candidates=choices.map(([n,s])=>candidate(n,s)).filter(c=>c&&deficit(c.qualification)<before).sort((a,b)=>a.entry.total-b.entry.total||deficit(a.qualification)-deficit(b.qualification));
  if(!candidates.length)break;
  const best=candidates[0];draft=best.next;ledger.push(best.entry);
 }
 const qualifiedBudget=skillpointBudget(draft,data);
 const finalQualification=tradeRankQualification(draft,data);
 const qualificationLedger=structuredClone(ledger);
 // Reserve a useful part of the allocation for raw Attribute development,
 // with the same limits as ordinary novice creation.
 const attributeLedger=[];
 const attributeTargets=['INT','FOR','KNO','REF','STR','POW','CCA','RCA','PRE'];
 const targetIncreases=rank===1?1:rank===3?2:4;
 const attributeAllowance=Math.floor(qualifiedBudget.remaining/2);
 for(const attribute of attributeTargets){
  if(totalPurchasedAttributeIncreases(draft)>=targetIncreases)break;
  const before=getFinalAttributeValue(attribute,draft);
  if(before==null||before>=13)continue;
  let next=setPurchasedAttributeIncrease(draft,attribute,getPurchasedAttributeIncrease(attribute,draft)+1);
  next=syncProficiencies(syncIntrinsics(next,data),data);
  const budget=skillpointBudget(next,data);
  if(budget.remaining<0||budget.attributeSpent>attributeAllowance||getFinalAttributeValue(attribute,next)!==before+1||assessIntrinsicStep('intrinsics-attributes',next,data).status!=='complete'||!tradeRankQualification(next,data)?.qualified)continue;
  attributeLedger.push({attribute,before,after:before+1,cost:budget.attributeSpent-skillpointBudget(draft,data).attributeSpent});
  draft=next;
 }
 // Build breadth first, then deepen useful competencies in repeated passes.
 // Do not manufacture a repeated qualifier bonus on a row simply to spend SP.
 const skillChoices=[['Leadership',null],['Athletics',null],['Grit',null],['Discipline',null],['Navigation',null],['Suss',null],['Barter',null],['Fishing',null],['Swim',null],['Banter',null],['Gossip',null],['Reasoning',null],['Brawl',null],['Parry',null],['Martialist',null]];
 for(const [name,spec] of choices){
  const c=candidate(name,spec);
  if(c){draft=c.next;ledger.push(c.entry);}
 }
 while(skillpointBudget(draft,data).remaining>0){
  let changed=false;
  for(const [name,spec] of skillChoices){
   const c=candidate(name,spec,true);
   if(c&&c.entry.total>0){draft=c.next;ledger.push(c.entry);changed=true;}
  }
  if(!changed)break;
 }
 assert.ok(skillpointBudget(draft,data).remaining>=0);
 assert.ok(tradeRankQualification(draft,data)?.qualified);
 assert.ok(totalPurchasedAttributeIncreases(draft)<=4);
 const result={rank,age,attributes:Object.fromEntries(draft.intrinsics.attributes.map(a=>[a.name,getFinalAttributeValue(a.name,draft)])),candidacy:tradeCandidacy(draft,data),initial,initialQual,qualifiedBudget,finalQualification,qualificationLedger,attributeLedger,attributeAssessment:assessIntrinsicStep('intrinsics-attributes',draft,data),finalBudget:skillpointBudget(draft,data),ledger,grants:draft.proficiencies.granted.map(g=>[g.name,g.level,g.source,g.specialization]),capabilities:compressedCapabilities(draft,data).map(g=>g.display),grantIssues:grantedTalentLimitIssues(draft,data),grantAssessment:assessProficiencyStep('proficiencies-granted-skills-traits-talents',draft,data),purchaseAssessment:assessProficiencyStep('proficiencies-additional-traits-skills',draft,data)};
 rows.push(result);
 console.log('QUALIFICATION_RESULT '+JSON.stringify(result));
}
assert.equal(rows.length,3);
