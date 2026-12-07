# Design: decision records as governance text (version 2.110)

## Why the words move instead of only leaving the withheld lists

[Observed] A path reaches `governance-text` in the second stage only through `governance-text-by-name`, which needs a word of `governanceTextTokens`. `docs/decisions/0001-use-postgres.md` carries no such word (docs, decisions, 0001, use, postgres). Dropping `decisions` from `withheldTokens` alone would leave it indeterminate. If it were also dropped from `docExcludedTokens`, the first stage's docs-tree rule would place it as `project-documentation`, which is not what the ruling asks for.

[Observed] `readSecondStage` (`packages/polaris-generation-core/src/public-source-classification.ts`) refuses a policy whose `governanceTextTokens` are not within `docExcludedTokens`. That is classDecision's statement that `governance-text-by-name` and `project-documentation-extended` never both match. `adr`, `rfc` and `design` sit in both lists for the same reason. So 5.0.0 adds the two words to `governanceTextTokens`, keeps them in `docExcludedTokens`, and removes them from `withheldTokens` and the stem from `withheldStems`. The first stage is unchanged, and only paths the first stage leaves indeterminate can change.

## Why 5.0.0 is built from 3.0.0's bytes

[Observed] Version 4.0.0 kept 3.0.0's classification and detectors and changed only the D11 texts `publicSourceScope.sourceVisibility.agentSessions` and `rawBodyHandling.rule`, plus its predecessor record. The running screen pins 3.0.0's source-visibility texts by digest, so `buildDossierScreen` refuses 4.0.0 ("its source visibility agentSessions is not the text this screen implements"). That is why new runs still bound 3.0.0: version 2.17's binding of 4.0.0 awaits the F-3 delivery of the D11 run-record companion (`PROJECT-STATUS.md`).

[Inferred] A 5.0.0 built from 4.0.0's bytes could not screen anything until F-3 lands, so the ruling would have no runtime effect. Built from 3.0.0's bytes, 5.0.0 loads in the screen that runs today. Its predecessor record names 4.0.0 with that file's digest, and says why the texts are 3.0.0's. REQ-polaris-generation-046 already states that REQ-polaris-generation-033's D11 disclosure applies whatever policy a run binds. The F-3 runtime delivery is unchanged by this version and remains open.

[Observed] No run this code started binds 4.0.0, and `run-record.ts` refuses a record naming it, as before this version. The specification still lists 4.0.0 among the bindings a run keeps. This version does not make the runtime read such a record, because no such record exists.

## Consequences beyond decision-record documents

[Observed] With the stem gone, a run-on documentation name that holds it (`pkg/decisionlog.md`) is placed by `project-documentation-extended`, and a configuration or code path carrying the word (`config/decisions.yaml`, `src/app/decision.scala`) is placed by `code-content-extended`. Each body is screened as any second-stage body is: every detector, the configuration detectors, no redaction, and the active-content scan with no exemption. A path holding any other refused word, stem or evidence word stays indeterminate (`governance/decisions.json`, `docs/decision-log.md`, `reports/decision-report.md`).

## Tools that keep earlier versions on purpose

[Observed] `scripts/dossier_live_scorecard.json` is a frozen instrument whose admitted policy list ends at 4.0.0. It changes only by writing its version 2 beside it, so a run bound to 5.0.0 is listed as not scored until then. `scripts/benchmark_full_reach_clone.mjs` and `scripts/citable_share_census.mjs` measure named historical versions and keep them. Each is a follow-up, not part of this version.

## Verification

- `packages/polaris-dossier/src/screen-decision-records-v5.test.ts` writes every path's class under 3.0.0 and 5.0.0 as literals. It cross-checks the 3.0.0 literals against a run of its screen, and asserts that the changed population is exactly the decision paths. It restores the three lists and compares the policy files member for member. Its secret differential plants each detector's form and active content at paths both versions admit and at each newly admitted path beside a twin of the same class and stage, under both visibilities. It also runs the decision-record harvester over a MADR and Nygard tree.
- `start-gates.test.ts` initializes a run, asserts it binds 5.0.0 and that its screen places decision records as governance text.
- Mutation testing per changed predicate: `docs/evidence/syzygy-3efd-102/`.
