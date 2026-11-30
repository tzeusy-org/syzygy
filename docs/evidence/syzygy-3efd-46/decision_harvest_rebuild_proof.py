#!/usr/bin/env python3
"""Prove the 2.75 rebuild over 2.73 is mechanical (syzygy-3efd.46), from git objects alone; the method of
docs/evidence/syzygy-3efd-48/atlas_pages_rebuild_proof.py, moved on: the old predecessor is 2.72 and the new one 2.73, so "the lines the
new predecessor adds" are those 2.73 adds over 2.72. The names P69 and P70 are kept from the method's script: here P69 is the old
predecessor, declarative recognizers 2.72, and P70 the new one, atlas pages 2.73.

Inputs, each read with `git show <commit>:<path>`:
  P69: declarative recognizers 2.72's spec, the predecessor 2.75 was reviewed over;
  R:   2.75's spec as reviewed and repaired over 2.72 (the pre-rebuild install);
  P70: atlas pages 2.73's spec, the new predecessor;
  N:   2.75's spec rebuilt over 2.73.

Method: a three-way line merge of R and P70 over their common base P69 (`git merge-file -p`), with the two header lines the build
script writes (line 1, the title, and line 3, the opening paragraph) taken from N on all three inputs, and in R each sentence this
version adds that names its predecessor's version written with the new one (one: the scenario sentence "its bytes are those version
2.72 writes", which the build script writes from its predecessor constant), so they cannot conflict. The merge must be clean and must
equal N byte for byte. Every line where N differs from P70 is then classed: a line 2.75 adds or amends (it differs from P69 in R, after
that version substitution), or a header line; any other line is a finding. One step comes before the merge, where 2.73 amends a line
2.75 also amends, so a line merge alone conflicts there: for each P69 line that R and P70 both replace one for one, each by a single
character insertion at a different offset, both insertions are applied to the P69 line, and that combined line stands in for the
line on both sides; any other doubly amended line is left for the merge to refuse. A line merge also refuses changes that
touch, so a line R alone amends, beside such a combined line, is written into P70 where P70 keeps P69's line; it is counted. Each
combined line is classed as amended by both. Every line where P70 differs from P69 must be carried into N unchanged. The negative
control reruns the same classification with one line N carries from P70 altered by one word, and must be refused.
Usage: decision_harvest_rebuild_proof.py <repo> <pre-rebuild-commit> <rebuilt-commit> <out.json>
"""
import collections, difflib, hashlib, json, os, subprocess, sys, tempfile

repo, pre, rebuilt, out = sys.argv[1:5]
SPEC71 = 'openspec/changes/dossier-decision-harvest/proposed/polaris-generation/spec.md'
SPEC69 = 'openspec/changes/dossier-declarative-recognizers/proposed/polaris-generation/spec.md'
SPEC70 = 'openspec/changes/dossier-atlas-pages/proposed/polaris-generation/spec.md'
HEADER = (0, 2)
# The build script writes its predecessor's version in the header, taken from N, and in one scenario sentence, renamed here; every
# other "version 2.72" in a line 2.75 adds names 2.72's own recognizers and stays.
OLD_V, NEW_V = 'those version 2.72 writes', 'those version 2.73 writes'


def show(commit, path):
    return subprocess.run(['git', '-C', repo, 'show', f'{commit}:{path}'], capture_output=True, check=True).stdout


def full(commit):
    return subprocess.run(['git', '-C', repo, 'rev-parse', commit], capture_output=True, text=True, check=True).stdout.strip()


sha = lambda b: hashlib.sha256(b).hexdigest()
raw = {'P69': show(pre, SPEC69), 'R': show(pre, SPEC71), 'P70': show(rebuilt, SPEC70), 'N': show(rebuilt, SPEC71)}
text = {k: v.decode('utf-8').split('\n') for k, v in raw.items()}


def changed(a, b):
    """Indices into b of the lines that are not equal to a, by a line diff."""
    idx = []
    for tag, _i1, _i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if tag != 'equal':
            idx.extend(range(j1, j2))
    return idx


def insertion(a, b):
    """(offset, text) when b is a with one run of characters inserted, else None."""
    ops = [o for o in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes() if o[0] != 'equal']
    if len(ops) != 1 or ops[0][0] != 'insert':
        return None
    return ops[0][1], b[ops[0][3]:ops[0][4]]


