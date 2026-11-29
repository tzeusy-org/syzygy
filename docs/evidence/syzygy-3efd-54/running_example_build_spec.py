#!/usr/bin/env python3
"""Build the MODIFIED REQ-polaris-generation-034 in which a draft names one running example, whose cited steps a slim ribbon
links into a tour across the pages, and an analogy element that is framed as non-normative and cites where it stops
holding (syzygy-3efd.54).

Built from the salience ranking 2.80 bytes by anchored edits; every edit asserts its anchor occurs exactly once.
Usage: running_example_build_spec.py <worktree> <out>.

1. Eight paragraphs after the last paragraph of version 2.65's reading depth, its earlier-schemas paragraph, carried by 2.80 (design.md
   D2 to D8): schema v22; the analogy's two blocks; the analogy findings; the example findings; the ribbon; the
   analogy's render; brief v30; and the earlier schemas.
2. Ten scenarios, last in the requirement (design.md D9).
"""
import pathlib
import sys

V = '2.66'
W = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
# The predecessor: its path, the start of its title line, its version and the name the preamble gives it.
PREDECESSOR = 'openspec/changes/dossier-salience/proposed/polaris-generation/spec.md'
PRED_TITLE = '# Dossier salience ranking'
PRED_VERSION = '2.80'
PRED_NAME = 'salience ranking'
src = (W / PREDECESSOR).read_text(encoding='utf-8')

lines = src.split('\n')
assert lines[0].startswith(PRED_TITLE), lines[0]
assert lines[2].startswith(f'Candidate version {PRED_VERSION}'), lines[2][:40]
lines[0] = '# Dossier running example: one example told in cited steps across the pages, and analogies that say where they stop holding'
lines[2] = (f"Candidate version {V}; binds nothing until its agent adoption row in AGENT-ADOPTIONS.md and its version tag. One "
            "MODIFIED requirement, REQ-polaris-generation-034, whose complete text below replaces the effective text that "
            f"{PRED_NAME} version {PRED_VERSION} gave it. Draft schema v22 lets a draft name one running example, a title "
            "and 2 to 12 steps, each a cited Inferred paragraph of a section; check refuses a step that is no such "
            "paragraph, steps that go back through the pages, and a page holding a section with no step that the draft "
            "does not declare passed by. Syzygy links the steps in a slim ribbon on each page that holds one or is passed by, with no script and no fragment target inside a "
            "collapsible section. A new presentation element, the analogy, pairs a comparison marked non-normative with "
            "a cited Inferred claim saying where the comparison stops holding; check refuses an analogy whose limit cites "
            "nothing, and no part of one renders as Observed. Brief v30 issues schema v22. Every other sentence and "
            "scenario of the predecessor is carried unchanged; the exact changes are in SEMANTIC-DELTA.md. Unmentioned "
            "effective requirements are unchanged.")

ANCHOR = 'A draft in schema v20 or earlier SHALL be checked and rendered exactly as version 2.64 checks and renders it'
at = [k for k, line in enumerate(lines) if line.startswith(ANCHOR)]
assert len(at) == 1, at

