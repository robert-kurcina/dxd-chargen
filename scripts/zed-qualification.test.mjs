import assert from 'node:assert/strict';
import test from 'node:test';
import { createEmptyCharacterDraft } from '../src/lib/character-draft.ts';
import { getAttributeDm, calculateCreationAttributeSkillpointCost } from '../src/lib/character-logic.ts';
import { ROLLED_ATTRIBUTES, affinityCandidates, calculateZed, zedBreakdown, setAttributeBaseValues, zedPurchaseSkillpointCost, syncIntrinsics } from '../src/lib/rules/intrinsics.ts';
import { importedAffinity } from '../src/lib/rules/imported-affinity.ts';
import { makeCatalogId } from '../src/data/catalog-policy.ts';
import data from '../src/data/index.ts';

const ages = { Infant: -15, Toddler: -12, Child: -9, Youth: -6, 'Early Teen': -3,
  Teenager: -2, 'Young Adult': -1, Adult: 0, Mature: 0, 'Middle Age': 0,
  Elder: 1, Aged: 2, Venerable: 3 };

function fixture() {
  const draft = createEmptyCharacterDraft();
  draft.background.ageGroup = 'Adult';
  draft.intrinsics.speciesId = makeCatalogId('species', 'Human');
  draft.intrinsics.lineageId = makeCatalogId('lineage', 'Baminati');
  draft.intrinsics.tradeId = makeCatalogId('trade', 'Academic');
  draft.intrinsics.attributeMethod = 'roll';
  draft.intrinsics.attributes = ROLLED_ATTRIBUTES.map(name => ({
    name, base: name === 'INT' ? 10 : name === 'KNO' ? 9 : 7,
    adjustments: name === 'KNO' ? [{ amount: 31, source: 'player', sourceDetail: 'fixture' }] : [],
  }));
  draft.intrinsics.affinityAttribute = 'INT';
  draft.intrinsics.zedPurchasedIncrease = 2;
  return draft;
}

test('signed and above-table Attribute DMs; creation IM is 7', () => {
  for (const [raw, dm] of [[-20,-14],[-5,-6],[0,-4],[7,0],[30,12],[40,17],[60,27]]) {
    assert.equal(getAttributeDm(raw), dm);
  }
  assert.equal(calculateCreationAttributeSkillpointCost('ZED', -5, 1, data), 14);
  assert.equal(calculateCreationAttributeSkillpointCost('ZED', -4, 1, data), 21);
  assert.equal(calculateCreationAttributeSkillpointCost('ZED', 40, 1, data), 14);
});

test('all age groups and independent ZED provenance', () => {
  const draft = fixture();
  const initial = zedBreakdown(draft, data);
  assert.deepEqual(affinityCandidates(draft, data), ['INT']);
  assert.equal(initial.roll, 10);
  assert.equal(initial.purchasedIncrease, 2);
  for (const [group, modifier] of Object.entries(ages)) {
    draft.background.ageGroup = group;
    const result = zedBreakdown(draft, data);
    assert.equal(result.ageModifier, modifier, group);
    assert.equal(result.total, 10 + modifier + result.otherAdjustment + 2, group);
    assert.equal(calculateZed(draft, data), result.total);
    assert.equal(zedPurchaseSkillpointCost(draft, data), 35);
  }
});

test('a valid tied Affinity survives changes to unrelated recorded rolls', () => {
  const draft = fixture();
  draft.intrinsics.attributes.find(a => a.name === 'KNO').base = 10;
  draft.intrinsics.affinityAttribute = 'KNO';
  const rolls = Object.fromEntries(draft.intrinsics.attributes.map(a => [a.name, a.base]));
  const next = setAttributeBaseValues(draft, 'roll', { ...rolls, STR: 12 });
  assert.equal(next.intrinsics.affinityAttribute, 'KNO');
  assert.deepEqual(affinityCandidates(next, data), ['INT', 'KNO']);
  const updated = setAttributeBaseValues(next, 'roll', { ...rolls, INT: 12 });
  assert.equal(calculateZed(updated, data), null);
  assert.deepEqual(affinityCandidates(updated, data), ['INT']);
  const synchronized = syncIntrinsics(updated, data);
  assert.equal(synchronized.intrinsics.affinityAttribute, 'INT');
  assert.equal(synchronized.intrinsics.zedPurchasedIncrease, 2);
});

test('legacy source Affinity is explicit, never inferred from final values', () => {
  assert.equal(importedAffinity(' int '), 'INT');
  assert.equal(importedAffinity('KNO'), 'KNO');
  for (const value of [null, undefined, 'ZED', '', 'unknown', 10]) {
    assert.equal(importedAffinity(value), null);
  }
  const draft = fixture();
  draft.intrinsics.attributeMethod = 'imported';
  draft.intrinsics.affinityAttribute = 'KNO';
  draft.intrinsics.zed = -5;
  const next = syncIntrinsics(draft, data);
  assert.equal(next.intrinsics.affinityAttribute, 'KNO');
  assert.equal(next.intrinsics.zed, -5);
});
