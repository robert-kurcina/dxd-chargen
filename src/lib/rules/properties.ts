import type { StaticData } from '@/data';
import { isLegacyImportedCharacter, type CharacterDraft, type SourcedSelection } from '@/lib/character-draft';
import { getAttributeDm } from '@/lib/character-logic';
import { sheetAttributeValue, getLineageName, getSpeciesChoice, getTradePackage, getTradeSpecialization, nonPlayerAdjustmentsForAttribute, strifeParents } from './intrinsics';
import type { StepAssessment } from './background';
import { calculateGaits } from './movement';
import { specializationRanksForSelection } from './proficiencies';

const PROPERTY_STEPS = new Set(['properties-height-weight', 'properties-calculations']);

export function isPropertyStep(stepValue: string) {
  return PROPERTY_STEPS.has(stepValue);
}

type CharacteristicRow = {
  lineage?: string;
  stature?: number;
  build?: number;
  bodypoints?: number;
};

type AdjustmentLine = { label: string; stature: number; build: number; bodypoints?: number };

export type SheetAdjustment = {
  target: 'Bodypoints' | 'Recovery Rate' | 'Endurance' | 'Resilience' | 'Resistance' | 'Manapool'
    | 'Favor Dice' | 'Carrying' | 'Jumping' | 'Movement' | 'Throwing' | 'ZED';
  source: string;
  ageGroup?: boolean;
  breakdown?: string;
  amount: number;
  family: 'ordinary' | 'allometric' | 'skill';
  unit: 'property' | 'index' | 'test DM';
  inclusion: 'calculated' | 'recorded' | 'conditional';
  condition?: string;
  duration: 'permanent' | 'situational';
};

function characteristicTable(speciesName: string, data: StaticData): CharacteristicRow[] {
  switch (speciesName) {
    case 'Alef': return data['adjustments-characteristics-alef'];
    case 'Babbita': return data['adjustments-characteristics-babbita'];
    case 'Cherigili': return data['adjustments-characteristics-cherigili'];
    case 'Drauf': return data['adjustments-characteristics-drauf'];
    case 'Gnoan': return data['adjustments-characteristics-gnoan'];
    case 'Human': return data['adjustments-characteristics-human'];
    case 'Klenari': return data['adjustments-characteristics-klenari'];
    case 'Kriket': return data['adjustments-characteristics-kriket'];
    case 'Stonefolk': return data['adjustments-characteristics-stonefolk'];
    default: return [];
  }
}

