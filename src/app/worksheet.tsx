"use client";
import { useViewState } from '@/hooks/use-session-view';

import ContextHelp from '@/components/context-help';

import FieldChange from '@/app/forge/field-change';
import {
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import {
  AlertTriangle,
  Check,
  Dices,
  Pencil,
  ChevronLeft,
  ChevronRight,
  Circle,
  RotateCcw,
} from "lucide-react";

import Link from "next/link";
import { LINEAGE_EXAMPLE_FILES, GROUP_HOLOTYPE_FILES } from "@/lib/lineage-images";
import type { StaticData } from "@/data";
import { useRouter } from "next/navigation";
import { useMobileNavigation } from "@/hooks/use-mobile-navigation";
import { MobileNavigationOverlay } from "@/components/mobile-navigation-overlay";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import {
  createEmptyCharacterDraft,
  isLegacyImportedCharacter,
  type CharacterDraft,
} from "@/lib/character-draft";
import {
  geographicRegionName,
  regionByDraft,
  selectedSettlementDisplayName,
} from "@/lib/settlement-context";
import PersistentAccordionSection from "@/components/persistent-accordion-section";
import {
  assessBackgroundStep,
  heritageWealthAdjustment,
  isBackgroundStep,
  syncHeritageGrantedSelections,
} from "@/lib/rules/background";
import {
  assessIntrinsicStep,
  getFinalAttributeValue,
  sheetAttributeValue,
  getLineageName,
  getSpeciesChoice,
  getTradePackage,
  getTradeSpecialization,
  isIntrinsicStep,
  nonPlayerAdjustmentsForAttribute,
  syncIntrinsics,
  getStrifePairing,
  strifeParents,
} from "@/lib/rules/intrinsics";
import BackgroundStep from "./forge/background-step";
import IntrinsicsStep, { PeopleExample } from "./forge/intrinsics-step";
import ProficienciesStep from "./forge/proficiencies-step";
import PropertiesStep from "./forge/properties-step";
import UtilitiesStep from "./forge/utilities-step";
import PortraitStep from "./forge/portrait-step";
import {
  assessProficiencyStep,
  isProficiencyStep,
  compressedCapabilities,
  capabilityDispositionCounts,
  formatLanguageRecord,
  recordedLanguages,
  skillpointBudget,
  skillpointTallies,
} from "@/lib/rules/proficiencies";
import {
  assessPropertyStep,
  calculateProperties,
  isPropertyStep,
  syncProperties,
} from "@/lib/rules/properties";
import {
  assessUtilityStep,
  displayInventoryName,
  displayInventoryQuantity,
  displayMagicItemQuantity,
  displaySpellName,
  isUtilityStep,
  magicItemInventoryForm,
  personalWealthGp,
  startingGearTotals,
} from "@/lib/rules/utilities";
import { recordDesignEdit, sectionUnlocked, setDesignOverride, STEP_LOCKS, stepFields } from "@/lib/rules/design-overrides";
import { inputLabel, workspaceCreationContext } from "@/lib/rules/preset-generation";
import { generateLockedStep } from "@/lib/rules/preset-generation";
import { canGenerateStep } from "@/lib/rules/generate-step";
import { formatDesires } from "@/lib/rules/desires";
import { cn, formatNumberWithCommas } from "@/lib/utils";

type CreationPhase = StaticData["steps"][number];
type CreationStep = CreationPhase["substeps"][number] & {
  phaseTitle: string;
  phaseValue: string;
};

function purifyNotes(value: string) {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\r\n?/g, "\n")
    .slice(0, 1000);
}

function strifeSummary(draft: CharacterDraft, data: StaticData) {
  const pairing = getStrifePairing(draft);
  const parents = strifeParents(draft);
  if (
    !draft.intrinsics.childOfStrife ||
    !parents ||
    (!pairing && !draft.intrinsics.strifeMixedLineage)
  )
    return null;
  const lineage = (group: string, id: string | null) =>
    data.species
      .flatMap((family) => family.groups)
      .find((item) => item.name === group)
      ?.lineages.find(
        (name) =>
          `lineage-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}` === id,
      ) ?? "unassigned";
  const identity = draft.intrinsics.strifeMixedLineage
    ? `Mixed Lineage ${parents.fatherGroup}`
    : `${pairing?.exonym} (${pairing?.meaning})`;
  return `Child of Strife: ${identity}. Father is ${lineage(parents.fatherGroup, draft.intrinsics.strifeFatherLineageId)} ${parents.fatherGroup}. Mother is ${lineage(parents.motherGroup, draft.intrinsics.strifeMotherLineageId)} ${parents.motherGroup}.`;
}

function bodyFrameSummary(draft: CharacterDraft) {
  const statureLabels: Record<number, string> = {
    [-2]: "Shorter",
    [-1]: "Short",
    0: "Average",
    1: "Tall",
    2: "Taller",
  };
  const buildLabels: Record<number, string> = {
    [-2]: "Gracile",
    [-1]: "Slim",
    0: "Average",
    1: "Stout",
    2: "Robust",
  };
  const stature = draft.properties.statureAdjustment ?? 0;
  const build = draft.properties.buildAdjustment ?? 0;
  const weight = draft.properties.weightAdjustment ?? 0;
  return `Body Frame: ${statureLabels[stature]} Stature (${stature >= 0 ? "+" : ""}${stature}); ${buildLabels[build]} Build (${build >= 0 ? "+" : ""}${build}); ${weight < 0 ? `Underweight ${Math.abs(weight)}` : weight > 0 ? `Overweight ${weight}` : "Average Weight"}`;
}

function NotesEditor({
  draft,
  data,
  setDraft,
}: {
  draft: CharacterDraft;
  data: StaticData;
  setDraft: Dispatch<SetStateAction<CharacterDraft>>;
}) {
  const generated = [
    `Personality: ${draft.background.personality.map((item) => item.name).join(", ") || "—"}`,
    formatDesires(draft.background.desires) ? `Desires: ${formatDesires(draft.background.desires)}` : "",
    `Blemishes: ${
      draft.background.demographicSelections
        .filter((item) => /blemish/i.test(item.sourceDetail ?? ""))
        .map((item) => item.name)
        .join(", ") || "—"
    }`,
    `Notable features: ${
      draft.background.demographicSelections
        .filter((item) => /notable/i.test(item.sourceDetail ?? ""))
        .map((item) => item.name)
        .join(", ") || "—"
    }`,
    `Tragedy seed: ${draft.background.tragedySeedText ?? "—"}`,
    bodyFrameSummary(draft),
    strifeSummary(draft, data),
  ].filter(Boolean) as string[];
  const update = (field: "notes" | "backstory", value: string) =>
    setDraft((current) => ({
      ...current,
      utilities: { ...current.utilities, [field]: purifyNotes(value) },
    }));
  const names = (items: Array<{ name: string }>, separator = ", ") =>
    [...items]
      .sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
      )
      .map((item) => item.name)
      .join(separator) || "—";
  return (
    <div className="grid gap-4">
      <section className="rounded-lg border p-4">
        {generated.map((line) => (
          <div key={line} className="text-sm">
            {line}
          </div>
        ))}
      </section>
      <section className="rounded-lg border p-4">
        <div className="font-medium">Possessions and Spells</div>
        <dl className="mt-3 grid grid-cols-[100px_1fr] gap-x-3 gap-y-2 text-sm">
          <dt className="text-muted-foreground">Weapons</dt>
          <dd>{names(draft.utilities.weapons, "; ")}</dd>
          <dt className="text-muted-foreground">Armor</dt>
          <dd>{names(draft.utilities.armor, "; ")}</dd>
          <dt className="text-muted-foreground">Equipment</dt>
          <dd>{names(draft.utilities.equipment, "; ")}</dd>
          <dt className="text-muted-foreground">Spells</dt>
          <dd>{names(draft.utilities.spells)}</dd>
        </dl>
      </section>
      <section className="space-y-2 rounded-lg border p-4">
        <div className="flex justify-between">
          <label htmlFor="misc-notes" className="font-medium">Notes<FieldChange draft={draft} path="utilities.notes" /></label>
          <span id="misc-notes-count" className="text-xs text-muted-foreground">
            {formatNumberWithCommas(draft.utilities.notes.length)}/1,000
          </span>
        </div>
        <Textarea
          id="misc-notes"
          aria-describedby="misc-notes-count"
          maxLength={1000}
          value={draft.utilities.notes}
          onChange={(event) => update("notes", event.target.value)}
          className="min-h-40"
        />
      </section>
      <section className="space-y-2 rounded-lg border p-4">
        <div className="flex justify-between">
          <label htmlFor="misc-backstory" className="font-medium">Backstory<FieldChange draft={draft} path="utilities.backstory" /></label>
          <span id="misc-backstory-count" className="text-xs text-muted-foreground">
            {formatNumberWithCommas(draft.utilities.backstory.length)}/1,000
          </span>
        </div>
        <Textarea
          id="misc-backstory"
          aria-describedby="misc-backstory-count"
          maxLength={1000}
          value={draft.utilities.backstory}
          onChange={(event) => update("backstory", event.target.value)}
          className="min-h-40"
        />
      </section>
    </div>
  );
}

