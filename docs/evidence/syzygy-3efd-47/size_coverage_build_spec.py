#!/usr/bin/env python3
"""Build the MODIFIED REQ-polaris-generation-034 of version 2.70 (syzygy-3efd.47): a size tier, a partition and a coverage map of the
pinned tree, counted in first-party bytes, with vendored and generated files set apart.

Built from the predecessor's bytes by anchored edits; every edit asserts its anchor occurs exactly once.
Usage: size_coverage_build_spec.py <worktree> <out>.

1. Three paragraphs immediately after the top-unit coverage review-page paragraph (design D2 to D5): rules `first-party-bytes`,
   `size-tier` and `size-partition` version 1, the bands and their states; the tier and the partition; the member `sizeMap`, the
   reference page `reference/coverage.html` and the machine member.
2. Ten scenarios, last in the requirement (design D6).
"""
import pathlib
import sys

V = '2.70'
W = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
PREDECESSOR = 'openspec/changes/dossier-state-figures-errata/proposed/polaris-generation/spec.md'
PRED_TITLE = '# Dossier state figure errata'
PRED_VERSION = '2.68'
PRED_NAME = 'state figure errata'
src = (W / PREDECESSOR).read_text(encoding='utf-8')
lines = src.split('\n')
assert lines[0].startswith(PRED_TITLE), lines[0]
assert lines[2].startswith(f'Candidate version {PRED_VERSION}'), lines[2][:40]
lines[0] = '# Dossier size and coverage: a size tier, a partition and a coverage map in first-party bytes'
lines[2] = (f"Candidate version {V}; binds nothing until its agent adoption row in AGENT-ADOPTIONS.md and its version tag. One "
            "MODIFIED requirement, REQ-polaris-generation-034, whose complete text below replaces the effective text that the "
            f"{PRED_NAME} version {PRED_VERSION} gave it. Each operator-agent render measures the pinned tree in first-party bytes, the "
            "sizes the clone's object store records for the blobs that rules `vendored-path` and `generated-path` do not set apart, "
            "read with no file body, and from them and the unit count picks a size tier, divides the files into parts of at most "
            "1,000,000 bytes and maps their coverage in three bands: deep-read, what the authoring session reports it inspected; "
            "derived-only, the rest; and withheld, what the run's screen excludes. A private repository sizes the deep-read files "
            "alone and counts the rest by file, so the size of a file screening might withhold is never read or shown. A band with no evidence is Unknown, never 0. One reference page and one machine member state the result; the "
            "tier chooses nothing yet. Every other sentence and scenario of the predecessor is carried unchanged; the exact changes "
            "are in SEMANTIC-DELTA.md. Unmentioned effective requirements are unchanged.")

BOUNDS = ('whole: B <= 1000000 bytes and U <= 12; partitioned: B <= 8000000 bytes and U <= 60; ranked: B <= 40000000 bytes and '
          'U <= 300; atlas: otherwise')

