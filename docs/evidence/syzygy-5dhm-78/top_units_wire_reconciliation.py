#!/usr/bin/env python3
"""syzygy-5dhm.78: wire REQ-polaris-generation-034 VERSION (top-unit coverage) into the reconciliation scripts after PRED.

Usage: top_units_wire_reconciliation.py <worktree> <subject sha256>
Edits scripts/check_spec_reconciliation.py and scripts/count_polaris_effective_scenarios.py in place: each place the v2.66 running
example (syzygy-3efd.54) is wired gains the same wiring for this version with the running example as its predecessor, every filter that
leaves out the running example's row also leaves out this one (this version stands on v2.66, so it leaves with it), and a selftest case
mirrors the running example's. The renaming is two-phase: the predecessor's own predecessor (the v2.80 salience ranking) is marked first,
the predecessor renamed to this version, and the marks restored as the predecessor, so no rename collides. Generated from
syzygy-5dhm.77's salience_wire_reconciliation.py; the counter's census chain runs through REQ-polaris-generation-035's verdict screening
between the salience ranking and the running example, so step 14 is written for that chain, and this version's census reader refuses
under its own label. Each edit asserts its anchor occurs once, so a run over a changed predecessor stops rather than guessing. Run once,
over main's two scripts.
"""
import pathlib
import re
import sys

VERSION = '2.84'
PRED = '2.66'
root, subject = pathlib.Path(sys.argv[1]), sys.argv[2]
assert re.fullmatch(r'[0-9a-f]{64}', subject)
recon = root / 'scripts/check_spec_reconciliation.py'
count = root / 'scripts/count_polaris_effective_scenarios.py'
s = recon.read_text(encoding='utf-8')
assert not re.search(r'\bTUC_|\btuc_|is_tuc_row', s), 'already wired'
assert f'REX_TAG = "polaris-dossier-running-example-v{PRED}"' in s, 'predecessor is not the v2.66 running example'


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
    """The running example's wiring as the top-unit coverage's."""
    # The predecessor's own predecessor (the salience ranking) is marked first; code names only where an underscore follows.
    text = text.replace('is_sal_row', '@r@')
    text = re.sub(r'\bSAL_', '@T@', text)
    text = re.sub(r'\bsal_', '@t@', text)
    for old, mark in (('salience ranking', '@n@'), ('v2.80', '@v@')):
        text = text.replace(old, mark)
    for old, new in (('dossier-running-example', 'dossier-top-unit-coverage'), ('running-example-', 'top-unit-coverage-'),
                     ('[Running example amendment', '[Top-unit coverage amendment'), ('running example', 'top-unit coverage')):
        text = text.replace(old, new)
    text = text.replace('is_rex_row', 'is_tuc_row')
    text = re.sub(r'\bREX_', 'TUC_', text)
    text = re.sub(r'\brex_', 'tuc_', text)
    for old, new in ((f'v{PRED}', f'v{VERSION}'), (f'amendment {PRED}]', f'amendment {VERSION}]'), ('syzygy-3efd.54', 'syzygy-5dhm.78')):
        text = text.replace(old, new)
    for mark, new in (('@r@', 'is_rex_row'), ('@T@', 'REX_'), ('@t@', 'rex_'), ('@n@', 'running example'), ('@v@', f'v{PRED}')):
        text = text.replace(mark, new)
    return text


# The selftest case is taken before the row filters are extended, so its own filter mirrors cleanly.
case = block(s, 'def rex_cases(tmp, base, witnesses, failures):\n',
             '    record("vetoed", AGENT_ADOPTIONS, row, row + veto, "restore exact previous 034", found, held, baseline=True)\n')
case_mine = rename(case)

# 0. Every filter that leaves out the running example's row leaves out this one too (before any mirrored code exists).
n = s.count('not is_rex_row(line)')
s = s.replace('not is_rex_row(line)', 'not is_rex_row(line) and not is_tuc_row(line)')
m = s.count('not is_rex_row(line.rstrip("\\n"))')
s = s.replace('not is_rex_row(line.rstrip("\\n"))', 'not is_rex_row(line.rstrip("\\n")) and not is_tuc_row(line.rstrip("\\n"))')
assert n >= 1 and m == 1, (n, m)
print('row filters extended', n, m)

