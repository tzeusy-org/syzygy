# Design: decision records as governance text (version 2.112)

## Why the words move instead of only leaving the withheld lists

[Observed] A path reaches `governance-text` in the second stage only through `governance-text-by-name`, which needs a word of `governanceTextTokens`. docs/decisions/0001-use-postgres.md carries no such word (docs, decisions, 0001, use, postgres). Dropping `decisions` from `withheldTokens` alone would leave it indeterminate. If it were also dropped from `docExcludedTokens`, the first stage's docs-tree rule would place it as `project-documentation`, which is not what the ruling asks for.

[Observed] `readSecondStage` (`packages/polaris-generation-core/src/public-source-classification.ts`) refuses a policy whose `governanceTextTokens` are not within `docExcludedTokens`. That is classDecision's statement that `governance-text-by-name` and `project-documentation-extended` never both match. `adr`, `rfc` and `design` sit in both lists for the same reason. So 5.0.0 adds the two words to `governanceTextTokens`, keeps them in `docExcludedTokens`, and removes them from `withheldTokens` and the stem from `withheldStems`. The first stage is unchanged, and only paths the first stage leaves indeterminate can change.

## Why 5.0.0 is built from 3.0.0's bytes

[Observed] Version 4.0.0 kept 3.0.0's classification and detectors and changed only the D11 texts `publicSourceScope.sourceVisibility.agentSessions` and `rawBodyHandling.rule`, plus its predecessor record. The running screen pins 3.0.0's source-visibility texts by digest, so `buildDossierScreen` refuses 4.0.0 ("its source visibility agentSessions is not the text this screen implements"). That is why new runs still bound 3.0.0: version 2.17's binding of 4.0.0 awaits the F-3 delivery of the D11 run-record companion (`PROJECT-STATUS.md`).

[Inferred] A 5.0.0 built from 4.0.0's bytes could not screen anything until F-3 lands, so the ruling would have no runtime effect. Built from 3.0.0's bytes, 5.0.0 loads in the screen that runs today. Its predecessor record names 4.0.0 with that file's digest, and says why the texts are 3.0.0's. REQ-polaris-generation-046 already states that REQ-polaris-generation-033's D11 disclosure applies whatever policy a run binds. The F-3 runtime delivery is unchanged by this version and remains open.

[Observed] No run this code started binds 4.0.0, and `run-record.ts` refuses a record naming it, as before this version. The specification still lists 4.0.0 among the bindings a run keeps. This version does not make the runtime read such a record, because no such record exists.

## Consequences beyond decision-record documents

[Observed] With the stem gone, a run-on documentation name that holds it (pkg/decisionlog.md) is placed by `project-documentation-extended`, and a configuration or code path carrying the word (config/decisions.yaml, src/app/decision.scala) is placed by `code-content-extended`. Each body is screened as any second-stage body is: every detector, the configuration detectors, no redaction, and the active-content scan with no exemption. A path holding any other refused word, stem or evidence word stays indeterminate (governance/decisions.json, docs/decision-log.md, reports/decision-report.md).

## Tools that keep earlier versions on purpose

[Observed] `scripts/dossier_live_scorecard.json` is a frozen instrument whose admitted policy list ends at 4.0.0. It changes only by writing its version 2 beside it, so a run bound to 5.0.0 is listed as not scored until then. `scripts/benchmark_full_reach_clone.mjs` and `scripts/citable_share_census.mjs` measure named historical versions and keep them. Each is a follow-up, not part of this version.

[Observed] The frozen benchmark protocol `docs/polaris-generation/BENCHMARK-v4.md` (its "Arms and the shared clone" step 1) names 3.0.0 as "the dossier run's own screening policy ... the policy `packages/polaris-dossier/src/policy-snapshot.ts` binds". From this version that parenthetical no longer holds. [Inferred] A campaign under that protocol that crosses this change could build its shared clone under 3.0.0 while the dossier arm's run binds 5.0.0, so the arms would see different decision-record populations. `scripts/dossier_pilot_screened_tree.mjs` reads the policy a manifest names, so a campaign can keep 3.0.0 explicitly. Changing the protocol needs its own refreeze, and that is a follow-up.

[Inferred] 5.0.0 keeps 3.0.0's agent-session text, which predates D11. When F-3 delivers the D11 run-record companion, the version it binds must carry both 5.0.0's three lists and 4.0.0's D11 texts, so the stale text does not outlive F-3.

## Verification

