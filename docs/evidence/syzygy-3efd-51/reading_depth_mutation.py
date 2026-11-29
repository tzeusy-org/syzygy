#!/usr/bin/env python3
"""Mutation run for syzygy-3efd.51 (reading depth, REQ-polaris-generation-034 version 2.65): each mutant replaces `old` with `new`
exactly once, runs the command, restores the file."""
import hashlib, json, os, subprocess, sys, tempfile

WT = '/home/orca/orca/projects/syzygy/.worktrees/parallel-agents/syzygy-3efd.51'
OUT = sys.argv[1]
TESTS = ['apps/three-surface-poc/src/polaris-generation/dossier-depth.test.ts', 'apps/three-surface-poc/src/polaris-generation/depth.browser.test.ts',
         'packages/polaris-dossier/src/reading-depth.test.ts', 'packages/polaris-dossier/src/reading-ledger.test.ts', 'packages/polaris-dossier/src/brief.test.ts',
         'packages/polaris-dossier/src/draft-schema.test.ts']
SITE = 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts'
RL = 'packages/polaris-dossier/src/reading-ledger.ts'
RD = 'packages/polaris-dossier/src/render.ts'
DS = 'packages/polaris-dossier/src/draft-schema.ts'
BR = 'packages/polaris-dossier/src/brief.ts'
METHOD = ('Each mutant replaces old with new once in the named file at ranAt, runs the six test files (the browser test with the Chromium named '
          'in command), and restores the file')
