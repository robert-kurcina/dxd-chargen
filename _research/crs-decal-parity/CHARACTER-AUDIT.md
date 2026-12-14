# Character baseline

The 55-page historical library contains **21** named pairs on pp. 12–53. The 44-page administrator PDF has 22 pairs. Matching front names against the 22 tracked character folders accounts for all entries. Camilla has no match. The IDs below are the unique eight-character folder prefixes. Each page number is the front, followed immediately by its reverse.

The current columns come from projecting stored JSON directly. BP and Res are payload Bodypoints and Resilience. MP compares stored and payload Manapool. S/T counts emitted Skill and Trait terms, including unresolved terms. These counts do not establish historical completeness.

| Character | ID | Historical | Admin | BP / Res | MP stored → payload | S/T |
|---|---|---:|---:|---|---|---|
| Alba | 70328f9e | 12 | 1 | 11 / 8 | 11 → 11 | 28/9 |
| Camilla | 87fcb323 | — | 3 | 6 / 11 | 13 → 14 | 37/10 |
| Dawn | 200ac4bd | 14 | 5 | 6 / 6 | 10 → 10 | 16/7 |
| DJ | a1887007 | 16 | 7 | 12 / 10 | 11 → 11 | 15/3 |
| Giovanna Manroad | 66f68ff5 | 22 | 9 | 5 / 7 | 8 → 10 | 18/3 |
| Honri Heminsur | 095333b9 | 24 | 11 | 14 / 9 | 14 → 14 | 18/3 |
| Illian | c57bbb43 | 26 | 13 | 12 / 11 | 18 → 18 | 18/5 |
| Iskender | 4cc1b205 | 28 | 15 | 12 / 9 | 9 → 9 | 34/3 |
| Joe | 16cc87a2 | 30 | 17 | 11 / 9 | 9 → 10 | 20/1 |
| John Stone | 1c4f0ee6 | 32 | 19 | 10 / 10 | 14 → 14 | 13/2 |
| Khao | bbd039b9 | 34 | 21 | 9 / 9 | 12 → 13 | 26/5 |
| Lord Thor | 43608ef5 | 48 | 23 | 12 / 7 | 13 → 13 | 29/4 |
| Margiela | 720b1724 | 18 | 25 | 10 / 8 | 6 → 5 | 15/2 |
| Moise | 0e60db37 | 36 | 27 | 11 / 8 | 12 → 13 | 23/5 |
| Periwinkle | d427dbcd | 38 | 29 | 11 / 10 | 15 → 15 | 6/6 |
| Rordon Gamsey | fc0edfc1 | 40 | 31 | 7 / 7 | 2 → 0 | 32/5 |
| Sir Bret Giles | baa379df | 20 | 33 | 12 / 13 | 13 → 13 | 12/3 |
| Sir Mandolore | 22191c90 | 44 | 35 | 13 / 13 | 17 → 17 | 19/2 |
| Stella | 12ed5304 | 42 | 37 | 10 / 9 | 14 → 14 | 8/2 |
| Theo | 52f4a8dd | 46 | 39 | 3 / 3 | 4 → 1 | 21/2 |
| Twinkles | 33b701a6 | 50 | 41 | 10 / 11 | 13 → 13 | 14/3 |
| Zoey | 480c0db9 | 52 | 43 | 4 / 6 | 8 → 8 | 10/1 |

**PROJECTION / UNRESOLVED.** Eight MP pairs differ. projectCharacterSheet prefers derived Manapool when available, while the six Performance fields use stored values with aliases. Historical and stored MP agree for Giovanna (8) and Margiela (6). Their supplied administrator pages and live fields show 10 and 5 respectively. Verify intended precedence before any correction. All other fields remain open for P7. The [historical inventory](README.md) records field-level leads for each matched character.

## Margiela

**RENDERING.** Historical p. 18 shows ordinary −2 Bodypoints and +2 Resilience beside 10 and 8. The supplied p. 25, stored JSON, projection and live fields agree on 10 and 8. The marks are absent. The Youth table has these contributions. Preserve the numbers and verify the other demographic contributions separately.

## Giovanna Manroad

- **RENDERING.** Historical pp. 22–23 show ZED 12 with −3, Bodypoints 5 with −2, Resilience 7 with +1, Resistance 10 with −1, Manapool 8 with −1, Carrying +2 and Jumping +2 plus +1. The historical legend distinguishes size from ordinary adjustments. The current renderer has no general path for these.
- **UNRESOLVED.** Stored ZED is 12. The Notable Feature records Beyond Zucked −3 ZED. The draft also contains a Zucked Disability. Current nonPlayerAdjustmentsForAttribute returns Klenari baseline −3, genetically female −1 and Early Teen −3. These are generation inputs. Reapplying them to recorded ZED or treating the feature and Disability as independent penalties risks duplication. Neither a −4 stamp nor a new total is established.
- **PROJECTION / IMPORT investigation.** The historical Skills line includes Zucked, Leap, Nightvision and Compass. The current snapshot contains 20 imported selections, including Leap level 1 with player source. The grant list is empty. The payload puts Leap in Skills and emits Nightvision-3 (unresolved), v-Compass and [Zucked] in Traits. The supplied p. 9 has blank Skills and Traits, while current Chrome shows the terms. Do not reimport them solely on that evidence.
- **UNRESOLVED.** effectiveTraitLevel reads grants, additional Skills and Disabilities, excluding the reference snapshot. Genetic and conditional Leap both returned 0. Historical Down is −5 with two adjacent stamps. The current iframe shows 3. Verify original source, taxonomy, specializations and ratings before promoting any reference selection to a mechanical grant. Preserve all historical spellings until reviewed.

## Capability checkpoints for P3

[Import](../../src/lib/import-character-creator.ts) combines non-disability history Skills and history Traits into importedCapabilities. Check the separate Disability normalization path, including catalog matching. [Projection](../../src/lib/character-sheet-projection.ts) filters imported entries sharing authored capability keys, separates Pidgin, classifies by catalog and prefix and flags specialization issues. [Browser sync](../../public/character-creator/app.js) hides the plain editor when rich terms arrive and colors unresolved spans. Check key collisions, merged ranks and clipping before classifying losses. Neither the earlier PDF nor a nonzero term count proves the exact source of every discrepancy.
