#!/usr/bin/env python3
"""Build, over CLI and library packs 2.69, the MODIFIED REQ-polaris-generation-034 in which a shape pack may declare recognizers as
data, a path pattern and a field of a JSON, TOML or YAML file, that yield reference tables on check's report (syzygy-3efd.45, pursuit
2026-11-21 Q9 S3).

Built from the predecessor's bytes by anchored edits; every edit asserts its anchor occurs exactly once.
Usage: declarative_recognizers_build_spec.py <worktree> <out>.

1. Three paragraphs right after the predecessor's page-plan paragraph that begins "The page plan SHALL compose as the dimensions do"
   (design.md D2 to D6): the third pack format and a recognizer's members; the candidates, dispositions, parsing, faults and rows; and
   the report member.
2. Six scenarios right after the scenario "Excluded paths and near misses hold no trait" (design.md D8).
3. In place: the Case, Observable, Oracle and Falsifier lines gain one clause each for the recognizers, after the CLI and library
   packs' own.
"""
import pathlib
import sys

V = '2.72'
W = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
PREDECESSOR = 'openspec/changes/dossier-cli-library-packs/proposed/polaris-generation/spec.md'
PRED_TITLE = '# Dossier CLI and library packs'
PRED_VERSION = '2.69'
PRED_NAME = 'CLI and library packs'
ANCHOR = 'The page plan SHALL compose as the dimensions do:'
SCENARIO_ANCHOR = '#### Scenario: Excluded paths and near misses hold no trait'
NEXT_SCENARIO = '#### Scenario: Code-read thesis marked'
src = (W / PREDECESSOR).read_text(encoding='utf-8')

lines = src.split('\n')
assert lines[0].startswith(PRED_TITLE), lines[0]
assert lines[2].startswith(f'Candidate version {PRED_VERSION}'), lines[2][:40]
lines[0] = '# Dossier declarative recognizers: reference tables a shape pack declares as data'
lines[2] = (f"Candidate version {V}; binds nothing until its agent adoption row in AGENT-ADOPTIONS.md and its version tag. One "
            "MODIFIED requirement, REQ-polaris-generation-034, whose complete text below replaces the effective text that "
            f"the {PRED_NAME} version {PRED_VERSION} gave it. A shape pack may declare recognizers as data: a path pattern, "
            "a format (JSON, TOML or YAML) and the field whose entries are rows, with the members each row's cells are read "
            "from. A third pack format carries them. Where a selected pack declares one, check derives a reference table per "
            "recognizer, such as the commands, routes or configuration keys a repository declares in files, through the "
            "same screened reader, dispositions and faults as the manifest recognizers, and carries the tables on its report "
            "as advice. A file that fails to parse is named and Unknown and makes its table incomplete, never an empty table; "
            "no secret-matching path is read or parsed; a YAML alias, anchor, tag or merge key is refused, and parsing builds "
            "no typed object and runs no code. Check selects from the shipped packs, or under test from an injected pack set, "
            "the one route by which a pack of format 3 reaches it. No shipped pack declares a recognizer at this version, so no brief, "
            "check record, page or provider-mode byte changes. Every other sentence and scenario of the predecessor is "
            "carried unchanged; the exact changes are in SEMANTIC-DELTA.md. Unmentioned effective requirements are unchanged.")

at = [k for k, line in enumerate(lines) if line.startswith(ANCHOR)]
assert len(at) == 1, at

CONTROL = 'no code point U+0000 to U+001F or U+007F'