# 1. Constants.
consts = block(s, f'# The v{PRED} running example (syzygy-3efd.54)', 'REX_BOUND_PARTS = len(REX_SUBJECTS)\n')
mine = rename(consts)
mine = re.sub(r'TUC_SPEC: "[0-9a-f]{64}"', f'TUC_SPEC: "{subject}"', mine)
for needle in (f'"polaris-dossier-top-unit-coverage-v{VERSION}"', f'[Top-unit coverage amendment {VERSION}]', subject, '"dossier-top-unit-coverage"',
               '"With the top-unit coverage"', f'after\n# the v{PRED} running example'):
    assert needle in mine, (needle, mine)
s = after(s, consts, '\n' + mine)

# 2. Row, rows, disposition, binding and delta.
funcs = block(s, 'def is_rex_row(line):\n', '    return None\n')
mine_funcs = rename(funcs)
assert mine_funcs.count('def is_tuc_row(line):') == 1 and mine_funcs.count('if is_tuc_row(line)') == 1, mine_funcs
s = after(s, funcs, '\n\n' + mine_funcs)
binding = block(s, 'def rex_binding(root):\n', '    )\n')
delta = block(s, 'def rex_delta(root, findings):\n', '    return added\n')
mine = rename(binding)
assert f'only over the effective v{PRED} running example REQ-034.' in mine, mine
assert f'predecessor=rex_binding, predecessor_label="v{PRED} running example", version="v{VERSION}"' in mine, mine
assert 'label="top-unit coverage"' in mine
mine_delta = rename(delta)
assert 'the top-unit coverage adds to REQ-034 over the running example, counted' in mine_delta, mine_delta
assert 'read_text(root, REX_SPEC)' in mine_delta and 'read_text(root, TUC_SPEC)' in mine_delta, mine_delta
s = after(s, delta, '\n\n' + mine + '\n\n' + mine_delta)

# 3. The R1/R2 accounting and its retirement note.
acct = block(s, '    rex_retired_by = rex_disposition(root, rex_rows(root))\n', '    r2 += rex_subjects\n')
s = after(s, acct, rename(acct))
s = after(s, f'        retirement += f"; v{PRED} inactive by {{rex_retired_by}}"\n',
          f'    if tuc_retired_by:\n        retirement += f"; v{VERSION} inactive by {{tuc_retired_by}}"\n')

# 4. The census composition: this version composes only over an effective v2.65.
comp = block(s, '        rex_amendment, rex_records, rex_subjects = rex_binding(root)\n        findings += rex_records + rex_subjects\n',
             '                pb += extra_b\n')
mine = rename(comp)
assert 'if rex_amendment is None:' in mine and f'requires effective running example v{PRED}' in mine, mine
s = after(s, comp, mine)

# 5. The selected census projection, nested one level deeper, inside the running example's own branch.
# The indent is read from main's bytes: the one line pair that binds the predecessor and branches on it before a by_id projection.
_m = re.findall(r'\n( +)rex_amendment, _records, _subjects = rex_binding\(root\)\n\1if rex_amendment is not None:\n\1    by_id,', s)
assert len(_m) == 1, _m
I = _m[0]
sel = block(s, I + 'rex_amendment, _records, _subjects = rex_binding(root)\n' + I + 'if rex_amendment is not None:\n' + I + '    by_id,',
            I + '    selected_population = by_id\n')
s = after(s, sel, ''.join('    ' + line if line.strip() else line for line in rename(sel).splitlines(keepends=True)))

# 6. The scenario arithmetic.
s = after(s, '    if rex_binding(root)[0] is not None:\n        n_scen += rex_delta(root, findings)\n',
          '    if tuc_binding(root)[0] is not None:\n        n_scen += tuc_delta(root, findings)\n')

