import './test-typescript-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const { default: data } = await import('../src/data/index.ts');
const { createEmptyCharacterDraft, migrateCharacterDraft } = await import('../src/lib/character-draft.ts');
const { rawRollCosts, POINT_BUY_BUDGET, ROLLED_ATTRIBUTES, editImportedZed, editImportedAttributes, syncIntrinsics } = await import('../src/lib/rules/intrinsics.ts');
const { applyImportedAgeChange, syncProperties } = await import('../src/lib/rules/properties.ts');
const { recordDesignEdit, sectionUnlocked, setDesignOverride, STEP_LOCKS } = await import('../src/lib/rules/design-overrides.ts');
const { workspaceCreationContext, GENERATION_INPUTS } = await import('../src/lib/rules/preset-generation.ts');
const { normalizeCharacterDraftForStorage } = await import('../src/lib/import-character-creator.ts');

function rolls(values, method = 'roll') {
  const draft = createEmptyCharacterDraft();
  draft.intrinsics.attributeMethod = method;
  draft.intrinsics.attributes = ROLLED_ATTRIBUTES.map((name, i) => ({
    name, base: values[i], ...(method === 'imported' ? { recordedValue: values[i], recordedRollDerived: true } : {}),
    adjustments: [{ source: 'player', sourceDetail: 'test purchase', amount: 1 }],
  }));
  return draft;
}

test('point equivalents use only the nine raw rolls, including negative costs', () => {
  assert.equal(POINT_BUY_BUDGET, 75);
  for (const method of ['roll', 'array', 'point-buy', 'imported']) {
    const draft = rolls([4,5,6,7,8,9,10,11,12], method);
    draft.intrinsics.attributes.push({ name: 'MOV', base: 14, adjustments: [] });
    const result = rawRollCosts(draft, data);
    assert.deepEqual([...result.costs.values()], [-11,-8,-4,0,5,11,17,24,32]);
    assert.equal(result.total, 66);
    assert.deepEqual(result.unpriced, []);
  }
  const result = rawRollCosts(rolls([13,14,19,7,7,7,7,7,7]), data);
  assert.deepEqual(result.unpriced, ['REF']);
  assert.equal(result.total, 89);
});

test('all editable Design steps start locked and respond to their section locks', () => {
  const draft = createEmptyCharacterDraft();
  const locks = workspaceCreationContext(draft);
  for (const { value } of data.steps.flatMap(phase => phase.substeps)) {
    assert.equal(sectionUnlocked(draft, value), false, value);
    if (value === 'properties-calculations') continue;
    const opened = { ...draft, creation: { ...locks, designLocks: true, locks: locks.locks.filter(path => !STEP_LOCKS[value].includes(path)) } };
    assert.ok(sectionUnlocked(opened, value), value);
  }
  draft.creation = { ...locks, locks: GENERATION_INPUTS.filter(key => !key.startsWith('edit.')) };
  assert.equal(sectionUnlocked(draft, 'intrinsics-wealth'), false);
});

test('global Override swaps only edited fields and keeps locks and identity through save and reload', () => {
  const original = rolls(Array(9).fill(7), 'point-buy');
  original.creation = workspaceCreationContext(original);
  const on = setDesignOverride(original, true);
  const next = structuredClone(on);
  next.intrinsics.attributes[0].base = 8;
  next.utilities.notes = 'revised';
  next.background.ageGroup = 'Elder';
  const edited = recordDesignEdit(on, next);
  assert.equal(rawRollCosts(edited, data).total, 5);
  const off = setDesignOverride(edited, false);
  assert.equal(rawRollCosts(off, data).total, 0);
  assert.equal(off.utilities.notes, '');
  assert.equal(off.background.ageGroup, null);
  off.characterId = 'abcdef01';
  off.creation.locks = [];
  const loaded = migrateCharacterDraft(JSON.parse(JSON.stringify(normalizeCharacterDraftForStorage(off))));
  const restored = setDesignOverride(loaded, true);
  assert.equal(restored.characterId, 'abcdef01');
  assert.deepEqual(restored.creation.locks, []);
  assert.equal(restored.utilities.notes, 'revised');
  assert.equal(restored.background.ageGroup, 'Elder');
  assert.equal(rawRollCosts(restored, data).total, 5);
  const reset = recordDesignEdit(restored, { ...restored, utilities: { ...restored.utilities, notes: '' } });
  assert.equal(reset.designOverrides.fields['utilities.notes'], undefined);
});

test('changing age and legacy ZED together restores the original ZED and raw rolls', () => {
  const initial = rolls(Array(9).fill(9), 'imported');
  initial.background.ageGroup = 'Adult';
  Object.assign(initial.intrinsics, { zed: 12, speciesId: 'species-human', lineageId: 'lineage-baminati' });
  const sync = (a,b) => syncProperties(syncIntrinsics(applyImportedAgeChange(a,b,data),data),data);
  const start = setDesignOverride(initial, true);
  const edited = editImportedAttributes(editImportedZed(start, 1), { name: 'INT', delta: 1 });
  const elder = sync(edited, recordDesignEdit(edited, { ...edited, background: { ...edited.background, ageGroup: 'Elder' } }));
  assert.equal(elder.intrinsics.zed, 14);
  const off = sync(elder, setDesignOverride(elder, false));
  assert.equal(off.intrinsics.zed, 12);
  assert.equal(off.background.ageGroup, 'Adult');
  assert.equal(rawRollCosts(off, data).total, 99);
  const back = sync(off, setDesignOverride(off, true));
  assert.equal(back.intrinsics.zed, 14);
  assert.equal(rawRollCosts(back, data).total, 105);
});
