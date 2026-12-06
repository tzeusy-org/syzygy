#!/usr/bin/env python3
"""syzygy-5dhm.146: where each not-found sentence of the syzygy-5dhm.143 Redis calibration was written.

For every sentence the claim checker marked `not-found` (docs/evidence/syzygy-5dhm-143/redis-calibration/checks.json), find the rendered
pages of the two stored runs whose visible text holds the sentence, and whether any stored draft revision of either run holds it. The
sentences are the checker's own text; a table row is probed by its cells joined with single spaces, the way the page text reads once tags
are stripped. Reads only: the calibration directory, and each run's `site/0/**/*.html` and `drafts/rev-*.json` under the state directory.
Prints one JSON record: the inputs with their sha256, each sentence's pages and draft hits, and the totals.

Usage: python3 locate_not_found.py <calibration-dir> <state-dir> <run-id> [<run-id> ...]
"""
import glob, hashlib, html, json, os, re, sys

def sha(path):
    return hashlib.sha256(open(path, 'rb').read()).hexdigest()

def visible(text):
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', text)))

def probe_of(sentence):
    if sentence.startswith('|'):
        return ' '.join(c.strip() for c in sentence.strip('| ').split('|') if c.strip())[:60]
    return sentence[:60]

def main():
    cal, state, runs = sys.argv[1], sys.argv[2], sys.argv[3:]
    checks_path, input_path = f'{cal}/checks.json', f'{cal}/checker-input.json'
    sentences = {s['id']: s['text'] for s in json.load(open(input_path))['sentences']}
    not_found = [c for c in json.load(open(checks_path)) if c['verdict'] == 'not-found']
    pages, drafts, inputs = {}, {}, {'checks': {'path': checks_path, 'sha256': sha(checks_path)}, 'checkerInput': {'path': input_path, 'sha256': sha(input_path)}}
    for run in runs:
        site = f'{state}/{run}/site/0'
        files = sorted(glob.glob(f'{site}/**/*.html', recursive=True))
        revs = sorted(glob.glob(f'{state}/{run}/drafts/rev-*.json'))
        inputs[run] = {'pages': len(files), 'pagesSha256': hashlib.sha256(b''.join(sha(f).encode() for f in files)).hexdigest(),
                       'draftRevisions': len(revs), 'draftsSha256': hashlib.sha256(b''.join(sha(f).encode() for f in revs)).hexdigest()}
        for f in files:
            pages[f'{run}:{os.path.relpath(f, site)}'] = visible(open(f, encoding='utf-8').read())
        for f in revs:
            drafts[f'{run}:{os.path.basename(f)}'] = re.sub(r'\s+', ' ', open(f, encoding='utf-8').read())
    rows = []
    for check in not_found:
        probe = probe_of(sentences[check['id']])
        # A draft holds a table row as JSON cells, so a row is also probed by its numeric cells alone, where it has two or more: one
        # number alone (300) occurs in any long draft by chance.
        numbers = re.findall(r'\b\d{3,}\b', probe)
        rows.append({
            'id': check['id'], 'sentence': sentences[check['id']], 'checkerNote': check['note'],
            'pages': sorted({k.split(':', 1)[1] for k, v in pages.items() if probe in v}),
            'draftHits': sorted(k for k, v in drafts.items() if probe in v or (len(numbers) >= 2 and all(n in v for n in numbers))),
        })
    by_page = {}
    for r in rows:
        key = 'none' if not r['pages'] else r['pages'][0]
        by_page[key] = by_page.get(key, 0) + 1
    print(json.dumps({
        'format': 'syzygy-5dhm-146/not-found-trace/1',
        'subject': 'the not-found sentences of the syzygy-5dhm.143 Redis calibration, traced to the stored runs\' rendered pages and drafts',
        'inputs': inputs, 'notFound': len(rows),
        'onAPage': sum(1 for r in rows if r['pages']), 'inADraft': sum(1 for r in rows if r['draftHits']),
        'byFirstPage': dict(sorted(by_page.items())), 'rows': rows,
    }, indent=1, ensure_ascii=False))

if __name__ == '__main__':
    main()
