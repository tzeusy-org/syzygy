# Design — declarative recognizers (version 2.72)

[Inferred] This is version 2.72 of REQ-polaris-generation-034, for syzygy-3efd.45 (pursuit 2026-11-21, Q9 slice 3). It is drafted on `agent/syzygy-3efd.45` over main's newest effective REQ-034, CLI and library packs 2.69. Its code follows on the same branch, in separate commits.

## D1. The version label, the predecessor and the numbers

- [Observed] On 2026-11-30 a sweep of every origin tag and `agent/*` branch found REQ-034 versions up to 2.69 tagged or landed, plus 2.80, 2.83 and 2.84. On one branch it found 2.70 (`agent/syzygy-3efd.47-spec`). No ref uses 2.71 to 2.79.
- [Observed] The lead holds 2.71 for syzygy-3efd.55 and reserves 2.81 and 2.82. So this change takes 2.72 and the tag `polaris-dossier-declarative-recognizers-v2.72`.
- [Observed] Rows A-366 to A-369 are held by other lanes, so its row will be the next one free when it lands (A-370 at the time of writing).
- [Inferred] It is built over 2.69, the newest version on main. Versions 2.70 and 2.71 are on branches. Whichever lands first, the others are rebuilt over it by their anchored scripts and rewired, as 2.69 was over 2.84 and 2.68.
- [Observed] REQ-034 goes from 438 to 442 scenarios, and Polaris from 768 to 772, as `scripts/count_polaris_effective_scenarios.py` counts once the row lands.

## D2. A third format, not an optional member

- [Inferred] Version 2.69 fixes each format's members and their order, and `shapePackRefusal` refuses any other key. An optional `recognizers` in format 2 would change what that format admits. So `recognizers` comes with a third format, `polaris-dossier-shape-pack/3`: format 2 plus one required member, last, holding one to eight recognizers.
- [Inferred] A format-3 pack therefore also carries a page plan. A pack that wants recognizers without a page plan is not served by this version. A later format could relax that, but no such pack exists.
- [Inferred] Recognizers do not reach the composed standards, the brief, the brief record or the design packet. The brief asks questions; the tables are evidence from files. So the pack digest that the brief record names covers a format-3 pack's recognizers, but no brief byte depends on them.

## D3. What a recognizer declares

- [Inferred] It declares six members, in order: `id` (the table), `path` (a pattern), `format`, `rows` (the member names to the rows mapping, empty for the root), `key` (the key column's heading) and `columns` (at most eight member names).
- [Inferred] This covers the bead's three examples:
  - commands: a directory of JSON files, each an object keyed by command name;
  - routes: an OpenAPI `paths` mapping keyed by route;
  - configuration keys: a mapping of settings.
- [Inferred] The path pattern is a segment list with at most one `*` per segment, and `*` stands for at least one character and never a `/`.
  - It is not a glob library or a regular expression. There is no `**`, no character class and no alternation. The matcher is a few lines, and a pattern cannot cost more than linear time.
  - A pattern has a fixed number of segments, so a recognizer for files at several depths needs one entry per depth. Accepted: the eight-recognizer limit bounds it, and the forms these files take in practice sit at one depth.
- [Inferred] A cell is a string or null. A column whose member holds a number, list or mapping is a `field-type` fault for the whole file, never a silently dropped cell. That is the fail-closed rule of the manifest recognizers: a file that does not hold what the rule reads is Unknown, never partly read.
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
- [Inferred] A recognizer whose pattern matches nothing gives a complete table with no row. That empty table is distinguishable from a failed one by `candidates` 0 and `complete` true.

## D6. Where the tables go

- [Inferred] On check's report, as `referenceTables` right after `structureRecord`, and only where a selected pack declares a recognizer. They go in no check record, brief, page, figure or `machine.json`.
  - The structure record set the precedent: advice to the author on the report, from the tree and policy alone.
  - A table in a check record would move the record's bytes, and with it what `render` and `inventory-check` compare.
- [Inferred] The selection is the brief's own, from the structure record's traits, so check and brief agree on which packs apply.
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
- [Inferred] The proof is a fixture pack file of format 3, validated by the same `shapePackRefusal` as the shipped packs. It is read by the interpreter over the Redis-shaped synthetic fixture, with synthetic command files added. No real repository is read.

## D8. Scenarios

- [Inferred] Four scenarios:
  - a declared recognizer yields a table: two command files, one missing a column, a member not named and never read, and two non-candidates;
  - a file that fails to parse (`syntax`) and one whose root is an array (`field-type`) make the table incomplete. The all-fail and no-candidate cases are told apart by `complete`;
  - the never-parse rules: a secret-matching directory, a denied path, a detector match in a body, and a detector match in a cell;
  - no declared recognizer gives no member and no byte change, and a malformed format-3 pack is refused, in five ways.
- [Inferred] The Case, Observable, Oracle and Falsifier lines each gain one clause, after the CLI and library packs' own.

## D9. Composition and bytes

- [Observed] `docs/evidence/syzygy-3efd-45/declarative_recognizers_build_spec.py` builds the spec from 2.69's bytes by anchored insertion. `declarative_recognizers_delta.py` writes `SEMANTIC-DELTA.md` from both. Every predecessor line is carried byte for byte except the four validation lines, which gain one clause each.
- [Observed] `declarative_recognizers_wire_reconciliation.py` wires the overlay by replaying #1092 (`efb06da29^1` to `efb06da29`), which wired 2.69 after 2.68, one version on.
  - #1092's replay had renamed the wrong selftest mutant directory: `clip_cases` used 2.68's name and `stferr_cases` 2.69's.
  - The replay sets each of the three versions' cases to its own name. These are names of scratch directories only.
- [Inferred] The code, to follow:
  - format 3 in `shape-packs.ts`;
  - the interpreter in a new module beside `derive.ts`, reusing the manifest readers, `resolveFaults`'s fault order and `manifest-facts.ts`'s dispositions;
  - the report member in `check.ts`;
  - the Redis-shaped fixture's command files, under an option that leaves its pinned bytes unchanged.
- [Inferred] The provider golden does not move: shape packs do not reach the provider mode.
