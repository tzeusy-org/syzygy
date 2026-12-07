# Dossier question-kind coverage 2.110

## Patterns

- `syzygy-5dhm-132/R-QKIND-COVERAGE-.*-RAW\.md`

## What was under review

[Observed] The MODIFIED REQ-polaris-generation-034 version 2.110 over the v2.109 panel calibration member (reviewed as version 2.102 over v2.100 at `89010c241`; renumbered as main took 2.101 to 2.109 while it waited, wording otherwise unchanged), in `openspec/changes/archive/polaris-v1/dossier-question-kind-coverage/` (rule `question-kind-coverage` v1, check's `questionKindCoverageAdvice` member and the review page's `review-question-kinds` group), with its code in `packages/polaris-dossier/src/question-kind-coverage.ts`, `check.ts` and `render.ts`, its evidence in `docs/evidence/syzygy-5dhm-132/` and its wiring in the two Polaris scripts, at commit `89010c241f853689d342271358430aa47403ed2a`, proposed spec SHA-256 `6eb801b147c69fd4f197d112fb6a07623f12d3956240e4c9653d348fec534125`. That commit was later folded into the branch's code and spec commits, so it is reachable from no pushed ref; the spec digest is the anchor.

## Last verdict of record, and where the findings landed

[Observed] Review 1 records `REVISE` (`syzygy-5dhm-132/R-QKIND-COVERAGE-1-RAW.md:3`) with nine findings.

- F1 (blocking; render decided the coverage from the draft after its page types were set aside, so the review page reported false gaps): `render.ts` now passes the draft as written, as check does; a render test whose literals depend on a `workflow` page type pins it, and mutant W5 (render reading the stripped draft) is killed.
- F2 (the evidence did not reproduce the motivating deficit and did not say so): the record carries a `reading` member saying the rule finds no gap for `.` or `src` over the four runs, so it does not by itself detect the pilot's 4 and 29 percent; the spec's motivation sentence and `design.md` say the same.
- F3 (R5 red at the reviewed commit, no index row): the adoption commit adds the index row; `check_spec_reconciliation.py --check` passes on the branch head.
- F4 (the package cited a mutation record the commit lacked; a stale design sentence): the runner `question_kind_mutation.mjs` and its record `rule-6-mutants.json` are committed, with the wiring mutants in `wiring-mutants.json`; `design.md` states the plain-prefix argument.
- F5 (weak table rows; places answering nothing): `runtime-and-operations` answers `mechanism` and `limits`, `timeline` answers `rationale`; the places left answering nothing are named in the requirement and `design.md`, with the caution that a gap can be a limit of the table.
- F6 (report-only pinned only for the Unknown case): the v24 check test compares outcome and findings across two page types with different coverage and checks the stored record and `steps.jsonl`.
- F7 (an inherited member name threw the whole coverage Unknown): tables are read by their own rows only; a unit test and mutant K10 pin it.
- F8 (the evidence was re-checkable only in part): the record states its method (newest revision, bases unresolved, tree facts from the kept record), its runner and each run record's digest.
- F9 (small text defects): the counter's docstring, the immediacy assertion in the render test and the member's note are corrected; the second `deriveTreeFacts` call is inside the chart evaluation and left as it is.

[Observed] The spec was rebuilt by its script for F2, F5 and F1's wording, so the adopted digest `eb05264b854199c433504b51f62a9221a9b530176bed0106a1294aa81fcfa2b3` differs from the reviewed one, and no review has read the repaired bytes.
