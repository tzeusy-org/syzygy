#!/usr/bin/env python3
"""syzygy-5dhm.57: build REQ-polaris-generation-034 version VERSION (the shape vocabulary) from the effective predecessor's bytes.

Usage: shape_vocabulary_build_spec.py <predecessor spec.md> <predecessor label> <out>
<predecessor label> is the banner's words for the predecessor, for example 'version 2.97 (the dossier review reports, A-392)'.
The predecessor file may carry more than one MODIFIED requirement (the v2.97 dossier review reports carries 034 and 035); only
REQ-polaris-generation-034 ('Agent brief and mechanically checked draft') is kept, cut at the next requirement heading.
The script replaces the title (line 1) and the banner (line 3), places two paragraphs immediately
after the release timeline page paragraph, five scenarios immediately after the last scenario of 034, and appends one
sentence to each of the oracle's Observable, Oracle and Falsifier lines. Every other byte is the predecessor's; removing these additions
and restoring the title and banner recovers it. Rebuilding as another version is a re-run with VERSION changed.
"""
import pathlib
import sys

VERSION = '2.103'
TAG = f'polaris-dossier-shape-vocabulary-v{VERSION}'

NEW_TITLE = '# Dossier shape vocabulary'
ANCHOR = 'Where a render holds both the derived structure and the member, it SHALL publish one reference page, `reference/timeline.html`'

# The table, in legend order: element type, shape name, legend words. `dossier-element-shapes.ts` holds the same rows.
TABLE = [
    ('system', 'cut-corner', 'Cut-corner box: a system', 'a box whose four corners are cut off on the diagonal'),
    ('directory', 'folder', 'Tabbed folder: a directory', 'a box with a tab rising from the left of its top edge'),
    ('package', 'banded', 'Banded box: a package', 'a square-cornered box with a line across it under its top edge'),
    ('module', 'box', 'Rounded box: a module', 'the rounded box every figure has drawn'),
    ('service', 'pill', 'Pill: a service', 'a box whose ends are rounded to half its height'),
    ('job', 'hexagon', 'Hexagon: a job', 'a box whose left and right sides come to a point'),
    ('store', 'cylinder', 'Cylinder: a store', 'a cylinder, its top and bottom drawn as elliptical arcs and the front of its top as a second arc'),
    ('external', 'frame', 'Box in a dash-dot frame: an external system', 'a rounded box inside a frame at the box\'s bounds'),
    ('person', 'shouldered', 'Round-shouldered box: a person', 'a box whose top corners are rounded and bottom corners square'),
]


def table_words() -> str:
    rows = [f'`{t}` {d} (`{s}`, legended `{w}`)' for t, s, w, d in TABLE]
    return '; '.join(rows[:-1]) + '; and ' + rows[-1]


