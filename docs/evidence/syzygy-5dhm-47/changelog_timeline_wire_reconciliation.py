#!/usr/bin/env python3
"""syzygy-5dhm.47: wire REQ-polaris-generation-034 VERSION (changelog timeline) into the reconciliation scripts after PRED.

Usage: changelog_timeline_wire_reconciliation.py <worktree> <subject sha256>
Edits scripts/check_spec_reconciliation.py and scripts/count_polaris_effective_scenarios.py in place: each place the predecessor version
(SRC below: the v2.58 walk coverage, syzygy-3efd.34) is wired gains the same wiring for this version with SRC as its predecessor,
every filter that leaves out SRC's row also leaves out this one (this version stands on SRC, so it leaves with it), and a selftest case
mirrors SRC's. It clones SRC's wiring in two phases: SRC's own predecessor (PREV below, the v2.57 identity screening) is marked first, then SRC is
renamed to this version, then the marks are restored, so no rename collides. Each edit asserts its anchor occurs once, so a run over a
changed predecessor stops rather than guessing. Run once, over main's two scripts. Earlier revisions of this file (in git history) wired the
same version, then numbered 2.47, over the v2.44 rough-edge markers, the v2.48 docs and code, the v2.49 imports corroboration and the v2.50
view levels before those landed in turn; it was renumbered 2.61 so that it follows main's v2.54, and rebuilt over the v2.55 view levels errata, the v2.56 code excerpts errata, the v2.57 identity screening and the v2.58 walk coverage.
"""
import pathlib
import re
import sys

VERSION = '2.61'
# The predecessor this version is cloned from and composed over, and that predecessor's own predecessor.
SRC = {'low': 'wcov', 'up': 'WCOV', 'name': 'walk coverage', 'cap': 'Walk coverage', 'change': 'dossier-walk-coverage',
       'case': 'walk-coverage-', 'version': '2.58', 'bead': 'syzygy-3efd.34'}
PREV = {'low': 'idscr', 'up': 'IDSCR', 'name': 'identity screening', 'cap': 'Identity screening', 'version': '2.57', 'bead': 'syzygy-3efd.95'}
# How deep SRC's selected census projection sits (it nests inside its predecessor's).
SEL = ' ' * 72
# SRC's own selftest mutates one clause of its spec; this version's case mutates one of its own.
SRC_BOUND = ('    current_bound = "exit status or readiness, names no threshold"\n'
             '    changed = "exit status or readiness, names a threshold"\n')
MY_BOUND = ('    current_bound = "the recognizer reads and lists at most 200 files"\n'
            '    changed = "the recognizer reads and lists at most 201 files"\n')

lo, up, nm, pv = SRC['low'], SRC['up'], SRC['name'], SRC['version']
root, subject = pathlib.Path(sys.argv[1]), sys.argv[2]
assert re.fullmatch(r'[0-9a-f]{64}', subject)
recon = root / 'scripts/check_spec_reconciliation.py'
count = root / 'scripts/count_polaris_effective_scenarios.py'
s = recon.read_text(encoding='utf-8')
assert 'CHLOG_' not in s, 'already wired'
assert f'{up}_TAG = "polaris-{SRC["change"]}-v{pv}"' in s, 'predecessor is not the expected version'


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


MARKS = ((PREV['name'], '@n@'), (PREV['cap'], '@N@'), (PREV['up'], '@T@'), (PREV['low'], '@t@'), (f'v{PREV["version"]}', '@v@'),
         (PREV['bead'], '@b@'))


def rename(text: str) -> str:
    """SRC's wiring as the changelog timeline's (phase 1 marks PREV, phase 2 renames SRC, the marks restore)."""
    for old, mark in MARKS:
        text = text.replace(old, mark)
    for old, new in ((SRC['change'], 'dossier-changelog-timeline'), (SRC['case'], 'changelog-timeline-'),
                     (SRC['name'], 'changelog timeline'), (SRC['cap'], 'Changelog timeline'),
                     (f'v{pv}', f'v{VERSION}'), (f'amendment {pv}]', f'amendment {VERSION}]'), (SRC['bead'], 'syzygy-5dhm.47'),
                     (lo, 'chlog'), (up, 'CHLOG')):
        text = text.replace(old, new)
    for old, new in (("changelog timeline' own", "changelog timeline's own"), ('changelog timeline require ', 'changelog timeline requires '),
                     ('changelog timeline add to', 'changelog timeline adds to'),
                     ('With the excerpts errata', 'With the changelog timeline'), ('an changelog timeline', 'a changelog timeline')):
        text = text.replace(old, new)
    for old, mark in MARKS:
        text = text.replace(mark, old)
    assert not any(mark in text for _old, mark in MARKS), 'a mark survived'
    return text


