# dossier-page-views

[Inferred] Version 2.74 of the dossier specification line: one MODIFIED REQ-polaris-generation-034 for bead syzygy-3efd.41 (pursuit 2026-11-21, Q12 slice 2). Draft schema v24 gives every figure a question its reader sees and every page a type that says which view it owes:

- every diagram carries a required `question`, printed in its figure's caption under its title, screened as the title is; it is the author's and no claim;
- every figure Syzygy draws itself (a code excerpt, the derived figure, a computed map) shows a fixed question in Syzygy's words, so every figure of a v24 draft's dossier states the question it answers;
- every section and deep dive carries a required `pageType` from page-view table `polaris-dossier-page-views-v1`, versioned data: `building-blocks`, `runtime`, `deployment`, `workflow`, `alternatives` and `narrative`, each with the figure kinds of the view it owes, or none;
- a page that owes a view and draws none fails check, unless it says why in `viewOmitted`; an omission on a page that draws its view or owes none fails too;
- the overview takes no page type: its hero stays version 2.20's alone;
- `pageType` and `viewOmitted` are the author's scaffolding and are never published, as the figure plan (version 2.33) is not;
- brief v32 asks for all three; a draft of schema v23 or earlier keeps its findings and its bytes, and the provider mode is unchanged.

| File | What it holds |
|---|---|
| `proposal.md` | Why, what changes, non-goals |
| `design.md` | The label and numbers, each decision with its alternatives, composition and bytes, residuals |
| `SEMANTIC-DELTA.md` | Exactly what changes against the version 2.73 text (atlas pages), generated from the bytes |
| `proposed/polaris-generation/spec.md` | The complete MODIFIED requirement |
| `GOVERNING-DEPENDENCIES.json` | The union of its warrants (checked by `scripts/check_spec_reconciliation.py` R4); version 2.73's, unchanged |
| `tasks.md` | Delivery |

[Observed] `scripts/check_spec_reconciliation.py` composes this version after 2.73 only once two conditions hold. First, one seven-column ledger row carries its tag, names the installing commit, links the spec at that commit and gives a revert. Second, the spec still hashes to the bytes the row binds. Until then the version is pending and the effective REQ-034 is version 2.73's.

## Rollback after a veto

1. Keep the adoption row as history.
2. First revert the row's own commits, their census, status, index and `tasks.md` changes, keeping the row's text as history.
3. Then revert the commits the row names, with its recorded command.
4. Append a new row recording the veto. A vetoed change is not adopted again without the owner.

With the veto row in place, the checker reads the version 2.73 text as effective again.
