#!/usr/bin/env python3
"""Build the MODIFIED REQ-polaris-generation-034 of version 2.73 (syzygy-3efd.48): atlas pages, derived-only cards for the manifest
units the authoring session reports it read nowhere in depth, grouped by domain, for a tree past the ranked tier.

Built from the predecessor's bytes by anchored edits; every edit asserts its anchor occurs exactly once.
Usage: atlas_pages_build_spec.py <worktree> <out>.

1. Four amended lines (design D2, D3, D8): the derived-structure paragraph says the atlas cards are not derived structural facts; rule
   `size-tier` version 1's "a tier chooses nothing" is scoped to version 2.70, the tier being from version 2.73 one condition of the
   atlas trigger; the size and coverage page's paragraph gains the atlas line, in both its forms, and its note says the tier decides
   the atlas, so its words stay true; the private no-size scenario names the new member and pages among what carries no size.
2. Four paragraphs immediately after the size and coverage page paragraph of version 2.70 (design D1 to D9): rule `atlas-trigger`
   version 1; rule `atlas-cards` version 1, its path-only population of manifest units, the read-in-depth split, names, dependents
   and the screen; the member `atlas`; the pages.
3. Twelve scenarios, last in the requirement.

Repaired after review R-ATLAS-SPEC-1 (design, Review): the population is the manifest candidates of the tree listing, not the listed
facts, so the 300 trigger and the 2,000 cap are reachable (B1, B2); a name is shown only where a listed fact gives it (B1); the secret
scenarios are reachable (B3); `readInDepth` is null for an Unknown split (B4); the declared count includes every candidate not set
apart, so its false arm leaves no unit unlisted (B5).
"""
import pathlib
import sys

V = '2.73'
W = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
PREDECESSOR = 'openspec/changes/dossier-declarative-recognizers/proposed/polaris-generation/spec.md'
PRED_TITLE = '# Dossier declarative recognizers'
PRED_VERSION = '2.72'
PRED_NAME = 'declarative recognizers'
src = (W / PREDECESSOR).read_text(encoding='utf-8')
lines = src.split('\n')
assert lines[0].startswith(PRED_TITLE), lines[0]
assert lines[2].startswith(f'Candidate version {PRED_VERSION}'), lines[2][:40]
lines[0] = '# Dossier atlas pages: derived-only cards for the units no session read in depth'
lines[2] = (f"Candidate version {V}; binds nothing until its agent adoption row in AGENT-ADOPTIONS.md and its version tag. One "
            "MODIFIED requirement, REQ-polaris-generation-034, whose complete text below replaces the effective text that the "
            f"{PRED_NAME} version {PRED_VERSION} gave it. An operator-agent render of a tree past the ranked tier (a size tier of "
            "`atlas`, more than 300 top-level units, or more than 300 manifest units) publishes atlas pages: one card for each "
            "manifest file of the four package rules, found by its path alone, that the authoring session reports it read nowhere "
            "in depth, holding only what Syzygy derives, its manifest's path, its rule, the name a listed fact declares or Unknown, "
            "and how many units' TypeScript files import it, grouped by top-level directory and fifty to a page, so that every such "
            "unit is on exactly one page. Cards hold no prose but a declared name that passed the value checks, and no size, in "
            "either visibility; a unit whose path a secret detector matches is counted and never shown; a trigger that cannot be "
            "decided is Unknown, never false, and the size and coverage page says so. Four lines of the predecessor are amended in "
            "place and every other sentence and scenario is carried unchanged; the exact changes are in SEMANTIC-DELTA.md. "
            "Unmentioned effective requirements are unchanged.")


def amend(old: str, new: str) -> None:
    hits = [k for k, line in enumerate(lines) if old in line]
    assert len(hits) == 1 and lines[hits[0]].count(old) == 1, (old[:60], hits)
    lines[hits[0]] = lines[hits[0]].replace(old, new)


# D2: the derived-structure paragraph names the atlas cards among what is not a derived structural fact.
amend('first-party blobs, and no size of a private repository\'s blob). At this version',
      'first-party blobs, and no size of a private repository\'s blob; nor are the atlas cards of version 2.73, below, whose units '
      'are found by path alone and whose names and dependents rest on declared manifest facts and import facts and are Inferred). '
      'At this version')