function num(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function normalizeName(value: string) {
  return value
    .replace(/^\[/, '')
    .replace(/\]$/, '')
    .split(' > ')[0]
    .replace(/\s+X$/, '')
    .trim()
    .toLowerCase();
}

function allSelections(draft: CharacterDraft): SourcedSelection[] {
  return [
    ...draft.proficiencies.granted,
    ...draft.proficiencies.additionalSkills,
    ...draft.background.disabilities,
  ];
}

/** Combine grants as highest level +1 per duplicate; add purchased increments separately. */
export function effectiveTraitLevel(draft: CharacterDraft, traitName: string, include: (selection: SourcedSelection) => boolean = () => true) {
  const key = normalizeName(traitName);
  const matches = allSelections(draft).filter((selection) => normalizeName(selection.name) === key && (selection.level ?? 1) > 0 && include(selection));
  const grants = matches.filter(selection => selection.purchaseMode !== 'increment');
  const increments = matches.filter(selection => selection.purchaseMode === 'increment');
  const granted = grants.length ? Math.max(...grants.map(selection => selection.level ?? 1)) + grants.length - 1 : 0;
  return Math.min(9, granted + increments.reduce((total, selection) => total + (selection.level ?? 1), 0));
}

function scaleRow(value: number, data: StaticData) {
  const clamped = Math.max(0, Math.min(99, Math.trunc(value)));
  return {
    row: data.physicalScale.find((entry) => entry.value === clamped) ?? data.physicalScale[0],
    clamped: clamped !== Math.trunc(value),
  };
}

export function physicalBreakdown(draft: CharacterDraft, data: StaticData) {
  const species = getSpeciesChoice(draft, data)?.group.name ?? (draft.intrinsics.childOfStrife ? strifeParents(draft)?.fatherGroup : null) ?? null;
  const lineageName = getLineageName(draft, data);
  if (!species) return null;
  const table = characteristicTable(species, data);
  const baseline = table.find((row) => row.lineage === 'BASE-LINE');
  const lineage = lineageName ? table.find((row) => row.lineage === lineageName) : undefined;
  const physicalAgeRank = data.ageGroups.find((row) => row.ageGroup === draft.background.ageGroup)?.rank;
  const adultOrOlder = physicalAgeRank != null && /^\d+$/.test(physicalAgeRank) && Number(physicalAgeRank) >= 4;
  const female = draft.background.geneticallyFemale && adultOrOlder ? table.find((row) => row.lineage === 'female') : undefined;
  if (!baseline) return null;

  const age = data.characteristicModifiers.find((row) => row.Group === draft.background.ageGroup);
  const trade = getTradePackage(draft, data);
  const specialization = getTradeSpecialization(draft, data);
  const fort = sheetAttributeValue('FOR', draft);
  if (fort == null) return null;

  const lines: AdjustmentLine[] = [
    { label: `${species} baseline`, stature: num(baseline.stature), build: num(baseline.build), bodypoints: num(baseline.bodypoints) },
  ];
  if (lineageName && lineage) lines.push({ label: `${lineageName} lineage`, stature: num(lineage.stature), build: num(lineage.build), bodypoints: num(lineage.bodypoints) });
  if (female) lines.push({ label: 'Genetically Female', stature: num(female.stature), build: num(female.build), bodypoints: num(female.bodypoints) });
  if (age) lines.push({ label: `${age.Group} Age Group`, stature: num(age.Stature), build: num(age.Build), bodypoints: num(age.Bodypoints) });
  if (trade) lines.push({ label: `${trade.trade} Trade`, stature: num(trade.adjustments.stature), build: num(trade.adjustments.build), bodypoints: num(trade.adjustments.bodypoints) });
  if (trade && specialization) lines.push({ label: `${trade.trade} — ${specialization.name}`, stature: num(specialization.adjustments.stature), build: num(specialization.adjustments.build), bodypoints: num(specialization.adjustments.bodypoints) });

  // Stature starts from Species Stature; Species Build is applied only after final Stature becomes Build's base.
  const statureAdjustment = Math.max(-2, Math.min(2, Math.trunc(draft.properties.statureAdjustment ?? 0)));
  const buildAdjustment = Math.max(-2, Math.min(2, Math.trunc(draft.properties.buildAdjustment ?? 0)));
  const finalStature = Math.trunc(
    num(baseline.stature)
    + num(lineage?.stature)
    + num(female?.stature)
    + num(age?.Stature)
    + num(trade?.adjustments.stature)
    + num(specialization?.adjustments.stature)
    + statureAdjustment + (draft.importedAge?.statureOffset ?? 0)
  );

  const brawn = effectiveTraitLevel(draft, 'Brawn');
  const fortDm = getAttributeDm(fort);
  const baseBuild = Math.trunc(
    finalStature
    + num(baseline.build)
    + num(lineage?.build)
    + num(female?.build)
    + num(age?.Build)
    + num(trade?.adjustments.build)
    + num(specialization?.adjustments.build)
    + fortDm
    + brawn
    + buildAdjustment + (draft.importedAge?.buildOffset ?? 0)
  );
  const weightAdjustment = Math.max(-9, Math.min(9, Math.trunc(draft.properties.weightAdjustment ?? 0)));
  const build = baseBuild + weightAdjustment;
  const statureScale = scaleRow(finalStature, data);
  const buildScale = scaleRow(build, data);
  const bodyBuildScale = scaleRow(weightAdjustment > 0 ? baseBuild : build, data);
  // Age still affects stature and build. Its direct Bodypoints modifier is a decal.
  const bodyAdjustment = num(baseline.bodypoints)
    + num(lineage?.bodypoints)
    + num(female?.bodypoints)
    + num(trade?.adjustments.bodypoints)
    + num(specialization?.adjustments.bodypoints);

  return {
    species,
    lineageName,
    lines,
    finalStature,
    baseBuild,
    build,
    weightAdjustment,
    statureAdjustment,
    buildAdjustment,
    height: statureScale.row.height,
    heightInches: statureScale.row.heightInches,
    weightPounds: buildScale.row.weightPounds,
    siz: buildScale.row.siz,
    bodySiz: bodyBuildScale.row.siz,
    bodyAdjustment,
    bodypoints: Math.max(1, bodyBuildScale.row.siz + bodyAdjustment),
    profile: Math.trunc((finalStature + build) / 2),
    clamped: statureScale.clamped || buildScale.clamped || bodyBuildScale.clamped,
    brawn,
    fortDm,
  };
}

function scalar(index: number, data: StaticData) {
  const direct = data.universalTable.find((entry) => entry.Index === Math.trunc(index))?.Scalar;
  if (direct) return direct;
  return String(index);
}

function scalarNumber(index: number, data: StaticData) {
  const text = scalar(index, data).replace(/\s+/g, '').toUpperCase();
  const m = text.match(/^(-?\d+(?:\.\d+)?)([KMG])?$/);
  if (!m) return 0;
  const multiplier = m[2] === 'K' ? 1e3 : m[2] === 'M' ? 1e6 : m[2] === 'G' ? 1e9 : 1;
  return Number(m[1]) * multiplier;
}

/** Creation reference; runtime callers may supply current Concern Degrees.
 * Training must explicitly support breath-holding. Ordinary Athletics/Swim
 * levels alone do not establish such training for Humans.
 */
export function humanPhysiologicalLimits(
  fort: number,
  data: StaticData,
  { athletics = 0, swim = 0, stressDegrees = 0, wearinessDegrees = 0, infatigible = 0 } = {},
) {
  const gaspIndex = fort + Math.max(0, athletics, swim) - 12;
  return {
    gaspTurns: Math.max(1, Math.trunc(scalarNumber(gaspIndex, data))),
    sleepHours: 6 + scalarNumber(infatigible, data) + getAttributeDm(fort) - Math.max(0, stressDegrees) - Math.max(0, wearinessDegrees),
  };
}

function breathHoldingTraining(draft: CharacterDraft, traitName: string) {
  const relevant = allSelections(draft).filter(selection =>
    normalizeName(selection.name) === normalizeName(traitName)
    && /breath[ -]?hold|freediv|free div|apnea|apnoea/i.test(
      [selection.name, selection.specialization, selection.sourceDetail,
        ...Object.keys(selection.specializationRanks ?? {})].filter(Boolean).join(' '),
    ),
  );
  if (!relevant.length) return 0;
  return Math.min(9, Math.max(...relevant.map(s => Math.max(1, s.level ?? 1))) + relevant.length - 1);
}

export function hasRecordedPhysique(draft: CharacterDraft): draft is CharacterDraft & {
  properties: { stature: number; build: number; siz: number; heightInches: number; weightPounds: number };
} {
  return !draft.importedAge && draft.completedSteps.includes('properties-calculations')
    && isLegacyImportedCharacter(draft)
    && draft.properties.stature != null
    && draft.properties.build != null
    && draft.properties.heightInches != null
    && draft.properties.weightPounds != null
    && draft.properties.siz != null
    && Object.keys(draft.properties.calculated).length > 0;
}

export function calculateProperties(draft: CharacterDraft, data: StaticData) {
  const generated = physicalBreakdown(draft, data);
  if (!generated) return null;
  // Index calculations must use the same physique as the completed sheet.
  const overweight = Math.max(0, draft.properties.weightAdjustment ?? 0);
  const physical = hasRecordedPhysique(draft) ? {
    ...generated,
    finalStature: draft.properties.stature,
    build: draft.properties.build,
    heightInches: draft.properties.heightInches,
    weightPounds: draft.properties.weightPounds,
    profile: draft.properties.profile ?? generated.profile,
    siz: draft.properties.siz,
    bodySiz: overweight > 0
      ? scaleRow(draft.properties.build - overweight, data).row.siz
      : draft.properties.siz,
  } : generated;
  const attr = (name: string) => sheetAttributeValue(name, draft) ?? 0;
  const dm = (name: string) => getAttributeDm(attr(name));
  const pml = Math.max(1, draft.proficiencies.pml ?? 1);
  const allometricSpeciesName = getSpeciesChoice(draft, data)?.group.name;
  const allometricSpeciesBuild = (() => {
    if (!allometricSpeciesName) return 50;
    const baseline = characteristicTable(allometricSpeciesName, data).find((row) => row.lineage === 'BASE-LINE');
    return num(baseline?.stature) + num(baseline?.build);
  })();
  const speciesSiz = scaleRow(allometricSpeciesBuild, data).row.siz;
  // Page 114 provides canonical species SIZ bands for playable Sophonts. Use
  // those named bands where established; the scalar formula remains a fallback
  // for species not listed in the reference table.
  const canonicalAllometricBySpecies: Record<string, number> = {
    Human: 0, Alef: 0,
    Drauf: 1, Babbita: 1,
    Klenari: 2, Gnoan: 2, Kriket: 2,
    Stonefolk: -1,
  };
  const allometric = allometricSpeciesName && allometricSpeciesName in canonicalAllometricBySpecies
    ? canonicalAllometricBySpecies[allometricSpeciesName]
    : Math.trunc((13 - speciesSiz) / 3);
  const brawn = physical.brawn;
  const thrower = effectiveTraitLevel(draft, 'Thrower');
  const leap = effectiveTraitLevel(draft, 'Leap');
  // Only documented Species/Lineage grants establish the permanent genetic
  // bonus. Learned Leap requires a facilitating surface or device in play.
  const geneticLeap = effectiveTraitLevel(draft, 'Leap', selection => selection.source === 'species' || selection.source === 'lineage');
  const learnedLeap = effectiveTraitLevel(draft, 'Leap', selection => selection.source !== 'species' && selection.source !== 'lineage');
  const conditionalLeap = Math.floor(learnedLeap / 3);
  const intrinsicSprint = effectiveTraitLevel(draft, 'Sprint', selection =>
    selection.source === 'species' || selection.source === 'lineage');
  const skilledSprint = effectiveTraitLevel(draft, 'Sprint', selection =>
    selection.source !== 'species' && selection.source !== 'lineage');
  const sprint = intrinsicSprint + skilledSprint;
  const sprintMovBonus = intrinsicSprint + Math.floor(skilledSprint / 3);
  const athletics = effectiveTraitLevel(draft, 'Athletics');
  const focused = effectiveTraitLevel(draft, 'v-Focused');
  const grit = effectiveTraitLevel(draft, 'Grit');
  const weakMinded = effectiveTraitLevel(draft, 'Weak-minded');
  const insufferableTypes = new Set(allSelections(draft)
    .filter(selection => normalizeName(selection.name) === 'insufferable' && (selection.level ?? 1) > 0)
    .flatMap(selection => Object.entries(specializationRanksForSelection(selection, draft, data))
      .filter(([, rank]) => rank > 0).map(([type]) => type.trim().toLowerCase()))).size;
  const affliction = effectiveTraitLevel(draft, 'Affliction');
  const prissy = effectiveTraitLevel(draft, 'Prissy');
  const zucked = effectiveTraitLevel(draft, 'Zucked');
  const deity = effectiveTraitLevel(draft, 'Deity');
  const regenerate = effectiveTraitLevel(draft, 'v-Regenerate');
  const regeneration = effectiveTraitLevel(draft, 'Regeneration');
  // The decal shows the higher applicable bonus.
  // The GM chooses the applicable Trait for a particular recovery.
  const regenerationRecoveryBonus = Math.max(regeneration, regenerate);
  const robust = effectiveTraitLevel(draft, 'Robust');

  const siz = physical.siz;
  const adjMov = dm('STR') + dm('REF') - getAttributeDm(siz);
  const importedMov = !draft.importedAge && isLegacyImportedCharacter(draft)
    ? draft.intrinsics.attributes.find((entry) => entry.name === 'MOV')?.base
    : null;
  const baseGaits = calculateGaits(physical.finalStature, adjMov);
  const movementSources = importedMov == null ? nonPlayerAdjustmentsForAttribute('MOV', draft, data) : [];
  const directMovAdjustment = importedMov != null
    ? importedMov - baseGaits.runBase
    : movementSources.reduce((total, adjustment) => total + adjustment.amount, draft.importedAge?.movementOffset ?? 0);
  // Playable Sophonts use their established Species/lineage offsets.
  // The Forge has no separate Somaform selector.
  const { walk, jog, run, mov } = calculateGaits(physical.finalStature, adjMov, directMovAdjustment);
  const movDm = getAttributeDm(mov);
  const agilityIndex = mov - 16 + Math.floor(effectiveTraitLevel(draft, 'Tall') / 2) - 3 * Math.min(3, effectiveTraitLevel(draft, 'Lumbering'));

  // Compute unstamped indexes before rounding, limits and scalar lookups.
  const brawnThrow = Math.floor(brawn / 2);
  const trainedThrow = Math.floor(thrower / 2);
  const lob = Math.trunc(attr('STR') - 15);
  const pitch = Math.trunc(attr('STR') - 12);
  const hurl = Math.trunc(attr('STR') + siz - 12);

  const physicality = Math.max(attr('STR'), siz);
  const lift = Math.trunc(siz + attr('STR') / 2 - 9);
  const shoulder = physicality - 9;
  const shoulderBonus = Math.floor(brawn / 3);
  const carry = Math.min(attr('STR'), physicality - 9) - 3;
  const maxEffortBonus = 5 + dm('FOR');
  const maxLift = lift + maxEffortBonus;
  const maxShoulder = shoulder + maxEffortBonus;
  const maxCarry = carry + maxEffortBonus;

  const upward = Math.max(attr('STR') - siz - 6, mov - 24);
  const broad = Math.trunc(upward + physical.finalStature / 10);
  const downward = Math.max(mov - 20, upward + 3);

  // Primary Mutations increase these properties only at completed PML intervals.
  const reserveBonus = Math.floor(pml / 2);
  const recoveryBonus = Math.floor(pml / 3);
  const hitpoints = Math.max(1, 10 + dm('REF') + dm('POW') + dm('PRE') + movDm + pml * 3);
  const recovery = Math.max(1, Math.trunc(3 + dm('POW') + dm('FOR') + siz / 5 + recoveryBonus));
  const ageRank = data.ageGroups.find((row) => row.ageGroup === draft.background.ageGroup)?.rank;
  const femaleConcernBonus = draft.background.geneticallyFemale && Number(ageRank) >= 1 ? 1 : 0;
  const endurance = Math.max(1, Math.trunc(3 + attr('FOR') + reserveBonus) + femaleConcernBonus);
  const resilienceAge = num(data.characteristicModifiers.find((row) => row.Group === draft.background.ageGroup)?.Resilience);
  const resilience = Math.max(1, Math.trunc(3 + (2 * attr('POW')) / 3 + reserveBonus) + femaleConcernBonus);
  const resistance = Math.max(1, Math.trunc(3 + (4 * siz) / 3 + reserveBonus));
  const manapool = Math.max(0, (draft.intrinsics.zed ?? 0) + getAttributeDm(physical.bodySiz));
  const cellburn = Math.max(1, dm('PRE') + dm('KNO') + dm('POW'));
  const favorDice = Math.max(0, pml);

  // Direct decals are separate from the base. Structural contributions stay in the formula.
  // A recorded score has unknown historical inclusion. Never replay these
  // amounts against it. PML already has its own star row.
  const adjustments: SheetAdjustment[] = [];
  function add(target: SheetAdjustment['target'], source: string, amount: number,
    unit: SheetAdjustment['unit'] = 'property', condition?: string, family: SheetAdjustment['family'] = 'ordinary', ageGroup = false) {
    if (!amount || !Number.isFinite(amount)) return;
    const structural = (target === 'Bodypoints' && !ageGroup) || source === 'Genetically Female'
      || (target === 'Movement' && !condition);
    const recorded = (unit === 'property' || target === 'Manapool') && hasRecordedPhysique(draft);
    adjustments.push({ target, source, amount, family, unit, condition, ageGroup,
      duration: condition ? 'situational' : 'permanent',
      inclusion: recorded ? 'recorded' : structural ? 'calculated' : 'conditional' });
  }
  const ageLabel = draft.background.ageGroup + ' Age Group';
  for (const line of physical.lines) {
    add('Bodypoints', line.label, line.bodypoints ?? 0, 'property', undefined, 'ordinary', line.label === ageLabel);
  }
  add('Recovery Rate', regeneration >= regenerate ? 'Regeneration' : 'v-Regenerate', regenerationRecoveryBonus);
  add('Endurance', 'Athletics', athletics);
  add('Endurance', 'Sprint', sprint);
  add('Endurance', 'Affliction', -affliction);
  add('Endurance', 'Prissy', -prissy);
  add('Endurance', 'Genetically Female', femaleConcernBonus);
  add('Resilience', ageLabel, resilienceAge, 'property', undefined, 'ordinary', true);
  add('Resilience', 'Genetically Female', femaleConcernBonus);
  add('Resilience', 'v-Focused', focused);
  add('Resilience', 'Grit', grit);
  add('Resilience', 'Weak-minded', -weakMinded);
  add('Resilience', 'Insufferable', -insufferableTypes);
  add('Resistance', 'Zucked', -zucked);
  add('Favor Dice', 'Deity', deity);
  for (const target of ['Carrying', 'Jumping'] as const) {
    add(target, 'Allometric Scaling', allometric, 'index', undefined, 'allometric');
  }
  add('Carrying', 'Brawn (Basic Shoulder)', shoulderBonus, 'index');
  add('Carrying', 'Brawn', brawn, 'index', 'Maximum Lift, Shoulder and Carry only');
  add('Throwing', 'Brawn', brawnThrow, 'index');
  add('Throwing', 'Thrower', trainedThrow, 'index');
  add('Jumping', 'Genetic Leap', geneticLeap, 'index');
  add('Jumping', 'Learned Leap', conditionalLeap, 'index', 'Requires a facilitating surface or device');
  add('Movement', 'Sprint', sprintMovBonus, 'index', 'Only while sprinting');
  for (const entry of movementSources) add('Movement', entry.sourceDetail, entry.amount, 'index');
  // Accept only catalog features or their exact legacy label with the same
  // signed value. Free-form notes are never interpreted as mechanical input.
  let beyondZucked = 0;
  for (const feature of data.notableFeatures) {
    const modifier = /^([+-]\d+) ZED$/.exec(feature.attributes);
    if (!modifier) continue;
    const selected = draft.background.demographicSelections.some(entry =>
      (entry.sourceDetail === 'Notable feature' || entry.sourceDetail === `Notable feature D66 ${feature.d66}`)
      && (entry.name === feature.feature || entry.name === `${feature.feature} ${feature.attributes}`));
    if (!selected) continue;
    if (feature.feature === 'Beyond Zucked') beyondZucked = Number(modifier[1]);
    else add('ZED', feature.feature, Number(modifier[1]), 'test DM', 'Related Tests only, unless Distracted');
  }
  // Both penalties belong to the same Manapool decal. Only the actual
  // Zucked rank affects Resistance. Never grant a rank from the feature text.
  if (beyondZucked) {
    adjustments.push({
      target: 'Manapool', source: 'Beyond Zucked', amount: beyondZucked - zucked,
      family: 'ordinary', unit: 'index', duration: 'permanent', inclusion: 'conditional',
      breakdown: `Beyond Zucked ${beyondZucked}` + (zucked ? `, Zucked ${-zucked}` : ''),
    });
  } else add('Manapool', 'Zucked', -zucked, 'index');
  const maxAdvantage = Math.max(1, 1 + Math.trunc((pml - 1) / 3));
  const infatigible = effectiveTraitLevel(draft, 'v-Infatigible');
  const swim = effectiveTraitLevel(draft, 'Swim');
  const aquatic = effectiveTraitLevel(draft, 'Aquatic');
  const amphibious = effectiveTraitLevel(draft, 'Amphibious');
  // The Forge has no live Concern clock. These are rested creation values.
  // Preserve the non-Human R10 reference pending species calibration.
  const limits = physical.species === 'Human'
    ? humanPhysiologicalLimits(attr('FOR'), data, {
        athletics: breathHoldingTraining(draft, 'Athletics'),
        swim: breathHoldingTraining(draft, 'Swim'),
        infatigible,
      })
    : {
        gaspTurns: Math.max(1, Math.trunc(scalarNumber(attr('FOR') + athletics + Math.max(swim, aquatic, amphibious) - 10, data))),
        sleepHours: scalarNumber(attr('FOR') - 5, data) + scalarNumber(infatigible, data) - 10,
      };
  // The saved keys and displayed values are expressed in actual turns/hours.
  // Respiratory adaptations change the calculated duration in whole Turns,
  // not the FOR Index or Sleep Limit. Only the specified Type applies.
  const respirationType = (selection: SourcedSelection) =>
    /(?:^|\s>\s)respiration\s*\]?$/i.test(selection.name.trim()) ||
    Object.entries(specializationRanksForSelection(selection, draft, data)).some(([name, rank]) => name.trim().toLowerCase() === 'respiration' && rank > 0);
  const respirationAdaptation = effectiveTraitLevel(draft, 'v-Adaptation', respirationType);
  const respirationWeakness = Math.min(3, effectiveTraitLevel(draft, 'Weakness', respirationType));
  const gaspTurns = Math.max(1, limits.gaspTurns + respirationAdaptation - respirationWeakness);
  const { sleepHours } = limits;
  const gaspTurnsScalar = String(gaspTurns);
  const sleepHoursScalar = String(sleepHours);

  return {
    ...physical,
    adjustments,
    allometric,
    speciesSiz,
    hitpoints,
    bodypoints: physical.bodypoints,
    recovery,
    physicality,
    gaspTurns,
    respirationAdaptation,
    respirationWeakness,
    sleepHours,
    gaspTurnsScalar,
    sleepHoursScalar,
    maxAdvantage,
    endurance,
    resilience,
    resistance,
    favorDice,
    manapool,
    cellburn,
    walk, jog, run, mov, adjMov, directMovAdjustment, intrinsicSprint, skilledSprint, sprintMovBonus,
    // Agility uses the canonical R10 progression, including sub-foot distances.
    agilityIndex,
    nimbleAgilityBonus: effectiveTraitLevel(draft, 'Nimble'),
    agilityFeet: scalarNumber((agilityIndex % 10 + 10) % 10, data) * 10 ** Math.floor(agilityIndex / 10),
    runMph: scalar(mov - 12, data),
    lob, pitch, hurl,
    lift, shoulder, carry,
    maxLift, maxShoulder, maxCarry,
    upward, broad, downward,
    geneticLeap, conditionalLeap,
    runningUpward: upward + 2,
    runningBroad: broad + 3,
    meleeAttackDm: dm('CCA'),
    meleeDefendDm: dm('CCA'),
    rangeAttackDm: dm('RCA'),
    rangeDefendDm: dm('REF'),
    hastyActions: Math.max(0, Math.trunc(dm('REF') / 3)),
    attentiveRegenerationBonus: regenerate > 0 ? pml * regenerate : 0,
    regenerationRecoveryBonus,
    geneticRegenerationLevel: regeneration,
    magicalRegenerationLevel: regenerate,
    robustRecoveryBonus: robust,
    dms: { CCA: dm('CCA'), RCA: dm('RCA'), REF: dm('REF'), INT: dm('INT'), KNO: dm('KNO'), PRE: dm('PRE'), POW: dm('POW'), STR: dm('STR'), FOR: dm('FOR'), SIZ: getAttributeDm(siz), MOV: movDm },
    traitAdjustments: { brawn, thrower, leap, sprint, athletics, focused, grit, weakMinded, insufferableTypes, affliction, prissy, zucked, deity, regenerate, robust },
    scalars: {
      lob: scalar(lob, data), pitch: scalar(pitch, data), hurl: scalar(hurl, data),
      lift: scalar(lift, data), shoulder: scalar(shoulder, data), carry: scalar(carry, data),
      maxLift: scalar(maxLift, data), maxShoulder: scalar(maxShoulder, data), maxCarry: scalar(maxCarry, data),
      walk: scalar(walk, data), jog: scalar(jog, data), run: scalar(run, data),
      upward: scalar(upward, data), broad: scalar(broad, data), downward: scalar(downward, data),
    },
  };
}

