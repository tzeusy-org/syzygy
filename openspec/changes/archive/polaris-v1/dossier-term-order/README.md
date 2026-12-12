# dossier-term-order

[Inferred] Version 2.78 of the dossier specification line: one MODIFIED REQ-polaris-generation-034 for bead syzygy-3efd.52. A glossary entry records the block that introduces its term, and check advises where the argument uses a term before that block:

- draft schema `polaris-dossier-local-draft-v27` lets each terminology item carry `introducedIn`, the `id` of the block that introduces its term; check reads it and nothing publishes it;
- check's report gains `termOrderAdvice` (rule `term-order` v1), advice only, never a finding. It lists:
  - each block that uses a term before its introduction in the reading ledger's order;
  - each block that uses a term at a shallower reading depth than its introduction;
  - introductions that name no block;
  - introducing blocks that never use their term;
- a draft of an earlier schema checks and renders as before, with a `field-version` finding where it carries the member;
- brief v35 issues the schema.

REQ-034 gains twelve scenarios, going from 510 to 522, and Polaris goes from 840 to 852.

| File | What it holds |
|---|---|
| `proposal.md` | Why, what changes, non-goals |
| `design.md` | The label and numbers, each decision with its alternatives, composition, residuals |
| `SEMANTIC-DELTA.md` | Exactly what changes against the version 2.77 text (deployment view), generated from the bytes |
| `proposed/polaris-generation/spec.md` | The complete MODIFIED requirement |
| `GOVERNING-DEPENDENCIES.json` | The union of its warrants (checked by `scripts/check_spec_reconciliation.py` R4); version 2.77's, unchanged |
| `tasks.md` | Delivery |

[Observed] `scripts/check_spec_reconciliation.py` composes this version after 2.77 only once two conditions hold:

1. One seven-column ledger row carries its tag, names the installing commit, links the spec at that commit and gives a revert.
2. The spec still hashes to the bytes the row binds.

Until then the version is pending and the effective REQ-034 is version 2.77's.

## Rollback after a veto

1. Keep the adoption row as history.
2. First revert the row's own commits, their census, status, index and `tasks.md` changes, keeping the row's text as history.
3. Then revert the commits the row names, with its recorded command.
4. Append a new row recording the veto. A vetoed change is not adopted again without the owner.

With the veto row in place, the checker reads the version 2.77 text as effective again.