# D3: the tier now decides one thing, whether atlas pages are published.
amend('At this version a tier chooses nothing: no session, scout, brief, page or finding depends on it.',
      'At version 2.70 a tier chooses nothing: no session, scout, brief, page or finding depends on it; from version 2.73 it is one '
      'of the three conditions of rule `atlas-trigger` version 1, below, which decides whether atlas pages are published, and it '
      'chooses nothing else.')
# D3, D8: the coverage page's note stays true, and the page states the atlas, in both its forms.
amend('that the tier chooses nothing yet, and',
      'that the tier chooses nothing but whether atlas pages are published (version 2.73), and')
amend('and the line `Bounds: <code>` the bounds `</code>`;',
      'and the line `Bounds: <code>` the bounds `</code>`; from version 2.73, the atlas line of rule `atlas-trigger` version 1, '
      'below;')
amend('the section holds only its heading and a `Not established.` sentence marked `data-epistemic="unknown"` saying that the size '
      'and coverage',
      'the section holds only its heading, the atlas line from version 2.73, and a `Not established.` sentence marked '
      '`data-epistemic="unknown"` saying that the size and coverage')
# D6: the private no-size scenario, with the new member and pages named among what carries no size.
amend('(its `sizeMap` member of version 2.70 included) nor any page (`reference/coverage.html` included)',
      '(its `sizeMap` member of version 2.70 and its `atlas` member of version 2.73 included) nor any page '
      '(`reference/coverage.html` and the atlas pages of version 2.73 included)')

TRIGGER_WORDS = ('atlas: the size tier is atlas or at least atlas; or more than 300 top-level units; or more than 300 manifest '
                 'units')

TRIGGER = (
    'From version 2.73 each render in the operator-agent mode SHALL also decide, by rule `atlas-trigger` version 1, whether the tree '
    'takes atlas pages, and, where it does, SHALL publish them by rule `atlas-cards` version 1. Both rules are pure functions of the '
    'pinned tree\'s entries, as the render lists them for its `sizeMap` member, that member, the derived structure, the render\'s '
    'member of declared manifest facts (version 2.9), the `importFacts` member of the check record of the draft revision it renders, '
    'read as rule `relation-witness` version 2 reads it, the run\'s screen and the draft\'s discovery account: they read no blob, no '
    'size and no file body, call no model and fetch nothing, and the same inputs give the same bytes. A manifest unit is one '
    'candidate of rule `npm-package-manifest`, `cargo-manifest`, `python-project-manifest` or `go-module-manifest` version 1, a '
    'blob entry of the pinned tree whose path that rule\'s path rule names, as version 2.7 defines its candidates, that the rule '
    'does not set apart (`setApart`, by the vendored-path, generated-path or tests-path rule); each such entry is one unit, its '
    'path the entry\'s path and its directory that path\'s directory, `.` for a manifest at the root. Units are found by path '
    'alone, from the tree listing, never from the facts the manifest member lists, so neither the 250 files a recognizer reads nor '
    'the 1,000 facts the member lists bounds them: a unit whose file was not read, or whose facts are not listed, is still a unit. '
    'Rule `atlas-trigger` version 1 weighs three conditions. The tier condition holds where the `sizeMap` tier is `atlas`, with or '
    'without `floor`, is false where the tier is another and `floor` is false, and is undecided otherwise: where the member is '
    '`unknown`, its tier null, as in every private repository holding a first-party file, or its tier a floor below `atlas`. The '
    'unit condition holds where the `sizeMap` member\'s `tier.units` exceeds 300, the ranked tier\'s unit bound, so that no '
    'first-party total could give a lower tier, is false where it is 300 or fewer, and is undecided where the member is `unknown`; '
    'in a public repository whose sizes are all known it holds only where the tier condition holds, so it decides anything only '
    'where the tier is null or a floor. The manifest condition holds where the manifest units number more than 300, is false where '
    'they number 300 or fewer, and is undecided where the pinned tree cannot be listed. Its count is every manifest unit, those a '
    'secret detector matches included: a unit left out of the cards is counted here as it is counted in `leftOut`, so no unit can '
    'lie outside the count, and its false arm needs no completeness test of the manifest member. The trigger holds where any '
    'condition holds; it is false where all three are false; and otherwise it is Unknown, never false (VIS-2), and the render '
    'publishes no atlas page, since whether the tree needs them is not established. The words, which the code publishes as a '
    f'constant and the page prints, are: `{TRIGGER_WORDS}`. In a private repository no size of any blob is read for the trigger, as '
    'for the tier (version 2.70), so the tier condition is undecided and the trigger holds only by a count, and is otherwise '
    'Unknown. The 300s are Inferred until measured, as the tier\'s bounds are: they say where Syzygy draws the line, never that a '
    'repository needs an atlas. The size and coverage page states the result in its atlas line, `<p class="atlas-state">`: '
    '`Atlas: published, by the <conditions> of rule atlas-trigger version 1.`, `<conditions>` being `tier condition`, `unit '
    'condition` and `manifest condition` for those that hold, in that order, joined by ` and `; `Atlas: not published, since every '
    'condition of rule atlas-trigger version 1 is false.`; or, marked `data-epistemic="unknown"` with RFC2-24 reason '
    '`missing-evidence`, `Atlas: Unknown, so not published: <why>.`, `<why>` the member\'s `why`. The line holds no link, as no '
    'element of that page but the legend\'s view switch is one.'
)