FORMAT = (
    f'From version {V} a shape pack may also declare recognizers: data that reads a field of a JSON, TOML or YAML file and '
    'yields a reference table, such as the commands, routes or configuration keys a repository declares in files. A pack '
    'that declares one is of format `polaris-dossier-shape-pack/3`, a pack of format `polaris-dossier-shape-pack/2` in '
    'every respect but its `format` string and one member: after `pagePlan` it carries `recognizers`, a list of one to '
    'eight entries, each `{"id", "path", "format", "rows", "key", "columns"}`, with exactly those members in that order. '
    '`id` is the table\'s identity, 1 to 64 lower-case letters, digits and hyphens starting with a letter, unique in its '
    'pack; '
    '`path` is a path pattern; `format` is one of `json`, `toml` and `yaml`; `rows` is a list of at most eight member '
    'names, the members that lead from the document\'s root to the mapping whose entries are the table\'s rows, the empty '
    'list naming the root; `key` is the heading of the table\'s key column, in `id`\'s grammar; and `columns` is a list '
    'of at most eight distinct member names, each read from a row\'s mapping, the empty list giving a key-only table, '
    'which names the entries the files declare and reads no member of a row. A member name is a string of 1 to 256 UTF-16 '
    f'code units carrying {CONTROL}. A path pattern is a string of 1 to 512 UTF-16 code units carrying {CONTROL}, made of '
    'one or more segments joined by `/`, no segment empty, `.` or `..`, and no segment holding more than one `*`. A blob '
    'path matches a pattern when it has exactly as many segments and each of its segments matches the pattern\'s segment '
    'in the same place: a pattern segment without `*` matches exactly that segment, and one with `*` matches a segment '
    'that begins with the text before the `*`, ends with the text after it, and is longer than the two together, so `*` '
    'stands for at least one character and never for a `/`. A recognizer is data: a pack carries no code, and a pattern '
    'is never a regular expression. A pack of format 3 that breaks any of these rules is refused as a malformed pack of '
    'any format is. Its page plan composes as a pack of format 2\'s does; its recognizers reach neither the composed '
    'standards, nor the brief, nor the brief record, nor the rendered-design packet. The pack set check selects from is '
    'the packs this Syzygy ships; under test, and only there, a pack set is injected through check\'s dependencies in '
    'its place, each injected pack refused where it breaks a rule above as a shipped pack would be (check itself refuses '
    'such a set, with the stage `shape-packs` and the rule broken, before it derives anything from the tree) and '
    'selected only by '
    'the trait its `selectedBy` names, the default pack still first. That injection is the one route by which a pack of '
    'format 3 reaches check: no command, flag, environment variable or file read supplies a pack. No pack this Syzygy '
    'ships is of format 3 at this version, so no shipped pack, selection, brief or brief record changes a byte.')

