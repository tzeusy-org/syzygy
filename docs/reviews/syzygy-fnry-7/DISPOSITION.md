# Disposition: newcomer reader probe review (syzygy-fnry.7)

[Observed] The review in `01-REVIEW-RAW.md` is stored verbatim (CC-REV-6). It is bound to commit `d6dbb9fa788b9bbb70e9ac24034378dd55fafd20` and to the proposed requirement file with SHA-256 `03e326a7781e0b19b4b50fe6889280c30615c541a2f72d644dd27e0e4bc29218`. Its verdict word is `REVISE` (line 1). One review round; no confirmation round was run (D10).

## Renumbering after the review

[Observed] The reviewed bytes call the amendment version 2.98. The coordinator then assigned version 2.82, and the specification, its wiring and the code comments were relabelled. The landed requirement file therefore has another digest. This is a later edit, noted here beside the review and not re-reviewed (rule 10, D13). Commit `d6dbb9fa7` was a local work commit; it was never pushed, and the branch was rebuilt without it, so it is reachable from no ref.

## Findings and repairs

1. **The packet held account and report pages.** Repaired with the reviewer's option (i), which the coordinator chose. The packet now keeps the reading pages and drops `understanding.html`, `discovery.html`, `clarifications.html`, `executions.html`, `review.html`, `how-this-dossier-was-made.html`, `appendix.html` and `size-report.html` (`NEWCOMER_EXCLUDED_PAGES` in `packages/polaris-dossier/src/newcomer-probe.ts`). The source pages stay. The packet and the requirement both say that source pages quote admitted text of the project's files. The requirement's packet sentence, its first scenario and its falsifier are restated to match. A unit test and an end-to-end test assert that no excluded page is in the packet.
2. **Citation resolution was Observed in the specification but Inferred in the report.** The review-check report of a newcomer check now carries `observed.citationsResolve`: true when the answers validate, false when a citation or attempted path names no section or page of the packet, and null when other problems leave it undecided. The disclosure names it as Observed, and `NEWCOMER_INFERRED` no longer lists it. The requirement states the member and its three values. Tests assert both true and false.
3. **Only the authoring session was refused.** `seenSessionIds` in `review.ts` gathers the authoring session's identifiers, every frozen inventory revision's declared identifier, and every fidelity and design review check record's session identifier. Answers declaring any of them are refused, with a problem that names which session. The requirement lists all three sources. There is a unit test per session and an end-to-end test of the gathered map.
4. **Grades were not on every item.** Every per-question item, whether answered, could not answer, or none counts, now ends with `grade Unknown (not-graded)`. The requirement says so, and the end-to-end test pins it on the review page.
5. **The screening rule differed from other agent strings.** The stricter rule is kept, since a string the screen gives any reason for is withheld (SEC-5 fail-closed). The requirement now states it as stricter than the detector-match rule for the author's strings. A new end-to-end test plants a detector match in a reason. The test checks that the check records a `schema` problem, that the frozen file is `WITHHELD_VERDICT_BYTES`, that the planted string never appears, and that the probe renders as none counting.
6. **Status issues.** The status line reads the count only when the frozen answers still have the digest their check record names, labels the count Inferred, and says that the answers are retired at the next render if the pages change. A test alters the frozen bytes and asserts the Unknown line. Newcomer packets and verdicts no longer match `REVIEW_PACKET_DIR` and `REVIEW_VERDICT_FILE`, so they do not count among review packets or verdicts. The requirement says so.
7. **Waiting sessions.** `await` refuses a newcomer directory because its pattern names only fidelity and design. The `deliverReview` dispatch skips kind `newcomer`, and `waitingReviewPrompt`'s kind type excludes it. The requirement says a newcomer session is never started to wait and never delivered a later round. A `waiting-sessions.test.ts` row covers `await`.
8. **The Lean form.** The requirement now says the location rule covers forms whose pages carry section identifiers. A form whose pages carry none is left to a later version.
9. **Nits.**
   - The ungrammatical sentence is rewritten.
   - The 50-path bound and the not-all-white-space rule are stated for both kinds.
   - A trailing period in a reason is stripped before the item text is built.
   - The requirement notes that the review page's ordinary regrouping of long identifiers applies to the reader's words.
   - `SESSION_ROLES` is unchanged: it lists the roles a launched run starts, and a newcomer session is operator-started, so its usage enters no cost line. The requirement says so.

## Rule 6

[Observed] 17 code mutants, including mutants for the excluded pages, each seen-session source, `citationsResolve`, the status digest check and the waiting refusal. Each was applied and run against its named tests at `cec9adac2`, and all 17 were killed. Each mutant's old and new fragments are stored in `docs/evidence/syzygy-fnry-7/newcomer-code-mutants-2026-12-06.json`.
