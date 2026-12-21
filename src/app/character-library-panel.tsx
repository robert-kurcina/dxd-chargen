'use client';
import { useViewState, useSessionView } from '@/hooks/use-session-view';

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Star, ChevronsUpDown, Columns3, Search, SlidersHorizontal } from 'lucide-react';
import type { StaticData } from '@/data';
import { Button } from '@/components/ui/button';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import ConfirmDialog from '@/components/confirm-dialog';
import TokenField from '@/components/token-field';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { CharacterDraft } from '@/lib/character-draft';
import { ADMIN_SETTINGS_EVENT, readAdminSettings, sortLibraryTags } from '@/lib/admin-settings';
import { buildCharacterSheetPayload } from '@/app/expanded-character-sheet';
import { projectCharacterSheet } from '@/lib/character-sheet-projection';
import { createImagePdf, downloadBlob } from '@/lib/browser-pdf';
import { libraryTagMatches } from '@/lib/campaign-origins';
import { campaignMatches } from '@/lib/local-campaigns';
import { PENDING_FILE_LOAD_STORAGE_KEY } from '@/lib/character-library';

export type FileCharacter = {
  archived?: boolean;
  campaignId?: string | null;
  idName: string;
  name: string;
  properName: string;
  speciesId: string | null;
  lineageId: string | null;
  tradeId: string | null;
  professionId: string | null;
  libraryTags?: string[];
  thumbnailUrl: string | null;
  updatedAt: string;
  characterId?: string;
  versionCount?: number;
  variationCount?: number;
  childOfStrife?: boolean;
  strifePairingId?: string | null;
  strifeFatherLineageId?: string | null;
  strifeMotherLineageId?: string | null;
  distressing?: number;
  ameliorative?: number;
  temperance?: number;
};

type FileCharacterVersion = { idName: string; versionId: string; filename: string; updatedAt: string; name: string; properName: string; libraryTags: string[]; isCurrent: boolean };

type SortColumn = 'filename' | 'name' | 'ancestry' | 'profession' | 'updated' | 'tags' | 'temperance';
type SortDirection = 'asc' | 'desc';
type Filters = { filename: string; name: string; ancestry: string; profession: string; tags: string[] };
type ColumnId = 'portrait' | 'name' | 'tags' | 'temperance' | 'ancestry' | 'profession' | 'updated' | 'filename';

const SORT_STORAGE_KEY = 'dxd-chargen-library-sort-v3';
const COLUMN_STORAGE_KEY = 'dxd-chargen-library-columns-v1';
const DEFAULT_SORT = { column: 'name' as SortColumn, direction: 'asc' as SortDirection };
const EMPTY_FILTERS: Filters = { filename: '', name: '', ancestry: '', profession: '', tags: [] };
const DEFAULT_COLUMNS: ColumnId[] = ['portrait', 'name', 'tags'];
const DEFAULT_ADMIN_COLUMNS: ColumnId[] = ['portrait', 'name', 'tags', 'temperance', 'filename'];
const COLUMN_OPTIONS: Array<{ id: ColumnId; label: string }> = [
  { id: 'portrait', label: 'Portrait' },
  { id: 'name', label: 'Character Name' },
  { id: 'tags', label: 'Tags' },
  { id: 'temperance', label: 'Temperance' },
  { id: 'ancestry', label: 'Ancestry' },
  { id: 'profession', label: 'Profession' },
  { id: 'updated', label: 'Timestamp' },
  { id: 'filename', label: 'Filename' },
];
const compareText = (left: string, right: string) => left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' });
const updatedTimestamp = (value: string) => {
  const date = new Date(value);
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', timeZoneName: 'longOffset', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value ?? '';
  return { date: `${part('year')}-${part('month')}-${part('day')},`, time: `${part('hour')}:${part('minute')}:${part('second')} ${part('timeZoneName')}` };
};
const sortedTags = (entry: FileCharacter) => sortLibraryTags(entry.libraryTags ?? []);

