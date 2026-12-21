import './test-typescript-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { default: data } = await import('../src/data/index.ts');
const { migrateCharacterDraft } = await import('../src/lib/character-draft.ts');
const { createLibraryEntry, exportCharacter, importCharacter } = await import('../src/lib/character-library.ts');
const { projectAdjustment, projectCharacterSheet, sheetPhysicalIndexes } = await import('../src/lib/character-sheet-projection.ts');
const { stampLayout } = await import('../public/character-creator/adjustment-stamps.js');
const { normalizeCharacterDraftForStorage } = await import('../src/lib/import-character-creator.ts');
const { repairLegacySheetFrontConversion, sourceCapability } = await import('../src/lib/legacy-sheet-front-repair.ts');
const { calculateProperties } = await import('../src/lib/rules/properties.ts');
const { nonPlayerAdjustmentsForAttribute } = await import('../src/lib/rules/intrinsics.ts');
const browser = await import('../public/character-creator/character-sheet.js');
const script = await import('./character-sheet.ts');

test('a fresh Forge character uses generated values and retains the generated Notable Feature', async () => {
  const { createEmptyCharacterDraft } = await import('../src/lib/character-draft.ts');
  const { generatePreset, mechanicalPresets, normalizeGeneratedDraft } = await import('../src/lib/rules/preset-generation.ts');
  const human = data.species.flatMap(family => family.groups).find(group => group.name === 'Human');
  const draft = generatePreset(normalizeGeneratedDraft(createEmptyCharacterDraft(), data), data, {
    presetId: mechanicalPresets(data)[0].id, speciesId: human.catalogId,
  });
  draft.background.demographicSelections = [
    { id: 'feature', source: 'rule', sourceDetail: 'Notable feature D66 24', name: 'Beyond Zucked' },
  ];
  const result = calculateProperties(draft, data);
  const sheet = projectCharacterSheet(draft, data);
  assert.ok(sheet.background.notableFeatures.includes('Beyond Zucked'));
  assert.ok(!sheet.adjustments.some(item => item.target === 'ZED'));
  assert.equal(sheet.miscellaneous.find(row => row.name === 'Manapool').value, result.manapool);
  assert.equal(browser.calculateCharacterSheet(sheetPhysicalIndexes(result)).values.IndexWalk, result.walk);
});

function fixture(folder) {
  const read = name => JSON.parse(readFileSync(new URL('../data/characters/' + folder + '/' + name + '.json', import.meta.url)));
  const draft = migrateCharacterDraft(read('character'));
  const repaired = repairLegacySheetFrontConversion(draft, read('source-character'));
  return normalizeCharacterDraftForStorage(repaired);
}

test('score stamps overlap the printed left edge by 20% and stack toward the margin', () => {
  for (const [target, left] of [['Bodypoints', 33.54], ['Manapool', 248.37]]) {
    const [single] = stampLayout([{ target }]);
    assert.equal(single.size, 21);
    assert.ok(Math.abs(single.x + single.size / 2 - left - single.size * .2) < 1e-6);
  }
  const [inner, outer] = stampLayout([{ target: 'Resilience' }, { target: 'Resilience' }]);
  assert.ok(Math.abs(inner.x + inner.size / 2 - 33.54 - inner.size * .2) < 1e-6);
  assert.ok(outer.x - outer.size / 2 >= 0);
  assert.ok(Math.abs(inner.x - outer.x - .73 * 1.065 * inner.size) < .001);
  assert.ok(Math.abs(outer.y - inner.y - .36 * 1.065 * inner.size) < .001);
});

