import type { CharacterDraft, LanguageSelection, SourcedSelection } from '@/lib/character-draft';
import { makeCatalogId } from '@/data/catalog-policy';

export const LEGACY_SHEET_FRONT_REPAIR_STEP = 'migration-legacy-sheet-front-v1';

type LegacyCapability = {
  name?: unknown;
  rank?: unknown;
  disability?: unknown;
  specialization?: unknown;
  specializationRanks?: Record<string, unknown>;
  specializations?: Array<{ name?: unknown; rank?: unknown }>;
};

type LegacyLanguage = {
  name?: unknown;
  rank?: unknown;
  isDefault?: unknown;
  accented?: unknown;
};

type LegacyCharacterSource = {
  details?: {
    background?: {
      personalityFeatures?: {
        tragedies?: unknown[];
      };
    };
  };
  historyNotes?: {
    allies?: unknown[];
    skills?: LegacyCapability[];
    traits?: LegacyCapability[];
    spells?: unknown[];
    languages?: LegacyLanguage[];
    notes?: unknown;
  };
};

const text = (value: unknown) => String(value ?? '').trim();

function sourceSelection(name: string, suffix = name): SourcedSelection {
  return {
    id: makeCatalogId('import', suffix),
    name,
    source: 'player',
    sourceDetail: 'Imported character reference',
  };
}

export function sourceCapability(item: LegacyCapability, stored: SourcedSelection[] = []): SourcedSelection | null {
  const name = text(item.name);
  if (!name) return null;
  // A legacy bare rank of 0 is an unnumbered positive capability, not Familiarization.
  if (name.startsWith('!')) throw new Error('Zero-rated Skills require a separate post-creation training record.');
  const specializations = (item.specializations ?? [])
    .map((entry) => ({ name: text(entry.name), rank: Math.max(1, Math.trunc(Number(entry.rank) || 1)) }))
    .filter((entry) => entry.name);
  const specializationRanks = Object.fromEntries(specializations.map((entry) => [entry.name, entry.rank]));
  for (const [key, rank] of Object.entries(item.specializationRanks ?? {})) {
    if (key.trim()) specializationRanks[key.trim()] = Math.max(1, Math.trunc(Number(rank) || 1));
  }
  const specialization = text(item.specialization) || specializations[0]?.name;
  let level = Math.max(1, Math.trunc(Number(item.rank) || 1));
  // An unnumbered source cannot invalidate an explicit stored rating. Match
  // only unambiguous unspecialized entries, including known import aliases.
  if (!Number(item.rank) && !specialization && !Object.keys(specializationRanks).length) {
    const key = (value: string) => value.trim().toLowerCase().replace(/^(magic|zedsurge)$/, 'v-$1');
    const matches = stored.filter((entry) => key(entry.name) === key(name)
      && !entry.specialization && !Object.keys(entry.specializationRanks ?? {}).length);
    if (matches.length === 1 && matches[0].level) level = matches[0].level;
  }
  return {
    ...sourceSelection(name),
    level,
    ...(specialization ? { specialization } : {}),
    ...(Object.keys(specializationRanks).length ? { specializationRanks } : {}),
  };
}

function sourceLanguage(item: LegacyLanguage): LanguageSelection | null {
  const name = text(item.name);
  if (!name) return null;
  const isDefault = Boolean(item.isDefault);
  return {
    ...sourceSelection(name, `language-${name}`),
    kind: isDefault ? 'default' : 'proficiency',
    primary: isDefault,
    baseLevel: Math.max(1, Math.trunc(Number(item.rank) || 1)),
    improvements: 0,
    accentRemoved: item.accented === false,
    modifiers: [],
  };
}

function noteList(notes: string, heading: string) {
  const match = notes.match(new RegExp(`(?:^|\\n)\\s*${heading}\\s*[;:]\\s*([^\\n]+)`, 'i'));
  if (!match) return [];
  return match[1].split(/\s*,\s*/).map((entry) => entry.trim()).filter(Boolean);
}

function tragedyFromNotes(notes: string) {
  const match = notes.match(/(?:^|\n)\s*Tragedy\s*(?:[-;:]|—)\s*([^\n]+)/i);
  return match?.[1]?.trim() ?? '';
}

function mergeSelections(current: SourcedSelection[], incoming: SourcedSelection[]) {
  const output = [...current];
  const keys = new Set(current.map((entry) => `${entry.name.toLowerCase()}|${entry.level ?? 1}|${entry.specialization?.toLowerCase() ?? ''}`));
  for (const entry of incoming) {
    const key = `${entry.name.toLowerCase()}|${entry.level ?? 1}|${entry.specialization?.toLowerCase() ?? ''}`;
    if (!keys.has(key)) {
      keys.add(key);
      output.push(entry);
    }
  }
  return output;
}

function mergeLanguages(current: LanguageSelection[], incoming: LanguageSelection[]) {
  const output = [...current];
  const keys = new Set(current.map((entry) => `${entry.name.toLowerCase()}|${(entry.modifiers ?? []).join('|').toLowerCase()}`));
  for (const entry of incoming) {
    const key = `${entry.name.toLowerCase()}|${(entry.modifiers ?? []).join('|').toLowerCase()}`;
    if (!keys.has(key)) {
      keys.add(key);
      output.push(entry);
    }
  }
  return output;
}

