#!/usr/bin/env python3
"""Prove the 2.78 rebuild over 2.77 is mechanical (syzygy-3efd.52), from git objects alone.

Inputs, each read with `git show <commit>:<path>`:
  P76: glossary terms 2.76's spec, the predecessor 2.78 was reviewed and repaired over;
  R:   2.78's spec as reviewed and repaired over 2.76 (the pre-rebuild install);
  P77: deployment view 2.77's spec, the new predecessor (over 2.76);
  N:   2.78's spec rebuilt over 2.77.

The rebuild moves the anchor as well as the predecessor: over 2.76 the three paragraphs followed the brief v33 paragraph, and over
2.77 they follow the brief v34 paragraph, the place the brief v33 paragraph held, one version on. So this proof compares the added
lines directly instead of merging:

1. N is P77 with lines inserted and nothing else, apart from the two header lines the build script writes (line 1, the title, and
   line 3, the opening paragraph): a line diff of P77 and N has only `insert` opcodes outside those two lines.
2. R is P76 with lines inserted and nothing else, apart from the same two header lines.
3. The lines R inserts, with each substitution of SUBSTITUTIONS applied exactly the number of times it states, equal the lines N
   inserts, in order. Each substitution names the predecessor's schema, brief or version, which the build script moves one version
   on; no other byte of an added line may differ.
4. N's insertions sit where the build script states: the three paragraphs as one block immediately after the paragraph that starts
   `Brief v34 SHALL issue schema v26;` and its blank line, and the twelve scenarios as one block, last in the requirement, at the
   same place relative to P77's last scenario as R's are to P76's.

Negative controls: the same checks rerun (a) with one line N carries from P77 altered by one word, and (b) with one word of an added
line altered outside every substitution; each must be refused.
Usage: term_order_rebuild_proof_over_2_77.py <repo> <pre-rebuild-commit> <rebuilt-commit> <out.json>
"""
import difflib, hashlib, json, subprocess, sys

repo, pre, rebuilt, out = sys.argv[1:5]
SPEC78 = 'openspec/changes/dossier-term-order/proposed/polaris-generation/spec.md'
SPEC76 = 'openspec/changes/dossier-glossary-terms/proposed/polaris-generation/spec.md'
SPEC77 = 'openspec/changes/dossier-deployment-view/proposed/polaris-generation/spec.md'
HEADER = (0, 2)
ANCHOR = 'Brief v34 SHALL issue schema v26;'
# (old, new, times): each must occur exactly `times` times over R's added lines.
SUBSTITUTIONS = (
    ('is a schema-v25 draft in every respect but one', 'is a schema-v26 draft in every respect but one', 1),
    ('the same draft in schema v25 renders, apart', 'the same draft in schema v26 renders, apart', 1),
    ('the `schema` finding version 2.76 reports at that path', 'the `schema` finding version 2.77 reports at that path', 1),
    ('every other finding version 2.76 reports for that draft', 'every other finding version 2.77 reports for that draft', 1),
    ('the `field-version` findings version 2.76 reports for `term`', 'the `field-version` findings version 2.77 reports for `term`', 1),
    ('A draft of schema v25 or earlier SHALL be checked and rendered exactly as version 2.76 checks',
     'A draft of schema v26 or earlier SHALL be checked and rendered exactly as version 2.77 checks', 1),
    ('it is brief v33 changed only in its version line', 'it is brief v34 changed only in its version line', 1),
    ('the terminology paragraph brief v33 carries', 'the terminology paragraph brief v34 carries', 1),
    ('statement above of what brief v33 carries', 'statement above of what brief v34 carries', 1),
    ('and brief v33 of the same run is byte for byte the brief version 2.76 writes.',
     'and brief v34 of the same run is byte for byte the brief version 2.77 writes.', 1),
    ('a v25 draft that passed check under version 2.76 is checked', 'a v26 draft that passed check under version 2.77 is checked', 1),
    ('it takes the findings version 2.76 gives it', 'it takes the findings version 2.77 gives it', 1),
    ('those of the same draft in schema v25 without the member', 'those of the same draft in schema v26 without the member', 1),
    ('and equals brief v33 for the same run except', 'and equals brief v34 for the same run except', 1),
)


def show(commit, path):
    return subprocess.run(['git', '-C', repo, 'show', f'{commit}:{path}'], capture_output=True, check=True).stdout


def full(commit):
    return subprocess.run(['git', '-C', repo, 'rev-parse', commit], capture_output=True, text=True, check=True).stdout.strip()


sha = lambda b: hashlib.sha256(b).hexdigest()
raw = {'P76': show(pre, SPEC76), 'R': show(pre, SPEC78), 'P77': show(rebuilt, SPEC77), 'N': show(rebuilt, SPEC78)}


def insertions(base, new):
    """The blocks `new` inserts into `base`, as (index into base, index into new, lines); a finding for any other change."""
    blocks, faults = [], []
    for tag, i1, i2, j1, j2 in difflib.SequenceMatcher(None, base, new, autojunk=False).get_opcodes():
        if tag == 'equal':
            continue
        if tag == 'replace' and i2 - i1 == j2 - j1 and all(i == j and i in HEADER for i, j in zip(range(i1, i2), range(j1, j2))):
            continue
        if tag == 'insert':
            blocks.append((i1, j1, new[j1:j2]))
            continue
        faults.append(f'{tag} at base {i1}-{i2}, new {j1}-{j2}: {(base[i1:i2] or new[j1:j2])[0][:100]!r}')
    return blocks, faults


