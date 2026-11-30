#!/usr/bin/env python3
"""Generate SEMANTIC-DELTA.md for the page views version (over atlas pages 2.73) from the bytes of the predecessor and the new text. Usage: page_views_delta.py <worktree>."""
import difflib
import hashlib
import pathlib
import sys

W = pathlib.Path(sys.argv[1])
V = '2.74'
PRED = 'openspec/changes/dossier-atlas-pages/proposed/polaris-generation/spec.md'
NEW = 'openspec/changes/dossier-page-views/proposed/polaris-generation/spec.md'
pb, nb_ = (W / PRED).read_bytes(), (W / NEW).read_bytes()
old, new = pb.decode('utf-8').split('\n'), nb_.decode('utf-8').split('\n')


def body(lines):
    start = next(i for i, line in enumerate(lines) if line.startswith('### Requirement:'))
    return lines[start:]


ob, nb = body(old), body(new)
sm = difflib.SequenceMatcher(a=ob, b=nb, autojunk=False)
kept = sum(b.size for b in sm.get_matching_blocks())
changed, removed, inserted = [], [], []

for tag, i1, i2, j1, j2 in sm.get_opcodes():
    if tag == 'replace' and i2 - i1 == j2 - j1:
        changed += list(zip(range(i1, i2), range(j1, j2)))
    elif tag == 'replace' and i2 - i1 < j2 - j1:
        # A line amended in place with new lines after it: the old lines pair with the first new ones.
        changed += list(zip(range(i1, i2), range(j1, j1 + (i2 - i1))))
        inserted += list(range(j1 + (i2 - i1), j2))
    elif tag == 'replace':
        removed += list(range(i1, i2))
        inserted += list(range(j1, j2))
    elif tag == 'delete':
        removed += list(range(i1, i2))
    elif tag == 'insert':
        inserted += list(range(j1, j2))

amend = []
for i, j in changed:
    a, b = ob[i].split(' '), nb[j].split(' ')
    w = difflib.SequenceMatcher(a=a, b=b, autojunk=False)
    for tag, a1, a2, b1, b2 in w.get_opcodes():
        if tag == 'equal':
            continue
        lead = ' '.join(a[max(0, a1 - 6):a1])
        if tag == 'insert':
            amend.append(f'- After "…{lead}": inserted "{" ".join(b[b1:b2])}".')
        else:
            amend.append(f'- After "…{lead}": displaced "{" ".join(a[a1:a2])}"; now "{" ".join(b[b1:b2])}".')

added_paras = [nb[j] for j in inserted if nb[j].strip() and not nb[j].startswith('#### Scenario:') and not nb[j].startswith('- **')]
scen = [nb[j][len('#### Scenario: '):] for j in inserted if nb[j].startswith('#### Scenario:')]
sha = lambda b: hashlib.sha256(b).hexdigest()
# The inserted lines as runs, each with the line it follows (R-VIEWS-SPEC-1 note 11): a run is a maximal set of consecutive new lines.
runs = []
for j in inserted:
    if runs and runs[-1][-1] == j - 1:
        runs[-1].append(j)
    else:
        runs.append([j])


def site(k, run):
    # The nearest line above the run that is not blank, so a run that follows a blank line is placed by its text.
    at = next(i for i in range(run[0] - 1, -1, -1) if nb[i].strip())
    words = ' '.join(nb[at].split(' ')[:16])
    return (f'### Insertion site {k + 1} of {len(runs)}: after requirement line {at + 1}, which begins "{words}"'
            f' ({len(run)} lines)')

