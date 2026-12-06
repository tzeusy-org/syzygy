#!/usr/bin/env python3
"""Prove the 2.76 rebuild over 2.75 is mechanical (syzygy-ea4w.8), from git objects alone.

Inputs, each read with `git show <commit>:<path>`:
  P73: atlas pages 2.73's spec, the predecessor 2.76 was reviewed and repaired over;
  R:   2.76's spec as reviewed and repaired over 2.73 (the pre-rebuild install);
  P75: decision-record harvest 2.75's spec, the new predecessor (over page views 2.74);
  N:   2.76's spec rebuilt over 2.75.

The rebuild moves the anchor as well as the predecessor: over 2.73 the five paragraphs followed the brief v31 paragraph, and over 2.75
they follow the brief v32 paragraph, the place the brief v31 paragraph held, one version on. A three-way line merge would leave them at
the old place, so this proof compares the added lines directly instead of merging:

1. N is P75 with lines inserted and nothing else, apart from the two header lines the build script writes (line 1, the title, and
   line 3, the opening paragraph): a line diff of P75 and N has only `insert` opcodes outside those two lines.
2. R is P73 with lines inserted and nothing else, apart from the same two header lines.
3. The lines R inserts, with each substitution of SUBSTITUTIONS applied exactly the number of times it states, equal the lines N
   inserts, in order. Each substitution names the predecessor's schema, brief, version or last `field-version` findings, which the
   build script moves one version on; no other byte of an added line may differ.
4. N's insertions sit where the build script states: the five paragraphs as one block immediately after the paragraph that starts
   `Brief v32 SHALL issue schema v24;` and its blank line, and the thirteen scenarios as one block, last in the requirement, at the
   same place relative to P75's last scenario as R's are to P73's.

Negative controls: the same checks rerun (a) with one line N carries from P75 altered by one word, and (b) with one word of an added
line altered outside every substitution; each must be refused.
Usage: glossary_terms_rebuild_proof_over_2_75.py <repo> <pre-rebuild-commit> <rebuilt-commit> <out.json>
"""
import difflib, hashlib, json, subprocess, sys

repo, pre, rebuilt, out = sys.argv[1:5]
SPEC76 = 'openspec/changes/dossier-glossary-terms/proposed/polaris-generation/spec.md'
SPEC73 = 'openspec/changes/dossier-atlas-pages/proposed/polaris-generation/spec.md'
SPEC75 = 'openspec/changes/dossier-decision-harvest/proposed/polaris-generation/spec.md'
HEADER = (0, 2)
ANCHOR = 'Brief v32 SHALL issue schema v24;'
# (old, new, times): each must occur exactly `times` times over R's added lines.
SUBSTITUTIONS = (
    ('is a schema-v23 draft in every respect but one', 'is a schema-v24 draft in every respect but one', 1),
    ('after every finding version 2.71 reports and before', 'after every finding version 2.75 reports and before', 1),
    ('the `schema` finding version 2.73 reports at the same path', 'the `schema` finding version 2.75 reports at the same path', 1),
    ('every other finding version 2.73 reports for that draft', 'every other finding version 2.75 reports for that draft', 1),
    ('findings version 2.67 reports for the state kind and its members,',
     'findings version 2.74 reports for `question`, `pageType` and `viewOmitted`,', 1),
    ('A draft of schema v23 or earlier SHALL be rendered exactly as version 2.73 renders it',
     'A draft of schema v24 or earlier SHALL be rendered exactly as version 2.75 renders it', 1),
    ('It SHALL be checked as version 2.73 checks it', 'It SHALL be checked as version 2.75 checks it', 1),
    ('it is brief v31 changed only in its version line', 'it is brief v32 changed only in its version line', 1),
    ('statement above of what brief v31 carries', 'statement above of what brief v32 carries', 1),
    ('and brief v31 of the same run is byte for byte the brief version 2.73 writes.',
     'and brief v32 of the same run is byte for byte the brief version 2.75 writes.', 1),
    ('a stored v23 draft that passed check under version 2.73,', 'a stored v23 draft that passed check under version 2.75,', 1),
    ('it takes the findings version 2.73 gives it, none, and every page and `machine.json` render as version 2.73 renders them',
     'it takes the findings version 2.75 gives it, none, and every page and `machine.json` render as version 2.75 renders them', 1),
    ('and equals brief v31 for the same run except', 'and equals brief v32 for the same run except', 1),
)


