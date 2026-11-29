# REQ-polaris-generation-034 shape vocabulary semantic delta

## Predecessor

[Observed] REQ-polaris-generation-034 v2.61, the changelog timeline (syzygy-5dhm.47, A-341), at `4af933f3d0fd48956606549b9fe41c9d27594552`, `openspec/changes/dossier-changelog-timeline/proposed/polaris-generation/spec.md`, SHA-256 `966a7b74757a391f347842e24f5a03de4cd0dca3cf675cceb506aab14de8ee3a`, 361 scenario headings. It is the effective REQ-034 on `origin/main`.

## Amended in place

- The title and the banner paragraph name version 2.64, its predecessor and its tag.
- The event-response form's Observable, Oracle and Falsifier lines each gain one sentence for the shape vocabulary; their predecessor bytes are kept as each line's prefix.

## Added

- Two paragraphs immediately after the release timeline page paragraph: the shape table (nine element types, each to one shape, its class name and its legend words), the bounds and marking each shape keeps, the dash-dot frame, the figures that keep the rounded box; and the shape legend, the pages that carry the shape rules, and the one exception to the earlier byte-for-byte clauses.
- Four scenarios immediately after the last scenario: one shape per type in a graph view and a containment; a figure of modules with no shape legend; a migrated draft drawing its types' shapes at the same bounds; and figures of no model and the provider mode keeping their bytes. The proposed requirement has 365 scenarios; the 361 predecessor scenarios are byte-identical.

## Carried and reversed

[Observed] `docs/evidence/syzygy-5dhm-57/shape_vocabulary_build_spec.py` builds the proposed text from the predecessor's bytes; `docs/evidence/syzygy-5dhm-57/shape_vocabulary_inverse.py` removes its additions, restores the title and banner and recovers the predecessor exactly; `docs/evidence/syzygy-5dhm-57/shape_vocabulary_table_published.mts` checks that the renderer's table is published row for row. The warrants are the predecessor's. No finding, brief, schema, gate, `machine.json` or provider-mode byte changes; an operator-agent figure that draws a model element of a type other than `module` changes its box's outline and gains a shape legend, and its page gains the shape rules. REQ-polaris-generation-033 and REQ-polaris-generation-035 are not amended.