function catalogueSummary(stepValue: string, data: StaticData) {
  if (stepValue.includes("region-settlement")) {
    return [
      `${data.citystates.length} citystates`,
      `${data.settlementProfiles.length} detailed settlements + ${Object.values(data.settlements).reduce((total, entries) => total + entries.length, 0)} legacy weighted entries`,
      `${data.empires.length} political regions`,
      `${data.localeProfiles.length} detailed locale${data.localeProfiles.length === 1 ? "" : "s"}`,
    ];
  }
  if (stepValue.includes("heritage")) {
    return [
      `${data.culturalHeritage.length} cultural entries`,
      `${data.environHeritage.length} environmental entries`,
      `${data.societalHeritage.length} societal entries`,
    ];
  }
  if (stepValue.includes("social-rank"))
    return [`${data.socialRanks.length} social-rank entries`];
  if (stepValue.includes("tragedy"))
    return [`${data.tragedySeeds.length} tragedy seeds`];
  if (stepValue.includes("disabilities"))
    return [`${data.disabilities.length} disability entries`];
  if (stepValue.includes("belief")) {
    return [`${data.beliefs.length} beliefs`, `${data.deities.length} deities`];
  }
  if (stepValue.includes("species"))
    return [
      `${data.species.reduce((total, family) => total + family.groups.length, 0)} Sophont species entries`,
    ];
  if (stepValue.includes("attributes")) {
    return [
      `${Object.keys(data.attributeArrays).length} attribute arrays`,
      `${data.attributeDefinitions.length} attribute definitions`,
    ];
  }
  if (stepValue.includes("trade-specialization"))
    return [`${data.tradePackages.length} complete playable Trade packages`];
  if (stepValue.includes("wealth"))
    return [`${data.wealthTitles.length} wealth titles`];
  if (stepValue.includes("pml"))
    return [
      `${data.pmlTitles.length} PML titles`,
      `${data.pmlAgeMinimums.length} PML age rules`,
    ];
  if (
    stepValue.includes("skills-abilities-talents") ||
    stepValue.includes("additional-skills")
  ) {
    return [`${data.traits.length} trait/skill/talent entries`];
  }
  if (stepValue.includes("languages"))
    return [`${data.languages.length} languages`];
  if (stepValue.includes("height-weight"))
    return [
      `${data.physicalScale.length} physical-scale rows`,
      `${data.heritageCharacteristicAdjustments.length} Heritage body rules`,
    ];
  if (stepValue.includes("calculations"))
    return [
      `${data.calculatedAbilities.reduce((total, group) => total + group.abilities.length, 0)} calculated ability definitions`,
    ];
  if (stepValue.includes("spells")) return [`${data.spells.length} spells`];
  if (stepValue.includes("starting-gear")) return ["Trade-based baseline package"];
  if (stepValue === "customize-weapons") return [`${data.itemWeapons.length} weapons`];
  if (stepValue === "customize-armor") return [`${data.itemArmors.length} armor entries`];
  if (stepValue === "customize-equipment") return [`${data.itemEquipments.length} equipment entries`];
  if (stepValue.includes("magic-items"))
    return [`${data.magicItems.length} magic items`];
  return [];
}

function keyDrivers(
  stepValue: string,
  draft: CharacterDraft,
  data: StaticData,
): string[] {
  const region = regionByDraft(draft, data);
  const settlement = selectedSettlementDisplayName(draft, data);
  const species = getSpeciesChoice(draft, data);
  const lineage = getLineageName(draft, data);
  const trade = getTradePackage(draft, data);
  const heritage = [
    draft.background.culturalHeritageId,
    draft.background.environHeritageId,
    draft.background.societalHeritageId,
  ]
    .map((id) => data.heritagePackages.find((pkg) => pkg.id === id)?.name)
    .filter(Boolean)
    .join(" / ");
  const attributeState = draft.intrinsics.attributes.length
    ? "assigned"
    : "unassigned";
  const kno = getFinalAttributeValue("KNO", draft);
  const budget = skillpointBudget(draft, data);

  switch (stepValue) {
    case "background-demographics":
      return [
        `Species age brackets: ${species?.group.name ?? "Species unassigned"}`,
      ];
    case "background-heritage":
      return [
        `Region: ${region ? `${region.region} — ${region.name}` : "unassigned"}`,
        `Settlement: ${settlement ?? "unassigned"}`,
      ];
    case "background-social-rank":
      return [
        `Society Heritage: ${data.heritagePackages.find((pkg) => pkg.id === draft.background.societalHeritageId)?.name ?? "unassigned"}`,
      ];
    case "background-disabilities":
      return [
        `Age Group: ${draft.background.ageGroup ?? "unassigned"}`,
        `PML: ${draft.proficiencies.pml ?? "unassigned"}`,
      ];
    case "background-belief-worship":
      return [
        `Belief: ${data.beliefs.find((item) => item.catalogId === draft.background.beliefId)?.keyword ?? "unassigned"} (controls deity requirement)`,
      ];
    case "intrinsics-species":
      return [
        "Playable scope: Humaniki; Cherigili, Kriket, and Stonefolk unavailable",
      ];
    case "intrinsics-attributes":
      return [
        `Biology: ${[species?.group.name, lineage].filter(Boolean).join(" / ") || "unassigned"}`,
        `Age Group: ${draft.background.ageGroup ?? "unassigned"}`,
        ...(draft.intrinsics.attributeMethod === "imported" ? [] : ["Creation budget: 75 point-buy; +4 purchased increases"]),
      ];
    case "intrinsics-trade-specialization":
      return [
        `Age Group: ${draft.background.ageGroup ?? "unassigned"}`,
        `Species / Lineage: ${[species?.group.name, lineage].filter(Boolean).join(" / ") || "unassigned"}`,
        `Attributes: ${attributeState}`,
      ];
    case "intrinsics-zed":
      return [
        `Critical Attribute Rolls: ${attributeState}`,
        `Trade: ${trade?.trade ?? "unassigned"}`,
      ];
    case "intrinsics-wealth":
      return [
        `Heritage: ${heritage || "unassigned"}`,
        `Settlement: ${settlement ?? "unassigned"}`,
        `KNO: ${kno ?? "unassigned"}`,
      ];
    case "proficiencies-pml":
      return [
        `Age Group: ${draft.background.ageGroup ?? "unassigned"} (sets minimum age)`,
      ];
    case "proficiencies-granted-skills-traits-talents":
      return [
        `Granted packages: ${[heritage && "Heritage", species && "Species", trade && "Trade"].filter(Boolean).join(", ") || "none"}`,
        `PML: ${draft.proficiencies.pml ?? "unassigned"}`,
      ];
    case "proficiencies-additional-traits-skills":
      return [
        `Skillpoints: ${budget.remaining ?? "unresolved"} remaining`,
        `Age: ${draft.background.ageYears ?? "unresolved"}`,
        `Trade: ${trade?.trade ?? "unassigned"}`,
      ];
    case "proficiencies-imported-traits-skills-talents":
      return [
        `Imported reference entries: ${draft.proficiencies.importedCapabilities.length}`,
        `Authored capabilities: ${compressedCapabilities(draft, data).length}`,

      ];
    case "proficiencies-languages":
      return [
        `Settlement: ${settlement ?? "unassigned"}`,
        `Heritage: ${heritage || "unassigned"}`,
        `INT / KNO: ${getFinalAttributeValue("INT", draft) ?? "—"} / ${kno ?? "—"}`,
      ];
    case "properties-height-weight":
      return [
        `Species / Lineage: ${[species?.group.name, lineage].filter(Boolean).join(" / ") || "unassigned"}`,
        `Age: ${draft.background.ageYears ?? "unresolved"}`,
        `Heritage / Trade: ${heritage || "unassigned"} / ${trade?.trade ?? "unassigned"}`,
      ];
    case "properties-calculations":
      return [
        `Attributes: ${attributeState}`,
        `Physical profile: ${draft.properties.profile ?? "unresolved"}`,
        `PML: ${draft.proficiencies.pml ?? "unassigned"}`,
      ];
    case "utilities-spells":
      return [
        `v-Magic access: ${draft.proficiencies.granted.some((item) => item.name.replace(/\s+X$/, "") === "v-Magic") ? "present" : "not present"}`,
      ];
    case "utilities-starting-gear":
      return [
        `Trade: ${trade?.trade ?? "unassigned"}`,
        `Baseline package: assigned automatically`,
      ];
    case "customize-weapons":
    case "customize-armor":
    case "customize-equipment":
      return [
        `Optional: does not block character readiness`,
        `Personal Wealth: ${personalWealthGp(draft, data)?.toLocaleString() ?? "unresolved"} gp`,
        `SIZ: ${draft.properties.siz ?? "unresolved"}`,
      ];
    case "utilities-magic-items":
      return [
        "Canonical entitlement or GM approval; only complete records are available",
      ];
    case "utilities-name":
      return [
        `Naming language: ${data.languages.find((item) => item.id === draft.utilities.nameLanguageId)?.name ?? "suggested from origin / known languages"}`,
      ];
    default:
      return [];
  }
}

function scoreStep(label: string) {
  switch (label) {
    case "Stature": case "Build": case "Profile": case "Height": case "Weight":
      return "properties-height-weight";
    case "PML": return "proficiencies-pml";
    case "Affinity": return "intrinsics-zed";
    case "Wealth Rank": return "intrinsics-wealth";
    case "Social Rank": return "background-social-rank";
    case "Trade Rank": return "intrinsics-trade-specialization";
    case "Distressing": case "Ameliorative": return "proficiencies-additional-traits-skills";
    default: return "properties-calculations";
  }
}