/**
 * Repairs presentation-reference data that the first legacy conversion omitted.
 * The migration is intentionally one-shot: once a repaired draft is saved, later
 * player edits are authoritative and the source snapshot is not reapplied.
 */
// Recover only explicitly recorded scopes from a unique same-name, same-level
// historical row. Never replace existing selections, levels, or authored grants.
// Duplicate indistinguishable rows are left for explicit review.
export function recoverHistoricalCapabilityScopes(draft: CharacterDraft, source: LegacyCharacterSource): CharacterDraft {
  const key = (name: string) => name.replace(/^[§$\[]/, '').replace(/\]$/, '').split(' > ')[0].replace(/\s+X$/, '').trim().toLowerCase();
  const rows = [...(source.historyNotes?.skills ?? []), ...(source.historyNotes?.traits ?? [])];
  const imported = draft.proficiencies.importedCapabilities ?? [];
  const repair = (entries: SourcedSelection[], disability: boolean) => entries.map(entry => {
    if (entry.specialization !== undefined || entry.specializationRanks !== undefined ||
        draft.proficiencies.grantSpecializations[entry.id] !== undefined ||
        draft.proficiencies.grantSpecializationRanks[entry.id] !== undefined) return entry;
    const name = key(entry.name);
    const level = entry.level ?? 1;
    const peers = entries.filter(other => key(other.name) === name && (other.level ?? 1) === level);
    const matches = rows.filter(row => Boolean(row.disability) === disability &&
      key(text(row.name)) === name && Math.max(1, Math.trunc(Number(row.rank) || 1)) === level);
    if (peers.length !== 1 || matches.length !== 1) return entry;
    const recovered = sourceCapability(matches[0]);
    if (!recovered?.specialization || /^(any|target|type|field|region|language|weapon|technical weapon|settlement|demographic|prejudice|domain)$/i.test(recovered.specialization)) return entry;
    // Scope recovery is deliberately limited to families whose historical
    // qualifier has the same meaning today. Electives and weapon categories
    // need separate canon mapping, not a literal historical string copy.
    if (!['lore','domus','read','pidgin','title','craft','perform','wares','trained','nightvision','poison','deity','politics'].includes(name)) return entry;
    if (Object.keys(recovered.specializationRanks ?? {}).length !== 1 ||
        Object.values(recovered.specializationRanks ?? {}).some(rank => rank !== 1)) return entry;
    return { ...entry, specialization: recovered.specialization };
  });
  const next = repair(imported, false);
  if (next.every((entry,i)=>entry===imported[i])) return draft;
  return { ...draft, proficiencies: { ...draft.proficiencies, importedCapabilities: next } };
}

export function repairLegacySheetFrontConversion(
  draft: CharacterDraft,
  source: LegacyCharacterSource,
): CharacterDraft {
  if (draft.completedSteps.includes(LEGACY_SHEET_FRONT_REPAIR_STEP)) return draft;
  if (draft.intrinsics.attributeMethod !== 'imported') return draft;

  const history = source.historyNotes ?? {};
  const notes = text(history.notes);
  const sourceCapabilities = [
    ...(history.skills ?? []).filter((entry) => !entry.disability),
    ...(history.traits ?? []),
  ].map((entry) => sourceCapability(entry, draft.proficiencies.importedCapabilities))
    .filter((entry): entry is SourcedSelection => Boolean(entry));
  const sourceLanguages = (history.languages ?? []).map(sourceLanguage).filter((entry): entry is LanguageSelection => Boolean(entry));
  const sourceSpells = [
    ...(history.spells ?? []).map((entry) => text(typeof entry === 'object' && entry && 'name' in entry ? (entry as { name?: unknown }).name : entry)),
    ...noteList(notes, 'Spells'),
  ].filter(Boolean).map((name) => sourceSelection(name, `spell-${name}`));
  const sourceAllies = (history.allies ?? []).map(text).filter(Boolean).map((name) => sourceSelection(name, `ally-${name}`));
  const sourceTragedies = (source.details?.background?.personalityFeatures?.tragedies ?? []).map(text).filter(Boolean);
  const tragedy = sourceTragedies.join('; ') || tragedyFromNotes(notes);

  return {
    ...draft,
    completedSteps: [...draft.completedSteps, LEGACY_SHEET_FRONT_REPAIR_STEP],
    background: {
      ...draft.background,
      tragedySeedText: draft.background.tragedySeedText || tragedy || null,
    },
    proficiencies: {
      ...draft.proficiencies,
      importedCapabilities: sourceCapabilities.length ? sourceCapabilities : draft.proficiencies.importedCapabilities,
      languages: mergeLanguages(draft.proficiencies.languages, sourceLanguages),
    },
    utilities: {
      ...draft.utilities,
      spells: mergeSelections(draft.utilities.spells, sourceSpells),
      relationships: mergeSelections(draft.utilities.relationships, sourceAllies),
    },
  };
}
