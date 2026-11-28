#!/usr/bin/env python3
"""syzygy-5dhm.47: wire REQ-polaris-generation-034 VERSION (changelog timeline) into the reconciliation scripts after PRED.

Usage: changelog_timeline_wire_reconciliation.py <worktree> <subject sha256>
Edits scripts/check_spec_reconciliation.py and scripts/count_polaris_effective_scenarios.py in place: each place the v2.48 docs and code
(syzygy-5dhm.119) are wired gains the same wiring for this version with the docs and code as its predecessor, every filter that leaves out
the docs and code's row also leaves out this one (this version stands on v2.48, so it leaves with it), and a selftest case mirrors the docs
and code's. It clones the docs and code's wiring in two phases: their own predecessor (the v2.44 rough-edge markers) is marked first, then
the docs and code are renamed to this version, then the marks are restored as the rough-edge markers, so no rename collides. Each edit
asserts its anchor occurs once, so a run over a changed predecessor stops rather than guessing. Run once, over main's two scripts.
(The first wiring of this version, over the v2.44 rough-edge markers, is this file's previous revision in git history.)
"""
import pathlib
import re
import sys

VERSION = '2.47'
PRED = '2.48'
root, subject = pathlib.Path(sys.argv[1]), sys.argv[2]
assert re.fullmatch(r'[0-9a-f]{64}', subject)
recon = root / 'scripts/check_spec_reconciliation.py'
count = root / 'scripts/count_polaris_effective_scenarios.py'
s = recon.read_text(encoding='utf-8')
assert 'CHLOG_' not in s, 'already wired'
assert f'DOCCODE_TAG = "polaris-dossier-docs-and-code-v{PRED}"' in s, 'predecessor is not the v2.48 docs and code'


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


MARKS = (('rough-edge markers', '@n@'), ('Rough-edge markers', '@N@'), ('ROUGH', '@T@'), ('rough', '@t@'), ('v2.44', '@v@'),
         ('syzygy-5dhm.46', '@b@'))


def rename(text: str) -> str:
    """The docs and code's wiring as the changelog timeline's (phase 1 marks their predecessor, phase 2 renames, the marks restore)."""
    for old, mark in MARKS:
        text = text.replace(old, mark)
    for old, new in (('dossier-docs-and-code', 'dossier-changelog-timeline'), ('docs-and-code-', 'changelog-timeline-'),
                     ('docs and code', 'changelog timeline'), ('Docs and code', 'Changelog timeline'),
                     (f'v{PRED}', f'v{VERSION}'), (f'amendment {PRED}]', f'amendment {VERSION}]'), ('syzygy-5dhm.119', 'syzygy-5dhm.47'),
                     ('doccode', 'chlog'), ('DOCCODE', 'CHLOG')):
        text = text.replace(old, new)
    # The docs and code are plural; the changelog timeline is one thing.
    for old, new in (("changelog timeline' own", "changelog timeline's own"), ("changelog timeline' row", "changelog timeline's row"),
                     ('changelog timeline require ', 'changelog timeline requires '), ('changelog timeline add to', 'changelog timeline adds to')):
        text = text.replace(old, new)
    for old, mark in MARKS:
        text = text.replace(mark, old)
    assert not any(mark in text for _old, mark in MARKS), 'a mark survived'
    return text


# 0. Every filter that leaves out the docs and code's row leaves out this one too (before any mirrored code exists); the docs and
# code's own pending case alone filters its row by itself, and its clone below filters this one's.
own = '                      if not is_doccode_row(line))\n'
assert s.count(own) == 1
s = s.replace(own, '@own@')
n = s.count('not is_doccode_row(line)')
s = s.replace('not is_doccode_row(line)', 'not is_doccode_row(line) and not is_chlog_row(line)')
m = s.count('not is_doccode_row(line.rstrip("\\n"))')
s = s.replace('not is_doccode_row(line.rstrip("\\n"))', 'not is_doccode_row(line.rstrip("\\n")) and not is_chlog_row(line.rstrip("\\n"))')
s = s.replace('@own@', own)
assert n == 18 and m == 1, (n, m)