CARDS = (
    'Rule `atlas-cards` version 1 places each manifest unit in exactly one of three classes, in this order. It is left out where '
    'its path or any of its directory prefixes, read as a path or as text, is matched by a secret detector of the run\'s screen, as '
    'the recognizer counts such a candidate in `secretPathsLeftOut`: it is counted in `leftOut` and named on no page, in no card, '
    'list or member field. It is read in depth where some deep-read file belongs to it. Otherwise it takes a card. The deep-read '
    'files are those rule `first-party-bytes` version 1 places in the `deep-read` band, by path, exactly as version 2.70 places '
    'them. A deep-read file belongs to the manifest unit whose directory is the longest that holds it, a directory holding every '
    'file under it and `.` every file of the tree, and, where several units share that directory, to each of them; a file no unit\'s '
    'directory holds belongs to none. Since the units are found by path, a file is never given to a shallower unit because the '
    'nearer one\'s facts are not listed. The split is Inferred, as the band is, since it rests on the authoring session\'s own '
    'report of what it inspected, and a unit read in depth is one whose files the session reports it inspected, never one shown to '
    'be understood. Where the `deep-read` band\'s `files` is null, because the draft holds no readable discovery account, the split '
    'is Unknown: every unit not left out takes a card and none is read in depth. A card holds what Syzygy derives and nothing else: '
    'the unit\'s path, from the tree listing; its rule; its name; and its dependents. Its name is the `name` of the first listed '
    '`package` or `module` fact of the render\'s member whose rule is the unit\'s and whose `path` is the unit\'s path, in the '
    'member\'s fact order, a value of a manifest body that the value checks of version 2.7 passed, and Inferred; where the member '
    'lists no such fact, because the file was not read, is Unknown, declares no name, or its facts lie past `factsNotListed`, the '
    'name is Unknown, null and never a guess; and where the name, read as a path, is matched by a secret detector of the run\'s '
    'screen, the name is withheld, null and counted in `namesWithheld`, the card showing its path and rule alone. A unit\'s '
    'dependents, for a unit of rule `npm-package-manifest`, are the number of distinct `from` values among the listed entries of '
    'the `importFacts` member\'s `edges` whose `to` equals the unit\'s path and whose `from` does not, each `from` being the path '
    'of a `package.json` the import rules gave a unit (version 2.39), whether or not it is a manifest unit, carded or listed here. '
    'A count of dependents is a floor, written `at least <n>`, `at least 0` included, since the import rules read TypeScript files '
    'alone and a dependent of another language is not read, nor is an entry past `edgesNotListed`; it is Unknown, null and never '
    '0 (VIS-2), for a unit of any other rule, whose language no import rule of this version reads, and for every unit where the '
    'record holds no `importFacts` member, where that member is `unknown` or where its `scanned` is 0. A card holds no size, no '
    'line count, no object identifier, no word of the draft and no other unit\'s name, in either visibility: no prose but its '
    'declared name. Each card lies in one domain: `Repository root` for a unit whose path has one segment; `<segment>/` for a unit '
    'whose path\'s first segment is a top-level directory for which the derived structure holds a `top-level-unit` fact; and '
    '`Top-level directories not listed` for any other, as for a unit under a directory the structure counts and does not list. A '
    'top-level directory a secret detector matches is named by no `top-level-unit` fact, and every unit under it is left out, so '
    'it is never a domain. Domains are ordered the root first, then the listed directories by their segment in code-unit order, '
    'then the group not listed, so at most 252 domains exist (the root, the derived structure\'s 250 listed directories and the '
    'group); the cards of a domain are ordered by path in code-unit order, each path being one unit\'s. The first 2,000 cards in '
    'that order are listed and the rest counted in `cardsNotListed`, and in their domain\'s own count, so a domain whose every card '
    'lies past the bound is still a domain, with no page; the units read in depth are ordered by path, the first 2,000 listed and '
    'the rest counted in `readInDepthNotListed`. A domain\'s listed cards fill its pages in order, 50 to a page, its last page '
    'holding the rest, so every listed card is on exactly one page, at most 40 pages hold 50 cards and at most 291 domain pages '
    'exist, and each listed unit read in depth is named once, on the atlas index alone.'
)

