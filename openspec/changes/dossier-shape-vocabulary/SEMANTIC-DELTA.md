# REQ-polaris-generation-034 shape vocabulary semantic delta

## Predecessor

[Observed] REQ-polaris-generation-034 v2.84, the top-unit coverage (syzygy-5dhm.78, A-363), at `eaa8efb464cc472df311027b6a1c3a2979e218ef`, `openspec/changes/dossier-top-unit-coverage/proposed/polaris-generation/spec.md`, SHA-256 `ae5dd4dc1846aa9ff8c0bb1595eacc32bf5e9b074bec5ca0da9b6f07bb9cbebe`, 432 scenario headings. It is the effective REQ-034 on `origin/main`. This change was built as 2.64 over v2.61 (the changelog timeline) and reviewed so; it was renumbered 2.81 and rebuilt over the v2.64 HTML figure kinds, then renumbered 2.86 and rebuilt over the v2.84 top-unit coverage, by the same script. Two sentences were added in those rebuilds: a record, stack, timeline or matrix figure draws no box and so no shape, and a state figure (version 2.67), which carries no view, keeps the rounded box. Neither the HTML figure kinds nor the state figures cover any part of this change: neither draws a model element.

## Amended in place

- The title and the banner paragraph name version 2.86, its predecessor and its tag.
- The event-response form's Observable, Oracle and Falsifier lines each gain one sentence for the shape vocabulary; their predecessor bytes are kept as each line's prefix.

## Added

- Two paragraphs immediately after the release timeline page paragraph: the shape table (nine element types, each to one shape, its class name and its legend words), the bounds and marking each shape keeps, the dash-dot frame, the figures that keep the rounded box; and the shape legend, the pages that carry the shape rules, and the one exception to the earlier byte-for-byte clauses.
- Four scenarios immediately after the last scenario: one shape per type in a graph view and a containment; a figure of modules with no shape legend; a migrated draft drawing its types' shapes at the same bounds; and figures of no model and the provider mode keeping their bytes. The proposed requirement has 436 scenarios; the 432 predecessor scenarios are byte-identical.

## Carried and reversed

[Observed] `docs/evidence/syzygy-5dhm-57/shape_vocabulary_build_spec.py` builds the proposed text from the predecessor's bytes; `docs/evidence/syzygy-5dhm-57/shape_vocabulary_inverse.py` removes its additions, restores the title and banner and recovers the predecessor exactly; `docs/evidence/syzygy-5dhm-57/shape_vocabulary_table_published.mts` checks that the renderer's table is published row for row. The warrants are the predecessor's. No finding, brief, schema, gate, `machine.json` or provider-mode byte changes; an operator-agent figure that draws a model element of a type other than `module` changes its box's outline and gains a shape legend, and its page gains the shape rules. REQ-polaris-generation-033 and REQ-polaris-generation-035 are not amended.
