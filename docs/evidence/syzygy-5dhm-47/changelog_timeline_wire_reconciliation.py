#!/usr/bin/env python3
"""syzygy-5dhm.47: wire REQ-polaris-generation-034 VERSION (changelog timeline) into the reconciliation scripts after PRED.

Usage: changelog_timeline_wire_reconciliation.py <worktree> <subject sha256>
Edits scripts/check_spec_reconciliation.py and scripts/count_polaris_effective_scenarios.py in place: each place the v2.44 rough-edge
markers (syzygy-5dhm.46) are wired gains the same wiring for this version with the rough-edge markers as its predecessor, every filter that
leaves out the rough-edge markers' row also leaves out this one (this version stands on v2.44, so it leaves with it), and a selftest case
mirrors the rough-edge markers'. It clones the rough-edge markers' wiring and renames their predecessor (the migration bounds) to them.
Identifiers are renamed only where `rough` or `ROUGH` does not follow a letter, so words such as `through` keep their bytes. Each edit
asserts its anchor occurs once, so a run over a changed predecessor stops rather than guessing. Run once, over main's two scripts.
"""
import pathlib
import re
import sys

VERSION = '2.47'
PRED = '2.44'
root, subject = pathlib.Path(sys.argv[1]), sys.argv[2]
assert re.fullmatch(r'[0-9a-f]{64}', subject)
recon = root / 'scripts/check_spec_reconciliation.py'
count = root / 'scripts/count_polaris_effective_scenarios.py'
s = recon.read_text(encoding='utf-8')
assert 'CHLOG_' not in s, 'already wired'
assert f'ROUGH_TAG = "polaris-dossier-rough-edges-v{PRED}"' in s, 'predecessor is not the v2.44 rough-edge markers'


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
    """The rough-edge markers' wiring as the changelog timeline's: its predecessor marked first, then itself renamed, then the marks
    restored as the rough-edge markers, so no rename collides."""
    for old, mark in (('migbound', '@t@'), ('MIGBOUND', '@T@'), ('migration bounds', '@n@'), ('Migration bounds', '@N@'), ('v2.43', '@v@'),
                      ('syzygy-3efd.87', '@b@')):
        text = text.replace(old, mark)
    for old, new in (('dossier-rough-edges', 'dossier-changelog-timeline'), ('rough-edges-', 'changelog-timeline-'),
                     ('rough-edge markers', 'changelog timeline'), ('Rough-edge markers', 'Changelog timeline'),
                     (f'v{PRED}', f'v{VERSION}'), (f'amendment {PRED}]', f'amendment {VERSION}]'), ('syzygy-5dhm.46', 'syzygy-5dhm.47')):
        text = text.replace(old, new)
    text = re.sub(r'(?<![A-Za-z])rough', 'chlog', text)
    text = re.sub(r'(?<![A-Za-z])ROUGH', 'CHLOG', text)
    for mark, new in (('@t@', 'rough'), ('@T@', 'ROUGH'), ('@n@', 'rough-edge markers'), ('@N@', 'Rough-edge markers'), ('@v@', f'v{PRED}'),
                      ('@b@', 'syzygy-5dhm.46')):
        text = text.replace(mark, new)
    # The rough-edge markers are plural; the changelog timeline is one thing.
    for old, new in (('changelog timeline require ', 'changelog timeline requires '), ("changelog timeline' own", "changelog timeline's own"),
                     ('the changelog timeline add to', 'the changelog timeline adds to')):
        text = text.replace(old, new)
    assert not any(mark in text for mark in ('@t@', '@T@', '@n@', '@N@', '@v@', '@b@')), 'a mark survived'
    return text


# 0. Every filter that leaves out the rough-edge markers' row leaves out this one too (before any mirrored code exists).
n = s.count('not is_rough_row(line)')
s = s.replace('not is_rough_row(line)', 'not is_rough_row(line) and not is_chlog_row(line)')
m = s.count('not is_rough_row(line.rstrip("\\n"))')
s = s.replace('not is_rough_row(line.rstrip("\\n"))', 'not is_rough_row(line.rstrip("\\n")) and not is_chlog_row(line.rstrip("\\n"))')
assert n == 18 and m == 1, (n, m)

