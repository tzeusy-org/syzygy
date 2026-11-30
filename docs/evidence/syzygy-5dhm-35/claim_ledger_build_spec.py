#!/usr/bin/env python3
"""Build, over state figures 2.67 (first drafted over reading depth 2.65, rebuilt over salience ranking 2.80, running example
2.66 and state figures 2.67 as each landed first), the MODIFIED REQ-polaris-generation-034 in which check can compare the claim ledgers of two revisions of a draft, so a
separate editor may change how claims read and never what they claim (syzygy-5dhm.35, R6 S1).

Built from the predecessor's bytes by anchored edits; every edit asserts its anchor occurs exactly once.
Usage: claim_ledger_build_spec.py <worktree> <out>.

1. Two paragraphs after the predecessor's last paragraph, its earlier-schemas paragraph (design.md D2 to D4): the claim ledger and
   its comparison; and that no command runs it yet, so nothing else changes.
2. Five scenarios, last in the requirement (design.md D6); the fifth reads 2.66's analogy and running example (design.md D8).
"""
import pathlib
import sys

V = '2.83'
W = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
# The predecessor: its path, the start of its title line, its version, the name the preamble gives it, and its last paragraph.
PREDECESSOR = 'openspec/changes/dossier-state-figures/proposed/polaris-generation/spec.md'
PRED_TITLE = '# Dossier state figures'
PRED_VERSION = '2.67'
PRED_NAME = 'state figures'
ANCHOR = 'A draft in schema v22 or earlier SHALL be checked and rendered exactly as version 2.66 checks and renders it'
src = (W / PREDECESSOR).read_text(encoding='utf-8')

lines = src.split('\n')
assert lines[0].startswith(PRED_TITLE), lines[0]
assert lines[2].startswith(f'Candidate version {PRED_VERSION}'), lines[2][:40]
lines[0] = '# Dossier claim-ledger equality: a revision may change how claims read, never what they claim'
lines[2] = (f"Candidate version {V}; binds nothing until its agent adoption row in AGENT-ADOPTIONS.md and its version tag. One "
            "MODIFIED requirement, REQ-polaris-generation-034, whose complete text below replaces the effective text that "
            f"the {PRED_NAME} version {PRED_VERSION} gave it. Check gains a comparison of the claim ledgers of two revisions "
            "of a draft: for each container of claim blocks, the citations its blocks carry with each one's label, basis, "
            "judgement mark and Unknown reason, and its quotations with the citation each names; and, wherever they stand, "
            "its figure elements, code excerpts, section and deep-dive dispositions, unresolved questions and clarifications; "
            "an analogy's likeness and limit as claim blocks, and the running example by the evidence of its steps. "
            "Two revisions compare equal across a rewording, a reordering inside a "
            "container, a merge and a split, and every change to a citation, label, basis, judgement mark, Unknown reason, "
            "quotation, figure element or code excerpt is reported. No command runs the comparison in this version, so no "
            "finding, record, page or brief changes. Every other sentence and scenario of the predecessor is carried "
            "unchanged; the exact changes are in SEMANTIC-DELTA.md. Unmentioned effective requirements are unchanged.")

at = [k for k, line in enumerate(lines) if line.startswith(ANCHOR)]
assert len(at) == 1, at

LEDGER = (
    f'From version {V}, Syzygy\'s check SHALL be able to compare two revisions of one draft by their claim ledgers, so that a '
    'session that edits a draft which passed check may change how its claims read and never what they claim. The claim '
    'ledger of a revision is read from the draft alone, with no repository, network or model. It reads the claim blocks '
    'check reads for every other rule (the introduction, a declared hero omission, the blocks of each section\'s and deep '
    'dive\'s `paragraphs` with their children and the claims of their rich elements, each subsection\'s answer and '
    'paragraphs, each task-route step and each understanding item), and the likeness and the limit of every analogy wherever '
    'it stands, each read once, and assigns each to its container: each section, deep '
    'dive and task route by its `id` (a subsection\'s blocks are its section\'s), each understanding item by its name, and '
    'every other member of the draft by its own name, so the introduction and the hero are each a container. For each '
    'container the ledger holds a set of claim atoms and a set of quotation atoms. A claim atom is one citation of one '
    'block, the citation being the citation record without its `id`, with the block\'s marking: its label, its basis with '
    'the sorted identifiers of `executionIds`, whether it carries the judgement mark, and its Unknown reason; a block that '
    'cites nothing gives one claim atom with no citation, and the ledger also counts, per marking, the blocks that cite '
    'nothing and are labelled Unknown or carry the judgement mark. A quotation atom is one quotation of a block, as check '
    'pairs it with `quotations`: its quoted text, or the place of a quotation never closed, with the citation record it '
    'names without its `id`, or the name where it names no citation of its block. The ledger also counts, each in the '
    'container it stands in and with every citation record\'s `id` left out: every record carrying `epistemic` and every '
    'figure of `diagrams` whole, and the hero\'s `figure` member, as figure elements; every element of kind `code` without '
    'its `id` and `language`, as code excerpts; each section\'s and deep dive\'s `disposition`; each entry of `unresolved` '
    'without its `id` and `question`; each clarification without its `id`; and, in the container `example`, the running '
    'example of a draft that carries one, as its steps in order, each step as the claim atoms of the one block it names (the '
    'block\'s marking and its citation records without their `id`, sorted) or as unresolved where it names no block or more '
    'than one, with the set of section identities its `passesBy` entries name; the example\'s `title`, each entry\'s `reason` '
    'and the identity a step names are left out.')

