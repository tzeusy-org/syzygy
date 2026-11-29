# Dossier reading depth — version 2.65

[Inferred] Candidate agent-decided change under VIS-4 as amended by GOVERNANCE-SIMPLIFICATION-D10, built over HTML figure kinds 2.64 (design D1).

## Why

- [Observed] Bead syzygy-3efd.51 (pursuit 2026-11-21, Q8 S2) asks that a block's place in the subsection tree be its reading depth (30 seconds, 5 minutes, everything), switched by CSS alone, with an Unknown that qualifies a claim promoted to that claim's depth so a short read never hides a caveat. It excludes any script and any removal of content at any depth.
- [Observed] Version 2.16 gave a section subsections, each opening with a one-sentence answer, and an on-page contents list. Every page still reads at one length: a reader with 30 seconds has no way to see only the answers, and nothing marks which blocks those are.
- [Observed] The pursuit report (`docs/pursuits/2026-11-21-vision-pursuit.md`, Q8) names this as P4's skim view and the per-depth questions of the P7 comprehension probe.

## What changes

[Observed] One MODIFIED requirement, REQ-polaris-generation-034 ("Agent brief and mechanically checked draft"), with its complete text in `proposed/polaris-generation/spec.md`. Six paragraphs after the HTML figure kinds of 2.64:

- draft schema v21, which adds no member and opts a draft into reading depth (design D2);
- the depth of each block and figure of a produced section, and the promotion to depth 1 of every part whose rendered content holds an Unknown, and of a figure's notice (D3, D4);
- the switch: a legend paragraph of three links, a state sentence per depth and its CSS rules, with no script, and print showing every depth (D5);
- the reading ledger's `depths`: words and minutes at each depth (D6);
- brief v29 (D7);
- the earlier schemas (D7).

Six scenarios are added (D8). REQ-034 goes from 386 to 392 scenarios, and Polaris from 710 to 716.

## Non-goals

[Inferred] Left out:
- any script, any stored choice of depth, and any removal of an element at any depth;
- a depth on a deep-dive page, a source page, a map or reference page, or any region outside a section;
- a draft member for depth: the place gives it, and an author cannot set it;
- promoting a block for a limit an Inferred or Observed block states: only what renders Unknown moves (D4);
- the takeaways strip and glossary introduction of Q8, which are other beads;
- any provider-mode byte.
