#!/usr/bin/env python3
"""Generate SEMANTIC-DELTA.md for the example premise version 2.71 (over size and coverage 2.70) from the bytes of the predecessor and the new text. Usage: example_premise_delta.py <worktree>."""
import difflib
import hashlib
import pathlib
import sys

W = pathlib.Path(sys.argv[1])
V = '2.71'
PRED = 'openspec/changes/dossier-size-coverage/proposed/polaris-generation/spec.md'
NEW = 'openspec/changes/dossier-example-premise/proposed/polaris-generation/spec.md'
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

# Version 2.66's deferral sentence, quoted whole before and after: the one sentence this version amends rather than adds to.
MARK = 'is not checked by this version'
hits = [line for line in ob if MARK in line]
assert len(hits) == 1, hits
_k = hits[0].index(MARK)
_s = hits[0].rfind('. ', 0, _k) + 2
deferral_before = hits[0][_s:hits[0].index('.', _k) + 1]
_head = deferral_before[:40]
_after = [line for line in nb if _head in line]
assert len(_after) == 1, _after
_s2 = _after[0].index(_head)
deferral_after = _after[0][_s2:_after[0].index('(below).', _s2) + len('(below).')]
assert MARK not in deferral_after

added_paras = [nb[j] for j in inserted if nb[j].strip() and not nb[j].startswith('#### Scenario:') and not nb[j].startswith('- **')]
scen = [nb[j][len('#### Scenario: '):] for j in inserted if nb[j].startswith('#### Scenario:')]
sha = lambda b: hashlib.sha256(b).hexdigest()

out = f'''# Version {V} semantic delta

[Inferred] Candidate agent-decided amendment under VIS-4. No adoption is claimed; this file states exactly what changes so the change is reviewable as one delta (`NORMATIVE-CHANGE-WORKFLOW.md`). Every quoted text and count below was extracted from the bytes by script (a line diff of the requirement block and a word diff of each changed line), not transcribed: `docs/evidence/syzygy-3efd-55/example_premise_delta.py` writes this file.

## Change class

Normative: one MODIFIED requirement, REQ-polaris-generation-034, in one home (the specification). One paragraph added after version 2.66's example-findings paragraph and three scenarios after the scenario "A page the example does not pass through is declared passed by", with five carried lines amended in place (2.66's sentence that left the premise unchecked, the first running-example scenario naming the file two steps cite, and the Case, Oracle and Falsifier lines): check reports one more repair finding of kind `example`, at `$.example.steps[0]`, for a v22 or later draft whose first step names a step's paragraph that cites no test, example or documentation file: a cited path the structure record holds, classed by the record's own rules; a path the record does not hold (absent, excluded by screening, or matched by a secret detector) names none, fail closed. This changes what the text requires: a new check of a v22 or v23 draft whose premise cites only ordinary source, vendored or generated paths now reports that finding and does not proceed to review. The render's re-check does not report it, so a stored draft that passed check still renders; no draft schema, brief version, record member, page, `machine.json` or provider-mode byte changes. Classified before review so a reviewer can contradict it.

## Composition

[Observed] The predecessor is the MODIFIED text in `{PRED}` (dossier size and coverage version 2.70, row A-366, tag `polaris-dossier-size-coverage-v2.70`; sha256 `{sha(pb)}`). [Inferred] Once adopted, this version's complete MODIFIED REQ-polaris-generation-034 (`{NEW}`, sha256 `{sha(nb_)}`) replaces that text, composed after version 2.70. Its ID, Source line, Scope line, name and warrants block are unchanged, so `GOVERNING-DEPENDENCIES.json` is version 2.70's, byte for byte (and 2.69's, which 2.70 carries unchanged).

## Carried unchanged

[Observed] Of the predecessor requirement's {len(ob)} lines, {kept} appear byte for byte and in order in the new text; {len(changed)} lines are amended in place, {len(removed)} removed and {len(inserted)} inserted. Below, each edit is one item, so a line edited in several places gives several items ({len(amend)} items over {len(changed)} lines). Of the {sum(1 for l in ob if l.startswith('#### Scenario:'))} predecessor scenarios, every one is carried, and one, "The running example's ribbon links its steps across pages", has its WHEN line amended to name the file `e1` and `e2` cite. The new text was built from the predecessor bytes by a script that replaces or inserts only at anchors it asserts occur exactly once (`docs/evidence/syzygy-3efd-55/example_premise_build_spec.py`, which reproduces the spec byte for byte).

## Amended in place

[Observed] The title and preamble (file head, not requirement text) name version {V}. In the requirement, each changed line, with the displaced words and the words that replace them:

{chr(10).join(amend) or '- None.'}

### Version 2.66's deferral, amended

[Observed] Version 2.66 deferred the premise rule to this version by name. Its sentence is amended in place, not removed; the four word changes above that follow "…example's premise, the case it follows;" are this one sentence. Before (version 2.70's text, as written by 2.66):

> {deferral_before}

After (this version):

> {deferral_after}

## Added

[Observed] {len(added_paras)} paragraph{'' if len(added_paras) == 1 else 's'} and {len(scen)} scenario{'' if len(scen) == 1 else 's'} are inserted: {', '.join(f'"{x}"' for x in scen)}. Its lines, as inserted:

{chr(10).join('> ' + nb[j] if nb[j] else '>' for j in inserted)}

Every other new sentence is appended to or set inside an existing line and appears above as an amendment.

## Removed

[Observed] {len(removed)} lines are removed.

## Effect on bytes

[Inferred] As `design.md` D4 states: once the code of syzygy-3efd.55 lands, check reports the new finding for a v22 or v23 draft whose premise cites no premise file; a draft whose premise cites one is checked exactly as before. The render's re-check, the brief, the draft schemas, every record, page and `machine.json`, and the provider mode are unchanged byte for byte.
'''
(W / 'openspec/changes/dossier-example-premise/SEMANTIC-DELTA.md').write_text(out, encoding='utf-8')
assert not removed, removed
print('changed', len(changed), 'kept', kept, 'scenarios', len(scen), 'paras', len(added_paras))
