#!/usr/bin/env python3
"""Build the MODIFIED REQ-polaris-generation-034 in which check can compare the claim ledgers of two revisions of a draft, so a
separate editor may change how claims read and never what they claim (syzygy-5dhm.35, R6 S1).

Built from the predecessor's bytes by anchored edits; every edit asserts its anchor occurs exactly once.
Usage: claim_ledger_build_spec.py <worktree> <out>.

1. Two paragraphs after the predecessor's last paragraph, its earlier-schemas paragraph (design.md D2 to D4): the claim ledger and
   its comparison; and that no command runs it yet, so nothing else changes.
2. Four scenarios, last in the requirement (design.md D5).
"""
import pathlib
import sys

V = '2.83'
W = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
# The predecessor: its path, the start of its title line, its version, the name the preamble gives it, and its last paragraph.
PREDECESSOR = 'openspec/changes/dossier-reading-depth/proposed/polaris-generation/spec.md'
PRED_TITLE = '# Dossier reading depth'
PRED_VERSION = '2.65'
PRED_NAME = 'reading depth'
ANCHOR = 'A draft in schema v20 or earlier SHALL be checked and rendered exactly as version 2.64 checks and renders it'
src = (W / PREDECESSOR).read_text(encoding='utf-8')

lines = src.split('\n')
assert lines[0].startswith(PRED_TITLE), lines[0]
assert lines[2].startswith(f'Candidate version {PRED_VERSION}'), lines[2][:40]
lines[0] = '# Dossier claim-ledger equality: a revision may change how claims read, never what they claim'
lines[2] = (f"Candidate version {V}; binds nothing until its agent adoption row in AGENT-ADOPTIONS.md and its version tag. One "
            "MODIFIED requirement, REQ-polaris-generation-034, whose complete text below replaces the effective text that "
            f"the {PRED_NAME} version {PRED_VERSION} gave it. Check gains a comparison of the claim ledgers of two revisions "
            "of a draft: for each container of claim blocks, the citations its blocks carry with each one's label, basis, "
            "judgement mark and Unknown reason, and its quotations with the citation each names; and, for the draft, its "
            "figure elements and code excerpts. Two revisions compare equal across a rewording, a reordering inside a "
            "container, a merge and a split, and every change to a citation, label, basis, judgement mark, Unknown reason, "
            "quotation, figure element or code excerpt is reported. No command runs the comparison in this version, so no "
            "finding, record, page or brief changes. Every other sentence and scenario of the predecessor is carried "
            "unchanged; the exact changes are in SEMANTIC-DELTA.md. Unmentioned effective requirements are unchanged.")

at = [k for k, line in enumerate(lines) if line.startswith(ANCHOR)]
assert len(at) == 1, at

LEDGER = (
    f'From version {V}, Syzygy\'s check SHALL be able to compare two revisions of one draft by their claim ledgers, so that a '
    'session that edits a draft which passed check may change how its claims read and never what they claim. The claim '
    'ledger of a revision is read from the draft alone, with no repository, network or model: it reads the claim blocks '
    'check reads for every other rule (the introduction, a declared hero omission, the blocks of each section\'s and deep '
    'dive\'s `paragraphs` with their children and the claims of their rich elements, each subsection\'s answer and '
    'paragraphs, each task-route step and each understanding item), and assigns each to its container: the '
    'introduction, the hero omission, each section and each deep dive by its `id` (a subsection\'s blocks are its '
    'section\'s), each task route by its `id`, and each understanding item by its name. For each container the ledger '
    'holds a set of claim atoms and a set of quotation atoms. A claim atom is one citation of one block, the citation '
    'being the citation record without its `id`, with the block\'s marking: its label, its basis with the sorted '
    'identifiers of `executionIds`, whether it carries the judgement mark, and its Unknown reason; a block that cites '
    'nothing gives one claim atom with no citation. A quotation atom is one quotation of a block, as check pairs it with '
    '`quotations`: its quoted text, or the place of a quotation never closed, with the citation record it names without '
    'its `id`, or the name where it names no citation of its block. For the whole draft the ledger also holds, each with '
    'its count, every record carrying `epistemic` wherever it stands, every figure of `diagrams` whole, the hero\'s '
    '`figure` member, and every element of kind `code` without its `id` and `language`.')

