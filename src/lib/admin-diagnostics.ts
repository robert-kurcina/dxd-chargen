import type { StaticData } from '@/data';
import { getAttributeDm, calculateAttributeDM } from '@/lib/character-logic';
import { ROLLED_ATTRIBUTES } from '@/lib/rules/intrinsics';
import { armorKind } from '@/lib/rules/armor';

export type DiagnosticStatus = 'pass' | 'fail' | 'warn';

export type ForgeDiagnostic = {
  id: string;
  group: string;
  title: string;
  status: DiagnosticStatus;
  summary: string;
  details?: string[];
};

function result(
  id: string,
  group: string,
  title: string,
  status: DiagnosticStatus,
  summary: string,
  details: string[] = [],
): ForgeDiagnostic {
  return { id, group, title, status, summary, details };
}

function unique(values: string[]) {
  return [...new Set(values)];
}

function duplicates(values: string[]) {
  const seen = new Set<string>();
  const dupes = new Set<string>();
  values.forEach((value) => (seen.has(value) ? dupes.add(value) : seen.add(value)));
  return [...dupes].sort((a, b) => a.localeCompare(b));
}

function adjustmentRows(data: StaticData, groupName: string, kind: 'attributes' | 'characteristics') {
  const key = `adjustments-${kind}-${groupName.toLowerCase()}`;
  return ((data as unknown as Record<string, unknown>)[key] as Array<{ lineage?: string }> | undefined) ?? [];
}

function activeLineages(data: StaticData) {
  return data.species
    .flatMap((family) => family.groups.filter((group) => group.selectable).map((group) => ({ family: family.name, group })))
    .flatMap(({ family, group }) => group.lineages.map((lineage) => ({ family, group: group.name, lineage })));
}

