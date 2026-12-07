"""Rule-6 wiring mutants for syzygy-5dhm.132 (REQ-polaris-generation-034 version 2.110, the QKCOV family).

Usage: python3 docs/evidence/syzygy-5dhm-132/wiring_mutation.py <out.json>
Applies each mutant (an exact, unique old -> new fragment) to the reconciler or the counter, runs the named check with the adoption row
in place, records whether it fails, and restores the file byte for byte. A mutant is killed when the check that should notice it fails.
"""
import json, subprocess, sys
from pathlib import Path

R = 'scripts/check_spec_reconciliation.py'
C = 'scripts/count_polaris_effective_scenarios.py'
CHECK = ['python3', R, '--check']
SELFTEST = ['python3', R, '--selftest']  # R2: --check cannot see the chain while both predecessors are in force
COUNT = ['python3', C, '--check']
MUTANTS = [
    ('R1-subject-digest-wrong', R, 'QKCOV_SUBJECTS = {QKCOV_SPEC: "e', 'QKCOV_SUBJECTS = {QKCOV_SPEC: "0', CHECK),
    ('R2-predecessor-unchained', R, 'predecessor=panel_cal_binding, predecessor_label="v2.109 dossier panel calibration"',
     'predecessor=scorecard_binding, predecessor_label="v2.106 dossier benchmark scorecard"', SELFTEST),
    ('R3-delta-not-counted', R, '    if qkcov_binding(root)[0] is not None:\n        n_scen += qkcov_delta(root, findings)\n', '', CHECK),
    ('R4-census-not-composed', R, '            a, extra_a = compose_figure_by_id(a, qkcov_spec, QKCOV_REPLACES)\n',
     '            extra_a = []\n', CHECK),
    ('R5-index-route-unchecked', R, 'adoption_cell = f"| **Agent adoption** {identity} in {ledger_link}, tag `{QKCOV_TAG}`. |"',
     'adoption_cell = f"| **Agent adoption** {identity} in {ledger_link}, tag `{PANEL_CAL_TAG}`. |"', CHECK),
    ('R6-status-count-scope-wrong', R, 'QKCOV_COUNT_SCOPE = "With the dossier question-kind coverage version"',
     'QKCOV_COUNT_SCOPE = "With the dossier question-kind coverage release"', CHECK),
    ('R7-delta-baseline-wrong', R, '    baseline = read_text(root, PANEL_CAL_SPEC) or ""\n    current = {row["ids"][0]: {"name": row["name"], "scenarios": row["scenarios"]}\n               for row in _polaris_blocks_manual(baseline)\n               if row["section"] == "MODIFIED" and len(row["ids"]) == 1\n               and row["ids"][0] in QKCOV_REPLACES}',
     '    baseline = read_text(root, SCORECARD_SPEC) or ""\n    current = {row["ids"][0]: {"name": row["name"], "scenarios": row["scenarios"]}\n               for row in _polaris_blocks_manual(baseline)\n               if row["section"] == "MODIFIED" and len(row["ids"]) == 1\n               and row["ids"][0] in QKCOV_REPLACES}', CHECK),
    ('C1-counter-reader-skipped', C, '    before = _read_panel_cal_status(root, screening_state=screening_state, source_example_state=source_example_state)\n    path = root / STATUS_PAGE_REL\n    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.QKCOV_COUNT_SCOPE,))',
     '    return _read_panel_cal_status(root, screening_state=screening_state, source_example_state=source_example_state)\n    path = root / STATUS_PAGE_REL\n    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.QKCOV_COUNT_SCOPE,))', COUNT),
    ('C2-counter-source-dropped', C, '                        (adoption.QKCOV_SPEC, dossier_qkcov_amendment(root))):\n', '                        ):\n', COUNT),
]


def run(cmd):
    result = subprocess.run(cmd, capture_output=True, text=True)
    return result.returncode, (result.stdout + result.stderr)[-400:]


out = sys.argv[1]
commit = subprocess.run(['git', 'rev-parse', 'HEAD'], capture_output=True, text=True, check=True).stdout.strip()
baseline = {' '.join(cmd): run(cmd)[0] for cmd in (CHECK, COUNT)}
if any(code != 0 for code in baseline.values()):
    raise SystemExit(f'baseline is not green: {baseline}')
results = []
for ident, path, old, new, cmd in MUTANTS:
    original = Path(path).read_text(encoding='utf-8')
    if original.count(old) != 1:
        raise SystemExit(f'{ident}: the old fragment occurs {original.count(old)} times in {path}')
    Path(path).write_text(original.replace(old, new), encoding='utf-8')
    try:
        code, tail = run(cmd)
    finally:
        Path(path).write_text(original, encoding='utf-8')
    results.append({'id': ident, 'file': path, 'old': old, 'new': new, 'check': ' '.join(cmd), 'exit': code,
                    'outcome': 'killed' if code != 0 else 'survived'})
    print(f'{ident}: {results[-1]["outcome"]}', file=sys.stderr)
Path(out).write_text(json.dumps({'format': 'rule-6-mutants/1', 'commit': commit,
                                 'note': 'run with the adoption row, index row and status lines of the adoption commit in place',
                                 'baseline': baseline, 'mutants': results}, indent=2) + '\n', encoding='utf-8')
