#!/usr/bin/env python3
"""Build the MODIFIED REQ-polaris-generation-034 in which a block's place in a section is its reading depth, 30 seconds,
5 minutes or everything, switched by CSS alone, with an Unknown promoted to the shallowest depth (syzygy-3efd.51).

Built from the HTML figure kinds 2.64 bytes by anchored edits; every edit asserts its anchor occurs exactly once.
Usage: reading_depth_build_spec.py <worktree> <out>.

1. Six paragraphs after the last paragraph of version 2.64's HTML figure kinds, its earlier-schemas paragraph (design.md
   D2 to D7): schema v21; the depth of each part of a section; the switch; the reading ledger's depths; brief v29; and
   the earlier schemas.
2. Six scenarios, last in the requirement (design.md D8).
"""
import pathlib
import sys

V = '2.65'
W = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
# The predecessor: its path, the start of its title line, its version and the name the preamble gives it.
PREDECESSOR = 'openspec/changes/dossier-html-figure-kinds/proposed/polaris-generation/spec.md'
PRED_TITLE = '# Dossier HTML figure kinds'
PRED_VERSION = '2.64'
PRED_NAME = 'HTML figure kinds'
src = (W / PREDECESSOR).read_text(encoding='utf-8')

lines = src.split('\n')
assert lines[0].startswith(PRED_TITLE), lines[0]
assert lines[2].startswith(f'Candidate version {PRED_VERSION}'), lines[2][:40]
lines[0] = '# Dossier reading depth: 30 seconds, 5 minutes or everything, switched by CSS alone'
lines[2] = (f"Candidate version {V}; binds nothing until its agent adoption row in AGENT-ADOPTIONS.md and its version tag. One "
            "MODIFIED requirement, REQ-polaris-generation-034, whose complete text below replaces the effective text that "
            f"{PRED_NAME} version {PRED_VERSION} gave it. Draft schema v21 adds no member; it opts a draft into reading "
            "depth. Each block and figure of a produced section renders at a depth its place gives it: a section's first "
            "paragraph at 30 seconds, its other paragraphs and its figures at 5 minutes, and a subsection's paragraphs "
            "at everything, each subsection's heading and answer showing at every depth. A block labelled Unknown, or "
            "holding an Unknown child, and the notice of a figure not produced render at 30 seconds wherever they stand, "
            "so a short read never hides a caveat. A link in the reading legend switches the depth by CSS alone, with no "
            "script, and nothing leaves the document at any depth. The reading ledger counts the words and minutes of "
            "each depth. Brief v29 issues schema v21. Every other sentence and scenario of the predecessor is carried "
            "unchanged; the exact changes are in SEMANTIC-DELTA.md. Unmentioned effective requirements are unchanged.")

ANCHOR = f'A draft in schema v19 or earlier SHALL be checked and rendered exactly as version 2.59 checks and renders it'
at = [k for k, line in enumerate(lines) if line.startswith(ANCHOR)]
assert len(at) == 1, at

SCHEMA = (
    f'A draft in schema `polaris-dossier-local-draft-v21` (version {V}) is a schema-v20 draft in every respect: it adds '
    'no member, and its schema document admits every member the v20 document does, where and as it does, and nothing '
    'else. Its schema is how a draft takes reading depth, below. Every rule this requirement and '
    'REQ-polaris-generation-035 state for a schema-v20 draft holds for a schema-v21 draft; wherever such a rule names '
    'schema v20, alone or in a list of schemas, it SHALL read it as naming schema v21 too.')

