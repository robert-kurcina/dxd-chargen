import { createEmptyCharacterDraft, migrateCharacterDraft, type CharacterDraft } from '@/lib/character-draft';

export const LEGACY_DRAFT_STORAGE_KEY = 'dxd-character-draft-v1';
export const CHARACTER_LIBRARY_STORAGE_KEY = 'dxd-character-library-v1';
export const PENDING_FILE_LOAD_STORAGE_KEY = 'dxd-character-pending-file-load-v1';

export const CHARACTER_STORAGE_OWNER_KEY = 'dxd-character-storage-owner-v1';
const CHARACTER_HISTORY_STORAGE_PREFIX = 'dxd-character-history-v1:';

export function isCharacterStorageOwner(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 256 && !/[\u0000-\u0020\u007f]/.test(value);
}

export function characterLibraryStorageKey(ownerId: string | null): string {
  return isCharacterStorageOwner(ownerId) ? `${CHARACTER_LIBRARY_STORAGE_KEY}:account:${encodeURIComponent(ownerId)}` : CHARACTER_LIBRARY_STORAGE_KEY;
}

export function legacyDraftStorageKey(ownerId: string | null): string {
  return isCharacterStorageOwner(ownerId) ? `${LEGACY_DRAFT_STORAGE_KEY}:account:${encodeURIComponent(ownerId)}` : LEGACY_DRAFT_STORAGE_KEY;
}

export function characterHistoryStoragePrefix(ownerId: string | null): string {
  return isCharacterStorageOwner(ownerId) ? `${CHARACTER_HISTORY_STORAGE_PREFIX}account:${encodeURIComponent(ownerId)}:` : CHARACTER_HISTORY_STORAGE_PREFIX;
}

export function readCharacterStorageOwner(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const owner = window.localStorage.getItem(CHARACTER_STORAGE_OWNER_KEY);
    return isCharacterStorageOwner(owner) ? owner : null;
  } catch { return null; }
}

export function rememberCharacterStorageOwner(ownerId: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (isCharacterStorageOwner(ownerId)) window.localStorage.setItem(CHARACTER_STORAGE_OWNER_KEY, ownerId);
    else window.localStorage.removeItem(CHARACTER_STORAGE_OWNER_KEY);
  } catch { /* Cache scoping remains in memory when browser storage is unavailable. */ }
}

export function attributeBaseline(draft: CharacterDraft) {
  const values = Object.fromEntries(draft.intrinsics.attributes.map(attribute => [
    attribute.name, attribute.adjustments.reduce((value, adjustment) => value + adjustment.amount, attribute.base),
  ]));
  return { ageGroup: draft.background.ageGroup, values };
}

export type CharacterLibraryEntry = {
  attributeBaseline?: ReturnType<typeof attributeBaseline>;
  fileId?: string;
  /** Account campaign selected for a new account-backed character; active campaigns remain unassigned pending review. */
  accountTargetCampaignId?: string;
  accountTargetCampaignName?: string;
  /** Account visibility choice retained when a conflicted server draft becomes a local copy. */
  accountCopyPrivate?: boolean;
  serverRecord?: { id: string; version: number; isPrivate: boolean; mode: 'server' | 'copy' };
  id: string;
  createdAt: string;
  updatedAt: string;
  draft: CharacterDraft;
};

export type CharacterLibraryState = {
  /** Owner-scoped display preferences, independent of server character data. */
  archivedEntries?: string[];
  schemaVersion: 1;
  activeId: string;
  entries: CharacterLibraryEntry[];
};

export type CharacterExportEnvelope = {
  format: 'dxd-chargen-character';
  version: 1;
  exportedAt: string;
  character: CharacterLibraryEntry;
};

function now() { return new Date().toISOString(); }

