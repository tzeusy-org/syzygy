#!/usr/bin/env python3
"""Build the MODIFIED REQ-polaris-generation-034 in which a diagram may be a state figure, states and the transitions
between them drawn by a layout of their own that gives every self-loop, back edge and skip its own lane, and in which
the kind names a draft writes resolve through one kind table whose two old names for a figure of states, `lifecycle`
and `state-machine`, stay aliases of the graph record (syzygy-3efd.63).

Built from the running example 2.66 bytes by anchored edits; every edit asserts its anchor occurs exactly once.
Usage: state_figure_build_spec.py <worktree> <out>.

1. Eight paragraphs after the last paragraph of version 2.66, its earlier-schemas paragraph (design.md D2 to D8):
   schema v23 and the state record; the kind table and its aliases; the state findings; the state layout; the
   state render; figure fit, the source and the machine form; brief v31; and the earlier schemas.
2. Eleven scenarios, last in the requirement (design.md D9).
"""
import pathlib
import sys

V = '2.67'
W = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
# The predecessor: its path, the start of its title line, its version and the name the preamble gives it.
PREDECESSOR = 'openspec/changes/dossier-running-example/proposed/polaris-generation/spec.md'
PRED_TITLE = '# Dossier running example'
PRED_VERSION = '2.66'
PRED_NAME = 'running example'
src = (W / PREDECESSOR).read_text(encoding='utf-8')

lines = src.split('\n')
assert lines[0].startswith(PRED_TITLE), lines[0]
assert lines[2].startswith(f'Candidate version {PRED_VERSION}'), lines[2][:40]
lines[0] = '# Dossier state figures: states and transitions on a layout of their own, and the old kind names kept as aliases'
lines[2] = (f"Candidate version {V}; binds nothing until its agent adoption row in AGENT-ADOPTIONS.md and its version tag. One "
            "MODIFIED requirement, REQ-polaris-generation-034, whose complete text below replaces the effective text that "
            f"{PRED_NAME} version {PRED_VERSION} gave it. Draft schema v23 lets a diagram be a `state` figure: 2 to 12 "
            "states and 1 to 30 transitions, each a claim as a node or an edge is. Syzygy draws the states top to bottom, "
            "a transition to the next state as a short arrow and every other transition, a self-loop, a back edge or a "
            "skip, on a lane of its own, each numbered with its label in a key, and shows the transitions as a numbered "
            "list on a narrow screen, with no script. A diagram's kind resolves through one kind table, in which "
            "`lifecycle` and `state-machine`, the names earlier drafts gave a figure of states, stay aliases of the graph "
            "record, so every stored draft is checked and rendered as before. A state figure is no hero, no walk's "
            "figure, no view and no zoom target. Brief v31 issues schema v23. Every other sentence and scenario of the "
            "predecessor is carried unchanged; the exact changes are in SEMANTIC-DELTA.md. Unmentioned effective "
            "requirements are unchanged.")

ANCHOR = 'A draft in schema v21 or earlier SHALL be checked and rendered exactly as version 2.80 checks and renders it'
at = [k for k, line in enumerate(lines) if line.startswith(ANCHOR)]
assert len(at) == 1, at

GRAPH_TAKERS = ('`nodes`, `edges`, `participants`, `messages`, `lanes`, `steps`, `groups`, `view`, `fields`, `layers`, '
                '`events`, `columns` and `rows`')