DEPTH = (
    f'From version {V}, in the operator-agent mode, Syzygy SHALL render each produced section of a v21 draft, on the page '
    'that renders it, with a reading depth on each part of its content: depth 1, read in 30 seconds; depth 2, read in 5 '
    'minutes; and depth 3, everything. Each block of the section\'s own `paragraphs` that renders in the section, each '
    'figure that renders in the section, produced or as its notice, and each block of each of its subsections\' '
    '`paragraphs` SHALL render, in its place and otherwise byte for byte as it renders in the same draft in schema v20, '
    'wrapped in `<div class="depth" data-depth="<d>">…</div>`, one wrapper to each block or figure, `<d>` its depth: 1 '
    'for the first block of the section\'s own `paragraphs`, for the notice of a figure that is not produced and for a '
    'promoted block; 2 for each other block of the section\'s own `paragraphs` and each produced figure, with whatever '
    'that figure renders with it; and 3 for each block of a subsection\'s `paragraphs`. A promoted block is a claim '
    'block of one of those lists that is labelled Unknown or that holds a child labelled Unknown: it qualifies the claim '
    'that its place shows at depth 1, the section\'s first block or its subsection\'s answer, and is promoted to that '
    'claim\'s depth, so a reader who stops at 30 seconds still sees each caveat the section states. A block inside a '
    'presentation element is not promoted on its own: it qualifies that element\'s claims, which show at the element\'s '
    'depth. A block\'s depth is computed from the draft\'s bytes alone; screening changes how a block renders and never '
    'its depth, so a withheld block renders as a withheld item at the depth its place and its label give it. A block '
    'that version 2.26 renders in the page\'s worth-knowing callout rather than in its section is not wrapped. Nothing '
    'else carries a depth, and it shows at every depth: the page\'s header, any stopped-run banner and the introduction; '
    'the worth-knowing callout; the on-page contents list; each section\'s eyebrow and heading and its list of deep-dive '
    'links; each subsection\'s element, heading and answer; a section not generated or not produced, which renders as '
    'before; every region outside a section; and every page that renders no section, a deep-dive page among them. A '
    'depth is a presentation of the draft\'s order and never a claim: it adds no text, label, citation or count, and the '
    'fidelity and rendered-design reviews judge each block where it stands.')

SWITCH = (
    'Each page that renders at least one element carrying `data-depth` SHALL carry in its reading legend, immediately '
    'after the view-switch paragraph and its `evidence-view` span, `<p class="depth-switch">Read for: <a '
    'href="#depth-1">30 seconds</a> · <a href="#depth-2">5 minutes</a> · <a href="#content">everything</a></p><span '
    'id="depth-1"></span><span id="depth-2"></span>`, and in its stylesheet the rule `main:has(#depth-1:target) '
    '[data-depth="2"],main:has(#depth-1:target) [data-depth="3"],main:has(#depth-2:target) '
    '[data-depth="3"]{display:none}`; the rule and the paragraph are carried only by such a page, as the subsection '
    'rules of version 2.16 are carried only by a page that renders a subsection. With no fragment, or a fragment other '
    'than `depth-1` and `depth-2`, every depth shows, so a page opens at everything, the evidence view shows every '
    'depth, and following any link to an element of the page, a citation or a contents item among them, shows that '
    'element. At depth 1 the page shows exactly its elements of depth 1 and what carries no depth; at depth 2 those and '
    'its elements of depth 2; and at depth 3 every element: each depth shows a superset of the one before, strictly '
    'wherever the page holds an element of the deeper depth. No element leaves the document at any depth, the switch '
    'adds no script and no change to the content security policy, and the size report and the rendered-design packet '
    'measure and carry each page as they carry every page.')

LEDGER = (
    'For a v21 draft each page entry of the reading ledger, and its `draft` member, SHALL also carry `depths`, '
    '`[{"depth": 1, "proseWords", "readingMinutes"}, {"depth": 2, "proseWords", "readingMinutes"}, {"depth": 3, '
    '"proseWords", "readingMinutes"}]`, after `proseWords` and `readingMinutes`: for each depth, `proseWords` the words '
    'counted in the entry\'s own `proseWords` that its pages show at that depth or a shallower one, and `readingMinutes` '
    'computed from that count as the entry\'s own is. A unit\'s words are placed by the depth its parts render at: the '
    'introduction\'s at 1; a section\'s first own block\'s, each promoted block\'s and each subsection answer\'s at 1; '
    'its other own blocks\' at 2; each other block of a subsection\'s `paragraphs` at 3; and every word of a deep dive '
    'at 1, since its page carries no depth. A block counts at its depth wherever it renders, in its section or in the '
    'worth-knowing callout, so depth 3\'s `proseWords` equals the entry\'s own. A draft in an earlier schema carries no '
    '`depths`, and `readingDifference` reads no `depths` member, so it compares the same numbers it compared before '
    'this version.')

