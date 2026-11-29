# dossier-state-figures-errata

[Inferred] Version 2.68 of the dossier specification line: one MODIFIED REQ-polaris-generation-034 for bead syzygy-3efd.63. It is an erratum of seven wordings, named as errata over the state figures of version 2.67 (six) and the running example of version 2.66 (one), each corrected to what the requirement already requires elsewhere and what the code does:

- in a draft that takes the model of version 2.24 (schema v12, and v14 or later; v13 takes none) a graph kind's record is a `view` of the system model, so the kind table names the graph record by its layout and its two forms, a state figure carries its members in place of that record, the brief v31 paragraph says the old names "draw as a graph, as before", and two scenario details say a flow or state-machine diagram "takes `view`";
- the old-names scenario names the three files in which the v23 copy of a v20 draft differs from it, `index.html`, `size-report.html` and `size-report.json`, because a draft of schema v21 or later asks for reading depth (version 2.65); every other file and each figure's own bytes are the same;
- 2.66's statement of a v22 draft with no example and no analogy says its fidelity packet differs by the analogy sentence and by the analogy's halves in the list of claims, as 2.66's own analogy paragraph requires.

No draft schema, brief version, finding, record, page byte or scenario moves; brief v31, on no default branch yet, is corrected before any brief issues it.

| File | What it holds |
|---|---|
| `proposal.md` | Why, what changes, non-goals |
| `design.md` | The label and numbers, each correction with the sentence before and after, composition and bytes |
| `SEMANTIC-DELTA.md` | Exactly what changes against the version 2.83 text (claim-ledger equality), with displaced text quoted (generated from the bytes) |
| `proposed/polaris-generation/spec.md` | The complete MODIFIED requirement |
| `GOVERNING-DEPENDENCIES.json` | The union of its warrants (checked by `scripts/check_spec_reconciliation.py` R4); version 2.83's, unchanged |
| `tasks.md` | Delivery |

[Observed] `scripts/check_spec_reconciliation.py` composes this version after 2.83 only once two conditions hold. First, one seven-column ledger row carries its tag, names the installing commit, links the spec at that commit and gives a revert. Second, the spec still hashes to the bytes the row binds. Until then the version is pending and the effective REQ-034 is version 2.83's.

## Rollback after a veto

1. Keep the adoption row as history.
2. First revert the row's own commits, their census, status, index and `tasks.md` changes, keeping the row's text as history; a revert of the install commit before them stops on `tasks.md`, which the row's first commit edits.
3. Then revert the commits the row names, with its recorded command.
4. Append a new row recording the veto. A vetoed change is not adopted again without the owner.

With the veto row in place, the checker reads the version 2.83 text as effective again.