# 1. Constants.
consts = block(s, f'# The v{PRED} rough-edge markers (syzygy-5dhm.46)', 'ROUGH_BOUND_PARTS = len(ROUGH_SUBJECTS)\n')
mine = rename(consts)
mine = re.sub(r'CHLOG_SPEC: "[0-9a-f]{64}"', f'CHLOG_SPEC: "{subject}"', mine)
for needle in (f'"polaris-dossier-changelog-timeline-v{VERSION}"', f'[Changelog timeline amendment {VERSION}]', subject, '"dossier-changelog-timeline"',
               '"With the changelog timeline"', f'after\n# the v{PRED} rough-edge markers'):
    assert needle in mine, (needle, mine)
s = after(s, consts, '\n' + mine)

# 2. Row, rows, disposition, binding and delta.
funcs = block(s, 'def is_rough_row(line):\n', '    return None\n')
mine_funcs = rename(funcs)
assert mine_funcs.count('def is_chlog_row(line):') == 1 and mine_funcs.count('if is_chlog_row(line)') == 1, mine_funcs
s = after(s, funcs, '\n\n' + mine_funcs)
binding = block(s, 'def rough_binding(root):\n', '    )\n')
delta = block(s, 'def rough_delta(root, findings):\n', '    return added\n')
mine = rename(binding)
assert f'only over the effective v{PRED} rough-edge markers REQ-034.' in mine, mine
assert f'predecessor=rough_binding, predecessor_label="v{PRED} rough-edge markers", version="v{VERSION}"' in mine, mine
assert 'label="changelog timeline"' in mine
mine_delta = rename(delta)
assert 'the changelog timeline adds to REQ-034 over the rough-edge markers, counted' in mine_delta, mine_delta
assert 'read_text(root, ROUGH_SPEC)' in mine_delta and 'read_text(root, CHLOG_SPEC)' in mine_delta, mine_delta
s = after(s, delta, '\n\n' + mine + '\n\n' + mine_delta)

# 3. The R1/R2 accounting and its retirement note.
acct = block(s, '    rough_retired_by = rough_disposition(root, rough_rows(root))\n', '    r2 += rough_subjects\n')
s = after(s, acct, rename(acct))
s = after(s, f'        retirement += f"; v{PRED} inactive by {{rough_retired_by}}"\n',
          f'    if chlog_retired_by:\n        retirement += f"; v{VERSION} inactive by {{chlog_retired_by}}"\n')

# 4. The census composition: this version composes only over an effective v2.44.
comp = block(s, '        rough_amendment, rough_records, rough_subjects = rough_binding(root)\n        findings += rough_records + rough_subjects\n',
             '                pb += extra_b\n')
mine = rename(comp)
assert 'if rough_amendment is None:' in mine and f'requires effective rough-edge markers v{PRED}' in mine, mine
s = after(s, comp, mine)

# 5. The selected census projection, nested one level deeper, inside the rough-edge markers' own branch.
sel = block(s, '                                rough_amendment, _records, _subjects = rough_binding(root)\n                                if rough_amendment is not None:\n                                    by_id,',
            '                                    selected_population = by_id\n')
s = after(s, sel, ''.join('    ' + line if line.strip() else line for line in rename(sel).splitlines(keepends=True)))

# 6. The scenario arithmetic.
s = after(s, '    if rough_binding(root)[0] is not None:\n        n_scen += rough_delta(root, findings)\n',
          '    if chlog_binding(root)[0] is not None:\n        n_scen += chlog_delta(root, findings)\n')

# 7. Tracked files and the dependency unions.
s = after(s, '    if rough_amendment is not None:\n        files += tracked(root, ROUGH_HOME)\n',
          '    chlog_amendment, _records, _subjects = chlog_binding(root)\n'
          '    if chlog_amendment is not None:\n        files += tracked(root, CHLOG_HOME)\n')
