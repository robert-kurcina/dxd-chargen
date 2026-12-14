# Ordinary Skill specialization synchronization

Status: implementation candidate, qualification pending.

Source authority: explicit author decisions 2026-12-14; [DXD Core #383](https://github.com/robert-kurcina/meta-dxd/pull/383), [Sarna Len #399](https://github.com/robert-kurcina/vault-sarnalen/pull/399). The Book IV Skills and Traits guidance supersedes mandatory full allocation and repeated ordinary specialization ranks. Preserve specific cadence, mandatory qualifiers, Interdisciplinary Electives and explicit nonordinary Power effects.

## Implementation
- Ordinary optional slots validate zero through their entitlement, with distinct case-insensitive choices. Separate required qualifiers from optional selections; Science, Gambling, Warfare and Poisons have optional specialization choices. Preserve established special cadences.
- Contextual defaults are materialized for missing ordinary choices during proficiency/storage synchronization; generated grant maps retain them through regeneration. An explicit empty map suppresses further defaulting. Existing stored choices remain authoritative. Camilla's historical Herbalism default is inferred from Environs Heritage Swamp, not recovered evidence of an originally recorded choice.
- Forge exposes optional choices and allows their override, including unmatched historical references. The latter remain reference data and are not promoted into purchased Skills or granted mechanical capabilities. Replacement of an established choice is GM Fiat; no additional Skillpoint charge for assigning an available slot.
- Ordinary optional choices do not independently change combined Skill level. Duplicate source provenance does not multiply a specialization bonus. Review over-capacity and repeated legacy ranks, without silently deleting historical data.
- Structured CRS uses a space before Skill Level, single chevron for one choice, braces for multiple, preserves closing braces, and retains Talented notation. Legacy unstructured HistoryNotes conversion is separate compatibility behavior; do not bulk rewrite source imports.
- Keep existing mandatory qualifiers and explicit nonordinary effects. Review any remaining catalogue-specific special cases and imported records with conflicting historical rank/scope before reconciliation. This slice does not implement runtime Test DM resolution in AGE or modify character files.

## Qualification gates
- [x] Author-approved scope and implementation candidate.
- [x] Add deterministic regression tests: Camilla, 0–X, excess and repeats, defaults and override, combined Skill budget, notation and exceptions.
- [x] Existing budget workflow: new regression suite, capability combination, existing CRS and accounting tests, typecheck, integrated budget. Node 24 as qualified by PDF CI.
- [ ] Forge and exported sheet visual inspection, including custom choices and repeated legacy ranks.
- [x] Audit remaining dark-red terms across library, distinguishing genuine missing qualifiers from invalid data and application defects.

No Windows setup, PDF exporter architecture or unrelated data changes in this PR.

## Qualifier follow-up

PR #81 audit baseline ([CI](https://github.com/robert-kurcina/dxd-chargen/actions/runs/49247946026)): 22 characters, 118 red terms, 142 source warnings (134 missing qualifiers, 8 required allocations), 466 reconciliation exceptions, zero budget changes. The next slice aligns displayed and validated Read, Deity and Politics contextual qualifiers, persists defaults, and honors Forge overrides. These are contextual defaults, not historical recovery. Unproven Titles, equipment categories, substances, disability targets and Electives remain open. No character records rewritten. Compare the new CI audit and investigate remaining warnings before further changes.

## Canonical scope follow-up

PR #82 [CI audit](https://github.com/robert-kurcina/dxd-chargen/actions/runs/49248844734): 22 characters, 98 red terms, 123 warnings (115 missing qualifiers, 8 required allocations), 466 reconciliation exceptions, no normalization-induced spending changes. Sarna Len Book IV expressly defaults Riding to Horse and Medic to Generalist; Trained armor types and Nightvision spectra are optional. Implement those four bounded corrections; do not assign arbitrary specialist training or spectrum Types. Preserve the existing Familiar armor scope convention and separately scoped legacy armor grant identities. Expert, Lore, Title, Pidgin and other genuine missing choices remain open. Design is deferred because its category language differs between manuscripts. Re-run the library audit and review absolute budget and effective level changes against the preceding revision; current audit spending delta alone does not establish cross-version parity.

## Thread handoff — 2026-12-14

PR #83 [CI](https://github.com/robert-kurcina/dxd-chargen/actions/runs/49249417779): 22 characters, 65 red terms, 83 source warnings (75 missing qualifiers, 8 required allocations), 466 reconciliation exceptions; no normalization-induced spending changes. PR #84 [CI](https://github.com/robert-kurcina/dxd-chargen/actions/runs/49250919819) passed, qualifying read-only historical recovery against 21 source-character.json records. Camilla has no such record. 37 candidate scopes across 12 characters; projected 48 red terms, not yet applied. Unique same-name/same-level matching preserves authored grants, levels and explicit choices. This result is provisional: some candidates are legacy category names or intentionally deferred placeholders.

Author decisions: standardize Chainmail and Chain Mail to Mail (terminology only); Any and qualified forms such as Any Region in generation are intentionally left open for later Forge assignment when desired. Do not turn an explicit deferred choice into a required warning, dark-red entry, inferred contextual assignment, or specialization-specific benefit. Distinguish explicit Any from an absent value and preserve existing explicit choices. These decisions supersede prior inference of contextual defaults from explicit Any; implementation and regression tests remain outstanding. Do not claim that the current behavior implements them.

Resume with normalization and deferred-selection semantics, then requalify and apply only verified historical recoveries; map Expert categories against current canon, disambiguate duplicates, and recover Interdisciplinary Electives only where supported. Keep genuinely missing mandatory scopes open for GM review. No blanket migration of all 37 candidates. Review cross-version absolute levels and expenditure (the existing normalization delta alone does not prove cross-version parity). Defer Design ambiguity, broader reconciliation, and original Camilla CRS review as separate tasks. No character data changed in this documentation handoff.
