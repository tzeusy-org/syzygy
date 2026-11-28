# Design — hero Poles (version 2.59)

[Inferred] This is version 2.59 of REQ-polaris-generation-034, for syzygy-3efd.61.

- It is drafted on `agent/syzygy-3efd.61-spec` over walk coverage 2.58 (`dossier-walk-coverage`, row A-351, tag `polaris-dossier-walk-coverage-v2.58`), which is unlanded on `agent/syzygy-3efd.34-spec` at `7a22204cd`. This branch started from `068aac1b6` and merged the rebound 2.58 at `7a22204cd`.
- Its code is on `agent/syzygy-3efd.61`, from main.

## D1. The version label, the predecessor and the numbers

- [Observed] REQ-034 versions above main run to 2.58 (A-351, on `agent/syzygy-3efd.34-spec`). On 2026-11-29 a sweep of every origin ref for a spec preamble "Candidate version 2.59" or later found 2.60 on `agent/syzygy-5dhm.116` and 2.61 on `agent/syzygy-5dhm.47`, and none for 2.59. The highest adoption row on any ref was A-352.
  - So this change takes 2.59, row A-353 and tag `polaris-dossier-hero-poles-v2.59`.
- [Observed] The predecessor hashes to `2164887046e4b9dfb5124315869c20f3e500bd54615ec8c7cccd98c9a6cde5d4`. If 2.58 is rebound, this version is rebound the same way: the build script's four predecessor constants, the delta script's `PRED`, the checker's `HPOLE_SUBJECTS` digest, `hpole_binding` and `hpole_delta`, and the counter's chain.
- [Observed] REQ-034 goes from 353 scenarios to 357, and Polaris from 677 to 681.
- [Inferred] Placement: the five paragraphs follow the last paragraph of 2.54's code excerpts, the paragraphs of the latest draft schema, so each schema's paragraphs stay in schema order.

## D2. Schema v19 and `hero.regions`

- [Inferred] On the hero, not on the Poles: a region names the Pole, so a region naming a missing Pole is the refusal the bead asks for, and the hero stays the one place that says what its picture maps.
- [Inferred] A Pole is named by its `label`. A Pole has no identity (v4 gives it a label and a section list), and adding one would move every Pole of every v19 draft. A label two Poles share is refused, so the reference is never ambiguous.
- [Inferred] An element is named by identity, as a walk step names one: a node, a view's selected element or a node of its expansion. A base element has no identity and is Syzygy's, so it is never a region.
- [Inferred] The schema document admits any value at `$.hero.regions`, as v16 does for `walk`, so every failure of form is one `hero` finding with a fixed detail rather than generic `schema` findings.
- [Inferred] 2.57's screening already reads `element` as an identity member, so a secret-shaped region element is withheld as any identity is. A Pole label is rendered by the Pole map already; no detail quotes one.

## D3. The findings

- [Inferred] The element checks run only where the hero's `figure` resolves to a graph diagram, since otherwise 2.20's findings already stand at `$.hero.figure` and there is no drawing to name a node in. The Pole checks run whatever `figure` names: a missing Pole is wrong on its own.
- [Inferred] `unresolved-reference` for a name that resolves to nothing, as 2.20 and 2.40 use it; `hero` for the rest. `<element>` follows 2.56's rule for a draft identity in a detail.
- [Inferred] After every 2.58 finding, so no earlier finding moves.

## D4. The render

- [Inferred] Through the layer of 2.40 and 2.50: the `zoom-only` wrapper, since a hero never has a walk (a walk's figure is homed where the walk is, a hero on the overview). The drawing keeps every byte; the SVG stays inert.
- [Observed] The hue is the renderer's existing per-Pole hue: six hues by the Pole's place in the Pole list (`HUES = 6` in `dossier-site.ts`), none after the sixth.
- [Inferred] Colour is never the only carrier: the box shows the Pole's name, the link's accessible name says "<label>, explained in <pole>", and the list item gains "Explained in <pole>".
- [Inferred] `<href>` is the Pole map's own link for that Pole, so a why-only Pole lands on the why section of the landing page, as the map does, and the reference adds no address of its own.
- [Inferred] A region's box link fills its box, as a walk's `walk-source` link does, so the same tooltip trade-off as 2.53 holds there; a box no region names passes the pointer through, as 2.50 states.
- [Inferred] Keyboard order: in a box the Pole link precedes any zoom link, and every layer link precedes the list, so a keyboard reader meets the hero's Poles in node order right after the header.

## D5. Brief v27 and earlier schemas

- [Inferred] Brief v27 is brief v26 with one paragraph after the excerpt paragraph, as each schema's brief adds one.
- [Inferred] A v10 to v18 hero with `regions` draws `field-version` at `$.hero.regions` in place of the `hero` finding at `$.hero`, as each schema field of this requirement does. A v19 draft with no `regions` checks and renders as v18.

## D6. The scenarios

- [Inferred] The first is the browser and render test's draft: two Poles, three nodes, two regions; hues 1 and 2, an empty third box, the list links, the keyboard order and the landing on the Pole page, no script.
- [Inferred] The second is the missing-Pole refusal the bead names, with the shared-label case. The third covers the element checks and the form finding. The fourth covers the earlier schemas.

## D7. Composition, bytes and code

- [Inferred] 2.58: no sentence changed.
- [Inferred] Bytes: against main the code moves the landing page of a v19 draft whose hero carries `regions` (the wrapper, layer, boxes, list links and style rules) and check's findings for such a draft. No other page, no record, `machine.json`, `dossier.json` or provider-mode byte moves; the provider golden is unchanged. The draft schema gains v19 and the brief v27.
