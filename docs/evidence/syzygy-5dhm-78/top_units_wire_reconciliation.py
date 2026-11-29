#!/usr/bin/env python3
"""syzygy-5dhm.78: wire REQ-polaris-generation-034 VERSION (the top-unit coverage) into the reconciliation scripts after PRED.

Usage: salience_wire_reconciliation.py <worktree> <subject sha256>
Edits scripts/check_spec_reconciliation.py and scripts/count_polaris_effective_scenarios.py in place: each place the v2.65 reading
depth (syzygy-5dhm.77) is wired gains the same wiring for this version with the salience ranking as its predecessor, every filter that
leaves out the salience ranking's row also leaves out this one (this version stands on v2.65, so it leaves with it), and a selftest case
mirrors the salience ranking's. The renaming is two-phase: the predecessor's own predecessor (the v2.64 reading depth) is marked first, the
predecessor renamed to this version, and the marks restored as the predecessor, so no rename collides. First built as 2.63 over the
v2.56 code excerpts errata; main took 2.57 to 2.65 first, so it is rebuilt as 2.80 over the salience ranking. It
follows syzygy-5dhm.46's rough_edges_wire_reconciliation.py. Each edit asserts its anchor occurs once, so a run over a changed predecessor
stops rather than guessing. Run once, over main's two scripts.
"""
import pathlib
import re
import sys

VERSION = '2.84'
PRED = '2.80'
root, subject = pathlib.Path(sys.argv[1]), sys.argv[2]
assert re.fullmatch(r'[0-9a-f]{64}', subject)
recon = root / 'scripts/check_spec_reconciliation.py'
count = root / 'scripts/count_polaris_effective_scenarios.py'
s = recon.read_text(encoding='utf-8')
assert not re.search(r'\bTUC_|\btuc_|is_tuc_row', s), 'already wired'
assert f'SAL_TAG = "polaris-dossier-salience-v{PRED}"' in s, 'predecessor is not the v2.65 salience ranking'


def after(text: str, anchor: str, add: str) -> str:
    assert text.count(anchor) == 1, anchor[:90]
    return text.replace(anchor, anchor + add, 1)


def before(text: str, anchor: str, add: str) -> str:
    assert text.count(anchor) == 1, anchor[:90]
    return text.replace(anchor, add + anchor, 1)


def block(text: str, start: str, end: str) -> str:
    """The text from `start` through the first `end` after it; `start` once."""
    assert text.count(start) == 1, start[:90]
    i = text.index(start)
    j = text.index(end, i)
    return text[i:j + len(end)]


def rename(text: str) -> str:
    """The salience ranking's wiring as the top-unit coverage's."""
    for old, mark in (('rdep', '@t@'), ('RDEP', '@T@'), ('reading depth', '@n@'), ('v2.65', '@v@')):
        text = text.replace(old, mark)
    # Longest first, and the code names only where an underscore follows, so no word holding "sal" is touched.
    for old, new in (('dossier-salience', 'dossier-top-unit-coverage'), ('salience-', 'top-unit-coverage-'),
                     ('[Salience ranking amendment', '[Top-unit coverage amendment'), ('salience ranking', 'top-unit coverage')):
        text = text.replace(old, new)
    text = re.sub(r'\bSAL_', 'TUC_', text)
    text = re.sub(r'\bsal_', 'tuc_', text)
    text = text.replace('is_sal_row', 'is_tuc_row')
    for old, new in ((f'v{PRED}', f'v{VERSION}'), (f'amendment {PRED}]', f'amendment {VERSION}]'), ('syzygy-5dhm.77', 'syzygy-5dhm.78')):
        text = text.replace(old, new)
    for mark, new in (('@t@', 'sal'), ('@T@', 'SAL'), ('@n@', 'salience ranking'), ('@v@', f'v{PRED}')):
        text = text.replace(mark, new)
    return text


