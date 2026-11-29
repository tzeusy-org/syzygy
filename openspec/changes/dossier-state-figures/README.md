# dossier-state-figures

[Inferred] Version 2.67 of the dossier specification line: one MODIFIED REQ-polaris-generation-034 for bead syzygy-3efd.63. A diagram may be a state figure, with a layout of its own, and the old kind names for a figure of states stay graph kinds. Eleven scenarios are added:

- draft schema v23 adds the `state` kind: 2 to 12 `states` and 1 to 30 `transitions`, each a claim as a node or an edge is;
- each kind takes one record; `lifecycle` and `state-machine` keep the graph record, as the old names for a figure of states, so every stored draft is checked and rendered as before (the bead said "aliases" to "new records"; design D3 says why this departs);
- check refuses a transition naming no state, a state no transition meets, and a member the kind does not take;
- the layout draws steps as short arrows and every self-loop, back edge and skip on a lane of its own, numbered, with a key; on a narrow screen the transitions show as a numbered list, with no script;
- a state figure is no hero, no walk's figure, no view and no zoom target.

Brief v31 issues schema v23. REQ-034 gains nine scenarios.

| File | What it holds |
|---|---|
| `proposal.md` | Why, what changes, non-goals |
| `design.md` | The label and numbers, each choice the paragraphs make, composition and bytes |
| `SEMANTIC-DELTA.md` | Exactly what changes against the version 2.66 text (running example) (generated from the bytes) |
| `proposed/polaris-generation/spec.md` | The complete MODIFIED requirement |
| `GOVERNING-DEPENDENCIES.json` | The union of its warrants (checked by `scripts/check_spec_reconciliation.py` R4); version 2.66's, unchanged |
| `tasks.md` | Delivery |

[Observed] `scripts/check_spec_reconciliation.py` composes this version after 2.66 only once two conditions hold. First, one seven-column ledger row carries its tag, names the installing commit, links the spec at that commit and gives a revert. Second, the spec still hashes to the bytes the row binds. Until then the version is pending and the effective REQ-034 is version 2.66's.

## Rollback after a veto

1. Keep the adoption row as history.
2. Revert with the row's recorded command. Land this package by a merge commit, never a rebase or squash, so the commits the row names stay reachable and `git revert -m 1` of the landing merge works; re-run the identifier sweep of design D1 at landing.
3. Revert the census, status and index changes of the row's own commit.
4. Append a new row recording the veto. A vetoed change is not adopted again without the owner.

With the veto row in place, the checker reads the version 2.66 text as effective again.
