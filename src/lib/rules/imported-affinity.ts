/** Legacy final values are not evidence of the original Affinity roll. */
export function importedAffinity(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.trim().toUpperCase();
  return ['CCA', 'RCA', 'REF', 'INT', 'KNO', 'PRE', 'POW', 'STR', 'FOR'].includes(name) ? name : null;
}
