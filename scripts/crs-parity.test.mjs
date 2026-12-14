import './test-typescript-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { default: data } = await import('../src/data/index.ts');
const { migrateCharacterDraft } = await import('../src/lib/character-draft.ts');
const { createLibraryEntry, exportCharacter, importCharacter } = await import('../src/lib/character-library.ts');
const { projectCharacterSheet, sheetPhysicalIndexes } = await import('../src/lib/character-sheet-projection.ts');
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
  assert.equal(sheet.miscellaneous.find(row => row.name === 'Manapool').value, result.manapool);
  assert.equal(browser.calculateCharacterSheet(sheetPhysicalIndexes(result)).values.IndexWalk, result.walk);
});

function fixture(folder) {
  const read = name => JSON.parse(readFileSync(new URL('../data/characters/' + folder + '/' + name + '.json', import.meta.url)));
  const draft = migrateCharacterDraft(read('character'));
  const repaired = repairLegacySheetFrontConversion(draft, read('source-character'));
  return normalizeCharacterDraftForStorage(repaired);
}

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
});

test('recorded ZED, imported Leap and recorded Manapool survive a library round trip', () => {
  const draft = fixture('66f68ff5-giovanna-manroad');
  const saved = JSON.parse(JSON.stringify(exportCharacter(createLibraryEntry(draft))));
  const restored = importCharacter(saved).draft;
  const sheet = projectCharacterSheet(restored, data);
  assert.equal(sheet.attributes.find(x => x.name === 'ZED').value, 12);
  assert.equal(sheet.miscellaneous.find(x => x.name === 'Manapool').value, 8);
  assert.equal(nonPlayerAdjustmentsForAttribute('ZED', restored, data)
    .find(x => x.sourceDetail === 'Genetically Female').amount, -1);
  assert.match(sheet.history.skills, /Leap/);
  assert.match(sheet.history.traits, /Nightvision-3/);
  assert.match(sheet.history.traits, /\[Zucked\]/);
  assert.equal(calculateProperties(restored, data).geneticLeap, 0);
  restored.properties.calculated.manapool = 0;
  assert.equal(projectCharacterSheet(restored, data).miscellaneous.find(x => x.name === 'Manapool').value, 0);
});

test('browser and script use Forge indexes, including zero, without replaying Brawn or Allometry', () => {
  const draft = fixture('66f68ff5-giovanna-manroad');
  const result = calculateProperties(draft, data);
  assert.equal(result.allometric, 2);
  assert.equal(result.siz, 5);
  assert.equal(result.lift, 0);
  assert.equal(result.upward, -6);
  const input = { ...sheetPhysicalIndexes(result), SIZ: 5, STR: 3, Stature: 21, AllometricCarryAdjustment: 2, BrawnLevel: 6 };
  for (const { calculateCharacterSheet } of [browser, script]) {
    const { values } = calculateCharacterSheet(input);
    for (const key of ['Lift', 'Shoulder', 'Carry', 'Walk', 'Jog', 'Run', 'Lob', 'Pitch', 'Hurl', 'Up', 'Broad', 'Down']) {
      assert.equal(values['Index' + key], input['Forge' + key], key);
    }
    assert.equal(values.MOV, 15);
    assert.equal(calculateCharacterSheet(values).values.IndexUp, -6);
  }
});

test('acquired Leap requires facilitating conditions and never replaces genetic Leap', () => {
  const draft = fixture('66f68ff5-giovanna-manroad');
  const initial = calculateProperties(draft, data);
  draft.proficiencies.additionalSkills.push({ name: 'Leap', id: 'learned', source: 'player', level: 3 });
  const learned = calculateProperties(draft, data);
  assert.equal(learned.conditionalLeap, 1);
  assert.equal(learned.upward, initial.upward);
  draft.proficiencies.granted.push({ name: 'Leap', id: 'genetic', source: 'species', level: 1 });
  assert.equal(calculateProperties(draft, data).upward, initial.upward + 1);
  draft.proficiencies.granted.pop();
  assert.equal(calculateProperties(draft, data).upward, initial.upward);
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