PARAGRAPHS = [
    # The vocabulary.
    f'From version {VERSION} each figure in the operator-agent mode that draws an element of a model (a node of a graph view or a group of a '
    'containment view of a draft of schema v12 or later, a base element aside) SHALL draw that element\'s box in the one shape its type '
    'names, the same shape in every figure kind that draws it, by one table that every figure\'s drawing and every shape legend read: '
    f'{table_words()}. Each shape lies inside the bounds the rounded box takes at that place, touching each of its four edges, so no '
    'layout, figure fit, walk box, zoom box or line moves; a hexagon\'s sides come in at most 8 px, inside the 12 px at which a '
    'containment sets a group\'s children, so no child crosses its group\'s outline. Each shape is one `<rect>` or `<path>`, the external '
    'system\'s a `<path>` followed by a `<rect>`, each admitted by the inertness check and a direct child of the element\'s `g.node` '
    'group, and every shape but the rounded box carries `class="shape-<name>"` on its first element, its name in the table; it keeps its '
    'marking\'s line style (solid, dashed or dotted). The one line that claims nothing is the external system\'s frame, a '
    '`<path class="shape-frame">` drawn dash-dot whatever the marking, followed by the rounded box inside it, 5 px within each edge, in the '
    'marking\'s line style. A base element keeps its double-bordered rounded box (version 2.35), and each box of the overview '
    'architecture hero of a draft of schema v29 or later keeps its sketch outline and type glyph (version 2.89) and carries no shape '
    'legend. Every box of a figure that draws no model '
    'element (a sequence, a swimlane, a state figure (version 2.67), the derived-structure figure, a computed map, a figure of a draft '
    'of schema v11 or earlier) and '
    'every provider-mode box is the rounded box, byte for byte as before; an element type outside the table would draw it too. A record, '
    'stack, timeline or matrix figure (version 2.64) is page text with no drawing, so it draws no box and carries no shape legend. An '
    'element\'s type is drawn and legended, not written: no page text names it, its `<title>` and list item keep their words, and '
    '`machine.json`\'s `model` member keeps each element\'s `type`.',
    # The legend.
    'A figure that draws any shape other than the rounded box SHALL carry a shape legend, in a graph view\'s figure immediately before '
    'its line-style legend, and in a containment\'s figure inside its `figure-forms` box immediately after the `figure-drawing` div, so '
    'that it hides with the drawing wherever the outline form, which draws no shape, shows in its place; the line-style legend follows '
    'the forms box as before. The legend is '
    '`<ul class="diagram-legend shape-legend" aria-label="Shapes">` holding one item `<li data-shape="<name>">` for each shape the figure '
    'draws, the rounded box among them where it draws one, in the table\'s order and for no shape it does not draw. Each item holds a '
    'sample of the shape, `<span class="shape-sample" aria-hidden="true">` holding an `<svg>` 36 by 22 pixels in which the same table '
    'draws the shape 34 by 20 pixels at (1, 1), and then the table\'s words. A figure that draws only the rounded box carries no shape '
    'legend, its meaning being the one every figure has had. Only a page holding a figure with a shape legend carries the shape rules: '
    'a shape path is filled and stroked as a box is, the frame is dash-dot, a sample sits on its legend line, and a containment\'s shape '
    'legend hides with its drawing. No finding, check record, '
    'brief, schema, gate or `machine.json` byte changes. Wherever this requirement says that a draft of an earlier schema is checked or '
    'rendered exactly as an earlier version checks or renders it, that a migrated draft\'s figures are its original\'s byte for byte, or '
    'that a view\'s figure is its expansion\'s byte for byte, the shapes and shape legends of this version are the exception: read with '
    'each box\'s outline written as its bounds and each shape legend and shape rule left out, the bytes are those that clause states.',
]

SCENARIO_ANCHOR = '\n\nForm: event-response.\n'
SCENARIOS = '''

#### Scenario: One shape per element type in a graph view and a containment

- **WHEN** a v12 draft's model holds a `system` Sys, a `directory` Dir and a `package` Pkg inside it, a `module`, a `service`, a `job`, a `store`, an `external` and a `person`, one graph view shows all nine and one containment view shows Sys, Dir and Pkg
- **THEN** check reports no finding, and in both figures Sys is a `shape-cut-corner` path, Dir a `shape-folder` path and Pkg a `shape-banded` path; in the graph the module is the rounded box with no class, the service a `shape-pill` rect, the job a `shape-hexagon` path, the store a `shape-cylinder` path, the external system a `shape-frame` path then the rounded box inside it, and the person a `shape-shouldered` path, each inside its box's bounds
- **AND** the graph's shape legend lists `cut-corner`, `folder`, `banded`, `box`, `pill`, `hexagon`, `cylinder`, `frame` and `shouldered` in that order, directly before its line-style legend, the containment's lists `cut-corner`, `folder` and `banded`, directly after its drawing inside its forms box, each item's words those of the table, and the page carries the dash-dot rule and the rule hiding a containment's shape legend with its drawing

#### Scenario: A figure of modules has no shape legend

- **WHEN** a v12 draft's one graph view shows two `module` elements and a call between them
- **THEN** both are drawn as the rounded box, the figure holds no `shape-` class and no shape legend, and its page carries no shape rule

#### Scenario: A migrated draft draws its types' shapes at the same bounds

- **WHEN** a v10 draft's figure holds the repository root, `src` and a module, and the draft is migrated to v12, giving them the types `system`, `directory` and `module`
- **THEN** the migrated draft's figure draws the root as a `shape-cut-corner` path and `src` as a `shape-folder` path and legends both shapes and the rounded box (`Rounded box: a module`), the original's draws three rounded boxes and no shape legend, and read with each outline written as its bounds and the shape legend left out, every figure of the two renders is byte for byte the same

#### Scenario: Figures of no model and the provider mode keep their bytes

- **WHEN** a render draws a sequence, a swimlane, the derived-structure figure or a computed map, or is a provider-mode render
- **THEN** each box is the rounded box with no class, no shape legend or shape rule is carried, and the provider golden's bytes are unchanged

#### Scenario: The overview architecture hero keeps its sketch outline

- **WHEN** a v29 draft's overview placement hero shows a `worker` and a `store`
- **THEN** each box is the sketch outline with its type glyph, no box carries a `shape-` class, and the page carries no shape legend'''

