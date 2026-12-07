# Design: raw-read disclosure delivery and declared-source policy 6.0.0 (version 2.114)

## The disclosure, as version 2.17 states it

[Observed] `packages/polaris-dossier/src/raw-read-disclosure.ts` writes and reads the companion `raw-read-disclosure.json` beside `run.json`. Its fields are exactly `schemaVersion` (`polaris-dossier-raw-read-disclosure/1`), `runId`, `declaredProvider` and `authorHandoff` (`not-reached`, `reached` or `unknown`). The reader takes a regular file of at most 4096 bytes, strict UTF-8, exactly those keys, and bytes equal to the one encoding init writes; anything else is unreadable.

[Observed] Init writes it with `not-reached` in the same step that writes `run.json`, so a run that never renders a page still records the disclosure. The brief is the authoring handoff: it gates on the companion, records `unknown` before writing the brief, and `reached` once the brief is written. A brief that fails to write leaves `unknown`; a brief written whose `reached` update fails is still issued and its report says so.

[Inferred] The handoff is the brief alone. The inventory and review briefs hand a fresh session a run that the authoring brief already reached, so they neither gate on nor change the handoff.

[Observed] Render gates on the companion, after the run record is opened and before any site is built. Brief and render refuse a missing, malformed, other-run or other-provider companion with the refusal "REQ-polaris-generation-033 requires the D11 raw-read disclosure in the run record before ..., and ...; no file was changed; start a new run with dossier init, which records the disclosure".

[Observed] The disclosure text states the fixed D11 risk with the run's declared provider and one handoff sentence. It is labelled Inferred, or Unknown when the handoff is `unknown`. It names no inspected path, history, credential or secret. Render puts it in every page's `data-disclosure-ids`, the machine form's `disclosure` list and the appendix's run-disclosure list. The source-screening boundary text now says that Syzygy screens what it reads, builds, stores, renders and sends, and that the authoring session's own raw-clone reads are not screened (D11).

[Observed] `status` is read-only. It reports the recorded disclosure, or, for a run without a readable companion, the D11 risk as current policy with what the run recorded labelled Unknown. It writes nothing.

## Policy 6.0.0 and the screen

[Observed] Version 6.0.0 is built from version 5.0.0's bytes by `docs/evidence/syzygy-bvtl/build_policy_v6.py`. It takes `publicSourceScope.sourceVisibility.agentSessions` and `publicSourceScope.rawBodyHandling.rule` from version 4.0.0, and checks that every other `rawBodyHandling` member is already equal. `screen-d11-policy-v6.test.ts` restores those two texts, the version and the predecessor record and compares the result with 5.0.0 member for member.

[Observed] `readSourceVisibility` pins each source-visibility text by digest. It now accepts version 4.0.0's `agentSessions` digest in place of the two-stage text, only when the policy carries the two-stage class decision and only in that member. `rawBodyHandling.rule` is not pinned by the screen. No screening outcome reads either text, so the differential over paths, detector bodies, active content and quoted agent text is equal under both visibilities.

## Run records naming 4.0.0 or 5.0.0 (decision (c))

[Observed] A run record naming 5.0.0 was written by every init from version 2.112 until this one. It stays an exact earlier binding: it parses and its steps screen under 5.0.0, never re-screened or migrated to 6.0.0.

[Observed] No init ever bound 4.0.0: the screen refused it until this change. A record naming it is therefore not one Syzygy wrote. `run-record.ts` refuses it, fail-closed, naming 4.0.0 and how to start a new run under 6.0.0, and changes no file. Accepting it would mean trusting a record whose provenance no code path explains.

## Byte-identity of existing pages

[Observed] Every existing dossier page and machine form gains the disclosure item and the new boundary text. The state-figures and running-example byte-identity tests strip exactly those (`withoutD11`) and still match their recorded digests, so the page change is the disclosure alone; their size-report digests are re-recorded. The provider golden (`apps/three-surface-poc/src/polaris-generation/dossier-render-provider-golden.test.ts`) is unchanged.

## Residual

[Observed] The authoring brief's own text still asks the session to send content only to its declared provider and never send secrets. That is stricter than D11 and was left as it is.

[Observed] Mutation testing over every changed predicate: `docs/evidence/syzygy-bvtl/mutants-2026-12-07.json`, 42 of 42 killed by a test failure.

## Review

[Observed] One fresh-context review, R-D11-DELIVERY-1 (`docs/reviews/syzygy-bvtl/R-D11-DELIVERY-1-RAW.md`), over `efda3b1eb`, records `CONFIRM WITH EXCEPTIONS` (its line 2). It answers that the disclosure appears on every run, including one with no rendered page (init writes the companion), and that nothing in the change weakens SEC-5's fail-closed rule or any secret detector. Dispositions:

1. Repaired. A run whose brief was issued is past the handoff, so a companion still saying `not-reached` no longer matches it: render refuses it with REQ-polaris-generation-033's refusal, and `status` shows it as Unknown. Literal tests in `raw-read-disclosure.test.ts` and `render.test.ts`.
2. Repaired. The absent-companion text no longer asserts the run is historical: it says a run initialised before the disclosure carries none, and for any other run the record was removed or lost.
3. No repair; the scope reading is stated above. Render still refuses a run without a valid companion, so no page ships without the disclosure.
4. Repaired. The URL-overlay paragraph now names the bases 5.0.0 and 6.0.0 and says no run bound 4.0.0.
5. Disclosed, pre-existing: `scripts/dossier_live_scorecard.json` admits policies up to 4.0.0, so runs bound to 5.0.0 or 6.0.0 are listed as not scored until its version 2 instrument. A follow-up, as version 2.112 already recorded.
6. Repaired. The test title no longer names an undecodable body.
7. No repair; the note confirms 4.0.0 stays unreachable as a binding.

## Version label

[Observed] This version was drafted and reviewed as 2.113. Main then adopted 2.113 for REQ-polaris-generation-035's unchanged-packet stop (A-430), which touches neither REQ-polaris-generation-046 nor a policy file, so this one was renumbered 2.114 with that 2.113 as its reconciliation predecessor. Only the label changed.
