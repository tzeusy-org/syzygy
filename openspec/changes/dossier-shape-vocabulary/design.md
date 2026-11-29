# Design

## One table, read by every emitter

[Inferred] `apps/three-surface-poc/src/polaris-generation/element-shapes.ts` holds the table (type to shape, shape to legend words) and `shapeOutline`, the one function that draws a box's outline. The four emitters in `diagram-layout.ts` (graph, containment, sequence, swimlane) each call it where they drew a literal `<rect rx="6">`, so a figure cannot draw a box the table does not hold, and the legend is generated from the same table. The test `element-shapes.test.ts` draws every emitter and fails on any node outline that is not the table's outline at its own bounds.

## Shapes that keep the layout and the marking

[Inferred] Every shape lies inside the bounds the rounded box took, so layout, figure fit, walk and zoom boxes do not move, and every outline is a `<rect>` or `<path>` that the inertness allow-list already admits; no attribute or element is added to it. The line style (solid, dashed, dotted) stays the marking's: an outline is a direct child of its `g.node`, which the marking rules already select.

## The external system's frame is dash-dot, not dashed

[Inferred] The R11 text says "an external system a dashed frame", but a dashed line already means Inferred in every figure (RFC7-34 legends it). Drawing the frame dashed would make an Observed external system read as Inferred. The frame is therefore dash-dot, a pattern no marking uses, and it claims nothing; the box inside it carries the marking. The legend says so in its words: "Box in a dash-dot frame: an external system".

## Which figures carry a shape legend

[Inferred] A figure that draws only the rounded box carries no shape legend: the rounded box is what every figure has drawn, sequences and swimlanes and figures of no model included, and a legend entry there would change the bytes of every older draft for no new meaning. Once a figure draws any other shape, its legend lists every shape it draws, the rounded box among them. This keeps a draft migrated from schema v11 or earlier with no unit byte for byte, and keeps the provider golden.

## Earlier byte-for-byte clauses

[Inferred] Several earlier clauses state that a draft of an earlier schema, a migrated draft or a view's expansion renders byte for byte as before. A model element now takes its type's shape, so those clauses hold with each outline read as its bounds and the shape legend left out; the requirement states that one exception once, as version 2.33 states its own. The migration parity tests compare figures that way (`figure-outline.testkit.ts`).
