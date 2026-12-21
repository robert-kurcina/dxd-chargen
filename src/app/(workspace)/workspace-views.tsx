'use client';
import { useViewState } from '@/hooks/use-session-view';

import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';
import ConfirmDialog from '@/components/confirm-dialog';
import SuspenseSpinner from '@/components/suspense-spinner';
import Worksheet from '@/app/worksheet';
import ExpandedCharacterSheet from '@/app/expanded-character-sheet';
import CharacterLibraryPanel from '@/app/character-library-panel';
import AccountCharacterLibraryPanel from '@/app/account-character-library-panel';
import { sortLibraryTags } from '@/lib/admin-settings';
import { libraryTagMatches } from '@/lib/campaign-origins';
import { LOCAL_CAMPAIGNS, campaignLabel, campaignMatches } from '@/lib/local-campaigns';
import PresetGenerationPanel from './preset-generation-panel';
import { useWorkspace } from './workspace-provider';

export function ForgeWorkspaceView({ view = 'design' }: { view?: 'design' | 'profile' }) {
  const { adminMode, data, draft, setDraft, activeFileId, dirty, message, availableTags, saving, reverting, save, revert, reset, isAccountCharacter, hasAccountRecord } = useWorkspace();
  const [confirmOpen, setConfirmOpen] = useViewState('workspace-views.confirmOpen', false);
  return <>
    <div data-forge-modal-background className="mx-auto mb-3 hidden max-w-[1440px] lg:flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3">
      <div className="min-w-0 text-sm">
        <div className="truncate font-medium">{activeFileId ? <><span>Filename: </span><span className="font-mono">{activeFileId}</span></> : 'Unsaved character'}{dirty && <span className="ml-2 text-xs text-[#990000]">Unsaved changes</span>}</div>
        {message && <div className="text-xs text-muted-foreground" role="status" aria-live="polite">{message}</div>}
        {availableTags.length > 0 && <div className="mt-2 flex flex-wrap items-center gap-1"><span className="mr-1 text-xs text-muted-foreground">Library tags</span>{availableTags.map((tag) => { const active = draft.utilities.libraryTags.includes(tag); return <button key={tag} type="button" className={`rounded-full border px-2 py-0.5 text-[11px] ${active ? 'bg-foreground text-background' : 'text-muted-foreground'}`} onClick={() => setDraft((current) => ({ ...current, utilities: { ...current.utilities, libraryTags: sortLibraryTags(active ? current.utilities.libraryTags.filter((value) => value !== tag) : [...current.utilities.libraryTags, tag]) } }))}>{tag}</button>; })}</div>}
      </div>
      <div className="ml-auto flex gap-2">
        <Button variant="outline" disabled={!activeFileId || !dirty || reverting || saving} onClick={() => void revert()}>{reverting ? <SuspenseSpinner compact label="Reverting…" className="text-current" /> : 'Revert'}</Button>
        <Button disabled={!dirty || saving || reverting} onClick={() => setConfirmOpen(true)}>{saving ? <SuspenseSpinner compact label="Saving…" className="text-current" /> : adminMode ? 'Save as admin' : 'Save'}</Button>
      </div>
    </div>
    {view === 'design' && <PresetGenerationPanel />}
    <Worksheet adminMode={adminMode} view={view} data={data} draft={draft} setDraft={setDraft} onReset={reset} />
      <ConfirmDialog open={confirmOpen} title={adminMode ? "Save as Administrator?" : "Save character?"} confirmLabel="Save" busy={saving} onCancel={() => setConfirmOpen(false)} onConfirm={() => { setConfirmOpen(false); void save(); }}><p>{isAccountCharacter && !activeFileId ? hasAccountRecord ? 'Save a new version to the Account Library.' : 'Save this character to your Account Library.' : <>Approve to write the current Forge state to {activeFileId ? <span className="font-mono">{activeFileId}</span> : 'a new character file'}.</>} Cancel leaves the current changes unsaved.</p></ConfirmDialog>
  </>;
}

export function SheetWorkspaceView() {
  const { draft, data, activeFileId } = useWorkspace();
  return <div className="mx-auto h-full min-h-0 w-full max-w-[1200px]"><ExpandedCharacterSheet draft={draft} data={data} filename={activeFileId ?? undefined} /></div>;
}

