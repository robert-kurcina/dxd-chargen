# CRS qualification record

## P4–P5 review on 937b682

The eight-suite command below passed 49 tests. TypeScript and data validation passed with the existing Expert X > Any compatibility warning. [Fixture tests](../../scripts/crs-parity.test.mjs) cover exact artwork for both signs and families, fallback values, Youth, species changes, separate Jumping contributions, learned versus genetic Leap, removal and recorded scores.

For [browser checks](../../scripts/crs-stamps.browser.mjs), use a local development server. Set CRS_BASE_URL to its origin and optionally PLAYWRIGHT_CHANNEL to chrome, then run `node scripts/crs-stamps.browser.mjs`. The test uses in-memory data. Chrome checked both faces at 480 and 1200 pixel viewport widths with zoom changes, repeated sync, field collisions, conditional labels, star and Affinity counts, simulated failed image requests, +7 fallback, two-page downloads and stale stamp removal.

The administrator UI generated 44 pages from 22 characters. Compared the stamped regions from every page and inspected the two fixture pairs at larger scale. A position check sampled the expected red or green in the downloaded PDF at all 71 corresponding browser locations. It checks position and sign color, not digit recognition. Two automated full-library downloads timed out during the review. The issue did not reproduce on subsequent exports after waiting for the embedded fields to be ready. Root cause remains unconfirmed.

- Margiela pp. 25–26 retains Bodypoints 10 and Resilience 8. The front shows Youth −2 and +2. The separate Vanyrai +1 remains visible.
- Giovanna pp. 9–10 retains ZED 12 with −3 labeled Test DM, stored Manapool 8, and distinct Allometric +2 on Carrying and Jumping. The unverified historical Leap bonus remains absent. An in-memory genetic Leap fixture shows the independent ordinary +1 alongside Allometric +2. Learned Leap level 3 adds a separate assisted marker without changing the basic result.

P7 still requires an author disposition for conflicts. These checks do not resolve the historical interpretation of missing grants. The full release qualification remains open.

## P2–P3 review on 98261d5

The [matrix](RULES-MATRIX.md) pins the newer manuscripts. This review used the test TypeScript loader, Node 22.20 and Chrome 158.0.8127.108 on Windows.

- TypeScript and data validation passed. The existing Expert X > Any compatibility warning remains.
- 47 tests passed across eight suites. A first direct call to the ZED suite omitted its required loader. The package test and combined run with the loader passed.
- Replayed current file migration, optional source repair and storage normalization for all 22 drafts in memory. Exported each through exportCharacter, serialized to JSON, restored with importCharacter and normalized again. Imported reference lists and projected Skill and Trait terms survived this round trip. All recorded Manapool values matched after projection. This establishes stability after repair, not complete equivalence to earlier records.
- Chrome listed 22 records in development. A simulated disabled-storage 503 displayed local server guidance. A live production request returned 503 as designed. The development list and administrator page both returned 200.
- Selected all 22 characters via the administrator UI. The downloaded PDF had 44 pages, one image per page. All 22 iframe loads had nonempty Traits and matching MOV and Run. Visually inspected the lower front and reverse of both fixtures and rechecked Jumping after correcting column order. Giovanna showed Up/Broad/Down −6/−3/3 and Margiela −14/−9/−2. Manapool was 8 and 6 respectively. Full page-by-page review after stamping remains P8.
- No character file edits, artwork changes, PDF commits or production storage changes. This pass does not qualify decal placement.

Reproduce the focused test run from the project root.

```sh
node --import ./scripts/test-typescript-loader.mjs --test scripts/crs-parity.test.mjs scripts/movement-gaits.test.mjs scripts/zed-qualification.test.mjs scripts/zero-rated-skills.test.mjs scripts/physiological-limits.test.mjs scripts/familiar-skills.test.mjs scripts/creation-skillpoint-accounting.test.mjs scripts/latent-virtuosity-value.test.mjs
```

## P0–P1 baseline

## Inputs

