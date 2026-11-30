#!/usr/bin/env python3
"""Build the MODIFIED REQ-polaris-generation-034 of version 2.70 (syzygy-3efd.47): a size tier, a partition and a coverage map of the
pinned tree, counted in first-party bytes, with vendored and generated files set apart.

Built from the predecessor's bytes by anchored edits; every edit asserts its anchor occurs exactly once.
Usage: size_coverage_build_spec.py <worktree> <out>.

1. Two amended lines: the derived-structure paragraph says the size rules are not derived structural facts and read a public
   repository's sizes alone (design D2); the private no-size scenario names the new member and page among what carries no size (D4).
2. Four paragraphs immediately after the top-unit coverage review-page paragraph (design D2 to D7): rules `first-party-bytes`,
   `size-tier` and `size-partition` version 1, the bands and their states; the tier and the partition; the member `sizeMap`; the
   reference page `reference/coverage.html`, the machine member and the bytes that change.
3. Ten scenarios, last in the requirement.
"""
import pathlib
import sys

V = '2.70'
W = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
# Rebuilt over 2.69 (CLI and library packs, A-365) once it landed on main, 2026-11-30: only the predecessor changes.
PREDECESSOR = 'openspec/changes/dossier-cli-library-packs/proposed/polaris-generation/spec.md'
PRED_TITLE = '# Dossier CLI and library packs'
PRED_VERSION = '2.69'
PRED_NAME = 'CLI and library packs'
src = (W / PREDECESSOR).read_text(encoding='utf-8')
lines = src.split('\n')
assert lines[0].startswith(PRED_TITLE), lines[0]
assert lines[2].startswith(f'Candidate version {PRED_VERSION}'), lines[2][:40]
lines[0] = '# Dossier size and coverage: a size tier, a partition and a coverage map in first-party bytes'
lines[2] = (f"Candidate version {V}; binds nothing until its agent adoption row in AGENT-ADOPTIONS.md and its version tag. One "
            "MODIFIED requirement, REQ-polaris-generation-034, whose complete text below replaces the effective text that the "
            f"{PRED_NAME} version {PRED_VERSION} gave it. Each operator-agent render of a public repository measures the pinned tree "
            "in first-party bytes, the sizes the clone's object store records for the blobs that rules `vendored-path` and "
            "`generated-path` do not set apart, read with no file body, and from them and the unit count picks a size tier, divides "
            "the files into parts of at most 1,000,000 bytes and maps their coverage in three bands: deep-read, what the authoring "
            "session reports it inspected; derived-only, the rest; and withheld, what the run's screen excludes. A private "
            "repository reads no size at all: its bands and parts count files, and its total and tier are Unknown. A band with no "
            "evidence is Unknown, never 0. One reference page and one machine member state the result; the tier chooses nothing "
            "yet. Two lines of the predecessor are amended in place and every other sentence and scenario is carried unchanged; the "
            "exact changes are in SEMANTIC-DELTA.md. Unmentioned effective requirements are unchanged.")

def amend(old: str, new: str) -> None:
    hits = [k for k, line in enumerate(lines) if old in line]
    assert len(hits) == 1 and lines[hits[0]].count(old) == 1, (old[:60], hits)
    lines[hits[0]] = lines[hits[0]].replace(old, new)

# B1: the derived-structure paragraph's "no rule reads ... a size", scoped (public repositories alone).
amend('no page renders them but the unit map and the CI pipeline map of version 2.9, below, which label them Inferred). At this version',
      'no page renders them but the unit map and the CI pipeline map of version 2.9, below, which label them Inferred; nor are the size and '
      'coverage rules of version 2.70, below, which read, for a public repository alone, the sizes its object store records for its '
      'first-party blobs, and no size of a private repository\'s blob). At this version')
# B1: the private no-size scenario, with the new member and page named among what carries no size.
amend('- **THEN** neither the record, `machine.json` nor any page carries a size or object identifier of any blob, and no fact states one',
      '- **THEN** neither the record, `machine.json` (its `sizeMap` member of version 2.70 included) nor any page (`reference/coverage.html` '
      'included) carries a size or object identifier of any blob, and no fact states one')

BOUNDS = ('whole: B <= 1000000 bytes and U <= 12; partitioned: B <= 8000000 bytes and U <= 60; ranked: B <= 40000000 bytes and '
          'U <= 300; atlas: otherwise')

