'use client';
import { ViewScope } from '@/hooks/use-session-view';

import { createContext, useContext, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import SuspenseSpinner from '@/components/suspense-spinner';
import sarnaLenData from '@/data';
import { useRouter, usePathname } from 'next/navigation';
import type { StaticData } from '@/data';
import { createEmptyCharacterDraft, migrateCharacterDraft, type CharacterDraft } from '@/lib/character-draft';
import { attributeBaseline, createLibraryEntry, importCharacter, exportCharacter, activeLibraryEntry, browserPersistedLibrary, preserveAccountConflict, CHARACTER_LIBRARY_STORAGE_KEY, LEGACY_DRAFT_STORAGE_KEY, characterLibraryStorageKey, legacyDraftStorageKey, characterHistoryStoragePrefix, CHARACTER_STORAGE_OWNER_KEY, isCharacterStorageOwner, readCharacterStorageOwner, rememberCharacterStorageOwner, migrateCharacterLibrary, PENDING_FILE_LOAD_STORAGE_KEY, updateActiveDraft, type CharacterLibraryState, type CharacterLibraryEntry } from '@/lib/character-library';
import { syncHeritageGrantedSelections } from '@/lib/rules/background';
import { syncIntrinsics } from '@/lib/rules/intrinsics';
import { syncProficiencies } from '@/lib/rules/proficiencies';
import { applyImportedAgeChange, syncProperties } from '@/lib/rules/properties';
import { syncUtilities } from '@/lib/rules/utilities';
import { ADMIN_SETTINGS_EVENT, readAdminSettings, sortLibraryTags } from '@/lib/admin-settings';

import { originAllowed, originChangeAllowed } from '@/lib/campaign-origins';
import { GenerationConflict, workspaceCreationContext, seedForCharacter } from '@/lib/rules/preset-generation';
import { LOCAL_CAMPAIGNS, CAMPAIGN_SELECTION_KEY, localCampaign } from '@/lib/local-campaigns';
import { emptyHistory, recordEdit, travel, packHistory, unpackHistory, type History, type Json } from '@/lib/draft-history';

const historyKey = (id: string, ownerId: string | null) => `${characterHistoryStoragePrefix(ownerId)}${id}`;
const snapshot = (draft: CharacterDraft): Json => JSON.parse(JSON.stringify({ ...draft, updatedAt: null, characterId: null }));

function normalizeDraft(draft: CharacterDraft, data: StaticData) { return syncUtilities(syncProperties(syncProficiencies(syncIntrinsics(syncHeritageGrantedSelections(draft, data), data), data), data), data); }
const comparableDraft = (draft: CharacterDraft) => JSON.stringify({ ...draft, updatedAt: '' });
const INITIAL_TIMESTAMP = '1970-01-01T00:00:00.000Z';
function initialLibraryState(): CharacterLibraryState { return { schemaVersion: 1, activeId: 'initial', entries: [{ id: 'initial', createdAt: INITIAL_TIMESTAMP, updatedAt: INITIAL_TIMESTAMP, draft: createEmptyCharacterDraft() }] }; }

type WorkspaceContextValue = {
  attributeBaseline: CharacterLibraryEntry['attributeBaseline'];
  selectedCampaign: typeof LOCAL_CAMPAIGNS[number];
  selectCampaign: (id: string) => void;
  createInCampaign: (origin?: CharacterDraft['background']) => void;
  createAccountCampaignDraft: (campaign: { id: string; name: string; lifecycle: 'preparing' | 'active' | 'archived'; isDefault?: boolean; canConfigure?: boolean }) => void;
  archivedEntries: string[];
  setEntryArchived: (key: string, archived: boolean) => void;
  localEntries: CharacterLibraryState['entries'];
  guestEntries: CharacterLibraryEntry[];
  accountStorageOwner: string | null;
  storageScopeNotice: string;
  importGuestDraft: (id: string) => void;
  openLocalDraft: (id: string) => void;
  downloadBackup: () => void;
  restoreBackup: (text: string) => void;
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  rememberHistory: boolean;
  setRememberHistory: (value: boolean) => void;
  historyNotice: string;
  storageWarning: string;
  data: StaticData;
  draft: CharacterDraft;
  setDraft: Dispatch<SetStateAction<CharacterDraft>>;
  adminMode: boolean;
  exitAdmin: () => void;
  activeFileId: string | null;
  dirty: boolean;
  message: string;
  setMessage: (value: string) => void;
  availableTags: string[];
  libraryRefresh: number;
  saving: boolean;
  reverting: boolean;
  save: () => Promise<boolean>;
  saveAs: (name: string) => Promise<boolean>;
  revert: () => Promise<void>;
  reset: () => void;
  loadDraft: (idName: string, value: CharacterDraft) => void;
  loadAccountDraft: (id: string, value: CharacterDraft, version: number, isPrivate: boolean, restoreFromVersion?: number) => void;
  saveAccount: () => Promise<boolean>;
  isAccountCharacter: boolean;
  accountServerOnly: boolean;
  hasAccountRecord: boolean;
  accountDirty: boolean;
  accountPrivate: boolean;
  setAccountPrivate: (value: boolean) => void;
  online: boolean;
};

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function ForgeWorkspace({ children }: { children: React.ReactNode }) {
  return <WorkspaceProvider data={sarnaLenData}>{children}</WorkspaceProvider>;
}

export function WorkspaceProvider({ data, children }: { data: StaticData; children: React.ReactNode }) {
  const router = useRouter();
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>(LOCAL_CAMPAIGNS[1].id);
  const selectedCampaign = localCampaign(selectedCampaignId);
  const selectCampaign = (id: string) => {
    const campaign = localCampaign(id);
    setSelectedCampaignId(campaign.id);
    try { window.localStorage.setItem(CAMPAIGN_SELECTION_KEY, campaign.id); }
    catch { setStorageWarning('Campaign selection could not be remembered in this browser.'); }
  };
  const [library, setLibraryState] = useState<CharacterLibraryState>(initialLibraryState);
  const libraryRef = useRef(library);
  const setLibrary = (next: CharacterLibraryState) => { libraryRef.current = next; setLibraryState(next); };
  const [history, setHistoryState] = useState<History>(emptyHistory);
  const historyRef = useRef(history);
  const setHistory = (next: History) => { historyRef.current = next; setHistoryState(next); };
  const [rememberHistory, setRememberHistoryState] = useState(true);
  const [historyNotice, setHistoryNotice] = useState('');
  const [storageWarning, setStorageWarning] = useState('');
  const storageReadable = useRef(true);
  const storageOwnerRef = useRef<string | null>(null);
  const [accountStorageOwner, setAccountStorageOwner] = useState<string | null>(null);
  const [guestEntries, setGuestEntries] = useState<CharacterLibraryEntry[]>([]);
  const [storageScopeNotice, setStorageScopeNotice] = useState('');
  const savingRef = useRef(false);
  const restoreHistory = (next: CharacterLibraryState) => {
    const entry = activeLibraryEntry(next);
    try { setHistory(entry && window.localStorage.getItem('dxd-remember-history') !== 'false' ? unpackHistory(window.localStorage.getItem(historyKey(entry.id, storageOwnerRef.current)), entry.id, snapshot(entry.draft)) : emptyHistory()); }
    catch { setHistory(emptyHistory()); setStorageWarning('Browser storage is unavailable. Changes remain only in memory.'); }
  };
  const setRememberHistory = (enabled: boolean) => {
    setRememberHistoryState(enabled);
    try {
      window.localStorage.setItem('dxd-remember-history', String(enabled));
      if (!enabled) { const prefix = characterHistoryStoragePrefix(storageOwnerRef.current); for (const key of Object.keys(window.localStorage)) if (key.startsWith(prefix)) window.localStorage.removeItem(key); }
    } catch { setStorageWarning('Could not save the history preference. Changes remain only in memory.'); }
  };
  const [hydrated, setHydrated] = useState(false);
  // Local file editing context only. This grants no platform privileges.
  const [adminEntry, setAdminEntry] = useState<string | null>(null);
  const [activeFileId, setActiveFileId] = useState<string | null>(null);
  const [accountPrivateChoice, setAccountPrivateChoice] = useState(false);
  const [savedAccountPrivate, setSavedAccountPrivate] = useState(false);
  const accountRequestRef = useRef<{ signature: string; key: string } | null>(null);
  const [savedSnapshot, setSavedSnapshot] = useState('');
  const [savedAccountSnapshot, setSavedAccountSnapshot] = useState('');
  const [libraryRefresh, setLibraryRefresh] = useState(0);
  const [message, setMessage] = useState('');
  const [availableTags, setAvailableTags] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [online, setOnline] = useState(true);
  const [reverting, setReverting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const initializeWorkspace = async () => {
      let ownerId: string | null = null;
      let sessionVerified = false;
      let rememberedOwner: string | null = null;
      try {
        rememberedOwner = readCharacterStorageOwner();
        const response = await fetch('/api/auth/get-session', { cache: 'no-store', credentials: 'same-origin' });
        if (response.ok) {
          sessionVerified = true;
          const session = await response.json() as { user?: { id?: unknown } | null } | null;
          if (isCharacterStorageOwner(session?.user?.id)) ownerId = session.user.id;
        } else if (!navigator.onLine) ownerId = rememberedOwner;
      } catch {
        if (!navigator.onLine) ownerId = rememberedOwner;
      }
      if (cancelled) return;
      if (sessionVerified) rememberCharacterStorageOwner(ownerId);
      else if (rememberedOwner && !ownerId) setStorageScopeNotice('Account storage identity could not be verified. Showing guest drafts only; reconnect and reload to access this account’s browser copies.');
      storageOwnerRef.current = ownerId;
      setAccountStorageOwner(ownerId);

      const currentLibraryKey = characterLibraryStorageKey(ownerId);
      const currentDraftKey = legacyDraftStorageKey(ownerId);
      let savedLibrary: unknown = null; let legacyDraft: unknown = null;
      try {
        const rawLibrary = window.localStorage.getItem(currentLibraryKey);
        if (rawLibrary) savedLibrary = JSON.parse(rawLibrary);
        const rawLegacy = window.localStorage.getItem(currentDraftKey);
        if (rawLegacy) legacyDraft = JSON.parse(rawLegacy);
      } catch {
        storageReadable.current = false;
        setStorageWarning('Stored drafts could not be read. Automatic browser saving is paused to preserve them; save to a file and reload when storage is available.');
      }
      const migrated = savedLibrary || legacyDraft ? migrateCharacterLibrary(savedLibrary, legacyDraft) : initialLibraryState();
      const safeEntries = migrated.entries.filter(entry => entry.serverRecord?.mode !== 'server');
      const nextLibrary = safeEntries.length
        ? { ...migrated, activeId: safeEntries.some(entry => entry.id === migrated.activeId) ? migrated.activeId : safeEntries[0].id, entries: safeEntries.map(entry => ({ ...entry, draft: normalizeDraft(entry.draft, data) })) }
        : initialLibraryState();

      let nextGuestEntries: CharacterLibraryEntry[] = [];
      if (ownerId) {
        try {
          const rawGuestLibrary = window.localStorage.getItem(CHARACTER_LIBRARY_STORAGE_KEY);
          const rawGuestDraft = window.localStorage.getItem(LEGACY_DRAFT_STORAGE_KEY);
          if (rawGuestLibrary || rawGuestDraft) {
            const guestLibrary = migrateCharacterLibrary(rawGuestLibrary ? JSON.parse(rawGuestLibrary) : null, rawGuestDraft ? JSON.parse(rawGuestDraft) : null);
            nextGuestEntries = guestLibrary.entries.filter(entry => !entry.serverRecord && !entry.accountTargetCampaignId && entry.accountCopyPrivate === undefined).map(entry => ({ ...entry, draft: normalizeDraft(entry.draft, data) }));
          }
        } catch { setStorageScopeNotice('Guest drafts on this device could not be read; account-scoped drafts remain available.'); }
      }
      setGuestEntries(nextGuestEntries);

      try {
        let adminLoad: string | null = null;
        try { adminLoad = window.sessionStorage.getItem(PENDING_FILE_LOAD_STORAGE_KEY); } catch { /* Local drafts still work. */ }
        const pendingRaw = adminLoad ?? window.localStorage.getItem(PENDING_FILE_LOAD_STORAGE_KEY);
        const pending = pendingRaw ? JSON.parse(pendingRaw) as { idName?: unknown; draft?: unknown; versionId?: string } : null;
        if (pending && typeof pending.idName === 'string' && pending.draft) {
          const loaded = normalizeDraft(migrateCharacterDraft(pending.draft), data);
          const id = loaded.characterId ? `file:${loaded.characterId}` : `file:${pending.idName}`;
          const entry = { ...createLibraryEntry(loaded, id), fileId: pending.idName };
          const merged = { ...nextLibrary, activeId: id, entries: [...nextLibrary.entries.filter(item => item.id !== id), entry] };
          setLibrary(merged);
          setActiveFileId(pending.idName);
          setSavedSnapshot(pending.versionId && pending.versionId !== 'current' ? '' : comparableDraft(loaded));
          if (adminLoad) setAdminEntry(id);
          setMessage(`Loaded ${pending.idName}`);
          (adminLoad ? window.sessionStorage : window.localStorage).removeItem(PENDING_FILE_LOAD_STORAGE_KEY);
        } else {
          setLibrary(nextLibrary);
          try {
            if (sessionStorage.getItem('dxd-admin-entry') === nextLibrary.activeId) setAdminEntry(nextLibrary.activeId);
          } catch { /* Tab storage is optional. */ }
        }
      } catch {
        setLibrary(nextLibrary);
        setMessage('The pending character could not be loaded. Existing local drafts were preserved.');
      }
      const restoredEntry = activeLibraryEntry(libraryRef.current);
      if (restoredEntry?.fileId) setActiveFileId(restoredEntry.fileId);
      if (restoredEntry?.serverRecord) { setAccountPrivateChoice(restoredEntry.serverRecord.isPrivate); setSavedAccountPrivate(restoredEntry.serverRecord.isPrivate); setSavedAccountSnapshot(comparableDraft(restoredEntry.draft)); }
      try {
        const selected = window.localStorage.getItem(CAMPAIGN_SELECTION_KEY);
        if (selected) setSelectedCampaignId(localCampaign(selected).id);
        else if (!savedLibrary && !legacyDraft && !restoredEntry?.fileId && window.location.pathname === '/') router.replace(ownerId && nextGuestEntries.length ? '/library' : '/campaigns');
      } catch {}
      restoreHistory(libraryRef.current);
      try { setRememberHistoryState(window.localStorage.getItem('dxd-remember-history') !== 'false'); } catch {}
      setHydrated(true);
    };
    void initializeWorkspace();
    const reloadWhenOwnerChanges = (event: StorageEvent) => {
      if (event.key === CHARACTER_STORAGE_OWNER_KEY && event.newValue !== storageOwnerRef.current) window.location.reload();
    };
    window.addEventListener('storage', reloadWhenOwnerChanges);
    return () => { cancelled = true; window.removeEventListener('storage', reloadWhenOwnerChanges); };
  }, [data]);
  useEffect(() => {
    if (!hydrated || !storageReadable.current) return;
    try {
      const browserLibrary = browserPersistedLibrary(library);
      window.localStorage.setItem(characterLibraryStorageKey(storageOwnerRef.current), JSON.stringify(browserLibrary));
      const active = activeLibraryEntry(browserLibrary);
      if (active) window.localStorage.setItem(legacyDraftStorageKey(storageOwnerRef.current), JSON.stringify(active.draft));
      setStorageWarning('');
    } catch { setStorageWarning('Browser storage could not save this draft. Changes remain only in memory; save to a file before closing.'); }
  }, [library, hydrated]);
  useEffect(() => {
    if (!hydrated || !storageReadable.current) return;
    const entry = activeLibraryEntry(library); if (!entry) return;
    try {
      if (entry.serverRecord?.mode === 'server') { window.localStorage.removeItem(historyKey(entry.id, storageOwnerRef.current)); setHistoryNotice('Account character undo history stays only in this session.'); return; }
      if (!rememberHistory) { window.localStorage.removeItem(historyKey(entry.id, storageOwnerRef.current)); setHistoryNotice('Undo history lasts only for this session.'); return; }
      const packed = packHistory(entry.id, snapshot(entry.draft), history);
      window.localStorage.setItem(historyKey(entry.id, storageOwnerRef.current), packed.text);
      setHistoryNotice(packed.truncated ? 'Older or large edits are undoable only in this session; saved history is limited to less than 10 KB.' : '');
    } catch { setHistoryNotice('Undo history could not be saved and is available only in this session.'); }
  }, [library, history, hydrated, rememberHistory]);
  useEffect(() => {
    const updateOnline = () => setOnline(navigator.onLine);
    updateOnline(); window.addEventListener('online', updateOnline); window.addEventListener('offline', updateOnline);
    return () => { window.removeEventListener('online', updateOnline); window.removeEventListener('offline', updateOnline); };
  }, []);
  useEffect(() => {
    const syncTags = () => setAvailableTags(sortLibraryTags(readAdminSettings().libraryTags));
    syncTags(); window.addEventListener(ADMIN_SETTINGS_EVENT, syncTags as EventListener);
    return () => window.removeEventListener(ADMIN_SETTINGS_EVENT, syncTags as EventListener);
  }, []);

  const draft = activeLibraryEntry(library)?.draft ?? createEmptyCharacterDraft();
  const serialized = comparableDraft(draft);
  const adminMode = !!activeFileId && !!adminEntry && adminEntry === library.activeId;
  useEffect(() => {
    if (!hydrated) return;
    if (!adminMode) setAdminEntry(null);
    try {
      if (adminMode) sessionStorage.setItem('dxd-admin-entry', library.activeId);
      else sessionStorage.removeItem('dxd-admin-entry');
    } catch { /* The current editor remains usable without reload persistence. */ }
  }, [hydrated, adminMode, library.activeId]);
  const activeEntry = activeLibraryEntry(library);
  const isAccountCharacter = Boolean(activeEntry?.serverRecord || activeEntry?.accountTargetCampaignId);
  const accountServerOnly = activeEntry?.serverRecord?.mode === 'server';
  const hasAccountRecord = Boolean(activeEntry?.serverRecord);
  const accountPrivate = accountPrivateChoice;
  const accountDirty = Boolean(activeEntry?.serverRecord && (serialized !== savedAccountSnapshot || accountPrivateChoice !== savedAccountPrivate));
  const dirty = activeFileId ? serialized !== savedSnapshot : activeEntry?.serverRecord ? accountDirty : activeEntry?.accountTargetCampaignId ? true : serialized !== comparableDraft(normalizeDraft(createEmptyCharacterDraft(), data));
  const setAccountPrivate = (value: boolean) => setAccountPrivateChoice(value);
  const inAdmin = usePathname() === '/admin/characters';
  useEffect(() => { if (inAdmin || !dirty) return; const warn = (event: BeforeUnloadEvent) => event.preventDefault(); window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn); }, [dirty, inAdmin]);

  const setDraft: Dispatch<SetStateAction<CharacterDraft>> = (action) => {
    const current = libraryRef.current;
    const before = activeLibraryEntry(current)?.draft; if (!before) return;
    try {
      // Evaluate the updater once, outside React's replayable updater callbacks.
      const candidate = typeof action === 'function' ? action(structuredClone({ ...before, creation: before.creation ?? { ...workspaceCreationContext(before), seed: seedForCharacter(current.activeId, readAdminSettings().randomSeed) } })) : action;
      const after = normalizeDraft(applyImportedAgeChange(before, candidate, data), data);
      if (!originChangeAllowed(localCampaign(after.campaignId).originPolicy, after.campaignId === before.campaignId ? before.background.settlementId : null, after.background.settlementId)) throw new GenerationConflict('This settlement is disallowed as a new starting origin. Its details remain available in Explore origins.');
      // Seeding metadata alone must not turn a no-op editor action into an edit.
      if (!before.creation && after.creation?.locks.length === workspaceCreationContext(before).locks.length && JSON.stringify(snapshot({ ...after, creation: undefined })) === JSON.stringify(snapshot(before))) return;
      const nextHistory = recordEdit(historyRef.current, snapshot(before), snapshot(after));
      if (nextHistory === historyRef.current) return;
      setHistory(nextHistory);
      setLibrary(updateActiveDraft(current, after));
    } catch (error) { setMessage(error instanceof GenerationConflict ? error.message : 'The edit could not be applied. Your previous draft is unchanged.'); }
  };
  const navigateHistory = (direction: 'undo' | 'redo') => {
    const current = libraryRef.current;
    const before = activeLibraryEntry(current)?.draft; if (!before) return;
    try {
      const result = travel(snapshot(before), historyRef.current, direction);
      const candidate = { ...(result.value as unknown as CharacterDraft), characterId: before.characterId, updatedAt: before.updatedAt };
      const normalized = normalizeDraft(candidate, data);
      if (JSON.stringify(snapshot(normalized)) !== JSON.stringify(result.value)) throw new Error('Rules changed');
      setHistory(result.history); setLibrary(updateActiveDraft(current, normalized));
      setMessage(direction === 'undo' ? 'Edit undone.' : 'Edit restored.');
    } catch { setHistory(emptyHistory()); setMessage('History no longer matches the current rules. The character was preserved.'); }
  };
  const undo = () => navigateHistory('undo');
  const redo = () => navigateHistory('redo');
  const loadDraft = (idName: string, value: CharacterDraft) => {
    const loaded = normalizeDraft(migrateCharacterDraft(value), data);
    const current = libraryRef.current;
    const id = loaded.characterId ? `file:${loaded.characterId}` : `file:${idName}`;
    const entry = { ...createLibraryEntry(loaded, id), fileId: idName };
    const next = { ...current, activeId: id, entries: [...current.entries.filter(item => item.id !== id), entry] };
    setLibrary(next); restoreHistory(next);
    setAdminEntry(null);
    setActiveFileId(idName); setAccountPrivateChoice(false); setSavedAccountPrivate(false); setSavedAccountSnapshot(''); setSavedSnapshot(comparableDraft(loaded)); setMessage(`Loaded ${idName}`); router.push('/');
  };
  const saveAccount = () => writeAccount();
  const writeAccount = async (copy?: CharacterDraft) => {
    if (savingRef.current) return false;
    const sourceLibrary = libraryRef.current;
    const sourceEntry = activeLibraryEntry(sourceLibrary);
    if (!sourceEntry) return false;
    const startedId = sourceEntry.id;
    const startedDraft = structuredClone(copy ?? sourceEntry.draft);
    const record = sourceEntry.serverRecord;
    const privateValue = accountPrivateChoice;
    if (!copy && record && comparableDraft(startedDraft) === savedAccountSnapshot && privateValue === savedAccountPrivate) { setMessage('No unsaved Account Library changes.'); return true; }
    const accountDraft = { ...startedDraft, campaignId: sourceEntry.accountTargetCampaignId ? startedDraft.campaignId ?? null : null };
    const signature = JSON.stringify({ copyOf: copy ? startedId : undefined, id: record?.id ?? null, version: record?.version ?? null, draft: accountDraft, private: privateValue });
    if (accountRequestRef.current?.signature !== signature) accountRequestRef.current = { signature, key: crypto.randomUUID() };
    const idempotencyKey = accountRequestRef.current.key;
    savingRef.current = true; setSaving(true);
    try {
      const response = await fetch(record ? `/api/auth/characters/${record.id}` : '/api/auth/characters', {
        method: record ? 'PUT' : 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(record
          ? { draft: accountDraft, expectedVersion: record.version, idempotencyKey, private: privateValue }
          : { draft: accountDraft, campaignId: accountDraft.campaignId, private: privateValue, idempotencyKey }),
      });
      const result = await response.json().catch(() => ({})) as { id?: string; version?: number; currentVersion?: number; error?: string };
      if (!response.ok) {
        if (!copy && response.status === 409) {
          const currentLibrary = libraryRef.current;
          const wasActive = currentLibrary.activeId === startedId;
          const preservedLibrary = preserveAccountConflict(currentLibrary, startedId, privateValue);
          if (preservedLibrary) {
            setLibrary(preservedLibrary);
            if (wasActive) {
              setHistory(emptyHistory()); setActiveFileId(null);
              setAccountPrivateChoice(privateValue); setSavedAccountPrivate(false); setSavedAccountSnapshot(''); setSavedSnapshot('');
            }
            setMessage(`Account character changed on the server (current version ${result.currentVersion ?? 'unknown'}). Your edits were preserved as a separate local draft. Reopen the current account version to review both copies.`);
            return true;
          } else setMessage(`Account character changed on the server (current version ${result.currentVersion ?? 'unknown'}). The earlier draft remains in your local Library.`);
        }
        else if (response.status === 401) setMessage('Sign in with a verified account to save to the Account Library. Your current edits remain open in this tab.');
        else if (response.status === 403) setMessage(result.error ?? 'You do not have permission to change this account character. Your current edits remain open in this tab.');
        else setMessage(result.error ?? 'Account save failed. Your current edits remain open in this tab.');
        return false;
      }
      if (!result.id || !Number.isSafeInteger(result.version)) { setMessage('The account save response was incomplete. Your edits remain open in this tab; retry the same request here without reloading.'); return false; }
      accountRequestRef.current = null;
      if (copy) {
        setLibraryRefresh(key => key + 1);
        if (libraryRef.current.activeId === startedId && comparableDraft(activeLibraryEntry(libraryRef.current)!.draft) === comparableDraft(sourceEntry.draft)) {
          loadAccountDraft(result.id, accountDraft, result.version!, privateValue);
          setMessage(`Saved ${copy.utilities.name} as Account Library version ${result.version}.`);
        } else setMessage('Copy saved to the Account Library. Your current character is unchanged.');
        return true;
      }
      const savedRecord = { id: result.id, version: result.version!, isPrivate: privateValue };
      const currentLibrary = libraryRef.current;
      const currentEntry = currentLibrary.entries.find(entry => entry.id === startedId);
      if (!currentEntry) { setLibraryRefresh(key => key + 1); setMessage('The earlier character was saved to your account. The current character is unchanged.'); return true; }
      const currentUnchanged = comparableDraft(currentEntry.draft) === comparableDraft(startedDraft) && accountPrivateChoice === privateValue;
      const nextLibrary = { ...currentLibrary, entries: currentLibrary.entries.map(entry => {
        if (entry.id !== startedId) return entry;
        const { accountCopyPrivate: _accountCopyPrivate, ...savedEntry } = entry;
        return { ...savedEntry, attributeBaseline: attributeBaseline(startedDraft), serverRecord: { ...savedRecord, mode: record?.mode ?? 'copy' } };
      }) };
      setLibrary(nextLibrary);
      if (currentLibrary.activeId === startedId && currentUnchanged) {
        const savedEntry = nextLibrary.entries.find(entry => entry.id === startedId)!;
        setSavedAccountSnapshot(comparableDraft(savedEntry.draft)); setSavedAccountPrivate(privateValue); setAccountPrivateChoice(privateValue);
        setMessage(record
          ? `Saved Account Library version ${result.version}.`
          : accountDraft.campaignId
            ? 'Saved the character to the selected account campaign.'
            : sourceEntry.accountTargetCampaignId
              ? `Saved unassigned for ${sourceEntry.accountTargetCampaignName || 'the selected campaign'}; campaign review/admission is not available yet.`
              : 'Saved an unassigned copy to the Account Library.');
      } else setMessage(currentLibrary.activeId === startedId ? 'The earlier version was saved to your account. Newer edits remain unsaved.' : 'The earlier character was saved to your account. The current character is unchanged.');
      setLibraryRefresh(key => key + 1);
      return true;
    } catch {
      setMessage('Account save could not be confirmed. Your draft remains on this device; retrying here without reloading is safe.');
      return false;
    } finally { savingRef.current = false; setSaving(false); }
  };

  const loadAccountDraft = (id: string, value: CharacterDraft, version: number, isPrivate: boolean, restoreFromVersion?: number) => {
    const loaded = normalizeDraft(migrateCharacterDraft(value), data);
    const entryId = `account:${id}`;
    const current = libraryRef.current;
    const entry = { ...createLibraryEntry(loaded, entryId), serverRecord: { id, version, isPrivate, mode: 'server' as const } };
    const next = { ...current, activeId: entryId, entries: [...current.entries.filter(item => item.id !== entryId), entry] };
    setLibrary(next); setHistory(emptyHistory()); setActiveFileId(null);
    setAccountPrivateChoice(isPrivate); setSavedAccountPrivate(isPrivate); setSavedAccountSnapshot(restoreFromVersion !== undefined && restoreFromVersion !== version ? `restore-pending:${restoreFromVersion}` : comparableDraft(loaded));
    setMessage(restoreFromVersion !== undefined && restoreFromVersion !== version
      ? `Loaded saved Account Library version ${restoreFromVersion}. Saving creates a new version based on the latest version ${version}.`
      : `Opened Account Library version ${version}.`); router.push('/');
  };

  const saveAs = async (name: string) => {
    if (!name.trim() || reverting) return false;
    const copy = { ...draft, characterId: isAccountCharacter && !activeFileId ? draft.characterId : null, utilities: { ...draft.utilities, name: name.trim() } };
    return isAccountCharacter && !activeFileId ? writeAccount(copy) : save(copy);
  };
  const save = async (copy?: CharacterDraft) => {
    const currentEntry = activeLibraryEntry(libraryRef.current);
    if (!copy && !activeFileId && (currentEntry?.serverRecord || currentEntry?.accountTargetCampaignId)) return saveAccount();
    if (savingRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    try {
      const response = await fetch('/api/character-files', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idName: copy ? null : activeFileId, variationOf: copy ? activeFileId : undefined, draft: copy ?? draft }) });
      if (!response.ok) { setMessage('Save failed.'); return false; }
      const value = await response.json();
      const savedDraft = normalizeDraft(migrateCharacterDraft(value.draft ?? copy ?? draft), data);
      const current = libraryRef.current;
      if (copy) {
        setLibraryRefresh(key => key + 1);
        const source = activeLibraryEntry(current);
        if (!source || source.id !== currentEntry?.id || comparableDraft(source.draft) !== comparableDraft(draft)) {
          setMessage(`Saved ${value.idName}. Your current character is unchanged.`);
          return true;
        }
        const entry = { ...createLibraryEntry(savedDraft), fileId: value.idName };
        if (adminMode) setAdminEntry(entry.id);
        setLibrary({ ...current, activeId: entry.id, entries: [...current.entries, entry] });
        setHistory(emptyHistory());
        setActiveFileId(value.idName);
        setSavedSnapshot(comparableDraft(savedDraft));
        setMessage(activeFileId ? `Saved variation ${savedDraft.utilities.name}.` : `Saved ${value.idName}.`);
        return true;
      }
      if (activeLibraryEntry(current)?.id !== activeLibraryEntry(library)?.id) {
        setLibraryRefresh(key => key + 1); setMessage('The previous character was saved. Your current character is unchanged.'); return true;
      }
      if (comparableDraft(activeLibraryEntry(current)!.draft) !== comparableDraft(draft)) {
        setLibrary(updateActiveDraft(current, { ...activeLibraryEntry(current)!.draft, characterId: savedDraft.characterId }));
        setLibrary({ ...libraryRef.current, entries: libraryRef.current.entries.map(entry => entry.id === libraryRef.current.activeId ? { ...entry, attributeBaseline: attributeBaseline(savedDraft), fileId: value.idName } : entry) });
        setActiveFileId(value.idName); setSavedSnapshot(comparableDraft(savedDraft)); setLibraryRefresh(key => key + 1);
        setMessage('The earlier version was saved. Newer edits remain unsaved.'); return true;
      }
      setLibrary(updateActiveDraft(current, savedDraft));
      if (JSON.stringify(snapshot(savedDraft)) !== JSON.stringify(snapshot(draft))) setHistory(emptyHistory());
      setLibrary({ ...libraryRef.current, entries: libraryRef.current.entries.map(entry => entry.id === libraryRef.current.activeId ? { ...entry, attributeBaseline: attributeBaseline(savedDraft), fileId: value.idName } : entry) });
      setActiveFileId(value.idName); setSavedSnapshot(comparableDraft(savedDraft)); setLibraryRefresh((key) => key + 1); setMessage(`Saved ${value.idName}`); return true;
    } catch { setMessage('Save failed. The local draft was preserved.'); return false; } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };
  const revert = async () => {
    if (!activeFileId || reverting) return;
    const startedEntry = activeLibraryEntry(libraryRef.current);
    const startedSnapshot = startedEntry ? comparableDraft(startedEntry.draft) : null;
    setReverting(true);
    try {
      const response = await fetch(`/api/character-files/${encodeURIComponent(activeFileId)}`, { cache: 'no-store' });
      if (!response.ok) { setMessage('Revert failed.'); return; }
      const value = await response.json();
      const currentEntry = activeLibraryEntry(libraryRef.current);
      if (currentEntry?.id !== startedEntry?.id || !currentEntry || comparableDraft(currentEntry.draft) !== startedSnapshot) {
        setMessage('Revert cancelled because the active draft changed while loading.'); return;
      }
      loadDraft(activeFileId, value.draft);
    } catch { setMessage('Revert failed. The local draft was preserved.'); } finally {
      setReverting(false);
    }
  };
  const createInCampaign = (origin?: CharacterDraft['background']) => {
    if (origin && !originAllowed(selectedCampaign.originPolicy, origin.settlementId)) { setMessage('This settlement is disallowed as a new starting origin. Its details remain available in Explore origins.'); return; }
    const empty = createEmptyCharacterDraft();
    const entry = createLibraryEntry(normalizeDraft({ ...empty, campaignId: selectedCampaign.id, ...(origin ? { background: { ...empty.background, regionId: origin.regionId, settlementId: origin.settlementId } } : {}) }, data));
    entry.draft.creation = { ...workspaceCreationContext(entry.draft), seed: seedForCharacter(entry.id, readAdminSettings().randomSeed) };
    setLibrary({ ...libraryRef.current, activeId: entry.id, entries: [...libraryRef.current.entries, entry] });
    setHistory(emptyHistory()); setActiveFileId(null); setAccountPrivateChoice(false); setSavedAccountPrivate(false); setSavedAccountSnapshot(''); setSavedSnapshot('');
    setMessage(`New character in ${selectedCampaign.name}. Your previous draft remains in the Library.`);
    router.push('/');
  };
  const createAccountCampaignDraft = (campaign: { id: string; name: string; lifecycle: 'preparing' | 'active' | 'archived'; isDefault?: boolean; canConfigure?: boolean }) => {
    if (campaign.lifecycle === 'archived') { setMessage('Archived campaigns cannot receive new characters.'); return; }
    const empty = createEmptyCharacterDraft();
    const campaignId = campaign.lifecycle === 'active' && !campaign.isDefault && !campaign.canConfigure ? null : campaign.id;
    const draft = normalizeDraft({ ...empty, campaignId }, data);
    const entry = { ...createLibraryEntry(draft), accountTargetCampaignId: campaign.id, accountTargetCampaignName: campaign.name };
    entry.draft.creation = { ...workspaceCreationContext(entry.draft), seed: seedForCharacter(entry.id, readAdminSettings().randomSeed) };
    setLibrary({ ...libraryRef.current, activeId: entry.id, entries: [...libraryRef.current.entries, entry] });
    setHistory(emptyHistory()); setActiveFileId(null); setAccountPrivateChoice(false); setSavedAccountPrivate(false); setSavedAccountSnapshot(''); setSavedSnapshot('');
    setMessage(campaign.lifecycle === 'active' && !campaign.isDefault && !campaign.canConfigure
      ? `New character for ${campaign.name}. It will be saved unassigned until campaign review/admission is available.`
      : `New character in ${campaign.name}. Your previous draft remains in the Library.`);
    router.push('/');
  };
  const reset = () => createInCampaign();
  const importGuestDraft = (id: string) => {
    const source = guestEntries.find(entry => entry.id === id);
    if (!source || !accountStorageOwner) return;
    const importedSource = importCharacter(exportCharacter(source));
    const imported = { ...importedSource, draft: normalizeDraft(importedSource.draft, data) };
    const current = libraryRef.current;
    const next = { ...current, activeId: imported.id, entries: [...current.entries, imported] };
    setLibrary(next); setHistory(emptyHistory()); setActiveFileId(null);
    setAccountPrivateChoice(false); setSavedAccountPrivate(false); setSavedAccountSnapshot(''); setSavedSnapshot('');
    setMessage('Guest draft copied into this account’s browser workspace. The guest source remains unchanged; save the copy to the Account Library when ready.');
    router.push('/');
  };

  const setEntryArchived = (key: string, archived: boolean) => {
    const current = libraryRef.current;
    const entries = new Set(current.archivedEntries);
    if (archived) entries.add(key);
    else entries.delete(key);
    setLibrary({ ...current, archivedEntries: [...entries] });
  };

  const openLocalDraft = (id: string) => {
    const entry = libraryRef.current.entries.find(item => item.id === id); if (!entry) return;
    const next = { ...libraryRef.current, activeId: id }; setLibrary(next); restoreHistory(next);
    setActiveFileId(entry.fileId ?? null);
    setAccountPrivateChoice(entry.serverRecord?.isPrivate ?? entry.accountCopyPrivate ?? false); setSavedAccountPrivate(entry.serverRecord?.isPrivate ?? false);
    setSavedAccountSnapshot(entry.serverRecord ? comparableDraft(entry.draft) : '');
    setSavedSnapshot('');
    setMessage(entry.serverRecord ? `Opened cached account character v${entry.serverRecord.version}.` : 'Opened browser draft.'); router.push('/');
  };

  const downloadBackup = () => {
    const entry = activeLibraryEntry(libraryRef.current); if (!entry) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(exportCharacter(entry), null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = `${(entry.draft.utilities.name || 'character').replace(/[^a-z0-9_-]/gi, '-').slice(0, 80)}-forge-backup.json`;
    anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage('Character backup downloaded. It includes character data and generation settings, without undo history.');
  };
  const restoreBackup = (text: string) => {
    try {
      const imported = importCharacter(JSON.parse(text));
      const entry = { ...imported, draft: normalizeDraft(imported.draft, data) };
      setLibrary({ ...libraryRef.current, activeId: entry.id, entries: [...libraryRef.current.entries, entry] });
      setHistory(emptyHistory()); setActiveFileId(null); setAccountPrivateChoice(false); setSavedAccountPrivate(false); setSavedAccountSnapshot(''); setSavedSnapshot('');
      setMessage('Imported a separate browser copy. Existing characters are unchanged. Save to create a new character file.');
      router.push('/');
    } catch (error) { setMessage(`Import failed. Existing drafts are unchanged. ${error instanceof Error ? error.message : 'Choose a valid Forge backup.'}`); }
  };

  const value = useMemo<WorkspaceContextValue>(() => ({ adminMode, exitAdmin: () => {
    try { sessionStorage.removeItem('dxd-admin-entry'); } catch { /* Storage unavailable. */ }
    setAdminEntry(null);
    router.push('/admin/characters');
  }, attributeBaseline: activeEntry?.attributeBaseline, downloadBackup, restoreBackup, selectedCampaign, selectCampaign, createInCampaign, createAccountCampaignDraft, archivedEntries: library.archivedEntries ?? [], setEntryArchived, localEntries: library.entries.filter(entry => entry.serverRecord?.mode !== 'server'), guestEntries, accountStorageOwner, storageScopeNotice, importGuestDraft, openLocalDraft, canUndo: history.past.length > 0, canRedo: history.future.length > 0, undo, redo, rememberHistory, setRememberHistory, historyNotice, storageWarning, data, draft, setDraft, activeFileId, dirty, message, setMessage, availableTags, libraryRefresh, saving, reverting, save, saveAs, saveAccount, loadAccountDraft, isAccountCharacter, accountServerOnly, hasAccountRecord, accountDirty, accountPrivate, setAccountPrivate, online, revert, reset, loadDraft }), [adminMode, data, draft, activeFileId, dirty, message, availableTags, libraryRefresh, saving, reverting, history, rememberHistory, historyNotice, storageWarning, storageScopeNotice, selectedCampaign, library, guestEntries, accountStorageOwner, accountPrivateChoice, savedAccountPrivate, savedAccountSnapshot, online]);
  if (!hydrated) return <SuspenseSpinner panel label="Loading character workspace…" className="mx-auto mt-4 max-w-[1440px]" />;
  return <WorkspaceContext.Provider value={value}><ViewScope.Provider value={JSON.stringify([accountStorageOwner, library.activeId])}>{children}</ViewScope.Provider></WorkspaceContext.Provider>;
}

export function useWorkspace() {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error('Workspace context is unavailable.');
  return value;
}
