#!/usr/bin/env python3
"""Benchmark protocol version 4: questions, blind grader input, labels, shares and task scores (syzygy-5dhm.144).

The protocol is docs/polaris-generation/BENCHMARK-v4.md; this file is frozen with it. It is version 3's
(scripts/benchmark_v3_tally.py) with the version 4 scrub, from scripts/benchmark_claim_sample_v4.py.

    questions <key.json> --out <questions.json>
        the key without its facts, paths and support: what every reader gets
    grader-input <key.json> --answers <arm>=<answers.json> [...] --out <grader-input.json> --labels-out <labels.json>
        each arm's answers, scrubbed (benchmark_claim_sample_v4.scrub_answers), under a label drawn from the key's digest: the arms
        sorted by SHA-256(key digest + ":" + arm) take A, B, C ... in that order. The label map goes to --labels-out only
    score <key.json> --grades <grades.json> --labels <labels.json> --answers <arm>=<answers.json> [...]
        per arm: comprehension and depth shares (a question's points are the mean of its fact scores, so each question weighs 1),
        the task share (F1 over paths), "not stated" count, wrong statements, and correct answers (a question with points >= 0.5,
        a task with score > 0.5). A fact the grader did not score, or a score other than 0, 0.5 or 1, refuses the score
    --selftest

Task paths. Credit(named, key) is 1 when they are equal, 0.5 when the named path is a directory below the top level (it holds a
"/" itself) that holds the key path, else 0; a top-level directory such as `src` earns nothing (paths compared after removing a
leading "./" and a trailing "/"). Recall is the sum over key paths of the best credit, over the key
paths; precision is the sum over named paths of the best credit, over the named paths; the score is their F1, 0 when nothing is named.
"""
import argparse
import hashlib
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from benchmark_claim_sample_v4 import scrub_answers  # noqa: E402

NOT_STATED = 'not stated'


def load(path):
    return json.loads(pathlib.Path(path).read_text(encoding='utf-8'))


def digest_of(path) -> str:
    return hashlib.sha256(pathlib.Path(path).read_bytes()).hexdigest()


def questions_of(key: dict) -> dict:
    return {
        'comprehension': [{'id': q['id'], 'part': q['part'], 'question': q['question']} for q in key['comprehension']],
        'depth': [{'id': q['id'], 'question': q['question']} for q in key['depth']],
        'tasks': [{'id': t['id'], 'task': t['task']} for t in key['tasks']],
    }


def labels_for(key_digest: str, arms: list) -> dict:
    order = sorted(arms, key=lambda arm: hashlib.sha256(f'{key_digest}:{arm}'.encode()).hexdigest())
    return {chr(ord('A') + i): arm for i, arm in enumerate(order)}


def norm(p: str) -> str:
    p = p.strip()
    while p.startswith('./'):
        p = p[2:]
    return p.rstrip('/')


def credit(named: str, key: str) -> float:
    n, k = norm(named), norm(key)
    if n == k:
        return 1.0
    if '/' in n and k.startswith(n + '/'):
        return 0.5
    return 0.0


def task_score(named: list, key: list) -> float:
    named = [n for n in named if isinstance(n, str) and n.strip() and n.strip().lower() != NOT_STATED]
    if not named or not key:
        return 0.0
    recall = sum(max(credit(n, k) for n in named) for k in key) / len(key)
    precision = sum(max(credit(n, k) for k in key) for n in named) / len(named)
    return 0.0 if recall + precision == 0 else 2 * recall * precision / (recall + precision)


def score(key: dict, grades: dict, labels: dict, answers: dict) -> dict:
    by_id = {g['id']: g for g in grades['grades']}
    arm_label = {arm: label for label, arm in labels.items()}
    out = {}
    for arm, given in answers.items():
        label = arm_label[arm]
        shares, correct, wrong = {}, 0, 0
        for part in ('comprehension', 'depth'):
            awarded = 0.0
            for q in key[part]:
                grade = by_id.get(q['id'], {}).get(label)
                if grade is None:
                    raise SystemExit(f'no grade for {q["id"]} under {label}')
                missing = [f['id'] for f in q['facts'] if f['id'] not in grade.get('facts', {})]
                if missing:
                    raise SystemExit(f'{q["id"]} under {label}: no grade for fact(s) {missing}')
                facts = [grade['facts'][f['id']] for f in q['facts']]
                if any(value not in (0, 0.5, 1) for value in facts):
                    raise SystemExit(f'{q["id"]} under {label}: a fact score outside 0, 0.5 and 1')
                facts = [float(value) for value in facts]
                points = sum(facts) / len(facts)
                awarded += points
                correct += points >= 0.5
                wrong += int(grade.get('wrong', 0))
            shares[part] = {'awarded': round(awarded, 6), 'possible': len(key[part])}
        tasks = {t['id']: t for t in given.get('tasks', [])}
        task_total = 0.0
        for t in key['tasks']:
            s = task_score(tasks.get(t['id'], {}).get('paths', []), t['paths'])
            task_total += s
            correct += s > 0.5
        shares['tasks'] = {'awarded': round(task_total, 6), 'possible': len(key['tasks'])}
        not_stated = sum(1 for a in given.get('answers', []) if str(a.get('answer', '')).strip().lower() == NOT_STATED)
        not_stated += sum(1 for t in given.get('tasks', []) if str(t.get('answer', '')).strip().lower() == NOT_STATED and not t.get('paths'))
        out[arm] = {**shares, 'notStated': not_stated, 'wrong': wrong, 'correct': correct}
    return out


