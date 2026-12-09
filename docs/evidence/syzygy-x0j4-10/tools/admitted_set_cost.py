#!/usr/bin/env python3
"""What the admitted set kept from the M1-F real run, and where the assessment says the explanation was worse for it.

Reads, at the paths below, the M1-F real run's record (the command's own run-record.json), the phase-1 stand-in record (for the
detector ids per withheld file) and the retained fresh assessment of the real run's site (M1F-ASSESSMENT-RAW.md). Writes one
JSON record to stdout. Every count is computed here; the kind of each excluded path is decided by KIND_RULES, first match wins,
and the rules are printed into the record so the grouping can be re-derived (syzygy-x0j4.10).

Usage: python3 -I docs/evidence/syzygy-x0j4-10/tools/admitted_set_cost.py > docs/evidence/syzygy-x0j4-10/m1f-admitted-set-cost-2026-12-09.json
"""
import collections
import hashlib
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[4]
M1F = ROOT / 'docs/evidence/syzygy-x0j4/m1f'
RUN_RECORD = M1F / 'real-2026-12-08/output/run-record.json'
STAND_IN = M1F / 'stand-in-record-2026-12-08.json'
ASSESSMENT = M1F / 'assessment-2026-12-08/M1F-ASSESSMENT-RAW.md'

# (kind, predicate over the repository-relative path), first match wins.
KIND_RULES = [
    ('test TLS material under tests/certs/', r'^tests/certs/'),
    ('CI and bot configuration under .github/', r'^\.github/(workflows/|dependabot\.yml$)'),
    ('GitHub community files under .github/', r'^\.github/'),
    ('library source under src/requests/', r'^src/requests/'),
    ('tests under tests/', r'^tests/'),
    ('images and logos', r'\.(png|ai|svg)$'),
    ('documentation and its theme and build files', r'^(docs/|HISTORY\.md$)'),
    ('build, packaging and tool configuration', r'.'),
]

# A table row of the assessment's Part 2: | id | statement | reference | lines read | judgement | reason |
ROW = re.compile(r'^\| (\w+) \| (.*) \| (.*) \| (.*) \| (supports|does not support|cannot tell) \| (.*) \|$')
# A reason that rests on the admitted set: it says "admitted" (as in "not admitted", "non-admitted", "from admitted source"),
# or names by basename an excluded file of the library's own source. Built in main(), from the run record's exclusions.
def not_admitted_pattern(excluded: list) -> re.Pattern:
    names = sorted(pathlib.PurePosixPath(e['path']).name for e in excluded if e['path'].startswith('src/') and e['path'].endswith('.py'))
    return re.compile('admitted|' + '|'.join(re.escape(n) for n in names), re.IGNORECASE)


# Places the assessment says the explanation was worse for the admitted set, each by the assessment's line and a literal the line
# must hold (checked when this runs, so a changed assessment fails here rather than mis-citing). Chosen by reading; the
# selection is the bead worker's, the words are the assessment's.
WORSE = [
    (47, 'happens inside `sessions.py`, which the site says is not admitted',
     'the journey cannot connect its input to a Request: the hand-off is in sessions.py'),
    (48, 'Sending, the transport, and the `Response` are dashed "not in source" boxes',
     'the outcome stops at a PreparedRequest; sending, the transport and the response are not explained'),
    (86, 'the redirect handling that would call it is in `sessions.py`, which is not admitted',
     'when rewind_body is called is Unknown, because its caller is in sessions.py'),
    (90, 'how a redirect is followed',
     'redirects, the default timeout and default retries are Unknowns on conditions.html, all handled outside the admitted set'),
    (123, 'The layering below it rests on sessions.py/adapters.py, which are not admitted',
     'the overview figure\'s layer stack cannot be told from the cited lines'),
    (136, 'go through sessions.py, which is not shown',
     'statement 48 does not support its claim, in part because the path from requests.get runs through sessions.py'),
]


