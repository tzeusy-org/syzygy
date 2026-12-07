# Dossier salience ranking 2.80

## Patterns

- `syzygy-5dhm-77/R-SALIENCE-.*-RAW\.md`

## What was under review

[Observed] The MODIFIED REQ-polaris-generation-034, then numbered version 2.63 over the v2.56 code excerpts errata (rebuilt as 2.80 over the v2.65 reading depth after review, its additions unchanged but for the page's place), in `openspec/changes/archive/polaris-v1/dossier-salience/` (rule `salience-rank` v1, the render's `salience` member and `reference/salience.html`; bead syzygy-5dhm.77, pursuit move R19 slice 1), its implementation, evidence scripts and reconciler wiring, bound by the commit in the raw's head (proposed spec SHA-256 `31f77752db625de238fa55a6c2d7c9ac2fdd08388210bad2bc9ba8fd2314c634`). The adoption row A-360, status route, index row and tag were written after the review. The review establishes no adoption.

## Last verdict of record, and where the findings landed

[Observed] Review 1 records `REVISE` (`syzygy-5dhm-77/R-SALIENCE-1-RAW.md:3`) with ten findings.

- F1 (Important; `npm run typecheck` failed on a cast in `salience.test.ts`): the cast is gone; the test reads the fact list it built.
- F2 (Important; CG-1b read the scenarios' fixture paths as paths in this repository): the builder writes them bare; `check_governance.py` has 0 FAIL over the rebuilt text.
- F3 (Important; a repository with no `.ts` file showed 0 in every inbound cell, and `complete` was reachable from the member's own language list): the inbound term is `unknown`, every value null, where the import rules scanned no file, and otherwise always `partial`, each value written `at least <n>`; the `complete` predicate is gone from code and text, and `importFactsOfRecord` carries the member's `scanned` count instead. The corroboration test pins the new field.
- F4 (Important; mutation runs and revert trial claimed but absent): the code mutation run, the wiring mutation run and the revert trial are now under `docs/evidence/syzygy-5dhm-77/`.
- F5 (a name the value checks refused left the tests term `complete`): `valuesLeftOut` makes it `partial`, in code, text and a test.
- F6 (a null cell's reason ignored its term's state): the cell takes its term's reason.
- F7 (the files term's partial sentence): the requirement now gives `files` its own words (some counts Unknown, each adding nothing).
- F8 (test gaps): the tautology is replaced by a byte comparison with a render holding no member; `render.test.ts` pins the member a real render computes; the one-edge test changes one fact.
- F9 (inbound blind within a top-level directory): stated on the page note, in the requirement and in design.md; not otherwise changed.
- F10 (the banner read as bound): it now opens "binds nothing until its agent adoption row".

[Observed] The spec was rebuilt by its script for F2, F3, F5 to F7, F9 and F10, then rebuilt as 2.80 over the v2.65 reading depth, so the adopted digest differs from the reviewed one, and no review has read the repaired bytes.
