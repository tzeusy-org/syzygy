#!/usr/bin/env python3
"""Mutation run for syzygy-3efd.63 (the state figure, REQ-polaris-generation-034 version 2.67): each mutant replaces `old` with `new`
exactly once, runs the command, restores the file."""
import hashlib, json, os, subprocess, sys, tempfile

WT = '/home/orca/orca/projects/syzygy/.worktrees/parallel-agents/syzygy-3efd.63'
OUT = sys.argv[1]
TESTS = ['packages/polaris-dossier/src/state-figures.test.ts', 'apps/three-surface-poc/src/polaris-generation/state-layout.test.ts',
         'apps/three-surface-poc/src/polaris-generation/state.browser.test.ts', 'apps/three-surface-poc/src/polaris-generation/svg-inert.test.ts',
         'packages/polaris-dossier/src/brief.test.ts', 'packages/polaris-dossier/src/draft-schema.test.ts']
DS = 'packages/polaris-dossier/src/draft-schema.ts'
CD = 'packages/polaris-dossier/src/check-derive.ts'
SF = 'packages/polaris-dossier/src/state-figures.ts'
RR = 'packages/polaris-dossier/src/review-reach.ts'
RD = 'packages/polaris-dossier/src/render.ts'
FF = 'packages/polaris-dossier/src/figure-fit.ts'
FP = 'packages/polaris-dossier/src/figure-plan.ts'
RP = 'packages/polaris-dossier/src/review-packet.ts'
BR = 'packages/polaris-dossier/src/brief.ts'
SITE = 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts'
DL = 'apps/three-surface-poc/src/polaris-generation/diagram-layout.ts'
SVG = 'apps/three-surface-poc/src/polaris-generation/svg-inert.ts'
DM = 'packages/polaris-generation-core/src/draft-model.ts'
METHOD = ('Each mutant replaces old with new once in the named file at ranAt, runs the six test files (the browser test with the Chromium named '
          'in command), and restores the file')
