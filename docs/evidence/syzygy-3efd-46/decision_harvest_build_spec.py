#!/usr/bin/env python3
"""Build, over declarative recognizers 2.72, the MODIFIED REQ-polaris-generation-034 of version 2.75, in which a shape pack may declare
harvesters as data: one harvests a repository's own decision records as cited cards classed governance-text, the other reads a docs
site's navigation file and seeds Pole names in the project's vocabulary (syzygy-3efd.46, pursuit 2026-11-21 Q9 S4).

Built from the predecessor's bytes by anchored edits; every edit asserts its anchor occurs exactly once.
Usage: decision_harvest_build_spec.py <worktree> <out>.

1. Three paragraphs right after the predecessor's report paragraph that begins "Check's report, and no check record, SHALL carry the
   tables as its member" (design.md D2 to D7): the fourth pack format and a harvester's members; the candidates, the class gate, the
   reading rules and the faults; and the report member.
2. Five scenarios right before the scenario "Code-read thesis marked", after version 2.72's last (design.md D9).
3. In place: the Case, Observable, Oracle and Falsifier lines gain one clause each for the harvesters, after the recognizers' own.
"""
import pathlib
import sys

V = '2.75'
W = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
PREDECESSOR = 'openspec/changes/dossier-declarative-recognizers/proposed/polaris-generation/spec.md'
PRED_TITLE = '# Dossier declarative recognizers'
PRED_VERSION = '2.72'
PRED_NAME = 'declarative recognizers'
ANCHOR = "Check's report, and no check record, SHALL carry the tables as its member"
NEXT_SCENARIO = '#### Scenario: Code-read thesis marked'
src = (W / PREDECESSOR).read_text(encoding='utf-8')

lines = src.split('\n')
assert lines[0].startswith(PRED_TITLE), lines[0]
assert lines[2].startswith(f'Candidate version {PRED_VERSION}'), lines[2][:40]
lines[0] = '# Dossier decision-record harvest: cited decision cards and docs-navigation Pole seeds a shape pack declares as data'
lines[2] = (f"Candidate version {V}; binds nothing until its agent adoption row in AGENT-ADOPTIONS.md and its version tag. One "
            "MODIFIED requirement, REQ-polaris-generation-034, whose complete text below replaces the effective text that "
            f"the {PRED_NAME} version {PRED_VERSION} gave it. A shape pack may declare harvesters as data, in a fourth pack "
            "format. A decision-record harvester reads Markdown files that the bound screening policy places in the class "
            "`governance-text` and admits whole, and yields one card per record: its title and, where the record has a "
            "Status heading, its status, each a span of one line of the blob, classed governance-text and labelled Inferred. "
            "A docs-navigation harvester reads a JSON, TOML or YAML navigation file and yields the titles of its top-level "
            "entries as Pole name seeds. Both go through the recognizers' screened reader and dispositions; a path of any "
            "other class, a withheld, redacted or excluded body and a secret-matching path yield nothing, and the last is "
            "never named. Check carries the harvests on its report as advice. Check selects from the shipped packs, or under "
            "test from an injected pack set, the one route by which a pack of format 4 reaches it. No shipped pack declares a "
            "harvester at this version, so no brief, check record, page or provider-mode byte changes. Every other sentence and "
            "scenario of the predecessor is carried unchanged; the exact changes are in SEMANTIC-DELTA.md. Unmentioned "
            "effective requirements are unchanged.")

at = [k for k, line in enumerate(lines) if line.startswith(ANCHOR)]
assert len(at) == 1, at