def last_scenario(lines):
    return max(k for k, line in enumerate(lines) if line.startswith('#### Scenario:'))


def classify(text):
    faults = []
    r_blocks, f = insertions(text['P76'], text['R'])
    faults += [f'R over P76: {x}' for x in f]
    n_blocks, f = insertions(text['P77'], text['N'])
    faults += [f'N over P77: {x}' for x in f]
    added_r = [line for _, _, lines in r_blocks for line in lines]
    added_n = [line for _, _, lines in n_blocks for line in lines]
    moved = '\n'.join(added_r)
    applied = []
    for old, new, times in SUBSTITUTIONS:
        count = moved.count(old)
        applied.append({'old': old, 'new': new, 'expected': times, 'found': count})
        if count != times:
            faults.append(f'substitution {old[:60]!r} occurs {count} times in R\'s added lines, expected {times}')
        moved = moved.replace(old, new)
    moved_lines = moved.split('\n')
    if moved_lines != added_n:
        for tag, i1, i2, j1, j2 in difflib.SequenceMatcher(None, moved_lines, added_n, autojunk=False).get_opcodes():
            if tag != 'equal':
                faults.append(f'added text differs beyond the substitutions: {tag} {(moved_lines[i1:i2] or added_n[j1:j2])[0][:100]!r}')
    # Placement: two blocks in each; the paragraphs right after the anchor paragraph and its blank line, the scenarios last.
    if len(n_blocks) != 2 or len(r_blocks) != 2:
        faults.append(f'expected two inserted blocks in each, found R {len(r_blocks)} and N {len(n_blocks)}')
    else:
        at = [k for k, line in enumerate(text['P77']) if line.startswith(ANCHOR)]
        if len(at) != 1 or n_blocks[0][0] != at[0] + 1:
            faults.append(f'the paragraphs are not inserted immediately after the anchor paragraph: {n_blocks[0][0]} vs {at}')
        tail_r = r_blocks[1][0] - last_scenario(text['P76'])
        tail_n = n_blocks[1][0] - last_scenario(text['P77'])
        if tail_r != tail_n:
            faults.append(f'the scenarios sit {tail_n} lines after the last predecessor scenario in N, {tail_r} in R')
    return {'insertedLinesR': len(added_r), 'insertedLinesN': len(added_n), 'blocksR': [(b[0], len(b[2])) for b in r_blocks],
            'blocksN': [(b[0], len(b[2])) for b in n_blocks], 'substitutions': applied, 'findings': faults}


text = {k: v.decode('utf-8').split('\n') for k, v in raw.items()}
result = classify(text)

# Negative control (a): a word of a line N carries from P77 changed.
carried = next(k for k, line in enumerate(text['N']) if line.startswith('From version 2.83, Syzygy'))
control_a = dict(text, N=list(text['N']))
control_a['N'][carried] = control_a['N'][carried].replace('compare two revisions', 'compare three revisions', 1)
assert control_a['N'][carried] != text['N'][carried]
refused_a = classify(control_a)['findings']
# Negative control (b): a word of an added line changed outside every substitution.
added = next(k for k, line in enumerate(text['N']) if 'MAY carry `introducedIn`' in line)
control_b = dict(text, N=list(text['N']))
control_b['N'][added] = control_b['N'][added].replace('MAY carry `introducedIn`', 'SHALL carry `introducedIn`', 1)
assert control_b['N'][added] != text['N'][added]
refused_b = classify(control_b)['findings']

record = {
    'subject': {'path': SPEC78, 'commit': full(rebuilt), 'sha256': sha(raw['N'])},
    'inputs': {
        'P76': {'path': SPEC76, 'commit': full(pre), 'sha256': sha(raw['P76'])},
        'R': {'path': SPEC78, 'commit': full(pre), 'sha256': sha(raw['R'])},
        'P77': {'path': SPEC77, 'commit': full(rebuilt), 'sha256': sha(raw['P77'])},
        'N': {'path': SPEC78, 'commit': full(rebuilt), 'sha256': sha(raw['N'])},
    },
    'method': 'docs/evidence/syzygy-3efd-52/term_order_rebuild_proof_over_2_77.py',
    'result': result,
    'verdict': 'mechanical' if not result['findings'] else 'refused',
    'negativeControls': [
        {'altered': 'a word of the line N carries from P77 that starts "From version 2.83, Syzygy"', 'findings': refused_a,
         'verdict': 'refused' if refused_a else 'accepted'},
        {'altered': 'a word of the added schema paragraph, outside every substitution', 'findings': refused_b,
         'verdict': 'refused' if refused_b else 'accepted'},
    ],
}
with open(out, 'w', encoding='utf-8') as fh:
    json.dump(record, fh, indent=2, ensure_ascii=False)
    fh.write('\n')
print(record['verdict'], len(result['findings']), [c['verdict'] for c in record['negativeControls']])
sys.exit(0 if record['verdict'] == 'mechanical' and all(c['verdict'] == 'refused' for c in record['negativeControls']) else 1)
