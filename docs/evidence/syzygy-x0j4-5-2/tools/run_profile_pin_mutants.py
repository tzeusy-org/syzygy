#!/usr/bin/env python3
"""Rule-6 mutants for the design-profile pin (syzygy-x0j4.5.2, part 3): the recipe's `profile.json` names design profile
version 2 by its version and the sha256 of `docs/polaris-explanation/DESIGN-PROFILE.md`, and coach-packet.test.ts's
'names design profile version 2 by the digest of the file the specification names' checks both.

Each mutant replaces literal fragments (`old`, each occurring exactly once) with `new` in one or two files, runs the test
file, records the outcome and the test counts, and restores every file byte for byte. A run reporting zero tests counts as
survived. The unmutated file runs twice first, and both runs must agree test by test. Replaces the hand-run record of
22edf47af, whose fragments were described rather than literal (#1222 review, N3).

Usage, from the root of a clean checkout at the commit to record (MUTANT_TMP_ROOT: a short directory):
  python3 docs/evidence/syzygy-x0j4-5-2/tools/run_profile_pin_mutants.py --out <record.json>
It rewrites sources in place while it runs: do not edit the tree until it exits.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
PROFILE = 'docs/polaris-explanation/DESIGN-PROFILE.md'
PIN = 'packages/polaris-explanation/recipe/profile.json'
TEST = 'apps/syzygy/src/explain/coach-packet.test.ts'
PROJECT = 'integration'
HEADING = '# Polaris explanation — design profile, version 2'
RUN_ROOT = Path(tempfile.mkdtemp(prefix='mpp-', dir=os.environ.get('MUTANT_TMP_ROOT') or None))
RUNS = [0]


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def git(*args: str) -> str:
    return subprocess.run(['git', *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout.strip()


def mutants() -> list[dict]:
    """Each mutant's literal edits, derived from the files as committed."""
    profile = (ROOT / PROFILE).read_text(encoding='utf-8')
    pinned = sha256((ROOT / PROFILE).read_bytes())
    relabelled = profile.replace(HEADING, HEADING.replace('version 2', 'version 1'), 1)
    return [
        {'id': 'P2-1', 'falsifier': 'the profile file is version 1 and the pin carries its digest, so only the version check can catch it',
         'edits': [(PROFILE, HEADING, HEADING.replace('version 2', 'version 1')),
                   (PIN, f'"sha256": "{pinned}"', f'"sha256": "{sha256(relabelled.encode("utf-8"))}"')]},
        {'id': 'P2-2', 'falsifier': 'the pin names version 1 of an unchanged profile',
         'edits': [(PIN, '"version": 2', '"version": 1')]},
        {'id': 'P2-3', 'falsifier': 'the profile file changes and the pin does not',
         'edits': [(PROFILE, None, 'x\n')]},
    ]


def run_test() -> dict:
    RUNS[0] += 1
    tmp = RUN_ROOT / str(RUNS[0])
    tmp.mkdir()
    with tempfile.TemporaryDirectory() as scratch:
        report = Path(scratch) / 'report.json'
        proc = subprocess.run(['npx', 'vitest', 'run', '--project', PROJECT, TEST, '--reporter=json', f'--outputFile={report}'],
                              cwd=ROOT, capture_output=True, text=True, timeout=900, env={**os.environ, 'TMPDIR': str(tmp)})
        tests = []
        if report.exists():
            for result in json.loads(report.read_text()).get('testResults', []):
                for case in result.get('assertionResults', []):
                    tests.append((case['fullName'], case['status']))
    failed = sorted(name for name, status in tests if status == 'failed')
    return {'exitCode': proc.returncode, 'total': len(tests), 'passed': sum(1 for _, s in tests if s == 'passed'),
            'failed': failed, 'states': sorted(tests)}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--out', required=True)
    args = parser.parse_args()
    if git('status', '--porcelain', '--untracked-files=no') != '':
        print('the tracked tree is not clean; commit first', file=sys.stderr)
        return 2
    commit = git('rev-parse', 'HEAD')
    digests = {path: sha256((ROOT / path).read_bytes()) for path in (PROFILE, PIN, TEST)}
    unmutated = [run_test(), run_test()]
    identical = unmutated[0]['states'] == unmutated[1]['states']
    green = all(run['exitCode'] == 0 and not run['failed'] and run['total'] > 0 for run in unmutated)
    records = []
    for mutant in mutants():
        originals = {}
        written = []
        for file, old, new in mutant['edits']:
            target = ROOT / file
            originals.setdefault(file, target.read_bytes())
            text = target.read_text(encoding='utf-8')
            if old is None:
                text, old_written = text + new, '<end of file>'
            else:
                if text.count(old) != 1:
                    print(f"{mutant['id']}: the old fragment occurs {text.count(old)} times in {file}", file=sys.stderr)
                    for path, data in originals.items():
                        (ROOT / path).write_bytes(data)
                    return 2
                text, old_written = text.replace(old, new), old
            target.write_bytes(text.encode('utf-8'))
            written.append({'file': file, 'subjectSha256': digests[file], 'old': old_written, 'new': new})
        try:
            result = run_test()
        finally:
            for path, data in originals.items():
                (ROOT / path).write_bytes(data)
        restored = all(sha256((ROOT / path).read_bytes()) == digests[path] for path in originals)
        killed = result['total'] > 0 and len(result['failed']) > 0
        records.append({'id': mutant['id'], 'falsifier': mutant['falsifier'], 'edits': written,
                        'command': f'npx vitest run --project {PROJECT} {TEST}', 'exitCode': result['exitCode'],
                        'total': result['total'], 'passed': result['passed'], 'failedTests': result['failed'],
                        'outcome': 'killed' if killed else 'survived', 'restored': restored})
        print(f"{mutant['id']}: {records[-1]['outcome']} ({len(result['failed'])} failed, {result['passed']} passed, of {result['total']})")
    record = {
        'format': 'syzygy-x0j4.5.2/mutants/2',
        'title': 'syzygy-x0j4.5.2 rule-6 mutants: the recipe pins design profile version 2 by version and digest',
        'commit': commit,
        'subjectSha256': digests,
        'tool': 'docs/evidence/syzygy-x0j4-5-2/tools/run_profile_pin_mutants.py',
        'supersedes': 'the hand-run record of 22edf47af, kept in this file until this run replaced it (#1222 review, N3)',
        'unmutatedRunsGreen': green,
        'unmutatedRunsIdentical': identical,
        'unmutated': [{k: v for k, v in run.items() if k != 'states'} for run in unmutated],
        'mutants': records,
        'killed': sum(1 for r in records if r['outcome'] == 'killed'),
        'survived': sum(1 for r in records if r['outcome'] == 'survived'),
        'of': len(records),
    }
    Path(args.out).write_text(json.dumps(record, indent=2, ensure_ascii=False) + '\n')
    print(f"{record['killed']} killed, {record['survived']} survived, of {record['of']}; unmutated green {green}, identical {identical}")
    return 0 if green and identical and record['survived'] == 0 and all(r['restored'] for r in records) else 1


if __name__ == '__main__':
    try:
        status = main()
    finally:
        shutil.rmtree(RUN_ROOT, ignore_errors=True)
    sys.exit(status)
