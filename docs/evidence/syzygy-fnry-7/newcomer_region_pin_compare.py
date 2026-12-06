"""For each dumped golden render, remove exactly the newcomer probe's region items (HTML <li> and machine.json reviewStatus entries)
and compare the result with the digest the test pins on main. Prints old/new digest per moved file as JSON.
Usage: pincompare.py <root> <dump> <out.json>"""
import hashlib, json, pathlib, re, subprocess, sys
root, dump, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), pathlib.Path(sys.argv[3])

def main_text(rel):
    return subprocess.run(['git', 'show', f'origin/main:{rel}'], cwd=root, capture_output=True, text=True, check=True).stdout

def table(text, const):
    body = text[text.index(f'const {const}'):]
    body = body[:body.index('};')]
    return dict(re.findall(r"'([^']+)': '([0-9a-f]{64})'", body))

def overrides(text, anchor):
    i = text.index(anchor)
    body = text[i:]
    body = body[body.index('expect(digests'):]
    body = body[:body.index('});')]
    return dict(re.findall(r"'([^']+)': '([0-9a-f]{64})'", body))

sf = main_text('packages/polaris-dossier/src/state-figures.test.ts')
rx = main_text('packages/polaris-dossier/src/running-example.test.ts')
cases = {
    'old-names': {**table(sf, 'V266_OLD_NAMES'), **overrides(sf, "it('keeps the v20 old-names pages")},
    'sequence': {**table(sf, 'V266_SEQUENCE'), **overrides(sf, "it('keeps the v22 sequence pages")},
    'stored': {**table(rx, 'STORED_RENDER_DIGESTS'), **overrides(rx, "it('renders a stored draft that passed check before this version")},
}
ITEM = re.compile(r'<li data-disclosure-id="review-status/newcomer(?:/[a-z-]+)?" data-label="[A-Za-z]+">.*?</li>', re.S)
sha = lambda b: hashlib.sha256(b).hexdigest()

def strip(name, data):
    if name.endswith('.html'):
        return ITEM.sub('', data.decode()).encode()
    if name.endswith('machine.json'):
        text = data.decode()
        doc = json.loads(text)
        doc['reviewStatus'] = [item for item in doc['reviewStatus'] if not item['id'].startswith('review-status/newcomer')]
        indent = 2 if text.startswith('{\n') else None
        seps = (',', ': ') if indent else (',', ':')
        body = json.dumps(doc, indent=indent, ensure_ascii=False, separators=seps)
        return (body + ('\n' if text.endswith('\n') else '')).encode()
    return data

result, bad = {}, []
for case, pins in cases.items():
    base = dump / case
    files = sorted(str(p.relative_to(base)) for p in base.rglob('*') if p.is_file())
    if sorted(pins) != files:
        bad.append(f'{case}: file sets differ {sorted(set(pins) ^ set(files))}')
    moves = []
    for name in files:
        data = (base / name).read_bytes()
        new = sha(data)
        if new == pins.get(name):
            continue
        stripped = sha(strip(name, data))
        moves.append({'file': name, 'old': pins.get(name), 'new': new, 'equalOnceProbeItemsRemoved': stripped == pins.get(name)})
    result[case] = moves
    print(case, len(files), 'files,', len(moves), 'moved,', sum(m['equalOnceProbeItemsRemoved'] for m in moves), 'equal once the probe items are removed', file=sys.stderr)
    for m in moves:
        if not m['equalOnceProbeItemsRemoved']:
            print('  not explained:', m['file'], file=sys.stderr)
out.write_text(json.dumps(result, indent=2) + '\n')
print('\n'.join(bad) or 'file sets equal', file=sys.stderr)
