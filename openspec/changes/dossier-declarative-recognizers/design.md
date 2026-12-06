# Design — declarative recognizers (version 2.72)

[Inferred] This is version 2.72 of REQ-polaris-generation-034, for syzygy-3efd.45 (pursuit 2026-11-21, Q9 slice 3). It is drafted on `agent/syzygy-3efd.45` over main's newest effective REQ-034, first the CLI and library packs 2.69 and, since #1096 and #1097 landed size and coverage 2.70 and example premise 2.71 first, the example premise 2.71 (D13). Its code follows on the same branch, in separate commits.

## D1. The version label, the predecessor and the numbers

- [Observed] On 2026-11-30 a sweep of every origin tag and `agent/*` branch found REQ-034 versions up to 2.69 tagged or landed, plus 2.80, 2.83 and 2.84. On one branch it found 2.70 (`agent/syzygy-3efd.47-spec`). No ref uses 2.71 to 2.79.
- [Observed] The lead holds 2.71 for syzygy-3efd.55 and reserves 2.81 and 2.82. So this change takes 2.72 and the tag `polaris-dossier-declarative-recognizers-v2.72`.
- [Observed] Rows A-366 to A-369 are held by other lanes, so its row will be the next one free when it lands (A-370 at the time of writing).
- [Inferred] It is built over 2.69, the newest version on main. Versions 2.70 and 2.71 are on branches. Whichever lands first, the others are rebuilt over it by their anchored scripts and rewired, as 2.69 was over 2.84 and 2.68.
- [Observed] REQ-034 goes from 451 to 457 scenarios, and Polaris from 781 to 787, as `scripts/count_polaris_effective_scenarios.py` counts once the row lands; over 2.69 it went from 438 to 444, and Polaris from 768 to 774 (D13).

## D2. A third format, not an optional member

- [Inferred] Version 2.69 fixes each format's members and their order, and `shapePackRefusal` refuses any other key. An optional `recognizers` in format 2 would change what that format admits. So `recognizers` comes with a third format, `polaris-dossier-shape-pack/3`: format 2 plus one required member, last, holding one to eight recognizers.
- [Inferred] A format-3 pack therefore also carries a page plan. A pack that wants recognizers without a page plan is not served by this version. A later format could relax that, but no such pack exists.
- [Inferred] Recognizers do not reach the composed standards, the brief, the brief record or the design packet. The brief asks questions; the tables are evidence from files. So the pack digest that the brief record names covers a format-3 pack's recognizers, but no brief byte depends on them.

## D3. What a recognizer declares

