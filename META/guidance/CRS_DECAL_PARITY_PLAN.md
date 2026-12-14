# CRS Decal and Character Library Parity Plan

This document defines application scope and acceptance gates. [PLAN.md](../../_research/crs-decal-parity/PLAN.md) is the authoritative execution checklist for this investigation. Implementation remains with dxd-chargen.

## Objective and authority

Restore automatic decal stamping using existing artwork, verify mechanical adjustments, and reconcile missing character information. No character-specific renderer logic, CRS redesign, parallel rules engine, or unrelated refactoring. Preserve stored character identity, version history, explicit overrides and unresolved historical entries. Do not change canon to accommodate code.

Read AGENTS.md, TOMBSTONE.md, applicable shared guidance in meta-dxd, coordination/REPOSITORIES.md, and applicable 00_Meta/styleguide before rule decisions. Current meta-dxd/core and vault-sarnalen/book-rewrite govern mechanics. Historical PDFs establish presentation intent and character history, not current rules.

Author-supplied references (make available locally before visual reconciliation):
- character-library-admin.pdf: generated baseline, 44 pages / 22 characters.
- sarnalen.characters.pdf: historical manual sheets; pp. 8–11 describe decal syntax; pp. 12–53 contain 21 character pairs (verify identities).
- sarnalen.rpg(1).pdf: published rules snapshot, 2026-11-29 v0.6.

PDFs are not included in this PR. If unavailable, record blocker and continue code audit; do not claim historical or visual qualification.

See the [evidence index](../../_research/crs-decal-parity/README.md). Research does not independently establish canon.

## P0 — Baseline and inventory

Record exact source revisions, library inventory, current exports and character identifiers. Compare matching records, distinguishing missing stamps, arithmetic defects, missing capabilities and intentional canon changes. Verify counts rather than assuming them. Create research evidence files only as needed.

## P1 — Trace existing decal implementation

Inspect active paths, including:
- src/lib/rules/{properties,intrinsics,movement}.ts
- src/lib/{character-sheet-projection,character-draft,character-library,import-character-creator,browser-pdf}.ts
- src/app/{character-sheet,expanded-character-sheet}.tsx
- public/character-creator/{app,character-sheet,affinity-export}.js
- data/decals and relevant asset routes, export and admin call sites.

Trace generation/import → storage → calculations → projection → placement → browser/PDF. Inventory existing automatic/manual placement, serialization, coordinates, stacking, removal and persistence. Reuse functioning machinery. Check all references to decal-allo-minu-5.png before correcting filename; preserve compatibility. Define explicit handling for magnitudes beyond available art; never silently clamp.

## P2 — Mechanical audit

Build evidence matrix: canonical source/revision, target, amount, unit (Index/property/DM/Test), applicability, decal family, current implementation and discrepancy. Examine Species, Lineage, Sex, Age Group, Allometric Scaling, intrinsic/acquired Traits, Disabilities, Notable Features, progression and supported magical effects. Cover Attributes including ZED, Performance, Miscellaneous, Combat and Movement/Carrying/Throwing/Jumping where applicable. Verify rounding, minima, conditional effects and imported adjusted values. Compare legacy JS and TypeScript paths; do not infer decal semantics solely from arithmetic differences.

## P3 — Capability import audit

Trace missing Skills, Traits, Talents, Virtuosities, Disabilities, ratings, specializations and intrinsic grants through import, normalization, persistence, projection and rendering. Determine whether never imported, discarded, miscategorized, unresolved or merely hidden. Preserve original text and unresolved mappings; do not invent ratings or mappings. Prioritize Giovanna, then audit all library records.

## P4 — Adjustment provenance

Extend existing calculations only as necessary to expose signed adjustment contributions, target and units, source, decal family, conditions, permanence, and whether included in displayed value. Prefer derived data over redundant persistence. Distinguish intrinsic/acquired, conditional, temporary, override and annotation. A decal is not a second application of an adjustment. Historical stamps may describe potential rather than already-applied effects; establish semantics per rule. Keep renderer free of independent rules arithmetic. Exact schema awaits P1–P3 findings.

## P5 — Automatic stamping

