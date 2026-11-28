#!/usr/bin/env python3
"""Mutation run for syzygy-3efd.96: each mutant replaces `old` with `new` exactly once, runs the command, restores the file."""
import hashlib, json, os, subprocess, sys, tempfile

WT = '/home/orca/orca/projects/syzygy/.worktrees/parallel-agents/syzygy-3efd.96'
OUT = sys.argv[1]
VS = 'packages/polaris-dossier/src/verdict-screen.ts'
RV = 'packages/polaris-dossier/src/review.ts'
TESTS = ['packages/polaris-dossier/src/verdict-screen.test.ts', 'packages/polaris-dossier/src/review.test.ts', 'packages/polaris-dossier/src/render.test.ts']
MUTANTS = [
    ('member-blockids-dropped', VS, "'blockId', 'blockIds', ", "'blockId', "),
    ('member-spanids-dropped', VS, "'sessionId', 'spanIds', 'target'", "'sessionId', 'target'"),
    ('member-page-dropped', VS, "'packetSha256', 'page', ", "'packetSha256', "),
    ('member-digest-dropped', VS, "'entryId', 'packetSha256', ", "'entryId', "),
    ('member-session-dropped', VS, "'quotations', 'sessionId', ", "'quotations', "),
    ('detector-throw-admitted', VS, "} catch { return 'undecided'; }", "} catch { return 'admitted'; }"),
    ('detector-polarity', VS, "screen.screenBody(value) === 'secret-detector-match' ? 'matched' : 'admitted'", "screen.screenBody(value) === 'secret-detector-match' ? 'admitted' : 'matched'"),
    ('detector-undecided-matched', VS, "} catch { return 'undecided'; }", "} catch { return 'matched'; }"),
    ('list-items-not-members', VS, "stack.push({ value: value[i], at: `${at}[${i}]`, member });", "stack.push({ value: value[i], at: `${at}[${i}]`, member: false });"),
    ('keys-unscreened', VS, "      for (const key of keys) if (!clear(key)) { problems.push({ kind: 'schema', at, detail: VERDICT_WITHHELD_MEMBER_DETAIL }); values.set(`.${key}`, 'matched'); }\n", ""),
    ('key-path-form-dropped', VS, " values.set(`.${key}`, 'matched'); }", " }"),
    ('values-not-recorded', VS, "    if (answer !== 'admitted') values.set(value, answer);\n", ""),
    ('value-problem-dropped', VS, "if (member && !clear(value)) { problems.push({ kind: 'schema', at, detail: VERDICT_WITHHELD_DETAIL }); }", "if (member) clear(value);"),
    ('reverse-order', VS, "for (let i = value.length - 1; i >= 0; i--) stack.push", "for (let i = 0; i < value.length; i++) stack.push"),
    ('no-memo', VS, "if (answer === undefined) { answer = admits(value); seen.set(value, answer); }", "{ answer = admits(value); seen.set(value, answer); }"),
    ('quoted-form-dropped', VS, " out.set(JSON.stringify(value), 'matched'); }", " }"),
    ('quoted-form-own-reason', VS, "out.set(JSON.stringify(value), 'matched');", "out.set(JSON.stringify(value), reason);"),
    ('rc-problems-not-added', RV, "  for (const problem of screened.problems) problems.push(problem);\n", ""),
    ('rc-record-unreplaced', RV, "    label: 'Inferred',\n  }, withheld);", "    label: 'Inferred',\n  }, new Map());"),
    ('rc-frozen-raw', RV, "fs.writeFileSync(path.join(run, frozen), frozenBytes,", "fs.writeFileSync(path.join(run, frozen), bytes,"),
    ('rc-frozen-digest-raw', RV, "sha256: sha256(frozenBytes), bytes: frozenBytes.byteLength", "sha256: sha256(bytes), bytes: bytes.byteLength"),
    ('rc-frozen-always-rewritten', RV, "withheld.size === 0 || verdict === undefined ? bytes :", "verdict === undefined ? bytes :"),
    ('rc-escaped-unused', RV, "const withheld = spelledForms(screened.values);", "const withheld = screened.values;"),
    ('rc-screen-load-ignored', RV, "  if (!screenLoad.ok) return refuse('screen', `the screen cannot be loaded, so no verdict is checked: ${screenLoad.why}`, undefined, run);\n  const screened = verdict === undefined ? { problems: [], values: new Set<string>() } : withheldVerdictValues(verdict, detectorsOnly(screenLoad.screen));".replace("new Set<string>()", "new Map<string, WithheldReason>()"),
     "  const screened = verdict === undefined || !screenLoad.ok ? { problems: [], values: new Map<string, WithheldReason>() } : withheldVerdictValues(verdict, detectorsOnly(screenLoad.screen));"),
]

