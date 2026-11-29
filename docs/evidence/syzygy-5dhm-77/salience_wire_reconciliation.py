#!/usr/bin/env python3
"""syzygy-5dhm.77: wire REQ-polaris-generation-034 VERSION (the salience ranking) into the reconciliation scripts after PRED.

Usage: salience_wire_reconciliation.py <worktree> <subject sha256>
Edits scripts/check_spec_reconciliation.py and scripts/count_polaris_effective_scenarios.py in place: each place the v2.65 reading
depth (syzygy-3efd.51) is wired gains the same wiring for this version with the reading depth as its predecessor, every filter that
leaves out the reading depth's row also leaves out this one (this version stands on v2.65, so it leaves with it), and a selftest case
mirrors the reading depth's. The renaming is two-phase: the predecessor's own predecessor (the v2.64 HTML figure kinds) is marked first, the
predecessor renamed to this version, and the marks restored as the predecessor, so no rename collides. First built as 2.63 over the
v2.56 code excerpts errata; main took 2.57 to 2.65 first, so it is rebuilt as 2.80 over the reading depth. It
follows syzygy-5dhm.46's rough_edges_wire_reconciliation.py. Each edit asserts its anchor occurs once, so a run over a changed predecessor
stops rather than guessing. Run once, over main's two scripts.
"""
import pathlib
import re
import sys

VERSION = '2.80'
PRED = '2.65'
root, subject = pathlib.Path(sys.argv[1]), sys.argv[2]
assert re.fullmatch(r'[0-9a-f]{64}', subject)
recon = root / 'scripts/check_spec_reconciliation.py'
count = root / 'scripts/count_polaris_effective_scenarios.py'
s = recon.read_text(encoding='utf-8')
assert not re.search(r'\bSAL_|\bsal_|is_sal_row', s), 'already wired'
assert f'RDEP_TAG = "polaris-dossier-reading-depth-v{PRED}"' in s, 'predecessor is not the v2.65 reading depth'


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
    """The reading depth's wiring as the salience ranking's."""
    for old, mark in (('hfig', '@t@'), ('HFIG', '@T@'), ('HTML figure kinds', '@n@'), ('v2.64', '@v@')):
        text = text.replace(old, mark)
    for old, new in (('RDEP', 'SAL'), ('rdep', 'sal'), ('dossier-reading-depth', 'dossier-salience'),
                     ('reading-depth-', 'salience-'), ('[Reading depth amendment', '[Salience ranking amendment'),
                     ('reading depth', 'salience ranking'),
                     (f'v{PRED}', f'v{VERSION}'), (f'amendment {PRED}]', f'amendment {VERSION}]'), ('syzygy-3efd.51', 'syzygy-5dhm.77')):
        text = text.replace(old, new)
    for mark, new in (('@t@', 'rdep'), ('@T@', 'RDEP'), ('@n@', 'reading depth'), ('@v@', f'v{PRED}')):
        text = text.replace(mark, new)
    return text


# The selftest case is taken before the row filters are extended, so its own filter mirrors cleanly.
case = block(s, 'def rdep_cases(tmp, base, witnesses, failures):\n',
             '    record("vetoed", AGENT_ADOPTIONS, row, row + veto, "restore exact previous 034", found, held, baseline=True)\n')
case_mine = rename(case)

# 0. Every filter that leaves out the reading depth's row leaves out this one too (before any mirrored code exists).
n = s.count('not is_rdep_row(line)')
s = s.replace('not is_rdep_row(line)', 'not is_rdep_row(line) and not is_sal_row(line)')
m = s.count('not is_rdep_row(line.rstrip("\\n"))')
s = s.replace('not is_rdep_row(line.rstrip("\\n"))', 'not is_rdep_row(line.rstrip("\\n")) and not is_sal_row(line.rstrip("\\n"))')
assert n >= 1 and m == 1, (n, m)
print('row filters extended', n, m)

# 1. Constants.
consts = block(s, f'# The v{PRED} reading depth (syzygy-3efd.51)', 'RDEP_BOUND_PARTS = len(RDEP_SUBJECTS)\n')
mine = rename(consts)
mine = re.sub(r'SAL_SPEC: "[0-9a-f]{64}"', f'SAL_SPEC: "{subject}"', mine)
for needle in (f'"polaris-dossier-salience-v{VERSION}"', f'[Salience ranking amendment {VERSION}]', subject, '"dossier-salience"',
               '"With the salience ranking"', f'after\n# the v{PRED} reading depth'):
    assert needle in mine, (needle, mine)
s = after(s, consts, '\n' + mine)

