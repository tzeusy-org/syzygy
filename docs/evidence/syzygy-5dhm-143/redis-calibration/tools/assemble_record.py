#!/usr/bin/env python3
"""Assemble the version 3 Redis calibration's two arm records (syzygy-5dhm.143) from the session usage log, the dossier runs' close
records, the tally script's scores and the claim tallies. Copies figures only; judges nothing (the scorer applies the win rule).

    python3 assemble_record.py <calibration dir> <protocol sha256> <out dir>

The calibration dir holds usage.jsonl, scores.json (benchmark_v3_tally.py score), tallies.json (benchmark_claim_sample_v3.py tally)
and arms/ (the texts, for word counts).
"""
import datetime
import json
import pathlib
import re
import sys

STATE = pathlib.Path('/home/orca/.local/state/syzygy-dossier')
RUNS = {'polaris-r1': 'run-47a6dba6caca14c571958397693c47e6', 'polaris-r2': 'run-1011406326c73590e7718ad3b442cf93'}
SUBJECT = {'repository': 'github.com/redis/redis', 'commit': '498ecd0d6d007db11ddb3aea9428552598a78622'}


def words(path: pathlib.Path) -> int:
    files = [path] if path.is_file() else sorted(path.rglob('*.md'))
    return sum(len(re.findall(r'\S+', f.read_text(encoding='utf-8'))) for f in files)


def instant(text: str) -> datetime.datetime:
    return datetime.datetime.fromisoformat(text.replace('Z', '+00:00'))


def main() -> int:
    cal, protocol, out = pathlib.Path(sys.argv[1]), sys.argv[2], pathlib.Path(sys.argv[3])
    turns = [json.loads(line) for line in (cal / 'usage.jsonl').read_text().splitlines() if line.strip()]
    if not all(t['ok'] for t in turns):
        raise SystemExit('a session turn failed; its figures are Unknown and this assembler does not guess them')
    session = {}
    for t in turns:
        s = session.setdefault(t['session'], {'tokens': 0, 'seconds': 0, 'models': set(), 'operatorMinutes': 0})
        s['tokens'] += t['totalTokens']
        s['seconds'] += t['wallSeconds']
        s['models'].update(t['models'])
        s['operatorMinutes'] += t['operatorMinutes']
    scores = json.loads((cal / 'scores.json').read_text())
    tallies = json.loads((cal / 'tallies.json').read_text())
    claim = lambda label: {k: tallies[label][k] for k in ('sampled', 'supported', 'partly', 'contradicted', 'notFound')}
    alone = lambda arm, text: {**{k: scores[arm][k] for k in ('comprehension', 'depth', 'tasks', 'notStated')}, 'words': words(cal / 'arms' / text)}
    asking = lambda arm, name: {'comprehension': scores[arm]['comprehension'], 'depth': scores[arm]['depth'], 'correct': scores[arm]['correct'],
                                'tokens': session[name]['tokens'], 'seconds': session[name]['seconds']}
    others = sorted(set().union(*(session[n]['models'] for n in session if n in ('key', 'alone-plain', 'alone-r1', 'alone-r2', 'grader', 'checker'))))
    out.mkdir(parents=True, exist_ok=True)
    for label, run in RUNS.items():
        record = json.loads((STATE / run / 'record.json').read_text())
        declared = json.loads((STATE / run / 'run.json').read_text())
        usage = record['sessionUsage']
        total = usage['total']['tokens']['total'] if usage.get('label') == 'Inferred' and usage['total']['tokens']['total']['state'] == 'counted' else None
        started = instant(declared['subject']['pinnedRevision']['pinnedAt'])
        seconds = round((instant(record['closedAt']) - started).total_seconds())
        short = label.split('-')[1]
        value = {
            'format': 'polaris-benchmark-record/3', 'protocolSha256': protocol, 'subject': SUBJECT, 'run': run, 'pass': 0, 'opponent': 'equal-reach',
            'models': {'polaris': [declared['declared']['model']], 'opponent': sorted(session['plain']['models']),
                       'mayAsk': sorted(session[f'mayask-{short}']['models']), 'sourceReader': sorted(session['source-reader']['models']), 'others': others},
            'artifactAlone': {'polaris': alone(f'{label}-alone', label), 'opponent': alone('plain-alone', 'plain.md')},
            'claims': {'polaris': claim(label), 'opponent': claim('plain')},
            'cost': {'polarisTokens': None if total is None else total['value'], 'opponentTokens': session['plain']['tokens']},
            'reportedCost': {'polarisSeconds': seconds, 'opponentSeconds': session['plain']['seconds'], 'polarisOperatorMinutes': None, 'opponentOperatorMinutes': session['plain']['operatorMinutes']},
            'withAsking': {'polaris': asking(f'{label}-mayask', f'mayask-{short}'), 'sourceReader': asking('source-reader', 'source-reader')},
        }
        (out / f'record-{short}.json').write_text(json.dumps(value, indent=2) + '\n')
        print(label, run, 'polaris tokens', value['cost']['polarisTokens'], 'plain tokens', value['cost']['opponentTokens'])
    (out / 'sessions.json').write_text(json.dumps({n: {**s, 'models': sorted(s['models'])} for n, s in sorted(session.items())}, indent=2) + '\n')
    return 0


if __name__ == '__main__':
    sys.exit(main())
