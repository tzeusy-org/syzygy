# RYCNT review disposition

Review: `RYCNT-REVIEW-RAW.md` beside this file, verdict `REVISE` (line 2),
over commit `50d2f4fb2`, diff `origin/main..HEAD`. One blocking finding and
nine notes. Every finding was repaired in the repair commit that adds this
file, except 10, which needed no change. No confirmation round is run (D10).

| # | Severity | Disposition |
|---|---|---|
| 1 | blocking | Repaired. `benchmark-source-policy-pin.test.ts` holds `PINNED_ADDENDUM_SHA256` as a literal and checks both the freeze record's `parts[0].sha256` and the file's bytes against it. A joint edit of the addendum and the record is now a mutant, killed (`docs/evidence/syzygy-ycnt/ycnt-source-policy-pin-repair-rule6.json`, 10 of 10 killed). |
| 2 | note | Repaired. The addendum names the first freeze (commit `807071712`, `protocol-freeze-v4.json`) and A-416's fourth freeze (commit `477bfe09`) separately. [Observed] `DOSSIER_POLICY_VERSION` is 3.0.0 at both. |
| 3 | note | Repaired. New item 3: one pass pools only subjects whose dossier runs bound the same policy; a subject under another policy is reported on its own and is not counted in the pooled figures. The addendum says the frozen scorer and tally do not check this (the check is reading each `run.json`), and that step 1's "the dossier run's own screening policy" premise no longer holds, so equal reach rests on the shared clone. |
| 4 | note | Repaired. Item 1 now limits the reproducibility claim to the policy bytes. It says the counts also depend on `screen.ts` from `dist`, which is not a v4 frozen part, and that a change there is caught only by the rebuild's comparison of counts. [Observed] Since `477bfe09` that file changed in one comment line. |
| 5 | note | Repaired. `--check`'s decision moved into `run_check(evidence, d10)`. The selftest runs it with D10 in effect (SUPERSEDED, naming D10) and without (still refused), and checks that `d10_in_effect` is False over an empty tree. Four gate mutants are killed, among them `retired = []` and `d10_in_effect` returning True (`docs/evidence/syzygy-ycnt/qna3-recorder-supersession-repair-rule6.json`, 11 of 11 killed). |
| 6 | note | Repaired. The comment above `d10_in_effect` now says that once `vision.md` and the recorder are collected, `--check` no longer detects a later edit to either, that only the fixed inputs and code review guard them, and that the battery never ran `--check`. |
| 7 | note | Repaired. The docstring points to "the note above `d10_in_effect`". |
| 8 | note | Repaired. The SUPERSEDED line says GOVERNANCE-SIMPLIFICATION-D10 is in effect and that its record is present and verifies. A mutant that drops this wording is killed. |
| 9 | note | Repaired. Each task gets one `AGENT-ADOPTIONS.md` row, appended after this commit, naming its commits and its revert command. |
| 10 | note | No change. These were confirmations. The missing pointer from `BENCHMARK-v4.md` is the pattern's limit, since v4 cannot be edited. |
