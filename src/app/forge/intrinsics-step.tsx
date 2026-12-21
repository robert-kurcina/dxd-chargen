'use client';

import { TriangleAlert as AlteredIcon } from 'lucide-react';
import ContextHelp from '@/components/context-help';

import FieldChange from '@/app/forge/field-change';
import { useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import { Check, ChevronDown, ChevronUp, Minus, Plus } from 'lucide-react';

import { useWorkspace } from '../(workspace)/workspace-provider';
import { LINEAGE_EXAMPLE_FILES, GROUP_HOLOTYPE_FILES } from '@/lib/lineage-images';
import type { StaticData } from '@/data';
import { makeCatalogId } from '@/data/catalog-policy';
import { generateLockedStep, withCharacterRandom, workspaceCreationContext } from '@/lib/rules/preset-generation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import SuspenseSpinner from '@/components/suspense-spinner';
import { isLegacyImportedCharacter, type CharacterDraft, type SourcedSelection } from '@/lib/character-draft';
import { getAttributeDm } from '@/lib/character-logic';
import {
  ROLLED_ATTRIBUTES,
  editImportedAttributes,
  editImportedWealth,
  editImportedZed,
  affinityCandidates,
  candidateAttributeValues,
  zedBreakdown,
  getFinalAttributeValue,
  hasAllRolledAttributes,
  getLineageName,
  getPurchasedAttributeIncrease,
  getSpeciesChoice,
  getTradePackage,
  getTradeSpecialization,
  maximumTradeRank,
  nonPlayerAdjustmentsForAttribute,
  STRIFE_PAIRINGS,
  getStrifePairing,
  strifeParents,
  rawRollCosts,
  POINT_BUY_BUDGET,
  purchasedAttributeSkillpointCost,
  setAttributeBaseValues,
  setPurchasedAttributeIncrease,
  syncIntrinsics,
  totalPurchasedAttributeIncreases,
  tradeCandidacy,
  wealthBreakdown,
  wealthTitle,
  zedPurchaseSkillpointCost,
  type RolledAttribute,
} from '@/lib/rules/intrinsics';
import { personalWealthGp } from '@/lib/rules/utilities';
import { cn, formatNumberWithCommas } from '@/lib/utils';

type IntrinsicsStepProps = {
  editing?: boolean;
  stepValue: string;
  data: StaticData;
  draft: CharacterDraft;
  setDraft: Dispatch<SetStateAction<CharacterDraft>>;
};

type ChoiceCardProps = {
  selected: boolean;
  title: string;
  subtitle?: string;
  meta?: string;
  warning?: boolean;
  disabled?: boolean;
  onClick: () => void;
};

function ChoiceCard({ selected, title, subtitle, meta, warning, disabled, onClick }: ChoiceCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={cn(
        'relative rounded-lg border p-3 text-left transition-colors hover:bg-muted/60',
        selected && 'border-primary bg-primary/5 ring-1 ring-primary',
        warning && !selected && 'border-amber-300',
        disabled && 'cursor-not-allowed opacity-50 hover:bg-transparent',
      )}
    >
      {selected && (
        <span className="absolute right-2 top-2 rounded-full bg-primary p-0.5 text-primary-foreground">
          <Check className="h-3 w-3" />
        </span>
      )}
      <div className="pr-6 font-medium">{title}</div>
      {subtitle && <div className="mt-1 text-xs text-muted-foreground">{subtitle}</div>}
      {meta && <div className="mt-2 text-xs font-medium">{meta}</div>}
    </button>
  );
}

function formatSigned(value: number) {
  return `${value >= 0 ? '+' : ''}${value}`;
}

function ExampleToggle({ checked, onCheckedChange }: { checked: boolean; onCheckedChange: (checked: boolean) => void }) {
  return (
    <label className="flex items-start gap-3 rounded-lg border p-3">
      <Checkbox checked={checked} onCheckedChange={(value) => onCheckedChange(Boolean(value))} />
      <span className="font-medium">Show Examples</span>
    </label>
  );
}

export function PeopleExample({ src, label }: { src: string; label: string }) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <figure className="overflow-hidden rounded-lg border bg-muted/20 p-2">
      <div className="relative min-h-[180px]">
        {!loaded && !failed && <SuspenseSpinner label={`Loading ${label} examples…`} className="absolute inset-0" />}
        <img src={src} alt={`${label} examples`} loading="lazy" onLoad={() => setLoaded(true)} onError={() => setFailed(true)} className={`h-auto max-h-[36rem] w-full object-contain ${loaded ? '' : 'invisible'}`} />
        {failed && <div className="flex min-h-[180px] items-center justify-center text-xs text-muted-foreground">Example image unavailable.</div>}
      </div>
      <figcaption className="px-1 pt-2 text-center text-xs text-muted-foreground">{label}</figcaption>
    </figure>
  );
}

