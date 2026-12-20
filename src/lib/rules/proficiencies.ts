import tradeQualification from '@/data/tradeQualification.json';
import type { StaticData } from '@/data';
import type {
  CharacterDraft,
  FamiliarSkillRecord,
  LanguageModifier,
  LanguageSelection,
  PmlVirtuosityChoice,
  SourcedSelection,
} from '@/lib/character-draft';
import { getAgeRankValue, getAttributeDm, parseIM } from '@/lib/character-logic';
import {
  getFinalAttributeValue,
  getTradePackage,
  getTradeSpecialization,
  purchasedAttributeSkillpointCost,
  rawRollCosts,
  selectedSettlementName,
  zedPurchaseSkillpointCost,
  syncIntrinsics,
} from './intrinsics';
import type { StepAssessment } from './background';
import { geographicRegionName, selectedSettlementOption } from '@/lib/settlement-context';

const PROFICIENCY_STEPS = new Set([
  'proficiencies-pml',
  'proficiencies-granted-skills-traits-talents',
  'proficiencies-additional-traits-skills',
  'proficiencies-imported-traits-skills-talents',
  'proficiencies-languages',
]);

const PML_VIRTUOSITY_MILESTONES = [4, 8, 12, 16, 20] as const;

export const LANGUAGE_MODIFIERS: readonly LanguageModifier[] = ['Old High', 'High', 'Low', 'War', 'Lingo', 'Barter'];
export const LANGUAGE_RELEVANCE_MODIFIERS: readonly LanguageModifier[] = ['Old High', 'High', 'Low'];
export const LANGUAGE_REGISTER_MODIFIERS: readonly LanguageModifier[] = ['Barter', 'Lingo', 'War'];

function normalizeLanguageModifiers(modifiers: LanguageModifier[] | undefined) {
  const selected = modifiers ?? [];
  if (selected.includes('Old High')) return ['Old High'] as LanguageModifier[];
  return LANGUAGE_MODIFIERS.filter((modifier) => selected.includes(modifier)).slice(0, 1);
}

export function isProficiencyStep(stepValue: string) {
  return PROFICIENCY_STEPS.has(stepValue);
}

export function minimumAgeRankForPml(pml: number) {
  if (pml <= 0) return Number.NEGATIVE_INFINITY;
  if (pml <= 3) return 0;
  return Math.min(9, Math.floor(pml / 4));
}

export function ageRankValue(draft: CharacterDraft, data: StaticData) {
  const rank = data.ageGroups.find((entry) => entry.ageGroup === draft.background.ageGroup)?.rank;
  return rank == null ? null : getAgeRankValue(rank);
}

export function pmlVirtuosityMilestones(pml: number | null) {
  if (!pml) return [] as number[];
  return PML_VIRTUOSITY_MILESTONES.filter((milestone) => milestone <= pml);
}

export function pmlTitle(pml: number | null, data: StaticData) {
  if (!pml) return null;
  for (const entry of data.pmlTitles) {
    const [lower, upper] = entry.pml.split('-').map(Number);
    if (Number.isFinite(lower) && Number.isFinite(upper) && pml >= lower && pml <= upper) {
      return `${entry.title} — ${entry.game}`;
    }
  }
  return pml > 20 ? 'Beyond Epic' : null;
}

export function pmlCreationSummary(pml: number | null) {
  const value = pml ?? 0;
  return {
    hitpointBonus: value * 3,
    favorDice: value,
    reserveBonus: Math.floor(value / 2),
    recoveryBonus: Math.floor(value / 3),
    maxAdvantage: value <= 0 ? 0 : 1 + Math.floor((value - 1) / 3),
    virtuosityChoices: pmlVirtuosityMilestones(value).length,
    secondaryMutations: Math.max(0, value - 5),
    psychologicalDisabilities: Math.max(0, value - 9),
  };
}

function traitDefinitionById(id: string | undefined, data: StaticData) {
  if (!id) return null;
  return data.traits.find((trait) => trait.catalogId === id) ?? null;
}

function canonicalTraitBase(value: string) {
  const isInterdisciplinary = /^\s*§/.test(value);
  const base = value
    .replace(/^!\s*/, '')
    .replace(/^[§$]\s*/, '')
    .replace(/^\[/, '')
    .replace(/\]$/, '')
    .split(' > ')[0]
    .replace(/\s+X$/, '')
    .trim()
    .toLowerCase();
  if (base === 'zedsurge') return 'v-zedsurge';
  if (isInterdisciplinary && base === 'warfare') return 'military';
  if (isInterdisciplinary && base === 'studies') return 'letters';
  if (isInterdisciplinary && base === 'teachings') return 'doctrine';
  return base;
}

function interdisciplinaryGroupId(value: string) {
  if (!/^\s*§/.test(value)) return null;
  return canonicalTraitBase(value);
}

function canonicalTraitKey(value: string) {
  return /^\s*§/.test(value) ? `§${canonicalTraitBase(value)}` : canonicalTraitBase(value);
}

function interdisciplinaryGroupForName(value: string, data: StaticData) {
  const id = interdisciplinaryGroupId(value);
  return id ? data.interdisciplinarySkills.groups.find((group) => group.id === id) ?? null : null;
}

function isInterdisciplinaryDefinition(definition: StaticData['traits'][number] | null | undefined) {
  return Boolean(definition?.keywords?.includes('Interdisciplinary'));
}

export function traitDefinitionForSelection(selection: SourcedSelection, data: StaticData) {
  const byId = traitDefinitionById(selection.catalogId ?? selection.id, data);
  if (byId) return byId;
  const base = canonicalTraitBase(selection.name);
  const expectsInterdisciplinary = /^\s*§/.test(selection.name);
  return data.traits.find((trait) => (
    canonicalTraitBase(trait.trait) === base
    && /^\s*§/.test(trait.trait) === expectsInterdisciplinary
  )) ?? null;
}

export function interdisciplinaryAccessForDraft(draft: CharacterDraft, data: StaticData) {
  const access = new Set<string>();
  const society = data.heritagePackages.find((entry) => entry.id === draft.background.societalHeritageId)?.name ?? null;
  const culture = data.heritagePackages.find((entry) => entry.id === draft.background.culturalHeritageId)?.name ?? null;
  const trade = getTradePackage(draft, data)?.trade ?? null;
  const profession = getTradeSpecialization(draft, data)?.name ?? null;

  for (const group of data.interdisciplinarySkills.groups) {
    if (society && group.access.societies.some((entry) => entry === society)) access.add(group.id);
    if (culture && group.access.cultures.some((entry) => entry === culture)) access.add(group.id);
    if (trade && group.access.trades.some((entry) => entry === trade)) access.add(group.id);
    if (trade && profession && group.access.professions.some((entry) => entry.trade === trade && entry.name === profession)) access.add(group.id);
  }
  for (const selection of draft.proficiencies.granted) {
    const groupId = interdisciplinaryGroupId(selection.name);
    if (groupId) access.add(groupId);
  }
  return access;
}

export function canAcquireAdditionalTrait(
  trait: StaticData['traits'][number],
  draft: CharacterDraft,
  data: StaticData,
) {
  if (!isInterdisciplinaryDefinition(trait)) return true;
  const groupId = interdisciplinaryGroupId(trait.trait);
  return Boolean(groupId && interdisciplinaryAccessForDraft(draft, data).has(groupId));
}

export function capabilityAllowsLevels(selection: SourcedSelection, data: StaticData) {
  const definition = traitDefinitionForSelection(selection, data);
  const notation = definition?.trait ?? selection.name;
  return /(?:^|\s|\[)X(?:\s|\]|$|\s*>)/.test(notation);
}

function pmlGrant(choice: PmlVirtuosityChoice, data: StaticData): SourcedSelection | null {
  const trait = traitDefinitionById(choice.traitId, data);
  if (!trait) return null;
  return {
    id: `pml-virtuosity-${choice.milestone}`,
    catalogId: trait.catalogId,
    name: trait.trait,
    source: 'pml',
    sourceDetail: `PML ${choice.milestone} Virtuosity choice`,
    level: 1,
  };
}

export function syncPmlGrantedSelections(draft: CharacterDraft, data: StaticData): CharacterDraft {
  const pml = draft.proficiencies.pml ?? 0;
  const milestones = new Set(pmlVirtuosityMilestones(pml));
  const choices = draft.proficiencies.pmlVirtuosityChoices;
  const activeChoices = choices.filter((choice) => milestones.has(choice.milestone));
  const retained = draft.proficiencies.granted.filter((selection) => selection.source !== 'pml');
  const pmlGrants = activeChoices.map((choice) => pmlGrant(choice, data)).filter((value): value is SourcedSelection => Boolean(value));

  return {
    ...draft,
    proficiencies: {
      ...draft.proficiencies,
      pmlVirtuosityChoices: choices,
      granted: [...retained, ...pmlGrants],
    },
  };
}

export function setPml(draft: CharacterDraft, pml: number, data: StaticData) {
  const clamped = Math.max(1, Math.min(40, Math.trunc(pml)));
  return syncIntrinsics(syncPmlGrantedSelections({
    ...draft,
    proficiencies: { ...draft.proficiencies, pml: clamped },
  }, data), data);
}

export function setPmlVirtuosityChoice(
  draft: CharacterDraft,
  milestone: number,
  traitId: string,
  data: StaticData,
) {
  const trait = traitDefinitionById(traitId, data);
  if (!trait || !trait.isVirtuosity || trait.isDisability) return draft;
  const choice: PmlVirtuosityChoice = { milestone, traitId, name: trait.trait };
  const choices = [
    ...draft.proficiencies.pmlVirtuosityChoices.filter((entry) => entry.milestone !== milestone),
    choice,
  ].sort((a, b) => a.milestone - b.milestone);
  return syncIntrinsics(syncPmlGrantedSelections({
    ...draft,
    proficiencies: { ...draft.proficiencies, pmlVirtuosityChoices: choices },
  }, data), data);
}

function explicitSpecialization(selection: SourcedSelection, draft: CharacterDraft) {
  return (draft.proficiencies.grantSpecializations[selection.id] ?? selection.specialization)?.trim() || null;
}

