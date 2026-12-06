# One shape per kind of thing in every figure

## Why

[Observed] Pursuit move R11 (`docs/pursuits/2026-11-21b-vision-pursuit.md`, bead syzygy-5dhm.11) found that every dossier figure draws every element as the same rounded box, so a reader cannot tell a store from a service or an external system from the project's own code without reading each label. Its binding text: "Every figure kind draws from one shape vocabulary keyed by element type (a store is a cylinder, an external system a dashed frame), and each figure's legend is generated from the shapes it uses."

## Change

[Inferred] Amend REQ-polaris-generation-034 in full. One table maps each of the nine model element types to one shape. Every figure emitter draws a box's outline through that table, so a graph view and a containment draw an element of a type in the same shape, and no emitter can draw a shape the table does not hold. A figure that draws any shape but the plain rounded box carries a shape legend, generated from the table for exactly the shapes it draws. Each shape fits the rounded box's bounds, so no layout moves. A figure that draws no model element, a figure of modules alone and every provider-mode render keep their bytes. REQ-polaris-generation-033 and REQ-polaris-generation-035 are not amended.