RULES = (
    f'From version {V} each render in the operator-agent mode SHALL also measure the pinned tree in first-party bytes, by three '
    'rules, each a pure function of the pinned tree\'s entries, the sizes of its blobs, the derived structure, the run\'s screen '
    'and the draft\'s discovery account, which reads no file body, calls no model and fetches nothing: rule `first-party-bytes` '
    'version 1, rule `size-tier` version 1 and rule `size-partition` version 1. A file is first-party where it is a blob entry of '
    'mode `100644` or `100755` of the pinned tree whose path neither rule `vendored-path` version 1 nor rule `generated-path` '
    'version 1 sets apart, as the derived structure sets them apart; a symbolic link (mode `120000`), a submodule (mode `160000`) '
    'and every file those two rules set apart are not first-party, are counted only in the member\'s own counts of what was set '
    'apart, and never add to a band, a tier or a part, so vendored and generated code cannot flatter the coverage. A first-party '
    'file\'s size is the inflated size the clone\'s object store records for its blob, read from the object\'s header, or for a '
    'deltified pack entry from its delta\'s result-size header, within the object reader\'s bounds: no body byte beyond what the '
    'header takes is read, none is retained, and no object is re-hashed, so a size is as the store records it. A size the store '
    'cannot give within those bounds is Unknown, never 0. Each first-party file is in exactly one band, decided in this order: '
    '`withheld`, where the run\'s screen excludes its path on any ground before any read (a denied path, a path a secret '
    'detector matches, a path no content class admits); `deep-read`, where the draft\'s discovery account lists the path, '
    'exactly, among its `inspected` paths; and `derived-only` otherwise, a file the dossier knows only by what the derived '
    'structure and Syzygy\'s other rules derive from the tree. A blob\'s size is not secret-bearing: it is code structure under '
    'the policy\'s code-structure rule and carries no byte of the body. Even so, the rule fails closed for a repository whose '
    'visibility is private, since that rule withholds the object id and size of a blob excluded or withheld on any ground, and a '
    'file this rule does not read may be one screening would withhold: there a size is read, used, recorded or shown only for a '
    '`deep-read` file, whose path the screen admits and whose body the authoring session reports it read, and the size of a '
    '`derived-only` or `withheld` file is never read, used, recorded or shown; each of those two bands counts its files and its '
    'bytes are null. No size is ever shown for a withheld path, in either visibility, but as the withheld band\'s sum in a public '
    'repository. A band\'s bytes are the '
    'sum of its files\' sizes, with a state: `complete` where every size in it is known, `partial` where some are Unknown, so '
    'the sum is a floor, and `unknown`, the bytes null, never 0 (VIS-2), where none is known, where the band holds a file and '
    'is `withheld` or `derived-only` in a private repository, or, for `deep-read` and `derived-only`, where the draft holds no discovery account whose `inspected` '
    'list can be read; a band with no files is `complete` with 0 bytes, which is evidence of none, not an absence of evidence. '
    'The first-party total is the sum of the three bands\' bytes, so the bands sum to it exactly; its state is `complete` where '
    'every band is; `unknown`, the bytes null, where every band\'s bytes are null, or where some band holds a file and no band '
    'that holds a file has a known byte, as in a private repository whose deep-read band holds no file; and `partial` '
    'otherwise, the known bytes being a floor. The '
    'split between `deep-read` and `derived-only` is Inferred, since it rests on the authoring session\'s own report of what it '
    'inspected; the first-party set, each band\'s file count and the sizes are derived by rule. A path the discovery account '
    'lists that is not a first-party file adds to no band. A body this rule does not read may still be withheld later, when a '
    'step reads it and its screen excludes it; the band places a file by its path alone, and that later exclusion moves no '
    'file between bands.'
)