export function contextualGrantSpecialization(
  selection: SourcedSelection,
  draft: CharacterDraft,
  data: StaticData,
) {
  const explicit = explicitSpecialization(selection, draft);
  if (explicit && !genericSpecialization(explicit)) return explicit;
  if (!selection.name.includes(' > ')) return null;

  const placeholder = placeholderForSelection(selection).toLowerCase();
  // A Title is jurisdictional character data, not an origin-derived grant. Even
  // when the character has a known starting region, require the player to state
  // the Region in which the Title is held.
  if (canonicalTraitBase(selection.name) === 'title' && placeholder === 'region') return null;
  const region = geographicRegionName(draft, data);
  const settlement = selectedSettlementName(draft, data);
  const deity = data.deities.find((entry) => entry.catalogId === draft.background.deityId)?.deity ?? null;
  const belief = data.beliefs.find((entry) => entry.catalogId === draft.background.beliefId)?.keyword ?? null;
  const environ = data.heritagePackages.find((entry) => entry.id === draft.background.environHeritageId)?.name ?? null;
  const primaryLanguage = draft.proficiencies.languages.find((entry) => entry.kind === 'default')?.name ?? null;

  if (placeholder === 'region') return region;
  if (placeholder === 'settlement') return settlement;
  if (placeholder === 'deity') return deity;
  if (placeholder === 'belief') return belief;
  if (placeholder === 'environ') return environ;
  if (placeholder === 'language') return primaryLanguage;
  return null;
}


const BROAD_SPECIALIZATIONS: Record<string, string[]> = {
  artist: ['Choreography', 'Comedy', 'Composer', 'Painter', 'Playwright', 'Poetry'],
  craft: ['Apothecary', 'Armorsmith', 'Carpentry', 'Clothier', 'Cosmetics', 'Hidecraft', 'Jewelcraft', 'Magicraft', 'Metalcraft', 'Pottery', 'Stonecraft', 'Textiles', 'Weaponsmith', 'Woodcraft'],
  detect: ['Heat', 'Magic', 'Sight', 'Smell', 'Sound', 'Starlight', 'Taste', 'Vibration'],
  design: ['Enterprise', 'Factories', 'Fortresses', 'Gardens', 'Living Spaces', 'Settlements', 'Ships', 'War Engines'],
  domus: ['Academic', 'Employer', 'Estate', 'Farmer', 'Fisher', 'Herder', 'Martial', 'Rancher', 'Shopkeeper', 'Trader', 'Trapper'],
  engineer: ['Civil', 'Contraptions', 'Constructs', 'Warfare'],
  gambling: ['Cards', 'Dice', 'Animal Racing', 'Pit-fighting'],
  expert: ['Axes', 'Bashing', 'Bludgeons', 'Bolas', 'Bows', 'Chains & Whips', 'Crossbows', 'Daggers & Knives', 'Firearms', 'Polearms', 'Reaping', 'Slings', 'Slingshots & Rocks', 'Spears', 'Staffs', 'Swords', 'Threshing', 'Thrown Weapons', 'Unusual Weapons'],
  imbue: ['Items', 'Originator', 'Artifice', 'Scrolls', 'Skills'],
  'v-imbue': ['Items', 'Weapons', 'Armor', 'Originator', 'Alchemy', 'Artifice', 'Scrolls', 'Witch', 'Skills'],
  labor: ['Baker', 'Beautician', 'Bouncer', 'Brewer', 'Butcher', 'Concierge', 'Cook', 'Groundskeeper', 'Miller', 'Wait Staff'],
  medic: ['Battlefield', 'Dentist', 'Generalist', 'Reproductive', 'Surgeon'],
  mercantile: ['Overland-trade', 'Sea-trade'],
  office: ['Administration', 'Commerce', 'Courtier', 'Finance', 'Guild', 'Law', 'Magister'],
  perform: ['Act', 'Acrobatics', 'Dance', 'Humor', 'Music', 'Oration', 'Philosophy', 'Puppetry', 'Sing', 'Storytelling'],
  poisons: ['Poisons', 'Venoms', 'Toxins'],
  'rapid-shot': ['Bows', 'Crossbows', 'Longarms', 'Pistols', 'Thrown'],
  riding: ['Aurochs', 'Bear', 'Bison', 'Camelops', 'Grunks', 'Horse', 'Ostra', 'Sleeth', 'Tarn', 'Torse'],
  science: ['Chemistry', 'Energy', 'Geology', 'Biology', 'Magiviruses', 'Meterology', 'Picoswarms', 'Psychology', 'Materials', 'Physics'],
  survival: ['Badlands', 'Coastal', 'Chaparral', 'Deserts', 'Forests', 'Grassland', 'Hills', 'Jungle', 'Mangrove', 'Marsh', 'Mountain', 'Steppe', 'River', 'Savannah', 'Swamp', 'Taiga', 'Tundra', 'Woods', 'Arctic', 'Ice Sheet/Glacier', 'Benthic'],
  tactics: ['Aerial', 'Land', 'Naval', 'Siege', 'Urban'],
  warfare: ['Siege', 'Tactics', 'Engineering', 'Strategy', 'Logistics', 'Spycraft', 'Torture'],
  wares: ['Animals', 'Stone', 'Wood', 'Weapons & Armor', 'Jewelry', 'Magic'],
};

export type SpecializationRequirement = {
  qualifierRequired: boolean;
  qualifierLabel: string | null;
  qualifierOptions: string[];
  specializationMinimum: number;
  specializationMaximum: number;
  specializationOptions: string[];
  specializationLabel: string;
  specializationRankMaximum?: number;
  ordinaryDistinct?: boolean;
};

const LOCAL_SPECIALIZATION_RULES: Record<string, {
  cadence?: number;
  maximum?: number;
  required?: boolean;
  qualifierRequired?: boolean;
  qualifierLabel?: string;
  specializationLabel?: string;
  options?: string[];
}> = {
  // These schedules are local to the individual capability definitions. Do not
  // infer a universal specialization cadence from the chevron notation.
  artist: { cadence: 3, required: false, qualifierRequired: true, qualifierLabel: 'Form', specializationLabel: 'Region' },
  craft: { cadence: 3, required: false, qualifierRequired: true, qualifierLabel: 'Tradecraft', specializationLabel: 'Goods' },
  // These entries grant a broad DM and an optional additional DM for the
  // named field. A chevron alone does not make the field a required qualifier.
  // Sarna Len Book IV: Trained armor types and Nightvision spectra are optional.
  trained: { cadence: 1, required: false, qualifierRequired: false, specializationLabel: 'Armor Type', options: ['Mail', 'Plate', 'Hide', 'Cloth'] },
  nightvision: { cadence: 1, required: false, qualifierRequired: false, specializationLabel: 'Spectrum', options: ['Psionic', 'Elemag', 'Infravision', 'Darkvision', 'Visible', 'Ultravision', 'Comms', 'Rads', 'Manavision'] },
  science: { cadence: 1, required: false, qualifierRequired: false, specializationLabel: 'Field', options: BROAD_SPECIALIZATIONS.science },
  gambling: { cadence: 1, required: false, qualifierRequired: false, specializationLabel: 'Game', options: BROAD_SPECIALIZATIONS.gambling },
  warfare: { cadence: 1, required: false, qualifierRequired: false, specializationLabel: 'Category', options: BROAD_SPECIALIZATIONS.warfare },
  poisons: { cadence: 1, required: false, qualifierRequired: false, specializationLabel: 'Type', options: BROAD_SPECIALIZATIONS.poisons },
  cryptography: { cadence: 1, required: false, qualifierRequired: false, specializationLabel: 'Type' },
  lore: { cadence: 1, required: false, qualifierRequired: true, qualifierLabel: 'Field', specializationLabel: 'Specialization' },
  herbalism: { cadence: 1, required: false, qualifierRequired: false, specializationLabel: 'Environ' },
  history: { cadence: 1, required: false, qualifierRequired: false, specializationLabel: 'Region' },
  husbandry: { cadence: 1, required: false, qualifierRequired: false, specializationLabel: 'Species Type' },
  manners: { cadence: 3, required: false, qualifierRequired: false, specializationLabel: 'Type' },
  office: { cadence: 1, required: false, qualifierRequired: true, qualifierLabel: 'Office', specializationLabel: 'Region' },
  peerage: { cadence: 1, required: false, qualifierRequired: false, specializationLabel: 'Region' },
  perform: { cadence: 3, required: false, qualifierRequired: true, qualifierLabel: 'Form', specializationLabel: 'Performance Specialization', options: ['Assess', 'Sway', 'Target', 'Conclude'] },
  'v-psionics': { cadence: 1, required: false, qualifierRequired: false, specializationLabel: 'Type', options: ['Agrav', 'Augment', 'Deter', 'Displace', 'Drain', 'Dreambridge', 'Empathy', 'Enhance', 'Embed', 'Façade', 'Godlink', 'Link', 'Manipulate', 'Maze', 'Mindblast', 'Nullify', 'Physics', 'Psiblast', 'Sense', 'Shield', 'Suggest', 'Telepathy', 'Trade', 'Undercode', 'Vim', 'Zero State'] },
  'v-spellshaper': { cadence: 1, required: true, qualifierRequired: false, specializationLabel: 'Recipe' },
  poison: { qualifierRequired: true, qualifierLabel: 'Substance' },
  sprint: { maximum: 1, required: false, qualifierRequired: false, specializationLabel: 'Type', options: ['Bipedal', 'Quadrupedal'] },
  steer: { maximum: 1, required: false, qualifierRequired: false, specializationLabel: 'Type', options: ['Aeronef', 'Boat', 'Ship', 'Yoked'] },
  strike: { maximum: 1, required: false, qualifierRequired: false, specializationLabel: 'Type', options: ['Melee', 'Thrown', 'Range'] },
  survival: { cadence: 1, required: false, qualifierRequired: false, specializationLabel: 'Environ' },
  tactics: { cadence: 1, required: false, qualifierRequired: false, specializationLabel: 'Type / sub-type' },
};

function placeholderForSelection(selection: SourcedSelection) {
  return selection.name.includes(' > ')
    ? selection.name.split(' > ').slice(1).join(' > ') .replace(/\]$/, '').replace(/\s+X$/, '').trim()
    : '';
}

function dynamicOptionsForLabel(label: string, selection: SourcedSelection, draft: CharacterDraft, data: StaticData) {
  const key = label.trim().toLowerCase();
  if (key === 'region') return Array.from(new Set([...data.empires.map((entry) => entry.region), geographicRegionName(draft, data)].filter((value): value is string => Boolean(value)))).sort();
  if (key === 'settlement') return Array.from(new Set([...Object.values(data.settlements).flat(), ...data.settlementProfiles.map((entry) => entry.name)])).sort();
  if (key === 'deity') return data.deities.map((entry) => entry.deity).sort();
  if (key === 'language') return data.languages.filter((entry) => !entry.retired).map((entry) => entry.name).sort();
  if (key === 'environ') return data.heritagePackages.filter((entry) => entry.kind === 'environs').map((entry) => entry.name).sort();
  if (key === 'substance') return data.itemEquipments.filter(item => item.notes.some(note => note.startsWith('Formulations: '))).map(item => item.name.replace(/\s+×\s+\d+$/, '')).sort();
  if (key === 'trade') return data.tradePackages.map((entry) => entry.trade).sort();
  if (key === 'species' || key === 'species type') return data.species.flatMap((family) => family.groups.map((group) => group.name)).sort();
  if (key === 'form') return BROAD_SPECIALIZATIONS[canonicalTraitBase(selection.name)] ?? BROAD_SPECIALIZATIONS.perform;
  if (key === 'office') return BROAD_SPECIALIZATIONS.office;
  if (key === 'tradecraft') return BROAD_SPECIALIZATIONS.craft;
  if (key === 'type' && canonicalTraitBase(selection.name) === 'medic') return [...BROAD_SPECIALIZATIONS.medic, 'Caretaker'];
  return [];
}

