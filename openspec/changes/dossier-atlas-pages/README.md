# dossier-atlas-pages

[Inferred] Version 2.73 of the dossier specification line: one MODIFIED REQ-polaris-generation-034 for bead syzygy-3efd.48 (pursuit 2026-11-21, Q10 slice 2). A tree past the ranked tier gets atlas pages:

- rule `atlas-trigger` v1 holds where the size tier is `atlas`, or the tree has more than 300 top-level units, or more than 300 manifest units; where none holds and one cannot be decided (as for a private repository, whose tier is Unknown), the trigger is Unknown, never false (VIS-2), and the size and coverage page says so;
- the units are the manifest files of the four package rules, found by path alone in the tree listing, so no recognizer read bound or fact list bound caps them;
- rule `atlas-cards` v1 gives one card to each unit no deep-read file belongs to, holding only what Syzygy derives: path, rule, the name a listed fact declares or Unknown, and a floor of its dependents from the import facts, or Unknown;
- cards hold no prose but a declared name that passed the value checks, and no size, in either visibility; a unit a secret detector matches by path is counted and never named;
- cards are grouped by the derived structure's listed top-level directories, 50 to a page, so every listed unit is on exactly one page.

| File | What it holds |
|---|---|
| `proposal.md` | Why, what changes, non-goals |
| `design.md` | The label and numbers, each decision with its alternatives, composition and bytes, residuals |
| `SEMANTIC-DELTA.md` | Exactly what changes against the version 2.72 text (declarative recognizers), generated from the bytes |
| `proposed/polaris-generation/spec.md` | The complete MODIFIED requirement |
| `GOVERNING-DEPENDENCIES.json` | The union of its warrants (checked by `scripts/check_spec_reconciliation.py` R4); version 2.72's (and 2.70's), unchanged |
| `tasks.md` | Delivery |

[Observed] `scripts/check_spec_reconciliation.py` composes this version after 2.72 only once two conditions hold. First, one seven-column ledger row carries its tag, names the installing commit, links the spec at that commit and gives a revert. Second, the spec still hashes to the bytes the row binds. Until then the version is pending and the effective REQ-034 is version 2.70's.

## Rollback after a veto

1. Keep the adoption row as history.
2. First revert the row's own commits, their census, status, index and `tasks.md` changes, keeping the row's text as history.
3. Then revert the commits the row names, with its recorded command.
4. Append a new row recording the veto. A vetoed change is not adopted again without the owner.

With the veto row in place, the checker reads the version 2.72 text as effective again.
