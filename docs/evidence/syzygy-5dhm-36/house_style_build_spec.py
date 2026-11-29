#!/usr/bin/env python3
"""Build, over top-unit coverage 2.84, the MODIFIED REQ-polaris-generation-034 in which brief v32 teaches house style by twelve
weak-and-strong pairs in place of the voice rules and the readability rules they overlap (syzygy-5dhm.36, R6 S3). First built over
claim-ledger equality 2.83; rebuilt over top-unit coverage 2.84, which landed first. Its paragraphs stay after 2.83's comparison
paragraph, which 2.84 carries unchanged.

Built from the predecessor's bytes by anchored edits; every edit asserts its anchor occurs exactly once.
Usage: house_style_build_spec.py <worktree> <out> <house style sha256>.

1. Two paragraphs after the predecessor's last paragraph, its comparison paragraph (design.md D1 to D4): the house style record,
   and brief v32 with readability guidance v7.
2. Three scenarios, last in the requirement (design.md D5).
"""
import pathlib
import re
import sys

V = '2.85'
W = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
SHA = sys.argv[3]
assert re.fullmatch(r'[0-9a-f]{64}', SHA)
# The predecessor: its path, the start of its title line, its version, the name the preamble gives it, and its last paragraph.
PREDECESSOR = 'openspec/changes/dossier-top-unit-coverage/proposed/polaris-generation/spec.md'
PRED_TITLE = '# Dossier top-unit coverage'
PRED_VERSION = '2.84'
PRED_NAME = 'top-unit coverage'
ANCHOR = 'Two revisions SHALL compare equal exactly when'
src = (W / PREDECESSOR).read_text(encoding='utf-8')

lines = src.split('\n')
assert lines[0].startswith(PRED_TITLE), lines[0]
assert lines[2].startswith(f'Candidate version {PRED_VERSION}'), lines[2][:40]
lines[0] = '# Dossier house style: the brief teaches how a dossier reads by twelve weak-and-strong pairs'
lines[2] = (f"Candidate version {V}; binds nothing until its agent adoption row in AGENT-ADOPTIONS.md and its version tag. One "
            "MODIFIED requirement, REQ-polaris-generation-034, whose complete text below replaces the effective text that "
            f"the {PRED_NAME} version {PRED_VERSION} gave it. A versioned house style, twelve pairs of a weak paragraph and a "
            "strong one over a made-up project, each tagged with the habit it fixes, takes the place in the brief of the "
            "voice rules and of the readability rules they overlap, and the brief gets shorter: brief v32 issues schema v23 "
            "as brief v31 does, and readability guidance v7 is v6 less the rules the pairs teach. No finding, record, page or "
            "`machine.json` byte changes, and the provider mode is unchanged. Every other sentence and scenario of the "
            "predecessor is carried unchanged; the exact changes are in SEMANTIC-DELTA.md. Unmentioned effective "
            "requirements are unchanged.")

at = [k for k, line in enumerate(lines) if line.startswith(ANCHOR)]
assert len(at) == 1, at

STYLE = (
    f'From version {V}, the brief SHALL teach how a dossier reads by example rather than by the voice rules. House style '
    '`polaris-dossier-house-style-v1` is a versioned data record in the format `polaris-dossier-house-style/1`, whose '
    'encoding, its members `format`, `version`, `project`, `lead` and `pairs` in that order as two-space JSON with one '
    f'trailing newline, has the SHA-256 digest `{SHA}`. It names a made-up project, carries one lead sentence, and holds '
    'twelve pairs, each with an `id` that tags the habit it fixes, a `habit`, a short label of at most four words, the '
    'rules of the brief it stands for in `replaces`, a `weak` paragraph that shows the habit, and a `strong` paragraph that '
    'shows its fix. The pairs are written from the brief\'s own rules over a project that does not exist: no pair names a '
    'repository the owner\'s list of owned repositories names, a repository a stored run concerns, or Syzygy, and no pair '
    'is taken from a stored run. A change to any byte of the record takes a new house style version, and a brief that '
    'carries it a new brief version.')

