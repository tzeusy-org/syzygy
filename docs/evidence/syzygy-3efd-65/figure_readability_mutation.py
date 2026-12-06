#!/usr/bin/env python3
"""Mutation run for syzygy-3efd.65 (the figure readability round trip's offline steps): each mutant replaces `old` with `new`
exactly once, runs the command, restores the file. The browser-tier test needs SYZYGY_POC_BROWSER in the environment."""
import hashlib, json, os, subprocess, sys, tempfile

WT = '/home/orca/orca/projects/syzygy/.worktrees/parallel-agents/syzygy-3efd.65'
OUT = sys.argv[1]
TESTS = ['packages/polaris-dossier/src/figure-readability.test.ts', 'apps/three-surface-poc/src/polaris-generation/figure-snapshot.test.ts',
         'apps/three-surface-poc/src/polaris-generation/figure-snapshot.browser.test.ts',
         'apps/three-surface-poc/src/polaris-generation/figure-fixture-guard.test.ts',
         'apps/three-surface-poc/src/polaris-generation/figure-fixture-guard.integration.test.ts']
GR = 'packages/polaris-dossier/src/figure-readability.ts'
SN = 'apps/three-surface-poc/src/polaris-generation/figure-snapshot.ts'
CDP = 'apps/three-surface-poc/src/cdp-browser.ts'
FG = 'scripts/figure_fixture_guard.mjs'
SC = 'scripts/render_figure_pngs.mjs'
METHOD = 'Each mutant replaces old with new once in the named file at ranAt, runs the listed test files, and restores the file'
MUTANTS = [
    # The grader.
    ('gr-fold-no-case', GR, "label.normalize('NFKC').toLowerCase().replace(", "label.normalize('NFKC').replace("),
    ('gr-fold-no-nfkc', GR, "label.normalize('NFKC').toLowerCase()", "label.toLowerCase()"),
    ('gr-fold-no-space', GR, ".replace(/\\s+/gu, ' ').trim();", ".trim();"),
    ('gr-fold-no-trim', GR, ".replace(/\\s+/gu, ' ').trim();", ".replace(/\\s+/gu, ' ');"),
    ('gr-pair-undirected', GR, "const pair = (from: string, to: string): string => `${fold(from)} -> ${fold(to)}`;", "const pair = (from: string, to: string): string => [fold(from), fold(to)].sort().join(' -> ');"),
    ('gr-ratio-zero', GR, "return of === 0 ? { value: null, matched: 0, of: 0, unknown } : ", "return of === 0 ? { value: 0, matched: 0, of: 0 } as Ratio : "),
    ('gr-precision-over-drawn', GR, "precision: ratio(matched, transcribed.size, 'nothing-transcribed'),", "precision: ratio(matched, drawn.size, 'nothing-transcribed'),"),
    ('gr-recall-over-written', GR, "recall: ratio(matched, drawn.size, 'nothing-drawn'),", "recall: ratio(matched, transcribed.size, 'nothing-drawn'),"),
    ('gr-extra-unsorted', GR, "extra: [...transcribed].filter((item) => !drawn.has(item)).sort(byCodeUnit),", "extra: [...transcribed].filter((item) => !drawn.has(item)),"),
    ('gr-missing-empty', GR, "missing: [...drawn].filter((item) => !transcribed.has(item)).sort(byCodeUnit),", "missing: [],"),
    ('gr-label-empty-ok', GR, "typeof value === 'string' && fold(value).length > 0 && value.length <= LABEL_MAX;", "typeof value === 'string' && value.length <= LABEL_MAX;"),
    ('gr-items-unbounded', GR, "Array.isArray(value) && value.length <= ITEMS_MAX;", "Array.isArray(value);"),
    ('gr-format-unchecked', GR, "  if (value['format'] !== FIGURE_MODEL_FORMAT) out.push(`model: format is not ${FIGURE_MODEL_FORMAT}`);\n", ""),
    ('gr-figure-unchecked', GR, "  if (!isLabel(value['figure'])) out.push('model: figure is not a label');\n", ""),
    ('gr-model-image-case', GR, "const SHA256 = /^[0-9a-f]{64}$/u;", "const SHA256 = /^[0-9a-fA-F]{64}$/u;"),
    ('gr-shared-label-ok', GR, "  if (folded.size !== ids.size) out.push('model: two boxes share a label, so an arrow cannot be read back to one of them');\n", ""),
    ('gr-shared-id-ok', GR, "  if (ids.size !== boxes.length) out.push('model: two boxes share an id');\n", ""),
    ('gr-arrow-end-any', GR, "&& typeof arrow['from'] === 'string' && ids.has(arrow['from']) && typeof arrow['to'] === 'string' && ids.has(arrow['to']))) {", "&& typeof arrow['from'] === 'string' && typeof arrow['to'] === 'string')) {"),
    ('gr-session-model-any', GR, " || (session['reader'] === 'human') !== (session['model'] === null)) {", ") {"),
    ('gr-tr-boxes-any', GR, "  if (!isList(value['boxes']) || !value['boxes'].every(isLabel)) out.push", "  if (!isList(value['boxes'])) out.push"),
    ('gr-tr-arrows-any', GR, "!value['arrows'].every((arrow) => isRecord(arrow) && isLabel(arrow['from']) && isLabel(arrow['to']))", "false"),
    ('gr-other-image-ok', GR, "  if (refusals.length === 0 && (model as FigureModel).image !== (transcription as FigureTranscription).image) {", "  if (false) {"),
    ('gr-not-inferred', GR, "session: t.session.id, epistemic: 'inferred',", "session: t.session.id, epistemic: 'observed' as 'inferred',"),
    ('gr-arrows-by-id', GR, "new Set(m.arrows.map((arrow) => pair(label.get(arrow.from)!, label.get(arrow.to)!)))", "new Set(m.arrows.map((arrow) => pair(arrow.from, arrow.to)))"),
    # The snapshot helpers.
    ('sn-unproduced-kept', SN, "return draft.diagrams.filter((d) => d.disposition.kind === 'produced').map(", "return draft.diagrams.map("),
    ('sn-arrow-label-dropped', SN, "arrows: d.edges.map((e) => ({ id: e.id, from: e.from, to: e.to, label: e.label })),", "arrows: d.edges.map((e) => ({ id: e.id, from: e.from, to: e.to, label: '' })),"),
    ('sn-page-unsorted', SN, ".filter((path) => path.endsWith('.html')).sort().find(", ".filter((path) => path.endsWith('.html')).find("),
    ('sn-page-any-file', SN, ".filter((path) => path.endsWith('.html')).sort()", ".sort()"),
    ('sn-page-substring', SN, "const needle = `id=\"${figureElementId(figure)}\"`;", "const needle = figureElementId(figure);"),
    ('sn-margin-zero', SN, "width: box.width + ${2 * margin}, height: box.height + ${2 * margin}", "width: box.width, height: box.height"),
    ('sn-hidden-drawn', SN, "if (svg === null || getComputedStyle(svg.closest('.diagram-scroll')).display === 'none') return null;", "if (svg === null) return null;"),
    ('sn-wrong-selector', SN, "figure.querySelector('.diagram-scroll svg')", "figure.querySelector('svg')"),
    ('sn-empty-clip', SN, "if (clip === null || clip.width <= 0 || clip.height <= 0) return undefined;", "if (clip === null) return undefined;"),
    ('sn-model-unnamed', SN, "({ format: FIGURE_MODEL_FORMAT, ...shape, image: sha256(png) });", "({ format: FIGURE_MODEL_FORMAT, ...shape, image: sha256('') });"),
    ('sn-narrow', SN, "  width = 1440): Promise<FigureSnapshot[]> {", "  width = 390): Promise<FigureSnapshot[]> {"),
    ('sn-no-page-dropped', SN, "    if (at === undefined) { out.push({ figure: shape.figure, page: null, missing: 'no-page' }); continue; }", "    if (at === undefined) continue;"),
    ('sn-map-not-encoded', SN, "  if (value instanceof Map) return { $map: [...value].map(([k, v]) => [encodeValue(k), encodeValue(v)]) };", "  if (value instanceof Map) return Object.fromEntries(value);"),
    ('sn-map-key-loose', SN, "if (entries.length === 1 && entries[0]![0] === '$map') {", "if (entries.some(([k]) => k === '$map')) {"),
    ('sn-pairs-unchecked', SN, "if (!Array.isArray(pairs) || !pairs.every((p) => Array.isArray(p) && p.length === 2)) throw", "if (!Array.isArray(pairs)) throw"),
    ('sn-format-unchecked', SN, " || (stored as Record<string, unknown>)['format'] !== FIGURE_RENDER_INPUT_FORMAT) {", ") {"),
    ('sn-indent', SN, "input: encodeValue(input) }, null, 1)}\\n`;", "input: encodeValue(input) }, null, 2)}\\n`;"),
    # The harness.
    ('cdp-scale-2', CDP, "{ format: 'png', clip: { ...clip, scale: 1 }, captureBeyondViewport: true, fromSurface: true }", "{ format: 'png', clip: { ...clip, scale: 2 }, captureBeyondViewport: true, fromSurface: true }"),
    ('cdp-jpeg', CDP, "{ format: 'png', clip: { ...clip, scale: 1 }", "{ format: 'jpeg', clip: { ...clip, scale: 1 }"),
    # The input guard (round 2).
    ('fg-missing-ok', FG, "  if (facts.realPath === null) return `${requested}: no such file`;\n", "  if (facts.realPath === null) return null;\n"),
    ('fg-symlink-ok', FG, "  if (relative !== facts.lexical) return `${requested}: resolves through a symbolic link to ${relative}`;\n", ""),
    ('fg-any-directory', FG, "relative.split('/').includes('..') || path.posix.dirname(relative) !== FIXTURE_DIRECTORY", "relative.split('/').includes('..')"),
    ('fg-nested-ok', FG, "path.posix.dirname(relative) !== FIXTURE_DIRECTORY", "!relative.startsWith(`${FIXTURE_DIRECTORY}/`)"),
    ('fg-any-extension', FG, "  if (!relative.endsWith('.json')) return `${requested}: not a .json fixture`;\n", ""),
    ('fg-untracked-ok', FG, "  if (!facts.tracked.includes(relative)) return", "  if (false) return"),
    ('fg-modified-ok', FG, "  if (facts.modified) return `${requested}: differs from its committed bytes`;\n", ""),
    ('fg-modified-never', FG, "&& git('status', '--porcelain', '--', lexical).length > 0;", "&& false;"),
    ('fg-lexical-real', FG, "const lexical = path.relative(realRoot, absolute)", "const lexical = path.relative(realRoot, realPath ?? absolute)"),
    ('sc-guard-dropped', SC, "  if (refusal !== null) throw new Error(`refused: ${refusal}`);\n", ""),
    # R65-CODE repairs (round 4).
    ('r4-render-reads-worktree', SC, "  const text = readCommittedFixture(facts.root, facts.lexical, MAX_INPUT_BYTES);", "  const text = fs.readFileSync(inputFile, 'utf8');"),
    ('r4-blob-type-unchecked', FG, "  if (git('cat-file', '-t', spec).trim() !== 'blob') throw new Error(`${lexical}: not a blob at HEAD`);\n", ""),
    ('r4-blob-size-unchecked', FG, "  if (!(size <= maxBytes)) throw new Error(`${lexical}: ${size} bytes at HEAD, over ${maxBytes}`);\n", ""),
    ('r4-blob-from-worktree', FG, "  return git('cat-file', 'blob', spec);", "  return fs.readFileSync(path.join(root, lexical), 'utf8');"),
    ('r4-grade-quotes', SC, "  try { return JSON.parse(text); } catch { throw new Error(`${file}: not JSON`); }", "  return JSON.parse(text);"),
    ('r4-grade-read-raw', SC, "  try { text = readBounded(file); } catch { throw new Error(`${file}: unreadable, or over ${MAX_INPUT_BYTES} bytes`); }", "  text = readBounded(file);"),
    ('r4-pair-arrow-string', GR, "const pair = (from: string, to: string): string => JSON.stringify([fold(from), fold(to)]);", "const pair = (from: string, to: string): string => `${fold(from)} -> ${fold(to)}`;"),
    ('r4-arrow-ids-dup-ok', GR, "  } else if (new Set(arrows.map((arrow) => (arrow as Record<string, string>)['id'])).size !== arrows.length) {", "  } else if (false) {"),
    ('r4-label-max-dropped', GR, " && value.length <= LABEL_MAX;", ";"),
    ('r4-clip-shifted', SN, "width: box.width + ${2 * margin} - (x - left), height: box.height + ${2 * margin} - (y - top) };", "width: box.width + ${2 * margin}, height: box.height + ${2 * margin} };"),
]
ONLY = [m for m in os.environ.get('MUT_ONLY', '').split(',') if m]
if ONLY:
    MUTANTS = [m for m in MUTANTS if m[0] in ONLY]
    assert len(MUTANTS) == len(ONLY), 'MUT_ONLY names an unknown mutant'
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
        'format': 'mutation-run/1', 'bead': 'syzygy-3efd.65', 'date': '2026-12-01', 'ranAt': commit, 'subject': subject,
        'command': 'npx vitest run ' + ' '.join(TESTS) + ' --reporter=json',
        'round': int(os.environ.get('MUT_ROUND', '1')), 'method': METHOD, **({'selection': ONLY} if ONLY else {}),
        'mutants': out, 'killed': sum(m['killed'] for m in out),
        'killedByAssertion': sum(1 for m in out if m['killed'] and any(f['message'].startswith('AssertionError') for f in m['failedTests'])),
        'total': len(out),
        'equivalent': sum(1 for m in out if 'equivalent' in m),
        'survivedNotEquivalent': [m['id'] for m in out if not m['killed'] and 'equivalent' not in m],
    }
    open(OUT, 'w', encoding='utf-8').write(json.dumps(record, indent=2, ensure_ascii=False) + '\n')

if __name__ == '__main__':
    main()
