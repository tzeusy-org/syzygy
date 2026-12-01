# Figure readability round trip, code

## Patterns

- `syzygy-3efd-65/R65-CODE-REVIEW-RAW\.md`

## What was under review

[Observed] The offline steps of the figure readability round trip (bead syzygy-3efd.65, pursuit 2026-11-21 Q11 S5), on branch `agent/syzygy-3efd.65` at `53777c9575fd0cbbca4ed80a231257b930499c83`, diffed against its merge base `a88d38c32`. The subject is:

- the grader `packages/polaris-dossier/src/figure-readability.ts`;
- the snapshot helpers `apps/three-surface-poc/src/polaris-generation/figure-snapshot.ts`;
- the command `scripts/render_figure_pngs.mjs` and its input guard `scripts/figure_fixture_guard.mjs`;
- the protocol `docs/polaris-generation/FIGURE-READABILITY-PROTOCOL.md`.

No specification changed and no adoption row was written. The no-REQ ruling is recorded in the protocol.

## Last verdict of record, and where the findings landed

[Observed] Code review 1 records `CONFIRM WITH EXCEPTIONS` (`syzygy-3efd-65/R65-CODE-REVIEW-RAW.md:2`), with no blocking finding and ten notes. The repair commit follows the reviewed one on the same branch:

- N1, N2: the script renders the admitted fixture's blob at HEAD (`git cat-file blob`), never the working-tree file. A swap after the check, and `skip-worktree` or `assume-unchanged`, no longer reach the read. Both have tests.
- N3: the protocol and the guard header now state the limits. A locally committed fixture is admitted (accepted: the commit is its author's), and `git status` may hash a tracked file.
- N4: `--grade` reports an unreadable or non-JSON file by its path and a fixed reason, and never quotes it. A canary test covers this. The protocol says its paths are unguarded.
- N5: arrows are keyed as JSON pairs, tested with a label holding ` -> `.
- N6: parallel arrows counting once is documented and tested. Two arrows sharing an id are refused.
- N7: lower-casing is documented, with a sharp-s test, and the "case folding" wording is corrected in the protocol.
- N8: a 300-character label is admitted and a 301-character one refused.
- N9: tests now cover a symlinked directory component, a staged-only edit, and repeated or case-variant readings through `gradeTranscription`.
- N10: the clip is cut at the document edge rather than shifted, with a test.

No confirmation round was run (one non-gating review under D10), so no review has read the repaired bytes.