FORMAT = (
    f'From version {V} a shape pack may also declare harvesters: data that reads a repository\'s own decision records, or its '
    'documentation site\'s navigation file, and yields advice to the author in the project\'s own words. A pack that declares '
    'one is of format `polaris-dossier-shape-pack/4`, a pack of format `polaris-dossier-shape-pack/3` in every respect but its '
    '`format` string, its `recognizers`, which may hold zero to eight entries, and one member: after `recognizers` it carries '
    '`harvesters`, a list of one to four entries. A harvester is `{"id", "kind", "path"}` where its `kind` is '
    '`decision-records`, and `{"id", "kind", "path", "format", "rows"}` where its `kind` is `docs-navigation`, with exactly '
    'those members in that order. `id` is in a recognizer\'s `id` grammar, unique among the pack\'s recognizers and '
    'harvesters; `path` is a path pattern, matched as a recognizer\'s is; `format` is one of `json`, `toml` and `yaml`; and '
    '`rows` is a list of at most eight member names leading from the document\'s root to the list whose entries are the '
    'navigation\'s top-level entries, the empty list naming the root. A harvester is data: a pack carries no code. A pack of '
    'format 4 that breaks any of these rules is refused as a malformed pack of any format is, and reaches check only as a '
    'pack of format 3 does, through a pack set injected under test; its page plan and its recognizers are as a pack of '
    'format 3\'s, and its harvesters reach neither the composed standards, nor the brief, nor the brief record, nor the '
    'rendered-design packet. No pack this Syzygy ships is of format 4 at this version, so no shipped pack, selection, brief '
    'or brief record changes a byte.')

HARVEST = (
    'Where at least one selected pack declares a harvester, `syzygy dossier check`, for each draft revision it checks, SHALL '
    'also derive one harvest per declared harvester, in selection order and, within a pack, in its `harvesters` order, the '
    'first 8 derived and the rest counted in `harvestsNotListed` and never read; the selection is the one the reference '
    'tables are derived under, and the harvests come from the same tree listing, blobs, bound screening policy and run '
    'content classes alone, never from the draft. A harvester\'s candidates are taken, and each takes exactly one '
    'disposition, as a recognizer\'s do, with the same set-apart rule, the same limit of 100 files read and listed, the '
    'same reader, object bound and body screen, and the same limit of 400 files read in all, which a check\'s recognizers '
    'and harvesters share; a secret-matching candidate is counted in `secretPathsLeftOut` and never named, read or parsed. '
    'A decision-record harvester adds one disposition after `denied-path` and before `unknown-extraction-class`: a candidate '
    'the bound screening policy does not place, by its path, in the class `governance-text` (by either stage of its class '
    'decision), an unplaced or indeterminate path included, is counted in `otherClass` and never named or read, so no project documentation, code or indeterminate path '
    'is ever presented as a decision record, and a path the policy withholds (such as one with the word `decision` or '
    '`decisions`) is never read. Only a body the screen admits whole is read: a body excluded by a detector or the '
    'active-content scan, or retained with withheld lines, is Unknown for its reason and yields no card. A decision record '
    'is read as Markdown: its title is the text of its first ATX heading of level 1 (CommonMark 0.31.2: at most three '
    'spaces of indentation, one `#`, then a space, a tab or the end of the line) that lies outside every fenced code block, '
    'with the leading and trailing spaces and tabs and any closing sequence of `#` removed; its status is the first line, '
    'with the leading and trailing spaces and tabs removed, that is not blank and follows the first ATX heading of any '
    'level outside every fenced code block whose text, so trimmed, is `Status` with its ASCII letters folded, provided that '
    'line lies before the next ATX heading and outside every fenced code block; otherwise the status is null, meaning only '
    'that the record has no such heading or line, never that its decision is pending. A body with no such title is Unknown '
    '`unparsed` with the fault `no-title` and yields no card. A title or status text of more than 256 UTF-16 code units, or '
    'carrying a control character or a lone surrogate, or matched as text by a detector of the bound screening policy, is '
    'left out and counted in `valuesLeftOut`: a card whose title is left out is not listed, and one whose status is left '
    'out has a null status. Each card is `{"path", "class": "governance-text", "label": "inferred", "title": {"text", '
    '"line"}, "status": {"text", "line"} or null}`, `line` being the 1-based line of the blob the text lies on, and each '
    'text a contiguous span of that line: so a draft that quotes it and cites the path is verified as every quotation is, '
    'and a page shows it only as such a verified quotation, under the rules its class takes, governance-text being data '
    'and never policy. A card states only what one record\'s heading and Status line say, never that the decision holds '
    'in the code. A docs-navigation harvester reads a candidate of any admitted class, parsed as its `format` names by '
    'the recognizers\' readers, with their refusals and their depth bound; a body that does not parse, a missing member on '
    'the way, a `rows` value that is not a list, or a top-level entry that is neither a string nor a mapping of exactly one '
    'member whose value is a string or a list, is Unknown `unparsed` with the first fault in the recognizers\' order, and '
    'yields no seed. A mapping entry yields one seed, its member\'s name, left out and counted in `valuesLeftOut` under the '
    'value checks above; a string entry names a page with no title and is counted in `untitled`; nested entries are '
    'parsed and never read for a seed. Each seed is `{"name", "path"}`, in the file\'s entry order, files in code-unit '
    'order of path. A seed is a name the project\'s documentation site gives one of its top-level sections, offered to '
    'the author as a candidate Pole name in the project\'s vocabulary; it never names a Pole, orders the Poles or states '
    'how the code is organised.')