def pairs(a, b, kind='replace'):
    """{index in a: index in b} for the lines b replaces one for one (or, with kind 'equal', keeps)."""
    out = {}
    for tag, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if tag == kind and i2 - i1 == j2 - j1:
            out.update(zip(range(i1, i2), range(j1, j2)))
    return out


def clause_merge(base, ours, theirs):
    """Rewrite, in place in ours and theirs, each base line both replace by a single insertion at different offsets."""
    done = []
    po, pt = pairs(base, ours), pairs(base, theirs)
    for i in sorted(po.keys() & pt.keys()):
        a, r, p = base[i], ours[po[i]], theirs[pt[i]]
        x, y = insertion(a, r), insertion(a, p)
        if not x or not y or x[0] == y[0]:
            continue
        first, second = sorted((x, y))
        line = a[:first[0]] + first[1] + a[first[0]:second[0]] + second[1] + a[second[0]:]
        done.append({'combined': line, 'r': r, 'p70': p, 'x': x[1], 'y': y[1]})
        ours[po[i]] = theirs[pt[i]] = line
    # A line merge refuses changes that touch, so a line only ours amends, between or beside combined lines, would conflict
    # with them. Each such line is written into theirs too, where theirs keeps the base line unchanged, and recorded.
    combined_at = {i for i in sorted(po.keys() & pt.keys()) if ours[po[i]] == theirs[pt[i]]}
    kept = pairs(base, theirs, 'equal')
    for i in sorted(po.keys() & kept.keys()):
        if {i - 1, i + 1} & combined_at:
            done.append({'combined': None, 'adjacent': ours[po[i]], 'base': base[i]})
            theirs[kept[i]] = ours[po[i]]
    return done


def prove(N):
    findings = []

    def with_header(lines):
        lines = list(lines)
        for k in HEADER:
            lines[k] = N[k]
        return lines

    p69h, p70h = with_header(text['P69']), with_header(text['P70'])
    p70_original = list(p70h)
    rh = with_header(text['R'])
    added_idx = changed(p69h, rh)
    renamed = []
    for k in added_idx:  # only this version's own lines are renamed; a carried version name stays the predecessor's
        if OLD_V != NEW_V and OLD_V in rh[k]:
            renamed.append({'line': k + 1, 'before': rh[k], 'after': rh[k].replace(OLD_V, NEW_V)})
            rh[k] = rh[k].replace(OLD_V, NEW_V)
    rh_original = list(rh)
    p70h = list(p70h)
    combined = clause_merge(p69h, rh, p70h)
    with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as d:
        paths = {}
        for k, lines in (('P69', p69h), ('R', rh), ('P70', p70h)):
            paths[k] = os.path.join(d, k)
            open(paths[k], 'w', encoding='utf-8').write('\n'.join(lines))
        merged = subprocess.run(['git', 'merge-file', '-p', paths['R'], paths['P69'], paths['P70']], capture_output=True, text=True)
    if merged.returncode != 0:
        findings.append(f'the three-way merge has {merged.returncode} conflict(s)')
    merge_equals = merged.stdout == '\n'.join(N)
    if not merge_equals:
        findings.append('the clean merge of 2.75-over-2.72 and 2.73 differs from the rebuilt 2.75')
    added71 = [rh_original[k] for k in added_idx]
    budget = collections.Counter(added71)
    adjacent = [c for c in combined if c['combined'] is None]
    combined = [c for c in combined if c['combined'] is not None]
    combined_by_line = {c['combined']: c for c in combined}
    for c in combined:
        budget[c['r']] -= 1
    added70 = [p70_original[k] for k in changed(p69h, p70_original) if p70_original[k] not in {c['p70'] for c in combined}]
    classes = {'header': [], 'added-or-amended-by-2.75': [], 'amended-by-2.75-on-a-line-2.73-amends': [], 'other': []}
    for k in changed(p70_original, N):
        line = N[k]
        if line in combined_by_line:
            c = combined_by_line.pop(line)
            classes['amended-by-2.75-on-a-line-2.73-amends'].append({'line': k + 1, 'clause2.75': c['x'], 'clausePredecessor': c['y']})
            continue
        cls = 'added-or-amended-by-2.75' if budget[line] > 0 else 'other'
        budget[line] -= cls != 'other'
        classes[cls].append({'line': k + 1, 'text': line})
    for k in HEADER:
        if N[k] != text['P70'][k]:
            classes['header'].append({'line': k + 1, 'text': N[k], 'predecessorText': text['P70'][k]})
    if combined_by_line:
        findings.append(f'{len(combined_by_line)} combined line(s) are not in the rebuilt 2.75')
    if classes['other']:
        findings.append(f"{len(classes['other'])} rebuilt line(s) neither 2.73's nor 2.75's own")
    n_set = set(N)
    missing70 = [line for line in added70 if line not in n_set]
    if missing70:
        findings.append(f'{len(missing70)} line(s) 2.73 adds or amends are not in the rebuilt 2.75')
    if sum(budget.values()) != 0:
        findings.append(f'{sum(budget.values())} line(s) 2.75 adds or amends over 2.72 are not matched by a rebuilt line over 2.73')
    counts = {'linesP69': len(text['P69']), 'linesP70': len(text['P70']), 'linesR': len(text['R']), 'linesN': len(N),
              'linesChangedBy2.73OverP69': len(added70), 'linesChangedBy2.75OverP69': len(added71),
              'versionNameLinesRenamed': len(renamed), 'linesAmendedByBoth': len(combined), 'linesAmendedBy2.75BesideThem': len(adjacent), **{f'rebuiltOverP70.{k}': len(v) for k, v in classes.items()}}
    return {'threeWayMergeExit': merged.returncode, 'mergeEqualsRebuilt': merge_equals, 'counts': counts,
            'versionNameLines': renamed, 'differingLinesOverP70ByClass': classes, 'findings': findings}


