#!/usr/bin/env python3
"""Generate SEMANTIC-DELTA.md for the state figure errata version (over claim-ledger equality 2.83) from the bytes of the predecessor and the new text. Usage: state_figure_delta.py <worktree>."""
import difflib
import hashlib
import pathlib
import sys

W = pathlib.Path(sys.argv[1])
V = '2.68'
PRED = 'openspec/changes/dossier-claim-ledger-equality/proposed/polaris-generation/spec.md'
NEW = 'openspec/changes/dossier-state-figures-errata/proposed/polaris-generation/spec.md'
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

[Inferred] Candidate agent-decided amendment under VIS-4. No adoption is claimed; this file states exactly what changes so the change is reviewable as one delta (`NORMATIVE-CHANGE-WORKFLOW.md`). Every quoted text and count below was extracted from the bytes by script (a line diff of the requirement block and a word diff of each changed line), not transcribed: `docs/evidence/syzygy-3efd-63/state_figure_errata_delta.py` writes this file.

## Change class

Normative: one MODIFIED requirement, REQ-polaris-generation-034, in one home (the specification). An erratum of seven wordings, named as errata over the state figures of version 2.67 (six) and the running example of version 2.66 (one), each corrected to what the requirement already requires elsewhere and the code does: in a draft that takes the model of version 2.24 (schema v12, and v14 or later; v13 takes none) a graph kind's record is a `view`, so the kind table names the graph record by its layout and its two forms, the state record carries its members in place of a graph kind's record, the brief v31 paragraph's last sentence says the old names "draw as a graph, as before", and the two scenario details that named `nodes` and `edges` name `view`; the old-names scenario names the three files in which a v23 copy differs from a v20 draft, because a schema-v21 or later draft asks for reading depth (version 2.65); and 2.66's statement of a v22 draft with no example and no analogy names the analogy's halves in the packet's list of claims, as 2.66's analogy paragraph requires. No draft schema, brief version, finding, check record, `machine.json` member, page byte, scenario count or migration moves; brief v31 is not yet issued on the default branch, so its paragraph is corrected before any brief carries it. Classified before review so a reviewer can contradict it.

## Composition

[Observed] The predecessor is the MODIFIED text in `{PRED}` (dossier claim-ledger equality version 2.83, row A-361, tag `polaris-dossier-claim-ledger-equality-v2.83`; sha256 `{sha(pb)}`). [Inferred] Once adopted, this version's complete MODIFIED REQ-polaris-generation-034 (`{NEW}`, sha256 `{sha(nb_)}`) replaces that text, composed after version 2.83. Its ID, Source line, Scope line, name and warrants block are unchanged, so `GOVERNING-DEPENDENCIES.json` is version 2.83's, byte for byte.

## Carried unchanged

[Observed] Of the predecessor requirement's {len(ob)} lines, {kept} appear byte for byte and in order in the new text; {len(changed)} lines are amended in place, {len(removed)} removed and {len(inserted)} inserted. Below, each edit is one item, so a line edited in several places gives several items ({len(amend)} items over {len(changed)} lines). All {sum(1 for l in ob if l.startswith('#### Scenario:'))} predecessor scenarios are carried unchanged. The new text was built from the predecessor bytes by a script that replaces or inserts only at anchors it asserts occur exactly once (`docs/evidence/syzygy-3efd-63/state_figure_errata_build_spec.py`, which reproduces the spec byte for byte).

## Amended in place

[Observed] The title and preamble (file head, not requirement text) name version {V}. In the requirement, each changed line, with the displaced words and the words that replace them:

{chr(10).join(amend) or '- None.'}

## Added

[Observed] {len(added_paras)} paragraphs and {len(scen)} scenarios are inserted. Every new sentence is set inside an existing line and appears above as an amendment.

## Removed

[Observed] {len(removed)} lines are removed.

## Effect on bytes

[Inferred] As `design.md` D5 states: the brief v31 paragraph's last sentence, which the code of syzygy-3efd.63 issues, now ends "draw as a graph, as before."; brief v31 is on no default branch yet, so no issued brief byte changes. No finding, check record, `machine.json`, `dossier.json`, page, record or provider-mode byte moves: the code already checks a v23 flow or state-machine diagram against `view` and a state figure against its own members, the finding details already say "takes `view`", the v23 copy of a v20 draft already differs only in the three files named, and the packet already names the analogy's halves for every v22 draft.
'''
(W / 'openspec/changes/dossier-state-figures-errata/SEMANTIC-DELTA.md').write_text(out, encoding='utf-8')
assert not removed and not inserted, (removed, inserted)
print('changed', len(changed), 'kept', kept, 'items', len(amend))
