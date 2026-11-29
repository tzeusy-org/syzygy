#!/usr/bin/env python3
"""Build the MODIFIED REQ-polaris-generation-034 in which the regions of the hero figure link to the Poles that explain them and carry
their colour (syzygy-3efd.61).

Built from the cliffs 2.62 bytes (which carry walk coverage 2.58's text of 034 with the changelog timeline 2.61 and cliffs 2.62 added) by anchored edits; every edit asserts its anchor occurs exactly once.
Usage: hero_poles_build_spec.py <worktree> <out>.

1. Six paragraphs after the last paragraph of version 2.54's code excerpts (design.md D1 to D5): schema v19 and its `regions`; the
   findings; the render; brief v27; the earlier schemas; and the graph-kind reading (design.md D8).
2. Nine scenarios, last in the requirement (design.md D6).
"""
import pathlib
import sys

V = '2.59'
W = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
# The predecessor: its path, the start of its title line, its version and the name the preamble gives it.
PREDECESSOR = 'openspec/changes/dossier-cliffs/proposed/polaris-generation/spec.md'
PRED_TITLE = '# Dossier cliffs'
PRED_VERSION = '2.62'
PRED_NAME = 'cliffs'
src = (W / PREDECESSOR).read_text(encoding='utf-8')

lines = src.split('\n')
assert lines[0].startswith(PRED_TITLE), lines[0]
assert lines[2].startswith(f'Candidate version {PRED_VERSION}'), lines[2][:40]
lines[0] = '# Dossier hero Poles: the hero\'s regions link to the Poles that explain them and carry their colour'
lines[2] = (f"Candidate version {V}; binds nothing until its agent adoption row in AGENT-ADOPTIONS.md and its version tag. One "
            "MODIFIED requirement, REQ-polaris-generation-034, whose complete text below replaces the effective text that "
            f"{PRED_NAME} version {PRED_VERSION} gave it. Draft schema v19 lets the figure form of `hero` carry `regions`, "
            "each tying one node of the hero to the Pole whose pages explain it, named by its label. Check refuses a region "
            "that names no element the hero draws, a second region for one element, a Pole label no Pole carries and one two "
            "Poles carry. On the landing page each such node's box in the hero links, with no script and through the HTML "
            "layer of versions 2.40 and 2.50, to that Pole's page, carries the Pole's hue and shows its name, and the node's "
            "item in the figure's list links there too; the drawing keeps its bytes. Brief v27 issues schema v19. Every other "
            "sentence and scenario of the predecessor is carried unchanged; the exact changes are in SEMANTIC-DELTA.md. "
            "Unmentioned effective requirements are unchanged.")

ANCHOR = 'A draft in schema v17 or earlier SHALL be checked and rendered exactly as version 2.53 checks and renders it'
at = [k for k, line in enumerate(lines) if line.startswith(ANCHOR)]
assert len(at) == 1, at