TIER = (
    'Rule `size-tier` version 1 picks one of four tiers, in this order of size: `whole`, where a session can read everything; '
    '`partitioned`, where the tree is read in parts; `ranked`, where the most central units are read deeply and the rest given '
    'derived-only cards; and `atlas`, where the tree needs pages of its own per domain. From the first-party total B and the unit '
    'count U, the number of top-level units the derived structure lists by rule `top-level-unit` version 1 plus the number it '
    'does not list, it picks the first tier whose two bounds both hold, in these words, which the code publishes as a constant '
    f'and the page prints: `{BOUNDS}`. The bounds are Inferred until measured: they say where Syzygy draws the lines, never that a '
    'repository needs a strategy. Where the total is `partial` the tier is a floor, stated as `at least <tier>`; where it is '
    '`unknown` the tier is Unknown, never `whole`. At this version a tier chooses nothing: no session, scout, brief, page or '
    'finding depends on it. Rule `size-partition` version 1 divides the first-party files into parts of at most 1,000,000 bytes '
    'where it can. It starts from one candidate per top-level unit that holds a first-party file, named `<dir>/`, and one '
    'candidate named `(root files)` for the first-party files at the root, where there are any. A candidate whose known bytes '
    'exceed 1,000,000 and that holds a subdirectory with a first-party file is replaced by one candidate per such immediate '
    'subdirectory, named by its path and `/`, and, where it holds first-party files directly, one candidate for those named '
    '`<path>/ (own files)`; this repeats until no candidate can be replaced, and every candidate left is a part, one that still '
    'exceeds 1,000,000 known bytes being marked over. Parts are listed in code-unit order of name, each with its file count, its '
    'known bytes and its bytes\' state as a band states them; in a private repository a derived-only or withheld file counts in its '
    'part\'s files and never in its bytes, which are then `partial`, or `unknown` where the part holds no deep-read file. Each first-party file '
    'lies in exactly one part, so the parts\' file counts sum to the first-party file count, and their known bytes to the total\'s. '
    'A part is never named by a directory the derived structure would not name: a directory is made a candidate only where no '
    'secret detector of the run\'s screen matches its path or any of its leading directories, and it holds at least one '
    'first-party file whose path, and each of whose leading directories, no secret detector matches. A file under a directory '
    'that is not made a candidate stays in the candidate that would otherwise have been replaced, its own files or, at the top '
    'level, `(root files)`, so a part\'s name never names what the derived structure leaves out, a directory whose only files '
    'are left out included. A name longer than the census\'s path bound is shortened as the census shortens one.'
)

MEMBER = (
    'The render SHALL hold the result as the member `sizeMap`, of format `polaris-dossier-size-map/1`: `{"format", "state": '
    '"derived", "rules": [{"rule": "first-party-bytes", "ruleVersion": 1}, {"rule": "size-tier", "ruleVersion": 1}, {"rule": '
    '"size-partition", "ruleVersion": 1}], "label": "inferred", "visibility", "tierBounds", "files", "setApart": {"vendored", '
    '"generated", "links", "submodules"}, "total": {"bytes", "state"}, "bands": {"deep-read": {"files", "bytes", "state"}, '
    '"derived-only": {"files", "bytes", "state"}, "withheld": {"files", "bytes", "state"}}, "tier": {"tier", "floor", "units"}, '
    '"partBound": 1000000, "parts", "partsNotListed"}`, `visibility` `public` or `private` as the run\'s screen states it, '
    '`tierBounds` the words above exactly, `files` the first-party file count, each `setApart` member a count of entries, each '
    '`bytes` a count or null, `tier.tier` one of the four names or null, `tier.floor` true where the total is `partial`, '
    '`tier.units` U, and `parts` one row `{"part", "files", "bytes", "state", "over"}` per part in order, at most 500 rows, '
    '`partsNotListed` counting the parts beyond them; or `{"format", "state": "unknown", "why"}` where the derived structure is '
    'not `derived` at this render or the pinned tree\'s entries cannot be listed. A private repository\'s member holds no size '
    'of a derived-only or withheld file, and no figure from which one could be subtracted out, in any field. The render derives the member '
    'itself, from the clone it already reads; check does not write it, and no reader takes it from a stored record.'
)