BRIEF = (
    'Brief v32 SHALL issue schema v23; it is brief v31 changed only in its version line, its voice section, its '
    'readability heading and guidance, and one phrase of its audience sentence. Its voice section, the heading `## Voice`, the sentence under it and the five voice '
    'rules, is replaced, in the same place, by the house style as the brief prints it: a heading line that reads "## House '
    'style (", the record\'s `version` in backticks and ")", a blank line, the record\'s `lead`, a blank line, and one line per '
    'pair in the record\'s order, which reads the pair\'s number from 1, a full stop and a space, its `habit`, the words '
    '" Weak: ", its `weak` paragraph, the words " Strong: " and its `strong` paragraph. Its readability heading names '
    '`polaris-dossier-readability-v7` in place of `polaris-dossier-readability-v6`, and readability guidance '
    '`polaris-dossier-readability-v7` is `polaris-dossier-readability-v6` without its rule 1 (the reader), its rule 3 '
    '(lists) and its rule 4 (code), and without the sentence of its rule 7 that begins "Title a section entry or a deep '
    'dive by what it explains" and the space before it; in its rule 6 the words "steps or a diagram" read "steps, a '
    'diagram or a short lead block with one child block per item (at most twelve; group more under several lead blocks)"; '
    'and its four remaining rules are numbered 1 to 4 in their order. In the audience sentence the brief prints after the '
    'declared audience, the words "its readability and voice rules" read "its readability guidance and house style". Every '
    'statement above of what brief v31 carries, equals or differs by holds of brief v32 apart from those differences; where '
    'this requirement says the brief carries the voice rules, brief v32 carries the house style in their place, and the '
    'voice rules above stay the habits the house style teaches. Brief v32 SHALL hold fewer words, counted as runs of '
    'characters that are not white space, than brief v31 for the same run. The success report and the brief record SHALL '
    'name brief v32. The house style is brief guidance, open to the rendered-design review and to no mechanical check: a '
    f'draft is checked and rendered exactly as version {PRED_VERSION} checks and renders it, the same findings and the same '
    'bytes of every page, of `machine.json` and of every record check writes, and the provider mode is unchanged.')

lines[at[0] + 1:at[0] + 1] = ['', STYLE, '', BRIEF]
text = '\n'.join(lines)

assert text.endswith('\n'), 'the predecessor ends with a newline'
text = text + ('\n#### Scenario: Brief v32 teaches house style by example\n\n'
    f'- **WHEN** a local-agent run writes its brief from version {V}\n'
    '- **THEN** the brief is `polaris-dossier-brief-v32`, issuing schema `polaris-dossier-local-draft-v23`, and equals brief '
    'v31 for the same run except its version line, the house style section in place of the voice section, and its '
    'readability heading, which names `polaris-dossier-readability-v7`, its readability guidance and its audience sentence\n'
    '- **AND** it carries the twelve pairs of `polaris-dossier-house-style-v1`, numbered 1 to 12, and none of the five voice '
    'rules, the readability rules on the reader, lists and code, or the readability sentence on titles\n'
    '- **AND** it holds fewer words than brief v31 for the same run, and the success report and the brief record name brief '
    'v32\n'
    '\n#### Scenario: The house style is about a project that does not exist\n\n'
    '- **WHEN** house style `polaris-dossier-house-style-v1` is read\n'
    f'- **THEN** its encoding has the digest `{SHA}`, and it holds twelve pairs with twelve distinct `id` values, each '
    'with a `weak` paragraph that differs from its `strong` one\n'
    '- **AND** none of its texts names, as whole words in any case, Syzygy, a repository of the owner\'s list or the '
    'repository a stored run concerns\n'
    '\n#### Scenario: The house style changes no check\n\n'
    f'- **WHEN** a local-agent draft is checked and rendered from version {V}\n'
    f'- **THEN** its findings, its check records, its pages and `machine.json` are byte for byte those of version '
    f'{PRED_VERSION}\n'
    '- **AND** the provider golden\'s bytes are unchanged\n')

assert '2.NN' not in text
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(text, encoding='utf-8')
print('ok', len(src.split('\n')), len(text.split('\n')), len(text.encode()) - len(src.encode()))
