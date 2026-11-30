#!/usr/bin/env python3
"""syzygy-5dhm.35: wire REQ-polaris-generation-034 version 2.83 (claim-ledger equality) into the reconciliation scripts after its
predecessor P, by replaying the commit that wired P after its own predecessor PP, one version on.

Usage: claim_ledger_wire_reconciliation.py <worktree> <subject sha256> <F0 dir>
<F0 dir> holds `<name>.F0` and `<name>.F1`: each script as it stood before and after main's merge that wired P, which must equal the
worktree's current script. Each line that commit amended gains, right after each item it added to a list (a row filter, a record or
subject sum, a count scope, a subject set, a status or index prefix), the claim-ledger equality's item after P's; each block it
inserted is inserted again after itself (before itself where the chain runs newest first), moved one version on (P to claim-ledger
equality, PP to P). Every rename asserts what it reads, and the run stops if the current scripts are not that commit's bytes. The one
fix-up the replay cannot derive, the selftest's bound-subject mutant, which must name a sentence of this version's own, is applied
after, anchored once.

History: first replayed from 1f7f1cb43 (reading depth 2.65 over HTML figure kinds 2.64) with P = reading depth. The salience ranking
2.80 (#1080, merge 733a6bccc) then landed first, also over 2.65, so this version is rebuilt over it: P = salience ranking 2.80, PP =
reading depth 2.65, F0 and F1 the scripts at 733a6bccc^1 and 733a6bccc.
"""
import difflib
import pathlib
import re
import sys

root, subject, base = pathlib.Path(sys.argv[1]), sys.argv[2], pathlib.Path(sys.argv[3])
assert re.fullmatch(r'[0-9a-f]{64}', subject)
# P: its constant prefix, words, change slug, version, bead and bound spec digest; PP likewise.
P = dict(up='SAL', low='sal', words='salience ranking', Words='Salience ranking', slug='dossier-salience', version='2.80',
         bead='syzygy-5dhm.77', sha='87274b00d2899055f80499bed94108e85d678612806d2182b3e095c238a572ee')
PP = dict(up='RDEP', low='rdep', words='reading depth', Words='Reading depth', slug='dossier-reading-depth', version='2.65',
          bead='syzygy-3efd.51', sha='7ba83873a0867594cae74564b28760e222a946d78a13b77a83d06f4e5789f06f')
NEW = dict(up='CLEQ', low='cleq', words='claim-ledger equality', Words='Claim-ledger equality', slug='dossier-claim-ledger-equality',
           version='2.83', bead='syzygy-5dhm.35', sha=subject)


def token(name: str) -> re.Pattern:
    return re.compile(rf'(?<![A-Za-z]){name}(?![A-Za-z])')


def renames(src: dict, dst: dict) -> list:
    return [(token(src['up']), dst['up']), (token(src['low']), dst['low']), (re.escape(src['slug']), dst['slug']),
            (re.escape(src['Words']), dst['Words']), (re.escape(src['words']), dst['words']),
            (re.escape('v' + src['version']), 'v' + dst['version']), (rf'(?<![0-9.]){re.escape(src["version"])}(?![0-9])', dst['version']),
            (re.escape(src['bead']), dst['bead']), (re.escape(src['bead'].replace('.', '-')), dst['bead'].replace('.', '-')),
            (src['sha'], dst['sha'])]


MARK = dict(up='@CU@', low='@CL@', words='@Cw@', Words='@CW@', slug='@CS@', version='@CV@', bead='@CB@', sha='@CH@')


def move(text: str) -> str:
    """P's names to marks, PP's to P's, the marks to the claim-ledger equality's."""
    for src, dst in ((P, MARK), (PP, P), (MARK, NEW)):
        for pattern, replacement in renames(src, dst):
            text = re.sub(pattern, replacement.replace('\\', '\\\\'), text)
    return text