/** Anchor age changes to the original sheet so repeated edits never accumulate modifiers. */
export function applyImportedAgeChange(before: CharacterDraft, next: CharacterDraft, data: StaticData): CharacterDraft {
  const group = before.background.ageGroup;
  if (!group || !next.background.ageGroup || group === next.background.ageGroup || !isLegacyImportedCharacter(next)) return next;
  const previous = before.importedAge;
  const originalGroup = previous?.group ?? group;
  // A global Override toggle can change the selected ZED and age in the same edit.
  const originalZed = next.intrinsics.zed == null ? null : next.intrinsics.zed - (previous?.zedOffset ?? 0);
  if (previous && next.background.ageGroup === originalGroup) {
    const { importedAge: _age, ...restored } = next;
    return {
      ...restored,
      background: { ...next.background, ageYears: previous.years },
      intrinsics: { ...next.intrinsics, zed: originalZed },
      properties: {
        ...previous.properties,
        statureAdjustment: next.properties.statureAdjustment,
        buildAdjustment: next.properties.buildAdjustment,
        weightAdjustment: next.properties.weightAdjustment,
        calculated: {
          ...previous.properties.calculated,
          ...(next.properties.calculated.xp == null ? {} : { xp: next.properties.calculated.xp }),
        },
      },
    };
  }
  const adjustment = (name: string, draft: CharacterDraft) =>
    nonPlayerAdjustmentsForAttribute(name, draft, data).reduce((sum, line) => sum + line.amount, 0);
  const original = { ...next, background: { ...next.background, ageGroup: originalGroup } };
  const zedOffset = adjustment('ZED', next) - adjustment('ZED', original);
  let baseline = previous;
  if (!baseline) {
    const physical = physicalBreakdown(before, data);
    const scores = calculateProperties(before, data);
    const statureOffset = physical && hasRecordedPhysique(before) ? before.properties.stature - physical.finalStature : 0;
    baseline = {
      group, years: before.background.ageYears, properties: before.properties, zedOffset,
      statureOffset,
      buildOffset: physical && hasRecordedPhysique(before) ? before.properties.build - physical.build - statureOffset : 0,
      movementOffset: scores ? scores.directMovAdjustment - adjustment('MOV', before) : null,
    };
  }
  return {
    ...next,
    importedAge: { ...baseline, zedOffset },
    intrinsics: { ...next.intrinsics, zed: originalZed == null ? null : originalZed + zedOffset },
  };
}

