import './test-typescript-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { latentVirtuosityThreshold, latentVirtuosityThresholds, latentPackageValue } = await import('../src/data/latent-virtuosity.ts');

test('Latent classification is separate from active package state', () => {
  assert.equal(Object.keys(latentVirtuosityThresholds).length, 12);
  for (const [trait, threshold] of Object.entries(latentVirtuosityThresholds)) {
    assert.equal(latentVirtuosityThreshold(trait), threshold);
    assert.equal(latentPackageValue(100, trait), 100);
    assert.equal(latentPackageValue(100, trait, 'Active'), 100);
    assert.equal(latentPackageValue(100, trait, 'Locked'), 80 - 5 * threshold);
  }
  assert.equal(latentVirtuosityThreshold('v-Magic X'), 0);
  assert.equal(latentVirtuosityThreshold('v-Psionics X > Type'), 6);
  assert.equal(latentVirtuosityThreshold('v-Cypherkey X'), 4);
  assert.equal(latentVirtuosityThreshold('v-Zedsurge X'), null);
  assert.equal(latentPackageValue(10, 'v-Zedsurge X', 'Locked'), 10);
  assert.ok(Math.abs(latentPackageValue(5 * (3 - 2 / 3), 'v-Magic X', 'Locked') - 28 / 3) < 1e-10);
});
