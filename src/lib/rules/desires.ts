/** Optional narrative Hooks from meta-dxd #191 and vault-sarnalen #250.
 * No Trait, Skillpoint, Attribute or resource effects. */
export const DESIRES = [
  {
    "name": "Dominion",
    "description": "Seeks power, authority or control over others.",
    "roll": "−1, 0"
  },
  {
    "name": "Acquisition",
    "description": "Seeks wealth, possessions or personal gratification.",
    "roll": "1"
  },
  {
    "name": "Ambition",
    "description": "Seeks distinction, accomplishment or recognition.",
    "roll": "2"
  },
  {
    "name": "Security",
    "description": "Seeks personal safety, stability and independence.",
    "roll": "3"
  },
  {
    "name": "Fellowship",
    "description": "Seeks companionship, belonging and mutual prosperity.",
    "roll": "4"
  },
  {
    "name": "Duty",
    "description": "Seeks to fulfill obligations and honor commitments.",
    "roll": "5"
  },
  {
    "name": "Compassion",
    "description": "Seeks to alleviate suffering and improve the welfare of others.",
    "roll": "6"
  },
  {
    "name": "Sacrifice",
    "description": "Seeks to benefit others at considerable personal expense.",
    "roll": "7, 8"
  }
] as const;

export type DesireName = typeof DESIRES[number]['name'];
export type DesireSelection = { name: DesireName; context: string };
export type DesireAdjustment = -2 | 0 | 2;

export function desireFromRoll(die: number, adjustment: DesireAdjustment = 0): DesireName {
  if (!Number.isInteger(die) || die < 1 || die > 6 || ![-2, 0, 2].includes(adjustment))
    throw new RangeError('Desires require a D6 and an adjustment of -2, 0 or +2.');
  return DESIRES[Math.min(7, Math.max(0, die + adjustment))].name;
}

export function normalizeDesires(value: unknown): DesireSelection[] {
  if (!Array.isArray(value)) return [];
  const result: DesireSelection[] = [];
  for (const item of value) {
    if (item && typeof item === 'object' && DESIRES.some(entry => entry.name === item.name)) {
      result.push({ name: item.name as DesireName, context: typeof item.context === 'string' ? item.context : '' });
      if (result.length === 2) break;
    }
  }
  return result;
}

export function formatDesires(value: unknown): string {
  return normalizeDesires(value).map(({name, context}) => context.trim() ? name + ' — ' + context.trim() : name).join('; ');
}