# The selftest case is taken before the row filters are extended, so its own filter mirrors cleanly.
case = block(s, 'def sal_cases(tmp, base, witnesses, failures):\n',
             '    record("vetoed", AGENT_ADOPTIONS, row, row + veto, "restore exact previous 034", found, held, baseline=True)\n')
case_mine = rename(case)

# 0. Every filter that leaves out the salience ranking's row leaves out this one too (before any mirrored code exists).
n = s.count('not is_sal_row(line)')
s = s.replace('not is_sal_row(line)', 'not is_sal_row(line) and not is_tuc_row(line)')
m = s.count('not is_sal_row(line.rstrip("\\n"))')
s = s.replace('not is_sal_row(line.rstrip("\\n"))', 'not is_sal_row(line.rstrip("\\n")) and not is_tuc_row(line.rstrip("\\n"))')
assert n >= 1 and m == 1, (n, m)
print('row filters extended', n, m)

# 1. Constants.
consts = block(s, f'# The v{PRED} salience ranking (syzygy-5dhm.77)', 'SAL_BOUND_PARTS = len(SAL_SUBJECTS)\n')
mine = rename(consts)
mine = re.sub(r'TUC_SPEC: "[0-9a-f]{64}"', f'TUC_SPEC: "{subject}"', mine)
for needle in (f'"polaris-dossier-top-unit-coverage-v{VERSION}"', f'[Top-unit coverage amendment {VERSION}]', subject, '"dossier-top-unit-coverage"',
               '"With the top-unit coverage"', f'after\n# the v{PRED} salience ranking'):
    assert needle in mine, (needle, mine)
s = after(s, consts, '\n' + mine)

# 2. Row, rows, disposition, binding and delta.
funcs = block(s, 'def is_sal_row(line):\n', '    return None\n')
mine_funcs = rename(funcs)
assert mine_funcs.count('def is_tuc_row(line):') == 1 and mine_funcs.count('if is_tuc_row(line)') == 1, mine_funcs
s = after(s, funcs, '\n\n' + mine_funcs)
binding = block(s, 'def sal_binding(root):\n', '    )\n')
delta = block(s, 'def sal_delta(root, findings):\n', '    return added\n')
mine = rename(binding)
assert f'only over the effective v{PRED} salience ranking REQ-034.' in mine, mine
assert f'predecessor=sal_binding, predecessor_label="v{PRED} salience ranking", version="v{VERSION}"' in mine, mine
assert 'label="top-unit coverage"' in mine
mine_delta = rename(delta)
assert 'the top-unit coverage adds to REQ-034 over the salience ranking, counted' in mine_delta, mine_delta
assert 'read_text(root, SAL_SPEC)' in mine_delta and 'read_text(root, TUC_SPEC)' in mine_delta, mine_delta
s = after(s, delta, '\n\n' + mine + '\n\n' + mine_delta)

# 3. The R1/R2 accounting and its retirement note.
acct = block(s, '    sal_retired_by = sal_disposition(root, sal_rows(root))\n', '    r2 += sal_subjects\n')
s = after(s, acct, rename(acct))
s = after(s, f'        retirement += f"; v{PRED} inactive by {{sal_retired_by}}"\n',
          f'    if tuc_retired_by:\n        retirement += f"; v{VERSION} inactive by {{tuc_retired_by}}"\n')

# 4. The census composition: this version composes only over an effective v2.65.
comp = block(s, '        sal_amendment, sal_records, sal_subjects = sal_binding(root)\n        findings += sal_records + sal_subjects\n',
             '                pb += extra_b\n')
mine = rename(comp)
assert 'if sal_amendment is None:' in mine and f'requires effective salience ranking v{PRED}' in mine, mine
s = after(s, comp, mine)

# 5. The selected census projection, nested one level deeper, inside the salience ranking's own branch.
I = ' ' * 92
sel = block(s, I + 'sal_amendment, _records, _subjects = sal_binding(root)\n' + I + 'if sal_amendment is not None:\n' + I + '    by_id,',
            I + '    selected_population = by_id\n')
