# Dossier running example — version 2.66

[Inferred] Candidate agent-decided change under VIS-4 as amended by GOVERNANCE-SIMPLIFICATION-D10, built over reading depth 2.65 (design D1).

## Why

- [Observed] Bead syzygy-3efd.54 (pursuit 2026-11-21, Q14 S1) asks that a draft name one running example, that each page carry a cited step of it with a slim ribbon linking the steps into a tour across pages, and that a new analogy element be framed as non-normative and cite where the analogy stops holding. It excludes any script, and leaves to syzygy-3efd.55 the check that the example's premise cites a real test or example file.
- [Observed] Pages explain their parts in the abstract. A reader has no one concrete case to follow from the landing page through each Pole, and nothing ties a paragraph on one page to the matching step on the next.
- [Observed] An agent that explains by comparison has no form for it today: a comparison written as an Inferred paragraph reads as a claim about the code, and nothing asks it to say where the comparison fails.

## What changes

[Observed] One MODIFIED requirement, REQ-polaris-generation-034 ("Agent brief and mechanically checked draft"), with its complete text in `proposed/polaris-generation/spec.md`. Eight paragraphs after the reading depth of 2.65:

- draft schema v22, with `example` and the `analogy` element (design D2, D6);
- the analogy's two blocks, the likeness non-normative and the limit a cited Inferred claim (D6);
- the `analogy` findings (D7);
- the `example` findings: each step a cited paragraph drawn on a page, the steps forward through the pages, every page holding a section carrying a step (D3, D4);
- the ribbon (D5);
- the analogy's render (D8);
- brief v30, and the earlier schemas (D9).

Nine scenarios are added (D9). REQ-034 goes from 392 to 401 scenarios, and Polaris from 716 to 725.

## Non-goals

[Inferred] Left out:
- any script, and any stored state of the tour;
- the check that the premise cites a test or an example file (syzygy-3efd.55);
- a step on a deep dive, a reference page or a source page, or a step that names a block inside a presentation element;
- any byte added to a step's paragraph, or any `id`;
- next and previous links beside each step's paragraph: the ribbon is the tour;
- an analogy labelled Inferred or Unknown as a whole: its comparison is framing, its limit the claim;
- any provider-mode byte.
