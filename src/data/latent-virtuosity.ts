// Author-side package calibration only. Never use this value in character Skillpoint accounting.
export const latentVirtuosityThresholds: Readonly<Record<string, number>> = {
  'v-aligned': 8,
  'v-analytics': 4,
  'v-celerity': 8,
  'v-connectivity': 4,
  'v-cypherkey': 4,
  'v-distortion': 4,
  'v-magic': 0,
  'v-pin-point': 2,
  'v-predict': 8,
  'v-psionics': 6,
  'v-reflexion': 4,
  'v-whirling death': 2,
};

export function latentVirtuosityThreshold(trait: string): number | null {
  const base = trait.split(' > ')[0].replace(/\s+X$/i, '').trim().toLowerCase();
  return latentVirtuosityThresholds[base] ?? null;
}

export type PackageGrantState = 'Active' | 'Locked';

// ordinaryValue is the already calibrated value, including the Stars adjustment.
// Default to Active; the classification does not identify the grant's actual state.
export function latentPackageValue(
  ordinaryValue: number,
  trait: string,
  state: PackageGrantState = 'Active',
): number {
  const threshold = latentVirtuosityThreshold(trait);
  if (state !== 'Locked' || threshold === null) return ordinaryValue;
  return ordinaryValue * Math.max(20, 80 - 5 * threshold) / 100;
}
