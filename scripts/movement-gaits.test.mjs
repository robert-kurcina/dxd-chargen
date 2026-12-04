import './test-typescript-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const {calculateGaits}=await import('../src/lib/rules/movement.ts');

test('Book III examples and ordinary Human gaits',()=>{
 assert.deepEqual(calculateGaits(60,1),{walk:8,jog:11,run:14,runBase:14,mov:14});
 assert.deepEqual(calculateGaits(30,2),{walk:6,jog:9,run:13,runBase:13,mov:13});
 assert.deepEqual(calculateGaits(50,0),{walk:7,jog:10,run:13,runBase:13,mov:13});
});
test('negative MOV offsets retain the penalty and strict ordering',()=>{
 assert.deepEqual(calculateGaits(50,-3,-2),{walk:7,jog:8,run:9,runBase:11,mov:9});
 assert.deepEqual(calculateGaits(50,-8,-5),{walk:4,jog:5,run:6,runBase:11,mov:6});
});
test('Somaform adjusts all gaits, recorded MOV override remains authoritative',()=>{
 assert.deepEqual(calculateGaits(50,0,0,2),{walk:9,jog:12,run:15,runBase:15,mov:15});
 assert.deepEqual(calculateGaits(50,0,0,0,8),{walk:6,jog:7,run:8,runBase:13,mov:8});
});
test('ordered integer gaits across representative Stature and offsets',()=>{
 for(let stature=0;stature<=99;stature+=3)
  for(let adj=-15;adj<=15;adj++)
   for(let offset=-5;offset<=5;offset++){
    const {walk,jog,run,mov}=calculateGaits(stature,adj,offset);
    assert.ok(walk<jog && jog<run);
    assert.ok([walk,jog,run].every(Number.isInteger));
    assert.equal(mov,run);
   }
});

test('Direct MOV adjustments increase Run and MOV without increasing Walk or Jog',()=>{
 assert.deepEqual(calculateGaits(50,0,3),{walk:7,jog:10,run:16,runBase:13,mov:16});
 assert.deepEqual(calculateGaits(50,-3,-2+3),{walk:7,jog:10,run:12,runBase:11,mov:12});
});