export function specializationRequirement(selection: SourcedSelection, draft: CharacterDraft, data: StaticData): SpecializationRequirement {
  const group = interdisciplinaryGroupForName(selection.name, data);
  const level = Math.max(1, Math.min(9, selection.level ?? 1));
  if (group) {
    const qualifierLabel = 'qualifierLabel' in group ? group.qualifierLabel ?? null : null;
    const qualifierRequired = Boolean(qualifierLabel);
    const qualifierOptions = qualifierLabel ? dynamicOptionsForLabel(qualifierLabel, selection, draft, data) : [];
    return {
      qualifierRequired,
      qualifierLabel,
      qualifierOptions,
      specializationMinimum: level,
      specializationMaximum: level,
      specializationOptions: group.electives,
      specializationLabel: 'Elective',
      specializationRankMaximum: data.interdisciplinarySkills.rules.maxSelectionsPerElective,
    };
  }

  const base = canonicalTraitBase(selection.name);
  const local = LOCAL_SPECIALIZATION_RULES[base];
  const definition = traitDefinitionForSelection(selection, data);
  const ordinaryDistinct = Boolean(definition?.isSkill && !definition.isVirtuosity && !definition.isGenetic && !definition.isDisability);
  const placeholder = placeholderForSelection(selection);
  // Expert's weapon is the scope of the whole rank. Do not offer the
  // same list again as optional, ranked specializations.
  if (base === 'expert') {
    return {
      qualifierRequired: true, qualifierLabel: placeholder || 'Weapon',
      qualifierOptions: BROAD_SPECIALIZATIONS.expert,
      specializationMinimum: 0, specializationMaximum: 0,
      specializationOptions: [], specializationLabel: 'Specialization',
    };
  }
  const qualifierRequired = base === 'trained' && selection.level === 0 ? true : local?.qualifierRequired ?? Boolean(placeholder);
  const qualifierLabel = qualifierRequired ? (local?.qualifierLabel ?? (placeholder || 'Specialization')) : null;
  const qualifierOptions = qualifierLabel ? (dynamicOptionsForLabel(qualifierLabel, selection, draft, data).length ? dynamicOptionsForLabel(qualifierLabel, selection, draft, data) : (BROAD_SPECIALIZATIONS[base] ?? [])) : [];
  if (local?.cadence || local?.maximum != null) {
    const maximum = local.maximum ?? Math.floor(level / Math.max(1, local.cadence ?? 1));
    const label = local.specializationLabel ?? placeholder ?? 'Specialization';
    const options = local.options ?? dynamicOptionsForLabel(label, selection, draft, data);
    return { qualifierRequired, qualifierLabel, qualifierOptions, specializationMinimum: local.required ? maximum : 0, specializationMaximum: maximum, specializationOptions: options, specializationLabel: label, ...(ordinaryDistinct ? { ordinaryDistinct: true, specializationRankMaximum: 1 } : {}) };
  }
  const generic = BROAD_SPECIALIZATIONS[base] ?? [];
  return { qualifierRequired, qualifierLabel, qualifierOptions, specializationMinimum: 0, specializationMaximum: generic.length ? (ordinaryDistinct && !qualifierRequired ? level : 1) : 0, specializationOptions: generic, specializationLabel: 'Specialization', ...(ordinaryDistinct ? { ordinaryDistinct: true, specializationRankMaximum: 1 } : {}) };
}

// Only use contextual defaults for scopes already supported by character
// context. Jurisdictional Titles, disability targets, weapon/armor types,
// substances and Electives require their own evidence or Forge selection.
export function resolvedQualifier(selection: SourcedSelection, draft: CharacterDraft, data: StaticData): string | null {
  const requirement = specializationRequirement(selection, draft, data);
  if (!requirement.qualifierRequired) return null;
  // An explicitly cleared choice must stay empty when defaults are synced.
  if ((draft.proficiencies.grantSpecializations[selection.id] ?? selection.specialization) === '') return null;
  const explicit = explicitSpecialization(selection, draft);
  if (explicit && !genericSpecialization(explicit)) return explicit;
  // Interdisciplinary group qualifiers have their own existing semantics.
  if (interdisciplinaryGroupForName(selection.name, data)) return explicit;
  if (selection.level === 0) return null;
  const base = canonicalTraitBase(selection.name);
  // Canonical defaults, not inferred historical choices.
  if (base === 'riding') return 'Horse';
  if (base === 'medic') return 'Generalist';
  const label = requirement.qualifierLabel?.toLowerCase();
  if (['read','deity','politics'].includes(base) && ['language','deity','region'].includes(label ?? '')) {
    const value = contextualGrantSpecialization(selection, draft, data);
    if (value && !genericSpecialization(value)) return value;
  }
  return null;
}

export function specializationIssue(selection: SourcedSelection, draft: CharacterDraft, data: StaticData) {
  if (selection.level === 0) {
    return specializationRequirement(selection, draft, data).qualifierRequired && !resolvedQualifier(selection, draft, data)
      ? 'Record the applicable Type or qualifier (no specialization rank).' : null;
  }
  const requirement = specializationEditingRequirement(selection, draft, data);
  const qualifier = resolvedQualifier(selection, draft, data);
  const ranks = levelSpecializationRanksForSelection(selection, draft, data);
  const used = Object.values(ranks).reduce((sum, rank) => sum + Math.max(0, rank), 0);
  if (requirement.qualifierRequired && !qualifier) return `Choose ${requirement.qualifierLabel ?? 'a qualifier'}.`;
  const invalid = interdisciplinaryGroupForName(selection.name, data)
    ? Object.keys(ranks).find((name) => !requirement.specializationOptions.includes(name))
    : null;
  if (invalid) return `${invalid} is not an elective of this Interdisciplinary Skill.`;
  if (requirement.ordinaryDistinct) {
    const names = Object.keys(ranks).map(name => name.trim().toLowerCase());
    if (new Set(names).size !== names.length || Object.values(ranks).some(rank => rank !== 1)) return 'Ordinary specializations must be distinct; review repeated selections.';
  }
  if (requirement.specializationRankMaximum != null) {
    const over = Object.entries(ranks).find(([, rank]) => rank > requirement.specializationRankMaximum!);
    if (over) return `${over[0]} may be selected at most twice; the second selection is Talented (+).`;
  }
  if (used < requirement.specializationMinimum) return `Choose ${requirement.specializationMinimum - used} more ${requirement.specializationLabel} specialization${requirement.specializationMinimum - used === 1 ? '' : 's'}.`;
  const combined = ordinarySpecializationAllocation(selection, draft, data);
  if (combined && combined.used > combined.maximum) return `Recorded specializations exceed the combined Skill entitlement (${combined.used}/${combined.maximum}). Review in Forge.`;
  if (used > requirement.specializationMaximum) return `Remove ${used - requirement.specializationMaximum} excess specialization${used - requirement.specializationMaximum === 1 ? '' : 's'} for the current level.`;
  return null;
}

// Ordinary optional specializations belong to the effective Skill, not a
// purchased increment or an individual source grant. Imported references
// remain independent until explicitly reconciled with authored capabilities.
function ordinarySpecializationAllocation(selection: SourcedSelection, draft: CharacterDraft, data: StaticData) {
  const req = specializationRequirement(selection, draft, data);
  if (!req.ordinaryDistinct || req.qualifierRequired || selection.level === 0) return null;
  const authored = [...draft.proficiencies.granted, ...draft.proficiencies.additionalSkills];
  if (!authored.some(entry => entry.id === selection.id)) return null;
  const peers = authored.filter(entry => canonicalTraitKey(entry.name) === canonicalTraitKey(selection.name)
    && entry.level !== 0);
  const effective = { ...selection, level: capabilitySourceLevel(peers, draft, data) };
  const maximum = specializationRequirement(effective, draft, data).specializationMaximum;
  const own = new Set(Object.keys(levelSpecializationRanksForSelection(selection, draft, data)).map(name => name.trim().toLowerCase()));
  const others = new Set(peers.filter(entry => entry.id !== selection.id).flatMap(entry => Object.keys(levelSpecializationRanksForSelection(entry, draft, data))).map(name => name.trim().toLowerCase()));
  const used = new Set([...own, ...others]).size;
  return { maximum, used, availableOnRow: Math.max(0, maximum - [...others].filter(name => !own.has(name)).length) };
}

export function specializationEditingRequirement(selection: SourcedSelection, draft: CharacterDraft, data: StaticData): SpecializationRequirement {
  const requirement = specializationRequirement(selection, draft, data);
  const combined = ordinarySpecializationAllocation(selection, draft, data);
  return combined ? { ...requirement, specializationMaximum: combined.availableOnRow } : requirement;
}

export function specializationOptionsForTrait(selection: SourcedSelection, draft: CharacterDraft, data: StaticData) {
  const group = interdisciplinaryGroupForName(selection.name, data);
  if (group) return group.electives;
  const base = canonicalTraitBase(selection.name);
  const placeholder = selection.name.includes(' > ') ? selection.name.split(' > ').slice(1).join(' > ').replace(/\s+X$/, '').trim().toLowerCase() : '';
  if (placeholder === 'region') return Array.from(new Set([
    ...data.empires.map((entry) => entry.region),
    geographicRegionName(draft, data),
  ].filter((value): value is string => Boolean(value)))).sort((left, right) => left.localeCompare(right, undefined, { sensitivity: 'base', numeric: true }));
  if (placeholder === 'settlement') return Array.from(new Set([
    ...Object.values(data.settlements).flat(),
    ...data.settlementProfiles.map((entry) => entry.name),
  ])).sort();
  if (placeholder === 'deity') return data.deities.map((entry) => entry.deity).sort();
  if (placeholder === 'language') return data.languages.filter((entry) => !entry.retired).map((entry) => entry.name).sort();
  if (placeholder === 'environ') return data.heritagePackages.filter((entry) => entry.kind === 'environs').map((entry) => entry.name).sort();
  if (placeholder === 'trade') return data.tradePackages.map((entry) => entry.trade).sort();
  if (placeholder === 'species') return data.species.flatMap((family) => family.groups.map((group) => group.name)).sort();
  if (placeholder === 'weapon' || placeholder === 'technical weapon') return Array.from(new Set([
    ...BROAD_SPECIALIZATIONS.expert,
    ...Object.keys(specializationRanksForSelection(selection, draft, data)),
    !genericSpecialization(selection.specialization) ? selection.specialization!.trim() : null,
  ].filter((value): value is string => Boolean(value)))).sort((left, right) => left.localeCompare(right, undefined, { sensitivity: 'base', numeric: true }));
  return BROAD_SPECIALIZATIONS[base] ?? [];
}

