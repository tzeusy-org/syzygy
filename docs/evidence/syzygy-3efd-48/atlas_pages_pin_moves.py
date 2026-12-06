#!/usr/bin/env python3
"""The 2.66 byte-identity pins in state-figures.test.ts, recaptured for atlas pages 2.73 (syzygy-3efd.48): which files moved between the
old and the new map, and whether each lies in 2.73's stated changed-bytes population.

2.73's spec states the bytes that change: "on every operator-agent render, `machine.json`'s `atlas` member and
`reference/coverage.html`'s note and atlas line, with the size report's measures of them and, through them, the rendered-design packet;
and, where the member is `derived`, the atlas pages; one item in every page's navigation; its item on `contents.html`; ...". Neither pinned
fixture triggers the atlas, so no atlas page may appear, and the only files allowed to move are `machine.json`,
`reference/coverage.html` and `size-report.html` / `size-report.json`. Any other moved, added or removed file is a finding; a file the
derived arm alone allows (a navigation item, `contents.html`, `dossier.json`) is a finding too, since no atlas page was added.
Usage: atlas_pages_pin_moves.py <repo> <old-commit> <new-commit> <spec-commit> <capture.json> <out.json>
"""
import hashlib, json, re, subprocess, sys

repo, old_commit, new_commit, spec_commit, capture, out = sys.argv[1:7]
TEST = 'packages/polaris-dossier/src/state-figures.test.ts'
SPEC = 'openspec/changes/dossier-atlas-pages/proposed/polaris-generation/spec.md'
EVERY_RENDER = {'machine.json': "the `atlas` member", 'reference/coverage.html': 'its note and atlas line',
                'size-report.html': "the size report's measures", 'size-report.json': "the size report's measures"}

def show(commit, path):
    return subprocess.run(['git', '-C', repo, 'show', f'{commit}:{path}'], capture_output=True, text=True, check=True).stdout

def full(commit):
    return subprocess.run(['git', '-C', repo, 'rev-parse', commit], capture_output=True, text=True, check=True).stdout.strip()

def maps(text):
    found = {}
    for name in ('V266_OLD_NAMES', 'V266_SEQUENCE'):
        m = re.search(r'const ' + name + r": Readonly<Record<string, string>> = \{\n(.*?)\n\};\n", text, re.S)
        found[name] = dict(re.findall(r"^  '([^']+)': '([0-9a-f]{64})',$", m.group(1), re.M))
    return found

spec = show(spec_commit, SPEC)
population_sentence = re.search(r"The bytes that change are, on every operator-agent render, .*?(?= No other byte)", spec).group(0)
for path in ('`machine.json`', '`reference/coverage.html`', 'the size report'):
    assert path in population_sentence, path
old, new = maps(show(old_commit, TEST)), maps(show(new_commit, TEST))
cap = json.load(open(capture))
findings, result = [], {}
for name in ('V266_OLD_NAMES', 'V266_SEQUENCE'):
    o, n = old[name], new[name]
    if n != cap[name]:
        findings.append(f'{name}: the committed map is not the capture')
    moved = []
    for path in sorted(set(o) | set(n)):
        if o.get(path) == n.get(path):
            continue
        change = 'added' if path not in o else 'removed' if path not in n else 'moved'
        why = EVERY_RENDER.get(path) if change == 'moved' else None
        moved.append({'file': path, 'change': change, 'inPopulation': why is not None, 'as': why})
        if why is None:
            findings.append(f'{name}: {path} {change}, outside 2.73\'s changed-bytes population for an atlas not derived')
    result[name] = {'filesOld': len(o), 'filesNew': len(n), 'unmoved': sorted(p for p in o if o.get(p) == n.get(p)), 'changed': moved}

record = {
    'format': 'pin-recapture-moves/1', 'bead': 'syzygy-3efd.48', 'date': '2026-11-30',
    'subject': {'path': TEST, 'oldCommit': full(old_commit), 'newCommit': full(new_commit),
                'oldSha256': hashlib.sha256(show(old_commit, TEST).encode()).hexdigest(),
                'newSha256': hashlib.sha256(show(new_commit, TEST).encode()).hexdigest()},
    'capture': {'base': None, 'revertedMerge': None, 'runs': None},
    'population': {'spec': SPEC, 'at': full(spec_commit), 'sentence': population_sentence},
    'maps': result, 'findings': findings, 'verdict': 'every moved file is in the population' if not findings else 'FINDINGS',
}
open(out, 'w', encoding='utf-8').write(json.dumps(record, indent=2, ensure_ascii=False) + '\n')
print(record['verdict'], {k: (v['filesOld'], v['filesNew'], len(v['changed']), len(v['unmoved'])) for k, v in result.items()}, findings)
sys.exit(1 if findings else 0)
