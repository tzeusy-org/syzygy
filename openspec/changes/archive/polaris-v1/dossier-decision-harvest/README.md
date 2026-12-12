# dossier-decision-harvest

[Inferred] Version 2.75 of the dossier specification line: one MODIFIED REQ-polaris-generation-034 for bead syzygy-3efd.46 (pursuit 2026-11-21, Q9 slice 4). A shape pack may declare harvesters as data. One kind harvests a repository's own decision records as cited cards. The other reads its docs site's navigation and offers its section titles as Pole names.

- A fourth pack format, `polaris-dossier-shape-pack/4`, adds a `harvesters` member after `recognizers`, which may then be empty. Each harvester is data: an `id`, a `kind` and a path pattern. A `docs-navigation` harvester also names a format (`json`, `toml` or `yaml`) and the members that lead to the navigation list.
- A `decision-records` harvester reads only `.md` and `.mdx` paths that the bound screening policy places in `governance-text`, by either stage. Its class gate comes right after the set-apart rule, so no other path is ever named or read, under any later disposition.
  - A path the policy denies or cannot classify (for example one under a `decisions` directory) is counted in `withheld`, and makes the harvest incomplete.
  - A path of another class, or a non-Markdown record, is counted in `otherClass`.
- Every candidate takes the version 2.72 recognizers' dispositions: secret-matching paths are counted and never named; only a body the screen admits whole is read; an excluded, redacted or unreadable body is Unknown and yields nothing. Harvests draw on the shared 400-file read bound only after every reference table is derived.
- A card is a record's level-1 title and, where it has a `Status` heading, its status line. Each is a span of one line of the blob, so a draft that quotes it passes the existing quotation verification. Each card is classed `governance-text` and labelled Inferred. Every harvested string appears on the report only as the text of a member marked `quoted-data`, never inside a string Syzygy writes.
- A navigation harvester reads the top-level entries' titles as Pole name seeds, in the file's order. A file that fails to parse, or holds an entry of another form, is Unknown and yields no seed.
- Check's report carries the harvests as `harvests`, advice to the author. Where the pinned tree cannot be listed it carries an Unknown form, and each bound counts what it leaves out. The harvests never reach a check record, brief, page or provider-mode byte.
- No pack this Syzygy ships declares a harvester at this version, so no shipped pack, brief, brief record, check record or report byte moves.

REQ-034 gains six scenarios, going from 480 to 486, and Polaris goes from 810 to 816 (re-derived over page views 2.74, the predecessor since the second rebuild of 2026-11-30).

| File | What it holds |
|---|---|
| `proposal.md` | Why, what changes, non-goals |
| `design.md` | The label and numbers, and each choice the paragraphs make |
| `SEMANTIC-DELTA.md` | Exactly what changes against the version 2.74 text (page views), generated from the bytes |
| `proposed/polaris-generation/spec.md` | The complete MODIFIED requirement |
| `GOVERNING-DEPENDENCIES.json` | The union of its warrants (checked by `scripts/check_spec_reconciliation.py` R4); version 2.74's, unchanged |
| `tasks.md` | Delivery |

[Observed] `scripts/check_spec_reconciliation.py` composes this version after 2.74 only once two conditions hold:

1. One seven-column ledger row carries its tag, names the installing commit, links the spec at that commit and gives a revert.
2. The spec still hashes to the bytes the row binds.

Until then the version is pending and the effective REQ-034 is version 2.74's.

## Rollback after a veto

1. Keep the adoption row as history.
2. Revert the commit the row names, with its recorded command.
3. Revert the census, status and index changes of the row's own commit.
4. Append a new row recording the veto. A vetoed change is not adopted again without the owner.

With the veto row in place, the checker reads the version 2.74 text as effective again.