function genericSpecialization(value: string | undefined) {
  return !value || ['any','region','settlement','deity','belief','environ','language','trade','species','weapon','technical weapon','type','field'].includes(value.trim().toLowerCase());
}

export function levelSpecializationRanksForSelection(selection: SourcedSelection, draft: CharacterDraft, data?: StaticData) {
  const stored = selection.specializationRanks ?? draft.proficiencies.grantSpecializationRanks[selection.id];
  if (stored !== undefined || !data) return stored ?? {};
  const requirement = specializationRequirement(selection, draft, data);
  if (!requirement.ordinaryDistinct || requirement.qualifierRequired || selection.level === 0) return {};
  const explicit = explicitSpecialization(selection, draft);
  // Legacy imports sometimes recorded the choice in the qualifier string.
  // Retain it even when over the limit so validation can report it.
  if (explicit && !genericSpecialization(explicit)) return { [explicit]: 1 };
  if (requirement.specializationMaximum < 1) return {};
  const contextual = contextualGrantSpecialization({ ...selection, specialization: undefined }, {
    ...draft, proficiencies: { ...draft.proficiencies, grantSpecializations: {} },
  }, data);
  return contextual && !genericSpecialization(contextual) ? { [contextual]: 1 } : {};
}

// Materialize defaults once. An explicit empty record is an override, not a
// request to reassign a specialization when the Background changes.
export function syncOrdinarySpecializationDefaults(draft: CharacterDraft, data: StaticData): CharacterDraft {
  const assign = (selection: SourcedSelection): SourcedSelection => {
    if (selection.specializationRanks !== undefined || draft.proficiencies.grantSpecializationRanks[selection.id] !== undefined) return selection;
    const ranks = levelSpecializationRanksForSelection(selection, draft, data);
    return Object.keys(ranks).length ? { ...selection, specializationRanks: ranks } : selection;
  };
  const assignQualifier = (selection: SourcedSelection): SourcedSelection => {
    if (selection.level === 0 || !specializationRequirement(selection,draft,data).qualifierRequired) return selection;
    const value = resolvedQualifier(selection,draft,data);
    const explicit = explicitSpecialization(selection,draft);
    return value && (!explicit || genericSpecialization(explicit)) && value !== explicit
      ? { ...selection, specialization: value } : selection;
  };
  const additionalSkills = draft.proficiencies.additionalSkills.map(entry=>assignQualifier(assign(entry)));
  const importedCapabilities = (draft.proficiencies.importedCapabilities ?? []).map(entry=>assignQualifier(assign(entry)));
  // Generated grants may be rebuilt; keep their choices in the stable grant map.
  const grantSpecializationRanks = { ...draft.proficiencies.grantSpecializationRanks };
  const grantSpecializations = { ...draft.proficiencies.grantSpecializations };
  let changed = false;
  for (const entry of draft.proficiencies.granted) {
    const qualified = assignQualifier(entry);
    if (qualified !== entry && qualified.specialization) {
      grantSpecializations[entry.id] = qualified.specialization;
      changed = true;
    }
    const assigned = assign(entry);
    if (assigned !== entry && assigned.specializationRanks !== undefined) {
      grantSpecializationRanks[entry.id] = assigned.specializationRanks;
      changed = true;
    }
  }
  if (!changed && additionalSkills.every((entry,i)=>entry===draft.proficiencies.additionalSkills[i]) &&
      importedCapabilities.every((entry,i)=>entry===draft.proficiencies.importedCapabilities?.[i])) return draft;
  return { ...draft, proficiencies: { ...draft.proficiencies, granted: draft.proficiencies.granted, grantSpecializations, grantSpecializationRanks, additionalSkills, importedCapabilities } };
}

export function specializationRanksForSelection(selection: SourcedSelection, draft: CharacterDraft, data: StaticData) {
  if (selection.level === 0) return {};
  const requirement = specializationRequirement(selection, draft, data);
  if (requirement.ordinaryDistinct && !requirement.qualifierRequired) {
    return levelSpecializationRanksForSelection(selection, draft, data);
  }
  const stored = selection.specializationRanks ?? draft.proficiencies.grantSpecializationRanks[selection.id] ?? {};
  const ranks: Record<string, number> = { ...stored };
  const explicit = requirement.qualifierRequired ? resolvedQualifier(selection, draft, data) : explicitSpecialization(selection, draft);
  if (explicit && !genericSpecialization(explicit)) ranks[explicit] = Math.max(1, ranks[explicit] ?? 0);
  if (requirement.qualifierRequired) return ranks;
  if (Object.keys(ranks).length) return ranks;
  const contextual = contextualGrantSpecialization({ ...selection, specialization: undefined }, draft, data);
  if (contextual && !genericSpecialization(contextual)) return { [contextual]: 1 };
  return {};
}

export function setGrantSpecializationRanks(draft: CharacterDraft, grantId: string, ranks: Record<string, number>) {
  const grantSpecializationRanks = { ...draft.proficiencies.grantSpecializationRanks };
  const cleaned = Object.fromEntries(Object.entries(ranks).filter(([name, rank]) => name.trim() && rank > 0).map(([name, rank]) => [name.trim(), Math.max(1, Math.trunc(rank))]));
  grantSpecializationRanks[grantId] = cleaned;
  return { ...draft, proficiencies: { ...draft.proficiencies, granted: draft.proficiencies.granted.map(entry => entry.id === grantId && entry.specializationRanks !== undefined ? { ...entry, specializationRanks: cleaned } : entry), grantSpecializationRanks } };
}

export function updateAdditionalSkillSpecializations(draft: CharacterDraft, selectionId: string, ranks: Record<string, number>) {
  return { ...draft, proficiencies: { ...draft.proficiencies, additionalSkills: draft.proficiencies.additionalSkills.map((selection) => selection.id === selectionId ? { ...selection, specializationRanks: ranks } : selection) } };
}

// Distinct Broad Skill choices are not duplicate-level bonuses. Unresolved
// choices stay separate until assigned. Ordinary duplicates use the maximum
// plus the number of additional sources, independent of input order.
function isNativeSprint(selection: SourcedSelection) {
  return canonicalTraitKey(selection.name) === 'sprint'
    && (selection.source === 'species' || selection.source === 'lineage');
}

function duplicateGrantKey(selection: SourcedSelection, draft: CharacterDraft, data: StaticData) {
  const base = canonicalTraitKey(selection.name);
  if (isNativeSprint(selection)) return 'sprint::intrinsic';
  if (interdisciplinaryGroupForName(selection.name, data)) return base;
  const requirement = specializationRequirement(selection, draft, data);
  // Assigning or changing an optional specialization does not change
  // the underlying Skill level or the identity of a required qualifier.
  // Preserve separately scoped legacy armor grants and their existing
  // level/accounting semantics while making the armor choice optional.
  if (base === 'trained') {
    const names = Object.keys(specializationRanksForSelection(selection, draft, data)).map(name => name.trim().toLowerCase()).sort();
    return names.length ? base + '::' + JSON.stringify(names) : base + '::unresolved::' + selection.id;
  }
  if (requirement.ordinaryDistinct && !requirement.qualifierRequired) return base;
  if (!requirement.qualifierRequired && !(BROAD_SPECIALIZATIONS[canonicalTraitBase(selection.name)]?.length)) return base;
  const ranks = specializationRanksForSelection(selection, draft, data);
  const names = Object.keys(ranks).map(name => name.trim().toLowerCase()).sort();
  if (names.length) return base + '::' + JSON.stringify(names);
  return base + '::unresolved::' + selection.id;
}

function combinedSourceLevel(sources: SourcedSelection[]) {
  return Math.min(9, Math.max(...sources.map(source => Math.max(1, source.level ?? 1))) + sources.length - 1);
}

function capabilitySourceLevel(sources: SourcedSelection[], draft: CharacterDraft, data: StaticData) {
  const groups = new Map<string, SourcedSelection[]>();
  let increments = 0;
  for (const source of sources) {
    if (source.purchaseMode === 'increment') {
      increments += Math.max(1, source.level ?? 1);
      continue;
    }
    const key = duplicateGrantKey(source, draft, data);
    const entries = groups.get(key) ?? [];
    entries.push(source);
    groups.set(key, entries);
  }
  const granted = Math.max(0, ...Array.from(groups.values(), combinedSourceLevel));
  return Math.min(9, granted + increments);
}

export type CompressedCapability = { name: string; level: number; isSkill: boolean; specializations: Record<string, number>; sources: SourcedSelection[]; display: string };
export function compressedCapabilities(draft: CharacterDraft, data: StaticData): CompressedCapability[] {
  const all = [
    ...draft.proficiencies.granted,
    ...draft.proficiencies.additionalSkills,
    ...draft.background.disabilities,
  ];
  const groups = new Map<string, CompressedCapability>();
  for (const selection of all) {
    const selectedName = selection.name.split(' > ')[0].replace(/\s+X$/, '').trim();
    const key = canonicalTraitKey(selectedName);
    const canonicalGroup = interdisciplinaryGroupForName(selection.name, data);
    const baseName = canonicalGroup ? canonicalGroup.trait.split(' > ')[0].replace(/\s+X$/, '') : key === 'v-zedsurge' ? 'v-Zedsurge' : selectedName;
    const definition = traitDefinitionForSelection(selection, data);
    const ranks = specializationRanksForSelection(selection, draft, data);
    const level = Math.max(1, Math.min(9, selection.level ?? 1));
    const groupKey = isNativeSprint(selection) ? 'sprint::intrinsic' : key;
    const current = groups.get(groupKey);
    if (!current) groups.set(groupKey, { name: baseName, level, isSkill: Boolean(definition?.isSkill) && !isNativeSprint(selection), specializations: { ...ranks }, sources: [selection], display: '' });
    else {
      current.sources.push(selection);
      current.level = capabilitySourceLevel(current.sources, draft, data);
      const distinct = specializationRequirement(selection, draft, data).ordinaryDistinct;
      for (const [name, rank] of Object.entries(ranks)) {
        const key = distinct ? Object.keys(current.specializations).find(value => value.trim().toLowerCase() === name.trim().toLowerCase()) ?? name : name;
        current.specializations[key] = distinct ? Math.max(current.specializations[key] ?? 0, rank) : (current.specializations[key] ?? 0) + rank;
      }
    }
  }
  for (const item of groups.values()) {
    const interdisciplinary = item.sources.some((source) => Boolean(interdisciplinaryGroupForName(source.name, data)));
    const distinct = item.sources.every(source => specializationRequirement(source, draft, data).ordinaryDistinct);
    const specs = Object.entries(item.specializations).sort(([a],[b]) => a.localeCompare(b)).map(([name, rank]) => interdisciplinary && rank > 1 ? `+${name}` : `${name}${!distinct && rank > 1 ? ` ${rank}` : ''}`);
    const sprintKind = canonicalTraitKey(item.name) === 'sprint'
      ? item.sources.every(isNativeSprint) ? ' (Intrinsic)' : ' (Skill)' : '';
    item.display = `${item.name}${item.level > 1 ? ` ${item.level}` : ''}${sprintKind}${specs.length ? ` > ${specs.length === 1 && !interdisciplinary ? specs[0] : `{ ${specs.join(', ')} }`}` : ''}`;
  }
  // Familiarity is a separate in-play record. Never count it as a duplicate
  // grant, purchased level, specialization, or positive Skill benefit.
  for (const selection of draft.proficiencies.familiarSkills ?? []) {
    const definition = traitDefinitionForSelection(selection, data);
    if (!definition || !familiarSkillEligible(definition) || selection.level !== 0) continue;
    const name = definition.trait.split(' > ')[0].replace(/\s+X$/, '').trim();
    const key = canonicalTraitKey(name);
    if (groups.has(key)) continue; // trained rating takes precedence
    groups.set(key, { name, level: 0, isSkill: true, specializations: {}, sources: [selection],
      display: `!${name}${selection.specialization ? ` > ${selection.specialization}` : ''}` });
  }
  return [...groups.values()].sort((a,b) => a.name.localeCompare(b.name));
}

