# dossier-running-example

[Inferred] Version 2.66 of the dossier specification line: one MODIFIED REQ-polaris-generation-034 for bead syzygy-3efd.54. A draft names one running example told in cited steps across the pages, and an analogy element says where it stops holding. Ten scenarios are added:

- draft schema v22 adds an optional `example`, a title and 2 to 12 steps, each naming a cited Inferred paragraph of a section or a subsection;
- check refuses a step that is no such paragraph, a repeated step, a step whose section is on no page, steps that go back through the pages, and a page holding a section with no step that `example.passesBy` does not declare passed by with a reason;
- a slim ribbon on each page that holds a step or is passed by links every step, with no script, no added `id` and no fragment target inside a collapsible section;
- a new presentation element, the `analogy`, pairs a `likeness` marked non-normative with a `limit`, a cited Inferred claim saying where the comparison stops holding; check refuses a limit that cites nothing, the fidelity packet tells the reviewer to read the limit with its likeness, and no part of an analogy renders as Observed.

Brief v30 issues schema v22. REQ-034 gains ten scenarios.

| File | What it holds |
|---|---|
| `proposal.md` | Why, what changes, non-goals |
| `design.md` | The label and numbers, each choice the paragraphs make, composition and bytes |
| `SEMANTIC-DELTA.md` | Exactly what changes against the version 2.80 text (salience ranking) (generated from the bytes) |
| `proposed/polaris-generation/spec.md` | The complete MODIFIED requirement |
| `GOVERNING-DEPENDENCIES.json` | The union of its warrants (checked by `scripts/check_spec_reconciliation.py` R4); version 2.80's, unchanged |
| `tasks.md` | Delivery |

[Observed] `scripts/check_spec_reconciliation.py` composes this version after 2.80 only once two conditions hold. First, one seven-column ledger row carries its tag, names the installing commit, links the spec at that commit and gives a revert. Second, the spec still hashes to the bytes the row binds. Until then the version is pending and the effective REQ-034 is version 2.65's.

## Rollback after a veto

1. Keep the adoption row as history.
2. Revert the commit the row names, with its recorded command.
3. Revert the census, status and index changes of the row's own commit.
4. Append a new row recording the veto. A vetoed change is not adopted again without the owner.

With the veto row in place, the checker reads the version 2.80 text as effective again.
