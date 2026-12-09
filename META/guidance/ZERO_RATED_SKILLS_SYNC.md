# Zero-rated Skills — application synchronization

Sources: merged [meta-dxd #366](https://github.com/robert-kurcina/meta-dxd/pull/366), [#367](https://github.com/robert-kurcina/meta-dxd/pull/367) (Core commit d10198c3cfd13d75407f164ce8b401fef6dc3181), [vault-sarnalen #376](https://github.com/robert-kurcina/vault-sarnalen/pull/376) (merged 5f050b405ab6a053544b1cc09a69068f1a979208). Rule authority remains Book VII and the [shared handoff](https://github.com/robert-kurcina/meta-dxd/blob/main/core/provenance/ZERO_RATED_SKILLS_HANDOFF.md).

## Implementation

The Forge owns initial character creation and the persistent character record; it does not own a running gaming-session timeline or post-creation XP ledger. Preserve explicit GM-adjudicated records imported from play in the optional schema-11 `zeroRatedSkills` ledger, separate from all creation grants, purchases, languages and imported capability reference snapshots. An existing draft with no ledger remains unchanged. The sheet displays the exclamation prefix and optional required scope, not specialization ranks. No positive Skill level, Trade Rank qualification, property bonus or creation Skillpoint charge follows from the ledger.

The record contains eligible character kind, catalogId, explicit level 0, optional scope, base Skillpoints actually spent, actual Months trained, session identity, session type and narrative. The application validates shape, catalog identity, duplicate/positive overlaps, and scope; warns about uncertain training source/access, GM Fiat or current excess allowance after Attribute reduction. Do not infer that this is proof of the historical GM's adjudication. Current over-allowance is not automatically erased. Existing legacy creator bare rank 0 denotes an unnumbered ordinary capability; it is not a Zero-rated Skill and retains the previous positive-level normalization. Explicit ! in a legacy positive capability list is rejected with the structured-record instruction. Creation purchase controls do not offer Level 0; preset replacement of a character with a nonempty post-creation ledger is blocked to avoid erasing the record. This is an additive representation, not a new database schema.

Example structured field (use the actual runtime catalogue ID):
```json
{
  "zeroRatedSkills": {
    "characterKind": "Pivoton",
    "entries": [{
      "catalogId": "trait-navigation-x",
      "level": 0,
      "baseSkillpointsSpent": 1,
      "monthsTrained": 1,
      "sessionId": "campaign-session-12",
      "sessionType": "Storytelling",
      "narrative": "Learned to take bearings during travel under a companion's guidance."
    }]
  }
}
```

## Boundaries

No new in-play editor, simulated Downtime, GM authorization workflow or automatic acquisition/drop/promotion is implemented in the Forge. Existing account authorization is unchanged. Session-scoped replacement, real XP/Skillpoint debit, training/upgrade credit consumption, eligibility checks at acquisition and all Test penalty application belong to the gameplay owner. The ledger preserves the inputs for that workflow; it is not an entitlement or a trusted proof of a GM decision. A complete automated AGE implementation remains separate. The optional ledger is not a way to convert a starting grant to Level 0.

Regression coverage: scripts/zero-rated-skills.test.mjs; run through the existing CI workflow. Local dependency installation, tests and build have not been run in the connector environment. Do not mark runtime qualification complete without CI or local evidence.