SCHEMA = (
    f'A draft in schema `polaris-dossier-local-draft-v19` (version {V}) is a schema-v18 draft in every respect but one: the '
    'figure form of `hero` MAY carry one member more, `regions`, so that the hero is also the map of the dossier: '
    '`{"figure": <a diagram\'s identity>, "regions": [<region>, ...]}`, `regions` a list of 1 to 50 regions, each '
    '`{"element": <identity>, "pole": <label>}`. A region\'s `element` names, by its identity, an element the hero draws as '
    'a node, as a walk step of version 2.40 names one by identity: a node of the diagram, which for a diagram that carries '
    'the `view` of version 2.24 is an element of the model that the view selects or a node of the view\'s expansion; never '
    'a base element of version 2.35, which has no identity and stays Syzygy\'s. A region\'s `pole` is the `label` of one '
    'Pole of the draft, written exactly as that Pole writes it, equal to it code unit for code unit with no normalization: the '
    'Pole whose pages explain that part of the project. No '
    'element is named by two regions, and an element no region names belongs to no Pole on the hero. A region is '
    'presentation, as a walk is: it carries no claim, label, citation or quotation of its own and adds no text of the '
    'draft to a page but a Pole label the Pole map already shows; that the Pole it names explains the element is the '
    'authoring session\'s report and the rendered-design review\'s judgement, never a check. A region enters no claim '
    'count, claim list, fidelity entry, reading ledger, `machine.json`, `dossier.json` or `derived-structure.json`, and '
    'the `hero` member of `machine.json` is unchanged by it. Every rule this requirement and REQ-polaris-generation-035 '
    'state for a schema-v18 draft holds for a schema-v19 draft, the walks, the walk advice and the walk coverage among '
    'them; wherever such a rule names schema v18, alone or in a list of schemas, it SHALL read it as naming schema v19 '
    'too, and the v19 schema document admits every member the v18 document does, where and as it does. The v19 schema '
    'document admits any value at `$.hero.regions`, so that the generic schema check reports nothing at or below that '
    'path and every failure of a region\'s form is a finding of the next paragraph; for a v19 draft the `hero` finding '
    'of version 2.20 at `$.hero` reads `regions` as a member the figure form may carry, and an omitted hero that carries '
    'it still draws that finding.')

FINDINGS = (
    'For a v19 draft whose `hero` is of the figure form and carries `regions`, Syzygy SHALL report these repair findings at '
    '`$.hero.regions` or below it, each of the kind and with the literal detail stated for it; in a path or detail `<k>` '
    'is a region\'s index in `regions`, counting from 0. A finding of kind `hero` at `$.hero.regions` where `regions` is '
    'not a list of 1 to 50 entries each an object carrying exactly the members `element` and `pole`, each a string, with '
    'the detail `` `hero.regions` is a list of 1 to 50 {"element", "pole"} ``; such a list is not well formed, and no '
    'other finding of this paragraph reads it. For a well-formed list, for each region in order, its `element` finding, '
    'if it has one, then its `pole` finding, if it has one, before the next region\'s. Its `element` finding, where the '
    'hero\'s `figure` names a diagram of the draft of one of the six graph kinds: a finding of kind '
    '`unresolved-reference` at `$.hero.regions[<k>].element` where `element` names no element that diagram draws as a '
    'node, as the paragraph above defines one, with the detail `` `hero.regions[<k>].element` names no element drawn in '
    '<identity> ``, `<identity>` being the diagram\'s identity written as version 2.56 writes a draft identity in a '
    'detail; or, where it names an element that an earlier region names, a finding of kind `hero` at '
    '`$.hero.regions[<k>].element` with the detail `` <element>: a second region for this element ``, `<element>` '
    'written as version 2.56 writes a draft identity in a detail. Where `figure` names no such diagram, the findings '
    'version 2.20 reports at `$.hero.figure` stand and no region takes an `element` finding. Its `pole` finding, whatever '
    '`figure` names: a finding of kind `unresolved-reference` at `$.hero.regions[<k>].pole` where no Pole of the draft '
    'has a `label` equal to `pole` code unit for code unit, a draft with no Poles among them, with the detail '
    '`` `hero.regions[<k>].pole` names no Pole of this draft ``; or a finding of kind `hero` at '
    '`$.hero.regions[<k>].pole` where two or more Poles have that `label`, with the detail `` `hero.regions[<k>].pole` '
    'names more than one Pole ``. No detail of this paragraph quotes a Pole label. These findings follow every finding '
    'version 2.62 reports for the draft but the identity-screening findings of version 2.57, which stay last, after '
    'them; the screening of version 2.57 reads a region\'s `element` as an identity member. A draft with such a finding '
    'does not proceed to review until a resubmitted revision passes. A hero whose diagram has a disposition other than '
    '`produced` raises no finding for that: its regions render nowhere, as the next paragraph states.')