def as_pred(text: str) -> str:
    """In a renamed clone, the predecessor references (PREV's, carried from SRC) become SRC's."""
    for old, new in ((f'{PREV["low"]}_binding', f'{lo}_binding'), (f'{PREV["up"]}_SPEC', f'{up}_SPEC'), (f'{PREV["low"]}_amendment is None', f'{lo}_amendment is None'),
                     (f'v{PREV["version"]} {PREV["name"]}', f'v{pv} {nm}'), (f'{PREV["name"]} v{PREV["version"]}', f'{nm} v{pv}'),
                     (f'over the {PREV["name"]}', f'over the {nm}'), (f'effective v{PREV["version"]}', f'effective v{pv}'),
                     (f'prior v{PREV["version"]}', f'prior v{pv}')):
        text = text.replace(old, new)
    return text


# 0. Every filter that leaves out SRC's row leaves out this one too; SRC's own pending case alone filters its row by itself, and its
# clone below filters this one's.
own = f'                      if not is_{lo}_row(line) and not is_{lo}_row(line))\n'
if s.count(own) == 0:  # a predecessor whose own selftest filter names its row once
    own = f'                      if not is_{lo}_row(line))\n'
assert s.count(own) == 1
s = s.replace(own, '@own@')
n = s.count(f'not is_{lo}_row(line)')
s = s.replace(f'not is_{lo}_row(line)', f'not is_{lo}_row(line) and not is_chlog_row(line)')
m = s.count(f'not is_{lo}_row(line.rstrip("\\n"))')
s = s.replace(f'not is_{lo}_row(line.rstrip("\\n"))', f'not is_{lo}_row(line.rstrip("\\n")) and not is_chlog_row(line.rstrip("\\n"))')
s = s.replace('@own@', own)
assert n == 27 and m == 1, (n, m)

# 1. Constants.
consts = block(s, f'# The v{pv} {nm} ({SRC["bead"]})', f'{up}_BOUND_PARTS = len({up}_SUBJECTS)\n')
mine = rename(consts).replace(f'after\n# the v{PREV["version"]} {PREV["name"]}', f'after\n# the v{pv} {nm}')
mine = re.sub(r'CHLOG_SPEC: "[0-9a-f]{64}"', f'CHLOG_SPEC: "{subject}"', mine)
for needle in (f'"polaris-dossier-changelog-timeline-v{VERSION}"', f'[Changelog timeline amendment {VERSION}]', subject, '"dossier-changelog-timeline"',
               '"With the changelog timeline"', f'the v{pv} {nm}'):
    assert needle in mine, (needle, mine)
s = after(s, consts, '\n' + mine)

# 2. Row, rows, disposition, binding and delta.
funcs = block(s, f'def is_{lo}_row(line):\n', '    return None\n')
mine_funcs = rename(funcs)
assert mine_funcs.count('def is_chlog_row(line):') == 1, mine_funcs
s = after(s, funcs, '\n\n' + mine_funcs)
binding = block(s, f'def {lo}_binding(root):\n', '    )\n')
delta = block(s, f'def {lo}_delta(root, findings):\n', '    return added\n')
mine = as_pred(rename(binding))
assert f'predecessor={lo}_binding, predecessor_label="v{pv} {nm}", version="v{VERSION}"' in mine, mine
assert 'label="changelog timeline"' in mine
mine_delta = as_pred(rename(delta))
assert f'read_text(root, {up}_SPEC)' in mine_delta and 'read_text(root, CHLOG_SPEC)' in mine_delta, mine_delta
s = after(s, delta, '\n\n' + mine + '\n\n' + mine_delta)

# 3. The R1/R2 accounting and its retirement note.
acct = block(s, f'    {lo}_retired_by = {lo}_disposition(root, {lo}_rows(root))\n', f'    r2 += {lo}_subjects\n')
s = after(s, acct, rename(acct))
s = after(s, f'        retirement += f"; v{pv} inactive by {{{lo}_retired_by}}"\n',
          f'    if chlog_retired_by:\n        retirement += f"; v{VERSION} inactive by {{chlog_retired_by}}"\n')

# 4. The census composition: this version composes only over an effective SRC.
comp = block(s, f'        {lo}_amendment, {lo}_records, {lo}_subjects = {lo}_binding(root)\n        findings += {lo}_records + {lo}_subjects\n',
             '                pb += extra_b\n')