def pairs(values: list) -> dict:
    out = {}
    for value in values:
        arm, _, file = value.partition('=')
        if not arm or not file:
            raise SystemExit(f'--answers takes <arm>=<file>, not {value!r}')
        out[arm] = load(file)
    return out


def selftest() -> int:
    failures = []
    checks = [
        (task_score(['src/a.c'], ['src/a.c']), 1.0),
        (task_score(['src/'], ['src/a.c']), 0.0),
        (task_score(['src/mod'], ['src/mod/a.c']), 0.5),
        (task_score(['src/a.c', 'src/b.c', 'src/c.c', 'src/d.c'], ['src/a.c']), 0.4),
        (task_score([], ['src/a.c']), 0.0),
        (task_score(['not stated'], ['src/a.c']), 0.0),
        (task_score(['./src/a.c'], ['src/a.c', 'src/b.c']), 2 / 3),
    ]
    for got, want in checks:
        if abs(got - want) > 1e-9:
            failures.append(f'task score {got}, expected {want}')
    five = ['v', 'w', 'x', 'y', 'z']
    if labels_for('d', five) == labels_for('e', five) or sorted(labels_for('d', five).values()) != five:
        failures.append('labels do not move with the key digest')
    key = {'comprehension': [{'id': 'q1', 'part': 'evaluation', 'question': 'Q', 'facts': [{'id': 'f1'}, {'id': 'f2'}]}],
           'depth': [{'id': 'd1', 'question': 'D', 'facts': [{'id': 'g1'}]}],
           'tasks': [{'id': 't1', 'task': 'T', 'paths': ['src/a.c']}]}
    grades = {'grades': [{'id': 'q1', 'A': {'facts': {'f1': 1, 'f2': 0}, 'wrong': 1}}, {'id': 'd1', 'A': {'facts': {'g1': 0.5}, 'wrong': 0}}]}
    result = score(key, grades, {'A': 'arm'}, {'arm': {'answers': [{'id': 'q1', 'answer': 'x'}, {'id': 'd1', 'answer': 'not stated'}], 'tasks': [{'id': 't1', 'paths': ['src/a.c', 'src/z.c']}]}})['arm']
    want = {'comprehension': {'awarded': 0.5, 'possible': 1}, 'depth': {'awarded': 0.5, 'possible': 1}, 'tasks': {'awarded': 0.666667, 'possible': 1}, 'notStated': 1, 'wrong': 1, 'correct': 3}
    if result != want:
        failures.append(f'score gave {result}')
    half = score(key, grades, {'A': 'arm'}, {'arm': {'answers': [], 'tasks': [{'id': 't1', 'paths': ['src/a.c', 'src/z.c', 'src/y.c']}]}})['arm']
    if half['correct'] != 2:
        failures.append(f"a task scoring exactly 0.5 counted as correct ({half['correct']} correct)")
    for bad in ({'f1': 1}, {'f1': 1, 'f2': 0.7}):
        try:
            score(key, {'grades': [{'id': 'q1', 'A': {'facts': bad, 'wrong': 0}}, grades['grades'][1]]}, {'A': 'arm'}, {'arm': {}})
            failures.append(f'grades {bad} were accepted')
        except SystemExit:
            pass
    if 'facts' in json.dumps(questions_of(key)) or 'paths' in json.dumps(questions_of(key)):
        failures.append('the questions file carries facts or paths')
    print('selftest', 'FAIL' if failures else 'PASS', *failures, sep='\n  ' if failures else ' ')
    return 1 if failures else 0


def main() -> int:
    if sys.argv[1:] == ['--selftest']:
        return selftest()
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    sub = parser.add_subparsers(dest='command', required=True)
    q = sub.add_parser('questions')
    q.add_argument('key')
    q.add_argument('--out', required=True)
    g = sub.add_parser('grader-input')
    g.add_argument('key')
    g.add_argument('--answers', action='append', required=True)
    g.add_argument('--out', required=True)
    g.add_argument('--labels-out', required=True)
    s = sub.add_parser('score')
    s.add_argument('key')
    s.add_argument('--grades', required=True)
    s.add_argument('--labels', required=True)
    s.add_argument('--answers', action='append', required=True)
    args = parser.parse_args()
    key = load(args.key)
    if args.command == 'questions':
        pathlib.Path(args.out).write_text(json.dumps(questions_of(key), indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
        print(json.dumps({'keySha256': digest_of(args.key), 'questionsSha256': digest_of(args.out)}))
    elif args.command == 'grader-input':
        answers = pairs(args.answers)
        labels = labels_for(digest_of(args.key), sorted(answers))
        scrubbed = {arm: scrub_answers(given) for arm, given in answers.items()}
        rows = []
        for part in ('comprehension', 'depth'):
            for item in key[part]:
                row = {'id': item['id'], 'question': item['question'], 'facts': item['facts'], 'answers': {}}
                for label, arm in labels.items():
                    found = [a for a in scrubbed[arm].get('answers', []) if a.get('id') == item['id']]
                    row['answers'][label] = found[0]['answer'] if found else NOT_STATED
                rows.append(row)
        pathlib.Path(args.out).write_text(json.dumps({'questions': rows}, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
        pathlib.Path(args.labels_out).write_text(json.dumps(labels, indent=2) + '\n', encoding='utf-8')
        print(json.dumps({'questions': len(rows), 'labels': len(labels)}))
    else:
        print(json.dumps(score(key, load(args.grades), load(args.labels), pairs(args.answers)), indent=1))
    return 0


if __name__ == '__main__':
    sys.exit(main())