MUTANTS = [
    ('ds-state-form-v22', DS, "export const hasStateForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V23;", "export const hasStateForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V22;"),
    ('ds-example-not-v23', DS, "version === LOCAL_DRAFT_SCHEMA_VERSION_V22 || hasStateForm(version);", "version === LOCAL_DRAFT_SCHEMA_VERSION_V22;"),
    ('ds-v23-unlisted', DS, "LOCAL_DRAFT_SCHEMA_VERSION_V22, LOCAL_DRAFT_SCHEMA_VERSION_V23]", "LOCAL_DRAFT_SCHEMA_VERSION_V22]"),
    ('ds-issues-v22', DS, "export const LOCAL_DRAFT_SCHEMA_VERSION = LOCAL_DRAFT_SCHEMA_VERSION_V23;", "export const LOCAL_DRAFT_SCHEMA_VERSION = LOCAL_DRAFT_SCHEMA_VERSION_V22;"),
    ('ds-states-one', DS, "states: [2, 12], transitions: [1, 30]", "states: [1, 12], transitions: [1, 30]"),
    ('ds-transitions-31', DS, "states: [2, 12], transitions: [1, 30]", "states: [2, 12], transitions: [1, 31]"),
    ('ds-members-swapped', DS, "export const STATE_MEMBERS = Object.freeze(['states', 'transitions'] as const);", "export const STATE_MEMBERS = Object.freeze(['transitions', 'states'] as const);"),
    ('ds-kind-takes-nothing', DS, "(hasStateForm(version) && kind === STATE_KIND ? STATE_MEMBERS", "(false ? STATE_MEMBERS"),
    ('ds-arm-dropped', DS, "diagrams: { ...diagrams, items: { oneOf: [...arms, state] } }", "diagrams: { ...diagrams, items: { oneOf: [...arms] } }"),
    ('ds-document-no-state', DS, "withStateKind(withExample({ root: withHeroRegions(html)", "(withExample({ root: withHeroRegions(html)"),
    ('cd-check-schema-v22', CD, "const schema = hasStateForm(version) ? state : hasExampleForm(version) ? example :", "const schema = hasExampleForm(version) ? example :"),
    ('cd-state-unchecked', CD, ": diagram['kind'] === STATE_KIND && hasStateForm(doc['schemaVersion']) ? ['states', 'transitions', ['from', 'to'], 'state', 'transition'] as const : [];", ": [];"),
    ('cd-to-unread', CD, "['states', 'transitions', ['from', 'to'], 'state'", "['states', 'transitions', ['from'], 'state'"),
    ('cd-unused-lane-words', CD, ": owner === 'state' ? `${name}: no transition leaves", ": owner === 'states' ? `${name}: no transition leaves"),
    ('cd-field-version-dropped', CD, "  for (const finding of stateFieldVersionFindings(doc)) add(finding);\n  const idsOf", "  const idsOf"),
    ('cd-schema-path-kept', CD, "      for (const at of stateFieldVersionPaths(doc)) subsectionPaths.add(at);\n", ""),
    ('sf-field-version-in-v23', SF, "if (hasStateForm(version) || !LOCAL_DRAFT_SCHEMA_VERSIONS", "if (!LOCAL_DRAFT_SCHEMA_VERSIONS"),
    ('sf-kind-unreported', SF, "...(diagram['kind'] === STATE_KIND ? [{ kind: 'field-version'", "...(false ? [{ kind: 'field-version'"),
    ('sf-name-bare', SF, "? `the diagram ${JSON.stringify(diagram['id'])}`", "? `${diagram['id']}`"),
    ('rr-transition-as-node', RR, "element(at, transition ? 'diagram-edge' : 'diagram-node', value)", "element(at, 'diagram-node', value)"),
    ('rr-states-unread', RR, "    for (const { diagram, i } of stateDiagrams(doc)) {", "    for (const { diagram, i } of stateDiagrams({})) {"),
    ('rd-state-not-kinded', RD, "      : hasStateForm(doc['schemaVersion']) && diagram['kind'] === STATE_KIND ? STATE_KIND", "      : false ? STATE_KIND"),
    ('rd-held-transitions-unread', RD, ": kind === STATE_KIND ? [...list(diagram['states']), ...list(diagram['transitions'])]", ": kind === STATE_KIND ? [...list(diagram['states'])]"),
    ('rd-ends-swapped', RD, "from: text(move['from'])!, to: text(move['to'])!", "from: text(move['to'])!, to: text(move['from'])!"),
    ('ff-state-as-graph', FF, "\n      || (hasStateForm(version) && diagram['kind'] === STATE_KIND));", ");"),
    ('ff-states-unbounded', FF, "    if (states === undefined || transitions === undefined) return undefined;", "    if (transitions === undefined) return undefined;"),
    ('fp-state-not-plannable', FP, "hasStateForm(version) ? [...PLAN_FIGURE_KINDS, ...HTML_FIGURE_KINDS, STATE_KIND]", "hasStateForm(version) ? [...PLAN_FIGURE_KINDS, ...HTML_FIGURE_KINDS]"),
    ('fp-state-family', FP, ": kind === 'sequence' || kind === 'swimlane' || kind === CONTAINMENT_KIND ? kind : undefined);", ": kind === 'sequence' || kind === 'swimlane' || kind === CONTAINMENT_KIND || kind === 'state' ? kind : undefined);"),
    ('rp-sentence-always', RP, "stateDiagrams(draftView).length > 0);", "true);"),
    ('rp-sentence-never', RP, "stateDiagrams(draftView).length > 0);", "false);"),
    ('br-version-v30', BR, "export const BRIEF_VERSION = 'polaris-dossier-brief-v31';", "export const BRIEF_VERSION = 'polaris-dossier-brief-v30';"),
    ('br-paragraph-dropped', BR, "    STATE_PARAGRAPH,\n    '',\n", ""),
    ('br-readability-v5-words', BR, "export const READABILITY_GUIDANCE = READABILITY_GUIDANCE_V5.split(LEAD_RULE_V5_WORDS).join(LEAD_RULE_V6_WORDS);", "export const READABILITY_GUIDANCE = READABILITY_GUIDANCE_V5;"),
    ('br-readability-heading-v5', BR, "export const READABILITY_GUIDANCE_VERSION = 'polaris-dossier-readability-v6';", "export const READABILITY_GUIDANCE_VERSION = 'polaris-dossier-readability-v5';"),
    ('site-width-rules-dropped', SITE, "return stateWidths.length === 0 ? kinds : `${kinds}${stateFigureCss(stateWidths)}`;", "return kinds;"),
    ('site-width-rules-everywhere', SITE, "[...(stateWidths.get(path) ?? [])]", "[504]"),
    ('site-rules-undeduped', SITE, "return [...new Set(widths)].sort((a, b) => a - b).map(stateWidthQuery).join('')", "return [...widths].map(stateWidthQuery).join('')"),
    ('site-badge-unfilled', SITE, ".figure-drawing circle.badge{fill:var(--panel);", ".figure-drawing circle.badge{"),
    ('site-badge-unknown-solid', SITE, ".figure-drawing .unknown>circle.badge{stroke-dasharray:${tokens.dash.unknown}}", ""),
    ('site-query-keeps-drawing', SITE, "data-figure-width=\"${width}\"]>.figure-drawing{display:none}.figure-forms", "data-figure-width=\"${width}\"]>.figure-drawing{display:block}.figure-forms"),
    ('dl-lane-pitch-24', DL, "const STATE_LANE_PITCH = 20;", "const STATE_LANE_PITCH = 24;"),
    ('dl-key-room-200', DL, "const STATE_KEY_ROOM = 214;", "const STATE_KEY_ROOM = 200;"),
    ('dl-second-step-steps', DL, "if (b === a + 1 && !stepped.has(a)) {", "if (b === a + 1) {"),
    ('dl-back-edge-steps', DL, "if (b === a + 1 && !stepped.has(a)) {", "if ((b === a + 1 || b === a - 1) && !stepped.has(a)) {"),
    ('dl-unused-allowed', DL, "  if (states.some((_, i) => !met.has(i))) throw new Error('figure-unused');\n", ""),
    ('dl-badge-at-leave', DL, "badge: { x, y: (leave + enter) / 2 } };", "badge: { x, y: leave } };"),
    ('dl-height-states-only', DL, "height: Math.max(STATE_PITCH * states.length, STATE_KEY_PITCH * transitions.length + 40)", "height: STATE_PITCH * states.length"),
    ('dl-key-unwrapped', DL, "const baseline = row.badge.y + 5 - (text.length - 1) * 8;", "const baseline = row.badge.y + 5;"),
    ('dl-skip-as-step', DL, "if (b === a + 1 && !stepped.has(a)) {", "if (b >= a + 1 && !stepped.has(a)) {"),
    ('sf-members-state-only', SF, "...STATE_MEMBERS.flatMap((member) => (Object.hasOwn(diagram, member)", "...STATE_MEMBERS.flatMap((member) => (diagram['kind'] === STATE_KIND && Object.hasOwn(diagram, member)"),
    ('rd-state-label-unscreened', RD, "{ kind, states: records('states').map(claimOf),", "{ kind, states: records('states').map((s) => ({ ...claimOf(s), label: String(s['label']) })),"),
    ('rd-transition-label-unscreened', RD, "({ ...claimOf(move), from: text(move['from'])!", "({ ...claimOf(move), label: String(move['label']), from: text(move['from'])!"),
    ('dl-badge-number-off', DL, "${stateBadge(at.badge, k + 1)}</g>", "${stateBadge(at.badge, k)}</g>"),
    ('svg-circle-refused', SVG, "'tspan', 'title', 'circle']);", "'tspan', 'title']);"),
    ('svg-r-refused', SVG, "  'cx', 'cy', 'r',\n", "  'cx', 'cy',\n"),
    ('dm-self-loop-arrow', DM, "lines.push(`  ${from} --> ${to}: ${figureLabel(transition)}`);", "lines.push(`  ${from} --> ${from}: ${figureLabel(transition)}`);"),
    ('dm-unknown-classes-dropped', DM, "  for (const marking of ['inferred', 'unknown'] as const) {\n    const members = states.flatMap", "  for (const marking of ['unknown'] as const) {\n    const members = states.flatMap"),
]

EQUIVALENT = {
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
    only = set(filter(None, os.environ.get('MUT_ONLY', '').split(',')))
    for mid, path, old, new in MUTANTS:
        if only and mid not in only:
            continue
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
        'format': 'mutation-run/1', 'bead': 'syzygy-3efd.63', 'date': '2026-11-29', 'ranAt': commit, 'subject': subject,
        'command': 'SYZYGY_POC_BROWSER=<chromium-1223> npx vitest run ' + ' '.join(TESTS) + ' --reporter=json',
        'round': int(os.environ.get('MUT_ROUND', '1')), 'only': sorted(only), 'method': METHOD,
        'mutants': out, 'killed': sum(m['killed'] for m in out),
        'killedByAssertion': sum(1 for m in out if m['killed'] and any(f['message'].startswith('AssertionError') for f in m['failedTests'])),
        'total': len(out),
        'equivalent': sum(1 for m in out if 'equivalent' in m),
        'survivedNotEquivalent': [m['id'] for m in out if not m['killed'] and 'equivalent' not in m],
    }
    open(OUT, 'w', encoding='utf-8').write(json.dumps(record, indent=2, ensure_ascii=False) + '\n')

if __name__ == '__main__':
    main()