Use existing PNGs and placement machinery. Preserve ordinary versus Allometric families and distinct sources (e.g. Jumping Allometric +2 and Leap +1, not ordinary +3). Determine aggregation policy from historical syntax and canon. Render applicable front/reverse fields deterministically, without clipping/overlap or duplicated Affinity/Level stamps. Remove stale generated decals after changes. Preserve existing manual annotations and exceptions; do not add a new editor unless required and approved. Keep annotation changes separate from mechanical edits.

## P6 — Initial regression fixtures

Margiela: Alef/Vanyrai, Male, Youth. Author expects ordinary Bodypoints -2 and Resilience +2. Both generated and historical sheets show Bodypoints 10 and Resilience 8: do not apply the modifiers again to those recorded values. Verify sources and rendering.

Giovanna Manroad: Klenari/Farleen, Female, Early Teen. Recover missing Traits. Author expects:
- ZED -3 from Beyond Zucked; suspects -4 total because Klenari Female. Verify contributions separately and decide correct decal grouping; do not assume -4.
- Bodypoints -2 from demographics.
- Resilience +1, Resistance -1, Manapool -1 (author attributes these to Allometric Scaling; verify canonical source).
- Carrying Allometric +2; Jumping Allometric +2 and ordinary Leap +1.
Check whether effects are already in saved/displayed values and whether Leap is permanent or conditional.

## P7 — Reconcile complete library

Record each character's identifier, affected field, historical/stored/generated/expected value, source, expected stamps, missing capabilities, proposed correction and resolution. Classify RENDERING, PROJECTION, CALCULATION, IMPORT, STORAGE, CANON-CHANGE, LEGACY-OVERRIDE, UNRESOLVED. Use existing migration/versioning mechanisms. Ambiguous mappings or substantial identity changes require author review. Independently qualify characters without historical sheets (e.g. Camilla). Do not hardcode fixes by name.

## P8 — Qualification

Test Forge, library, standard/expanded CRS, individual PDF, administrator library PDF, import/export, save/reload. Automated coverage: Youth, Species/Lineage/Sex, Allometric Scaling, negative and stacked adjustments, genetic/acquired Leap, conditional effects, removal and demographic changes, opposing adjustments, imported adjusted values, repeated regeneration, round trips, missing assets, out-of-range magnitudes, existing Affinity/Level stamps. Test fresh and imported characters. Inspect rendered front/reverse of both initial fixtures and all pages of regenerated administrator library PDF. Unit tests alone are not visual qualification.

## P9 — Restore vector PDF and Web Sheet presentation parity (priority)

Author reports Forge PDF font and spacing regressions and loss of vector backdrop. Current main confirms that index.html uses crs-front.svg and crs-back.svg, but public/character-creator/app.js renderSheetPage draws the backdrop and fields onto a 1200 × 1575 Canvas; renderPdfPageImages converts each page to JPEG, and createPdf embeds it. src/lib/browser-pdf.ts also embeds full-page JPEGs for batch export. This confirms rasterization, not a verified historical regression commit or exact typography cause.

Treat P9 as a prerequisite for final P6/P8 visual qualification and further PDF-specific decal changes. Existing P4/P5 mechanical provenance and stamps remain valid; do not undo or duplicate them.