function useDesignScrollbars(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const root = document.documentElement;
    const timers = new Map<Element, number>();
    root.setAttribute("data-design-scrollbars", "");
    // Scroll events do not bubble. Capture page, panel and nested table scrolls separately.
    const onScroll = (event: Event) => {
      const target = event.target === document ? root : event.target;
      if (!(target instanceof Element)) return;
      window.clearTimeout(timers.get(target));
      target.setAttribute("data-design-scrolling", "");
      timers.set(target, window.setTimeout(() => {
        target.removeAttribute("data-design-scrolling");
        timers.delete(target);
      }, 800));
    };
    document.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("scroll", onScroll, true);
      root.removeAttribute("data-design-scrollbars");
      timers.forEach((timer, target) => {
        window.clearTimeout(timer);
        target.removeAttribute("data-design-scrolling");
      });
    };
  }, [enabled]);
}

function DesignPanel({ side, collapsed, onToggle, mobileOpen, profile, children }: {
  side: "left" | "right";
  collapsed: boolean;
  onToggle: () => void;
  mobileOpen: boolean;
  profile: boolean;
  children: ReactNode;
}) {
  const left = side === "left";
  const id = left ? "mobile-forge-navigation-panel" : "mobile-forge-character-panel";
  const label = `${collapsed ? "Expand" : "Collapse"} ${left ? "Creation" : "Profile"} panel`;
  const Icon = left !== collapsed ? ChevronLeft : ChevronRight;
  return (
    <div className={profile ? "contents" : "contents lg:sticky lg:top-44 lg:block lg:h-fit lg:min-w-0"}>
      {!profile && (
        <Button
          type="button"
          variant="outline"
          size="icon"
          className={cn(
            "hidden h-9 w-9 bg-card lg:inline-flex",
            !collapsed && "absolute top-2 z-10",
            !collapsed && (left ? "right-2" : "left-2"),
          )}
          aria-label={label}
          title={label}
          aria-expanded={!collapsed}
          aria-controls={id}
          onClick={onToggle}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </Button>
      )}
      <Card id={id} data-view-scroll={id} className={cn(
        profile ? (left ? "hidden" : "block w-full") : mobileOpen
          ? "fixed inset-x-0 bottom-0 top-14 z-[60] block overflow-y-auto rounded-none border-x-0"
          : "hidden",
        !profile && (collapsed ? "lg:hidden" : "lg:static lg:block lg:max-h-[calc(100dvh-12rem)] lg:overflow-y-auto lg:rounded-xl lg:border"),
      )}>
        {children}
      </Card>
    </div>
  );
}

