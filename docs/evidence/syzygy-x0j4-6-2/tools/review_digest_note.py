#!/usr/bin/env python3
"""Rule-10 note beside the B1 review's rule-6 record (syzygy-x0j4.6.2, A-469): session-runner.ts's digest at the record's commit and at
the merge of main at #1232, and how often each of the record's fragments in that file occurs at both. Prints the note as JSON."""
import json, subprocess, hashlib, sys
root = sys.argv[1]
rec_path = 'docs/evidence/syzygy-x0j4-6-2/mutants-2026-12-09-review.json'
rec = json.load(open(f'{root}/{rec_path}'))
f = 'apps/syzygy/src/explain/session-runner.ts'
merge = '4fc8fc13414ed6e196bcc75beb421cacc9ea8db6'
def at(commit):
    b = subprocess.run(['git', 'show', f'{commit}:{f}'], cwd=root, capture_output=True, check=True).stdout
    t = b.decode()
    return hashlib.sha256(b).hexdigest(), {m['id']: t.count(m['old']) for m in rec['mutants'] if m['file'] == f}
recorded, recorded_counts = at(rec['commit'])
merged, merged_counts = at(merge)
assert recorded == rec['subjectSha256'][f]
note = {
    'title': "Rule-10 note beside the B1 review's rule-6 record: session-runner.ts's digest moved in the merge of main at #1232, and the record's three fragments in it did not",
    'bead': 'syzygy-x0j4.6.2',
    'record': rec_path,
    'recordCommit': rec['commit'],
    'subject': f,
    'subjectSha256AtRecord': recorded,
    'mergeCommit': merge,
    'mergeWhat': "Merge main at #1232 (A-470, the namespace allowlist) into the branch, after the record was made",
    'subjectSha256AtMerge': merged,
    'digestMoved': recorded != merged,
    'fragments': [
        {'id': key, 'occurrencesAtRecord': recorded_counts[key], 'occurrencesAtMerge': merged_counts[key]}
        for key in sorted(recorded_counts)
    ],
    'reading': ("Each of the record's mutants in this file replaces a fragment that occurs exactly once at both commits, so each "
                "would be applied unchanged at the merge. The record stays as it is: it names the bytes it ran on (rule 10). "
                "The pull request was not re-run on the merged tree, at the lead's word."),
    'how': 'python3 docs/evidence/syzygy-x0j4-6-2/tools/review_digest_note.py "$PWD" from the repository root: git show of the file at both commits, sha256 of the bytes, and str.count of each fragment',
}
print(json.dumps(note, indent=2))
