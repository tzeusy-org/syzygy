# Design

## One table, read by every emitter

[Inferred] `apps/three-surface-poc/src/polaris-generation/dossier-element-shapes.ts` holds the table (type to shape, shape to legend words) and `shapeOutline`, the one function that draws a box's outline. The four emitters in `diagram-layout.ts` (graph, containment, sequence, swimlane) each call it where they drew a literal `<rect rx="6">`, so a figure cannot draw a box the table does not hold, and the legend is generated from the same table. The test `dossier-element-shapes.test.ts` draws every emitter and fails on any node outline that is not the table's outline at its own bounds.

## Shapes that keep the layout and the marking

[Inferred] Every shape lies inside the bounds the rounded box took, so layout, figure fit, walk and zoom boxes do not move, and every outline is a `<rect>` or `<path>` that the inertness allow-list already admits; no attribute or element is added to it. The line style (solid, dashed, dotted) stays the marking's: an outline is a direct child of its `g.node`, which the marking rules already select.

## The external system's frame is dash-dot, not dashed

[Inferred] The R11 text says "an external system a dashed frame", but a dashed line already means Inferred in every figure (RFC7-34 legends it). Drawing the frame dashed would make an Observed external system read as Inferred. The frame is therefore dash-dot, a pattern no marking uses, and it claims nothing; the box inside it carries the marking. The legend says so in its words: "Box in a dash-dot frame: an external system".

## Which figures carry a shape legend

[Inferred] A figure that draws only the rounded box carries no shape legend: the rounded box is what every figure has drawn, sequences and swimlanes and figures of no model included, and a legend entry there would change the bytes of every older draft for no new meaning. Once a figure draws any other shape, its legend lists every shape it draws, the rounded box among them. This keeps a draft migrated from schema v11 or earlier with no unit byte for byte, and keeps the provider golden.

## Earlier byte-for-byte clauses

[Inferred] Several earlier clauses state that a draft of an earlier schema, a migrated draft or a view's expansion renders byte for byte as before. A model element now takes its type's shape, so those clauses hold with each outline read as its bounds and the shape legend left out; the requirement states that one exception once, as version 2.33 states its own. The migration parity tests compare figures that way (`figure-outline.testkit.ts`).

## Where a containment's shape legend sits

[Inferred] A containment renders two forms, the drawing and an outline list for narrow screens, and the outline draws no shape. Its shape legend therefore sits inside the forms box, after the drawing, and a container rule hides it with the drawing wherever the outline shows (review 1, F2). A graph figure has one form, so its shape legend sits directly before its line-style legend.

## The type is drawn, not written

[Inferred] The shape adds a reading for a sighted reader; the page text does not name an element's type (each node's `<title>` and list item keep their words), and `machine.json`'s `model` member keeps each type. Before this version no page showed the type at all, so nothing a reader could recover is lost; writing the type into the list items and titles would change the text of every figure of every model draft, and is left for a later change (review 1, F3).

## The overview architecture hero keeps its own encoding

[Inferred] The schema v29 overview architecture hero (version 2.89) already draws each box with a sketch outline and writes its operating type beside a glyph, in a vocabulary of its own. Giving those boxes a second, typed shape would encode the type twice, in two vocabularies that do not agree (`worker`, `cache` and `database` are not model element types). The hero keeps its sketch outline and glyph and carries no shape legend; a test pins it (`render.test.ts`).

## Shapes that hold a group's children

[Observed] A hexagon's sides come in at most 8 px, inside the 12 px at which a containment sets a group's children; at 14 px a tall group's lower children crossed its sides (review 1, F1). A test draws hexagon and cut-corner groups of 1, 2, 4 and 8 children and checks each child at least 2 px clear of its parent's sides.