# 1. Constants.
consts = block(s, f'# The v{PRED} docs and code (syzygy-5dhm.119)', 'DOCCODE_BOUND_PARTS = len(DOCCODE_SUBJECTS)\n')
mine = rename(consts)
mine = re.sub(r'CHLOG_SPEC: "[0-9a-f]{64}"', f'CHLOG_SPEC: "{subject}"', mine)
for needle in (f'"polaris-dossier-changelog-timeline-v{VERSION}"', f'[Changelog timeline amendment {VERSION}]', subject, '"dossier-changelog-timeline"',
               '"With the changelog timeline"'):
    assert needle in mine, (needle, mine)
s = after(s, consts, '\n' + mine.replace(f'after\n# the v2.44 rough-edge markers', f'after\n# the v{PRED} docs and code'))

# 2. Row, rows, disposition, binding and delta.
funcs = block(s, 'def is_doccode_row(line):\n', '    return None\n')
mine_funcs = rename(funcs)
assert mine_funcs.count('def is_chlog_row(line):') == 1, mine_funcs
s = after(s, funcs, '\n\n' + mine_funcs)
binding = block(s, 'def doccode_binding(root):\n', '    )\n')
delta = block(s, 'def doccode_delta(root, findings):\n', '    return added\n')
mine = rename(binding).replace('rough_binding', 'doccode_binding').replace('v2.44 rough-edge markers', f'v{PRED} docs and code')
assert f'predecessor=doccode_binding, predecessor_label="v{PRED} docs and code", version="v{VERSION}"' in mine, mine
assert 'label="changelog timeline"' in mine
mine_delta = rename(delta).replace('read_text(root, ROUGH_SPEC)', 'read_text(root, DOCCODE_SPEC)').replace('over the rough-edge markers',
                                                                                                         'over the docs and code')
assert 'read_text(root, DOCCODE_SPEC)' in mine_delta and 'read_text(root, CHLOG_SPEC)' in mine_delta, mine_delta
s = after(s, delta, '\n\n' + mine + '\n\n' + mine_delta)

# 3. The R1/R2 accounting and its retirement note.
acct = block(s, '    doccode_retired_by = doccode_disposition(root, doccode_rows(root))\n', '    r2 += doccode_subjects\n')
s = after(s, acct, rename(acct))
s = after(s, f'        retirement += f"; v{PRED} inactive by {{doccode_retired_by}}"\n',
          f'    if chlog_retired_by:\n        retirement += f"; v{VERSION} inactive by {{chlog_retired_by}}"\n')

# 4. The census composition: this version composes only over an effective v2.48.
comp = block(s, '        doccode_amendment, doccode_records, doccode_subjects = doccode_binding(root)\n        findings += doccode_records + doccode_subjects\n',
             '                pb += extra_b\n')
mine = rename(comp).replace('if rough_amendment is None:', 'if doccode_amendment is None:').replace(
    'requires effective rough-edge markers v2.44', f'requires effective docs and code v{PRED}')
assert 'if doccode_amendment is None:' in mine and f'requires effective docs and code v{PRED}' in mine, mine
s = after(s, comp, mine)

# 5. The selected census projection, nested one level deeper, inside the docs and code's own branch.
sel = block(s, '                                    doccode_amendment, _records, _subjects = doccode_binding(root)\n'
               '                                    if doccode_amendment is not None:\n                                        by_id,',
            '                                        selected_population = by_id\n')
s = after(s, sel, ''.join('    ' + line if line.strip() else line for line in rename(sel).splitlines(keepends=True)))

# 6. The scenario arithmetic.
s = after(s, '    if doccode_binding(root)[0] is not None:\n        n_scen += doccode_delta(root, findings)\n',
          '    if chlog_binding(root)[0] is not None:\n        n_scen += chlog_delta(root, findings)\n')

# 7. Tracked files and the dependency unions.
s = after(s, '    if doccode_amendment is not None:\n        files += tracked(root, DOCCODE_HOME)\n',
          '    chlog_amendment, _records, _subjects = chlog_binding(root)\n'
          '    if chlog_amendment is not None:\n        files += tracked(root, CHLOG_HOME)\n')
