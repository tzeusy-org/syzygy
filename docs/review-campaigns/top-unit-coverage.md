# Dossier top-unit coverage 2.84

## Patterns

- `syzygy-5dhm-78/R-TOPUNIT-.*-RAW\.md`

## What was under review

[Observed] The MODIFIED REQ-polaris-generation-034 version 2.84, then over the v2.80 salience ranking (rebuilt over the v2.83 claim-ledger equality after review, its additions unchanged), in `openspec/changes/archive/polaris-v1/dossier-top-unit-coverage/` (rule `top-unit-coverage` v1, check's `topUnitAdvice` member and the review page's `review-top-units` group), with its code in `packages/polaris-dossier/src/top-unit-coverage.ts`, `check.ts` and `render.ts`, at commit `4cb987cf983f4e591e52a1fc32adefc1b86db109`, proposed spec SHA-256 `110576a5d8fc2e882abfb1a47047472804f8b23b1123013c14973dc9c07a7fa6`.

## Last verdict of record, and where the findings landed

[Observed] Review 1 records `CONFIRM WITH EXCEPTIONS` (`syzygy-5dhm-78/R-TOPUNIT-1-RAW.md:3`) with five findings.

- F1 (Important; check's ranking inputs unpinned, a mutant cutting import facts and test names survived): `salience.test.ts` pins `checkSalience` with literal rankings that change when either input is cut; check's advice now carries each term's state, and the check-level test pins `tests` `complete` from the test names check derived; the code mutation run records the input cuts and the skipped reader.
- F2 (Minor; the package README named evidence not yet present): the wiring script, the mutation runs and the revert trial are now under `docs/evidence/syzygy-5dhm-78/`.
- F3 (Minor; the advice note overstated the decline rule): the note says "with a reason that is not blank".
- F4 (Minor; the caution is always shown and a test pinned a state the ranking cannot produce): the requirement says the caution stands while `inbound` has no `complete` state, and the test marks its fixture synthetic.
- F5 (Minor; the render had no fallback where the coverage cannot be computed): `topUnitCoverage` itself never throws; a failure is the Unknown form with the error's name, on check's report and on the page, and the requirement says so.

[Observed] The spec was rebuilt by its script for F1 (the advice's `terms`), F4 and F5, then over the v2.83 claim-ledger equality, so the adopted digest differs from the reviewed one, and no review has read the repaired bytes.
