#!/usr/bin/env python3
"""Counts the four baseline sites (runs A to D) with the M1-F counter, widened to the citation markup runs C and D used.

../../m1f/tools/count_sites.py reads a baseline citation only from a <cite> element; runs C and D wrote theirs as
<code class="cite"> (run C) and <code class="src"> (run D), which it reads as zero citations. This script loads that
counter unchanged and replaces only its citation pattern with one that also accepts those two forms, so every other rule
(file resolution, line check, withheld set) stays the M1-F one. It also counts, per site, file:line texts written inside
SVG <text> elements, which neither pattern reads (the M1-F footnote's measure).

Usage: python3 -I count_baseline_sites.py <count_sites.py arguments>
"""
from __future__ import annotations

import importlib.util
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
WIDE = re.compile(r'<(?:cite|code class="(?:cite|src)")([^>]*)>([^<]*)</(?:cite|code)>')
SVG_TEXT = re.compile(r'<text\b[^>]*>(.*?)</text>', re.S)
FILE_LINE = re.compile(r'[A-Za-z0-9_./-]+[.]py:[0-9]+')


def main() -> int:
    spec = importlib.util.spec_from_file_location('count_sites', HERE.parent.parent / 'm1f' / 'tools' / 'count_sites.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    module.CITE = WIDE
    code = module.main()
    out = Path(sys.argv[sys.argv.index('--out') + 1])
    result = json.loads(out.read_text())
    result['citationPattern'] = WIDE.pattern
    for spec_arg in [sys.argv[i + 1] for i, a in enumerate(sys.argv) if a == '--site']:
        name, _, directory = spec_arg.partition('=')
        texts = [m for p in sorted(Path(directory).rglob('*.html')) for m in SVG_TEXT.findall(p.read_text(encoding='utf-8'))]
        result['sites'][name]['fileLineInsideSvgTextNotCounted'] = sum(len(FILE_LINE.findall(t)) for t in texts)
    out.write_text(json.dumps(result, indent=1) + '\n')
    return code


if __name__ == '__main__':
    raise SystemExit(main())
