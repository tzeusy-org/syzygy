#!/usr/bin/env python3
"""Build the MODIFIED REQ-polaris-generation-034 of version 2.73 (syzygy-3efd.48): atlas pages, derived-only cards for the declared
units the authoring session reports it read nowhere in depth, grouped by domain, for a tree past the ranked tier.

Built from the predecessor's bytes by anchored edits; every edit asserts its anchor occurs exactly once.
Usage: atlas_pages_build_spec.py <worktree> <out>.

1. Four amended lines (design D2, D3): the derived-structure paragraph says the atlas cards are not derived structural facts; rule
   `size-tier` version 1's "a tier chooses nothing" is scoped to version 2.70, the tier being from version 2.73 one condition of the
   atlas trigger; the size and coverage page's note says the same, so its words stay true; the private no-size scenario names the new
   member and pages among what carries no size.
2. Four paragraphs immediately after the size and coverage page paragraph of version 2.70 (design D1 to D9): rule `atlas-trigger`
   version 1; rule `atlas-cards` version 1, the read-in-depth split, the dependents and the screen; the member `atlas`; the pages.
3. Ten scenarios, last in the requirement.
"""
import pathlib
import sys

V = '2.73'
W = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
PREDECESSOR = 'openspec/changes/dossier-size-coverage/proposed/polaris-generation/spec.md'
PRED_TITLE = '# Dossier size and coverage'
PRED_VERSION = '2.70'
PRED_NAME = 'size and coverage'
src = (W / PREDECESSOR).read_text(encoding='utf-8')
lines = src.split('\n')
assert lines[0].startswith(PRED_TITLE), lines[0]
assert lines[2].startswith(f'Candidate version {PRED_VERSION}'), lines[2][:40]
lines[0] = '# Dossier atlas pages: derived-only cards for the units no session read in depth'
lines[2] = (f"Candidate version {V}; binds nothing until its agent adoption row in AGENT-ADOPTIONS.md and its version tag. One "
            "MODIFIED requirement, REQ-polaris-generation-034, whose complete text below replaces the effective text that the "
            f"{PRED_NAME} version {PRED_VERSION} gave it. An operator-agent render of a tree past the ranked tier (a size tier of "
            "`atlas`, more than 300 top-level units, or more than 300 declared units) publishes atlas pages: one card for each "
            "package or module a manifest declares that the authoring session reports it read nowhere in depth, holding only what "
            "Syzygy derives, its name, its manifest's path and how many units' TypeScript files import it, grouped by top-level "
            "directory and fifty to a page, so that every such unit is on exactly one page. Cards hold no authored prose and no size, "
            "in either visibility; a card whose name or path a secret detector matches is counted and never shown; a trigger that "
            "cannot be decided is Unknown, never false. Four lines of the predecessor are amended in place and every other sentence "
            "and scenario is carried unchanged; the exact changes are in SEMANTIC-DELTA.md. Unmentioned effective requirements are "
            "unchanged.")


def amend(old: str, new: str) -> None:
    hits = [k for k, line in enumerate(lines) if old in line]
    assert len(hits) == 1 and lines[hits[0]].count(old) == 1, (old[:60], hits)
    lines[hits[0]] = lines[hits[0]].replace(old, new)


# D2: the derived-structure paragraph names the atlas cards among what is not a derived structural fact.
amend('first-party blobs, and no size of a private repository\'s blob). At this version',
      'first-party blobs, and no size of a private repository\'s blob; nor are the atlas cards of version 2.73, below, which rest on '
      'declared manifest facts and import facts and are Inferred). At this version')
# D3: the tier now decides one thing, whether atlas pages are published.
amend('At this version a tier chooses nothing: no session, scout, brief, page or finding depends on it.',
      'At version 2.70 a tier chooses nothing: no session, scout, brief, page or finding depends on it; from version 2.73 it is one '
      'of the three conditions of rule `atlas-trigger` version 1, below, which decides whether atlas pages are published, and it '
      'chooses nothing else.')
amend('that the tier chooses nothing yet, and',
      'that the tier chooses nothing but whether atlas pages are published (version 2.73), and')
# D7: the private no-size scenario, with the new member and pages named among what carries no size.
amend('(its `sizeMap` member of version 2.70 included) nor any page (`reference/coverage.html` included)',
      '(its `sizeMap` member of version 2.70 and its `atlas` member of version 2.73 included) nor any page '
      '(`reference/coverage.html` and the atlas pages of version 2.73 included)')