export function syncProperties(draft: CharacterDraft, data: StaticData): CharacterDraft {
  // Imported sheets already contain the final, canonical physique and derived
  // scores. Replaying newer Forge rules would double-apply parts of their legacy
  // build (for example Brawn) and inflate SIZ/weight.
  if (hasRecordedPhysique(draft)) return draft;
  // Imported XP is stored alongside derived scores but is never recalculated.
  const { xp } = draft.properties.calculated;
  const resources: Record<string, number | string> = draft.importedAge
    ? { ...draft.importedAge.properties.calculated, ...(xp == null ? {} : { xp }) }
    : xp == null ? {} : { xp };
  const result = calculateProperties(draft, data);
  if (!result) {
    // A loaded, completed sheet may contain authoritative calculated values from
    // the legacy character creator even when its historical species/heritage IDs
    // cannot be replayed by the current Forge catalogues. Do not erase those
    // persisted values merely because modern recalculation is unavailable.
    if (draft.completedSteps.includes('properties-calculations') && Object.keys(draft.properties.calculated).length > 0) return draft;
    return {
      ...draft,
      properties: {
        ...draft.properties,
        stature: null,
        build: null,
        baseBuild: null,
        heightInches: null,
        weightPounds: null,
        siz: null,
        profile: null,
        calculated: resources,
      },
    };
  }
  const calculated: Record<string, number | string> = {
    ...resources,
    Hitpoints: result.hitpoints, Bodypoints: result.bodypoints, Recovery: result.recovery,
    Physicality: result.physicality, GaspLimitTurns: result.gaspTurns, SleepLimitHours: result.sleepHours,
    MaxAdvantage: result.maxAdvantage, Endurance: result.endurance, Resilience: result.resilience, Resistance: result.resistance,
    FavorDice: result.favorDice, Manapool: result.manapool, Cellburn: result.cellburn,
    MOV: result.mov, Walk: result.walk, Jog: result.jog, Run: result.run,
    Lob: result.lob, Pitch: result.pitch, Hurl: result.hurl,
    Lift: result.lift, Shoulder: result.shoulder, Carry: result.carry,
    Upward: result.upward, Broad: result.broad, Downward: result.downward,
    HastyActions: result.hastyActions, MeleeAttack: result.meleeAttackDm, MeleeDefend: result.meleeDefendDm,
    RangeAttack: result.rangeAttackDm, RangeDefend: result.rangeDefendDm,
  };
  return {
    ...draft,
    properties: {
      ...draft.properties,
      stature: result.finalStature,
      build: result.build,
      baseBuild: result.baseBuild,
      heightInches: result.heightInches,
      weightPounds: result.weightPounds,
      siz: result.siz,
      profile: result.profile,
      calculated,
    },
  };
}

