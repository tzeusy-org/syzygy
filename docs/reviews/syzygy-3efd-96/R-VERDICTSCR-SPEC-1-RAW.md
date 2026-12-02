# Review: syzygy-3efd.96 verdict screening spec (REQ-035 2.63)
Verdict: REVISE
Reviewed commit: 11094f78e0531ba75dd079ea1eae4ca2a7a91424
Reviewer: fresh-context general-purpose agent, 2026-11-29

Code compared: `origin/agent/syzygy-3efd.96` at `0664dc39084a400700a0c539607446541514983a`, as briefed. [Observed] After the fetch that branch's head is `f93bd22a9`, a merge of main. Its delta over `0664dc390` touches `walk.ts` and others from main, and leaves `verdict-screen.ts` and the review-check wiring as reviewed. Spec paths are relative to `openspec/changes/dossier-verdict-screening/` unless they are written in full.

## What holds

- [Observed] `python3 scripts/check_spec_reconciliation.py --check` passes 7 of 7 predicates, with R6 WARN unchanged. `scripts/check_governance.py` gives 22 OK, 17 WARN and 0 FAIL, and no line names this package. `check_docs_review_campaign_partition.py --check` passes: denominator 1104, unmatched 0.
- [Observed] The census at this commit is 39 requirements and 678 scenarios, confirmed three ways:
  - `census()` gives 678, with 035 at 50 scenarios and the four new names last;
  - `count_polaris_effective_scenarios.py` gives 678 and agrees with PROJECT-STATUS;
  - counting `#### Scenario:` gives 46 in the 2.28 file and 50 in the 2.63 file, and main's base figure was 674 (PROJECT-STATUS:419 at the merge base).