export function LibraryWorkspaceView({ adminMode = false }: { adminMode?: boolean }) {
  const { data, libraryRefresh, loadDraft, loadAccountDraft, saveAccount, hasAccountRecord, accountDirty, accountPrivate, setAccountPrivate, saving, archivedEntries, setEntryArchived, localEntries, guestEntries, accountStorageOwner, importGuestDraft, openLocalDraft } = useWorkspace();
  const [filter, setFilter] = useViewState<string>('workspace-views.filter', 'all');
  const [tag, setTag] = useViewState('workspace-views.tag', '');
  const [showArchived, setShowArchived] = useViewState('workspace-views.showArchived', false);
  const [panels, setPanels] = useViewState<string[]>('admin.libraryPanels', []);
  const archivedDrafts = localEntries.filter(entry => archivedEntries.includes(`draft:${entry.id}`));
  const matches = localEntries.filter(entry => archivedDrafts.includes(entry) === showArchived && (entry.accountTargetCampaignId === filter || campaignMatches(entry.draft.campaignId, filter)) && libraryTagMatches(entry.draft.utilities.libraryTags, tag));
  const filters = <div className="flex flex-wrap items-center gap-3">
    <label className="flex flex-wrap items-center gap-2 text-sm font-medium">Campaign
      <select className="h-11 max-w-full rounded-md border bg-background px-3" value={filter} onChange={event => setFilter(event.target.value)}>
        <option value="all">All campaigns</option><option value="unassigned">Unassigned only</option>{LOCAL_CAMPAIGNS.map(campaign => <option key={campaign.id} value={campaign.id}>{campaign.name}</option>)}
      </select>
    </label>
    <label className="flex flex-wrap items-center gap-2 text-sm font-medium">Library tag
      <input aria-label="Library tag" value={tag} onChange={event => setTag(event.target.value)} placeholder="Any tag" className="h-11 max-w-full rounded-md border bg-background px-3" />
    </label>
  </div>;
  if (adminMode) return <div className="space-y-2">
    {panels.length > 0 && filters}
    <Accordion type="multiple" value={panels} onValueChange={setPanels} className="space-y-2">
      <AccordionItem value="drafts" className="rounded-lg border bg-card px-3">
        <AccordionTrigger className="py-3 font-semibold">Browser drafts</AccordionTrigger>
        <AccordionContent className="space-y-3">
          {accountStorageOwner && guestEntries.length > 0 && <section className="space-y-2 rounded-lg border bg-card p-3" aria-labelledby="guest-drafts-heading">
            <h2 id="guest-drafts-heading" className="font-semibold">Guest drafts on this device</h2>
            <p className="text-xs text-muted-foreground">These drafts are separate from your account. Choose a draft to create a new account-scoped browser copy; the guest source stays unchanged.</p>
            <ul className="grid gap-2 sm:grid-cols-2">{guestEntries.map(entry => <li key={entry.id}><Button variant="outline" className="h-auto min-h-14 w-full min-w-0 flex-col items-start whitespace-normal py-2 text-left" onClick={() => importGuestDraft(entry.id)}><span>Copy {entry.draft.utilities.name || 'Unnamed character'} into this account</span><span className="text-xs text-muted-foreground">{campaignLabel(entry.draft.campaignId)}</span></Button></li>)}</ul>
          </section>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button size="sm" variant="outline" aria-pressed={showArchived} onClick={() => setShowArchived(value => !value)}>
              {showArchived ? 'Show active drafts' : `Archived drafts (${archivedDrafts.length})`}
            </Button>
          </div><p className="mb-3 text-xs text-muted-foreground">Saved in this browser. Legacy and unassigned characters appear under Default Campaign.</p>
          <div className="grid gap-2 sm:grid-cols-2">{matches.map(entry => <div key={entry.id} className="flex min-w-0 items-center gap-2">
            <Button variant="outline" className="flex-1 h-auto min-h-14 min-w-0 flex-col items-start whitespace-normal py-2 text-left" onClick={() => openLocalDraft(entry.id)}><span>{entry.draft.utilities.name || 'Unnamed character'}</span><span className="text-xs text-muted-foreground">{entry.accountTargetCampaignName ? `For ${entry.accountTargetCampaignName} · ${campaignLabel(entry.draft.campaignId)}` : campaignLabel(entry.draft.campaignId)}</span><span className="text-xs text-muted-foreground">{entry.draft.utilities.libraryTags.join(', ') || 'No tags'}</span></Button>
            <Button variant="outline" size="sm" aria-label={`${showArchived ? 'Restore' : 'Archive'} draft ${entry.draft.utilities.name || 'Unnamed character'}`}
              onClick={() => setEntryArchived(`draft:${entry.id}`, !showArchived)}>{showArchived ? 'Restore' : 'Archive'}</Button>
          </div>)}</div>
          {!matches.length && <p className="py-3 text-sm text-muted-foreground">No browser drafts match these filters.</p>}
        </AccordionContent>
      </AccordionItem>
      <AccordionItem value="account" className="rounded-lg border bg-card px-3">
        <AccordionTrigger className="py-3 font-semibold">Account Library</AccordionTrigger>
        <AccordionContent className="space-y-3">
          <AccountCharacterLibraryPanel archivedEntries={archivedEntries} setEntryArchived={setEntryArchived} data={data} refreshKey={libraryRefresh} campaignFilter={filter} tagFilter={tag} accountPrivate={accountPrivate} setAccountPrivate={setAccountPrivate} saving={saving} accountDirty={accountDirty} hasAccountRecord={hasAccountRecord} onSave={saveAccount} onOpen={loadAccountDraft} />
        </AccordionContent>
      </AccordionItem>
    </Accordion>
    <CharacterLibraryPanel data={data} adminMode refreshKey={libraryRefresh} />
  </div>;
  return <div className="space-y-4">
    {filters}
    <p className="text-xs text-muted-foreground">Tags match exactly, ignoring case.</p>
    <CharacterLibraryPanel data={data} refreshKey={libraryRefresh} onOpen={loadDraft} campaignFilter={filter} tagFilter={tag} />
  </div>;
}
