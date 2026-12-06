#!/usr/bin/env python3
"""syzygy-5dhm.57: wire REQ-polaris-generation-034 VERSION (shape vocabulary) into the reconciliation scripts after the v2.103 dossier
session-usage model label (A-420), the newest link of the chain; its 034 member stands on the v2.102 dossier subsystem exploration
(A-417), which the model label (033 alone) does not touch.

Usage: shape_vocabulary_wire_reconciliation.py <worktree> <subject sha256>
Edits scripts/check_spec_reconciliation.py and scripts/count_polaris_effective_scenarios.py in place. Each place the chain's newest link
(MODEL_LABEL_*, the session-usage model label) is wired gains the same wiring for this version (SHPV_*), with the model label as its
binding predecessor and the subsystem exploration's spec as its 034 delta baseline:
constants, row/binding/delta functions, R1/R2 accounting, the census composition and its selected projection, the scenario arithmetic,
tracked files and the dependency union, the status and index routes, the status census (this version's sentence states the current
total, then the predecessor's states its own), the tag pin, the inputs, the earlier-history projection and a selftest case through
`complete_member_cases`. Each edit asserts its anchor occurs once, so a run over a changed predecessor stops rather than guessing.
Run once, over main's two scripts. The earlier version of this script (cloning the v2.84 top-unit coverage's older wiring style) is in
this file's history.
"""
import pathlib
import re
import sys

VERSION = '2.105'
root, subject = pathlib.Path(sys.argv[1]), sys.argv[2]
assert re.fullmatch(r'[0-9a-f]{64}', subject)
recon = root / 'scripts/check_spec_reconciliation.py'
count = root / 'scripts/count_polaris_effective_scenarios.py'
s = recon.read_text(encoding='utf-8')
assert 'SHPV_' not in s, 'already wired'
assert 'MODEL_LABEL_TAG = "polaris-dossier-session-usage-model-label-v2.103"' in s, 'predecessor is not the expected version'


def after(text: str, anchor: str, add: str) -> str:
    assert text.count(anchor) == 1, anchor[:120]
    return text.replace(anchor, anchor + add, 1)


def before(text: str, anchor: str, add: str) -> str:
    assert text.count(anchor) == 1, anchor[:120]
    return text.replace(anchor, add + anchor, 1)


# 1. Constants.
s = after(s, 'MODEL_LABEL_SUBJECTS = {MODEL_LABEL_SPEC: "9e97e645ecf185d3b6735d791960e1e5115fb9a29c3821be2f3bf1c8452b268f"}\n', f'''

# The v{VERSION} shape vocabulary (syzygy-5dhm.57): REQ-polaris-generation-034 alone, over the v2.102 subsystem exploration's 034,
# bound after the v2.103 session-usage model label (033 alone).
SHPV_CHANGE = "dossier-shape-vocabulary"
SHPV_HOME = f"{{CHANGES}}/{{SHPV_CHANGE}}"
SHPV_SPEC = f"{{SHPV_HOME}}/proposed/polaris-generation/spec.md"
SHPV_UNION = f"{{SHPV_HOME}}/GOVERNING-DEPENDENCIES.json"
SHPV_TAG = "polaris-dossier-shape-vocabulary-v{VERSION}"
SHPV_VERSION = "{VERSION}"
SHPV_STATUS_PREFIX = f"[Shape vocabulary amendment {{SHPV_VERSION}}]({{SHPV_HOME}})"
SHPV_INDEX_PREFIX = f"| [`{{SHPV_CHANGE}}`]("
SHPV_COUNT_SCOPE = "With the shape vocabulary version"
SHPV_COUNT_PREFIX = f"{{SHPV_COUNT_SCOPE}} effective, Polaris has "
SHPV_REPLACES = (POLARIS_ID + "034",)
SHPV_SUBJECTS = {{SHPV_SPEC: "{subject}"}}
''')