SCHEMA = (
    f'A draft in schema `polaris-dossier-local-draft-v22` (version {V}) is a schema-v21 draft in every respect but two: it '
    'MAY carry a top-level member `example`, its running example, and a section\'s or deep dive\'s `paragraphs`, a '
    'subsection\'s `paragraphs` and a collapsible section\'s `elements` MAY each also hold an analogy, a presentation '
    'element of kind `analogy`. `example` is `{"title", "steps", "passesBy"}`, `passesBy` optional: `title` a short '
    'label naming the case the example follows, under every rule for an element\'s short label; `steps` a list of 2 to '
    '12 identities in reading order, each naming the claim block that tells one step of the example; and `passesBy` a '
    'list of 1 to 20 entries `{"sectionId", "reason"}`, each naming a section whose page the example does not pass '
    'through and saying why in 1 to 200 characters of the draft\'s own words, at least one of them not white space. '
    'A `reason` is the authoring session\'s report, as `worthKnowingNone` is: Syzygy renders that the page is passed '
    'by and never renders the reason, on a page or in `machine.json`, and the fidelity reviewer reads it. The first step states the example\'s premise, the '
    'case it follows; whether its citations name a test or an example file of the project is not checked by this '
    'version. An analogy is `{"kind": "analogy", "id", "likeness", "limit"}`: `id` an identity, unique among every '
    'identity of the draft as any `id` is; `likeness` one claim block in a paragraph form, the comparison with something '
    'a reader already knows; and `limit` one claim block in a paragraph form, saying where the comparison stops holding '
    'for this project. The v22 schema document types `example`, its `title` as a short label and each of its steps as a '
    'handle, `passesBy` with each `sectionId` as a handle and each `reason` as stated, and admits in `likeness` and in '
    '`limit` every paragraph form with any of its labels, so that the label rules below are the `analogy` finding\'s '
    'alone; a missing or extra member of `example`, of a `passesBy` entry or of an analogy is a `schema` finding, a '
    'missing one reported at that member\'s own path with the detail `is required` as every missing member is, such as '
    '`$.sections[1].paragraphs[4].limit` for an analogy with no `limit`. Since `steps` is now a member that a draft schema types as a list of handles, the identity screen of '
    'version 2.57 screens every string in a `steps` list of any draft; in every earlier schema such a string already '
    'draws a `schema` finding, so no draft that passed check before fails by it. Every rule this requirement and '
    'REQ-polaris-generation-035 state for a schema-v21 draft holds for a schema-v22 draft, reading depth among them; '
    'wherever such a rule names schema v21, alone or in a list of schemas, it SHALL read it as naming schema v22 too.')

ANALOGY = (
    'An analogy\'s `likeness` and `limit` are claim blocks for every rule of this requirement and of '
    'REQ-polaris-generation-035, as the blocks inside a callout are: each carries its own identity, label, citations and '
    'quotations; Syzygy checks it and reports its findings as for any claim block; the fidelity verdict carries an entry '
    'for it; the reading ledger counts its words as it counts the claims of every presentation element; and it renders '
    'with its label\'s marking. The likeness is framing, never a claim about the subject: it SHALL be marked '
    'non-normative, so it carries no citation and no anchor, enters no count of claims, and is marked neither Inferred '
    'nor Observed. The limit is the claim the analogy owes its reader: it SHALL be labelled Inferred, rest on sources '
    '(`basis: source`) and cite at least one, the file and lines that show where the comparison fails for this project. '
    'Both halves are checked: the `analogy` finding below checks each label mechanically, and the counted fidelity '
    'review checks what each says, since its packet already tells the reviewer to answer `anchor-does-not-support` for '
    'a non-normative block whose label does not fit, so a likeness that states a fact about the code is refused there. '
    'For a v22 draft the fidelity packet\'s support criterion SHALL carry, immediately after its sentence on table '
    'cells, the sentence "Judge an analogy\'s limit as it reads with its likeness: it is supported only where its '
    'spans show where that comparison stops holding for this project, and a limit that is true of the code but says '
    'nothing of where the comparison fails is anchor-does-not-support; judge the likeness as any non-normative block, '
    'so a likeness that states a fact about the code is anchor-does-not-support." and, where the draft carries '
    '`example.passesBy`, then the sentence "The draft\'s `example.passesBy` is the authoring session\'s record of the '
    'pages its running example does not pass through: each `reason` is the author\'s unverified statement; where the '
    'packet shows the example does pass through such a page, give an advisory finding whose subject is argument and '
    'whose target is that entry\'s section."; the support criterion\'s list of the claims a presentation element '
    'carries SHALL also name an analogy\'s likeness and limit. A v21 or earlier draft\'s packet is unchanged. So the '
    'fidelity review judges the limit as read with its likeness. An agent never labels its own claim Observed, so no part of an analogy renders as '
    'Observed.')