SCHEMA = (
    f'A draft in schema `polaris-dossier-local-draft-v23` (version {V}) is a schema-v22 draft in every respect but one: '
    'a diagram\'s `kind` MAY also be `state`, a state figure, which carries its own members in place of `nodes` and '
    '`edges`, every other member of a diagram (`id`, `title`, `home`, `kind`, `relationship` and `disposition`) '
    'unchanged, and which carries no `view`. A state figure shows the states something can be in and the transitions '
    'between them: `states`, 2 to 12, each `{"id", "label", "epistemic", "citations"}` as a node is; and `transitions`, '
    '1 to 30, each `{"id", "from", "to", "label", "epistemic", "citations"}` as an edge is, `from` naming the state it '
    'leaves and `to` the state it enters, the same state for a transition that stays in its state, a self-loop. '
    '`from` and `to` are references, never identities. Wherever this requirement or REQ-polaris-generation-035 states '
    'a rule for a diagram\'s node, it holds for each state, and wherever it states one for an edge, it holds for each '
    'transition: each is a claim with its own identity, label, citations and marking, checked, screened, reviewed, '
    'withheld and listed in its figure\'s list of every component and relationship as a node or an edge is, and each '
    'appears once in the machine form; the screening of version 2.57 reads each one\'s `id` as an identity member, and '
    'a transition\'s `from` and `to` as it reads a message\'s. The fidelity review SHALL judge a transition as read '
    'with the state it leaves and the state it enters. The order of `states` and of `transitions` is presentation, as '
    'the order of a containment\'s groups is: Syzygy draws the states top to bottom and numbers the transitions in '
    'their draft order, and neither order is a claim, so the figure marks no state as the one the subject starts in '
    'or ends in, and a draft that means to say which state comes first says so in a state\'s or a transition\'s label, '
    'which its citations must support. A state figure is not a graph kind. So a hero (version 2.20), a walk\'s figure '
    '(version 2.40), a view (version 2.24), a base map (version 2.35), the zoom links and zoom targets (version 2.50), '
    'the regions (version 2.59) and every other rule this requirement states for one of the six graph kinds take '
    'none of them, as they take no sequence; and figure advice (version 2.33) and the graph-without-narrow-form '
    'advisory read none of them: such a figure belongs to no family, is never thin and never a duplicate, and raises '
    'no figure-advice entry or advisory. A figure plan entry (version 2.33) of a v23 draft MAY name `state` as its '
    '`kind`, as it names any other kind; in a v22 or earlier draft a plan entry naming `state` draws the finding it '
    'draws today. Every rule this requirement and REQ-polaris-generation-035 state for a schema-v22 draft holds for a '
    'schema-v23 draft, the running example, the analogy and reading depth among them; wherever such a rule names schema '
    'v22, alone or in a list of schemas, it SHALL read it as naming schema v23 too, and the v23 schema document admits '
    'every member the v22 document does, where and as it does, and the `state` kind with its two members.')

ALIASES = (
    f'From version {V} each diagram kind takes one record, with that record\'s members, drawn by one layout. The graph '
    'record, `nodes` and `edges` drawn by the graph layout, is taken by `flow`, `lifecycle`, `state-machine`, '
    '`boundary`, `dependency` and `placement`, the six graph kinds; the sequence record by `sequence`; the swimlane '
    'record by `swimlane`; the containment record by `containment`; each of the four HTML records by its own name, '
    '`record`, `stack`, `timeline` and `matrix`; and the state record by `state`. `lifecycle` and `state-machine`, the '
    'names a draft before schema v23 gave a figure of states, are kept unchanged as graph kinds in every schema, v23 '
    'among them: this version calls them the old names for a figure of states, and they take the graph record, never '
    'the state record. A diagram whose kind is one of the old names SHALL be checked, laid out, '
    'measured for fit and rendered exactly as before, the same findings and the same bytes, its kind written as the '
    'draft writes it wherever a byte names it, as its eyebrow does, and it stays one of the six graph kinds for every '
    'rule that names them: it may be the hero, a walk\'s figure, a view, a base map\'s figure and a zoom target, it '
    'enters figure advice and its families as before, and a figure plan entry may name it. Check SHALL report no '
    'finding, advisory or advice for a kind written as an old name, and no old name is rewritten, migrated or read as '
    '`state`: a `state-machine` diagram that carries `states` or `transitions` takes the `figure-kind` findings a '
    'graph kind takes for them, below. So every stored draft, of any schema, that passed check before still passes it '
    'and renders the same bytes, and a figure drawn with the state layout is one whose kind the draft writes as '
    '`state`. The kinds, the records and the old names above are this version\'s, and a change to any of them is a '
    'change to this requirement.')