s = after(s, '                        (doccode_amendment, DOCCODE_UNION),\n', '                        (chlog_amendment, CHLOG_UNION),\n')

# 8. The status and index routes.
routes = block(s, '    doccode_amendment, _records, _subjects = doccode_binding(root)\n    doccode_fields = ',
               f'`{{OPENSPEC_README}}` calls docs and code v{PRED} adopted while it is not in force")\n')
mine = rename(routes)
assert mine.count(f'changelog timeline v{VERSION}') == 4, mine
s = after(s, routes, mine)

# 9. The status census: this version's sentence states the current total, then v2.48's states its own.
cen = block(s, '        if doccode_binding(root)[0] is not None:\n            # The docs and code\' own sentence',
            'declares a docs and code census while it is not in force")\n')
mine = rename(cen)
assert 'declares a changelog timeline census' in mine and "changelog timeline's own sentence" in mine, mine
s = before(s, cen, mine)

# 10. Inputs.
s = after(s, '    paths |= {DOCCODE_UNION, *DOCCODE_SUBJECTS}\n', '    paths |= {CHLOG_UNION, *CHLOG_SUBJECTS}\n')

# 11. The absent-amendment control subtracts this row's records and subjects, as it does the docs and code's.
s = after(s, '    doccode_subjects = DOCCODE_BOUND_PARTS if doccode_rows_now and not doccode_retired else 0\n',
          '    chlog_rows_now = chlog_rows(tree)\n'
          '    chlog_retired = chlog_disposition(tree, chlog_rows_now)\n'
          '    chlog_records = 2 if chlog_retired else int(bool(chlog_rows_now))\n'
          '    chlog_subjects = CHLOG_BOUND_PARTS if chlog_rows_now and not chlog_retired else 0\n')
s = after(s, ' - rough_records - doccode_records', ' - chlog_records')
s = after(s, ' - rough_subjects - doccode_subjects', ' - chlog_subjects')

# 12. The earlier-history projection: this version stands on v2.48, so its routes leave with it.
s = after(s, 'DOCCODE_STATUS_PREFIX, DOCCODE_COUNT_SCOPE', ', CHLOG_STATUS_PREFIX, CHLOG_COUNT_SCOPE')
old_comment = f'    # migration bounds on v2.42, the v2.44 rough-edge markers on v2.43 and the v{PRED} docs and code on v2.44,\n'
assert s.count(old_comment) == 1
s = s.replace(old_comment, f'    # migration bounds on v2.42, the v2.44 rough-edge markers on v2.43, the v{PRED} docs and code on v2.44 and the\n'
                           f'    # v{VERSION} changelog timeline on v{PRED},\n', 1)
s = after(s, 'ROUGH_INDEX_PREFIX, DOCCODE_INDEX_PREFIX', ', CHLOG_INDEX_PREFIX')

# 13. The selftest case, mirroring the docs and code's.
case = block(s, 'def doccode_cases(tmp, base, witnesses, failures):\n',
             '    record("vetoed", AGENT_ADOPTIONS, row, row + veto, "restore exact previous 034", found, held, baseline=True)\n')
mine = rename(case)
old_floor = ('    current_bound = "past the read limit of 1000 documents or 1000 code files"\n'
             '    changed = "past the read limit of 1001 documents or 1000 code files"\n')
assert mine.count(old_floor) == 1
# Mutate this version's own clause, not the predecessor's text it carries.
mine = mine.replace(old_floor, '    current_bound = "the recognizer reads and lists at most 200 files"\n'
                               '    changed = "the recognizer reads and lists at most 201 files"\n')
mine = (mine.replace('"R1 requires effective v2.44"', f'"R1 requires effective v{PRED}"')
        .replace('"prior v2.44 rough-edge markers"', f'"prior v{PRED} docs and code"')
        .replace('without an effective v2.44 predecessor', f'without an effective v{PRED} predecessor')
        .replace('v2.44 rough-edge markers this version stands on', f'v{PRED} docs and code this version stands on'))
