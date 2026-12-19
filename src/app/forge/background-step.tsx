'use client';

import FieldChange from '@/app/forge/field-change';
import { getAgeRankValue } from '@/lib/character-logic';
import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import Link from 'next/link';
import { localCampaign } from '@/lib/local-campaigns';
import { originAllowed } from '@/lib/campaign-origins';
import { Check, Search } from 'lucide-react';

import type { StaticData } from '@/data';
import { makeCatalogId } from '@/data/catalog-policy';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import type { CharacterDraft, SourcedSelection } from '@/lib/character-draft';
import { DESIRES, desireFromRoll, normalizeDesires, type DesireAdjustment, type DesireName } from '@/lib/rules/desires';
import { withCharacterRandom } from '@/lib/rules/preset-generation';
import { parseTragedyTemplate, resolveTragedySeed } from '@/lib/character-logic';
import { allowedEnvironNames, localeForRegion, selectedSettlementOption, settlementOptionsForRegion } from '@/lib/settlement-context';
import {
  ageBonusText,
  defaultSocialRankTitle,
  ageGroupRank,
  formatGrantedCapabilities,
  heritageWealthAdjustment,
  requiredDisabilityCount,
  socialRankTitleOptions,
  syncHeritageGrantedSelections,
} from '@/lib/rules/background';
import { getSpeciesChoice, syncIntrinsics } from '@/lib/rules/intrinsics';
import { cn } from '@/lib/utils';
import SuspenseSpinner from '@/components/suspense-spinner';

type BackgroundStepProps = {
  allowDisallowedInspection?: boolean;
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
  onClick: () => void;
  disabled?: boolean;
};


const OVERLAND_SVG_URL = '/api/data-assets/citystates/sondgara-overview.overlay.svg';
const CITYSTATE_ASSET_URL = '/api/data-assets/citystates';
const INKSCAPE_LABEL_NAMESPACE = 'http://www.inkscape.org/namespaces/inkscape';
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const OVERLAND_HIT_RADIUS_RATIO = 0.035;

const OVERLAND_CUSTOM_LOCATIONS: Record<string, { region: string; settlement: string }> = {
  'castel-ul-thanos': { region: 'Ulsh', settlement: 'Castel Ul Thanos' },
  'castel-heimnor': { region: 'Westlands', settlement: 'Castel Heimnor' },
  'castel-darken': { region: 'Restan', settlement: 'Castel Darken' },
  'free-city-gilgan': { region: 'Vasik Realms', settlement: 'Free City Gilgan' },
};

const OVERLAND_IMAGE_ALIASES: Record<string, string[]> = {
  'castel-ul-thanos': ['castel-ult-thanos'],
  'free-city-gilgan': ['free-city-gilban'],
};