ANALOGY_FINDINGS = (
    'For a v22 draft Syzygy SHALL report, for each analogy whose path takes no `schema` finding at or below it, these '
    'repair findings of kind `analogy`, `<e>` being the analogy\'s path (`$.sections[<i>].paragraphs[<j>]`, '
    '`$.sections[<i>].subsections[<s>].paragraphs[<j>]`, `$.deepDives[<i>].paragraphs[<j>]`, or that of an `elements` '
    'entry of a collapsible section at one of those paths) and `<id>` its identity, named as version 2.56 lets a detail '
    'name it: one at `<e>.likeness` where the likeness is not marked non-normative, with the detail `` <id>: an '
    'analogy\'s likeness is non-normative framing ``; then one at `<e>.limit` where the limit is not labelled Inferred, '
    'resting on sources and citing at least one source, with the detail `` <id>: an analogy\'s limit is an Inferred '
    'claim that cites where the comparison stops holding ``. A limit labelled Unknown, an Inferred limit marked as a '
    'judgement that cites nothing, a limit resting on execution and a non-normative limit each take that finding, so an '
    'analogy that does not cite where it stops holding does not pass check. The analogies are taken in draft order: the '
    'sections\' before the deep dives\', each place\'s own `paragraphs` in order, a section\'s subsections after its own '
    'paragraphs, and an analogy inside a collapsible section in its place among that section\'s `elements`.')

EXAMPLE_FINDINGS = (
    'For a v22 draft that carries `example` and whose path takes no `schema` finding at or below `$.example`, Syzygy '
    'SHALL report these repair findings, each of kind `example` unless another kind is named, `<k>` being a step\'s '
    'index in `steps`, counting from 0, and `<block>` the identity it names. A step\'s paragraph is a claim block that a '
    'section\'s own `paragraphs` list holds, or that the `paragraphs` list of one of its subsections holds, directly: '
    'never a block inside a presentation element, a subsection\'s `answer`, the introduction, a block of a deep dive, a '
    'route step or a hero\'s omission. A step\'s page is the page of the reading ledger that holds its section, '
    '`index.html` or `poles/<n>.html`, computed from the draft alone as the ledger computes it. For each step in order: '
    'a finding of kind `unresolved-reference` at `$.example.steps[<k>]` where it names no step\'s paragraph, with the '
    'detail `` `example.steps[<k>]` names no paragraph of a section ``; otherwise, at the same path and in this order, '
    'one where an earlier step names the same block, with the detail `` <block>: a second step for this paragraph ``; '
    'one where the block is not labelled Inferred, resting on sources and citing at least one source, with the detail '
    '`` <block>: a step of the running example is an Inferred claim that cites its sources ``; and one where the '
    'block\'s section is on no page of the reading ledger, its disposition not `produced` or the section unplaced, with '
    'the detail `` <block>: a step\'s paragraph is drawn on a page ``. Then, taking in order the steps that drew none '
    'of those findings, a finding at `$.example.steps[<k>]` for each such step whose page comes before the page of the '
    'such step before it in the pages\' reading order (`index.html`, then `poles/1.html`, `poles/2.html` and so on), '
    'with the detail `` `example.steps[<k>]`: the steps follow the pages\' reading order ``. Then, for each `passesBy` '
    'entry in order, `<p>` its index and `<section>` the identity it names: a finding of kind `unresolved-reference` '
    'at `$.example.passesBy[<p>].sectionId` where it names no section of the draft, with the detail `` '
    '`example.passesBy[<p>].sectionId` names no section ``; otherwise, at the same path and in this order, one where '
    'the section is on no page of the reading ledger, with the detail `` <section>: a section passed by is on a page '
    '``; one where its page holds a step\'s paragraph, with the detail `` <section>: a page the example passes by '
    'holds none of its steps ``; and one where an earlier entry names a section on the same page, with the detail `` '
    '<section>: one entry for each page passed by ``. Last, where no step and no entry drew a finding of this '
    'paragraph, one finding at `$.example.steps` for each page of the reading ledger that holds a produced section, '
    'no step\'s paragraph and no section an entry names, in the pages\' reading order, with the detail `` <page>: '
    'every page that holds a section carries a step of the running example or is declared passed by ``, `<page>` '
    'being that page\'s path. So a running example that passes check is told forward, page by page, and every page '
    'that holds a section either carries at least one of its steps or is declared passed by, with the author\'s '
    'reason; several steps may stand on one page, and no author need write a paragraph to tie the example to a part '
    'it does not reach. The example is presentation: it carries no claim, label, '
    'citation or quotation of its own beyond its title and states nothing about the subject beyond the claims its '
    'steps name, its order is presentation as a walk\'s is, within the same review residual, and that its steps tell '
    'one example is the authoring session\'s report and the fidelity and rendered-design reviews\' judgement, never a '
    'check. It enters no claim count, claim list, fidelity entry, reading ledger, `machine.json`, `dossier.json` or '
    '`derived-structure.json`. The findings of this paragraph follow the `analogy` findings, and both follow every '
    'finding version 2.65 reports for the draft but the identity-screening findings of version 2.57, which follow '
    'them. A draft with such a finding does not proceed to review until a resubmitted revision passes.')