test('Zhoriki shows separate size and maximum-effort stamps without promoting imported Brawn', () => {
  const draft = fixture('480c0db9-zoey-the-short');
  const carrying = () => stampLayout(projectCharacterSheet(draft, data).adjustments)
    .filter(({ entry }) => entry.target === 'Carrying');
  const withReference = calculateProperties(draft, data);
  const pair = carrying();
  const [bonus, penalty] = stampLayout([{ target: 'Bodypoints', amount: 1 }, { target: 'Bodypoints', amount: -2 }]);
  assert.deepEqual([bonus.entry.amount, penalty.entry.amount], [1, -2]);
  assert.ok(Math.abs(bonus.x - penalty.x - .56 * 1.065 * bonus.size) < .001);
  assert.ok(bonus.y < penalty.y);
  assert.deepEqual(pair.map(({ entry, caption }) => [entry.filename, caption]), [
    ['decal-allo-plus-2.png', ''], ['decal-skill-plus-1.png', 'Max'],
  ]);
  assert.ok(pair[1].x > pair[0].x && pair[1].y < pair[0].y);
  draft.proficiencies.granted.push({ name: 'Brawn', id: 'grant', source: 'species', level: 1 });
  assert.deepEqual(carrying().map(({ entry }) => entry.source), ['Allometric Scaling', 'Brawn']);
  draft.proficiencies.granted.pop();
  draft.proficiencies.importedCapabilities = draft.proficiencies.importedCapabilities.filter(item => item.name !== 'Brawn');
  assert.equal(carrying().length, 1);
  assert.deepEqual(calculateProperties(draft, data), withReference);
});

test('Brawn throws floor per source and leave the printed indexes unchanged', () => {
  const draft = fixture('720b1724-margiela');
  const base = calculateProperties(draft, data);
  for (const [level, expected] of [[1, []], [3, [1]], [5, [2]]]) {
    draft.proficiencies.additionalSkills = [{ id: 'brawn', source: 'player', name: 'Brawn', level }];
    const result = calculateProperties(draft, data);
    assert.deepEqual([result.lob, result.pitch, result.hurl, result.shoulder, result.maxCarry],
      [base.lob, base.pitch, base.hurl, base.shoulder, base.maxCarry]);
    const stamps = projectCharacterSheet(draft, data).adjustments.filter(a => a.target === 'Throwing');
    assert.deepEqual(stamps.map(a => a.amount), expected);
    assert.ok(stamps.every(a => a.filename && a.inclusion === 'conditional'));
  }
});

test('Youth modifiers are separate from the imported final scores', () => {
  const draft = fixture('720b1724-margiela');
  const result = calculateProperties(draft, data);
  assert.equal(result.lines.find(line => line.label === 'Youth Age Group').bodypoints, -2);
  assert.equal(result.lines.find(line => line.label === 'Vanyrai lineage').bodypoints, 1);
  assert.equal(result.siz, 10);
  const sheet = projectCharacterSheet(draft, data);
  assert.equal(sheet.performance.find(row => row.name === 'Bodypoints').value, 10);
  assert.equal(sheet.performance.find(row => row.name === 'Resilience').value, 8);
  assert.equal(sheet.miscellaneous.find(row => row.name === 'Manapool').value, 6);
  assert.deepEqual(sheet.adjustments.map(a => [a.target, a.amount, a.filename]), [
    ['Bodypoints', -2, 'decal-minus-2.png'], ['Resilience', 2, 'decal-plus-2.png'],
  ]);
  assert.equal(result.resilience, 8);
  assert.equal(result.bodypoints, 10);
  draft.background.ageGroup = 'Adult';
  assert.ok(!projectCharacterSheet(draft, data).adjustments.some(item => item.source.startsWith('Youth')));
});