TRIGGER_WORDS = ('atlas: the size tier is atlas or at least atlas; or more than 300 top-level units; or more than 300 declared '
                 'units')

TRIGGER = (
    'From version 2.73 each render in the operator-agent mode SHALL also decide, by rule `atlas-trigger` version 1, whether the tree '
    'takes atlas pages, and, where it does, SHALL publish them by rule `atlas-cards` version 1. Both rules are pure functions of the '
    'render\'s `sizeMap` member, the derived structure, the render\'s member of declared manifest facts (version 2.9), the '
    '`importFacts` member of the check record of the draft revision it renders, read as rule `relation-witness` version 2 reads it, '
    'the run\'s screen and the draft\'s discovery account: they read no blob, no size and no file body, call no model and fetch '
    'nothing, and the same inputs give the same bytes. A declared unit is one listed `package` fact of rule '
    '`npm-package-manifest`, `cargo-manifest` or `python-project-manifest` version 1, or one listed `module` fact of rule '
    '`go-module-manifest` version 1, of the render\'s member, each fact one unit, the facts the unit map places; its name is the '
    'fact\'s name, its path the fact\'s path, the manifest file\'s, and its directory that path\'s directory, `.` for a manifest at '
    'the root. Rule `atlas-trigger` version 1 weighs three conditions. The tier condition holds where the `sizeMap` tier is `atlas`, '
    'with or without `floor`, is false where the tier is another and `floor` is false, and is undecided otherwise: where the member '
    'is `unknown`, its tier null, as in every private repository holding a first-party file, or its tier a floor below `atlas`. The '
    'unit condition holds where the `sizeMap` member\'s `tier.units` exceeds 300, the ranked tier\'s unit bound, so that no '
    'first-party total could give a lower tier, is false where it is 300 or fewer, and is undecided where the member is `unknown`. '
    'The declared condition holds where the declared units number more than 300, is false where they number 300 or fewer and the '
    'render\'s member is `derived` with `factsNotListed` zero and, for each of the four rules above, `unknown` and `filesNotListed` '
    'zero, so that no unit can lie unlisted, and is undecided otherwise. The trigger holds where any condition holds; it is false '
    'where all three are false; and otherwise it is Unknown, never false (VIS-2), and the render publishes no atlas page, since '
    'whether the tree needs them is not established. The words, which the code publishes as a constant and the page prints, are: '
    f'`{TRIGGER_WORDS}`. In a private repository no size of any blob is read for the trigger, as for the tier (version 2.70), so '
    'the tier condition is undecided and the trigger holds only by a count, and is otherwise Unknown. The 300s are Inferred until '
    'measured, as the tier\'s bounds are: they say where Syzygy draws the line, never that a repository needs an atlas.'
)

CARDS = (
    'Rule `atlas-cards` version 1 gives a card to each declared unit that no deep-read file belongs to. The deep-read files are '
    'those rule `first-party-bytes` version 1 places in the `deep-read` band, by path, exactly as version 2.70 places them. A '
    'deep-read file belongs to the declared unit whose directory is the longest that holds it, a directory holding every file '
    'under it and `.` every file of the tree, and, where several declared units share that directory, to each of them; a file no '
    'declared unit\'s directory holds belongs to none. A declared unit that some deep-read file belongs to is read in depth, and '
    'takes no card. The split is Inferred, as the band is, since it rests on the authoring session\'s own report of what it '
    'inspected, and a unit read in depth is one whose files the session reports it inspected, never one shown to be understood. '
    'Where the `deep-read` band\'s `files` is null, because the draft holds no discovery account whose `inspected` list can be read, '
    'the split is Unknown: every declared unit takes a card and none is read in depth. A card holds what Syzygy derives and nothing '
    'else: the unit\'s name, the declared value of version 2.7, and its path, which its recognizer read, both Inferred; the rule '
    'that declared it; and its dependents, the number of other units that some listed entry of the `importFacts` member\'s `edges` '
    'joins to it, an entry whose `to` equals the unit\'s path and whose `from` does not, each unit counted once however many '
    'statements join them. A count of dependents is a floor, written `at least <n>`, `at least 0` included, since the import rules '
    'read TypeScript files alone and a dependent of another language is not read, nor is an entry past `edgesNotListed`; it is '
    'Unknown, null and never 0 (VIS-2), for a unit of a rule other than `npm-package-manifest`, whose language no import rule of '
    'this version reads, and for every unit where the record holds no `importFacts` member, where that member is `unknown` or '
    'where its `scanned` is 0. A card holds no size, no line count, no object identifier, no word of the draft and no other '
    'unit\'s name, in either visibility. Before a unit is carded or listed as read in depth, its name, read as a path and as text, '
    'and its path and each of its directory prefixes, read as paths, are tested against every secret detector of the run\'s screen: '
    'a unit any of them matches is left out, counted once in `leftOut`, and named on no page, in no card, list or member field. '
    'Each card lies in one domain: `Repository root` for a unit whose path has one segment; `<segment>/` for a unit whose path\'s '
    'first segment is a top-level directory for which the derived structure holds a `top-level-unit` fact; and `Top-level '
    'directories not listed` for any other, as for a unit under a directory the structure counts and does not list. Domains are '
    'ordered the root first, then the listed directories by their segment in code-unit order, then the group not listed; the '
    'cards of a domain are ordered by path, then by name, in code-unit order. The first 2,000 cards in that order are listed and '
    'the rest counted in `cardsNotListed`; the units read in depth are ordered by path, then by name, the first 2,000 listed and '
    'the rest counted in `readInDepthNotListed`. A domain\'s listed cards fill its pages in order, 50 to a page, its last page '
    'holding the rest, so every listed card is on exactly one page and each listed unit read in depth is named once, on the '
    'atlas index alone.'
)