RULES = (
    f'From version {V} each render in the operator-agent mode SHALL also measure the pinned tree in first-party bytes, by three '
    'rules, each a pure function of the pinned tree\'s entries, the sizes of its blobs, the derived structure, the run\'s screen '
    'and the draft\'s discovery account, which reads no file body, calls no model and fetches nothing: rule `first-party-bytes` '
    'version 1, rule `size-tier` version 1 and rule `size-partition` version 1. They are not derived structural facts, and no '
    'fact is computed from them. A file is first-party where it is a blob entry of mode `100644` or `100755` of the pinned tree '
    'whose path neither rule `vendored-path` version 1 nor rule `generated-path` version 1 sets apart, as the derived structure '
    'sets them apart; a symbolic link (mode `120000`), a submodule (mode `160000`) and every file those two rules set apart are '
    'not first-party, are counted only in the member\'s own counts of what was set apart, and never add to a band, a tier or a '
    'part, so vendored and generated code cannot flatter the coverage. Each first-party file is in exactly one band, decided in '
    'this order: `withheld`, where the run\'s screen excludes its path on any ground before any read (a denied path, a path a '
    'secret detector matches, a path no content class admits); `deep-read`, where the draft\'s discovery account lists the path, '
    'exactly, among its `inspected` paths; and `derived-only` otherwise, a file the dossier knows only by what the derived '
    'structure and Syzygy\'s other rules derive from the tree. The split between `deep-read` and `derived-only` is Inferred, '
    'since it rests on the authoring session\'s own report of what it inspected, which no rule checks beyond its paths; the '
    'first-party set and each band\'s file count are derived by rule. A path the discovery account lists that is not a '
    'first-party file adds to no band. A band places a file by its path alone: a body read by a later step and excluded then '
    'moves no file between bands. '
    'For a repository whose visibility is public, a first-party file\'s size is the inflated size the clone\'s object store '
    'records for its blob, the size `git ls-tree -l` gives, read from the object\'s header, or for a deltified pack entry from '
    'its delta\'s result-size header, within the object reader\'s bounds: no body byte beyond what the header takes is read, '
    'none is retained, and no object is re-hashed, so a size is as the store records it. A size the store cannot give within '
    'those bounds is Unknown, never 0. For a repository whose visibility is private, no size of any blob is read, used, '
    'recorded or shown, as the declared-source policy\'s code-structure rule withholds the size of a blob excluded or withheld '
    'on any ground and no rule here can show that a body it never read would be admitted: every band, and every part, counts '
    'its files and its bytes are null. '
    'A band\'s bytes are the sum of its files\' sizes, with a state: `complete` where every size in it is known, a band with no '
    'files being `complete` with 0 bytes, which is evidence of none, not an absence of evidence; `partial` where some are '
    'Unknown, so the sum is a floor; and `unknown`, the bytes null, never 0 (VIS-2), where it holds a file and none of its sizes '
    'is known, which is every band holding a file in a private repository, or, for `deep-read` and `derived-only`, where the '
    'draft holds no discovery account whose `inspected` list can be read, their file counts being then null too. The '
    'first-party total is the sum of the three bands\' bytes, so the bands sum to it exactly; its state is `complete` where '
    'every band is; `unknown`, the bytes null, where no band that holds a file has a known byte, as in every private repository '
    'that holds a first-party file; and `partial` otherwise, the known bytes being a floor. No size is ever shown for a withheld '
    'path but as the withheld band\'s sum in a public repository.'
)

TIER = (
    'Rule `size-tier` version 1 picks one of four tiers, in this order of size: `whole`, where a session can read everything; '
    '`partitioned`, where the tree is read in parts; `ranked`, where the most central units are read deeply and the rest given '
    'derived-only cards; and `atlas`, where the tree needs pages of its own per domain. From the first-party total B and the unit '
    'count U, the number of top-level units the derived structure lists by rule `top-level-unit` version 1 plus the number it '
    'does not list, it picks the first tier whose two bounds both hold, in these words, which the code publishes as a constant '
    f'and the page prints: `{BOUNDS}`. The bounds are Inferred until measured: they say where Syzygy draws the lines, never that a '
    'repository needs a strategy. Where the total is `partial` the tier is a floor, stated as `at least <tier>`; where it is '
    '`unknown`, as in every private repository holding a first-party file, the tier is Unknown, never `whole`. At this version '
    'a tier chooses nothing: no session, scout, brief, page or finding depends on it.'
)

