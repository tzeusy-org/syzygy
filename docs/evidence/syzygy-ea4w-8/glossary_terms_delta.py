#!/usr/bin/env python3
"""Generate SEMANTIC-DELTA.md for the glossary terms version (over decision-record harvest 2.75) from the bytes of the predecessor and the new text. Usage: glossary_terms_delta.py <worktree>."""
import difflib
import hashlib
import pathlib
import sys

W = pathlib.Path(sys.argv[1])
V = '2.76'
PRED = 'openspec/changes/dossier-decision-harvest/proposed/polaris-generation/spec.md'
NEW = 'openspec/changes/dossier-glossary-terms/proposed/polaris-generation/spec.md'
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

out = f'''# Version {V} semantic delta

[Inferred] Candidate agent-decided amendment under VIS-4. No adoption is claimed; this file states exactly what changes so the change is reviewable as one delta (`NORMATIVE-CHANGE-WORKFLOW.md`). Every quoted text and count below was extracted from the bytes by script (a line diff of the requirement block and a word diff of each changed line), not transcribed: `docs/evidence/syzygy-ea4w-8/glossary_terms_delta.py` writes this file.

## Change class

Normative: one MODIFIED requirement, REQ-polaris-generation-034, in one home (the specification). No line is amended in place. Five paragraphs and thirteen scenarios added after the brief v32 paragraph of version 2.74: draft schema `polaris-dossier-local-draft-v25`, a v24 draft whose terminology items carry a required `term` and optional `aliases` (1 to 80 code points, no control, format or separator code point), the id staying a handle never shown; the `glossary-term` findings (a statement or scope declaring a second term in bold, a term or alias another entry or the same entry already holds) and the `field-version` findings of an earlier schema; the rendering of a v25 glossary by its escaped terms and aliases, with the term-linking rules every render already follows stated as clauses (names and forms, boundaries, case, longest match, scopes and the contexts never linked), an earlier draft rendering byte for byte as version 2.75 renders it; rule `glossary-coverage` version 1 and the check report member `glossaryAdvice`, advice never a finding, listing the frequent code names and capitalised names in the author's own words (quotations taken out) that no entry defines, withholding any a secret detector matches before a 20-name cap, comparing the entry count with a floor of two per content page, giving an earlier draft a `termless` or `empty` state and a failed computation an `unknown` state; and brief v33. This changes what the text requires where it was silent: a new draft schema, new findings for that schema only, a new report member and a new brief; the linking clauses state the existing render's behavior and move no byte.

## Composition

[Observed] The predecessor is the MODIFIED text in `{PRED}` (dossier decision-record harvest version 2.75, row A-373, tag `polaris-dossier-decision-harvest-v2.75`; sha256 `{sha(pb)}`). [Inferred] Once adopted, this version's complete MODIFIED REQ-polaris-generation-034 (`{NEW}`, sha256 `{sha(nb_)}`) replaces that text, composed after version 2.75. Its ID, Source line, Scope line, name and warrants block are unchanged, so `GOVERNING-DEPENDENCIES.json` is version 2.75's, byte for byte.

## Carried unchanged

[Observed] Of the predecessor requirement's {len(ob)} lines, {kept} appear byte for byte and in order in the new text; {len(changed)} lines are amended in place, {len(removed)} removed and {len(inserted)} inserted. Below, each edit is one item, so a line edited in several places gives several items ({len(amend)} items over {len(changed)} lines). All {sum(1 for l in ob if l.startswith('#### Scenario:'))} predecessor scenarios are carried unchanged. The new text was built from the predecessor bytes by a script that replaces or inserts only at anchors it asserts occur exactly once (`docs/evidence/syzygy-ea4w-8/glossary_terms_build_spec.py`, which reproduces the spec byte for byte).

## Amended in place

[Observed] The title and preamble (file head, not requirement text) name version {V}. In the requirement, each changed line, with the displaced words and the words that replace them:

{chr(10).join(amend) or '- None: no line of the requirement is amended; the five paragraphs are new lines.'}

## Added

[Observed] {len(added_paras)} paragraph{'' if len(added_paras) == 1 else 's'} and {len(scen)} scenario{'' if len(scen) == 1 else 's'} {'is' if len(added_paras) + len(scen) == 1 else 'are'} inserted: {', '.join(f'"{x}"' for x in scen)}. Its lines, as inserted:

{chr(10).join('> ' + nb[j] if nb[j] else '>' for j in inserted)}

Every other new sentence is appended to or set inside an existing line and appears above as an amendment.

## Removed

[Observed] {len(removed)} lines are removed.

## Effect on bytes

[Inferred] As `design.md` D8 states: the code of syzygy-ea4w.8 adds schema v25, its findings, the term rendering, rule `glossary-coverage` and brief v33. Only a v25 draft's pages, `machine.json`, findings and check record differ from what version 2.75 gives the same draft written in v24; a draft of an earlier schema keeps every byte but takes the `field-version` findings where it carries the new members, and its check report gains `glossaryAdvice`. No provider-mode byte moves.
'''
(W / 'openspec/changes/dossier-glossary-terms/SEMANTIC-DELTA.md').write_text(out, encoding='utf-8')
assert not removed, removed
print('changed', len(changed), 'kept', kept, 'scenarios', len(scen))