export function setWeightAdjustment(draft: CharacterDraft, value: number) {
  return {
    ...draft,
    properties: {
      ...draft.properties,
      weightAdjustment: Math.max(-9, Math.min(9, Math.trunc(value))),
    },
  };
}

export function setBodyFrameAdjustment(draft: CharacterDraft, kind: 'stature' | 'build', value: number) {
  const adjusted = Math.max(-2, Math.min(2, Math.trunc(value)));
  return {
    ...draft,
    properties: {
      ...draft.properties,
      [kind === 'stature' ? 'statureAdjustment' : 'buildAdjustment']: adjusted,
    },
  };
}

export function assessPropertyStep(stepValue: string, draft: CharacterDraft, data: StaticData): StepAssessment {
  const result = calculateProperties(draft, data);
  if (!result) return { status: 'incomplete', messages: ['Complete Species, Age, Attributes, Trade, and Proficiencies before calculating physical properties.'] };
  if (stepValue === 'properties-height-weight') {
    const messages: string[] = [];
    if (result.clamped) messages.push('A Stature or Build value falls outside the current 0–99 physical lookup table and was clamped for display.');
    if (result.weightAdjustment > 0) messages.push(`Overweight ${result.weightAdjustment}: Bodypoints use pre-Overweight Build as required by the creation rule.`);
    if (result.weightAdjustment < 0) messages.push(`Underweight ${Math.abs(result.weightAdjustment)} is recorded as a Build adjustment.`);
    // Sturdy has no Stature or Build adjustment. Tall remains unresolved until
    // its canonical numeric physical adjustment is represented in static data.
    const unresolvedPhysicalTraits = ['Tall'].filter((trait) => effectiveTraitLevel(draft, trait) > 0);
    if (unresolvedPhysicalTraits.length) {
      messages.push(`${unresolvedPhysicalTraits.join(' / ')} is present, but the current structured sources do not specify its numeric Stature/Build adjustment. Review that physical adjustment manually.`);
    }
    return { status: messages.length ? 'warning' : 'complete', messages };
  }
  if (stepValue === 'properties-calculations') return { status: 'complete', messages: [] };
  return { status: 'incomplete', messages: [] };
}