FINDINGS = (
    'For a v23 draft the `figure-kind` rule of version 2.5, as versions 2.23, 2.24 and 2.64 amend it, SHALL read a '
    f'`state` as taking `states` and `transitions` and none of {GRAPH_TAKERS}, and every other kind as taking neither '
    '`states` nor `transitions`; it SHALL report its finding for each member a diagram carries that its kind does not '
    'take and for each member its kind requires that it lacks, as that version states. Syzygy SHALL also report, for '
    'a state figure, a repair finding of kind `unresolved-reference` at `$.diagrams[<i>].transitions[<j>].from` or '
    '`$.diagrams[<i>].transitions[<j>].to` for a transition whose `from` or `to` names no state of its own diagram, a '
    'state of another diagram included, with the detail `` <diagram>: no state of this diagram has the identity '
    '<identity> ``; and, where the diagram\'s `transitions` is a list, a finding of kind `figure-unused` at '
    '`$.diagrams[<i>].states[<k>]` for each state that no transition names as its `from` or its `to`, which would draw '
    'a box no arrow meets, with the detail `` <diagram>: no transition leaves or enters the state <identity>; every '
    'state is left or entered by a transition ``, `<diagram>` naming the diagram as version 2.5 names it and '
    '`<identity>` the identity as that version writes a participant\'s. A `states` or `transitions` list whose count '
    'is outside its bounds above is a `schema` finding at that list, and every other schema fault is reported as it is '
    'today. The `figure-kind` findings stand in their place among the findings of version 2.5, and the '
    '`unresolved-reference` and `figure-unused` findings of a state figure stand among those version 2.5 reports for '
    'a sequence, in diagram order and, within a diagram, the transitions in order, each `from` before its `to`, then '
    'the states in order. A draft with such a finding does not proceed to review until a resubmitted revision passes. '
    'In a draft of schema v22 or earlier Syzygy SHALL report a finding of kind `field-version` at '
    '`$.diagrams[<i>].kind` for a diagram whose kind is `state`, with the detail `` <diagram>: the kind `state` needs '
    'draft schema polaris-dossier-local-draft-v23 ``, and one at `$.diagrams[<i>].<member>` for each of `states` and '
    '`transitions` that a diagram carries, with the detail `` <diagram>: `<member>` needs draft schema '
    'polaris-dossier-local-draft-v23 ``; each stands in place of the `schema` finding version 2.66 reports at the same '
    'path, and every other finding version 2.66 reports for that draft is kept. These `field-version` findings come '
    'immediately after the `field-version` findings version 2.64 reports for the four HTML kinds and their members, in '
    'diagram order and, within a diagram, the kind before its members in the order `states`, `transitions`, so that '
    'every finding version 2.66 reports after those follows them.')

LAYOUT = (
    'A state figure has its own pure layout, deterministic for the same record, that reads identities, references and '
    'counts and never a label\'s width. With n states in draft order, state i (counting from 0) is drawn as a box 176 '
    'px wide and 56 px high at x = 24 and y = 24 + 104 x i. A transition is a step where its `to` is the state that '
    'follows its `from` in draft order and no earlier transition in draft order is a step between the same two '
    'states; every other transition, a self-loop, a back edge to the same or an earlier state, a skip to a later '
    'state that does not follow it, or a second transition between a state and the next, is a lane transition, and '
    'the lane transitions take lanes 0, 1, 2 and so on in draft order, L being their number. A step from state i is '
    'drawn as a straight arrow at x = 112 from the foot of its box (y = 80 + 104 x i) to the head of the next (y = '
    '128 + 104 x i). The lane transition on lane j is drawn on its own vertical line at x = 224 + 20 x j: it leaves '
    'the right side of its `from` state\'s box at y = 44 + 104 x a, runs right to its lane, along the lane to y = 60 + '
    '104 x b and left to the right side of its `to` state\'s box, a and b being the two states\' indices, so a '
    'self-loop runs 16 px down its lane and a back edge runs up it; transitions that leave or enter one state share '
    'that side\'s line, and each is told apart by its lane and its number. Every transition ends in an arrowhead at '
    'the box it enters. Transition k (counting from 0, in draft order, steps and lane transitions alike) carries the '
    'badge k + 1, a circle 18 px across holding that number: a step\'s centred on its arrow at x = 112 and y = 104 + '
    '104 x i, and a lane transition\'s centred on its lane midway between the two ends it runs between. The key lists '
    'the transitions to the right of the lanes, from K = 224 + 20 x L: transition k\'s row is 40 px high from y = 24 + '
    '40 x k, its badge centred at x = K + 9 and y = 34 + 40 x k, and its label\'s lines from x = K + 26, which leaves '
    '214 px before the drawing\'s right edge. The drawing\'s laid-out width is W = 464 + 20 x L px and its height H = the greater of 104 x n and 40 x t + 40 px, t being the '
    'number of transitions. A state\'s label, in its box, wraps at 19 characters and a transition\'s, in the key, at 22, '
    'each to at most two lines; a longer label ends in `…`, and then an Unknown element\'s last line ends in ` ?`, each '
    'as a graph figure\'s does, so a key line is at most 24 characters, and the whole label stands in the figure\'s '
    'list. Text in the drawing is the 13 px figure text; the 214 px of a key line are sized for 24 of its characters at '
    '7.9 px each, 190 px, with 24 px to spare, so the ` ?` of an Unknown transition is never cut off at the drawing\'s '
    'edge. A withheld state\'s box and a withheld transition\'s key row show, in place of its label, the Syzygy words a '
    'graph figure\'s withheld node or edge shows. Each box, arrow and badge, a transition\'s badge on its line and its '
    'badge in the key alike, is drawn in its element\'s marking\'s line style, as a graph figure\'s are, and each box '
    'and each key row carries a `<title>` as a graph figure\'s box does, holding its element\'s label and marking. So no '
    'two badges and no two labels overlap, whatever the record, and no badge covers a box, a label or an arrowhead: '
    'the steps\' badges stand in different gaps between boxes, each lane\'s badge on its own line 20 px from the next, '
    'and the key\'s rows one under another. The lines of different transitions may cross, and a badge covers a line in '
    'one case only: a lane transition\'s badge is centred at y = 52 + 52 x (a + b), so where a + b is even it is level '
    'with the state (a + b) / 2 and covers the lines that leave or enter that state\'s side for a higher lane, and a '
    'self-loop\'s badge covers its own 16 px run; each such line is still told apart by its lane, its badge and its key '
    'row. The drawing passes the inertness '
    'check a graph figure\'s drawing passes, and one that does not renders the notice a graph figure renders in its '
    'place. These constants are this version\'s; a change that alters W, H or the layout is a change to this '
    'requirement.')

