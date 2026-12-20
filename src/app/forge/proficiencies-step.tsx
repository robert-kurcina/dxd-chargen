'use client';
import { useViewState } from '@/hooks/use-session-view';

import ContextHelp from '@/components/context-help';

import FieldChange from '@/app/forge/field-change';
import { useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import { AlertTriangle, Check, Minus, Plus, Search, Trash2 } from 'lucide-react';

import type { StaticData } from '@/data';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import PersistentAccordionSection from '@/components/persistent-accordion-section';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { CharacterDraft, LanguageSelection } from '@/lib/character-draft';
import { selectedSettlementOption } from '@/lib/settlement-context';
import {
  addAdditionalSkill,
  addFamiliarSkill,
  familiarSkillEligible,
  familiarSkillSelfTaught,
  familiarSkillLimit,
  familiarSkillIssue,
  removeFamiliarSkill,
  type FamiliarSkillInput,
  addProficiencyLanguage,
  additionalSkillCost,
  ageRankValue,
  combinedGrantedTraits,
  grantedTalentLimitIssues,
  compressedCapabilities,
  capabilityAllowsLevels,
  canAcquireAdditionalTrait,
  defaultLanguageSuggestion,
  formatLanguageRecord,
  isCoincidentHeritageLanguage,
  LANGUAGE_RELEVANCE_MODIFIERS,
  LANGUAGE_MODIFIERS,
  LANGUAGE_REGISTER_MODIFIERS,
  languageProficiencyPoints,
  languageProficiencySpent,
  minimumAgeRankForPml,
  pmlCreationSummary,
  pmlTitle,
  pmlVirtuosityMilestones,
  removeAdditionalSkill,
  removeProficiencyLanguage,
  setCoreLanguage,
  setGrantSpecialization,
  setGrantSpecializationRanks,
  importReviews,
  levelSpecializationRanksForSelection,
  specializationRequirement,
  resolvedQualifier,
  specializationRanksForSelection,
  specializationEditingRequirement,
  specializationIssue,
  updateAdditionalSkillSpecializations,
  setPml,
  setPmlVirtuosityChoice,
  skillpointBudget,
  tradeRankQualification,
  traitDefinitionForSelection,
  unresolvedBroadGrants,
  updateAdditionalSkill,
  updateLanguage,
} from '@/lib/rules/proficiencies';
import { cn } from '@/lib/utils';

type ProficienciesStepProps = {
  editing?: boolean;
  initialSearch?: string;
  onEditCapability?: (step: string, search: string) => void;
  onReview?: (id: string, comparison: string, note: string, keep: boolean) => void;
  stepValue: string;
  data: StaticData;
  draft: CharacterDraft;
  setDraft: Dispatch<SetStateAction<CharacterDraft>>;
};

function SpecializationGuide() {
  return <div className="mb-4 flex items-center gap-1 text-sm font-medium">
    Skill level and specializations
    <ContextHelp title="Skill level and specializations" preview="Review skill levels, weapon types and specialization rules.">
    <div className="mt-3 space-y-3 text-sm">
      <p>Untrained Skills are absent; Familiar Skills are written !SkillFoo (Level 0) and grant no positive DM. Trained Skills are Level 1 or higher.</p>
      <p>A Broad Skill's level gives DM +X. Choose up to X distinct specializations unless the Skill specifies a different maximum. Each applicable specialization normally adds DM +1D; applicable bonuses accumulate.</p>
      <p><strong>Herbalism 4 &gt; Swamp</strong> gives DM +4 and another DM +1D when Swamp applies. Three choices remain available.</p>
      <dl className="space-y-2">
        <div><dt className="font-medium">Expert</dt><dd>Standard (non-technical) weapon specializations. This includes both melee and ranged weapons.</dd></div>
        <div><dt className="font-medium">Technical Expert / Expert (Technical)</dt><dd>Technical weapon specializations, also covering melee and ranged weapons. Technical is a weapon category, not a higher skill level.</dd></div>
        <div><dt className="font-medium">Trained</dt><dd>Armor and shield specializations: Shield, Suit, Helmet and Gear.</dd></div>
      </dl>
      <p>Ordinary specializations are optional and distinct. Unused choices may be assigned through narrative affordance without extra Skillpoints or Months. Replacing an established choice requires GM Fiat. Interdisciplinary electives and special Power effects follow their own rules.</p>
    </div>
    </ContextHelp>
  </div>;
}

function PmlStep({ data, draft, setDraft }: Omit<ProficienciesStepProps, 'stepValue'>) {
  const pml = draft.proficiencies.pml ?? 1;
  const summary = pmlCreationSummary(pml);
  const ageRank = ageRankValue(draft, data);
  const minRank = minimumAgeRankForPml(pml);
  const minGroup = data.ageGroups.find((entry) => Number(entry.rank) === minRank)?.ageGroup;
  const ageValid = ageRank != null && ageRank >= minRank;

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div>
          <h3 className="font-semibold">Starting PML</h3>
          <p className="mt-1 text-sm text-muted-foreground">Standard player-characters begin at PML 1. Higher values are available for advanced campaigns and remain constrained by Age.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" size="icon" variant="outline" aria-label="Decrease PML" disabled={pml <= 1} onClick={() => setDraft((current) => setPml(current, pml - 1, data))}>
            <Minus className="h-4 w-4" />
          </Button>
          <div className="min-w-24 rounded-lg border px-5 py-3 text-center">
            <div className="text-xs uppercase tracking-wide text-muted-foreground">PML</div>
            <div className="text-3xl font-semibold">{pml}</div>
          </div>
          <Button type="button" size="icon" variant="outline" aria-label="Increase PML" disabled={pml >= 20} onClick={() => setDraft((current) => setPml(current, pml + 1, data))}>
            <Plus className="h-4 w-4" />
          </Button>
          <Button type="button" variant="secondary" onClick={() => setDraft((current) => setPml(current, 1, data))}>Reset to standard PML 1</Button>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge variant="secondary">{pmlTitle(pml, data) ?? 'PML'}</Badge>
          <Badge variant={ageValid ? 'outline' : 'destructive'}>
            Minimum age: {minGroup ?? `Rank ${minRank}`}{ageRank == null ? ' • age unresolved' : ageValid ? ' • met' : ' • not met'}
          </Badge>
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm">Hitpoints</CardTitle></CardHeader><CardContent><div className="text-2xl font-semibold">+{summary.hitpointBonus}</div><div className="text-xs text-muted-foreground">+3 per PML</div></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm">Favor dice</CardTitle></CardHeader><CardContent><div className="text-2xl font-semibold">{summary.favorDice}</div><div className="text-xs text-muted-foreground">session-start contribution</div></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm">Reserves</CardTitle></CardHeader><CardContent><div className="text-2xl font-semibold">+{summary.reserveBonus}</div><div className="text-xs text-muted-foreground">Endurance / Resilience / Resistance</div></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-sm">Max Advantage</CardTitle></CardHeader><CardContent><div className="text-2xl font-semibold">{summary.maxAdvantage}</div><div className="text-xs text-muted-foreground">PML-derived ceiling</div></CardContent></Card>
      </div>

      <div className="rounded-lg bg-muted/40 p-4 text-sm">
        <div className="font-medium">Creation effects at this PML</div>
        <div className="mt-2 flex flex-wrap gap-2 text-xs">
          <Badge variant="outline">Recovery +{summary.recoveryBonus}</Badge>
          <Badge variant="outline">Virtuosity choices {summary.virtuosityChoices}</Badge>
          <Badge variant={summary.secondaryMutations ? 'secondary' : 'outline'}>Secondary mutations {summary.secondaryMutations}</Badge>
          <Badge variant={summary.psychologicalDisabilities ? 'secondary' : 'outline'}>PML psychological disabilities {summary.psychologicalDisabilities}</Badge>
        </div>
        {pml > 5 && <p className="mt-3 text-xs text-muted-foreground">Advanced mutation assignment is intentionally not automated in this tranche. The PML can be recorded, but those required choices remain a follow-up warning.</p>}
      </div>
    </div>
  );
}