s = after(s, sel, ''.join('    ' + line if line.strip() else line for line in rename(sel).splitlines(keepends=True)))

# 6. The scenario arithmetic.
s = after(s, '    if sal_binding(root)[0] is not None:\n        n_scen += sal_delta(root, findings)\n',
          '    if tuc_binding(root)[0] is not None:\n        n_scen += tuc_delta(root, findings)\n')

# 7. Tracked files and the dependency unions.
s = after(s, '    if sal_amendment is not None:\n        files += tracked(root, SAL_HOME)\n',
          '    tuc_amendment, _records, _subjects = tuc_binding(root)\n'
          '    if tuc_amendment is not None:\n        files += tracked(root, TUC_HOME)\n')
s = after(s, '                        (sal_amendment, SAL_UNION),\n', '                        (tuc_amendment, TUC_UNION),\n')

# 8. The status and index routes.
routes = block(s, '    sal_amendment, _records, _subjects = sal_binding(root)\n    sal_fields = ',
               f'`{{OPENSPEC_README}}` calls salience ranking v{PRED} adopted while it is not in force")\n')
mine = rename(routes)
assert mine.count(f'top-unit coverage v{VERSION}') == 4, mine
s = after(s, routes, mine)

# 9. The status census: this version's sentence states the current total, then v2.65's states its own.
cen = block(s, '        if sal_binding(root)[0] is not None:\n            # The salience ranking\'s own sentence',
            'declares a salience ranking census while it is not in force")\n')
mine = rename(cen)
assert 'declares a top-unit coverage census' in mine, mine
s = before(s, cen, mine)

# 10. Inputs.
s = after(s, '    paths |= {SAL_UNION, *SAL_SUBJECTS}\n', '    paths |= {TUC_UNION, *TUC_SUBJECTS}\n')

# 11. The absent-amendment control subtracts this row's records and subjects, as it does the salience ranking's.
s = after(s, '    sal_subjects = SAL_BOUND_PARTS if sal_rows_now and not sal_retired else 0\n',
          '    tuc_rows_now = tuc_rows(tree)\n'
          '    tuc_retired = tuc_disposition(tree, tuc_rows_now)\n'
          '    tuc_records = 2 if tuc_retired else int(bool(tuc_rows_now))\n'
          '    tuc_subjects = TUC_BOUND_PARTS if tuc_rows_now and not tuc_retired else 0\n')
s = after(s, ' - rdep_records - sal_records', ' - tuc_records')
s = after(s, ' - rdep_subjects - sal_subjects', ' - tuc_subjects')

# 12. The earlier-history projection: this version stands on v2.65, so its routes leave with it.
s = after(s, 'SAL_STATUS_PREFIX, SAL_COUNT_SCOPE', ', TUC_STATUS_PREFIX, TUC_COUNT_SCOPE')
s = after(s, 'RDEP_INDEX_PREFIX, SAL_INDEX_PREFIX', ', TUC_INDEX_PREFIX')

# 13. The selftest case, mirroring the salience ranking's.
case_now = block(s, 'def sal_cases(tmp, base, witnesses, failures):\n',
                 '    record("vetoed", AGENT_ADOPTIONS, row, row + veto, "restore exact previous 034", found, held, baseline=True)\n')
dup = 'if not is_tuc_row(line) and not is_tuc_row(line))'
assert case_mine.count(dup) <= 1, case_mine[:1500]
case_mine = case_mine.replace(dup, 'if not is_tuc_row(line))')  # absent where the predecessor's own filter is single
old_bound = ('    current_bound = "a value that is null sorts below every count"\n'
             '    changed = "a value that is null sorts above every count"\n')
assert case_mine.count(old_bound) == 1
# Mutate this version's own clause, not the predecessor's text it carries.
case_mine = case_mine.replace(old_bound, '    current_bound = "The top units are the first 10 units of the ranking in rank order"\n'
                                         '    changed = "The top units are the first 11 units of the ranking in rank order"\n')
