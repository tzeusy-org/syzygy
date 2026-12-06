# REQ-polaris-generation-034 shape vocabulary semantic delta

## Predecessor

[Observed] REQ-polaris-generation-034 v2.97, the dossier review reports (A-392), at `737b2d4dd6a65662a41fb1506f48c2827c9ba779`, `openspec/changes/dossier-review-reports/proposed/polaris-generation/spec.md`, SHA-256 `59de260a28876de11abb700ea53935985f178e1d91424e238e3834f7f7a7bf43`. That file carries two MODIFIED requirements, 034 and 035; only 034 (587 scenario headings) is carried here, cut at the 035 heading, and 035 is not amended. It is the effective REQ-034 on `origin/main` at `91277459f3efe4a8803c45533fc13311a894c22d`. This change was built as 2.64 over v2.61 (the changelog timeline) and reviewed so; it was renumbered 2.81 over the v2.64 HTML figure kinds, then 2.86 over the v2.84 top-unit coverage, and, 2.86 having been taken by the figure accessibility amendment (A-379), is now 2.81 again, rebuilt over v2.97 by the same script. Three sentences were added in those rebuilds: a record, stack, timeline or matrix figure draws no box and so no shape; a state figure (version 2.67), which carries no view, keeps the rounded box; and the overview architecture hero of a schema v29 draft (version 2.89) keeps its sketch outline and type glyph and carries no shape legend, with one scenario for it. That hero already marks each box's operating type by a glyph and a caption, in a vocabulary of its own (service, daemon, worker, cache, database and others), so it is left as it is rather than given a second, conflicting encoding.

## Amended in place

- The title and the banner paragraph name version 2.81, its predecessor and its tag.
- The event-response form's Observable, Oracle and Falsifier lines each gain one sentence for the shape vocabulary; their predecessor bytes are kept as each line's prefix.

## Added

- Two paragraphs immediately after the release timeline page paragraph: the shape table (nine element types, each to one shape, its class name and its legend words), the bounds and marking each shape keeps, the dash-dot frame, the figures that keep the rounded box; and the shape legend, the pages that carry the shape rules, and the one exception to the earlier byte-for-byte clauses.
- Five scenarios immediately after the last scenario of 034: one shape per type in a graph view and a containment; a figure of modules with no shape legend; a migrated draft drawing its types' shapes at the same bounds; figures of no model and the provider mode keeping their bytes; and the overview architecture hero keeping its sketch outline. The proposed requirement has 592 scenarios; the 587 predecessor scenarios are byte-identical.

## Carried and reversed

[Observed] `docs/evidence/syzygy-5dhm-57/shape_vocabulary_build_spec.py` builds the proposed text from the predecessor's bytes; `docs/evidence/syzygy-5dhm-57/shape_vocabulary_inverse.py` removes its additions, restores the title and banner and recovers the predecessor's 034 exactly; `docs/evidence/syzygy-5dhm-57/shape_vocabulary_table_published.mts` checks that the renderer's table is published row for row. The warrants are the predecessor's. No finding, brief, schema, gate, `machine.json` or provider-mode byte changes; an operator-agent figure that draws a model element of a type other than `module` changes its box's outline and gains a shape legend, and its page gains the shape rules. REQ-polaris-generation-033 and REQ-polaris-generation-035 are not amended.
