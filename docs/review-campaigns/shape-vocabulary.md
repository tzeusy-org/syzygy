# Dossier shape vocabulary 2.108

## Patterns

- `syzygy-5dhm-57/R-SHAPE-VOCABULARY-.*-RAW\.md`

## What was under review

[Observed] The MODIFIED REQ-polaris-generation-034 version 2.81 (numbered 2.64 and built over the v2.61 changelog timeline when reviewed; after review renumbered 2.81 over the v2.64 HTML figure kinds, 2.86 over the v2.84 top-unit coverage, 2.81 again over the v2.97 dossier review reports, with the v29 overview architecture hero's exception added; then 2.103 over v2.100, v2.101 and v2.102, 2.105 over v2.102 and v2.104, and, each number having been taken on main in turn, 2.108 over the v2.105 prose measures and the v2.106 benchmark scorecard) in `openspec/changes/archive/polaris-v1/dossier-shape-vocabulary/` (one shape vocabulary keyed by model element type and a shape legend generated from the shapes each figure draws; bead syzygy-5dhm.57), its implementation and evidence scripts, bound by the commit in the raw's head. The reconciler wiring and the adoption row A-365 did not exist at the reviewed commit. The review establishes no adoption.

## Last verdict of record, and where the findings landed

[Observed] Review 1 records `CONFIRM WITH EXCEPTIONS` (`syzygy-5dhm-57/R-SHAPE-VOCABULARY-1-RAW.md:3`) with seven findings.

- F1 (Important; a hexagon group's lower children crossed its sides): the hexagon's inset is at most 8 px, inside the 12 px child inset; the requirement states it, and a test checks hexagon and cut-corner groups of 1, 2, 4 and 8 children 2 px clear.
- F2 (a containment's shape legend stayed visible beside the outline form, which draws no shape): the legend sits in the forms box after the drawing and hides with it; the requirement and a scenario state the placement, and a render test pins it.
- F3 (no page text names an element's type): disclosed, not changed: the requirement says the type is drawn and legended, not written, and `machine.json` keeps it; writing it into titles and list items is a later change.
- F4 (a module-only figure has no shape legend, so the rounded box is legended only where another shape appears): kept as designed and recorded in the adoption row.
- F5 (the sentence calling each shape one element was false for the frame): reworded.
- F6 (no mutation record; one scenario limb untested; the sweep stopped at a node's first text): the mutation runs are recorded under `docs/evidence/syzygy-5dhm-57/`; the migration test asserts `Rounded box: a module`; the sweep reads each node group's whole content and covers a base element's double border.
- F7 (legend path samples stroked cyan beside accent rects; the token lint did not cover the module): the path rule strokes `var(--accent)`, and the module is renamed `dossier-element-shapes.ts`, inside the lint's population.

[Observed] The spec was rebuilt by its script for F1, F2, F3, F5 and F6, so the adopted digest differs from the reviewed one, and no review has read the repaired bytes.

[Observed] Rule-6 run 1 (`docs/evidence/syzygy-5dhm-57/shape-vocabulary-mutants-run1-2026-11-29.json`) killed 22 of 22 table, legend and wiring mutants at the repaired head, before the renumbering, which changed only version words in those files. The reconciler wiring mutants (`docs/evidence/syzygy-5dhm-57/shape-vocabulary-reconcile-mutation-2026-11-29.json`) killed 11 of 12 under `--check`; the survivor drops this row's filter from its predecessor's selftest cases (the HTML figure kinds' at that run), which run only under `--selftest`, so this harness cannot kill it.

[Observed] At 2.81 over v2.97, rule-6 run 2 (`docs/evidence/syzygy-5dhm-57/shape-vocabulary-mutants-run2-2026-12-06.json`) killed 23 of 23 code mutants, the architecture hero mutant among them, and the reconciler wiring mutants (`docs/evidence/syzygy-5dhm-57/shape-vocabulary-reconcile-mutation-run2-2026-12-06.json`) killed 12 of 12 under `--check` and the counter. The rebuilt bytes and the hero exception have had no review.

[Observed] At 2.108 over v2.106 (adopted in A-425, landed in #1158), the reconciler wiring mutants (`docs/evidence/syzygy-5dhm-57/shape-vocabulary-reconcile-mutation-run10-2026-12-07.json`) killed 12 of 12. The rebuilds after 2.64 and the overview architecture hero exception were not reviewed; the code mutants (run 2) ran at 2.81, and the code is unchanged since but for version words.