for needle in (f'"R1 requires effective v{PRED}"', f'"prior v{PRED} docs and code"', 'at most 200 files', 'changelog-timeline-{name}',
               'Path(tmp) / "dossier-changelog-timeline"', '                      if not is_chlog_row(line))\n'):
    assert needle in mine, needle
s = after(s, case, '\n\n' + mine)
s = after(s, '        lambda w, f: doccode_cases(tmp, base, w, f),\n', '        lambda w, f: chlog_cases(tmp, base, w, f),\n')
recon.write_text(s, encoding='utf-8')

# 14. The scenario counter: compose this version over v2.48, read its inputs, and check its own status count.
c = count.read_text(encoding='utf-8')
fn = block(c, 'def doccode_amendment(root: Path) -> str | None:\n', '    return text\n')
c = after(c, fn, '\n\n' + fn.replace('doccode_amendment', 'chlog_amendment').replace('doccode_binding', 'chlog_binding')
          .replace('docs and code', 'changelog timeline'))
c = after(c, '                        (adoption.DOCCODE_SPEC, doccode_amendment(root)),\n',
          '                        (adoption.CHLOG_SPEC, chlog_amendment(root)),\n')
c = after(c, '    doccode_amendment(root)\n', '    chlog_amendment(root)\n')
c = after(c, '*adoption.DOCCODE_SUBJECTS', ', *adoption.CHLOG_SUBJECTS')
# Every not-in-force guard that refuses a docs and code count also refuses this version's.
n = c.count('adoption.DOCCODE_COUNT_SCOPE))')
assert n == 7, n
c = c.replace('adoption.DOCCODE_COUNT_SCOPE))', 'adoption.DOCCODE_COUNT_SCOPE, adoption.CHLOG_COUNT_SCOPE))')
old = '            if any(line.startswith(adoption.DOCCODE_COUNT_SCOPE) for line in lines):\n'
assert c.count(old) == 1
c = c.replace(old, '            if any(line.startswith((adoption.DOCCODE_COUNT_SCOPE, adoption.CHLOG_COUNT_SCOPE)) for line in lines):\n', 1)
old_ret = ('            raise ScenarioCountError(f"{path} docs and code count differs from its two source members")\n'
           '        return int(doccode[1]), int(doccode[2])\n')
assert c.count(old_ret) == 1
new_ret = ('            raise ScenarioCountError(f"{path} docs and code count differs from its two source members")\n'
           '        doccode_figure = int(doccode[1]), int(doccode[2])\n'
           '        if chlog_amendment(root) is None:\n'
           '            if any(line.startswith(adoption.CHLOG_COUNT_SCOPE) for line in lines):\n'
           '                raise ScenarioCountError(f"{path} declares a changelog timeline count while it is not in force")\n'
           '            return doccode_figure\n'
           '        chlogs = [line for line in lines if line.startswith(adoption.CHLOG_COUNT_SCOPE)]\n'
           '        chlog = CHOICE_COUNT.fullmatch(chlogs[0].removeprefix(adoption.CHLOG_COUNT_PREFIX)) if len(chlogs) == 1 else None\n'
           '        if chlog is None:\n'
           '            raise ScenarioCountError(f"{path} needs one complete changelog timeline count")\n'
           '        added = adoption.chlog_delta(root, findings)\n'
           '        if findings or (int(chlog[1]), int(chlog[2])) != (doccode_figure[0], doccode_figure[1] + added):\n'
           '            raise ScenarioCountError(f"{path} changelog timeline count differs from its two source members")\n'
           '        return int(chlog[1]), int(chlog[2])\n')
c = c.replace(old_ret, new_ret, 1)
for needle in ('    chlog_amendment(root)\n', '(adoption.CHLOG_SPEC, chlog_amendment(root))', '*adoption.CHLOG_SUBJECTS',
               '(adoption.DOCCODE_COUNT_SCOPE, adoption.CHLOG_COUNT_SCOPE)) for line in lines', 'return int(chlog[1]), int(chlog[2])'):
    assert needle in c, needle
count.write_text(c, encoding='utf-8')
print('wired')
