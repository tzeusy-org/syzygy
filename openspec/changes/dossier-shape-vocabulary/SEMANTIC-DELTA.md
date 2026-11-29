# REQ-polaris-generation-034 shape vocabulary semantic delta

## Predecessor

[Observed] REQ-polaris-generation-034 v2.64, the HTML figure kinds (syzygy-3efd.62, A-357), at `097ecacab9b66bafe59fb8071b8767adf9f5535d`, `openspec/changes/dossier-html-figure-kinds/proposed/polaris-generation/spec.md`, SHA-256 `1d0d59b21a8b20772f4ba7d31ff764ca3d7c2967a1a913a81fc8e753ea9b46e8`, 386 scenario headings. It is the effective REQ-034 on `origin/main`. This change was built as 2.64 over v2.61 (the changelog timeline) and reviewed so; when main took 2.64 for the HTML figure kinds it was renumbered 2.81 and rebuilt over that version by the same script, with one sentence added: a record, stack, timeline or matrix figure draws no box and so no shape. The HTML figure kinds draw page text, not SVG boxes, so they cover no part of this change.

## Amended in place

- The title and the banner paragraph name version 2.81, its predecessor and its tag.
- The event-response form's Observable, Oracle and Falsifier lines each gain one sentence for the shape vocabulary; their predecessor bytes are kept as each line's prefix.

## Added

- Two paragraphs immediately after the release timeline page paragraph: the shape table (nine element types, each to one shape, its class name and its legend words), the bounds and marking each shape keeps, the dash-dot frame, the figures that keep the rounded box; and the shape legend, the pages that carry the shape rules, and the one exception to the earlier byte-for-byte clauses.
- Four scenarios immediately after the last scenario: one shape per type in a graph view and a containment; a figure of modules with no shape legend; a migrated draft drawing its types' shapes at the same bounds; and figures of no model and the provider mode keeping their bytes. The proposed requirement has 390 scenarios; the 386 predecessor scenarios are byte-identical.

## Carried and reversed

[Observed] `docs/evidence/syzygy-5dhm-57/shape_vocabulary_build_spec.py` builds the proposed text from the predecessor's bytes; `docs/evidence/syzygy-5dhm-57/shape_vocabulary_inverse.py` removes its additions, restores the title and banner and recovers the predecessor exactly; `docs/evidence/syzygy-5dhm-57/shape_vocabulary_table_published.mts` checks that the renderer's table is published row for row. The warrants are the predecessor's. No finding, brief, schema, gate, `machine.json` or provider-mode byte changes; an operator-agent figure that draws a model element of a type other than `module` changes its box's outline and gains a shape legend, and its page gains the shape rules. REQ-polaris-generation-033 and REQ-polaris-generation-035 are not amended.
