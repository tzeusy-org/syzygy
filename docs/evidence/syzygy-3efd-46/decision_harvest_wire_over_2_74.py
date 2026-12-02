#!/usr/bin/env python3
"""syzygy-3efd.46: rewire REQ-polaris-generation-034 version 2.75 (decision-record harvest) after its new predecessor P, page views
2.74, which landed first (#1101, after atlas pages 2.73, #1099), by replaying the wiring that put P after its own predecessor PP,
atlas pages 2.73, one version on: the method of decision_harvest_wire_over_2_73.py beside this file, with its constants moved one
version on.

Usage: decision_harvest_wire_over_2_74.py <worktree> <subject sha256> <F0 dir>
<F0 dir> holds `<name>.F0` and `<name>.F1`: each script at 68be24de5 (main after #1099, before 2.74's wiring) and at 46aa4aaa2 (main
after #1101), which must equal the worktree's current script. Each line 2.74's wiring amended gains this version's item after 2.74's; each block it inserted is
inserted again, moved one version on (P to the decision-record harvest, PP to P). Two fix-ups the replay cannot derive are applied
after, each anchored once: the selftest's bound-subject mutant, which must name a sentence of this version's own (the one the
pre-rebuild wiring of this version named), and the name this version's selftest gives its mutants. P's name is plural and this
version's singular, so `words` fixes the agreement and articles the moves leave.
"""
import difflib
import pathlib
import re
import sys

root, subject, base = pathlib.Path(sys.argv[1]), sys.argv[2], pathlib.Path(sys.argv[3])
assert re.fullmatch(r'[0-9a-f]{64}', subject)
# P: its constant prefix, words, change slug, version, bead and bound spec digest; PP likewise.
P = dict(up='PAGEV', low='pagev', words='page views', Words='Page views', slug='dossier-page-views',
         version='2.74', bead='syzygy-3efd.41', sha='1cb50d865941620be6c0040ef31ace807a4f7f98a77def1e44306b1c35062c7a')
PP = dict(up='ATLAS', low='atlas', words='atlas pages', Words='Atlas pages', slug='dossier-atlas-pages',
          version='2.73', bead='syzygy-3efd.48', sha='5fb7f92d1f78a8709ce8bbc2f3e580b3105c3337c2bc7cbfb049c230c6d5b03a')
NEW = dict(up='DHARV', low='dharv', words='decision-record harvest', Words='Decision-record harvest', slug='dossier-decision-harvest',
           version='2.75', bead='syzygy-3efd.46', sha=subject)


def token(name: str) -> re.Pattern:
    return re.compile(rf'(?<![A-Za-z]){name}(?![A-Za-z])')


def renames(src: dict, dst: dict) -> list:
    # The slug and the words first: PP's slug `dossier-atlas-pages` and its words `atlas pages` hold PP's lower-case prefix `atlas` as
    # a token, which would otherwise be moved inside them.
    return [(re.escape(src['slug']), dst['slug']), (re.escape(src['Words']), dst['Words']), (re.escape(src['words']), dst['words']),
            (token(src['up']), dst['up']), (token(src['low']), dst['low']),
            (re.escape('v' + src['version']), 'v' + dst['version']), (rf'(?<![0-9.]){re.escape(src["version"])}(?![0-9])', dst['version']),
            (re.escape(src['bead']), dst['bead']), (re.escape(src['bead'].replace('.', '-')), dst['bead'].replace('.', '-')),
            (src['sha'], dst['sha'])]


MARK = dict(up='@CU@', low='@CL@', words='@Cw@', Words='@CW@', slug='@CS@', version='@CV@', bead='@CB@', sha='@CH@')


def move(text: str) -> str:
    """P's names to marks, PP's to P's, the marks to this version's."""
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
            # A chain that runs newest first: P's block was set before PP's, so this version's block goes before P's.
            out += [move(line) for line in f1[j1:j2]]
            out += f1[j1:j2]
        elif tag == 'insert':
            out += f1[j1:j2]
            out += [move(line) for line in f1[j1:j2]]
        elif tag == 'replace' and i2 - i1 == j2 - j1:
            for o, n in zip(f0[i1:i2], f1[j1:j2]):
                out.append(amend(o, n))
        elif tag == 'replace' and i2 - i1 == 1 and f1[j2 - 1] == token(PP['low']).sub(P['low'], f0[i1]):
            # The final count: PP's return became P's step ending in its own return, so this version's step follows it the same way.
            out += f1[j1:j2 - 1]
            out += [move(line) for line in f1[j1:j2]]
        else:
            raise SystemExit(f'{name}: unpaired replace at {i1}-{i2} -> {j1}-{j2}:\n' + '\n'.join(f0[i1:i2]) + '\n---\n' + '\n'.join(f1[j1:j2]))
    return '\n'.join(out)


