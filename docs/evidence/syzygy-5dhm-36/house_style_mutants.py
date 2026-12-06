#!/usr/bin/env python3
"""Rule-6 mutants for packages/polaris-dossier/src/house-style.ts (syzygy-5dhm.36).

Usage: house_style_mutants.py <worktree> <out.json>
Each mutant replaces one fragment of the subject (asserted to occur once) and runs the unchanged house-style.test.ts filtered to the one
test that owns the predicate (`-t`), so the digest test, which any data change fails, cannot kill a data mutant on the others' behalf.
A mutant that changes the record's data also re-encodes house-style/v1.json from the mutated module when its predicate is not the file
test, so the byte-identity test cannot kill it either. A mutant is killed when its filtered run fails. The record stores each mutant's
old and new fragment, the test filter, and the commit and subject digest it ran at; the subject and the JSON file are restored after.
"""
import hashlib
import json
import os
import pathlib
import re
import subprocess
import sys

root, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
SUBJECT = 'packages/polaris-dossier/src/house-style.ts'
DATA = 'packages/polaris-dossier/src/house-style/v1.json'
TEST = 'packages/polaris-dossier/src/house-style.test.ts'
FILE_T = 'is the file house-style/v1.json byte for byte'
PAIRS_T = 'holds twelve pairs'
PRINT_T = 'prints as the brief carries it'
NAMES_T = 'names no registered repository'
RULES_T = 'stands for every rule it replaces'
WORDS_T = 'is shorter than the rules brief v39 drops'
MUTANTS = [
    # (name, old, new, test filter, re-encode the JSON file)
    ('encoding-order', 'format: style.format, version: style.version, project: style.project, lead: style.lead,',
     'version: style.version, format: style.format, project: style.project, lead: style.lead,', FILE_T, False),
    ('encoding-trailing-newline', '}, null, 2)}\\n`;', '}, null, 2)}`;', FILE_T, False),
    ('pair-dropped', "  ],\n});", "  ].slice(0, 11),\n});", PAIRS_T, True),
    ('id-duplicated', "{ id: 'facts-flatly',", "{ id: 'category-first',", PAIRS_T, True),
    ('id-not-a-tag', "{ id: 'point-first',", "{ id: 'Point first',", PAIRS_T, True),
    ('habit-too-long', "habit: 'Category first.'", "habit: 'Name the category term first.'", PAIRS_T, True),
    ('habit-unstopped', "habit: 'Plain facts.'", "habit: 'Plain facts'", PAIRS_T, True),
    ('weak-equals-strong', "weak: 'Set the max attempts option.',", "weak: 'Set `max_attempts` in `brindle.toml`.',", PAIRS_T, True),
    ('weak-two-lines', "weak: 'Jobs are deduplicated by key.',", "weak: 'Jobs are deduplicated\\nby key.',", PAIRS_T, True),
    ('heading-version-dropped', '`## House style (\\`${style.version}\\`)`', "'## House style'", PRINT_T, False),
    ('numbered-from-zero', '`${index + 1}. ${pair.habit}', '`${index}. ${pair.habit}', PRINT_T, False),
    ('weak-marker', ' Weak: ${pair.weak}', ' Bad: ${pair.weak}', PRINT_T, False),
    ('lead-unspaced', "  style.lead,\n  '',\n", "  style.lead,\n", PRINT_T, False),
    ('pair-names-redis', "strong: 'Jobs live in one SQLite file.'", "strong: 'Jobs live in one Redis store.'", NAMES_T, True),
    ('project-names-butlers', "project: 'Brindle, a background-job runner',", "project: 'Brindle, a Butlers background-job runner',", NAMES_T, True),
    ('lead-names-syzygy', 'about a made-up job runner, Brindle.', 'about a made-up job runner, Brindle, like Syzygy.', NAMES_T, True),
    ('habit-names-kestrel', "habit: 'Point first.'", "habit: 'Kestrel point first.'", NAMES_T, True),
    ('replaced-rule-unstood', "replaces: ['voice-5']", "replaces: ['reading-depth']", RULES_T, True),
    ('unknown-rule-named', "replaces: ['dossier-rule-7']", "replaces: ['dossier-rule-8']", RULES_T, True),
    ('style-longer', "strong: 'How a worker picks a job' }", "strong: 'How a worker picks a job from the queue, verifies that no other worker already holds a live lease on that job, updates its deadline before starting work, and records the outcome once the handler returns to the dispatcher loop' }", WORDS_T, True),
]

path, data = root / SUBJECT, root / DATA
original, original_data = path.read_text(encoding='utf-8'), data.read_text(encoding='utf-8')
commit = subprocess.run(['git', '-C', str(root), 'rev-parse', 'HEAD'], capture_output=True, text=True, check=True).stdout.strip()
digest = hashlib.sha256(original.encode()).hexdigest()
env = {**os.environ, 'TMPDIR': os.environ.get('TMPDIR', '/home/orca/.tmp/w36')}
ENCODER = root / 'packages/polaris-dossier/src/house-style-mutant-encode.test.ts'
ENCODER_TEXT = ("import * as fs from 'node:fs';\nimport { it } from 'vitest';\nimport { encodeHouseStyle, HOUSE_STYLE } from './house-style.js';\n"
                "it('encodes', () => { fs.writeFileSync(new URL('./house-style/v1.json', import.meta.url), encodeHouseStyle(HOUSE_STYLE)); });\n")


def run(filter_: str) -> tuple[int, str]:
    done = subprocess.run(['npx', 'vitest', 'run', TEST, '-t', filter_], cwd=root, capture_output=True, text=True, env=env)
    tail = [line for line in (done.stdout + done.stderr).splitlines() if line.strip().startswith('Tests ')]
    return done.returncode, tail[-1].strip() if tail else ''


def encode() -> None:
    ENCODER.write_text(ENCODER_TEXT, encoding='utf-8')
    try:
        subprocess.run(['npx', 'vitest', 'run', str(ENCODER.relative_to(root))], cwd=root, capture_output=True, env=env, check=True)
    finally:
        ENCODER.unlink()


for name, old, _new, _t, _e in MUTANTS:
    assert original.count(old) == 1, (name, original.count(old))
for filter_ in sorted({m[3] for m in MUTANTS}):
    code, summary = run(filter_)
    assert code == 0 and re.search(r'\b1 passed\b', summary), f'the unmutated subject fails or the filter is not one test: {filter_}: {summary}'
records = []
try:
    for name, old, new, filter_, reencode in MUTANTS:
        path.write_text(original.replace(old, new, 1), encoding='utf-8')
        if reencode:
            encode()
        code, summary = run(filter_)
        records.append({'mutant': name, 'old': old, 'new': new, 'test': filter_, 'reencoded': reencode,
                        'outcome': 'killed' if code != 0 else 'SURVIVED', 'tests': summary})
        print(name, records[-1]['outcome'], summary, flush=True)
        data.write_text(original_data, encoding='utf-8')
finally:
    path.write_text(original, encoding='utf-8')
    data.write_text(original_data, encoding='utf-8')
out.write_text(json.dumps({'bead': 'syzygy-5dhm.36', 'subject': SUBJECT, 'subjectSha256': digest, 'commit': commit, 'testFile': TEST,
                           'baseline': 'passed', 'mutants': records,
                           'killed': sum(r['outcome'] == 'killed' for r in records), 'total': len(records)}, indent=2) + '\n', encoding='utf-8')