RENDER = (
    f'From version {V}, where the hero of a v19 draft carries `regions` and its check reported no finding at or below '
    '`$.hero`, the landing page SHALL link each region\'s element to its Pole, with no script and with no byte of the '
    'drawing moved, in two places, `<href>` being the address the landing page\'s Pole map link for the region\'s Pole '
    'carries (the Pole\'s own page, `poles/<n>.html`, or, for a Pole holding only the why section, `index.html#section-<why>`, '
    'the why section on the landing page itself, as the map writes them), `<pole>` that Pole\'s label escaped as HTML text, and `<h>` its '
    'hue, the number from 1 to 6 that its place in the draft\'s list of Poles gives it on every page, a Pole after the '
    'sixth having none. First, where the hero renders as a drawing under the conditions version 2.40 states for a walk\'s '
    'figure (the figure produced, its place rendering the draft\'s content, the draft layer not withheld, the drawing '
    'passing the inertness check and its width not 1048 px), the drawing carries the layer version 2.50 states for a '
    'figure with zoom links and no walk: `<div class="walk-figure zoom-only">`, holding the drawing byte for byte and '
    'after it `<div class="walk-layer">` with one box for each node of the hero in the order the drawing draws its nodes, '
    'as version 2.40 states; a hero is homed on the overview and a walk\'s figure where the walk is, so a hero never has '
    'a walk, and a hero with zoom links and regions has that one wrapper and one layer, each box holding what both give '
    'it. The box of an element a region names carries, after its `class` and before its `style`, `data-hue="<h>"` where '
    'its Pole has a hue, and none where it has not, and holds, before any zoom link version 2.50 gives it, `<a '
    'class="hero-pole" href="<href>"><span class="visually-hidden"><label>, explained in </span><span '
    'class="hero-pole-name"><pole></span></a>`, `<label>` being the element\'s label as version 2.40 takes a node\'s '
    'label, a withheld element\'s being the Syzygy words its list item shows for it. A box no region names holds only '
    'what version 2.50 gives it. Second, in the hero\'s list of every component and relationship, wherever that list '
    'renders, the item of each element a region names gains, after everything it holds, a zoom link\'s `zoom-text` among '
    'them, one space and `<a class="pole-text" href="<href>">Explained in <pole></a>`. In the order of the page each '
    'box\'s Pole link precedes its zoom link, and every link of the layer comes before the hero\'s list, so a keyboard '
    'reader moving forward from the header reaches the Pole links in the drawing\'s node order; following one lands on '
    'the Pole\'s page, or on the why section. A page holding at least one `hero-pole` element SHALL carry the rules that '
    'position the layer, as version 2.50 states for a page holding a `zoom-link` element, and rules that draw a border '
    'of at least 2 px around the box of an element a region names, in the line colour of its Pole\'s hue where it has '
    'one and in the neutral line colour otherwise, show the Pole\'s name, the `hero-pole-name` text, visibly on the box, '
    'at its top left, the corner no zoom link of version 2.50 uses (a zoom link keeps the top right, so a box holding '
    'both shows both), on one line no wider than the box, cut with an ellipsis where it does not fit, the link\'s text '
    'and accessible name keeping the whole name, in text no smaller than 12 px on a background that keeps it legible '
    'over the drawing in both colour schemes, make each `hero-pole` link fill its box and show the pointer cursor over '
    'it, outline the box while '
    'its link is under the pointer or holds the focus, with an outline that does not rely on colour alone, and leave the '
    'drawing visible through every box; a page holding none SHALL carry none of these rules but those version 2.50 '
    'gives it. So the hue is never the only carrier of a region\'s Pole: the name is on the box, in the link\'s '
    'accessible name and in the list. As over a walked figure\'s boxes, a `hero-pole` link takes the pointer over its '
    'box, so the drawing\'s own emphasis of that node and its tooltip do not show there: inside the `zoom-only` wrapper '
    'these rules override, for the `hero-pole` link and its box\'s outline, the rules of version 2.50 that pass the '
    'pointer through the layer and its boxes to the drawing and suppress a box\'s outline; a box no region names passes '
    'the pointer to the drawing, as version 2.50 states. Where the hero does not render as such a drawing, its boxes '
    'render nowhere and its list, where it renders, still carries the `pole-text` links. A region moves the bytes of the '
    'landing page (the wrapper, the layer and its boxes, the list items and the style rules), that page\'s measures in '
    'the size report and the rendered-design packet that carries them, and nothing else: no `machine.json`, '
    '`dossier.json`, check record, `run-advice.json`, reading ledger, figure-fit entry or figure advice, no byte of a '
    'paragraph and no byte of a drawing. The provider mode is unaffected: the provider stages\' closed draft schema '
    'gains no `regions`, and the rendered bytes the provider golden pins do not change.')