PARTITION = (
    'Rule `size-partition` version 1 divides the first-party files into parts of at most 1,000,000 bytes where it can. A '
    'directory may be a candidate only where the derived structure would name it: no secret detector of the run\'s screen '
    'matches its path or any of its leading directories, and it holds at least one first-party file whose path, and each of '
    'whose leading directories, no secret detector matches. It starts from one candidate per top-level directory that may be a '
    'candidate, named `<dir>/`, holding every first-party file under it, and one candidate named `(root files)` holding the '
    'first-party files at the root and every first-party file under a top-level directory that may not be a candidate, where '
    'there is any such file. A candidate whose part bytes exceed 1,000,000 and that holds an immediate subdirectory that may be '
    'a candidate is replaced by one candidate per such subdirectory, named by its path and `/`, and, where any of its files lies '
    'in none of those, one candidate for those files named `<path>/ (own files)`: its direct files and the files under its '
    'subdirectories that may not be candidates. This repeats until no candidate can be replaced, and every candidate left is a '
    'part. A part\'s bytes are the sum of the known sizes of its files that are not `withheld`: a withheld file counts in its '
    'part\'s files and never in its bytes, in either visibility, so no part\'s bytes show a withheld size. Its state is '
    '`complete` where it holds no withheld file and every size in it is known; `unknown`, the bytes null, where no size in it '
    'counts, as for a part whose only files are withheld and for every part of a private repository; and `partial` otherwise. '
    'A part is over, and marked so, where its bytes exceed 1,000,000. Each first-party file lies in exactly one part, so the '
    'parts\' file counts sum to the first-party file count, and their known bytes to those of the total less the withheld '
    'band\'s. A name longer than the census\'s path bound is shortened as the census shortens one. Parts are ordered by their '
    'names before shortening, in code-unit order, so two parts whose shortened names collide keep that order; the first 500 in '
    'that order are listed, and the rest are counted.'
)

MEMBER = (
    'The render SHALL hold the result as the member `sizeMap`, of format `polaris-dossier-size-map/1`: `{"format", "state": '
    '"derived", "rules": [{"rule": "first-party-bytes", "ruleVersion": 1}, {"rule": "size-tier", "ruleVersion": 1}, {"rule": '
    '"size-partition", "ruleVersion": 1}], "label": "inferred", "visibility", "tierBounds", "files", "setApart": {"vendored", '
    '"generated", "links", "submodules"}, "total": {"bytes", "state"}, "bands": {"deep-read": {"files", "bytes", "state"}, '
    '"derived-only": {"files", "bytes", "state"}, "withheld": {"files", "bytes", "state"}}, "tier": {"tier", "floor", "units"}, '
    '"partBound": 1000000, "parts", "partsNotListed"}`, `visibility` `public` or `private` as the run\'s screen states it, '
    '`tierBounds` the words above exactly, `files` the first-party file count, each `setApart` member a count of entries, each '
    'band\'s `files` a count or null and its `bytes` a count or null, `tier.tier` one of the four names or null, `tier.floor` '
    'true where the total is `partial`, `tier.units` U, and `parts` one row `{"part", "files", "bytes", "state", "over"}` per '
    'listed part in order, `partsNotListed` counting the parts beyond them; or `{"format", "state": "unknown", "why"}` where '
    'the derived structure is not `derived` at this render or the pinned tree\'s entries cannot be listed. A private '
    'repository\'s member holds no size and no byte figure in any field but a band\'s or a part\'s `bytes` of 0 for one '
    'holding no file. The render derives the member itself, from the clone it already reads; check does not write it, and no '
    'reader takes it from a stored record.'
)

