# Character baseline

## P3 import and projection review

The current file API first migrates JSON. For a current imported file without the repair marker it then calls [repairLegacySheetFrontConversion](../../src/lib/legacy-sheet-front-repair.ts) with source-character.json. It normalizes the result before sending it to the library. Archived versions skip that source repair. Direct projection of the tracked draft, as in P1, bypasses that distinction.

The table counts structured source Skills and Traits before Disability separation, reference selections after repair and normalization, background Disabilities, projected Skills and Traits, and terms flagged by specializationIssue. The final column counts terms for review, not proven losses. Pidgin is routed to Languages. Grants, aliases and authored selections can change counts.

| Folder ID | Source S/T | Reference | Disabilities | Projected S/T | Flagged |
|---|---:|---:|---:|---:|---:|
| 70328f9e | 33/5 | 36 | 2 | 28/9 | 12 |
| 87fcb323 | no source | 41 | 5 | 37/10 | 10 |
| 200ac4bd | 23/0 | 22 | 1 | 16/7 | 2 |
| a1887007 | 18/0 | 18 | 0 | 15/3 | 2 |
| 66f68ff5 | 21/0 | 20 | 1 | 18/3 | 4 |
| 095333b9 | 20/2 | 22 | 0 | 19/3 | 3 |
| c57bbb43 | 21/1 | 21 | 2 | 18/5 | 5 |
| 4cc1b205 | 38/0 | 36 | 2 | 34/3 | 9 |
| 16cc87a2 | 21/0 | 21 | 0 | 20/1 | 3 |
| 1c4f0ee6 | 15/0 | 15 | 0 | 13/2 | 5 |
| bbd039b9 | 24/2 | 25 | 3 | 26/5 | 9 |
| 43608ef5 | 34/0 | 33 | 1 | 29/4 | 6 |
| 720b1724 | 18/0 | 17 | 1 | 15/2 | 4 |
| 0e60db37 | 27/0 | 27 | 1 | 23/5 | 7 |
| d427dbcd | 12/0 | 10 | 2 | 6/6 | 6 |
| fc0edfc1 | 39/0 | 36 | 3 | 32/5 | 7 |
| baa379df | 21/1 | 22 | 0 | 19/3 | 4 |
| 22191c90 | 21/0 | 21 | 0 | 19/2 | 7 |
| 12ed5304 | 11/0 | 11 | 0 | 8/3 | 1 |
| 52f4a8dd | 23/0 | 22 | 1 | 21/2 | 4 |
| 33b701a6 | 15/0 | 15 | 1 | 14/2 | 4 |
| 480c0db9 | 11/0 | 11 | 0 | 10/1 | 1 |

### Dispositions

- **IMPORT, corrected.** The initial importer ignored the structured specializations array while front repair ignored the rank map. Both now use the same conversion. Illian’s source Magic rank 0 means unnumbered. Repair had replaced the explicit stored v-Magic 5 with 1. A unique stored unspecialized match now retains its rating. No character file changed.
- **PROJECTION, corrected.** The eight Manapool differences below disappear when displaying recorded scores. Generated characters still calculate Manapool. Generated D66 Notable Features now reach the sheet alongside Disabilities.
- **RENDERING, corrected.** The reverse artwork orders Up, Broad, Down. Both Index and scalar rows previously exchanged Broad and Down. Verified the corrected positions on pp. 10 and 26.
- **Giovanna, partially resolved.** The source lists no separate Traits. Its Skills include a Disability and entries that the current catalog classifies as Traits. Both source files support Leap 1. The current PDF shows Nightvision-3, v-Compass and [Zucked], plus Leap in Skills. No evidence that the imported Leap is genetic. The original [Claustrophobia] survives as feature text. Review its category before turning it into another mechanical Disability. See [source distinctions](RULES-MATRIX.md).
- **UNRESOLVED.** The source repair substitutes an incoming list when present. Twinkles has 16 stored references and 15 after repair, including Gentry in place of separate historical classifications. Khao’s source groups Read inside the Deserts Survival specialization. Authored keys also hide imported entries with different ratings or specializations, including Khao’s Expert and Trained entries and Camilla’s Leadership. Preserve the originals and require review before merging, splitting or treating a reference as a purchase. These findings are not authority to bulk-save the repaired drafts.

## P1 direct projection baseline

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