test('Beyond Zucked combines with Zucked on base Manapool without changing imported scores', () => {
  const draft = fixture('66f68ff5-giovanna-manroad');
  const saved = JSON.parse(JSON.stringify(exportCharacter(createLibraryEntry(draft))));
  const restored = importCharacter(saved).draft;
  const sheet = projectCharacterSheet(restored, data);
  assert.equal(sheet.attributes.find(x => x.name === 'ZED').value, 12);
  assert.equal(restored.properties.calculated.manapool, 8);
  assert.equal(sheet.miscellaneous.find(x => x.name === 'Manapool').value, 11);
  const mana = sheet.adjustments.filter(a => a.target === 'Manapool');
  assert.deepEqual(mana.map(a => [a.amount, a.filename]), [[-4, 'decal-minus-4.png']]);
  assert.match(mana[0].label, /Beyond Zucked -3, Zucked -1/);
  assert.deepEqual(sheet.adjustments.filter(a => a.target === 'Resistance').map(a => a.amount), [-1]);
  assert.equal(nonPlayerAdjustmentsForAttribute('ZED', restored, data)
    .find(x => x.sourceDetail === 'Genetically Female').amount, -1);
  assert.match(sheet.history.skills, /Leap/);
  assert.match(sheet.history.traits, /Nightvision-3/);
  assert.match(sheet.history.traits, /\[Zucked\]/);
  assert.equal(calculateProperties(restored, data).geneticLeap, 0);
  assert.ok(!sheet.adjustments.some(entry => entry.target === 'ZED'));
  assert.equal(sheet.adjustments.find(entry => entry.target === 'Resistance').source, 'Zucked');
  assert.deepEqual(sheet.adjustments.filter(entry => entry.family === 'allometric').map(entry => entry.target),
    ['Carrying', 'Jumping']);
  assert.ok(!sheet.adjustments.some(entry => entry.source === 'Genetically Female'));
  const zucked = restored.background.disabilities.find(a => a.catalogId === 'trait-zucked-x');
  zucked.level = 2;
  const amounts = () => projectCharacterSheet(restored, data).adjustments.filter(a => a.target === 'Manapool').map(a => a.amount);
  assert.deepEqual(amounts(), [-5]);
  restored.background.disabilities = restored.background.disabilities.filter(a => a !== zucked);
  assert.deepEqual(amounts(), [-3]);
  restored.background.demographicSelections = restored.background.demographicSelections.filter(a => !a.name.startsWith('Beyond Zucked'));
  assert.deepEqual(amounts(), []);
  assert.equal(projectCharacterSheet(restored, data).miscellaneous.find(x => x.name === 'Manapool').value, 8);
  restored.properties.calculated.manapool = 0;
  assert.equal(projectCharacterSheet(restored, data).miscellaneous.find(x => x.name === 'Manapool').value, 0);
});

test('browser and script use Forge indexes, including zero, without replaying Brawn or Allometry', () => {
  const draft = fixture('66f68ff5-giovanna-manroad');
  const result = calculateProperties(draft, data);
  assert.equal(result.allometric, 2);
  assert.equal(result.siz, 5);
  assert.equal(result.lift, -2);
  assert.equal(result.upward, -8);
  assert.equal(result.downward, -5);
  assert.equal(result.scalars.downward, '3');
  assert.equal(result.agilityFeet, 8);
  const input = { ...sheetPhysicalIndexes(result), SIZ: 5, STR: 3, Stature: 21, AllometricCarryAdjustment: 2, BrawnLevel: 6 };
  for (const { calculateCharacterSheet } of [browser, script]) {
    const { values } = calculateCharacterSheet(input);
    for (const key of ['Lift', 'Shoulder', 'Carry', 'Walk', 'Jog', 'Run', 'Lob', 'Pitch', 'Hurl', 'Up', 'Broad', 'Down']) {
      assert.equal(values['Index' + key], input['Forge' + key], key);
    }
    assert.equal(values.MOV, 15);
    assert.equal(calculateCharacterSheet(values).values.IndexUp, -8);
  }
});

test('Downward uses the higher of MOV minus 20 and standing Upward plus 3', () => {
  for (const { calculateCharacterSheet } of [browser, script]) {
    for (const [strength, up, down] of [[3, -11, -7], [10, -8, -5]]) {
      const { values } = calculateCharacterSheet({
        STR: strength, SIZ: 12, Stature: 50, ForgeWalk: 7, ForgeJog: 10, ForgeRun: 13,
      });
      assert.equal(values.IndexUp, up);
      assert.equal(values.IndexDown, down);
    }
  }
});

