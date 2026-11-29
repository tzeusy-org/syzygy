# R-VERDICTSCR-SPEC-1 dispositions

[Observed] The raw is [R-VERDICTSCR-SPEC-1-RAW.md](R-VERDICTSCR-SPEC-1-RAW.md), stored unchanged (CC-REV-6). Its verdict is `REVISE` (line 2), over `11094f78e` with the spec hashing to `c2dbe04e9a159a9c851816b78de296196bf70912c62ba48b4d32c022479a77f4`, with five blocking findings (1 to 5) and eight notes (6 to 13). Under D10 the review is one round and gates nothing; every finding is repaired or answered below, and no confirmation round is run. The repaired spec is the one row A-355 binds, built at `51c024fa13c2c6e598984a984309fee015169636` and hashing to `238b5db13a3416057bbacecbe2b503ac804562e54c6a2b9898eaf3d637b4d96f`. The two code findings are repaired on `agent/syzygy-3efd.96` at `22ebb6602` (row A-352).

## Blocking

1. **A verdict that fails to parse is frozen unscreened.** Accepted; repaired in code, as the review preferred. `review.ts` screens the decoded text of a verdict `parseSubject` refuses whole (`withheldVerdictText` in `verdict-screen.ts`). A match, an undecided case or bytes that are not UTF-8 add one `schema` problem at `$` after the `not-json` problem and freeze the fixed document. A not-JSON verdict whose text is admitted is still frozen as written. Tests in `review.test.ts`: the review's probe (a token nested 21 levels deep), invalid JSON with a token, non-UTF-8 bytes, clean invalid JSON frozen as written, and a verdict past the byte bound refused before anything is frozen. The paragraph states the rule, and the scenario "A verdict that is not one bounded JSON object is screened as text" is added.
2. **`await --submit --stdin` writes the verdict unscreened.** Accepted; repaired in code. `writeFromStdin` (`waiting-sessions.ts`) loads the run's screen for a review session and screens the submission, text whole and then every string and member name (`withheldVerdictSubmission`), before the rename. Where anything is withheld it writes `WITHHELD_VERDICT_BYTES` as the round's `verdict.json`, refuses at the stage `screen` in fixed words and checks nothing. Where the screen cannot be loaded it writes nothing. Test in `waiting-sessions.test.ts`: a token as a string and as a member name, a sweep of every file under the run and its session directories and of stdout and stderr, and the screen-load refusal. The no-carry sentence is scoped to what the code guarantees ("No check record, report, step log, frozen verdict, file Syzygy writes in a session directory or message to another session"). A `verdict.json` the session writes itself is named as what it is, in the paragraph, the proposal's non-goal and the design's residuals. The scenario "A verdict passed on standard input is screened before Syzygy writes it" is added.
3. **The branch is behind main; the census and the "placed after 2.56" wording go stale.** Accepted. Main is merged twice: 2.57 and 2.58 at `f6fda9d8d`, and changelog timeline 2.61 (A-341) at `fca89704e`. Main's figure at `03a890309` is 685. The census at the repaired head is 39 requirements and 691 scenarios (685 + 6), by three methods:
   - `check_spec_reconciliation.py --check` gives `TOTAL: 39 requirements, 691 scenarios`;
   - `count_polaris_effective_scenarios.py` agrees with `PROJECT-STATUS.md`;
   - counting `#### Scenario:` gives 46 in the 2.28 block and 52 in the 2.63 block.
   The counter chain runs wcov, then chlog, then vscreen, and the status census check runs vscreen first, newest first. "Placed after code excerpts errata 2.56" is replaced in the row, in the checker's header comment and in the binding docstring. They now say 2.63 is in force only while 2.28 is, and is composed after the REQ-034 chain for ordering alone.
4. **The binding gates on 2.56, not on 2.28.** Accepted; the review's first repair. `vscreen_binding` takes `covhold_binding` as its predecessor, so a tree without an effective 2.28 records `verdict screening: prior v2.28 coverage hold adoption is unavailable`. The census branch requires `covhold_amendment` and otherwise records `POLARIS: verdict screening require effective coverage hold v2.28`. The selftest gains two cases:
   - `verdict-screening-prior-unavailable` removes the 2.28 row and expects that record;
   - `verdict-screening-effective` expects 035 to compose at 46 + 6 scenarios with every other requirement unchanged.
   `README.md` names the record. The selftest passes: 823 of 823 mutants killed, 261 of 261 controls held, at `fca89704e3d7` plus this repair.
5. **"Wherever … spells" claims more than the scrub does.** Accepted. The paragraph names the replacement rule of REQ-polaris-generation-034 version 2.57 and states its forms:
   - equality with the whole string;
   - word boundaries for a value a detector matches;
   - the JSON-quoted and member path spellings for any withheld value.
   It also says that `at` and `detail` are the only values the record takes from the verdict. It says that 2.57's location rule is not applied here: a withheld run in `at` reads `withheld-identity`, never `withheld-member` or `$`.

## Notes

6. **Order.** Accepted: "after every other problem, in depth-first document order", and, for the text screen, "after the `not-json` problem".
7. **A member name's path.** Accepted: "a member name so withheld is one validation failure at the path of the object holding it, and the value under it is not read". The first scenario says the same.
8. **2.57's pointer, and detectors-only against 2.57's denied paths.** Accepted. The paragraph says that this version discharges 2.57's pointer on `blockIds` and `spanIds`. It also contrasts the two: 2.57 screens a location's member names against the denied paths as well, while here the detectors alone are asked, because a verdict's names are not repository paths. Design decision 8 says the same.
9. **The revert chain.** Accepted, with a finding of its own. [Observed] `git revert 51c024fa1…` and then `git revert 11094f78e` apply cleanly at the row's commit. `git revert ae6c54fa2` no longer does, because the main merges since re-resolved the wiring it added, in 45 hunks of the checker and 20 of the counter. So the row names those two reverts. It says that, once this branch lands, `git revert -m 1` of its landing merge on main removes the whole package, wiring included, in one step. The checker's predicate still reads the first code span, `git revert 51c024fa1…`.
10. **tasks.md.** Accepted: the row item is ticked, and the tag item stays open.
11. **The tag does not exist yet.** No change. The tag is created at the landing commit, as for every version. That the checker reads the row alone as effective is the project-wide pattern, and the review asks for no repair.
12. **Test coverage.** Accepted, on the code branch:
    - both stage-`screen` tests in `review.test.ts` (fidelity) and `render.test.ts` (design) assert that `reviews/checks/` is absent and that nothing under `reviews/` changed;
    - a design case with a token in `pageReview[0].reason` alone asserts one problem at that path and no token in the report, the frozen verdict or the record.
    Scenario 4 stays tested for fidelity only; the code path is shared by both kinds.
13. **The sweep figure.** Accepted. `SEMANTIC-DELTA.md` publishes its predicate, its date and its population: 472 origin refs, 471 carrying the checker, the Python regex for a `*_REPLACES` tuple naming `"035"`, and the result (`COVHOLD_REPLACES` on 109 refs, besides this version's). The row's freedom claim is re-run the same way: of the 472 refs, the 237 carrying the ledger have no `| A-355 |` row and the 471 carrying the checker have no `v2.63`, but this branch.

## Rule-6 record

[Observed] The code delta's mutation run is round 5 (the round 5 record in the syzygy-3efd-96 evidence directory on `agent/syzygy-3efd.96`), at `22ebb6602`. It kept the 24 round-4 mutants, moving two old fragments to the repaired lines, and added 11 over the text and await screens. 35 of 35 were killed by an assertion.