function SpecializationControls({ selection, data, draft, onQualifierChange, onChange }: { selection: import('@/lib/character-draft').SourcedSelection; data: StaticData; draft: CharacterDraft; onQualifierChange: (value: string) => void; onChange: (ranks: Record<string, number>) => void }) {
  const requirement = specializationEditingRequirement(selection, draft, data);
  const ranks = levelSpecializationRanksForSelection(selection, draft, data);
  const entries = Object.entries(ranks);
  const usedSlots = entries.reduce((sum, [, rank]) => sum + rank, 0);
  const qualifier = resolvedQualifier(selection, draft, data) ?? '';
  const [custom, setCustom] = useState('');
  if (!requirement.qualifierRequired && requirement.specializationMaximum === 0 && entries.length === 0) return null;
  const perChoiceMaximum = requirement.specializationRankMaximum ?? Number.POSITIVE_INFINITY;
  const replace = (from: string, to: string) => {
    const value = to.trim(); if (!value || value === from) return;
    const next = { ...ranks };
    const count = next[from] ?? 1;
    if (requirement.ordinaryDistinct && Object.keys(next).some(name => name !== from && name.trim().toLowerCase() === value.toLowerCase())) return;
    if ((next[value] ?? 0) + count > perChoiceMaximum) return;
    delete next[from]; next[value] = (next[value] ?? 0) + count; onChange(next);
  };
  const removeOne = (name: string) => { const next = { ...ranks }; if ((next[name] ?? 0) > 1) next[name] -= 1; else delete next[name]; onChange(next); };
  const addChoice = (choice?: string) => {
    const value = (choice ?? custom).trim(); if (!value || usedSlots >= requirement.specializationMaximum || (ranks[value] ?? 0) >= perChoiceMaximum) return;
    if (requirement.ordinaryDistinct && Object.keys(ranks).some(name => name.trim().toLowerCase() === value.toLowerCase())) return;
    onChange({ ...ranks, [value]: (ranks[value] ?? 0) + 1 }); setCustom('');
  };
  const unused = requirement.specializationOptions.find((option) => (ranks[option] ?? 0) < perChoiceMaximum && (!requirement.ordinaryDistinct || !Object.keys(ranks).some(name => name.trim().toLowerCase() === option.toLowerCase())));
  return <div className="space-y-2">
    {requirement.qualifierRequired && (
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium">{requirement.qualifierLabel} (required)</span>
        {requirement.qualifierOptions.length ? (
          <Select value={qualifier} onValueChange={onQualifierChange}>
            <SelectTrigger aria-label={requirement.qualifierLabel ?? 'Qualifier'} aria-required="true" className="h-8 w-[200px] max-w-full">
              <SelectValue placeholder={`Choose ${requirement.qualifierLabel}`} />
            </SelectTrigger>
            <SelectContent>
              {Array.from(new Set([...requirement.qualifierOptions, ...(qualifier ? [qualifier] : [])])).map(option =>
                <SelectItem key={option} value={option}>{option}</SelectItem>)}
            </SelectContent>
          </Select>
        ) : (
          <Input aria-label={requirement.qualifierLabel ?? 'Qualifier'} aria-required="true" className="h-8 w-[200px] max-w-full"
            value={qualifier} onChange={event => onQualifierChange(event.target.value)}
            placeholder={`Enter ${requirement.qualifierLabel}`} />
        )}
        {qualifier && requirement.qualifierOptions.length > 0 && (
          <Button type="button" size="icon" variant="ghost" className="h-8 w-8 hover:text-destructive"
            aria-label={`Clear ${requirement.qualifierLabel} selection for ${selection.name}`}
            title={`Clear ${qualifier}`} onClick={() => onQualifierChange('')}>
            <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
          </Button>
        )}
        {requirement.specializationMaximum === 0 && qualifier && entries.length === 0 && (
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Check aria-hidden="true" className="size-3.5" /> Choice complete
          </span>
        )}
      </div>
    )}
    {(requirement.specializationMaximum > 0 || entries.length > 0) && <div className="flex flex-wrap items-center gap-2"><Badge variant={usedSlots < requirement.specializationMinimum || usedSlots > requirement.specializationMaximum ? 'destructive' : 'outline'}>
      {requirement.specializationMaximum === 0
        ? 'Review and remove extra saved choices'
        : `${requirement.specializationLabel} - ${usedSlots} of ${requirement.specializationMaximum} selected${requirement.specializationMinimum === 0 ? ' (optional)' : ' (' + requirement.specializationMinimum + ' required)'}`}
    </Badge>{entries.map(([name, rank]) => <div key={name} className="flex items-center gap-1">{rank > 1 && requirement.specializationRankMaximum === 2 && <span className="font-semibold">+</span>}{requirement.specializationOptions.includes(name) ? <Select value={name} onValueChange={(value) => replace(name, value)}><SelectTrigger className="h-8 w-[180px]"><SelectValue /></SelectTrigger><SelectContent>{requirement.specializationOptions.map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}</SelectContent></Select> : <Input className="h-8 w-[180px]" defaultValue={name} onBlur={(event) => replace(name, event.target.value)} />}{rank > 1 && (requirement.specializationRankMaximum === 2 ? <Badge variant="secondary">Talented</Badge> : <Badge variant="secondary">×{rank}</Badge>)}<Button type="button" size="icon" variant="ghost" className="h-8 w-8" aria-label={`Remove ${name} specialization`} onClick={() => removeOne(name)}><Trash2 className="h-3.5 w-3.5" /></Button></div>)}{usedSlots < requirement.specializationMaximum && requirement.specializationOptions.length > 0 && <Button type="button" size="sm" variant="outline" disabled={!unused} onClick={() => addChoice(unused)}><Plus className="h-3.5 w-3.5" /> {requirement.specializationLabel}</Button>}{usedSlots < requirement.specializationMaximum && (requirement.specializationOptions.length === 0 || requirement.ordinaryDistinct) && <><Input className="h-8 w-[180px]" value={custom} onChange={(event) => setCustom(event.target.value)} placeholder={`Add ${requirement.specializationLabel}`} /><Button type="button" size="sm" variant="outline" disabled={!custom.trim()} onClick={() => addChoice()}><Plus className="h-3.5 w-3.5" /> Add</Button></>}</div>}
  </div>;
}

