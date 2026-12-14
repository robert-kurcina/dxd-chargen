import './test-typescript-loader.mjs';
import { readdirSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const { default: data } = await import('../src/data/index.ts');
const { migrateCharacterDraft } = await import('../src/lib/character-draft.ts');
const { normalizeCharacterDraftForStorage } = await import('../src/lib/import-character-creator.ts');
const { projectCharacterSheet } = await import('../src/lib/character-sheet-projection.ts');
const { specializationIssue, specializationEditingRequirement, specializationRanksForSelection, importedCapabilityReconciliation, skillpointBudget } = await import('../src/lib/rules/proficiencies.ts');
const { recoverHistoricalCapabilityScopes } = await import('../src/lib/legacy-sheet-front-repair.ts');
const root = new URL('../data/characters/', import.meta.url);
const records = [];
const classify = message => /distinct|repeated/.test(message) ? 'legacy-repeat' : /combined Skill entitlement|excess specialization/.test(message) ? 'over-entitlement' : /not an elective|at most twice/.test(message) ? 'invalid-elective' : /more .*specialization/.test(message) ? 'required-allocation' : /Choose |Record the applicable/.test(message) ? 'missing-qualifier' : 'review';
for (const folder of readdirSync(root).sort()) {
  let stored;
  try { stored = JSON.parse(readFileSync(new URL(folder + '/character.json', root), 'utf8')); }
  catch (error) { if (error.code === 'ENOENT' || error.code === 'ENOTDIR') continue; throw error; }
  const raw = migrateCharacterDraft(stored);
  const draft = normalizeCharacterDraftForStorage(raw);
  let historicalSource = null;
  try { historicalSource = JSON.parse(readFileSync(new URL(folder + '/source-character.json', root), 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const candidate = historicalSource ? recoverHistoricalCapabilityScopes(raw, historicalSource) : raw;
  const recovered = candidate.proficiencies.importedCapabilities.flatMap((entry,i) => entry === raw.proficiencies.importedCapabilities[i] ? [] : [{index:i,id:entry.id,name:entry.name,level:entry.level,specialization:entry.specialization}]);
  const candidateDraft = normalizeCharacterDraftForStorage(candidate);
  const candidateSheet = projectCharacterSheet(candidateDraft,data);
  const candidateRedTerms = ['skillTerms','traitTerms'].flatMap(field=>candidateSheet.history[field].filter(term=>term.unresolved).map(term=>({field,text:term.text})));
  const candidateBudget = skillpointBudget(candidateDraft,data).spent;
  assert.equal(candidateBudget,skillpointBudget(draft,data).spent,folder+': historical reference recovery changed spending');
  const sheet = projectCharacterSheet(draft, data);
  const issues = [];
  const selections = [['grant',draft.proficiencies.granted],['additional',draft.proficiencies.additionalSkills],['imported',draft.proficiencies.importedCapabilities ?? []],['disability',draft.background.disabilities]];
  for (const [origin, entries] of selections) for (const entry of entries) {
    const message = specializationIssue(entry, draft, data);
    if (!message) continue;
    const req = specializationEditingRequirement(entry,draft,data);
    issues.push({ origin, id:entry.id, name:entry.name, level:entry.level, qualifier:entry.specialization ?? draft.proficiencies.grantSpecializations[entry.id] ?? null, ranks:specializationRanksForSelection(entry,draft,data), minimum:req.specializationMinimum, maximum:req.specializationMaximum, category:classify(message), message });
  }
  const terms = ['skillTerms','traitTerms'].flatMap(field => sheet.history[field].filter(term=>term.unresolved).map(term=>({field,text:term.text})));
  const reconciliation = importedCapabilityReconciliation(draft,data).filter(x=>x.status!=='match').map(x=>({id:x.imported.id,name:x.imported.name,status:x.status,message:x.message,authored:x.authored?.display ?? null}));
  records.push({folder, historicalSourceAvailable:Boolean(historicalSource), recovered, candidateRedTerms,rawRedTerms:['skillTerms','traitTerms'].flatMap(field=>projectCharacterSheet(raw,data).history[field].filter(term=>term.unresolved).map(term=>({field,text:term.text}))),redTerms:terms,issues,reconciliation,budgetBefore:skillpointBudget(raw,data).spent,budgetAfter:skillpointBudget(draft,data).spent});
}
assert.ok(records.length > 0, 'No library characters audited');
const counts = {};
for (const r of records) for (const i of r.issues) counts[i.category]=(counts[i.category]??0)+1;
const totals = {characters:records.length, rawRedTerms:records.reduce((n,r)=>n+r.rawRedTerms.length,0), redTerms:records.reduce((n,r)=>n+r.redTerms.length,0), sourceIssues:records.reduce((n,r)=>n+r.issues.length,0), reconciliationExceptions:records.reduce((n,r)=>n+r.reconciliation.length,0), changedBudget:records.filter(r=>r.budgetBefore!==r.budgetAfter).length, categories:counts};
totals.historicalSources=records.filter(r=>r.historicalSourceAvailable).length;
totals.recoverableScopes=records.reduce((n,r)=>n+r.recovered.length,0);
totals.candidateRedTerms=records.reduce((n,r)=>n+r.candidateRedTerms.length,0);
const report = {schemaVersion:2,revision:process.env.GITHUB_SHA??null,totals,records};
const out = process.argv[2] ?? '_research/specialization-audit/results';
mkdirSync(out,{recursive:true});
writeFileSync(join(out,'audit.json'),JSON.stringify(report,null,2)+'\n');
const escape = value => String(value??'').replaceAll('|','\\|').replaceAll('\n',' ');
const lines = ['# Library specialization audit','','Revision: '+(report.revision??'local checkout'),'','Read-only projection of stored character records through storage normalization and CRS validation. Categories are diagnostic, not adjudicated canon defects.','','| Metric | Count |','|---|---:|',...Object.entries(totals).filter(([k])=>k!=='categories').map(([k,v])=>'| '+k+' | '+v+' |'),'','| Character | Red terms (raw) | Red terms (normalized) | Source issues | Reconciliation exceptions |','|---|---:|---:|---:|---:|',...records.map(r=>'| '+r.folder+' | '+r.rawRedTerms.length+' | '+r.redTerms.length+' | '+r.issues.length+' | '+r.reconciliation.length+' |'),''];
for(const r of records) {
  lines.push('## '+r.folder,'','Red terms: '+(r.redTerms.map(t=>t.text).join('; ')||'None'),'','Candidate historical recovery: '+(r.recovered.map(t=>t.name+' '+t.level+' > '+t.specialization).join('; ')||'None'),'','| Source | Capability | Category | Validator message |','|---|---|---|---|',...r.issues.map(i=>'| '+[i.origin,i.name,i.category,i.message].map(escape).join(' | ')+' |'),'');
}
writeFileSync(join(out,'audit.md'),lines.join('\n')+'\n');
console.log(JSON.stringify(totals));
for(const r of records) console.log(JSON.stringify({folder:r.folder,recovered:r.recovered,candidateRedTerms:r.candidateRedTerms,redTerms:r.redTerms,issues:r.issues.map(i=>({name:i.name,category:i.category,message:i.message,origin:i.origin}))}));
