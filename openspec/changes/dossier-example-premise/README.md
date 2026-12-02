# dossier-example-premise

[Inferred] Version 2.71 of the dossier specification line: one MODIFIED REQ-polaris-generation-034 for bead syzygy-3efd.55 (pursuit 2026-11-21, Q14 slice 2). The running example's first step is its premise, and version 2.66 left whether it cites the project's own test or example unchecked. Version 2.71 checks it, by path class alone.

- Check reports one repair finding of kind `example` at `$.example.steps[0]` in one case: the first step names a step's paragraph that drew none of 2.66's step findings, and none of that paragraph's citations names a premise file.
- A citation names a premise file when its path, read under the structure record's own rules, is neither vendored nor generated, and one of these holds:
  - it is a test path (`tests-path`);
  - it has an example, sample or demo directory segment;
  - it lies under a `docs-tree` top-level directory;
  - it is a Markdown, reStructuredText or AsciiDoc file.
- No body is read. Whether the file shows the case the premise states is for the fidelity review to judge.
- The finding is check's alone. The render's re-check does not report it, so a stored v22 or v23 draft that passed check still renders the same bytes. No draft schema, brief, record, page, `machine.json` or provider-mode byte moves.

REQ-034 gains three scenarios. One carried scenario now names the file its first two steps cite.

| File | What it holds |
|---|---|
| `proposal.md` | Why, what changes, non-goals |
| `design.md` | The label and numbers, each choice the paragraph makes, composition and bytes |
| `SEMANTIC-DELTA.md` | Exactly what changes against the version 2.70 text (size and coverage), generated from the bytes |
| `proposed/polaris-generation/spec.md` | The complete MODIFIED requirement |
| `GOVERNING-DEPENDENCIES.json` | The union of its warrants (checked by `scripts/check_spec_reconciliation.py` R4); version 2.70's (and 2.69's), unchanged |
| `tasks.md` | Delivery |

[Observed] `scripts/check_spec_reconciliation.py` composes this version after 2.70 only once two conditions hold:

1. One seven-column ledger row carries its tag, names the installing commit, links the spec at that commit and gives a revert.
2. The spec still hashes to the bytes the row binds.

Until then the version is pending and the effective REQ-034 is version 2.70's.

## Rollback after a veto

1. Keep the adoption row as history.
2. First revert the row's own commits, their census, status and index changes, and the `tasks.md` change, keeping the row's text as history.
3. Then revert the commits the row names, with its recorded command.
4. Append a new row recording the veto. A vetoed change is not adopted again without the owner.

With the veto row in place, the checker reads the version 2.70 text as effective again.