export function familiarSkillEligible(trait: StaticData['traits'][number]) {
  const im = parseIM(trait.im);
  return trait.isSkill && !trait.isDisability && !trait.isVirtuosity && (im === 1 || im === 2);
}

export function familiarSkillSelfTaught(trait: StaticData['traits'][number]) {
  return familiarSkillEligible(trait) && (trait.isPsychology || trait.keywords?.some(keyword =>
    ['existential', 'psychology', 'social'].includes(keyword.toLowerCase())));
}

export function familiarSkillLimit(draft: CharacterDraft) {
  const dm = (name: string) => {
    const value = getFinalAttributeValue(name, draft);
    return value == null ? 0 : getAttributeDm(value);
  };
  return Math.max(1, 3 + Math.max(dm('KNO'), dm('INT')));
}

export type FamiliarSkillInput = {
  acquisition: FamiliarSkillRecord['acquisition'];
  sourceDetail: string;
  trainingMonths: number;
  specialization?: string;
  /** The GM/player confirms this was acquired in play by a Pivoton or Major NPC. */
  confirmedInPlay: boolean;
};

export function familiarSkillIssue(draft: CharacterDraft, traitId: string, input: FamiliarSkillInput, data: StaticData): string | null {
  const definition = traitDefinitionById(traitId, data);
  if (!definition || !familiarSkillEligible(definition)) return 'Only IM 1 and IM 2 Skills may be Familiar.';
  if (!input.confirmedInPlay) return 'Confirm acquisition during play by a Pivoton or Major NPC.';
  if ((draft.proficiencies.familiarSkills ?? []).length >= familiarSkillLimit(draft)) return 'Maximum retained Familiar Skills reached.';
  const key = canonicalTraitKey(definition.trait);
  if (compressedCapabilities(draft, data).some(entry => canonicalTraitKey(entry.name) === key)
      || (draft.proficiencies.importedCapabilities ?? []).some(entry => canonicalTraitKey(entry.name) === key && !/^!/.test(entry.name) && (entry.level ?? 1) > 0)) return 'Skill is already Familiar or Trained.';
  if (!['mentor', 'collaborator', 'self-taught'].includes(input.acquisition)) return 'Choose a training source.';
  if (input.acquisition === 'self-taught' && !familiarSkillSelfTaught(definition)) return 'This Skill requires a qualified mentor or training collaborator.';
  if (!input.sourceDetail.trim()) return 'Record the training source and experience, including the mentor or collaborator rating when applicable.';
  if (!Number.isFinite(input.trainingMonths) || input.trainingMonths < 0) return 'Record actual Months of training.';
  const candidate: SourcedSelection = { id: 'familiar-check', catalogId: traitId, name: definition.trait, source: 'player', level: 0, specialization: input.specialization };
  if (specializationRequirement(candidate, draft, data).qualifierRequired && !input.specialization?.trim()) return 'Record the required Type or qualifier.';
  return null;
}

export function addFamiliarSkill(draft: CharacterDraft, traitId: string, input: FamiliarSkillInput, data: StaticData): CharacterDraft {
  if (familiarSkillIssue(draft, traitId, input, data)) return draft;
  const definition = traitDefinitionById(traitId, data)!;
  const record: FamiliarSkillRecord = {
    id: `familiar-${traitId}`, catalogId: traitId, name: definition.trait, source: 'player', level: 0,
    acquisition: input.acquisition, sourceDetail: input.sourceDetail.trim(), trainingMonths: input.trainingMonths,
    baseSkillpoints: Math.floor(parseIM(definition.im) / 2),
    ...(input.specialization?.trim() ? { specialization: input.specialization.trim() } : {}),
  };
  return { ...draft, proficiencies: { ...draft.proficiencies, familiarSkills: [...(draft.proficiencies.familiarSkills ?? []), record] } };
}

/** Record a GM/player-authorized drop. Campaign session limits are adjudicated at the table. */
export function removeFamiliarSkill(draft: CharacterDraft, id: string): CharacterDraft {
  return { ...draft, proficiencies: { ...draft.proficiencies, familiarSkills: (draft.proficiencies.familiarSkills ?? []).filter(entry => entry.id !== id) } };
}

export function setGrantSpecialization(draft: CharacterDraft, grantId: string, specialization: string) {
  const grantSpecializations = { ...draft.proficiencies.grantSpecializations };
  const value = specialization.trim();
  grantSpecializations[grantId] = value;
  return { ...draft, proficiencies: { ...draft.proficiencies, grantSpecializations } };
}

export function unresolvedBroadGrants(draft: CharacterDraft, data: StaticData) {
  return draft.proficiencies.granted.filter((selection) => Boolean(specializationIssue(selection, draft, data)));
}

export function unresolvedAdditionalCapabilities(draft: CharacterDraft, data: StaticData) {
  return draft.proficiencies.additionalSkills.filter((selection) => Boolean(specializationIssue(selection, draft, data)));
}

export type ImportedCapabilityStatus = 'match' | 'new' | 'exceeds' | 'below' | 'specialization-mismatch';
export type ImportedCapabilityComparison = { imported: SourcedSelection; status: ImportedCapabilityStatus; authored: CompressedCapability | null; message: string };

function normalizedImportedSpecializationEntries(selection: SourcedSelection, draft: CharacterDraft, data: StaticData) {
  const requirement = specializationRequirement(selection, draft, data);
  const ranks: Record<string, number> = requirement.ordinaryDistinct
    ? specializationRanksForSelection(selection, draft, data)
    : { ...(selection.specializationRanks ?? {}) };
  const explicit = selection.specialization?.trim();
  if (!requirement.ordinaryDistinct && explicit && !genericSpecialization(explicit)) ranks[explicit] = Math.max(1, ranks[explicit] ?? 0);
  return Object.entries(ranks).map(([name, rank]) => `${name.toLowerCase()}::${rank}`).sort();
}

export function importedCapabilityReconciliation(draft: CharacterDraft, data: StaticData): ImportedCapabilityComparison[] {
  const authored = new Map(compressedCapabilities(draft, data).map((entry) => [canonicalTraitKey(entry.name), entry]));
  return (draft.proficiencies.importedCapabilities ?? []).map((imported) => {
    const match = authored.get(canonicalTraitKey(imported.name)) ?? null;
    const importedLevel = imported.level === 0 || /^!/.test(imported.name) ? 0 : Math.max(1, imported.level ?? 1);
    if (!match) return { imported, status: 'new', authored: null, message: 'New in imported data; add it under Additional Traits and Skills.' };
    if (importedLevel > match.level) return { imported, status: 'exceeds', authored: match, message: `Imported level ${importedLevel} exceeds authored level ${match.level}.` };
    if (importedLevel < match.level) return { imported, status: 'below', authored: match, message: `Imported level ${importedLevel} is below authored level ${match.level}.` };
    if (importedLevel === 0) {
      const importedScope = imported.specialization?.trim().toLowerCase() ?? '';
      const authoredScope = match.sources[0]?.specialization?.trim().toLowerCase() ?? '';
      return importedScope === authoredScope
        ? { imported, status: 'match', authored: match, message: 'Matches recorded Familiarity.' }
        : { imported, status: 'specialization-mismatch', authored: match, message: 'Familiarity matches, but Type or scope differs.' };
    }
    const importedSpecs = normalizedImportedSpecializationEntries(imported, draft, data);
    const authoredSpecs = Object.entries(match.specializations).map(([name, rank]) => `${name.toLowerCase()}::${rank}`).sort();
    if (JSON.stringify(importedSpecs) !== JSON.stringify(authoredSpecs)) return { imported, status: 'specialization-mismatch', authored: match, message: 'Level matches, but qualifier or specializations differ.' };
    return { imported, status: 'match', authored: match, message: 'Matches Granted + Additional.' };
  });
}

// Acknowledging a historical difference never changes grants or GM permissions.
export function importReviews(draft: CharacterDraft, data: StaticData) {
  return importedCapabilityReconciliation(draft, data).map(row => {
    const { imported, authored, status } = row;
    const comparison = JSON.stringify([status, imported.name, imported.catalogId, imported.level,
      imported.specialization, imported.specializationRanks, authored?.display, authored?.level]);
    const saved = draft.proficiencies.importReviews?.[imported.id];
    const reviewed = status !== 'match' && saved?.comparison === comparison;
    return { ...row, comparison, reviewed, note: saved?.note ?? '' };
  });
}

export function capabilityDispositionCounts(draft: CharacterDraft, data: StaticData) {
  const capabilities = compressedCapabilities(draft, data);
  let distressing = 0; let ameliorative = 0;
  for (const capability of capabilities) {
    if (capability.level === 0) continue;
    const definitions = capability.sources.map((source) => traitDefinitionForSelection(source, data)).filter(Boolean);
    if (definitions.some((definition) => Boolean(definition?.isDistressing))) distressing += 1;
    if (definitions.some((definition) => Boolean(definition?.isAmeliorative))) ameliorative += 1;
  }
  return { distressing, ameliorative };
}

export type CombinedTrait = {
  key: string;
  name: string;
  level: number;
  specialization: string | null;
  sources: SourcedSelection[];
};