PAGE = (
    'Where a render holds the member, it SHALL publish one reference page, `reference/coverage.html`, titled `Size and coverage`, '
    'linked in the reading order and on `contents.html` immediately after the salience page where that is published, and '
    'otherwise in the place the salience page would take, and opening with the legend the salience page opens with. Its section '
    '`<section id="size-coverage" data-reading-level="1" data-topics="">` holds: a note naming the revision, the three rules and '
    'their versions, that each size is the one the object store records and no file body was read, that vendored and generated '
    'files, symbolic links and submodules are counted apart and in no band, that the deep-read band is what the authoring '
    'session reports it inspected and is Inferred, that the tier chooses nothing yet, and, for a private repository, that no '
    'size is read or shown and every figure is a count of files; the line `Tier: ` followed by the tier, `at least ` and the '
    'tier, or `Unknown` marked `data-epistemic="unknown"`, and the line `Bounds: <code>` the bounds `</code>`; under '
    '`<h2>Coverage</h2>` a table with one row per band in the order deep-read, derived-only, withheld, then a row `First-party '
    'total`, with the column headers `Band`, `Files`, `Bytes` and `Share`, the bytes written with no separator, a share being '
    'the band\'s bytes over the total\'s as a percentage rounded half up to one decimal place where both are `complete` and the '
    'total is not 0, and otherwise `Unknown`, a floor written `at least <n>`, and a null shown as `Unknown` in a cell marked '
    '`data-epistemic="unknown"` with RFC2-24 reason `source-uncaptured-or-unreachable`, never as 0; then the sentence `Set '
    'apart, in no band: <v> vendored, <g> generated, <l> symbolic link(s) and <s> submodule(s).`; and under '
    '`<h2>Partition</h2>` a table of the listed parts with the column headers `Part`, `Files` and `Bytes`, an over part\'s row '
    'marked `data-size-over="true"` with the words `over the bound` in its bytes cell, and a caption saying how many parts are '
    'listed and, where any are not, how many are not. Nothing on the page is a link but the legend\'s view switch, and the page '
    'holds no script. Where the member is `unknown` the section holds only its heading and a `Not established.` sentence marked '
    '`data-epistemic="unknown"` saying that the size and coverage of the tree at that revision is Unknown at this render '
    'because of the member\'s `why`. `machine.json` SHALL carry, outside `reviewStatus`, a member `sizeMap` holding `"page": '
    '"reference/coverage.html"` and the member\'s own members exactly. The bytes that change are those of every operator-agent '
    'render: the new page; one item in every page\'s navigation; its item on `contents.html`; its path in `machine.json`\'s '
    '`pages` list, beside the `sizeMap` member; its entry, with its path and reading depth, in `dossier.json`\'s page list; and the page count and byte totals the size report states. No other byte of '
    'any other page changes, and every provider-mode render publishes no such page, item or member, so the provider golden\'s '
    'bytes are those the replaced version renders.'
)

ANCHOR = 'Each render in the operator-agent mode SHALL state the same coverage, decided over its own `salience` member'
at = [k for k, line in enumerate(lines) if line.startswith(ANCHOR)]
assert len(at) == 1, at
k = at[0]
lines[k + 1:k + 1] = ['', RULES, '', TIER, '', PARTITION, '', MEMBER, '', PAGE]