RIBBON = (
    'Where a v22 draft that carries `example` passes check and its draft layer is in force, Syzygy SHALL render the '
    'example\'s ribbon on each page that draws at least one step\'s paragraph or that holds a section a `passesBy` '
    'entry names, and on no other page, immediately after the page\'s reading legend and before the rest of its main '
    'content, so before the page\'s header and its heading: `<nav class="example-ribbon" aria-label="Running '
    'example"><p><span class="example-ribbon-label">Running example:</span> <title></p><ol><items></ol><pass></nav>`, '
    '`<pass>` being, on a page passed by, `<p class="example-passes-by">The running example does not pass through this '
    'page, by the authoring session\'s report.</p>`, and nothing on any other page, `<title>` being the example\'s title escaped as HTML text, or `Withheld item` where a secret detector '
    'matches it, as any short label is withheld, and `<items>` one item per step in step order, `<n>` being the step\'s '
    'index plus 1: for a step whose paragraph this page draws, `<li class="example-here"><a href="#block-<block>">Step '
    '<n><span class="visually-hidden"> (on this page)</span></a></li>`, and for any other, `<li><a href="<href>">Step '
    '<n></a></li>`, `<href>` being the step\'s page written relative to this page and followed by `#block-<block>`, '
    'such as `poles/1.html#block-e2` from `index.html` and `../index.html#block-e1` from a Pole\'s page. `#block-<block>` '
    'is the fragment of the `id="block-<identity>"` that version 2.15 gives the step\'s paragraph; the ribbon adds no '
    'byte to a paragraph and no `id` to any element. Every fragment target the ribbon links lies outside every '
    'collapsible section, since a step\'s paragraph lies directly in a section\'s or subsection\'s `paragraphs` and so '
    'carries its `id`, or, for a block version 2.26 renders in the page\'s worth-knowing callout, in that callout, '
    'which lies in none and where the link then lands; and the ribbon itself lies in none. A step whose paragraph renders as a withheld item, or renders '
    'Unknown, keeps its item, and its link lands on that block as it renders, Syzygy\'s words in place of withheld '
    'text, as every other link to that block does. Where the render draws a step\'s paragraph on no page, or on a page '
    'other than the step\'s page, the ribbon renders nowhere and no byte of any page moves for it; where the draft '
    'layer is not in force it renders nowhere. That is a stated residual: where one step\'s section is not drawn, a '
    'stopped run\'s deferred section say, every page loses its ribbon and no sentence says why; the example is '
    'presentation, so no claim is lost with it. The pages\' stylesheet SHALL set the ribbon in the 13 px figure text as '
    'one slim line of links that wraps within the column at every width, so that it never scrolls sideways, draw its '
    'links with no underline, and mark the items of the steps on the page by weight and an underline, never by colour '
    'alone, so the underline marks those items alone; a page holding a ribbon '
    'SHALL carry those rules, and a page holding none SHALL NOT. Under reading depth a step\'s paragraph renders at its '
    'place\'s depth, so a chosen depth can hide it; following its ribbon link shows everything, as following any link '
    'does, and so shows it. The ribbon adds no script, no change to the content security policy, no read, no source, '
    'no label and no claim, and no text of the draft but the example\'s title.')