- `packages/polaris-dossier/src/screen-decision-records-v5.test.ts` writes every path's class under 3.0.0 and 5.0.0 as literals. It cross-checks the 3.0.0 literals against a run of its screen, and asserts that the changed population is exactly the decision paths. It restores the three lists and compares the policy files member for member. Its secret differential plants each detector's form and active content at paths both versions admit and at each newly admitted path beside a twin of the same class and stage, under both visibilities. It also runs the decision-record harvester over a MADR and Nygard tree, a titled `README.md` among the records.
- `start-gates.test.ts` initializes a run, asserts it binds 5.0.0 and that its screen places decision records as governance text.
- Mutation testing per changed predicate: `docs/evidence/syzygy-3efd-102/`.

## D11 is not retracted

[Observed] The D11 clause is doctrine, `.syzygy/governance/doctrine/security.md` (SEC-2's accepted exception): "**One accepted exception: a dossier session's own reads (D11).** The authoring session of a Polaris dossier run reads the raw clone through its own agent tool, and what it reads goes to that session's model provider." It holds on two conditions: the provider is declared for the run, and "the run discloses, on every run, that the session read the raw clone unscreened and that a secret in it may have reached the provider". The same file's SEC-5 list says: "**One weakening the owner chose (D11):** a dossier session's own raw reads are not screened, and the run discloses so (SEC-2's accepted exception). Every other weakening still waits for the owner."

[Inferred] 5.0.0 does not contradict it. 5.0.0 carries 3.0.0's agent-session and raw-body texts, and those texts ask more of a session than D11 does, not less. The disclosure duty is REQ-polaris-generation-033's and applies whatever policy a run binds. 4.0.0's texts remain the specified successor texts. The spec and 5.0.0's predecessor record both say that 5.0.0 carries 3.0.0's texts only because the running screen implements them. They also say that the policy version landing with F-3 combines 4.0.0's D11 texts with 5.0.0's decision-record lists.

[Observed] What the runtime still lacks is D11's own condition: the run record, appendix and page disclosure of REQ-polaris-generation-033 (F-3). That gap predates this version and does not change with it.

## Version label

[Observed] This version was drafted and first reviewed as 2.110, and reviewed again as 2.111. Main then adopted 2.110 for REQ-polaris-generation-034's question-kind coverage (A-427) and 2.111 for REQ-polaris-generation-034's R9 Pole strips and rationale cards (A-428). This one was renumbered 2.112, and its reconciliation predecessor is that 2.111. Neither of those versions touches REQ-polaris-generation-046 or a policy file. Only the label changed: the requirement text, the policy and the code are the reviewed ones, apart from the repairs listed below.

## Review

[Observed] One fresh-context review, R-DECISION-RECORDS-1 (`docs/reviews/syzygy-3efd-102/R-DECISION-RECORDS-1-RAW.md`), over `d1ee986e8152bb24bae2e32fc9da16623a2e6896`, records `CONFIRM WITH EXCEPTIONS` (its line 2). Dispositions:

1. Repaired. The successor scenario's last AND line again says a new run binds the exact 5.0.0 bytes and its record carries the D11 disclosure, scoped to new runs as 2.17's was. It no longer says "every run's record".
2. Repaired. `docs/evidence/syzygy-3efd-102/run_mutants.py` ran on a clean tree, and its record is committed beside it with each mutant's fragments and the commit.
3. Disclosed. The benchmark protocol v4 paragraph above names it, and the session report carries it as a follow-up. The protocol is frozen and not edited here.
4. Repaired. The harvester test's tree holds docs/decisions/README.md with a title, and the test expects its card under 5.0.0 and its withholding under 3.0.0.
5. Not repaired. The private object-id and size rule reads no changed list, and the policy differential shows its texts and the redaction rules are member for member 3.0.0's.
6. No repair; the gap predates this version and is stated above.
7. Carried into the adoption row: the side effects on configuration, code and run-on documentation names.
8, 9 and 11. No repair. The status page update named in 11 lands with the adoption row.
10. Repaired by the F-3 paragraph above.

[Observed] Review 2, R-DECISION-RECORDS-2 (`docs/reviews/syzygy-3efd-102/R-DECISION-RECORDS-2-RAW.md`), over `bae4140b3`, records `CONFIRM WITH EXCEPTIONS` (its line 2). It asked whether 5.0.0 weakens D11 or any SEC-5 rule, and found that no detector, redaction, active-content rule, denied path, unclassifiable exclusion or fail-closed rule differs from 3.0.0, and that nothing retracts D11. Dispositions:

1. Disclosed, not repaired. The ruling's record is the bead comment that the review quotes. The placements beyond decision records (configuration, code and run-on names) are named in the adoption row for the owner to veto, and the session report raises them.
2. Carried to F-3. The policy version that lands with F-3 combines 4.0.0's texts with these lists and updates the source-visibility pins, as stated above.
3. Pre-existing, raised to the coordinator. The runtime does not yet emit D11's disclosure (F-3). This version neither creates nor widens that gap.
4. Deferred to the next amendment. The collapsed form "in033" is inherited from 2.17, and the full identifier follows in the next paragraph.
