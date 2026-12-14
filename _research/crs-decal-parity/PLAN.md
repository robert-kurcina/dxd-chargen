# CRS decal parity execution checklist

This is the task checklist for [the application plan](../../META/guidance/CRS_DECAL_PARITY_PLAN.md). Research does not change canon.

## First review

- [x] P0. Identify the source baseline, governing instructions, PDF versions and availability. See [qualification](QUALIFICATION.md).
- [x] P0. Match the historical and generated names to current files. See [character audit](CHARACTER-AUDIT.md). Camilla is the sole unmatched current entry.
- [x] P1. Trace generation, import, normalization, persistence, projection, browser controls, both PDF paths and stamp lifecycle. See [inventory](DECAL-INVENTORY.md).
- [x] P1.1. Decode and request all 28 PNGs. Check the negative five filename and inspect historical notation. No supported convention above five was established. Keep that question open.
- [x] Record preliminary [mechanical differences](RULES-MATRIX.md) and run read-only fixture checks. No character, artwork, rules or renderer changes.

**Decision.** Reuse the existing asset route, sheet geometry, field synchronization and shared page rendering. The current star and Affinity code has no general placement or annotation contract. Resolve the meaning of each displayed value before choosing a schema.

## Mechanical and import review

- [x] P2 current-source pass. [Rules matrix](RULES-MATRIX.md) identifies the distinct ZED quantities, scaling scope and conditional effects. Corrected physical Index transfer, imported physique precedence, Manapool projection and swapped reverse columns.
- [x] P3 source-to-reload pass. [Character audit](CHARACTER-AUDIT.md) covers 21 source pairs and one draft without a structured source. Corrected specialization conversion, unnumbered rank fallback and generated feature display. See [qualification](QUALIFICATION.md).
- [ ] P2 exceptions. Obtain the exact historical RPG v0.6 copy. Resolve Body adjustment eligibility, age-grant provenance, temporary effects and grouping before enabling uncertain stamps.
- [ ] P3 exceptions. Review 115 flagged terms and conflicting source/recorded entries, particularly Khao, Twinkles and Camilla. No automatic identity corrections.

## Adjustment provenance and stamping

- [x] P4. Project verified contributions from the existing property calculations. Keep source, unit, sign, family, condition, duration and score provenance. Preserve original numbers and independent sources.
- [x] P5. Place existing PNGs on both faces and in both PDF paths. Keep exact text when artwork is missing or cannot represent a contribution. Verified refresh, removal, stacked sources, viewport and zoom changes. See [implementation](DECAL-INVENTORY.md) and [results](QUALIFICATION.md).
- [ ] P4–P5 follow-up. Only enable ambiguous historical effects when supported by evidence. Giovanna’s historical Leap +1 is still unverified. Do not convert an imported reference to a grant for presentation.

## Priority export regression (P9)

- [x] Trace export history and verify current rasterization. See [PDF regression diagnosis](PDF-REGRESSION.md): commit 13c6306 introduced isolated foreignObject field rendering and SVG Web backdrop; full-page rasterization predates it.
- [ ] Reproduce typography/spacing mismatch against candidate parent b9ab7128; last acceptable visual revision remains unverified.
- [ ] Execute bounded Playwright vector PDF proof of concept and evaluate production delivery, preserving direct individual and batch downloads. See [diagnosis and decision gate](PDF-REGRESSION.md).
- [ ] Restore SVG vector backdrops, shared typography/geometry, and existing decal/portrait fidelity without duplicate renderer rules.
- [ ] Verify PDF object structure, page geometry, selectable text where feasible, visual match, font readiness/fallback and individual/batch export; record evidence and platform gaps.
- [ ] Regenerate and visually inspect the full library after correction.