out = f'''# Version {V} semantic delta

[Inferred] Candidate agent-decided amendment under VIS-4. No adoption is claimed; this file states exactly what changes so the change is reviewable as one delta (`NORMATIVE-CHANGE-WORKFLOW.md`). Every quoted text and count below was extracted from the bytes by script (a line diff of the requirement block and a word diff of each changed line), not transcribed: `docs/evidence/syzygy-3efd-41/page_views_delta.py` writes this file.

## Change class

Normative: one MODIFIED requirement, REQ-polaris-generation-034, in one home (the specification). No line amended in place. Six paragraphs added after the paragraph that keeps a schema-v22 or earlier draft as version 2.66 checks and renders it, and eleven scenarios added last: draft schema `polaris-dossier-local-draft-v24`, which requires a `question` on every diagram and a `pageType` on every section and deep dive and admits `viewOmitted` on them, each a string, the two texts bounded as a figure plan entry's question is; page-view table `polaris-dossier-page-views-v1`, six page types and the figure kinds of the view each owes, the overview's hero left to version 2.20; the `figure-question` and `page-view` repair findings and their details and order, a page that owes a view passing without one only with a `viewOmitted`, and the `field-version` findings an earlier schema takes for the three members; the question printed in every figure's caption as a `figure-question` span, screened as the title is, with one stylesheet rule on a page that holds one, `pageType` and `viewOmitted` never published; brief v32; and earlier schemas and the provider mode unchanged. This changes what the text requires where it was silent: new findings, a new schema and brief, and new caption bytes for a v24 draft alone; no byte of a v23 or earlier draft's check or render, and no provider-mode byte, changes. Classified before review so a reviewer can contradict it.

## Composition

[Observed] The predecessor is the MODIFIED text in `{PRED}` (dossier atlas pages version 2.73, row A-371, tag `polaris-dossier-atlas-pages-v2.73`; sha256 `{sha(pb)}`). [Inferred] Once adopted, this version's complete MODIFIED REQ-polaris-generation-034 (`{NEW}`, sha256 `{sha(nb_)}`) replaces that text, composed after version 2.73. Its ID, Source line, Scope line, name and warrants block are unchanged, so `GOVERNING-DEPENDENCIES.json` is version 2.73's, byte for byte.

## Carried unchanged

[Observed] Of the predecessor requirement's {len(ob)} lines, {kept} appear byte for byte and in order in the new text; {len(changed)} lines are amended in place, {len(removed)} removed and {len(inserted)} inserted. Below, each edit is one item, so a line edited in several places gives several items ({len(amend)} items over {len(changed)} lines). All {sum(1 for l in ob if l.startswith('#### Scenario:'))} predecessor scenarios are carried unchanged. The new text was built from the predecessor bytes by a script that replaces or inserts only at anchors it asserts occur exactly once (`docs/evidence/syzygy-3efd-41/page_views_build_spec.py`, which reproduces the spec byte for byte).

## Amended in place

[Observed] The title and preamble (file head, not requirement text) name version {V}. In the requirement, each changed line, with the displaced words and the words that replace them:

{chr(10).join(amend) or '- None: no line of the requirement is amended; the six paragraphs are new lines.'}

## Added

[Observed] {len(added_paras)} paragraph{'' if len(added_paras) == 1 else 's'} and {len(scen)} scenario{'' if len(scen) == 1 else 's'} {'is' if len(added_paras) + len(scen) == 1 else 'are'} inserted: {', '.join(f'"{x}"' for x in scen)}. They are inserted at {len(runs)} site{'' if len(runs) == 1 else 's'}, each below with the line it follows (requirement lines counted from the `### Requirement:` line as line 1), and its lines as inserted:

{(chr(10) * 2).join(site(k, run) + chr(10) * 2 + chr(10).join('> ' + nb[j] if nb[j] else '>' for j in run) for k, run in enumerate(runs))}

Every other new sentence is appended to or set inside an existing line and appears above as an amendment.

## Removed

[Observed] {len(removed)} lines are removed.

## Effect on bytes

[Inferred] As `design.md` D7 states: the code of syzygy-3efd.41, on its own branch, adds schema v24 and brief v32, the page-view table as frozen data, the `figure-question`, `page-view` and `field-version` findings, and the caption span, the fixed questions of the figures Syzygy draws itself, and their rule. It moves the bytes of a v24 draft's check and render alone: the issued brief and schema document, the findings, and each figure's caption on a page with one, with the page's one rule. No byte of a v23 or earlier draft's findings, pages, `machine.json` or records moves, and no provider-mode byte moves.
'''
(W / 'openspec/changes/dossier-page-views/SEMANTIC-DELTA.md').write_text(out, encoding='utf-8')
assert not removed, removed
print('changed', len(changed), 'kept', kept, 'scenarios', len(scen))
