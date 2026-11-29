# dossier-walk-coverage

[Inferred] Version 2.58 of the dossier specification line: one MODIFIED REQ-polaris-generation-034 for bead syzygy-3efd.34. It completes the figure walks of version 2.40 in three ways, with two added scenarios:

- a walk's step and its element mark each other: a step's list item under the pointer or holding the focus outlines its box, and the box outlines its item, by `:has()` rules alone; the `:target` outline of version 2.40 stays the fallback;
- a walked figure's layer holds a box over each cited edge label, whose link lands on the cited lines, as a node box's does;
- check's report carries `walkCoverage`: per walk, its steps and the elements a step may name in its figure (version 2.40), `null` where a base map is not established; advice that gates nothing.

No draft schema or brief version moves, and no page holding no walk. REQ-034 gains two scenarios.

| File | What it holds |
|---|---|
| `proposal.md` | Why, what changes, non-goals |
| `design.md` | The label and numbers, each choice the paragraphs make, composition and bytes |
| `SEMANTIC-DELTA.md` | Exactly what changes against the version 2.57 text (identity screening) (generated from the bytes) |
| `proposed/polaris-generation/spec.md` | The complete MODIFIED requirement |
| `GOVERNING-DEPENDENCIES.json` | The union of its warrants (checked by `scripts/check_spec_reconciliation.py` R4); version 2.57's, unchanged |
| `tasks.md` | Delivery |

[Observed] `scripts/check_spec_reconciliation.py` composes this version after 2.57 only once two conditions hold. First, one seven-column ledger row carries its tag, names the installing commit, links the spec at that commit and gives a revert. Second, the spec still hashes to the bytes the row binds. Until then the version is pending and the effective REQ-034 is version 2.57's.

## Rollback after a veto

1. Keep the adoption row as history.
2. Revert the commit the row names, with its recorded command.
3. Revert the census, status and index changes of the row's own commit.
4. Append a new row recording the veto. A vetoed change is not adopted again without the owner.

With the veto row in place, the checker reads the version 2.57 text as effective again.
