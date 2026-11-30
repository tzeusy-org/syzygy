# dossier-glossary-terms

[Inferred] Version 2.76 of the dossier specification line: one MODIFIED REQ-polaris-generation-034 for bead syzygy-ea4w.8. A glossary entry carries its term as a reader writes it:

- draft schema `polaris-dossier-local-draft-v25` gives each terminology item a required `term` and optional `aliases`; its `id` stays a handle that names the fragment and is never shown;
- the glossary titles each entry by its term in `<dfn>`, and prose links by the term and its aliases, never the id;
- check refuses a statement that declares a second term in bold, and a term or alias another entry already holds;
- check's report gains `glossaryAdvice` (rule `glossary-coverage` v1), advice only: the code names and capitalised names used three or more times that no entry defines, screened by the secret detectors, and a floor of two entries per content page;
- a draft of an earlier schema checks and renders byte for byte as before, and its report says its glossary shows terms by their ids;
- brief v33 issues the schema.

| File | What it holds |
|---|---|
| `proposal.md` | Why, what changes, non-goals |
| `design.md` | The label and numbers, each decision with its alternatives, composition and bytes, residuals |
| `SEMANTIC-DELTA.md` | Exactly what changes against the version 2.75 text (decision-record harvest), generated from the bytes |
| `proposed/polaris-generation/spec.md` | The complete MODIFIED requirement |
| `GOVERNING-DEPENDENCIES.json` | The union of its warrants (checked by `scripts/check_spec_reconciliation.py` R4); version 2.75's, unchanged |
| `tasks.md` | Delivery |

[Observed] `scripts/check_spec_reconciliation.py` composes this version after 2.75 only once two conditions hold. First, one seven-column ledger row carries its tag, names the installing commit, links the spec at that commit and gives a revert. Second, the spec still hashes to the bytes the row binds. Until then the version is pending and the effective REQ-034 is version 2.75's.

## Rollback after a veto

1. Keep the adoption row as history.
2. First revert the row's own commits, their census, status, index and `tasks.md` changes, keeping the row's text as history.
3. Then revert the commits the row names, with its recorded command.
4. Append a new row recording the veto. A vetoed change is not adopted again without the owner.

With the veto row in place, the checker reads the version 2.75 text as effective again.