MEMBER = (
    'The render SHALL hold the result as the member `atlas`, of format `polaris-dossier-atlas/1`: `{"format", "state": "derived", '
    '"rules": [{"rule": "atlas-trigger", "ruleVersion": 1}, {"rule": "atlas-cards", "ruleVersion": 1}], "label": "inferred", '
    '"trigger": {"words", "conditions": {"tier", "units", "manifest"}}, "split", "counts": {"units", "leftOut", "readInDepth", '
    '"cards", "namesUnknown", "namesWithheld"}, "domains", "cards", "cardsNotListed", "readInDepth", "readInDepthNotListed", '
    '"pages"}`, `words` the trigger\'s words above exactly, each condition `holds`, `false` or `undecided`, `split` `derived` or '
    '`unknown`, and `counts` counting every manifest unit, those left out, those read in depth, those carded and, of the carded, '
    'those whose name is Unknown and those whose name is withheld, listed or not, so that `units` = `leftOut` + `readInDepth` + '
    '`cards`; where `split` is `unknown`, `readInDepth` is null, never 0 (VIS-2), and `units` = `leftOut` + `cards`. `domains` holds '
    'one row `{"domain", "cards", "cardsNotListed", "pages"}` per domain holding a card, listed or not, in domain order, `cards` '
    'counting all its cards and `pages` its page paths in order, empty where none of its cards is listed; `cards` one row `{"id", '
    '"domain", "page", "path", "rule", "name", "nameState", "dependents"}` per listed card in order, `id` being `_atlas-<k>`, `<k>` '
    'counting the listed cards from 1, `page` the path of the page holding it, `nameState` `declared`, `unknown` or `withheld` and '
    '`name` null for the last two, and `dependents` a count or null; `readInDepth` one row `{"path", "rule", "name", "nameState"}` '
    'per listed unit read in depth; and `pages` the index\'s path and then every domain page\'s, in order. Where the trigger is '
    'false the member is `{"format", "state": "not-triggered", "rules", "trigger"}`, and where it is Unknown, or the render cannot '
    'derive it, `{"format", "state": "unknown", "rules", "trigger", "why"}`, `trigger` null where the render could not weigh the '
    'conditions, `why` naming the undecided conditions, as `the tier condition is undecided (the size tier is Unknown)`, or the '
    'failure, as `the atlas could not be computed (<error name>)`; neither of those two forms lists a unit, a count or a page. A '
    'path in the member is the raw repository path, escaped only as JSON escapes a string. The render derives the member itself, '
    'from what it already holds; check does not write it, and no reader takes it from a stored record. A private repository\'s '
    'member, like any other, holds no size and no byte figure in any field.'
)