export function buildForgeDiagnostics(data: StaticData): ForgeDiagnostic[] {
  const tests: ForgeDiagnostic[] = [];

  const catalogues: Array<[string, Array<{ catalogId?: string }>]> = [
    ['Traits', data.traits], ['Weapons', data.itemWeapons], ['Armor', data.itemArmors],
    ['Equipment', data.itemEquipments], ['Spells', data.spells], ['Magic Items', data.magicItems],
    ['Citystates', data.citystates], ['Deities', data.deities], ['Trades bridge', data.professions],
    ['Beliefs', data.beliefs], ['Disabilities', data.disabilities], ['Regions', data.empires],
    ['Social Ranks', data.socialRanks], ['Tragedy Seeds', data.tragedySeeds],
  ];
  const duplicateCatalogIds = catalogues.flatMap(([name, rows]) =>
    duplicates(rows.map((row) => row.catalogId ?? '')).filter(Boolean).map((id) => `${name}: ${id}`),
  );
  tests.push(result(
    'catalog-ids', 'Runtime data', 'Runtime catalog IDs are unique',
    duplicateCatalogIds.length ? 'fail' : 'pass',
    duplicateCatalogIds.length ? `${duplicateCatalogIds.length} duplicate runtime IDs found.` : `${catalogues.reduce((n, [, rows]) => n + rows.length, 0)} catalog records checked.`,
    duplicateCatalogIds,
  ));

  const selectableGroups = data.species.flatMap((family) => family.groups.filter((group) => group.selectable));
  const missingAgeBrackets = selectableGroups.filter((group) => !group.hasAgeBrackets).map((group) => group.name);
  tests.push(result(
    'selectable-age-brackets', 'Species & lineage', 'Selectable Groups have Age Brackets',
    missingAgeBrackets.length ? 'fail' : 'pass',
    missingAgeBrackets.length ? `${missingAgeBrackets.length} selectable Groups cannot resolve Age Brackets.` : `${selectableGroups.length} selectable Groups have Age Brackets.`,
    missingAgeBrackets,
  ));

  const lineageCoverageProblems: string[] = [];
  for (const { group, lineage } of activeLineages(data)) {
    const attributeNames = adjustmentRows(data, group, 'attributes').map((row) => row.lineage).filter(Boolean);
    const characteristicNames = adjustmentRows(data, group, 'characteristics').map((row) => row.lineage).filter(Boolean);
    if (!attributeNames.includes(lineage)) lineageCoverageProblems.push(`${group} / ${lineage}: missing Attribute adjustment row`);
    if (!characteristicNames.includes(lineage)) lineageCoverageProblems.push(`${group} / ${lineage}: missing Characteristic adjustment row`);
  }
  tests.push(result(
    'lineage-adjustment-coverage', 'Species & lineage', 'Selectable Lineages resolve exact adjustment rows',
    lineageCoverageProblems.length ? 'fail' : 'pass',
    lineageCoverageProblems.length ? `${lineageCoverageProblems.length} exact-name references do not resolve.` : `${activeLineages(data).length} selectable Lineages resolve both adjustment sources.`,
    lineageCoverageProblems,
  ));

  const activeLineageNamesByGroup = new Map<string, Set<string>>();
  for (const family of data.species) for (const group of family.groups) {
    activeLineageNamesByGroup.set(group.name, new Set(group.lineages));
  }
  const orphanRows: string[] = [];
  for (const group of selectableGroups) {
    const valid = activeLineageNamesByGroup.get(group.name) ?? new Set<string>();
    for (const kind of ['attributes', 'characteristics'] as const) {
      for (const row of adjustmentRows(data, group.name, kind)) {
        const name = row.lineage ?? '';
        if (!name || name === 'BASE-LINE') continue;
        if (!valid.has(name) && !/^(female|male|Child|Youth|Early Teen|Teenager|Young Adult|Adult|Mature|Old|Elderly)/i.test(name)) {
          orphanRows.push(`${group.name} ${kind}: ${name}`);
        }
      }
    }
  }
  tests.push(result(
    'lineage-adjustment-orphans', 'Species & lineage', 'Active adjustment rows name defined Lineages',
    orphanRows.length ? 'fail' : 'pass',
    orphanRows.length ? `${orphanRows.length} active adjustment rows use an undefined Lineage name.` : 'No undefined active Lineage names found in adjustment rows.',
    orphanRows,
  ));

  const professionByTrade = new Map(data.professions.map((entry) => [entry.trade, entry]));
  const missingProfessionBridges = data.tradePackages
    .filter((pkg) => !professionByTrade.get(pkg.trade)?.candidacy)
    .map((pkg) => pkg.trade);
  tests.push(result(
    'trade-candidacy-bridge', 'Trades', 'Selectable Trades have candidacy metadata',
    missingProfessionBridges.length ? 'fail' : 'pass',
    missingProfessionBridges.length ? `${missingProfessionBridges.length} selectable Trades lack candidacy metadata.` : `${data.tradePackages.length} selectable Trades resolve their candidacy bridge.`,
    missingProfessionBridges,
  ));

  const invalidCritical = data.tradePackages.flatMap((pkg) => pkg.criticalAttributes
    .filter((attribute) => !(ROLLED_ATTRIBUTES as readonly string[]).includes(attribute))
    .map((attribute) => `${pkg.trade}: ${attribute}`));
  tests.push(result(
    'trade-critical-attributes', 'Trades', 'Trade Critical Attributes are rolled Attributes',
    invalidCritical.length ? 'fail' : 'pass',
    invalidCritical.length ? `${invalidCritical.length} invalid Critical Attribute references.` : 'All selectable Trade Critical Attributes resolve to the nine rolled Attributes.',
    invalidCritical,
  ));

  const merchantBridge = professionByTrade.get('Merchant');
  const merchantPackage = data.tradePackages.find((pkg) => pkg.trade === 'Merchant');
  const merchantProfessions = merchantBridge?.specializations ?? [];
  const expectedMerchantProfessions = ['Broker', 'Factor', 'Caravaner', 'Port Factor'];
  const merchantActiveProblems = [
    !merchantPackage ? 'Merchant is not selectable.' : null,
    merchantBridge?.candidacy !== 'INT + KNO + PRE + POW >= 28, and KNO or PRE or POW 10+' ? 'Merchant candidacy formula differs from canon.' : null,
    merchantBridge?.per100K !== 6000 ? `Merchant distribution is ${merchantBridge?.per100K ?? 'null'}, expected 6000 per 100K.` : null,
    JSON.stringify(merchantProfessions) !== JSON.stringify(expectedMerchantProfessions) ? `Merchant Professions are ${merchantProfessions.join(', ') || 'missing'}.` : null,
  ].filter((entry): entry is string => Boolean(entry));
  tests.push(result(
    'merchant-active', 'Trades', 'Merchant is a complete selectable Trade',
    merchantActiveProblems.length ? 'fail' : 'pass',
    merchantActiveProblems.length ? `${merchantActiveProblems.length} Merchant integration problems.` : 'Merchant is selectable at 6,000 per 100K with current candidacy and four Professions.',
    merchantActiveProblems,
  ));

  const merchantMaturityProblems: string[] = [];
  if (merchantPackage) {
    for (const grant of merchantPackage.grants) if (!('maturityRank' in grant) || grant.maturityRank !== 0) merchantMaturityProblems.push(`Baseline: ${grant.trait}`);
    const expectedRanks = new Map([['Broker', 2], ['Factor', 3], ['Caravaner', 2], ['Port Factor', 3]]);
    for (const profession of merchantPackage.specializations) {
      const expected = expectedRanks.get(profession.name);
      for (const grant of profession.grants) if (expected == null || !('maturityRank' in grant) || grant.maturityRank !== expected) merchantMaturityProblems.push(`${profession.name}: ${grant.trait}`);
    }
  }
  tests.push(result(
    'merchant-maturity', 'Trades', 'Merchant grants preserve Professional maturity',
    merchantMaturityProblems.length ? 'fail' : 'pass',
    merchantMaturityProblems.length ? `${merchantMaturityProblems.length} Merchant grants lack the canonical maturity rank.` : 'Merchant baseline and Profession grants carry their canonical maturity ranks for asterisk resolution.',
    merchantMaturityProblems,
  ));

  const heritageIds = data.heritagePackages.map((pkg) => pkg.id);
  const duplicateHeritageIds = duplicates(heritageIds);
  tests.push(result(
    'heritage-ids', 'Heritage', 'Heritage package IDs are unique',
    duplicateHeritageIds.length ? 'fail' : 'pass',
    duplicateHeritageIds.length ? `${duplicateHeritageIds.length} duplicate Heritage IDs.` : `${heritageIds.length} structured Heritage packages checked.`,
    duplicateHeritageIds,
  ));

  const traitBase = (value: string) => value.replace(/^\[/, '').replace(/\]$/, '').split(' > ')[0].replace(/\s+X$/, '').trim().toLowerCase();
  const runtimeTraitBases = new Set(data.traits.map((trait) => traitBase(trait.trait)));
  const unresolvedHeritageTraits = data.heritagePackages.flatMap((pkg) => pkg.grants
    .filter((grant) => !runtimeTraitBases.has(traitBase(grant.trait)))
    .map((grant) => `${pkg.name}: ${grant.trait}`));
  tests.push(result(
    'heritage-traits', 'Heritage', 'Heritage grants resolve current Trait definitions',
    unresolvedHeritageTraits.length ? 'fail' : 'pass',
    unresolvedHeritageTraits.length ? `${unresolvedHeritageTraits.length} Heritage grants do not resolve by the Forge's current base-name rule.` : 'All structured Heritage grants resolve a runtime Trait using the same base-name rule as character creation.',
    unresolvedHeritageTraits,
  ));

  const languageIds = new Set(data.languages.map((language) => language.id));
  const generatorLanguageIds = new Set(data.nameGenerators.map((generator) => generator.languageId));
  const languageProblems = [
    ...data.languages.filter((language) => !language.retired && !generatorLanguageIds.has(language.id)).map((language) => `${language.name}: missing name generator`),
    ...data.nameGenerators.filter((generator) => !languageIds.has(generator.languageId)).map((generator) => `${generator.language}: generator has unknown languageId ${generator.languageId}`),
    ...data.languageDefaults.filter((entry) => !languageIds.has(entry.languageId)).map((entry) => `${entry.settlement}: unknown default language ${entry.languageId}`),
  ];
  tests.push(result(
    'language-links', 'Languages & settlements', 'Languages, defaults, and name generators cross-reference',
    languageProblems.length ? 'fail' : 'pass',
    languageProblems.length ? `${languageProblems.length} language cross-reference problems.` : `${data.languages.length} languages and ${data.nameGenerators.length} name generators cross-reference cleanly.`,
    languageProblems,
  ));

  const settlementLanguageProblems = data.settlementProfiles.flatMap((profile) => {
    const ids = [profile.defaultLanguageId, ...profile.heritageLanguageIds].filter(Boolean) as string[];
    return ids.filter((id) => !languageIds.has(id)).map((id) => `${profile.displayName}: ${id}`);
  });
  tests.push(result(
    'settlement-languages', 'Languages & settlements', 'Settlement language references resolve',
    settlementLanguageProblems.length ? 'fail' : 'pass',
    settlementLanguageProblems.length ? `${settlementLanguageProblems.length} settlement language references are unresolved.` : `${data.settlementProfiles.length} settlement profiles checked.`,
    settlementLanguageProblems,
  ));

  const arrays = Object.entries(data.attributeArrays);
  const invalidArrays = arrays.filter(([, values]) => values.length !== ROLLED_ATTRIBUTES.length || values.some((value) => !Number.isInteger(value)))
    .map(([name]) => name);
  tests.push(result(
    'attribute-arrays', 'Attributes', 'Canonical Attribute arrays contain nine integer rolls',
    invalidArrays.length ? 'fail' : 'pass',
    invalidArrays.length ? `Invalid arrays: ${invalidArrays.join(', ')}` : `${arrays.length} Attribute arrays contain ${ROLLED_ATTRIBUTES.length} assignable values each.`,
    invalidArrays,
  ));

  const attributeDefinitions = data.attributeDefinitions.flatMap((group) => group.attributes);
  const creationImProblems = attributeDefinitions.filter((attribute) => !Number.isFinite(Number(attribute.creationIm))).map((attribute) => attribute.abbreviation);
  tests.push(result(
    'creation-im', 'Attributes', 'Every Attribute has a creation IM',
    creationImProblems.length ? 'fail' : 'pass',
    creationImProblems.length ? `${creationImProblems.length} Attributes lack creation IM.` : `${attributeDefinitions.length} Attribute definitions include ordinary IM and creation IM.`,
    creationImProblems,
  ));

  const pointBuy = new Map(data.pointBuyCosts.map((entry) => [entry.value, entry.cost]));
  const missingPointBuy = Array.from({ length: 7 }, (_, i) => i + 6).filter((value) => !pointBuy.has(value));
  tests.push(result(
    'point-buy-range', 'Attributes', 'Player Point Buy range 6–12 is represented',
    missingPointBuy.length ? 'fail' : 'pass',
    missingPointBuy.length ? `Missing Point Buy costs for: ${missingPointBuy.join(', ')}` : 'All player-character Point Buy values 6 through 12 have costs; Forge applies the 75-point cap in the UI.',
    missingPointBuy.map(String),
  ));

  // Independent fixture: Universal Table, Index -10 through 31 (Sarna Len Book II).
  const expectedDms = [-9, -8, -8, -7, -7, -6, -6, -5, -5, -4, -4, -3, -3, -2, -2, -1, -1, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12];
  const fixtures = [...expectedDms.map((expected, offset) => ({ value: offset - 10, expected })),
    { value: -20, expected: -14 }, { value: 40, expected: 17 }, { value: 50, expected: 22 }, { value: 60, expected: 27 }];
  const dmDivergence: string[] = [];
  for (const attribute of attributeDefinitions.map((entry) => entry.abbreviation)) {
    for (const { value, expected } of fixtures) {
      const runtime = getAttributeDm(value);
      const alternate = calculateAttributeDM(attribute, value);
      if (runtime !== expected || alternate !== expected) dmDivergence.push(`${attribute} ${value}: expected ${expected}, runtime ${runtime}, compatibility ${alternate}`);
    }
  }
  tests.push(result(
    'attribute-dm-helper-divergence', 'Attributes', 'Attribute DM helpers match the Universal Table',
    dmDivergence.length ? 'fail' : 'pass',
    dmDivergence.length ? `${dmDivergence.length} value/Attribute combinations disagree with the Universal Table.` : 'Both helpers match all 42 original Universal Table DMs and four out-of-table signed/high ratings for each Attribute.',
    dmDivergence.slice(0, 20),
  ));

  const pmlMinimums = data.pmlAgeMinimums.map((row) => row.pml);
  tests.push(result(
    'pml-data', 'PML', 'PML rules expose creation defaults and age minimums',
    data.pmlRules.defaultPcPml == null || pmlMinimums.length === 0 ? 'fail' : 'pass',
    `Default PC PML ${data.pmlRules.defaultPcPml}; ${pmlMinimums.length} age-minimum bands; ${data.pmlTitles.length} title bands.`,
  ));

  const armorCatalogIds = data.itemArmors.map((item) => item.catalogId);
  const armorDuplicates = duplicates(armorCatalogIds);
  const sectionalWithoutCoverage = data.itemArmors
    .filter((item) => armorKind(item) === 'sectional' && (!item.coverageAtoms || item.coverageAtoms.length === 0))
    .map((item) => item.name);
  tests.push(result(
    'armor-runtime', 'Armor & equipment', 'Armor catalogue has unique IDs and sectional coverage atoms',
    armorDuplicates.length || sectionalWithoutCoverage.length ? 'fail' : 'pass',
    armorDuplicates.length || sectionalWithoutCoverage.length
      ? `${armorDuplicates.length} duplicate Armor IDs; ${sectionalWithoutCoverage.length} sectional entries lack coverage atoms.`
      : `${data.itemArmors.length} Armor records checked; every sectional entry has coverage atoms.`,
    [...armorDuplicates.map((id) => `Duplicate ID: ${id}`), ...sectionalWithoutCoverage.map((name) => `No coverage: ${name}`)],
  ));

  const referenceLineages = new Set<string>();
  const favored = data.favoredTradesByLineage as Record<string, Record<string, Record<string, unknown>>>;
  for (const family of Object.values(favored)) for (const group of Object.values(family)) for (const lineage of Object.keys(group)) referenceLineages.add(lineage);
  const currentLineageNames = activeLineages(data).map((entry) => entry.lineage);
  const missingFavored = currentLineageNames.filter((lineage) => !referenceLineages.has(lineage));
  tests.push(result(
    'reference-favored-trades', 'Reference-only data', 'Favored Trades reference covers current selectable Lineages',
    missingFavored.length ? 'warn' : 'pass',
    missingFavored.length ? `${missingFavored.length} current selectable Lineages are absent from the reference-only Favored Trades table.` : 'Reference Favored Trades table covers current selectable Lineages.',
    missingFavored,
  ));

  return tests;
}

