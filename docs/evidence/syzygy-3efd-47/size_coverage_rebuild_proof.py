#!/usr/bin/env python3
"""Prove the 2.70 rebuild over 2.69 is mechanical (syzygy-3efd.47), from git objects alone.

Inputs, each read with `git show <commit>:<path>`:
  P68: state figure errata 2.68's spec, the predecessor 2.70 was reviewed over;
  R:   2.70's spec as reviewed and repaired over 2.68 (the pre-rebuild install);
  P69: CLI and library packs 2.69's spec, the new predecessor;
  N:   2.70's spec rebuilt over 2.69.

Method: a three-way line merge of R and P69 over their common base P68 (`git merge-file -p`), with the two header lines the build
script writes (line 1, the title, and line 3, the opening paragraph) taken from N on all three inputs so they cannot conflict. The
merge must be clean and must equal N byte for byte. Every line where N differs from P69 is then classed: a line 2.70 adds or
amends (it differs from P68 in R), or a header line; any other line is a finding. Every line where P69 differs from P68 must be
carried into N unchanged.
Usage: size_coverage_rebuild_proof.py <repo> <reviewed-commit> <pre-rebuild-commit> <rebuilt-commit> <out.json>
"""
import collections, difflib, hashlib, json, os, subprocess, sys, tempfile

repo, reviewed, pre, rebuilt, out = sys.argv[1:6]
SPEC70 = 'openspec/changes/dossier-size-coverage/proposed/polaris-generation/spec.md'
SPEC68 = 'openspec/changes/dossier-state-figures-errata/proposed/polaris-generation/spec.md'
SPEC69 = 'openspec/changes/dossier-cli-library-packs/proposed/polaris-generation/spec.md'
HEADER = (0, 2)

def show(commit, path):
    return subprocess.run(['git', '-C', repo, 'show', f'{commit}:{path}'], capture_output=True, check=True).stdout

def full(commit):
    return subprocess.run(['git', '-C', repo, 'rev-parse', commit], capture_output=True, text=True, check=True).stdout.strip()

sha = lambda b: hashlib.sha256(b).hexdigest()
raw = {'P68': show(pre, SPEC68), 'R': show(pre, SPEC70), 'P69': show(rebuilt, SPEC69), 'N': show(rebuilt, SPEC70)}
text = {k: v.decode('utf-8').split('\n') for k, v in raw.items()}
N = text['N']

def with_header(lines):
    lines = list(lines)
    for k in HEADER:
        lines[k] = N[k]
    return lines

findings = []
with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as d:
    paths = {}
    for k in ('P68', 'R', 'P69'):
        paths[k] = os.path.join(d, k)
        open(paths[k], 'w', encoding='utf-8').write('\n'.join(with_header(text[k])))
    merged = subprocess.run(['git', 'merge-file', '-p', paths['R'], paths['P68'], paths['P69']], capture_output=True, text=True)
if merged.returncode != 0:
    findings.append(f'the three-way merge has {merged.returncode} conflict(s)')
merge_equals_rebuilt = merged.stdout == '\n'.join(N)
if not merge_equals_rebuilt:
    findings.append('the clean merge of 2.70-over-2.68 and 2.69 differs from the rebuilt 2.70')

def changed(a, b):
    """Indices into b of the lines that are not equal to a, by a line diff."""
    idx = []
    for tag, _i1, _i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if tag != 'equal':
            idx.extend(range(j1, j2))
    return idx

p68h, rh, p69h = with_header(text['P68']), with_header(text['R']), with_header(text['P69'])
added70 = [rh[k] for k in changed(p68h, rh)]
budget70 = collections.Counter(added70)  # a multiset, so a repeated line (a blank) is matched once per occurrence
added69 = [p69h[k] for k in changed(p68h, p69h)]
classes = {'header': [], 'added-or-amended-by-2.70': [], 'other': []}
for k in changed(p69h, N):
    line = N[k]
    cls = 'added-or-amended-by-2.70' if budget70[line] > 0 else 'other'
    budget70[line] -= cls != 'other'
    classes[cls].append({'line': k + 1, 'text': line})
for k in HEADER:
    if N[k] != text['P69'][k]:
        classes['header'].append({'line': k + 1, 'text': N[k], 'predecessorText': text['P69'][k]})
if classes['other']:
    findings.append(f"{len(classes['other'])} rebuilt line(s) neither 2.69's nor 2.70's own")
n_set = set(N)
missing69 = [line for line in added69 if line not in n_set]
if missing69:
    findings.append(f'{len(missing69)} line(s) 2.69 adds or amends are not in the rebuilt 2.70')
moved70 = [line for line in set(added70) if line not in n_set]
if sum(budget70.values()) != 0:
    findings.append(f'{sum(budget70.values())} line(s) 2.70 adds or amends over 2.68 are not matched by a rebuilt line over 2.69')
if moved70:
    findings.append(f'{len(moved70)} line(s) 2.70 adds or amends over 2.68 are not in the rebuilt 2.70 byte for byte')

record = {
    'format': 'spec-rebuild-proof/1', 'bead': 'syzygy-3efd.47', 'date': '2026-11-30',
    'claim': ('REQ-polaris-generation-034 version 2.70, rebuilt over 2.69, is 2.69\'s text plus exactly the lines 2.70 adds or amends '
              'over 2.68, with the title and opening paragraph the build script writes; nothing else moved'),
    'reviewedCommit': full(reviewed), 'preRebuildCommit': full(pre), 'rebuiltCommit': full(rebuilt),
    'subjects': {
        'P68 state figure errata 2.68': {'path': SPEC68, 'at': full(pre), 'sha256': sha(raw['P68'])},
        'R 2.70 over 2.68 (pre-rebuild install)': {'path': SPEC70, 'at': full(pre), 'sha256': sha(raw['R'])},
        'P69 CLI and library packs 2.69': {'path': SPEC69, 'at': full(rebuilt), 'sha256': sha(raw['P69'])},
        'N 2.70 over 2.69 (rebuilt install)': {'path': SPEC70, 'at': full(rebuilt), 'sha256': sha(raw['N'])},
    },
    'method': __doc__.split('Method: ')[1].split('Usage:')[0].replace('\n', ' ').strip(),
    'threeWayMergeExit': merged.returncode, 'mergeEqualsRebuilt': merge_equals_rebuilt,
    'counts': {'linesP68': len(text['P68']), 'linesP69': len(text['P69']), 'linesR': len(text['R']), 'linesN': len(N),
               'linesChangedBy2.69OverP68': len(added69), 'linesChangedBy2.70OverP68': len(added70),
               **{f'rebuiltOverP69.{k}': len(v) for k, v in classes.items()}},
    'differingLinesOverP69ByClass': classes,
    'findings': findings, 'verdict': 'mechanical' if not findings else 'NOT mechanical',
}
open(out, 'w', encoding='utf-8').write(json.dumps(record, indent=2, ensure_ascii=False) + '\n')
print(record['verdict'], json.dumps(record['counts']), findings)
sys.exit(1 if findings else 0)
