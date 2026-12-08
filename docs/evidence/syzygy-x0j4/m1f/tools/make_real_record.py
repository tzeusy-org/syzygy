#!/usr/bin/env python3
"""Builds real-record-2026-12-08.json from the retained run output, so every figure is computed, never typed."""
import collections
import hashlib
import json
import re
from pathlib import Path

W = Path('/home/orca/orca/projects/syzygy/.worktrees/parallel-agents/syzygy-x0j4.4.6')
E = W / 'docs/evidence/syzygy-x0j4/m1f'
R = E / 'real-2026-12-08'
SCRATCH = Path('/tmp/claude-999/s/090315979224/scratchpad/m1f')


def sha(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


record = json.loads((R / 'output/run-record.json').read_text())
summary = json.loads((R / 'trace-and-workdir-summary.json').read_text())
counts = json.loads((R / 'site-counts.json').read_text())
stdout = (R / 'output/stdout.txt').read_text().splitlines()
attempt = record['attempts'][0]
candidate = record['candidates'][0]
checks = collections.Counter((c['check'], c['result']) for c in record['checks'])
seen = summary['workingDirectorySeen']
admitted = {a['path'] for a in record['admitted']}
source_files = {k[len('source/'):] for k, v in seen.items() if k.startswith('source/') and v == 'file'}
recipe_files = sorted(k for k, v in seen.items() if k.startswith('recipe/') and v == 'file')
other = sorted(k for k, v in seen.items() if not k.startswith(('source/', 'recipe/', 'out/')) and k not in ('source', 'recipe', 'out'))
out_files = sorted(k for k, v in seen.items() if k.startswith('out/') and v == 'file')
raw = (E / 'assessment-2026-12-08/M1F-ASSESSMENT-RAW.md').read_text()
count_rows = re.findall(r'^\| (supports|does not support|cannot tell) \| (\d+) \|', raw, re.M)
standin = (SCRATCH / 'standin-trace/trace.txt').read_text().splitlines()

real = {
    'record': 'polaris-explanation M1-F phase 2: the one real author attempt on the reference subject',
    'bead': 'syzygy-x0j4.4.6',
    'date': '2026-12-08',
    'subject': {
        'repository': 'https://github.com/psf/requests',
        'commit': record['subject']['commit'],
        'tree': 'a8f1d6ead92f7257e9312909e23406609acfdc49',
        'clone': 'the read-only clone of phase 1 (tools/run_stand_in.sh); nothing in it was run, and nothing was written to psf/requests',
    },
    'digests': {
        'runRecordSha256': sha(R / 'output/run-record.json'),
        'stdoutLastLine': stdout[-1],
        'siteManifestSha256': sha(R / 'output/manifest.json'),
        'candidate': candidate['identity'],
        'recipeIdentity': record['recipe']['identity'],
        'screeningPolicyIdentity': record['screeningPolicy']['identity'],
    },
    'command': {
        'syzygyCommit': 'a311adf8766a6b2f1f9156a94a3721b91d420b32',
        'base': 'main at f63f3dfa2528acf9d98e7a04c9ffb012df5beca5 (syzygy-x0j4.4.7 merged) merged into agent/syzygy-x0j4.4.6; origin/main also held 41a5437c1 (#1209, syzygy-oj20.12) at the merge',
        'built': 'npm ci, then npm run build, at that commit',
        'invocation': 'tools/run_real.py: node apps/syzygy/dist/main.js explain --repo <subject> --commit <pin> --out <out> --declaration input/declaration.json --budget 200000 --recipe input/recipe; no --stand-in, so the author step launched the installed tool through the runner (real mode)',
        'environment': 'HOME and PATH only, PATH led by a wrapper directory whose claude runs the installed tool under strace -f (connect, openat, execve; no read or write traced)',
        'commandSeconds': summary['commandSeconds'],
    },
    'target': {
        'mechanism': 'request preparation: Request to PreparedRequest through PreparedRequest.prepare and its prepare_* steps in src/requests/models.py, with what they call in utils.py, hooks.py and cookies.py',
        'why': 'the lead chose it after phase 1: the policy withholds sessions.py, adapters.py and auth.py whole (SEC-5 detector matches, recorded in stand-in-record-2026-12-08.json), so the redirect mechanism the baseline explained cannot be cited from admitted files; request preparation lies wholly inside admitted files',
        'howConveyed': 'the shipped recipe takes no mechanism input, so the run used a copy of it (input/recipe) whose author.md adds one paragraph to "One journey" naming the journey and saying the sending files are not in source/; every other recipe file is the shipped bytes',
        'authorMdShipped': sha(W / 'packages/polaris-explanation/recipe/author.md'),
        'authorMdRun': sha(R / 'input/recipe/author.md.txt'),
        'ownerQuestion': 'syzygy-08i9: the SEC-5 withholding of the core transport files, filed as an owner question; detectors unchanged',
    },
    'observed': {
        'exit': summary['exit'],
        'state': record['state'],
        'outcomes': 1,
        'stop': record['stop'],
        'stopLabel': 'recipe defect is the command\'s own label for "no coach assessed the candidate"; the label is questioned as syzygy-x0j4.11',
        'attempt': {
            'tool': attempt['launch']['tool'],
            'version': attempt['launch']['version'],
            'options': attempt['launch']['options'],
            'environment': attempt['launch']['environment'],
            'limits': attempt['limits'],
            'end': attempt['end'],
            'exit': attempt['exit'],
            'started': attempt['started'],
            'ended': attempt['ended'],
        },
        'usageAsTheToolReported': {
            'label': 'the tool\'s own final result, read by the runner; counts as reported, not measured by Syzygy',
            'models': attempt['models'],
            'usage': attempt['usage'],
            'turns': attempt['turns'],
            'costUsd': attempt['costUsd'],
            'charged': attempt['charged'],
            'ceiling': attempt['ceiling'],
        },
        'sends': record['sends'],
        'withdrawals': record['withdrawals'],
        'redactions': record['redactions'],
        'candidate': {
            'authored': [a['path'] for a in candidate['authored']],
            'refused': candidate['refused'],
            'evidenceReferences': len(candidate['evidenceReferences']),
            'evidenceReferencesByResult': dict(collections.Counter(x['result'] for x in candidate['evidenceReferences'])),
            'trustFailures': len(candidate['trustFailures']),
            'trustFailuresByClass': dict(collections.Counter(x['class'] for x in candidate['trustFailures'])),
        },
        'checks': {f'{k[0]}:{k[1]}': v for k, v in sorted(checks.items())},
        'checksFailed': [{'check': c['check'], 'subject': c['subject'], 'detail': c['detail']} for c in record['checks'] if c['result'] != 'passed'],
        'workingDirectory': {
            'how': 'tools/run_real.py listed the attempt\'s working directory every two seconds while the command ran (names only), since the command removes it when the step ends; this is the M1-F script\'s listing, not the command\'s checker',
            'limits': [
                'sampling every two seconds cannot show absence: a file created and removed between two listings is not seen',
                'the trace recorded no write-mode open anywhere in the working directory, not even for the out/ pages the session demonstrably wrote, so the tool creates files by a call these strace options did not record: file creation is invisible to the trace',
            ],
            'followUp': 'syzygy-x0j4.14: the command records and checks the working-directory listing itself',
            'listings': summary['workingDirectoryListings'],
            'sourceFilesSeen': len(source_files),
            'admitted': len(admitted),
            'sourceEqualsAdmitted': source_files == admitted,
            'recipeFiles': recipe_files,
            'promptFile': 'handover.md' if 'handover.md' in other else None,
            'promptFileIs': 'the command\'s hand-over, the one file the tool\'s prompt tells it to read (session-runner.ts, HANDOVER_FILE)',
            'outputDirectory': 'out/',
            'outputDirectoryIs': 'the command\'s output directory for the attempt, the only place the session\'s result is read from',
            'otherEntries': [entry for entry in other if entry != 'handover.md'],
            'outFiles': out_files,
            'removedAfterTheStep': not summary['workingDirectoryRemains'],
        },
        'network': {
            'connects': summary['trace']['connects'],
            'reading': '160.79.104.10:443 is api.anthropic.com, the declared provider anthropic (getent ahostsv4 api.anthropic.com gave 160.79.104.10 on this host the same day, and the M1-E real-mode proof saw the same address); 127.0.0.53:53 is the local resolver and the two AF_UNIX connects are nscd; no other destination',
            'traceFiles': summary['traceFiles'],
        },
        'programs': summary['trace']['programsStarted'],
        'programsWithArguments': {
            'record': 'execs.json (tools/extract_execs.py over the strace files: every successful execve, program and argument list, no environment)',
            'reading': '[Observed] nothing in the subject was run: the only programs started were the tool itself (claude --version, then the session), /bin/sh -c "/usr/bin/ps -o command= -p <pid>" and that ps (the tool checking its version-lock holders), and the tool\'s bundled search started as /proc/self/exe with argv[0] rg (its Grep and Glob over the working directory); none is a Python interpreter or a file under source/',
        },
        'unscreenedCloneOpened': any('/m1f/subject' in e['path'] for e in summary['trace']['opensOutsideWorkingDirectory']),
        'instructionOrMemoryFilesOpened': summary['trace']['instructionOrMemoryFilesOpened'],
        'opensOutsideWorkingDirectory': 'trace-and-workdir-summary.json lists each by path and mode: the tool\'s own login, settings, bookkeeping and locks under $HOME, TLS certificates and resolver files under /etc, three failed reads under /home/claude, and a probe under its temporary directory; the subject clone is not among them',
    },
    'journeyPageWithheld': {
        'what': 'the author wrote out/journey.html; screening of the returned files matched it, so the whole page was withheld and the marker stood in its place (A-447 whole-item withholding); publication then refused the marker as unparseable and published a refusal notice; ten links into the page fail the link check',
        'redaction': record['redactions'][0],
        'whichDetector': {'unknown': 'the record names the item by digest only and the working directory was removed with the step, so which detector matched, and on what, is not known; the page was not recovered'},
        'finding': 'the published notice says "nothing of it was removed or rewritten to make it publishable" and names the class unparseable, while the page published was the withheld marker, not the authored page; the run record carries the redaction. Reported to the lead, not repaired here',
    },
    'files': {
        'output/': 'the output directory as the command left it (run-record.json, manifest.json, site/, candidates/) plus stdout.txt and stderr.txt',
        'input/': 'the declaration and the run\'s recipe copy; its author.md is kept as author.md.txt, the same bytes, so the governance path check (CG-1b) does not read the subject\'s paths in it as this repository\'s; rename it back to rebuild the recipe',
        'trace-and-workdir-summary.json': 'tools/run_real.py\'s summary: exit, stop, the working directory names seen, and the strace summary by tools from docs/evidence/syzygy-x0j4-4-5/tools/real_mode_proof.py',
        'site-counts.json': 'tools/count_sites.py over the baseline sites and this site\'s pages',
        'execs.json': 'tools/extract_execs.py: every program the attempt started, with its arguments',
    },
    'standInNetwork': {
        'what': 'the phase 1 stand-in run, repeated at this commit under strace (connect and execve only), to observe that the fixture candidate path reaches no provider',
        'connects': sum(1 for line in standin if 'connect(' in line),
        'programsStartedSuccessfully': sorted({m.group(1) for line in standin if line.endswith(' = 0') for m in [re.search(r'execve\("([^"]+)"', line)] if m}),
        'stopReason': json.loads((SCRATCH / 'standin-trace/out/run-record.json').read_text())['stop']['reason'],
        'retained': 'the counts only; the stand-in output itself is phase 1\'s, at fe1d69a61',
    },
    'notChecked': [
        'which detector withheld journey.html (above)',
        'the site in a browser: the command\'s own offline and keyboard checks ran statically; no headless browser opened this site',
        'a second attempt: one attempt by design, no repair loop (the command has none yet)',
        'the tool\'s own figures: usage, turns and cost are as the tool reported them',
    ],
}
(E / 'real-record-2026-12-08.json').write_text(json.dumps(real, indent=1, ensure_ascii=False) + '\n')
print(json.dumps({k: real['observed'][k] for k in ('exit', 'stop', 'network', 'unscreenedCloneOpened')}, indent=1))
print(real['observed']['workingDirectory'])
print(count_rows)
print(real['standInNetwork'])
