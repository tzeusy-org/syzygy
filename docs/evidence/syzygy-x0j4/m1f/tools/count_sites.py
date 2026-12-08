#!/usr/bin/env python3
"""Counts, by one script over both, what can be measured on the baseline sites and on the real run's site (syzygy-x0j4.4.6).

Per site: pages (.html files), figures (<figure> elements) and inline drawings (<svg> elements), and citations. A baseline
citation is a <cite> element naming `file.py:N` or `file.py:N-M` (a hyphen or an en dash), its file found by its title
attribute when it has one, else as the one tracked file with that basename; the real site's are its authored data-pex-ref
attributes. Each citation is resolved here against the subject at the commit (the whole tree, git objects only, not the
admitted set): the path is tracked and the lines exist. A citation into a file the real run's policy withheld is counted
apart. Statement support is not judged here.

Usage: python3 -I count_sites.py --subject <clone at the commit> --withheld <run-record.json> --site name=<dir> ... --out <json>
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
from pathlib import Path

COMMIT = '76dfda3dbbe33933fa68700320ad889a3b97aa6a'
CITE = re.compile(r'<cite([^>]*)>([^<]*)</cite>')
TITLE = re.compile(r'title="([^"]+)"')
SPAN = re.compile(r'([A-Za-z0-9_./-]+\.[a-z]+):(\d+)(?:\s*[-–]\s*(\d+))?')
REF = re.compile(r'data-pex-ref="([^"]+)"')
PEX = re.compile(r'^(.+)#L(\d+)(?:-L(\d+))?$')


def tracked(subject: Path) -> dict[str, int]:
    names = subprocess.run(['git', 'ls-tree', '-r', '-z', '--name-only', COMMIT], cwd=subject, capture_output=True, check=True).stdout
    out: dict[str, int] = {}
    for name in names.decode().split('\0'):
        if not name:
            continue
        blob = subprocess.run(['git', 'show', f'{COMMIT}:{name}'], cwd=subject, capture_output=True, check=True).stdout
        text = blob.decode('utf-8', 'replace')
        out[name] = len(text.splitlines())
    return out


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--subject', required=True, type=Path)
    parser.add_argument('--withheld', required=True, type=Path)
    parser.add_argument('--site', action='append', required=True)
    parser.add_argument('--out', required=True, type=Path)
    args = parser.parse_args()
    files = tracked(args.subject)
    by_base: dict[str, list[str]] = {}
    for name in files:
        by_base.setdefault(name.rsplit('/', 1)[-1], []).append(name)
    record = json.loads(args.withheld.read_text())
    withheld = {e['path'] for e in record['excluded'] if e['class'] == 'excluded-artifact'}
    result: dict[str, object] = {'subjectCommit': COMMIT, 'trackedFiles': len(files), 'withheldByPolicy': sorted(withheld), 'sites': {}}
    for spec in args.site:
        name, _, directory = spec.partition('=')
        root = Path(directory)
        pages = sorted(p for p in root.rglob('*.html'))
        text = {p: p.read_text(encoding='utf-8') for p in pages}
        cites: list[tuple[str | None, int, int]] = []
        unread: list[str] = []
        for body in text.values():
            for attrs, inner in CITE.findall(body):
                m = SPAN.search(inner)
                if not m:
                    unread.append(inner.strip()[:60])
                    continue
                title = TITLE.search(attrs)
                base, start, end = m.group(1), int(m.group(2)), int(m.group(3) or m.group(2))
                path = title.group(1) if title and title.group(1) in files else (base if base in files else (by_base.get(base.rsplit('/', 1)[-1], [None])[0] if len(by_base.get(base.rsplit('/', 1)[-1], [])) == 1 else None))
                cites.append((path, start, end))
            for ref in REF.findall(body):
                m = PEX.match(ref)
                if not m:
                    unread.append(ref[:60])
                    continue
                cites.append((m.group(1) if m.group(1) in files else None, int(m.group(2)), int(m.group(3) or m.group(2))))
        resolving = [c for c in cites if c[0] is not None and 1 <= c[1] <= c[2] <= files[c[0]]]
        result['sites'][name] = {
            'pages': len(pages),
            'figureElements': sum(b.count('<figure') for b in text.values()),
            'svgElements': sum(b.count('<svg') for b in text.values()),
            'citations': len(cites),
            'citationsResolvingAtCommit': len(resolving),
            'citationsIntoWithheldFiles': sum(1 for c in cites if c[0] in withheld),
            'citationsWithNoFileFound': sum(1 for c in cites if c[0] is None),
            'citationTextsNotRead': len(unread),
            'distinctFilesCited': len({c[0] for c in cites if c[0]}),
        }
    args.out.write_text(json.dumps(result, indent=1) + '\n')
    print(json.dumps(result['sites'], indent=1))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