export function combinedGrantedTraits(draft: CharacterDraft, data: StaticData): CombinedTrait[] {
  const groups = new Map<string, CombinedTrait>();

  for (const selection of draft.proficiencies.granted) {
    const specialization = contextualGrantSpecialization(selection, draft, data);
    const key = duplicateGrantKey(selection, draft, data);
    const existing = groups.get(key);
    const level = Math.max(1, Math.min(9, selection.level ?? 1));
    if (!existing) {
      groups.set(key, {
        key,
        name: selection.name.split(' > ')[0].replace(/\s+X$/, ''),
        level,
        specialization,
        sources: [selection],
      });
      continue;
    }
    existing.sources.push(selection);
    existing.level = combinedSourceLevel(existing.sources);
  }

  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name) || (a.specialization ?? '').localeCompare(b.specialization ?? ''));
}

export function ageSkillpoints(ageYears: number | null) {
  if (ageYears == null || !Number.isFinite(ageYears) || ageYears < 0) return null;
  const age = Math.floor(ageYears);
  if (age < 24) return age;
  return Math.min(40, 24 + Math.floor((age - 24) / 4));
}

// Table costs describe the Disability, not an automatic creation award.
export function normalDisabilityCompensation(selection: SourcedSelection, data: StaticData) {
  const record = data.disabilities.find(entry => entry.catalogId === selection.id || entry.catalogId === selection.catalogId || canonicalTraitKey(entry.disability) === canonicalTraitKey(selection.name));
  const definition = traitDefinitionForSelection(selection, data);
  const im = record ? Math.abs(Number(record.cost)) : definition?.isDisability
    ? Math.abs(parseIM(definition.interimTime)) || 10 : 0;
  return (Number.isFinite(im) ? im : 0) * Math.max(1, selection.level ?? 1);
}

export function disabilityBonusSkillpoints(draft: CharacterDraft, data: StaticData) {
  return draft.background.disabilities
    .filter(selection => selection.tradeOffApproved === true && selection.source === 'player')
    .reduce((sum, selection) => sum + normalDisabilityCompensation(selection, data), 0);
}

export type SkillSourceStrength = 'ordinary' | 'background' | 'professional' | 'signature';

function sourceStrength(selection: SourcedSelection): SkillSourceStrength {
  if (selection.source === 'pml') return 'signature';
  // A Profession is professional training, not automatic GM-approved signature training.
  if (selection.source === 'trade') return 'professional';
  if (['species', 'lineage', 'heritage'].includes(selection.source)) return 'background';
  return 'ordinary';
}

const SOURCE_LIMIT_BASE: Record<SkillSourceStrength, number> = {
  ordinary: 1,
  background: 2,
  professional: 3,
  signature: 4,
};
const SOURCE_RANK: Record<SkillSourceStrength, number> = { ordinary: 0, background: 1, professional: 2, signature: 3 };

export function strongestSourceForTrait(traitName: string, draft: CharacterDraft, eligibleSource: (selection: SourcedSelection) => boolean = () => true) {
  const base = canonicalTraitKey(traitName);
  const matching = draft.proficiencies.granted.filter((selection) => canonicalTraitKey(selection.name) === base && eligibleSource(selection));
  let strength: SkillSourceStrength = 'ordinary';
  for (const selection of matching) {
    const candidate = sourceStrength(selection);
    if (SOURCE_RANK[candidate] > SOURCE_RANK[strength]) strength = candidate;
  }
  return { strength, matching };
}

export function startingSkillLimit(traitName: string, draft: CharacterDraft, eligibleSource?: (selection: SourcedSelection) => boolean) {
  const intValue = getFinalAttributeValue('INT', draft);
  const knoValue = getFinalAttributeValue('KNO', draft);
  const highestDm = Math.max(
    intValue == null ? 0 : getAttributeDm(intValue),
    knoValue == null ? 0 : getAttributeDm(knoValue),
  );
  const { strength, matching } = strongestSourceForTrait(traitName, draft, eligibleSource);
  const tradeRelevant = matching.some((selection) => selection.source === 'trade');
  const tradeBonus = tradeRelevant ? Math.floor((draft.intrinsics.tradeRank ?? 0) / 3) : 0;
  return {
    strength,
    tradeRelevant,
    limit: Math.max(1, Math.min(9, SOURCE_LIMIT_BASE[strength] + highestDm + tradeBonus)),
  };
}

// Book III: a duplicate which pushes a Skill beyond its source limit
// requires GM adjudication. Preserve the explicit package grants and do not
// invent a reduction, charge, or approval.
export function grantedTalentLimitIssues(draft: CharacterDraft, data: StaticData) {
  return combinedGrantedTraits(draft, data).flatMap(group => {
    if (group.sources.every(isNativeSprint) || group.sources.length < 2 || !group.sources.some(source => {
      const definition = traitDefinitionForSelection(source, data);
      return definition?.isSkill && !definition.isVirtuosity && !definition.isDisability;
    })) return [];
    const highestGrant = Math.max(...group.sources.map(source => source.level ?? 1));
    const ids = new Set(group.sources.map(source => source.id));
    const source = startingSkillLimit(group.sources[0].name, draft, entry => ids.has(entry.id));
    if (group.level <= highestGrant || group.level <= source.limit) return [];
    return [{ key: group.key, name: group.name, specialization: group.specialization,
      level: group.level, highestGrant, limit: source.limit,
      message: `${group.name}${group.specialization ? ' > ' + group.specialization : ''}: combined Talent level ${group.level} exceeds source limit ${source.limit}. GM review: reduce the final level, authorize additional Skillpoint expenditure, or establish a stronger source.` }];
  });
}

// Price the existing purchase row at its linear cost, but evaluate the
// creation surcharge against the resulting capability, not the row alone.
// Charge a higher-level surcharge only once for each newly reached threshold.
function purchaseLevels(selection: SourcedSelection, draft: CharacterDraft, data: StaticData) {
  const key = canonicalTraitKey(selection.name);
  const matching = (source: SourcedSelection) => canonicalTraitKey(source.name) === key && (key !== 'sprint' || !isNativeSprint(source));
  const prior = draft.proficiencies.granted.filter(matching);
  for (const purchase of draft.proficiencies.additionalSkills) {
    if (purchase.id === selection.id) break;
    if (matching(purchase)) prior.push(purchase);
  }
  const before = prior.length ? capabilitySourceLevel(prior, draft, data) : 0;
  const after = capabilitySourceLevel([...prior, selection], draft, data);
  return { before, after };
}

// A general Skill improvement uses the strongest valid Skill source. A
// purchase naming a qualifier/specialty must have evidence for that choice;
// unrelated or unresolved grants cannot offset its creation surcharge.
export function purchaseSourceLimit(selection: SourcedSelection, draft: CharacterDraft, data: StaticData) {
  if (canonicalTraitKey(selection.name) === 'sprint') return startingSkillLimit(selection.name, draft, grant => !isNativeSprint(grant));
  if (interdisciplinaryGroupForName(selection.name, data)) return startingSkillLimit(selection.name, draft);
  const requirement = specializationRequirement(selection, draft, data);
  if (!requirement.qualifierRequired && !BROAD_SPECIALIZATIONS[canonicalTraitBase(selection.name)]?.length) return startingSkillLimit(selection.name, draft);
  const names = (entry: SourcedSelection) => Object.keys(specializationRanksForSelection(entry, draft, data)).map(name => name.trim().toLowerCase());
  const requested = names(selection);
  if (!requested.length && !requirement.qualifierRequired) return startingSkillLimit(selection.name, draft);
  // Every requested specialty must be supported by the same source; a mixed
  // purchase can be split into separate rows for independently sourced training.
  return startingSkillLimit(selection.name, draft, grant => {
    const supported = names(grant);
    return requested.length > 0 && requested.every(name => supported.includes(name));
  });
}

export function additionalSkillCost(selection: SourcedSelection, draft: CharacterDraft, data: StaticData) {
  const definition = traitDefinitionForSelection(selection, data);
  const source = purchaseSourceLimit(selection, draft, data);
  const { before, after } = purchaseLevels(selection, draft, data);
  const im = definition ? Math.max(0, parseIM(definition.im)) : 0;
  const base = im * (selection.purchaseMode === 'increment' ? Math.max(0, after - before) : Math.max(1, selection.level ?? 1));
  const unsupportedSurcharge = (level: number) => {
    if (!definition?.isSkill || (source.strength !== 'ordinary' && level <= source.limit)) return 0;
    return level >= 5 ? 10 : level === 4 ? 5 : 0;
  };
  const surcharge = Math.max(0, unsupportedSurcharge(after) - unsupportedSurcharge(before));
  return { im, base, surcharge, total: base + surcharge, limit: source.limit, strength: source.strength, before, after };
}

// Equivalent value is independent of creation spending and package allowances.
export function skillpointTallies(draft: CharacterDraft, data: StaticData, capabilities = compressedCapabilities(draft, data)) {
  const rolls = rawRollCosts(draft, data);
  const totals = { Attributes: rolls.total, Skills: 0, Traits: 0, Disabilities: 0, Virtuosities: 0 };
  const unpriced: string[] = [...rolls.unpriced];
  for (const item of capabilities) {
    if (item.level === 0) continue;
    const definition = traitDefinitionForSelection(item.sources[0], data);
    if (!definition) {
      unpriced.push(item.name);
      continue;
    }
    const category = definition.isDisability ? 'Disabilities' : definition.isSkill ? 'Skills'
      : definition.isVirtuosity ? 'Virtuosities' : 'Traits';
    totals[category] += item.level * parseIM(definition.im);
  }
  return { totals, total: Object.values(totals).reduce((sum, value) => sum + value, 0), unpriced };
}

export function additionalSkillSpent(draft: CharacterDraft, data: StaticData) {
  return draft.proficiencies.additionalSkills.reduce(
    (sum, selection) => sum + additionalSkillCost(selection, draft, data).total,
    0,
  );
}

// Package Skillpoint equivalences (#) are author calibration, never spendable awards or charges.
// Only explicit creation allowances fund this pool; granted Talents remain separate.
export function skillpointBudget(draft: CharacterDraft, data: StaticData) {
  const age = ageSkillpoints(draft.background.ageYears);
  const pml = Math.max(1, draft.proficiencies.pml ?? 1);
  const tradeRank = Math.max(1, draft.intrinsics.tradeRank ?? 1);
  const disability = disabilityBonusSkillpoints(draft, data);
  const available = age == null ? null : age + (pml - 1) * 10 + (tradeRank - 1) * 10 + disability;
  const attributes = purchasedAttributeSkillpointCost(draft, data) + zedPurchaseSkillpointCost(draft, data);
  const skills = additionalSkillSpent(draft, data);
  const spent = attributes + skills;
  return {
    age,
    pml: (pml - 1) * 10,
    tradeRank: (tradeRank - 1) * 10,
    disability,
    available,
    attributeSpent: attributes,
    skillSpent: skills,
    spent,
    remaining: available == null ? null : available - spent,
  };
}