function SpeciesStep({ data, draft, setDraft }: Omit<IntrinsicsStepProps, 'stepValue'>) {
  const [showSpeciesExamples, setShowSpeciesExamples] = useState(false);
  const [showGroupExamples, setShowGroupExamples] = useState(false);
  const [showLineageExamples, setShowLineageExamples] = useState(false);
  const choice = getSpeciesChoice(draft, data);
  const selectedFamily = data.species.find((family) => family.catalogId === draft.intrinsics.speciesFamilyId) ?? choice?.family ?? null;
  const selectedGroup = choice?.group ?? null;
  const selectedLineage = getLineageName(draft, data);
  const biological = draft.proficiencies.granted.filter((item) => item.source === 'species' || item.source === 'lineage' || item.sourceDetail === 'Genetically Female');
  const heritageKeys = new Set(draft.proficiencies.granted.filter((item) => item.source === 'heritage').map((item) => item.name.replace(/\s+X$/, '').split(' > ')[0].toLowerCase()));
  const formatCapability = (item: SourcedSelection) => `${item.name.replace(/\s+X$/, '')}${(item.level ?? 1) > 1 ? ` ${item.level}` : ''}${item.specialization ? ` > ${item.specialization}` : ''}`;
  const speciesAdjustmentBadges = [...ROLLED_ATTRIBUTES, 'MOV', 'ZED'].flatMap((attribute) =>
    nonPlayerAdjustmentsForAttribute(attribute, draft, data)
      .filter((adjustment) => ['species', 'lineage'].includes(adjustment.source) || adjustment.sourceDetail === 'Genetically Female')
      .map((adjustment) => `${attribute} ${formatSigned(adjustment.amount)} (${adjustment.sourceDetail})`),
  );
  const strifePairing = getStrifePairing(draft);
  const parents = strifeParents(draft);
  const groupByName = (name: string) => data.species.flatMap((family) => family.groups).find((group) => group.name === name);
  const chooseStrifePairing = (pairingId: string) => {
    const pairing = STRIFE_PAIRINGS.find((item) => item.id === pairingId);
    if (!pairing) return;
    const primary = groupByName(pairing.groups[0]);
    setDraft((current) => withCharacterRandom(current, data, (candidate, random) => {
      const rolls = Object.fromEntries([...ROLLED_ATTRIBUTES, 'MOV', 'ZED'].map((attribute) => [attribute, 1 + Math.floor(random() * 6)]));
      return syncIntrinsics({ ...candidate, intrinsics: { ...candidate.intrinsics, childOfStrife: true, strifePairingId: pairing.id, strifeFatherLineageId: null, strifeMotherLineageId: null, strifeAttributeRolls: rolls, strifeBonusParent: random() < 0.5 ? 'father' : 'mother', speciesFamilyId: makeCatalogId('species-family', 'Humaniki'), speciesId: primary?.catalogId ?? null, lineageId: null }, background: { ...candidate.background, ageYears: null } }, data);
    }));
  };
  const setParentLineage = (role: 'father' | 'mother', lineage: string) => setDraft((current) => syncIntrinsics({ ...current, intrinsics: { ...current.intrinsics, [role === 'father' ? 'strifeFatherLineageId' : 'strifeMotherLineageId']: makeCatalogId('lineage', lineage) } }, data));
  const lineageNameForId = (lineageId: string | null) => lineageId
    ? data.species.flatMap((family) => family.groups).flatMap((group) => group.lineages).find((lineage) => makeCatalogId('lineage', lineage) === lineageId) ?? null
    : null;
  const exampleLineages = draft.intrinsics.childOfStrife
    ? [lineageNameForId(draft.intrinsics.strifeFatherLineageId), lineageNameForId(draft.intrinsics.strifeMotherLineageId)].filter((lineage): lineage is string => Boolean(lineage))
    : selectedLineage ? [selectedLineage] : [];
  const exampleGroups = [...new Set(
    draft.intrinsics.childOfStrife && parents
      ? [parents.fatherGroup, parents.motherGroup]
      : selectedGroup ? [selectedGroup.name] : [],
  )];

  const chooseFamily = (familyId: string) => {
    const family = data.species.find((entry) => entry.catalogId === familyId);
    if (!family?.selectable) return;
    setDraft((current) => syncIntrinsics({ ...current, intrinsics: { ...current.intrinsics, speciesFamilyId: familyId, speciesId: null, lineageId: null }, background: { ...current.background, ageYears: null } }, data));
  };
  const chooseGroup = (groupId: string) => {
    if (!selectedFamily?.selectable) return;
    const group = selectedFamily.groups.find((entry) => entry.catalogId === groupId);
    if (!group?.selectable) return;
    setDraft((current) => syncIntrinsics({ ...current, intrinsics: { ...current.intrinsics, speciesFamilyId: selectedFamily.catalogId, speciesId: groupId, lineageId: null, strifeFatherLineageId: current.intrinsics.strifeMixedLineage ? null : current.intrinsics.strifeFatherLineageId, strifeMotherLineageId: current.intrinsics.strifeMixedLineage ? null : current.intrinsics.strifeMotherLineageId }, background: { ...current.background, ageYears: null } }, data));
  };
  return <div className="space-y-6">
    <section className="space-y-3">
      <div><h3 className="font-semibold">Species</h3><p className="text-xs text-muted-foreground">Canonical hierarchy: Species → Ancestral Group → Lineage. Cherigili, Kriket, and Stonefolk are visible but unavailable for character creation in this build.</p></div>
      <ExampleToggle checked={showSpeciesExamples} onCheckedChange={setShowSpeciesExamples} />
      {showSpeciesExamples && <PeopleExample src="/api/data-assets/peoples/humaniki-heights.png" label="Humaniki Species height examples" />}
      <div className="grid gap-2 sm:grid-cols-3">{data.species.map((family) => <button key={family.catalogId} type="button" disabled={!family.selectable} aria-pressed={selectedFamily?.catalogId === family.catalogId} onClick={() => chooseFamily(family.catalogId)} className={cn('rounded-lg border p-3 text-left', selectedFamily?.catalogId === family.catalogId && 'border-primary bg-primary/5 ring-1 ring-primary', !family.selectable && 'cursor-not-allowed opacity-50')}><div className="font-medium">{family.displayName}</div><div className="mt-1 text-xs text-muted-foreground">{family.groups.length} Group{family.groups.length === 1 ? '' : 's'}{!family.selectable ? ' • unavailable' : ''}</div></button>)}</div>
      <label className="flex items-start gap-3 rounded-lg border p-3"><Checkbox checked={draft.intrinsics.childOfStrife} onCheckedChange={(checked) => setDraft((current) => syncIntrinsics({ ...current, intrinsics: { ...current.intrinsics, childOfStrife: Boolean(checked), speciesFamilyId: checked ? makeCatalogId('species-family', 'Humaniki') : current.intrinsics.speciesFamilyId, strifeMixedLineage: checked ? current.intrinsics.strifeMixedLineage : false, strifePairingId: checked ? current.intrinsics.strifePairingId : null, strifeFatherLineageId: checked ? current.intrinsics.strifeFatherLineageId : null, strifeMotherLineageId: checked ? current.intrinsics.strifeMotherLineageId : null } }, data))} /><span><span className="block font-medium">Child of Strife</span><span className="text-xs text-muted-foreground">Use a viable mixed Humaniki parent pairing from the inter-species guidelines.</span></span></label>
      {draft.intrinsics.childOfStrife && <label className="flex items-start gap-3 rounded-lg border p-3"><Checkbox checked={draft.intrinsics.strifeMotherFirst} onCheckedChange={(checked) => setDraft((current) => ({ ...current, intrinsics: { ...current.intrinsics, strifeMotherFirst: Boolean(checked), strifeFatherLineageId: current.intrinsics.strifeMotherLineageId, strifeMotherLineageId: current.intrinsics.strifeFatherLineageId } }))} /><span><span className="block font-medium">Mother–Father</span><span className="text-xs text-muted-foreground">Reverse which ancestral group supplies the mother and father.</span></span></label>}
      {draft.intrinsics.childOfStrife && <label className="flex items-start gap-3 rounded-lg border p-3"><Checkbox checked={draft.intrinsics.strifeMixedLineage} onCheckedChange={(checked) => setDraft((current) => syncIntrinsics({ ...current, intrinsics: { ...current.intrinsics, strifeMixedLineage: Boolean(checked), strifePairingId: checked ? null : current.intrinsics.strifePairingId, strifeFatherLineageId: null, strifeMotherLineageId: null, speciesId: checked ? current.intrinsics.speciesId : null, lineageId: null }, background: { ...current.background, ageYears: null } }, data))} /><span><span className="block font-medium">Mixed Lineage</span><span className="text-xs text-muted-foreground">Both parents share one Ancestral Group but come from different Lineages.</span></span></label>}
    </section>
    {draft.intrinsics.childOfStrife ? <>
      <section className="space-y-3"><h3 className="font-semibold">Ancestral Group</h3><div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{draft.intrinsics.strifeMixedLineage ? selectedFamily?.groups.map((group) => <ChoiceCard key={group.catalogId} selected={draft.intrinsics.speciesId === group.catalogId} title={group.name} subtitle={`${group.lineages.length} Lines${!group.selectable ? ' • unavailable' : ''}`} disabled={!group.selectable} onClick={() => chooseGroup(group.catalogId)} />) : STRIFE_PAIRINGS.map((pairing) => <ChoiceCard key={pairing.id} selected={strifePairing?.id === pairing.id} title={pairing.exonym} subtitle={`${pairing.meaning} • ${draft.intrinsics.strifeMotherFirst ? `${pairing.groups[0]} mother, ${pairing.groups[1]} father` : `${pairing.groups[0]} father, ${pairing.groups[1]} mother`}`} onClick={() => chooseStrifePairing(pairing.id)} />)}</div><ExampleToggle checked={showGroupExamples} onCheckedChange={setShowGroupExamples} />{showGroupExamples && (exampleGroups.length ? <div className="grid gap-3 xl:grid-cols-2">{exampleGroups.map((groupName) => GROUP_HOLOTYPE_FILES[groupName] ? <PeopleExample key={groupName} src={`/api/data-assets/peoples/${GROUP_HOLOTYPE_FILES[groupName]}`} label={`${groupName} holotype`} /> : null)}</div> : <p className="text-sm text-muted-foreground">Choose an Ancestral Group to show its holotype.</p>)}</section>
      {parents && <section className="space-y-4"><h3 className="font-semibold">Lineage / Line</h3>{([['Father', parents.fatherGroup, draft.intrinsics.strifeFatherLineageId, draft.intrinsics.strifeMotherLineageId], ['Mother', parents.motherGroup, draft.intrinsics.strifeMotherLineageId, draft.intrinsics.strifeFatherLineageId]] as const).map(([role, groupName, selectedId, otherId]) => <div key={role} className="space-y-2"><h4 className="text-sm font-semibold">{role} — {groupName}</h4><div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{groupByName(groupName)?.lineages.map((lineage) => { const id = makeCatalogId('lineage', lineage); const sameLineage = draft.intrinsics.strifeMixedLineage && otherId === id; return <ChoiceCard key={`${role}-${lineage}`} selected={selectedId === id} disabled={sameLineage} title={lineage} subtitle={sameLineage ? 'Already selected for the other parent' : undefined} onClick={() => setParentLineage(role.toLowerCase() as 'father' | 'mother', lineage)} />; })}</div></div>)}<ExampleToggle checked={showLineageExamples} onCheckedChange={setShowLineageExamples} />{showLineageExamples && (exampleLineages.length ? <div className="grid gap-3 xl:grid-cols-2">{exampleLineages.map((lineage) => LINEAGE_EXAMPLE_FILES[lineage] ? <PeopleExample key={lineage} src={`/api/data-assets/peoples/${LINEAGE_EXAMPLE_FILES[lineage]}`} label={lineage} /> : null)}</div> : <p className="text-sm text-muted-foreground">Choose the Father and Mother Lineages to show their examples.</p>)}</section>}
    </> : <>
      {selectedFamily && <section className="space-y-3"><h3 className="font-semibold">Ancestral Group</h3><div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{selectedFamily.groups.map((group) => <ChoiceCard key={group.catalogId} selected={draft.intrinsics.speciesId === group.catalogId} title={group.name} subtitle={`${group.lineages.length} Lines${!group.selectable ? ' • unavailable' : ''}`} disabled={!group.selectable} onClick={() => chooseGroup(group.catalogId)} />)}</div><ExampleToggle checked={showGroupExamples} onCheckedChange={setShowGroupExamples} />{showGroupExamples && (exampleGroups.length ? <div className="grid gap-3">{exampleGroups.map((groupName) => GROUP_HOLOTYPE_FILES[groupName] ? <PeopleExample key={groupName} src={`/api/data-assets/peoples/${GROUP_HOLOTYPE_FILES[groupName]}`} label={`${groupName} holotype`} /> : null)}</div> : <p className="text-sm text-muted-foreground">Choose an Ancestral Group to show its holotype.</p>)}</section>}
      {selectedGroup && <section className="space-y-3"><h3 className="font-semibold">Lineage / Line</h3><div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{selectedGroup.lineages.map((lineage) => { const id = makeCatalogId('lineage', lineage); return <ChoiceCard key={id} selected={draft.intrinsics.lineageId === id} title={lineage} onClick={() => setDraft((current) => syncIntrinsics({ ...current, intrinsics: { ...current.intrinsics, lineageId: id } }, data))} />; })}</div><ExampleToggle checked={showLineageExamples} onCheckedChange={setShowLineageExamples} />{showLineageExamples && (selectedLineage && LINEAGE_EXAMPLE_FILES[selectedLineage] ? <PeopleExample src={`/api/data-assets/peoples/${LINEAGE_EXAMPLE_FILES[selectedLineage]}`} label={`${selectedGroup.name}, ${selectedLineage}`} /> : <p className="text-sm text-muted-foreground">Choose a Lineage to show its examples.</p>)}</section>}
    </>}
    {selectedGroup && <div className="rounded-lg border bg-muted/20 p-4"><div><div className="font-medium">Granted Species / Group / Lineage capabilities</div><div className="text-xs text-muted-foreground">Underlining marks overlap with Granted Heritage capabilities.</div></div><div className="mt-3 text-sm leading-relaxed">{biological.length ? [...biological].sort((a,b) => a.name.localeCompare(b.name)).map((item, index) => { const overlap = heritageKeys.has(item.name.replace(/\s+X$/, '').split(' > ')[0].toLowerCase()); return <span key={`${item.id}-${index}`} className={cn(overlap && 'underline decoration-2 underline-offset-2')}>{index ? ', ' : ''}{formatCapability(item)}</span>; }) : 'Choose Group and Lineage.'}</div>{speciesAdjustmentBadges.length > 0 && <div className="mt-3 flex flex-wrap gap-1">{speciesAdjustmentBadges.map((label) => <Badge key={label} variant="secondary">{label}</Badge>)}</div>}</div>}
  </div>;
}