# 7. Tracked files and the dependency unions.
s = after(s, '    if rex_amendment is not None:\n        files += tracked(root, REX_HOME)\n',
          '    tuc_amendment, _records, _subjects = tuc_binding(root)\n'
          '    if tuc_amendment is not None:\n        files += tracked(root, TUC_HOME)\n')
s = after(s, '                        (rex_amendment, REX_UNION),\n', '                        (tuc_amendment, TUC_UNION),\n')

# 8. The status and index routes.
routes = block(s, '    rex_amendment, _records, _subjects = rex_binding(root)\n    rex_fields = ',
               f'`{{OPENSPEC_README}}` calls running example v{PRED} adopted while it is not in force")\n')
mine = rename(routes)
assert mine.count(f'top-unit coverage v{VERSION}') == 4, mine
s = after(s, routes, mine)

# 9. The status census: this version's sentence states the current total, then v2.65's states its own.
cen = block(s, '        if rex_binding(root)[0] is not None:\n            # The running example\'s own sentence',
            'declares a running example census while it is not in force")\n')
mine = rename(cen)
assert 'declares a top-unit coverage census' in mine, mine
s = before(s, cen, mine)

# 10. Inputs.
s = after(s, '    paths |= {REX_UNION, *REX_SUBJECTS}\n', '    paths |= {TUC_UNION, *TUC_SUBJECTS}\n')

# 11. The absent-amendment control subtracts this row's records and subjects, as it does the running example's.
s = after(s, '    rex_subjects = REX_BOUND_PARTS if rex_rows_now and not rex_retired else 0\n',
          '    tuc_rows_now = tuc_rows(tree)\n'
          '    tuc_retired = tuc_disposition(tree, tuc_rows_now)\n'
          '    tuc_records = 2 if tuc_retired else int(bool(tuc_rows_now))\n'
          '    tuc_subjects = TUC_BOUND_PARTS if tuc_rows_now and not tuc_retired else 0\n')
assert len(re.findall(r' - rex_records\b', s)) == 1
s = re.sub(r' - rex_records\b', ' - rex_records - tuc_records', s, count=1)
assert len(re.findall(r' - rex_subjects\b', s)) == 1
s = re.sub(r' - rex_subjects\b', ' - rex_subjects - tuc_subjects', s, count=1)

# 12. The earlier-history projection: this version stands on v2.66, so its routes leave with it.
# The predecessor's status prefix is paired with whichever count scope main gives it there ([Observed] the v2.66 running example's
# pair names the salience ranking's scope, tracked by syzygy-ljj8); the anchor follows main's bytes and this version adds its own pair.
_pair = re.findall(r'REX_STATUS_PREFIX, [A-Z]+_COUNT_SCOPE', s)
assert len(_pair) == 1, _pair
s = after(s, _pair[0], ', TUC_STATUS_PREFIX, TUC_COUNT_SCOPE')
_pair = re.findall(r'[A-Z]+_INDEX_PREFIX, REX_INDEX_PREFIX', s)
assert len(_pair) == 1, _pair
s = after(s, _pair[0], ', TUC_INDEX_PREFIX')

# 13. The selftest case, mirroring the running example's.
case_now = block(s, 'def rex_cases(tmp, base, witnesses, failures):\n',
                 '    record("vetoed", AGENT_ADOPTIONS, row, row + veto, "restore exact previous 034", found, held, baseline=True)\n')
dup = 'if not is_tuc_row(line) and not is_tuc_row(line))'
assert case_mine.count(dup) <= 1, case_mine[:1500]
case_mine = case_mine.replace(dup, 'if not is_tuc_row(line))')  # absent where the predecessor's own filter is single
# The predecessor case's own bound pair, read from main's bytes (exactly one).
_bounds = re.findall(r'    current_bound = "[^"\n]*"\n    changed = "[^"\n]*"\n', case_mine)
assert len(_bounds) == 1, _bounds
old_bound = _bounds[0]
# Mutate this version's own clause, not the predecessor's text it carries.
case_mine = case_mine.replace(old_bound, '    current_bound = "The top units are the first 10 units of the ranking in rank order"\n'
                                         '    changed = "The top units are the first 11 units of the ranking in rank order"\n')