PAGES = (
    'Where the member is `derived`, the render SHALL publish the atlas index, `atlas/index.html`, titled `Atlas`, and one page per '
    'page path of each domain, `atlas/<k>-<p>.html`, `<k>` counting the domains from 1 in their order and `<p>` that domain\'s '
    'pages from 1, titled `Atlas: <domain>, page <p> of <q>`, `<q>` the domain\'s page count. Each is a page of the site as every '
    'other page is, at reading depth 1: it carries the pages\' navigation, the run\'s one sentence and the link to the appendix, '
    'no script and the pages\' content security policy, is measured by the size report and is carried in the rendered-design '
    'packet as every file of the render is. No page of a draft can take an atlas path: Syzygy names every page of a draft itself, '
    'under `deep-dives/` and its other fixed paths, from identities whose `/` it replaces, never under `atlas/`, so no collision '
    'arises and none is checked. The index is linked in the reading order and on `contents.html` immediately after '
    '`reference/coverage.html`; a domain page is linked from the index and from its neighbours alone. The index\'s main content is '
    '`<section id="atlas" data-reading-level="1" data-topics="">`, holding: its heading; its note, naming the revision, the two '
    'rules and their versions, that units are found by their manifest paths alone, that each card holds only what Syzygy derives, '
    'with no prose but a declared name and no size, that a unit read in depth is one the authoring session reports it inspected '
    'and is Inferred, and that a count of dependents is a floor read from TypeScript imports alone; the line `Trigger: <code>` the '
    'trigger\'s words `</code>`, followed by the conditions that hold, as the atlas line names them; the coverage line '
    '`<p class="atlas-coverage" data-epistemic="inferred">` reading `Manifest units: <u>. Read in depth, as the authoring session '
    'reports: <r>. Carded: <c>, <x> of them counted and not listed; names Unknown on <n> cards and withheld on <w>. Left out and '
    'not named, because a secret detector matches their path: <s>.`, each count a numeral after its words; where the split is '
    '`unknown`, in place of the read-in-depth sentence, the split sentence, `Read in depth: Unknown, since the draft holds no '
    'readable discovery account, so every unit is carded.`, marked `data-epistemic="unknown"` with RFC2-24 reason '
    '`missing-evidence`; under `<h2>Domains</h2>` a table with the column headers `Domain`, `Cards`, `Not listed` and `Pages`, one '
    'row per domain in order, its pages cell linking each of its pages by its number, or `None` where it has none; and under '
    '`<h2>Read in depth</h2>` a list with one item per listed unit read in depth, `<li data-provenance="derived" '
    'data-epistemic="inferred"><code><path></code> <name></li>`, `<name>` being the name or, where it is Unknown or withheld, '
    '`(name Unknown)` or `(name withheld)`, then, where `readInDepthNotListed` is not zero, `<li><n> more are counted and not '
    'listed.</li>`; or, where the split is `unknown`, no such heading or list. A domain page\'s main content is `<section '
    'id="atlas-domain" data-reading-level="1" data-topics="">`, holding its heading, the page\'s title; a line linking the index '
    'and, where they exist, the domain\'s previous and next pages; where the split is `unknown`, the split sentence, marked as on '
    'the index; and `<ul class="atlas-cards">` with one item per card of the page, in order, `<li class="atlas-card" '
    'data-atlas-id="<id>" data-provenance="derived" data-epistemic="inferred">` holding `<code class="atlas-path" '
    'data-provenance="derived"><path></code>`, `<span class="atlas-name" data-provenance="derived" data-epistemic="<mark>">` '
    'reading the name, `<mark>` being `inferred`, or `Name: Unknown.` or `Name: withheld.`, `<mark>` being `unknown`, with RFC2-24 '
    'reason `missing-evidence`, `<span class="atlas-rule" data-provenance="derived">Declared by rule <rule> version 1.</span>` and '
    '`<span class="atlas-dependents" data-provenance="derived" data-epistemic="<mark>">` reading `Dependents: at least <n>.`, '
    '`<mark>` being `inferred`, or `Dependents: Unknown.`, `<mark>` being `unknown`, with RFC2-24 reason `missing-evidence`, never '
    '`0`; every name and path is escaped as HTML text and never cut. No atlas page holds a figure, so check\'s figure fit, the '
    'reading ledger and the fidelity verdict take nothing from it. `machine.json` SHALL carry, outside `reviewStatus`, the member '
    '`atlas` exactly, on every operator-agent render, whatever its state. The bytes that change are, on every operator-agent '
    'render, `machine.json`\'s `atlas` member and `reference/coverage.html`\'s note and atlas line, with the size report\'s measures '
    'of them and, through them, the rendered-design packet; and, where the member is `derived`, the atlas pages; one item in every '
    'page\'s navigation; its item on `contents.html`; their paths in `machine.json`\'s `pages` list; their entries, with their paths '
    'and reading depth, in `dossier.json`\'s page list; the page count and byte totals the size report states; and, through them, '
    'the rendered-design packet. No other byte of any other page changes, and every provider-mode render publishes no atlas page, '
    'item, line or member, so the provider golden\'s bytes are those the replaced version renders.'
)