function GrantedTraitsStep({ data, draft, setDraft }: Omit<ProficienciesStepProps, 'stepValue'>) {
  const combined = combinedGrantedTraits(draft, data);
  const limitIssues = grantedTalentLimitIssues(draft, data);
  const milestones = pmlVirtuosityMilestones(draft.proficiencies.pml);
  const virtuosity = data.traits.filter((trait) => trait.isVirtuosity && !trait.isDisability);
  const grants = [...draft.proficiencies.granted].sort((a,b) => a.name.localeCompare(b.name) || (a.sourceDetail ?? '').localeCompare(b.sourceDetail ?? ''));
  const unresolvedIds = new Set(unresolvedBroadGrants(draft, data).map((selection) => selection.id));
  return <div className="space-y-6">
    {milestones.length > 0 && <section className="space-y-3"><div><h3 className="font-semibold">PML Virtuosity choices</h3><p className="mt-1 text-xs text-muted-foreground">Choose one Virtuosity trait at each reached milestone.</p></div><div className="grid gap-3 md:grid-cols-2">{milestones.map((milestone) => { const current = draft.proficiencies.pmlVirtuosityChoices.find((choice) => choice.milestone === milestone); return <div key={milestone} className="space-y-2 rounded-lg border p-3"><Label>PML {milestone}</Label><Select value={current?.traitId ?? ''} onValueChange={(value) => setDraft((state) => setPmlVirtuosityChoice(state, milestone, value, data))}><SelectTrigger><SelectValue placeholder="Choose Virtuosity" /></SelectTrigger><SelectContent>{virtuosity.map((trait) => <SelectItem key={trait.catalogId} value={trait.catalogId}>{trait.trait}</SelectItem>)}</SelectContent></Select></div>; })}</div></section>}
    <PersistentAccordionSection id="granted-skills-traits-talents" title={<span>Granted Skills, Traits, and Talents <Badge variant="outline" className="ml-2">{combined.length} compressed • {grants.length} sourced</Badge></span>}>
      <div className="space-y-3">
        {limitIssues.length > 0 && <div className="space-y-2 rounded-lg border p-3" role="status"><h4 className="text-sm font-medium">Granted Talent review</h4>{limitIssues.map(issue => <p key={issue.key} className="text-sm">{issue.message}</p>)}</div>}
        <p className="text-xs text-muted-foreground">Specialization controls live on the capability row. Duplicate sources remain visible here and compress later.</p>
        <div className="space-y-2">{grants.map((selection) => { const unresolved = unresolvedIds.has(selection.id); return <div key={selection.id} className={cn('grid gap-3 rounded-lg border p-3 lg:grid-cols-[minmax(180px,1fr)_minmax(260px,1.5fr)]', unresolved && 'border-yellow-400 bg-yellow-100')}><div><div className="flex items-center gap-2 font-medium">{unresolved && <AlertTriangle className="h-4 w-4 text-black" />}{selection.name.split(' > ')[0].replace(/\s+X$/, '')} {(selection.level ?? 1) > 1 ? selection.level : ''}</div><div className="text-xs text-muted-foreground">{selection.sourceDetail ?? selection.source}</div>{unresolved && <div className="mt-[2px] text-xs font-medium text-black">Warning — {specializationIssue(selection, draft, data)}</div>}</div><SpecializationControls selection={selection} data={data} draft={draft} onQualifierChange={(value) => setDraft((current) => setGrantSpecialization(current, selection.id, value))} onChange={(ranks) => setDraft((current) => setGrantSpecializationRanks(current, selection.id, ranks))} /></div>; })}{!grants.length && <div className="rounded-lg border p-8 text-center text-sm text-muted-foreground">Complete Heritage, Species/Group/Lineage, and Trade to load grants.</div>}</div>
      </div>
    </PersistentAccordionSection>

  </div>;
}

