#!/usr/bin/env python3
"""Prove a rebuild of the deployment view 2.77 over a later predecessor (syzygy-3efd.42). Usage:
deployment_view_rebuild_proof.py <worktree> <earlier-commit> <earlier-predecessor-path> <out.json>.

1. The rebuilt text keeps every line of its predecessor's requirement body, in order, and only inserts lines (no line removed or
   changed), and the earlier build kept every line of the earlier predecessor the same way.
2. The inserted lines of the two builds are compared: every difference is listed, line by line, with the literal substitutions
   that account for it (old -> new). A difference no substitution accounts for is listed as `unaccounted`, never dropped.
"""
import difflib
import hashlib
import json
import pathlib
import subprocess
import sys

W = pathlib.Path(sys.argv[1])
EARLIER, EARLIER_PRED, OUT = sys.argv[2], sys.argv[3], pathlib.Path(sys.argv[4])
SPEC = 'openspec/changes/dossier-deployment-view/proposed/polaris-generation/spec.md'
PRED = 'openspec/changes/dossier-glossary-terms/proposed/polaris-generation/spec.md'
# The literal substitutions a rebuild over 2.76 makes in the inserted text (the build script's predecessor constants).
SUBSTITUTIONS = [('decision-record harvest version 2.75', 'glossary terms version 2.76'), ('schema v24', 'schema v25'),
                 ('schema-v24', 'schema-v25'), ('brief v32', 'brief v33')]
# Brief v33 carries brief v32's page-view paragraph unchanged, so this name of it is kept.
KEPT = 'the page-view paragraph brief v32 carries'
# The repairs of code review R42-CODE that this rebuild also carries (N1, N7): text inserted whole, no other change to its line.
REPAIRS = [
    ('R42-CODE N7', " Such a page that carries no `viewOmitted` passes check only where check's view is `drawn`; where the render's view is "
     "not `drawn` there (the render read a member check did not), the page SHALL hold in that place, instead of the figure, "
     "`<p class=\"deployment-omitted\" data-deployment-view=\"<state>\" data-epistemic=\"unknown\">The deployment view is Unknown at "
     "this render: check drew it from the tree, and this render did not derive it.</p>`, `<state>` the render's state, and never "
     "nothing."),
    ('R42-CODE N7', ' that Unknown sentence where it applies,'),
    ('R42-CODE N1', ', each ending with the words ` (inferred)`, since no rule on that page marks an Inferred item'),
    ('R42-CODE N1', ', each of whose items ends with ` (inferred)`'),
    ('R42-CODE N7', '- **AND** where the render instead reads a member that is not `derived`, while check read the derived one, the page '
     'that renders `dp` holds, in place of the figure, `<p class=\"deployment-omitted\" data-deployment-view=\"unknown\" '
     'data-epistemic=\"unknown\">The deployment view is Unknown at this render: check drew it from the tree, and this render did '
     'not derive it.</p>`'),
]
# A repair's rewording of the earlier text, old -> new, after the Unknown sentence N7 places before it.
REWORDINGS = [('R42-CODE N7', 'There it is drawn in one form', 'There the figure is drawn in one form')]


def show(commit, path):
    return subprocess.run(['git', '-C', str(W), 'show', f'{commit}:{path}'], check=True, capture_output=True).stdout


def body(text):
    lines = text.decode('utf-8').split('\n')
    return lines[next(i for i, line in enumerate(lines) if line.startswith('### Requirement:')):]


def inserted(pred, new):
    sm = difflib.SequenceMatcher(a=pred, b=new, autojunk=False)
    ops = [op for op in sm.get_opcodes() if op[0] != 'equal']
    assert all(op[0] == 'insert' for op in ops), [op for op in ops if op[0] != 'insert']
    assert sum(b.size for b in sm.get_matching_blocks()) == len(pred)
    return [line for op in ops for line in new[op[3]:op[4]]]


new_bytes, pred_bytes = (W / SPEC).read_bytes(), (W / PRED).read_bytes()
old_bytes, old_pred_bytes = show(EARLIER, SPEC), show(EARLIER, EARLIER_PRED)
new_ins = inserted(body(pred_bytes), body(new_bytes))
old_ins = inserted(body(old_pred_bytes), body(old_bytes))


def substitute(line):
    line = line.replace(KEPT, '\0')
    for a, b in SUBSTITUTIONS:
        line = line.replace(a, b)
    return line.replace('\0', KEPT)


def accounted(o, n):
    if n is None:
        return 'unaccounted'
    stripped, names = n, []
    for name, fragment in REPAIRS:
        if fragment in stripped:
            stripped, names = stripped.replace(fragment, '', 1), names + [name]
    if (o or '') == '' and stripped == '' and names:
        return 'repair: ' + ', '.join(names)
    base = substitute(o) if o is not None else None
    for name, old, new in REWORDINGS:
        if base is not None and old in base and new in stripped:
            base, names = base.replace(old, new), names + [name]
    if base is not None and base == stripped:
        return ('substitution' + (' and repair: ' + ', '.join(names) if names else '')) if substitute(o) != o or not names else 'repair: ' + ', '.join(names)
    return 'unaccounted'


differences = []
sm = difflib.SequenceMatcher(a=old_ins, b=new_ins, autojunk=False)
for tag, i1, i2, j1, j2 in sm.get_opcodes():
    if tag == 'equal':
        continue
    olds, news = old_ins[i1:i2], new_ins[j1:j2]
    for k in range(max(len(olds), len(news))):
        o = olds[k] if k < len(olds) else None
        n = news[k] if k < len(news) else None
        differences.append({'old': o, 'new': n, 'accountedBy': accounted(o, n)})
record = {
    'format': 'rebuild-proof/1', 'bead': 'syzygy-3efd.42',
    'subject': {SPEC: hashlib.sha256(new_bytes).hexdigest(), PRED: hashlib.sha256(pred_bytes).hexdigest()},
    'earlier': {'commit': EARLIER, SPEC: hashlib.sha256(old_bytes).hexdigest(), EARLIER_PRED: hashlib.sha256(old_pred_bytes).hexdigest()},
    'substitutions': [{'old': a, 'new': b} for a, b in SUBSTITUTIONS], 'kept': KEPT,
    'repairs': [{'review': name, 'inserted': fragment} for name, fragment in REPAIRS],
    'rewordings': [{'review': name, 'old': old, 'new': new} for name, old, new in REWORDINGS],
    'predecessorLinesKept': {'rebuilt': len(body(pred_bytes)), 'earlier': len(body(old_pred_bytes))},
    'insertedLines': {'rebuilt': len(new_ins), 'earlier': len(old_ins)},
    'differences': differences,
    'unaccounted': sum(1 for d in differences if d['accountedBy'] == 'unaccounted'),
}
OUT.write_text(json.dumps(record, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
print(f"kept {record['predecessorLinesKept']} inserted {record['insertedLines']} differences {len(differences)} unaccounted {record['unaccounted']}")