BRIEF = (
    'Brief v29 SHALL issue schema v21; it is brief v28 changed only in its version line, its draft-schema line, which names '
    'schema v21 and that schema\'s digest, and one paragraph placed immediately after the HTML figure kinds paragraph '
    'brief v28 carries, which reads: "A reader can read each page for 30 seconds, for 5 minutes or for everything. At '
    '30 seconds they read the introduction, each section\'s heading and first paragraph, and each subsection\'s heading '
    'and answer; at 5 minutes, also each section\'s other paragraphs and its figures; and everything adds each '
    'subsection\'s paragraphs. A paragraph labelled Unknown, or holding an Unknown item, shows at 30 seconds wherever it '
    'stands. So make each section\'s first paragraph state its point, and make each answer stand on its own." Every '
    'statement above of what brief v28 carries, equals or differs by holds of brief v29 apart from those three '
    'differences. The success report and the brief record SHALL name brief v29.')

EARLIER = (
    f'A draft in schema v20 or earlier SHALL be checked and rendered exactly as version {PRED_VERSION} checks and renders '
    'it, the same findings and the same bytes of every page, of `machine.json` and of every record check writes. A v21 '
    'draft SHALL be checked exactly as the same draft in schema v20, the same findings in the same order, apart from '
    'the `depths` members of its reading ledger, and rendered exactly as it apart from the depth wrappers, the depth '
    'switch and its rule, and any byte that names the draft\'s schema or digest: `machine.json` gains nothing for '
    'depth. The provider mode renders no depth. No migration yields a v21 draft.')

lines[at[0] + 1:at[0] + 1] = ['', SCHEMA, '', DEPTH, '', SWITCH, '', LEDGER, '', BRIEF, '', EARLIER]
text = '\n'.join(lines)