for needle in (f'"R1 requires effective v{PRED}"', f'"prior v{PRED} running example"', 'the first 10 units of the ranking', 'top-unit-coverage-{name}',
               'Path(tmp) / "dossier-top-unit-coverage"'):
    assert needle in case_mine, needle
s = after(s, case_now, '\n\n' + case_mine)
s = after(s, '        lambda w, f: rex_cases(tmp, base, w, f),\n', '        lambda w, f: tuc_cases(tmp, base, w, f),\n')
recon.write_text(s, encoding='utf-8')

# 14. The scenario counter: compose this version over v2.66, read its inputs, and check its own status count.
c = count.read_text(encoding='utf-8')
fn = block(c, 'def rex_amendment(root: Path) -> str | None:\n', '    return text\n')
c = after(c, fn, '\n\n' + fn.replace('rex_amendment', 'tuc_amendment').replace('rex_binding', 'tuc_binding')
          .replace('running example', 'top-unit coverage'))
c = after(c, '                        (adoption.REX_SPEC, rex_amendment(root))', ',\n'
          '                        (adoption.TUC_SPEC, tuc_amendment(root))')
c = after(c, '    rex_amendment(root)\n', '    tuc_amendment(root)\n')
c = after(c, '*adoption.REX_SUBJECTS,' if '*adoption.REX_SUBJECTS,' in c else '*adoption.SAL_SUBJECTS,', ' *adoption.TUC_SUBJECTS,')
# Every not-in-force guard whose scope tuple names the running example also names this version's scope.
n = 0
def widen(m):
    global n
    n += 1
    return m.group(0)[:-2] + ', adoption.TUC_COUNT_SCOPE))'
c = re.sub(r'line\.startswith\(\([^()]*adoption\.REX_COUNT_SCOPE[^()]*\)\)', widen, c)
assert n >= 1, n
old = '            if any(line.startswith(adoption.REX_COUNT_SCOPE) for line in lines):\n'
assert c.count(old) == 1
c = c.replace(old, '            if any(line.startswith((adoption.REX_COUNT_SCOPE, adoption.TUC_COUNT_SCOPE)) for line in lines):\n', 1)
old_ret = ('            raise ScenarioCountError(f"{path} running example count differs from its two source members")\n'
           '        return int(rex[1]), int(rex[2])\n')
assert c.count(old_ret) == 1
new_ret = ('            raise ScenarioCountError(f"{path} running example count differs from its two source members")\n'
           '        tuc_pred_figure = int(rex[1]), int(rex[2])\n'
           '        if tuc_amendment(root) is None:\n'
           '            if any(line.startswith(adoption.TUC_COUNT_SCOPE) for line in lines):\n'
           '                raise ScenarioCountError(f"{path} declares a top-unit coverage count while it is not in force")\n'
           '            return tuc_pred_figure\n'
           '        tuc_lines = [line for line in lines if line.startswith(adoption.TUC_COUNT_SCOPE)]\n'
           '        tuc = (CHOICE_COUNT.fullmatch(tuc_lines[0].removeprefix(adoption.TUC_COUNT_PREFIX))\n'
           '               if len(tuc_lines) == 1 else None)\n'
           '        if tuc is None:\n'
           '            raise ScenarioCountError(f"{path} needs one complete top-unit coverage count")\n'
           '        added = adoption.tuc_delta(root, findings)\n'
           '        if findings or (int(tuc[1]), int(tuc[2])) != (tuc_pred_figure[0], tuc_pred_figure[1] + added):\n'
           '            raise ScenarioCountError(f"{path} top-unit coverage count differs from its two source members")\n'
           '        return int(tuc[1]), int(tuc[2])\n')
c = c.replace(old_ret, new_ret, 1)
# The census readers' label table (syzygy-3efd.97): this version refuses under its own label.
c = after(c, '    ("rex", "rex", "running example"),\n', '    ("tuc", "tuc", "top-unit coverage"),\n')
count.write_text(c, encoding='utf-8')
print('wired')