export function makeCharacterId() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `character-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createLibraryEntry(draft: CharacterDraft = createEmptyCharacterDraft(), id = makeCharacterId()): CharacterLibraryEntry {
  const timestamp = now();
  return { id, createdAt: timestamp, updatedAt: timestamp, draft: { ...draft, updatedAt: timestamp } };
}

export function createCharacterLibrary(draft: CharacterDraft = createEmptyCharacterDraft()): CharacterLibraryState {
  const entry = createLibraryEntry(draft);
  return { schemaVersion: 1, activeId: entry.id, entries: [entry] };
}

export function migrateCharacterLibrary(value: unknown, fallbackDraft?: unknown): CharacterLibraryState {
  if (value && typeof value === 'object') {
    const candidate = value as Partial<CharacterLibraryState>;
    if (candidate.schemaVersion === 1 && Array.isArray(candidate.entries)) {
      const entries = candidate.entries.map((entry) => ({
        attributeBaseline: typeof entry?.attributeBaseline?.ageGroup === 'string' && entry.attributeBaseline.values
          ? entry.attributeBaseline : undefined,
        fileId: typeof entry?.fileId === 'string' ? entry.fileId : undefined,
        accountTargetCampaignId: typeof entry?.accountTargetCampaignId === 'string' && /^[0-9a-f-]{36}$/i.test(entry.accountTargetCampaignId) ? entry.accountTargetCampaignId : undefined,
        accountTargetCampaignName: typeof entry?.accountTargetCampaignName === 'string' ? entry.accountTargetCampaignName.slice(0, 100) : undefined,
        accountCopyPrivate: typeof entry?.accountCopyPrivate === 'boolean' ? entry.accountCopyPrivate : undefined,
        serverRecord: entry?.serverRecord && typeof entry.serverRecord.id === 'string' && /^[0-9a-f-]{36}$/i.test(entry.serverRecord.id) && Number.isSafeInteger(entry.serverRecord.version) && entry.serverRecord.version > 0 && typeof entry.serverRecord.isPrivate === 'boolean' && (entry.serverRecord.mode === 'server' || entry.serverRecord.mode === 'copy') ? { id: entry.serverRecord.id, version: entry.serverRecord.version, isPrivate: entry.serverRecord.isPrivate, mode: entry.serverRecord.mode } : undefined,
        id: typeof entry?.id === 'string' && entry.id ? entry.id : makeCharacterId(),
        createdAt: typeof entry?.createdAt === 'string' ? entry.createdAt : now(),
        updatedAt: typeof entry?.updatedAt === 'string' ? entry.updatedAt : now(),
        draft: migrateCharacterDraft(entry?.draft),
      }));
      if (entries.length) {
        const activeId = entries.some((entry) => entry.id === candidate.activeId) ? String(candidate.activeId) : entries[0].id;
        const archivedEntries = Array.isArray(candidate.archivedEntries)
          ? candidate.archivedEntries.filter(id => typeof id === 'string') : [];
        return { schemaVersion: 1, activeId, entries, ...(archivedEntries.length ? { archivedEntries } : {}) };
      }
    }
  }
  return createCharacterLibrary(migrateCharacterDraft(fallbackDraft));
}

/** Preserve a stale account edit as an independent browser draft after an optimistic-write conflict. */
export function detachAccountConflict(entry: CharacterLibraryEntry, accountCopyPrivate: boolean): CharacterLibraryEntry {
  const draft = { ...entry.draft, characterId: null };
  return { ...createLibraryEntry(draft), accountCopyPrivate };
}

export function preserveAccountConflict(library: CharacterLibraryState, entryId: string, accountCopyPrivate: boolean): CharacterLibraryState | null {
  const conflicted = library.entries.find(entry => entry.id === entryId);
  if (!conflicted) return null;
  const detached = detachAccountConflict(conflicted, accountCopyPrivate);
  return {
    ...library,
    activeId: library.activeId === entryId ? detached.id : library.activeId,
    entries: library.entries.map(entry => entry.id === entryId ? detached : entry),
  };
}

export function browserPersistedLibrary(library: CharacterLibraryState): CharacterLibraryState {
  const entries = library.entries.filter(entry => entry.serverRecord?.mode !== 'server');
  if (!entries.length) return { ...library, ...createCharacterLibrary() };
  const activeId = entries.some(entry => entry.id === library.activeId) ? library.activeId : entries[0].id;
  return { ...library, activeId, entries };
}

export function activeLibraryEntry(library: CharacterLibraryState) {
  return library.entries.find((entry) => entry.id === library.activeId) ?? library.entries[0];
}

export function updateActiveDraft(
  library: CharacterLibraryState,
  update: CharacterDraft | ((draft: CharacterDraft) => CharacterDraft),
): CharacterLibraryState {
  const timestamp = now();
  return {
    ...library,
    entries: library.entries.map((entry) => {
      if (entry.id !== library.activeId) return entry;
      const next = typeof update === 'function' ? update(entry.draft) : update;
      const ageChanged = entry.draft.background.ageGroup && entry.draft.background.ageGroup !== next.background.ageGroup;
      const baseline = entry.attributeBaseline ?? (entry.fileId || entry.serverRecord || ageChanged ? attributeBaseline(entry.draft) : undefined);
      return { ...entry, attributeBaseline: baseline, updatedAt: timestamp, draft: { ...next, updatedAt: timestamp } };
    }),
  };
}

export function duplicateCharacter(library: CharacterLibraryState, id = library.activeId): CharacterLibraryState {
  const source = library.entries.find((entry) => entry.id === id);
  if (!source) return library;
  const draft = {
    ...source.draft,
    utilities: {
      ...source.draft.utilities,
      name: source.draft.utilities.name ? `${source.draft.utilities.name} Copy` : 'Character Copy',
    },
  };
  const entry = createLibraryEntry(draft);
  return { ...library, activeId: entry.id, entries: [...library.entries, entry] };
}

export function newCharacter(library: CharacterLibraryState): CharacterLibraryState {
  const entry = createLibraryEntry();
  return { ...library, activeId: entry.id, entries: [...library.entries, entry] };
}

export function deleteCharacter(library: CharacterLibraryState, id: string): CharacterLibraryState {
  if (library.entries.length <= 1) return createCharacterLibrary();
  const index = library.entries.findIndex((entry) => entry.id === id);
  if (index < 0) return library;
  const entries = library.entries.filter((entry) => entry.id !== id);
  const activeId = library.activeId === id
    ? entries[Math.min(index, entries.length - 1)].id
    : library.activeId;
  return { ...library, activeId, entries };
}

export function importCharacter(value: unknown): CharacterLibraryEntry {
  if (!value || typeof value !== 'object') throw new Error('Choose a character backup JSON file.');
  const envelope = value as Partial<CharacterExportEnvelope>;
  if ('format' in value && (envelope.format !== 'dxd-chargen-character' || envelope.version !== 1)) throw new Error('This backup format or version is not supported.');
  const source = envelope.format === 'dxd-chargen-character'
    ? envelope.character?.draft
    : 'draft' in value ? (value as { draft?: unknown }).draft : value;
  if (!source || typeof source !== 'object') throw new Error('The backup has no character draft.');
  const candidate = source as Partial<CharacterDraft>;
  if (!Number.isInteger(candidate.schemaVersion) || Number(candidate.schemaVersion) < 1 || Number(candidate.schemaVersion) > 11) throw new Error('Unsupported character schema. Choose a Forge backup, not a printable-sheet download.');
  for (const section of ['background', 'intrinsics', 'proficiencies', 'properties', 'utilities'] as const) {
    if (!candidate[section] || typeof candidate[section] !== 'object' || Array.isArray(candidate[section])) throw new Error('The character backup is incomplete.');
  }
  const draft = migrateCharacterDraft(structuredClone(source));
  // Imports are detached copies; a later Save must not discover/overwrite the source file.
  return createLibraryEntry({ ...draft, characterId: null });
}

export function addImportedCharacter(library: CharacterLibraryState, value: unknown): CharacterLibraryState {
  const entry = importCharacter(value);
  return { ...library, activeId: entry.id, entries: [...library.entries, entry] };
}

export function exportCharacter(entry: CharacterLibraryEntry): CharacterExportEnvelope {
  const { attributeBaseline: _attributeBaseline, serverRecord: _serverRecord, accountTargetCampaignId: _accountTargetCampaignId, accountTargetCampaignName: _accountTargetCampaignName, accountCopyPrivate: _accountCopyPrivate, ...detachedEntry } = entry;
  return { format: 'dxd-chargen-character', version: 1, exportedAt: now(), character: detachedEntry };
}