COMPARE = (
    'Two revisions SHALL compare equal exactly when, in every container, both hold the same citations, each with the '
    'same set of markings, the same counts of uncited Unknown and judgement blocks, the same quotation atoms, and the '
    'same counted values with the same counts. Every difference SHALL be reported, container by container in code-unit '
    'order of their names; within a container, first the claim atoms by citation, then the uncited counts, then the '
    'quotations, then the figure elements, code excerpts, dispositions, unresolved entries, clarifications and the running '
    'example: a citation '
    'one revision\'s container holds and the other\'s does not, named added or removed with the markings it carries; a '
    'citation whose set of markings differs, named by each of `label`, `basis`, `judgement` and `unknown` whose set of '
    'values differs, with both sets, or, where no one member\'s set differs and the markings still differ, as `marking`; '
    'an uncited Unknown or judgement marking both revisions carry in a different number of blocks, as `unknown` or '
    '`judgement`; the quotation atoms one revision\'s container holds and the other\'s does not, as `quotation`; and the '
    'counted values that differ in count, as `figure`, `excerpt`, `disposition`, `unresolved`, `clarification` and '
    '`example`. So a '
    'rewording of a block\'s prose outside its quotations or of an unresolved question, a renamed block, citation, code '
    'excerpt or unresolved identity, a reordering of blocks within a container, a merge of two blocks of one container '
    'into one that carries both citation lists, and the split of one block into two that carry its citations between '
    'them compare equal; and a citation added, dropped or changed in its path or lines, a label, basis, judgement mark or '
    'Unknown reason changed, one of two alike uncited Unknowns or judgements removed, a quoted character changed or a '
    'quotation named to another citation, a claim or code excerpt moved to another container, and any change to a figure '
    'element, code excerpt, disposition, unresolved entry or clarification, its wording included, and a running example '
    'whose steps are reordered, name another block or name a block whose evidence or marking changed, or that passes by '
    'another section, are each reported. The '
    'ledger compares evidence and marking, never meaning: a rewording that changes what a block asserts, or bounds it by '
    'another `scope`, while keeping its citations and markings, and the removal of a cited block whose every atom another '
    'block of the same container carries, compare equal, and the fidelity review judges them. In this version no command, '
    'step or record runs the comparison: check\'s findings, its records, the rendered pages, `machine.json` and the brief '
    f'are exactly those of version {PRED_VERSION}, and the provider mode is unchanged.')

lines[at[0] + 1:at[0] + 1] = ['', LEDGER, '', COMPARE]
text = '\n'.join(lines)

assert text.endswith('\n'), 'the predecessor ends with a newline'
text = text + ('\n#### Scenario: A change of how claims read compares equal\n\n'
    '- **WHEN** a draft passes check whose section `s1` holds Inferred blocks `p1`, citing lines 2 to 3 of the file a.c with one '
    'quotation from it, and `p2`, citing line 2 of the file b.md, and a second revision differs from it only in that `p1`\'s '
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
    'a node label of a figure changes; a code excerpt\'s citation ends one line later; `s1`\'s disposition changes from '
    'unresolved to omitted; and an entry of `unresolved` is deleted\n'
    '- **THEN** each comparison reports at least one difference, in field `citation`, `label`, `judgement`, `unknown`, '
    '`basis`, `quotation`, `figure`, `excerpt`, `disposition` and `unresolved` respectively, the first naming the citation '
    'removed and the citation added, and the second `label` changed from `inferred` to `unknown` for `p2`\'s citation\n'
    '- **AND** a revision that deletes one of two Unknown blocks of `s1` that cite nothing and give the same reason reports '
    '`unknown` removed\n'
    '- **AND** the comparison of a revision that moves `p2` to section `s2` reports its citation removed from `s1` and '
    'added to `s2`\n'
    '\n#### Scenario: The comparison reads only the two drafts\n\n'
    '- **WHEN** the claim ledgers of two revisions are compared\n'
    '- **THEN** the comparison reads no file, repository, network or model, and the same two revisions give the same '
    'differences in the same order every time\n'
    '\n#### Scenario: The ledger reads an analogy and the running example\n\n'
    '- **WHEN** a v22 draft whose section `why` holds the paragraph `e1`, citing line 1 of the file a.c, and whose section '
    '`store` holds the paragraph `e2`, citing line 2 of the file b.md, and the analogy `a1`, whose likeness `l1` is '
    'non-normative and whose limit `m1` is Inferred and cites lines 5 to 6 of the file store.c, carries `example` with the '
    'steps `["e1", "e2"]`, and is compared with revisions that each make one change: `l1` and '
    '`m1` are reworded; `a1`, `m1` and `e2` are renamed, with the steps that name them; the example\'s title and a '
    '`passesBy` reason are reworded; `m1`\'s citation ends at line 7; `m1` carries the judgement mark; the steps are '
    '`["e2", "e1"]`; `passesBy` names a further section; and `e2`\'s citation ends at line 3\n'
    '- **THEN** the first three revisions compare equal\n'
    '- **AND** the fourth reports `m1`\'s citation removed from `sections/store` and the new one added, the fifth reports '
    '`judgement` changed for that citation, the sixth and the seventh each report `example` changed, and the eighth reports '
    '`example` changed as well as `e2`\'s citation removed from `sections/store` and the new one added\n'
    '\n#### Scenario: Nothing runs the comparison yet\n\n'
    f'- **WHEN** a local-agent run is checked and rendered from version {V}\n'
    f'- **THEN** its findings, its check records, its pages, `machine.json` and its brief are byte for byte those of version '
    f'{PRED_VERSION}\n'
    '- **AND** the provider golden\'s bytes are unchanged\n')

assert '2.NN' not in text
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(text, encoding='utf-8')
print('ok', len(src.split('\n')), len(text.split('\n')), len(text.encode()) - len(src.encode()))
