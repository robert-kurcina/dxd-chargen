# P9 — PDF export diagnosis

## Verified source evidence

Commit [13c6306](https://github.com/robert-kurcina/dxd-chargen/commit/13c630656d48c475830a7538434614e490fbf5b3), 2026-12-13, replaced the previous Canvas text painter (which read computed styles and scaled field rectangles) with drawSheetFields: a detached page clone, stylesheet serialization, SVG foreignObject and image decode. It also switched the Web Sheet backdrop from PNG to SVG. Its parent b9ab7128 is the candidate comparison baseline, not a verified acceptable output. Both revisions still rasterize the complete page; reverting the commit cannot meet the vector requirement.

Current app.js renderSheetPage draws sheet-art, portrait, stars, fields and adjustment stamps into 1200 × 1575 Canvas, renderPdfPageImages returns JPEG, createPdf embeds those images at 576 × 756 pt. character-library-panel.tsx uses an offscreen batch iframe and createImagePdf in src/lib/browser-pdf.ts. Both must be addressed. Current SVG files contain no literal image elements in the inspected sources; verify other external resources at runtime.

Likely typography cause: isolated clone does not retain all ancestor context, inherited styles, live viewport/layout or resolved fonts. CSS uses container-relative sizing and Comic Sans MS / Chalkboard SE / Comic Neue fallback. SVG artwork itself references Brunine, Calibri, Book Antiqua, Myriad Pro, InvisibleKiller and Goudy Old Style families. Font availability and licenses need checking; do not distribute proprietary font files. Exact layout differences remain unmeasured.

## Candidate architectures

| Approach | Strength | Limitation |
|---|---|---|
| Browser print of shared DOM | Minimal duplicated presentation; likely vector paths and text | Print dialog cannot guarantee automatic download or batch export |
| Headless Chromium PDF from shared DOM | Browser layout, vector-capable output, direct single/batch PDF bytes | Requires runtime browser, secure rendering boundary, deployment support and font parity |
| Client-side SVG/PDF composition | Local direct download, no server browser | Must prove CSS/text wrapping and font parity; SVG foreignObject may not convert to vector text |
| Restore prior Canvas painter | Useful comparison baseline | Full-page rasterization and duplicated layout; rejected as final solution |

Recommend a bounded native browser PDF proof of concept first, using existing Playwright development dependency and shared sheet DOM, not a new production service. package.json currently lists Playwright under devDependencies, with a Chromium shell installation script; production runtime availability is not established. Do not assume native browser print preserves vectors until inspecting generated PDF. No production architecture is approved by this research.

## Next executable slice for Codex

1. Use current repository browser harness and read AGENTS.md, relevant Next.js local docs and deployment configuration. Reproduce on current main and parent b9ab7128 in separate worktrees, using identical payloads and fonts. Capture Web Sheet and downloaded front/back PDF at fixed equivalent geometry. Record concrete typography/spacing differences and whether parent improves them.
2. Prototype a test-only print preparation path on existing rendered DOM: expose both pages, use fixed 8 × 10.5 inch page size with zero margins, retain SVG and stamps, wait for fonts and images, stabilize equipment row layout, remove UI chrome without changing sheet layout. Do not use clone-to-foreignObject or Canvas. Restore state on failure. Existing print CSS is a starting point, not proof.
3. Use Playwright page.pdf with print backgrounds and CSS page sizing; inspect PDF drawing operators/XObjects, text extraction and font resources; render pages for visual comparison. Include Margiela, Giovanna, rich/long notes and stacked decals. Compare both sides. Record actual results.
4. Prove batch output with two characters in deterministic order, then assess full 22-character workload. Preserve existing download UX; if test-only Chromium succeeds, propose production integration options with deployment costs, security and font constraints. Do not accept arbitrary HTML/URLs or bypass existing authorization. Do not change application dependencies, expose a new endpoint or replace current downloads in this proof-of-concept PR.
5. If native PDF fails structural or visual tests, document why and evaluate client-side vector composition; do not silently fall back to JPEG.

## Status

Source history traced; rasterization confirmed; typography regression reproduction, baseline visual qualification, prototype and production decision pending. No runtime tests or PDF output generated during this investigation. No mechanical or character data changes.