SCENARIOS = '''
#### Scenario: Four trees land in four tiers

- **WHEN** four operator-agent renders of public repositories measure trees of first-party total and unit count 600000 bytes and 5 units; 3000000 bytes and 20 units; 900000 bytes and 61 units; and 45000000 bytes and 10 units, every size known
- **THEN** their `sizeMap` tiers are `whole`, `partitioned`, `ranked` and `atlas`, each with `floor` false, and the third is `ranked` by its unit count alone

#### Scenario: A unit at the part bound stays whole; one byte more splits it

- **WHEN** a public repository's tree has one top-level unit `src/` holding `src/a/x.ts` of 600000 bytes and `src/b/y.ts` of 400000 bytes, and a second tree is the same but `src/b/y.ts` is 400001 bytes
- **THEN** the first tree's `parts` is one row, `{"part": "src/", "files": 2, "bytes": 1000000, "state": "complete", "over": false}`
- **AND** the second tree's `parts` is `src/a/` with 600000 bytes and `src/b/` with 400001 bytes, both `complete` and not over, with no `src/ (own files)` part, their file counts summing to 2

#### Scenario: Vendored code does not flatter the coverage

- **WHEN** a public repository's pinned tree holds `src/a.ts` of 4000 bytes, which the draft's discovery lists among its `inspected` paths, `src/b.ts` of 6000 bytes, `vendor/lib.js` of 90000 bytes, which rule `vendored-path` sets apart and the discovery also lists as inspected, and `.env` of 50 bytes, a path the screen excludes
- **THEN** the bands are deep-read 1 file and 4000 bytes, derived-only 1 file and 6000 bytes, withheld 1 file and 50 bytes, each `complete`, the first-party total is 3 files and 10050 bytes, `setApart.vendored` is 1, and `vendor/lib.js` adds to no band
- **AND** the parts are `(root files)`, 1 file with `bytes` null and state `unknown`, since its one file is withheld, and `src/`, 2 files and 10000 bytes, `complete`
- **AND** the page's coverage table shows the shares `39.8%`, `59.7%` and `0.5%` (50 over 10050 is 0.4975%, rounded half up), and the tier `whole`

#### Scenario: A private repository reads no size

- **WHEN** the tree of the vendored-code scenario is rendered for a repository whose visibility is private, its draft listing `src/a.ts` among its `inspected` paths
- **THEN** the bands are deep-read 1 file, derived-only 1 file and withheld 1 file, each with `bytes` null and state `unknown`; the total is `{"bytes": null, "state": "unknown"}`, `tier.tier` is null and the page reads `Tier: Unknown`
- **AND** the parts are `(root files)` with 1 file and `src/` with 2 files, each with `bytes` null, and no blob's size is read, nor held by any rendered page, `machine.json` or member field

#### Scenario: A private inspected file whose body would be withheld shows no size

- **WHEN** a private repository's draft lists `src/a.ts` among its `inspected` paths, the screen admits that path, and a secret detector would match its body were it read
- **THEN** `src/a.ts` is in the deep-read band, which counts it, and its size is not read and is held by no rendered page, `machine.json` or member field; the deep-read band's `bytes` are null, never 0

#### Scenario: A size the store cannot give is a floor, never zero

- **WHEN** the object store cannot give the size of `src/b.ts` within the reader's bounds, the repository public and every other size of the vendored-code scenario known
- **THEN** the derived-only band is 1 file with `bytes` null and state `unknown`, the total is `{"bytes": 4050, "state": "partial"}`, the page shows `Unknown` for that band's bytes and every share, and the tier reads `at least whole`

#### Scenario: A part never names a directory the derived structure would not name

- **WHEN** a public repository's tree has one top-level unit `src/` holding `src/a.ts` of 1100000 bytes and `src/keys/b.ts` of 400 bytes, and a secret detector of the run's screen matches the path `src/keys`, so that the screen excludes `src/keys/b.ts`
- **THEN** `src/` is not replaced, since its one subdirectory with a first-party file may not be a candidate, and `parts` is one row, `{"part": "src/", "files": 2, "bytes": 1100000, "state": "partial", "over": true}`, the withheld file counted in its files and not its bytes
- **AND** no part's name, nor any other field of the member, page or `machine.json`, holds the path `src/keys`
- **AND** where instead the tree holds no file at the root and its top-level directory `conf/` holds only `conf/token=abcdefghijk.txt`, whose path a secret detector matches, no part is named `conf/`: a `(root files)` part holds that file, and no field of the member, page or `machine.json` holds the path segment `conf/`

#### Scenario: The size and coverage page

- **WHEN** an operator-agent render holds the member of the vendored-code scenario and publishes the salience page
- **THEN** `reference/coverage.html`, titled `Size and coverage`, follows the salience page in the reading order and on `contents.html`, and its section `size-coverage` holds the line `Tier: whole`, the bounds line with the words of rule `size-tier` version 1 exactly, a coverage table with the rows deep-read, derived-only, withheld and `First-party total`, the sentence `Set apart, in no band: 1 vendored, 0 generated, 0 symbolic link(s) and 0 submodule(s).`, and a partition table with the rows `(root files)` and `src/`
- **AND** the page holds no script and no link but the legend's view switch, and `machine.json` carries `sizeMap` with `"page": "reference/coverage.html"` and lists the page in its `pages`

#### Scenario: Size and coverage Unknown

- **WHEN** the render's derived structure is not `derived`, or the pinned tree's entries cannot be listed
- **THEN** the member is `{"format": "polaris-dossier-size-map/1", "state": "unknown", "why"}`, the page is still published and its section holds only its heading and a `Not established.` sentence marked `data-epistemic="unknown"`, and no tier, band or count of zero is shown

#### Scenario: No provider-mode byte changes

- **WHEN** a provider-mode render runs
- **THEN** the provider golden's bytes are unchanged and no `reference/coverage.html` page, navigation item or `sizeMap` member is published
'''
text = '\n'.join(lines).rstrip('\n') + '\n' + SCENARIOS
out.write_text(text, encoding='utf-8')
print(out, text.count('\n#### Scenario:'))