function FamiliarSkillsSection({ data, draft, setDraft }: Omit<ProficienciesStepProps, 'stepValue'>) {
  const [traitId, setTraitId] = useState('');
  const [acquisition, setAcquisition] = useState<FamiliarSkillInput['acquisition']>('mentor');
  const [sourceDetail, setSourceDetail] = useState('');
  const [months, setMonths] = useState('');
  const [scope, setScope] = useState('');
  const [confirmedInPlay, setConfirmedInPlay] = useState(false);
  const records = draft.proficiencies.familiarSkills ?? [];
  const maximum = familiarSkillLimit(draft);
  const current = compressedCapabilities(draft, data);
  const eligible = data.traits.filter(familiarSkillEligible).sort((a, b) => a.trait.localeCompare(b.trait));
  const selected = eligible.find(trait => trait.catalogId === traitId);
  const candidate = selected ? { id: 'familiar-check', catalogId: traitId, name: selected.trait, source: 'player' as const, level: 0 } : null;
  const requirement = candidate ? specializationRequirement(candidate, draft, data) : null;
  const input: FamiliarSkillInput = { acquisition, sourceDetail, trainingMonths: months.trim() ? Number(months) : Number.NaN, specialization: scope, confirmedInPlay };
  const issue = traitId ? familiarSkillIssue(draft, traitId, input, data) : 'Choose a Skill.';
  const changeSkill = (value: string) => {
    setTraitId(value);
    setAcquisition('mentor');
    setMonths('');
    setScope('');
  };
  return <section className="space-y-3 rounded-lg border p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">Familiar Skills — in-play record</h3>
      <Badge variant="outline">{records.length}/{maximum} retained</Badge>
    </div>
    <p className="text-xs text-muted-foreground">Untrained: Skill absent. Familiar: !SkillFoo, Level 0, removes only the Lacking Skill penalty. Trained: SkillFoo X, Level 1 or higher. Familiarity is acquired during play by Pivotons or Major NPCs, never purchased with the Character Creation budget. Advancement to Trained is adjudicated separately; do not buy a duplicate starting Skill.</p>
    {records.map(record => {
      const definition = traitDefinitionForSelection(record, data);
      const name = (definition?.trait ?? record.name).split(' > ')[0].replace(/\s+X$/, '');
      const active = current.some(entry => entry.level === 0 && entry.sources.some(source => source.id === record.id));
      return <div key={record.id} className="flex flex-wrap items-start justify-between gap-2 rounded-md border p-2">
        <div><div className="font-medium">!{name}{record.specialization ? ` > ${record.specialization}` : ''} <Badge variant="outline">Familiar · 0</Badge></div>
        <p className="text-xs text-muted-foreground">{record.acquisition} · {record.baseSkillpoints} base Skillpoints · {record.trainingMonths} Months · {record.sourceDetail}</p>
        {!active && <p className="text-xs text-destructive">Review: a trained rating or invalid catalogue entry supersedes this record.</p>}</div>
        <Button type="button" variant="ghost" size="icon" aria-label={`Drop Familiarity in ${name}`} onClick={() => {
          if (window.confirm('Drop this Familiar Skill? The GM must authorize the once-per-gaming-session drop. No Skillpoints are refunded.')) setDraft(previous => removeFamiliarSkill(previous, record.id));
        }}><Trash2 className="h-4 w-4" /></Button>
      </div>;
    })}
    <div className="grid gap-2 sm:grid-cols-2">
      <div className="space-y-1"><Label>Skill (IM 1 or 2)</Label><Select value={traitId} onValueChange={changeSkill}><SelectTrigger><SelectValue placeholder="Choose Skill" /></SelectTrigger><SelectContent>{eligible.map(trait => <SelectItem key={trait.catalogId} value={trait.catalogId}>{trait.trait} · IM {trait.im}</SelectItem>)}</SelectContent></Select></div>
      <div className="space-y-1"><Label>Acquisition</Label><Select value={acquisition} onValueChange={value => setAcquisition(value as FamiliarSkillInput['acquisition'])}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="mentor">Qualified mentor</SelectItem><SelectItem value="collaborator">Training collaborator (subject Level 3+)</SelectItem>{selected && familiarSkillSelfTaught(selected) && <SelectItem value="self-taught">Self-taught through experience</SelectItem>}</SelectContent></Select></div>
      <div className="space-y-1 sm:col-span-2"><Label htmlFor="familiar-source">Training source and practice</Label><Input id="familiar-source" value={sourceDetail} onChange={event => setSourceDetail(event.target.value)} placeholder="Mentor/collaborator and ratings, or relevant experience" /></div>
      <div className="space-y-1"><Label htmlFor="familiar-months">Actual Months trained</Label><Input id="familiar-months" type="number" min="0" step="any" value={months} onChange={event => setMonths(event.target.value)} /></div>
      {candidate && <div className="space-y-1"><Label htmlFor="familiar-scope">{requirement?.qualifierLabel ?? 'Type / scope (if applicable)'}</Label><Input id="familiar-scope" value={scope} onChange={event => setScope(event.target.value)} placeholder="No specialization rank" /></div>}
    </div>
    {selected && <p className="text-xs text-muted-foreground">Base cost: {Math.floor(Number(selected.im) / 2)} Skillpoints; normal training: {Number(selected.im) / 2} Months. Record actual time after GM Fiat, and settle any other learning costs at the table.</p>}
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={confirmedInPlay} onChange={event => setConfirmedInPlay(event.target.checked)} /><span>Confirm this is a Pivoton or Major NPC's in-play acquisition, approved by the GM, including training eligibility, time and expenditure.</span></label>
    <div className="flex flex-wrap items-center gap-2"><Button type="button" variant="outline" disabled={Boolean(issue)} onClick={() => {
      setDraft(previous => addFamiliarSkill(previous, traitId, input, data));
      setTraitId(''); setSourceDetail(''); setMonths(''); setScope(''); setConfirmedInPlay(false);
    }}><Plus className="h-4 w-4" /> Assign Familiar</Button>{issue && traitId && <span className="text-xs text-muted-foreground">{issue}</span>}</div>
  </section>;
}

