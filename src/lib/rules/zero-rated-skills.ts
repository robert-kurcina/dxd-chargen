import type { StaticData } from '@/data';
import type { CharacterDraft, SourcedSelection } from '@/lib/character-draft';
import { getAttributeDm, parseIM } from '@/lib/character-logic';
import { isZeroRatedSkillRecord, type ZeroRatedSkillRecord } from '@/lib/zero-rated-skill-record';
import { getFinalAttributeValue } from './intrinsics';
import { canAcquireAdditionalTrait, specializationRequirement, traitDefinitionForSelection, specializationRanksForSelection } from './proficiencies';

const key = (value: string) => value.trim().toLocaleLowerCase();
const baseName = (value: string) => value.split(' > ')[0].replace(/\s+X$/, '').trim();

export function maximumZeroRatedSkills(knoDm: number, intDm: number) {
  return Math.max(1, 3 + Math.max(knoDm, intDm));
}

export function zeroRatedSkillCost(im: number) {
  if (!Number.isSafeInteger(im) || im <= 0) throw new Error('A positive Skill IM is required.');
  return { baseSkillpoints: Math.floor(im / 2), months: im / 2 };
}

export function formatZeroRatedSkill(name: string, scope?: string) {
  return '!' + baseName(name) + (scope ? ' > ' + scope : '');
}

function recordSelection(record: ZeroRatedSkillRecord, definition: StaticData['traits'][number]): SourcedSelection {
  return { id: 'zero-rated:' + record.catalogId, catalogId: record.catalogId, name: definition.trait, source: 'gm', level: 0 };
}

/** Check the current record, not the truth of a GM's historical adjudication. */
export function inspectZeroRatedSkills(draft: CharacterDraft, data: StaticData) {
  const terms: Array<{ text: string; unresolved: boolean }> = [];
  const errors: string[] = [];
  const warnings: string[] = [];
  const ledger = draft.zeroRatedSkills;
  if (!ledger) return { terms, errors, warnings, maximum: null };
  if (!Array.isArray(ledger.entries) || !['Pivoton', 'Major NPC'].includes(ledger.characterKind)) {
    errors.push('Invalid Zero-rated Skills record.');
    return { terms, errors, warnings, maximum: null };
  }
  const kno = getFinalAttributeValue('KNO', draft);
  const int = getFinalAttributeValue('INT', draft);
  const maximum = kno == null || int == null ? null : maximumZeroRatedSkills(getAttributeDm(kno), getAttributeDm(int));
  if (maximum == null && ledger.entries.length) warnings.push('Resolve KNO and INT before checking the Zero-rated Skills allowance.');
  if (maximum != null && ledger.entries.length > maximum) warnings.push('Current Zero-rated Skills exceed the allowance. Retain existing Skills after an Attribute reduction; acquire no more above the allowance.');
  const seen = new Set<string>();
  const positive = [...draft.proficiencies.granted, ...draft.proficiencies.additionalSkills, ...draft.proficiencies.importedCapabilities];
  for (const record of ledger.entries) {
    if (!isZeroRatedSkillRecord(record)) { errors.push('Invalid Zero-rated Skill training record.'); continue; }
    const definition = data.traits.find(trait => trait.catalogId === record.catalogId);
    if (!definition?.isSkill || definition.isDisability || parseIM(definition.im) <= 0) {
      errors.push('Zero-rated Skill does not resolve to a learnable Skill: ' + record.catalogId);
      continue;
    }
    const text = formatZeroRatedSkill(definition.trait, record.scope);
    const before = errors.length;
    const identity = key(baseName(definition.trait)) + '|' + key(record.scope ?? '');
    if (seen.has(identity)) errors.push(text + ': duplicate Zero-rated Skill.');
    seen.add(identity);
    const required = specializationRequirement(recordSelection(record, definition), draft, data);
    if (required.qualifierRequired && !record.scope) errors.push(text + ': record the required Type or area of application.');
    if (record.scope && !required.qualifierRequired && (!definition.trait.includes(' > ') || definition.keywords?.includes('Interdisciplinary'))) errors.push(text + ': this Skill does not use that scope.');
    if (record.scope && required.qualifierOptions.length && !required.qualifierOptions.some(option => key(option) === key(record.scope!))) {
      warnings.push(text + ': scope is not in the current catalogue; verify the recorded GM adjudication.');
    }
    if (!canAcquireAdditionalTrait(definition, draft, data)) warnings.push(text + ': verify the required Interdisciplinary Skill access.');
    const overlaps = positive.some(selection => {
      if ((selection.level ?? 1) <= 0) return false;
      const owned = traitDefinitionForSelection(selection, data);
      if (owned && !owned.isSkill) return false;
      if (key(baseName(owned?.trait ?? selection.name)) !== key(baseName(definition.trait))) return false;
      if (!record.scope) return true;
      const scopes = Object.keys(specializationRanksForSelection(selection, draft, data));
      return !scopes.length || scopes.some(scope => key(scope) === key(record.scope!));
    }) || (key(baseName(definition.trait)) === 'language' && draft.proficiencies.languages.some(language =>
      (language.level ?? 1) > 0 && (!record.scope || key(language.name) === key(record.scope))));
    if (overlaps) errors.push(text + ': already recorded at a positive Skill Level; reconcile the training record.');
    const cost = zeroRatedSkillCost(parseIM(definition.im));
    // Some approved training sources change effective IM. Do not destroy historic credit
    // because a current catalogue or source differs from the acquisition circumstances.
    if (record.baseSkillpointsSpent !== cost.baseSkillpoints) warnings.push(text + ': recorded base Skillpoints differ from the current catalogue IM; verify the training source.');
    if (record.monthsTrained < cost.months) warnings.push(text + ': fewer Months than the usual requirement; verify GM Fiat.');
    if (errors.length === before) terms.push({ text, unresolved: false });
  }
  return { terms, errors, warnings, maximum };
}
