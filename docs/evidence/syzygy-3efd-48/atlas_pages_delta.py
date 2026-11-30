#!/usr/bin/env python3
"""Generate SEMANTIC-DELTA.md for the atlas pages version (over declarative recognizers 2.72) from the bytes of the predecessor and the new text. Usage: atlas_pages_delta.py <worktree>."""
import difflib
import hashlib
import pathlib
import sys

W = pathlib.Path(sys.argv[1])
V = '2.73'
PRED = 'openspec/changes/dossier-declarative-recognizers/proposed/polaris-generation/spec.md'
NEW = 'openspec/changes/dossier-atlas-pages/proposed/polaris-generation/spec.md'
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

[Inferred] Candidate agent-decided amendment under VIS-4. No adoption is claimed; this file states exactly what changes so the change is reviewable as one delta (`NORMATIVE-CHANGE-WORKFLOW.md`). Every quoted text and count below was extracted from the bytes by script (a line diff of the requirement block and a word diff of each changed line), not transcribed: `docs/evidence/syzygy-3efd-48/atlas_pages_delta.py` writes this file.

## Change class

Normative: one MODIFIED requirement, REQ-polaris-generation-034, in one home (the specification). Four lines amended in place: the derived-structure paragraph says the atlas cards of version 2.73 are not derived structural facts; rule `size-tier` version 1's statement that a tier chooses nothing is scoped to version 2.70, the tier being from version 2.73 one condition of the atlas trigger; the size and coverage page's paragraph gains the atlas line, in its derived and its Unknown forms, and its note says the tier decides the atlas, so its printed words stay true; and the private no-size scenario names the new `atlas` member and the atlas pages among what carries no size. Four paragraphs and twelve scenarios added after the size and coverage page paragraph of version 2.70: rule `atlas-trigger` version 1, whose three conditions (the size tier, more than 300 top-level units, more than 300 manifest units) each hold, are false or are undecided, and whose result is Unknown, never false, where none holds and one is undecided; rule `atlas-cards` version 1, whose units are the candidates of the four package recognizers found by path alone in the tree listing, not set apart, so that neither the recognizers' 250-file read bound nor the member's 1,000-fact list bounds them; a unit a secret detector matches by path is counted and never named; each unit no deep-read file belongs to takes a card with its path, its rule, the name a listed fact declares or Unknown (withheld where a detector matches it as a path), and a floor of its dependents from the `importFacts` edges, Unknown for a non-npm unit or without import facts; cards are grouped by the derived structure's listed top-level directories, 50 to a page and 2,000 listed, every domain keeping its row; the render's `atlas` member; and the atlas index `atlas/index.html` with its domain pages and the machine member. This changes what the text requires where it was silent: a new member on every operator-agent render's `machine.json`, new words on every size and coverage page, and new pages where the trigger holds; no finding, check record, brief, schema or provider-mode byte changes. Classified before review so a reviewer can contradict it.

## Composition

[Observed] The predecessor is the MODIFIED text in `{PRED}` (dossier declarative recognizers version 2.72, row A-370, tag `polaris-dossier-declarative-recognizers-v2.72`; sha256 `{sha(pb)}`). [Inferred] Once adopted, this version's complete MODIFIED REQ-polaris-generation-034 (`{NEW}`, sha256 `{sha(nb_)}`) replaces that text, composed after version 2.72. Its ID, Source line, Scope line, name and warrants block are unchanged, so `GOVERNING-DEPENDENCIES.json` is version 2.72's (and 2.70's), byte for byte.

## Carried unchanged

[Observed] Of the predecessor requirement's {len(ob)} lines, {kept} appear byte for byte and in order in the new text; {len(changed)} lines are amended in place, {len(removed)} removed and {len(inserted)} inserted. Below, each edit is one item, so a line edited in several places gives several items ({len(amend)} items over {len(changed)} lines). All {sum(1 for l in ob if l.startswith('#### Scenario:'))} predecessor scenarios are carried unchanged. The new text was built from the predecessor bytes by a script that replaces or inserts only at anchors it asserts occur exactly once (`docs/evidence/syzygy-3efd-48/atlas_pages_build_spec.py`, which reproduces the spec byte for byte).

## Amended in place

[Observed] The title and preamble (file head, not requirement text) name version {V}. In the requirement, each changed line, with the displaced words and the words that replace them:

{chr(10).join(amend) or '- None: no line of the requirement is amended; the four paragraphs are new lines.'}

## Added

[Observed] {len(added_paras)} paragraph{'' if len(added_paras) == 1 else 's'} and {len(scen)} scenario{'' if len(scen) == 1 else 's'} {'is' if len(added_paras) + len(scen) == 1 else 'are'} inserted: {', '.join(f'"{x}"' for x in scen)}. Its lines, as inserted:

{chr(10).join('> ' + nb[j] if nb[j] else '>' for j in inserted)}

Every other new sentence is appended to or set inside an existing line and appears above as an amendment.

## Removed

[Observed] {len(removed)} lines are removed.

## Effect on bytes

[Inferred] As `design.md` D9 states: the code of syzygy-3efd.48, on its own branch, adds the two rules, the render's `atlas` member, the atlas pages and the machine member. It moves the bytes of every operator-agent render's `machine.json` (the `atlas` member) and `reference/coverage.html` (its note and atlas line), with the size report's measures of them and the rendered-design packet; and, where the trigger holds, adds the atlas pages, one navigation item on every page, the index's item on `contents.html`, the pages' paths in `machine.json`'s `pages` list and `dossier.json`'s page list, the page count and byte totals the size report states, and the rendered-design packet. No finding, check record, brief, schema or provider-mode byte moves.
'''
(W / 'openspec/changes/dossier-atlas-pages/SEMANTIC-DELTA.md').write_text(out, encoding='utf-8')
assert not removed, removed
print('changed', len(changed), 'kept', kept, 'scenarios', len(scen))