result = prove(text['N'])
# Negative control: one line N carries unchanged from 2.73 (the first line 2.73 adds that names the atlas) gets one word altered.
N2 = list(text['N'])
WORD_OLD, WORD_NEW = 'atlas', 'index'
first = next(k for k in changed(text['P69'], text['P70']) if k > 2 and WORD_OLD in text['P70'][k])
at = N2.index(text['P70'][first])
N2[at] = N2[at].replace(WORD_OLD, WORD_NEW, 1)
assert N2[at] != text['N'][at]
control = prove(N2)
record = {
    'format': 'spec-rebuild-proof/1', 'bead': 'syzygy-3efd.46', 'date': '2026-11-30',
    'claim': ("REQ-polaris-generation-034 version 2.75, rebuilt over 2.73, is 2.73's text plus exactly the lines 2.75 adds or amends "
              "over 2.72, with the title and opening paragraph the build script writes and its predecessor's version number read "
              "from the build script's constant; nothing else moved"),
    'preRebuildCommit': full(pre), 'rebuiltCommit': full(rebuilt),
    'subjects': {
        'P69 declarative recognizers 2.72': {'path': SPEC69, 'at': full(pre), 'sha256': sha(raw['P69'])},
        'R 2.75 over 2.72 (pre-rebuild install)': {'path': SPEC71, 'at': full(pre), 'sha256': sha(raw['R'])},
        'P70 atlas pages 2.73': {'path': SPEC70, 'at': full(rebuilt), 'sha256': sha(raw['P70'])},
        'N 2.75 over 2.73 (rebuilt install)': {'path': SPEC71, 'at': full(rebuilt), 'sha256': sha(raw['N'])},
    },
    'method': __doc__.split('Method: ')[1].split('Usage:')[0].replace('\n', ' ').strip(),
    **result,
    'verdict': 'mechanical' if not result['findings'] else 'NOT mechanical',
    'negativeControl': {'mutation': f"rebuilt line {at + 1}: {WORD_OLD!r} to {WORD_NEW!r}",
                        'findings': control['findings'], 'refused': bool(control['findings'])},
}
open(out, 'w', encoding='utf-8').write(json.dumps(record, indent=2, ensure_ascii=False) + '\n')
print(record['verdict'], json.dumps(result['counts']), result['findings'], 'control:', control['findings'])
sys.exit(1 if result['findings'] or not control['findings'] else 0)