def show(commit, path):
    return subprocess.run(['git', '-C', repo, 'show', f'{commit}:{path}'], capture_output=True, check=True).stdout


def full(commit):
    return subprocess.run(['git', '-C', repo, 'rev-parse', commit], capture_output=True, text=True, check=True).stdout.strip()


sha = lambda b: hashlib.sha256(b).hexdigest()
raw = {'P73': show(pre, SPEC73), 'R': show(pre, SPEC76), 'P75': show(rebuilt, SPEC75), 'N': show(rebuilt, SPEC76)}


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
    r_blocks, f = insertions(text['P73'], text['R'])
    faults += [f'R over P73: {x}' for x in f]
    n_blocks, f = insertions(text['P75'], text['N'])
    faults += [f'N over P75: {x}' for x in f]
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
        at = [k for k, line in enumerate(text['P75']) if line.startswith(ANCHOR)]
        if len(at) != 1 or n_blocks[0][0] != at[0] + 1:
            faults.append(f'the paragraphs are not inserted immediately after the anchor paragraph: {n_blocks[0][0]} vs {at}')
        tail_r = r_blocks[1][0] - last_scenario(text['P73'])
        tail_n = n_blocks[1][0] - last_scenario(text['P75'])
        if tail_r != tail_n:
            faults.append(f'the scenarios sit {tail_n} lines after the last predecessor scenario in N, {tail_r} in R')
    return {'insertedLinesR': len(added_r), 'insertedLinesN': len(added_n), 'blocksR': [(b[0], len(b[2])) for b in r_blocks],
            'blocksN': [(b[0], len(b[2])) for b in n_blocks], 'substitutions': applied, 'findings': faults}


text = {k: v.decode('utf-8').split('\n') for k, v in raw.items()}
result = classify(text)

# Negative control (a): a word of a line N carries from P75 changed.
carried = next(k for k, line in enumerate(text['N']) if line.startswith('From version 2.83, Syzygy'))
control_a = dict(text, N=list(text['N']))
control_a['N'][carried] = control_a['N'][carried].replace('compare two revisions', 'compare three revisions', 1)
assert control_a['N'][carried] != text['N'][carried]
refused_a = classify(control_a)['findings']
# Negative control (b): a word of an added line changed outside every substitution.
added = next(k for k, line in enumerate(text['N']) if 'the term as a reader writes it, with its' in line)
control_b = dict(text, N=list(text['N']))
control_b['N'][added] = control_b['N'][added].replace('with its capitalization', 'with its spelling', 1)
assert control_b['N'][added] != text['N'][added]
refused_b = classify(control_b)['findings']

record = {
    'subject': {'path': SPEC76, 'commit': full(rebuilt), 'sha256': sha(raw['N'])},
    'inputs': {
        'P73': {'path': SPEC73, 'commit': full(pre), 'sha256': sha(raw['P73'])},
        'R': {'path': SPEC76, 'commit': full(pre), 'sha256': sha(raw['R'])},
        'P75': {'path': SPEC75, 'commit': full(rebuilt), 'sha256': sha(raw['P75'])},
        'N': {'path': SPEC76, 'commit': full(rebuilt), 'sha256': sha(raw['N'])},
    },
    'method': 'docs/evidence/syzygy-ea4w-8/glossary_terms_rebuild_proof_over_2_75.py',
    'result': result,
    'verdict': 'mechanical' if not result['findings'] else 'refused',
    'negativeControls': [
        {'altered': 'a word of the line N carries from P75 that starts "From version 2.83, Syzygy"', 'findings': refused_a,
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
