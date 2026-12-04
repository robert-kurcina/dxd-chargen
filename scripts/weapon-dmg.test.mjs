import './test-typescript-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { formatWeaponDamage } = await import('../src/lib/rules/utilities.ts');
const weapons = JSON.parse(readFileSync(new URL('../src/data/itemWeapons.json', import.meta.url), 'utf8'));

test('weapon Dmg preserves additive dice, fixed value and brackets', () => {
  assert.equal(formatWeaponDamage({ damageDice: 1, damageOffset: 2 }), '1D+2');
  assert.equal(formatWeaponDamage({ damageDice: 1, damageOffset: -2 }), '1D-2');
  assert.equal(formatWeaponDamage({ damageDice: 2, damageOffset: 0 }), '2D');
  assert.equal(formatWeaponDamage({ damageDice: 1, damageOffset: 7, isBracket: true }), '[1D+7]');
  assert.equal(formatWeaponDamage(weapons.find(w => w.name === 'Pistol, Heavy')), '[1D+7]');
  for (const name of ['Feet, Bare', 'Feet, Booted', 'Feet, Talons']) {
    assert.ok(!weapons.find(w => w.name === name).traits.includes('1H'));
  }
});

test('weapon hand requirements agree with the catalog and boot attacks', () => {
  for (const name of ['2H Sharp Improvised', '2H Throwing Rock']) {
    const weapon = weapons.find(w => w.name === name);
    assert.ok(weapon.traits.includes('2H'), name);
    assert.ok(!weapon.traits.includes('1H'), name);
  }
  const boot = weapons.find(w => w.name === 'Spiked, Boot or Solleret');
  assert.ok(!boot.traits.includes('1H') && !boot.traits.includes('2H'));
});