export function diagnosticCounts(tests: ForgeDiagnostic[]) {
  return tests.reduce((counts, test) => {
    counts[test.status] += 1;
    return counts;
  }, { pass: 0, fail: 0, warn: 0 });
}

export function runtimeDataSummary(data: StaticData) {
  const selectableGroups = data.species.flatMap((family) => family.groups.filter((group) => group.selectable));
  const heritageKinds = data.heritagePackages.reduce<Record<string, number>>((acc, pkg) => {
    acc[pkg.kind] = (acc[pkg.kind] ?? 0) + 1;
    return acc;
  }, {});
  const armorKinds = data.itemArmors.reduce<Record<string, number>>((acc, item) => {
    const kind = armorKind(item);
    acc[kind] = (acc[kind] ?? 0) + 1;
    return acc;
  }, {});
  return {
    selectableGroups: selectableGroups.length,
    selectableLineages: selectableGroups.reduce((sum, group) => sum + group.lineages.length, 0),
    heritageKinds,
    armorKinds,
    trades: data.tradePackages.length,
    traits: data.traits.length,
    languages: data.languages.length,
    settlements: data.settlementProfiles.length,
    weapons: data.itemWeapons.length,
    armor: data.itemArmors.length,
    equipment: data.itemEquipments.length,
    spells: data.spells.length,
    magicItems: data.magicItems.length,
  };
}
