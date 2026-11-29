# dossier-size-coverage

[Inferred] Version 2.70 of the dossier specification line: one MODIFIED REQ-polaris-generation-034 for bead syzygy-3efd.47 (pursuit 2026-11-21, Q10 slice 1). Each operator-agent render measures the pinned tree in first-party bytes and from them picks a size tier, divides the files into parts, and maps their coverage in three bands:

- first-party bytes are the sizes the clone's object store records for the blobs that rules `vendored-path` and `generated-path` do not set apart, read with no file body; vendored and generated files, symbolic links and submodules are counted apart and never flatter a band;
- the bands are deep-read (what the authoring session reports it inspected), derived-only (the rest) and withheld (what the run's screen excludes by path); a private repository fails closed: only deep-read files are sized, and the derived-only and withheld bands count files alone, so no size of a file screening might withhold is read or shown;
- a band with no evidence is Unknown, never 0 (VIS-2);
- one reference page, `reference/coverage.html`, and one machine member, `sizeMap`, state the result; the tier chooses nothing yet (no scouts, no atlas pages).

| File | What it holds |
|---|---|
| `proposal.md` | Why, what changes, non-goals |
| `design.md` | The label and numbers, each decision with its alternatives, composition and bytes, residuals |
| `SEMANTIC-DELTA.md` | Exactly what changes against the version 2.68 text (state figure errata), generated from the bytes |
| `proposed/polaris-generation/spec.md` | The complete MODIFIED requirement |
| `GOVERNING-DEPENDENCIES.json` | The union of its warrants (checked by `scripts/check_spec_reconciliation.py` R4); version 2.68's, unchanged |
| `tasks.md` | Delivery |

[Observed] `scripts/check_spec_reconciliation.py` composes this version after 2.68 only once two conditions hold. First, one seven-column ledger row carries its tag, names the installing commit, links the spec at that commit and gives a revert. Second, the spec still hashes to the bytes the row binds. Until then the version is pending and the effective REQ-034 is version 2.68's.

## Rollback after a veto

1. Keep the adoption row as history.
2. First revert the row's own commits, their census, status, index and `tasks.md` changes, keeping the row's text as history.
3. Then revert the commits the row names, with its recorded command.
4. Append a new row recording the veto. A vetoed change is not adopted again without the owner.

With the veto row in place, the checker reads the version 2.68 text as effective again.