TABLES = (
    'Where at least one selected pack declares a recognizer, `syzygy dossier check`, for each draft revision it checks, '
    'SHALL also derive reference tables, one per declared recognizer, in selection order and, within a pack, in its '
    '`recognizers` order, the first 16 derived and the rest counted in `tablesNotListed` and never read. The selection is '
    'the one `syzygy dossier brief` makes, over the pack set above, from the traits of the structure record check '
    'derives from the same listing; where the structure record is not derived, because the pinned tree could not be '
    'listed, no pack is selected. The tables are derived from the tree listing check takes for its census, the '
    'blobs it reads, the bound screening policy and the run\'s content classes alone, never from the draft. A '
    'recognizer\'s candidates are the blob entries of the pinned tree (modes 100644, 100755 and 120000) whose path its '
    'pattern matches; a submodule or any other entry is never a candidate. Two recognizers, of one pack or of two, may '
    'match one path, and each reads it on its own, as a manifest recognizer reading the same path does. Each candidate takes exactly one disposition, '
    'in the order and by the rules a recognizer of version 2.14 takes them, with that version\'s set-apart rule, its '
    'limit of 100 files read and listed, its reader and object bound, and its body screen; across the recognizers of one '
    'check at most 400 files are read in all, and a candidate that would be read past the 400th is Unknown '
    '`over-read-limit` and never read, as one past its recognizer\'s 100th is. A candidate whose path, or any '
    'of whose directory prefixes, a secret detector of the bound screening policy matches is counted in '
    '`secretPathsLeftOut` and is never named, read or parsed; a vendored, generated or test path is counted in '
    '`setApart` and never named or read; a named file is Unknown and never read for `path-not-citable`, '
    '`symbolic-link`, `denied-path`, `unknown-extraction-class`, `class-not-consented` or `over-read-limit`; a file read '
    'is Unknown for `too-large`, `object-read-refused`, `not-utf8-text`, `secret-detector-match`, `active-content` or '
    '`redacted-body`; and only a body the screen admits whole is parsed. A body is parsed as its recognizer\'s `format` '
    'names, by the reader the recognizers of versions 2.7 and 2.14 use for that format: one JSON text (RFC 8259); TOML '
    'v1.0.0; or one YAML 1.2 document under the core schema, a second document being `beyond-reader`. As for the '
    'recognizers of version 2.14, a YAML body that holds, anywhere, an alias, an anchor, an explicit tag (any tag written '
    'with `!`, the core schema\'s `!!` tags included), a merge key (`<<`) or a directive is `beyond-reader`, and an '
    'alias is never expanded; a TOML date, time or date-time is `beyond-reader` wherever it occurs; and a body in which '
    'a value lies more than 64 levels below the root, the root\'s own members being at level 1, is `beyond-reader`. '
    'Parsing builds only strings, numbers, booleans, nulls, sequences and mappings: it constructs no other type, resolves '
    'no reference and runs no code (SEC-3). A body that does '
    'not parse, or that parses but does not hold the rows its recognizer names, is Unknown with the reason `unparsed` and '
    'the first of these faults that applies, in this order: `duplicate-key`, where a name is repeated in a mapping the '
    'recognizer reads, those being every mapping on the way from the root to the rows mapping, the rows mapping and each '
    'row\'s mapping, the readers naming a list element\'s step `#`, so that where `rows` names `#` a mapping under a '
    'list element at that step is read as one under a member `#` would be; `syntax`, where the text is not valid in its '
    'format, a name repeated in any TOML table or YAML mapping included, and a YAML body that is empty or holds only '
    'white space included, as the readers of version 2.7 have it; `field-type`, where the document has no value, a YAML '
    'body holding only comments included, where the root, a member named on the way to the '
    'rows or the rows mapping is absent or not a mapping, where a row\'s key is not a string or its value is not a '
    'mapping, or where a column\'s member is present and is not a string, a member whose value is null included; and '
    '`beyond-reader`, where the reader met a form '
    'it does not read. Such a file yields no row. A body that parses yields one row per entry of the rows mapping: its '
    'key the entry\'s key, its cells each column\'s string in `columns` order, or null where the row\'s mapping has no '
    'such member, and its lines those of the entry\'s key and value, as a `job` fact\'s are, or, in TOML, from the first '
    'to the last line on which the entry\'s table header, its key, or a key or table under it is written, those lines '
    'contiguous or not; no member a recognizer does '
    'not name is read. A row whose key or any cell is longer than 256 UTF-16 code units, carries a code point U+0000 to '
    'U+001F or U+007F, holds a lone surrogate (a code unit U+D800 to U+DFFF not paired as UTF-16 pairs them), which is '
    'not Unicode text, or is matched by a secret detector of the bound policy read as text with no path is left out and '
    'counted in its file\'s and its table\'s `valuesLeftOut`. A file that fails to parse never yields an empty table: it '
    'is named, Unknown, and makes its table incomplete.')