# 2. Row, rows, disposition, binding and delta, cloned from the predecessor's.
start = s.index('def is_model_label_row(line):\n')
end = s.index('    return added\n', s.index('def model_label_delta(root, findings):\n')) + len('    return added\n')
funcs = s[start:end]
mine = funcs
for old, new in (('is_model_label_row', 'is_shpv_row'), ('model_label_rows', 'shpv_rows'), ('model_label_disposition', 'shpv_disposition'),
                 ('model_label_binding', 'shpv_binding'), ('model_label_delta', 'shpv_delta'), ('MODEL_LABEL_', 'SHPV_'),
                 ('dossier session-usage model label', 'shape vocabulary')):
    mine = mine.replace(old, new)
for old, new in (('predecessor=subexp_binding, predecessor_label="v2.102 dossier subsystem exploration"',
                  'predecessor=model_label_binding, predecessor_label="v2.103 dossier session-usage model label"'),
                 ('"""Select the reviewed session-usage model label after dossier subsystem exploration."""',
                  '"""Select the reviewed shape vocabulary after the session-usage model label."""'),
                 ('"""Count new scenarios against the exact v2.95 REQ-033 member."""',
                  '"""Count new scenarios against the exact v2.102 REQ-034 member."""'),
                 ('baseline = read_text(root, COST_LEDGER_SPEC) or ""', 'baseline = read_text(root, SUBEXP_SPEC) or ""')):
    assert mine.count(old) == 1, old
    mine = mine.replace(old, new)
s = s[:end] + '\n\n\n' + mine + s[end:]

# 3. R1/R2 accounting.
s = after(s, '''    r1 += model_label_records
    r2 += model_label_subjects
''', '''    shpv_spec, shpv_records, shpv_subjects = shpv_binding(root)
    if shpv_disposition(root, shpv_rows(root)):
        records += 2
    elif shpv_spec is not None or shpv_records or shpv_subjects:
        records += 1
        subjects_seen += len(SHPV_SUBJECTS)
    r1 += shpv_records
    r2 += shpv_subjects
''')

# 4. The census composition.
s = after(s, '''        if model_label_spec is not None:
            a, extra_a = compose_figure_by_id(a, model_label_spec, MODEL_LABEL_REPLACES)
            b, extra_b = compose_figure_by_name(b, model_label_spec, MODEL_LABEL_REPLACES)
            pa += extra_a
            pb += extra_b
''', '''        shpv_spec, shpv_records, shpv_subjects = shpv_binding(root)
        findings += shpv_records + shpv_subjects
        if shpv_spec is not None:
            a, extra_a = compose_figure_by_id(a, shpv_spec, SHPV_REPLACES)
            b, extra_b = compose_figure_by_name(b, shpv_spec, SHPV_REPLACES)
            pa += extra_a
            pb += extra_b
''')

# 5. The selected census projection.
s = after(s, '''            findings.append("POLARIS dossier session-usage model label: selected census projections disagree")
        selected_population = by_id
''', '''    shpv_spec, _records, _subjects = shpv_binding(root)
    if shpv_spec is not None:
        by_id, errors_a = compose_figure_by_id(selected_population, shpv_spec, SHPV_REPLACES)
        by_name, errors_b = compose_figure_by_name(selected_population, shpv_spec, SHPV_REPLACES)
        if errors_a or errors_b or by_id != by_name:
            findings.append("POLARIS shape vocabulary: selected census projections disagree")
        selected_population = by_id
''')

# 6. The scenario arithmetic.
s = after(s, '''    if model_label_binding(root)[0] is not None:
        n_scen += model_label_delta(root, findings)
''', '''    if shpv_binding(root)[0] is not None:
        n_scen += shpv_delta(root, findings)
''')

# 7. Tracked files and the dependency union.
s = after(s, '''    if model_label_spec is not None:
        files += tracked(root, MODEL_LABEL_HOME)
''', '''    shpv_spec, _records, _subjects = shpv_binding(root)
    if shpv_spec is not None:
        files += tracked(root, SHPV_HOME)
''')
s = after(s, '                        (model_label_spec, MODEL_LABEL_UNION)', ', (shpv_spec, SHPV_UNION)')