ANALOGY_RENDER = (
    'Wherever its place renders the draft\'s content, Syzygy SHALL render an analogy as `<aside class="analogy" '
    'id="element-<id>" data-element="analogy" aria-label="Analogy"><p class="analogy-frame">Analogy: a comparison to '
    'help explain, not a description of this project.</p><likeness><p class="analogy-limit-head">Where the comparison '
    'stops holding</p><limit></aside>`, `<likeness>` and `<limit>` being its two blocks, each a `<p>` through the '
    'rendering every block takes, with its label\'s marking: the likeness as a non-normative block, with its framing '
    'mark, and the limit as an Inferred claim with its numbered sources. The frame and the heading are Syzygy\'s words '
    'and state nothing about the subject. Inside a collapsible section an analogy renders in its place in the '
    'collapsed part, its blocks carrying no `id`, as every block there does. Under reading depth an analogy among a '
    'section\'s or a subsection\'s `paragraphs` is one wrapped block at its place\'s depth, promoted to depth 1, by '
    'version 2.65\'s rule unchanged, where anything it renders is Unknown, its limit or a withheld likeness among '
    'them. A page holding at least one analogy SHALL carry the rules that set it apart from the '
    'prose around it by a border, its frame and heading in the 13 px figure text, never by colour alone, and a page '
    'holding none SHALL NOT.')

BRIEF = (
    'Brief v30 SHALL issue schema v22; it is brief v29 changed only in its version line, its draft-schema line, which names '
    'schema v22 and that schema\'s digest, and one paragraph placed immediately after the reading depth paragraph brief '
    'v29 carries, which reads: "Follow one running example through the dossier. In `example` give it a `title`, the '
    'case it follows, and 2 to 12 `steps`, each the `id` of one cited Inferred paragraph of a section or a subsection '
    'that tells the example at that point. Start from a real test or example of the project, keep the steps in the '
    'order of the pages, and give every page that holds a section at least one step, or, where the example does not '
    'honestly pass through a page, name one of its sections in `passesBy` with a short reason; never write a '
    'paragraph only to give a page a step. Syzygy links the steps in a ribbon at the top of each page that holds one. To explain a part by comparing it with something familiar, use an '
    '`analogy` element: `likeness`, the comparison, marked `non-normative`, and `limit`, an Inferred paragraph that '
    'cites the code showing where the comparison stops holding. An analogy helps a reader; it never says what the code '
    'does." Every statement above of what brief v29 carries, equals or differs by holds of brief v30 apart from those '
    'three differences. The success report and the brief record SHALL name brief v30.')

EARLIER = (
    f'A draft in schema v21 or earlier SHALL be checked and rendered exactly as version {PRED_VERSION} checks and renders '
    'it, the same findings and the same bytes of every page, of `machine.json` and of every record check writes, '
    'except the identity-screening findings and scrubbing of version 2.57 at a string in a `steps` list, which this '
    'version extends to every draft, so a draft that already fails may gain one; such a '
    'draft that carries `example` or an analogy takes a `schema` finding, as a member or element its schema document '
    'does not admit does. A v22 draft that carries no `example` and no analogy SHALL be checked exactly as the same '
    'draft in schema v21, the same findings in the same order, and rendered, and its fidelity packet written, exactly '
    'as it apart from any byte that names the draft\'s schema or digest and the packet\'s analogy sentence. The provider mode renders no example and no analogy. No migration yields a '
    'v22 draft.')