REPORT = (
    'Check\'s report, and no check record, SHALL carry the tables as its member `referenceTables`, right after '
    '`structureRecord`, where at least one selected pack declares a recognizer, and SHALL carry no such member '
    'otherwise, save the Unknown form below: `{"format": "polaris-dossier-reference-tables/1", "state": "derived", '
    '"screeningPolicy": {"policyId", "policyVersion", "sha256"}, "tables": [...], "tablesNotListed"}`, with the bound '
    'policy\'s identity. Where no pack is selected because the pinned tree could not be listed, and the pack set holds a '
    'pack that declares a recognizer, the member is `{"format": "polaris-dossier-reference-tables/1", "state": "unknown", '
    '"why": "the pinned tree could not be listed (<reason>)"}`, never omitted and never an empty table. Each table is `{"pack", "recognizer", "path", '
    '"format", "label": "inferred", "key", "columns", "candidates", "secretPathsLeftOut", "setApart", "inferred", '
    '"unknown", "valuesLeftOut", "complete", "files": [...], "filesNotListed", "rows": [...], "rowsNotListed"}`: `pack` '
    'is the declaring pack\'s identity and `recognizer` its recognizer\'s `id`; `path`, `format`, `key` and `columns` are '
    'as declared; the counts, `files` and `filesNotListed` are as a manifest recognizer\'s entry states them, `files` in '
    'the same order and entry form, an Inferred file\'s `facts` counting the rows it yields, listed or not; `complete` is '
    'true exactly when `secretPathsLeftOut`, `unknown` and `valuesLeftOut` are all 0; and `rows` holds the table\'s rows '
    'in code-unit order of key, then path, then first line, each `{"key", "cells": [...], "path", "lines": [<first>, '
    '<last>]}`, while the member lists fewer than 1,000 rows in all, tables in their order, and `rowsNotListed` counts '
    'the rest of its rows, so a row past that bound is counted, never silently dropped. A row holds at most 2,816 UTF-16 '
    'code units of strings, none a control character or a lone surrogate; a table lists at most 100 files, each path at most 512 code units '
    'or, for a path not citable, its shown form of at most 512; and the member holds at most 16 tables: so its rows and '
    'files, encoded as JSON without whitespace, take fewer than 15,000,000 bytes whatever the tree holds. A complete table with no row means '
    'that no file read declares a row under the named field, never that a file failed; `candidates` 0 is the sign that '
    'no file matched. A row states only what one file '
    'declares under the named field, never that a command, route or key exists, is reached or takes effect at run time. '
    'The tables are advice to the author, Inferred whatever evidence exists, and reach no check record, brief, page, '
    'figure, `machine.json` member, review packet or provider-mode byte. The interpreter is generic: it holds no rule '
    'that names a repository, a project, a path or a field; every path and field it reads comes from a pack.')

lines[at[0] + 1:at[0] + 1] = ['', FORMAT, '', TABLES, '', REPORT]


def amend(anchor: str, new: str) -> None:
    """Replace `anchor` by `new` in the one requirement line that holds it; the anchor occurs exactly once in the whole text."""
    hits = [k for k, line in enumerate(lines) if anchor in line]
    assert len(hits) == 1 and lines[hits[0]].count(anchor) == 1, (anchor, hits)
    lines[hits[0]] = lines[hits[0]].replace(anchor, new)


amend('and a brief record naming `cli@1` or `library@1` whose recomposed digest differs.',
      'and a brief record naming `cli@1` or `library@1` whose recomposed digest differs. With declarative recognizers, '
      'vary each path-pattern form (a literal segment, a `*` at a segment\'s start, middle and end, a segment that is '
      '`*` alone, and a path one segment longer or shorter), each format, each fault and their order, each disposition '
      'ground against a candidate, each value check, a recognizer with no candidate, and a pack of format 3 with a '
      'member missing, added or out of order, or a recognizer member out of its grammar; every such pack reaches check '
      'through a pack set injected under test, the one route the text names. Vary also a YAML alias, anchor, explicit '
      'tag and merge key, read or unread; a TOML date; a value 64 and 65 levels below the root; a column whose value is '
      'null; a TOML entry written across a header, dotted keys and a later sub-table; empty `columns`; an `id` of 64 '
      'and 65 code units; two recognizers matching one path; the 400-read, 1,000-row and 16-table bounds; and a pinned '
      'tree that cannot be listed.')
