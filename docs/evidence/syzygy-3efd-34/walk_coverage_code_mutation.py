#!/usr/bin/env python3
"""Mutation run for syzygy-3efd.34: each mutant replaces `old` with `new` exactly once, runs the command, restores the file."""
import hashlib, json, os, subprocess, sys, tempfile

WT = '/home/orca/orca/projects/syzygy/.worktrees/parallel-agents/syzygy-3efd.34'
OUT = sys.argv[1]
COV = 'packages/polaris-dossier/src/walk-coverage.ts'
CHK = 'packages/polaris-dossier/src/check.ts'
CSS = 'apps/three-surface-poc/src/polaris-generation/dossier-walk.ts'
SITE = 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts'
LAY = 'apps/three-surface-poc/src/polaris-generation/diagram-layout.ts'
TESTS = ['packages/polaris-dossier/src/walk-coverage.test.ts', 'packages/polaris-dossier/src/walk.test.ts',
         'apps/three-surface-poc/src/polaris-generation/dossier-walk.test.ts', 'apps/three-surface-poc/src/polaris-generation/walk.browser.test.ts',
         'apps/three-surface-poc/src/polaris-generation/dossier-render-provider-golden.test.ts']
MUTANTS = [
    ('cov-form-ignored', COV, "!hasWalkForm(doc['schemaVersion']) || ", ""),
    ('cov-schema-finding-ignored', COV, " || findings.some((finding) => finding.kind === 'schema')", ""),
    ('cov-walk-finding-ignored', COV, "    if (findings.some((finding) => under(finding.at, at))) continue;\n", ""),
    ('cov-under-bare-prefix', COV, "at === walkAt || at.startsWith(`${walkAt}.`)", "at.startsWith(walkAt) || at.startsWith(`${walkAt}.`)"),
    ('cov-under-dot-dropped', COV, " || at.startsWith(`${walkAt}.`)", ""),
    ('cov-graph-kind-ignored', COV, " || !GRAPH_KINDS.has(diagram['kind'])", ""),
    ('cov-steps-off-by-one', COV, "steps: read.steps.length,", "steps: read.steps.length + 1,"),
    ('cov-base-not-added', COV, "drawn + shownOf(base, map).length", "drawn"),
    ('cov-base-all-elements', COV, "shownOf(base, map).length", "map.elements.length"),
    ('cov-unknown-as-zero', COV, "map === undefined ? null :", "map === undefined ? 0 :"),
    ('cov-unknown-as-drawn', COV, "map === undefined ? null :", "map === undefined ? drawn :"),
    ('chk-member-dropped', CHK, "    ...(coverageOfWalks === undefined ? {} : { walkCoverage: coverageOfWalks }),\n", ""),
    ('chk-failure-propagates', CHK, "} catch { coverageOfWalks = undefined; }", "} catch (error) { throw error; }"),
    ('chk-findings-unpassed', CHK, "computeWalkCoverage(walked, findings,", "computeWalkCoverage(walked, [],"),
    ('css-forward-dropped', CSS, "{outline:${tokens.line.emphasis} dashed var(--ink);outline-offset:${tokens.line.focus}}`\n  + 'figure:has(.walk-node", "{outline:none}`\n  + 'figure:has(.walk-node"),
    ('css-reverse-dropped', CSS, "{outline:${tokens.line.emphasis} dashed var(--ink);outline-offset:${tokens.line.focus}}`;", "{outline:none}`;"),
    ('css-focus-dropped', CSS, "figure:has(.figure-walk>li:nth-child(1):is(:hover,:focus-within))", "figure:has(.figure-walk>li:nth-child(1):is(:hover))"),
    ('css-pairing-shifted', CSS, '.walk-node[id$="-2"],', '.walk-node[id$="-3"],'),
    ('css-edge-hover-dropped', CSS, "  + `.walk-edge:hover,.walk-edge:focus-within{outline:${tokens.line.emphasis} solid var(--accent)}`\n", "\n"),
    ('css-edge-pointer-none', CSS, ".walk-edge{position:absolute;box-sizing:border-box;pointer-events:auto;", ".walk-edge{position:absolute;box-sizing:border-box;pointer-events:none;"),
    ('css-box-focus-widened', CSS, ',.walk-node[id$="-1"]>.walk-source:focus)', ',.walk-node[id$="-1"]:focus-within)'),
    ('css-box-focus-dropped', CSS, ',.walk-node[id$="-1"]>.walk-source:focus)', ')'),
    ('site-edges-dropped', SITE, "<div class=\"walk-layer\">${boxes}${edgeBoxes}</div>", "<div class=\"walk-layer\">${boxes}</div>"),
    ('site-edges-first', SITE, "<div class=\"walk-layer\">${boxes}${edgeBoxes}</div>", "<div class=\"walk-layer\">${edgeBoxes}${boxes}</div>"),
    ('site-held-edge-boxed', SITE, " || held(e.id) !== undefined || first === undefined", " || first === undefined"),
    ('site-base-edge-boxed', SITE, "if (isBase(e.id) || held(e.id)", "if (held(e.id)"),
    ('site-edge-line-fragment-dropped', SITE, "href(from, target, lineFragment(first, local?.citationLines?.get(e.id)?.get(first)))", "href(from, target, lineFragment(first, undefined))"),
    ('site-edge-label-ends-swapped', SITE, "${nodes.get(e.from)!.label} → ${nodes.get(e.to)!.label}", "${nodes.get(e.to)!.label} → ${nodes.get(e.from)!.label}"),
    ('lay-box-centre-not-corner', LAY, "x: num(x - width / 2), y: num(y - height / 2)", "x: num(x), y: num(y)"),
    ('lay-box-spacing-default', SITE, "diagramEdgeLabelBoxes(d, READABLE_SPACING, decorate)", "diagramEdgeLabelBoxes(d, undefined, decorate)"),
]

EQUIVALENT = {
    'site-base-edge-boxed': 'a base edge is a `contains` fact\'s edge, which the view expansion builds with `citations: []` (system-model.ts, BASE_BASIS), so its first citation is undefined and the next guard gives it no box; a base element is no edge',
    'cov-graph-kind-ignored': 'a walk whose figure is not of a graph kind always carries a walk finding at its figure (REQ-034 2.40), so check skips it first; called directly, the unit test covers it only through the missing-figure branch, recorded here if it survives',
}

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
        'format': 'mutation-run/1', 'bead': 'syzygy-3efd.34', 'date': '2026-11-29', 'ranAt': commit, 'subject': subject,
        'command': 'SYZYGY_POC_BROWSER=<chromium-1223> npx vitest run ' + ' '.join(TESTS) + ' --reporter=json',
        'round': 3, 'method': 'round 3 runs at the R-WALKCOV-SPEC-1 repairs: the box-to-item focus narrowed to the walk-source link (two mutants added for it) and a seam that makes walk coverage throw; each mutant replaces old with new exactly once in file, runs the five test files (the browser tier among them) and restores the file; killed means the run exited non-zero',
        'mutants': out, 'killed': sum(m['killed'] for m in out),
        'killedByAssertion': sum(1 for m in out if m['killed'] and any(f['message'].startswith('AssertionError') for f in m['failedTests'])),
        'total': len(out),
        'equivalent': sum(1 for m in out if 'equivalent' in m),
        'survivedNotEquivalent': [m['id'] for m in out if not m['killed'] and 'equivalent' not in m],
    }
    open(OUT, 'w', encoding='utf-8').write(json.dumps(record, indent=2, ensure_ascii=False) + '\n')

if __name__ == '__main__':
    main()