lines[at[0] + 1:at[0] + 1] = ['', SCHEMA, '', ANALOGY, '', ANALOGY_FINDINGS, '', EXAMPLE_FINDINGS, '', RIBBON, '',
                              ANALOGY_RENDER, '', BRIEF, '', EARLIER]
text = '\n'.join(lines)

RIBBON_INDEX = ('<nav class="example-ribbon" aria-label="Running example"><p><span class="example-ribbon-label">Running '
                'example:</span> Saving one note</p><ol><li class="example-here"><a href="#block-e1">Step 1<span '
                'class="visually-hidden"> (on this page)</span></a></li><li><a href="poles/1.html#block-e2">Step 2</a></li>'
                '<li><a href="poles/1.html#block-e3">Step 3</a></li></ol></nav>')
RIBBON_POLE = ('<nav class="example-ribbon" aria-label="Running example"><p><span class="example-ribbon-label">Running '
               'example:</span> Saving one note</p><ol><li><a href="../index.html#block-e1">Step 1</a></li><li '
               'class="example-here"><a href="#block-e2">Step 2<span class="visually-hidden"> (on this page)</span></a>'
               '</li><li class="example-here"><a href="#block-e3">Step 3<span class="visually-hidden"> (on this '
               'page)</span></a></li></ol></nav>')

