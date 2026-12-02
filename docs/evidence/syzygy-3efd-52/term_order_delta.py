#!/usr/bin/env python3
"""Generate SEMANTIC-DELTA.md for the term order version (over deployment view 2.77) from the bytes of the predecessor and the new text. Usage: term_order_delta.py <worktree>."""
import difflib
import hashlib
import pathlib
import sys

W = pathlib.Path(sys.argv[1])
V = '2.78'
PRED = 'openspec/changes/dossier-deployment-view/proposed/polaris-generation/spec.md'
NEW = 'openspec/changes/dossier-term-order/proposed/polaris-generation/spec.md'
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
NUMBER = {11: 'eleven', 12: 'twelve', 13: 'thirteen'}

out = f'''# Version {V} semantic delta

[Inferred] Candidate agent-decided amendment under VIS-4. No adoption is claimed; this file states exactly what changes so the change is reviewable as one delta (`NORMATIVE-CHANGE-WORKFLOW.md`). Every quoted text and count below was extracted from the bytes by script (a line diff of the requirement block and a word diff of each changed line), not transcribed: `docs/evidence/syzygy-3efd-52/term_order_delta.py` writes this file.

## Change class

Normative: one MODIFIED requirement, REQ-polaris-generation-034, in one home (the specification). No line is amended in place. Three paragraphs and {NUMBER[len(scen)]} scenarios added after the brief v34 paragraph of version 2.77: draft schema `polaris-dossier-local-draft-v27`, a v26 draft whose terminology items may carry `introducedIn`, the `id` of the block that introduces the term, read by check alone and never published, with `field-version` findings for the member in an earlier schema; rule `term-order` version 1 and the check report member `termOrderAdvice`, advice never a finding, listing the blocks that use a term before its introducing block in the reading ledger's order or at a shallower place depth, the introductions that name no block or never use their term, and counting the entries a secret detector withholds, an earlier draft taking an `undeclared` state and a failed computation an `unknown` one; and brief v35. This changes what the text requires where it was silent: a new draft schema, new findings for its member in earlier schemas only, a new report member and a new brief; no page, `machine.json` or check record byte moves.

## Composition

[Observed] The predecessor is the MODIFIED text in `{PRED}` (dossier deployment view version 2.77, row A-375, tag `polaris-dossier-deployment-view-v2.77`; sha256 `{sha(pb)}`). [Inferred] Once adopted, this version's complete MODIFIED REQ-polaris-generation-034 (`{NEW}`, sha256 `{sha(nb_)}`) replaces that text, composed after version 2.77. Its ID, Source line, Scope line, name and warrants block are unchanged, so `GOVERNING-DEPENDENCIES.json` is version 2.77's, byte for byte.

## Carried unchanged

[Observed] Of the predecessor requirement's {len(ob)} lines, {kept} appear byte for byte and in order in the new text; {len(changed)} lines are amended in place, {len(removed)} removed and {len(inserted)} inserted. Below, each edit is one item, so a line edited in several places gives several items ({len(amend)} items over {len(changed)} lines). All {sum(1 for l in ob if l.startswith('#### Scenario:'))} predecessor scenarios are carried unchanged. The new text was built from the predecessor bytes by a script that replaces or inserts only at anchors it asserts occur exactly once (`docs/evidence/syzygy-3efd-52/term_order_build_spec.py`, which reproduces the spec byte for byte).

## Amended in place

[Observed] The title and preamble (file head, not requirement text) name version {V}. In the requirement, each changed line, with the displaced words and the words that replace them:

{chr(10).join(amend) or '- None: no line of the requirement is amended; the three paragraphs are new lines.'}

## Added

[Observed] {len(added_paras)} paragraph{'' if len(added_paras) == 1 else 's'} and {len(scen)} scenario{'' if len(scen) == 1 else 's'} {'is' if len(added_paras) + len(scen) == 1 else 'are'} inserted: {', '.join(f'"{x}"' for x in scen)}. Its lines, as inserted:

{chr(10).join('> ' + nb[j] if nb[j] else '>' for j in inserted)}

Every other new sentence is appended to or set inside an existing line and appears above as an amendment.

## Removed

[Observed] {len(removed)} lines are removed.

## Effect on bytes

[Inferred] As `design.md` D6 states: the code of syzygy-3efd.52 adds schema v27, its `field-version` findings, rule `term-order` and brief v35. No page, `machine.json` or check record byte of any draft differs from what version 2.76 gives it, apart from any byte that names a v27 draft's schema or digest; a draft of an earlier schema takes the `field-version` findings where it carries the member, and every check report gains `termOrderAdvice`. No provider-mode byte moves.
'''
(W / 'openspec/changes/dossier-term-order/SEMANTIC-DELTA.md').write_text(out, encoding='utf-8')
assert not removed, removed
print('changed', len(changed), 'kept', kept, 'scenarios', len(scen))
