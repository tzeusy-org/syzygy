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
METHOD = ('Round 1 left three survivors, each closed by a test (a v19 matrix takes no figure-matrix finding, check names withheld HTML elements under '
          'reviewReach, the published schema holds the four arms), and its rd-matrix-dropped mutant failed to compile, so round 2 states it as a guarded push. '
          'Each mutant replaces old with new once in the named file at ranAt, runs the five test files (the browser test with the Chromium named '
          'in command), and restores the file')
MUTANTS = [
    ('diagrams-any-version', HF, "  if (!hasHtmlFigureForm(doc['schemaVersion'])) return [];\n  return list(doc['diagrams'])", "  return list(doc['diagrams'])"),
    ('when-unread', HF, "typeof event['when'] === 'string' ?", "false ?"),
    ('fv-unknown-version', HF, " || !LOCAL_DRAFT_SCHEMA_VERSIONS.some((known) => known === version)) return [];", ") return [];"),
    ('fv-kind-dropped', HF, "...(isHtmlFigureKind(diagram['kind']) ? [{ kind: 'field-version'", "...(false ? [{ kind: 'field-version'"),
    ('fv-members-dropped', HF, "flatMap((member) => (Object.hasOwn(diagram, member)", "flatMap((member) => (false"),
    ('matrix-fewer-only', HF, "row['cells'].length === columns) return;", "row['cells'].length >= columns) return;"),
    ('matrix-more-only', HF, "row['cells'].length === columns) return;", "row['cells'].length <= columns) return;"),
    ('matrix-columns-guard', HF, " || schemaPaths.has(`$.diagrams[${i}].columns`)) continue;", ") continue;"),
    ('matrix-cells-guard', HF, " || schemaPaths.has(at) || ", " || "),
    ('matrix-counts-swapped', HF, "this row holds ${row['cells'].length} cells and the matrix ${columns} columns", "this row holds ${columns} cells and the matrix ${row['cells'].length} columns"),
    ('matrix-name-raw', HF, "    const name = containmentName(diagram, i);\n    list(diagram['rows'])", "    const name = String(diagram['id']);\n    list(diagram['rows'])"),
    ('cd-fv-dropped', CD, "  for (const finding of htmlFigureFieldVersionFindings(doc)) add(finding);\n  const idsOf", "  const idsOf"),
    ('cd-fv-paths-dropped', CD, "      for (const at of htmlFigureFieldVersionPaths(doc)) subsectionPaths.add(at);\n", ""),
    ('cd-schema-v19', CD, "hasHtmlFigureForm(version) ? htmlKinds : ", ""),
    ('cd-when-unchecked', CD, "  out.push(...timelineWhens(doc));\n", ""),
    ('ck-matrix-dropped', CK, "isRecord(walked)) findings.push(...htmlFigureFindings(", "false) findings.push(...htmlFigureFindings("),
    ('rd-matrix-dropped', RD, "  findings.push(...htmlFigureFindings(walked,", "  if (false) findings.push(...htmlFigureFindings(walked,"),
    ('rd-when-not-withheld', RD, "when: withheldNote(value) === undefined ? title(value['when']) : ''", "when: title(value['when'])"),
    ('rd-kind-unread', RD, "hasHtmlFigureForm(doc['schemaVersion']) && isHtmlFigureKind(diagram['kind']) ? diagram['kind'] : undefined);", "undefined);"),
    ('rd-elements-graph', RD, "    if (isHtmlFigureKind(kind)) return htmlElementsOf(diagram, 0).map(({ element: part }) => part);\n", ""),
    ('rr-unreached', RR, "if (hasHtmlFigureForm(doc['schemaVersion']) && isHtmlFigureKind(diagram['kind'])) for", "if (false) for"),
    ('ds-fields-lower', DS, "fields: [1, 32] as const", "fields: [0, 32] as const"),
    ('ds-layers-lower', DS, "layers: [2, 12] as const", "layers: [1, 12] as const"),
    ('ds-events-lower', DS, "events: [2, 30] as const", "events: [1, 30] as const"),
    ('ds-columns-lower', DS, "columns: [2, 5] as const", "columns: [1, 5] as const"),
    ('ds-rows-lower', DS, "rows: [1, 20] as const", "rows: [0, 20] as const"),
    ('ds-cells-upper', DS, "cells: [2, 5] as const", "cells: [2, 6] as const"),
    ('ds-members-unversioned', DS, "(hasHtmlFigureForm(version) && isHtmlFigureKind(kind) ? HTML_KIND_MEMBERS[kind]\n  : ", "("),
    ('ds-matrix-rows-optional', DS, "matrix: ['columns', 'rows'],", "matrix: ['columns'],"),
    ('ds-v20-members-unlisted', DS, "[...FIGURE_MEMBERS, GROUPS_FIELD, VIEW_FIELD, ...HTML_FIGURE_MEMBERS]", "[...FIGURE_MEMBERS, GROUPS_FIELD, VIEW_FIELD]"),
    ('ds-regions-not-v20', DS, "version === LOCAL_DRAFT_SCHEMA_VERSION_V19 || hasHtmlFigureForm(version);", "version === LOCAL_DRAFT_SCHEMA_VERSION_V19;"),
    ('ds-doc-without-kinds', DS, "    diagrams: withHtmlKinds((planned as ObjectSchema).properties['diagrams'] as ArraySchema) } }", "    diagrams: (planned as ObjectSchema).properties['diagrams'] as ArraySchema } }"),
    ('ff-unknown-dropped', FF, "if (!htmlFormComputable(diagram, version)) entries.push(", "if (false) entries.push("),
    ('ff-cells-unchecked', FF, " && row['cells'].length === columns);", ");"),
    ('ff-members-unchecked', FF, "  if (figureMembersOf(version).some((member) => Object.hasOwn(diagram, member) !== takes.includes(member))) return false;\n", ""),
    ('fp-kinds-unversioned', FP, "const entry = entryOf(value, planKindsOf(doc['schemaVersion']));", "const entry = entryOf(value, PLAN_FIGURE_KINDS);"),
    ('br-paragraph-dropped', BR, "    HTML_FIGURE_KINDS_PARAGRAPH,\n    '',\n", ""),
    ('site-unknown-unmarked', SITE, "const shown = (element: DraftFigureElement): string => `${escape(element.label)}${element.epistemic === 'unknown' ? ' ?' : ''}`;\n    const item", "const shown = (element: DraftFigureElement): string => escape(element.label);\n    const item"),
    ('site-when-unspanned', SITE, '`<span class="timeline-when">${escape(event.when)}</span> `', '`${escape(event.when)} `'),
    ('site-list-when-dropped', SITE, "listed(event, `${event.when === '' ? '' : `${escape(event.when)}: `}${escape(event.label)}`)", "listed(event, escape(event.label))"),
    ('site-column-not-hidden', SITE, '<span class="matrix-column" aria-hidden="true">', '<span class="matrix-column">'),
    ('site-col-scope-dropped', SITE, '<th scope="col" role="columnheader" class=', '<th class='),
    ('site-row-roles-dropped', SITE, '<tr role="row"><th scope="row" role="rowheader" class=', '<tr><th scope="row" class='),
    ('site-cell-role-dropped', SITE, '`<td role="cell" class="${cell.epistemic}">', '`<td class="${cell.epistemic}">'),
    ('site-rows-tally', SITE, "counted(figure.rows.length, 'row', 'rows')", "counted(figure.rows.length, 'rows', 'rows')"),
    ('site-structure-cells', SITE, "cells: row.cells.map(cell => cell.id) }))", "cells: [] }))"),
    ('site-css-unflagged', SITE, "    kinds.add(figure.kind);\n", ""),
    ('site-css-all-kinds', SITE, "HTML_FIGURE_KINDS.filter(kind => kinds.has(kind)).map(htmlKindCss)", "HTML_FIGURE_KINDS.map(htmlKindCss)"),
    ('css-wrap-dropped', SITE, "var(--font-mono);overflow-wrap:anywhere;margin:${tokens.spacing.small}", "var(--font-mono);margin:${tokens.spacing.small}"),
    ('css-head-not-clipped', SITE, ".figure-matrix thead{position:absolute;", ".figure-matrix thead{"),
    ('css-column-always', SITE, "`.figure-matrix thead td{border:none}.matrix-column{display:none}@container", "`.figure-matrix thead td{border:none}@container"),
    ('css-rows-not-blocks', SITE, "{.figure-matrix,.figure-matrix tbody,.figure-matrix tr,.figure-matrix th,.figure-matrix td{display:block}", "{.figure-matrix tbody,.figure-matrix tr{display:block}"),
    ('css-header-uppercase', SITE, ";letter-spacing:${tokens.type.normalTracking};text-transform:none}", ";letter-spacing:${tokens.type.normalTracking}}"),
    ('css-borders-solid', SITE, "`.figure-html .inferred{border-style:dashed}.figure-html .unknown{border-style:dotted}`", "''"),
    ('tok-threshold', TOK, "matrixBlocks: '480px',", "matrixBlocks: '200px',"),
]

EQUIVALENT = {
    'rd-matrix-dropped': 'render reads only the frozen revision check passed, and check reports the same figure-matrix findings over the same bytes, so no draft reaching this line carries one; the line mirrors 2.59, which render.ts also re-reports',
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
        'format': 'mutation-run/1', 'bead': 'syzygy-3efd.62', 'date': '2026-11-29', 'ranAt': commit, 'subject': subject,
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