assert text.endswith('\n'), 'the predecessor ends with a newline'
text = text + ('\n#### Scenario: Each part of a section renders at its depth\n\n'
    '- **WHEN** a v21 draft passes check whose section `s1`, on `index.html`, has its own paragraphs `p1` and `p2`, both '
    'Inferred, a produced figure `f1` homed on it, and a subsection `q1` whose answer is Inferred and whose one '
    'paragraph `p3` is Inferred, and the draft has a produced deep dive of `s1`\n'
    '- **THEN** `index.html` holds `p1`, `p2` and `p3` each inside its own `<div class="depth" data-depth="<d>">`, `<d>` '
    'being `1`, `2` and `3`, and `f1`\'s `<figure` inside `<div class="depth" data-depth="2">`; each wrapper\'s inner '
    'bytes equal what the same draft in schema v20 renders for that block or figure\n'
    '- **AND** `s1`\'s heading, its deep-dive links, `q1`\'s `<section class="subsection"`, its `<h3>` and its '
    '`<div class="subsection-answer">`, the introduction and the on-page contents list carry no `data-depth` and lie '
    'inside no depth wrapper, and the deep dive\'s page holds no `data-depth` and no `depth-switch`\n'
    '\n#### Scenario: An Unknown is promoted to 30 seconds\n\n'
    '- **WHEN** a v21 draft\'s section `s1` has its own paragraphs `p1`, Inferred, and `p2`, Unknown, a diagram `f2` '
    'homed on it whose disposition is `omitted`, and a subsection `q1` whose paragraphs are `p3`, Inferred with one '
    'child labelled Unknown, and `p4`, Inferred, and whose table element `t1` holds a cell labelled Unknown\n'
    '- **THEN** `p2`, `p3` and `f2`\'s notice each render inside `<div class="depth" data-depth="1">`, and `p4` and `t1` '
    'each inside `<div class="depth" data-depth="3">`\n'
    '- **AND** where screening withholds every span `p4` cites, `p4` renders as a withheld item inside `<div '
    'class="depth" data-depth="3">`, and where it withholds every span `p2` cites, `p2` renders as a withheld item '
    'inside `<div class="depth" data-depth="1">`\n'
    '\n#### Scenario: The depth switch works with no script\n\n'
    '- **WHEN** the page of the first depth scenario is opened in a browser with scripts off at 1440 and at 390 px, '
    'first with no fragment, then at `#depth-1`, then at `#depth-2`, then at `#depth-1` followed by activating the '
    'link of `p3`\'s citation mark\'s target, then at `#evidence-view`\n'
    '- **THEN** with no fragment every wrapper has a computed `display` other than `none`; at `#depth-1` the wrappers '
    'of depth 2 and 3 have the computed `display` `none` and that of depth 1 does not; at `#depth-2` only the wrapper of '
    'depth 3 has it; after following the link and at `#evidence-view` none has it; and `q1`\'s heading and answer are '
    'displayed in every state\n'
    '- **AND** the page\'s legend holds the `depth-switch` paragraph immediately after its view-switch paragraph and '
    'its `evidence-view` span, the count of elements in the document is the same in every state, the set of elements '
    'displayed at each depth includes the set displayed at the one before and holds at least one more, and the page '
    'carries no script and its content security policy is unchanged\n'
    '\n#### Scenario: The reading ledger counts each depth\n\n'
    '- **WHEN** a v21 draft passes check whose introduction has 10 words and whose one produced section has its own '
    'paragraphs of 30 words, Inferred, and 40 words, Unknown, and 50 words, Inferred, and one subsection whose answer '
    'has 12 words and whose one paragraph has 300 words, and whose one produced deep dive has 100 words\n'
    '- **THEN** the ledger\'s `index.html` entry has `proseWords` 442 and `depths` `[{"depth": 1, "proseWords": 92, '
    '"readingMinutes": 1}, {"depth": 2, "proseWords": 142, "readingMinutes": 1}, {"depth": 3, "proseWords": 442, '
    '"readingMinutes": 3}]`, the deep dive\'s entry has `proseWords` 100 and each of its three depths 100 words in 1 '
    'minute, and `draft` has `proseWords` 542 and `depths` 192, 242 and 542 words in 1, 2 and 3 minutes\n'
    '- **AND** the same draft in schema v20 writes a ledger with no `depths` member and is otherwise byte-identical, '
    'and a v21 check whose previous run\'s ledger is that v20 ledger reports a `readingDifference` with every number '
    'unchanged\n'
    '\n#### Scenario: Reading depth in an earlier schema\n\n'
    '- **WHEN** the draft of the first depth scenario is written in schema v20\n'
    '- **THEN** check reports the same findings as for the v21 draft, and every page and `machine.json` render as '
    f'version {PRED_VERSION} renders them, with no `data-depth`, no `depth-switch` and no `#depth-1` rule, and the v21 '
    'draft\'s pages are those bytes with only the depth wrappers, the switch and its rule added, apart from any byte '
    'that names the draft\'s schema or digest\n'
    '- **AND** the provider golden\'s bytes are unchanged\n'
    '\n#### Scenario: Brief v29 offers reading depth\n\n'
    f'- **WHEN** a local-agent run writes its brief from version {V}\n'
    '- **THEN** the brief is `polaris-dossier-brief-v29`, issuing schema `polaris-dossier-local-draft-v21`, and equals '
    'brief v28 for the same run except its version line, its draft-schema line and the one paragraph after the HTML '
    'figure kinds paragraph that names 30 seconds, 5 minutes and everything\n'
    '- **AND** the success report and the brief record name brief v29\n')

assert '2.NN' not in text
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(text, encoding='utf-8')
print('ok', len(src.split('\n')), len(text.split('\n')), len(text.encode()) - len(src.encode()))
