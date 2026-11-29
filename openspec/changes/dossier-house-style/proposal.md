# Dossier house style — version 2.85

[Inferred] Candidate agent-decided change under VIS-4 as amended by GOVERNANCE-SIMPLIFICATION-D10, built over top-unit coverage 2.84 (design D1).

## Why

- [Observed] The 2026-11-21b vision pursuit (`docs/pursuits/2026-11-21b-vision-pursuit.md`, R6) asks that house style become twelve to twenty before-and-after pairs over a fictional project, replacing rules spread across the brief.
- [Observed] Its move bead syzygy-5dhm.6 gives the reason: one session cannot hold the brief's rules about evidence and also write well, and models follow examples more reliably than abstract rules. Slice 3 (syzygy-5dhm.36) asks for twelve pairs in a versioned data file, each tagged with its habit, carried by the brief in place of the voice rules and the readability guidance that overlaps them, and a brief that gets shorter.
- [Observed] The voice rules are brief guidance open to no mechanical check (REQ-034, "The voice rules, which are brief guidance and open to the rendered-design review and no mechanical check"). The readability guidance restates several of them: its rule 1 (the reader) overlaps voice rule 1, and its rule 4 (code in backticks) restates dossier rule 3; its rule 3 (lists) and rule 6 (few words) both say what an enumeration becomes.

## What changes

[Observed] One MODIFIED requirement, REQ-polaris-generation-034 ("Agent brief and mechanically checked draft"), with its complete text in `proposed/polaris-generation/spec.md`. Two paragraphs after the comparison paragraph that 2.83 added and 2.84 carries:

- the house style record: its format, version, digest, members, the twelve pairs and what they may not name (design D2, D3);
- brief v32: the house style in place of the voice section, readability guidance v7, a brief shorter than v31, and no change to any check (D4, D5).

Three scenarios are added (D7). REQ-034 goes from 432 to 435 scenarios, and Polaris from 762 to 765.

## Non-goals

[Inferred] Left out:
- issuing brief v32: the brief code issues v29 until the v30 and v31 code lands; a follow-up bead wires the house style in (design D6);
- the editor session's brief, which will carry the same house style (R6 slice 2), and comparing house style versions (R6 slice 5);
- any mechanical check of voice: the house style stays brief guidance, as the voice rules were;
- the dossier guidance `polaris-author-dossier-v2`, whose bytes a test pins and whose version the provider pipeline shares; its overlapping sentences stay;
- any draft schema, finding, check record, page, `machine.json` or provider-mode byte.