MEMBER = (
    'The render SHALL hold the result as the member `atlas`, of format `polaris-dossier-atlas/1`: `{"format", "state": "derived", '
    '"rules": [{"rule": "atlas-trigger", "ruleVersion": 1}, {"rule": "atlas-cards", "ruleVersion": 1}], "label": "inferred", '
    '"trigger": {"words", "conditions": {"tier", "units", "declared"}}, "split", "counts": {"declared", "readInDepth", "cards", '
    '"leftOut"}, "domains", "cards", "cardsNotListed", "readInDepth", "readInDepthNotListed", "pages"}`, `words` the trigger\'s '
    'words above exactly, each condition `holds`, `false` or `undecided`, `split` `derived` or `unknown`, `counts` counting every '
    'declared unit, those read in depth (0 where the split is `unknown`), those carded and those left out, listed or not, so that '
    '`declared` = `readInDepth` + `cards` + `leftOut`; `domains` one row `{"domain", "cards", "pages"}` per domain holding a listed '
    'card, in domain order, `pages` that domain\'s page paths in order; `cards` one row `{"id", "domain", "page", "name", "path", '
    '"rule", "dependents"}` per listed card in order, `id` the fact\'s identity, `page` the path of the page holding it and '
    '`dependents` a count or null; `readInDepth` one row `{"id", "name", "path", "rule"}` per listed unit read in depth; and '
    '`pages` the index\'s path and then every domain page\'s, in order. Where the trigger is false the member is `{"format", '
    '"state": "not-triggered", "rules", "trigger"}`, and where it is Unknown, or the render cannot derive it, `{"format", "state": '
    '"unknown", "rules", "trigger", "why"}`, `trigger` null where the render could not weigh the conditions, `why` naming the '
    'undecided conditions or the failure; neither of those two forms lists a unit, a count or a page. The render derives the '
    'member itself, from what it already holds; check does not write it, and no reader takes it from a stored record. A private '
    'repository\'s member, like any other, holds no size and no byte figure in any field.'
)

