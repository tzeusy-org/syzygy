# R-SHAPE-VOCABULARY-1 — syzygy-5dhm.57 shape vocabulary v2.64
Reviewed commit: e92c880c5246a1844193c2e69ca5e044beb82cb0
Verdict: CONFIRM WITH EXCEPTIONS
Scope: git diff 03a890309 e92c880c5246a1844193c2e69ca5e044beb82cb0 (24 files); proposed spec openspec/changes/dossier-shape-vocabulary/proposed/polaris-generation/spec.md SHA-256 22f487e539ae3a41753b2d3a4c65837a1cd572adc0473ab25be36538975a64b1

Reviewer: a fresh-context reviewer (Claude subagent), 2026-11-29. Worked in a detached snapshot worktree at the reviewed commit, with `npm ci` run inside it. It edited no tracked file; the two probes listed below were reverted, and `git status --short` was clean afterwards.

## What was run

All commands ran in the snapshot at e92c880c5.

1. `sha256sum openspec/changes/dossier-shape-vocabulary/proposed/polaris-generation/spec.md`: 22f487e5…a64b1. [Observed] It matches the brief.
2. `diff` of the v2.61 spec (`openspec/changes/dossier-changelog-timeline/proposed/polaris-generation/spec.md`) against the proposed spec. [Observed] There are six hunks: the title, the banner, two added paragraphs at lines 254–257, the Observable, Oracle and Falsifier lines at 2219–2222 (each gains a suffix), and four scenarios at 2496–2516.
3. `python3 docs/evidence/syzygy-5dhm-57/shape_vocabulary_inverse.py . <v2.61 spec>`: `inverse equals the predecessor: True`, `scenarios 361 365 prefix identical: True`. [Observed]
4. `npx tsx --conditions=source docs/evidence/syzygy-5dhm-57/shape_vocabulary_table_published.mts`: `rowsInCode 9, rowsPublished 9, sameRows true, legendOrderIsTypeOrder true`. [Observed]
5. `npx vitest run` on six files: `element-shapes.test.ts`, `system-model.test.ts`, `dossier-render-provider-golden.test.ts`, `walk.test.ts`, `view-level.test.ts` and `imports-corroboration.test.ts`. Result: 6 files passed, 160 tests passed. [Observed] The provider golden passes, so its bytes are unchanged.
6. `npm run typecheck`: exit 0. `python3 scripts/check_governance.py`: `22 OK, 17 WARN, 0 FAIL (39 checks)`, exit 0. [Observed]
7. `npm test` (the unit tier): `Test Files 254 passed (254)`, `Tests 6076 passed | 1 skipped (6077)`, exit 0. [Observed] Browser (e2e) tests were not run.
8. Mutation (rule 6): in `figureBox` (diagram-layout.ts), `shapeOutline(undefined, …)` was replaced by a literal `<rect … rx="9"/>`. The sweep `each node outline is exactly the table's outline at its bounds…` then failed: 1 failed, 6 passed. The file was restored. [Observed] The sweep kills an emitter that draws an off-table box.
9. Token-lint probe: element-shapes.ts was copied temporarily as `dossier-zz-probe.ts` and `dossier-style-tokens.test.ts -t 'keeps literal visual values'` was run. It passed, and the copy was removed. [Observed] SHAPE_CSS uses tokens only.
10. A geometry probe (a tsx script in the reviewer's scratch directory) drew a containment whose root group has `shape: 'hexagon'` and 1, 2, 4 or 8 children. It measured each child box's left edge against the hexagon's slanted side at the child's top and bottom y. Results: +1.36, +0.15, −0.75 and −1.32 px. [Observed]
11. Read the R11 section of docs/pursuits/2026-11-21b-vision-pursuit.md and RFC7-34 (`.syzygy/governance/contracts/rfcs/RFC-0007/rendering-and-surface.md`:241, located through DIRECTIVE-REGISTER.md).

## Acceptance criteria, in brief

- AC1/AC4 (one shape per type in every figure kind that draws a model element; each legend matches its figure). [Observed] Graph views and containments both draw from `shapeOfType(typeOf.get(id))` (dossier-site.ts:1018, 1088). Sequences and swimlanes draw no model element: their participants, lanes and steps are the figure's own objects (draft-schema.ts:486–492). The derived figure and the computed maps call `renderDiagramSvg` without a decoration (dossier-site.ts:1912, 1983), so they draw the box. The legend is computed from the same `shapeById` map (dossier-site.ts:1036, 1127). Exceptions: F2 and F4.
- AC2 (one table that every emitter and the legend read). [Observed] `ELEMENT_SHAPES`, `SHAPE_WORDS` and `shapeOutline` are in element-shapes.ts. All four emitters in diagram-layout.ts draw node outlines through `shapeOutline`. The only other `<rect` emitters outside tests are `edge-label`, `double-inner` and `lane-band` (diagram-layout.ts:558, 612, 757, 767). None of them is a node outline.
- AC3 (a test fails on an off-table shape; literal shapes per type; the legend lists exactly the shapes present). [Observed] Met. Run 8 kills the off-table mutant. Literals are in element-shapes.test.ts and system-model.test.ts. Coverage gaps are in F6.
- AC5 (golden byte-identical, no script, inert allow-list). [Observed] Met: run 5. Each outline and each legend sample passes `assertInertSvg` in the tests.
- AC6 (the spec matches the code). Mostly met. Divergences are in F1, F3 and F5.

## Findings

### F1 — Important — A `job` group in a containment draws its children across its own outline

[Observed] For a hexagon, element-shapes.ts:77–78 sets `const c = Math.min(14, width / 6, height / 2);`. The side therefore comes in 14 px at the group's top and bottom edges. Containment places children 12 px in from the group's left edge, with `CONTAINMENT_HEAD = 40` and `CONTAINMENT_FOOT = 12` (diagram-layout.ts:784–786). The hexagon's slanted side reaches x + 14 at the group's bottom edge, so as a group grows taller, a lower child's corner (12 px in, 12 px above the bottom) falls outside the side.

Run 10 measured the clearance as +0.15 px with 2 children (the 1.5 px strokes already overlap), −0.75 px with 4 and −1.32 px with 8. Any element may be a parent: system-model.ts places no type restriction on `parent`.

Clause, spec line 254: "Each shape lies inside the bounds the rounded box takes at that place, touching each of its four edges, so no layout, figure fit, walk box, zoom box or line moves." The bounds hold. What fails is the nesting that a containment exists to show: a child box crosses its parent's outline, and a reader sees two boxes overlapping, not one inside the other. No test draws a typed parent other than `system` with children.

Fix: cap the hexagon's inset below the containment's child inset when the group has children. For example, give `shapeOutline` the inset as a parameter, or use `c = Math.min(8, …)` for every hexagon. Then add a containment test that draws a `job` parent with eight children and asserts that every child corner lies inside the parent's outline.

### F2 — Minor — At phone width a containment shows its shape legend beside a form that draws no shapes

[Observed] A containment renders two forms: the drawing and `<ul class="figure-outline">` (dossier-site.ts:1148). Below the figure's width, `CONTAINMENT_QUERY_CSS` hides `.figure-drawing` and shows `.figure-outline` (dossier-site.ts:1842). The shape legend comes before the line-style legend and stays visible in both forms (dossier-site.ts:1127–1129). The outline list encodes line style through each item's left border (spec line 132), so the line-style legend still describes what the reader sees. Nothing in the outline encodes shape.

Clause, RFC7-34: "visual encodings are legended and mean exactly what the legend says". [Inferred] At phone width the shape legend describes shapes that are not on the screen.

Fix: either show the shape legend only with the drawing (wrap it, or hide it in the same `@container` rule), or name each group's shape or type in its outline item. State the choice in the spec.

### F3 — Minor — The new shape distinction is available only to pixels; no on-page text names an element's type

[Observed] A node's `<title>` reads `<label> (<epistemic>)` (diagram-layout.ts:495). Each item in the figure's "Read every component and relationship" list carries the label, mark and citations (dossier-site.ts:984), and no type. The legend samples are `aria-hidden="true"` (element-shapes.ts, `shapeLegend`). The type does reach `machine.json`'s model, which is unchanged.

Clause, RFC7-34 (rendering-and-surface.md:241): "Every such distinction is recoverable **without colour, position, or layout** — by label, text, or structure". [Inferred] "Such distinction" points at the epistemic and status distinctions before it, so this is not a strict breach. The RFC's own lead sentence, however, is "A distinction available only to pixels does not survive … a reader who cannot see it". Before v2.64 the type was not drawn; now a sighted reader can tell a store from a service in the figure, and a screen-reader reader of the same page cannot.

Fix (an agent adoption): add the type to each node's `<title>` and list item, for example `Db (store, inferred)`. Alternatively, record in the spec that the type is deliberately pixel-only on the page and recoverable from `machine.json`.

### F4 — Minor — A module-only figure has no shape legend, and across the dossier the rounded box carries two meanings

[Observed] `shapeLegend` returns `''` when every shape drawn is `box` (element-shapes.ts:126). The spec sets this down in so many words (line 257: "A figure that draws only the rounded box carries no shape legend, its meaning being the one every figure has had"), and its scenario "A figure of modules has no shape legend" pins it.

The binding text says "each figure's legend is generated from the shapes it uses". In a mixed figure the legend reads `Rounded box: a module`. A module-only figure, and every sequence, swimlane, derived figure and computed map on the same pages, draws the same rounded box, unlegended, for things that are not modules (participants, lanes, derived facts).

[Inferred] The design's reasons are sound: parity for migrated drafts without units, and the provider golden. Within a single figure the legend is accurate, so this is a reading of the binding text, not a code defect. The rule "the rounded box means a module" holds only where a legend says so.

Fix: make no code change. In the adoption row, record that the binding sentence was read this way and that the dossier is to be checked for the two-meaning box. Optionally, word the entry `Rounded box: a module (in this figure)`.

### F5 — Minor — The sentence that says each shape is one element is contradicted three sentences later

[Observed] Spec line 254 says "Each shape is one `<rect>` or `<path>` that the inertness check admits, a direct child of the element's `g.node` group". The same paragraph then describes the frame as "a `<path class="shape-frame">` … followed by the rounded box inside it". The code draws two elements for `frame` (element-shapes.ts, `case 'frame'`).

The paragraph is still decidable, but the first sentence is false for one of the nine shapes (rule 8: the clause is what binds).

Fix: write "Each shape is one `<rect>` or `<path>`, the frame's a `<path>` followed by a `<rect>`, each admitted by the inertness check and a direct child of …".

### F6 — Minor — The change claims mutation records that it does not contain, and one scenario limb is untested

[Observed] openspec/changes/dossier-shape-vocabulary/README.md:5 says "The build, inverse and table checks and the mutation runs are under `docs/evidence/syzygy-5dhm-57/`". tasks.md:6 ticks "Mutate each new predicate and its wiring, and record the runs." That directory holds four scripts (build, inverse, table_published and wire_reconciliation) and no mutation-run record. Rule 6, and the guardrail that a rule-6 record stores each mutant's `old`/`new` and its commit, therefore have nothing to check.

[Observed] Scenario "A migrated draft draws its types' shapes at the same bounds" (spec line 2511) says the migrated figure "legends both shapes and the rounded box". The test (system-model.test.ts:454) asserts the two shape classes and the two shapes' words, but not the `box` entry or `Rounded box: a module`.

[Observed] The emitter sweep reads each node's markup only up to its first `<text ` (element-shapes.test.ts, `outlines`). A shape element drawn after the label, alongside `called` or `note`, would escape it, and the double-border path (`decoration.double`) is not exercised.

Fix: commit the mutation runs as a JSON record, with each mutant's old and new fragments, outcome and commit, or remove the claim and untick the task. Add `box` to the scenario-3 assertion. Optionally, extend the sweep to cover the whole `g.node` and a base-decorated node.

### F7 — Minor — The legend's samples take two stroke colours on a hued page, and the token lint does not cover element-shapes.ts

[Inferred, from cascade reading; no browser run] `SHAPE_CSS`'s first rule, `svg path[class^="shape-"]{…stroke:var(--cyan)…}` (element-shapes.ts:134), styles the path samples in the legend, which sit outside `.diagram-scroll`. The `box` and `pill` samples are `<rect>`, so they take the local page's `svg rect{stroke:var(--accent)}` (dossier-site.ts:289). That rule exists so that "on a local page each takes the region's accent" (R-POLE-HUE-1). In a hued section, then, one legend draws the box and pill samples in the region's accent and the other seven in the fixed `--cyan`, and the frame sample mixes the two (a cyan frame around an accent box). Inside the drawing both selectors resolve to `--accent`, so the drawing is consistent.

[Observed] Separately, the token lint sweeps only files named `dossier-*.ts` (dossier-style-tokens.test.ts:337), so SHAPE_CSS is outside its population. Run 9 shows its current values are tokens, but nothing keeps them so.

Fix: use `stroke:var(--accent)` in the first SHAPE_CSS rule, matching the local `svg rect` rule. Bring element-shapes.ts into the lint's population, either by renaming it `dossier-element-shapes.ts` or by adding it to the list explicitly.

## Checked and not raised

- Dash-dot in place of a dashed frame. [Inferred] Sound. The binding's "dashed frame" would collide with Inferred's dashed line (`svg .inferred>path{stroke-dasharray:6 4}`, draft-preview.ts:19), which RFC7-34 makes a legended encoding. The design records the deviation (design.md, "The external system's frame is dash-dot"). The adoption row should name it.
- The frame never takes a marking's line style. [Observed] `svg .node>path.shape-frame` has specificity (0,2,2), which beats `svg .unknown>path` and `svg .inferred>path` at (0,1,2). Its `fill:none` follows `.diagram-scroll svg path[class^="shape-"]`, which has equal specificity, so source order makes `fill:none` win.
- The marking on the other shapes. [Observed] Each outline is a direct child of `g.node.<marking>`, so the `>path` and `>rect` dash rules apply.
- The exception paragraph for earlier byte-for-byte clauses (spec line 257). [Observed] Sixty-seven sentences outside the new text match a byte-parity predicate (`byte for byte|bytes (than|as) version|renders? (exactly )?as version|same bytes|keeps? (its|their) bytes|other bytes`). The ones that touch model figures are the "schema vN or earlier … exactly as version 2.x" clauses (lines 168, 284, 308, 318, 330, 354), the migration parity (line 146, including "its other bytes differ only in …", which the exception's "shape rule left out" covers) and the Falsifier's "a v17 draft renders other bytes than version 2.53 gives it". All of them fall within the exception's wording; the current schema is v19, so v12–v17 are earlier schemas. One loosely covered edge: line 106, "a draft holding no `imports` edge renders byte for byte as before", is not tied to an earlier schema. [Inferred] Its intent is covered.
- Walk and zoom layers. [Observed] They are positioned from layout boxes, not outlines. walk.test.ts and view-level.test.ts now read bounds through `outlineBox` and pass.
- The page carries the shape rules only where a shape legend renders. [Observed] `shapePages` is added only when `shapes !== ''`, after the drawing passes inertness, and no return follows that would replace the figure with a notice (dossier-site.ts:1036–1053, 1127–1150).