COMPARE = (
    'Two revisions SHALL compare equal exactly when, in every container, both hold the same citations, each with the '
    'same set of markings, and the same quotation atoms, and the draft holds the same figure elements and code excerpts '
    'with the same counts. Every difference SHALL be reported, in order of container, then citation, then field: a '
    'citation one revision\'s container holds and the other\'s does not, named added or removed with the markings it '
    'carries; a citation whose set of markings differs, named by each of `label`, `basis`, `judgement` and `unknown` whose '
    'set of values differs, with both sets, or, where no one member\'s set differs and the markings still differ, as '
    '`marking`; the quotation atoms one revision\'s container holds and the other\'s does not, as `quotation`; and the '
    'figure elements and code excerpts that differ in count, as `figure` and `excerpt`. So a rewording of a block\'s '
    'prose outside its quotations, a renamed block or citation identity, a reordering of blocks within a container, a '
    'merge of two blocks of one container into one that carries both citation lists, and the split of one block into '
    'two that carry its citations between them compare equal; and a citation added, dropped or changed in its path or '
    'lines, a label, basis, judgement mark or Unknown reason changed, a quoted character changed or a quotation named to '
    'another citation, a claim moved to another container, and any change to a figure element or code excerpt are each '
    'reported. The ledger compares evidence and marking, never meaning: a rewording that changes what a block asserts '
    'while keeping its citations and markings, and the removal of a block whose every atom another block of the same '
    'container carries, compare equal, and the fidelity review judges them. In this version no command, step or record '
    'runs the comparison: check\'s findings, its records, the rendered pages, `machine.json` and the brief are exactly '
    f'those of version {PRED_VERSION}, and the provider mode is unchanged.')

lines[at[0] + 1:at[0] + 1] = ['', LEDGER, '', COMPARE]
text = '\n'.join(lines)

assert text.endswith('\n'), 'the predecessor ends with a newline'
text = text + ('\n#### Scenario: A change of how claims read compares equal\n\n'
    '- **WHEN** a draft passes check whose section `s1` holds Inferred blocks `p1`, citing `src/a.c` lines 2 to 3 with one '
    'quotation from it, and `p2`, citing `docs/b.md` line 2, and a second revision differs from it only in that `p1`\'s '
    'prose outside its quotation is reworded, `p1` and `p2` swap places, `p1`\'s `id` and its citation\'s `id` are renamed '
    'and its `quotations` names the renamed citation\n'
    '- **THEN** the comparison of the two revisions reports no difference\n'
    '- **AND** a third revision in which `p2` is merged into `p1`, one block carrying both citations and `p1`\'s quotation, '
    'and a fourth in which a block citing two ranges is split into two blocks citing one each, each compare equal to the '
    'revision before the change\n'
    '\n#### Scenario: Each change to what a claim claims is reported\n\n'
    '- **WHEN** the draft of the first comparison scenario is compared with revisions that each make one change: `p2`\'s '
    'citation ends at line 3; `p2` is labelled Unknown; `p2` carries the judgement mark; an Unknown block of `s1` names '
    'another reason; an execution claim of `s1` names another command; one character inside `p1`\'s quotation changes; '
    'a node label of a figure changes; and a code excerpt\'s citation ends one line later\n'
    '- **THEN** each comparison reports at least one difference, in field `citation`, `label`, `judgement`, `unknown`, '
    '`basis`, `quotation`, `figure` and `excerpt` respectively, the first naming the citation removed and the citation '
    'added, and the second `label` changed from `inferred` to `unknown` for `p2`\'s citation\n'
    '- **AND** the comparison of a revision that moves `p2` to section `s2` reports its citation removed from `s1` and '
    'added to `s2`\n'
    '\n#### Scenario: The comparison reads only the two drafts\n\n'
    '- **WHEN** the claim ledgers of two revisions are compared\n'
    '- **THEN** the comparison reads no file, repository, network or model, and the same two revisions give the same '
    'differences in the same order every time\n'
    '\n#### Scenario: Nothing runs the comparison yet\n\n'
    f'- **WHEN** a local-agent run is checked and rendered from version {V}\n'
    f'- **THEN** its findings, its check records, its pages, `machine.json` and its brief are byte for byte those of version '
    f'{PRED_VERSION}\n'
    '- **AND** the provider golden\'s bytes are unchanged\n')

assert '2.NN' not in text
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(text, encoding='utf-8')
print('ok', len(src.split('\n')), len(text.split('\n')), len(text.encode()) - len(src.encode()))