# Each list item P's commit added to an amended line, and the item this version adds after it.
U, L, NU, NL = P['up'], P['low'], NEW['up'], NEW['low']
ITEM_RULES = (
    (re.compile(rf'is_{L}_row\(((?:[^()]|\([^()]*\))*)\)'), rf'is_{L}_row(\1) and not is_{NL}_row(\1)'),
    (re.compile(rf'adoption\.{U}_COUNT_SCOPE'), f'adoption.{U}_COUNT_SCOPE, adoption.{NU}_COUNT_SCOPE'),
    (re.compile(rf'\*adoption\.{U}_SUBJECTS'), f'*adoption.{U}_SUBJECTS, *adoption.{NU}_SUBJECTS'),
    (re.compile(rf'(?<![A-Za-z]){L}_(records|subjects)\b'), rf'{L}_\1 - {NL}_\1'),
    (re.compile(rf'{U}_STATUS_PREFIX, {U}_COUNT_SCOPE'), f'{U}_STATUS_PREFIX, {U}_COUNT_SCOPE, {NU}_STATUS_PREFIX, {NU}_COUNT_SCOPE'),
    (re.compile(rf'(?<![.A-Za-z_]){U}_INDEX_PREFIX'), f'{U}_INDEX_PREFIX, {NU}_INDEX_PREFIX'),
)


def amend(o: str, n: str) -> str:
    """`n` is `o` with P's list items added; add this version's item after each one."""
    assert not token(L).search(o) and not token(U).search(o), o[:90]
    for pattern, replacement in ITEM_RULES:
        n = pattern.sub(replacement, n)
    count = len(token(L).findall(n)) + len(token(U).findall(n))
    assert count == len(re.findall(rf'(?<![A-Za-z])(?:{NL}|{NU})(?![A-Za-z])', n)) > 0, n[:200]
    return n


FIXUPS = {'check_spec_reconciliation': (
    ('    current_bound = "U+0009 to U+000D and U+0020 and no other code point"\n    changed = "U+0009 to U+000D, U+0020 and U+00A0 and no other code point"\n'
     '    assert original.count(current_bound) == 1\n    spec.write_text(original.replace(current_bound, changed, 1))\n    text, r1, r2 = dharv_binding(tree)',
     '    current_bound = "`harvesters`, a list of one to four entries"\n    changed = "`harvesters`, a list of one to five entries"\n'
     '    assert original.count(current_bound) == 1\n    spec.write_text(original.replace(current_bound, changed, 1))\n    text, r1, r2 = dharv_binding(tree)'),
)}

# The replay copies P's selftest block, whose mutant name `page-views-` no move reaches (it is not P's prefix, slug or words); this
# version's block names its own.
MUTANT_NAME = '        mutant = f"page-views-{name}"\n'


def rename_mutants(text: str) -> str:
    start = text.index(f'def {NL}_cases(')
    at = text.index(MUTANT_NAME, start)
    assert at < text.index('\ndef ', start + 1), 'the mutant name is not in this version\'s selftest block'
    return text[:at] + '        mutant = f"decision-harvest-{name}"\n' + text[at + len(MUTANT_NAME):]


def words(text: str) -> str:
    """P's name is plural and this version's singular: fix the agreement and articles the moves leave."""
    for old, new in WORD_FIXES:
        text = text.replace(old, new)
    return text


# P's own lines write its predecessor capitalised ("the v2.73 Atlas pages"); the moved lines keep that form ("the v2.74 Page views").
WORD_FIXES = (('an decision-record harvest', 'a decision-record harvest'),
              ('decision-record harvest require effective', 'decision-record harvest requires effective'),
              ('the decision-record harvest add to', 'the decision-record harvest adds to'),
              ("decision-record harvest' ", "decision-record harvest's "))

for name in ('check_spec_reconciliation', 'count_polaris_effective_scenarios'):
    text = replay(name)
    for old, new in FIXUPS.get(name, ()):
        assert text.count(old) == 1, old[:90]
        text = text.replace(old, new, 1)
    if name == 'check_spec_reconciliation':
        text = rename_mutants(text)
    text = words(text)
    (root / f'scripts/{name}.py').write_text(text, encoding='utf-8')
    print(name, 'ok')