BRIEF = (
    'Brief v27 SHALL issue schema v19; it is brief v26 changed only in its version line, its draft-schema line, which names '
    'schema v19 and that schema\'s digest, and one paragraph placed immediately after the excerpt paragraph brief v26 '
    'carries, which reads: "Where your Poles explain the parts the hero draws, add `regions` to the figure form of '
    '`hero`: `[{"element": <the id of a node the hero draws>, "pole": <the label of the Pole whose pages explain that '
    'part, written exactly as that Pole\'s label>}, ...]`, 1 to 50 regions, one to a node. The overview then links that '
    'node\'s box in the hero, and its entry in the figure\'s list, to the Pole\'s page, and marks the box with the Pole\'s '
    'name and colour. A region states nothing itself: leave out a node no Pole explains." Every statement above of what '
    'brief v26 carries, equals or differs by holds of brief v27 apart from those three differences. The success report '
    'and the brief record SHALL name brief v27.')

EARLIER = (
    'In a draft of any schema from v10 to v18 Syzygy SHALL report a finding of kind `field-version` at `$.hero.regions` '
    'for a `hero` object whose members are exactly `figure` and `regions`, with the detail `` `hero.regions` needs draft '
    'schema polaris-dossier-local-draft-v19 ``; it stands in place of the `hero` finding version 2.20 reports at `$.hero` '
    'for that member, and every other finding version 2.62 reports for that draft is kept. A `hero` object of any other '
    'shape keeps the `hero` finding of version 2.20 and draws no `field-version` finding. A draft in schema v18 or earlier '
    f'SHALL be checked and rendered exactly as version {PRED_VERSION} checks and renders it, the same findings and the '
    'same bytes of every page, of `machine.json` and of every record check writes, except for that `field-version` '
    'finding and the graph-kind reading of the next paragraph; wherever this requirement says that a draft of an earlier schema is checked or rendered exactly as an '
    'earlier version checks or renders it, that exception holds too. A v19 draft whose hero carries no `regions` SHALL '
    'be checked and rendered exactly as the same draft in schema v18, apart from any byte that names the draft\'s schema '
    'or digest. No migration yields a v19 draft.')

HEROKIND = (
    'Since version 2.59, in a draft of any schema from v10, the `hero` finding of version 2.20 at `$.hero.figure` with '
    'the detail `` <identity>: the hero is a figure of a graph kind `` SHALL be reported exactly where the diagram\'s '
    '`kind` is none of the six graph kinds, whatever members the diagram carries. Before schema v12 the graph kinds are '
    'exactly the kinds whose members are `nodes`; from v12 a graph diagram carries `view` instead, and until this version '
    'check read the members and so reported that finding for every v12 or later hero of a graph kind, a draft no '
    'resubmission could clear. This corrects the check and adds no form; a v12 to v18 draft whose hero is a graph view '
    'passes where version 2.62 refused it, and no other finding or byte of such a draft moves.')

lines[at[0] + 1:at[0] + 1] = ['', SCHEMA, '', FINDINGS, '', RENDER, '', BRIEF, '', EARLIER, '', HEROKIND]
text = '\n'.join(lines)

