# dossier-reading-depth

[Inferred] Version 2.65 of the dossier specification line: one MODIFIED REQ-polaris-generation-034 for bead syzygy-3efd.51. A block's place in a section is its reading depth, switched by CSS alone, with six added scenarios:

- draft schema v21 adds no member and opts a draft into reading depth;
- each block and figure of a produced section renders in a `depth` wrapper: the first block at depth 1 (30 seconds), the other blocks and figures at 2 (5 minutes), subsection paragraphs at 3 (everything), each subsection's heading and answer at every depth;
- a block, element or figure whose rendered content holds an Unknown (by the draft's label, or because the render withholds it or finds it unsupported), and a figure's notice, render at depth 1 wherever they stand;
- a legend paragraph of three links and `:target` rules switch the depth with no script, everything being the default; a sentence states what each depth hides, print shows everything, and nothing leaves the document;
- the reading ledger counts words and minutes at each depth.

Brief v29 issues schema v21. REQ-034 gains six scenarios.

| File | What it holds |
|---|---|
| `proposal.md` | Why, what changes, non-goals |
| `design.md` | The label and numbers, each choice the paragraphs make, composition and bytes |
| `SEMANTIC-DELTA.md` | Exactly what changes against the version 2.64 text (HTML figure kinds) (generated from the bytes) |
| `proposed/polaris-generation/spec.md` | The complete MODIFIED requirement |
| `GOVERNING-DEPENDENCIES.json` | The union of its warrants (checked by `scripts/check_spec_reconciliation.py` R4); version 2.64's, unchanged |
| `tasks.md` | Delivery |

[Observed] `scripts/check_spec_reconciliation.py` composes this version after 2.64 only once two conditions hold. First, one seven-column ledger row carries its tag, names the installing commit, links the spec at that commit and gives a revert. Second, the spec still hashes to the bytes the row binds. Until then the version is pending and the effective REQ-034 is version 2.64's.

## Rollback after a veto

1. Keep the adoption row as history.
2. Revert the commit the row names, with its recorded command.
3. Revert the census, status and index changes of the row's own commit.
4. Append a new row recording the veto. A vetoed change is not adopted again without the owner.

With the veto row in place, the checker reads the version 2.64 text as effective again.
