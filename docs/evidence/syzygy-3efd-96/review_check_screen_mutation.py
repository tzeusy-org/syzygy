#!/usr/bin/env python3
"""Mutation run for syzygy-3efd.96: each mutant replaces `old` with `new` exactly once, runs the command, restores the file."""
import hashlib, json, os, subprocess, sys, tempfile

WT = '/home/orca/orca/projects/syzygy/.worktrees/parallel-agents/syzygy-3efd.96'
OUT = sys.argv[1]
VS = 'packages/polaris-dossier/src/verdict-screen.ts'
RV = 'packages/polaris-dossier/src/review.ts'
WS = 'packages/polaris-dossier/src/waiting-sessions.ts'
TESTS = ['packages/polaris-dossier/src/verdict-screen.test.ts', 'packages/polaris-dossier/src/review.test.ts', 'packages/polaris-dossier/src/render.test.ts', 'packages/polaris-dossier/src/waiting-sessions.test.ts']
MUTANTS = [
    ('detector-throw-admitted', VS, "} catch { return 'undecided'; }", "} catch { return 'admitted'; }"),
    ('detector-polarity', VS, "screen.screenBody(value) === 'secret-detector-match' ? 'matched' : 'admitted'", "screen.screenBody(value) === 'secret-detector-match' ? 'admitted' : 'matched'"),
    ('detector-undecided-matched', VS, "} catch { return 'undecided'; }", "} catch { return 'matched'; }"),
    ('prose-unscreened', VS, "    if (typeof value === 'string') {\n", "    if (typeof value === 'string' && !/\\.(reason|message)$/u.test(at)) {\n"),
    ('enum-unscreened', VS, "    if (typeof value === 'string') {\n", "    if (typeof value === 'string' && !/\\.(schemaVersion|readiness|accuracy|disposition|verdict|severity|subject)$/u.test(at)) {\n"),
    ('unknown-member-unscreened', VS, "    if (typeof value === 'string') {\n", "    if (typeof value === 'string' && !/^\\$\\.notes$/u.test(at)) {\n"),
    ('keys-unscreened', VS, "        if (clear(key)) kept.push(key);\n        else problems.push({ kind: 'schema', at, detail: VERDICT_WITHHELD_MEMBER_DETAIL });\n", "        kept.push(key);\n"),
    ('withheld-key-read', VS, "stack.push({ value: (value as Record<string, unknown>)[kept[k]!], at: `${at}.${kept[k]}` });", "stack.push({ value: (value as Record<string, unknown>)[Object.keys(value)[k]!], at: `${at}.${Object.keys(value)[k]}` });"),
    ('lists-unread', VS, "      for (let i = value.length - 1; i >= 0; i--) stack.push({ value: value[i], at: `${at}[${i}]` });\n", ""),
    ('values-not-recorded', VS, "    if (answer !== 'admitted') values.set(value, answer);\n", ""),
    ('value-problem-dropped', VS, "      if (!clear(value)) problems.push({ kind: 'schema', at, detail: VERDICT_WITHHELD_DETAIL });\n", "      clear(value);\n"),
    ('reverse-order', VS, "for (let i = value.length - 1; i >= 0; i--) stack.push", "for (let i = 0; i < value.length; i++) stack.push"),
    ('no-memo', VS, "if (answer === undefined) { answer = admits(value); seen.set(value, answer); }", "{ answer = admits(value); seen.set(value, answer); }"),
    ('placeholder-carries-nothing-else', VS, "Syzygy keeps none of its bytes' }", "Syzygy keeps none of its bytes', at: 'x' }"),
    ('rc-problems-not-added', RV, "  for (const problem of screened.problems) problems.push(problem);\n", ""),
    ('rc-problems-unscrubbed', RV, "  const shown = withheld.size === 0 ? problems : problems.map(", "  const shown = problems; void problems.map("),
    ('rc-problem-path-unscrubbed', RV, "at: withoutWithheldIdentities(problem.at, withheld), ", ""),
    ('rc-session-kept', RV, "kept('sessionId', declaredSessionId(verdict))", "declaredSessionId(verdict)"),
    ('rc-digest-kept', RV, "const named = kept('packetSha256', verdict", "const named = ((_m: string, v: string | null) => v)('packetSha256', verdict"),
    ('rc-unread-member-kept', RV, " || withheld.has(member) ? null : value", " ? null : value"),
    ('rc-frozen-raw', RV, "fs.writeFileSync(path.join(run, frozen), frozenBytes,", "fs.writeFileSync(path.join(run, frozen), bytes,"),
    ('rc-frozen-digest-raw', RV, "sha256: sha256(frozenBytes), bytes: frozenBytes.byteLength", "sha256: sha256(bytes), bytes: bytes.byteLength"),
    ('rc-frozen-always-placeholder', RV, "const frozenBytes = withheld.size === 0 && !textWithheld ? bytes :", "const frozenBytes = verdict === undefined ? bytes :"),
    ('rc-screen-load-ignored', RV, "  if (!screenLoad.ok) return refuse('screen', `the screen cannot be loaded, so no verdict is checked: ${screenLoad.why}`, undefined, run);\n  // A verdict", "  // A verdict"),
    # Round 5 (review R-VERDICTSCR-SPEC-1 findings 1 and 2): the text screen and the await --submit --stdin screen.
    ('rc-text-unscreened', RV, "problems: withheldVerdictText(bytes, admit)", "problems: [] as ReviewProblem[]"),
    ('rc-text-frozen-raw', RV, "withheld.size === 0 && !textWithheld ? bytes", "withheld.size === 0 ? bytes"),
    ('text-nonutf8-admitted', VS, "return text !== undefined && admits(text) === 'admitted' ? []", "return text === undefined || admits(text) === 'admitted' ? []"),
    ('text-undecided-admitted', VS, "return text !== undefined && admits(text) === 'admitted' ? []", "return text !== undefined && admits(text) !== 'matched' ? []"),
    ('submission-text-skipped', VS, "return withheldVerdictText(bytes, admits).length > 0 || ", "return "),
    ('submission-values-skipped', VS, " || withheldVerdictValues(value, admits).values.size > 0;", ";"),
    ('await-unscreened', WS, "const withheld = admits !== undefined && withheldVerdictSubmission(bytes, value, admits);", "const withheld = false && withheldVerdictSubmission(bytes, value, admits!);"),
    ('await-writes-bytes', WS, "fs.writeFileSync(pending, written,", "fs.writeFileSync(pending, bytes,"),
    ('await-withheld-checked', WS, "      if (stdinRefusal === 'withheld') return refuse('screen', AWAIT_WITHHELD_REASON);\n", ""),
    ('await-screen-load-ignored', WS, "        if (!screenLoad.ok) return refuse('screen', `the screen cannot be loaded, so nothing is written: ${screenLoad.why}`);\n        admits = detectorsOnly(screenLoad.screen);", "        if (screenLoad.ok) admits = detectorsOnly(screenLoad.screen);"),
    ('await-review-unscreened', WS, "      if (role.role === 'review') {\n        const screenLoad", "      if (role.role !== 'review') {\n        const screenLoad"),
]

