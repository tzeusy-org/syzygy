# dossier-cli-library-packs

[Inferred] Version 2.69 of the dossier specification line: one MODIFIED REQ-polaris-generation-034 for bead syzygy-3efd.44 (pursuit 2026-11-21, Q9 slice 2). Two more shape packs ship, one for a command-line tool and one for a library, each with a page plan.

- A second pack format, `polaris-dossier-shape-pack/2`, adds a `pagePlan` member: the pages or sections a pack suggests for a repository of its shape. The default and server packs keep format 1 and every byte.
- `cli@1` is selected by the trait `cli-entry` (a `src/main.rs`, a `src/bin/*.rs` or a `__main__.py`). It gives the CLI form of `interfaces`, a `configuration` dimension, and a three-entry page plan.
- `library@1` is selected by the trait `library-entry` (a `src/lib.rs`, or an `__init__.py` of a top-level package). It adds `public-api` and `embedding`, and a three-entry page plan.
- Page plans compose as dimensions do, so a topic two packs suggest under one identity appears once. A composed plan reaches the brief inside the composed reader standards, at the end of its Structure section, so the design packet recomposes it and its digest covers it.
- The brief record's `shapePacks.traits` and check's structure record name the two traits. The selection `default@1`, `server@1` still gives `polaris-reader-standards-v1` byte for byte. The provider mode is unchanged.

REQ-034 gains four scenarios.

| File | What it holds |
|---|---|
| `proposal.md` | Why, what changes, non-goals |
| `design.md` | The label and numbers, each choice the paragraphs make, composition and bytes |
| `SEMANTIC-DELTA.md` | Exactly what changes against the version 2.83 text (claim-ledger equality) (generated from the bytes) |
| `proposed/polaris-generation/spec.md` | The complete MODIFIED requirement |
| `GOVERNING-DEPENDENCIES.json` | The union of its warrants (checked by `scripts/check_spec_reconciliation.py` R4); version 2.83's, unchanged |
| `tasks.md` | Delivery |

[Observed] `scripts/check_spec_reconciliation.py` composes this version after 2.83 only once two conditions hold. First, one seven-column ledger row carries its tag, names the installing commit, links the spec at that commit and gives a revert. Second, the spec still hashes to the bytes the row binds. Until then the version is pending and the effective REQ-034 is version 2.83's.

## Rollback after a veto

1. Keep the adoption row as history.
2. Revert the commit the row names, with its recorded command.
3. Revert the census, status and index changes of the row's own commit.
4. Append a new row recording the veto. A vetoed change is not adopted again without the owner.

With the veto row in place, the checker reads the version 2.83 text as effective again.