PAGES = (
    'Where the member is `derived`, the render SHALL publish the atlas index, `atlas/index.html`, titled `Atlas`, and one page per '
    'page path of each domain, `atlas/<k>-<p>.html`, `<k>` counting the domains from 1 in their order and `<p>` that domain\'s '
    'pages from 1, titled `Atlas: <domain>, page <p> of <q>`, `<q>` the domain\'s page count. Each is a page of the site as every '
    'other page is, at reading depth 1: it carries the pages\' navigation, the run\'s one sentence and the link to the appendix, '
    'no script and the pages\' content security policy, is measured by the size report and is carried in the rendered-design '
    'packet as every file of the render is, and no page of a draft may take its path. The index is linked in the reading order '
    'and on `contents.html` immediately after `reference/coverage.html`; a domain page is linked from the index and from its '
    'neighbours alone. The index\'s main content is `<section id="atlas" data-reading-level="1" data-topics="">`, holding: its '
    'heading; its note, naming the revision, the two rules and their versions, that each card holds only what Syzygy derives, '
    'with no authored prose and no size, that a unit read in depth is one the authoring session reports it inspected and is '
    'Inferred, and that a count of dependents is a floor read from TypeScript imports alone; the line `Trigger: <code>` the '
    'trigger\'s words `</code>`, followed by the conditions that hold, in the order tier, units, declared; the coverage line '
    '`<p class="atlas-coverage" data-epistemic="inferred">` reading `Declared units: <d>. Read in depth, as the authoring session '
    'reports: <r>. Carded: <c>, <x> of them counted and not listed. Left out and not named, because a secret detector matches '
    'their name or path: <s>.`, each count a numeral after its words, and, where the render\'s member counts facts it does not '
    'list or an Unknown file of the four rules above, `Some manifest facts are counted and not listed, so a unit may lack a '
    'card.`; where the split is `unknown`, in place of the read-in-depth count, `Read in depth: Unknown, since the draft holds no '
    'readable discovery account, so every unit is carded.` marked `data-epistemic="unknown"` with RFC2-24 reason '
    '`missing-evidence`; under `<h2>Domains</h2>` a table with the column headers `Domain`, `Cards` and `Pages`, one row per '
    'domain in order, its pages cell linking each of its pages by its number; and under `<h2>Read in depth</h2>` a list with one '
    'item per listed unit read in depth, `<li data-manifest-id="<id>" data-provenance="derived" data-epistemic="inferred"><name> '
    '<code><path></code></li>`, then, where `readInDepthNotListed` is not zero, `<li><n> more are counted and not listed.</li>`, '
    'or, where the split is `unknown`, no such heading or list. A domain page\'s main content is `<section id="atlas-domain" '
    'data-reading-level="1" data-topics="">`, holding its heading, the page\'s title; a line linking the index and, where they '
    'exist, the domain\'s previous and next pages; and `<ul class="atlas-cards">` with one item per card of the page, in order, '
    '`<li class="atlas-card" data-manifest-id="<id>" data-provenance="derived" data-epistemic="inferred">` holding `<span '
    'class="atlas-name" data-provenance="derived"><name></span>`, `<code class="atlas-path" data-provenance="derived"><path>'
    '</code>`, `<span class="atlas-rule" data-provenance="derived">Declared by rule <rule> version 1.</span>` and `<span '
    'class="atlas-dependents" data-provenance="derived" data-epistemic="<mark>">` reading `Dependents: at least <n>.`, `<mark>` '
    'being `inferred`, or `Dependents: Unknown.`, `<mark>` being `unknown`, with RFC2-24 reason `missing-evidence`, never `0`; '
    'every name and path is escaped as HTML text and never cut. No atlas page holds a figure, so check\'s figure fit, the reading '
    'ledger and the fidelity verdict take nothing from it. `machine.json` SHALL carry, outside `reviewStatus`, the member `atlas` '
    'exactly, on every operator-agent render, whatever its state. The bytes that change are, on every operator-agent render, '
    '`machine.json`\'s `atlas` member, and `reference/coverage.html`\'s note, with the size report\'s measures of it; and, where '
    'the member is `derived`, the atlas pages; one item in every page\'s navigation; its item on `contents.html`; their paths in '
    '`machine.json`\'s `pages` list; their entries, with their paths and reading depth, in `dossier.json`\'s page list; and the '
    'page count and byte totals the size report states. No other byte of any other page changes, and every provider-mode render '
    'publishes no atlas page, item or member, so the provider golden\'s bytes are those the replaced version renders.'
)

ANCHOR = 'Where a render holds the member, it SHALL publish one reference page, `reference/coverage.html`'
at = [k for k, line in enumerate(lines) if line.startswith(ANCHOR)]
assert len(at) == 1, at
k = at[0]
lines[k + 1:k + 1] = ['', TRIGGER, '', CARDS, '', MEMBER, '', PAGES]

