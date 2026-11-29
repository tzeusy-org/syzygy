# Dossier state figures — version 2.67

[Inferred] Candidate agent-decided change under VIS-4 as amended by GOVERNANCE-SIMPLIFICATION-D10, built over running example 2.66 (design D1).

## Why

- [Observed] Bead syzygy-3efd.63 (pursuit 2026-11-21, Q6 S5) asks for a state figure (states, transitions, loops) with its own layout, and for the old diagram kind names to be kept as aliases so every stored draft keeps validating. Its exclusion: aliases map old names to records with no change to how old drafts render.
- [Observed] Today a figure of states is a `lifecycle` or `state-machine` graph, drawn by the general graph layout, which knows nothing of self-loops or back edges.

## What changes

[Observed] One MODIFIED requirement, REQ-polaris-generation-034 ("Agent brief and mechanically checked draft"), with its complete text in `proposed/polaris-generation/spec.md`. Eight paragraphs after 2.66's earlier-schemas paragraph:

- draft schema v23 and the `state` record: 2 to 12 `states`, 1 to 30 `transitions`, each a claim (design D2);
- the kind table, in which `lifecycle` and `state-machine` stay aliases of the graph record (D3);
- the state findings, and `field-version` in an earlier schema (D4);
- the state layout: steps, a lane for each self-loop, back edge and skip, numbered badges and a key (D5);
- the render: drawing and phone form by the container query, with no script (D6);
- figure fit, the declarative source and the machine form (D6);
- brief v31 (D7), and the earlier schemas (D8).

Nine scenarios are added (D9). REQ-034 goes from 409 to 418 scenarios, and Polaris from 739 to 748.

## Non-goals

[Inferred] Left out:
- a state figure as the hero, a walk's figure, a view, a base map, a zoom target or a region (D8);
- initial and final pseudo-states, composite or nested states, and guards or actions as members of their own (D2);
- reading `lifecycle` or `state-machine` as `state`, any migration of a stored draft, and any finding or advisory for writing an alias (D3);
- any script, and any provider-mode byte.

Stated residuals (CC-SPEC-5):
- lines of different transitions may cross, and transitions sharing a state share that side's line (D5);
- a figure with more than 26 lane transitions shows its phone form at 1440 px too (D5);
- the top state may read as the start to a reader, though the order claims nothing (D2).
