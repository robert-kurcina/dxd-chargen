/** Post-creation records only. A Level 0 Skill is not a starting grant or purchase. */
export type ZeroRatedSkillRecord = {
  catalogId: string;
  level: 0;
  /** A required Type or area of application, not a specialization rank. */
  scope?: string;
  baseSkillpointsSpent: number;
  monthsTrained: number;
  sessionId: string;
  sessionType: 'Storytelling' | 'Downtime';
  narrative: string;
};

export type ZeroRatedSkillLedger = {
  characterKind: 'Pivoton' | 'Major NPC';
  entries: ZeroRatedSkillRecord[];
};

const nonblank = (value: unknown): value is string => typeof value === 'string' && Boolean(value.trim());

export function isZeroRatedSkillRecord(value: unknown): value is ZeroRatedSkillRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const entry = value as Partial<ZeroRatedSkillRecord>;
  return entry.level === 0 && nonblank(entry.catalogId)
    && (entry.scope === undefined || nonblank(entry.scope))
    && Number.isSafeInteger(entry.baseSkillpointsSpent) && entry.baseSkillpointsSpent! >= 0
    && typeof entry.monthsTrained === 'number' && Number.isFinite(entry.monthsTrained) && entry.monthsTrained >= 0
    && nonblank(entry.sessionId) && (entry.sessionType === 'Storytelling' || entry.sessionType === 'Downtime')
    && nonblank(entry.narrative)
    && Object.keys(value).every(key => ['catalogId', 'level', 'scope', 'baseSkillpointsSpent', 'monthsTrained', 'sessionId', 'sessionType', 'narrative'].includes(key));
}

/** Retain valid records verbatim; reject malformed input rather than invent training history. */
export function readZeroRatedSkills(value: unknown): ZeroRatedSkillLedger | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid Zero-rated Skills record.');
  const ledger = value as Partial<ZeroRatedSkillLedger>;
  if ((ledger.characterKind !== 'Pivoton' && ledger.characterKind !== 'Major NPC')
      || !Array.isArray(ledger.entries) || !ledger.entries.every(isZeroRatedSkillRecord)
      || !Object.keys(value).every(key => key === 'characterKind' || key === 'entries')) {
    throw new Error('Zero-rated Skills require an eligible character and explicit in-play training records.');
  }
  return { characterKind: ledger.characterKind, entries: ledger.entries };
}

/** The legacy positive-level buckets cannot represent training acquired during play. */
export function assertPositiveCreationSelections(selections: unknown): void {
  if (!Array.isArray(selections)) return;
  for (const entry of selections) {
    if (entry && typeof entry === 'object' && (entry.level === 0 || (typeof entry.name === 'string' && entry.name.trim().startsWith('!')))) {
      throw new Error('Zero-rated Skills cannot be assigned in Character Creation or imported as ordinary capabilities. Use the post-creation zeroRatedSkills record.');
    }
  }
}
