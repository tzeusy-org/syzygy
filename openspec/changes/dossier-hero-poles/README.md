# dossier-hero-poles

[Inferred] Version 2.59 of the dossier specification line: one MODIFIED REQ-polaris-generation-034 for bead syzygy-3efd.61. The hero figure becomes the map of the dossier, with four added scenarios:

- draft schema v19 lets the figure form of `hero` carry `regions`, each tying one node of the hero to the Pole whose pages explain it, by the Pole's label;
- check refuses a region naming no element the hero draws, a second region for an element, a label no Pole carries and a label two Poles carry;
- on the landing page each such node's box links, through the HTML layer and with no script, to its Pole's page, carries the Pole's hue and shows its name, and its list item links there too.

Brief v27 issues schema v19. REQ-034 gains four scenarios.

| File | What it holds |
|---|---|
| `proposal.md` | Why, what changes, non-goals |
| `design.md` | The label and numbers, each choice the paragraphs make, composition and bytes |
| `SEMANTIC-DELTA.md` | Exactly what changes against the version 2.58 text (walk coverage) (generated from the bytes) |
| `proposed/polaris-generation/spec.md` | The complete MODIFIED requirement |
| `GOVERNING-DEPENDENCIES.json` | The union of its warrants (checked by `scripts/check_spec_reconciliation.py` R4); version 2.58's, unchanged |
| `tasks.md` | Delivery |

[Observed] `scripts/check_spec_reconciliation.py` composes this version after 2.58 only once two conditions hold. First, one seven-column ledger row carries its tag, names the installing commit, links the spec at that commit and gives a revert. Second, the spec still hashes to the bytes the row binds. Until then the version is pending and the effective REQ-034 is version 2.58's.

## Rollback after a veto

1. Keep the adoption row as history.
2. Revert the commit the row names, with its recorded command.
3. Revert the census, status and index changes of the row's own commit.
4. Append a new row recording the veto. A vetoed change is not adopted again without the owner.

With the veto row in place, the checker reads the version 2.58 text as effective again.