test('acquired Leap requires facilitating conditions and never replaces genetic Leap', () => {
  const draft = fixture('66f68ff5-giovanna-manroad');
  const initial = calculateProperties(draft, data);
  assert.equal(projectCharacterSheet(draft, data).adjustments.find(a => a.source === 'Imported Leap')?.amount, 1);
  draft.proficiencies.additionalSkills.push({ name: 'Leap', id: 'learned', source: 'player', level: 3 });
  const learned = calculateProperties(draft, data);
  assert.equal(learned.conditionalLeap, 1);
  assert.equal(learned.upward, initial.upward);
  draft.proficiencies.granted.push({ name: 'Leap', id: 'genetic', source: 'species', level: 1 });
  assert.equal(calculateProperties(draft, data).upward, initial.upward);
  const entries = projectCharacterSheet(draft, data).adjustments;
  const jumps = stampLayout(entries).filter(({ entry }) => entry.target === 'Jumping');
  assert.deepEqual(jumps.map(({ entry, caption }) => [entry.filename, caption]), [
    ['decal-allo-plus-2.png', ''], ['decal-plus-1.png', ''], ['decal-plus-1.png', 'Assisted'],
  ]);
  assert.deepEqual(stampLayout(projectCharacterSheet(draft, data).adjustments), stampLayout(entries));
  for (const [index, stamp] of jumps.entries()) {
    assert.equal(stamp.page, 'back');
    if (index) {
      const previous = jumps[index - 1];
      assert.ok(Math.abs(stamp.x - previous.x - .73 * stamp.size) < .001);
      assert.ok(Math.abs(Math.abs(stamp.y - previous.y) - .36 * stamp.size) < .001);
    }
  }
  draft.proficiencies.granted.pop();
  assert.equal(calculateProperties(draft, data).upward, initial.upward);
  assert.ok(!projectCharacterSheet(draft, data).adjustments.some(entry => entry.source === 'Genetic Leap'));
});

test('legacy ranks annotate the sheet using Skill-only and mixed Trait colors', () => {
  const dawn = fixture('200ac4bd-dawn-the-hobit-cheetah');
  const before = structuredClone(dawn);
  const decals = projectCharacterSheet(dawn, data).adjustments;
  assert.equal(decals.find(item => item.target === 'Jumping').filename, 'decal-plus-6.png');
  assert.equal(decals.find(item => item.target === 'Movement').filename, 'decal-plus-3.png');
  assert.equal(decals.find(item => item.target === 'Resilience').filename, 'decal-plus-1.png');
  assert.deepEqual(dawn, before);
  dawn.proficiencies.granted.push({ id: 'athletics', name: 'Athletics', source: 'species', level: 4 });
  assert.equal(projectCharacterSheet(dawn, data).adjustments.find(item =>
    item.source === 'Athletics').filename, 'decal-skill-plus-4.png');
});

test('decal amounts floor before artwork selection and never clamp large integers', () => {
  const entry = { target: 'Jumping', family: 'allometric', source: 'Allometric Scaling' };
  for (const family of ['allometric', 'ordinary', 'skill']) {
    for (const amount of [-6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6]) {
      const { filename } = projectAdjustment({ ...entry, amount, family });
      if (family === 'skill') assert.equal(filename, 'decal-skill-' +
        (amount < 0 ? 'minus-' : 'plus-') + Math.abs(amount) + '.png');
      assert.ok(readFileSync(new URL('../data/decals/' + filename, import.meta.url)).length > 0);
    }
  }
  assert.equal(projectAdjustment({ ...entry, amount: 1.5 }).amount, 1);
  assert.equal(projectAdjustment({ ...entry, amount: -1.5 }).amount, -2);
  for (const amount of [-8, 7]) {
    const projected = projectAdjustment({ ...entry, amount });
    assert.equal(projected.filename, null);
    assert.equal(Number(projected.signed), amount);
  }
});