export default function Worksheet({
  adminMode = false,
  data,
  draft,
  setDraft,
  onReset,
  view = "design",
}: {
  adminMode?: boolean;
  data: StaticData;
  draft: CharacterDraft;
  setDraft: Dispatch<SetStateAction<CharacterDraft>>;
  onReset?: () => void;
  view?: "design" | "profile";
}) {
  const allSteps = useMemo<CreationStep[]>(
    () =>
      data.steps.flatMap((phase) =>
        phase.substeps.map((step) => ({
          ...step,
          phaseTitle: phase.title,
          phaseValue: phase.value,
        })),
      ),
    [data.steps],
  );

  const [activeStepValue, setActiveStepValue] = useViewState('worksheet.activeStepValue',
    allSteps[0]?.value ?? "",
  );
  useDesignScrollbars(view === "design");
  const [editingStep, setEditingStep] = useViewState<string | null>('worksheet.editingStep', null);
  const [creationCollapsed, setCreationCollapsed] = useViewState('worksheet.creationCollapsed', false);
  const [profileCollapsed, setProfileCollapsed] = useViewState('worksheet.profileCollapsed', false);
  const [showResetConfirmation, setShowResetConfirmation] = useViewState('worksheet.showResetConfirmation', false);
  const [displayArmorCoverage, setDisplayArmorCoverage] = useViewState('worksheet.displayArmorCoverage', false);
  const mobileNav = useMobileNavigation();
  const router = useRouter();
  const assignmentPanelRef = useRef<HTMLDivElement>(null);

  const [skillSearch, setSkillSearch] = useViewState('worksheet.skillSearch', '');
  const [stepRequest, setStepRequest] = useState(0);
  const pendingStepFocus = useRef(false);
  useEffect(() => {
    if (view !== "design" || !pendingStepFocus.current) return;
    const frame = requestAnimationFrame(() => {
      pendingStepFocus.current = false;
      assignmentPanelRef.current?.scrollIntoView({ block: "start", behavior: "auto" });
      const search = skillSearch && assignmentPanelRef.current?.querySelector<HTMLInputElement>('#capability-search');
      if (search) {
        search.scrollIntoView({ block: "center" });
        search.focus({ preventScroll: true });
      } else assignmentPanelRef.current?.querySelector<HTMLElement>("#active-step-title")?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [view, activeStepValue, stepRequest, skillSearch]);

  const selectStep = (stepValue: string) => {
    setSkillSearch('');
    setEditingStep(null);
    pendingStepFocus.current = true;
    setStepRequest(count => count + 1);
    if (view === "profile") router.push("/");
    setActiveStepValue(stepValue);
    mobileNav.close();
    requestAnimationFrame(() =>
      assignmentPanelRef.current?.scrollTo({ top: 0, behavior: "auto" }),
    );
  };

  function profileEdit(section: string, step: string | undefined) {
    if (view !== "profile" || !step) return undefined;
    const destination = allSteps.find(item => item.value === step)?.title.replace(/^Assign /, "");
    return {
      label: `Edit ${section} in Design${destination && destination !== section ? " (" + destination + ")" : ""}`,
      onClick: () => selectStep(step),
    };
  }

  function summaryEntry(step: string, children: ReactNode, style = "", key?: string) {
    const className = cn("block w-full min-w-0 text-left", style);
    return (
      <button key={key} type="button" onClick={() => selectStep(step)}
        title={allSteps.find(item => item.value === step)?.title}
        className={cn(className, "rounded hover:bg-muted hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring")}>
        {children}
      </button>
    );
  }

  function summaryRow(label: string, value: ReactNode, step: string, columns = "grid-cols-[1fr_auto]") {
    return summaryEntry(step, <>
      <span className="text-muted-foreground">{label}</span>
      <span className="min-w-0 break-words">{value}</span>
    </>, cn("grid items-start gap-x-3", columns), label);
  }


  const activeIndex = Math.max(
    0,
    allSteps.findIndex((step) => step.value === activeStepValue),
  );
  const activeStep = allSteps[activeIndex] ?? allSteps[0];
  const stepId = activeStep?.value ?? "";
  const stepLocks = STEP_LOCKS[stepId] ?? [];
  const importedAttributes = stepId === "intrinsics-attributes" && draft.intrinsics.attributeMethod === "imported";
  const reviewingImports = stepId === "proficiencies-imported-traits-skills-talents";
  const proficiencyEditor = reviewingImports || stepId === "proficiencies-granted-skills-traits-talents"
    || stepId === "proficiencies-additional-traits-skills";
  const unlocked = sectionUnlocked(draft, stepId);
  const editing = unlocked && editingStep === stepId && draft.designOverrides?.enabled === true;
  const protectedSection = stepLocks.length > 0 && (isLegacyImportedCharacter(draft) || !!draft.characterId || !!draft.designOverrides);
  const readOnly = protectedSection && !editing;
  const changedFields = draft.designOverrides?.enabled
    ? stepFields(stepId).filter(path => draft.designOverrides?.fields[path]) : [];
  const updateDraft: Dispatch<SetStateAction<CharacterDraft>> = action => {
    if (readOnly) return;
    if (!editing) return setDraft(action);
    setDraft(current => {
      const next = typeof action === "function" ? action(structuredClone(current)) : action;
      return recordDesignEdit(current, next);
    });
  };
  const toggleSectionLock = () => {
    setEditingStep(null);
    setDraft(current => {
      const creation = workspaceCreationContext(current);
      const locks = new Set(creation.locks);
      for (const path of stepLocks) {
        if (unlocked) locks.add(path);
        else locks.delete(path);
      }
      return { ...current, creation: { ...creation, designLocks: true, locks: [...locks] } };
    });
  };
  const stepAssessment = (stepValue: string) => {
    const configuredStep = allSteps.find((step) => step.value === stepValue);
    if (configuredStep && 'optional' in configuredStep && configuredStep.optional)
      return { status: "complete" as const, messages: [] as string[] };
    // Persisted completion must not hide proficiency reconciliation or
    // level-dependent specialization requirements that changed after a save.
    if ([
      "proficiencies-granted-skills-traits-talents",
      "proficiencies-additional-traits-skills",
      "proficiencies-imported-traits-skills-talents",
    ].includes(stepValue)) {
      const assessment = assessProficiencyStep(stepValue, draft, data);
      if (assessment.status !== "complete") return assessment;
    }
    // A persisted completion is an explicit approval of the recorded values.
    // This is especially important for completed legacy character sheets, whose
    // display values may not have one-to-one IDs in the newer Forge catalogues.
    if (draft.completedSteps.includes(stepValue))
      return { status: "complete" as const, messages: [] as string[] };
    if (stepValue === "notes-overview" || stepValue === "notes-portrait")
      return { status: "complete" as const, messages: [] as string[] };
    if (isBackgroundStep(stepValue))
      return assessBackgroundStep(stepValue, draft, data);
    if (isIntrinsicStep(stepValue))
      return assessIntrinsicStep(stepValue, draft, data);
    if (isProficiencyStep(stepValue))
      return assessProficiencyStep(stepValue, draft, data);
    if (isPropertyStep(stepValue))
      return assessPropertyStep(stepValue, draft, data);
    if (isUtilityStep(stepValue))
      return assessUtilityStep(stepValue, draft, data);
    return {
      status: draft.completedSteps.includes(stepValue)
        ? ("complete" as const)
        : ("incomplete" as const),
      messages: [] as string[],
    };
  };
  const requiredSteps = allSteps.filter((step) => !("optional" in step && step.optional));
  const completeCount = requiredSteps.filter(
    (step) => stepAssessment(step.value).status === "complete",
  ).length;
  const progress =
    requiredSteps.length === 0 ? 0 : (completeCount / requiredSteps.length) * 100;
  const activeCatalogue = activeStep
    ? catalogueSummary(activeStep.value, data)
    : [];
  const activeAssessment = activeStep
    ? stepAssessment(activeStep.value)
    : { status: "incomplete" as const, messages: [] as string[] };
  const activeKeyDrivers = activeStep
    ? keyDrivers(activeStep.value, draft, data)
    : [];
  // The Character panel is a live projection. Recompute package grants, Intrinsics,
  // and Properties from the structured inputs rather than waiting for the Player
  // to revisit later steps after an upstream edit.
  const panelDraft = useMemo(
    () =>
      syncProperties(
        syncIntrinsics(syncHeritageGrantedSelections(draft, data), data),
        data,
      ),
    [draft, data],
  );
  const derived = useMemo(() => calculateProperties(panelDraft, data), [panelDraft, data]);
  const compressed = compressedCapabilities(panelDraft, data);
  const points = skillpointTallies(panelDraft, data, compressed);
  function capabilityStep(item: (typeof compressed)[number]) {
    const includes = (rows: typeof item.sources) => item.sources.some(source => rows.includes(source));
    if (includes(panelDraft.background.disabilities)) return "background-disabilities";
    if (item.level === 0 || includes(panelDraft.proficiencies.additionalSkills)) return "proficiencies-additional-traits-skills";
    return "proficiencies-granted-skills-traits-talents";
  }
  const compressedSkills = compressed.filter((item) => item.isSkill);
  const compressedTraits = compressed.filter((item) => !item.isSkill);
  const panelLanguages = recordedLanguages(panelDraft.proficiencies.languages).sort(
    (left, right) =>
      left.name.localeCompare(right.name, undefined, {
        numeric: true,
        sensitivity: "base",
      }),
  );
  const panelInventory = [
    ...panelDraft.utilities.weapons,
    ...panelDraft.utilities.armor,
    ...panelDraft.utilities.equipment,
  ].sort((left, right) =>
    left.name.localeCompare(right.name, undefined, {
      numeric: true,
      sensitivity: "base",
    }),
  );
  const unresolvedSteps = requiredSteps
    .map((step) => ({ step, assessment: stepAssessment(step.value) }))
    .filter(({ assessment }) => assessment.status !== "complete");
  const alertCount = unresolvedSteps.filter(
    ({ assessment }) => assessment.status === "incomplete",
  ).length;
  const warningCount = unresolvedSteps.filter(
    ({ assessment }) => assessment.status === "warning",
  ).length;
  const speciesChoice = getSpeciesChoice(panelDraft, data);
  const profileLineage = getLineageName(panelDraft, data);
  const lineageImage = profileLineage ? LINEAGE_EXAMPLE_FILES[profileLineage] : undefined;
  const referenceImage = lineageImage ?? (speciesChoice ? GROUP_HOLOTYPE_FILES[speciesChoice.group.name] : undefined);
  const referenceLabel = lineageImage ? `${profileLineage} lineage reference` : `${speciesChoice?.group.name ?? ''} group reference`;
  const dispositionCounts = capabilityDispositionCounts(panelDraft, data);
  const importedDetail = (detail: string) =>
    panelDraft.background.demographicSelections.find(
      (entry) => entry.sourceDetail === detail,
    )?.name;
  const selectedBelief = data.beliefs.find(
    (item) => item.catalogId === panelDraft.background.beliefId,
  );
  const beliefDisplay = selectedBelief?.isDeity
    ? (data.deities.find(
        (item) => item.catalogId === panelDraft.background.deityId,
      )?.deity ??
      importedDetail("Imported religion detail") ??
      "Theist — Deity required")
    : [selectedBelief?.keyword, importedDetail("Imported religion detail")]
        .filter(Boolean)
        .join(" / ") || "—";
  const calc = (key: string) => {
    const aliases: Record<string, string[]> = {
      Hitpoints: ["hitpoints"],
      Bodypoints: ["bodypoints"],
      Recovery: ["recoveryRate"],
      Resilience: ["resilience"],
      Resistance: ["resistance"],
      Endurance: ["endurance"],
      FavorDice: ["favorDice"],
      Cellburn: ["cellburnLimit"],
      Manapool: ["manapool"],
      MOV: ["mov"],
      HastyActions: ["actions"],
      MeleeAttack: ["meleeAttack"],
      MeleeDefend: ["meleeDefend"],
      RangeAttack: ["rangeAttack"],
      RangeDefend: ["rangeDefend"],
      MaxAdvantage: ["maxAdvantage"],
    };
    const calculated = panelDraft.properties.calculated;
    return (
      calculated[key] ??
      aliases[key]
        ?.map((alias) => calculated[alias])
        .find((value) => value != null) ??
      "—"
    );
  };
  const attributePanelValue = (name: string) => {
    const final = sheetAttributeValue(name, panelDraft);
    if (final != null) return final;
    const adjustment = nonPlayerAdjustmentsForAttribute(
      name,
      panelDraft,
      data,
    ).reduce((sum, item) => sum + item.amount, 0);
    return adjustment === 0 ? "—" : `${adjustment > 0 ? "+" : ""}${adjustment}`;
  };

  const setStepCompletion = (stepValue: string, complete: boolean) => {
    setDraft((current) => {
      const completedSteps = complete
        ? Array.from(new Set([...current.completedSteps, stepValue]))
        : current.completedSteps.filter((value) => value !== stepValue);
      return { ...current, completedSteps };
    });
  };

  const handleConfirmReset = () => {
    // Create a completely fresh draft with all fields zeroed
    const emptyDraft: CharacterDraft = {
      ...createEmptyCharacterDraft(),
      completedSteps: [],
      background: {
        ...createEmptyCharacterDraft().background,
        disabilitiesReviewed: false,
      },
      utilities: {
        ...createEmptyCharacterDraft().utilities,
        spellsReviewed: false,
        gearReviewed: false,
        magicItemsReviewed: false,
      },
    };
    
    if (onReset) {
      onReset();
    } else {
      setDraft(emptyDraft);
    }
    
    setShowResetConfirmation(false);
  };

  const resetDraft = () => {
    setShowResetConfirmation(true);
  };

  const goToIndex = (index: number) => {
    const step = allSteps[index];
    if (step) selectStep(step.value);
  };

  if (!activeStep) {
    return (
      <div className="p-6">No character-creation steps are configured.</div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-4 pb-8">
      <div className={cn(view === "profile" && "hidden", "min-w-0 rounded-lg border bg-card px-3 py-2 lg:p-4")}><div className="flex items-center gap-3">
        <div data-forge-modal-background className="min-w-0 flex-1">
          <h1 className="sr-only lg:not-sr-only lg:text-xl lg:font-semibold">Sarna Len Character Forge</h1>
          <div className="mb-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>Creation progress</span>
            <span>{completeCount}/{requiredSteps.length}</span>
          </div>
          <Progress value={progress} className="h-1.5" aria-label="Character creation progress" />
        </div>
        <Button data-forge-modal-background className="hidden h-11 shrink-0 px-3 lg:inline-flex" variant="outline" size="sm" onClick={resetDraft}>
          <RotateCcw /> Reset
        </Button>
        <MobileNavigationOverlay
          isOpen={mobileNav.isOpen}
          activeMode={mobileNav.activeMode}
          onClose={mobileNav.close}
          onSwitchMode={mobileNav.switchMode}
        />
      </div></div>

      {showResetConfirmation && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-sm shadow-lg">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-amber-600" />
                Reset Character Forge?
              </CardTitle>
              <CardDescription>
                Start a new character from scratch. Your current browser draft remains available in the Library.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex gap-2 justify-end">
              <Button
                variant="outline"
                onClick={() => setShowResetConfirmation(false)}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={handleConfirmReset}
              >
                Confirm Reset
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      <div className={view === "profile" ? "mx-auto max-w-3xl" : cn(
        "grid gap-4",
        creationCollapsed
          ? profileCollapsed ? "lg:grid-cols-[36px_minmax(0,1fr)_36px]" : "lg:grid-cols-[36px_minmax(0,1fr)_300px]"
          : profileCollapsed ? "lg:grid-cols-[280px_minmax(0,1fr)_36px]" : "lg:grid-cols-[280px_minmax(0,1fr)_300px]",
      )}>
        <DesignPanel
          side="left"
          collapsed={creationCollapsed}
          onToggle={() => setCreationCollapsed(value => !value)}
          mobileOpen={mobileNav.isOpen && mobileNav.activeMode === "navigation"}
          profile={view === "profile"}
        >
          <CardHeader className="pb-3">
            <div className="flex items-center gap-1">
              <CardTitle className="text-base" role="heading" aria-level={2}>Creation</CardTitle>
              <ContextHelp title="Creation steps">You can review future steps at any time. Some choices require an earlier selection.</ContextHelp>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {data.steps.map((phase, phaseIndex) => {
              const phaseRequiredSteps = phase.substeps.filter((step) => !("optional" in step && step.optional));
              const phaseOptional = phaseRequiredSteps.length === 0;
              const phaseComplete = !phaseOptional && phaseRequiredSteps.every(
                (step) => stepAssessment(step.value).status === "complete",
              );
              const phaseActive = phase.value === activeStep.phaseValue;

              return (
                <PersistentAccordionSection
                  key={phase.value}
                  id={`phase-${phase.value}`}
                  title={
                    <span className="flex items-center gap-2 text-xs font-semibold tracking-wide">
                      {phaseComplete ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : phaseActive ? (
                        <Circle className="h-3.5 w-3.5 fill-current" />
                      ) : (
                        <Circle className="h-3.5 w-3.5" />
                      )}
                      {phaseIndex + 1}. {phase.title.replace("ASSIGN ", "")}{phaseOptional ? " · Optional" : ""}
                    </span>
                  }
                  defaultOpen={phaseActive || phaseIndex === 0}
                  className="border-0 px-0"
                  triggerClassName="py-2"
                >
                  <div className="space-y-1">
                    {phase.substeps.map((step) => {
                      const active = step.value === activeStep.value;
                      const assessment = stepAssessment(step.value);
                      const optional = "optional" in step && Boolean(step.optional);
                      const complete = !optional && assessment.status === "complete";
                      const warning = !optional && assessment.status === "warning";
                      return (
                        <button
                          type="button"
                          key={step.value}
                          onClick={() => selectStep(step.value)}
                          aria-current={active ? "step" : undefined}
                          aria-label={`${step.title}. ${optional ? "Optional; may be skipped" : complete ? "Complete" : warning ? "Warning: review choices" : "Alert: fix required"}`}
                          className={cn(
                            "flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors",
                            active
                              ? "bg-primary text-primary-foreground"
                              : "hover:bg-muted",
                          )}
                        >
                          {optional ? (
                            <Circle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          ) : complete ? (
                            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          ) : warning ? (
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-black" />
                          ) : (
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#990000]" />
                          )}
                          <span>{step.title.replace("Assign ", "")}{optional ? " (Optional)" : ""}</span>
                        </button>
                      );
                    })}
                  </div>
                </PersistentAccordionSection>
              );
            })}
          </CardContent>
        </DesignPanel>

        <Card
          ref={assignmentPanelRef}
          data-view-scroll="assignment"
          data-forge-modal-background
          role="region"
          aria-labelledby="active-step-title"
          aria-describedby={activeAssessment.messages.length ? "active-step-assessment" : undefined}
          aria-invalid={activeAssessment.status === "incomplete" || undefined}
          className={view === "profile" ? "hidden" : "scroll-mt-32 min-w-0 min-h-[560px] lg:min-h-0 lg:sticky lg:top-44 lg:h-[calc(100dvh-12rem)] lg:overflow-y-auto"}
        >
          <CardHeader>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Badge variant="secondary">{activeStep.phaseTitle}</Badge>
              <span className="text-xs text-muted-foreground">
                Step {activeIndex + 1} of {allSteps.length}
              </span>
              <div className="ml-auto flex items-center gap-2">
                {importedAttributes || proficiencyEditor || (adminMode && protectedSection) ? (
                  <Button type="button" size="sm" variant="outline" aria-pressed={editing} onClick={() => {
                    if (!editing) {
                      if (!unlocked) toggleSectionLock();
                      setDraft(current => setDesignOverride(current, true));
                      setEditingStep(stepId);
                    } else toggleSectionLock();
                  }}>
                    <Pencil className="size-4" /> {editing ? "Done and lock" : importedAttributes ? "Edit attributes" : reviewingImports ? "Edit references" : adminMode ? "Edit section" : "Edit choices"}
                  </Button>
                ) : <>
                {stepLocks.length > 0 && <Button type="button" size="sm" variant="ghost" onClick={toggleSectionLock}>
                  {unlocked ? "Lock section" : "Unlock section"}
                </Button>}
                <Button type="button" size="icon" variant={editing ? "default" : "outline"}
                  disabled={!unlocked} aria-pressed={editing} aria-label={`Edit ${activeStep.title}`}
                  title={!stepLocks.length ? "Calculated from other sections" : !unlocked ? "Unlock this section to edit" : editing ? "Finish editing" : "Edit this section"}
                  onClick={() => {
                    if (!editing) setDraft(current => setDesignOverride(current, true));
                    setEditingStep(editing ? null : stepId);
                  }}>
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                </Button>
                </>}
              </div>
            </div>
            {skillSearch && <Button type="button" variant="outline" size="sm"
              onClick={() => selectStep("proficiencies-imported-traits-skills-talents")}>
              <ChevronLeft className="size-4" /> Back to imported differences
            </Button>}
            <CardTitle id="active-step-title" tabIndex={-1} role="heading" aria-level={2}>{activeStep.title}</CardTitle>
            {importedAttributes ? (
              <CardDescription className="text-sm">
                {activeKeyDrivers.map(driver => driver.replace(/^(Biology|Age Group): /, "")).join(" · ")}
                <span className="ml-2 text-xs">{editing ? "Overrides active" : "Editing enables global overrides"}</span>
              </CardDescription>
            ) : <CardDescription className="text-base">{activeStep.description}</CardDescription>}
            {changedFields.length > 0 && <div className="flex flex-wrap gap-2" aria-label="Edited fields">
              {changedFields.map(path => <Badge key={path} variant="outline">
                {inputLabel(path)}<FieldChange draft={draft} path={path} />
              </Badge>)}
            </div>}
            {!importedAttributes && !reviewingImports && activeKeyDrivers.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-2 text-xs">
                <span className="font-semibold uppercase tracking-wide text-muted-foreground">
                  Key drivers
                </span>
                {activeKeyDrivers.map((driver) => (
                  <Badge key={driver} variant="outline" className="font-normal">
                    {driver}
                  </Badge>
                ))}
              </div>
            )}
            {!importedAttributes && !proficiencyEditor && <div className="flex flex-wrap items-center gap-4 pt-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={readOnly || !canGenerateStep(activeStep.value, draft, data)}
                onClick={() =>
                  updateDraft((current) =>
                    generateLockedStep(activeStep.value, current, data),
                  )
                }
              >
                <Dices className="h-4 w-4" /> Generate
              </Button>
              {activeStep.value === "customize-armor" && (
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <Checkbox
                    checked={displayArmorCoverage}
                    onCheckedChange={(checked) => setDisplayArmorCoverage(checked === true)}
                    aria-label="Display Coverage"
                  />
                  <span>Display Coverage</span>
                </label>
              )}
            </div>}
          </CardHeader>
          <CardContent className="space-y-6">
            <PersistentAccordionSection
              id={`active-${activeStep.value}`}
              title={importedAttributes ? "Scores" : "Assignment fields"}
              defaultOpen
            >
              <fieldset disabled={readOnly && !reviewingImports} className="min-w-0 space-y-4">
              <div hidden={activeStep.value !== "background-region-settlement"} aria-hidden={activeStep.value !== "background-region-settlement"}>
                <BackgroundStep
                  stepValue="background-region-settlement"
                  data={data}
                  draft={draft}
                  setDraft={updateDraft}
                />
              </div>
              {activeStep.value === "notes-overview" ? (
                <NotesEditor draft={draft} data={data} setDraft={updateDraft} />
              ) : activeStep.value === "notes-portrait" ? (
                <PortraitStep draft={draft} setDraft={updateDraft} />
              ) : isBackgroundStep(activeStep.value) ||
                isIntrinsicStep(activeStep.value) ||
                isProficiencyStep(activeStep.value) ||
                isPropertyStep(activeStep.value) ||
                isUtilityStep(activeStep.value) ? (
                <>
                  {isBackgroundStep(activeStep.value) ? (
                    activeStep.value === "background-region-settlement" ? null : <BackgroundStep
                      stepValue={activeStep.value}
                      data={data}
                      draft={draft}
                      setDraft={updateDraft}
                    />
                  ) : isIntrinsicStep(activeStep.value) ? (
                    <IntrinsicsStep
                      editing={editing}
                      stepValue={activeStep.value}
                      data={data}
                      draft={draft}
                      setDraft={updateDraft}
                    />
                  ) : isProficiencyStep(activeStep.value) ? (
                    <ProficienciesStep
                      editing={editing}
                      initialSearch={skillSearch}
                      onEditCapability={(target, search) => {
                        selectStep(target);
                        setSkillSearch(search);
                        setDraft(current => {
                          const creation = workspaceCreationContext(current);
                          const locks = creation.locks.filter(path => !STEP_LOCKS[target].includes(path));
                          return setDesignOverride({ ...current, creation: { ...creation, designLocks: true, locks } }, true);
                        });
                        setEditingStep(target);
                      }}
                      onReview={(id, comparison, note, keep) => setDraft(current => ({
                        ...current,
                        proficiencies: { ...current.proficiencies, importReviews: {
                          ...current.proficiencies.importReviews, [id]: { comparison: keep ? comparison : "", note },
                        } },
                      }))}
                      stepValue={activeStep.value}
                      data={data}
                      draft={draft}
                      setDraft={updateDraft}
                    />
                  ) : isPropertyStep(activeStep.value) ? (
                    <PropertiesStep
                      stepValue={activeStep.value}
                      data={data}
                      draft={draft}
                      setDraft={updateDraft}
                    />
                  ) : (
                    <UtilitiesStep
                      stepValue={activeStep.value}
                      data={data}
                      draft={draft}
                      setDraft={updateDraft}
                      displayArmorCoverage={displayArmorCoverage}
                    />
                  )}

                  {activeAssessment.messages.length > 0 && (
                    <div
                      id="active-step-assessment"
                      role={activeAssessment.status === "incomplete" ? "alert" : "status"}
                      aria-live={activeAssessment.status === "incomplete" ? "assertive" : "polite"}
                      className={cn(
                        "my-[2px] rounded-lg border p-4 text-sm",
                        activeAssessment.status === "warning" &&
                          "border-yellow-400 bg-yellow-100 text-black",
                        activeAssessment.status === "incomplete" &&
                          "border-[#990000] text-[#990000]",
                      )}
                    >
                      <div className="flex items-center gap-2 font-medium">
                        {activeAssessment.status === "warning" && (
                          <AlertTriangle className="h-4 w-4 text-black" />
                        )}
                        {activeAssessment.status === "incomplete" && (
                          <AlertTriangle className="h-4 w-4 text-[#990000]" />
                        )}
                        {activeAssessment.status === "complete"
                          ? "Current scope"
                          : activeAssessment.status === "warning"
                            ? "Usable with follow-up"
                            : "Still required"}
                      </div>
                      <ul className="mt-1 list-disc space-y-1 pl-5 text-xs">
                        {activeAssessment.messages.map((message) => (
                          <li key={message}>{message}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="my-[2px] rounded-lg border border-dashed p-5">
                    <div className="flex items-start gap-3">
                      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#990000]" />
                      <div className="space-y-2">
                        <p className="font-medium">
                          Rule-specific form pending
                        </p>
                        <p className="text-sm text-muted-foreground">
                          This step is not yet implemented. It continues to use
                          the structured CharacterDraft rather than the final
                          sheet as source state.
                        </p>
                      </div>
                    </div>
                  </div>

                  {activeCatalogue.length > 0 && (
                    <div>
                      <h3 className="mb-2 text-sm font-semibold">
                        Available source data
                      </h3>
                      <div className="flex flex-wrap gap-2">
                        {activeCatalogue.map((item) => (
                          <Badge key={item} variant="outline">
                            {item}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  <Separator />

                  <div>
                    <h3 className="text-sm font-semibold">
                      Temporary completion control
                    </h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      This manual marker remains only for phases whose real
                      forms have not yet been implemented.
                    </p>
                    <div className="mt-3">
                      {draft.completedSteps.includes(activeStep.value) ? (
                        <Button
                          variant="outline"
                          onClick={() =>
                            setStepCompletion(activeStep.value, false)
                          }
                        >
                          Mark incomplete
                        </Button>
                      ) : (
                        <Button
                          onClick={() =>
                            setStepCompletion(activeStep.value, true)
                          }
                        >
                          <Check />
                          Mark step complete (temporary)
                        </Button>
                      )}
                    </div>
                  </div>
                </>
              )}
              </fieldset>
            </PersistentAccordionSection>
            <div className="-mx-6 flex flex-wrap items-center justify-between gap-2 border-t bg-card px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 lg:mx-0 lg:bg-transparent lg:px-0 lg:pb-0 lg:pt-5">
              <Button
                className="h-11 lg:h-10"
                variant="outline"
                disabled={activeIndex === 0}
                onClick={() => goToIndex(activeIndex - 1)}
              >
                <ChevronLeft /> Back
              </Button>
              <span className="text-xs font-medium text-muted-foreground lg:hidden" aria-live="polite">{activeIndex + 1} / {allSteps.length}</span>
              <Button
                className="h-11 lg:h-10"
                disabled={activeIndex >= allSteps.length - 1}
                onClick={() => goToIndex(activeIndex + 1)}
              >
                Continue <ChevronRight />
              </Button>
            </div>
          </CardContent>
        </Card>

        <DesignPanel
          side="right"
          collapsed={profileCollapsed}
          onToggle={() => setProfileCollapsed(value => !value)}
          mobileOpen={mobileNav.isOpen && mobileNav.activeMode === "character"}
          profile={view === "profile"}
        >
          <CardHeader className={cn("pb-3", view === "design" && "lg:pl-12 lg:pr-3")}>
            <div className="flex items-start gap-3">
              {summaryEntry("notes-portrait", <img
                src={panelDraft.utilities.portraitDataUrl || "/character-creator/img/portrait-placeholder.png"}
                alt={panelDraft.utilities.portraitDataUrl ? "Character portrait" : "Default character portrait"}
                className="aspect-[294/248] w-28 rounded border object-cover"
              />, "max-w-28 shrink-0")}
              <div>
                <CardTitle className="text-base" role="heading" aria-level={2}>Profile</CardTitle>
                <CardDescription>Character summary</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {view === "profile" && <>
              <section className="space-y-3 rounded-lg border p-3" aria-labelledby="profile-review-title">
                <h3 id="profile-review-title" className="font-semibold">Review before play</h3>
                <p className="text-muted-foreground">{unresolvedSteps.length ? `${unresolvedSteps.length} required steps still need attention. Choose a step to review its rules and edit the character.` : 'All configured steps are complete. You can still edit the character or open the printable sheet.'}</p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" className="min-h-11" onClick={() => selectStep("utilities-name")}>Edit name</Button>
                  <Button type="button" variant="outline" className="min-h-11" onClick={() => selectStep("notes-portrait")}>Edit portrait</Button>
                  <Button asChild variant="outline" className="min-h-11"><Link href="/sheet">Open printable sheet</Link></Button>
                </div>
                <div className="space-y-2">{unresolvedSteps.map(({ step, assessment }) => <button key={step.value} type="button" onClick={() => selectStep(step.value)} className="block min-h-11 w-full rounded-md border p-3 text-left hover:bg-muted">
                  <span className="block font-medium">Review {step.title.replace(/^Assign /, '')}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">{assessment.messages.join(' ') || 'Review this step in Design.'}</span>
                </button>)}</div>
              </section>
              {referenceImage && <details className="rounded-lg border p-3">
                <summary className="min-h-8 cursor-pointer font-medium">{referenceLabel}</summary>
                <p className="my-2 text-xs text-muted-foreground">Reference examples for this ancestry. Your character portrait remains separate.</p>
                <PeopleExample key={referenceImage} src={`/api/data-assets/peoples/${referenceImage}`} label={referenceLabel} />
              </details>}
            </>}
            <PersistentAccordionSection
              id="character-identity"
              edit={profileEdit("Identity", "utilities-name")}
              title="Identity"
            >
              {summaryEntry("utilities-name", panelDraft.utilities.name || "Unnamed character", "font-medium")}
              <div className="mt-3 space-y-2">
                {summaryRow("Region", (() => {
                    const region = regionByDraft(panelDraft, data);
                    const geo = geographicRegionName(panelDraft, data);
                    return (
                      [geo, region?.name].filter(Boolean).join(" / ") || "—"
                    );
                  })(), "background-region-settlement", "grid-cols-[100px_1fr]")}
                {summaryRow("Settlement", selectedSettlementDisplayName(panelDraft, data) ?? "—", "background-region-settlement", "grid-cols-[100px_1fr]")}
                {summaryRow("Heritage", [
                    panelDraft.background.culturalHeritageId,
                    panelDraft.background.environHeritageId,
                    panelDraft.background.societalHeritageId,
                  ]
                    .map(
                      (id) =>
                        data.heritagePackages.find((pkg) => pkg.id === id)
                          ?.name,
                    )
                    .filter(Boolean)
                    .join(" / ") || "—", "background-heritage", "grid-cols-[100px_1fr]")}
                {summaryRow("Social Rank Title", panelDraft.background.socialRankTitle ?? "—", "background-social-rank", "grid-cols-[100px_1fr]")}
                {summaryRow("Species", speciesChoice?.family.displayName ??
                    (panelDraft.intrinsics.childOfStrife ? "Humaniki" : "—"), "intrinsics-species", "grid-cols-[100px_1fr]")}
                {summaryRow("Group", speciesChoice?.group.name ??
                    getStrifePairing(panelDraft)?.exonym ??
                    "—", "intrinsics-species", "grid-cols-[100px_1fr]")}
                {summaryRow("Lineage", getLineageName(panelDraft, data) ??
                    (panelDraft.intrinsics.childOfStrife
                      ? [
                          panelDraft.intrinsics.strifeFatherLineageId,
                          panelDraft.intrinsics.strifeMotherLineageId,
                        ]
                          .map((id) =>
                            id
                              ?.replace(/^lineage-/, "")
                              .replace(
                                /(^|-)([a-z])/g,
                                (_, prefix, letter) =>
                                  `${prefix}${letter.toUpperCase()}`,
                              ),
                          )
                          .filter(Boolean)
                          .join("-")
                      : "—"), "intrinsics-species", "grid-cols-[100px_1fr]")}
                {summaryRow("Age Group", <>{panelDraft.background.ageGroup ?? "—"}
                  {panelDraft.background.ageYears != null
                    ? ` • ${panelDraft.background.ageYears}`
                    : ""}</>, "background-demographics", "grid-cols-[100px_1fr]")}
                {summaryRow("Belief", beliefDisplay, "background-belief-worship", "grid-cols-[100px_1fr]")}
                {summaryRow("Trade", <>{getTradePackage(panelDraft, data)?.trade ?? "—"}
                  {getTradeSpecialization(panelDraft, data)
                    ? ` > ${getTradeSpecialization(panelDraft, data)?.name}`
                    : ""}</>, "intrinsics-trade-specialization", "grid-cols-[100px_1fr]")}
              </div>
            </PersistentAccordionSection>
            <PersistentAccordionSection
              id="character-background"
              edit={profileEdit("Background", "background-demographics")}
              title="Background"
              defaultOpen={false}
            >
              <div className="space-y-2">
                {summaryRow("Sex / Gender", [panelDraft.background.sex, panelDraft.background.gender]
                    .filter(Boolean)
                    .join(" / ") || "—", "background-demographics", "grid-cols-[100px_1fr]")}
                {summaryRow("Handedness", panelDraft.background.handedness ?? "—", "background-demographics", "grid-cols-[100px_1fr]")}
                {summaryRow("Birth Month", panelDraft.background.birthMonth ?? "—", "background-demographics", "grid-cols-[100px_1fr]")}
                {summaryRow("Personality", panelDraft.background.personality
                    .map((item) => item.name)
                    .join(", ") || "—", "background-personality", "grid-cols-[100px_1fr]")}
                {summaryRow("Desires", formatDesires(panelDraft.background.desires) || "—", "background-desires", "grid-cols-[100px_1fr]")}
                {summaryRow("Tragedy", panelDraft.background.tragedySeedText ?? "—", "background-tragedy-seed", "grid-cols-[100px_1fr]")}
                {summaryRow("Disabilities", panelDraft.background.disabilities
                    .map((item) => item.name)
                    .join(", ") ||
                    (panelDraft.background.disabilitiesReviewed ? "None" : "—"), "background-disabilities", "grid-cols-[100px_1fr]")}
              </div>
            </PersistentAccordionSection>
            <PersistentAccordionSection
              id="character-attributes"
              edit={profileEdit("Attributes", "intrinsics-attributes")}
              title="Attributes"
            >
              <div className="space-y-3">
                <div>
                  <div className="mb-1 text-xs font-semibold text-muted-foreground">
                    Combat
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {["CCA", "RCA", "REF"].map((name) => (
                      summaryEntry(name === "SIZ" ? "properties-height-weight" : name === "MOV" ? "properties-calculations" : "intrinsics-attributes", <>
                        <div className="text-xs text-muted-foreground">
                          {name}
                        </div>
                        <div className="font-semibold">
                          {attributePanelValue(name)}
                        </div>
                      </>, "rounded border p-2 text-center", name)
                    ))}
                  </div>
                </div>
                <div>
                  <div className="mb-1 text-xs font-semibold text-muted-foreground">
                    Psychological
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {["INT", "KNO", "PRE", "POW"].map((name) => (
                      summaryEntry(name === "SIZ" ? "properties-height-weight" : name === "MOV" ? "properties-calculations" : "intrinsics-attributes", <>
                        <div className="text-xs text-muted-foreground">
                          {name}
                        </div>
                        <div className="font-semibold">
                          {attributePanelValue(name)}
                        </div>
                      </>, "rounded border p-2 text-center", name)
                    ))}
                  </div>
                </div>
                <div>
                  <div className="mb-1 text-xs font-semibold text-muted-foreground">
                    Physical
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {["STR", "FOR", "MOV", "SIZ"].map((name) => (
                      summaryEntry(name === "SIZ" ? "properties-height-weight" : name === "MOV" ? "properties-calculations" : "intrinsics-attributes", <>
                        <div className="text-xs text-muted-foreground">
                          {name}
                        </div>
                        <div className="font-semibold">
                          {name === "SIZ"
                            ? (panelDraft.properties.siz ?? "—")
                            : name === "MOV" && derived?.mov != null
                            ? derived.mov
                            : attributePanelValue(name)}
                        </div>
                      </>, "rounded border p-2 text-center", name)
                    ))}
                  </div>
                </div>
                <div>
                  <div className="mb-1 text-xs font-semibold text-muted-foreground">
                    Magic
                  </div>
                  {summaryEntry("intrinsics-zed", <>
                    <div className="text-xs text-muted-foreground">ZED</div>
                    <div className="font-semibold">
                      {panelDraft.intrinsics.zed ?? attributePanelValue("ZED")}
                    </div>
                  </>, "max-w-24 rounded border p-2 text-center")}
                </div>
              </div>
            </PersistentAccordionSection>
            <PersistentAccordionSection
              id="character-calculated"
              edit={profileEdit("Calculated Scores", "properties-calculations")}
              title="Calculated Scores"
            >
              <div className="space-y-2">
                {[
                  ["Stature", panelDraft.properties.stature],
                  ["Build", panelDraft.properties.build],
                  ["Profile", panelDraft.properties.profile],
                  ["Hitpoints", calc("Hitpoints")],
                  ["Bodypoints", calc("Bodypoints")],
                  ["Resilience", calc("Resilience")],
                  ["Resistance", calc("Resistance")],
                  ["Endurance", calc("Endurance")],
                  ["Recovery Rate", calc("Recovery")],
                ].map(([name, value]) => summaryRow(String(name), value ?? "\u2014", scoreStep(String(name))))}
              </div>
            </PersistentAccordionSection>
            <PersistentAccordionSection id="character-derived"
              edit={profileEdit("Derived Scores", "properties-calculations")} title="Derived Scores" defaultOpen={false}>
              <div className="space-y-2">
                {[
                  ["Height", derived?.height ?? "—"], ["Weight", derived ? `${formatNumberWithCommas(derived.weightPounds)} lb` : "—"],
                  ["Physicality", derived?.physicality ?? "—"], ["Gasp Limit", derived ? `${derived.gaspTurnsScalar} Turns` : "—"],
                  ["Sleep Limit", derived ? `${derived.sleepHoursScalar} Hours` : "—"], ["Agility", derived ? `${formatNumberWithCommas(Number(derived.agilityFeet.toFixed(2)))} ft` : "—"],
                  ["Run Speed", derived ? `${formatNumberWithCommas(derived.runMph)} mph` : "—"], ["Walk / Jog / Run", derived ? `${derived.walk} / ${derived.jog} / ${derived.run}` : "—"],
                  ["Jump Up / Broad / Down", derived ? `${derived.upward} / ${derived.broad} / ${derived.downward}` : "—"], ["Lob / Pitch / Hurl", derived ? `${derived.lob} / ${derived.pitch} / ${derived.hurl}` : "—"],
                  ["Lift / Shoulder / Carry", derived ? `${derived.lift} / ${derived.shoulder} / ${derived.carry}` : "—"],
                ].map(([name, value]) => summaryRow(String(name), value ?? "\u2014", scoreStep(String(name))))}
              </div>
            </PersistentAccordionSection>
            <PersistentAccordionSection
              id="character-misc"
              edit={profileEdit("Miscellaneous", "proficiencies-pml")}
              title="Miscellaneous"
            >
              <div className="space-y-2">
                {[
                  ["PML", panelDraft.proficiencies.pml],
                  ["Affinity", panelDraft.intrinsics.affinityAttribute],
                  [
                    "Wealth Rank",
                    panelDraft.intrinsics.wealthRank ?? calc("wealthRank"),
                  ],
                  [
                    "Social Rank",
                    panelDraft.background.socialRank ?? calc("socialRank"),
                  ],
                  ["Trade Rank", panelDraft.intrinsics.tradeRank],
                  ["Favor Dice", calc("FavorDice")],
                  ["Cellburn Limit", calc("Cellburn")],
                  ["Manapool", derived?.manapool ?? calc("Manapool")],
                  ["Distressing", dispositionCounts.distressing],
                  ["Ameliorative", dispositionCounts.ameliorative],
                ].map(([name, value]) => summaryRow(String(name), value ?? "\u2014", scoreStep(String(name))))}
              </div>
            </PersistentAccordionSection>
            <PersistentAccordionSection
              id="character-languages"
              edit={profileEdit("Languages", "proficiencies-languages")}
              title={`Languages (${panelLanguages.length})`}
              defaultOpen={false}
            >
              <div className="space-y-1 text-xs">
                {panelLanguages.length
                  ? panelLanguages.map((item) => (
                      summaryEntry("proficiencies-languages", formatLanguageRecord(item), "", item.id)
                    ))
                  : "—"}
              </div>
            </PersistentAccordionSection>
            <PersistentAccordionSection
              id="character-skills"
              edit={profileEdit("Skills", "proficiencies-additional-traits-skills")}
              title={`Skills (${compressedSkills.length})`}
              defaultOpen={false}
            >
              <div className="space-y-1 text-xs">
                {compressedSkills.length
                  ? compressedSkills.map((item) => (
                      summaryEntry(capabilityStep(item), item.display, "", item.display)
                    ))
                  : "—"}
              </div>
            </PersistentAccordionSection>
            <PersistentAccordionSection
              id="character-traits"
              edit={profileEdit("Traits", "proficiencies-additional-traits-skills")}
              title={`Traits (${compressedTraits.length})`}
              defaultOpen={false}
            >
              <div className="space-y-1 text-xs">
                {compressedTraits.length
                  ? compressedTraits.map((item) => (
                      summaryEntry(capabilityStep(item), item.display, "", item.display)
                    ))
                  : "—"}
              </div>
            </PersistentAccordionSection>
            <PersistentAccordionSection
              id="character-utilities"
              edit={profileEdit("Utilities", "utilities-starting-gear")}
              title="Utilities"
              defaultOpen={false}
            >
              <div className="space-y-2">
                {summaryRow("Proper Name", panelDraft.utilities.properName || "—", "utilities-name", "grid-cols-[100px_1fr]")}
                {summaryRow("Spells", panelDraft.utilities.spells
                    .map((item) => displaySpellName(item.name))
                    .join(", ") ||
                    (panelDraft.utilities.spellsReviewed ? "None" : "—"), "utilities-spells", "grid-cols-[100px_1fr]")}
                {summaryRow("Gear", panelInventory
                    .map(
                      (item) =>
                        displayInventoryQuantity(item.name, item.quantity, item.customAppend),
                    )
                    .join(", ") ||
                    (panelDraft.utilities.gearReviewed ? "None" : "—"), "utilities-starting-gear", "grid-cols-[100px_1fr]")}
                {summaryRow("Magic Items", panelDraft.utilities.magicItems
                    .map((item) => {
                      const form = magicItemInventoryForm(item, panelDraft, data);
                      const displayName = displayMagicItemQuantity(item.name, item.level ?? 1, item.quantity ?? 1, item.customAppend);
                      return `${displayName}${form ? ` [${form.displayName}, ${formatNumberWithCommas(form.weight)}#]` : ""}`;
                    })
                    .join(", ") ||
                    (panelDraft.utilities.magicItemsReviewed ? "None" : "—"), "utilities-magic-items", "grid-cols-[100px_1fr]")}
              </div>
            </PersistentAccordionSection>
            <div className="rounded-md bg-muted p-3 text-xs text-muted-foreground">
              {summaryEntry("proficiencies-additional-traits-skills", <>Skillpoints:{" "}
              {formatNumberWithCommas(
                skillpointBudget(panelDraft, data).remaining ?? "—",
              )}{" "}
              remaining.</>)}
              {summaryEntry("utilities-starting-gear", <>Gear:{" "}
              {formatNumberWithCommas(
                startingGearTotals(panelDraft, data).costGp,
                { minimumFractionDigits: 1, maximumFractionDigits: 1 },
              )}{" "}
              / {personalWealthGp(panelDraft, data)?.toLocaleString() ?? "—"}{" "}
              gp.</>)}
            </div>
            <PersistentAccordionSection
              id="character-notes"
              edit={profileEdit("Notes", "notes-overview")}
              title="Notes"
              defaultOpen={false}
            >
              <div className="space-y-3 text-xs">
                <div>
                  {[
                    ["background-personality", `Personality: ${panelDraft.background.personality.map((item) => item.name).join(", ") || "—"}`],
                    ["background-desires", `Desires: ${formatDesires(panelDraft.background.desires) || "—"}`],
                    ["background-demographics", `Blemishes: ${
                      panelDraft.background.demographicSelections
                        .filter((item) =>
                          /blemish/i.test(item.sourceDetail ?? ""),
                        )
                        .map((item) => item.name)
                        .join(", ") || "—"
                    }`],
                    ["background-demographics", `Notable features: ${
                      panelDraft.background.demographicSelections
                        .filter((item) =>
                          /notable/i.test(item.sourceDetail ?? ""),
                        )
                        .map((item) => item.name)
                        .join(", ") || "—"
                    }`],
                    ["background-tragedy-seed", `Tragedy seed: ${panelDraft.background.tragedySeedText ?? "—"}`],
                    ["properties-height-weight", bodyFrameSummary(panelDraft)],
                    ["intrinsics-species", strifeSummary(panelDraft, data)],
                  ].map(([step, line]) => line && step && summaryEntry(step, line, "", line))}
                </div>
                <div className="space-y-2">
                  {(
                    [
                      ["Weapons", panelDraft.utilities.weapons],
                      ["Armor", panelDraft.utilities.armor],
                      ["Equipment", panelDraft.utilities.equipment],
                      ["Spells", panelDraft.utilities.spells],
                    ] as const
                  ).map(([label, items]) => (
                    summaryRow(label, [...items]
                          .sort((a, b) =>
                            a.name.localeCompare(b.name, undefined, {
                              sensitivity: "base",
                            }),
                          )
                          .map((item) => label === "Spells" ? displaySpellName(item.name) : displayInventoryQuantity(item.name, "quantity" in item ? item.quantity : 1, "customAppend" in item ? item.customAppend : undefined))
                          .join(label === "Spells" ? ", " : "; ") || "—", label === "Spells" ? "utilities-spells" : "customize-" + label.toLowerCase(), "grid-cols-[70px_1fr]")
                  ))}
                </div>
                {summaryEntry("notes-overview", <><span className="block font-semibold">Notes</span><span className="whitespace-pre-wrap">
                    {panelDraft.utilities.notes || "—"}
                  </span></>)}
                {summaryEntry("notes-overview", <><span className="block font-semibold">Backstory</span><span className="whitespace-pre-wrap">
                    {panelDraft.utilities.backstory || "—"}
                  </span></>)}
              </div>
            </PersistentAccordionSection>
            <PersistentAccordionSection id="character-skillpoints" title="Skillpoint equivalents"
              edit={profileEdit("Skillpoints", "proficiencies-additional-traits-skills")}>
              <div className="space-y-2 tabular-nums">
                {summaryRow("Attributes", points.totals.Attributes, "intrinsics-attributes")}
                {summaryRow("Skills", points.totals.Skills, "proficiencies-additional-traits-skills")}
                {summaryRow("Traits", points.totals.Traits, "proficiencies-additional-traits-skills")}
                {summaryRow("Disabilities", points.totals.Disabilities, "background-disabilities")}
                {summaryRow("Virtuosities", points.totals.Virtuosities, "proficiencies-granted-skills-traits-talents")}
                <div className="flex justify-between border-t pt-2 font-semibold" aria-live="polite">
                  <span>Total{points.unpriced.length ? " (partial)" : ""}</span>
                  <span>{points.total} SP</span>
                </div>
                {points.unpriced.length > 0 && <p className="text-xs">Unpriced: {points.unpriced.join(", ")}</p>}
                <div className="flex items-center text-xs text-muted-foreground">How points are counted<ContextHelp title="Skillpoint equivalents">Raw rolls plus active ranks at catalog cost. Imported references are excluded. Skills that are also Virtuosities count once under Skills.</ContextHelp></div>
              </div>
            </PersistentAccordionSection>
            <PersistentAccordionSection
              id="character-status"
              edit={profileEdit("Status", unresolvedSteps[0]?.step.value)}
              title={
                <span
                  className={cn(
                    "flex items-center gap-2",
                    alertCount
                      ? "text-[#990000]"
                      : warningCount
                        ? "text-black"
                        : "",
                  )}
                >
                  {unresolvedSteps.length ? (
                    <AlertTriangle className="h-4 w-4" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  Status{" "}
                  {unresolvedSteps.length
                    ? `${alertCount} alert${alertCount === 1 ? "" : "s"}${warningCount ? `, ${warningCount} warning${warningCount === 1 ? "" : "s"}` : ""}`
                    : "✓"}
                </span>
              }
              defaultOpen={false}
            >
              <div className="space-y-2">
                {unresolvedSteps.length ? (
                  unresolvedSteps.map(({ step, assessment }) => {
                    const warning = assessment.status === "warning";
                    return (
                      <button
                        type="button"
                        key={step.value}
                        onClick={() => selectStep(step.value)}
                        className={cn(
                          "block w-full rounded border p-2 text-left text-xs",
                          warning
                            ? "border-yellow-400 bg-yellow-100 text-black"
                            : "border-[#990000] text-[#990000]",
                        )}
                      >
                        <span className="flex items-center gap-1 font-semibold">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          {step.title}
                        </span>
                        <span className="ml-5">
                          {warning
                            ? "warning — review choices"
                            : "alert — fix required"}
                        </span>
                      </button>
                    );
                  })
                ) : (
                  <div className="text-xs text-muted-foreground">
                    All configured steps are complete.
                  </div>
                )}
              </div>
            </PersistentAccordionSection>
          </CardContent>
        </DesignPanel>
      </div>
    </div>
  );
}