old_union = '                        (rough_amendment, ROUGH_UNION)):'
assert s.count(old_union) == 1
s = s.replace(old_union, '                        (rough_amendment, ROUGH_UNION),\n                        (chlog_amendment, CHLOG_UNION)):', 1)

# 8. The status and index routes.
routes = block(s, '    rough_amendment, _records, _subjects = rough_binding(root)\n    rough_fields = ',
               f'`{{OPENSPEC_README}}` calls rough-edge markers v{PRED} adopted while it is not in force")\n')
mine = rename(routes)
assert mine.count(f'changelog timeline v{VERSION}') == 4, mine
s = after(s, routes, mine)

# 9. The status census: this version's sentence states the current total, then v2.44's states its own.
cen = block(s, '        if rough_binding(root)[0] is not None:\n            # The rough-edge markers\' own sentence',
            'declares a rough-edge markers census while it is not in force")\n')
mine = rename(cen)
assert 'declares a changelog timeline census' in mine, mine
s = before(s, cen, mine)

# 10. Inputs.
s = after(s, '    paths |= {ROUGH_UNION, *ROUGH_SUBJECTS}\n', '    paths |= {CHLOG_UNION, *CHLOG_SUBJECTS}\n')

# 11. The absent-amendment control subtracts this row's records and subjects, as it does the rough-edge markers'.
s = after(s, '    rough_subjects = ROUGH_BOUND_PARTS if rough_rows_now and not rough_retired else 0\n',
          '    chlog_rows_now = chlog_rows(tree)\n'
          '    chlog_retired = chlog_disposition(tree, chlog_rows_now)\n'
          '    chlog_records = 2 if chlog_retired else int(bool(chlog_rows_now))\n'
          '    chlog_subjects = CHLOG_BOUND_PARTS if chlog_rows_now and not chlog_retired else 0\n')
s = after(s, ' - migbound_records - rough_records', ' - chlog_records')
s = after(s, ' - migbound_subjects - rough_subjects', ' - chlog_subjects')

# 12. The earlier-history projection: this version stands on v2.44, so its routes leave with it.
s = after(s, 'ROUGH_STATUS_PREFIX, ROUGH_COUNT_SCOPE', ', CHLOG_STATUS_PREFIX, CHLOG_COUNT_SCOPE')
old_comment = (f'    # migration bounds on v2.42 and the v{PRED} rough-edge markers on v2.43, so their routes leave with it.')
assert s.count(old_comment) == 1
s = s.replace(old_comment, f'    # migration bounds on v2.42, the v{PRED} rough-edge markers on v2.43 and the v{VERSION} changelog timeline on\n'
                           f'    # v{PRED}, so their routes leave with it.', 1)
s = after(s, 'MIGBOUND_INDEX_PREFIX, ROUGH_INDEX_PREFIX', ', CHLOG_INDEX_PREFIX')

# 13. The selftest case, mirroring the rough-edge markers'.
case = block(s, 'def rough_cases(tmp, base, witnesses, failures):\n',
             '    record("vetoed", AGENT_ADOPTIONS, row, row + veto, "restore exact previous 034", found, held, baseline=True)\n')
mine = rename(case)
dup = 'if not is_chlog_row(line) and not is_chlog_row(line))'
assert mine.count(dup) == 1, mine[:1500]
mine = mine.replace(dup, 'if not is_chlog_row(line))')
old_floor = ('    current_bound = "the recognizer reads and lists at most 1000 files"\n'
             '    changed = "the recognizer reads and lists at most 1001 files"\n')
assert mine.count(old_floor) == 1
# Mutate this version's own clause, not the predecessor's text it carries.
mine = mine.replace(old_floor, '    current_bound = "the recognizer reads and lists at most 200 files"\n'
                               '    changed = "the recognizer reads and lists at most 201 files"\n')
