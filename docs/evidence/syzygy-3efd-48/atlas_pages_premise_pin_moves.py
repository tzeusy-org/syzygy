#!/usr/bin/env python3
"""The 2.71 stored-draft render pin in running-example.test.ts, recaptured for atlas pages 2.73 (syzygy-3efd.48) once 2.73 was rebuilt
over 2.72: which files moved between the old and the new map, and whether each lies in 2.73's stated changed-bytes population.

The method of atlas_pages_pin_moves.py, for one map. The stored draft's fixture triggers no atlas, so the only files allowed to move
are `machine.json`, `reference/coverage.html` and `size-report.html` / `size-report.json`. The committed map must equal the capture.
The negative control reruns the classification with one file outside the population altered in the new map, and must be refused.
Usage: atlas_pages_premise_pin_moves.py <repo> <old-commit> <new-commit> <spec-commit> <capture.json> <out.json>
"""
import hashlib, json, re, subprocess, sys

repo, old_commit, new_commit, spec_commit, capture, out = sys.argv[1:7]
TEST = 'packages/polaris-dossier/src/running-example.test.ts'
SPEC = 'openspec/changes/dossier-atlas-pages/proposed/polaris-generation/spec.md'
EVERY_RENDER = {'machine.json': "the `atlas` member", 'reference/coverage.html': 'its note and atlas line',
                'size-report.html': "the size report's measures", 'size-report.json': "the size report's measures"}

def show(commit, path):
    return subprocess.run(['git', '-C', repo, 'show', f'{commit}:{path}'], capture_output=True, text=True, check=True).stdout

def full(commit):
    return subprocess.run(['git', '-C', repo, 'rev-parse', commit], capture_output=True, text=True, check=True).stdout.strip()

def pin(text):
    m = re.search(r"const STORED_RENDER_DIGESTS: Record<string, string> = \{\n(.*?)\n\};\n", text, re.S)
    return dict(re.findall(r"^  '([^']+)': '([0-9a-f]{64})',$", m.group(1), re.M))

def classify(o, n, cap):
    findings, moved = [], []
    if n != cap:
        findings.append('the committed map is not the capture')
    for path in sorted(set(o) | set(n)):
        if o.get(path) == n.get(path):
            continue
        change = 'added' if path not in o else 'removed' if path not in n else 'moved'
        why = EVERY_RENDER.get(path) if change == 'moved' else None
        moved.append({'file': path, 'change': change, 'inPopulation': why is not None, 'as': why})
        if why is None:
            findings.append(f"{path} {change}, outside 2.73's changed-bytes population for an atlas not derived")
    return findings, moved

spec = show(spec_commit, SPEC)
population_sentence = re.search(r"The bytes that change are, on every operator-agent render, .*?(?= No other byte)", spec).group(0)
for path in ('`machine.json`', '`reference/coverage.html`', 'the size report'):
    assert path in population_sentence, path
old, new = pin(show(old_commit, TEST)), pin(show(new_commit, TEST))
cap = json.load(open(capture))
findings, moved = classify(old, new, cap)
control_file = 'index.html'
n2 = dict(new); n2[control_file] = '0' * 64
control, _ = classify(old, n2, n2)
record = {
    'format': 'pin-recapture-moves/1', 'bead': 'syzygy-3efd.48', 'date': '2026-11-30',
    'subject': {'path': TEST, 'oldCommit': full(old_commit), 'newCommit': full(new_commit),
                'oldSha256': hashlib.sha256(show(old_commit, TEST).encode()).hexdigest(),
                'newSha256': hashlib.sha256(show(new_commit, TEST).encode()).hexdigest()},
    'capture': {'base': full('3b0b64cc9'), 'revertedMerge': full('92d17e615'),
                'how': 'scratch worktree; this test file restored from the base and stopped after writing the digests; the five governance files the revert conflicted on kept at the base',
                'runs': ['2026-11-30T09:10:09Z', '2026-11-30T09:10:12Z'], 'runsIdentical': True},
    'population': {'spec': SPEC, 'at': full(spec_commit), 'sentence': population_sentence},
    'files': {'old': len(old), 'new': len(new), 'unmoved': sorted(p for p in old if old.get(p) == new.get(p)), 'changed': moved},
    'findings': findings, 'verdict': 'every moved file is in the population' if not findings else 'FINDINGS',
    'negativeControl': {'mutation': f'{control_file} altered in the new map', 'findings': control, 'refused': bool(control)},
}
open(out, 'w', encoding='utf-8').write(json.dumps(record, indent=2, ensure_ascii=False) + '\n')
print(record['verdict'], len(old), len(new), len(moved), findings, 'control:', control)
sys.exit(1 if findings or not control else 0)