# 2. Row, rows, disposition, binding and delta.
funcs = block(s, 'def is_rdep_row(line):\n', '    return None\n')
mine_funcs = rename(funcs)
assert mine_funcs.count('def is_sal_row(line):') == 1 and mine_funcs.count('if is_sal_row(line)') == 1, mine_funcs
s = after(s, funcs, '\n\n' + mine_funcs)
binding = block(s, 'def rdep_binding(root):\n', '    )\n')
delta = block(s, 'def rdep_delta(root, findings):\n', '    return added\n')
mine = rename(binding)
assert f'only over the effective v{PRED} reading depth REQ-034.' in mine, mine
assert f'predecessor=rdep_binding, predecessor_label="v{PRED} reading depth", version="v{VERSION}"' in mine, mine
assert 'label="salience ranking"' in mine
mine_delta = rename(delta)
assert 'the salience ranking adds to REQ-034 over the reading depth, counted' in mine_delta, mine_delta
assert 'read_text(root, RDEP_SPEC)' in mine_delta and 'read_text(root, SAL_SPEC)' in mine_delta, mine_delta
s = after(s, delta, '\n\n' + mine + '\n\n' + mine_delta)

# 3. The R1/R2 accounting and its retirement note.
acct = block(s, '    rdep_retired_by = rdep_disposition(root, rdep_rows(root))\n', '    r2 += rdep_subjects\n')
s = after(s, acct, rename(acct))
s = after(s, f'        retirement += f"; v{PRED} inactive by {{rdep_retired_by}}"\n',
          f'    if sal_retired_by:\n        retirement += f"; v{VERSION} inactive by {{sal_retired_by}}"\n')

# 4. The census composition: this version composes only over an effective v2.65.
comp = block(s, '        rdep_amendment, rdep_records, rdep_subjects = rdep_binding(root)\n        findings += rdep_records + rdep_subjects\n',
             '                pb += extra_b\n')
mine = rename(comp)
assert 'if rdep_amendment is None:' in mine and f'requires effective reading depth v{PRED}' in mine, mine
s = after(s, comp, mine)

# 5. The selected census projection, nested one level deeper, inside the reading depth's own branch.
I = ' ' * 88
sel = block(s, I + 'rdep_amendment, _records, _subjects = rdep_binding(root)\n' + I + 'if rdep_amendment is not None:\n' + I + '    by_id,',
            I + '    selected_population = by_id\n')
s = after(s, sel, ''.join('    ' + line if line.strip() else line for line in rename(sel).splitlines(keepends=True)))

# 6. The scenario arithmetic.
s = after(s, '    if rdep_binding(root)[0] is not None:\n        n_scen += rdep_delta(root, findings)\n',
          '    if sal_binding(root)[0] is not None:\n        n_scen += sal_delta(root, findings)\n')

# 7. Tracked files and the dependency unions.
s = after(s, '    if rdep_amendment is not None:\n        files += tracked(root, RDEP_HOME)\n',
          '    sal_amendment, _records, _subjects = sal_binding(root)\n'
          '    if sal_amendment is not None:\n        files += tracked(root, SAL_HOME)\n')
s = after(s, '                        (rdep_amendment, RDEP_UNION),\n', '                        (sal_amendment, SAL_UNION),\n')

# 8. The status and index routes.
routes = block(s, '    rdep_amendment, _records, _subjects = rdep_binding(root)\n    rdep_fields = ',
               f'`{{OPENSPEC_README}}` calls reading depth v{PRED} adopted while it is not in force")\n')
mine = rename(routes)
assert mine.count(f'salience ranking v{VERSION}') == 4, mine
s = after(s, routes, mine)

# 9. The status census: this version's sentence states the current total, then v2.65's states its own.
cen = block(s, '        if rdep_binding(root)[0] is not None:\n            # The reading depth\'s own sentence',
            'declares a reading depth census while it is not in force")\n')
mine = rename(cen)
assert 'declares a salience ranking census' in mine, mine
s = before(s, cen, mine)

# 10. Inputs.
s = after(s, '    paths |= {RDEP_UNION, *RDEP_SUBJECTS}\n', '    paths |= {SAL_UNION, *SAL_SUBJECTS}\n')

# 11. The absent-amendment control subtracts this row's records and subjects, as it does the reading depth's.
s = after(s, '    rdep_subjects = RDEP_BOUND_PARTS if rdep_rows_now and not rdep_retired else 0\n',
          '    sal_rows_now = sal_rows(tree)\n'
          '    sal_retired = sal_disposition(tree, sal_rows_now)\n'
          '    sal_records = 2 if sal_retired else int(bool(sal_rows_now))\n'
          '    sal_subjects = SAL_BOUND_PARTS if sal_rows_now and not sal_retired else 0\n')
s = after(s, ' - hfig_records - rdep_records', ' - sal_records')
s = after(s, ' - hfig_subjects - rdep_subjects', ' - sal_subjects')

# 12. The earlier-history projection: this version stands on v2.65, so its routes leave with it.
s = after(s, 'RDEP_STATUS_PREFIX, RDEP_COUNT_SCOPE', ', SAL_STATUS_PREFIX, SAL_COUNT_SCOPE')
s = after(s, 'HFIG_INDEX_PREFIX, RDEP_INDEX_PREFIX', ', SAL_INDEX_PREFIX')