RENDER = (
    'Syzygy SHALL render a produced state figure on the page and in the place that a graph figure with the same home '
    'takes, in a box of the same width, as a `<figure>` carrying `data-figure-kind="state"` beside the attributes a '
    'sequence figure carries. It holds what a sequence figure holds, in the same order: its caption; its relationship '
    'line, whose eyebrow names its kind; its two forms, in `<div class="figure-forms" data-figure-width="<W>">`, the '
    'drawing in `<div class="diagram-scroll figure-drawing">` and then the phone form, `<ol class="figure-stepper">`; '
    'the legend of the line styles its drawing uses; its tally, `{S} states and {T} transitions, as marked:`, the '
    'second noun singular for a count of one (`1 transition`; a state figure has at least two states), followed, as a '
    'graph figure\'s tally is, by ` {O} observed, {I} inferred, {U} unknown.` counted over its elements, each once; and '
    'the collapsed list of every component and relationship, holding the states, then the transitions, in draft '
    'order, and the declarative source. The phone form is an ordered list with one item per transition in draft '
    'order, `<li class="{marking}"><span class="stepper-head">{from} → {to}</span> {label}</li>`, `{from}` and `{to}` '
    'being the labels of the states it leaves and enters, the same label twice for a self-loop, each as a sequence\'s '
    'phone form writes a message\'s item: whole, escaped, never wrapped or cut, followed by ` ?` for an Unknown element '
    'and replaced by the same Syzygy words for a withheld one. It carries no identity, citation, anchor or label token, '
    'as a sequence\'s carries none. The pages\' stylesheet SHALL display exactly one of the two forms at any width of '
    'the `figure-forms` box, with no script, by the container size query version 2.5 states: the drawing while the box '
    'is at least W px wide, and the phone form while it is narrower; so neither form scrolls sideways. W being at '
    'least 464, a state figure shows its phone form at 390 px, the column being 261, and its drawing at 1440 px, the '
    'column being 966, wherever L is at most 25; a figure with more lane transitions shows its phone form at 1440 px '
    'too. Print adds no rule: a printed page shows the form the same query displays at the printed column\'s width. '
    'A page on which a produced state figure renders its two forms SHALL carry the stepper\'s rules that a page on '
    'which a produced sequence or swimlane figure renders its two forms carries, and, after them, for each laid-out '
    'width W of a state figure on that page, once and in increasing order of W, the rule `@container (width < <W>px)'
    '{.figure-forms[data-figure-width="<W>"]>.figure-drawing{display:none}.figure-forms[data-figure-width="<W>"]>'
    '.figure-stepper{display:block}}`, the rule version 2.5 states for each of a sequence\'s widths; it SHALL also '
    'carry the rules that draw the badges and the key. No other page carries a state figure\'s width rules or the '
    'badges\' and the key\'s rules, and the rules a page carries for a sequence, swimlane or containment figure are '
    'unchanged, so a page without a state figure keeps its bytes. Syzygy builds the drawing and the phone form from their own fixed tags and escaped text alone, and a page '
    'on which one renders carries no script.')