- [Observed] `verdict_screening_build_spec.py . --check` reproduces `proposed/polaris-generation/spec.md` (sha256 `c2dbe04e…`, the checker's `VSCREEN_SUBJECTS`).
- [Observed] The predecessor sha256 `aa65f805…` matches. Of the predecessor's 234 non-empty lines, all are carried in order, and 252 lines result (18 added: 1 paragraph, 16 scenario lines, 1 case line), as SEMANTIC-DELTA states.
- [Observed] `GOVERNING-DEPENDENCIES.json` is the same as coverage hold 2.28's.
- [Observed] A-355 and the `-v2.63` tag string occur on no origin ref but this branch (473 refs swept).
- [Observed] Nothing in the delta matches a GitHub-token, AWS-key or private-key pattern.
- [Observed] Each of the four scenarios has a matching test: `review.test.ts` (the .96 describe block), `render.test.ts` (design names; the design screen not loaded) and `verdict-screen.test.ts`.
- [Observed] The code matches these sentences:
  - the problems carry fixed detail words;
  - an undecided value is withheld like a match;
  - `WITHHELD_VERDICT_BYTES` is frozen, and `verdict.sha256` and `bytes` name it;
  - `sessionId` and `packetSha256Named` are `null` where withheld, including under a withheld member name (`kept`, review.ts);
  - the record's skeleton is not rewritten;
  - the stage is `screen` on a load or binding failure, before any write under `reviews/`;
  - a clean verdict is frozen byte for byte;
  - the repair message is built from the frozen document.

## Findings

1. **Blocking.** Location: `proposed/polaris-generation/spec.md:21` (last sentence, "No text a verdict carries SHALL … reach any page or store, unless it has passed this screen") and `:347` (scenario 1, "a string a secret detector matches, at any member").
   - Problem: [Observed] review-check screens a verdict only when `parseSubject` returns an object. When it fails, the verdict is not screened (`screened` is empty, so `withheld.size === 0`) and its raw bytes are frozen under `reviews/` byte for byte. It fails on:
     - invalid JSON;
     - a non-object top level;
     - depth over 16;
     - more than 500,000 nodes (`SUBJECT_JSON_LIMITS`, review-model.ts:35; review-packet.ts:66-71; review.ts:186-203).
   - [Observed by probe, in a disposable worktree after `npm ci`, probe reverted] A fidelity verdict that is otherwise valid, with one token built from parts nested 21 levels deep, gave outcome `refused` with only the `not-json` problem. `reviews/fidelity-verdict-0.json` contained the token.
   - The .96 dispositions accept this ("A verdict that is not JSON has no strings … its bytes are frozen as written", R96-CODE-REVIEW-DISPOSITIONS.md:60). But a malformed or too-deep file still carries text, and the spec sentence says the opposite of the code.
   - Repair: preferred, a code repair, which strengthens SEC-5. Where `parseSubject` fails, screen the decoded text whole with the detectors; treat a non-UTF-8 file as undecided; on a match or undecided, freeze `WITHHELD_VERDICT_BYTES`. Add a scenario ("A verdict that is not one bounded JSON object is screened as text") and a test with a too-deep verdict. Otherwise, the spec must state that a not-JSON verdict is frozen unscreened. That would weaken what the clause promises, so state it as an exception and record why.

2. **Blocking.** Location: `proposed/polaris-generation/spec.md:21` (same sentence), `proposal.md:16` (non-goal: "the session wrote and Syzygy does not publish") and `design.md:18`.
   - Problem: [Observed] the session's `verdict.json` sits in the review session directory under the run (`reviewSessionDirectory(run, …)`, review.ts:146). On the waiting-session path, Syzygy itself writes `round-N/verdict.json` from standard input, unscreened, and then runs the check (`writeFromStdin`, waiting-sessions.ts:495-525; the hand-over text at :688 says "Syzygy writes … and runs the same check"). "Reach any … store" is therefore false for a Syzygy-written file in the run tree, and so is "the session wrote" in the non-goal.
   - Repair: scope the sentence to what the code guarantees, for example: "No check record, report, step log, frozen verdict or message to another session SHALL carry text a verdict carries unless it has passed this screen". Name the session-directory file, including the one Syzygy writes on the `await --submit --stdin` path, as a residual in the spec or design. Correct the proposal's non-goal.

3. **Blocking.** Location: `.syzygy/governance/decisions/AGENT-ADOPTIONS.md:147` ("placed after code excerpts errata 2.56"), `PROJECT-STATUS.md:426` ("678"), `scripts/check_spec_reconciliation.py:4829` and `:7513`, and `SEMANTIC-DELTA.md:7`.
   - Problem: [Observed] the branch is behind main. Main at `e0c4c1a42` carries:
     - A-350 (identity screening 2.57);
     - A-351 (walk coverage 2.58, both on REQ-034);
     - a census of 677.
   - A trial merge of `origin/main` conflicts in five files: AGENT-ADOPTIONS.md, PROJECT-STATUS.md, openspec/README.md, check_spec_reconciliation.py and count_polaris_effective_scenarios.py.
   - [Inferred] After the merge the figure is 677 + 4 = 681, not 678. The wiring is nested inside the 2.56 block and names 2.56 as its predecessor, so it must sit at the new end of the chain. The row, the status block and the ledger text "placed after 2.56" all go stale.
   - Repair: merge main and rewire after 2.58, or decouple it (finding 4). Recompute the census and confirm it two ways. Update the row, the status sentence and the scope text, then re-run the battery at the merged head. Under rule 10 this retires this review's binding to these bytes.

4. **Blocking.** Location: `README.md:14` ("composes it after version 2.28 only … while coverage hold 2.28 is effective") and `scripts/check_spec_reconciliation.py:4824-4844`, `:7509-7518`.
   - Problem: [Observed] the binding gates on `cxerr_binding` (2.56, the REQ-034 chain) alone, never on `covhold_binding` (2.28, the requirement it replaces). `vscreen_delta` reads `COVHOLD_SPEC` whether or not 2.28 is effective.
   - Probe: with `covhold_binding` monkeypatched to inactive (a 2.28 veto), `vscreen_binding` is still effective and the census still composes 035 at 50 scenarios, which reinstates the vetoed 2.28 text through 2.63. The checker fails only through R3 ("678 scenarios, expected 39 / 672") and R5 (2.28 routes), and nothing names 2.63 as the cause. The README sentence is an [Observed] claim the code does not make.
   - Repair: require `covhold_binding(root)[0] is not None` in `vscreen_binding` (a record "prior v2.28 coverage hold adoption is unavailable") and in the census branch, keeping the 034-chain position only for ordering. Alternatively, correct README:14 to say the gate is 2.56 and why. Add a selftest case for the 2.28-inactive tree.

5. **Blocking.** Location: `proposed/polaris-generation/spec.md:21` ("Wherever a problem's path or detail spells a withheld value, the record and every output of the check SHALL carry … `withheld-identity` in its place").
   - Problem: [Observed] review.ts scrubs with `withoutWithheldIdentities` (identity-screen.ts:75-110), which replaces only in these places:
     - a whole string or member name equal to the value;
     - a matched value between word boundaries;
     - the JSON-quoted spelling;
     - the member-path spelling (`.value`, ending before a character outside `[A-Za-z0-9_:-]`).
   - An undecided value is replaced only whole, quoted or path-spelled, and a matched value embedded in a longer word is left. "Wherever … spells" claims more than this. The 2.57 text (main, `dossier-identity-screening` spec.md:284) states these forms exactly for check.
   - Repair: state the forms, or say "by the replacement rule of REQ-polaris-generation-034 version 2.57 (equality, word boundaries for a matched value, its JSON-quoted and member-path spellings)". Also say that 2.57's location rule is not applied in review-check: there, a withheld run in `at` reads `withheld-identity`, never `withheld-member` or `$`.

6. **Note.** Location: `proposed/polaris-generation/spec.md:21`.
   - Problem: [Observed] the screen's problems are appended after every other problem (review.ts, "After every other problem", the `for … problems.push` that follows `validateVerdict`). Within that, they come in depth-first document order (verdict-screen.ts), and the tests pin this order. The spec says nothing about order, while 2.57 states "after every other finding" for check.
   - Repair: add "after every other problem, in document order".

7. **Note.** Location: `proposed/polaris-generation/spec.md:21` ("SHALL screen every string … at every member", "a validation failure at its path") and `:349` ("at each such path").
   - Problem: [Observed] a withheld member name is one problem at the path of the object that holds it, not at its own path. The value under it is never read, so its strings are not screened (verdict-screen.ts doc comment; verdict-screen.test.ts, "`x4` is never asked"). This is harmless, because the verdict is replaced whole, but the sentence is inexact.
   - Repair: "… a member name at the path of the object holding it, whose value is then not read".

8. **Note.** Location: consistency with REQ-034 2.57 (main, `dossier-identity-screening/proposed/polaris-generation/spec.md:284`, last sentence: "A review verdict's `blockIds` and `spanIds` … are not screened by this rule (syzygy-3efd.96)").
   - Problem: [Inferred] there is no contradiction, since that sentence says "by this rule". But 2.63 does not point back to it, so a reader of 034 alone still reads those values as unscreened. That is a CC-IMPACT-6 lag nobody has recorded.
   - Repair: give 2.63 one sentence naming the 034 pointer as satisfied, or record the lag for a later 034 erratum.
   - Also [Observed]: detectors-only agrees with 2.57 for identities, `blockId` and `citationId`. 2.57 screens a location's member names against the denied paths as well, while 2.63 screens verdict member names with the detectors alone. Design decision 2 explains why, but the spec does not contrast the two; one clause would.

9. **Note.** Location: `AGENT-ADOPTIONS.md:147` (revert column).
   - Problem: [Observed] `git revert ae6c54fa2…` conflicts at this head, because `11094f78e` edited `proposal.md` after it. The status block, index row and row from `8eee10b14` are left to "drop" by hand.
   - Repair: note in the row that `11094f78e` is reverted first, or name both commits in prose. The checker requires the single landed commit in the code span.

10. **Note.** Location: `tasks.md:6-7`.
    - Problem: [Observed] "Append the agent-adoption row" is unchecked although the row is in the tree.
    - Repair: tick it. Leave the tag item open.

11. **Note.** Location: `README.md:1` ("binds nothing until its row … and the tag") and `PROJECT-STATUS.md:421`.
    - Problem: [Observed] the tag `polaris-dossier-verdict-screening-v2.63` does not exist locally or on origin. `_reviewed_version_binding` does not check tag existence, so the checker treats the row alone as effective and PROJECT-STATUS says "is agent-adopted". This is the project-wide pattern, not new here.
    - Repair: none needed for this version beyond creating the tag at merge. Consider noting the pattern for the checker.

12. **Note.** Location: test coverage of the scenarios.
    - Problem: [Observed] three gaps:
      - The scenario 3 test asserts only that `reviews/fidelity-verdict-0.json` and `design-verdict-0.json` are absent, not that `reviews/checks/` is untouched. The code refuses before the `mkdirSync`, so the claim holds.
      - Scenario 4 is tested for fidelity only.
      - The design-kind test screens names only (`packetSha256`, `sessionId`, `page`), not design prose.
    - Repair: assert that `reviews/` is unchanged in the stage-`screen` tests, and add one design prose case.

13. **Note.** Location: `SEMANTIC-DELTA.md:7` ("Over the 465 remote refs").
    - Problem: [Inferred] this is not re-derivable as written. I count 473 origin refs today and did not re-run the overlay sweep.
    - Repair: publish the sweep predicate, or name the commit or date it ran at.

## Counts

5 blocking, 8 notes.