function slugifyLocation(value: string) {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function settlementMarkerKeys(name: string, settlementType?: string | null) {
  const normalized = name.trim();
  const explicitPrefixes: Array<[RegExp, string]> = [
    [/^citystate\s+/i, 'citystate'],
    [/^free\s+city\s+/i, 'free-city'],
    [/^castel\s+/i, 'castel'],
  ];
  for (const [pattern, prefix] of explicitPrefixes) {
    if (pattern.test(normalized)) return [`${prefix}-${slugifyLocation(normalized.replace(pattern, ''))}`];
  }
  const slug = slugifyLocation(normalized);
  if (!slug) return [];
  const type = settlementType?.toLowerCase() ?? '';
  if (type.includes('citystate')) return [`citystate-${slug}`];
  if (type.includes('castel')) return [`castel-${slug}`];
  if (type.includes('free city')) return [`free-city-${slug}`];
  return [`citystate-${slug}`, `castel-${slug}`, `free-city-${slug}`, slug];
}

function markerStroke(circle: SVGCircleElement) {
  const inlineStroke = circle.getAttribute('stroke') ?? circle.style.stroke ?? '';
  if (inlineStroke.trim()) return inlineStroke.trim();
  return circle.ownerDocument.defaultView?.getComputedStyle(circle).stroke?.trim() ?? '';
}

function isBlackMarkerCircle(circle: SVGCircleElement) {
  const stroke = markerStroke(circle).toLowerCase().replace(/\s+/g, '');
  return stroke === 'black' || stroke === '#000' || stroke === '#000000' || stroke === 'rgb(0,0,0)' || stroke === 'rgba(0,0,0,1)';
}

function overlandReferenceLength(svg: SVGSVGElement | null) {
  if (!svg) return 183.56;
  const viewBox = svg.viewBox?.baseVal;
  if (viewBox?.width && viewBox?.height) return Math.min(viewBox.width, viewBox.height);
  const width = Number.parseFloat(svg.getAttribute('width') ?? '0');
  const height = Number.parseFloat(svg.getAttribute('height') ?? '0');
  if (width > 0 && height > 0) return Math.min(width, height);
  return 183.56;
}

function setOriginalMarkerHighlight(group: SVGGElement, highlighted: boolean) {
  const circles = Array.from(group.querySelectorAll<SVGCircleElement>('circle:not([data-dxd-overland-hit])'));
  circles.forEach((circle) => {
    if (circle.dataset.dxdOriginalStyle === undefined) {
      circle.dataset.dxdOriginalStyle = circle.getAttribute('style') ?? '';
      circle.dataset.dxdOriginalStrokeWidth = circle.ownerDocument.defaultView?.getComputedStyle(circle).strokeWidth ?? '0';
    }
    if (!highlighted) {
      const originalStyle = circle.dataset.dxdOriginalStyle ?? '';
      if (originalStyle) circle.setAttribute('style', originalStyle);
      else circle.removeAttribute('style');
      return;
    }
    circle.style.stroke = group.dataset.dxdOverlandSelected === 'true' ? '#0066cc' : '#ffffff';
    // SVG styles use map units: keep emphasis proportional to each original ring.
    const originalWidth = Number.parseFloat(circle.dataset.dxdOriginalStrokeWidth ?? '0');
    circle.style.strokeWidth = String(originalWidth * 1.5);
  });
}

function ChoiceCard({ selected, title, subtitle, meta, onClick, disabled = false }: ChoiceCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={cn(
        'relative rounded-lg border p-3 text-left transition-colors hover:bg-muted/60',
        selected && 'border-primary bg-primary/5 ring-1 ring-primary',
        disabled && 'cursor-not-allowed opacity-45 hover:bg-transparent',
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

function RegionSettlementStep({ data, draft, setDraft, allowDisallowedInspection = false }: Omit<BackgroundStepProps, 'stepValue'>) {
  const [originNotice, setOriginNotice] = useState('');
  const canChooseOrigin = (id: string) => allowDisallowedInspection || originAllowed(localCampaign(draft.campaignId).originPolicy, id);
  const overlandObjectRef = useRef<HTMLObjectElement>(null);
  const [showOverland, setShowOverland] = useState(false);
  const [overlandMounted, setOverlandMounted] = useState(false);
  const [overlandLoaded, setOverlandLoaded] = useState(false);
  const [mapSelectedMarker, setMapSelectedMarker] = useState<string | null>(null);
  const [settlementImageIndex, setSettlementImageIndex] = useState(0);
  const [settlementImageUnavailable, setSettlementImageUnavailable] = useState(false);
  const [settlementImageLoaded, setSettlementImageLoaded] = useState(false);
  const customRegion = draft.background.demographicSelections.find((entry) => entry.sourceDetail === 'Custom region');
  const customSettlement = draft.background.demographicSelections.find((entry) => entry.sourceDetail === 'Custom settlement');
  const custom = Boolean(customRegion || draft.background.regionId === 'region-other');
  const mapCustom = Boolean(mapSelectedMarker && OVERLAND_CUSTOM_LOCATIONS[mapSelectedMarker] && customRegion && customSettlement);
  const region = data.empires.find((item) => item.catalogId === draft.background.regionId);
  const settlementOptions = region ? settlementOptionsForRegion(region.name, data) : [];
  const selectedSettlement = selectedSettlementOption(draft, data);
  const locale = region ? localeForRegion(region.name, data) : null;
  const citystate = selectedSettlement
    ? data.citystates.find((item) => item.name === selectedSettlement.name)
    : undefined;
  const defaultLanguage = selectedSettlement?.defaultLanguageId
    ? data.languages.find((language) => language.id === selectedSettlement.defaultLanguageId)
    : null;

  const selectedMarkerKeys = useMemo(() => {
    if (mapSelectedMarker) return [mapSelectedMarker, ...(OVERLAND_IMAGE_ALIASES[mapSelectedMarker] ?? [])];
    if (selectedSettlement) {
      const keys = settlementMarkerKeys(selectedSettlement.name, selectedSettlement.settlementType);
      return keys.flatMap((key) => [key, ...(OVERLAND_IMAGE_ALIASES[key] ?? [])]);
    }
    if (customSettlement?.name) {
      const keys = settlementMarkerKeys(customSettlement.name);
      return keys.flatMap((key) => [key, ...(OVERLAND_IMAGE_ALIASES[key] ?? [])]);
    }
    return [];
  }, [customSettlement?.name, mapSelectedMarker, selectedSettlement]);

  const settlementImageKeys = selectedMarkerKeys.map((key) => key === 'free-city-gilgan' ? 'free-city-gilban' : key);
  const settlementImageKey = settlementImageKeys[settlementImageIndex] ?? null;
  const mapLocationName = mapSelectedMarker?.replaceAll('-', ' ') ?? selectedSettlement?.displayName ?? customSettlement?.name ?? 'Selected location';

  useEffect(() => {
    setSettlementImageIndex(0);
    setSettlementImageUnavailable(false);
    setSettlementImageLoaded(false);
  }, [selectedMarkerKeys.join('|')]);

  const resetLocationDependentHeritage = (current: CharacterDraft, regionId: string, settlementId: string | null) => {
    const candidate: CharacterDraft = {
      ...current,
      background: {
        ...current.background,
        regionId,
        settlementId,
      },
    };
    const allowed = new Set(allowedEnvironNames(candidate, data));
    const currentEnviron = data.heritagePackages.find((pkg) => pkg.id === candidate.background.environHeritageId)?.name ?? null;
    const clearEnvirons = settlementId === null || Boolean(currentEnviron && allowed.size && !allowed.has(currentEnviron));
    const background = clearEnvirons
      ? { ...candidate.background, environHeritageId: null }
      : candidate.background;
    const withoutStaleDefaultLanguage = {
      ...candidate,
      background,
      proficiencies: {
        ...candidate.proficiencies,
        languages: candidate.proficiencies.languages.filter((language) => language.kind !== 'default'),
      },
    };
    return syncIntrinsics(syncHeritageGrantedSelections(withoutStaleDefaultLanguage, data), data);
  };

  const chooseRegion = (regionId: string) => {
    setOriginNotice('');
    setMapSelectedMarker(null);
    setDraft((current) => resetLocationDependentHeritage(current, regionId, null));
  };

  const chooseSettlement = (settlementId: string) => {
    if (!region || !canChooseOrigin(settlementId)) return;
    setOriginNotice('');
    setMapSelectedMarker(null);
    setDraft((current) => resetLocationDependentHeritage(current, region.catalogId, settlementId));
  };

  const setCustomLocation = (kind: 'region' | 'settlement', value: string) => {
    setMapSelectedMarker(null);
    setDraft((current) => {
      const detail = kind === 'region' ? 'Custom region' : 'Custom settlement';
      const demographicSelections = [...current.background.demographicSelections.filter((entry) => entry.sourceDetail !== detail)];
      if (value.trim()) demographicSelections.push({ id: makeCatalogId('custom', `${kind}-${value}`), name: value.slice(0, 100), source: 'player', sourceDetail: detail });
      return { ...current, background: { ...current.background, regionId: 'region-other', settlementId: 'settlement-other', demographicSelections } };
    });
  };

  const toggleCustom = (enabled: boolean) => {
    setMapSelectedMarker(null);
    setDraft((current) => ({
      ...current,
      background: enabled
        ? { ...current.background, regionId: 'region-other', settlementId: 'settlement-other' }
        : { ...current.background, regionId: null, settlementId: null, demographicSelections: current.background.demographicSelections.filter((entry) => !['Custom region', 'Custom settlement'].includes(entry.sourceDetail ?? '')) },
    }));
  };

  const chooseCustomMapLocation = (marker: string, location: { region: string; settlement: string }) => {
    setMapSelectedMarker(marker);
    setDraft((current) => {
      const demographicSelections = current.background.demographicSelections.filter((entry) => !['Custom region', 'Custom settlement'].includes(entry.sourceDetail ?? ''));
      demographicSelections.push(
        { id: makeCatalogId('custom', `region-${location.region}`), name: location.region, source: 'player', sourceDetail: 'Custom region' },
        { id: makeCatalogId('custom', `settlement-${location.settlement}`), name: location.settlement, source: 'player', sourceDetail: 'Custom settlement' },
      );
      const candidate: CharacterDraft = {
        ...current,
        background: {
          ...current.background,
          regionId: 'region-other',
          settlementId: 'settlement-other',
          environHeritageId: null,
          demographicSelections,
        },
        proficiencies: {
          ...current.proficiencies,
          languages: current.proficiencies.languages.filter((language) => language.kind !== 'default'),
        },
      };
      return syncIntrinsics(syncHeritageGrantedSelections(candidate, data), data);
    });
  };

  const chooseMapMarker = (marker: string) => {
    const markerName = marker.replace(/^(?:citystate|free-city|castel)-/, '');
    for (const candidateRegion of data.empires) {
      const candidateSettlement = settlementOptionsForRegion(candidateRegion.name, data).find((option) => {
        const names = [option.name, option.displayName].map((name) => slugifyLocation(name).replace(/^(?:citystate|free-city|castel)-/, ''));
        return names.includes(markerName);
      });
      if (candidateSettlement) {
        if (!canChooseOrigin(candidateSettlement.id)) { setOriginNotice('This settlement is disallowed as a new starting origin.'); return; }
        setOriginNotice('');
        setMapSelectedMarker(marker);
        setDraft((current) => resetLocationDependentHeritage(current, candidateRegion.catalogId, candidateSettlement.id));
        return;
      }
    }
    const customLocation = OVERLAND_CUSTOM_LOCATIONS[marker];
    if (customLocation) {
      chooseCustomMapLocation(marker, customLocation);
      return;
    }
    setMapSelectedMarker(marker);
  };

  const syncOverlandHighlights = () => {
    const svgDocument = overlandObjectRef.current?.contentDocument;
    if (!svgDocument) return;
    const selected = new Set(selectedMarkerKeys);
    svgDocument.querySelectorAll<SVGGElement>('g[data-dxd-overland-marker]').forEach((group) => {
      const marker = group.dataset.dxdOverlandMarker ?? '';
      const isSelected = selected.has(marker);
      group.dataset.dxdOverlandSelected = isSelected ? 'true' : 'false';
      group.setAttribute('aria-pressed', String(isSelected));
      setOriginalMarkerHighlight(group, isSelected || group.dataset.dxdOverlandHover === 'true');
    });
  };

  useEffect(() => {
    if (!showOverland) return;
    syncOverlandHighlights();
  }, [showOverland, selectedMarkerKeys.join('|')]);

  const configureOverlandObject = () => {
    const svgDocument = overlandObjectRef.current?.contentDocument;
    if (!svgDocument) return;
    svgDocument.querySelectorAll<SVGGElement>('g').forEach((group) => {
      const marker = group.getAttributeNS(INKSCAPE_LABEL_NAMESPACE, 'label') ?? group.getAttribute('inkscape:label');
      if (!marker || marker === 'image' || marker === 'settlements') return;
      const circles = Array.from(group.querySelectorAll<SVGCircleElement>('circle:not([data-dxd-overland-hit])'));
      if (!circles.length || circles.every((circle) => isBlackMarkerCircle(circle))) return;

      group.dataset.dxdOverlandMarker = marker;
      group.setAttribute('role', 'button');
      group.setAttribute('tabindex', '0');
      group.setAttribute('aria-label', marker.replaceAll('-', ' '));
      group.style.cursor = 'pointer';
      // Focus is drawn by setHover below; native SVG outlines include the larger hit target.
      group.style.outline = 'none';

      if (!group.querySelector('[data-dxd-overland-hit]')) {
        const anchor = circles.reduce((largest, circle) => {
          const radius = Number.parseFloat(circle.getAttribute('r') ?? '0');
          const largestRadius = Number.parseFloat(largest.getAttribute('r') ?? '0');
          return radius > largestRadius ? circle : largest;
        }, circles[0]);
        const hitRadius = overlandReferenceLength(svgDocument.documentElement as unknown as SVGSVGElement) * OVERLAND_HIT_RADIUS_RATIO;
        const hit = svgDocument.createElementNS(SVG_NAMESPACE, 'circle');
        hit.dataset.dxdOverlandHit = 'true';
        hit.setAttribute('cx', anchor.getAttribute('cx') ?? '0');
        hit.setAttribute('cy', anchor.getAttribute('cy') ?? '0');
        hit.setAttribute('r', String(hitRadius));
        hit.setAttribute('fill', '#ffffff');
        hit.setAttribute('fill-opacity', '0.001');
        hit.setAttribute('stroke', 'none');
        hit.setAttribute('pointer-events', 'all');
        hit.style.cursor = 'pointer';
        group.appendChild(hit);
      }

      if (group.dataset.dxdOverlandBound === 'true') return;
      group.dataset.dxdOverlandBound = 'true';
      const activate = () => {
        chooseMapMarker(marker);
      };
      const setHover = (hovered: boolean) => {
        group.dataset.dxdOverlandHover = hovered ? 'true' : 'false';
        setOriginalMarkerHighlight(group, hovered || group.dataset.dxdOverlandSelected === 'true');
      };
      const hit = group.querySelector<SVGCircleElement>('[data-dxd-overland-hit]');
      hit?.addEventListener('pointerenter', () => setHover(true));
      hit?.addEventListener('pointerleave', () => setHover(false));
      hit?.addEventListener('click', activate);
      group.addEventListener('focus', () => setHover(true));
      group.addEventListener('blur', () => setHover(false));
      group.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        activate();
      });
    });
    syncOverlandHighlights();
    setOverlandLoaded(true);
  };

  const handleSettlementImageError = () => {
    if (settlementImageIndex + 1 < settlementImageKeys.length) {
      setSettlementImageLoaded(false);
      setSettlementImageIndex((current) => current + 1);
      return;
    }
    setSettlementImageUnavailable(true);
  };

  const handleSettlementImageLoad = () => {
    setSettlementImageLoaded(true);
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-3 md:grid-cols-2">
        <label className="flex items-start gap-3 rounded-lg border p-3"><Checkbox checked={custom} onCheckedChange={(value) => toggleCustom(Boolean(value))} /><span><span className="block font-medium">Other</span><span className="text-xs text-muted-foreground">Use a custom Region and Settlement outside the standard catalog.</span></span></label>
        <label className="flex items-start gap-3 rounded-lg border p-3"><Checkbox checked={showOverland} onCheckedChange={(value) => { const visible = Boolean(value); setShowOverland(visible); if (visible) setOverlandMounted(true); }} /><span><span className="block font-medium">Show Overland</span><span className="text-xs text-muted-foreground">Display the Sondgara overland map and select a marked settlement directly.</span></span></label>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="starting-region">Starting region<FieldChange draft={draft} path="background.regionId" /></Label>
          {custom && !mapCustom ? <Input id="starting-region" key={`custom-region-${customRegion?.name ?? ''}`} value={customRegion?.name ?? ''} onChange={(event) => setCustomLocation('region', event.target.value)} placeholder="Custom region" maxLength={100} /> : <Select key={`region-${draft.background.regionId ?? 'none'}-${mapCustom ? mapSelectedMarker : 'catalog'}`} value={draft.background.regionId ?? undefined} onValueChange={chooseRegion}>
            <SelectTrigger id="starting-region"><SelectValue placeholder="Choose a region" /></SelectTrigger>
            <SelectContent>
              {mapCustom && customRegion?.name && <SelectItem value="region-other">{customRegion.name}</SelectItem>}
              {data.empires.map((item) => (
                <SelectItem key={item.catalogId} value={item.catalogId}>
                  {item.region} — {item.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>}
        </div>
        <div className="space-y-2">
          <Label htmlFor="starting-settlement">Starting settlement<FieldChange draft={draft} path="background.settlementId" /></Label>
          {custom && !mapCustom ? <Input id="starting-settlement" key={`custom-settlement-${customSettlement?.name ?? ''}`} value={customSettlement?.name ?? ''} onChange={(event) => setCustomLocation('settlement', event.target.value)} placeholder="Custom settlement" maxLength={100} /> : <Select
            key={`settlement-${draft.background.regionId ?? 'none'}-${draft.background.settlementId ?? 'none'}`}
            value={draft.background.settlementId ?? undefined}
            onValueChange={chooseSettlement}
            disabled={!region && !mapCustom}
          >
            <SelectTrigger id="starting-settlement"><SelectValue placeholder={region || mapCustom ? 'Choose a settlement' : 'Choose a region first'} /></SelectTrigger>
            <SelectContent>
              {mapCustom && customSettlement?.name && <SelectItem value="settlement-other">{customSettlement.name}</SelectItem>}
              {settlementOptions.map((item) => (
                <SelectItem key={item.id} value={item.id} disabled={!canChooseOrigin(item.id)}>
                  {item.displayName}{item.workingGloss ? ` — ${item.workingGloss}` : ''}{item.population != null ? ` (${item.population.toLocaleString()})` : ''}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>}
        </div>
      </div>

      {(originNotice || (!allowDisallowedInspection && draft.background.settlementId && !canChooseOrigin(draft.background.settlementId))) && <p role="status" className="rounded-lg border p-3 text-sm">
        {originNotice || 'This character retains an origin that is no longer offered for new selections.'} <Link href="/maps" className="underline">Explore settlement details and maps</Link>
      </p>}
      {overlandMounted && (
        <div className="space-y-3" hidden={!showOverland} aria-hidden={!showOverland}>
          <div className="relative overflow-hidden rounded-lg border bg-muted/20">
            {!overlandLoaded && <SuspenseSpinner label="Loading overland map…" className="absolute inset-0 z-10 bg-card/90" />}
            <object
              ref={overlandObjectRef}
              data={OVERLAND_SVG_URL}
              type="image/svg+xml"
              aria-label="Sondgara overland settlement map"
              onLoad={configureOverlandObject}
              className={cn('block w-full', !overlandLoaded && 'invisible')}
              style={{ aspectRatio: '275.251 / 183.56' }}
            />
          </div>
          {settlementImageUnavailable && (
            <p role="status" className="rounded-lg border bg-muted/20 p-4 text-sm">
              Region map unavailable for {mapLocationName}. The overland marker remains selected.
            </p>
          )}
          {settlementImageKey && !settlementImageUnavailable && (
            <div className="relative min-h-[160px] overflow-hidden rounded-lg border bg-muted/20">
              {!settlementImageLoaded && <SuspenseSpinner label="Loading settlement map…" className="absolute inset-0 z-10 bg-card/90" />}
              <img
                key={settlementImageKey}
                src={`${CITYSTATE_ASSET_URL}/${settlementImageKey}.png`}
                alt={`${mapLocationName} region map`}
                onLoad={handleSettlementImageLoad}
                onError={handleSettlementImageError}
                className={cn('block h-auto w-full', !settlementImageLoaded && 'invisible')}
              />
            </div>
          )}
        </div>
      )}

      {(region || customRegion?.name || customSettlement?.name) && (
        <div className="rounded-lg bg-muted/50 p-4 text-sm">
          {region ? (
            <>
              <div className="font-medium">{region.region} — {region.name}</div>
              {locale && (
                <div className="mt-1 space-y-1 text-muted-foreground">
                  <div>{locale.name}: {locale.population.toLocaleString()} population</div>
                  <div><span className="font-medium text-foreground">Prominence:</span> {locale.currentDeitySpheres.join(', ')}</div>
                  <div>Early native deity: {locale.historicalDeity.name} ({locale.historicalDeity.status})</div>
                </div>
              )}
              {selectedSettlement && (
                <>
                  <div className="mt-3 font-medium">{selectedSettlement.displayName}{selectedSettlement.workingGloss ? ` — “${selectedSettlement.workingGloss}”` : ''}</div>
                  <div className="mt-1 text-muted-foreground">
                    {[selectedSettlement.settlementType, selectedSettlement.population != null ? `${selectedSettlement.population.toLocaleString()} population` : null, selectedSettlement.currentDeity ? `${selectedSettlement.currentDeity} sphere` : null].filter(Boolean).join(' • ')}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {citystate && <Badge variant="outline">{citystate.economicStatus}</Badge>}
                    {selectedSettlement.environs.map((environ) => <Badge key={environ} variant="secondary">{environ}</Badge>)}
                    {defaultLanguage && <Badge variant="outline">Default {defaultLanguage.name}</Badge>}
                  </div>
                  {selectedSettlement.languageLayers.length > 0 && (
                    <div className="mt-3 text-xs text-muted-foreground">Language/toponym layers: {selectedSettlement.languageLayers.join(' • ')}</div>
                  )}
                  {selectedSettlement.nameStatus !== 'CANONICAL' && (
                    <div className="mt-2 text-xs text-muted-foreground">Name status: {selectedSettlement.nameStatus.replaceAll('_', ' ').toLowerCase()}. English glosses remain available for table play.</div>
                  )}
                </>
              )}
            </>
          ) : (
            <>
              <div className="font-medium">{[customRegion?.name, customSettlement?.name].filter(Boolean).join(' — ')}</div>
              <div className="mt-1 text-muted-foreground">Map-selected or custom location outside the standard settlement catalogue.</div>
            </>
          )}
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        Starting location is a prerequisite for Heritage. Its local terrain constrains Environs Heritage and also informs Culture/Society recommendations, language suggestions, contextual Region/Settlement specializations, and later Wealth calculations.
      </p>
    </div>
  );
}

function ageGroupsByRank(data: StaticData) {
  return [...data.ageGroups].sort((a, b) => getAgeRankValue(a.rank) - getAgeRankValue(b.rank));
}

function DemographicsStep({ data, draft, setDraft }: Omit<BackgroundStepProps, 'stepValue'>) {
  const group = getSpeciesChoice(draft, data)?.group ?? null;
  const rank = ageGroupRank(draft, data);
  const bonus = ageBonusText(draft, data);
  const ageModifier = data.attributeModifiers.find((entry) => entry.Group === draft.background.ageGroup);
  const secondary = data.characteristicModifiers.find((entry) => entry.Group === draft.background.ageGroup);
  const setBackground = (changes: Partial<CharacterDraft['background']>) => {
    setDraft((current) => syncIntrinsics(
      syncHeritageGrantedSelections({ ...current, background: { ...current.background, ...changes } }, data),
      data,
    ));
  };
  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2"><Label htmlFor="demographic-sex">Sex<FieldChange draft={draft} path="background.sex" /></Label><Select value={draft.background.sex ?? undefined} onValueChange={(sex) => setBackground({ sex: sex as CharacterDraft['background']['sex'], geneticallyFemale: sex === 'Male' ? false : draft.background.geneticallyFemale })}><SelectTrigger id="demographic-sex"><SelectValue placeholder="Choose Sex" /></SelectTrigger><SelectContent>{['Male','Female','Intersex'].map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-2"><Label htmlFor="demographic-gender">Gender<FieldChange draft={draft} path="background.gender" /></Label><Select value={draft.background.gender ?? undefined} onValueChange={(gender) => setBackground({ gender: gender as CharacterDraft['background']['gender'] })}><SelectTrigger id="demographic-gender"><SelectValue placeholder="Choose Gender" /></SelectTrigger><SelectContent>{['Male','Female','Non-binary'].map((value) => <SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-2 md:col-span-2"><Label htmlFor="demographic-handedness">Handedness<FieldChange draft={draft} path="background.handedness" /></Label><Select value={draft.background.handedness ?? 'Right'} onValueChange={(handedness) => setBackground({ handedness: handedness as CharacterDraft['background']['handedness'] })}><SelectTrigger id="demographic-handedness"><SelectValue placeholder="Choose handedness" /></SelectTrigger><SelectContent><SelectItem value="Right">Right-handed</SelectItem><SelectItem value="Left">Left-handed</SelectItem></SelectContent></Select></div>
        <label className={cn('flex items-start gap-3 rounded-lg border p-3 md:col-span-2', draft.background.sex === 'Male' && 'opacity-50')}><Checkbox disabled={draft.background.sex === 'Male' || !draft.background.sex} checked={draft.background.geneticallyFemale} onCheckedChange={(value) => setBackground({ geneticallyFemale: Boolean(value) })} /><span><span className="block font-medium">Female Differentiation</span><span className="text-xs text-muted-foreground">Apply genetically female adjustments. Available for non-Male Sex; applies the Group's structured female Attribute, characteristic, Trait, and managed-concern adjustments.</span></span></label>
      </div>
      <Separator />
      <div className="grid gap-4 md:grid-cols-3">
        <div className="space-y-2"><Label htmlFor="demographic-age-group">Age Group<FieldChange draft={draft} path="background.ageGroup" /></Label><Select value={draft.background.ageGroup ?? undefined} onValueChange={(ageGroup) => setBackground({ ageGroup, ageYears: null })}><SelectTrigger id="demographic-age-group"><SelectValue placeholder="Choose Age Group" /></SelectTrigger><SelectContent preserveOrder>{ageGroupsByRank(data).map((entry) => <SelectItem key={`${entry.rank}-${entry.ageGroup}`} value={entry.ageGroup}>{entry.ageGroup} [{entry.rank}]</SelectItem>)}</SelectContent></Select></div>
        <div className="space-y-2"><Label htmlFor="demographic-age-years">Age in years<FieldChange draft={draft} path="background.ageYears" /></Label><Input id="demographic-age-years" type="number" min={0} value={draft.background.ageYears ?? ''} onChange={(event) => setBackground({ ageYears: event.target.value === '' ? null : Math.max(0, Number.parseInt(event.target.value, 10) || 0) })} placeholder={group ? `Generated for ${group.name} or enter manually` : 'Set now or after Group'} /></div>
        <div className="space-y-2"><Label htmlFor="demographic-birth-month">Birth Month<FieldChange draft={draft} path="background.birthMonth" /></Label><Select value={draft.background.birthMonth?.toString()} onValueChange={(value) => setBackground({ birthMonth: Number(value) })}><SelectTrigger id="demographic-birth-month"><SelectValue placeholder="Month 1–12" /></SelectTrigger><SelectContent>{Array.from({ length: 12 }, (_, index) => index + 1).map((month) => <SelectItem key={month} value={String(month)}>Month {month}</SelectItem>)}</SelectContent></Select></div>
      </div>
      {draft.background.ageGroup && <div className="rounded-lg border bg-muted/30 p-4 text-sm"><div className="flex flex-wrap gap-2"><Badge variant="outline">Age Rank {rank ?? '?'}</Badge>{bonus && <Badge variant="secondary">Bonus {bonus}</Badge>}<Badge variant="outline">Required Disads {requiredDisabilityCount(draft, data)}</Badge></div><div className="mt-3 text-xs text-muted-foreground">Age Group modifiers: {ageModifier ? `CCA ${ageModifier.CCA}, RCA ${ageModifier.RCA}, REF ${ageModifier.REF}, INT ${ageModifier.INT}, KNO ${ageModifier.KNO}, PRE ${ageModifier.PRE}, POW ${ageModifier.POW}, STR ${ageModifier.STR}, FOR ${ageModifier.FOR}, MOV ${ageModifier.MOV}, ZED ${ageModifier.ZED}` : 'none'}; secondary Body {secondary?.Bodypoints ?? 0}, Build {secondary?.Build ?? 0}, Stature {secondary?.Stature ?? 0}, Resilience {secondary?.Resilience ?? 0}.</div></div>}
    </div>
  );
}

function AgeStep({ data, draft, setDraft }: Omit<BackgroundStepProps, 'stepValue'>) {
  return (
    <div className="space-y-5">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="age-group">Age group<FieldChange draft={draft} path="background.ageGroup" /></Label>
          <Select
            value={draft.background.ageGroup ?? undefined}
            onValueChange={(ageGroup) =>
              setDraft((current) => syncIntrinsics({
                ...current,
                background: { ...current.background, ageGroup, ageYears: null },
              }, data))
            }
          >
            <SelectTrigger id="age-group"><SelectValue placeholder="Choose an age group" /></SelectTrigger>
            <SelectContent preserveOrder>
              {ageGroupsByRank(data).map((item) => (
                <SelectItem key={`${item.rank}-${item.ageGroup}`} value={item.ageGroup}>
                  {item.ageGroup} [{item.rank}]
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="age-years">Exact age in years (optional for now)<FieldChange draft={draft} path="background.ageYears" /></Label>
          <Input
            id="age-years"
            type="number"
            min={0}
            value={draft.background.ageYears ?? ''}
            placeholder="Resolve after Species if needed"
            onChange={(event) => {
              const value = event.target.value;
              setDraft((current) => syncIntrinsics({
                ...current,
                background: {
                  ...current.background,
                  ageYears: value === '' ? null : Math.max(0, Number.parseInt(value, 10) || 0),
                },
              }, data));
            }}
          />
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        Exact age brackets are species-dependent. The Forge accepts the age group now and will validate or generate exact years after Species is established.
      </p>
    </div>
  );
}

function HeritageStep({ data, draft, setDraft }: Omit<BackgroundStepProps, 'stepValue'>) {
  const selectedRegion = data.empires.find((item) => item.catalogId === draft.background.regionId);
  const settlement = selectedSettlementOption(draft, data);
  const allowedEnvirons = new Set(allowedEnvironNames(draft, data));
  const heritageGranted = draft.proficiencies.granted.filter((item) => item.source === 'heritage');
  const heritageCapabilityText = formatGrantedCapabilities(heritageGranted);
  const heritageRankAdjustment = [draft.background.culturalHeritageId, draft.background.environHeritageId, draft.background.societalHeritageId]
    .filter(Boolean)
    .map((id) => data.heritagePackages.find((pkg) => pkg.id === id)?.social ?? 0)
    .reduce((sum, value) => sum + value, 0);

  const categories = [
    { kind: 'culture', title: 'Culture', selectedId: draft.background.culturalHeritageId },
    { kind: 'environs', title: 'Environs', selectedId: draft.background.environHeritageId },
    { kind: 'society', title: 'Society', selectedId: draft.background.societalHeritageId },
  ] as const;

  const selectPackage = (kind: 'culture' | 'environs' | 'society', id: string) => {
    const pkg = data.heritagePackages.find((entry) => entry.id === id);
    if (kind === 'environs' && pkg && allowedEnvirons.size && !allowedEnvirons.has(pkg.name)) return;
    setDraft((current) => {
      const background = { ...current.background };
      if (kind === 'culture') background.culturalHeritageId = background.culturalHeritageId === id ? null : id;
      if (kind === 'environs') background.environHeritageId = background.environHeritageId === id ? null : id;
      if (kind === 'society') background.societalHeritageId = background.societalHeritageId === id ? null : id;
      return syncIntrinsics(syncHeritageGrantedSelections({ ...current, background }, data), data);
    });
  };

  if (!selectedRegion || !settlement) {
    return (
      <div className="rounded-lg border border-dashed p-6 text-sm">
        <div className="font-medium">Starting Region & Settlement is required before Heritage.</div>
        <p className="mt-2 text-muted-foreground">Choose the character's origin first. The settlement establishes which Environs Heritage packages are valid and supplies the regional context used by several Heritage grants.</p>
      </div>
    );
  }

  return (
    <div className="space-y-7">
      {categories.map((category) => {
        const packages = data.heritagePackages.filter((pkg) => pkg.kind === category.kind);
        const recommendedNames = new Set(
          category.kind === 'culture'
            ? settlement.cultureRecommendations
            : category.kind === 'society'
              ? settlement.societyRecommendations
              : settlement.environs,
        );
        return (
          <section key={category.kind} className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-semibold">{category.title} Heritage</h3>
              <span className="text-xs text-muted-foreground">
                {category.kind === 'environs' ? 'Only local Environs are selectable' : 'Local recommendations are marked'}
              </span>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {packages.map((pkg) => {
                const recommended = recommendedNames.has(pkg.name);
                const incompatible = category.kind === 'environs' && allowedEnvirons.size > 0 && !allowedEnvirons.has(pkg.name);
                return (
                  <ChoiceCard
                    key={pkg.id}
                    selected={category.selectedId === pkg.id}
                    disabled={incompatible}
                    title={pkg.name}
                    subtitle={`${pkg.grants.length} granted capabilities${recommended ? category.kind === 'environs' ? ' • local environ' : ' • locally plausible' : incompatible ? ' • not present at starting settlement' : ''}`}
                    meta={`Wealth ${pkg.wealth >= 0 ? '+' : ''}${pkg.wealth}`}
                    onClick={() => selectPackage(category.kind, pkg.id)}
                  />
                );
              })}
            </div>
          </section>
        );
      })}
      <section className="rounded-lg border bg-muted/20 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{selectedRegion.region}</Badge>
          <Badge variant="outline">{settlement.displayName}</Badge>
          {settlement.population != null && <Badge variant="outline">Pop. {settlement.population.toLocaleString()}</Badge>}
          <Badge variant="outline">Wealth {heritageWealthAdjustment(draft, data) >= 0 ? '+' : ''}{heritageWealthAdjustment(draft, data)}</Badge>
          <Badge variant="outline">Rank {heritageRankAdjustment >= 0 ? '+' : ''}{heritageRankAdjustment}</Badge>
          <Badge variant="secondary">Age Group {draft.background.ageGroup ?? 'unassigned'}</Badge>
        </div>
        <div className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Granted Heritage capabilities</div>
        <p className="mt-1 text-sm leading-relaxed">{heritageCapabilityText.length ? heritageCapabilityText.join(', ') : 'Select Culture, Environs, and Society.'}</p>
        <div className="mt-3 text-xs text-muted-foreground">
          Environs is location-bound here: {settlement.environs.join(', ')}. Culture and Society remain player choices; local recommendations are highlighted rather than forced.
        </div>
      </section>
    </div>
  );
}

function SocialRankStep({ data, draft, setDraft }: Omit<BackgroundStepProps, 'stepValue'>) {
  const selectedSocietyPackage = data.heritagePackages.find(
    (pkg) => pkg.id === draft.background.societalHeritageId,
  );
  const defaultRank = selectedSocietyPackage
    ? data.socialRanks.find((rank) => rank.society === selectedSocietyPackage.name)
    : undefined;

  const selectedRank = data.socialRanks.find((rank) => rank.catalogId === draft.background.socialRankId);

  useEffect(() => {
    const targetRank = selectedRank ?? (!draft.background.socialRankId ? defaultRank : undefined);
    if (!targetRank) return;
    const validTitles = socialRankTitleOptions(targetRank, draft.background.gender);
    const titleIsValid = Boolean(draft.background.socialRankTitle && validTitles.includes(draft.background.socialRankTitle));
    if (draft.background.socialRankId === targetRank.catalogId && titleIsValid) return;
    setDraft((current) => ({
      ...current,
      background: {
        ...current.background,
        socialRankId: current.background.socialRankId ?? targetRank.catalogId,
        socialRank: current.background.socialRank ?? targetRank.socialRank,
        socialRankTitle: titleIsValid
          ? current.background.socialRankTitle
          : defaultSocialRankTitle(targetRank, current.background.gender),
      },
    }));
  }, [
    defaultRank,
    selectedRank,
    draft.background.socialRankId,
    draft.background.socialRankTitle,
    draft.background.gender,
    setDraft,
  ]);

  return (
    <div className="space-y-4">
      {selectedSocietyPackage && (
        <p className="text-sm text-muted-foreground">
          Current Society Heritage: <span className="font-medium text-foreground">{selectedSocietyPackage.name}</span>. The matching social-rank entry is selected by default; you may choose another rank.
        </p>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        {data.socialRanks.map((rank) => (
          <ChoiceCard
            key={rank.catalogId}
            selected={draft.background.socialRankId === rank.catalogId}
            title={rank.society}
            subtitle={`${rank.titles.join(' • ')}${selectedSocietyPackage?.name === rank.society ? ' • matches Society Heritage' : ''}`}
            meta={`Social Rank ${rank.socialRank}`}
            onClick={() =>
              setDraft((current) => syncIntrinsics({
                ...current,
                background: {
                  ...current.background,
                  socialRankId: rank.catalogId,
                  socialRank: rank.socialRank,
                  socialRankTitle: defaultSocialRankTitle(rank, current.background.gender),
                },
              }, data))
            }
          />
        ))}
      </div>
      {draft.background.socialRankId && (() => {
        const rank = data.socialRanks.find((item) => item.catalogId === draft.background.socialRankId);
        if (!rank) return null;
        const options = socialRankTitleOptions(rank, draft.background.gender);
        return <div className="max-w-md space-y-2 rounded-lg border p-3"><Label htmlFor="social-rank-title">Social Rank title<FieldChange draft={draft} path="background.socialRankTitle" /></Label><Select value={draft.background.socialRankTitle ?? ''} onValueChange={(value) => setDraft((current) => ({ ...current, background: { ...current.background, socialRankTitle: value } }))}><SelectTrigger id="social-rank-title"><SelectValue placeholder="Choose social title" /></SelectTrigger><SelectContent>{options.map((title) => <SelectItem key={title} value={title}>{title}</SelectItem>)}</SelectContent></Select><p className="text-xs text-muted-foreground">The numeric Social Rank remains mechanical; this is the character's displayed title or honorific.</p></div>;
      })()}
    </div>
  );
}

function PersonalityStep({ data, draft, setDraft }: Omit<BackgroundStepProps, 'stepValue'>) {
  const [query, setQuery] = useState('');
  const choices = useMemo(
    () => data.descriptors.flatMap((row) => Object.entries(row)
      .filter(([key]) => key !== 'd66')
      .map(([band, name]) => ({
        id: makeCatalogId('personality', String(name)),
        name: String(name),
        sourceDetail: `Descriptor ${row.d66}/${band}`,
      }))),
    [data.descriptors],
  );
  const filtered = choices.filter((choice) => choice.name.toLowerCase().includes(query.toLowerCase()));
  const selectedIds = new Set(draft.background.personality.map((item) => item.id));

  const toggle = (choice: (typeof choices)[number]) => {
    setDraft((current) => {
      const exists = current.background.personality.some((item) => item.id === choice.id);
      const personality = exists
        ? current.background.personality.filter((item) => item.id !== choice.id)
        : [
            ...current.background.personality,
            {
              id: choice.id,
              name: choice.name,
              source: 'player' as const,
              sourceDetail: choice.sourceDetail,
            },
          ];
      return { ...current, background: { ...current.background, personality } };
    });
  };

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search 108 descriptors" aria-label="Search personality descriptors" className="pl-9" />
      </div>
      {draft.background.personality.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {draft.background.personality.map((item) => (
            <Button key={item.id} size="sm" variant="secondary" onClick={() => toggle({ id: item.id, name: item.name, sourceDetail: item.sourceDetail ?? '' })}>
              {item.name} ×
            </Button>
          ))}
        </div>
      )}
      <ScrollArea className="h-[320px] rounded-lg border p-2">
        <div className="mx-[5px] mt-[5px] grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((choice) => (
            <ChoiceCard
              key={choice.id}
              selected={selectedIds.has(choice.id)}
              title={choice.name}
              subtitle={choice.sourceDetail}
              onClick={() => toggle(choice)}
            />
          ))}
        </div>
      </ScrollArea>
    </div>
  );
}

function TragedyStep({ data, draft, setDraft }: Omit<BackgroundStepProps, 'stepValue'>) {
  const selected = data.tragedySeeds.find((item) => item.catalogId === draft.background.tragedySeedId);
  const imported = !selected && draft.background.tragedySeedId && draft.background.tragedySeedText;
  const [manualValues, setManualValues] = useState<Record<string, string>>({});
  const placeholders = selected
    ? parseTragedyTemplate(selected.seed).map((keyword, index) => ({
        keyword,
        key: `${keyword.toLowerCase()}-${index}`,
      }))
    : [];
  const citystatePlaceholders = placeholders.filter((placeholder) => placeholder.keyword.toLowerCase() === 'citystate');
  const selectedCitystate = citystatePlaceholders
    .map((placeholder) => manualValues[placeholder.key])
    .find(Boolean);

  const tableValues = (keyword: string, citystate?: string) => {
    const values = data.randomPersonItemDeity.flatMap((row) => {
      const column = Object.keys(row).find((key) => key.toLowerCase() === keyword.toLowerCase()) as keyof typeof row | undefined;
      if (citystate) {
        const rowCitystate = String(row.Citystate ?? '');
        if (rowCitystate !== citystate) return [];
      }
      const rawValue = column ? String(row[column] ?? '') : '';
      const splitValues = keyword.toLowerCase() === 'deity' ? rawValue.split('>').map((value) => value.trim()) : [rawValue];
      return splitValues.filter(Boolean).map((value) => ({ value, d66: row.d66 }));
    });
    return Array.from(new Map(values.map((entry) => [entry.value, entry])).values());
  };

  const applyManualValue = (key: string, value: string) => {
    const changedPlaceholder = placeholders.find((placeholder) => placeholder.key === key);
    const nextValues = Object.fromEntries(
      Object.entries({ ...manualValues, [key]: value }).filter(([placeholderKey]) =>
        changedPlaceholder?.keyword.toLowerCase() !== 'citystate' ||
        placeholders.find((placeholder) => placeholder.key === placeholderKey)?.keyword.toLowerCase() !== 'deity',
      ),
    );
    setManualValues(nextValues);
    if (selected) {
      const occurrenceCounts = new Map<string, number>();
      const resolvedText = selected.seed.replace(/\((.*?)\)/g, (match, name: string) => {
        const normalizedName = name.toLowerCase();
        const occurrence = occurrenceCounts.get(normalizedName) ?? 0;
        occurrenceCounts.set(normalizedName, occurrence + 1);
        const placeholder = placeholders.filter((entry) => entry.keyword.toLowerCase() === normalizedName)[occurrence];
        return placeholder ? nextValues[placeholder.key] ?? match : match;
      });
      setDraft((current) => ({
        ...current,
        background: { ...current.background, tragedySeedText: resolvedText },
      }));
    }
  };

  const resolve = (item: StaticData['tragedySeeds'][number]) => {
    setDraft(current => withCharacterRandom(current, data, (candidate, random) => ({
      ...candidate,
      background: { ...candidate.background, tragedySeedId: item.catalogId, tragedySeedText: resolveTragedySeed(item.seed, data.randomPersonItemDeity, random) },
    })));
  };

  return (
    <div className="space-y-5">
      <div>
        <Select
          value={draft.background.tragedySeedId ?? undefined}
          onValueChange={(id) => {
            const item = data.tragedySeeds.find((entry) => entry.catalogId === id);
            if (item) {
              setManualValues({});
              resolve(item);
            }
          }}
        >
          <SelectTrigger className="flex-1" aria-label="Tragedy template"><SelectValue placeholder="Choose a tragedy template" /></SelectTrigger>
          <SelectContent>
            {imported && <SelectItem value={draft.background.tragedySeedId!}>Imported: {draft.background.tragedySeedText}</SelectItem>}
            {data.tragedySeeds.map((item) => (
              <SelectItem key={item.catalogId} value={item.catalogId}>{item.d66}: {item.seed}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {selected && (
        <div className="rounded-lg border p-4">
          <div className="text-xs uppercase tracking-wide text-muted-foreground">Template</div>
          <div className="mt-1 text-sm">{selected.seed}</div>
          <Separator className="my-3" />
          <div className="text-xs uppercase tracking-wide text-muted-foreground">Resolved tragedy</div>
          <div className="mt-1 font-medium">{draft.background.tragedySeedText}</div>
        </div>
      )}
      {selected && placeholders.length > 0 && (
        <div className="rounded-lg border p-4">
          <div className="text-xs uppercase tracking-wide text-muted-foreground">Placeholder values</div>
          <div className="mt-1 text-sm text-muted-foreground">Select a value to use it wherever that placeholder appears in the template.</div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {placeholders.map((placeholder) => {
              const isDeity = placeholder.keyword.toLowerCase() === 'deity';
              const rows = tableValues(placeholder.keyword, isDeity && citystatePlaceholders.length > 0 ? selectedCitystate : undefined);
              const selectedValue = manualValues[placeholder.key];
              return (
                <label key={placeholder.key} className="space-y-1">
                  <span className="text-sm font-medium">{placeholder.keyword} {placeholders.filter((entry) => entry.keyword === placeholder.keyword).length > 1 ? `#${placeholders.filter((entry) => entry.keyword === placeholder.keyword).indexOf(placeholder) + 1}` : ''}</span>
                  <Select
                    value={selectedValue}
                    onValueChange={(value) => {
                      const row = rows.find((entry) => entry.value === value);
                      if (row) applyManualValue(placeholder.key, row.value);
                    }}
                  >
                    <SelectTrigger aria-label={`Choose ${placeholder.keyword} value`}>
                      <SelectValue placeholder={`Choose a ${placeholder.keyword.toLowerCase()}`} />
                    </SelectTrigger>
                    <SelectContent>
                      {rows.map((row) => (
                        <SelectItem key={`${placeholder.key}-${row.value}`} value={row.value}>
                          {row.d66}: {row.value}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {isDeity && citystatePlaceholders.length > 0 && !selectedCitystate && (
                    <span className="text-xs text-muted-foreground">Choose a Citystate first.</span>
                  )}
                </label>
              );
            })}
          </div>
        </div>
      )}
      {imported && <div className="rounded-lg border p-4"><div className="text-xs uppercase tracking-wide text-muted-foreground">Imported resolved tragedy</div><div className="mt-1 font-medium">{draft.background.tragedySeedText}</div></div>}
    </div>
  );
}

function DisabilitiesStep({ data, draft, setDraft }: Omit<BackgroundStepProps, 'stepValue'>) {
  const [query, setQuery] = useState('');
  const filtered = data.disabilities.filter((item) =>
    item.disability.toLowerCase().includes(query.toLowerCase()),
  );
  const selectedIds = new Set(draft.background.disabilities.map((item) => item.id));
  const required = requiredDisabilityCount(draft, data);
  const toggle = (item: StaticData['disabilities'][number]) => {
    setDraft((current) => {
      const exists = current.background.disabilities.some((entry) => entry.id === item.catalogId);
      const disabilities: SourcedSelection[] = exists
        ? current.background.disabilities.filter((entry) => entry.id !== item.catalogId)
        : [
            ...current.background.disabilities,
            {
              id: item.catalogId,
              name: item.disability,
              source: 'player',
              sourceDetail: `Disability table ${item.d66}`,
              level: 1,
            },
          ];
      return {
        ...current,
        background: { ...current.background, disabilities, disabilitiesReviewed: true },
      };
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 p-4"><div><div className="font-medium">Required Disads: {required}</div><div className="text-xs text-muted-foreground">Selected {draft.background.disabilities.length}. Extra negotiated Disabilities may remain selected.</div></div><Button type="button" size="sm" variant={draft.background.disabilitiesReviewed ? 'secondary' : 'outline'} onClick={() => setDraft((current) => ({ ...current, background: { ...current.background, disabilitiesReviewed: true } }))}>Review complete</Button></div>
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search disabilities" aria-label="Search disabilities" className="pl-9" />
        </div>
        <Button
          type="button"
          variant={draft.background.disabilitiesReviewed && draft.background.disabilities.length === 0 ? 'default' : 'outline'}
          onClick={() =>
            setDraft((current) => ({
              ...current,
              background: { ...current.background, disabilities: [], disabilitiesReviewed: true },
            }))
          }
        >
          None
        </Button>
      </div>
      {draft.background.disabilities.length > 0 && <div className="space-y-2">
        <p className="text-xs text-muted-foreground">Only voluntary Trade-off Disabilities negotiated with the GM add Skillpoints. Age-required, granted, and imported Disabilities are not automatically compensated.</p>
        {draft.background.disabilities.map(item => <div key={item.id} className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
          <Badge variant="secondary">{item.name}</Badge>
          {item.source === 'player' && <label className="flex items-center gap-2 text-sm"><Checkbox checked={item.tradeOffApproved === true} onCheckedChange={checked => setDraft(current => ({ ...current, background: { ...current.background, disabilities: current.background.disabilities.map(entry => entry.id === item.id ? { ...entry, tradeOffApproved: checked === true } : entry) } }))} /> GM-approved Trade-off</label>}
        </div>)}
      </div>}
      <div className="grid gap-2 sm:grid-cols-2">
        {filtered.map((item) => (
          <label key={item.catalogId} className="flex cursor-pointer gap-3 rounded-lg border p-3 hover:bg-muted/50">
            <Checkbox checked={selectedIds.has(item.catalogId)} onCheckedChange={() => toggle(item)} />
            <span className="min-w-0">
              <span className="block font-medium">{item.disability}</span>
              <span className="text-xs text-muted-foreground">D66 {item.d66} • Cost {item.cost}</span>
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}

function BeliefStep({ data, draft, setDraft }: Omit<BackgroundStepProps, 'stepValue'>) {
  const selectedBelief = data.beliefs.find((item) => item.catalogId === draft.background.beliefId);
  const selectedRegion = data.empires.find((item) => item.catalogId === draft.background.regionId);
  const settlement = selectedSettlementOption(draft, data);
  const locale = selectedRegion ? localeForRegion(selectedRegion.name, data) : null;

  return (
    <div className="space-y-5">
      {settlement && (
        <div className="rounded-lg bg-muted/50 p-4 text-sm">
          <div className="font-medium">Local worship context — {settlement.displayName}</div>
          <div className="mt-1 text-muted-foreground">
            {settlement.currentDeity ? `Current divine sphere: ${settlement.currentDeity}. ` : ''}
            {locale ? `The wider ${locale.name} is covered by ${locale.currentDeitySpheres.join(' and ')}.` : ''}
          </div>
          {locale?.historicalDeity && (
            <div className="mt-1 text-xs text-muted-foreground">
              Historical layer: {locale.historicalDeity.name} ({locale.historicalDeity.status}) — {locale.historicalDeity.role}.
            </div>
          )}
          <div className="mt-2 text-xs text-muted-foreground">This is origin context only. Belief & Worship remains unrestricted by region.</div>
        </div>
      )}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {data.beliefs.map((belief) => (
          <ChoiceCard
            key={belief.catalogId}
            selected={draft.background.beliefId === belief.catalogId}
            title={belief.keyword}
            subtitle={belief.description}
            onClick={() =>
              setDraft((current) => ({
                ...current,
                background: {
                  ...current.background,
                  beliefId: belief.catalogId,
                  deityId: belief.isDeity ? current.background.deityId : null,
                },
              }))
            }
          />
        ))}
      </div>
      {selectedBelief?.isDeity && (
        <div className="space-y-2 rounded-lg border p-4">
          <Label htmlFor="belief-deity">Deity<FieldChange draft={draft} path="background.deityId" /></Label>
          <p className="text-xs text-muted-foreground">Any known deity may be chosen; no regional restriction is imposed.</p>
          <Select
            value={draft.background.deityId ?? undefined}
            onValueChange={(deityId) =>
              setDraft((current) => ({
                ...current,
                background: { ...current.background, deityId },
              }))
            }
          >
            <SelectTrigger id="belief-deity"><SelectValue placeholder="Choose a deity" /></SelectTrigger>
            <SelectContent>
              {data.deities.map((deity) => {
                const local = deity.deity === settlement?.currentDeity;
                const historical = deity.deity === locale?.historicalDeity?.name;
                return (
                  <SelectItem key={deity.catalogId} value={deity.catalogId}>
                    {deity.deity} — {deity.domains.join(', ')}{local ? ' • local sphere' : historical ? ` • historical ${locale?.historicalDeity.status.toLowerCase()}` : ''}
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        </div>
      )}
    </div>
  );
}

function DesiresStep({ data, draft, setDraft }: Omit<BackgroundStepProps, 'stepValue'>) {
  const selected = normalizeDesires(draft.background.desires);
  const deity = data.deities.find(item => item.catalogId === draft.background.deityId);
  const add = (name: DesireName) => setDraft(current => {
    const desires = normalizeDesires(current.background.desires);
    if (desires.length >= 2 || !DESIRES.some(entry => entry.name === name)) return current;
    return { ...current, background: { ...current.background, desires: [...desires, { name, context: '' }] } };
  });
  const roll = (adjustment: DesireAdjustment) => setDraft(current => withCharacterRandom(current, data, (candidate, random) => {
    const desires = normalizeDesires(candidate.background.desires);
    if (desires.length >= 2) return candidate;
    const name = desireFromRoll(1 + Math.floor(random() * 6), adjustment);
    return { ...candidate, background: { ...candidate.background, desires: [...desires, { name, context: '' }] } };
  }, true));
  const edit = (index: number, context: string) => setDraft(current => ({
    ...current,
    background: { ...current.background, desires: normalizeDesires(current.background.desires).map((entry, i) => i === index ? { ...entry, context } : entry) },
  }));
  const remove = (index: number) => setDraft(current => ({
    ...current,
    background: { ...current.background, desires: normalizeDesires(current.background.desires).filter((_, i) => i !== index) },
  }));
  const locked = draft.creation?.locks?.includes('background.desires') ?? false;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Desires are optional Character Hooks &amp; Cues. Choose or roll up to two. Deity Domains may serve in their place or alongside them. They do not change character statistics or grant additional Traits.</p>
      {deity && <div className="rounded-lg border p-3 text-sm"><span className="font-medium">{deity.deity} — Domains:</span> {deity.domains.join(', ')}</div>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Badge variant="outline">{selected.length}/2 Desires</Badge>
        <Button type="button" variant="outline" size="sm" disabled={!selected.length} onClick={() => setDraft(current => ({ ...current, background: { ...current.background, desires: [] } }))}>Clear Desires</Button>
      </div>
      {selected.map((entry, index) => (
        <div key={index} className="space-y-2 rounded-lg border p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium">{entry.name}</span>
            <Button type="button" size="sm" variant="ghost" onClick={() => remove(index)}>Remove</Button>
          </div>
          <p className="text-sm text-muted-foreground">{DESIRES.find(item => item.name === entry.name)?.description}</p>
          <Label htmlFor={`desire-context-${index}`}>Personal context (optional)</Label>
          <Input id={`desire-context-${index}`} value={entry.context} onChange={event => edit(index, event.target.value)} placeholder="What does this character specifically want?" />
        </div>
      ))}
      <div className="space-y-2">
        <Label>Choose a Desire</Label>
        <div className="grid gap-2 sm:grid-cols-2">
          {DESIRES.map(entry => (
            <Button key={entry.name} type="button" variant="outline" disabled={selected.length >= 2} className="h-auto justify-start whitespace-normal p-3 text-left" onClick={() => add(entry.name)}>
              <span><span className="block font-medium">{entry.name} · {entry.roll}</span><span className="block text-xs text-muted-foreground">{entry.description}</span></span>
            </Button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {([{ label: 'Darker (1D − 2)', adjustment: -2 }, { label: 'Standard (1D)', adjustment: 0 }, { label: 'Lighter (1D + 2)', adjustment: 2 }] as const).map(option => (
            <Button key={option.adjustment} type="button" variant="secondary" disabled={selected.length >= 2 || locked} onClick={() => roll(option.adjustment)}>{option.label}</Button>
          ))}
        </div>
        {locked && <p className="text-xs text-muted-foreground">Desires are locked for random generation. Manual edits remain available.</p>}
      </div>
      <p className="text-xs text-muted-foreground">During Spotlight, describe an Action aligned with a recorded Desire for the ordinary Hook &amp; Cue DM +1 where relevant. No separate bonus is added. Leave this step empty if desired.</p>
    </div>
  );
}

export default function BackgroundStep(props: BackgroundStepProps) {
  const common = { data: props.data, draft: props.draft, setDraft: props.setDraft };

  switch (props.stepValue) {
    case 'background-region-settlement': return <RegionSettlementStep {...common} allowDisallowedInspection={props.allowDisallowedInspection} />;
    case 'background-demographics': return <DemographicsStep {...common} />;
    case 'background-age': return <AgeStep {...common} />;
    case 'background-heritage': return <HeritageStep {...common} />;
    case 'background-social-rank': return <SocialRankStep {...common} />;
    case 'background-personality': return <PersonalityStep {...common} />;
    case 'background-tragedy-seed': return <TragedyStep {...common} />;
    case 'background-disabilities': return <DisabilitiesStep {...common} />;
    case 'background-belief-worship': return <BeliefStep {...common} />;
    case 'background-desires': return <DesiresStep {...common} />;
    default: return null;
  }
}
