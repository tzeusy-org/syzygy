#!/usr/bin/env python3
"""syzygy-3efd.45: wire REQ-polaris-generation-034 version 2.72 (declarative recognizers) into the reconciliation scripts after its
predecessor P, by replaying the commit that wired P after its own predecessor PP, one version on (the method of
docs/evidence/syzygy-3efd-44/cli_library_packs_wire_reconciliation.py).

Usage: declarative_recognizers_wire_reconciliation.py <worktree> <subject sha256> <F0 dir>
<F0 dir> holds `<name>.F0` and `<name>.F1`: each script as it stood before and after main's merge that wired P (efb06da29^1 and
efb06da29, #1092), which must equal the worktree's current script. P = CLI and library packs 2.69, PP = state figure errata 2.68.
Each line that merge amended gains the new version's item after P's; each block it inserted is inserted again, moved one version on
(P to the declarative recognizers, PP to P). The one fix-up the replay cannot derive, the selftest's bound-subject mutant, which must
name a sentence of this version's own, is applied after, anchored once.
"""
import difflib
import pathlib
import re
import sys

root, subject, base = pathlib.Path(sys.argv[1]), sys.argv[2], pathlib.Path(sys.argv[3])
assert re.fullmatch(r'[0-9a-f]{64}', subject)
# P: its constant prefix, words, change slug, version, bead and bound spec digest; PP likewise.
P = dict(up='CLIP', low='clip', words='CLI and library packs', Words='CLI and library packs', slug='dossier-cli-library-packs',
         version='2.69', bead='syzygy-3efd.44', sha='147963a23d80cb28ff7410f94f5563754ae40e2f8b9f42bfc0c74e7ce043044a')
PP = dict(up='STFERR', low='stferr', words='state figure errata', Words='State figure errata', slug='dossier-state-figures-errata',
          version='2.68', bead='syzygy-3efd.63', sha='85c377d851c1588e6c9ece9c815d32c5d231c2921f935c389ec40f45f6a7faa6')
NEW = dict(up='DRC', low='drc', words='declarative recognizers', Words='Declarative recognizers', slug='dossier-declarative-recognizers',
           version='2.72', bead='syzygy-3efd.45', sha=subject)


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
            # before PP's, so this version's block goes before P's.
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
    (re.compile(rf'is_{L}_row\(((?:[^()]|\([^()]*\))*)\)'), rf'is_{L}_row(\1) and not is_drc_row(\1)'),
    (re.compile(rf'adoption\.{U}_COUNT_SCOPE'), f'adoption.{U}_COUNT_SCOPE, adoption.DRC_COUNT_SCOPE'),
    (re.compile(rf'\*adoption\.{U}_SUBJECTS'), f'*adoption.{U}_SUBJECTS, *adoption.DRC_SUBJECTS'),
    (re.compile(rf'(?<![A-Za-z]){L}_(records|subjects)\b'), rf'{L}_\1 - drc_\1'),
    (re.compile(rf'{U}_STATUS_PREFIX, {U}_COUNT_SCOPE'), f'{U}_STATUS_PREFIX, {U}_COUNT_SCOPE, DRC_STATUS_PREFIX, DRC_COUNT_SCOPE'),
    (re.compile(rf'(?<![.A-Za-z_]){U}_INDEX_PREFIX'), f'{U}_INDEX_PREFIX, DRC_INDEX_PREFIX'),
)


def amend(o: str, n: str) -> str:
    """`n` is `o` with P's list items added; add the claim-ledger equality item after each one."""
    assert not token(L).search(o) and not token(U).search(o), o[:90]
    if re.fullmatch(r'        mutant = f"[a-z-]+-\{name\}"', n):
        # A mutant directory name P's wiring renamed: kept; `rename_mutants` sets every version's own name below.
        return n
    for pattern, replacement in ITEM_RULES:
        n = pattern.sub(replacement, n)
    count = len(token(L).findall(n)) + len(token(U).findall(n))
    assert count == len(re.findall(r'(?<![A-Za-z])(?:drc|DRC)(?![A-Za-z])', n)) > 0, n[:200]
    return n


FIXUPS = {'check_spec_reconciliation': (
    ('    current_bound = "a file named `__main__.py`;"\n    changed = "a file named `main.py`;"\n'
     '    assert original.count(current_bound) == 1\n    spec.write_text(original.replace(current_bound, changed, 1))\n    text, r1, r2 = drc_binding(tree)',
     '    current_bound = "`format` is one of `json`, `toml` and `yaml`;"\n    changed = "`format` is one of `json` and `toml`;"\n'
     '    assert original.count(current_bound) == 1\n    spec.write_text(original.replace(current_bound, changed, 1))\n    text, r1, r2 = drc_binding(tree)'),
)}

# Each version's selftest names its mutant directories by its own slug. P's wiring (#1092) renamed the second copy it found, which was
# PP's, so `clip_cases` kept PP's name and `stferr_cases` took P's: swapped. The names are scratch-directory names only; each function's
# first mutant line is set to its own version's name here, this version's included.
MUTANT_NAMES = {'drc_cases': 'declarative-recognizers', 'clip_cases': 'cli-library-packs', 'stferr_cases': 'state-figures-errata'}


def rename_mutants(text: str) -> str:
    for function, slug in MUTANT_NAMES.items():
        start = text.index(f'def {function}(')
        assert text.count(f'def {function}(') == 1, function
        at = text.index('        mutant = f"', start)
        end = text.index('\n', at)
        assert text.index('\ndef ', start + 1) > at, function
        assert re.fullmatch(r'        mutant = f"[a-z-]+-\{name\}"', text[at:end]), text[at:end]
        text = text[:at] + f'        mutant = f"{slug}-{{name}}"' + text[end:]
    return text


for name in ('check_spec_reconciliation', 'count_polaris_effective_scenarios'):
    text = replay(name)
    for old, new in FIXUPS.get(name, ()):
        assert text.count(old) == 1, old[:90]
        text = text.replace(old, new, 1)
    if name == 'check_spec_reconciliation':
        text = rename_mutants(text)
    (root / f'scripts/{name}.py').write_text(text, encoding='utf-8')
    print(name, 'ok')
