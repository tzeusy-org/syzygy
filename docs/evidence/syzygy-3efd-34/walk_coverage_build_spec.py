#!/usr/bin/env python3
"""Build the MODIFIED REQ-polaris-generation-034 that ties walk steps and figure elements both ways, links a walked figure's edge
labels to their cited lines, and reports walk coverage at check (syzygy-3efd.34).

Built from the identity screening 2.57 bytes by anchored edits; every edit asserts its anchor occurs exactly once.
Usage: walk_coverage_build_spec.py <worktree> <out>.

1. One paragraph after the walk advice's bytes paragraph of version 2.51: the pairing rules between a step's list item and its box,
   by `:has()` alone, with `:target` as the fallback, and the edge boxes of a walked figure's layer (design.md D2, D3).
2. One paragraph after it: the walk coverage member of check's report (design.md D4).
3. Two scenarios, last in the requirement (design.md D5).
"""
import pathlib
import sys

V = '2.58'
W = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
# The predecessor: its path, the start of its title line, its version and the name the preamble gives it.
PREDECESSOR = 'openspec/changes/dossier-identity-screening/proposed/polaris-generation/spec.md'
PRED_TITLE = '# Dossier identity screening'
PRED_VERSION = '2.57'
PRED_NAME = 'identity screening'
src = (W / PREDECESSOR).read_text(encoding='utf-8')

lines = src.split('\n')
assert lines[0].startswith(PRED_TITLE), lines[0]
assert lines[2].startswith(f'Candidate version {PRED_VERSION}'), lines[2][:40]
lines[0] = '# Dossier walk coverage: steps and elements tied both ways, edge labels linked, and coverage at check'
lines[2] = (f"Candidate version {V}; binds nothing until its agent adoption row in AGENT-ADOPTIONS.md and its version tag. One "
            "MODIFIED requirement, REQ-polaris-generation-034, whose complete text below replaces the effective text that "
            f"{PRED_NAME} version {PRED_VERSION} gave it. It ties a walk's steps and its figure's elements both ways with no "
            "script: a step's list item under the pointer or holding the focus outlines its element's box, and the reverse, by "
            "the `:has()` pseudo-class, the `:target` outline of version 2.40 staying the fallback. A walked figure's layer also "
            "holds a box over each cited edge label, linking to the cited lines. Check's report gains walk coverage, advice that "
            "gates nothing. No draft schema or brief version moves; two scenarios are added. Every other sentence and scenario "
            "of the predecessor is carried unchanged; the exact changes are in SEMANTIC-DELTA.md. Unmentioned effective "
            "requirements are unchanged.")

ANCHOR = 'The member is the only byte this version moves: the findings, every record check writes, `figureAdvice`'
at = [k for k, line in enumerate(lines) if line.startswith(ANCHOR)]
assert len(at) == 1, at

PAIRING = (
    f'From version {V} a walk ties its steps and its figure\'s elements both ways, with no script. A page holding a walk SHALL '
    'carry, after the walk rules of version 2.40, rules that outline the box of a step, as the `:target` rule of version 2.40 '
    'outlines it, while that step\'s item in the walk\'s list is under the pointer or holds the focus, and that outline the '
    'item, with an outline that does not rely on colour alone, while the step\'s box is under the pointer or its '
    '`walk-source` link holds the focus. '
    'Each rule selects by the `:has()` pseudo-class within the step\'s `<figure>`, pairing the list\'s item at position `<n>` '
    'with the box whose id ends in a hyphen followed by `<n>`, for every `<n>` from 1 to 12, so that the pairing adds no '
    'attribute, id or other byte to the markup: since every id a walk adds is `walk-`, a diagram identity, a hyphen and a '
    'step number, and a figure holds one walk, that box is the step\'s. Only the box\'s `walk-source` link counts: a zoom '
    'link of version 2.50 that the box also holds outlines nothing while it holds the focus, and a box with no '
    '`walk-source` link is outlined from its item and outlines its item under the pointer alone. Where a '
    'browser applies no `:has()` rule, or nothing is under the pointer, as on a touch screen, following a step\'s link still '
    'outlines its box by `:target`, as version 2.40 states. From the same version the layer of a walked figure SHALL also '
    'hold, after the boxes of its nodes and in the drawing\'s edge order, one box for each edge of the figure that is not '
    'withheld and whose first citation has a link among the citation links of the figure that carries the edge\'s claim: '
    '`<span class="walk-edge" style="left:<x>px;top:<y>px;width:<w>px;height:<h>px"><a class="walk-source" '
    'href="<href>"><span class="visually-hidden"><from> → <to>: <label>: cited lines</span></a></span>`, where `<x>`, '
    '`<y>`, `<w>` and `<h>` are the position and size of the box the drawing draws the edge\'s label in, in the drawing\'s '
    'own coordinates, `<from>` and `<to>` the labels of its ends and `<label>` its label, each as the figure\'s list of '
    'every component and relationship shows them, and `<href>` resolved as a node box\'s link is, so that it lands where '
    'that citation\'s link lands, on the cited lines of the source page. An edge in Syzygy\'s words (a witnessed or a '
    'derived relation, or a base `contains` arrow) carries no citation of the draft\'s and has no box, and so does a '
    'withheld edge or one whose first citation has no such link. The stylesheet SHALL outline an edge\'s box under the '
    'pointer and while its link holds the focus, as a node\'s box is outlined under the pointer, and leave the drawing '
    'visible through it. Under an edge box the pointer reaches the box and not the drawing, so the drawing\'s own echo of '
    'that edge\'s line and its tooltip do not show there; the box\'s outline stands for them, as a node box\'s does. In the order of the page the edge boxes\' links follow the node boxes\' and precede the walk\'s '
    'list. A figure with no walk gains no edge box, and a `zoom-only` layer of version 2.50 none either; a page holding no '
    'walk gains no rule of this paragraph. An edge box adds no read, source, label or claim: its link is a second route to '
    'a citation the figure\'s list already links, and its words are labels that list already shows.')