mine = as_pred(rename(comp))
assert f'if {lo}_amendment is None:' in mine and f'requires effective {nm} v{pv}' in mine, mine
s = after(s, comp, mine)

# 5. The selected census projection, nested one level deeper, inside SRC's own branch.
sel = block(s, f'{SEL}{lo}_amendment, _records, _subjects = {lo}_binding(root)\n'
               f'{SEL}if {lo}_amendment is not None:\n{SEL}    by_id,',
            f'{SEL}    selected_population = by_id\n')
s = after(s, sel, ''.join('    ' + line if line.strip() else line for line in rename(sel).splitlines(keepends=True)))

# 6. The scenario arithmetic.
s = after(s, f'    if {lo}_binding(root)[0] is not None:\n        n_scen += {lo}_delta(root, findings)\n',
          '    if chlog_binding(root)[0] is not None:\n        n_scen += chlog_delta(root, findings)\n')

# 7. Tracked files and the dependency unions.
s = after(s, f'    if {lo}_amendment is not None:\n        files += tracked(root, {up}_HOME)\n',
          '    chlog_amendment, _records, _subjects = chlog_binding(root)\n'
          '    if chlog_amendment is not None:\n        files += tracked(root, CHLOG_HOME)\n')
s = after(s, f'                        ({lo}_amendment, {up}_UNION),\n', '                        (chlog_amendment, CHLOG_UNION),\n')

# 8. The status and index routes.
routes = block(s, f'    {lo}_amendment, _records, _subjects = {lo}_binding(root)\n    {lo}_fields = ',
               f'`{{OPENSPEC_README}}` calls {nm} v{pv} adopted while it is not in force")\n')
mine = rename(routes)
assert mine.count(f'changelog timeline v{VERSION}') == 4, mine
s = after(s, routes, mine)

# 9. The status census: this version's sentence states the current total, then SRC's states its own.
cen = block(s, f'        if {lo}_binding(root)[0] is not None:\n            # The {nm}',
            f'declares {"an" if nm[0] in "aeiou" else "a"} {nm} census while it is not in force")\n')
mine = rename(cen)
assert 'declares a changelog timeline census' in mine and "changelog timeline's own sentence" in mine, mine
s = before(s, cen, mine)

# 10. Inputs.
s = after(s, f'    paths |= {{{up}_UNION, *{up}_SUBJECTS}}\n', '    paths |= {CHLOG_UNION, *CHLOG_SUBJECTS}\n')

# 11. The absent-amendment control subtracts this row's records and subjects, as it does SRC's.
s = after(s, f'    {lo}_subjects = {up}_BOUND_PARTS if {lo}_rows_now and not {lo}_retired else 0\n',
          '    chlog_rows_now = chlog_rows(tree)\n'
          '    chlog_retired = chlog_disposition(tree, chlog_rows_now)\n'
          '    chlog_records = 2 if chlog_retired else int(bool(chlog_rows_now))\n'
          '    chlog_subjects = CHLOG_BOUND_PARTS if chlog_rows_now and not chlog_retired else 0\n')
s = after(s, f' - {PREV["low"]}_records - {lo}_records', ' - chlog_records')
s = after(s, f' - {PREV["low"]}_subjects - {lo}_subjects', ' - chlog_subjects')

# 12. The earlier-history projection: this version stands on SRC, so its routes leave with it.
s = after(s, f'{up}_STATUS_PREFIX, {up}_COUNT_SCOPE', ', CHLOG_STATUS_PREFIX, CHLOG_COUNT_SCOPE')
s = after(s, f'{PREV["up"]}_INDEX_PREFIX, {up}_INDEX_PREFIX', ', CHLOG_INDEX_PREFIX')
old_comment = '    # so their routes leave with it. The v2.46 URL lean run stands on v2.1,\n'
assert s.count(old_comment) == 1
s = s.replace(old_comment, f'    # so their routes leave with it; the v{pv} {nm} and the v{VERSION} changelog timeline on it leave too.\n'
                           '    # The v2.46 URL lean run stands on v2.1,\n', 1)

# 13. The selftest case, mirroring SRC's.
case = block(s, f'def {lo}_cases(tmp, base, witnesses, failures):\n',
             '    record("vetoed", AGENT_ADOPTIONS, row, row + veto, "restore exact previous 034", found, held, baseline=True)\n')