ANCHOR = 'Where a render holds the member, it SHALL publish one reference page, `reference/coverage.html`'
at = [k for k, line in enumerate(lines) if line.startswith(ANCHOR)]
assert len(at) == 1, at
k = at[0]
lines[k + 1:k + 1] = ['', TRIGGER, '', CARDS, '', MEMBER, '', PAGES]

SCENARIOS = '''
#### Scenario: Three hundred and twenty packages take atlas pages, each on exactly one page

- **WHEN** a public repository's tree holds one top-level directory `libs/`, under it 320 directories `libs/p001/` to `libs/p320/`, each holding a `package.json` that declares the package `p001` to `p320` and nothing else, and a file `src/index.ts`, every size known and the tier `partitioned`, and the draft's discovery lists `libs/p001/src/index.ts` among its `inspected` paths
- **THEN** the manifest condition holds, the tier and unit conditions are false, and the member `atlas` is `derived` with `counts` `{"units": 320, "leftOut": 0, "readInDepth": 1, "cards": 319, "namesUnknown": 70, "namesWithheld": 0}`: rule `npm-package-manifest` reads the first 250 files in path order, so the cards of `p002` to `p250` show their names and the 70 cards of `p251` to `p320`, whose files are `over-read-limit`, read `Name: Unknown.`
- **AND** one domain, `libs/`, holds 319 cards on 7 pages, `atlas/1-1.html` to `atlas/1-7.html`, the first six holding 50 cards and the seventh 19, every card of `p002` to `p320` on exactly one of them, and the index lists `libs/p001/` under `Read in depth` and on no domain page
- **AND** every card, and each of its path, name, rule and dependents elements, carries `data-provenance="derived"`, no atlas page holds a figure or a script, the index follows `reference/coverage.html` in the reading order and on `contents.html`, and that page's atlas line reads `Atlas: published, by the manifest condition of rule atlas-trigger version 1.`

#### Scenario: The atlas tier alone triggers atlas pages

- **WHEN** a public repository's first-party total is 45000000 bytes over 10 top-level units, every size known, and its tree holds 4 manifest units, none of whose files the discovery lists as inspected
- **THEN** the tier condition holds, the unit and manifest conditions are false, the index's trigger line names the tier condition alone, and the 4 units take 4 cards

#### Scenario: A small tree takes no atlas

- **WHEN** a public repository's tier is `whole`, every size known, with 5 top-level units and 3 manifest units
- **THEN** the member is `{"format": "polaris-dossier-atlas/1", "state": "not-triggered", "rules", "trigger"}` with every condition `false`, the size and coverage page reads `Atlas: not published, since every condition of rule atlas-trigger version 1 is false.`, and no atlas page, navigation item, `contents.html` item or `pages` entry is published

#### Scenario: A private repository's atlas rests on its counts and shows no size

- **WHEN** the tree of the three-hundred-and-twenty-package scenario is rendered for a repository whose visibility is private
- **THEN** the tier condition is `undecided`, the manifest condition holds, and the same 319 cards on the same 7 pages are published, and no blob's size is read for the trigger or the cards, nor held by any atlas page or field of the member
- **AND** where instead a private repository holds 20 top-level units and 12 manifest units, the member is `unknown` with the tier condition `undecided` and the other two `false`, its `why` naming the tier condition, no atlas page is published, and the size and coverage page's atlas line reads `Atlas: Unknown, so not published: ` and that `why`, marked `data-epistemic="unknown"`

#### Scenario: A name a secret detector matches as a path is withheld

- **WHEN** in the three-hundred-and-twenty-package scenario the `package.json` of `libs/p002/` declares a name that no secret detector of the run's screen matches read as text, so that the value checks keep it, and that one of them matches read as a path
- **THEN** the card of `libs/p002/` shows its path and rule and reads `Name: withheld.`, marked `unknown`, its `name` null and its `nameState` `withheld`, `counts.namesWithheld` is 1, and no atlas page, card, list or member field holds that name

#### Scenario: A secret-matching top-level directory is never a domain

- **WHEN** a tree that triggers the atlas also holds a top-level directory whose path a secret detector of the run's screen matches, holding 3 `package.json` files
- **THEN** those 3 units are counted in `counts.leftOut` and `counts.units`, take no card and are in no list, and no domain row, page heading, page title, `domains` entry or other field of the member, page or `machine.json` holds that directory's name

#### Scenario: Units a secret detector hides still count toward the trigger

- **WHEN** a public repository's tier is `whole`, every size known, with 5 top-level units, and its tree holds 295 `package.json` files whose paths no secret detector matches and 10 whose paths one does
- **THEN** the tree holds 305 manifest units, the manifest condition holds and the atlas is published, its `counts.leftOut` being 10 and its `counts.cards` 295 less those read in depth, so a unit hidden from the cards is never hidden from the count

#### Scenario: Dependents are a floor, or Unknown, never zero

- **WHEN** in the three-hundred-and-twenty-package scenario the `importFacts` member of the rendered revision's record holds two `edges`, to the `package.json` of `libs/p004/`, one from the `package.json` of `libs/p002/` with 3 statements and one from that of `libs/p003/` with 1, and the tree also holds `tools/cli/Cargo.toml`, the derived structure listing `tools/`
- **THEN** the card of `libs/p004/` reads `Dependents: at least 2.`, the card of `libs/p005/` reads `Dependents: at least 0.`, both marked `inferred`, and the card of `tools/cli/`, in the domain `tools/`, reads `Dependents: Unknown.`, marked `unknown`, its `dependents` null
- **AND** where instead the record holds no `importFacts` member, every card reads `Dependents: Unknown.` and no `dependents` field holds 0

#### Scenario: With no discovery account every unit is carded and the split is Unknown

- **WHEN** the tree of the three-hundred-and-twenty-package scenario is rendered from a draft that holds no readable discovery account
- **THEN** `split` is `unknown`, `counts.readInDepth` is null, never 0, `counts.cards` is 320 and `libs/p001/` takes a card
- **AND** the index and each of the 7 domain pages hold the sentence `Read in depth: Unknown, since the draft holds no readable discovery account, so every unit is carded.` marked `data-epistemic="unknown"`, and the index holds no `Read in depth` list

#### Scenario: Domains follow the derived structure's listing

- **WHEN** a tree that triggers the atlas holds a `package.json` at the root, units under `apps/`, which the derived structure lists, and a unit under a top-level directory the derived structure counts in `unitsNotListed`
- **THEN** the domains are `Repository root`, `apps/` and `Top-level directories not listed`, in that order, the last holding that unit's card, and no domain is named by a directory the derived structure does not list

#### Scenario: Past two thousand cards the rest are counted, and their domain is kept

- **WHEN** a public repository's tree holds 2100 `package.json` files under `libs/` and 5 under `tools/`, both listed by the derived structure, none read in depth and none left out
- **THEN** `cards` lists 2000 rows, all of `libs/`, on 40 pages, `cardsNotListed` is 105, `counts.cards` is 2105, and the coverage line reads `Carded: 2105, 105 of them counted and not listed;` followed by the names counts
- **AND** `domains` holds the row of `libs/` with `cards` 2100 and `cardsNotListed` 100, and the row of `tools/` with `cards` 5, `cardsNotListed` 5 and no page, which the index's `Domains` table shows with `None` in its pages cell

#### Scenario: No provider-mode byte changes for the atlas

- **WHEN** a provider-mode render runs
- **THEN** the provider golden's bytes are unchanged and no atlas page, navigation item, atlas line or `atlas` member is published
'''
text = '\n'.join(lines).rstrip('\n') + '\n' + SCENARIOS
out.write_text(text, encoding='utf-8')
print(out, text.count('\n#### Scenario:'))