EQUIVALENT = {}

def run_tests():
    with tempfile.NamedTemporaryFile('r', suffix='.json', dir='/home/orca/.tmp/spec86', delete=False) as f:
        report = f.name
    proc = subprocess.run(['npx', 'vitest', 'run', *TESTS, '--reporter=json', f'--outputFile={report}'], cwd=WT, capture_output=True, text=True, timeout=900)
    failed = []
    try:
        data = json.load(open(report))
        for suite in data.get('testResults', []):
            for t in suite.get('assertionResults', []):
                if t.get('status') == 'failed':
                    msg = (t.get('failureMessages') or [''])[0].split('\n')[0][:300]
                    failed.append({'test': t.get('title'), 'message': msg})
            if suite.get('status') == 'failed' and not suite.get('assertionResults'):
                failed.append({'test': f"(suite) {suite.get('name', '').replace(WT + '/', '')}", 'message': (suite.get('message') or '').split('\n')[0][:300]})
    except Exception as e:  # noqa: BLE001
        failed.append({'test': '(no report)', 'message': str(e)[:300]})
    os.unlink(report)
    return proc.returncode, failed

def main():
    commit = subprocess.run(['git', 'rev-parse', 'HEAD'], cwd=WT, capture_output=True, text=True).stdout.strip()
    dirty = subprocess.run(['git', 'status', '--porcelain', '--untracked-files=no'], cwd=WT, capture_output=True, text=True).stdout.strip()
    if dirty:
        sys.exit('worktree has tracked changes; commit first')
    files = sorted({m[1] for m in MUTANTS} | set(TESTS))
    subject = {p: hashlib.sha256(open(os.path.join(WT, p), 'rb').read()).hexdigest() for p in files}
    for mid, path, old, new in MUTANTS:
        text = open(os.path.join(WT, path), encoding='utf-8').read()
        if text.count(old) != 1:
            sys.exit(f'{mid}: old fragment occurs {text.count(old)} times in {path}')
    if len(sys.argv) > 2 and sys.argv[2] == '--dry':
        print('fragments ok', len(MUTANTS)); return
    base_code, base_failed = run_tests()
    if base_code != 0:
        sys.exit(f'baseline fails: {base_failed[:3]}')
    out = []
    for mid, path, old, new in MUTANTS:
        full = os.path.join(WT, path)
        original = open(full, encoding='utf-8').read()
        try:
            open(full, 'w', encoding='utf-8').write(original.replace(old, new, 1))
            code, failed = run_tests()
        finally:
            open(full, 'w', encoding='utf-8').write(original)
        killed = code != 0
        out.append({'id': mid, 'file': path, 'old': old, 'new': new, 'killed': killed, 'failedTests': failed, **({'equivalent': EQUIVALENT[mid]} if mid in EQUIVALENT else {})})
        print(mid, 'killed' if killed else 'SURVIVED', len(failed), flush=True)
    assert subprocess.run(['git', 'status', '--porcelain', '--untracked-files=no'], cwd=WT, capture_output=True, text=True).stdout.strip() == ''
    record = {
        'format': 'mutation-run/1', 'bead': 'syzygy-3efd.35', 'date': '2026-11-29', 'ranAt': commit, 'subject': subject,
        'command': 'SYZYGY_POC_BROWSER=<chromium-1223> npx vitest run ' + ' '.join(TESTS) + ' --reporter=json',
        'round': int(os.environ.get('MUT_ROUND', '1')), 'method': 'round 3 is the record of this branch: rounds 1 and 2 ran before the branch was rebuilt on the .95 repair (its reason map), at commits no ref keeps; round 1 left two survivors (the quoted spelling never exercised, no unloadable-screen case), both closed by tests, and round 2 killed all 22. Each mutant replaces old with new once in the named file at ranAt, runs the three test files, and restores the file',
        'mutants': out, 'killed': sum(m['killed'] for m in out),
        'killedByAssertion': sum(1 for m in out if m['killed'] and any(f['message'].startswith('AssertionError') for f in m['failedTests'])),
        'total': len(out),
        'equivalent': sum(1 for m in out if 'equivalent' in m),
        'survivedNotEquivalent': [m['id'] for m in out if not m['killed'] and 'equivalent' not in m],
    }
    open(OUT, 'w', encoding='utf-8').write(json.dumps(record, indent=2, ensure_ascii=False) + '\n')

if __name__ == '__main__':
    main()
