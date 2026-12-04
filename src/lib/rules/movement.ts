/**
 * Book III Movement Abilities. Input DMs and offsets are already resolved
 * by the caller; Sprint is a situational increase, not a direct MOV adjustment.
 */
export function calculateGaits(
  stature: number,
  adjMov: number,
  directMovAdjustment = 0,
  somaformMove = 0,
  recordedMov?: number | null,
) {
  const baseWalk = Math.trunc(stature / 20 + 5);
  const baseJog = baseWalk + 3;
  const runBase = Math.max(baseJog + 1, Math.trunc(baseJog + 3 + adjMov / 2)) + somaformMove;
  const run = recordedMov ?? (runBase + directMovAdjustment);
  const jog = Math.min(baseJog + somaformMove, run - 1);
  const walk = Math.min(baseWalk + somaformMove, jog - 1);
  return { walk, jog, run, runBase, mov: run };
}