for needle in (f'"R1 requires effective v{PRED}"', f'"prior v{PRED} salience ranking"', 'the first 10 units of the ranking', 'top-unit-coverage-{name}',
               'Path(tmp) / "dossier-top-unit-coverage"'):
    assert needle in case_mine, needle
s = after(s, case_now, '\n\n' + case_mine)
s = after(s, '        lambda w, f: sal_cases(tmp, base, w, f),\n', '        lambda w, f: tuc_cases(tmp, base, w, f),\n')
recon.write_text(s, encoding='utf-8')

# 14. The scenario counter: compose this version over v2.65, read its inputs, and check its own status count.
c = count.read_text(encoding='utf-8')
fn = block(c, 'def sal_amendment(root: Path) -> str | None:\n', '    return text\n')
c = after(c, fn, '\n\n' + fn.replace('sal_amendment', 'tuc_amendment').replace('sal_binding', 'tuc_binding')
          .replace('salience ranking', 'top-unit coverage'))
c = after(c, '                        (adoption.SAL_SPEC, sal_amendment(root))', ',\n'
          '                        (adoption.TUC_SPEC, tuc_amendment(root))')
c = after(c, '    sal_amendment(root)\n', '    tuc_amendment(root)\n')
# Main's input list names the v2.62 cliffs' subjects and not the v2.59 or v2.64 ones; this version's follow the last listed.
c = after(c, '*adoption.SAL_SUBJECTS,' if '*adoption.SAL_SUBJECTS,' in c else '*adoption.CLIFFS_SUBJECTS,', ' *adoption.TUC_SUBJECTS,')
# Every not-in-force guard that refuses a salience ranking count also refuses this version's.
n = c.count('adoption.SAL_COUNT_SCOPE))')
assert n >= 1, n
c = c.replace('adoption.SAL_COUNT_SCOPE))', 'adoption.SAL_COUNT_SCOPE, adoption.TUC_COUNT_SCOPE))')
old = '            if any(line.startswith(adoption.SAL_COUNT_SCOPE) for line in lines):\n'
assert c.count(old) == 1
c = c.replace(old, '            if any(line.startswith((adoption.SAL_COUNT_SCOPE, adoption.TUC_COUNT_SCOPE)) for line in lines):\n', 1)
old_ret = ('            raise ScenarioCountError(f"{path} salience ranking count differs from its two source members")\n'
           '        return int(sal[1]), int(sal[2])\n')
assert c.count(old_ret) == 1
new_ret = ('            raise ScenarioCountError(f"{path} salience ranking count differs from its two source members")\n'
           '        tuc_pred_figure = int(sal[1]), int(sal[2])\n'
           '        if tuc_amendment(root) is None:\n'
           '            if any(line.startswith(adoption.TUC_COUNT_SCOPE) for line in lines):\n'
           '                raise ScenarioCountError(f"{path} declares a top-unit coverage count while it is not in force")\n'
           '            return tuc_pred_figure\n'
           '        tuc_lines = [line for line in lines if line.startswith(adoption.TUC_COUNT_SCOPE)]\n'
           '        sal = (CHOICE_COUNT.fullmatch(tuc_lines[0].removeprefix(adoption.TUC_COUNT_PREFIX))\n'
           '               if len(tuc_lines) == 1 else None)\n'
           '        if sal is None:\n'
           '            raise ScenarioCountError(f"{path} needs one complete top-unit coverage count")\n'
           '        added = adoption.tuc_delta(root, findings)\n'
           '        if findings or (int(sal[1]), int(sal[2])) != (tuc_pred_figure[0], tuc_pred_figure[1] + added):\n'
           '            raise ScenarioCountError(f"{path} top-unit coverage count differs from its two source members")\n'
           '        return int(sal[1]), int(sal[2])\n')
c = c.replace(old_ret, new_ret, 1)
count.write_text(c, encoding='utf-8')
print('wired')