test('changing ranks updates decals independently of generated base scores', async () => {
  const { createEmptyCharacterDraft } = await import('../src/lib/character-draft.ts');
  const { generatePreset, mechanicalPresets, normalizeGeneratedDraft } = await import('../src/lib/rules/preset-generation.ts');
  const { syncProperties } = await import('../src/lib/rules/properties.ts');
  const human = data.species.flatMap(f => f.groups).find(g => g.name === 'Human');
  const draft = generatePreset(normalizeGeneratedDraft(createEmptyCharacterDraft(), data), data, {
    presetId: mechanicalPresets(data)[0].id, speciesId: human.catalogId,
  });
  draft.proficiencies.granted = [];
  draft.proficiencies.additionalSkills = [];
  draft.background.disabilities = [];
  const base = projectCharacterSheet(syncProperties(draft, data), data);
  const indexes = sheetPhysicalIndexes(calculateProperties(draft, data));
  const stale = structuredClone(draft);
  Object.assign(stale.properties.calculated, { Resilience: 123, Endurance: 123, FavorDice: 123 });
  const exported = projectCharacterSheet(stale, data);
  assert.deepEqual(exported.performance, base.performance);
  assert.deepEqual(exported.miscellaneous, base.miscellaneous);
  for (const [name, target] of [['Grit','Resilience'], ['Athletics','Endurance'], ['Deity','Favor Dice'],
    ['Zucked','Resistance'], ['Zucked','Manapool'], ['Regeneration','Recovery Rate'], ['Thrower','Throwing']]) {
    for (const level of [1, 3, 2, 0]) {
      draft.proficiencies.additionalSkills = level ? [{ name, level, source: 'player', id: name }] : [];
      const sheet = projectCharacterSheet(syncProperties(draft, data), data);
      assert.deepEqual(sheet.performance, base.performance);
      assert.deepEqual(sheet.miscellaneous, base.miscellaneous);
      assert.deepEqual(sheetPhysicalIndexes(calculateProperties(draft, data)), indexes);
      const expected = name === 'Thrower' ? Math.floor(level / 2) : name === 'Zucked' ? -level : level;
      assert.deepEqual(sheet.adjustments.filter(a => a.source === name && a.target === target).map(a => a.amount),
        expected ? [expected] : [], name + ' ' + level);
    }
  }
});

test('species change replaces scaling and does not mutate the draft', () => {
  const draft = fixture('66f68ff5-giovanna-manroad');
  const alef = fixture('720b1724-margiela');
  assert.ok(projectCharacterSheet(draft, data).adjustments.some(item => item.family === 'allometric'));
  for (const key of ['speciesFamilyId', 'speciesId', 'lineageId']) draft.intrinsics[key] = alef.intrinsics[key];
  const before = JSON.stringify(draft);
  assert.ok(!projectCharacterSheet(draft, data).adjustments.some(item => item.family === 'allometric'));
  assert.equal(JSON.stringify(draft), before);
});

test('unnumbered source entries preserve unambiguous saved ranks and specialization formats', () => {
  const draft = fixture('c57bbb43-illian-the-wizard');
  assert.match(projectCharacterSheet(draft, data).history.traits, /v-Magic-5/);
  assert.equal(sourceCapability({ name: 'Read', rank: 0 }).level, 1);
  assert.throws(() => sourceCapability({ name: '!Read' }), /Zero-rated/);
  const entry = sourceCapability({ name: 'Lore', rank: 3, specializations: [{ name: 'History', rank: 2 }],
    specializationRanks: { Culture: 3 } });
  assert.deepEqual(entry.specializationRanks, { History: 2, Culture: 3 });
});
