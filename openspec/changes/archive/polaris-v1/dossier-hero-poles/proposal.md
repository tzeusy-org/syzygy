# Dossier hero Poles — version 2.59

[Inferred] Candidate agent-decided change under VIS-4 as amended by GOVERNANCE-SIMPLIFICATION-D10, built over cliffs 2.62, the current end of the REQ-034 chain (design D1); it was first built over walk coverage 2.58.

## Why

- [Observed] Bead syzygy-3efd.61 (pursuit 2026-11-21, Q4 S3) asks that each region of the overview's hero figure link to the Pole that covers it and carry that Pole's colour, so the first picture is also the map of the dossier. It excludes any script and keeps the SVG inert: links go through the HTML layer.
- [Observed] Version 2.20 makes the hero the first figure of the landing page, and its exclusions left region links to Poles to this bead. No version states a reference from a figure's element to a Pole. The renderer already gives each Pole one of six hues by its place in the Pole list, and the layer of versions 2.40 and 2.50 already lays HTML boxes over a graph drawing's nodes.

## What changes

[Observed] One MODIFIED requirement, REQ-polaris-generation-034 ("Agent brief and mechanically checked draft"), with its complete text in `proposed/polaris-generation/spec.md`. Six paragraphs after the code excerpts of 2.54:

- draft schema v19 and its `hero.regions` (design D2);
- the repair findings, among them a region naming a missing Pole (D3);
- the render: the layer's boxes link to the Pole's page, carry its hue and show its name, and the figure's list links there too (D4);
- brief v27 (D5);
- the earlier schemas' `field-version` finding (D5);
- the hero's graph-kind finding read from the diagram's `kind` alone, a correction of the check that refused every v12 or later graph hero (D8).

Nine scenarios are added (D6). REQ-034 goes from 369 to 378 scenarios.

## Non-goals

[Inferred] Left out:
- any script, and any byte of the drawing;
- regions on a figure other than the hero, or on an omitted hero;
- a base element as a region, since it has no identity and stays Syzygy's;
- a check that a Pole explains its region: that stays the rendered-design review's judgement;
- any provider-mode byte.