for needle in (f'"R1 requires effective v{PRED}"', f'"prior v{PRED} rough-edge markers"', 'at most 200 files', 'changelog-timeline-{name}',
               'Path(tmp) / "dossier-changelog-timeline"', f'effective v{PRED} predecessor is refused'):
    assert needle in mine, needle
s = after(s, case, '\n\n' + mine)
s = after(s, '        lambda w, f: rough_cases(tmp, base, w, f),\n', '        lambda w, f: chlog_cases(tmp, base, w, f),\n')
recon.write_text(s, encoding='utf-8')

# 14. The scenario counter: compose this version over v2.44, read its inputs, and check its own status count.
c = count.read_text(encoding='utf-8')
fn = block(c, 'def rough_amendment(root: Path) -> str | None:\n', '    return text\n')
c = after(c, fn, '\n\n' + fn.replace('rough_amendment', 'chlog_amendment').replace('rough_binding', 'chlog_binding')
          .replace('rough-edge markers', 'changelog timeline'))
c = after(c, '                        (adoption.ROUGH_SPEC, rough_amendment(root))', ',\n'
          '                        (adoption.CHLOG_SPEC, chlog_amendment(root))')
c = after(c, '    rough_amendment(root)\n', '    chlog_amendment(root)\n')
c = after(c, '*adoption.ROUGH_SUBJECTS,', ' *adoption.CHLOG_SUBJECTS,')
# Every not-in-force guard that refuses a rough-edge markers count also refuses this version's.
n = c.count('adoption.ROUGH_COUNT_SCOPE))')
assert n == 6, n
c = c.replace('adoption.ROUGH_COUNT_SCOPE))', 'adoption.ROUGH_COUNT_SCOPE, adoption.CHLOG_COUNT_SCOPE))')
old = '            if any(line.startswith(adoption.ROUGH_COUNT_SCOPE) for line in lines):\n'
assert c.count(old) == 1
c = c.replace(old, '            if any(line.startswith((adoption.ROUGH_COUNT_SCOPE, adoption.CHLOG_COUNT_SCOPE)) for line in lines):\n', 1)
old_ret = ('            raise ScenarioCountError(f"{path} rough-edge markers count differs from its two source members")\n'
           '        return int(rough[1]), int(rough[2])\n')
assert c.count(old_ret) == 1
new_ret = ('            raise ScenarioCountError(f"{path} rough-edge markers count differs from its two source members")\n'
           '        rough_figure = int(rough[1]), int(rough[2])\n'
           '        if chlog_amendment(root) is None:\n'
           '            if any(line.startswith(adoption.CHLOG_COUNT_SCOPE) for line in lines):\n'
           '                raise ScenarioCountError(f"{path} declares a changelog timeline count while it is not in force")\n'
           '            return rough_figure\n'
           '        chlogs = [line for line in lines if line.startswith(adoption.CHLOG_COUNT_SCOPE)]\n'
           '        chlog = CHOICE_COUNT.fullmatch(chlogs[0].removeprefix(adoption.CHLOG_COUNT_PREFIX)) if len(chlogs) == 1 else None\n'
           '        if chlog is None:\n'
           '            raise ScenarioCountError(f"{path} needs one complete changelog timeline count")\n'
           '        added = adoption.chlog_delta(root, findings)\n'
           '        if findings or (int(chlog[1]), int(chlog[2])) != (rough_figure[0], rough_figure[1] + added):\n'
           '            raise ScenarioCountError(f"{path} changelog timeline count differs from its two source members")\n'
           '        return int(chlog[1]), int(chlog[2])\n')
c = c.replace(old_ret, new_ret, 1)
for needle in ('    chlog_amendment(root)\n', '(adoption.CHLOG_SPEC, chlog_amendment(root))', '*adoption.CHLOG_SUBJECTS',
               '(adoption.ROUGH_COUNT_SCOPE, adoption.CHLOG_COUNT_SCOPE)) for line in lines', 'return int(chlog[1]), int(chlog[2])'):
    assert needle in c, needle
count.write_text(c, encoding='utf-8')
print('wired')