# 13. The selftest case, mirroring the reading depth's.
case_now = block(s, 'def rdep_cases(tmp, base, witnesses, failures):\n',
                 '    record("vetoed", AGENT_ADOPTIONS, row, row + veto, "restore exact previous 034", found, held, baseline=True)\n')
dup = 'if not is_sal_row(line) and not is_sal_row(line))'
assert case_mine.count(dup) <= 1, case_mine[:1500]
case_mine = case_mine.replace(dup, 'if not is_sal_row(line))')  # absent where the predecessor's own filter is single
old_bound = ('    current_bound = "and is promoted to their depth"\n'
             '    changed = "and is promoted to a deeper depth"\n')
assert case_mine.count(old_bound) == 1
# Mutate this version's own clause, not the predecessor's text it carries.
case_mine = case_mine.replace(old_bound, '    current_bound = "a value that is null sorts below every count"\n'
                                         '    changed = "a value that is null sorts above every count"\n')
for needle in (f'"R1 requires effective v{PRED}"', f'"prior v{PRED} reading depth"', 'sorts below every count', 'salience-{name}',
               'Path(tmp) / "dossier-salience"'):
    assert needle in case_mine, needle
s = after(s, case_now, '\n\n' + case_mine)
s = after(s, '        lambda w, f: rdep_cases(tmp, base, w, f),\n', '        lambda w, f: sal_cases(tmp, base, w, f),\n')
recon.write_text(s, encoding='utf-8')

# 14. The scenario counter: compose this version over v2.65, read its inputs, and check its own status count.
c = count.read_text(encoding='utf-8')
fn = block(c, 'def rdep_amendment(root: Path) -> str | None:\n', '    return text\n')
c = after(c, fn, '\n\n' + fn.replace('rdep_amendment', 'sal_amendment').replace('rdep_binding', 'sal_binding')
          .replace('reading depth', 'salience ranking'))
c = after(c, '                        (adoption.RDEP_SPEC, rdep_amendment(root))', ',\n'
          '                        (adoption.SAL_SPEC, sal_amendment(root))')
c = after(c, '    rdep_amendment(root)\n', '    sal_amendment(root)\n')
# Main's input list names the v2.62 cliffs' subjects and not the v2.59 or v2.64 ones; this version's follow the last listed.
c = after(c, '*adoption.RDEP_SUBJECTS,' if '*adoption.RDEP_SUBJECTS,' in c else '*adoption.CLIFFS_SUBJECTS,', ' *adoption.SAL_SUBJECTS,')
# Every not-in-force guard that refuses a reading depth count also refuses this version's.
n = c.count('adoption.RDEP_COUNT_SCOPE))')
assert n >= 1, n
c = c.replace('adoption.RDEP_COUNT_SCOPE))', 'adoption.RDEP_COUNT_SCOPE, adoption.SAL_COUNT_SCOPE))')
old = '            if any(line.startswith(adoption.RDEP_COUNT_SCOPE) for line in lines):\n'
assert c.count(old) == 1
c = c.replace(old, '            if any(line.startswith((adoption.RDEP_COUNT_SCOPE, adoption.SAL_COUNT_SCOPE)) for line in lines):\n', 1)
old_ret = ('            raise ScenarioCountError(f"{path} reading depth count differs from its two source members")\n'
           '        return int(rdep[1]), int(rdep[2])\n')
assert c.count(old_ret) == 1
new_ret = ('            raise ScenarioCountError(f"{path} reading depth count differs from its two source members")\n'
           '        sal_pred_figure = int(rdep[1]), int(rdep[2])\n'
           '        if sal_amendment(root) is None:\n'
           '            if any(line.startswith(adoption.SAL_COUNT_SCOPE) for line in lines):\n'
           '                raise ScenarioCountError(f"{path} declares a salience ranking count while it is not in force")\n'
           '            return sal_pred_figure\n'
           '        sal_lines = [line for line in lines if line.startswith(adoption.SAL_COUNT_SCOPE)]\n'
           '        sal = (CHOICE_COUNT.fullmatch(sal_lines[0].removeprefix(adoption.SAL_COUNT_PREFIX))\n'
           '               if len(sal_lines) == 1 else None)\n'
           '        if sal is None:\n'
           '            raise ScenarioCountError(f"{path} needs one complete salience ranking count")\n'
           '        added = adoption.sal_delta(root, findings)\n'
           '        if findings or (int(sal[1]), int(sal[2])) != (sal_pred_figure[0], sal_pred_figure[1] + added):\n'
           '            raise ScenarioCountError(f"{path} salience ranking count differs from its two source members")\n'
           '        return int(sal[1]), int(sal[2])\n')
c = c.replace(old_ret, new_ret, 1)
count.write_text(c, encoding='utf-8')
print('wired')