Optional local prototype harness added: `scripts/crs-vector-pdf.browser.mjs`. Run against a trusted local development server with `CRS_BASE_URL=http://localhost:3000 node scripts/crs-vector-pdf.browser.mjs` (Node 24, installed Playwright Chromium, Poppler tools). Artifacts default to `.cache/crs-vector-pdf`. This is test-only; execution, manual visual inspection and explicit PDF vector-path inspection remain pending. The two-character concatenation is not production batch integration.

P9 gates final P6/P8 visual qualification and further PDF-specific stamp work. See the application plan for full acceptance criteria. Existing P4/P5 work is not reverted.

## P9.1 — CI-first qualification (next executable task)

- [x] Record Windows setup blocker: Node 24.24.0, better-sqlite3 13.0.3 invokes node-gyp rebuild, VS2019 missing VC++ toolset. Native compilation cause remains open.
- [x] Add opt-in GitHub Actions workflow `.github/workflows/crs-vector-pdf-qualification.yml` to execute the existing prototype on an isolated Ubuntu 24.04 runner and loopback server, using Node 24.24.0 (candidate runtime, not yet qualified). Upload available reports/PDFs/screenshots/logs even on failure. Dispatch after merge; no runtime pass claimed.
- [ ] Run workflow, resolve harness failures and inspect real artifacts. Initial runs [49234971081](https://github.com/robert-kurcina/dxd-chargen/actions/runs/49234971081) and [49235004534](https://github.com/robert-kurcina/dxd-chargen/actions/runs/49235004534) both installed dependencies/tools and reached Margiela geometry assertion; differences include zero-origin rectangles offset by 1008px and floating-point noise (~0.000008px). Artifacts uploaded; no candidate PDF generated before assertion. Revised harness records visibility, compares numeric geometry within 0.02 CSS px, saves differences and candidate PDFs before reporting failures, and attempts all fixtures. Re-run required; any actual visible displacement remains a failure. No author-side toolchain installation required.
- [ ] Determine production vector export integration after evidence; retain platform-specific font qualification gaps.

## P9.2 — Typography and sharpness qualification

- [x] CI run [49235650486](https://github.com/robert-kurcina/dxd-chargen/actions/runs/49235650486) passed all three fixture geometry/structural checks and four-page concatenation. Candidate PDF contains vector paths and selectable text, not a full-page image. Production integration remains open.
- [x] Author confirmed visible sharpness improvement in 600 DPI comparisons. Previous 96 DPI comparison was insufficient.
- [x] Audit historical manual PDF: pages 12–53 are single raster images without embedded text/font resources; original face names cannot be recovered reliably from that PDF. Active repo tree contains no AI/TTF/OTF/WOFF font assets. Current CSS uses Comic Sans MS, Chalkboard SE, Comic Neue; primary Attributes use Arial Bold. SVGs reference Brunine, Calibri, Book Antiqua, Myriad Pro, InvisibleKiller and Goudy Old Style. Candidate PDF embeds Liberation Serif/Sans substitutes.
- [ ] Obtain original Illustrator CRS source or author-confirmed font inventory. For static artwork, evaluate author-side outlining from correctly resolved original fonts (preserve editable source); no blind substitution or redistribution of proprietary fonts. Dynamic values must remain selectable, using an explicitly approved, licensed face with regular/bold coverage.
- [ ] Run updated harness: browser device scale factor 4; 300 DPI candidate pages and 600 DPI legacy/candidate renders; CDP actual platform-font reports for rendered fields and existing PDF font inventory. CSS font-family alone is not sufficient. CDP may omit native form-control glyph runs; PDF font evidence and visual review remain required.
- [ ] Compare real glyph appearance, wrapping, clipping and spacing against approved reference; qualify Windows/macOS/Linux fonts before production integration. Do not mark typography complete on Linux fallback parity.

Author decision: use Comic Neue for dynamic handwritten CRS values. Vendored unmodified Regular and Bold TTFs from google/fonts (ofl/comicneue; source blobs 88e9417f0e247c141adbcaa2464107d8d5b55aa1 and 378eb2004a5bdb5ff06e97fc709ec4f1fc205d80), with original SIL OFL 1.1 notice. No external font service or OS font installation. Primary Attribute Arial Bold and static SVG artwork remain unchanged. Existing raster export inlines the same font bytes into its detached SVG image; this is transitional, not a vector export. CI requires both loaded faces and embedded Comic Neue Regular/Bold in vector candidates; visual parity, glyph coverage and clipping remain to be reviewed. The supplied crs.ai is separate static artwork evidence.

- [x] Record successful higher-resolution run [49237734922](https://github.com/robert-kurcina/dxd-chargen/actions/runs/49237734922): all three geometry/structural checks passed; 60 artifacts collected before font selection.
- [x] Author selected Comic Neue; bundle font assets and update shared Web Sheet CSS and transitional raster font loading.
- [ ] Execute Comic Neue qualification, inspect 300/600 DPI renders and embedded font report, verify wrapping and clipping. Do not assume legacy SVG image decoding proves font use.
- [ ] Qualify static artwork from crs.ai independently; no static font substitutions authorized.

## P10 — Ordinary application setup (parallel recovery)

- [ ] Audit locked native dependency install behavior and supported Node ABI/platform matrix; establish why Windows builds from source. Existing `scripts/run-local.mjs` already bypasses install scripts on Windows and rebuilds esbuild only when Next is absent. Investigate this existing workaround rather than introducing a second launcher; verify SQLite native binding before calling it a complete recovery. Do not ask author to run it as an unqualified fix.
- [ ] Qualify minimal installation/startup on Windows x64 and macOS arm64, including native SQLite load and non-destructive smoke test.
- [ ] Pin tested runtime and document/reuse minimal setup/start scripts with actionable diagnostics; separate research tools from normal use.
- [ ] Assess later packaging options only if needed; no unapproved database replacement.

Stop requesting further local installations from the author for P9. See the 2026-12-14 decision below and the application plan for current gates.

## Remaining reviews

- [ ] P6. Lock Margiela and Giovanna as regression fixtures plus a newly created character. Test changed demographics, genetic and acquired effects, conditional benefits, removal and repeated projection.
- [ ] P7. Extend every audit row with historical, stored, generated and expected values, capability differences, source citations, classification and disposition. Review identity changes before versioned corrections. Preserve history and administrator editing.
- [ ] P8. Run the [qualification gates](QUALIFICATION.md), regenerate the full library, inspect every page and record actual outcomes.

For each review report inspected evidence, verified defects, changes, tests, blockers, unresolved rules and next phase. Never promote a historical example into a rule on its own.

## P9 closure of current thread — 2026-12-14

Author chose the non-vector approach and approved the improved result of [PR #85](https://github.com/robert-kurcina/dxd-chargen/pull/85): looks much better; dark red retained. Production target is now 4800 × 6300 px per 576 × 756 pt page (600 DPI), JPEG quality 1, sequential canvas release, Comic Neue Bold for dynamic values, pure black normal text and #990000 unresolved entries. The individual and Admin batch paths share the same nominal resolution. No added runtime dependencies. Earlier vector-only and selectable-text requirements are superseded for production; retain research evidence but do not reopen vector integration without author direction.

- [x] Author accepted improved raster appearance and retained warning color.
- [ ] Independent embedded-image DPI and dense-sheet wrapping/clipping checks; actual Windows batch performance remains unmeasured. Automated raster qualification workflow was not created successfully (connector error). This is not a prerequisite to closing the current thread.
- [ ] Continue historical qualifier work per META/guidance/ORDINARY_SPECIALIZATIONS_SYNC.md in a separate thread; Mail terminology and intentionally deferred Any semantics are author-approved but not yet implemented.

P10 portability work remains separate. Do not infer Windows/macOS/Linux qualification from Linux vector research or qualitative author feedback.
