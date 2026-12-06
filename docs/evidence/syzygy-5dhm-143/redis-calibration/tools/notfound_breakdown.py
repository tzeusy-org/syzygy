"""Break down the counted not-found claims per arm: table rows, Syzygy-derived evidence blocks, and the rest; and whether a path the
checker's note names is absent from the screened tree but present at the pinned commit. Prints counts only."""
import json, re, subprocess, os
V = '/home/orca/.tmp/w-syzygy-5dhm.143/v3'
m = json.load(open(f'{V}/custody/checker-map.json'))
checks = {c['id']: c for c in json.load(open(f'{V}/sessions/checker/checks.json'))}
text = {s['id']: s['text'] for s in json.load(open(f'{V}/claims/checker-input.json'))['sentences']}
listing = subprocess.run(['git', '--git-dir', '/home/orca/.tmp/w-syzygy-5dhm.143/redis.git', 'ls-tree', '-r', '-z', '--name-only', '498ecd0d6d007db11ddb3aea9428552598a78622'], capture_output=True).stdout.decode().split('\0')
full = set(listing); dirs = {p.rsplit('/', 1)[0] for p in listing if '/' in p}
by_label = {}
for label, ids in m['order'].items():
    neutral = {v['id']: k for k, v in m['map'].items() if v['label'] == label}
    counted = 0; out = {'counted-not-found': 0, 'table-row': 0, 'derived-evidence-block': 0, 'other': 0, 'names-path-absent-from-screened-tree-but-in-commit': 0}
    for item in ids:
        if counted == 80: break
        c = checks[neutral[item]]
        if c['verdict'] == 'not-a-claim': continue
        counted += 1
        if c['verdict'] != 'not-found': continue
        t = text[neutral[item]]
        out['counted-not-found'] += 1
        if t.lstrip().startswith('|'): out['table-row'] += 1
        elif 'Derived by Syzygy' in t or 'derived by Syzygy' in t or 'computed by Syzygy' in t: out['derived-evidence-block'] += 1
        else: out['other'] += 1
        paths = re.findall(r'[\w./-]+', c.get('note', '') + ' ' + t)
        if any((p.rstrip('/') in full or p.rstrip('/') in dirs) and not os.path.exists(f'/home/orca/.tmp/w-syzygy-5dhm.143/tree/{p.rstrip("/")}') for p in paths if '/' in p or '.' in p):
            out['names-path-absent-from-screened-tree-but-in-commit'] += 1
    by_label[label] = out
print(json.dumps(by_label, indent=1))