FIT = (
    'Figure fit SHALL examine every produced state figure and, at each viewport, SHALL take the form the stylesheet '
    'displays in a box C wide, as it takes a sequence\'s: where W <= C, the drawing, with D = W and T = 13 px; where W > '
    'C, the phone form, whose laid-out and drawn widths are C and whose text is 13 px. Such a figure therefore fits at '
    '1440 and at 390 and has no entry; one whose layout cannot be computed, as where the draft holds an '
    '`unresolved-reference`, `figure-kind` or `figure-unused` finding for it or a count outside its bounds, is listed '
    'Unknown as any figure is. Its declarative source SHALL be derived from its record alone, by position and never by '
    'the draft\'s identities, one statement to a line, each indented two spaces for each level it is nested, '
    '`stateDiagram-v2` at level 0 and every other line, the `class` and `classDef` lines among them, at level 1, and '
    'the text ending in a newline: '
    '`stateDiagram-v2`, then `state "<label>" as s<i>` for each state in order, then `s<i> --> s<j>: <label>` for each '
    'transition in order, `s<i>` its `from` and `s<j>` its `to`, then one `class` line listing the states of each mark '
    'that has any, inferred before unknown, and the two `classDef` lines a graph figure\'s source writes; `<i>` and '
    '`<j>` count from 0 in draft order, an Unknown element\'s label is followed by ` (unknown)`, and every label is '
    'escaped as a graph figure\'s is. `machine.json`\'s `figureStructures` member SHALL also hold an entry for each '
    'state figure rendered, in draft diagram order among the other entries, and SHALL be carried wherever version 2.66 '
    'carries it and also for a render holding at least one state figure: `{"diagram", "kind": "state", "page", '
    '"laidOutPx", "states": [<identity>, ...], "transitions": [{"id", "from", "to"}, ...]}`, each list in draft order; '
    'labels, marks and citations stay in its claims, each element once. A state figure is a figure for the reading '
    'ledger as any diagram is, and for reading depth a figure as any is. The provider mode is unaffected: the provider '
    'stages\' closed draft schema gains no kind or member, and the rendered bytes the provider golden pins do not '
    'change.')

BRIEF = (
    'Brief v31 SHALL issue schema v23; it is brief v30 changed only in its version line, its draft-schema line, which '
    'names schema v23 and that schema\'s digest, its readability heading, which names '
    '`polaris-dossier-readability-v6` in place of `polaris-dossier-readability-v5`, the words "a `lifecycle` or `state-machine` for states" in its rule '
    'that diagrams lead, which read "a `state` figure for states and the transitions between them", and one paragraph '
    'placed immediately after the running example paragraph brief v30 carries, which reads: "Draw the states something '
    'can be in, and the transitions between them, as a diagram whose `kind` is `state`. List 2 to 12 `states`, top to '
    'bottom in the order a reader should meet them, each with `id`, `label`, `epistemic` and `citations` as a node '
    'has, and 1 to 30 `transitions`, each with `id`, `label`, `epistemic` and `citations` as an edge has, naming in '
    '`from` the state it leaves and in `to` the state it enters, the same state for one that stays where it is. The '
    'order is only the drawing\'s: say which state comes first in a label, with its citations. Syzygy draws a '
    'transition to the next state as a short arrow and every other one, a loop, one going back or one skipping ahead, '
    'on its own lane, numbered beside its label; on a narrow screen it lists the transitions. Every state is left or '
    'entered by a transition. A `state` figure cannot be the hero, a walk\'s figure or a view; `lifecycle` and '
    '`state-machine` are still accepted and draw as a graph of `nodes` and `edges`, as before." Every statement above '
    'of what brief v30 carries, equals or differs by holds of brief v31 apart from those five differences. Readability '
    'guidance `polaris-dossier-readability-v6` is `polaris-dossier-readability-v5` changed only in those words of its '
    'rule that diagrams lead, and every brief from v10 to v30 prints its readability heading and guidance byte for '
    'byte as version 2.66 prints them. The success report and the brief record SHALL name brief v31.')