REPORT = (
    'Check\'s report, and no check record, SHALL carry the harvests as its member `harvests`, right after '
    '`referenceTables` where that member is present and right after `structureRecord` otherwise, where at least one '
    'selected pack declares a harvester, and SHALL carry no such member otherwise, save the Unknown form below: '
    '`{"format": "polaris-dossier-harvests/1", "state": "derived", "screeningPolicy": {"policyId", "policyVersion", '
    '"sha256"}, "harvests": [...], "harvestsNotListed"}`. Where no pack is selected because the pinned tree could not '
    'be listed, and the pack set holds a pack that declares a harvester, the member is `{"format": '
    '"polaris-dossier-harvests/1", "state": "unknown", "why": "the pinned tree could not be listed (<reason>)"}`, never '
    'omitted and never an empty harvest. Each harvest is `{"pack", "harvester", "kind", "path", "label": "inferred", '
    '"candidates", "secretPathsLeftOut", "setApart", "otherClass", "inferred", "unknown", "valuesLeftOut", "complete", '
    '"files": [...], "filesNotListed", ...}`, then, for `decision-records`, `"cards": [...], "cardsNotListed"`, and, '
    'for `docs-navigation`, `"format", "rows", "untitled", "seeds": [...], "seedsNotListed"`: `pack` is the declaring '
    'pack\'s identity and `harvester` its harvester\'s `id`; `otherClass` is present, as a count, for `decision-records` '
    'alone; the counts, `files` and `filesNotListed` are as a reference table states them, an Inferred file\'s `facts` '
    'counting the cards or seeds it yields; `complete` is true exactly when `secretPathsLeftOut`, `unknown` and '
    '`valuesLeftOut` are all 0; cards are in code-unit order of path, at most 100 listed per harvest; and seeds at most '
    '64 listed per harvest, the rest counted, so nothing past a bound is silently dropped. A card holds at most 1,024 UTF-16 '
    'code units of strings and a seed at most 768, none a control character or a lone surrogate; a harvest lists at most '
    '100 files; the member holds at most 8 harvests: so its cards, seeds and files, encoded as JSON without whitespace, '
    'take fewer than 8,000,000 bytes whatever the tree holds. A complete harvest with no card or seed means that no file '
    'read declares one, never that a file failed; `candidates` 0 is the sign that no file matched. The harvests are advice '
    'to the author, Inferred whatever evidence exists, and reach no check record, brief, page, figure, `machine.json` '
    'member, review packet or provider-mode byte; their text is data, and no card or seed is an instruction to the agent. '
    'The harvesters are generic: they hold no rule that names a repository, a project, a path or a field; every path and '
    'field they read comes from a pack.')

lines[at[0] + 1:at[0] + 1] = ['', FORMAT, '', HARVEST, '', REPORT]


def amend(anchor: str, new: str) -> None:
    """Replace `anchor` by `new` in the one requirement line that holds it; the anchor occurs exactly once in the whole text."""
    hits = [k for k, line in enumerate(lines) if anchor in line]
    assert len(hits) == 1 and lines[hits[0]].count(anchor) == 1, (anchor, hits)
    lines[hits[0]] = lines[hits[0]].replace(anchor, new)