# 8. The status and index routes.
s = after(s, '''            findings.append("The dossier session-usage model label is described as adopted while it is not in force")
''', '''    shpv_spec, _records, _subjects = shpv_binding(root)
    shpv_fields = scoped_route_lines(status, (SHPV_STATUS_PREFIX,))
    shpv_index_rows = rows.get(SHPV_CHANGE, [])
    if shpv_spec is not None:
        examined += 2
        identity = shpv_rows(root)[0][0]
        ledger_link = f"[{Path(AGENT_ADOPTIONS).name}](../{AGENT_ADOPTIONS})"
        adoption_cell = f"| **Agent adoption** {identity} in {ledger_link}, tag `{SHPV_TAG}`. |"
        if len(shpv_index_rows) != 1 or adoption_cell not in shpv_index_rows[0]:
            findings.append(f"`{OPENSPEC_README}` does not route shape vocabulary v{SHPV_VERSION} to its adoption and tag")
        if AGENT_ADOPTIONS not in status or shpv_fields != [
                f"{SHPV_STATUS_PREFIX} is agent-adopted in {identity}."]:
            findings.append(f"`{STATUS}` does not route shape vocabulary v{SHPV_VERSION} to {identity}")
    elif SHPV_CHANGE in changes:
        examined += 2
        if any("is agent-adopted" in line for line in shpv_fields) or any(
                "Agent adoption" in line for line in shpv_index_rows):
            findings.append(f"Shape vocabulary v{SHPV_VERSION} is described as adopted while it is not in force")
''')

# 9. The status census: this version's sentence states the current total, then the predecessor's states its own.
s = before(s, '''        if model_label_spec is not None:
            if scoped_route_lines(status, (MODEL_LABEL_COUNT_SCOPE,)) != [''', '''        if shpv_spec is not None:
            if scoped_route_lines(status, (SHPV_COUNT_SCOPE,)) != [
                    f"{SHPV_COUNT_PREFIX}{want[0]} requirements and {want[1]} scenarios."]:
                findings.append(f"`{STATUS}` does not declare the exact shape vocabulary census")
            want = (want[0], str(int(want[1]) - shpv_delta(root, findings)))
        elif scoped_route_lines(status, (SHPV_COUNT_SCOPE,)):
            findings.append(f"`{STATUS}` declares a shape vocabulary census while it is not in force")
''')

# 10. The tag pin.
s = after(s, '''            if failure := reviewed_tag_pin_failure(root, oid, MODEL_LABEL_TAG, "dossier session-usage model label"):
                findings.append(failure)
''', '''        if SHPV_SPEC in subjects:
            if failure := reviewed_tag_pin_failure(root, oid, SHPV_TAG, "shape vocabulary"):
                findings.append(failure)
''')

# 11. Inputs.
s = after(s, '              MODEL_LABEL_UNION, *MODEL_LABEL_SUBJECTS', ', SHPV_UNION, *SHPV_SUBJECTS')

# 12. The earlier-history projection: this version stands on the review reports, so its row and routes leave with them.
s = after(s, '                              and not is_model_label_row(line.rstrip("\\n"))',
          '\n                              and not is_shpv_row(line.rstrip("\\n"))')
s = after(s, '                MODEL_LABEL_STATUS_PREFIX, MODEL_LABEL_COUNT_SCOPE', ', SHPV_STATUS_PREFIX, SHPV_COUNT_SCOPE')
s = after(s, 'SUBEXP_INDEX_PREFIX, MODEL_LABEL_INDEX_PREFIX', ', SHPV_INDEX_PREFIX')