mine = as_pred(rename(case)).replace('if not is_chlog_row(line) and not is_chlog_row(line))', 'if not is_chlog_row(line))')
assert mine.count(SRC_BOUND) == 1, 'SRC bound clause'
mine = mine.replace(SRC_BOUND, MY_BOUND)
mine = mine.replace(f'v{PREV["version"]} {PREV["name"]} this version stands on', f'v{pv} {nm} this version stands on')
for needle in (f'"R1 requires effective v{pv}"', f'"prior v{pv} {nm}"', 'at most 200 files', 'changelog-timeline-{name}',
               'Path(tmp) / "dossier-changelog-timeline"', '                      if not is_chlog_row(line))\n'):
    assert needle in mine, needle
s = after(s, case, '\n\n' + mine)
s = after(s, f'        lambda w, f: {lo}_cases(tmp, base, w, f),\n', '        lambda w, f: chlog_cases(tmp, base, w, f),\n')
recon.write_text(s, encoding='utf-8')

# 14. The scenario counter: compose this version over SRC, read its inputs, and check its own status count.
c = count.read_text(encoding='utf-8')
fn = block(c, f'def {lo}_amendment(root: Path) -> str | None:\n', '    return text\n')
c = after(c, fn, '\n\n' + fn.replace(f'{lo}_amendment', 'chlog_amendment').replace(f'{lo}_binding', 'chlog_binding').replace(nm, 'changelog timeline'))
c = after(c, f'                        (adoption.{up}_SPEC, {lo}_amendment(root))', ',\n                        (adoption.CHLOG_SPEC, chlog_amendment(root))')
c = after(c, f'    {lo}_amendment(root)\n', '    chlog_amendment(root)\n')
# The counter's input set may omit SRC's subjects (main's v2.58 lists IDSCR's last); this version follows the last one listed.
c = after(c, f'*adoption.{up}_SUBJECTS' if f'*adoption.{up}_SUBJECTS' in c else f'*adoption.{PREV["up"]}_SUBJECTS', ', *adoption.CHLOG_SUBJECTS')
k = c.count(f'adoption.{up}_COUNT_SCOPE))')
c = c.replace(f'adoption.{up}_COUNT_SCOPE))', f'adoption.{up}_COUNT_SCOPE, adoption.CHLOG_COUNT_SCOPE))')
print('counter guards widened:', k)
old = f'            if any(line.startswith(adoption.{up}_COUNT_SCOPE) for line in lines):\n'
assert c.count(old) == 1
c = c.replace(old, f'            if any(line.startswith((adoption.{up}_COUNT_SCOPE, adoption.CHLOG_COUNT_SCOPE)) for line in lines):\n', 1)
ret = re.search(rf'\n( +)return int\(({lo}\w*)\[1\]\), int\(\2\[2\]\)\n', c)
assert ret is not None and len(re.findall(rf'return int\({lo}\w*\[1\]\)', c)) == 1, 'SRC count return'
ind, var = ret.group(1), ret.group(2)
new_ret = (f'\n{ind}src_figure = int({var}[1]), int({var}[2])\n'
           f'{ind}if chlog_amendment(root) is None:\n'
           f'{ind}    if any(line.startswith(adoption.CHLOG_COUNT_SCOPE) for line in lines):\n'
           f'{ind}        raise ScenarioCountError(f"{{path}} declares a changelog timeline count while it is not in force")\n'
           f'{ind}    return src_figure\n'
           f'{ind}chlogs = [line for line in lines if line.startswith(adoption.CHLOG_COUNT_SCOPE)]\n'
           f'{ind}chlog = CHOICE_COUNT.fullmatch(chlogs[0].removeprefix(adoption.CHLOG_COUNT_PREFIX)) if len(chlogs) == 1 else None\n'
           f'{ind}if chlog is None:\n'
           f'{ind}    raise ScenarioCountError(f"{{path}} needs one complete changelog timeline count")\n'
           f'{ind}added = adoption.chlog_delta(root, findings)\n'
           f'{ind}if findings or (int(chlog[1]), int(chlog[2])) != (src_figure[0], src_figure[1] + added):\n'
           f'{ind}    raise ScenarioCountError(f"{{path}} changelog timeline count differs from its two source members")\n'
           f'{ind}return int(chlog[1]), int(chlog[2])\n')
c = c[:ret.start()] + new_ret + c[ret.end():]
for needle in ('    chlog_amendment(root)\n', '(adoption.CHLOG_SPEC, chlog_amendment(root))', '*adoption.CHLOG_SUBJECTS',
               f'(adoption.{up}_COUNT_SCOPE, adoption.CHLOG_COUNT_SCOPE)) for line in lines', 'return int(chlog[1]), int(chlog[2])'):
    assert needle in c, needle
count.write_text(c, encoding='utf-8')
print('wired')