PAGE = (
    'Where a render holds the member, it SHALL publish one reference page, `reference/coverage.html`, titled `Size and coverage`, '
    'linked in the reading order and on `contents.html` immediately after the salience page where that is published, and '
    'otherwise in the place the salience page would take, and opening with the legend the salience page opens with. Its section '
    '`<section id="size-coverage" data-reading-level="1" data-topics="">` holds: a note naming the revision, the three rules and '
    'their versions, that each size is the one the object store records and no file body was read, that vendored and generated '
    'files, symbolic links and submodules are counted apart and in no band, that the deep-read band is what the authoring '
    'session reports it inspected and is Inferred, that the tier chooses nothing yet, and, for a private repository, that only the '
    'deep-read files are sized and no other file\'s size is read or shown; the line `Tier: ` followed by the tier, `at least ` and the tier, or `Unknown` '
    'marked `data-epistemic="unknown"`, and the line `Bounds: <code>` the bounds `</code>`; under `<h2>Coverage</h2>` a table '
    'with one row per band in the order deep-read, derived-only, withheld, then a row `First-party total`, with the column '
    'headers `Band`, `Files`, `Bytes` and `Share`, the bytes written with no separator, a share being the band\'s bytes over the '
    'total\'s as a percentage to one decimal place where both are `complete` and the total is not 0, and otherwise `Unknown`, '
    'a floor written `at least <n>`, and a null shown as `Unknown` in a cell marked `data-epistemic="unknown"` with RFC2-24 reason '
    '`source-uncaptured-or-unreachable`, never as 0; then the sentence `Set apart, in no band: <v> vendored, <g> generated, <l> '
    'symbolic link(s) and <s> submodule(s).`; and under `<h2>Partition</h2>` a table of the listed parts with the column headers '
    '`Part`, `Files` and `Bytes`, an over part\'s row marked `data-size-over="true"` with the words `over the bound` in its '
    'bytes cell, and a caption saying how many parts are listed and, where any are not, how many are not. Nothing on the page is '
    'a link but the legend\'s view switch, and the page holds no script. Where the member is `unknown` the section holds only its '
    'heading and a `Not established.` sentence marked `data-epistemic="unknown"` saying that the size and coverage of the tree '
    'at that revision is Unknown at this render because of the member\'s `why`. `machine.json` SHALL carry, outside '
    '`reviewStatus`, a member `sizeMap` holding `"page": "reference/coverage.html"` and the member\'s own members exactly. '
    'Every page\'s navigation gains the page\'s item in the reading order, and no other byte of any other page changes; a render '
    'without the member and every provider-mode render publish no such page, item or member, so the provider golden\'s bytes '
    'are those the replaced version renders.'
)

ANCHOR = 'Each render in the operator-agent mode SHALL state the same coverage, decided over its own `salience` member'
at = [k for k, line in enumerate(lines) if line.startswith(ANCHOR)]
assert len(at) == 1, at
k = at[0]
lines[k + 1:k + 1] = ['', RULES, '', TIER, '', MEMBER, '', PAGE]