assert text.endswith('\n'), 'the predecessor ends with a newline'
text = text + ('\n#### Scenario: The running example\'s ribbon links its steps across pages\n\n'
    '- **WHEN** a v22 draft passes check with a counted fidelity review that judges every block supported, its draft '
    'layer in force, whose Poles are `Storage`, listing the section `store`, and then `Why`, listing only its why '
    'section `why`; whose `why` holds the paragraph `e1` and whose `store` holds the paragraph `e2` and two '
    'subsections, the first holding the one paragraph `e3` and the second none, each of `e1`, `e2` and `e3` Inferred, resting on sources and citing one file; and whose `example` is '
    '`{"title": "Saving one note", "steps": ["e1", "e2", "e3"]}`\n'
    f'- **THEN** `index.html` holds, immediately after its reading legend, `{RIBBON_INDEX}`, and `poles/1.html` holds, '
    f'immediately after its reading legend, `{RIBBON_POLE}`\n'
    '- **AND** `e1`, `e2` and `e3` render byte for byte as they render in the same draft without `example`, '
    '`machine.json` is that draft\'s, no `<details>` element of either page holds the ribbon or an element whose `id` '
    'the ribbon links, no other page holds `example-ribbon`, and no page holds a script\n'
    '\n#### Scenario: A step that is not a cited paragraph of a drawn section is refused\n\n'
    '- **WHEN** a v22 draft whose sections are `why`, `store` and `gone`, `gone`\'s disposition being `omitted`, carries '
    '`example` with the steps `["c1", "e1", "e1", "j1", "o1", "x9"]`, where `c1` is a block inside a callout among '
    '`why`\'s paragraphs, `e1` a paragraph of `why`, Inferred and citing one file, `j1` a paragraph of `store`, Inferred, '
    'marked as a judgement and citing nothing, `o1` a paragraph of `gone`, Inferred, resting on sources and citing one '
    'file, and `x9` the identity of no block\n'
    '- **THEN** check reports, after every finding of version 2.65 and in this order, a finding of kind '
    '`unresolved-reference` at `$.example.steps[0]` with the detail `` `example.steps[0]` names no paragraph of a '
    'section ``; findings of kind `example` at `$.example.steps[2]` with the detail `` e1: a second step for this '
    'paragraph ``, at `$.example.steps[3]` with the detail `` j1: a step of the running example is an Inferred claim '
    'that cites its sources `` and at `$.example.steps[4]` with the detail `` o1: a step\'s paragraph is drawn on a '
    'page ``; and a finding of kind `unresolved-reference` at `$.example.steps[5]` with the detail `` '
    '`example.steps[5]` names no paragraph of a section ``\n'
    '- **AND** check reports no finding at `$.example.steps`, and the draft does not proceed to review\n'
    '\n#### Scenario: The running example goes forward and reaches every page that holds a section\n\n'
    '- **WHEN** the draft of the first running-example scenario also lists, as a third Pole, `Search`, listing the '
    'produced section `find`, and its steps are `["e2", "e1"]`\n'
    '- **THEN** check reports one finding of kind `example` at `$.example.steps[1]` with the detail `` '
    '`example.steps[1]`: the steps follow the pages\' reading order `` and none at `$.example.steps`\n'
    '- **AND** with the steps `["e1", "e2"]` check reports exactly one finding of this version, of kind `example` at '
    '`$.example.steps`, with the detail `` poles/3.html: every page that holds a section carries a step of the running '
    'example or is declared passed by ``\n'
    '\n#### Scenario: A page the example does not pass through is declared passed by\n\n'
    '- **WHEN** the draft of the third running-example scenario, with the steps `["e1", "e2"]`, carries `passesBy` '
    '`[{"sectionId": "find", "reason": "Search builds its index offline and never sees a saved note"}]`\n'
    '- **THEN** check reports no finding of this version, and `poles/3.html` holds, immediately after its reading '
    'legend, the ribbon with the two items `<li><a href="../index.html#block-e1">Step 1</a></li>` and `<li><a '
    'href="1.html#block-e2">Step 2</a></li>`, no `example-here` item, and then `<p class="example-passes-by">The '
    'running example does not pass through this page, by the authoring session\'s report.</p>`, and no page and '
    'no `machine.json` holds the words `builds its index offline`\n'
    '- **AND** with `passesBy` `[{"sectionId": "store", "reason": "r"}, {"sectionId": "find", "reason": "r"}, '
    '{"sectionId": "find", "reason": "r"}, {"sectionId": "x9", "reason": "r"}]` check reports, in this order, findings '
    'of kind `example` at `$.example.passesBy[0].sectionId` with the detail `` store: a page the example passes by '
    'holds none of its steps `` and at `$.example.passesBy[2].sectionId` with the detail `` find: one entry for each '
    'page passed by ``, and a finding of kind `unresolved-reference` at `$.example.passesBy[3].sectionId` with the '
    'detail `` `example.passesBy[3].sectionId` names no section ``, and no finding at `$.example.steps`\n'
'\n#### Scenario: The ribbon keeps a withheld step and renders nowhere without the draft layer\n\n'
    '- **WHEN** the draft of the first running-example scenario is rendered where screening withholds every span `e2` '
    'cites, and then rendered with its draft layer Unknown\n'
    '- **THEN** in the first render `e2` renders as a withheld item that carries `id="block-e2"`, and both ribbons are '
    'the bytes the first running-example scenario states\n'
    '- **AND** in the second render no page holds `example-ribbon`\n'
    '\n#### Scenario: The ribbon reflows and its links land with no script\n\n'
    '- **WHEN** the dossier of the first running-example scenario is opened in a browser with scripts off at 1440 and '
    'at 390 CSS pixels wide, its `Step 3` link is activated on `index.html`, and then `poles/1.html#depth-1` is opened '
    'and its `Step 3` link is activated\n'
    '- **THEN** at each width neither page scrolls sideways (the document\'s scroll width is at most the viewport\'s, '
    'and the ribbon\'s at most its client width), and each `example-here` item\'s link has a computed font weight of at '
    'least 600 and a computed text decoration line of `underline`, while every other ribbon link\'s computed text '
    'decoration line is `none`\n'
    '- **AND** the first activation loads `poles/1.html` with `e3`\'s block the page\'s target, and after the second '
    'the wrapper of `e3`, of depth 3, has a computed `display` other than `none`\n'
    '\n#### Scenario: An analogy is framed as a comparison, with where it stops holding\n\n'
    '- **WHEN** the section `store` of the first running-example scenario also holds the analogy `a1`, whose likeness '
    '`l1` is marked non-normative and whose limit `m1` is Inferred, resting on sources and citing one file, and the '
    'counted fidelity review judges `m1` supported\n'
    '- **THEN** `poles/1.html` holds `<aside class="analogy" id="element-a1" data-element="analogy" '
    'aria-label="Analogy"><p class="analogy-frame">Analogy: a comparison to help explain, not a description of this '
    'project.</p>`, followed by `l1` as a `<p class="non-normative" data-non-normative="l1"` element with its framing '
    'mark, then `<p class="analogy-limit-head">Where the comparison stops holding</p>`, then `m1` as a `<p` element '
    'carrying `data-epistemic="inferred"` and its numbered source, then `</aside>`\n'
    '- **AND** no element inside the analogy carries `data-epistemic="observed"`, the fidelity verdict carries an '
    'entry for `m1`, and `m1` is counted among the page\'s claims while `l1` is not; and the fidelity packet\'s '
    'support criterion carries, immediately after its sentence on table cells, the sentence beginning `Judge an '
    'analogy\'s limit as it reads with its likeness:`, which the packet of the same draft in schema v21 without the '
    'analogy does not carry\n'
    '\n#### Scenario: An analogy that does not cite where it stops holding is refused\n\n'
    '- **WHEN** a v22 draft\'s section at `$.sections[1]` holds, at `paragraphs[1]` to `paragraphs[4]`, the analogies '
    '`a1`, whose limit is Unknown, `a2`, whose limit is Inferred, marked as a judgement and citing nothing, `a3`, whose '
    'likeness is Inferred and cites one file and whose limit is Inferred and cites one file, and `a4`, which has no '
    '`limit`\n'
    '- **THEN** check reports a `schema` finding at `$.sections[1].paragraphs[4].limit` with the detail `is required` '
    'and, after every other finding of '
    'version 2.65 and in this order, findings of kind `analogy` at `$.sections[1].paragraphs[1].limit` with the detail '
    '`` a1: an analogy\'s limit is an Inferred claim that cites where the comparison stops holding ``, at '
    '`$.sections[1].paragraphs[2].limit` with the same detail for `a2`, and at `$.sections[1].paragraphs[3].likeness` '
    'with the detail `` a3: an analogy\'s likeness is non-normative framing ``\n'
    '- **AND** the draft does not proceed to review, and the analogy `a1` in a v21 draft takes a `schema` finding and '
    'no finding of kind `analogy`\n'
    '\n#### Scenario: The running example and the analogy in an earlier schema\n\n'
    '- **WHEN** the draft of the first running-example scenario, without its `example`, is written in schema v21 and '
    'in schema v22\n'
    '- **THEN** check reports the same findings for both, and every page and `machine.json` of the v21 draft render as '
    f'version {PRED_VERSION} renders them, the v22 draft\'s being those bytes apart from any byte that names the '
    'draft\'s schema or digest, with no `example-ribbon` and no `analogy` element\n'
    '- **AND** the provider golden\'s bytes are unchanged\n'
    '\n#### Scenario: Brief v30 offers the running example and the analogy\n\n'
    f'- **WHEN** a local-agent run writes its brief from version {V}\n'
    '- **THEN** the brief is `polaris-dossier-brief-v30`, issuing schema `polaris-dossier-local-draft-v22`, and equals '
    'brief v29 for the same run except its version line, its draft-schema line and the one paragraph after the reading '
    'depth paragraph that names `example`, its steps and the `analogy` element\n'
    '- **AND** the success report and the brief record name brief v30\n')

assert '2.NN' not in text
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(text, encoding='utf-8')
print('ok', len(src.split('\n')), len(text.split('\n')), len(text.encode()) - len(src.encode()))
