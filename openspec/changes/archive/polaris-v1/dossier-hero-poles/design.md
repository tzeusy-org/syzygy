# Design — hero Poles (version 2.59)

[Inferred] This is version 2.59 of REQ-polaris-generation-034, for syzygy-3efd.61.

- It is drafted on `agent/syzygy-3efd.61-spec`, first over walk coverage 2.58 (`dossier-walk-coverage`, row A-351). This branch started from `068aac1b6`, merged the rebound 2.58 at `7a22204cd`, and merged it again, as repaired, at `ae8857812`. On 2026-11-29 main landed changelog timeline 2.61 (A-341) and cliffs 2.62 (A-343), both over 2.58 in the REQ-034 chain, so the branch merged main again and this version is rebuilt over cliffs 2.62 (`dossier-cliffs`, tag `polaris-dossier-cliffs-v2.62`).
- Its code is on `agent/syzygy-3efd.61`, from main. It was pushed after the review read this package; it is aligned to the repaired text in a later commit on that branch.

## D1. The version label, the predecessor and the numbers

- [Observed] When this version was numbered, REQ-034 versions above main ran to 2.58 (A-351, then on `agent/syzygy-3efd.34-spec`). On 2026-11-29 a sweep of every origin ref for a spec preamble "Candidate version 2.59" or later found 2.60 on `agent/syzygy-5dhm.116` and 2.61 on `agent/syzygy-5dhm.47`, and none for 2.59. The highest adoption row on any ref was A-352.
  - So this change takes 2.59, row A-353 and tag `polaris-dossier-hero-poles-v2.59`.
- [Observed] The predecessor is now cliffs 2.62, hashing to `df9fae7ddbaaea1214f3e2a44986dfe795ed13cc33ad845c6efae5d5d3066319`. Before the rebuild it was 2.58, hashing to `593f3d09fc27399666b4a9bf314b2fb57d2afb6523b0326b32f565e658b6e7a2` as repaired under its review 1 (merged at `fa007f25d`), and before that `2164887046e4b9dfb5124315869c20f3e500bd54615ec8c7cccd98c9a6cde5d4`. 2.61 and 2.62 add no check finding, schema or brief, so every sentence of this version reads as it did over 2.58; the four that named version 2.58's findings name 2.62's, the same set. If the predecessor is rebound, this version is rebound the same way: the build script's four predecessor constants, the delta script's `PRED`, the checker's `HPOLE_SUBJECTS` digest, `hpole_binding` and `hpole_delta`, and the counter's chain.
- [Observed] REQ-034 goes from 369 scenarios to 378, and Polaris from 693 to 702 (over 2.58 it was 353 to 362 and 677 to 686; four scenarios at first, four more from the R-HEROPOLES-SPEC-1 repair, and one for the graph-kind reading, D8).
- [Inferred] Placement: the six paragraphs follow the last paragraph of 2.54's code excerpts, the paragraphs of the latest draft schema, so each schema's paragraphs stay in schema order.

## D2. Schema v19 and `hero.regions`

- [Inferred] On the hero, not on the Poles: a region names the Pole, so a region naming a missing Pole is the refusal the bead asks for, and the hero stays the one place that says what its picture maps.
- [Inferred] A Pole is named by its `label`. A Pole has no identity (v4 gives it a label and a section list), and adding one would move every Pole of every v19 draft. A label two Poles share is refused, so the reference is never ambiguous.
- [Inferred] An element is named by identity, as a walk step names one: a node, a view's selected element or a node of its expansion. A base element has no identity and is Syzygy's, so it is never a region.
- [Inferred] The schema document admits any value at `$.hero.regions`, as v16 does for `walk`, so every failure of form is one `hero` finding with a fixed detail rather than generic `schema` findings.
- [Inferred] 2.57's screening already reads `element` as an identity member, so a secret-shaped region element is withheld as any identity is. A Pole label is rendered by the Pole map already; no detail quotes one.

## D3. The findings

