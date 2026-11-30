#!/usr/bin/env python3
"""The stored-draft render pin in running-example.test.ts, recaptured for example premise 2.71 rebuilt over size and coverage 2.70
(syzygy-3efd.55): which files moved between the old map (captured at 2f469ec2f, version 2.69) and the new one, and whether each lies in
2.70's stated changed-bytes population. 2.71 itself moves no rendered byte (check-only), so every move must be 2.70's.

2.70's spec states: "The bytes that change are those of every operator-agent render: the new page; one item in every page's
navigation; its item on `contents.html`; its path in `machine.json`'s `pages` list, beside the `sizeMap` member; its entry, with its
path and reading depth, in `dossier.json`'s page list; and the page count and byte totals the size report states." So a moved file is
allowed where it is: `reference/coverage.html` (added); an HTML page (its navigation); `machine.json`; `dossier.json`; or
`size-report.html` / `size-report.json`. Any other moved, added or removed file is a finding. The negative control applies the same
classification to a map where one non-HTML file outside that population (`derived-structure.json`) is also moved, and must refuse it.
Usage: example_premise_pin_moves.py <repo> <old-commit> <spec-commit> <new-capture.json> <out.json>
"""
import hashlib, json, re, subprocess, sys

repo, old_commit, spec_commit, capture, out = sys.argv[1:6]
TEST = 'packages/polaris-dossier/src/running-example.test.ts'
SPEC = 'openspec/changes/dossier-size-coverage/proposed/polaris-generation/spec.md'
SENTENCE = "The bytes that change are those of every operator-agent render: the new page;"

def show(commit, path):
    return subprocess.run(['git', '-C', repo, 'show', f'{commit}:{path}'], capture_output=True, text=True, check=True).stdout

def full(commit):
    return subprocess.run(['git', '-C', repo, 'rev-parse', commit], capture_output=True, text=True, check=True).stdout.strip()

spec = show(spec_commit, SPEC)
at = spec.index(SENTENCE)
population_sentence = spec[at:spec.index('\n', at)].split(' No other byte')[0]
for needle in ('the new page', "every page's navigation", '`contents.html`', "`machine.json`'s `pages` list", "`dossier.json`'s page list", 'the size report'):
    assert needle in population_sentence, needle

def allowed(path):
    if path == 'reference/coverage.html': return 'the new page'
    if path == 'contents.html': return 'navigation item and contents item'
    if path == 'machine.json': return '`pages` list entry and the `sizeMap` member'
    if path == 'dossier.json': return 'page-list entry'
    if path in ('size-report.html', 'size-report.json'): return 'page count and byte totals'
    if path.endswith('.html'): return 'navigation item'
    return None

text = show(old_commit, TEST)
m = re.search(r"const STORED_RENDER_DIGESTS: Record<string, string> = \{\n(.*?)\n\};\n", text, re.S)
old = dict(re.findall(r"^  '([^']+)': '([0-9a-f]{64})',$", m.group(1), re.M))
raw = open(capture, encoding='utf-8').read()
new = json.loads(raw)

def classify(old, new):
    changed, findings = [], []
    for path in sorted(set(old) | set(new)):
        if old.get(path) == new.get(path):
            continue
        change = 'added' if path not in old else 'removed' if path not in new else 'moved'
        why = allowed(path) if change != 'removed' else None
        if change == 'added' and path != 'reference/coverage.html':
            why = None
        changed.append({'file': path, 'change': change, 'inPopulation': why is not None, 'as': why})
        if why is None:
            findings.append(f'{path} {change}, outside 2.70\'s stated population')
    return changed, findings

changed, findings = classify(old, new)
control = dict(new); control['derived-structure.json'] = '0' * 64
_, control_findings = classify(old, control)
record = {
    'format': 'pin-recapture-moves/1', 'bead': 'syzygy-3efd.55', 'date': '2026-11-30',
    'subject': {'path': TEST, 'oldCommit': full(old_commit), 'constant': 'STORED_RENDER_DIGESTS'},
    'capture': {'file': capture.split('/')[-1], 'sha256': hashlib.sha256(raw.encode()).hexdigest(),
                'base': '753943173 (main after #1096, size and coverage 2.70; no 2.71 code)',
                'method': ('a scratch worktree at 753943173 with this branch\'s running-example.test.ts, its premiseFindings import '
                           'stubbed, the stored-draft render test changed to print its digest map; run twice, identical'),
                'runs': ['2026-11-30T04:07:11Z', '2026-11-30T04:07:14Z'], 'identical': True},
    'population': {'spec': SPEC, 'at': full(spec_commit), 'sentence': population_sentence},
    'filesOld': len(old), 'filesNew': len(new), 'unmoved': sorted(p for p in old if old[p] == new.get(p)),
    'changed': changed, 'findings': findings, 'verdict': 'every move in population' if not findings else 'REFUSED',
    'negativeControl': {'mutation': 'derived-structure.json digest replaced by 64 zeros in the new map',
                        'findings': control_findings, 'refused': bool(control_findings)},
}
open(out, 'w', encoding='utf-8').write(json.dumps(record, indent=2, ensure_ascii=False) + '\n')
print(record['verdict'], len(changed), 'changed;', 'control refused' if control_findings else 'CONTROL ACCEPTED')
sys.exit(1 if findings or not control_findings else 0)