def replay(name: str) -> str:
    f0 = (base / f'{name}.F0').read_text(encoding='utf-8').split('\n')
    f1 = (base / f'{name}.F1').read_text(encoding='utf-8').split('\n')
    current = (root / f'scripts/{name}.py').read_text(encoding='utf-8').split('\n')
    assert current == f1, f'{name}: the current script is not the commit that wired P'
    out: list[str] = []
    sm = difflib.SequenceMatcher(a=f0, b=f1, autojunk=False)
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == 'equal':
            out += f1[j1:j2]
        elif tag == 'insert' and j2 < len(f1) and token(PP['low']).search(f1[j2]):
            # A chain that runs newest first (the census sentences, each stating the total as of its own version): P's block was set
            # before PP's, so the claim-ledger equality block goes before P's.
            out += [move(line) for line in f1[j1:j2]]
            out += f1[j1:j2]
        elif tag == 'insert':
            out += f1[j1:j2]
            out += [move(line) for line in f1[j1:j2]]
        elif tag == 'replace' and i2 - i1 == j2 - j1:
            for o, n in zip(f0[i1:i2], f1[j1:j2]):
                out.append(amend(o, n))
        elif tag == 'replace' and i2 - i1 == 1 and f1[j2 - 1] == token(PP['low']).sub(P['low'], f0[i1]):
            # The final count: PP's return became P's step ending in its own return, so the claim-ledger step follows it the same way,
            # taking P's figure as its predecessor's.
            out += f1[j1:j2 - 1]
            out += [move(line) for line in f1[j1:j2]]
        else:
            raise SystemExit(f'{name}: unpaired replace at {i1}-{i2} -> {j1}-{j2}:\n' + '\n'.join(f0[i1:i2]) + '\n---\n' + '\n'.join(f1[j1:j2]))
    return '\n'.join(out)


# Each list item P's commit added to an amended line, and the item the claim-ledger equality adds after it.
U, L = P['up'], P['low']
ITEM_RULES = (
    (re.compile(rf'is_{L}_row\(((?:[^()]|\([^()]*\))*)\)'), rf'is_{L}_row(\1) and not is_cleq_row(\1)'),
    (re.compile(rf'adoption\.{U}_COUNT_SCOPE'), f'adoption.{U}_COUNT_SCOPE, adoption.CLEQ_COUNT_SCOPE'),
    (re.compile(rf'\*adoption\.{U}_SUBJECTS'), f'*adoption.{U}_SUBJECTS, *adoption.CLEQ_SUBJECTS'),
    (re.compile(rf'(?<![A-Za-z]){L}_(records|subjects)\b'), rf'{L}_\1 - cleq_\1'),
    (re.compile(rf'{U}_STATUS_PREFIX, {U}_COUNT_SCOPE'), f'{U}_STATUS_PREFIX, {U}_COUNT_SCOPE, CLEQ_STATUS_PREFIX, CLEQ_COUNT_SCOPE'),
    (re.compile(rf'(?<![.A-Za-z_]){U}_INDEX_PREFIX'), f'{U}_INDEX_PREFIX, CLEQ_INDEX_PREFIX'),
)


def amend(o: str, n: str) -> str:
    """`n` is `o` with P's list items added; add the claim-ledger equality item after each one."""
    assert not token(L).search(o) and not token(U).search(o), o[:90]
    for pattern, replacement in ITEM_RULES:
        n = pattern.sub(replacement, n)
    count = len(token(L).findall(n)) + len(token(U).findall(n))
    assert count == len(re.findall(r'(?<![A-Za-z])(?:cleq|CLEQ)(?![A-Za-z])', n)) > 0, n[:200]
    return n


FIXUPS = {'check_spec_reconciliation': (
    ('    current_bound = "a value that is null sorts below every count"\n    changed = "a value that is null sorts above every count"\n'
     '    assert original.count(current_bound) == 1\n    spec.write_text(original.replace(current_bound, changed, 1))\n    text, r1, r2 = cleq_binding(tree)',
     '    current_bound = "nothing gives one claim atom with no citation"\n    changed = "nothing gives no claim atom"\n'
     '    assert original.count(current_bound) == 1\n    spec.write_text(original.replace(current_bound, changed, 1))\n    text, r1, r2 = cleq_binding(tree)'),
)}

# P's selftest names its mutants by a word the moves do not reach; the claim-ledger copy, the second, takes this version's slug.
MUTANT_NAME = '        mutant = f"salience-{name}"\n'


def rename_mutants(text: str) -> str:
    assert text.count(MUTANT_NAME) == 2
    at = text.index(MUTANT_NAME, text.index(MUTANT_NAME) + 1)
    assert text.index('def cleq_cases(') < at
    return text[:at] + '        mutant = f"claim-ledger-equality-{name}"\n' + text[at + len(MUTANT_NAME):]


for name in ('check_spec_reconciliation', 'count_polaris_effective_scenarios'):
    text = replay(name)
    for old, new in FIXUPS.get(name, ()):
        assert text.count(old) == 1, old[:90]
        text = text.replace(old, new, 1)
    if name == 'check_spec_reconciliation':
        text = rename_mutants(text)
    (root / f'scripts/{name}.py').write_text(text, encoding='utf-8')
    print(name, 'ok')