def sha256(path: pathlib.Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def kind(path: str) -> str:
    for name, pattern in KIND_RULES:
        if re.search(pattern, path):
            return name
    raise AssertionError(path)


def main() -> None:
    record = json.loads(RUN_RECORD.read_text(encoding='utf-8'))
    stand_in = json.loads(STAND_IN.read_text(encoding='utf-8'))
    excluded = record['excluded']
    admitted = record['admitted']
    by_class: dict[str, dict[str, list[str]]] = collections.defaultdict(lambda: collections.defaultdict(list))
    for entry in excluded:
        by_class[entry['class']][kind(entry['path'])].append(entry['path'])
    detectors = next(s for s in stand_in['surprises'] if 'detectors' in s)['detectors']

    NOT_ADMITTED = not_admitted_pattern(excluded)
    lines = ASSESSMENT.read_text(encoding='utf-8').split('\n')
    rows = []
    for number, line in enumerate(lines, start=1):
        match = ROW.match(line)
        if match and match.group(5) != 'supports':
            rows.append({'line': number, 'item': match.group(1), 'judgement': match.group(5),
                         'reasonRestsOnTheAdmittedSet': bool(NOT_ADMITTED.search(match.group(6)))})
    worse = []
    for number, literal, reading in WORSE:
        if literal not in lines[number - 1]:
            raise SystemExit(f'the assessment line {number} no longer holds: {literal}')
        worse.append({'line': number, 'quoted': literal, 'reading': reading})
    mentions = [number for number, line in enumerate(lines, start=1) if NOT_ADMITTED.search(line)]

    out = {
        'record': 'polaris-explanation: what the admitted set kept out of the M1-F real run, and where the assessment found the explanation worse for it',
        'bead': 'syzygy-x0j4.10',
        'tool': 'docs/evidence/syzygy-x0j4-10/tools/admitted_set_cost.py',
        'label': '[Observed] counts, classes and paths from the run record; [Inferred] the kind grouping (kindRules) and the whereWorse readings, each anchored to a quoted assessment line',
        'date': '2026-12-09',
        'subject': {
            'repository': 'https://github.com/psf/requests',
            'commit': record['subject']['commit'],
            'trackedFiles': len(admitted) + len(excluded),
        },
        'inputs': {
            str(RUN_RECORD.relative_to(ROOT)): sha256(RUN_RECORD),
            str(STAND_IN.relative_to(ROOT)): sha256(STAND_IN),
            str(ASSESSMENT.relative_to(ROOT)): sha256(ASSESSMENT),
        },
        'screeningPolicyIdentity': record['screeningPolicy']['identity'],
        'kindRules': [{'kind': name, 'pathPattern': pattern} for name, pattern in KIND_RULES],
        'admitted': {'count': len(admitted), 'byClass': dict(collections.Counter(a['class'] for a in admitted))},
        'excluded': {
            'count': len(excluded),
            'byClass': {
                cls: {'count': sum(len(v) for v in kinds.values()),
                      'byKind': {k: {'count': len(v), 'paths': sorted(v)} for k, v in sorted(kinds.items())}}
                for cls, kinds in sorted(by_class.items())
            },
            'detectorsPerExcludedArtifact': {
                'from': str(STAND_IN.relative_to(ROOT)) + ' surprises[0].detectors (detector ids and line numbers, no matched text)',
                'entries': detectors,
                'unnamed': sorted(e['path'] for e in excluded if e['class'] == 'excluded-artifact' and e['path'] not in detectors),
            },
        },
        'assessment': {
            'whereWorse': worse,
            'judgementsOtherThanSupports': rows,
            'linesMatchingThePattern': mentions,
            'pattern': NOT_ADMITTED.pattern + ' (case-insensitive): over the reason column of each Part 2 row, and over every line for linesMatchingThePattern',
        },
    }
    json.dump(out, sys.stdout, indent=1, ensure_ascii=False)
    sys.stdout.write('\n')


if __name__ == '__main__':
    main()