export default function CharacterLibraryPanel({
  data,
  refreshKey = 0,
  onOpen,
  adminMode = false,
  campaignFilter = 'all',
  tagFilter = '',
}: {
  data: StaticData;
  refreshKey?: number;
  onOpen?: (idName: string, draft: CharacterDraft) => void;
  adminMode?: boolean;
  campaignFilter?: string;
  tagFilter?: string;
}) {
  const [showArchived, setShowArchived] = useViewState('character-library-panel.showArchived', false);
  const [archiving, setArchiving] = useState(false);
  const [characters, setCharacters] = useState<FileCharacter[]>([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [filters, setFilters] = useViewState<Filters>('character-library-panel.filters', EMPTY_FILTERS);
  const [sort, setSort] = useState(DEFAULT_SORT);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useViewState('character-library-panel.mobileFiltersOpen', false);
  const [mobileColumn, setMobileColumn] = useViewState<ColumnId>('character-library-panel.mobileColumn', DEFAULT_COLUMNS[0]);
  const [availableTags, setAvailableTags] = useState<string[]>([]);
  const [visibleColumns, setVisibleColumns] = useState<ColumnId[]>(adminMode ? DEFAULT_ADMIN_COLUMNS : DEFAULT_COLUMNS);
  const [columnsOpen, setColumnsOpen] = useViewState('character-library-panel.columnsOpen', false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [tagEditing, setTagEditing] = useViewState('character-library-panel.tagEditing', false);
  const [pendingTags, setPendingTags] = useViewState<Record<string, string[]>>('character-library-panel.pendingTags', {});
  const [saveTagsConfirmOpen, setSaveTagsConfirmOpen] = useViewState('character-library-panel.saveTagsConfirmOpen', false);
  const [exportConfirmOpen, setExportConfirmOpen] = useViewState('character-library-panel.exportConfirmOpen', false);
  const [exporting, setExporting] = useState(false);
  const [expandedVersions, setExpandedVersions] = useState<Record<string, FileCharacterVersion[]>>({});
  const [loadingVersions, setLoadingVersions] = useState<Set<string>>(new Set());
  const [savingTags, setSavingTags] = useState(false);
  useSessionView('library.selected', () => [...selectedIds], ids => setSelectedIds(new Set(ids)));
  const restoreVersions = useRef<string[]>([]);
  useSessionView('library.history', () => Object.keys(expandedVersions), ids => { restoreVersions.current = ids; });
  const exportFrame = useRef<HTMLIFrameElement>(null);
  const exportFrameReady = useRef(false);

  const toggleArchive = async (entry: FileCharacter) => {
    const archived = !entry.archived;
    setArchiving(true);
    setError('');
    try {
      const response = await fetch('/api/character-files', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idName: entry.idName, archived }),
      });
      if (!response.ok) throw new Error();
      setCharacters(current => current.map(row => row.idName === entry.idName ? { ...row, archived } : row));
      setSelectedIds(current => { const next = new Set(current); next.delete(entry.idName); return next; });
      setMessage(`${archived ? 'Archived' : 'Restored'} ${entry.name || entry.idName}. All saved versions are intact.`);
    } catch {
      setError('Could not change the archive status. Refresh the library and try again.');
    } finally { setArchiving(false); }
  };
  const archiveButton = (entry: FileCharacter) => <Button type="button" variant="outline" size="sm"
    disabled={archiving || exporting || tagEditing} onClick={() => void toggleArchive(entry)}
    aria-label={`${entry.archived ? 'Restore' : 'Archive'} file ${entry.name || entry.idName}`}>
    {entry.archived ? 'Restore' : 'Archive'}
  </Button>;

  const reloadCharacters = async () => {
    setError('');
    try {
      const response = await fetch('/api/character-files', { cache: 'no-store' });
      if (response.status === 503) {
        const problem = await response.json().catch(() => null);
        setError(problem?.error === 'Filesystem character storage is disabled in this storage mode.'
          ? 'This file library requires the local development server in legacy-local mode. Run npm run local from the project directory.'
          : 'The character library service is unavailable.');
        return;
      }
      if (!response.ok) throw new Error('Library request failed.');
      const value = await response.json();
      setCharacters(value.characters ?? []);
    } catch {
      setError('Unable to read the character data directory.');
    }
  };

  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(SORT_STORAGE_KEY) ?? 'null');
      if (['filename', 'name', 'ancestry', 'profession', 'updated', 'tags', 'temperance'].includes(saved?.column) && ['asc', 'desc'].includes(saved?.direction)) setSort({ column: saved.column as SortColumn, direction: saved.direction as SortDirection });
      const savedColumns = JSON.parse(window.localStorage.getItem(`${COLUMN_STORAGE_KEY}-${adminMode ? 'admin' : 'library'}`) ?? 'null');
      if (Array.isArray(savedColumns)) {
        const valid = savedColumns.filter((column): column is ColumnId => COLUMN_OPTIONS.some((option) => option.id === column));
        if (valid.length) setVisibleColumns(valid);
      }
    } catch {}
  }, [adminMode]);
  useEffect(() => { window.localStorage.setItem(SORT_STORAGE_KEY, JSON.stringify(sort)); }, [sort]);
  useEffect(() => { window.localStorage.setItem(`${COLUMN_STORAGE_KEY}-${adminMode ? 'admin' : 'library'}`, JSON.stringify(visibleColumns)); }, [visibleColumns, adminMode]);
  useEffect(() => {
    if (visibleColumns.includes(mobileColumn)) return;
    const firstVisible = COLUMN_OPTIONS.find((option) => visibleColumns.includes(option.id));
    if (firstVisible) setMobileColumn(firstVisible.id);
  }, [mobileColumn, visibleColumns]);
  useEffect(() => {
    const syncTags = () => setAvailableTags(sortLibraryTags(readAdminSettings().libraryTags));
    syncTags();
    window.addEventListener(ADMIN_SETTINGS_EVENT, syncTags as EventListener);
    return () => window.removeEventListener(ADMIN_SETTINGS_EVENT, syncTags as EventListener);
  }, []);
  useEffect(() => { setExpandedVersions({}); void reloadCharacters(); }, [refreshKey]);
  useEffect(() => {
    if (!characters.length || !restoreVersions.current.length) return;
    const ids = restoreVersions.current;
    restoreVersions.current = [];
    for (const id of ids) if (characters.some(row => row.idName === id)) void setVersionsOpen(id, true);
  }, [characters]);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.source === exportFrame.current?.contentWindow && event.data?.type === 'dxd-character-sheet-ready') exportFrameReady.current = true;
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, []);

  const ancestry = (entry: FileCharacter) => {
    if (entry.childOfStrife) {
      const pairingNames: Record<string, string> = { hobit: 'Hobit', havef: 'Havef', habbit: 'Habbit', brodie: 'Brodie', gnauver: 'Gnauver', 'num-num': 'Num-num', alarf: 'Alarf', balef: 'Balef', draufling: 'Draufling', gnobbit: 'Gnobbit', gnobling: 'Gnobling' };
      const lineage = [entry.strifeFatherLineageId, entry.strifeMotherLineageId].map((value) => value?.replace(/^lineage-/, '').replace(/(^|-)([a-z])/g, (_, prefix, letter) => `${prefix}${letter.toUpperCase()}`)).filter(Boolean).join('-');
      return ['Humaniki', entry.strifePairingId ? pairingNames[entry.strifePairingId] : null, lineage].filter(Boolean).join(' / ');
    }
    const group = data.species.flatMap((family) => family.groups).find((item) => item.catalogId === entry.speciesId);
    const family = data.species.find((item) => item.groups.some((candidate) => candidate.catalogId === entry.speciesId));
    const lineage = group?.lineages.find((name) => `lineage-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` === entry.lineageId);
    return [family?.displayName, group?.name, lineage].filter(Boolean).join(' / ') || '—';
  };
  const profession = (entry: FileCharacter) => {
    const humanize = (value: string) => value.split('-').filter(Boolean).map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' ');
    const trade = data.tradePackages.find((item) => `trade-${item.trade.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` === entry.tradeId);
    const specialization = trade?.specializations.find((item) => `specialization-${`${trade.trade}-${item.name}`.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` === entry.professionId);
    const fallbackTrade = entry.tradeId ? humanize(entry.tradeId.replace(/^trade-/, '')) : '';
    const tradeName = trade?.trade ?? fallbackTrade;
    const specializationSlug = entry.professionId?.replace(/^specialization-/, '') ?? '';
    const tradeSlug = entry.tradeId?.replace(/^trade-/, '') ?? '';
    const fallbackSpecialization = specializationSlug ? humanize(specializationSlug.startsWith(`${tradeSlug}-`) ? specializationSlug.slice(tradeSlug.length + 1) : specializationSlug) : '';
    return [tradeName, specialization?.name ?? fallbackSpecialization].filter(Boolean).join(' / ') || '—';
  };
  const displayTags = (entry: FileCharacter) => sortedTags(entry);
  const disposition = (entry: FileCharacter) => ({
    distressing: entry.distressing ?? 0,
    ameliorative: entry.ameliorative ?? 0,
    temperance: entry.temperance ?? ((entry.ameliorative ?? 0) - (entry.distressing ?? 0)),
  });
  const temperanceText = (entry: FileCharacter) => {
    const value = disposition(entry);
    return `${value.temperance} (${value.ameliorative}/${value.distressing})`;
  };
  const rows = useMemo(() => characters.map((entry) => ({ entry, ancestry: ancestry(entry), profession: profession(entry) })), [characters, data]);
  const filterTagOptions = useMemo(() => sortLibraryTags(Array.from(new Set([...availableTags, ...characters.flatMap((entry) => sortedTags(entry))]))), [availableTags, characters]);
  const visibleRows = useMemo(() => {
    const normalized = { filename: filters.filename.trim().toLocaleLowerCase(), name: filters.name.trim().toLocaleLowerCase(), ancestry: filters.ancestry.trim().toLocaleLowerCase(), profession: filters.profession.trim().toLocaleLowerCase() };
    return rows
      .filter(({ entry, ancestry: ancestryValue, profession: professionValue }) => {
        const tags = displayTags(entry);
        return Boolean(entry.archived) === showArchived && campaignMatches(entry.campaignId, campaignFilter) && libraryTagMatches(tags, tagFilter) && filters.tags.every((filterTag) => tags.some((tag) => tag.localeCompare(filterTag, undefined, { sensitivity: 'base' }) === 0))
          && entry.idName.toLocaleLowerCase().includes(normalized.filename)
          && entry.name.toLocaleLowerCase().includes(normalized.name)
          && ancestryValue.toLocaleLowerCase().includes(normalized.ancestry)
          && professionValue.toLocaleLowerCase().includes(normalized.profession);
      })
      .sort((left, right) => {
        const values: Record<Exclude<SortColumn, 'temperance'>, [string, string]> = {
          filename: [left.entry.idName, right.entry.idName],
          name: [left.entry.name, right.entry.name],
          ancestry: [left.ancestry, right.ancestry],
          profession: [left.profession, right.profession],
          updated: [left.entry.updatedAt, right.entry.updatedAt],
          tags: [displayTags(left.entry).join(', '), displayTags(right.entry).join(', ')],
        };
        const result = sort.column === 'temperance'
          ? disposition(left.entry).temperance - disposition(right.entry).temperance
          : sort.column === 'updated'
            ? new Date(values.updated[0]).getTime() - new Date(values.updated[1]).getTime()
            : compareText(...values[sort.column]);
        return sort.direction === 'asc' ? result : -result;
      });
  }, [filters, rows, sort, availableTags, adminMode, campaignFilter, tagFilter, showArchived]);

  const open = async (idName: string, versionId = 'current') => {
    const query = versionId === 'current' ? '' : `?version=${encodeURIComponent(versionId)}`;
    const response = await fetch(`/api/character-files/${encodeURIComponent(idName)}${query}`, { cache: 'no-store' });
    if (!response.ok) return setError('Unable to load character version.');
    const value = await response.json();
    if (onOpen) return onOpen(idName, value.draft);
    if (adminMode) {
      try {
        window.sessionStorage.setItem(PENDING_FILE_LOAD_STORAGE_KEY, JSON.stringify({ idName, versionId, draft: value.draft }));
      } catch {
        setError('Unable to open this file. Check available browser storage.');
        return;
      }
      window.location.assign('/');
    }
  };
  const loadEnabled = Boolean(onOpen || adminMode);
  const setVersionsOpen = async (idName: string, openVersions: boolean) => {
    if (!openVersions) {
      setExpandedVersions((current) => { const next = { ...current }; delete next[idName]; return next; });
      return;
    }
    if (Object.prototype.hasOwnProperty.call(expandedVersions, idName)) return;
    setExpandedVersions((current) => ({ ...current, [idName]: [] }));
    setLoadingVersions((current) => new Set(current).add(idName));
    try {
      const response = await fetch(`/api/character-files/${encodeURIComponent(idName)}/versions`, { cache: 'no-store' });
      if (!response.ok) throw new Error('versions');
      const value = await response.json();
      setExpandedVersions((current) => ({ ...current, [idName]: value.versions ?? [] }));
    } catch {
      setExpandedVersions((current) => { const next = { ...current }; delete next[idName]; return next; });
      setError('Unable to read saved character versions.');
    } finally {
      setLoadingVersions((current) => { const next = new Set(current); next.delete(idName); return next; });
    }
  };
  const [promotion, setPromotion] = useViewState<{ parent: string; version: FileCharacterVersion } | null>('library.primary', null);
  const [promoting, setPromoting] = useState(false);
  const makePrimary = async () => {
    if (!promotion || promoting) return;
    const { parent, version } = promotion;
    setPromoting(true);
    setError('');
    try {
      const response = await fetch('/api/character-files', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idName: parent, promote: { idName: version.idName, versionId: version.versionId } }),
      });
      if (!response.ok) throw new Error();
      restoreVersions.current = Object.keys(expandedVersions);
      setExpandedVersions({});
      await reloadCharacters();
      setMessage((version.name || parent) + ' is now primary. Previous saves remain in history.');
    } catch {
      setError('Could not make this version primary. Refresh history and try again.');
    } finally {
      setPromoting(false);
      setPromotion(null);
    }
  };
  const versionAccordion = (entry: FileCharacter) => {
    if (!entry.versionCount || entry.versionCount <= 1) return null;
    const isOpen = Object.prototype.hasOwnProperty.call(expandedVersions, entry.idName);
    const versions = expandedVersions[entry.idName] ?? [];
    return <Accordion type="single" collapsible value={isOpen ? 'versions' : ''} onValueChange={(value) => void setVersionsOpen(entry.idName, value === 'versions')} className="w-full">
      <AccordionItem value="versions" className="border-0">
        <AccordionTrigger className="w-full px-3 py-2 text-sm hover:no-underline">
          <span className="flex min-w-0 items-center gap-2 text-left"><span className="font-medium">{entry.variationCount ? entry.variationCount + (entry.variationCount === 1 ? ' variation' : ' variations') : entry.versionCount + ' versions'}</span><span className="truncate text-xs font-normal text-muted-foreground">{entry.variationCount ? entry.versionCount + ' saves' : 'Saved history'}</span></span>
        </AccordionTrigger>
        <AccordionContent className="pb-0">
          <div className="border-t">
            {loadingVersions.has(entry.idName) && <div className="w-full px-3 py-3 text-xs text-muted-foreground">Loading saved versions…</div>}
            {!loadingVersions.has(entry.idName) && versions.map((version) => {
              const stamp = updatedTimestamp(version.updatedAt);
              const primary = version.isCurrent && version.idName === entry.idName;
              return <div key={version.idName + ':' + version.versionId} className="grid w-full grid-cols-1 items-center gap-2 border-b px-3 py-2.5 text-left last:border-b-0 sm:grid-cols-[minmax(0,1fr)_minmax(130px,.7fr)_minmax(120px,.8fr)_auto_auto] sm:gap-4">
                <span className="min-w-0"><span className="block font-medium">{primary ? <span className="inline-flex items-center gap-1 rounded-full bg-foreground px-2 py-0.5 text-xs text-background"><Star aria-hidden className="size-3 fill-current" /> Primary</span> : version.isCurrent ? 'Variation' : 'Saved version'}</span><span className="block truncate text-xs text-muted-foreground">{version.name || entry.name || 'Unnamed character'}{version.properName && version.properName !== version.name ? ` · ${version.properName}` : ''}</span></span>
                <span className="min-w-0 truncate font-mono text-[11px] text-muted-foreground" title={version.filename}>{version.filename}</span>
                <span className="flex min-w-0 flex-wrap gap-1">{sortLibraryTags(version.libraryTags ?? []).map((tag) => <span key={tag} className="rounded-full border bg-muted px-2 py-0.5 text-[10px]">{tag}</span>)}{!(version.libraryTags ?? []).length && <span className="text-[11px] text-muted-foreground">No tags</span>}</span>
                <span className="text-right text-xs text-muted-foreground"><span className="block">{stamp.date}</span><span className="block whitespace-nowrap">{stamp.time}</span></span>
                {loadEnabled && <div className="flex flex-wrap items-center justify-end gap-2">
                  {!primary &&
                    <Button variant="outline" size="sm" disabled={promoting || tagEditing}
                      onClick={() => setPromotion({ parent: entry.idName, version })}>Make primary</Button>}
                  <Button size="sm" onClick={() => void open(version.idName, version.versionId)}>Load</Button>
                </div>}
              </div>;
            })}
          </div>
        </AccordionContent>
      </AccordionItem>
    </Accordion>;
  };

  const toggleSort = (column: SortColumn) => setSort((current) => current.column === column
    ? { column, direction: current.direction === 'asc' ? 'desc' : 'asc' }
    : { column, direction: column === 'updated' ? 'desc' : 'asc' });
  const setFilter = (column: Exclude<keyof Filters, 'tags'>, value: string) => setFilters((current) => ({ ...current, [column]: value }));
  const isVisible = (column: ColumnId) => visibleColumns.includes(column);
  const toggleColumn = (column: ColumnId) => setVisibleColumns((current) => current.includes(column)
    ? current.filter((item) => item !== column)
    : COLUMN_OPTIONS.map((option) => option.id).filter((item) => item === column || current.includes(item)));
  const SortHeader = ({ column, children }: { column: SortColumn; children: React.ReactNode }) => {
    const active = sort.column === column;
    return <button type="button" onClick={() => toggleSort(column)} className="inline-flex items-center gap-1 whitespace-nowrap font-semibold hover:underline" aria-label={`Sort by ${String(children)}`} aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}>{children}{!active ? <ChevronsUpDown className="h-3.5 w-3.5 opacity-50" /> : sort.direction === 'asc' ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />}</button>;
  };

  const beginTagEditing = () => {
    setPendingTags(Object.fromEntries(characters.map((entry) => [entry.idName, sortedTags(entry)])));
    setTagEditing(true);
    setMessage('');
    setError('');
  };
  const cancelTagEditing = () => { setTagEditing(false); setPendingTags({}); setMessage('Tag edits canceled.'); };
  const selectedCharacters = useMemo(() => characters.filter((entry) => selectedIds.has(entry.idName)), [characters, selectedIds]);
  const commonSelectedTags = useMemo(() => {
    if (!selectedCharacters.length) return [];
    const tagSets = selectedCharacters.map((entry) => sortLibraryTags(pendingTags[entry.idName] ?? sortedTags(entry)));
    return sortLibraryTags(tagSets[0].filter((tag) => tagSets.slice(1).every((tags) => tags.includes(tag))));
  }, [selectedCharacters, pendingTags]);
  const updateCommonTags = (nextCommonTags: string[]) => {
    const normalizedNext = sortLibraryTags(nextCommonTags);
    const added = normalizedNext.filter((tag) => !commonSelectedTags.includes(tag));
    const removed = commonSelectedTags.filter((tag) => !normalizedNext.includes(tag));
    if (!added.length && !removed.length) return;
    setPendingTags((current) => {
      const next = { ...current };
      selectedCharacters.forEach((entry) => {
        const existing = sortLibraryTags(current[entry.idName] ?? sortedTags(entry));
        next[entry.idName] = sortLibraryTags([
          ...existing.filter((tag) => !removed.includes(tag)),
          ...added.filter((tag) => !existing.includes(tag)),
        ]);
      });
      return next;
    });
  };
  const changedTagEntries = characters.filter((entry) => JSON.stringify(sortedTags(entry)) !== JSON.stringify(sortLibraryTags(pendingTags[entry.idName] ?? sortedTags(entry))));
  const saveTagUpdates = async () => {
    setSavingTags(true);
    try {
      const updates = changedTagEntries.map((entry) => ({ idName: entry.idName, libraryTags: sortLibraryTags(pendingTags[entry.idName] ?? []) }));
      const response = await fetch('/api/character-files/tags', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ updates }) });
      if (!response.ok) throw new Error('Tag update failed.');
      await reloadCharacters();
      setTagEditing(false); setPendingTags({}); setSaveTagsConfirmOpen(false); setMessage(`${updates.length} character${updates.length === 1 ? '' : 's'} updated.`);
    } catch { setError('Unable to update character tags.'); }
    finally { setSavingTags(false); }
  };

  const waitForFrameReady = () => new Promise<void>((resolve, reject) => {
    if (exportFrameReady.current && exportFrame.current?.contentWindow) return resolve();
    const timeout = window.setTimeout(() => { cleanup(); reject(new Error('Character sheet renderer did not become ready.')); }, 15000);
    const onMessage = (event: MessageEvent) => { if (event.source === exportFrame.current?.contentWindow && event.data?.type === 'dxd-character-sheet-ready') { exportFrameReady.current = true; cleanup(); resolve(); } };
    const cleanup = () => { window.clearTimeout(timeout); window.removeEventListener('message', onMessage); };
    window.addEventListener('message', onMessage);
  });
  const renderDraftPages = async (draft: CharacterDraft) => {
    await waitForFrameReady();
    const frameWindow = exportFrame.current?.contentWindow;
    if (!frameWindow) throw new Error('Character sheet renderer is unavailable.');
    const requestId = crypto.randomUUID();
    const payload = buildCharacterSheetPayload(draft, projectCharacterSheet(draft, data), data);
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => { cleanup(); reject(new Error('Character sheet did not load.')); }, 15000);
      const onMessage = (event: MessageEvent) => { if (event.source === frameWindow && event.data?.type === 'dxd-character-sheet-loaded' && event.data.requestId === requestId) { cleanup(); resolve(); } };
      const cleanup = () => { window.clearTimeout(timeout); window.removeEventListener('message', onMessage); };
      window.addEventListener('message', onMessage);
      frameWindow.postMessage({ type: 'dxd-character-sheet', requestId, payload }, window.location.origin);
    });
    return new Promise<string[]>((resolve, reject) => {
      const timeout = window.setTimeout(() => { cleanup(); reject(new Error('Character sheet PDF render timed out.')); }, 120000);
      const onMessage = (event: MessageEvent) => {
        if (event.source !== frameWindow || event.data?.requestId !== requestId) return;
        if (event.data?.type === 'dxd-character-sheet-export-result') { cleanup(); resolve(Array.isArray(event.data.pages) ? event.data.pages : []); }
        if (event.data?.type === 'dxd-character-sheet-export-error') { cleanup(); reject(new Error(event.data.error || 'Character sheet PDF render failed.')); }
      };
      const cleanup = () => { window.clearTimeout(timeout); window.removeEventListener('message', onMessage); };
      window.addEventListener('message', onMessage);
      frameWindow.postMessage({ type: 'dxd-character-sheet-export-request', requestId }, window.location.origin);
    });
  };
  const exportSelectedCharacters = async () => {
    setExportConfirmOpen(false); setExporting(true); setMessage('Building character PDF…'); setError('');
    try {
      const selected = characters
        .filter((entry) => selectedIds.has(entry.idName))
        .sort((left, right) =>
          compareText(left.name.trim() || left.idName, right.name.trim() || right.idName)
          || compareText(left.idName, right.idName)
        );
      const pageImages: string[] = [];
      for (const entry of selected) {
        const response = await fetch(`/api/character-files/${encodeURIComponent(entry.idName)}`, { cache: 'no-store' });
        if (!response.ok) throw new Error(`Unable to load ${entry.idName}.`);
        const value = await response.json();
        pageImages.push(...await renderDraftPages(value.draft));
      }
      downloadBlob(createImagePdf(pageImages), 'character-library-admin.pdf');
      setSelectedIds(new Set());
      setMessage(`Exported ${selected.length} character${selected.length === 1 ? '' : 's'} in alphanumeric order.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'PDF export failed.'); }
    finally { setExporting(false); }
  };

  const allVisibleSelected = visibleRows.length > 0 && visibleRows.every(({ entry }) => selectedIds.has(entry.idName));
  const toggleSelected = (idName: string, checked: boolean) => setSelectedIds((current) => { const next = new Set(current); if (checked) next.add(idName); else next.delete(idName); return next; });
  const toggleVisibleSelection = (checked: boolean) => setSelectedIds((current) => { const next = new Set(current); visibleRows.forEach(({ entry }) => checked ? next.add(entry.idName) : next.delete(entry.idName)); return next; });
  const mobileSortColumn: SortColumn | null = mobileColumn === 'portrait' ? null : mobileColumn;
  const chooseMobileColumn = (column: ColumnId) => {
    setMobileColumn(column);
    if (column !== 'portrait') setSort((current) => ({ column, direction: current.column === column ? current.direction : column === 'updated' ? 'desc' : 'asc' }));
  };
  const desktopGridTemplate = [
    adminMode ? '44px' : null,
    isVisible('portrait') ? '92px' : null,
    isVisible('name') ? 'minmax(140px,1.15fr)' : null,
    isVisible('tags') ? 'minmax(170px,1.25fr)' : null,
    isVisible('temperance') ? 'minmax(120px,.72fr)' : null,
    isVisible('ancestry') ? 'minmax(130px,1fr)' : null,
    isVisible('profession') ? 'minmax(130px,1fr)' : null,
    isVisible('updated') ? 'minmax(138px,.85fr)' : null,
    isVisible('filename') ? 'minmax(120px,.8fr)' : null,
    loadEnabled ? '108px' : null,
  ].filter((value): value is string => Boolean(value)).join(' ');
  const anyFilters = Boolean(filters.filename || filters.name || filters.ancestry || filters.profession || filters.tags.length);

  const MobilePrimaryFilter = () => {
    if (mobileColumn === 'name') return <div className="relative min-w-0 flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={filters.name} onChange={(event) => setFilter('name', event.target.value)} placeholder="Search character names" aria-label="Filter by character name" className="pl-9" /></div>;
    if (mobileColumn === 'tags') return <div className="min-w-0 flex-1"><TokenField value={filters.tags} onChange={(tags) => setFilters((current) => ({ ...current, tags }))} allowedTokens={filterTagOptions} placeholder="Add tag filter" ariaLabel="Filter by tags" /></div>;
    if (mobileColumn === 'ancestry') return <Input className="min-w-0 flex-1" value={filters.ancestry} onChange={(event) => setFilter('ancestry', event.target.value)} placeholder="Filter ancestry" aria-label="Filter by ancestry" />;
    if (mobileColumn === 'profession') return <Input className="min-w-0 flex-1" value={filters.profession} onChange={(event) => setFilter('profession', event.target.value)} placeholder="Filter profession" aria-label="Filter by profession" />;
    if (mobileColumn === 'filename') return <Input className="min-w-0 flex-1" value={filters.filename} onChange={(event) => setFilter('filename', event.target.value)} placeholder="Filter filename" aria-label="Filter by filename" />;
    return null;
  };

  return <div className={`mx-auto w-full max-w-[1440px] pb-8 ${adminMode ? 'space-y-2' : 'space-y-4'}`}>
    <Card>
      <CardHeader className="gap-2 p-3 sm:p-4 md:flex-row md:items-center md:justify-between md:space-y-0">
        <div className="min-w-0">
          <CardTitle role="heading" aria-level={1} className="text-xl">{adminMode ? 'Characters Library - Admin' : 'Character Library'}</CardTitle>
          {!adminMode && <CardDescription>Filesystem characters from data/characters. Filter or sort the visible columns, then load a character into Forge.</CardDescription>}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button size="sm" variant="outline" disabled={archiving || tagEditing || exporting} aria-pressed={showArchived}
            onClick={() => { setShowArchived(value => !value); setSelectedIds(new Set()); setMessage(''); }}>
            {showArchived ? 'Show active files' : `Archived files (${characters.filter(entry => entry.archived).length})`}
          </Button>
          {adminMode && <Button size="sm" disabled={!selectedIds.size || exporting} onClick={() => setExportConfirmOpen(true)}>{exporting ? 'Exporting…' : 'Export PDF'}</Button>}
          {adminMode && !tagEditing && <Button size="sm" variant="outline" disabled={!selectedIds.size || exporting} onClick={beginTagEditing}>Edit Tags</Button>}
          {adminMode && tagEditing && <><Button size="sm" disabled={!changedTagEntries.length || savingTags} onClick={() => setSaveTagsConfirmOpen(true)}>Save</Button><Button size="sm" variant="outline" disabled={savingTags} onClick={cancelTagEditing}>Cancel</Button></>}
          <div className="relative"><Button size="sm" type="button" variant="outline" onClick={() => setColumnsOpen((value) => !value)} aria-expanded={columnsOpen}><Columns3 className="h-4 w-4" />Columns</Button>{columnsOpen && <div className="absolute right-0 z-50 mt-2 w-56 rounded-md border bg-background p-3 shadow-lg"><div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Visible columns</div><div className="space-y-2">{COLUMN_OPTIONS.map((option) => <label key={option.id} className="flex items-center gap-2 text-sm"><Checkbox checked={visibleColumns.includes(option.id)} onCheckedChange={(checked) => { if (checked || visibleColumns.length > 1) toggleColumn(option.id); }} /><span>{option.label}</span></label>)}</div><Button type="button" size="sm" variant="ghost" className="mt-2 w-full" onClick={() => setVisibleColumns(adminMode ? DEFAULT_ADMIN_COLUMNS : DEFAULT_COLUMNS)}>Defaults</Button></div>}</div>
        </div>
      </CardHeader>
    </Card>

    {adminMode && tagEditing && <div className="rounded-md border bg-card px-3 py-3" role="status">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div className="text-sm font-medium">Tag editing enabled.</div>
        <div className="text-xs text-muted-foreground">{selectedCharacters.length} checked character{selectedCharacters.length === 1 ? '' : 's'}</div>
      </div>
      {selectedCharacters.length ? <div>
        <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Common tags</div>
        <TokenField value={commonSelectedTags} onChange={updateCommonTags} allowedTokens={availableTags} placeholder="Add common tag" ariaLabel="Common tags for checked characters" />
        <p className="mt-1 text-xs text-muted-foreground">Adding a common tag adds it to every checked character. Removing one deletes it from every checked character.</p>
      </div> : <p className="text-xs text-muted-foreground">Check one or more characters to edit common tags.</p>}
    </div>}

    {(message || error) && <div className={`rounded-md border px-3 py-2 text-sm ${error ? 'border-red-300 bg-red-50 text-red-800' : 'bg-card text-muted-foreground'}`} role="status">{error || message}</div>}

    <div className={`sticky ${adminMode ? 'top-[44px]' : 'top-14'} z-40 space-y-2 border-b bg-background/95 py-2 backdrop-blur lg:hidden`}>
      <div className="flex items-center gap-2">
        <Select value={mobileColumn} onValueChange={(value) => chooseMobileColumn(value as ColumnId)}><SelectTrigger className="min-w-0 flex-1" aria-label="Active Library column"><SelectValue /></SelectTrigger><SelectContent>{COLUMN_OPTIONS.filter((option) => visibleColumns.includes(option.id)).map((option) => <SelectItem key={option.id} value={option.id}>{option.label}</SelectItem>)}</SelectContent></Select>
        {mobileSortColumn && <Button type="button" size="icon" variant="outline" onClick={() => setSort((current) => current.column === mobileSortColumn ? { ...current, direction: current.direction === 'asc' ? 'desc' : 'asc' } : { column: mobileSortColumn, direction: mobileSortColumn === 'updated' ? 'desc' : 'asc' })} aria-label={`Sort ${sort.direction === 'asc' ? 'descending' : 'ascending'}`}>{sort.column === mobileSortColumn && sort.direction === 'desc' ? <ArrowDown className="h-4 w-4" /> : <ArrowUp className="h-4 w-4" />}</Button>}
        <Button type="button" size="icon" variant={mobileFiltersOpen ? 'default' : 'outline'} onClick={() => setMobileFiltersOpen((value) => !value)} aria-label="Show Library filters" aria-expanded={mobileFiltersOpen}><SlidersHorizontal className="h-4 w-4" /></Button>
        <span className="whitespace-nowrap text-xs text-muted-foreground">{visibleRows.length} shown</span>
      </div>
      {MobilePrimaryFilter() && <div className="flex gap-2">{MobilePrimaryFilter()}</div>}
      {mobileFiltersOpen && <div className="grid gap-2 rounded-lg border bg-card p-3">{isVisible('name') && mobileColumn !== 'name' && <Input value={filters.name} onChange={(event) => setFilter('name', event.target.value)} placeholder="Character Name" aria-label="Filter by character name" />}{isVisible('tags') && mobileColumn !== 'tags' && <TokenField value={filters.tags} onChange={(tags) => setFilters((current) => ({ ...current, tags }))} allowedTokens={filterTagOptions} placeholder="Add tag filter" ariaLabel="Filter by tags" />}{isVisible('ancestry') && mobileColumn !== 'ancestry' && <Input value={filters.ancestry} onChange={(event) => setFilter('ancestry', event.target.value)} placeholder="Ancestry" aria-label="Filter by ancestry" />}{isVisible('profession') && mobileColumn !== 'profession' && <Input value={filters.profession} onChange={(event) => setFilter('profession', event.target.value)} placeholder="Profession" aria-label="Filter by profession" />}{isVisible('filename') && mobileColumn !== 'filename' && <Input value={filters.filename} onChange={(event) => setFilter('filename', event.target.value)} placeholder="Filename" aria-label="Filter by filename" />}{anyFilters && <Button variant="ghost" size="sm" onClick={() => setFilters(EMPTY_FILTERS)}>Clear all filters</Button>}</div>}
    </div>

    <div className="space-y-3 lg:hidden">{visibleRows.map(({ entry, ancestry: ancestryValue, profession: professionValue }) => <article key={entry.idName} className="rounded-lg border bg-card p-3 shadow-sm">{adminMode && <label className="mb-3 flex items-center gap-2 border-b pb-2 text-sm"><Checkbox checked={selectedIds.has(entry.idName)} onCheckedChange={(checked) => toggleSelected(entry.idName, checked === true)} /><span>Select character</span></label>}<div className="flex gap-3">{isVisible('portrait') && <img src={entry.thumbnailUrl ? `${entry.thumbnailUrl}?v=${encodeURIComponent(entry.updatedAt)}` : '/character-creator/img/portrait-placeholder.png'} alt="" className="h-20 w-24 shrink-0 rounded border object-cover" />}<div className="min-w-0 flex-1">{isVisible('name') && <><h3 className="font-semibold">{entry.name || 'Unnamed character'}</h3>{entry.properName && entry.properName !== entry.name && <p className="text-xs text-muted-foreground">{entry.properName}</p>}</>}{isVisible('ancestry') && <p className="mt-2 text-sm">{ancestryValue}</p>}{isVisible('profession') && <p className="text-sm">{professionValue}</p>}{isVisible('tags') && <div className="mt-2">{adminMode && tagEditing ? <TokenField value={pendingTags[entry.idName] ?? sortedTags(entry)} onChange={(tags) => setPendingTags((current) => ({ ...current, [entry.idName]: tags }))} allowedTokens={availableTags} ariaLabel={`Tags for ${entry.name || entry.idName}`} /> : <div className="flex flex-wrap gap-1">{displayTags(entry).map((tag) => <span key={tag} className="rounded-full border bg-muted px-2 py-0.5 text-[11px]">{tag}</span>)}{!displayTags(entry).length && <span className="text-xs text-muted-foreground">No tags</span>}</div>}</div>}</div></div><dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 border-t pt-3 text-xs">{isVisible('temperance') && <><dt className="text-muted-foreground">Temperance</dt><dd>{temperanceText(entry)}</dd></>}{isVisible('updated') && <><dt className="text-muted-foreground">Timestamp</dt><dd><span>{updatedTimestamp(entry.updatedAt).date}</span> <span className="whitespace-nowrap">{updatedTimestamp(entry.updatedAt).time}</span></dd></>}{isVisible('filename') && <><dt className="text-muted-foreground">Filename</dt><dd className="truncate font-mono" title={entry.idName}>{entry.idName}</dd></>}</dl>{loadEnabled && <><Button className="mt-3 w-full" size="sm" onClick={() => void open(entry.idName)}>Load character</Button><div className="mt-2">{archiveButton(entry)}</div>{entry.versionCount && entry.versionCount > 1 ? <div className="mt-2 overflow-hidden rounded-md border">{versionAccordion(entry)}</div> : null}</>}</article>)}{!visibleRows.length && <div className="rounded-lg border p-10 text-center text-muted-foreground">{showArchived ? 'No archived files match these filters.' : characters.length ? 'No active files match these filters.' : 'No saved characters.'}</div>}</div>

    <div role="table" aria-label="Saved characters" className="hidden rounded-lg border lg:block">
      <div role="rowgroup" className={`sticky ${adminMode ? 'top-[44px]' : 'top-14'} z-40 bg-background/95 shadow-sm backdrop-blur`}>
        <div role="row" className="grid items-center" style={{ gridTemplateColumns: desktopGridTemplate }}>
          {adminMode && <div role="columnheader" className="p-3"><Checkbox checked={allVisibleSelected} onCheckedChange={(checked) => toggleVisibleSelection(checked === true)} aria-label="Select all visible characters" /></div>}
          {isVisible('portrait') && <div role="columnheader" className="p-3 font-semibold">Portrait</div>}
          {isVisible('name') && <div role="columnheader" className="p-3"><SortHeader column="name">Character Name</SortHeader></div>}
          {isVisible('tags') && <div role="columnheader" className="p-3"><SortHeader column="tags">Tags</SortHeader></div>}
          {isVisible('temperance') && <div role="columnheader" className="p-3"><SortHeader column="temperance">Temperance</SortHeader></div>}
          {isVisible('ancestry') && <div role="columnheader" className="p-3"><SortHeader column="ancestry">Ancestry</SortHeader></div>}
          {isVisible('profession') && <div role="columnheader" className="p-3"><SortHeader column="profession">Profession</SortHeader></div>}
          {isVisible('updated') && <div role="columnheader" className="p-3"><SortHeader column="updated">Timestamp</SortHeader></div>}
          {isVisible('filename') && <div role="columnheader" className="p-3"><SortHeader column="filename">Filename</SortHeader></div>}
          {loadEnabled && <div role="columnheader" />}
        </div>
        <div role="row" className="grid items-top border-t" style={{ gridTemplateColumns: desktopGridTemplate }}>
          {adminMode && <div role="columnheader" className="p-2" />}
          {isVisible('portrait') && <div role="columnheader" className="p-2" />}
          {isVisible('name') && <div role="columnheader" className="p-2"><Input value={filters.name} onChange={(event) => setFilter('name', event.target.value)} placeholder="Filter name" aria-label="Filter by character name" className="h-8 bg-background font-normal" /></div>}
          {isVisible('tags') && <div role="columnheader" className="p-2"><TokenField value={filters.tags} onChange={(tags) => setFilters((current) => ({ ...current, tags }))} allowedTokens={filterTagOptions} placeholder="Add tag filter" ariaLabel="Filter by tags" /></div>}
          {isVisible('temperance') && <div role="columnheader" className="p-2" />}
          {isVisible('ancestry') && <div role="columnheader" className="p-2"><Input value={filters.ancestry} onChange={(event) => setFilter('ancestry', event.target.value)} placeholder="Filter ancestry" aria-label="Filter by ancestry" className="h-8 bg-background font-normal" /></div>}
          {isVisible('profession') && <div role="columnheader" className="p-2"><Input value={filters.profession} onChange={(event) => setFilter('profession', event.target.value)} placeholder="Filter profession" aria-label="Filter by profession" className="h-8 bg-background font-normal" /></div>}
          {isVisible('updated') && <div role="columnheader" className="p-2" />}
          {isVisible('filename') && <div role="columnheader" className="p-2"><Input value={filters.filename} onChange={(event) => setFilter('filename', event.target.value)} placeholder="Filename" aria-label="Filter by filename" className="h-8 bg-background font-normal" /></div>}
          {loadEnabled && <div role="columnheader" className="p-2 text-right">{anyFilters && <Button variant="ghost" size="sm" onClick={() => setFilters(EMPTY_FILTERS)}>Clear</Button>}</div>}
        </div>
      </div>
      <div role="rowgroup">
        {visibleRows.map(({ entry, ancestry: ancestryValue, profession: professionValue }) => <Fragment key={entry.idName}>
          <div role="row" className="grid items-start border-t hover:bg-muted/30" style={{ gridTemplateColumns: desktopGridTemplate }}>
            {adminMode && <div role="cell" className="p-3"><Checkbox checked={selectedIds.has(entry.idName)} onCheckedChange={(checked) => toggleSelected(entry.idName, checked === true)} aria-label={`Select ${entry.name || entry.idName}`} /></div>}
            {isVisible('portrait') && <div role="cell" className="p-2"><img src={entry.thumbnailUrl ? `${entry.thumbnailUrl}?v=${encodeURIComponent(entry.updatedAt)}` : '/character-creator/img/portrait-placeholder.png'} alt="" className="h-16 w-20 rounded border object-cover" /></div>}
            {isVisible('name') && <div role="cell" className="min-w-0 p-3 font-medium"><span className="block truncate">{entry.name || '—'}</span>{entry.properName && entry.properName !== entry.name && <span className="block truncate text-xs font-normal text-muted-foreground">{entry.properName}</span>}</div>}
            {isVisible('tags') && <div role="cell" className="min-w-0 p-3">{adminMode && tagEditing ? <TokenField value={pendingTags[entry.idName] ?? sortedTags(entry)} onChange={(tags) => setPendingTags((current) => ({ ...current, [entry.idName]: tags }))} allowedTokens={availableTags} ariaLabel={`Tags for ${entry.name || entry.idName}`} /> : <div className="flex flex-wrap gap-1">{displayTags(entry).map((tag) => <span key={tag} className="rounded-full border bg-muted px-2 py-0.5 text-[10px]">{tag}</span>)}{!displayTags(entry).length && <span className="text-xs text-muted-foreground">—</span>}</div>}</div>}
            {isVisible('temperance') && <div role="cell" className="p-3 text-sm tabular-nums">{temperanceText(entry)}</div>}
            {isVisible('ancestry') && <div role="cell" className="min-w-0 p-3 text-sm">{ancestryValue}</div>}
            {isVisible('profession') && <div role="cell" className="min-w-0 p-3 text-sm">{professionValue}</div>}
            {isVisible('updated') && <div role="cell" className="p-3 text-xs text-muted-foreground"><span className="block">{updatedTimestamp(entry.updatedAt).date}</span><span className="block whitespace-nowrap">{updatedTimestamp(entry.updatedAt).time}</span></div>}
            {isVisible('filename') && <div role="cell" className="min-w-0 break-all p-3 font-mono text-[11px]">{entry.idName}</div>}
            {loadEnabled && <div role="cell" className="flex flex-col gap-2 p-2"><Button size="sm" onClick={() => void open(entry.idName)}>Load</Button>{archiveButton(entry)}</div>}
          </div>
          {loadEnabled && entry.versionCount && entry.versionCount > 1 && <div role="row" className="border-t bg-muted/10"><div role="cell" className="w-full">{versionAccordion(entry)}</div></div>}
        </Fragment>)}
        {!visibleRows.length && <div className="p-10 text-center text-muted-foreground">{showArchived ? 'No archived files match these filters.' : characters.length ? 'No active files match these filters.' : 'No saved characters.'}</div>}
      </div>
    </div>

    {adminMode && <iframe ref={exportFrame} title="Character PDF renderer" src="/character-creator/index.html?embed=1&batch=1" onLoad={() => { exportFrameReady.current = true; }} className="pointer-events-none fixed -left-[10000px] top-0 h-[1576px] w-[1201px] opacity-0" aria-hidden="true" tabIndex={-1} />}
    {promotion && <ConfirmDialog open title="Make this version primary?" confirmLabel="Make primary" busy={promoting}
      onCancel={() => setPromotion(null)} onConfirm={() => void makePrimary()}>
      <p><strong>{promotion.version.name}</strong> from {new Date(promotion.version.updatedAt).toLocaleString()} will load by default. The previous primary stays in saved history.</p>
    </ConfirmDialog>}
    <ConfirmDialog open={saveTagsConfirmOpen} title="Update character tags?" busy={savingTags} onCancel={() => setSaveTagsConfirmOpen(false)} onConfirm={() => void saveTagUpdates()}><p>Update Library tags for {changedTagEntries.length} character{changedTagEntries.length === 1 ? '' : 's'}? Other character data will not be changed.</p></ConfirmDialog>
    <ConfirmDialog open={exportConfirmOpen} title="Export selected characters" confirmLabel="Proceed" busy={exporting} onCancel={() => setExportConfirmOpen(false)} onConfirm={() => void exportSelectedCharacters()}><p>Build one multi-page PDF containing the front and back sheets for {selectedIds.size} selected character{selectedIds.size === 1 ? '' : 's'}, ordered alphanumerically by character name.</p></ConfirmDialog>
  </div>;
}