assert text.endswith('\n'), 'the predecessor ends with a newline'
text = text + ('\n#### Scenario: The hero\'s regions link to the Poles that explain them\n\n'
    '- **WHEN** a v19 draft passes check whose Poles are labelled `Storage` and `Network`, in that order, each with a page '
    'of its own, and whose hero is a produced `boundary` diagram drawing the nodes `log`, `replica` and `client`, with '
    '`regions` `[{"element": "log", "pole": "Storage"}, {"element": "replica", "pole": "Network"}]`\n'
    '- **THEN** on `index.html` the hero\'s drawing sits, byte for byte, in `<div class="walk-figure zoom-only">` before '
    'a `walk-layer` of three boxes; the box over `log` carries `data-hue="1"` and holds `<a class="hero-pole" '
    'href="poles/1.html">` whose text is `log, explained in Storage`, the box over `replica` carries `data-hue="2"` and '
    'links to `poles/2.html`, and the box over `client` is empty\n'
    '- **AND** the list items of `log` and `replica` end with ` <a class="pole-text" href="poles/1.html">Explained in '
    'Storage</a>` and ` <a class="pole-text" href="poles/2.html">Explained in Network</a>`; in a browser, moving the '
    'focus forward from the page\'s header reaches the `log` and `replica` links, in the order the drawing draws those '
    'two nodes, before the hero\'s list, and following either loads that Pole\'s page; `machine.json` and every check '
    'record are those of the same draft with no `regions`, and the page carries no script\n'
    '\n#### Scenario: A Pole of the why section alone, and a Pole after the sixth\n\n'
    '- **WHEN** a v19 draft passes check in a run whose Pole limit admits seven Poles, its first Pole, `Purpose`, holding '
    'only the why section `why`, and its seventh Pole labelled `Edges`, and its hero\'s `regions` are '
    '`[{"element": "log", "pole": "Purpose"}, {"element": "client", "pole": "Edges"}]`\n'
    '- **THEN** the box over `log` carries `data-hue="1"` and holds `<a class="hero-pole" href="index.html#section-why">`, and the '
    'list item of `log` ends with ` <a class="pole-text" href="index.html#section-why">Explained in Purpose</a>`\n'
    '- **AND** the box over `client` carries no `data-hue`, has a border in the neutral line colour and holds `<a '
    'class="hero-pole" href="poles/7.html">` whose text is `client, explained in Edges`\n'
    '\n#### Scenario: A hero box with both a Pole link and a zoom link\n\n'
    '- **WHEN** a v19 draft passes check whose hero region names `log` for the Pole `Storage` and whose hero also gives '
    '`log` a zoom link of version 2.50\n'
    '- **THEN** the hero has one `zoom-only` wrapper and one `walk-layer`, and the box over `log` holds its `hero-pole` '
    'link and then its `zoom-link`, in that order\n'
    '- **AND** in a browser at a width of 1280 px the `hero-pole-name` text sits at the box\'s top left and the zoom '
    'link at its top right, neither covering the other, and a Pole name wider than the box shows on one line cut with '
    'an ellipsis while the link\'s accessible name keeps the whole name\n'
    '\n#### Scenario: A hero shown only as its list keeps the Pole links\n\n'
    '- **WHEN** a v19 draft passes check whose hero carries `regions` and whose drawing is not rendered as a drawing, '
    'its diagram not `produced` or the drawing\'s width 1048 px\n'
    '- **THEN** the landing page holds no `hero-pole` element, no `walk-layer` for the hero and none of the rules that '
    'draw a `hero-pole` box\n'
    '- **AND** wherever the hero\'s list renders, the item of each element a region names still ends with its '
    '`pole-text` link\n'
    '\n#### Scenario: A region naming a missing or shared Pole is refused\n\n'
    '- **WHEN** a v19 draft\'s hero carries `regions` `[{"element": "log", "pole": "Compute"}]` and no Pole of the draft '
    'is labelled `Compute`, or the draft has no Poles\n'
    '- **THEN** check reports one finding of kind `unresolved-reference` at `$.hero.regions[0].pole` with the detail '
    '`` `hero.regions[0].pole` names no Pole of this draft ``, and the draft does not proceed to review\n'
    '- **AND** where the draft\'s two Poles are both labelled `Storage` and its hero carries `regions` '
    '`[{"element": "log", "pole": "Storage"}]`, check reports one finding of kind `hero` at `$.hero.regions[0].pole` '
    'with the detail `` `hero.regions[0].pole` names more than one Pole ``\n'
    '\n#### Scenario: A region names an element the hero draws, once\n\n'
    '- **WHEN** a v19 draft\'s hero, the diagram `system`, carries `regions` `[{"element": "ghost", "pole": "Compute"}, '
    '{"element": "log", "pole": "Storage"}, {"element": "log", "pole": "Storage"}]`, `system` draws no node `ghost`, '
    'one Pole is labelled `Storage` and none `Compute`\n'
    '- **THEN** check reports, in this order after every other finding of version 2.62 but those of version 2.57\'s '
    'identity screening, a finding of kind `unresolved-reference` at `$.hero.regions[0].element` with the detail '
    '`` `hero.regions[0].element` names no element drawn in system ``, one of kind `unresolved-reference` at '
    '`$.hero.regions[0].pole` with the detail `` `hero.regions[0].pole` names no Pole of this draft ``, and one of kind '
    '`hero` at `$.hero.regions[2].element` with the detail `log: a second region for this element`\n'
    '- **AND** `regions` that is an empty list, a list of 51, or holds an entry with a further member draws one finding of '
    'kind `hero` at `$.hero.regions` with the detail `` `hero.regions` is a list of 1 to 50 {"element", "pole"} `` and '
    'no `schema` finding at or below that path\n'
    '\n#### Scenario: Brief v27 asks for hero regions\n\n'
    '- **WHEN** a run is briefed under this version\n'
    '- **THEN** the brief is `polaris-dossier-brief-v27`, issuing schema `polaris-dossier-local-draft-v19`, and equals '
    'brief v26 for the same run except its version line, its draft-schema line and the regions paragraph placed '
    'immediately after the excerpt paragraph\n'
    '- **AND** the success report and the brief record name brief v27\n'
    '\n#### Scenario: Hero regions in an earlier schema\n\n'
    '- **WHEN** a v18 draft\'s `hero` is an object whose members are exactly `figure` and `regions`\n'
    '- **THEN** check reports a finding of kind `field-version` at `$.hero.regions` with the detail `` `hero.regions` '
    'needs draft schema polaris-dossier-local-draft-v19 `` and no `hero` finding at `$.hero`\n'
    '- **AND** a v18 `hero` that carries `regions` beside `omitted` or a further member keeps the `hero` finding of '
    'version 2.20 at `$.hero` and draws no `field-version` finding, and a v19 draft whose hero carries no `regions` '
    'renders every page as the same draft in schema v18 renders it, apart from any byte that names the draft\'s schema '
    'or digest\n'
    '\n#### Scenario: A hero of a graph kind in a later schema passes\n\n'
    '- **WHEN** a v18 draft\'s hero is a produced `boundary` diagram homed on the overview that carries `view` and no '
    '`nodes`\n'
    '- **THEN** check reports no `hero` finding at `$.hero.figure`\n'
    '- **AND** a v18 hero whose diagram is of the kind `sequence` still draws the finding `` <identity>: the hero is a '
    'figure of a graph kind `` at `$.hero.figure`\n')

assert '2.NN' not in text
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(text, encoding='utf-8')
print('ok', len(src.split('\n')), len(text.split('\n')), len(text.encode()) - len(src.encode()))
