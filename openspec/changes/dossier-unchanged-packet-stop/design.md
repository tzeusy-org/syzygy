# Design: Dossier unchanged-packet stop (R5 S1)

## Invariants

1. **Fail-closed standing-verdict predicate (`review.ts:unchangedPacketVerdict`):**
   - Only fires when `built.sha256` is a valid 64-hex SHA-256 digest and matches BOTH `reviews/checks/<kind>-verdict-<n>.json`'s `packet.sha256` (with `format === REVIEW_CHECK_FORMAT`, `kind === kind`, `number === n`, `outcome === 'validated'`) AND the intact frozen verdict bytes under `RUN_TREE_BOUNDS.verdict`.
   - Re-runs the exact validator (`validateVerdict` without `beforeCountLossSha256` fallback, `validateDesignVerdict`, or `validateNewcomerAnswers`) and full `latestCheckedVerdict` provenance checks (prompt record, launch-form record, and `recheckSessionStatement`).
   - Refuses carry-forward if `latestReviewSession(run, kind) !== checked.session`, or if `latestDeliveryRecord(run, kind, session)` is `unreadable` or names another digest.
   - Any 1-byte packet change, any different review kind, or any missing/refused/tampered/uncounted/superseded prior round dispatches normally.
2. **Honest provenance and zero fabricated sessions (`session-handover.ts`, `waiting-sessions.ts`):**
   - Applies uniformly to waiting-session delivery (`deliverReview`) and direct/fresh handover (`reviewSession`) after `openRun`, statement recheck, packet build, and coverage-hold check.
   - Writes zero session directories, prompt records, `round-N/` files, delivery records, or verdicts; logs one `steps.jsonl` row (`outcome: "unchanged"`, `recordLine: "unchanged, previous verdict stands"`).
   - `review-packet` stays unchanged; `render.ts` and `dossier-render-provider-golden.test.ts` remain byte-identical.
3. **Supervisor and downstream consumers (`polaris.ts`, `close.ts`, `step-measures.ts`):**
   - `polaris.ts` validates the unchanged report strictly (`unchangedFromStep`), records `CarriedVerdictRecord` under `state.unchangedReviews`, logs `formatUnchangedEvent` containing `unchanged, previous verdict stands`, and resolves `fidelityState`/`designState` in `supervisorVerdictState` only while the latest validated check record's `verdictNumber` and `packet.sha256` still match.
   - `stepMeasures` retains the `outcome: "unchanged"` row with `rejected: 0` without incrementing `opened`, `paired`, or `unfinished` review rounds.