# 13. The selftest case.
s = after(s, '''        new="Under SEC-5, a free-text model string from `run.json` or any transcript may be copied", member_count=1,
    )
''', '''

def shpv_cases(tmp, witnesses, failures):
    complete_member_cases(
        tmp, witnesses, failures, name="shape-vocabulary", member=SHPV_SPEC,
        tag=SHPV_TAG, is_row=is_shpv_row, binding=shpv_binding,
        count_delta=shpv_delta, disposition=shpv_disposition,
        prior_version="v2.103", is_prior_row=is_model_label_row, prior_binding=model_label_binding,
        added=5, old="the rounded box inside it, 5 px within each edge",
        new="the rounded box inside it, 6 px within each edge",
    )
''')
s = after(s, '        lambda w, f: model_label_cases(tmp, w, f),\n', '        lambda w, f: shpv_cases(tmp, w, f),\n')
recon.write_text(s, encoding='utf-8')

# 14. The scenario counter.
c = count.read_text(encoding='utf-8')
fn_start = c.index('def dossier_model_label_amendment(root: Path) -> str | None:\n')
fn_end = c.index('    return text\n', fn_start) + len('    return text\n')
fn = c[fn_start:fn_end]
mine = fn
for old, new in (('dossier_model_label_amendment', 'shape_vocabulary_amendment'), ('model_label_binding', 'shpv_binding'),
                 ('model_label_rows', 'shpv_rows'), ('MODEL_LABEL_', 'SHPV_'), ('dossier session-usage model label', 'shape vocabulary'),
                 ('Require the reviewed session-usage model label version', 'Require the reviewed shape vocabulary version')):
    assert old in mine, old
    mine = mine.replace(old, new)
c = c[:fn_end] + '\n\n' + mine + c[fn_end:]
c = after(c, '                        (adoption.MODEL_LABEL_SPEC, dossier_model_label_amendment(root))',
          ',\n                        (adoption.SHPV_SPEC, shape_vocabulary_amendment(root))')
c = after(c, '    dossier_model_label_amendment(root)\n    paths', '')  # anchor check only
c = c.replace('    dossier_model_label_amendment(root)\n    paths', '    dossier_model_label_amendment(root)\n    shape_vocabulary_amendment(root)\n    paths', 1)
c = after(c, '        *adoption.MODEL_LABEL_SUBJECTS,\n', '        *adoption.SHPV_SUBJECTS,\n')
# The status reader: this version's count follows the review reports' count.
old = '''def read_status_assertion(root: Path, *, screening_state: str,
                          source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_subexp_status('''
assert c.count(old) == 1
c = c.replace(old, '''def read_status_assertion(root: Path, *, screening_state: str,
                          source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_model_label_status(root, screening_state=screening_state, source_example_state=source_example_state)
    path = root / STATUS_PAGE_REL
    lines = adoption.scoped_route_lines(path.read_text(encoding="utf-8"), (adoption.SHPV_COUNT_SCOPE,))
    if shape_vocabulary_amendment(root) is None:
        if lines:
            raise ScenarioCountError(f"{path} declares a shape vocabulary count while it is not in force")
        return before
    match = (CHOICE_COUNT.fullmatch(lines[0].removeprefix(adoption.SHPV_COUNT_PREFIX))
             if len(lines) == 1 else None)
    findings = []
    delta = adoption.shpv_delta(root, findings)
    if match is None:
        raise ScenarioCountError(f"{path} needs one complete shape vocabulary count")
    figure = int(match[1]), int(match[2])
    if findings or figure != (before[0], before[1] + delta):
        raise ScenarioCountError(f"{path} shape vocabulary count differs from its source members")
    return figure


def _read_model_label_status(root: Path, *, screening_state: str,
                          source_example_state: str) -> tuple[int, int]:
    import check_spec_reconciliation as adoption

    before = _read_subexp_status(''', 1)
c = after(c, '    ("dossier_model_label", "model_label", "dossier session-usage model label"),\n', '    ("shape_vocabulary", "shpv", "shape vocabulary"),\n')
count.write_text(c, encoding='utf-8')
print('wired')