SCENARIOS = '''
#### Scenario: Four trees land in four tiers

- **WHEN** four operator-agent renders measure trees of first-party total and unit count 600000 bytes and 5 units; 3000000 bytes and 20 units; 900000 bytes and 61 units; and 45000000 bytes and 10 units, every size known
- **THEN** their `sizeMap` tiers are `whole`, `partitioned`, `ranked` and `atlas`, each with `floor` false, and the third is `ranked` by its unit count alone

#### Scenario: A unit at the part bound stays whole; one byte more splits it

- **WHEN** a tree's only top-level unit `src/` holds `src/a/x.ts` of 600000 bytes and `src/b/y.ts` of 400000 bytes, and a second tree is the same but `src/b/y.ts` is 400001 bytes
- **THEN** the first tree's `parts` is one row, `{"part": "src/", "files": 2, "bytes": 1000000, "state": "complete", "over": false}`
- **AND** the second tree's `parts` is `src/a/` with 600000 bytes and `src/b/` with 400001 bytes, both not over, their file counts summing to 2

#### Scenario: Vendored code does not flatter the coverage

- **WHEN** a public repository's pinned tree holds `src/a.ts` of 4000 bytes, which the draft's discovery lists among its `inspected` paths, `src/b.ts` of 6000 bytes, `vendor/lib.js` of 90000 bytes, which rule `vendored-path` sets apart and the discovery also lists as inspected, and `.env` of 50 bytes, a path the screen excludes
- **THEN** the bands are deep-read 1 file and 4000 bytes, derived-only 1 file and 6000 bytes, withheld 1 file and 50 bytes, each `complete`, the first-party total is 3 files and 10050 bytes, `setApart.vendored` is 1, and `vendor/lib.js` adds to no band
- **AND** the page's coverage table shows the shares `39.8%`, `59.7%` and `0.5%`, and the tier `whole`

#### Scenario: A private repository sizes the deep-read files alone

- **WHEN** the tree of the vendored-code scenario is rendered for a repository whose visibility is private
- **THEN** the bands are deep-read 1 file and 4000 bytes, `complete`; derived-only 1 file with `bytes` null and state `unknown`; and withheld 1 file with `bytes` null and state `unknown`; the total is `{"bytes": 4000, "state": "partial"}`, the tier is `whole` with `floor` true and the page reads `Tier: at least whole`
- **AND** the sizes of `src/b.ts` and `.env` are not read, the parts are `(root files)` with 1 file and `bytes` null, and `src/` with 2 files and 4000 bytes, `partial`, and no rendered page, `machine.json` or member field holds either size or a figure from which one could be subtracted out

#### Scenario: A private repository with nothing deep-read has no tier

- **WHEN** the same private tree is rendered from a draft whose discovery account lists no path among its `inspected` paths
- **THEN** the deep-read band is 0 files and 0 bytes, `complete`, the derived-only band 2 files and the withheld band 1 file, each with `bytes` null, the total is `{"bytes": null, "state": "unknown"}`, `tier.tier` is null and the page reads `Tier: Unknown`, never a tier of a total of 0

#### Scenario: A size the store cannot give is a floor, never zero

- **WHEN** the object store cannot give the size of `src/b.ts` within the reader's bounds, every other size of the vendored-code scenario known
- **THEN** the derived-only band is 1 file with `bytes` null and state `unknown`, the total is `{"bytes": 4050, "state": "partial"}`, the page shows `Unknown` for that band's bytes and every share, and the tier reads `at least whole`

#### Scenario: A part never names a directory a secret detector matches

- **WHEN** a tree's only top-level unit `src/` holds `src/a.ts` of 700000 bytes and `src/keys/b.ts` of 400000 bytes, and a secret detector of the run's screen matches the path `src/keys`
- **THEN** `src/` is not replaced, since its one subdirectory with a first-party file may not be a candidate, and `parts` is one row `src/` with 2 files, marked over
- **AND** no part's name, nor any other field of the member, page or `machine.json`, holds `src/keys`
- **AND** where instead the tree's top-level directory `conf/` holds only `conf/token=abcdefghijk.txt`, whose path a secret detector matches, no part is named `conf/`: the file counts in `(root files)`, and no field of the member, page or `machine.json` holds `conf`

#### Scenario: The size and coverage page

- **WHEN** an operator-agent render holds the member of the vendored-code scenario and publishes the salience page
- **THEN** `reference/coverage.html`, titled `Size and coverage`, follows the salience page in the reading order and on `contents.html`, and its section `size-coverage` holds the line `Tier: whole`, the bounds line with the words of rule `size-tier` version 1 exactly, a coverage table with the rows deep-read, derived-only, withheld and `First-party total`, the sentence `Set apart, in no band: 1 vendored, 0 generated, 0 symbolic link(s) and 0 submodule(s).`, and a partition table with the rows `(root files)` and `src/`
- **AND** the page holds no script and no link but the legend's view switch, and `machine.json` carries `sizeMap` with `"page": "reference/coverage.html"`

#### Scenario: Size and coverage Unknown

- **WHEN** the render's derived structure is not `derived`, or the pinned tree's entries cannot be listed
- **THEN** the member is `{"format": "polaris-dossier-size-map/1", "state": "unknown", "why"}`, the page's section holds only its heading and a `Not established.` sentence marked `data-epistemic="unknown"`, and no tier, band or count of zero is shown

#### Scenario: No provider-mode byte changes

- **WHEN** a provider-mode render runs, or an operator-agent render without the member is compared with the one the replaced version gives
- **THEN** the provider golden's bytes are unchanged and no `reference/coverage.html` page, navigation item or `sizeMap` member is published
'''
text = '\n'.join(lines).rstrip('\n') + '\n' + SCENARIOS
out.write_text(text, encoding='utf-8')
print(out, text.count('\n#### Scenario:'))