Application source 9f4570449ed620210ed4742e3329641cf5b40972. Review base b0111cb0f44fb626c6f6a4e92327d421c03221dd adds only the planning documents. Applied local AGENTS.md, TOMBSTONE.md, the [research conventions](../README.md) and [administrator separation](../../META/guidance/ADMIN_SEPARATION.md). Excluded retired directories and aliases. Consulted vault-sarnalen AGENTS.md and book-rewrite/00_Meta/00_STYLE_GUIDE.md at 73ce516687e2c0fdc16ebdad4b74bf3dc16c1e4c. The meta-dxd sibling was absent. Retrieved its instructions, [shared guidance](https://github.com/robert-kurcina/meta-dxd/blob/main/guidance/DXD_SARNA_LEN.md) and [coordination policy](https://github.com/robert-kurcina/meta-dxd/blob/main/coordination/REPOSITORIES.md) via GitHub. No shared-rule changes.

| Local evidence | Pages | SHA-256 |
|---|---:|---|
| character-library-admin.pdf | 44 | 2bb9ff1a2b3c983c8c01229bcd1e3cb8113de7d42fff19273413de9643c0da8f |
| sarnalen.characters.pdf | 55 | e5b40493d332d3d7e49041827359c2b9026cda03716660130298b0d964a77a3e |
| sarnalen.rpg.pdf | 617 | f254cdac61b591e77f226a618bbfd31e93ab5738e5b449a28022fcf0a97501e9 |

**Blocked historical comparison.** The requested sarnalen.rpg(1).pdf v0.6 was not located in the user profile, projects or backup search. The similarly named copy identifies itself on p. 1 as 2025-12-19 v0.5.7.2. Do not substitute it for v0.6 or current canon. No reference PDFs or local inspection tools are included in the PR.

## Read-only checks and observed results

1. Enumerated tracked artwork and searched active text, including serialized character files, for signed filename references. Used Sharp to decode the 28 PNGs and compared each with a GET from the development server at localhost:3000. All matched. Inspected the irregular negative five image visually.
2. Used PyMuPDF to inspect historical pp. 8–11, render front name regions for every pair in both libraries and compare selected regions on historical pp. 18, 22–23 and supplied pp. 9 and 25. See [character audit](CHARACTER-AUDIT.md). This was a targeted comparison.
3. With Node 22.20 and tsx/cjs, loaded the default src/data catalog and each current `data/characters/<id-name>/character.json` directly. Ran projectCharacterSheet(draft, data), then buildCharacterSheetPayload(draft, sheet, data). All 22 returned both term lists. Compared stored manapool or Manapool against payload Manapool. Eight differ. This bypasses API normalization and account storage.
4. Used Playwright with Chrome on the embedded character-creator/index.html?embed page. Sent the real payload using dxd-character-sheet, awaited dxd-character-sheet-loaded and requested dxd-character-sheet-export-request. Reused the same document in the order below. Each request returned two page images. Inspected Giovanna’s exported Skills crop and live Traits text.

| Load | Bodypoints | Resilience | Manapool | Down Index | Stars | Page images |
|---|---:|---:|---:|---:|---:|---:|
| Margiela | 10 | 8 | 5 | −2 | 1 | 2 |
| Giovanna | 5 | 7 | 10 | 3 | 3 | 2 |
| Margiela again | 10 | 8 | 5 | −2 | 1 | 2 |

The repeated result checks star replacement and selected values only. The supplied PDF predates this observation. Its exact generating revision is unknown. No PDF writer, complete export, data migration, application build or automated regression suite was exercised in this documentation review.

## P8 gates still open

- Compare fresh Forge and imported fixtures through library, summary, expanded sheet, individual PDF and full administrator PDF. Check import/export, version history and save/reload.
- Cover signed contributions, opposing and stacked sources, minima, conditional Test benefits, Trait removal, demographic edits, repeated generation, Affinity, PML, missing assets and magnitudes above five.
- Inspect both sides of both fixtures at multiple scales and all pages of a regenerated library. Check clipping, target alignment, image readiness, stale marks, legibility and values. Record browser version, revision, input fingerprints and failures.
