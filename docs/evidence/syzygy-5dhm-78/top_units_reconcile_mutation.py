#!/usr/bin/env python3
"""syzygy-5dhm.78: rule-6 mutants for the top-unit coverage's reconciler and counter wiring, on the delivered tree.

Usage: top_units_reconcile_mutation.py <worktree> <out.json>. The tree must be clean. Each mutant replaces one
fragment (found exactly once) in one file, runs `scripts/check_spec_reconciliation.py --check` (or the counter),
records whether the expected finding appears, and restores the file with `git checkout`. The selftest base is
projected before the v2.36 advice, so v2.84 is effective only here, on the delivered tree.
"""
import json
import pathlib
import subprocess
import sys

root, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
STATUS = 'PROJECT-STATUS.md'
README = 'openspec/README.md'
SPEC = 'openspec/changes/dossier-top-unit-coverage/proposed/polaris-generation/spec.md'
LEDGER = '.syzygy/governance/decisions/AGENT-ADOPTIONS.md'
CHECK = 'scripts/check_spec_reconciliation.py'
COUNT = 'scripts/count_polaris_effective_scenarios.py'
CHECK_RUN = ['python3', CHECK, '--check']
COUNT_RUN = ['python3', COUNT]

I = ' ' * 104
MUTANTS = [
    ('status-count-off', STATUS, 'Polaris has 39 requirements and 746 scenarios.', 'Polaris has 39 requirements and 745 scenarios.',
     CHECK_RUN, 'does not declare the exact top-unit coverage census'),
    ('status-count-off-counter', STATUS, 'Polaris has 39 requirements and 746 scenarios.', 'Polaris has 39 requirements and 745 scenarios.',
     COUNT_RUN, 'top-unit coverage count differs'),
    ('status-route-old-id', STATUS, 'is agent-adopted in A-362.', 'is agent-adopted in A-359.',
     CHECK_RUN, 'does not route top-unit coverage v2.84'),
    ('index-old-tag', README, '`polaris-dossier-top-unit-coverage-v2.84`', '`polaris-dossier-top-unit-coverage-v2.74`',
     CHECK_RUN, 'does not route top-unit coverage v2.84'),
    ('spec-one-byte', SPEC, '# Dossier top-unit coverage', '# Dossier top-unit coveragf',
     CHECK_RUN, 'differs from the reviewed v2.84 subject'),
    ('row-old-tag', LEDGER, '| `polaris-dossier-top-unit-coverage-v2.84` |', '| `polaris-dossier-top-unit-coverage-v2.74` |',
     CHECK_RUN, 'calls top-unit coverage v2.84 adopted while it is not in force'),
    ('row-test-is-choice', CHECK, 'for line in adoption_table_rows(root) if is_tuc_row(line)]',
     'for line in adoption_table_rows(root) if is_choice_row(line)]', CHECK_RUN, 'top-unit coverage: malformed adoption identity'),
    ('census-skips-tuc', CHECK, '                a, extra_a = compose_figure_by_id(a, tuc_amendment, TUC_REPLACES)\n'
     '                b, extra_b = compose_figure_by_name(b, tuc_amendment, TUC_REPLACES)\n',
     '                extra_a = extra_b = []\n', CHECK_RUN, 'FAIL  R3'),
    ('expected-skips-tuc', CHECK, '        n_scen += tuc_delta(root, findings)\n', '        pass\n', CHECK_RUN, 'FAIL  R3'),
    ('projection-skips-tuc', CHECK, I + '    findings.append("POLARIS top-unit coverage: selected census projections disagree")\n'
     + I + 'selected_population = by_id\n',
     I + '    findings.append("POLARIS top-unit coverage: selected census projections disagree")\n',
     CHECK_RUN, 'selected census differs'),
    ('status-want-unadjusted', CHECK, "            want = (want[0], str(int(want[1]) - tuc_delta(root, findings)))\n", '',
     CHECK_RUN, 'FAIL  R5'),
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
    assert body.count(old) == 1, (name, body.count(old))
    path.write_text(body.replace(old, new, 1), encoding='utf-8')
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
out.write_text(json.dumps({'commit': commit, 'script': 'docs/evidence/syzygy-5dhm-78/top_units_reconcile_mutation.py',
                           'baseline': {k: {'exit': v['exit']} for k, v in baseline.items()},
                           'mutants': results}, indent=2) + '\n', encoding='utf-8')
print(sum(r['outcome'] == 'killed' for r in results), 'of', len(results), 'killed')
