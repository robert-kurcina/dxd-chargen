export type Resonance = 'Harmonic' | 'Dissonant' | 'Unbound';
export function getDomainResonance(domains: string[], catalog: { name: string; resonance: string }[]): {
  scores: Record<Resonance, number>;
  predominant: Resonance | 'Mixed';
};