SCENARIOS = '''
#### Scenario: Three hundred and twenty packages take atlas pages, each on exactly one page

- **WHEN** a public repository's tree holds one top-level directory `libs/`, under it 320 directories `libs/p001/` to `libs/p320/`, each holding a `package.json` that declares the package `p001` to `p320` and a file `src/index.ts`, every size known and the tier `partitioned`, and the draft's discovery lists `libs/p001/src/index.ts` among its `inspected` paths
- **THEN** the declared condition holds, the tier and unit conditions are false, and the member `atlas` is `derived` with `counts` `{"declared": 320, "readInDepth": 1, "cards": 319, "leftOut": 0}`
- **AND** one domain, `libs/`, holds 319 cards on 7 pages, `atlas/1-1.html` to `atlas/1-7.html`, the first six holding 50 cards and the seventh 19, every card of `p002` to `p320` on exactly one of them, and the index lists `p001` under `Read in depth` and on no domain page
- **AND** every card, and each of its name, path, rule and dependents elements, carries `data-provenance="derived"`, no atlas page holds a figure or a script, and the index follows `reference/coverage.html` in the reading order and on `contents.html`

#### Scenario: The atlas tier alone triggers atlas pages

- **WHEN** a public repository's first-party total is 45000000 bytes over 10 top-level units, every size known, and its manifests declare 4 units, none of whose files the discovery lists as inspected
- **THEN** the tier condition holds, the unit and declared conditions are false, the index's trigger line names the tier condition alone, and the 4 units take 4 cards

#### Scenario: A small tree takes no atlas

- **WHEN** a public repository's tier is `whole`, every size known, with 5 top-level units and 3 declared units, the render's member listing every fact
- **THEN** the member is `{"format": "polaris-dossier-atlas/1", "state": "not-triggered", "rules", "trigger"}` with every condition `false`, and no atlas page, navigation item, `contents.html` item or `pages` entry is published

#### Scenario: A private repository's atlas rests on its counts and shows no size

- **WHEN** the tree of the three-hundred-and-twenty-package scenario is rendered for a repository whose visibility is private
- **THEN** the tier condition is `undecided`, the declared condition holds, and the same 319 cards on the same 7 pages are published, and no blob's size is read for the trigger or the cards, nor held by any atlas page or field of the member
- **AND** where instead a private repository holds 20 top-level units and 12 declared units, every fact listed, the member is `unknown` with the tier condition `undecided` and the other two `false`, its `why` naming the tier condition, and no atlas page is published

#### Scenario: A unit whose name a secret detector matches is never named

- **WHEN** the tree of the three-hundred-and-twenty-package scenario holds one more directory, `libs/p321/`, whose `package.json` declares a package whose name a secret detector of the run's screen matches, read as text
- **THEN** that unit takes no card and is in no list, `counts.leftOut` is 1 and `counts.cards` 319, and no atlas page, card, list or member field holds its name or the segment `p321`

#### Scenario: Dependents are a floor, or Unknown, never zero

- **WHEN** in the three-hundred-and-twenty-package scenario the `importFacts` member of the rendered revision's record holds two `edges`, to the `package.json` of `libs/p004/`, one from the `package.json` of `libs/p002/` with 3 statements and one from that of `libs/p003/` with 1, and the tree also holds `tools/cli/Cargo.toml` declaring the crate `cli`, the derived structure listing `tools/`
- **THEN** the card of `p004` reads `Dependents: at least 2.`, the card of `p005` reads `Dependents: at least 0.`, both marked `inferred`, and the card of `cli`, in the domain `tools/`, reads `Dependents: Unknown.`, marked `unknown`, its `dependents` null
- **AND** where instead the record holds no `importFacts` member, every card reads `Dependents: Unknown.` and no `dependents` field holds 0

#### Scenario: With no discovery account every unit is carded

- **WHEN** the tree of the three-hundred-and-twenty-package scenario is rendered from a draft that holds no readable discovery account
- **THEN** `split` is `unknown`, `counts.readInDepth` is 0 and `counts.cards` 320, `p001` takes a card, the index reads `Read in depth: Unknown, since the draft holds no readable discovery account, so every unit is carded.` marked `data-epistemic="unknown"`, and holds no `Read in depth` list

#### Scenario: Domains follow the derived structure's listing

- **WHEN** a tree that triggers the atlas holds a `package.json` at the root, units under `apps/`, which the derived structure lists, and a unit under a top-level directory the derived structure counts in `unitsNotListed`
- **THEN** the domains are `Repository root`, `apps/` and `Top-level directories not listed`, in that order, the last holding that unit's card, and no domain is named by a directory the derived structure does not list

#### Scenario: Past two thousand cards the rest are counted

- **WHEN** a tree that triggers the atlas declares 2100 units in one domain, none read in depth and none left out
- **THEN** `cards` lists 2000 rows on 40 domain pages, `cardsNotListed` is 100, `counts.cards` is 2100, and the coverage line reads `Carded: 2100, 100 of them counted and not listed.`

#### Scenario: No provider-mode byte changes for the atlas

- **WHEN** a provider-mode render runs
- **THEN** the provider golden's bytes are unchanged and no atlas page, navigation item or `atlas` member is published
'''
text = '\n'.join(lines).rstrip('\n') + '\n' + SCENARIOS
out.write_text(text, encoding='utf-8')
print(out, text.count('\n#### Scenario:'))