MUTANTS = [
    ('ds-depth-any-version', DS, "export const hasDepthForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V21;", "export const hasDepthForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V21 || version === LOCAL_DRAFT_SCHEMA_VERSION_V20;"),
    ('ds-v21-not-html', DS, "version === LOCAL_DRAFT_SCHEMA_VERSION_V20 || hasDepthForm(version);", "version === LOCAL_DRAFT_SCHEMA_VERSION_V20;"),
    ('ds-v21-unlisted', DS, "LOCAL_DRAFT_SCHEMA_VERSION_V20, LOCAL_DRAFT_SCHEMA_VERSION_V21] as const);", "LOCAL_DRAFT_SCHEMA_VERSION_V20] as const);"),
    ('ds-issues-v20', DS, "export const LOCAL_DRAFT_SCHEMA_VERSION = LOCAL_DRAFT_SCHEMA_VERSION_V21;", "export const LOCAL_DRAFT_SCHEMA_VERSION = LOCAL_DRAFT_SCHEMA_VERSION_V20;"),
    ('br-paragraph-dropped', BR, "    DEPTH_PARAGRAPH,\n    '',\n", ""),
    ('br-version-v28', BR, "export const BRIEF_VERSION = 'polaris-dossier-brief-v29';", "export const BRIEF_VERSION = 'polaris-dossier-brief-v28';"),
    ('rd-flag-dropped', RD, "...(hasDepthForm(doc['schemaVersion']) ? { readingDepth: true as const } : {}),", "...({}),"),
    ('site-ungated', SITE, "      if (local?.readingDepth !== true) return markup;\n", ""),
    ('site-no-promotion', SITE, "const depth = notified || holdsUnknown(part, markup) ? 1 : place;", "const depth = place;"),
    ('site-unknown-not-promoted', SITE, "const depth = notified || holdsUnknown(part, markup) ? 1 : place;", "const depth = notified ? 1 : place;"),
    ('site-notice-not-promoted', SITE, "const depth = notified || holdsUnknown(part, markup) ? 1 : place;", "const depth = holdsUnknown(part, markup) ? 1 : place;"),
    ('site-notice-unflagged', SITE, "? depthOf('figures', 2, diagram(from, d, i), d.disposition.kind !== 'produced') : '').join('');", "? depthOf('figures', 2, diagram(from, d, i)) : '').join('');"),
    ('site-figures-depth-3', SITE, "? depthOf('figures', 2, diagram(from, d, i)", "? depthOf('figures', 3, diagram(from, d, i)"),
    ('site-figures-unwrapped', SITE, "? depthOf('figures', 2, diagram(from, d, i), d.disposition.kind !== 'produced') : '').join('');", "? diagram(from, d, i) : '').join('');"),
    ('site-first-at-2', SITE, "depthOf('blocks', k === 0 ? 1 : 2, block(from, b))", "depthOf('blocks', 2, block(from, b))"),
    ('site-others-at-1', SITE, "depthOf('blocks', k === 0 ? 1 : 2, block(from, b))", "depthOf('blocks', 1, block(from, b))"),
    ('site-subsection-at-2', SITE, "depthOf('blocks', 3, block(from, b))", "depthOf('blocks', 2, block(from, b))"),
    ('site-subsection-unwrapped', SITE, "${sub.paragraphs.map(b => depthOf('blocks', 3, block(from, b))).join('')}", "${sub.paragraphs.map(b => block(from, b)).join('')}"),
    # The #1083 review's repairs (N1 to N5): the reviewer's surviving mutants M1 and M4, and the three promotion paths added.
    ('site-callout-wrapped', SITE, "(worthKnowingIds.has(b.id) ? '' : depthOf('blocks', k === 0 ? 1 : 2, block(from, b)))", "(worthKnowingIds.has(b.id) ? depthOf('blocks', 1, '') : depthOf('blocks', k === 0 ? 1 : 2, block(from, b)))"),
    ('site-notice-omitted-only', SITE, "d.disposition.kind !== 'produced') : '').join('');", "d.disposition.kind === 'omitted') : '').join('');"),
    ('site-drawn-unknown-ignored', SITE, "  || (part === 'figures' && DRAWN_UNKNOWN.test(markup));", ";"),
    ('site-drawn-unknown-blocks-too', SITE, "  || (part === 'figures' && DRAWN_UNKNOWN.test(markup));", "  || DRAWN_UNKNOWN.test(markup);"),
    ('site-framing-ignored', SITE, "  || [...withheldFraming].some(id => markup.includes(` data-non-normative=\"${id}\"`))\n", ""),
    ('site-framing-every-non-normative', SITE, "b.marking === 'non-normative' && b.secretMatched === true ? [id] : []", "b.marking === 'non-normative' ? [id] : []"),
    ('site-term-pop-promotes', SITE, "  markup.includes('data-epistemic=\"unknown\"')\n", "  markup.includes('data-epistemic=\"unknown\"') || markup.includes('class=\"term-pop\"')\n"),
    ('site-figure-counted-as-block', SITE, "? depthOf('figures', 2,", "? depthOf('blocks', 2,"),
    ('site-tally-unplaced', SITE, "      tally[part][depth - 1]! += 1;\n", ""),
    ('site-legend-always', SITE, "  if (tally === undefined) return READING_LEGEND;\n", "  if (tally === undefined) return READING_LEGEND.replace('<span id=\"evidence-view\"></span>', '<span id=\"evidence-view\"></span><span id=\"depth-1\"></span>');\n"),
    ('site-b1-depth3-only', SITE, "state(1, b[1]! + b[2]!, f[1]! + f[2]!, '30-second')", "state(1, b[2]!, f[1]! + f[2]!, '30-second')"),
    ('site-f1-zero', SITE, "state(1, b[1]! + b[2]!, f[1]! + f[2]!, '30-second')", "state(1, b[1]! + b[2]!, f[2]!, '30-second')"),
    ('site-b2-depth2', SITE, "state(2, b[2]!, f[2]!, '5-minute')", "state(2, b[1]! + b[2]!, f[2]!, '5-minute')"),
    ('site-singular-dropped', SITE, "const depthCount = (n: number, one: string): string => (n === 1 ? `1 ${one}` : `${n} ${one}s`);", "const depthCount = (n: number, one: string): string => `${n} ${one}s`;"),
    ('site-switch-after-legend', SITE, "return READING_LEGEND.replace(at, `${at}${switcher}`);", "return READING_LEGEND.replace('<ul>', `${switcher}<ul>`);"),
    ('site-css-unflagged', SITE, "${depthPages.has(path) ? DEPTH_CSS : ''}", "${''}"),
    ('site-css-everywhere', SITE, "${depthPages.has(path) ? DEPTH_CSS : ''}", "${DEPTH_CSS}"),
    ('css-state-shown', SITE, "export const DEPTH_CSS = '.depth-state{display:none}main:has", "export const DEPTH_CSS = 'main:has"),
    ('css-depth1-keeps-3', SITE, "main:has(#depth-1:target) [data-depth=\"2\"],main:has(#depth-1:target) [data-depth=\"3\"],", "main:has(#depth-1:target) [data-depth=\"2\"],"),
    ('css-depth2-hides-2', SITE, ",main:has(#depth-2:target) [data-depth=\"3\"]{display:none}", ",main:has(#depth-2:target) [data-depth=\"2\"],main:has(#depth-2:target) [data-depth=\"3\"]{display:none}"),
    ('css-no-outline', SITE, "{outline:${tokens.line.focus} solid currentColor;outline-offset:${tokens.line.focus}}`", "{}`"),
    ('css-print-dropped', SITE, "  + '@media print{.depth{display:block!important}.depth-state{display:none!important}}';", "  + '';"),
    ('css-print-state-shown', SITE, "@media print{.depth{display:block!important}.depth-state{display:none!important}}", "@media print{.depth{display:block!important}}"),
    ('rl-depths-always', RL, "  const withDepths = hasDepthForm(doc['schemaVersion']);", "  const withDepths = true;"),
    ('rl-depths-never', RL, "  const withDepths = hasDepthForm(doc['schemaVersion']);", "  const withDepths = false;"),
    ('rl-not-cumulative', RL, "[one, one + two, one + two + three]", "[one, two, three]"),
    ('rl-depths-after-figures', RL, "readingMinutes: minutes(this.proseWords), ...(withDepths ? { depths } : {}), figures: this.figures,", "readingMinutes: minutes(this.proseWords), figures: this.figures, ...(withDepths ? { depths } : {}),"),
    ('rl-first-not-lifted', RL, "const lifted = k === 0 || holdsUnknown(entry)", "const lifted = holdsUnknown(entry)"),
    ('rl-unknown-not-lifted', RL, "const lifted = k === 0 || holdsUnknown(entry) || ", "const lifted = k === 0 || "),
    ('rl-worth-not-lifted', RL, " || (isRecord(entry) && entry[WORTH_KNOWING_FIELD] === true);", ";"),
    ('rl-child-unread', RL, "\n  || list(entry['children']).some((child) => isRecord(child) && child['label'] === 'unknown'));", ");"),
    ('rl-answer-at-3', RL, "    out[0] += proseWords(subsection['answer']);", "    out[2] += proseWords(subsection['answer']);"),
    ('rl-subsection-unknown-at-3', RL, "out[holdsUnknown(entry) ? 0 : 2] += proseWords(entry);", "out[2] += proseWords(entry);"),
    ('rl-subsection-at-2', RL, "out[holdsUnknown(entry) ? 0 : 2] += proseWords(entry);", "out[holdsUnknown(entry) ? 0 : 1] += proseWords(entry);"),
    ('rl-dive-at-3', RL, "const words: [number, number, number] = [containerProseWords(doc, dive, 'deepDives'), 0, 0];", "const words: [number, number, number] = [0, 0, containerProseWords(doc, dive, 'deepDives')];"),
    ('rl-overview-at-2', RL, "const words: [number, number, number] = [proseWords(block), 0, 0];", "const words: [number, number, number] = [0, proseWords(block), 0];"),
    ('rl-compare-keeps-depths', RL, "before: { ...numbers(before.draft), unplacedUnits: before.draft.unplacedUnits }, after: { ...numbers(after.draft), unplacedUnits: after.draft.unplacedUnits },", "before: before.draft, after: after.draft,"),
]

EQUIVALENT = {
    'site-switch-after-legend': 'the reading legend holds its evidence-view span immediately before its first <ul>, so the switch inserted after the span and the switch inserted before that <ul> are the same bytes on every page',
}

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
        'format': 'mutation-run/1', 'bead': 'syzygy-3efd.51', 'date': '2026-11-29', 'ranAt': commit, 'subject': subject,
        'command': 'SYZYGY_POC_BROWSER=<chromium-1223> npx vitest run ' + ' '.join(TESTS) + ' --reporter=json',
        'round': int(os.environ.get('MUT_ROUND', '1')), 'method': METHOD,
        'mutants': out, 'killed': sum(m['killed'] for m in out),
        'killedByAssertion': sum(1 for m in out if m['killed'] and any(f['message'].startswith('AssertionError') for f in m['failedTests'])),
        'total': len(out),
        'equivalent': sum(1 for m in out if 'equivalent' in m),
        'survivedNotEquivalent': [m['id'] for m in out if not m['killed'] and 'equivalent' not in m],
    }
    open(OUT, 'w', encoding='utf-8').write(json.dumps(record, indent=2, ensure_ascii=False) + '\n')

if __name__ == '__main__':
    main()
