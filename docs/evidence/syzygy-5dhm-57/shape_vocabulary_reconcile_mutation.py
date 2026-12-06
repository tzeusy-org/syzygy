#!/usr/bin/env python3
"""syzygy-5dhm.57: rule-6 mutants for the shape vocabulary's reconciler and counter wiring, on the delivered tree.

Usage: shape_vocabulary_reconcile_mutation.py <worktree> <out.json>. The tree must be clean. Each mutant replaces one
fragment (found exactly once) in one file, runs `scripts/check_spec_reconciliation.py --check` (or the counter),
records whether the expected finding appears, and restores the file with `git checkout`. The selftest base is
projected before the v2.36 advice, so v2.103 is effective only here, on the delivered tree.
"""
import json
import pathlib
import subprocess
import sys

root, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
STATUS = 'PROJECT-STATUS.md'
README = 'openspec/README.md'
SPEC = 'openspec/changes/dossier-shape-vocabulary/proposed/polaris-generation/spec.md'
LEDGER = '.syzygy/governance/decisions/AGENT-ADOPTIONS.md'
CHECK = 'scripts/check_spec_reconciliation.py'
COUNT = 'scripts/count_polaris_effective_scenarios.py'
CHECK_RUN = ['python3', CHECK, '--check']
COUNT_RUN = ['python3', COUNT]

MUTANTS = [
    ('status-count-off', STATUS, 'Polaris has 41 requirements and 955 scenarios.', 'Polaris has 41 requirements and 954 scenarios.',
     CHECK_RUN, 'does not declare the exact shape vocabulary census'),
    ('status-count-off-counter', STATUS, 'Polaris has 41 requirements and 955 scenarios.', 'Polaris has 41 requirements and 954 scenarios.',
     COUNT_RUN, 'shape vocabulary count differs'),
    ('status-route-old-id', STATUS, 'is agent-adopted in A-418.', 'is agent-adopted in A-414.',
     CHECK_RUN, 'does not route shape vocabulary v2.103'),
    ('index-old-tag', README, '`polaris-dossier-shape-vocabulary-v2.103`', '`polaris-dossier-shape-vocabulary-v2.40`',
     CHECK_RUN, 'does not route shape vocabulary v2.103'),
    ('spec-one-byte', SPEC, '# Dossier shape vocabulary', '# Dossier shape vocabularz',
     CHECK_RUN, 'differs from the reviewed v2.103 subject'),
    ('row-old-tag', LEDGER, '| `polaris-dossier-shape-vocabulary-v2.103` |', '| `polaris-dossier-shape-vocabulary-v2.40` |',
     CHECK_RUN, 'Shape vocabulary v2.103 is described as adopted while it is not in force'),
    ('row-test-is-flamegraph', CHECK, 'for line in adoption_table_rows(root) if is_shpv_row(line)]',
     'for line in adoption_table_rows(root) if is_flamegraph_row(line)]', CHECK_RUN, 'FAIL  R'),
    ('census-skips-shpv', CHECK, '            a, extra_a = compose_figure_by_id(a, shpv_spec, SHPV_REPLACES)\n'
     '            b, extra_b = compose_figure_by_name(b, shpv_spec, SHPV_REPLACES)\n',
     '            extra_a = extra_b = []\n', CHECK_RUN, 'FAIL  R3'),
    ('expected-skips-shpv', CHECK, '        n_scen += shpv_delta(root, findings)\n', '        pass\n', CHECK_RUN, 'FAIL  R3'),
    ('projection-skips-shpv', CHECK, '            findings.append("POLARIS shape vocabulary: selected census projections disagree")\n'
     '        selected_population = by_id\n',
     '            findings.append("POLARIS shape vocabulary: selected census projections disagree")\n',
     CHECK_RUN, 'selected census differs'),
    ('status-want-unadjusted', CHECK, "            want = (want[0], str(int(want[1]) - shpv_delta(root, findings)))\n", '',
     CHECK_RUN, 'FAIL  R5'),
    ('delta-baseline-pchrome', CHECK, '    baseline = read_text(root, FLAMEGRAPH_SPEC) or ""\n    current = {row["ids"][0]: {"name": row["name"], "scenarios": row["scenarios"]}\n               for row in _polaris_blocks_manual(baseline)\n               if row["section"] == "MODIFIED" and len(row["ids"]) == 1\n               and row["ids"][0] in SHPV_REPLACES}',
     '    baseline = read_text(root, PCHROME_SPEC) or ""\n    current = {row["ids"][0]: {"name": row["name"], "scenarios": row["scenarios"]}\n               for row in _polaris_blocks_manual(baseline)\n               if row["section"] == "MODIFIED" and len(row["ids"]) == 1\n               and row["ids"][0] in SHPV_REPLACES}',
     CHECK_RUN, 'FAIL  R'),
]


baseline = {}
for command in (CHECK_RUN, COUNT_RUN):
    run = subprocess.run(command, cwd=root, capture_output=True, text=True)
    baseline[' '.join(command)] = {'exit': run.returncode, 'output': run.stdout + run.stderr}
    assert run.returncode == 0, f"baseline {' '.join(command)} is not green (exit {run.returncode}); a kill would prove nothing"

results = []
for name, rel, old, new, command, expect in MUTANTS:
    assert expect not in baseline[' '.join(command)]['output'], f"{name}: expected string already on the green baseline"
    path = root / rel
    body = path.read_text(encoding='utf-8')
    count = body.count(old)
    assert count == 1, (name, count)
    path.write_text(body.replace(old, new), encoding='utf-8')
    try:
        run = subprocess.run(command, cwd=root, capture_output=True, text=True)
        output = run.stdout + run.stderr
    finally:
        subprocess.run(['git', 'checkout', '--', rel], cwd=root, check=True)
    killed = run.returncode != 0 and expect in output
    results.append({'mutant': name, 'path': rel, 'old': old, 'new': new, 'command': ' '.join(command),
                    'expected': expect, 'exit': run.returncode, 'outcome': 'killed' if killed else 'SURVIVED'})
    print(f"{name}: {'killed' if killed else 'SURVIVED'} (exit {run.returncode})", flush=True)

commit = subprocess.run(['git', 'rev-parse', 'HEAD'], cwd=root, capture_output=True, text=True).stdout.strip()
out.write_text(json.dumps({'commit': commit, 'script': 'docs/evidence/syzygy-5dhm-57/shape_vocabulary_reconcile_mutation.py',
                           'baseline': {k: {'exit': v['exit']} for k, v in baseline.items()},
                           'mutants': results}, indent=2) + '\n', encoding='utf-8')
print(sum(r['outcome'] == 'killed' for r in results), 'of', len(results), 'killed')