- [Inferred] It declares six members, in order: `id` (the table), `path` (a pattern), `format`, `rows` (the member names to the rows mapping, empty for the root), `key` (the key column's heading) and `columns` (at most eight member names).
  - `id` and `key` are 1 to 64 characters, so every literal a recognizer declares has a bound (review note 9).
  - `columns` may be empty. That gives a key-only table: the names a file declares, with no member of a row read. A list of commands is useful without its summaries, and a recognizer that reads less reads less.
- [Inferred] This covers the bead's three examples:
  - commands: a directory of JSON files, each an object keyed by command name;
  - routes: an OpenAPI `paths` mapping keyed by route;
  - configuration keys: a mapping of settings.
- [Inferred] The path pattern is a segment list with at most one `*` per segment, and `*` stands for at least one character and never a `/`.
  - It is not a glob library or a regular expression. There is no `**`, no character class and no alternation. The matcher is a few lines, and a pattern cannot cost more than linear time.
  - A pattern has a fixed number of segments, so a recognizer for files at several depths needs one entry per depth. Accepted: the eight-recognizer limit bounds it, and the forms these files take in practice sit at one depth.
- [Inferred] A cell is a string, or null where the row has no such member. A column whose member holds a number, list, mapping or an explicit null is a `field-type` fault for the whole file, never a silently dropped cell (review note 5). That is the fail-closed rule of the manifest recognizers: a file that does not hold what the rule reads is Unknown, never partly read.
  - Cost: a project whose command files hold, say, a numeric arity cannot name `arity` as a column. Such a recognizer must leave that member out, and members it does not name are never read.

## D4. The same dispositions, reader and screen as the manifest recognizers

- [Inferred] A recognizer is a pack-declared path rule in front of the version 2.14 machinery, not a new reader.
  - Dispositions, in order: secret path, set apart, path-not-citable, symbolic link, denied or unplaced path, unconsented class, past the 100th file.
  - The pinned object reader at 1 MiB, the strict UTF-8 decode, the whole-body screen, the readers for each format, and the value checks (256 code units, control characters, a detector match as text).
- [Inferred] Hence the lead's three rules:
  - Recognizers only read files the screened reader admits.
  - No secret-matching path is ever read or parsed: it is counted before any other disposition.
  - A body the screen excludes or redacts is Unknown and never parsed.
- [Inferred] The set-apart rule (vendored, generated and test paths) applies to every recognizer, as it does to the package and infrastructure recognizers.
  - Without it, a pattern such as `*/commands/*.json` would read vendored copies, whose rows describe someone else's project.
  - Cost: a recognizer cannot read test fixtures. Accepted.

## D5. Faults: a failed file is a finding on the table, never an empty table

- [Inferred] A body that does not parse, or parses but does not hold the rows its recognizer names, is Unknown with the reason `unparsed` and the first fault in the manifest recognizers' order. Such bodies include:
  - a missing member on the way to the rows;
  - a rows value that is not a mapping;
  - a row whose value is not a mapping;
  - a non-string column.
- [Inferred] "Finding" here is the file's named Unknown entry and the table's `complete` false, not a check finding.
  - A table is advice. A check finding would gate a draft on a file the draft may not cite.
  - The manifest facts take the same course: a failed manifest is a named Unknown file, never a finding.
- [Inferred] `complete` is true exactly when `secretPathsLeftOut`, `unknown` and `valuesLeftOut` are all 0.
  - A set-apart path does not make a table incomplete: it is outside the repository's own declarations by rule.
  - A secret-matching path does make it incomplete: its rows are unseen, not excluded by choice.
- [Inferred] A complete table with no row means that no file read declares a row under the named field, never that a file failed. It arises three ways: no candidate (`candidates` 0), every candidate set apart, or every file read declaring an empty rows mapping. A failed file always makes `complete` false (review note 6).

## D6. Where the tables go

- [Inferred] On check's report, as `referenceTables` right after `structureRecord`, and only where a selected pack declares a recognizer. They go in no check record, brief, page, figure or `machine.json`.
  - The structure record set the precedent: advice to the author on the report, from the tree and policy alone.
  - A table in a check record would move the record's bytes, and with it what `render` and `inventory-check` compare.
- [Inferred] The selection is the brief's own, from the structure record's traits, so check and brief agree on which packs apply.
- [Inferred] Where the pinned tree cannot be listed there is no structure record, so no pack is selected. If the pack set holds a pack that declares a recognizer, the member is then `{"format", "state": "unknown", "why"}`, as `manifestFacts` is, never omitted and never an empty table (VIS-2). With the shipped packs, none of which declares one, the member stays absent, so no report byte moves (review finding 2).
- [Inferred] Every row and table is labelled Inferred. The bead stages recognizers as other recognizers are staged: fixtures and a recorded mutation run before any claim of Observed. This version records the mutation run but keeps the label constant, as version 2.7 did.

## D7. No shipped pack declares a recognizer

- [Inferred] This version ships the format and the interpreter, not a recognizer. A shipped recognizer would be:
  - selected on real trees;
  - shown to authors;
  - tied to a project's file layout, which is exactly the project-specific rule the bead forbids in code.
- [Inferred] A recognizer for one family of projects belongs in its own pack, behind its own trait rule and its own version, with corpus evidence. That is a later change.
- [Inferred] So, once the code lands, nothing moves:
  - no shipped pack's bytes or digest;
  - no selection, brief, brief record or check record;
  - no check report: every selected pack is shipped, so `referenceTables` is absent;
  - no page, `machine.json` or provider-mode byte.
- [Inferred] The proof is a fixture pack file of format 3, validated by the same `shapePackRefusal` as the shipped packs. It reaches check through the injected pack set (D11) and is read over the Redis-shaped synthetic fixture, with synthetic command files added. No real repository is read.

## D8. Scenarios

- [Inferred] Six scenarios:
  - a declared recognizer yields a table: two command files, one missing a column, a member not named and never read, and two non-candidates;
  - a file that fails to parse (`syntax`) and one whose root is an array (`field-type`) make the table incomplete. The all-fail and no-candidate cases are told apart by `complete`;
  - the never-parse rules: a secret-matching directory, a denied path, a detector match in a body, and a detector match in a cell;
  - no declared recognizer gives no member and no byte change, an unlisted tree with an injected recognizer gives the Unknown member, and a malformed format-3 pack is refused, in five ways;
  - a TOML entry written across a header, another table and a later sub-table spans lines 1 to 8, and a TOML date in an unnamed member is `beyond-reader`;
  - a YAML anchor and alias, a `!!python/object` tag, a `!!str` tag and a merge key are each `beyond-reader`, and the depth bound holds at 64 and refuses 65.
- [Inferred] Scenario 1 also fixes the two sharpest path cases: `*` never matches zero characters, and a path one segment deeper never matches (review note 11).
- [Inferred] The Case, Observable, Oracle and Falsifier lines each gain one clause, after the CLI and library packs' own.

## D9. Composition and bytes

- [Observed] `docs/evidence/syzygy-3efd-45/declarative_recognizers_build_spec.py` builds the spec from its predecessor's bytes by anchored insertion, 2.69's at first and 2.71's since the rebuild (D13). `declarative_recognizers_delta.py` writes `SEMANTIC-DELTA.md` from both. Every predecessor line is carried byte for byte except the four validation lines, which gain one clause each.
- [Observed] `declarative_recognizers_wire_reconciliation.py` wires the overlay by replaying #1092 (`efb06da29^1` to `efb06da29`), which wired 2.69 after 2.68, one version on.
  - #1092's replay had renamed the wrong selftest mutant directory: `clip_cases` used 2.68's name and `stferr_cases` 2.69's.
  - The replay sets each of the three versions' cases to its own name. These are names of scratch directories only.
- [Inferred] The code, to follow:
  - format 3 in `shape-packs.ts`;
  - the interpreter in a new module beside `derive.ts`, reusing the manifest readers, `resolveFaults`'s fault order and `manifest-facts.ts`'s dispositions;
  - the report member in `check.ts`;
  - the Redis-shaped fixture's command files, under an option that leaves its pinned bytes unchanged.
- [Inferred] The provider golden does not move: shape packs do not reach the provider mode.

## D10. The readers build data and run nothing

- [Inferred] A pattern widens which files are parsed, beyond the fixed basenames of version 2.7. So the parser's limits are stated for recognizers, not left to "its rule" (review finding 1, lead ruling as an agent decision).
- [Inferred] A YAML body holding an alias, an anchor, an explicit tag (any `!` tag, `!!` core tags included), a merge key or a directive is `beyond-reader`, wherever it occurs, read member or not. This is the 2.14 refusal, extended to declarative recognizers.
  - An alias is never expanded, so the expansion attack (a small body expanding to a huge value) has nothing to expand.
  - A tag is never resolved, so no tag can name a constructor.
  - Refusing a form in an unread member is deliberate. The reader reads the whole body to know it is valid, and a body that uses these forms anywhere is not plain data.
- [Inferred] Parsing builds only strings, numbers, booleans, nulls, sequences and mappings. It constructs no other type, resolves no reference and runs no code (SEC-3). A TOML date is `beyond-reader`, as the 2.7 reader already has it.
- [Inferred] Nesting depth: a value more than 64 levels below the root is `beyond-reader` (review note 4).
  - The shared readers already stop past 256 levels. Their stop points differ by one level between formats. So the interpreter imposes its own bound of 64 on the parsed tree, which is the same in every format and well inside every reader's.
  - Real command, route and settings files nest a handful of levels.

## D11. The injected pack set

- [Inferred] No shipped pack declares a recognizer (D7), and a pack is never read from a file at run time. So without a stated route the scenarios had no producible case (CC-SPEC-4; review finding 3, lead ruling).
- [Inferred] Check selects from a pack set: the shipped packs, or, under test only, a set injected through check's dependencies (`CheckDeps.shapePacks`).
  - Each injected pack passes the shipped packs' refusal rules, and is selected only by the trait its `selectedBy` names. The default pack still comes first.
  - Check runs those rules itself on whatever its dependencies carry, and refuses a malformed set with the stage `shape-packs` and the rule broken, before it derives anything from the tree. It does not rely on the caller having used `injectedPackSet` (code review note 2).
  - No command, flag, environment variable or file read supplies a pack, so no operator path gains a recognizer.

## D12. Bounds on reads, tables, rows and bytes

- [Inferred] Overlap is allowed: two recognizers, of one pack or two, may match one path, and each reads it on its own (review note 8). Forbidding it would make one pack's recognizer depend on another's pattern.
- [Inferred] Reads: at most 400 files across one check's recognizers, beside each recognizer's own 100. A candidate past it is `over-read-limit`, a named Unknown, never silently skipped.
- [Inferred] Tables: at most 16 per member. Further recognizers are counted in `tablesNotListed` and never read.
- [Inferred] Rows: at most 1,000 listed across the member, tables in order. Each table counts its unlisted rows in `rowsNotListed` (review note 7).
- [Inferred] Bytes, encoded as JSON without whitespace:
  - a row holds at most 2,816 code units of strings (a key of 256, eight cells of 256, a path of 512), none a control character and none a lone surrogate, so at most 3 bytes each (a lone surrogate would be re-escaped in 6; code review finding 1), plus under 150 bytes of framing: under 8,600 bytes;
  - 1,000 rows take under 8,600,000 bytes;
  - a file entry's path is at most 512 code units, or a non-citable path's shown form, whose first 512 code units take at most 7 bytes each once escaped twice, plus a short suffix and under 150 bytes of framing: under 3,800 bytes;
  - 16 tables of 100 files take under 6,080,000 bytes;
  - together under 15,000,000 bytes. Table headers (a pattern of 512 code units and eight column names of 256) add under 150,000 bytes.

## D13. Rebuilt over example premise 2.71

- [Observed] Size and coverage 2.70 (A-366, #1096) and example premise 2.71 (A-369, #1097) landed first, so this version is rebuilt over 2.71. The build script changes only its four predecessor constants; the delta script names 2.71, its row and its tag. The added and amended text is unchanged: the semantic delta still lists 42 inserted lines and the same four amended lines, now over 2.71's 3,122 lines.
- [Observed] The rebuild proof (`docs/evidence/syzygy-3efd-45/declarative_recognizers_rebuild_proof.py`) reads git objects alone. A three-way merge of 2.72-over-2.69 and 2.71 over 2.69 equals the rebuilt 2.72 once the header lines are taken from the rebuild. Versions 2.70 and 2.71 amend the Case, Oracle and Falsifier lines this version also amends, each by its own clause at a different place, so the proof first applies both clauses to each of those three lines (and writes the Observable line between them, which only this version amends, into both sides); the merge is then clean. Every rebuilt line that differs from 2.71 is one of this version's 43 added or amended lines, one of those three, or a header line. Its negative control is refused.
- [Observed] The reconciliation and the counter are rewired by replaying 2.71's own wiring over 2.70 one version on (`declarative_recognizers_wire_over_2_71.py`), in place of `declarative_recognizers_wire_reconciliation.py`'s wiring over 2.69. The census is derived by `scripts/count_polaris_effective_scenarios.py`: REQ-034 451 to 457, Polaris 781 to 787.

## Review

| Review | Over | Verdict | Findings | Raw |
|---|---|---|---|---|
| R-RECOG-SPEC-1, spec | `cd26daa86` | REVISE | 3 blocking, 10 notes (one positive, one mechanical) | `docs/reviews/syzygy-3efd-45/R-RECOG-SPEC-1-RAW.md` |
| R45-CODE-REVIEW, code | `5c3d839ac` | REVISE | 1 blocking, 5 notes; four touch the spec, as errata inside 2.72 before adoption | `docs/reviews/syzygy-3efd-45/R45-CODE-REVIEW-RAW.md` |

[Observed] The raw is retained byte-identical. Its summary line says 9 notes; it lists 10 (findings 4 to 13). The lead's rulings on each are agent decisions, recorded here as such.

- 1 (blocking, YAML forms and no code): D10. Paragraph 2 refuses an alias, an anchor, a tag, a merge key and a directive as `beyond-reader`, states the no-code clause, and the Falsifier line names an expanded alias, a read tag, a typed object and code run. The YAML scenario fixes each form.
- 2 (blocking, an Unknown member): D6. The member carries `state`, with an Unknown form where the tree cannot be listed and the pack set declares a recognizer. No pack is selected without the structure record. Scenario 4 fixes it.
- 3 (blocking, no producible case): D11. Paragraph 1 and the Case line name the injected pack set; scenario 1 uses it.
- 4 (depth): D10, a bound of 64.
- 5 (explicit null): D3 and paragraph 2; scenario 2's AND clause.
- 6 ("empty means no file matched"): the sentence is replaced; D5.
- 7 (bytes): D12; rows bounded across the member, the byte bound derived.
- 8 (overlap and total reads): D12.
- 9 (literal bounds): D3; `id` and `key` 1 to 64, empty `columns` admitted and said to be.
- 10 (TOML lines): paragraph 2 defines the span; the TOML scenario fixes lines 1 to 8 across a header, another table and a later sub-table.
- 11 (TOML, YAML and path cases): two scenarios added, and scenario 1 fixes the two path cases. Census re-derived: REQ-034 444, Polaris 774 once the row lands.
- 12 (positive, security): no change.
- 13 (mechanical): the build and delta scripts re-run; the reconciliation pin moves to the new spec digest.

### Code review, and the errata it made inside 2.72

[Observed] R45-CODE-REVIEW found the reader secure against every hostile YAML input it tried. Its findings touch the spec in four places. Version 2.72 is not adopted yet, so these are errata inside it, with no new version: the spec is rebuilt by the same script, and the reconciliation pin moves to its new digest. The lead's rulings are agent decisions.

- 1 (blocking, the byte bound): a JSON `\ud800` escape decodes to a lone surrogate, which passed the value checks and is re-escaped in 6 bytes, so a tree's rows and files reached 15,360,460 bytes in the review.
  - Errata: a key or cell holding a lone surrogate is left out and counted in `valuesLeftOut`, beside the control-character rule. A lone surrogate is not Unicode text. With it gone, the 3-bytes-per-code-unit premise of D12 holds again.
  - Tests:
    - the refusal itself;
    - a tree of the review's kind, which took 15,289,600 bytes with the check removed, now under 100,000;
    - a scripted worst case of 16 tables, 1,000 rows and 1,600 files, measured between 13,000,000 and 15,000,000 bytes.
- 2 (the `declares-any-v3` equivalence held only by convention): check now validates an injected set itself (D11). The survivor dies by a different test: the interpreter, given a format-3 pack with no `recognizers` member, yields no member.
- 3 (an alias with no anchor): three fixtures, in a block value, a flow item and a key, each in an unread member.
- 4 (a `rows` member named `#`): the readers write a list element's step as `#`, so a repeated name under a list element at that step counted as read.
  - Errata: the duplicate clause now says so, naming `duplicate-key` for that case, rather than changing the shared readers' path form, which the manifest recognizers also read. A fixture pins both outcomes.
- 5 (an empty YAML body): the shared 2.7 reader calls an empty or white-space body `syntax`, and a body of comments alone has no value (`field-type`).
  - Errata: the clause now says both, rather than changing the reader the manifest recognizers share. A fixture pins both, with the empty TOML body (an empty table) and the empty JSON body (`syntax`).
- 6 (TOML depth): the 64/65 pair is added for TOML, through arrays and through dotted keys.
