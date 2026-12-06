# dossier-declarative-recognizers

[Inferred] Version 2.72 of the dossier specification line: one MODIFIED REQ-polaris-generation-034 for bead syzygy-3efd.45 (pursuit 2026-11-21, Q9 slice 3). A shape pack may declare recognizers as data, and check derives reference tables from them.

- A third pack format, `polaris-dossier-shape-pack/3`, adds a `recognizers` member after `pagePlan`. Each recognizer is data: a path pattern (literal segments, and at most one `*` per segment), a format (`json`, `toml` or `yaml`), the member names that lead to the mapping whose entries are rows, a key heading, and the column members read from each row.
- Where a selected pack declares one, `syzygy dossier check` derives one table per recognizer. Each candidate takes the dispositions of a manifest recognizer of version 2.14: secret-matching paths are counted and never named, read or parsed; set-apart paths are counted; screened, unconsented, oversize and unreadable files are Unknown; only a body the screen admits whole is parsed, by the version 2.7 and 2.14 readers. A YAML alias, anchor, tag or merge key, a TOML date and a value more than 64 levels deep are `beyond-reader`; parsing builds no typed object and runs no code.
- A file that fails to parse, or holds no rows where its recognizer names them, is Unknown (`unparsed`, with its fault) and makes its table incomplete. A complete table with no row means that no file read declares a row; `candidates` 0 means that no file matched.
- Check's report carries the tables as `referenceTables`, advice to the author, with an Unknown form where the pinned tree cannot be listed, and bounds on tables, reads and rows that count what they leave out. They never reach a check record, brief, page or provider-mode byte.
- Check selects from the shipped packs, or under test from an injected pack set: the one route by which a pack of format 3 reaches it.
- No pack this Syzygy ships declares a recognizer at this version. So no shipped pack, brief, brief record, check record or report byte moves until one does.

REQ-034 gains six scenarios, 438 to 444, and Polaris goes from 768 to 774.

| File | What it holds |
|---|---|
| `proposal.md` | Why, what changes, non-goals |
| `design.md` | The label and numbers, and each choice the paragraphs make |
| `SEMANTIC-DELTA.md` | Exactly what changes against the version 2.71 text (example premise), generated from the bytes |
| `proposed/polaris-generation/spec.md` | The complete MODIFIED requirement |
| `GOVERNING-DEPENDENCIES.json` | The union of its warrants (checked by `scripts/check_spec_reconciliation.py` R4); version 2.71's (and 2.69's), unchanged |
| `tasks.md` | Delivery |

[Observed] `scripts/check_spec_reconciliation.py` composes this version after 2.71 only once two conditions hold. First, one seven-column ledger row carries its tag, names the installing commit, links the spec at that commit and gives a revert. Second, the spec still hashes to the bytes the row binds. Until then the version is pending and the effective REQ-034 is version 2.69's.

## Rollback after a veto

1. Keep the adoption row as history.
2. Revert the commit the row names, with its recorded command.
3. Revert the census, status and index changes of the row's own commit.
4. Append a new row recording the veto. A vetoed change is not adopted again without the owner.

With the veto row in place, the checker reads the version 2.71 text as effective again.