amend('and a pinned tree that cannot be listed.',
      'and a pinned tree that cannot be listed. With harvesters, vary each disposition ground against a decision-record '
      'candidate, the path of each class the bound policy places (governance-text by each stage, project documentation, '
      'code, indeterminate and withheld), a body excluded whole and one retained with withheld lines; a title and a Status '
      'heading inside and outside a fenced code block, a level-2 title, a closing `#` sequence, no title, no Status heading, '
      'a Status heading followed by the next heading, and each value check; a navigation file of each format, with string, '
      'one-member and two-member entries, nested lists, a missing or non-list `rows`, a YAML alias and a value 65 levels '
      'down; a pack of format 4 with a member missing, added or out of order, a harvester of each kind with a member out of '
      'its grammar, and an `id` shared with a recognizer; the 8-harvest, 100-card, 64-seed and shared 400-read bounds; and '
      'a pinned tree that cannot be listed.')
assert sum('and a pinned tree that cannot be listed.' in line for line in lines) == 1
amend("and the member's absence;",
      "and the member's absence; check's report's `harvests`, its `state`, each harvest's counts, files, cards and seeds, "
      "`harvestsNotListed`, the Unknown form, and the member's absence;")
amend("never from the interpreter's code;",
      "never from the interpreter's code; for harvesters, each fixture's candidates, dispositions, classes, cards, lines, "
      "seeds and counts written by hand from the fixture files and the bound policy's rules, never from the harvesters' "
      "code;")
amend('by any route but the injected pack set.',
      'by any route but the injected pack set. A decision-record harvester reads or names a path the bound policy does '
      'not place in governance-text, reads a withheld, excluded or redacted body, or yields a card from one; a secret-'
      'matching candidate is named; a card text is not a span of the line it names, or its class is not governance-text; '
      'a title is taken from a fenced code block or a level-2 heading; a missing Status heading yields a status; a '
      'navigation file that fails to parse yields a seed or a complete harvest; a nested entry yields a seed; a seed or '
      'card reaches a check record, brief, page or provider-mode byte, or is read as an instruction; `harvests` appears '
      'where no selected pack declares a harvester; a card, seed, harvest or read past its bound is dropped uncounted; a '
      'pack of format 4 reaches check by any route but the injected pack set.')

n = [k for k, line in enumerate(lines) if line == NEXT_SCENARIO]
assert len(n) == 1, n
assert lines[n[0] - 1] == '', 'a blank line precedes the next scenario'