function baseValues(draft: CharacterDraft) {
  return Object.fromEntries(ROLLED_ATTRIBUTES.map((attribute) => [
    attribute,
    draft.intrinsics.attributes.find((entry) => entry.name === attribute)?.base ?? 7,
  ])) as Record<RolledAttribute, number>;
}

function EditMarker({ label, original, value }: { label: string; original: unknown; value: unknown }) {
  if (original === undefined || original === value) return null;
  const description = `${label} was ${original ?? 'not recorded'}, now ${value ?? 'not recorded'}`;
  return <span role="img" title={description} aria-label={description} className="ml-1 text-xs text-amber-700 dark:text-amber-400">
    {typeof value === 'number' && typeof original === 'number' && value < original ? '\u25bc' : '\u25b2'}
  </span>;
}

function AttributeRows({ data, draft, setDraft, editing }: Omit<IntrinsicsStepProps, 'stepValue'>) {
  const { attributeBaseline: baseline } = useWorkspace();
  const previousAge = baseline?.ageGroup && baseline.ageGroup !== draft.background.ageGroup
    ? { ...draft, background: { ...draft.background, ageGroup: baseline.ageGroup } }
    : null;
  const imported = draft.intrinsics.attributeMethod === 'imported';
  const purchasedTotal = totalPurchasedAttributeIncreases(draft);
  const purchasedSkillpoints = purchasedAttributeSkillpointCost(draft, data);
  const method = draft.intrinsics.attributeMethod;
  const values = baseValues(draft);
  const { costs, total, unpriced } = rawRollCosts(draft, data);
  const estimated = ROLLED_ATTRIBUTES.filter(name => {
    const row = draft.intrinsics.attributes.find(item => item.name === name);
    return row?.recordedValue == null || row.recordedValueEstimated;
  });
  const remaining = POINT_BUY_BUDGET - total;
  const locks = new Set(workspaceCreationContext(draft).locks);
  const originalRolls = draft.designOverrides?.enabled
    ? draft.designOverrides.fields['intrinsics.attributes']?.value as CharacterDraft['intrinsics']['attributes'] | undefined : undefined;

  const swap = (index: number, direction: -1 | 1) => {
    const other = index + direction;
    if (other < 0 || other >= ROLLED_ATTRIBUTES.length) return;
    const next = { ...values };
    const left = ROLLED_ATTRIBUTES[index];
    const right = ROLLED_ATTRIBUTES[other];
    [next[left], next[right]] = [next[right], next[left]];
    setDraft((current) => syncIntrinsics(setAttributeBaseValues(
      current,
      current.intrinsics.attributeMethod,
      next,
      current.intrinsics.attributeArrayId,
    ), data));
  };

  const changeRoll = (attribute: RolledAttribute, delta: number) => {
    const next = { ...values, [attribute]: values[attribute] + delta };
    setDraft(current => syncIntrinsics(setAttributeBaseValues(current, method, next, current.intrinsics.attributeArrayId), data));
  };

  const changePurchased = (attribute: RolledAttribute, delta: number) => {
    setDraft((current) => {
      const currentIncrease = getPurchasedAttributeIncrease(attribute, current);
      return syncIntrinsics(setPurchasedAttributeIncrease(current, attribute, currentIncrease + delta), data);
    });
  };

  return (
    <div className="space-y-4">
      {!imported && (
      <div className="space-y-1 rounded-lg border bg-muted/30 p-3 text-sm" role="status" aria-live="polite">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">Raw roll Skillpoint equivalent</span>
          {unpriced.length ? <Badge variant="outline">{total} subtotal, {costs.size}/9 priced</Badge> : method !== 'point-buy' ? <Badge variant="outline">{total} SP</Badge> : <>
            <Badge variant={remaining < 0 ? 'destructive' : 'outline'}>{total} / {POINT_BUY_BUDGET}</Badge>
            <span>{remaining < 0 ? `${-remaining} over budget` : `${remaining} remaining`}</span>
          </>}
        </div>
        <p className="text-xs text-muted-foreground">Uses raw rolls before modifiers and purchased increases.</p>
        {unpriced.length > 0 && <p className="text-xs">No listed cost for {unpriced.join(', ')}. The table covers rolls 1 through 30.</p>}
      </div>
      )}
      <div className="attribute-assignment-scroll overflow-x-auto rounded-lg border">
        <table data-imported={imported} className="attribute-assignment-table w-full text-sm">
          <caption className="sr-only">{imported ? 'Imported Attribute values, reconstructed rolls, known adjustments, and current values' : 'Attribute rolls, adjustments, purchased increases, and final values'}</caption>
          <thead className="bg-muted/50 text-xs">
            <tr>
              <th className="px-3 py-2 text-left">{imported ? 'Stat' : 'Attribute'}</th>
              {imported && <th className="px-3 py-2 text-center">Original</th>}
              <th className="px-3 py-2 text-center">{imported ? 'Roll' : 'Raw roll'}</th>
              {!imported && <th className="px-3 py-2 text-center">Assign</th>}
              <th className="px-3 py-2 text-center">{imported ? 'Adj.' : 'Adjustments'}</th>
              {!imported && <th className="px-3 py-2 text-center">Purchased</th>}
              <th className="px-3 py-2 text-center">{imported ? 'Current' : 'Final'}</th>
              <th className="px-3 py-2 text-center">DM</th>
              <th scope="col" className="px-3 py-2 text-right" title="Raw roll Skillpoints" aria-label="Raw roll Skillpoints">SP</th>
            </tr>
          </thead>
          <tbody>
            {ROLLED_ATTRIBUTES.map((attribute, index) => {
              const record = draft.intrinsics.attributes.find((entry) => entry.name === attribute);
              const original = originalRolls?.find(entry => entry.name === attribute);
              const legacy = record?.recordedOverride?.legacy;
              const editable = editing && !locks.has(`attribute.${attribute}`);
              const purchased = getPurchasedAttributeIncrease(attribute, draft);
              const sourcedAdjustments = record?.adjustments.filter((adjustment) => adjustment.source !== 'player') ?? [];
              const sourced = sourcedAdjustments.reduce((sum, adjustment) => sum + adjustment.amount, 0);
              const finalValue = getFinalAttributeValue(attribute, draft) ?? values[attribute];
              const originalScore = legacy ?? record?.recordedValue;
              const stored = baseline?.values[attribute];
              const changedByAge = previousAge && typeof stored === 'number' && stored !== finalValue
                && nonPlayerAdjustmentsForAttribute(attribute, previousAge, data).reduce((sum, adjustment) => sum + adjustment.amount, 0) !== sourced;
              const changeLabel = `${attribute} was ${stored} at ${baseline?.ageGroup}, now ${finalValue} at ${draft.background.ageGroup}`;
              const canPurchaseMore = purchased < 2 && purchasedTotal < 4;
              const outOfGamut = imported && (values[attribute] < 1 || values[attribute] > 30);
              return (
                <tr key={attribute} className={cn('border-t', outOfGamut && 'bg-yellow-50/70')}>
                  <td data-label="Attribute" className="px-3 py-2 font-medium">{attribute}</td>
                  {imported && <td data-label="Original" className="px-3 py-2 text-center font-mono">
                    {legacy ?? record?.recordedValue ?? finalValue}
                    {estimated.length < ROLLED_ATTRIBUTES.length && estimated.includes(attribute) && <sup aria-label="Estimated">*</sup>}
                  </td>}
                  <td data-label={imported ? 'Reconstructed roll' : 'Raw roll'} className="px-3 py-2 text-center font-mono">
                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      <span>{values[attribute]}<EditMarker label={`${attribute} roll`} original={original?.base} value={record?.base} /></span>
                      {outOfGamut && <Badge variant="outline" className="border-yellow-600 bg-yellow-100 text-[10px] uppercase tracking-wide text-yellow-900">Out of Gamut</Badge>}
                    </div>
                  </td>
                  {!imported && <td data-label="Assign" className="px-3 py-2">
                    <div className="flex justify-center gap-1">
                      {method === 'point-buy' || editing ? (
                        <>
                          <Button type="button" size="icon" variant="ghost" className="h-11 w-11 sm:h-7 sm:w-7" aria-label={`Decrease ${attribute}`} disabled={values[attribute] <= 1} onClick={() => changeRoll(attribute, -1)}><Minus className="h-3.5 w-3.5" /></Button>
                          <Button type="button" size="icon" variant="ghost" className="h-11 w-11 sm:h-7 sm:w-7" aria-label={`Increase ${attribute}`} disabled={values[attribute] >= 30} onClick={() => changeRoll(attribute, 1)}><Plus className="h-3.5 w-3.5" /></Button>
                        </>
                      ) : (
                        <>
                          <Button type="button" size="icon" variant="ghost" className="h-11 w-11 sm:h-7 sm:w-7" aria-label={`Move ${attribute} up`} disabled={index === 0} onClick={() => swap(index, -1)}><ChevronUp className="h-3.5 w-3.5" /></Button>
                          <Button type="button" size="icon" variant="ghost" className="h-11 w-11 sm:h-7 sm:w-7" aria-label={`Move ${attribute} down`} disabled={index === ROLLED_ATTRIBUTES.length - 1} onClick={() => swap(index, 1)}><ChevronDown className="h-3.5 w-3.5" /></Button>
                        </>
                      )}
                    </div>
                  </td>}
                  <td data-label="Adjustments" className="px-3 py-2 text-center">
                    <div className="inline-grid grid-cols-[3ch_1.75rem] items-center justify-items-start align-middle tabular-nums">
                      <span className="justify-self-end">{formatSigned(sourced)}</span>
                      {sourcedAdjustments.length > 0 && <ContextHelp title={`${attribute} adjustments (${formatSigned(sourced)})`}>
                        <ul className="space-y-1.5 text-left">
                          {sourcedAdjustments.map((item, i) => <li key={i} className="flex justify-between gap-3">
                            <span>{item.sourceDetail}</span>
                            <strong className="tabular-nums">{formatSigned(item.amount)}</strong>
                          </li>)}
                        </ul>
                      </ContextHelp>}
                    </div>
                  </td>
                  {!imported && <td data-label="Purchased" className="px-3 py-2">
                    <div className="flex items-center justify-center gap-1">
                      <Button type="button" size="icon" variant="ghost" className="h-11 w-11 sm:h-7 sm:w-7" aria-label={`Remove purchased ${attribute} increase`} disabled={purchased <= 0} onClick={() => changePurchased(attribute, -1)}><Minus className="h-3.5 w-3.5" /></Button>
                      <span className="text-center">+{purchased}<EditMarker label={`${attribute} purchases`}
                        original={original?.adjustments.filter(a => a.source === 'player').reduce((sum, a) => sum + a.amount, 0)} value={purchased} /></span>
                      <Button type="button" size="icon" variant="ghost" className="h-11 w-11 sm:h-7 sm:w-7" aria-label={`Purchase ${attribute} increase`} disabled={!canPurchaseMore} onClick={() => changePurchased(attribute, 1)}><Plus className="h-3.5 w-3.5" /></Button>
                    </div>
                  </td>}
                  <td data-label={imported ? 'Current' : 'Final'} className="px-3 py-2 text-center font-semibold">
                    <div className="flex flex-wrap items-center justify-center gap-1">
                      {imported && editable && <Button type="button" variant="outline" size="icon" className="size-8" aria-label={`Decrease ${attribute} recorded value`} onClick={() => setDraft(current => editImportedAttributes(current, { name: attribute, delta: -1 }))}> <Minus className="size-4" /></Button>}
                      <div className="inline-grid grid-cols-[3ch_1.75rem] items-center justify-items-start tabular-nums">
                        <span className="justify-self-end" aria-live="polite">{finalValue}</span>
                        {imported && originalScore != null && originalScore !== finalValue && (
                          <ContextHelp title={attribute + ' altered'} icon={<AlteredIcon aria-hidden="true" className="size-4 fill-black text-white dark:ring-1 dark:ring-white" />}>
                            <p>{attribute} changed from {originalScore} ({estimated.includes(attribute) ? 'estimated original' : 'canon import'}) to {finalValue}.</p>
                          </ContextHelp>
                        )}
                      </div>
                      {imported && editable && <Button type="button" variant="outline" size="icon" className="size-8" aria-label={`Increase ${attribute} recorded value`} onClick={() => setDraft(current => editImportedAttributes(current, { name: attribute, delta: 1 }))}><Plus className="size-4" /></Button>}
                    </div>
                    {imported && editable && legacy != null && legacy !== record?.recordedValue &&
                      <button type="button" className="text-xs underline" aria-label={`Restore original ${attribute}`} onClick={() => setDraft(current => editImportedAttributes(current, { name: attribute, delta: 'restore' }))}>Restore</button>}
                    {changedByAge && <span className="ml-1 text-xs text-amber-700 dark:text-amber-400" role="img" title={changeLabel} aria-label={changeLabel}>
                      {finalValue > stored ? '▲' : '▼'}
                    </span>}
                  </td>
                  <td data-label="DM" className="px-3 py-2 text-center">{formatSigned(getAttributeDm(finalValue))}</td>
                  <td data-label="Raw roll SP" className="px-3 py-2 text-right tabular-nums">
                    {costs.get(attribute) ?? <span title="Unpriced raw roll" aria-label="Unpriced raw roll">—</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {imported ? (
        <div className="space-y-2 text-xs">
          {estimated.length > 0 && <p className="text-muted-foreground">
            {estimated.length === ROLLED_ATTRIBUTES.length ? 'All original scores are estimated.' : '* Estimated original score'}
          </p>}
          <div className="flex items-center rounded-md bg-muted/50 px-3 py-1.5">
            Roll costs
            <ContextHelp title="Roll costs and rules" preview="View each roll's Skillpoint cost and how imported rolls are reconstructed.">
            <div className="mt-3 grid grid-cols-3 gap-x-4 gap-y-2 tabular-nums">
              {ROLLED_ATTRIBUTES.map(name => <div key={name} className="flex flex-wrap justify-between gap-1">
                <span>{name}</span><span>{costs.has(name) ? costs.get(name) + ' SP' : 'Unpriced'}</span>
              </div>)}
            </div>
            <div className="mt-3 space-y-2 border-t pt-3 leading-relaxed text-muted-foreground">
              <p>Rolls are reconstructed from imported scores and known adjustments. Use the question mark beside an adjustment to see its sources.</p>
              {estimated.length > 0 && <p>Missing originals use the score before editing.</p>}
              <p>Standard high-two rolls span 2 to 12. Legacy trading can produce other values. Only rolls from 1 to 30 count toward the total.</p>
            </div>
            </ContextHelp>
            <strong className="ml-auto tabular-nums">{total} SP{unpriced.length ? ' (partial)' : ''}</strong>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2 text-xs">
            <Badge variant="outline">Purchased raw increases {purchasedTotal}/4</Badge>
            <Badge variant="outline">Attribute Skillpoints {purchasedSkillpoints}</Badge>
            <Badge variant="outline">Prior Months required {purchasedSkillpoints}</Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            Purchased increases use the character-creation IM schedule. They do not alter the recorded Attribute Roll used for Affinity or Trade candidacy.
          </p>
        </>
      )}
    </div>
  );
}

function AttributesStep({ data, draft, setDraft, editing }: Omit<IntrinsicsStepProps, 'stepValue'>) {
  const method = draft.intrinsics.attributeMethod;
  const importedFinal = method === 'imported';


  const applyArray = (id: 'A' | 'B' | 'C') => {
    const values = Object.fromEntries(ROLLED_ATTRIBUTES.map((attribute, index) => [attribute, data.attributeArrays[id][index]])) as Record<RolledAttribute, number>;
    setDraft((current) => syncIntrinsics(setAttributeBaseValues(current, 'array', values, id), data));
  };

  const rollAll = () => setDraft(current => generateLockedStep('intrinsics-attributes', current, data));

  const pointBuy = () => {
    const values = Object.fromEntries(ROLLED_ATTRIBUTES.map((attribute) => [attribute, 7])) as Record<RolledAttribute, number>;
    setDraft((current) => syncIntrinsics(setAttributeBaseValues(current, 'point-buy', values, null), data));
  };

  return (
    <div className="space-y-6">
      {!importedFinal && (
        <div className="grid gap-2 sm:grid-cols-3">
          <ChoiceCard selected={method === 'roll'} title="Default: 3D high-two" subtitle="Roll nine values, then assign them in any order." onClick={rollAll} />
          <ChoiceCard selected={method === 'array'} title="Pre-rolled Array" subtitle="Choose A, B, or C, then rearrange the nine values." onClick={() => applyArray(draft.intrinsics.attributeArrayId ?? 'A')} />
          <ChoiceCard selected={method === 'point-buy'} title="Point Buy" subtitle="Choose raw rolls from 1 through 30 within a 75-point budget." onClick={pointBuy} />
        </div>
      )}

      {method === 'array' && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">Array:</span>
          {(['A', 'B', 'C'] as const).map((id) => (
            <Button key={id} type="button" size="sm" variant={draft.intrinsics.attributeArrayId === id ? 'default' : 'outline'} onClick={() => applyArray(id)}>
              {id}: {data.attributeArrays[id].join(', ')}
            </Button>
          ))}
        </div>
      )}
      {method ? <AttributeRows editing={editing} data={data} draft={draft} setDraft={setDraft} /> : (
        <div className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">Choose an Attribute generation method to begin.</div>
      )}
    </div>
  );
}

function adjustmentText(adjustments: Record<string, number>) {
  const keys = [...ROLLED_ATTRIBUTES, 'MOV', 'ZED'];
  const parts = keys
    .map((key) => [key, Number(adjustments[key] ?? 0)] as const)
    .filter(([, value]) => value !== 0)
    .map(([key, value]) => `${key} ${formatSigned(value)}`);
  return parts.length ? parts.join(' • ') : 'No Attribute adjustment';
}

function TradeStep({ data, draft, setDraft }: Omit<IntrinsicsStepProps, 'stepValue'>) {
  const selected = getTradePackage(draft, data);
  const specialization = getTradeSpecialization(draft, data);
  const candidacy = tradeCandidacy(draft, data);
  const maxRank = maximumTradeRank(draft, data);
  const candidateValues = candidateAttributeValues(draft, data);
  const professionGranted = draft.proficiencies.granted.filter((item) => item.source === 'trade');
  const otherCapabilityKeys = new Set(draft.proficiencies.granted.filter((item) => item.source !== 'trade').map((item) => item.name.replace(/\s+X$/, '').split(' > ')[0].toLowerCase()));
  const formatProfessionCapability = (item: SourcedSelection) => `${item.name.replace(/\s+X$/, '')}${(item.level ?? 1) > 1 ? ` ${item.level}` : ''}${item.specialization ? ` > ${item.specialization}` : ''}`;
  const rankTitles = selected && 'rankTitles' in selected && Array.isArray(selected.rankTitles) ? selected.rankTitles : null;
  const specialRules = selected && 'specialRules' in selected && Array.isArray(selected.specialRules) ? selected.specialRules : [];
  const tradeMaturity = selected && 'maturityLabel' in selected && typeof selected.maturityLabel === 'string' ? selected.maturityLabel : null;
  const professionMaturity = specialization && 'maturityLabel' in specialization && typeof specialization.maturityLabel === 'string' ? specialization.maturityLabel : null;

  const chooseTrade = (trade: string) => {
    const tradeId = makeCatalogId('trade', trade);
    setDraft((current) => syncIntrinsics({
      ...current,
      intrinsics: {
        ...current.intrinsics,
        tradeId,
        specializationId: null,
        tradeRank: 1,
        ...(!isLegacyImportedCharacter(current) && { affinityAttribute: null, zed: null }),
      },
    }, data));
  };

  return (
    <div className="space-y-6">
      {selected && <div className="top-20 z-10 rounded-lg border bg-background/95 p-4 shadow-sm backdrop-blur"><div className="font-medium">Granted Profession capabilities — {selected.trade}{specialization ? ` > ${specialization.name}` : ''}</div><div className="mt-1 text-xs text-muted-foreground">Underlining marks overlap with another source and will compress during proficiency consolidation.</div><div className="mt-3 text-sm leading-relaxed">{professionGranted.length ? [...professionGranted].sort((a,b) => a.name.localeCompare(b.name)).map((item,index) => <span key={item.id} className={cn(otherCapabilityKeys.has(item.name.replace(/\s+X$/, '').split(' > ')[0].toLowerCase()) && 'underline decoration-2 underline-offset-2')}>{index ? ', ' : ''}{formatProfessionCapability(item)}</span>) : 'No profession grants loaded.'}</div></div>}
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {data.tradePackages.map((pkg) => {
          const temp = {
            ...draft,
            intrinsics: { ...draft.intrinsics, tradeId: makeCatalogId('trade', pkg.trade), specializationId: null },
          } as CharacterDraft;
          const status = tradeCandidacy(temp, data);
          return (
            <ChoiceCard
              key={pkg.trade}
              selected={draft.intrinsics.tradeId === makeCatalogId('trade', pkg.trade)}
              title={pkg.trade}
              subtitle={`${pkg.minimumAgeGroup}+ • Critical: ${pkg.criticalAttributes.join(', ')}`}
              meta={`${status.eligible && status.ageEligible ? 'Eligible' : 'Needs review'} • ${pkg.grants.length} base grants`}
              warning={!status.eligible || !status.ageEligible}
              onClick={() => chooseTrade(pkg.trade)}
            />
          );
        })}
      </div>
      {selected && (
        <div className="space-y-5 rounded-lg border p-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <div className="text-xs uppercase tracking-wide text-muted-foreground">Candidacy</div>
              <div className="mt-1 font-medium">{candidacy.eligible ? 'Attribute test passed' : 'Attribute test not met'}</div>
              <div className="mt-1 text-xs text-muted-foreground">{candidacy.formula ?? 'No formula encoded'}</div>
              <div className="mt-2 flex flex-wrap gap-1">
                {selected.criticalAttributes.map((attribute) => <Badge key={attribute} variant="secondary">{attribute} {candidateValues[attribute] ?? '—'}</Badge>)}
              </div>
            </div>
            <div>
              <div className="text-xs uppercase tracking-wide text-muted-foreground">Age</div>
              <div className="mt-1 font-medium">{candidacy.ageEligible ? 'Age requirement passed' : `Requires ${selected.minimumAgeGroup}+`}</div>
              <div className="mt-2 text-xs text-muted-foreground">Trade candidacy uses recorded rolls with Species/Lineage adjustments only; Trade, Age, and purchased increases do not help the candidacy test.</div>
            </div>
          </div>

          <Separator />
          <div>
            <div className="text-sm font-medium">Trade adjustment</div>
            <div className="mt-1 text-xs text-muted-foreground">{adjustmentText(selected.adjustments)}</div>{tradeMaturity && <div className="mt-1 text-xs text-muted-foreground">Professional maturity: {tradeMaturity}.</div>}
          </div>

          {selected.specializations.length > 0 && (
            <div className="space-y-2">
              <div className="text-sm font-medium" id="profession-specialization-label">Profession</div>
              <div className="grid gap-2 sm:grid-cols-2">
                {selected.specializations.map((entry) => {
                  const id = makeCatalogId('specialization', `${selected.trade}-${entry.name}`);
                  return (
                    <ChoiceCard
                      key={id}
                      selected={draft.intrinsics.specializationId === id}
                      title={entry.name}
                      subtitle={adjustmentText(entry.adjustments)}
                      meta={`${entry.grants.length} grants${'maturityLabel' in entry && entry.maturityLabel ? ` • ${entry.maturityLabel}` : ''}`}
                      onClick={() => setDraft((current) => syncIntrinsics({
                        ...current,
                        intrinsics: { ...current.intrinsics, specializationId: id },
                      }, data))}
                    />
                  );
                })}
              </div>
            </div>
          )}

          {professionMaturity && <div className="rounded-lg bg-muted/40 p-3 text-sm"><span className="font-medium">Profession maturity:</span> <span className="text-muted-foreground">{professionMaturity}.</span></div>}

          {specialRules.length > 0 && <div className="space-y-2">{specialRules.map((rule) => <div key={rule.name} className="rounded-lg border p-3 text-sm"><div className="font-medium">{rule.name}</div><div className="mt-1 text-muted-foreground">{rule.description}</div></div>)}</div>}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="starting-trade-rank">Starting Trade Rank<FieldChange draft={draft} path="intrinsics.tradeRank" /></Label>
              <Select
                value={String(draft.intrinsics.tradeRank ?? 1)}
                onValueChange={(value) => setDraft((current) => syncIntrinsics({
                  ...current,
                  intrinsics: { ...current.intrinsics, tradeRank: Number(value) },
                }, data))}
              >
                <SelectTrigger id="starting-trade-rank"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Array.from({ length: maxRank }, (_, index) => index + 1).map((rank) => (
                    <SelectItem key={rank} value={String(rank)}>Rank {rank}{rankTitles?.[rank] ? ` — ${rankTitles[rank]}` : ''}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="text-xs text-muted-foreground">Current age permits up to Rank {maxRank}.</div>
            </div>
            <div className="rounded-lg bg-muted/40 p-3 text-sm">
              <div className="font-medium">Rank benefit</div>
              <div className="mt-1 text-muted-foreground">+{Math.max(0, (draft.intrinsics.tradeRank ?? 1) - 1) * 10} starting Skillpoints from Trade Rank above 1.</div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Badge variant="outline">{selected.grants.length + (specialization?.grants.length ?? 0)} Trade grants loaded</Badge>
            {specialization && <Badge variant="secondary">{selected.trade} — {specialization.name}</Badge>}
          </div>
        </div>
      )}
    </div>
  );
}

function ImportedNumber({ label, value, enabled, adjust }: {
  label: string; value: number | null; enabled: boolean; adjust: (delta: -1 | 1) => void;
}) {
  return <div className="flex items-center gap-3">
    {enabled && <Button type="button" variant="outline" size="icon" aria-label={`Decrease ${label}`} onClick={() => adjust(-1)}><Minus className="h-4 w-4" /></Button>}
    <span aria-live="polite">{value ?? 'Not recorded'}</span>
    {enabled && <Button type="button" variant="outline" size="icon" aria-label={`Increase ${label}`} onClick={() => adjust(1)}><Plus className="h-4 w-4" /></Button>}
  </div>;
}

function ZedStep({ data, draft, setDraft, editing }: Omit<IntrinsicsStepProps, 'stepValue'>) {
  const pkg = getTradePackage(draft, data);
  const candidates = affinityCandidates(draft, data);
  const breakdown = zedBreakdown(draft, data);
  const totalPurchased = totalPurchasedAttributeIncreases(draft);
  const purchaseCost = zedPurchaseSkillpointCost(draft, data);

  if (isLegacyImportedCharacter(draft)) {
    const override = draft.intrinsics.zedOverride;
    const locks = new Set(workspaceCreationContext(draft).locks);
    const originalZed = override?.legacy.zed;
    const baselineZed = originalZed == null ? originalZed : originalZed + (draft.importedAge?.zedOffset ?? 0);
    return <div className="space-y-2 rounded-lg border p-4 text-sm">
      <h3 className="font-semibold">Recorded ZED and Affinity</h3>
      {editing && override?.enabled && !locks.has('intrinsics.affinityAttribute') ? <>
        <p className="text-xs text-muted-foreground">Legacy ZED {override.legacy.zed ?? 'not recorded'} · Legacy Affinity {override.legacy.affinityAttribute ?? 'not recorded'}</p>
        <label className="flex items-center gap-3">Affinity
          <select className="min-h-11 rounded-md border bg-background px-3" value={draft.intrinsics.affinityAttribute ?? ''} onChange={event => {
            const affinity = ROLLED_ATTRIBUTES.find(name => name === event.target.value) ?? null;
            setDraft(current => editImportedZed(current, affinity));
          }}>
            <option value="">Not recorded</option>
            {ROLLED_ATTRIBUTES.map(name => <option key={name}>{name}</option>)}
          </select>
          <EditMarker label="Affinity" original={override.legacy.affinityAttribute} value={draft.intrinsics.affinityAttribute} />
        </label>
      </> : <p>Affinity: {draft.intrinsics.affinityAttribute ?? 'Not recorded'}<EditMarker label="Affinity" original={override?.legacy.affinityAttribute} value={draft.intrinsics.affinityAttribute} /></p>}
      <div className="flex items-center gap-3">ZED
        <ImportedNumber label="ZED" value={draft.intrinsics.zed} enabled={!!editing && !!override?.enabled && !locks.has('edit.zed')} adjust={delta => setDraft(current => editImportedZed(current, delta))} />
        <EditMarker label="ZED" original={baselineZed} value={draft.intrinsics.zed} />
      </div>
      <p className="text-muted-foreground">Unlock ZED and Affinity and use the pencil to edit. Overrides do not spend Skillpoints.</p>
    </div>;
  }
  if (!pkg || !hasAllRolledAttributes(draft)) {
    return <div className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">Assign the nine Attribute Rolls and a Trade first.</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="font-semibold">Natural Affinity</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          {pkg.trade} uses {pkg.criticalAttributes.join(', ')}. Affinity is the highest recorded Attribute Roll among those Critical Attributes; tied highest rolls are a player choice.
        </p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {pkg.criticalAttributes.map((attribute) => {
          const base = draft.intrinsics.attributes.find((entry) => entry.name === attribute)?.base ?? 0;
          const eligible = candidates.includes(attribute as RolledAttribute);
          return (
            <ChoiceCard
              key={attribute}
              selected={draft.intrinsics.affinityAttribute === attribute}
              title={`${attribute} — Roll ${base}`}
              subtitle={eligible ? 'Highest recorded Critical Attribute' : 'Not an Affinity candidate'}
              warning={!eligible}
              onClick={() => {
                if (!eligible) return;
                setDraft((current) => syncIntrinsics({
                  ...current,
                  intrinsics: { ...current.intrinsics, affinityAttribute: attribute },
                }, data));
              }}
            />
          );
        })}
      </div>

      {draft.intrinsics.affinityAttribute && (
        <div className="rounded-lg border p-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <div className="text-xs uppercase tracking-wide text-muted-foreground">Affinity</div>
              <div className="mt-1 text-xl font-semibold">{draft.intrinsics.affinityAttribute}</div>
            </div>
            <div>
              <div className="text-xs uppercase tracking-wide text-muted-foreground">Recorded Affinity Roll</div>
              <div className="mt-1 text-xl font-semibold">{breakdown?.roll ?? '—'}</div>
            </div>
            <div>
              <div className="text-xs uppercase tracking-wide text-muted-foreground">ZED</div>
              <div className="mt-1 text-2xl font-semibold">{draft.intrinsics.zed ?? '—'}</div>
            </div>
          </div>
          {breakdown && <div className="mt-3 text-sm text-muted-foreground">Age Group {formatSigned(breakdown.ageModifier)}; other ZED adjustments {formatSigned(breakdown.otherAdjustment)}; purchased {formatSigned(breakdown.purchasedIncrease)}.</div>}
          <Separator className="my-4" />
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-sm font-medium">Purchased ZED increase</div>
              <div className="text-xs text-muted-foreground">Counts against the same standard novice +4 purchased raw-Attribute limit.</div>
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" size="icon" variant="outline" aria-label="Decrease purchased ZED increase" disabled={draft.intrinsics.zedPurchasedIncrease <= 0} onClick={() => setDraft((current) => syncIntrinsics({
                ...current,
                intrinsics: { ...current.intrinsics, zedPurchasedIncrease: Math.max(0, current.intrinsics.zedPurchasedIncrease - 1) },
              }, data))}><Minus className="h-4 w-4" /></Button>
              <span className="min-w-8 text-center font-semibold">+{draft.intrinsics.zedPurchasedIncrease}</span>
              <Button type="button" size="icon" variant="outline" aria-label="Increase purchased ZED" disabled={draft.intrinsics.zedPurchasedIncrease >= 2 || totalPurchased >= 4} onClick={() => setDraft((current) => syncIntrinsics({
                ...current,
                intrinsics: { ...current.intrinsics, zedPurchasedIncrease: Math.min(2, current.intrinsics.zedPurchasedIncrease + 1) },
              }, data))}><Plus className="h-4 w-4" /></Button>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            <Badge variant="outline">ZED Skillpoints {purchaseCost}</Badge>
            <Badge variant="outline">Total purchased increases {totalPurchased}/4</Badge>
          </div>
        </div>
      )}
    </div>
  );
}

function WealthStep({ data, draft, setDraft, editing }: Omit<IntrinsicsStepProps, 'stepValue'>) {
  const imported = isLegacyImportedCharacter(draft);
  const override = draft.intrinsics.wealthOverride;
  const breakdown = wealthBreakdown(draft, data);
  const title = wealthTitle(draft.intrinsics.wealthRank, data);
  const ready = draft.intrinsics.wealthRank != null;
  const wealthRank = draft.intrinsics.wealthRank ?? 0;
  const scalarText = ready ? (data.universalTable.find((entry) => entry.Index === Math.trunc(wealthRank))?.Scalar ?? '0') : '—';
  const personalGp = ready ? personalWealthGp(draft, data) : null;
  const assetValuablesGp = personalGp == null ? null : Math.max(0, personalGp * 10);
  const assetLandsGp = personalGp == null ? null : Math.max(0, personalGp * 100);

  return (
    <div className="space-y-6">
      <div className="rounded-lg border p-5">
        <div className="text-xs uppercase tracking-wide text-muted-foreground">Wealth Rank</div>
        {imported && override?.enabled && <p className="text-xs text-muted-foreground">Legacy Wealth Rank {override.legacy ?? 'not recorded'}</p>}
        <div className="mt-1 text-3xl font-semibold">{imported
          ? <div className="flex items-center"><ImportedNumber label="Wealth Rank" value={draft.intrinsics.wealthRank} enabled={!!editing && !!override?.enabled} adjust={delta => setDraft(current => editImportedWealth(current, delta))} /><EditMarker label="Wealth Rank" original={override?.legacy} value={draft.intrinsics.wealthRank} /></div>
          : ready ? draft.intrinsics.wealthRank : '—'}</div>
        {imported && <p className="mt-2 text-xs text-muted-foreground">Unlock Wealth and use the pencil to edit Wealth Rank.</p>}
        <div className="mt-1 text-sm text-muted-foreground">{title ?? 'Complete Heritage, settlement, and Attributes to calculate Wealth.'}</div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3"><Card><CardHeader className="pb-2"><CardTitle className="text-sm">Personal Wealth</CardTitle></CardHeader><CardContent><div className="text-xl font-semibold">{formatNumberWithCommas(scalarText)} gp</div><div className="text-xs text-muted-foreground">Starting spendable gp</div></CardContent></Card><Card><CardHeader className="pb-2"><CardTitle className="text-sm">Assets — Valuables</CardTitle></CardHeader><CardContent><div className="text-xl font-semibold">{assetValuablesGp == null ? '—' : `${formatNumberWithCommas(assetValuablesGp)} gp`}</div><div className="text-xs text-muted-foreground">Banks, family valuables, movable property</div></CardContent></Card><Card><CardHeader className="pb-2"><CardTitle className="text-sm">Assets — Lands</CardTitle></CardHeader><CardContent><div className="text-xl font-semibold">{assetLandsGp == null ? '—' : `${formatNumberWithCommas(assetLandsGp)} gp`}</div><div className="text-xs text-muted-foreground">Land/family property equivalent</div></CardContent></Card></div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm">Heritage</CardTitle></CardHeader>
          <CardContent><div className="text-xl font-semibold">{formatSigned(breakdown.heritage)}</div></CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm">KNO DM</CardTitle></CardHeader>
          <CardContent><div className="text-xl font-semibold">{formatSigned(breakdown.knoDm)}</div><div className="text-xs text-muted-foreground">KNO {breakdown.kno ?? '—'}</div></CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm">Starting economy</CardTitle></CardHeader>
          <CardContent><div className="text-xl font-semibold">{formatSigned(breakdown.economy)}</div><div className="text-xs text-muted-foreground">{breakdown.settlement ?? 'No settlement'} • {breakdown.economicStatus ?? '—'}</div></CardContent>
        </Card>
      </div>
      {breakdown.economyNotes.length > 0 && (
        <div className="rounded-lg bg-muted/40 p-4 text-sm">
          <div className="font-medium">Regional adjustments</div>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
            {breakdown.economyNotes.map((note) => <li key={note}>{note}</li>)}
          </ul>
        </div>
      )}
      <p className="text-xs text-muted-foreground">{imported ? 'The Heritage, KNO and starting economy figures are shown for reference.' : 'Wealth is calculated from Heritage Wealth, KNO DM and the starting economy adjustment.'}</p>
    </div>
  );
}

export default function IntrinsicsStep(props: IntrinsicsStepProps) {
  const common = { editing: props.editing, data: props.data, draft: props.draft, setDraft: props.setDraft };
  switch (props.stepValue) {
    case 'intrinsics-species': return <SpeciesStep {...common} />;
    case 'intrinsics-attributes': return <AttributesStep {...common} />;
    case 'intrinsics-trade-specialization': return <TradeStep {...common} />;
    case 'intrinsics-zed': return <ZedStep {...common} />;
    case 'intrinsics-wealth': return <WealthStep {...common} />;
    default: return null;
  }
}
