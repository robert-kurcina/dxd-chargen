# Preliminary rules matrix

P1 evidence only. The rows describe code at 9f45704, unchanged in b0111cb. The historical page numbers refer to sarnalen.characters.pdf. No current canon ruling is implied. P2 must fill in current Core and book-rewrite revision, section, scope and expected family for each row.

| Target and unit | Source and observed calculation | Presentation evidence or unresolved question |
|---|---|---|
| Attribute Index, including ZED | intrinsics.ts nonPlayerAdjustmentsForAttribute returns signed source lines. zedBreakdown separates Affinity roll, age, other and purchased changes. Imported final ZED can be retained. | Historical p. 22 has an ordinary −3 above ZED. Verify whether demographic sources are intrinsic to recorded values, independently stamped or excluded. Never add a DM as an Index. |
| Bodypoints | properties.ts physicalBreakdown sums species, lineage, genetic sex, age, trade and specialization lines before minimum 1. Body SIZ can differ from displayed SIZ. | Youth −2 appears separately on p. 18 even though the current net bodyAdjustment is −1. Giovanna’s net is 0 despite historical −2. Do not stamp the net blindly. |
| Hitpoints and Recovery Rate | Hitpoints include 3 × PML and four DMs. Recovery includes floor(PML / 3) and a Regeneration bonus. Attentive regeneration has a separate result. | Verify ordinary permanent versus conditional changes. PML stars already display progression. |
| Endurance and Resilience | Both include floor(PML / 2) and +1 for genetically female characters of age rank ≥1. Endurance also uses Athletics, Sprint and penalties. Resilience uses age, Focused, Grit and penalties. | Youth Resilience +2 matches p. 18. Early Teen has +1 in the age table. Matching a stamp numerically does not identify its source. |
| Resistance and Manapool | Resistance uses SIZ and reserve. Manapool uses ZED and body SIZ DM. Both subtract Zucked. | No explicit Allometric term in these or Resilience. Verify direct versus indirect scaling and historical size marks on p. 22 before changing arithmetic. |
| Carrying Indexes | Klenari +2 and Alef 0 in the species table. Lift, Shoulder and Carry use Allometric scaling. Shoulder adds floor(Brawn / 3). Maximum effort is separate. | p. 23 shows Allometric +2. Browser adds full Brawn to all three normal Indexes. Check effort conditions. |
| Jumping Indexes | TypeScript adds Allometric scaling to base Up, then genetic Leap to each result. Learned Leap contributes floor(level / 3) conditionally with a facilitating surface or device. Running values are separate. | pp. 11 and 23 distinguish +2 Allometric and +1 ordinary. Historical Down −5 becomes −2 with both. Verify what is printed before stamping. |
| Throwing Indexes | TypeScript uses half Brawn and half Thrower inside truncation for Lob, Pitch and Hurl. | Browser uses different STR and SIZ expressions without those Trait terms. Resolve rounding and conditions before assigning ordinary marks. |
| Movement and combat | movement.ts calculateGaits separates direct MOV from situational Sprint. properties.ts also derives agility and combat DMs. | Browser rebuilds Walk, Jog, Run and MOV from Stature and DMs. Verify direct changes separately from conditional Tests and unit conversions. |
| Other sources | Disabilities participate in effectiveTraitLevel. Notable Features can be free text. No generic timed modifier or administrator stamp contract identified. | P2 must check persistent magic, temporary effects, progression, explicit overrides and presentation notes. Historical p. 9 identifies temporary increases. Do not infer a key asset mapping from filenames. |

## Evidence boundaries

See [properties](../../src/lib/rules/properties.ts) lines 54–76, 86–173, 224–322 and 410–470, [intrinsics](../../src/lib/rules/intrinsics.ts) lines 199 onward and 530–550, [gaits](../../src/lib/rules/movement.ts) and [browser calculations](../../public/character-creator/character-sheet.js) lines 327–436.

The browser recomputes Jumping from MOV −21 or STR − SIZ −6 without the TypeScript Allometric or genetic Leap inputs. TypeScript uses MOV −24 for that branch. Equal sample results can conceal different formulas. Treat this as verified divergence with unresolved mechanical authority. Establish whether each printed number is a base, adjusted result, maximum, override or conditional potential before choosing a stamp.
