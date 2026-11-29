#!/usr/bin/env python3
"""syzygy-5dhm.35: wire REQ-polaris-generation-034 version 2.83 (claim-ledger equality) into the reconciliation scripts after its
predecessor, reading depth 2.65, by replaying the commit that wired reading depth after HTML figure kinds 2.64.

Usage: claim_ledger_wire_reconciliation.py <worktree> <subject sha256> <F0 dir>
<F0 dir> holds `<name>.F0` and `<name>.F1`: each script as it stood before and after main's merge commit 1f7f1cb43 (the reading depth
wiring, PR #1076), which must equal the worktree's current script. Each line that commit amended gains, right after each segment it
added to a list (a row filter, a record or subject sum, a count scope, a status or index prefix), the claim-ledger equality's item after
the reading depth's; each block it inserted is inserted again after itself, moved one version on (reading depth to claim-ledger
equality, HTML figure kinds to reading depth). Every rename asserts what it reads, and the run stops if the current
scripts are not that commit's bytes. The one fix-up the replay cannot derive, the selftest's bound-subject mutant, which must name a sentence of this version's own, is
applied after, anchored once.
"""
import difflib
import pathlib
import re
import sys

root, subject, base = pathlib.Path(sys.argv[1]), sys.argv[2], pathlib.Path(sys.argv[3])
assert re.fullmatch(r'[0-9a-f]{64}', subject)
PRED_SHA = '7ba83873a0867594cae74564b28760e222a946d78a13b77a83d06f4e5789f06f'

# Order matters: the newer name moves first, through a mark, so the older one can take its place.
MOVES = (
    ('RDEP', '@CU@'), ('rdep', '@CL@'), ('dossier-reading-depth', '@CS@'), ('reading-depth', '@CD@'), ('Reading depth', '@CW@'),
    ('reading depth', '@Cw@'), ('v2.65', '@CV@'), ('2.65', '@Cv@'), ('syzygy-3efd.51', '@CB@'), ('syzygy-3efd-51', '@Cb@'),
    (PRED_SHA, '@CH@'),
    ('HFIG', 'RDEP'), ('hfig', 'rdep'), ('dossier-html-figure-kinds', 'dossier-reading-depth'), ('html-figure-kinds', 'reading-depth'),
    ('HTML figure kinds', 'reading depth'), ('html figure kinds', 'reading depth'), ('v2.64', 'v2.65'), ('2.64', '2.65'),
    ('syzygy-3efd.62', 'syzygy-3efd.51'), ('syzygy-3efd-62', 'syzygy-3efd-51'),
    ('@CU@', 'CLEQ'), ('@CL@', 'cleq'), ('@CS@', 'dossier-claim-ledger-equality'), ('@CD@', 'claim-ledger-equality'),
    ('@CW@', 'Claim-ledger equality'), ('@Cw@', 'claim-ledger equality'), ('@CV@', 'v2.83'), ('@Cv@', '2.83'),
    ('@CB@', 'syzygy-5dhm.35'), ('@Cb@', 'syzygy-5dhm-35'), ('@CH@', subject),
)
# The reading depth wiring's own predecessor hash moves to its place in the claim-ledger copy.
HFIG_SHA_RE = re.compile(r'[0-9a-f]{64}')


def move(text: str) -> str:
    for old, new in MOVES:
        text = text.replace(old, new)
    return text


def replay(name: str) -> str:
    f0 = (base / f'{name}.F0').read_text(encoding='utf-8').split('\n')
    f1 = (base / f'{name}.F1').read_text(encoding='utf-8').split('\n')
    current = (root / f'scripts/{name}.py').read_text(encoding='utf-8').split('\n')
    assert current == f1, f'{name}: the current script is not the reading depth wiring commit'
    out: list[str] = []
    sm = difflib.SequenceMatcher(a=f0, b=f1, autojunk=False)
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == 'equal':
            out += f1[j1:j2]
        elif tag == 'insert' and j2 < len(f1) and 'hfig' in f1[j2]:
            # A chain that runs newest first (the census sentences, each stating the total as of its own version): the reading depth
            # block was set before HTML figure kinds', so the claim-ledger equality block goes before the reading depth's.
            out += [move(line) for line in f1[j1:j2]]
            out += f1[j1:j2]
        elif tag == 'insert':
            out += f1[j1:j2]
            out += [move(line) for line in f1[j1:j2]]
        elif tag == 'replace' and i2 - i1 == j2 - j1:
            for o, n in zip(f0[i1:i2], f1[j1:j2]):
                out.append(amend(o, n))
        elif tag == 'replace' and i2 - i1 == 1 and f1[j2 - 1] == f0[i1].replace('hfig', 'rdep'):
            # The final count: the predecessor's return became the reading depth step ending in its own return, so the claim-ledger
            # step follows it the same way, taking the reading depth figure as its predecessor's.
            out += f1[j1:j2 - 1]
            out += [move(line) for line in f1[j1:j2]]
        else:
            raise SystemExit(f'{name}: unpaired replace at {i1}-{i2} -> {j1}-{j2}:\n' + '\n'.join(f0[i1:i2]) + '\n---\n' + '\n'.join(f1[j1:j2]))
    return '\n'.join(out)


# Each list item the reading depth commit added to an amended line, and the item the claim-ledger equality adds after it.
ITEM_RULES = (
    (re.compile(r'is_rdep_row\(((?:[^()]|\([^()]*\))*)\)'), r'is_rdep_row(\1) and not is_cleq_row(\1)'),
    (re.compile(r'adoption\.RDEP_COUNT_SCOPE'), 'adoption.RDEP_COUNT_SCOPE, adoption.CLEQ_COUNT_SCOPE'),
    (re.compile(r'\brdep_(records|subjects)\b'), r'rdep_\1 - cleq_\1'),
    (re.compile(r'RDEP_STATUS_PREFIX, RDEP_COUNT_SCOPE'), 'RDEP_STATUS_PREFIX, RDEP_COUNT_SCOPE, CLEQ_STATUS_PREFIX, CLEQ_COUNT_SCOPE'),
    (re.compile(r'(?<!\.)\bRDEP_INDEX_PREFIX'), 'RDEP_INDEX_PREFIX, CLEQ_INDEX_PREFIX'),
)


def amend(o: str, n: str) -> str:
    """`n` is `o` with reading depth list items added; add the claim-ledger equality item after each one."""
    assert 'rdep' not in o.lower(), o[:90]
    for pattern, replacement in ITEM_RULES:
        n = pattern.sub(replacement, n)
    assert n.lower().count('rdep') == n.lower().count('cleq') > 0, n[:200]
    return n


FIXUPS = {'check_spec_reconciliation': (
    ('    current_bound = "and is promoted to their depth"\n    changed = "and is promoted to a deeper depth"\n'
     '    assert original.count(current_bound) == 1\n    spec.write_text(original.replace(current_bound, changed, 1))\n    text, r1, r2 = cleq_binding(tree)',
     '    current_bound = "nothing gives one claim atom with no citation"\n    changed = "nothing gives no claim atom"\n'
     '    assert original.count(current_bound) == 1\n    spec.write_text(original.replace(current_bound, changed, 1))\n    text, r1, r2 = cleq_binding(tree)'),
)}

for name in ('check_spec_reconciliation', 'count_polaris_effective_scenarios'):
    text = replay(name)
    for old, new in FIXUPS.get(name, ()):
        assert text.count(old) == 1, old[:90]
        text = text.replace(old, new, 1)
    (root / f'scripts/{name}.py').write_text(text, encoding='utf-8')
    print(name, 'ok')
