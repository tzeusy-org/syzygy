#!/usr/bin/env python3
"""Mutation run for syzygy-3efd.62: each mutant replaces `old` with `new` exactly once, runs the command, restores the file."""
import hashlib, json, os, subprocess, sys, tempfile

WT = '/home/orca/orca/projects/syzygy/.worktrees/parallel-agents/syzygy-3efd.62'
OUT = sys.argv[1]
TESTS = ['packages/polaris-dossier/src/html-figures.test.ts', 'apps/three-surface-poc/src/polaris-generation/html-figures.browser.test.ts', 'packages/polaris-dossier/src/hero-regions.test.ts', 'packages/polaris-dossier/src/brief.test.ts', 'packages/polaris-dossier/src/draft-schema.test.ts']
HF = 'packages/polaris-dossier/src/html-figures.ts'
CD = 'packages/polaris-dossier/src/check-derive.ts'
CK = 'packages/polaris-dossier/src/check.ts'
RD = 'packages/polaris-dossier/src/render.ts'
RR = 'packages/polaris-dossier/src/review-reach.ts'
DS = 'packages/polaris-dossier/src/draft-schema.ts'
FF = 'packages/polaris-dossier/src/figure-fit.ts'
FP = 'packages/polaris-dossier/src/figure-plan.ts'
BR = 'packages/polaris-dossier/src/brief.ts'
SITE = 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts'
TOK = 'apps/three-surface-poc/src/polaris-generation/dossier-style-tokens.ts'
METHOD = ('Round 3 covers the code changed to align with the 2.64 review repairs (R-FIGKINDS-SPEC-1): the claim-text `when`, the list roles, the '
          'table name, the brief paragraph and the figure-matrix place before the identity screening. '
          'Each mutant replaces old with new once in the named file at ranAt, runs the five test files (the browser test with the Chromium named '
          'in command), and restores the file')
MUTANTS = [
    ('ds-when-short-label', DS, "when: text, label: text", "when: presentationLabel, label: text"),
    ('cd-when-short-label-rules', CD, "  subsectionsOf(doc, (subsection, at) => { if (typeof subsection['title'] === 'string') out.push({ at: `${at}.title`, value: subsection['title'] }); });\n",
     "  subsectionsOf(doc, (subsection, at) => { if (typeof subsection['title'] === 'string') out.push({ at: `${at}.title`, value: subsection['title'] }); });\n"
     "  list(doc['diagrams']).forEach((d, i) => { if (isRecord(d)) list(d['events']).forEach((e, j) => { if (isRecord(e) && typeof e['when'] === 'string') out.push({ at: `$.diagrams[${i}].events[${j}].when`, value: e['when'] }); }); });\n"),
    ('site-record-stack-role', SITE, 'form = `<ol class="figure-${figure.kind}" role="list">', 'form = `<ol class="figure-${figure.kind}">'),
    ('site-timeline-role', SITE, 'form = `<ol class="figure-timeline" role="list">', 'form = `<ol class="figure-timeline">'),
    ('site-table-unnamed', SITE, "${local === undefined ? '' : ` aria-labelledby=\"diagram-title-${index}\"`}><thead", "><thead"),
    ('site-table-misnamed', SITE, ' aria-labelledby="diagram-title-${index}"`}><thead', ' aria-labelledby="diagram-title-${index + 1}"`}><thead'),
    ('ck-matrix-first', CK, "isRecord(walked)) findings.push(...htmlFigureFindings(", "isRecord(walked)) findings.unshift(...htmlFigureFindings("),
    ('br-when-short-label', BR, "each also with `when`, such as `2024-03` or `v2.0`, which is part of the event\\'s claim, so its citations must support it as they support its label.",
     "each also with `when`, a short label such as `2024-03` or `v2.0`."),
    ('css-wrap-dropped', SITE, "var(--font-mono);overflow-wrap:anywhere;margin:${tokens.spacing.small}", "var(--font-mono);margin:${tokens.spacing.small}"),
    ('tok-threshold-one-less', TOK, "matrixBlocks: '480px',", "matrixBlocks: '479px',"),
    ('tok-threshold-one-more', TOK, "matrixBlocks: '480px',", "matrixBlocks: '481px',"),
]

EQUIVALENT = {}

def run_tests():
    with tempfile.NamedTemporaryFile('r', suffix='.json', dir='/home/orca/.tmp/code84', delete=False) as f:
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
        'format': 'mutation-run/1', 'bead': 'syzygy-3efd.62', 'date': '2026-11-29', 'ranAt': commit, 'subject': subject,
        'command': 'SYZYGY_POC_BROWSER=<chromium-1223> npx vitest run ' + ' '.join(TESTS) + ' --reporter=json',
        'round': 3, 'method': METHOD,
        'mutants': out, 'killed': sum(m['killed'] for m in out),
        'killedByAssertion': sum(1 for m in out if m['killed'] and any(f['message'].startswith('AssertionError') for f in m['failedTests'])),
        'total': len(out),
        'equivalent': sum(1 for m in out if 'equivalent' in m),
        'survivedNotEquivalent': [m['id'] for m in out if not m['killed'] and 'equivalent' not in m],
    }
    open(OUT, 'w', encoding='utf-8').write(json.dumps(record, indent=2, ensure_ascii=False) + '\n')

if __name__ == '__main__':
    main()