COVERAGE = (
    f'From version {V}, for a v16, v17 or v18 draft whose check reports no finding of kind `schema`, `syzygy dossier check` '
    'SHALL compute walk coverage and SHALL carry it on its report as the member `walkCoverage`; check SHALL write it into no '
    'check record and no other file. The member is `{"figures": [...]}`, one entry for each walk that has no finding at or '
    'below its path, in the order version 2.40 takes walks, the sections\' before the deep dives\', whatever the '
    'disposition of the walk\'s figure or place: `{"at", "figure", "steps", "elements"}`, `at` being the walk\'s path, '
    '`$.sections[<i>].walk` or `$.deepDives[<i>].walk`, `figure` the walk\'s `figure`, `steps` the number of its steps, '
    'and `elements` the number of elements a step of that walk may name in its figure, by version 2.40: the nodes of a '
    'diagram that carries no `view`, or, for one that carries one, the elements of the model that the view selects, and, '
    'for a view that carries a `base`, the base elements the figure shows as well. Where the view\'s base map is not '
    'established at check, `elements` is `null`: the figure\'s count is Unknown, never zero. Since no element is named by '
    'two steps of a walk that has no finding, `steps` of `elements` is the share of the figure\'s elements the walk '
    'reaches. The coverage is Inferred, a count over the draft\'s bytes and the base maps check establishes, reading no '
    'other blob, layout, record or fact, and two checks of the same draft bytes give the same member. A failure to compute '
    'it, at any point and for any cause, SHALL NOT refuse or fail a check: the report then carries no `walkCoverage` '
    'member. It is advice and gates nothing: it is no repair finding, sets no outcome, exit status or readiness, names no '
    'threshold, is read by no render, review or close, and is counted by no reading ledger, reading difference, '
    '`run-advice.json`, size report or page. A walk that reaches few of its figure\'s elements may stand where the author '
    'judges a short path right. A check of a draft whose schema is earlier than v16, of a v16, v17 or v18 draft with a '
    '`schema` finding, or of an inventory carries no `walkCoverage` member; a v16, v17 or v18 draft with no walk carries '
    'it with no entry. The member, the pairing rules and the edge boxes are the only bytes this version moves: the '
    'findings, every record check writes, every other member of the report, `machine.json`, `dossier.json`, the reading '
    'ledger, the size report and every page holding no walk are those version 2.57 gives for the same draft and run. No '
    'draft schema and no brief version is added. The provider mode is unaffected: its drafts carry no walk, and the '
    'rendered bytes the provider golden pins do not change.')

lines[at[0] + 1:at[0] + 1] = ['', PAIRING, '', COVERAGE]
text = '\n'.join(lines)

assert text.endswith('\n'), 'the predecessor ends with a newline'
text = text + ('\n#### Scenario: A walk step and its element mark each other under the pointer and the focus\n\n'
    '- **WHEN** a v16 draft passes check with a walk of three steps over a figure of five nodes, one of them withheld and '
    'named by the third step, the first two steps naming nodes whose first citations have a source page, and each of the '
    'figure\'s four edges carries a citation with a source page, and the page is shown in a browser that applies `:has()`\n'
    '- **THEN** while the first item of the walk\'s list holds the focus, the first step\'s box is outlined and the second '
    'step\'s is not; while the first step\'s `walk-source` link holds the focus, the first item of the list is outlined and '
    'the second is not; and the same holds for each with the pointer over it in place of the focus\n'
    '- **AND** the layer holds four `walk-edge` boxes after the five node boxes, in edge order, each over its edge\'s label as '
    'the drawing places it, whose link carries the address of the edge\'s citation link in the figure\'s list, and the '
    'page carries no script\n'
    '\n#### Scenario: Check reports the share of each figure its walk reaches\n\n'
    '- **WHEN** a v16 draft passes check with a section walk of three steps over a figure of five nodes and a deep-dive '
    'walk of two steps over a figure of two nodes\n'
    '- **THEN** its report carries `walkCoverage` equal to `{"figures": [{"at": "$.sections[0].walk", "figure": <the '
    'first figure>, "steps": 3, "elements": 5}, {"at": "$.deepDives[0].walk", "figure": <the second figure>, "steps": 2, '
    '"elements": 2}]}`, with the sections\' walk first\n'
    '- **AND** the check passes as it does without the member, and no record, page or other member of the report moves\n')

assert '2.NN' not in text
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(text, encoding='utf-8')
print('ok', len(src.split('\n')), len(text.split('\n')), len(text.encode()) - len(src.encode()))