1. Audit Git history for the last acceptable export, identify the regression(s), and capture a reproducible Web Sheet and PDF baseline with matching character, viewport-independent sheet geometry and loaded fonts. Inspect drawSheetFields, export-specific CSS, font fallback, font loading, rich text, spacing and responsive/container-relative dimensions.
2. Investigate browser-native vector PDF generation from the actual shared Web Sheet DOM/CSS first. Compare with the previous implementation or a vector-capable renderer if necessary. Choose the smallest approach that preserves both automatic individual download and administrator multi-character batch download, current deployment constraints and authorization. A print-dialog-only solution is not equivalent; do not introduce a mandatory remote rendering service or new runtime dependency without documenting trade-offs and obtaining approval where required.
3. Preserve front/back SVG backdrop paths as PDF vector content; embedding the SVG in an intermediate Canvas, raising DPI, or using a full-page screenshot is not acceptable. Preserve text as searchable/selectable text where feasible; document any unavoidable exceptions. Keep portraits and existing decal PNGs raster at appropriate resolution. Inspect actual SVG assets for embedded raster content and do not claim that such content becomes vector.
4. Use shared presentation rules for font family, resolved font face, weight, size, line height, letter spacing, alignment, wrapping, field positions, rich notes and equipment rows. Wait for font and image readiness; ensure consistent fallback behavior on supported macOS, Windows and Linux browser environments. Use authorized bundled fonts only if needed; do not distribute proprietary fonts without permission. Preserve the existing 576 × 756 pt page geometry unless evidence establishes a different intended size.
5. Preserve exact front/back order, character data, portrait cropping, decals (including stacked ordinary/Allometric adjustments), Level stars, Zed Affinity, clipping and hidden-page state. Qualify single Forge exports and administrator library batch exports; inspect other export call sites for the same regression.
6. Test with Margiela, Giovanna and a long/rich text fixture; compare rendered PDF to the Web Sheet at equivalent dimensions, verify fonts/spacing/wrapping and field coordinates, and inspect PDF object structure to prove vector backdrop and absence of a full-page JPEG. Check page count/order/dimensions, selectable text, missing assets, font fallback and batch export. Regenerate the complete library and visually inspect every page. Record actual test results and any platform qualification not performed.

Do not claim completion from an SVG filename, a successful download, or unit tests alone. Report the regression commit if established, chosen implementation and trade-offs, actual visual and structural evidence, and remaining blockers.

## P9 decision supersession — 2026-12-14

The author explicitly chose non-vector production PDF export for Windows portability, superseding P9's vector-only production requirement above. Preserve the earlier vector experiment as research, not an active prerequisite. Do not introduce a mandatory renderer service, Poppler, Playwright browser installation, compiler, or other new runtime dependency for exporting a CRS.