export function addAdditionalSkill(draft: CharacterDraft, traitId: string, data: StaticData) {
  const trait = traitDefinitionById(traitId, data);
  if (!trait || trait.isDisability || Math.max(0, parseIM(trait.im)) <= 0 || !canAcquireAdditionalTrait(trait, draft, data)) return draft;
  if ((draft.proficiencies.familiarSkills ?? []).some(entry => canonicalTraitKey(entry.name) === canonicalTraitKey(trait.trait))) return draft;
  let ordinal = 1;
  while (draft.proficiencies.additionalSkills.some(entry => entry.id === `additional-${traitId}-${ordinal}`)) ordinal += 1;
  const selection: SourcedSelection = {
    id: `additional-${traitId}-${ordinal}`,
    catalogId: traitId,
    name: trait.trait,
    source: 'player',
    sourceDetail: 'Assign Additional Traits and Skills',
    ...(trait.isSkill ? { purchaseMode: 'increment' as const } : {}),
    level: 1,
  };
  return syncOrdinarySpecializationDefaults({
    ...draft,
    proficiencies: {
      ...draft.proficiencies,
      additionalSkills: [...draft.proficiencies.additionalSkills, selection],
    },
  }, data);
}

export function updateAdditionalSkill(
  draft: CharacterDraft,
  selectionId: string,
  changes: Partial<Pick<SourcedSelection, 'level' | 'specialization' | 'specializationRanks'>>,
) {
  // A zero-level request is not a starting purchase or a downgrade to Familiarization.
  if (changes.level === 0) return draft;
  const additionalSkills = draft.proficiencies.additionalSkills.map((selection) => {
    if (selection.id !== selectionId) return selection;
    const level = changes.level == null ? selection.level : Math.max(1, Math.min(9, Math.trunc(changes.level)));
    return { ...selection, ...changes, level };
  });
  return { ...draft, proficiencies: { ...draft.proficiencies, additionalSkills } };
}

export function removeAdditionalSkill(draft: CharacterDraft, selectionId: string) {
  return {
    ...draft,
    proficiencies: {
      ...draft.proficiencies,
      additionalSkills: draft.proficiencies.additionalSkills.filter((selection) => selection.id !== selectionId),
    },
  };
}

function languageById(id: string, data: StaticData) {
  return data.languages.find((language) => language.id === id) ?? null;
}

export function defaultLanguageSuggestion(draft: CharacterDraft, data: StaticData) {
  const profile = selectedSettlementOption(draft, data);
  if (profile?.defaultLanguageId) return languageById(profile.defaultLanguageId, data);
  const settlement = selectedSettlementName(draft, data);
  if (!settlement) return null;
  const mapping = data.languageDefaults.find((entry) => entry.settlement === settlement);
  if (!mapping) return null;
  return languageById(mapping.languageId, data);
}

export function languageProficiencyPoints(draft: CharacterDraft) {
  const intValue = getFinalAttributeValue('INT', draft);
  return intValue == null ? 0 : Math.max(0, getAttributeDm(intValue));
}

function defaultLanguageBaseLevel(draft: CharacterDraft) {
  const intValue = getFinalAttributeValue('INT', draft);
  const knoValue = getFinalAttributeValue('KNO', draft);
  const dm = Math.max(
    intValue == null ? 0 : getAttributeDm(intValue),
    knoValue == null ? 0 : getAttributeDm(knoValue),
  );
  return Math.max(1, 3 + dm);
}

function heritageLanguageBaseLevel(draft: CharacterDraft) {
  const knoValue = getFinalAttributeValue('KNO', draft);
  return Math.max(1, 1 + (knoValue == null ? 0 : getAttributeDm(knoValue)));
}

function additionalLanguageBaseLevel(draft: CharacterDraft, languagesAlreadyKnown: number) {
  const knoValue = getFinalAttributeValue('KNO', draft);
  const knoDm = knoValue == null ? 0 : getAttributeDm(knoValue);
  return Math.max(1, knoDm + 3 - languagesAlreadyKnown);
}

// The two free Language selectors also record the character's upbringing.
// Coincident default and Heritage Languages are one acquired Language.
function languageIdentity(language: LanguageSelection) {
  return language.catalogId ?? language.name.trim().toLowerCase();
}

export function isCoincidentHeritageLanguage(language: LanguageSelection, languages: LanguageSelection[]) {
  return language.kind === 'heritage' && languages.some(entry =>
    entry.kind === 'default' && languageIdentity(entry) === languageIdentity(language));
}

export function recordedLanguages(languages: LanguageSelection[]) {
  return languages.filter(language => !isCoincidentHeritageLanguage(language, languages));
}

function recalculateLanguages(languages: LanguageSelection[], draft: CharacterDraft) {
  const ordered = [...languages].sort((a, b) => {
    const order = { default: 0, heritage: 1, proficiency: 2 } as const;
    return order[a.kind] - order[b.kind];
  });
  const known = new Set<string>();
  return ordered.map((language) => {
    let baseLevel = language.baseLevel;
    if (language.kind === 'default') baseLevel = defaultLanguageBaseLevel(draft);
    else if (language.kind === 'heritage') baseLevel = heritageLanguageBaseLevel(draft);
    else baseLevel = additionalLanguageBaseLevel(draft, known.size);
    known.add(languageIdentity(language));
    return {
      ...language,
      baseLevel,
      level: Math.max(1, baseLevel + Math.max(0, language.improvements)),
    };
  });
}

function buildLanguageSelection(
  languageId: string,
  kind: LanguageSelection['kind'],
  draft: CharacterDraft,
  data: StaticData,
): LanguageSelection | null {
  const language = languageById(languageId, data);
  if (!language) return null;
  const baseLevel = kind === 'default'
    ? defaultLanguageBaseLevel(draft)
    : kind === 'heritage'
      ? heritageLanguageBaseLevel(draft)
      : additionalLanguageBaseLevel(draft, new Set(draft.proficiencies.languages.map(languageIdentity)).size);
  return {
    id: `language-selection-${kind}-${language.id}`,
    catalogId: language.id,
    name: language.name,
    source: kind === 'heritage' ? 'heritage' : kind === 'default' ? 'rule' : 'player',
    sourceDetail: kind === 'default' ? 'Default regional language' : kind === 'heritage' ? 'Heritage language' : 'Language proficiency',
    kind,
    primary: kind === 'default',
    baseLevel,
    level: baseLevel,
    improvements: 0,
    accentRemoved: false,
    modifiers: [],
  };
}

export function setCoreLanguage(
  draft: CharacterDraft,
  kind: 'default' | 'heritage',
  languageId: string,
  data: StaticData,
) {
  const selection = buildLanguageSelection(languageId, kind, draft, data);
  if (!selection) return draft;
  const retained = draft.proficiencies.languages.filter((language) => language.kind !== kind);
  const next = { ...draft, proficiencies: { ...draft.proficiencies, languages: [...retained, selection] } };
  return { ...next, proficiencies: { ...next.proficiencies, languages: recalculateLanguages(next.proficiencies.languages, next) } };
}

export function addProficiencyLanguage(draft: CharacterDraft, languageId: string, data: StaticData) {
  const selection = buildLanguageSelection(languageId, 'proficiency', draft, data);
  if (!selection) return draft;
  let ordinal = 1;
  const ids = new Set(draft.proficiencies.languages.map((language) => language.id));
  while (ids.has(`${selection.id}-${ordinal}`)) ordinal += 1;
  const variant = { ...selection, id: `${selection.id}-${ordinal}` };
  const next = { ...draft, proficiencies: { ...draft.proficiencies, languages: [...draft.proficiencies.languages, variant] } };
  return { ...next, proficiencies: { ...next.proficiencies, languages: recalculateLanguages(next.proficiencies.languages, next) } };
}

export function updateLanguage(
  draft: CharacterDraft,
  selectionId: string,
  changes: Partial<Pick<LanguageSelection, 'improvements' | 'accentRemoved' | 'modifiers'>>,
) {
  const languages = draft.proficiencies.languages.map((language) => {
    if (language.id !== selectionId) return language;
    return {
      ...language,
      ...changes,
      modifiers: changes.modifiers ? normalizeLanguageModifiers(changes.modifiers) : normalizeLanguageModifiers(language.modifiers),
      improvements: Math.max(0, changes.improvements ?? language.improvements),
    };
  });
  const next = { ...draft, proficiencies: { ...draft.proficiencies, languages } };
  return { ...next, proficiencies: { ...next.proficiencies, languages: recalculateLanguages(languages, next) } };
}

export function removeProficiencyLanguage(draft: CharacterDraft, selectionId: string) {
  const languages = draft.proficiencies.languages.filter(
    (language) => language.id !== selectionId || language.kind !== 'proficiency',
  );
  const next = { ...draft, proficiencies: { ...draft.proficiencies, languages } };
  return { ...next, proficiencies: { ...next.proficiencies, languages: recalculateLanguages(languages, next) } };
}

export function languageProficiencySpent(draft: CharacterDraft) {
  return draft.proficiencies.languages.reduce((sum, language) => (
    sum
    + (language.kind === 'proficiency' ? 1 : 0)
    + Math.max(0, language.improvements)
    + (language.accentRemoved ? 1 : 0)
  ), 0);
}

export function formatLanguageRecord(language: LanguageSelection) {
  const selected = new Set(language.modifiers ?? []);
  const compound = [...LANGUAGE_MODIFIERS].filter((modifier) => selected.has(modifier));
  const core = `${[...compound, language.name].join(' ')} ${language.level ?? 1}`;
  const accented = language.accentRemoved ? core : `[${core}]`;
  return `${language.primary ? '+' : ''}${accented}`;
}

export function syncLanguages(draft: CharacterDraft, data: StaticData) {
  let languages = recalculateLanguages(draft.proficiencies.languages, draft);
  if (!languages.some((language) => language.kind === 'default')) {
    const suggestion = defaultLanguageSuggestion(draft, data);
    if (suggestion) {
      const selection = buildLanguageSelection(suggestion.id, 'default', draft, data);
      if (selection) languages = recalculateLanguages([...languages, selection], draft);
    }
  }
  return { ...draft, proficiencies: { ...draft.proficiencies, languages } };
}

function canonicalizeInterdisciplinarySelection(selection: SourcedSelection, data: StaticData): SourcedSelection {
  const group = interdisciplinaryGroupForName(selection.name, data);
  if (!group) return selection;
  const definition = data.traits.find((trait) => trait.trait === group.trait);
  return {
    ...selection,
    name: group.trait,
    ...(definition?.catalogId ? { catalogId: definition.catalogId } : {}),
  };
}