amend("each shipped pack's bytes and a malformed pack's refusal;",
      "each shipped pack's bytes and a malformed pack's refusal; check's report's `referenceTables`, its `state`, "
      "each table's counts, files and rows, `tablesNotListed`, the Unknown form, and the member's absence;")
amend('fixed in the fixture as literals written from this text\'s lines, never from the pack files;',
      'fixed in the fixture as literals written from this text\'s lines, never from the pack files; for declarative '
      'recognizers, each fixture\'s candidates, dispositions, faults, rows, cells, lines and counts written by hand from '
      'the fixture files by these rules, never from the interpreter\'s code;')
amend('or lists the three trait rules in another order.',
      'or lists the three trait rules in another order. A file that fails to parse yields an empty table or a complete '
      'one; a secret-matching candidate is read, parsed or named; a body the screen does not admit whole is parsed; a '
      '`*` matches no character or a `/`; a set-apart or secret-matching path yields a row; a member a recognizer does '
      'not name is read; `referenceTables` appears where no selected pack declares a recognizer, or reaches a check '
      'record, brief, page or provider-mode byte. An alias is expanded, a tagged value is read, a typed object is '
      'constructed or code runs while a body is parsed; a null column yields a cell; the member is omitted or holds an '
      'empty table where the tree could not be listed and the pack set declares a recognizer; a row, table or read past '
      'its bound is dropped uncounted; a pack of format 3 reaches check by any route but the injected pack set.')

s = [k for k, line in enumerate(lines) if line == SCENARIO_ANCHOR]
n = [k for k, line in enumerate(lines) if line == NEXT_SCENARIO]
assert len(s) == 1 and len(n) == 1 and n[0] > s[0], (s, n)
assert lines[n[0] - 1] == '', 'a blank line precedes the next scenario'

RECOGNIZER = ('`{"id": "commands", "path": "src/commands/*.json", "format": "json", "rows": [], "key": "command", '
              '"columns": ["summary", "group", "since"]}`')
