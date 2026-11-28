# dossier-html-figure-kinds

[Inferred] Version 2.62 of the dossier specification line: one MODIFIED REQ-polaris-generation-034 for bead syzygy-3efd.62. A figure may be one of four HTML kinds, rendered as page text rather than a drawing, with seven added scenarios:

- draft schema v20 lets a diagram's `kind` be `record` (`fields`), `stack` (`layers`), `timeline` (`events`, each with `when`) or `matrix` (`columns`, and `rows` whose `cells` give one claim per column), every element a claim as a node is;
- check reads the four kinds in the `figure-kind` rule and refuses a matrix row whose cell count differs from the column count (`figure-matrix`);
- Syzygy renders a record, a stack and a timeline as ordered lists and a matrix as a table whose header cells carry their scope, with no script; the forms wrap in their box, and a matrix turns into one block per row below 480 px, so no figure scrolls sideways at 1440 or 390 px.

Brief v28 issues schema v20. REQ-034 gains seven scenarios.

| File | What it holds |
|---|---|
| `proposal.md` | Why, what changes, non-goals |
| `design.md` | The label and numbers, each choice the paragraphs make, composition and bytes |
| `SEMANTIC-DELTA.md` | Exactly what changes against the version 2.59 text (hero Poles) (generated from the bytes) |
| `proposed/polaris-generation/spec.md` | The complete MODIFIED requirement |
| `GOVERNING-DEPENDENCIES.json` | The union of its warrants (checked by `scripts/check_spec_reconciliation.py` R4); version 2.59's, unchanged |
| `tasks.md` | Delivery |

[Observed] `scripts/check_spec_reconciliation.py` composes this version after 2.59 only once two conditions hold. First, one seven-column ledger row carries its tag, names the installing commit, links the spec at that commit and gives a revert. Second, the spec still hashes to the bytes the row binds. Until then the version is pending and the effective REQ-034 is version 2.59's.

## Rollback after a veto

1. Keep the adoption row as history.
2. Revert the commit the row names, with its recorded command.
3. Revert the census, status and index changes of the row's own commit.
4. Append a new row recording the veto. A vetoed change is not adopted again without the owner.

With the veto row in place, the checker reads the version 2.59 text as effective again.