function canonicalizeInterdisciplinarySelections(draft: CharacterDraft, data: StaticData): CharacterDraft {
  return {
    ...draft,
    proficiencies: {
      ...draft.proficiencies,
      granted: draft.proficiencies.granted.map((selection) => canonicalizeInterdisciplinarySelection(selection, data)),
      additionalSkills: draft.proficiencies.additionalSkills.map((selection) => canonicalizeInterdisciplinarySelection(selection, data)),
      importedCapabilities: (draft.proficiencies.importedCapabilities ?? []).map((selection) => canonicalizeInterdisciplinarySelection(selection, data)),
    },
  };
}

export function syncProficiencies(draft: CharacterDraft, data: StaticData): CharacterDraft {
  const canonical = canonicalizeInterdisciplinarySelections(draft, data);
  const withDefaultPml = canonical.proficiencies.pml == null
    ? { ...canonical, proficiencies: { ...canonical.proficiencies, pml: data.pmlRules.defaultPcPml ?? 1 } }
    : canonical;
  return syncOrdinarySpecializationDefaults(syncLanguages(syncPmlGrantedSelections(withDefaultPml, data), data), data);
}

// Book IV: the Ladder threshold uses the union of all Career Skills,
 // while the Mandatory Lists impose independent minimums.
const TRADE_RANK_REQUIREMENTS = [
  [0,0,0,0,0,0,0,0],
  [1,2,0,0,0,0,0,0],
  [2,2,0,0,0,0,0,0],
  [3,2,1,2,0,0,0,0],
  [4,2,2,2,0,0,0,0],
  [5,2,3,2,1,2,0,0],
  [6,2,4,2,2,2,0,0],
  [6,3,5,2,3,2,0,0],
  [7,3,5,3,4,2,1,2],
  [8,3,5,4,4,3,2,3],
  [9,3,5,5,4,4,3,4],
] as const;

export function tradeRankQualification(draft: CharacterDraft, data: StaticData) {
  const trade = getTradePackage(draft, data)?.trade;
  const rank = Math.max(0, Math.min(10, Math.trunc(draft.intrinsics.tradeRank ?? 0)));
  if (!trade || rank === 0) return null;
  const lists = tradeQualification.trades[trade as keyof typeof tradeQualification.trades];
  if (!lists) return { rank, trade, qualified: null, checks: [], messages: [`${trade}: no canonical Career Skills ladder is available; GM review required.`] };
  const levels = new Map<string, number>();
  for (const item of compressedCapabilities(draft, data)) {
    levels.set(canonicalTraitKey(item.name), item.level);
  }
  // Languages have a separate creation allocation. Multiple languages
  // represent a single Career Skill family, not multiple ladder entries.
  for (const language of draft.proficiencies.languages) {
    levels.set('language', Math.max(levels.get('language') ?? 0, language.level ?? 1));
  }
  const requirements = TRADE_RANK_REQUIREMENTS[rank];
  const sets = [
    [...lists.ladder, ...lists.a, ...lists.b, ...lists.c],
    lists.a, lists.b, lists.c,
  ];
  const labels = ['Career Skills', 'List A', 'List B', 'List C'];
  const checks = sets.map((names, index) => {
    const required = requirements[index * 2];
    const minimum = requirements[index * 2 + 1];
    const unique = [...new Set(names.map(canonicalTraitKey))];
    const matched = unique.filter(name => (levels.get(name) ?? 0) >= minimum).length;
    return { label: labels[index], required, minimum, matched };
  }).filter(check => check.required > 0);
  const messages = checks.filter(check => check.matched < check.required).map(check =>
    `${trade} Rank ${rank}: ${check.label} requires ${check.required} Skills at level ${check.minimum}+; currently ${check.matched}.`);
  return { rank, trade, qualified: messages.length === 0, checks, messages };
}

export function assessProficiencyStep(stepValue: string, draft: CharacterDraft, data: StaticData): StepAssessment {
  if (stepValue === 'proficiencies-pml') {
    if (draft.proficiencies.pml == null) return { status: 'incomplete', messages: ['Assign starting PML. Standard PCs begin at PML 1.'] };
    const ageRank = ageRankValue(draft, data);
    const required = minimumAgeRankForPml(draft.proficiencies.pml);
    if (ageRank == null) return { status: 'incomplete', messages: ['Assign Age before validating PML.'] };
    const messages: string[] = [];
    if (ageRank < required) messages.push(`PML ${draft.proficiencies.pml} requires minimum Age Rank ${required}.`);
    if (draft.proficiencies.pml > 12) messages.push('PML above 12 is beyond the ordinary PC Late tier and requires an explicitly advanced campaign.');
    if (draft.proficiencies.pml > 5) messages.push(`${Math.max(0, draft.proficiencies.pml - 5)} Secondary Mutation assignment(s) are required; advanced mutation selection is not yet automated.`);
    if (draft.proficiencies.pml > 9) messages.push(`${Math.max(0, draft.proficiencies.pml - 9)} PML-linked psychological Disability assignment(s) are required; advanced mutation selection is not yet automated.`);
    if (messages.length) return { status: 'warning', messages };
    return { status: 'complete', messages: [] };
  }

  if (stepValue === 'proficiencies-granted-skills-traits-talents') {
    const required = pmlVirtuosityMilestones(draft.proficiencies.pml).length;
    const activeMilestones = new Set(pmlVirtuosityMilestones(draft.proficiencies.pml));
    const chosen = draft.proficiencies.pmlVirtuosityChoices.filter((choice) => activeMilestones.has(choice.milestone)).length;
    if (chosen < required) {
      return { status: 'incomplete', messages: [`Choose ${required - chosen} remaining PML Virtuosity trait${required - chosen === 1 ? '' : 's'}.`] };
    }
    const unresolvedSelections = unresolvedBroadGrants(draft, data);
    const messages = unresolvedSelections.map((selection) => `${selection.name.split(' > ')[0].replace(/\s+X$/, '')}: ${specializationIssue(selection, draft, data)}`);
    messages.push(...grantedTalentLimitIssues(draft, data).map(issue => issue.message));
    if (messages.length) return { status: 'warning', messages };
    return { status: 'complete', messages: [] };
  }

  if (stepValue === 'proficiencies-additional-traits-skills') {
    const budget = skillpointBudget(draft, data);
    if (budget.available == null) return { status: 'incomplete', messages: ['Resolve exact Age before the Age Skillpoint pool can be calculated.'] };
    if (budget.remaining != null && budget.remaining < 0) {
      return { status: 'warning', messages: [`Skillpoint spending exceeds the available creation pool by ${Math.abs(budget.remaining)}.`] };
    }
    const messages: string[] = [];
    const qualification = tradeRankQualification(draft, data);
    if (qualification) messages.push(...qualification.messages);
    const tradeOffs = draft.background.disabilities.filter(selection => selection.tradeOffApproved === true && selection.source === 'player');
    if (tradeOffs.length > 2) messages.push('More than two compensated Trade-off Disabilities require GM review.');
    const inaccessibleGroups = draft.proficiencies.additionalSkills.filter((selection) => {
      const definition = traitDefinitionForSelection(selection, data);
      return definition && isInterdisciplinaryDefinition(definition) && !canAcquireAdditionalTrait(definition, draft, data);
    });
    if (inaccessibleGroups.length) messages.push(`${inaccessibleGroups.length} Interdisciplinary Skill group${inaccessibleGroups.length === 1 ? '' : 's'} lack current Heritage, Trade, Profession, Tradition, or explicit package access.`);
    const tooHigh = draft.proficiencies.additionalSkills.filter(selection => {
      if (!traitDefinitionForSelection(selection, data)?.isSkill) return false;
      const cost = additionalSkillCost(selection, draft, data);
      return cost.after > cost.limit;
    });
    if (tooHigh.length) messages.push(`${tooHigh.length} purchased Skill${tooHigh.length === 1 ? '' : 's'} exceed their current source-based starting limit.`);
    const wasted = draft.proficiencies.additionalSkills.filter(selection => selection.purchaseMode === 'increment' && additionalSkillCost(selection, draft, data).after - additionalSkillCost(selection, draft, data).before < (selection.level ?? 1));
    if (wasted.length) messages.push('Some purchased increments exceed Skill level 9; reduce or remove those purchases.');
    const advanced = compressedCapabilities(draft, data).filter(capability => capability.isSkill && capability.level >= 6 && capability.sources.some(source => source.source === 'player'));
    for (const capability of advanced) messages.push(`${capability.name} ${capability.level}: starting level 6+ requires GM approval.`);
    for (const selection of unresolvedAdditionalCapabilities(draft, data)) {
      const issue = specializationIssue(selection, draft, data);
      if (issue) messages.push(`${selection.name.split(' > ')[0].replace(/\s+X$/, '')}: ${issue}`);
    }
    if (messages.length) return { status: 'warning', messages };
    return { status: 'complete', messages: [] };
  }

  if (stepValue === 'proficiencies-imported-traits-skills-talents') {
    const exceptions = importReviews(draft, data).filter(entry => entry.status !== 'match' && !entry.reviewed);
    if (exceptions.length) return { status: 'warning', messages: [`Review ${exceptions.length} imported difference${exceptions.length === 1 ? '' : 's'}. Edit the character or keep each difference as a reference.`] };
    return { status: 'complete', messages: [] };
  }

  if (stepValue === 'proficiencies-languages') {
    const hasDefault = draft.proficiencies.languages.some((language) => language.kind === 'default');
    const hasHeritage = draft.proficiencies.languages.some((language) => language.kind === 'heritage');
    if (!hasDefault || !hasHeritage) {
      return { status: 'incomplete', messages: ['Assign both the free regional default language and the free Heritage language.'] };
    }
    const available = languageProficiencyPoints(draft);
    const spent = languageProficiencySpent(draft);
    if (spent > available) {
      return { status: 'warning', messages: [`Language proficiency spending exceeds available points (${spent}/${available}).`] };
    }
    const duplicateHeritageEdits = draft.proficiencies.languages.some(language =>
      isCoincidentHeritageLanguage(language, draft.proficiencies.languages)
      && (language.improvements > 0 || language.accentRemoved || (language.modifiers?.length ?? 0) > 0));
    if (duplicateHeritageEdits) {
      return { status: 'warning', messages: ['The default and Heritage Languages are the same. Move any Heritage proficiency or modifier selections to the default Language, or select a distinct Heritage Language. No second Language level is awarded.'] };
    }
    const invalidAccentRemoval = draft.proficiencies.languages.some((language) => language.accentRemoved && (language.level ?? 1) < 4);
    if (invalidAccentRemoval) {
      return { status: 'warning', messages: ['An accent can only be removed from a Language at level 4 or greater.'] };
    }
    return { status: 'complete', messages: [] };
  }

  return { status: 'incomplete', messages: [] };
}