EARLIER = (
    f'A draft in schema v22 or earlier SHALL be checked and rendered exactly as version {PRED_VERSION} checks and renders '
    'it, the same findings and the same bytes of every page, of `machine.json` and of every record check writes, '
    'except for the `field-version` findings above in place of the `schema` findings at their paths; wherever this '
    'requirement says that a draft of an earlier schema is checked or rendered exactly as an earlier version checks or '
    'renders it, that exception holds too. Each diagram of an earlier kind in a v23 draft, a `lifecycle` or '
    '`state-machine` diagram among them, SHALL be checked, laid out, measured for fit and rendered byte for byte as the '
    'same diagram in a v22 draft, except in the `figure-kind` findings about a `states` or `transitions` member it '
    'carries; and a v23 draft with no state figure SHALL be checked and rendered exactly as the same draft in schema '
    'v22, apart from any byte that names the draft\'s schema or digest. No migration yields a v23 draft, and none '
    'rewrites a kind.')

lines[at[0] + 1:at[0] + 1] = ['', SCHEMA, '', ALIASES, '', FINDINGS, '', LAYOUT, '', RENDER, '', FIT, '', BRIEF, '',
                              EARLIER]
text = '\n'.join(lines)

STATE = ('`{"id": "run", "title": "Figure run", "home": {"kind": "section", "target": "s1"}, "kind": "state", '
         '"relationship": "How a job moves between its states.", "disposition": {"kind": "produced", "assetIds": '
         '["run"]}}`')
PHONE = ('`<ol class="figure-stepper"><li class="inferred"><span class="stepper-head">Idle → Running</span> Start '
         'pressed</li><li class="inferred"><span class="stepper-head">Running → Running</span> Tick</li><li '
         'class="inferred"><span class="stepper-head">Running → Idle</span> Reset</li><li class="inferred"><span '
         'class="stepper-head">Running → Done</span> Finished</li></ol>`')

