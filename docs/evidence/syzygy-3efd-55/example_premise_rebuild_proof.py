#!/usr/bin/env python3
"""Prove the 2.71 rebuild over 2.70 is mechanical (syzygy-3efd.55), from git objects alone; the method of
docs/evidence/syzygy-3efd-47/size_coverage_rebuild_proof.py, one version on, with one more class of line.

Inputs, each read with `git show <commit>:<path>`:
  P69: CLI and library packs 2.69's spec, the predecessor 2.71 was reviewed over;
  R:   2.71's spec as reviewed and repaired over 2.69 (the pre-rebuild install);
  P70: size and coverage 2.70's spec, the new predecessor;
  N:   2.71's spec rebuilt over 2.70.

Method: a three-way line merge of R and P70 over their common base P69 (`git merge-file -p`), with the two header lines the build
script writes (line 1, the title, and line 3, the opening paragraph) taken from N on all three inputs, and in R each sentence this
version adds that names its predecessor's version written with 2.70 for 2.69 (the build script reads that number from its version
constant), so they cannot conflict. The merge must be clean and must equal N byte for byte. Every line where N differs from P70 is
then classed: a line 2.71 adds or amends (it differs from P69 in R, after that version substitution), or a header line; any other
line is a finding. Every line where P70 differs from P69 must be carried into N unchanged. The negative control reruns the same
classification with one line N carries from P70 altered by one word, and must be refused.
Usage: example_premise_rebuild_proof.py <repo> <pre-rebuild-commit> <rebuilt-commit> <out.json>
"""
import collections, difflib, hashlib, json, os, subprocess, sys, tempfile

repo, pre, rebuilt, out = sys.argv[1:5]
SPEC71 = 'openspec/changes/dossier-example-premise/proposed/polaris-generation/spec.md'
SPEC69 = 'openspec/changes/dossier-cli-library-packs/proposed/polaris-generation/spec.md'
SPEC70 = 'openspec/changes/dossier-size-coverage/proposed/polaris-generation/spec.md'
HEADER = (0, 2)
OLD_V, NEW_V = 'version 2.69', 'version 2.70'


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


def prove(N):
    findings = []

    def with_header(lines):
        lines = list(lines)
        for k in HEADER:
            lines[k] = N[k]
        return lines

    p69h, p70h = with_header(text['P69']), with_header(text['P70'])
    rh = with_header(text['R'])
    added_idx = changed(p69h, rh)
    renamed = []
    for k in added_idx:  # only this version's own lines are renamed; a carried "version 2.69" stays the predecessor's
        if OLD_V in rh[k]:
            renamed.append({'line': k + 1, 'before': rh[k], 'after': rh[k].replace(OLD_V, NEW_V)})
            rh[k] = rh[k].replace(OLD_V, NEW_V)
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
        findings.append('the clean merge of 2.71-over-2.69 and 2.70 differs from the rebuilt 2.71')
    added71 = [rh[k] for k in added_idx]
    budget = collections.Counter(added71)
    added70 = [p70h[k] for k in changed(p69h, p70h)]
    classes = {'header': [], 'added-or-amended-by-2.71': [], 'other': []}
    for k in changed(p70h, N):
        line = N[k]
        cls = 'added-or-amended-by-2.71' if budget[line] > 0 else 'other'
        budget[line] -= cls != 'other'
        classes[cls].append({'line': k + 1, 'text': line})
    for k in HEADER:
        if N[k] != text['P70'][k]:
            classes['header'].append({'line': k + 1, 'text': N[k], 'predecessorText': text['P70'][k]})
    if classes['other']:
        findings.append(f"{len(classes['other'])} rebuilt line(s) neither 2.70's nor 2.71's own")
    n_set = set(N)
    missing70 = [line for line in added70 if line not in n_set]
    if missing70:
        findings.append(f'{len(missing70)} line(s) 2.70 adds or amends are not in the rebuilt 2.71')
    if sum(budget.values()) != 0:
        findings.append(f'{sum(budget.values())} line(s) 2.71 adds or amends over 2.69 are not matched by a rebuilt line over 2.70')
    counts = {'linesP69': len(text['P69']), 'linesP70': len(text['P70']), 'linesR': len(text['R']), 'linesN': len(N),
              'linesChangedBy2.70OverP69': len(added70), 'linesChangedBy2.71OverP69': len(added71),
              'versionNameLinesRenamed': len(renamed), **{f'rebuiltOverP70.{k}': len(v) for k, v in classes.items()}}
    return {'threeWayMergeExit': merged.returncode, 'mergeEqualsRebuilt': merge_equals, 'counts': counts,
            'versionNameLines': renamed, 'differingLinesOverP70ByClass': classes, 'findings': findings}


result = prove(text['N'])
# Negative control: one line N carries unchanged from 2.70 (the first sizeMap sentence) gets one word altered.
N2 = list(text['N'])
at = next(k for k, line in enumerate(N2) if line.startswith('From version 2.70 each render in the operator-agent mode SHALL also measure'))
N2[at] = N2[at].replace('SHALL also measure', 'SHALL also estimate', 1)
assert N2[at] != text['N'][at]
control = prove(N2)
record = {
    'format': 'spec-rebuild-proof/1', 'bead': 'syzygy-3efd.55', 'date': '2026-11-30',
    'claim': ("REQ-polaris-generation-034 version 2.71, rebuilt over 2.70, is 2.70's text plus exactly the lines 2.71 adds or amends "
              "over 2.69, with the title and opening paragraph the build script writes and its predecessor's version number read "
              "from the build script's constant; nothing else moved"),
    'preRebuildCommit': full(pre), 'rebuiltCommit': full(rebuilt),
    'subjects': {
        'P69 CLI and library packs 2.69': {'path': SPEC69, 'at': full(pre), 'sha256': sha(raw['P69'])},
        'R 2.71 over 2.69 (pre-rebuild install)': {'path': SPEC71, 'at': full(pre), 'sha256': sha(raw['R'])},
        'P70 size and coverage 2.70': {'path': SPEC70, 'at': full(rebuilt), 'sha256': sha(raw['P70'])},
        'N 2.71 over 2.70 (rebuilt install)': {'path': SPEC71, 'at': full(rebuilt), 'sha256': sha(raw['N'])},
    },
    'method': __doc__.split('Method: ')[1].split('Usage:')[0].replace('\n', ' ').strip(),
    **result,
    'verdict': 'mechanical' if not result['findings'] else 'NOT mechanical',
    'negativeControl': {'mutation': f"rebuilt line {at + 1}: 'SHALL also measure' to 'SHALL also estimate'",
                        'findings': control['findings'], 'refused': bool(control['findings'])},
}
open(out, 'w', encoding='utf-8').write(json.dumps(record, indent=2, ensure_ascii=False) + '\n')
print(record['verdict'], json.dumps(result['counts']), result['findings'], 'control:', control['findings'])
sys.exit(1 if result['findings'] or not control['findings'] else 0)
