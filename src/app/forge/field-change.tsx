import type { CharacterDraft } from '@/lib/character-draft';
import { inputLabel } from '@/lib/rules/preset-generation';

export default function FieldChange({ draft, path }: { draft: CharacterDraft; path: string }) {
  const state = draft.designOverrides;
  if (!state?.enabled || !state.fields[path]) return null;
  const original = state.fields[path].value;
  const [group, key] = path.split('.');
  const current = (draft[group as keyof CharacterDraft] as Record<string, unknown>)[key];
  const numeric = typeof current === 'number' && typeof original === 'number';
  const title = numeric ? `${inputLabel(path)} was ${original}, now ${current}` : `${inputLabel(path)} edited`;
  return <span className="ml-1 text-xs text-amber-700 dark:text-amber-400" role="img" aria-label={title} title={title}>
    {numeric && current < original ? '\u25bc' : '\u25b2'}
  </span>;
}
