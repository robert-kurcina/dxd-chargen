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
