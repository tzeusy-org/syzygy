# REQ-polaris-generation-034 shape vocabulary semantic delta

## Predecessor

[Observed] REQ-polaris-generation-034 v2.104, the dossier house style (A-421), at `79cd00aca1789c34d74ecb7d1f6f624ace101cf5`, `openspec/changes/dossier-house-style/proposed/polaris-generation/spec.md`, SHA-256 `268c247e72c75a6e9b3b90f4c982afb692935857474b630d5983560d93b09cfb`, 610 scenario headings. It is the effective REQ-034 on `origin/main` at `9395dfec1`. This change was built as 2.64 over v2.61 (the changelog timeline) and reviewed so; it was renumbered 2.81 over the v2.64 HTML figure kinds, then 2.86 over the v2.84 top-unit coverage, and, 2.86 having been taken by the figure accessibility amendment (A-379), 2.81 again over v2.97, then 2.103 over v2.100, v2.101 and v2.102; the session-usage model label (A-420) having taken 2.103, it is 2.105, rebuilt by the same script over v2.102 and now over v2.104. Three sentences were added in those rebuilds: a record, stack, timeline or matrix figure draws no box and so no shape; a state figure (version 2.67), which carries no view, keeps the rounded box; and the overview architecture hero of a schema v29 draft (version 2.89) keeps its sketch outline and type glyph and carries no shape legend, with one scenario for it. That hero already marks each box's operating type by a glyph and a caption, in a vocabulary of its own (service, daemon, worker, cache, database and others), so it is left as it is rather than given a second, conflicting encoding.

## Amended in place

- The title and the banner paragraph name version 2.105, its predecessor and its tag.
- The event-response form's Observable, Oracle and Falsifier lines each gain one sentence for the shape vocabulary; their predecessor bytes are kept as each line's prefix.

## Added

- Two paragraphs immediately after the release timeline page paragraph: the shape table (nine element types, each to one shape, its class name and its legend words), the bounds and marking each shape keeps, the dash-dot frame, the figures that keep the rounded box; and the shape legend, the pages that carry the shape rules, and the one exception to the earlier byte-for-byte clauses.
- Five scenarios immediately after the last scenario of 034: one shape per type in a graph view and a containment; a figure of modules with no shape legend; a migrated draft drawing its types' shapes at the same bounds; figures of no model and the provider mode keeping their bytes; and the overview architecture hero keeping its sketch outline. The proposed requirement has 615 scenarios; the 610 predecessor scenarios are byte-identical.

## Carried and reversed

[Observed] `docs/evidence/syzygy-5dhm-57/shape_vocabulary_build_spec.py` builds the proposed text from the predecessor's bytes; `docs/evidence/syzygy-5dhm-57/shape_vocabulary_inverse.py` removes its additions, restores the title and banner and recovers the predecessor exactly; `docs/evidence/syzygy-5dhm-57/shape_vocabulary_table_published.mts` checks that the renderer's table is published row for row. The warrants are the predecessor's. No finding, brief, schema, gate, `machine.json` or provider-mode byte changes; an operator-agent figure that draws a model element of a type other than `module` changes its box's outline and gains a shape legend, and its page gains the shape rules. REQ-polaris-generation-033 and REQ-polaris-generation-035 are not amended.
