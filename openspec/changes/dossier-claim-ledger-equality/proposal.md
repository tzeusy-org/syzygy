# Dossier claim-ledger equality — version 2.83

[Inferred] Candidate agent-decided change under VIS-4 as amended by GOVERNANCE-SIMPLIFICATION-D10, built over running example 2.66 (design D1).

## Why

- [Observed] The 2026-11-21b vision pursuit (`docs/pursuits/2026-11-21b-vision-pursuit.md`, R6) gives a fresh editor session the checked draft to reword, reorder and merge, and asks that check refuse any change to a citation, label, quotation, judgement mark, figure or Unknown.
- [Observed] Its move bead syzygy-5dhm.6 binds slice 1 (syzygy-5dhm.35): compare each block's claim ledger before and after; the editor may change wording, order within a section, and merging or splitting of blocks; the ledger cannot see a rewording that changes meaning.
- [Observed] Check today reads one draft. Nothing compares two, so an edit that drops a citation or flips a label passes check as long as the new draft is valid on its own.

## What changes

[Observed] One MODIFIED requirement, REQ-polaris-generation-034 ("Agent brief and mechanically checked draft"), with its complete text in `proposed/polaris-generation/spec.md`. Two paragraphs after the earlier-schemas paragraph of 2.66:

- the claim ledger of a revision: its containers, claim atoms, uncited Unknown and judgement counts, quotation atoms, and its counted figure elements, code excerpts, dispositions, unresolved entries, clarifications and running example, with an analogy's likeness and limit read as claim blocks (design D2, D3, D8);
- the comparison of two ledgers, what it reports and in what order, what compares equal, what it cannot see, and that nothing runs it yet (D4, D5).

Five scenarios are added (D6). REQ-034 goes from 409 to 414 scenarios, and Polaris from 739 to 744.

## Non-goals

[Inferred] Left out:
- a check outcome, a command or a step that runs the comparison, and the editor session itself: later slices of R6;
- any draft schema, brief, finding, check record, page, `machine.json` or provider-mode byte;
- comparing meaning: a rewording that changes what a block asserts while keeping its evidence is the fidelity review's question;
- `worthKnowing` and other presentation members that carry no evidence.
