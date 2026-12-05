// Sarna Len Books VI and X; see vault-sarnalen #318.
// Brackets encode traditional alignment shorthand, not Resonance.
/** @param {string[]} domains @param {{name: string, resonance: string}[]} catalog */
export function getDomainResonance(domains, catalog) {
  const scores = { Harmonic: 0, Dissonant: 0, Unbound: 0 };
  for (const entry of domains) {
    const match = /^(?:\[([A-Za-z]+)-(\d+)\]|([A-Za-z]+)-(\d+))$/.exec(entry);
    const domain = match && catalog.find((item) => item.name === (match[1] || match[3]));
    if (!domain || !match || !Object.hasOwn(scores, domain.resonance)) {
      throw new Error(`Unknown or invalid Domain: ${entry}`);
    }
    scores[domain.resonance] += Number(match[2] || match[4]);
  }
  const max = Math.max(...Object.values(scores));
  const leaders = Object.keys(scores).filter((key) => scores[key] === max);
  return { scores, predominant: leaders.length === 1 ? leaders[0] : 'Mixed' };
}