- [Inferred] The element checks run only where the hero's `figure` resolves to a graph diagram, since otherwise 2.20's findings already stand at `$.hero.figure` and there is no drawing to name a node in. The Pole checks run whatever `figure` names: a missing Pole is wrong on its own.
- [Inferred] Each finding's kind is stated with it. `unresolved-reference` for a name that resolves to nothing, as 2.20 and 2.40 use it: an element the hero does not draw, and a label no Pole carries. `hero` for the rest: the malformed list, a second region for one element, and a label two Poles carry. `<element>` and `<identity>` follow 2.56's rule for a draft identity in a detail.
- [Inferred] Order: per region, in list order, its `element` finding then its `pole` finding, as the code reports them.
- [Inferred] Place: after every 2.62 finding (2.58's; 2.61 and 2.62 add none) but 2.57's identity-screening findings, which stay last as 2.57 states, so no earlier finding moves and the two clauses agree.
- [Inferred] A label matches code unit for code unit, with no Unicode normalization, as every identity comparison in this requirement does.

## D4. The render

- [Inferred] Through the layer of 2.40 and 2.50: the `zoom-only` wrapper, since a hero never has a walk (a walk's figure is homed where the walk is, a hero on the overview). The drawing keeps every byte; the SVG stays inert.
- [Observed] The hue is the renderer's existing per-Pole hue: six hues by the Pole's place in the Pole list (`HUES = 6` in `dossier-site.ts`), none after the sixth.
- [Inferred] Colour is never the only carrier: the box shows the Pole's name, the link's accessible name says "<label>, explained in <pole>", and the list item gains "Explained in <pole>".
- [Inferred] `<href>` is the Pole map's own link for that Pole, so a why-only Pole lands on the why section of the landing page, as the map does, and the reference adds no address of its own.
- [Inferred] A region's box link fills its box, as a walk's `walk-source` link does, so the same tooltip trade-off as 2.53 holds there; a box no region names passes the pointer through, as 2.50 states. Inside the `zoom-only` wrapper the `hero-pole` link's rules override 2.50's pass-through and outline rules for that link and its box.
- [Inferred] The Pole name sits at the box's top left: 2.50 keeps the zoom link at the top right, and a hero has no walk badge, so a box with both shows both. A long name stays on one line cut with an ellipsis, so it never covers another node; the link's text and accessible name keep the whole name.
- [Inferred] Keyboard order: in a box the Pole link precedes any zoom link, and every layer link precedes the list, so a keyboard reader meets the hero's Poles in node order right after the header.

## D5. Brief v27 and earlier schemas

- [Inferred] Brief v27 is brief v26 with one paragraph after the excerpt paragraph, as each schema's brief adds one.
- [Inferred] A v10 to v18 `hero` whose members are exactly `figure` and `regions` draws `field-version` at `$.hero.regions` in place of the `hero` finding at `$.hero`, as each schema field of this requirement does; any other shape keeps 2.20's `hero` finding. A v19 draft with no `regions` checks and renders as v18.

## D6. The scenarios

- [Inferred] The first is the browser and render test's draft: two Poles, three nodes, two regions; hues 1 and 2, an empty third box, the list links, the keyboard order and the landing on the Pole page, no script.
- [Inferred] The second covers the edges of the href and hue rules: a why-only Pole (`index.html#section-<why>`, as the Pole map writes it) and a seventh Pole (no hue). The third is a box with both a Pole link and a zoom link, and a long name. The fourth is a hero shown only as its list.
- [Inferred] The fifth is the missing-Pole refusal the bead names, with the shared-label case, all literal. The sixth covers the element checks, the finding order and the form finding. The seventh is brief v27. The eighth covers the earlier schemas. The ninth is the graph-kind reading (D8).

## D7. Composition, bytes and code

- [Inferred] 2.58, 2.61 and 2.62: no sentence changed.
- [Inferred] Bytes: against main the code moves the landing page of a v19 draft whose hero carries `regions` (the wrapper, layer, boxes, list links and style rules) and check's findings for such a draft. No other page, no record, `machine.json`, `dossier.json` or provider-mode byte moves; the provider golden is unchanged. The draft schema gains v19 and the brief v27.
- [Observed] Six tests on main use `polaris-dossier-local-draft-v19` as an unknown version and move to v20 when v19 becomes known: `packages/polaris-dossier/src/check.test.ts` (two, near lines 2315 and 2542), `code-marks.test.ts` (near 341), `system-model.test.ts` (near 858), `view-level.test.ts` (near 396) and `walk.test.ts` (near 542).

## D8. The hero's graph kind, read from `kind`

- [Observed] Version 2.20's finding `<identity>: the hero is a figure of a graph kind` was implemented by reading the diagram's members: a graph kind was a kind whose members are `nodes`. From schema v12 a graph diagram carries `view` instead, so check reported the finding for every v12 or later hero of a graph kind, and no resubmission could clear it. The code branch found it while writing the regions tests.
- [Inferred] The text of 2.20 names the kind, not the members, so the reading is a correction. It still moves what check reports for v12 to v18 drafts, which the earlier-schemas paragraph otherwise freezes at 2.58, so 2.59 states it in its own paragraph and names it as the second exception there. The code change has its own adoption row on the code branch, apart from A-353.