OBSERVABLE_ADD = ' For the shape vocabulary, record each figure\'s box outlines and shape legend and each page\'s shape rules.'
ORACLE_ADD = (' For the shape vocabulary, fix each element type\'s shape, each legend\'s entries and words and each outline\'s bounds as literals '
              'written by hand, outside the shape table, and check every box every emitter draws against the table\'s outline at its bounds.')
FALSIFIER_ADD = (' For the shape vocabulary: an element type draws two shapes across figure kinds, or a shape the table does not hold; an emitter '
                 'draws a box outside the table; the overview architecture hero draws a typed shape; a legend names a shape its figure does not draw or omits one it draws; a shape leaves its box\'s '
                 'bounds; the frame takes a marking\'s line style; or a figure of no model, a figure of modules alone, or a provider-mode render '
                 'changes a byte.')


def banner(label: str) -> str:
    return (f'Candidate version {VERSION}. One MODIFIED requirement, REQ-polaris-generation-034, whose complete text below replaces effective '
            f'{label}. It binds through its agent adoption row and the annotated tag `{TAG}`. It adds one shape vocabulary keyed by model '
            'element type, drawn by every figure kind that draws a model element, and a shape legend generated from the shapes each figure '
            'draws, in the operator-agent mode; it changes no finding, no gate, no `machine.json` byte, no figure that draws no model '
            'element and no provider-mode byte.')


def line_end(text: str, prefix: str, add: str) -> str:
    lines = text.split('\n')
    hits = [i for i, line in enumerate(lines) if line.startswith(prefix)]
    assert len(hits) == 1, prefix
    lines[hits[0]] += add
    return '\n'.join(lines)


REQ_034 = '### Requirement: Agent brief and mechanically checked draft\n'


def only_034(prior: str) -> str:
    """The predecessor's title, banner, section heading and its one 034 requirement, cut at the next requirement heading."""
    assert prior.count('\n' + REQ_034) == 1, '034 heading'
    start = prior.index('\n' + REQ_034) + 1
    rest = prior.find('\n### Requirement: ', start)
    head = prior[:start]
    assert head.count('### Requirement: ') == 0 and head.count('## MODIFIED Requirements\n') == 1, 'one section before 034'
    if rest == -1:
        return prior
    assert prior[rest - 1] == '\n', 'a blank line before the next requirement'
    return prior[:rest]


def build(prior: str, label: str) -> str:
    lines = only_034(prior).split('\n')
    assert lines[0].startswith('# ') and lines[1] == '' and lines[3] == '' and lines[4] == '## MODIFIED Requirements', 'predecessor head'
    lines[0] = NEW_TITLE
    lines[2] = banner(label)
    at = [i for i, line in enumerate(lines) if line.startswith(ANCHOR)]
    assert len(at) == 1, 'release timeline page anchor'
    for k, paragraph in enumerate(PARAGRAPHS):
        lines[at[0] + 1 + 2 * k:at[0] + 1 + 2 * k] = ['', paragraph]
    spec = '\n'.join(lines)
    assert spec.endswith('\n') and not spec.endswith('\n\n') and spec.count(SCENARIO_ANCHOR) == 1, 'predecessor end'
    assert spec.rindex('\n#### Scenario: ') > spec.index(SCENARIO_ANCHOR), 'last scenario after the form line'
    spec = spec[:-1] + SCENARIOS + '\n'
    spec = line_end(spec, '- **Observable:**', OBSERVABLE_ADD)
    spec = line_end(spec, '- **Oracle:**', ORACLE_ADD)
    spec = line_end(spec, '- **Falsifier:**', FALSIFIER_ADD)
    return spec


if __name__ == '__main__':
    prior_path, label, out = pathlib.Path(sys.argv[1]), sys.argv[2], pathlib.Path(sys.argv[3])
    spec = build(prior_path.read_text(encoding='utf-8'), label)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(spec, encoding='utf-8')
    print(f'wrote {out}: {len(spec.encode())} bytes')
