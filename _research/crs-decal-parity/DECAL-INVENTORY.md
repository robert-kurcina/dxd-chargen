# Existing CRS decal machinery

## P4–P5 implementation

[Properties](../../src/lib/rules/properties.ts) now returns signed contributions alongside the existing results. The renderer does no character arithmetic. Each contribution names its property, source, unit, family and duration. Calculated amounts describe inputs before rounding or limits. A recorded score may already include its modifiers. Its stored number remains intact. A conditional contribution carries an explicit condition and does not increment the normal score.

- Front placements use the Performance margin and the space beside Favor Dice and Manapool. The ZED feature annotation reads **Test DM**. Only an exact catalog feature or its matching legacy name and signed value qualifies. No unrestricted note parsing.
- Reverse placements use the clear area above Movement, Carrying, Throwing and Jumping. Sprint, assisted Leap and Shoulder-only Brawn are labeled. Distinct contributions stay separate even when they cancel or share a magnitude.
- [Projection](../../src/lib/character-sheet-projection.ts) supplies an exact artwork filename for signed integers 1–5 including the irregular negative five. Unsupported magnitudes, fractional contributions and failed image loads display the signed value as plain text. An A prefix distinguishes Allometric values in that fallback. This is a display choice, not new game notation.
- [Placement](../../public/character-creator/adjustment-stamps.js) uses the existing SVG coordinate system. Each sync replaces only the generated layer. Tooltip and accessible text identify the source. The PDF uses the live image bounds and waits for decoding. The canvas starts white even when the source SVG has transparent areas.
- The alternative React summary includes an adjustment list. Stars and Affinity keep their previous paths. No manual annotations, storage schemas, character records or artwork were modified.

## P1 baseline before implementation

**Reuse the sheet and its export path.** Only the PML stars and Affinity glyph have working automatic placement. There is no active general modifier renderer to reconnect. No replacement engine or manual editor is warranted by this audit.

## Artwork and lookup

[Asset route](../../src/app/api/data-assets/%5Bcategory%5D/%5Bfilename%5D/route.ts) accepts the decals category and checks filenames. Local PNGs are served at `/api/data-assets/decals/<filename>`. All 28 [files](../../data/decals) decoded and matched the response bytes.

| PNG stem after decal- | Count | Use in active sheet |
|---|---:|---|
| plus-1…5 and minus-1…5 | 10 | Ordinary signed artwork available |
| allo-plus-1…5, allo-minus-1…4, allo-minu-5 | 10 | Distinct Allometric artwork available |
| key-plus-1…2, key-minus-1…2, key-zero | 5 | No active mapping established |
| zed-affinity, star | 2 | Front only |
| npc | 1 | No automatic selection found |

The 25 small images are 88–89 pixels per side. Star and Affinity are 1200 square and NPC is 1460 square. Set visual size from sheet geometry. The red negative five is visibly present at [the irregular path](../../data/decals/decal-allo-minu-5.png). No tracked active text references to either spelling or ordinary signed filename stems surfaced. The route resolves actual filenames. External serialized references cannot be excluded. Keep the existing path, and use a compatible lookup if a regular spelling is introduced.

No artwork above five, magnitude parser or documented overflow convention appeared in the active implementation or historical legend. Separate sources are illustrated on p. 23. That does not authorize decomposing one +6 into +5 and +1. Retain the full amount and flag unsupported cases for review before release. Never silently drop or clamp them.

## From draft to displayed value

1. [Intrinsics](../../src/lib/rules/intrinsics.ts) supplies sourced Attribute adjustments and a ZED breakdown. [Properties](../../src/lib/rules/properties.ts) returns physical adjustment lines, totals and selected Trait contributions. Completed legacy imports can bypass recalculation. [Movement](../../src/lib/rules/movement.ts) handles gaits. The [matrix](RULES-MATRIX.md) identifies where the iframe recomputes numbers.
2. [Import](../../src/lib/import-character-creator.ts) reads history and calculated values. Its decal-prefixed portrait lookup is unrelated to modifier stamps. [Draft migration](../../src/lib/character-draft.ts) retains imported capability snapshots separately from purchases. [Browser library](../../src/lib/character-library.ts) migrates drafts and separates account copies. [File API](../../src/app/api/character-files/route.ts) normalizes saves and archives prior JSON under versions. [Account service](../../src/server/auth/character-service.ts) validates drafts and inserts versions separately. No dedicated placed-decal collection or coordinates found in these contracts.
3. [Projection](../../src/lib/character-sheet-projection.ts) prefers recorded rolled Attributes, combines stored aliases and derived values, and emits rich capability terms. [Expanded sheet](../../src/app/expanded-character-sheet.tsx) builds the iframe payload including PML, AffinityAttribute, BrawnLevel and AllometricCarryAdjustment. It lacks a per-property contribution list. Workspace Sheet and account preview use this component. [CharacterSheet](../../src/app/character-sheet.tsx) is a separate summary with no stamp surface or active JSX caller found.
4. [Embedded app](../../public/character-creator/app.js) receives dxd-character-sheet, creates a session, calls calculateState and syncs controls on both pages. Source overrides cover selected front values. [Legacy calculator](../../public/character-creator/character-sheet.js) accepts a decal array but only counts stars if PML is absent. [Script counterpart](../../scripts/character-sheet.ts) defines Decal with name alone. Neither provides placement.

## Placement and removal

- [Markup](../../public/character-creator/index.html) provides front/back sections, SVG art, fields and a single Affinity image. [Styles](../../public/character-creator/sheet-values.css) position groups relative to each page. Front Performance and Miscellaneous use rows. Back physical abilities use the universal chart grid. These are reusable anchors, with no reserved adjustment slots.
- syncDerived replaces the whole PML image list. Its flex row starts at 5.9% left and 24.95% top, with extra spacing at stars five and nine. Affinity moves one image to 5.7 + 8.5 × zero-based Attribute column + 3.975 percent left, 33.6% top, centered at 3.2% width. Unknown targets hide it. Neither supports multiple signed sources per property.
- No active drag, stamp picker, manual removal, collision handling or manual stamp save/reload found. The legacy serializer whitelists textbox fields. Embedded Save directs users to Forge. Downloading session JSON does not create a placement model. Preserve unknown historical metadata during future migrations.
- Historical pp. 8–11 distinguish ordinary and size symbols, Affinity and temporary marks. Margiela p. 18 uses the left margin beside values. Giovanna p. 22 uses space near labels and above ZED. Page 23 places two separate symbols diagonally beside Jumping. Verify available whitespace at actual scale before assigning coordinates.

## PDF boundary

Both paths use renderPdfPageImages and renderSheetPage at 1200 × 1575. Sheet artwork, portrait and stars are painted separately. drawSheetFields removes images from its cloned field layer before serializing HTML into SVG. Adding an image inside the fields alone would omit it from the PDF. [Affinity export](../../public/character-creator/affinity-export.js) intercepts canvas serialization for the first matching page and draws one visible, loaded glyph using scaled bounding boxes. Its counter resets on export requests and clicks. It is specific to the front page.

Individual export uses createPdf. [Administrator selection](../../src/app/character-library-panel.tsx) sends each projected payload, waits for load and export messages, appends page pairs in name order and uses [createImagePdf](../../src/lib/browser-pdf.ts). Neither PDF writer interprets rules. Reuse the page-relative image drawing step on both sides, await image readiness and test stale-state removal across consecutive characters. Keep each existing stamp under one drawing path.