EQUIVALENT = {}

METHOD = ('round 5 follows spec review R-VERDICTSCR-SPEC-1 findings 1 and 2: the round 4 mutants (the R96 repair) are kept, two with their old '
          'fragments moved to the repaired lines, and eleven are added over the text screen of a verdict that is not one bounded JSON object '
          'and the await --submit --stdin screen, with waiting-sessions.test.ts added to the tests. Round 4 '
          '(review-check-screen-mutation-r4-2026-11-29.json) is the record of the code before. Each mutant replaces old with new once in the '
          'named file at ranAt, runs the four test files, and restores the file')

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
        'format': 'mutation-run/1', 'bead': 'syzygy-3efd.96', 'date': '2026-11-29', 'ranAt': commit, 'subject': subject,
        'command': 'SYZYGY_POC_BROWSER=<chromium-1223> npx vitest run ' + ' '.join(TESTS) + ' --reporter=json',
        'round': int(os.environ.get('MUT_ROUND', '5')), 'method': METHOD,
        'mutants': out, 'killed': sum(m['killed'] for m in out),
        'killedByAssertion': sum(1 for m in out if m['killed'] and any(f['message'].startswith('AssertionError') for f in m['failedTests'])),
        'total': len(out),
        'equivalent': sum(1 for m in out if 'equivalent' in m),
        'survivedNotEquivalent': [m['id'] for m in out if not m['killed'] and 'equivalent' not in m],
    }
    open(OUT, 'w', encoding='utf-8').write(json.dumps(record, indent=2, ensure_ascii=False) + '\n')

if __name__ == '__main__':
    main()