assert text.endswith('\n'), 'the predecessor ends with a newline'
text = text + ('\n#### Scenario: A state figure gives its self-loop and its back edge lanes of their own\n\n'
    f'- **WHEN** a v23 draft with no `poles` passes check with a counted fidelity review that judges every block '
    f'supported, its draft layer in force, and holds the diagram {STATE} with the states `idle`, `running` and `done`, labelled `Idle`, '
    '`Running` and `Done`, and the transitions, in this order, `t1` from `idle` to `running` labelled `Start pressed`, '
    '`t2` from `running` to `running` labelled `Tick`, `t3` from `running` to `idle` labelled `Reset` and `t4` from '
    '`running` to `done` labelled `Finished`, every element Inferred and citing one file\n'
    '- **THEN** the layout draws the three boxes at x = 24 and y = 24, 128 and 232, 176 px wide and 56 px high; `t1` '
    'and `t4` are steps, drawn at x = 112 from y = 80 to 128 and from y = 184 to 232, their badges `1` and `4` centred '
    'at (112, 104) and (112, 208); `t2` takes lane 0 at x = 224, leaving at y = 148 and entering at y = 164, its badge '
    '`2` at (224, 156); `t3` takes lane 1 at x = 244, leaving at y = 148 and entering at y = 60, its badge `3` at '
    '(244, 104); the key starts at x = 264, its badges centred at x = 273 and y = 34, 74, 114 and 154; and the '
    'drawing is 504 px wide and 312 px high\n'
    '- **AND** the figure carries `data-figure-kind="state"` and `data-figure-width="504"`, its tally reads `3 states '
    'and 4 transitions, as marked: 0 observed, 7 inferred, 0 unknown.`, `machine.json`\'s `figureStructures` holds '
    '`{"diagram": "run", "kind": "state", "page": "index.html", "laidOutPx": 504, "states": ["idle", "running", '
    '"done"], "transitions": [{"id": "t1", "from": "idle", "to": "running"}, {"id": "t2", "from": "running", "to": '
    '"running"}, {"id": "t3", "from": "running", "to": "idle"}, {"id": "t4", "from": "running", "to": "done"}]}`, '
    'and figure fit lists no entry for it at 1440 or at 390\n'
    '\n#### Scenario: A state figure\'s phone form and source list its transitions\n\n'
    '- **WHEN** the dossier of the first state-figure scenario is rendered\n'
    f'- **THEN** the figure\'s phone form is {PHONE}\n'
    '- **AND** its declarative source is the lines `stateDiagram-v2`, `  state "Idle" as s0`, `  state "Running" as '
    's1`, `  state "Done" as s2`, `  s0 --> s1: Start pressed`, `  s1 --> s1: Tick`, `  s1 --> s0: Reset`, `  s1 --> '
    's2: Finished`, `  class s0,s1,s2 inferred`, `  classDef inferred stroke-dasharray:6 4` and `  classDef unknown '
    'stroke-dasharray:2 4`, `stateDiagram-v2` alone unindented, and no page holds a script\n'
    '\n#### Scenario: A state figure shows its drawing wide and its list narrow, with no script\n\n'
    '- **WHEN** the dossier of the first state-figure scenario is opened in a browser with scripts off at 1440 and at '
    '390 CSS pixels wide\n'
    '- **THEN** at 1440 the drawing is displayed and the phone form is not, and at 390 the phone form is displayed and '
    'the drawing is not\n'
    '- **AND** at each width the page does not scroll sideways (the document\'s scroll width is at most the '
    'viewport\'s)\n'
    '\n#### Scenario: Lanes number in draft order and a second step takes a lane\n\n'
    '- **WHEN** a v23 draft\'s state figure has the four states `a`, `b`, `c` and `d` and the transitions, in this '
    'order, `u1` from `a` to `b`, `u2` from `a` to `c`, `u3` from `a` to `b`, `u4` from `d` to `a` and `u5` from `c` '
    'to `d`\n'
    '- **THEN** `u1` and `u5` are steps, and `u2`, `u3` and `u4` take lanes 0, 1 and 2 at x = 224, 244 and 264, so '
    'the key starts at x = 284 and the drawing is 524 px wide and 416 px high\n'
    '- **AND** `u4`\'s badge `4` is centred at (264, 208), midway between y = 356, where it leaves `d`, and y = 60, where it enters `a`\n'
    '\n#### Scenario: A state figure that names no state, or leaves one unused, is refused\n\n'
    '- **WHEN** a v23 draft\'s diagram `run` at `$.diagrams[0]`, of kind `state`, has the states `idle`, `running` and '
    '`lost` and the transitions `t1` from `idle` to `running` and `t2` from `running` to `gone`, and its diagram `map` '
    'at `$.diagrams[1]`, of kind `flow`, carries `transitions` beside its `nodes` and `edges`, and the draft has no other '
    'fault\n'
    '- **THEN** check reports these findings, in this order: one of kind `figure-kind` at `$.diagrams[1].transitions` '
    'with the detail `` the diagram "map": a flow diagram takes `nodes` and `edges`, not `transitions` ``; one of kind '
    '`unresolved-reference` at `$.diagrams[0].transitions[1].to` with the detail `` the diagram "run": no state of '
    'this diagram has the identity "gone" ``; and one of kind `figure-unused` at `$.diagrams[0].states[2]` with '
    'the detail `` the diagram "run": no transition leaves or enters the state "lost"; every state is left or entered '
    'by a transition ``\n'
    '- **AND** with one state only check reports a `schema` finding at `$.diagrams[0].states`, and the draft does not '
    'proceed to review\n'
    '\n#### Scenario: A state figure in an earlier schema\n\n'
    '- **WHEN** the diagram of the first state-figure scenario is written at `$.diagrams[0]` of a v22 draft\n'
    '- **THEN** check reports a finding of kind `field-version` at `$.diagrams[0].kind` with the detail `` the diagram '
    '"run": the kind `state` needs draft schema polaris-dossier-local-draft-v23 `` and one at each of '
    '`$.diagrams[0].states` and `$.diagrams[0].transitions` with the detail `` the diagram "run": `states` needs '
    'draft schema polaris-dossier-local-draft-v23 `` and `` the diagram "run": `transitions` needs draft schema '
    'polaris-dossier-local-draft-v23 ``, and no `schema` finding at those three paths\n'
    '- **AND** the draft does not proceed to review\n'
    '\n#### Scenario: The old kind names stay graph kinds\n\n'
    '- **WHEN** a stored v20 draft that passed check under version 2.66, holding at `$.diagrams[0]` a `lifecycle` '
    'diagram `cycle` as its hero and at `$.diagrams[1]` a `state-machine` diagram `machine` with a walk, is checked and rendered under this version, and the same draft is written '
    'in schema v23\n'
    '- **THEN** the v20 draft takes the findings version 2.66 gives it, none, and every page and `machine.json` render '
    'as version 2.66 renders them, both diagrams drawn by the graph layout with the eyebrows `lifecycle` and '
    '`state-machine`; and the v23 draft takes no finding and renders those bytes apart from any byte that names the '
    'draft\'s schema or digest\n'
    '- **AND** where the `state-machine` diagram of the v23 draft also carries `states`, check reports a finding of '
    'kind `figure-kind` at `$.diagrams[1].states` with the detail `` the diagram "machine": a state-machine diagram '
    'takes `nodes` and `edges`, not `states` ``, and no `machine.json` of either render holds a `figureStructures` '
    'entry of kind `state`\n'
    '\n#### Scenario: A state figure is no hero, no walk\'s figure and no view\n\n'
    '- **WHEN** a v23 draft names the state figure `run` at `$.diagrams[0]`, homed on the overview, as its hero, gives the section `s1` a '
    'walk whose figure is `run`, and gives `run` a `view`\n'
    '- **THEN** check reports the `hero` finding and the walk finding the same draft reports where `run` is a '
    '`sequence`, and a finding of kind `figure-kind` at `$.diagrams[0].view` with the detail `` the diagram "run": a '
    'state takes `states` and `transitions`, not `view` ``\n'
    '- **AND** a figure that draws an element of the model as a box gives it no zoom link to `run`\n'
    '\n#### Scenario: Brief v31 offers the state figure\n\n'
    f'- **WHEN** a local-agent run writes its brief from version {V}\n'
    '- **THEN** the brief is `polaris-dossier-brief-v31`, issuing schema `polaris-dossier-local-draft-v23`, and equals '
    'brief v30 for the same run except its version line, its draft-schema line, its readability heading, which reads '
    '`## Readability (polaris-dossier-readability-v6)`, the words "a `state` figure for states '
    'and the transitions between them" in its rule that diagrams lead, and the one paragraph after the running example '
    'paragraph that names the `state` kind and its old names\n'
    '- **AND** the success report and the brief record name brief v31, and the brief v30 of the same run is byte for '
    'byte the brief version 2.66 writes, its readability heading naming `polaris-dossier-readability-v5`\n'
    '\n#### Scenario: Only a page with a state figure carries its width rules\n\n'
    '- **WHEN** the dossier of the first state-figure scenario is rendered, and so is a stored v22 draft whose one '
    'figure is a produced sequence\n'
    '- **THEN** the stylesheet of the page holding `run` carries, after the stepper\'s rules, the rule `@container '
    '(width < 504px){.figure-forms[data-figure-width="504"]>.figure-drawing{display:none}.figure-forms'
    '[data-figure-width="504"]>.figure-stepper{display:block}}` exactly once\n'
    '- **AND** the v22 draft\'s pages carry no rule naming `data-figure-width="504"` and no badge or key rule, and are '
    'byte for byte the pages version 2.66 renders for it\n'
    '\n#### Scenario: A state figure keeps an Unknown transition\'s mark and withholds a state\n\n'
    '- **WHEN** the draft of the first state-figure scenario gives `t2` the label `Tick of the clock once`, 22 '
    'characters, and marks it Unknown\n'
    '- **THEN** `t2`\'s key row is the one line `Tick of the clock once ?`, starting at x = 290 in a drawing 504 px '
    'wide, with its badge `2` in the key and on its lane drawn in the Unknown line style; its phone-form item is '
    '`<li class="unknown"><span class="stepper-head">Running → Running</span> Tick of the clock once ?</li>`; and the '
    'tally reads `3 states and 4 transitions, as marked: 0 observed, 6 inferred, 1 unknown.`\n'
    '- **AND** where the draft asks for reading depth (version 2.65) the figure\'s wrapper is `<div class="depth" '
    'data-depth="1">`, and where a secret detector also matches the label of `done`, `done`\'s box and the head of '
    '`t4`\'s phone-form item show the Syzygy words a graph figure\'s withheld node shows, never its label\n')

assert '2.NN' not in text
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(text, encoding='utf-8')
print('ok', len(src.split('\n')), len(text.split('\n')), len(text.encode()) - len(src.encode()))
