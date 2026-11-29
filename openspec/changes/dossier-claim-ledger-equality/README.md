# dossier-claim-ledger-equality

[Inferred] Version 2.83 of the dossier specification line: one MODIFIED REQ-polaris-generation-034 for bead syzygy-5dhm.35 (pursuit 2026-11-21b, R6 slice 1). Check gains a comparison of the claim ledgers of two revisions of one draft, the fence a later editor session will stand behind: it may change how claims read and never what they claim.

- The claim ledger of a revision: for each container (each section, deep dive and task route by id, each understanding item, and every other member by name), its blocks' citations with each one's label, basis, judgement mark and Unknown reason, a count of its uncited Unknowns and judgements, its quotations with the citation each names, and, counted whole, its figure elements, code excerpts, dispositions, unresolved entries and clarifications.
- Two revisions compare equal across a rewording, a renamed identity, a reordering inside a container, a merge and a split; every change to a citation, label, basis, judgement mark, Unknown reason, quotation, figure element, code excerpt, disposition, unresolved entry, clarification or running example, and a claim moved to another container, is reported; an analogy's likeness and limit are read as claim blocks.
- No command runs the comparison in this version: no finding, record, page, `machine.json` or brief byte changes, and the provider mode is unchanged.

REQ-034 gains five scenarios.

| File | What it holds |
|---|---|
| `proposal.md` | Why, what changes, non-goals |
| `design.md` | The label and numbers, each choice the paragraphs make, composition and bytes, the review |
| `SEMANTIC-DELTA.md` | Exactly what changes against the version 2.66 text (running example) (generated from the bytes) |
| `proposed/polaris-generation/spec.md` | The complete MODIFIED requirement |
| `GOVERNING-DEPENDENCIES.json` | The union of its warrants (checked by `scripts/check_spec_reconciliation.py` R4); version 2.66's, unchanged |
| `tasks.md` | Delivery |

[Observed] `scripts/check_spec_reconciliation.py` composes this version after 2.66 only once two conditions hold. First, one seven-column ledger row carries its tag, names the installing commit, links the spec at that commit and gives a revert. Second, the spec still hashes to the bytes the row binds. Until then the version is pending and the effective REQ-034 is version 2.66's.

## Rollback after a veto

1. Keep the adoption row as history.
2. Revert the commit the row names, with its recorded command.
3. Revert the census, status and index changes of the row's own commit.
4. Append a new row recording the veto. A vetoed change is not adopted again without the owner.

With the veto row in place, the checker reads the version 2.66 text as effective again.
