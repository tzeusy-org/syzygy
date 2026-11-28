# Dossier HTML figure kinds — version 2.62

[Inferred] Candidate agent-decided change under VIS-4 as amended by GOVERNANCE-SIMPLIFICATION-D10, built over hero Poles 2.59 (design D1).

## Why

- [Observed] Bead syzygy-3efd.62 (pursuit 2026-11-21, Q6 S4) asks for four figure kinds that render as HTML, not SVG: a record or byte layout, a stack, a timeline and a comparison matrix. They must reflow on a phone, keep their text selectable, carry no script, pass the figure lint at 1440 and 390 px, and give a matrix header cells a screen reader can follow.
- [Observed] Every figure kind today is an SVG drawing: the six graph kinds, the sequence and swimlane of version 2.5 and the containment of 2.23. The last three add an HTML phone form, but only as a fallback below their drawing's width. Tabular and ordered material, such as a header layout or a comparison, reads better as text than as boxes, and a drawing of it either scrolls sideways or shrinks its text on a phone.

## What changes

[Observed] One MODIFIED requirement, REQ-polaris-generation-034 ("Agent brief and mechanically checked draft"), with its complete text in `proposed/polaris-generation/spec.md`. Five paragraphs after the hero Poles of 2.59:

- draft schema v20 and its four kinds (design D2, D3);
- the findings: the `figure-kind` rule over the four, a matrix row's cell count, and the earlier schemas' `field-version` (D4);
- the render: ordered lists and a table, the narrow form, figure fit and the machine form (D5, D6);
- brief v28 (D7);
- the earlier schemas (D7).

Seven scenarios are added (D7). REQ-034 goes from 357 to 364 scenarios.

## Non-goals

[Inferred] Left out:
- any script, and any drawing for the four kinds;
- the four as a hero, a walk's figure, a view or a base map, and zoom links or regions on them;
- figure advice (thin and duplicate figures) over the four;
- proportional field widths in a record: a field's size is in its label;
- any provider-mode byte.