function AdditionalSkillsStep({ data, draft, setDraft, initialSearch }: Omit<ProficienciesStepProps, 'stepValue'>) {
  const [query, setQuery] = useViewState('proficiencies-step.query', initialSearch ?? '');
  const budget = skillpointBudget(draft, data);
  const qualification = tradeRankQualification(draft, data);
  const currentCapabilities = compressedCapabilities(draft, data);
  const catalogue = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.traits
      .filter((trait) => !trait.isDisability && Number(trait.im) > 0)
      .filter((trait) => canAcquireAdditionalTrait(trait, draft, data))
      .filter((trait) => !q || trait.trait.toLowerCase().includes(q) || trait.category.toLowerCase().includes(q))
      .slice(0, 80);
  }, [data, draft, query]);

  return (
    <div className="space-y-6">
      <section className="top-20 z-10 rounded-lg border bg-background/95 p-4 shadow-sm backdrop-blur"><div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Current Skills and Traits</div><p className="mt-2 text-sm leading-relaxed">{currentCapabilities.length ? currentCapabilities.map((item) => item.display).join(', ') : 'No capabilities yet.'}</p></section>
      {qualification && <section className="space-y-2 rounded-lg border p-3">
        <h3 className="font-semibold">{qualification.trade} — Trade Rank {qualification.rank} qualification</h3>
        <p className="text-xs text-muted-foreground">Starting rank is provisional until the career Skill requirements are met. GM authorization and other creation requirements still apply.</p>
        {qualification.checks.map(check => <div key={check.label} className="flex flex-wrap items-center justify-between gap-2 text-sm"><span>{check.label}: {check.required} Skills at level {check.minimum}+</span><Badge variant="outline">{check.matched}/{check.required}</Badge></div>)}
        {qualification.messages.map(message => <p key={message} className="text-sm">{message}</p>)}
      </section>}
      <section className="space-y-3">
        <div>
          <h3 className="font-semibold">Creation Skillpoint budget</h3>
          <p className="mt-1 text-xs text-muted-foreground">Age, starting PML above 1, starting Trade Rank above 1, and selected Disability compensation fund this pool. Heritage, Ancestry, Trade and Profession Talents are granted separately. Their Skillpoint equivalences (#) do not change this pool. Attribute/ZED purchases already made in Intrinsics are charged against the same pool.</p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <Card><CardContent className="p-3"><div className="text-xs text-muted-foreground">Age</div><div className="text-xl font-semibold">{budget.age ?? '—'}</div></CardContent></Card>
          <Card><CardContent className="p-3"><div className="text-xs text-muted-foreground">PML + Trade</div><div className="text-xl font-semibold">+{budget.pml + budget.tradeRank}</div></CardContent></Card>
          <Card><CardContent className="p-3"><div className="text-xs text-muted-foreground">Disabilities</div><div className="text-xl font-semibold">+{budget.disability}</div></CardContent></Card>
          <Card className={cn(budget.remaining != null && budget.remaining < 0 && 'border-destructive')}><CardContent className="p-3"><div className="text-xs text-muted-foreground">Remaining</div><div className="text-xl font-semibold">{budget.remaining ?? '—'}</div><div className="text-[11px] text-muted-foreground">{budget.spent}/{budget.available ?? '—'} spent</div></CardContent></Card>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <Badge variant="outline">Attributes/ZED {budget.attributeSpent}</Badge>
          <Badge variant="outline">Additional Traits and Skills {budget.skillSpent}</Badge>
        </div>
      </section>

      {draft.proficiencies.additionalSkills.length > 0 && (
        <section className="space-y-3">
          <h3 className="font-semibold">Additional Traits and Skills</h3>
          <div className="space-y-3">
            {draft.proficiencies.additionalSkills.map((selection) => {
              const definition = traitDefinitionForSelection(selection, data);
              const cost = additionalSkillCost(selection, draft, data);
              const broad = specializationRequirement(selection, draft, data).qualifierRequired || specializationRequirement(selection, draft, data).specializationMaximum > 0;
              return (
                <div key={selection.id} className="rounded-lg border p-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="font-medium">{definition?.trait ?? selection.name}</div>
                      <div className="mt-1 text-xs text-muted-foreground">IM {cost.im} • source limit {cost.limit} ({cost.strength}) • resulting level {cost.after} • cost {cost.total}{cost.surcharge ? ` including +${cost.surcharge} surcharge` : ''}</div>
                    </div>
                    <Button type="button" size="icon" variant="ghost" aria-label={`Remove ${selection.name}`} onClick={() => setDraft((current) => removeAdditionalSkill(current, selection.id))}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {capabilityAllowsLevels(selection, data) ? <>
                      <Button type="button" size="icon" variant="outline" aria-label={`Decrease ${selection.name} level`} disabled={(selection.level ?? 1) <= 1} onClick={() => setDraft((current) => updateAdditionalSkill(current, selection.id, { level: (selection.level ?? 1) - 1 }))}><Minus className="h-4 w-4" /></Button>
                      <div className="min-w-20 text-center text-sm font-medium">{selection.purchaseMode === 'increment' ? 'Levels purchased' : 'Purchase level'} {selection.level ?? 1}</div>
                      <Button type="button" size="icon" variant="outline" aria-label={`Increase ${selection.name} level`} disabled={(selection.level ?? 1) >= 9} onClick={() => setDraft((current) => updateAdditionalSkill(current, selection.id, { level: (selection.level ?? 1) + 1 }))}><Plus className="h-4 w-4" /></Button>
                    </> : <Badge variant="outline">Fixed capability</Badge>}
                    {broad && <SpecializationControls selection={selection} data={data} draft={draft} onQualifierChange={(value) => setDraft((current) => updateAdditionalSkill(current, selection.id, { specialization: value }))} onChange={(ranks) => setDraft((current) => updateAdditionalSkillSpecializations(current, selection.id, ranks))} />}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <FamiliarSkillsSection data={data} draft={draft} setDraft={setDraft} />
      <section className="space-y-3">
        <div>
          <h3 className="font-semibold">Trait and Skill catalogue</h3>
          <p className="mt-1 text-xs text-muted-foreground">Search and add a Skill or purchasable Trait, then set the number of Skill levels purchased and any available specialization on the added row. Existing legacy purchase rows retain their original interpretation. Restricted § groups appear only when the current Heritage, Trade, Profession, or explicit package grants access.</p>
        </div>
        <div className="relative">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input id="capability-search" className="pl-9" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search Skills and Traits…" aria-label="Search skills and traits" />
        </div>
        <div className="max-h-[420px] overflow-y-auto rounded-lg border">
          {!catalogue.length && <p className="p-3 text-sm">No purchasable match. Check granted choices or keep the imported entry as a reference.</p>}
          {catalogue.map((trait) => (
            <div key={trait.catalogId} className="flex items-center justify-between gap-3 border-b px-3 py-2 last:border-b-0">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{trait.trait}</div>
                <div className="text-xs text-muted-foreground">{trait.category} • IM {trait.im}</div>
              </div>
              <Button type="button" size="sm" variant="outline" disabled={(draft.proficiencies.familiarSkills ?? []).some(entry => entry.catalogId === trait.catalogId)} onClick={() => setDraft((current) => addAdditionalSkill(current, trait.catalogId, data))}><Plus className="h-4 w-4" /> {(draft.proficiencies.familiarSkills ?? []).some(entry => entry.catalogId === trait.catalogId) ? 'Familiar' : 'Add'}</Button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function ImportedCapabilitiesStep({ data, draft, setDraft, editing, onEditCapability, onReview }: Omit<ProficienciesStepProps, 'stepValue'>) {
  const rows = importReviews(draft, data);
  const pending = rows.filter(row => row.status !== 'match' && !row.reviewed).length;
  const labels = { match: 'Match', new: 'New', exceeds: 'Higher', below: 'Lower', 'specialization-mismatch': 'Different choices' };
  if (!rows.length) return <p>No imported entries.</p>;
  return <div className="space-y-3">
    <div className="flex items-center gap-2 text-sm">
      <strong>{pending} to review</strong>
      <span>{rows.length} imported</span>
      <ContextHelp title="Imported differences">
        Keep a difference to preserve the historical entry without spending Skillpoints. This records a character note only.
        Use Edit character to change active Skills. Editing enables global overrides. Save the character to retain your review.
      </ContextHelp>
    </div>
    {rows.map(({ imported, status, authored, comparison, reviewed, note }, index) => {
      const skill = imported.name.split(' > ')[0].replace(/\s+X$/, '');
      const grant = status === 'specialization-mismatch' && authored?.sources.some(source => draft.proficiencies.granted.includes(source));
      const target = grant ? 'proficiencies-granted-skills-traits-talents' : 'proficiencies-additional-traits-skills';
      return <section key={imported.id + index} className={cn('rounded-lg border p-3 text-sm',
        status !== 'match' && !reviewed && 'border-yellow-400 bg-yellow-50 text-black')}>
        <div className="flex justify-between gap-2">
          <strong>{(() => { const importedRanks = specializationRanksForSelection(imported, draft, data); const interdisciplinary = imported.name.trim().startsWith('§'); const distinct = specializationRequirement(imported, draft, data).ordinaryDistinct; const specs = Object.entries(importedRanks).map(([name, rank]) => interdisciplinary && rank > 1 ? `+${name}` : `${name}${!distinct && rank > 1 ? ` ${rank}` : ''}`); return `${imported.name.split(' > ')[0].replace(/\s+X$/, '')}${(imported.level ?? 1) > 1 ? ` ${imported.level}` : ''}${specs.length ? ` > ${specs.length === 1 && !interdisciplinary ? specs[0] : `{ ${specs.join(', ')} }`}` : ''}`; })()}</strong>
          <Badge variant="outline">{reviewed ? 'Kept as reference' : labels[status]}</Badge>
        </div>
        <p className="mt-1 text-xs">{authored ? 'Active character: ' + authored.display : 'Only in the imported record'}</p>
        {editing && (imported.level ?? 1) > 0 && <div className="mt-2">
          <SpecializationControls selection={imported} data={data} draft={draft} onQualifierChange={(value) => setDraft(current => ({ ...current, proficiencies: { ...current.proficiencies, importedCapabilities: (current.proficiencies.importedCapabilities ?? []).map((entry, i) => i === index ? { ...entry, specialization: value } : entry) } }))} onChange={(ranks) => setDraft(current => ({ ...current, proficiencies: { ...current.proficiencies, importedCapabilities: (current.proficiencies.importedCapabilities ?? []).map((entry, i) => i === index ? { ...entry, specializationRanks: ranks } : entry) } }))} />
        </div>}
        {status !== 'match' && <>
          {reviewed && note && <p className="mt-2 whitespace-pre-wrap break-words">{note}</p>}
          <div className="mt-3 flex flex-wrap items-start gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => onEditCapability?.(target, skill)}>
              {grant ? 'Edit granted choices' : 'Edit character'}
            </Button>
            <details data-view-details={imported.id} key={comparison + reviewed + note} className="min-w-0 flex-1 basis-44">
              <summary className="cursor-pointer rounded-md border bg-background px-3 py-2 font-medium text-foreground">
                {reviewed ? 'Review decision' : 'Keep as reference'}
              </summary>
              <form className="mt-2 space-y-2" onSubmit={event => {
                event.preventDefault();
                onReview?.(imported.id, comparison, String(new FormData(event.currentTarget).get('note')).trim(), true);
                event.currentTarget.closest('details')?.removeAttribute('open');
              }}>
                <p className="text-xs">Keep the active character unchanged. This clears this warning only.</p>
                <label className="block">Exception note (optional)
                  <textarea name="note" defaultValue={note} maxLength={1000} className="mt-1 block w-full rounded border bg-background p-2 text-foreground" />
                </label>
                <Button size="sm" type="submit">{reviewed ? 'Update note' : 'Confirm reference'}</Button>
                {reviewed && <Button type="button" size="sm" variant="outline" onClick={() => onReview?.(imported.id, comparison, note, false)}>Reopen</Button>}
              </form>
            </details>
          </div>
        </>}
      </section>;
    })}
  </div>;
}

function languageBenefit(level: number) {
  if (level >= 8) return 'Eloquent';
  if (level >= 6) return 'Fluent';
  if (level >= 4) return 'Conversational';
  if (level === 3) return 'Familiar';
  if (level === 2) return 'Passable';
  return 'Rudimentary';
}

function LanguageCard({ language, data, setDraft }: { language: LanguageSelection; data: StaticData; setDraft: Dispatch<SetStateAction<CharacterDraft>> }) {
  const record = data.languages.find((item) => item.id === language.catalogId);
  const level = language.level ?? 1;
  return (
    <div className="rounded-lg border p-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{formatLanguageRecord(language)}</span><Badge variant="outline">{language.kind}</Badge><Badge variant="secondary">{languageBenefit(level)}</Badge></div>
          <div className="mt-1 text-xs text-muted-foreground">{record?.utility ?? 'Language'}{record?.locus ? ` • ${record.locus}` : ''}{record?.beatified ? ' • Beatified' : ''}</div>
        </div>
        {language.kind === 'proficiency' && <Button type="button" size="icon" variant="ghost" aria-label={`Remove ${language.name}`} onClick={() => setDraft((current) => removeProficiencyLanguage(current, language.id))}><Trash2 className="h-4 w-4" /></Button>}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button type="button" size="icon" variant="outline" aria-label={`Decrease ${language.name} proficiency`} disabled={language.improvements <= 0} onClick={() => setDraft((current) => updateLanguage(current, language.id, { improvements: language.improvements - 1 }))}><Minus className="h-4 w-4" /></Button>
        <span className="min-w-28 text-center text-sm">+{language.improvements} proficiency</span>
        <Button type="button" size="icon" variant="outline" aria-label={`Increase ${language.name} proficiency`} onClick={() => setDraft((current) => updateLanguage(current, language.id, { improvements: language.improvements + 1 }))}><Plus className="h-4 w-4" /></Button>
        <Button
          type="button"
          size="sm"
          variant={language.accentRemoved ? 'secondary' : 'outline'}
          disabled={!language.accentRemoved && level < 4}
          onClick={() => setDraft((current) => updateLanguage(current, language.id, { accentRemoved: !language.accentRemoved }))}
        >
          {language.accentRemoved ? <><Check className="h-4 w-4" /> Accent removed</> : 'Remove accent (1 point)'}
        </Button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="w-full text-xs font-medium text-muted-foreground">Language modifier (choose one)</span>
        {([
          ['Relevance', LANGUAGE_RELEVANCE_MODIFIERS],
          ['Register', LANGUAGE_REGISTER_MODIFIERS],
        ] as const).map(([category, modifiers]) => (
          <div key={category} className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">{category}</span>
            {modifiers.map((modifier) => {
              const active = language.modifiers?.includes(modifier) ?? false;
              return <Button
                key={modifier}
                type="button"
                size="sm"
                variant={active ? 'secondary' : 'outline'}
                aria-pressed={active}
                onClick={() => setDraft((current) => updateLanguage(current, language.id, {
                  modifiers: active ? [] : [modifier],
                }))}
              >{active ? <Check className="h-4 w-4" /> : null}+{modifier}</Button>;
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

function LanguagesStep({ data, draft, setDraft }: Omit<ProficienciesStepProps, 'stepValue'>) {
  const available = languageProficiencyPoints(draft);
  const spent = languageProficiencySpent(draft);
  const defaultLanguage = draft.proficiencies.languages.find((language) => language.kind === 'default');
  const heritageLanguage = draft.proficiencies.languages.find((language) => language.kind === 'heritage');
  const suggestion = defaultLanguageSuggestion(draft, data);
  const settlement = selectedSettlementOption(draft, data);
  const heritageSuggestions = settlement?.heritageLanguageIds
    .map((id) => data.languages.find((language) => language.id === id)?.name)
    .filter((name): name is string => Boolean(name)) ?? [];

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-semibold">Free Languages</h3>
            <p className="mt-1 text-xs text-muted-foreground">Choose one accented regional default Language and one accented Heritage Language. If both are the same, the default Language represents both sources. Detailed starting settlements now supply their local default and historical-language context; legacy Citystates keep their canonical suggestions.</p>
          </div>
          <Badge variant={spent > available ? 'destructive' : 'secondary'}>Language proficiency {spent}/{available}</Badge>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-2 rounded-lg border p-3">
            <Label htmlFor="default-regional-language">Default regional language<FieldChange draft={draft} path="proficiencies.languages" /></Label>
            <Select value={defaultLanguage?.catalogId ?? ''} onValueChange={(value) => setDraft((current) => setCoreLanguage(current, 'default', value, data))}>
              <SelectTrigger id="default-regional-language"><SelectValue placeholder={suggestion ? `Suggested: ${suggestion.name}` : 'Choose regional language'} /></SelectTrigger>
              <SelectContent>{data.languages.filter((language) => !language.retired || language.id === defaultLanguage?.catalogId).map((language) => <SelectItem key={language.id} value={language.id} disabled={language.retired}>{language.name}</SelectItem>)}</SelectContent>
            </Select>
            {suggestion && <div className="text-xs text-muted-foreground">Settlement suggestion: {suggestion.name}</div>}
            {settlement?.languageLayers.length ? <div className="text-xs text-muted-foreground">Toponym/language layers: {settlement.languageLayers.join(' • ')}</div> : null}
          </div>
          <div className="space-y-2 rounded-lg border p-3">
            <Label htmlFor="heritage-language">Heritage language<FieldChange draft={draft} path="proficiencies.languages" /></Label>
            <Select value={heritageLanguage?.catalogId ?? ''} onValueChange={(value) => setDraft((current) => setCoreLanguage(current, 'heritage', value, data))}>
              <SelectTrigger id="heritage-language"><SelectValue placeholder={heritageSuggestions.length ? `Local layers: ${heritageSuggestions.join(', ')}` : 'Choose Heritage language'} /></SelectTrigger>
              <SelectContent>{data.languages.filter((language) => !language.retired || language.id === heritageLanguage?.catalogId).map((language) => <SelectItem key={language.id} value={language.id} disabled={language.retired}>{language.name}</SelectItem>)}</SelectContent>
            </Select>
            {heritageSuggestions.length > 0 && <div className="text-xs text-muted-foreground">Locally supported Heritage-language choices: {heritageSuggestions.join(', ')}. This remains a suggestion rather than a restriction.</div>}
          </div>
        </div>
      </section>

      {draft.proficiencies.languages.length > 0 && (
        <section className="space-y-3">
          <h3 className="font-semibold">Known Languages</h3>
          <div className="space-y-3">{draft.proficiencies.languages.filter(language => !isCoincidentHeritageLanguage(language, draft.proficiencies.languages) || language.improvements > 0 || language.accentRemoved || (language.modifiers?.length ?? 0) > 0).map((language) => <LanguageCard key={language.id} language={language} data={data} setDraft={setDraft} />)}</div>
        </section>
      )}

      <section className="space-y-3">
        <div>
          <h3 className="font-semibold">Acquire another Language</h3>
          <p className="mt-1 text-xs text-muted-foreground">A new accented Language costs 1 Language proficiency point. Its starting level declines with the number of distinct Languages already known.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {data.languages.filter((language) => !language.retired).map((language) => (
            <Button key={language.id} type="button" size="sm" variant="outline" disabled={spent >= available} onClick={() => setDraft((current) => addProficiencyLanguage(current, language.id, data))}>
              <Plus className="h-4 w-4" /> {language.name}{draft.proficiencies.languages.some((known) => known.catalogId === language.id) ? ' variant' : ''}
            </Button>
          ))}
        </div>
      </section>
    </div>
  );
}

export default function ProficienciesStep(props: ProficienciesStepProps) {
  const common = { data: props.data, draft: props.draft, setDraft: props.setDraft };
  switch (props.stepValue) {
    case 'proficiencies-pml': return <PmlStep {...common} />;
    case 'proficiencies-granted-skills-traits-talents': return <><SpecializationGuide /><GrantedTraitsStep {...common} /></>;
    case 'proficiencies-additional-traits-skills': return <><SpecializationGuide /><AdditionalSkillsStep {...common} initialSearch={props.initialSearch} /></>;
    case 'proficiencies-imported-traits-skills-talents': return <ImportedCapabilitiesStep {...props} />;
    case 'proficiencies-languages': return <LanguagesStep {...common} />;
    default: return null;
  }
}
