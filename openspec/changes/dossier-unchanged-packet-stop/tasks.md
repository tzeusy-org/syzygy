# Tasks: Dossier unchanged-packet stop (syzygy-5dhm.31)

1. Implement `UNCHANGED_PACKET_RECORD_LINE`, `unchangedPacketVerdict`, and fail-closed `latestDeliveryRecord` in `review-model.ts`, `review.ts`, and `waiting-sessions.ts`.
2. Wire `unchangedReviewOutcome` into both waiting-session delivery (`deliverReview`) and direct/fresh handover (`reviewSession`) in `session-handover.ts`, preserving full prior verdict provenance and logging one `steps.jsonl` row.
3. Wire carried-verdict recording and exact-digest state resolution (`unchangedFromStep`, `recordUnchangedDispatch`, `formatUnchangedEvent`, `supervisorVerdictState`) into `polaris.ts`.
4. Add unit (`unchanged-packet.test.ts`) and integration (`unchanged-packet-flow.test.ts`) tests covering equal digests, 1-byte mutations, review-kind isolation, invalid/missing/refused/tampered/superseded prior rounds, supervisor state, and `stepMeasures`.
5. Author `openspec/changes/dossier-unchanged-packet-stop/` (`REQ-polaris-generation-035 v2.113`), commit + locally tag `polaris-dossier-unchanged-packet-stop-v2.113`, adopt in `A-430`, wire reconciliation/scenario scripts, and verify all governance and test suites pass.
