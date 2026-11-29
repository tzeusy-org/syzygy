# Dossier walk coverage — version 2.58

[Inferred] Candidate agent-decided change under VIS-4 as amended by GOVERNANCE-SIMPLIFICATION-D10, built over identity screening 2.57 (design D1).

## Why

- [Observed] Bead syzygy-3efd.34 (pursuit 2026-11-21, Q5 S3) asks for three things the walks of version 2.40 leave out: hovering or focusing a step highlights its element and the reverse, check reports how much of each figure its walk covers, and edge labels link to their cited lines.
- [Observed] Version 2.40 outlines a box only as the page's `:target`, after a reader follows a step's link, and outlines a box under the pointer without marking its step. Its layer holds node boxes only, so an edge's citation is reached only through the figure's list, behind its disclosure. No version states walk coverage; the walk advice of 2.51 counts the steps it reads, not the figure's elements.

## What changes

[Observed] One MODIFIED requirement, REQ-polaris-generation-034 ("Agent brief and mechanically checked draft"), with its complete text in `proposed/polaris-generation/spec.md`. Two paragraphs after the walk advice of 2.51:

- the pairing rules and the edge boxes (design D2, D3);
- the `walkCoverage` member of check's report (D4).

Two scenarios are added (D5). REQ-034 goes from 351 to 353 scenarios.

## Non-goals

[Inferred] Left out:
- any script, and any rule on a page holding no walk;
- a threshold, finding or gate on coverage: it is advice;
- edge boxes on figures with no walk, on `zoom-only` layers and on sequence, swimlane and containment figures, which carry no walk;
- any brief, draft schema or provider-mode byte.