DECISIONS = '`{"id": "decisions", "kind": "decision-records", "path": "docs/adr/*.md"}`'
NAV = '`{"id": "site", "kind": "docs-navigation", "path": "mkdocs.yml", "format": "yaml", "rows": ["nav"]}`'
SCENARIOS = [
    '#### Scenario: A decision-record harvester yields cited governance-text cards',
    '',
    f'- **WHEN** a pack of format `polaris-dossier-shape-pack/4`, in a pack set injected under test and selected by its '
    f'trait, declares no recognizer and the one harvester {DECISIONS}, the bound screening policy is '
    '`dossier-declared-source/3.0.0`, and the pinned tree holds, in `docs/adr`, `0002-use-postgres.md`, whose line 1 is '
    '`# 2. Use PostgreSQL ##`, line 3 is `## Status`, line 4 is blank and line 5 is `Accepted`; `0003-cache-reads.md`, '
    'whose line 1 is a fence opening three backticks, line 2 is `# Not a title`, line 3 closes the fence and line 5 is '
    '`# 3. Cache reads`, with no Status heading; `0004-drop-x.md`, whose only heading is `## Drop X`; '
    '`0001-record-architecture-decisions.md`; and `notes.txt`, each admitted',
    '- **THEN** check\'s report carries `harvests` with one harvest of kind `decision-records` whose `candidates` is 4, '
    '`otherClass` 1 (`0001-record-architecture-decisions.md`, whose word `decisions` the policy withholds, never named or '
    'read), `inferred` 2, `unknown` 1 and `complete` false, and `notes.txt` is no candidate',
    '- **AND** its cards, in path order, are `0002-use-postgres.md` with the title `2. Use PostgreSQL` at line 1 and '
    'the status `Accepted` at line 5, and `0003-cache-reads.md` with the title `3. Cache reads` at line 5 and a null '
    'status, each with the class `governance-text` and the label `inferred`; `0004-drop-x.md` is Unknown `unparsed` '
    'with `no-title`',
    '- **AND** a draft that quotes `Use PostgreSQL` from line 1 and cites `0002-use-postgres.md` in `docs/adr` passes check\'s '
    'quotation verification, and the harvest moves no byte of the check record, brief, page or `machine.json`',
    '',
    '#### Scenario: Nothing is harvested from a withheld, excluded or secret-matching record',
    '',
    f'- **WHEN** an injected pack declares the harvester {DECISIONS} with `path` `docs/*/*.md` in its place, and the '
    'pinned tree holds `0005-x.md` in `docs/decisions` and `install.md` in `docs/guide`, each admitted, which the policy '
    'places outside governance-text; `0006-keys.md` in `docs/adr`, a governance-text body one line of which a secret '
    'detector matches; `0007-x.md` in `docs/adr`, a governance-text body the active-content scan excludes; and `0008-x.md` in a directory '
    '`docs/<s>`, where `<s>` is a name a secret path detector of the bound policy matches',
    '- **THEN** the harvest\'s `otherClass` is 2, `secretPathsLeftOut` is 1, `0006-keys.md` is Unknown with '
    '`secret-detector-match` and `0007-x.md` with `active-content`, it lists no card and is not complete',
    '- **AND** no path under `docs/<s>` appears anywhere on the report, and no byte of the four other bodies '
    'appears in any card',
    '',
    '#### Scenario: A docs-navigation harvester seeds Pole names',
    '',
    f'- **WHEN** an injected pack declares the harvester {NAV}, and `mkdocs.yml` holds a `nav` list of four entries: the '
    'string `index.md`; a mapping `Getting started` whose value is `start.md`; a mapping `Storage engine` whose value is '
    'a list holding a mapping `Pages` with the value `pages.md`; and a mapping `Replication` whose value is '
    '`replication.md`',
    '- **THEN** the harvest\'s seeds are `Getting started`, `Storage engine` and `Replication`, in that order, each with '
    'the path `mkdocs.yml`, `untitled` is 1, `Pages` is no seed, and the harvest is complete',
    '- **AND** where `mkdocs.yml` also carries an anchor and an alias, or a top-level entry is a mapping of two members, '
    'or `nav` is a mapping, the file is Unknown `unparsed` with `beyond-reader`, `field-type` or `field-type` in turn, '
    'yields no seed and the harvest is not complete',
    '',
    '#### Scenario: No declared harvester leaves the report unchanged',
    '',
    '- **WHEN** every selected pack is shipped, or of format 3',
    '- **THEN** check\'s report carries no `harvests` member and its bytes are those version '
    f'{PRED_VERSION} writes, and no shipped pack, selection, brief or brief record changes',
    f'- **AND** where the pinned tree cannot be listed and an injected pack declares {NAV}, the member is the Unknown '
    'form naming the reason, never omitted and never an empty harvest',
    '- **AND** a pack of format `polaris-dossier-shape-pack/4` is refused where it has no `harvesters`, its harvesters '
    'list is empty or holds five entries, a harvester\'s `kind` is `changelog`, a `decision-records` harvester carries '
    '`format`, a `docs-navigation` harvester lacks `rows`, or a harvester\'s `id` is a recognizer\'s',
    '',
    '#### Scenario: Harvest bounds count what they leave out',
    '',
    f'- **WHEN** an injected pack declares {DECISIONS}, and `docs/adr` holds 101 admitted governance-text records, each '
    'with a level-1 title, while two recognizers of the same pack have already read 390 files',
    '- **THEN** the harvest reads the first 10 records in path order, each Inferred with one card, and the other 91 are '
    'Unknown `over-read-limit` and never read: 90 of them listed and the last, past the 100th, counted in '
    '`filesNotListed` 1, so `unknown` is 91 and the harvest is not complete',
    '- **AND** a title of 257 code units is left out and counted in `valuesLeftOut`, its card not listed, while one of '
    '256 is listed',
    '',
]
lines[n[0]:n[0]] = SCENARIOS
text = '\n'.join(lines)

out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(text, encoding='utf-8')
print('ok', len(src.split('\n')), len(text.split('\n')), sum(1 for line in lines if line.startswith('#### Scenario:')))
