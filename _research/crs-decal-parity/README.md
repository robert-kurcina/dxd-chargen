# CRS decal parity research

Supplemental evidence only. Execution status and accepted task scope belong in [CRS_DECAL_PARITY_PLAN.md](../../META/guidance/CRS_DECAL_PARITY_PLAN.md), in accordance with AGENTS.md. Do not treat this investigation as canon.

## Preliminary source observations

The prior inspection of main found data/decals with ordinary plus/minus and Allometric plus/minus PNGs for magnitudes 1–5 (negative Allometric 5 has filename decal-allo-minu-5.png), key stamps, zed-affinity, star and NPC stamps. Verify references before renaming.

src/lib/rules/properties.ts contains Bodypoints demographic contributions, Age Group Resilience, species Allometric adjustments (Klenari +2), Carrying and Jumping adjustments, genetic versus learned Leap, Brawn, Thrower, Regeneration and Zucked effects. Allometric effects on Resilience/Resistance/Manapool are not explicit in the inspected formulas; this is an audit question, not a confirmed rule defect. character-sheet-projection.ts primarily projects final values and capability descriptions. expanded-character-sheet.tsx passes BrawnLevel and AllometricCarryAdjustment. public/character-creator/character-sheet.js accepts decals and counts Level stars; full placement/serialization machinery is not yet audited. Compare JS/TS physical formulas.

## Historical evidence inventory

Author-supplied sarnalen.characters.pdf pp. 8–11 explains CRS and shows distinct Allometric +2 and Leap +1 for Giovanna's Jumping. Margiela pp. 18–19 and Giovanna pp. 22–23 are initial fixtures; generated PDF pp. 25–26 and 9–10 respectively. Reference PDFs were supplied in chat, not committed here.

Preliminary historical inventory (verify against current rules; not all decals are necessarily still valid):

| Character | Front fields | Reverse fields |
|---|---|---|
| Alba | Bodypoints, Resilience, Resistance, Manapool | — |
| Dawn | — | Carrying, Movement, Jumping |
| DJ | Bodypoints, Resistance, Manapool | Carrying |
| Margiela | Bodypoints, Resilience | — |
| Sir Bret Giles | Bodypoints, Resistance, Manapool | — |
| Giovanna | ZED, Bodypoints, Resilience, Resistance, Manapool | Carrying, Jumping |
| Honri Heminsur | Bodypoints, Recovery Rate, Endurance, Resistance, Manapool | Carrying |
| Illian | Bodypoints, Resistance, Manapool | — |
| Iskender | — | Carrying, Throwing |
| Joe | Bodypoints, Resilience, Resistance, Manapool | Carrying |
| John Stone | Bodypoints, Resilience, Resistance, Manapool | Carrying |
| Khao | Recovery Rate, Resilience | Carrying, Jumping |
| Moise | Resistance, Manapool | — |
| Periwinkle | Bodypoints | — |
| Rordon Gamsey | Resilience, Resistance, Manapool | Carrying, Jumping |
| Stella | Bodypoints, Resilience, Resistance, Manapool | Carrying |
| Sir Mandolore | Resilience, Resistance, Manapool | Carrying |
| Theo | Resilience, Resistance, Manapool | Carrying, Jumping |
| Lord Thor | Resistance, Manapool | Carrying |
| Twinkles | Bodypoints, Resilience | — |
| Zoey | Bodypoints, Resilience | Carrying, Jumping |

Record detailed asset inventory, rules matrix, character audit and qualification evidence here as investigation proceeds. Do not create empty placeholder files. No source implementation changes or runtime tests have been performed by this plan PR.