SCENARIOS = [
    '#### Scenario: A declared recognizer yields a reference table',
    '',
    '- **WHEN** a pack of format `polaris-dossier-shape-pack/3`, in a pack set injected under test and selected by its '
    'trait, declares the one recognizer '
    f'{RECOGNIZER}, and the pinned tree holds a file `get.json` in the directory `src/commands` whose value is an object with the one member `GET`, '
    'an object whose members `summary`, `group` and `since` are strings and whose member `arity` is a number, '
    'a file `set.json` in the same directory whose value is an object with the one member `SET`, an object with the string members '
    '`summary` and `group` and no `since`, a file `README.md` in that directory and `src/server.c`, each admitted by the bound '
    'screening policy',
    '- **THEN** check\'s report carries `referenceTables` with one table whose `candidates` is 2, `inferred` 2, '
    '`unknown` 0, `valuesLeftOut` 0 and `complete` true, and whose `rows` are the row `GET` with the three strings and '
    'then the row `SET` with its two strings and a null `since`, each with its file\'s path and the lines of its key and '
    'value',
    '- **AND** no cell holds the `arity` value; `README.md`, `src/server.c`, a file `.json` in `src/commands` (`*` '
    'matching no character) and `get.json` in `src/commands/x` (one segment deeper) are no candidate; and the '
    'interpreter\'s code names neither `commands` nor any field the pack names',
    '',
    '#### Scenario: A file that fails to parse makes its table incomplete, never empty',
    '',
    '- **WHEN** the recognizer above has three candidates in `src/commands`: `get.json` as above, `del.json` whose text '
    'ends inside an unterminated object, and `list.json` whose value is an array',
    '- **THEN** `del.json` is Unknown with the reason `unparsed` and the fault `syntax`, `list.json` is Unknown with '
    '`unparsed` and `field-type`, and the table\'s `inferred` is 1, `unknown` 2 and `complete` false, its one row `GET`',
    '- **AND** a candidate whose `since` member is null is Unknown with `unparsed` and `field-type`; where every '
    'candidate fails to parse the table holds no row and is not complete, while a recognizer whose pattern matches no '
    'path gives a table with no row that is complete and whose `candidates` is 0',
    '',
    '#### Scenario: Recognizers never parse a secret-matching or withheld file',
    '',
    '- **WHEN** the recognizer above has a candidate under a directory whose name a secret detector of the bound policy '
    'matches, a candidate the screen\'s path outcome denies, and a candidate whose body a secret detector matches',
    '- **THEN** the first is counted in `secretPathsLeftOut`, named nowhere and never read, the second is Unknown '
    '(`denied-path`) and never read, the third is read and is Unknown (`secret-detector-match`) and is never parsed, and '
    'the table is not complete',
    '- **AND** a row whose cell a secret detector matches as text is left out and counted in `valuesLeftOut`, and its '
    'value appears nowhere on the report',
    '',
    '#### Scenario: No declared recognizer, no member; a malformed recognizer refused',
    '',
    '- **WHEN** every selected pack is one this Syzygy ships',
    '- **THEN** check\'s report carries no `referenceTables`, and no brief, brief record, check record, page or '
    'provider-mode byte differs from the predecessor\'s; and where, with an injected pack set holding a pack that '
    'declares a recognizer, the pinned tree cannot be listed, the report carries `referenceTables` with `state` '
    '`unknown` and the listing\'s reason, and no table',
    '- **AND** a pack of format `polaris-dossier-shape-pack/3` is refused where it has no `recognizers`, where a '
    'recognizer\'s members are out of order, its `format` is `xml`, its `path` holds a segment `..` or two `*` in one '
    'segment, or two of its `columns` are the same name',
    '',
    '#### Scenario: A TOML recognizer spans an entry written in several places',
    '',
    '- **WHEN** an injected pack declares `{"id": "settings", "path": "config/*.toml", "format": "toml", "rows": '
    '["settings"], "key": "setting", "columns": ["summary"]}` and `app.toml` in `config` holds, on lines 1 to 8, the '
    'header `[settings.port]`, `summary = "the port"`, a blank line, the header `[other]`, `x = 1`, a blank line, the '
    'header `[settings.port.limits]` and `max = 9`, while `dates.toml` in `config` holds `[settings.since]`, '
    '`summary = "s"` and `added = 1979-05-27`',
    '- **THEN** the table\'s one row is `port` with the cell `the port` and the lines [1, 8], and `dates.toml` is '
    'Unknown with `unparsed` and `beyond-reader`, though `added` is no column',
    '- **AND** the table is not complete',
    '',
    '#### Scenario: A YAML recognizer refuses aliases, anchors, tags and merge keys',
    '',
    '- **WHEN** an injected pack declares `{"id": "routes", "path": "api/*.yaml", "format": "yaml", "rows": '
    '["paths"], "key": "route", "columns": ["summary"]}` and `api` holds `plain.yaml`, whose `paths` mapping holds `/a` '
    'with the plain `summary` `a`; `alias.yaml`, whose route `/b` carries the anchor `&b` and whose route `/c` is the '
    'alias `*b`; `tagged.yaml`, whose route `/d` holds an unnamed member tagged `!!python/object:os.system`; '
    '`core.yaml`, whose `summary` is tagged `!!str`; and `merge.yaml`, whose route `/e` holds the merge key `<<`',
    '- **THEN** `plain.yaml` yields the one row `/a`, and each of the other four is Unknown with `unparsed` and '
    '`beyond-reader`, yields no row, and has no alias expanded, no typed object constructed and no code run',
    '- **AND** a JSON or YAML body with a value 65 levels below the root is `beyond-reader`, and one 64 levels below '
    'is read',
    '',
]
lines[n[0]:n[0]] = SCENARIOS
text = '\n'.join(lines)

assert '2.NN' not in text
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(text, encoding='utf-8')
print('ok', len(src.split('\n')), len(text.split('\n')), len(text.encode()) - len(src.encode()))
