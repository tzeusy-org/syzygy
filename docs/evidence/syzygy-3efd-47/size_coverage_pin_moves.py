#!/usr/bin/env python3
"""The 2.66 byte-identity pins in state-figures.test.ts, recaptured for size and coverage 2.70 (syzygy-3efd.47): which files moved
between the old and the new map, and whether each lies in 2.70's stated changed-bytes population.

2.70's spec states the bytes that change on every operator-agent render: "the new page; one item in every page's navigation; its
item on `contents.html`; its path in `machine.json`'s `pages` list, beside the `sizeMap` member; and the page count and byte totals
the size report states. No other byte of any other page changes". So a moved file is allowed where it is: the new page
`reference/coverage.html` (added); an HTML page (its navigation; `contents.html` also its contents item); `machine.json`; or
`size-report.html` / `size-report.json`; and `dossier.json` where the sentence names it. Any other moved, added or removed file is a finding.
Usage: size_coverage_pin_moves.py <repo> <old-commit> <new-commit> <spec-commit> <capture.json> <out.json>
"""
import hashlib, json, re, subprocess, sys

repo, old_commit, new_commit, spec_commit, capture, out = sys.argv[1:7]
TEST = 'packages/polaris-dossier/src/state-figures.test.ts'
SPEC = 'openspec/changes/dossier-size-coverage/proposed/polaris-generation/spec.md'
NEW_PAGE = 'reference/coverage.html'
SIZE_REPORT = {'size-report.html', 'size-report.json'}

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

def allowed(path):
    if path == NEW_PAGE: return 'the new page'
    if path == 'contents.html': return 'navigation item and contents item'
    if path == 'machine.json': return "`pages` list entry and the `sizeMap` member"
    if path == 'dossier.json' and '`dossier.json`' in population_sentence: return 'page-list entry'
    if path in SIZE_REPORT: return 'page count and byte totals'
    if path.endswith('.html'): return 'navigation item'
    return None

spec = show(spec_commit, SPEC)
population_sentence = re.search(r'The bytes that change are those of every operator-agent render: .*?(?= No other byte)', spec).group(0)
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
        why = allowed(path) if change != 'removed' else None
        if change == 'added' and path != NEW_PAGE:
            why = None
        moved.append({'file': path, 'change': change, 'inPopulation': why is not None, 'as': why})
        if why is None:
            findings.append(f'{name}: {path} {change}, outside 2.70\'s changed-bytes population')
    result[name] = {'filesOld': len(o), 'filesNew': len(n), 'unmoved': sorted(p for p in o if o.get(p) == n.get(p)), 'changed': moved}

record = {
    'format': 'pin-recapture-moves/1', 'bead': 'syzygy-3efd.47', 'date': '2026-11-30',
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
