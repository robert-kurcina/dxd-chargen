import { isLegacyImportedCharacter, type CharacterDraft } from '@/lib/character-draft';
import { setImportedOverrides } from './intrinsics';
import { LOCK_SECTIONS, workspaceCreationContext } from './preset-generation';

const section = LOCK_SECTIONS;
export const STEP_LOCKS: Record<string, string[]> = {
  'background-region-settlement': section.Origin,
  'background-demographics': section.Demographics,
  'background-heritage': section.Heritage,
  'background-social-rank': section.Background.filter(key => key.startsWith('background.social')),
  'background-personality': ['background.personality'],
  'background-tragedy-seed': ['background.tragedySeedId', 'background.tragedySeedText'],
  'background-disabilities': ['background.disabilities', 'background.disabilitiesReviewed'],
  'background-belief-worship': ['background.beliefId', 'background.deityId'],
  'background-desires': ['background.desires'],
  'intrinsics-species': section.Lineage,
  'intrinsics-attributes': section.Attributes,
  'intrinsics-trade-specialization': section.Profession,
  'intrinsics-zed': section['ZED and Affinity'],
  'intrinsics-wealth': section.Wealth,
  'proficiencies-pml': ['proficiencies.pml', 'proficiencies.pmlVirtuosityChoices'],
  'proficiencies-granted-skills-traits-talents': ['proficiencies.grantSpecializations', 'proficiencies.grantSpecializationRanks'],
  'proficiencies-additional-traits-skills': ['proficiencies.additionalSkills'],
  'proficiencies-imported-traits-skills-talents': ['proficiencies.additionalSkills'],
  'proficiencies-languages': ['proficiencies.languages'],
  'properties-height-weight': section.Body,
  'utilities-spells': section.Spells,
  'utilities-starting-gear': ['edit.startingGear'],
  'utilities-magic-items': section['Magic items'],
  'utilities-name': section.Name,
  'utilities-relationships': section.Relationships,
  'notes-overview': section.Notes,
  'notes-portrait': section.Portrait,
  'customize-weapons': ['edit.weapons'],
  'customize-armor': ['edit.armor'],
  'customize-equipment': ['edit.equipment'],
};

export function sectionUnlocked(draft: CharacterDraft, step: string) {
  const locks = new Set(workspaceCreationContext(draft).locks);
  const inputs = STEP_LOCKS[step] ?? [];
  if (step === 'intrinsics-attributes' && isLegacyImportedCharacter(draft)) {
    return inputs.some(path => path.startsWith('attribute.') && !locks.has(path));
  }
  if (step === 'intrinsics-zed' && isLegacyImportedCharacter(draft)) {
    return !locks.has('edit.zed') || !locks.has('intrinsics.affinityAttribute');
  }
  return inputs.length > 0 && inputs.every(path => !locks.has(path));
}

const extraFields: Record<string, string[]> = {
  'edit.startingGear': ['utilities.gearReviewed', 'utilities.startingGearTrade', 'utilities.weapons', 'utilities.armor', 'utilities.equipment'],
  'edit.weapons': ['utilities.weapons'],
  'edit.armor': ['utilities.armor', 'utilities.armorEditor'],
  'edit.equipment': ['utilities.equipment'],
  'edit.portrait': ['utilities.portraitDataUrl', 'utilities.portraitSourceDataUrl'],
  'edit.notes': ['utilities.notes'],
  'edit.backstory': ['utilities.backstory'],
  'edit.relationships': ['utilities.relationships'],
  'proficiencies.additionalSkills': ['proficiencies.additionalSkills', 'proficiencies.familiarSkills'],
};

export function stepFields(step: string) {
  return (STEP_LOCKS[step] ?? []).flatMap(path => extraFields[path] ?? (path.startsWith('edit.') || path.startsWith('attribute.') ? [] : [path]));
}

// Only swap known input fields. Identity, locks, version history and derived scores stay outside the overlay.
const editable = new Set([...Object.keys(STEP_LOCKS).flatMap(stepFields), 'intrinsics.attributes',
  'finances.availableGp', 'finances.gpSpent', 'finances.pendingSpentGp']);
type Fields = NonNullable<CharacterDraft['designOverrides']>['fields'];
function fieldGroup(draft: CharacterDraft, path: string) {
  return draft[path.split('.')[0] as keyof CharacterDraft] as Record<string, unknown>;
}

export function recordDesignEdit(before: CharacterDraft, after: CharacterDraft): CharacterDraft {
  if (!before.designOverrides?.enabled) return after;
  const fields: Fields = { ...before.designOverrides.fields };
  const imported = isLegacyImportedCharacter(before);
  for (const path of editable) {
    // Legacy controls already keep their own original and edited values.
    if (imported && (path === 'intrinsics.attributes' || path === 'intrinsics.affinityAttribute')) continue;
    const key = path.split('.')[1];
    const original = fieldGroup(before, path)[key];
    const changed = fieldGroup(after, path)[key];
    if (original === changed || JSON.stringify(original) === JSON.stringify(changed)) continue;
    if (!fields[path]) fields[path] = { value: original };
    if (JSON.stringify(fields[path].value) === JSON.stringify(changed)) delete fields[path];
  }
  return { ...after, designOverrides: { enabled: true, fields } };
}

export function setDesignOverride(draft: CharacterDraft, enabled: boolean): CharacterDraft {
  const state = draft.designOverrides;
  const fields: Fields = {};
  const next = structuredClone(draft);
  if (state && state.enabled !== enabled) {
    for (const [path, inactive] of Object.entries(state.fields)) {
      if (!editable.has(path)) continue;
      const group = fieldGroup(next, path);
      const key = path.split('.')[1];
      fields[path] = { value: group[key] };
      if (inactive.value === undefined) delete group[key];
      else group[key] = structuredClone(inactive.value);
    }
  }
  next.designOverrides = { enabled, fields: state?.enabled === enabled ? state.fields : fields };
  return setImportedOverrides(next, enabled);
}