[PR #85](https://github.com/robert-kurcina/dxd-chargen/pull/85) implements the production raster standard: 4800 × 6300 pixels at 8 × 10.5 inches (576 × 756 pt), nominal 600 DPI; maximum-quality JPEG encoding; sequential canvas rendering and release; fixed layout coordinates; bundled Comic Neue Bold (700) with primary character values in pure black (#000000), dark-red unresolved entries (#990000), and darker supplementary text. Both individual and Admin batch PDF dimensions were updated. Preserve the static art and existing primary Attribute typeface. No new runtime dependencies.

**Author acceptance:** on 2026-12-14 the author reported that the resulting sheet looks much better and dark red is retained. This establishes qualitative improvement and preservation of warning color, not measured DPI, exhaustive visual parity, or a Windows batch performance benchmark. Automated raster qualification creation encountered a connector error and was not completed. Independent embedded-image dimension/PPI checks, dense-sheet wrapping/clipping review, and full-library batch performance remain open if revisited. Do not require another author-side toolchain installation. Production vector work is deferred until explicitly reopened.

## P9.1 — CI-first qualification and local setup recovery (priority)

Author direction: stop requiring the author to assemble a local PDF qualification toolchain. Normal application operation and research qualification are distinct. Move the P9 experiment into GitHub Actions; local execution remains optional.

Verified Windows 11 evidence: after switching to main and upgrading Node 22 to 26 and then explicitly to 24.24.0, npm ci fails at better-sqlite3 13.0.3 (node-gyp rebuild; Visual Studio 2019 Build Tools found but no VC++ toolset). Initial EPERM on Next SWC left node_modules incomplete; subsequent missing Next/Playwright errors are consequences of failed installation. Node 24 alone did not resolve native compilation. The reason for source compilation is not yet established; inspect the locked package's install script, published artifacts, ABI/platform compatibility and download logs before assuming a missing prebuilt binary. Do not require another author-side installation attempt to advance P9.

### CI qualification

- Add an opt-in workflow (workflow_dispatch; optionally scoped PR checks after qualification is stable), using a pinned supported runner and exact tested Node release, npm ci, repository-pinned Playwright Chromium and Poppler. Reuse existing harness and local server startup/health checks; bind loopback, use isolated disposable data, avoid production credentials and external rendering services. Set timeouts and clean up processes.
- Run current prototype; capture legacy and candidate PDFs, Web Sheet screenshots, rendered pages, geometry/font/image/text reports, logs, exact commit/runtime/font inventory. Upload artifacts even on failure where available, subject to repository access and appropriate retention. Do not upload secrets or personal account data; use synthetic or authorized repository fixtures only.
- Establish candidate parent baseline where feasible without altering main. Verify vector path preservation explicitly; absence of a full-page image is necessary but not sufficient. Retain visual inspection and individual/batch download gates. Linux CI evidence does not establish Windows/macOS font equivalence.
- Author reviews generated sheets and reports rather than installing compilers, browsers or Poppler. Record actual workflow run URL, outcome and artifacts; never mark a gate complete merely because the workflow exists. Fix harness failures in focused PRs.

## P10 — Ordinary application installation and runtime portability (separate workstream)

Recover the author's normal Windows use independently of P9. Do not require Playwright browser downloads, Poppler, Python or C++ build tools for routine operation where a qualified binary installation can avoid them.

1. Audit package.json, lockfile, current local startup scripts, deployment and CI instructions, Node ABI and native dependency install behavior. Determine exact supported Node versions and why better-sqlite3 invokes compilation. Compare Windows x64 and macOS arm64 clean installations (Linux where applicable). Distinguish dependency installation from starting the server. Record findings before changing dependencies.
2. Pin a tested Node release and document version checks, lockfile-based installation and a minimal cross-platform setup/start command. Reuse existing local scripts; do not invent a competing launcher. Provide actionable diagnostics for locked files, stale PATH, failed native installation and incomplete node_modules. Never automatically uninstall system Node, kill unrelated processes, delete character data or modify lockfiles.
3. Qualify clean installs and startup in CI across Windows and macOS; check actual native SQLite load and a non-destructive database smoke test, not just successful npm install. Investigate compatible prebuilt distribution or other supported packaging if current locked dependency always compiles; preserve authentication, storage, migration and backup semantics. No database engine or architecture replacement without evidence and author approval.
4. Keep qualification utilities optional and separately documented. Evaluate packaging/distribution that permits ordinary use without a developer toolchain as a later decision, not a prerequisite to fixing current PDF output.

P9 CI work can proceed in parallel with P10 diagnosis. Do not broaden either into unrelated application refactoring. The author should not be asked to configure more development tools unless an unavoidable requirement is established and a minimal recovery path is documented.

## Acceptance gates

- [x] Existing code and artwork inventory complete. See the [reuse decision](../../_research/crs-decal-parity/DECAL-INVENTORY.md).
- [ ] Mechanical rules matrix verified against current canon.
- [ ] Missing capabilities recovered or explicitly unresolved.
- [ ] Provenance and stamping correct, including distinct sources.
- [ ] Margiela and Giovanna fixtures pass without duplicate arithmetic.
- [ ] Giovanna ZED question resolved with cited canon.
- [ ] Complete character library reconciliation recorded.
- [ ] Manual exceptions and historical identity preserved.
- [ ] Browser and PDF visual parity qualified.
- [x] P9: Author accepted the improved non-vector CRS appearance and retained dark-red warnings (PR #85).
- [ ] P9: Independently verify embedded 600 DPI images, dense-sheet clipping, and individual/batch export reliability if reopened; vector requirement superseded.
- [ ] P9.1: CI qualification produces reviewable artifacts and actual results without requiring the author to install research tools.
- [ ] P10: ordinary Windows/macOS installation and startup are qualified with a documented supported runtime and minimal setup; native compilation requirements are explicitly resolved or documented.
- [ ] Automated regression tests pass; actual results recorded.
- [ ] No unrelated changes or competing canon.

## Execution and PR boundaries

Current execution status is in the linked checklist. P9 production raster architecture is settled; vector development is deferred. Resume remaining mechanical/import work independently; revisit raster verification only as needed. Continue focused mechanical/import corrections and character reconciliation independently where safe. Do not begin broad character migrations or a replacement decal subsystem. Combine or split only when evidence supports a simpler implementation. Record inspected sources, changes, actual test results, blockers, open decisions and next phase in each PR. Stop at unresolved rule decisions rather than guessing.
