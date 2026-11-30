#!/usr/bin/env python3
"""Mutation run for syzygy-3efd.41 (figure questions and page views, REQ-polaris-generation-034 version 2.74): each mutant replaces `old`
with `new` exactly once, runs the command, restores the file."""
import hashlib, json, os, subprocess, sys, tempfile

WT = '/home/orca/orca/projects/syzygy/.worktrees/parallel-agents/syzygy-3efd.41'
OUT = sys.argv[1]
TESTS = ['packages/polaris-dossier/src/page-views.test.ts', 'packages/polaris-dossier/src/brief.test.ts', 'packages/polaris-dossier/src/draft-schema.test.ts',
         'packages/polaris-dossier/src/state-figures.test.ts', 'apps/three-surface-poc/src/polaris-generation/dossier-computed-maps.test.ts']
PV = 'packages/polaris-dossier/src/page-views.ts'
DS = 'packages/polaris-dossier/src/draft-schema.ts'
CD = 'packages/polaris-dossier/src/check-derive.ts'
CK = 'packages/polaris-dossier/src/check.ts'
RD = 'packages/polaris-dossier/src/render.ts'
BR = 'packages/polaris-dossier/src/brief.ts'
RM = 'packages/polaris-dossier/src/rerender-measure.ts'
SITE = 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts'
METHOD = 'Each mutant replaces old with new once in the named file at ranAt, runs the five test files, and restores the file'
MUTANTS = [
    # The table.
    ('pv-bb-kind-dropped', PV, "'building-blocks': Object.freeze(['containment', 'boundary', 'dependency']),", "'building-blocks': Object.freeze(['containment', 'boundary']),"),
    ('pv-runtime-state-dropped', PV, "runtime: Object.freeze(['flow', 'sequence', 'swimlane', 'state', 'lifecycle', 'state-machine']),", "runtime: Object.freeze(['flow', 'sequence', 'swimlane', 'lifecycle', 'state-machine']),"),
    ('pv-runtime-order', PV, "runtime: Object.freeze(['flow', 'sequence', 'swimlane', 'state', 'lifecycle', 'state-machine']),", "runtime: Object.freeze(['flow', 'sequence', 'swimlane', 'lifecycle', 'state-machine', 'state']),"),
    ('pv-deployment-flow', PV, "deployment: Object.freeze(['placement']),", "deployment: Object.freeze(['placement', 'flow']),"),
    ('pv-workflow-state', PV, "workflow: Object.freeze(['sequence', 'swimlane']),", "workflow: Object.freeze(['sequence', 'swimlane', 'state']),"),
    ('pv-alternatives-none', PV, "alternatives: Object.freeze(['matrix']),", "alternatives: Object.freeze([]),"),
    ('pv-narrative-owes', PV, "narrative: Object.freeze([]),", "narrative: Object.freeze(['flow']),"),
    # The bounds.
    ('pv-limit-301', PV, "const TEXT_LIMIT = 300;", "const TEXT_LIMIT = 301;"),
    ('pv-code-units', PV, "  const points = [...value];\n", "  const points = value.split('');\n"),
    ('pv-nbsp-space', PV, "const isSpace = (ch: string): boolean => ch === ' ' || (ch >= '\\t' && ch <= '\\r');", "const isSpace = (ch: string): boolean => /\\s/u.test(ch);"),
    ('pv-tab-not-space', PV, "const isSpace = (ch: string): boolean => ch === ' ' || (ch >= '\\t' && ch <= '\\r');", "const isSpace = (ch: string): boolean => ch === ' ';"),
    ('pv-blank-admitted', PV, "points.length <= TEXT_LIMIT && points.some((ch) => !isSpace(ch));", "points.length <= TEXT_LIMIT;"),
    # The findings.
    ('pv-absent-question-ok', PV, "if (!Object.hasOwn(diagram, QUESTION_FIELD) || (typeof question === 'string' && !isBoundedText(question))) {", "if (typeof question === 'string' && !isBoundedText(question)) {"),
    ('pv-nonstring-question', PV, "if (!Object.hasOwn(diagram, QUESTION_FIELD) || (typeof question === 'string' && !isBoundedText(question))) {", "if (typeof question !== 'string' || !isBoundedText(question)) {"),
    ('pv-absent-type-ok', PV, "if (!Object.hasOwn(page, PAGE_TYPE_FIELD) || (typeof type === 'string' && !typed)) {", "if (typeof type === 'string' && !typed) {"),
    ('pv-nonstring-type', PV, "if (!Object.hasOwn(page, PAGE_TYPE_FIELD) || (typeof type === 'string' && !typed)) {", "if (!typed) {"),
    ('pv-omit-bound-skipped', PV, "if (omits && typeof omitted === 'string' && !isBoundedText(omitted)) {", "if (false) {"),
    ('pv-omit-bound-continues', PV, "      continue;\n    }\n    if (!typed", "    }\n    if (!typed"),
    ('pv-nonstring-omit-read', PV, "if (!typed || (omits && typeof omitted !== 'string')) continue;", "if (!typed) continue;"),
    ('pv-owes-unproduced', PV, "const owes = kinds.length > 0 && produced(page) && ", "const owes = kinds.length > 0 && "),
    ('pv-unlisted-owes', PV, "(home !== 'section' || listed === undefined || listed.has(page['id']))", "true"),
    ('pv-dive-needs-listing', PV, "(home !== 'section' || listed === undefined || listed.has(page['id']))", "(listed === undefined || listed.has(page['id']))"),
    ('pv-home-kind-ignored', PV, "return target !== undefined && target['kind'] === home && ", "return target !== undefined && "),
    ('pv-target-ignored', PV, " && target['target'] === page['id'];", ";"),
    ('pv-kind-ignored', PV, "typeof diagram['kind'] === 'string' && kinds.includes(diagram['kind']) && produced(diagram));", "produced(diagram));"),
    ('pv-figure-unproduced', PV, "typeof diagram['kind'] === 'string' && kinds.includes(diagram['kind']) && produced(diagram));", "typeof diagram['kind'] === 'string' && kinds.includes(diagram['kind']));"),
    ('pv-missing-dropped', PV, "    if (owes && !has && !omits && !unread) out.push(", "    if (false) out.push("),
    ('pv-missing-despite-omit', PV, "    if (owes && !has && !omits && !unread) out.push(", "    if (owes && !has && !unread) out.push("),
    ('pv-missing-despite-malformed', PV, "    if (owes && !has && !omits && !unread) out.push(", "    if (owes && !has && !omits) out.push("),
    ('pv-home-unread-ignored', PV, "const unread = homeUnread || homedHere.some(({ i }) => malformed(i));", "const unread = homedHere.some(({ i }) => malformed(i));"),
    ('pv-malformed-ignored', PV, "const unread = homeUnread || homedHere.some(({ i }) => malformed(i));", "const unread = homeUnread;"),
    ('pv-malformed-anywhere', PV, "const unread = homeUnread || homedHere.some(({ i }) => malformed(i));", "const unread = homeUnread || diagrams.some(({ i }) => malformed(i));"),
    ('pv-malformed-schema-only', PV, "(finding.kind === 'schema' || finding.kind === 'figure-kind') && ", "finding.kind === 'schema' && "),
    ('pv-malformed-figure-kind-only', PV, "(finding.kind === 'schema' || finding.kind === 'figure-kind') && ", "finding.kind === 'figure-kind' && "),
    ('ck-no-prior', CK, "findings.push(...pageViewFindings(paged, findings));", "findings.push(...pageViewFindings(paged, []));"),
    ('pv-drawn-dropped', PV, "    else if (omits && has) out.push(", "    else if (false) out.push("),
    ('pv-owes-none-dropped', PV, "    else if (omits && !owes) out.push(", "    else if (false) out.push("),
    ('pv-dives-unread', PV, "return [...of('sections', 'section', 'section'), ...of('deepDives', 'deep dive', 'deep-dive')];", "return [...of('sections', 'section', 'section')];"),
    ('pv-dives-first', PV, "return [...of('sections', 'section', 'section'), ...of('deepDives', 'deep dive', 'deep-dive')];", "return [...of('deepDives', 'deep dive', 'deep-dive'), ...of('sections', 'section', 'section')];"),
    ('pv-dive-home-section', PV, "...of('deepDives', 'deep dive', 'deep-dive')];", "...of('deepDives', 'deep dive', 'section')];"),
    ('pv-place-raw-id', PV, "place: `${words} ${handleOr(page['id'], `$.${member}[${i}]`)}`", "place: `${words} ${String(page['id'])}`"),
    ('pv-diagram-raw-id', PV, "const diagramName = (diagram: Doc, i: number): string => (isHandle(diagram['id']) ?", "const diagramName = (diagram: Doc, i: number): string => (true ?"),
    ('pv-kinds-comma', PV, "`${kinds.slice(0, -1).join(', ')} or ${kinds[kinds.length - 1]}`", "kinds.join(', ')"),
    ('pv-detail-missing', PV, "produced and homed on it; draw one, or say why it has none in \\`viewOmitted\\``,", "produced and homed on it\\`,"),
    ('pv-detail-type', PV, "`pageType\\` is one of building-blocks, runtime, deployment, workflow, alternatives and narrative`,", "`pageType\\` is one of the table's types`,"),
    ('pv-detail-question', PV, "the one question the figure answers, 1 to 300 code points and not white space alone`,", "the one question the figure answers, 1 to 300 characters and not white space alone`,"),
    ('pv-detail-omit', PV, "says, in 1 to 300 code points and not white space alone,", "says, in 1 to 300 characters and not white space alone,"),
    ('pv-detail-drawn', PV, "the page draws the view its type owes; remove \\`viewOmitted\\``,", "remove \\`viewOmitted\\``,"),
    ('pv-strip-nothing', PV, "    for (const [key, value] of Object.entries(page)) if (!((key === PAGE_TYPE_FIELD || key === VIEW_OMITTED_FIELD) && typeof value === 'string')) out[key] = value;", "    for (const [key, value] of Object.entries(page)) out[key] = value;"),
    ('pv-strip-type-only', PV, "if (!((key === PAGE_TYPE_FIELD || key === VIEW_OMITTED_FIELD) && typeof value === 'string')) out[key] = value;", "if (!(key === PAGE_TYPE_FIELD && typeof value === 'string')) out[key] = value;"),
    ('pv-strip-nonstrings', PV, "if (!((key === PAGE_TYPE_FIELD || key === VIEW_OMITTED_FIELD) && typeof value === 'string')) out[key] = value;", "if (!(key === PAGE_TYPE_FIELD || key === VIEW_OMITTED_FIELD)) out[key] = value;"),
    ('pv-fv-question-dropped', PV, "    ...list(doc['diagrams']).flatMap((diagram, i): CheckFinding[] => (isRecord(diagram) && Object.hasOwn(diagram, QUESTION_FIELD)", "    ...list(doc['diagrams']).flatMap((diagram, i): CheckFinding[] => (isRecord(diagram) && false"),
    ('pv-fv-viewomitted-dropped', PV, "[PAGE_TYPE_FIELD, VIEW_OMITTED_FIELD].flatMap((member): CheckFinding[]", "[PAGE_TYPE_FIELD].flatMap((member): CheckFinding[]"),
    ('pv-fv-in-v24', PV, "  if (hasPageViewForm(version) || !LOCAL_DRAFT_SCHEMA_VERSIONS.some((known) => known === version)) return [];", "  if (!LOCAL_DRAFT_SCHEMA_VERSIONS.some((known) => known === version)) return [];"),
    # Schema.
    ('ds-v24-unlisted', DS, "LOCAL_DRAFT_SCHEMA_VERSION_V23, LOCAL_DRAFT_SCHEMA_VERSION_V24] as const);", "LOCAL_DRAFT_SCHEMA_VERSION_V23] as const);"),
    ('ds-issues-v23', DS, "export const LOCAL_DRAFT_SCHEMA_VERSION = LOCAL_DRAFT_SCHEMA_VERSION_V24;", "export const LOCAL_DRAFT_SCHEMA_VERSION = LOCAL_DRAFT_SCHEMA_VERSION_V23;"),
    ('ds-v24-not-state', DS, "version === LOCAL_DRAFT_SCHEMA_VERSION_V23 || hasPageViewForm(version);", "version === LOCAL_DRAFT_SCHEMA_VERSION_V23;"),
    ('ds-any-string-bounded', DS, "const anyString: DraftSchema = { type: 'string', minLength: 0, maxLength: Number.MAX_SAFE_INTEGER };", "const anyString: DraftSchema = { type: 'string', minLength: 1, maxLength: 300 };"),
    ('ds-doc-undescribed', DS, "withPageViews(withStateKind(withExample({ root: withHeroRegions(html), defs: withExcerptMarks(defs) }, true)), true));", "withStateKind(withExample({ root: withHeroRegions(html), defs: withExcerptMarks(defs) }, true)));"),
    ('cd-v24-schema-is-v23', CD, "const schema = hasPageViewForm(version) ? pageViews : ", "const schema = "),
    ('cd-fv-unreported', CD, "      for (const at of pageViewFieldVersionPaths(doc)) subsectionPaths.add(at);\n", ""),
    ('cd-fv-dropped', CD, "  // state kind's.\n  for (const finding of pageViewFieldVersionFindings(doc)) add(finding);\n", "  // state kind's.\n"),
    # Check and render.
    ('ck-findings-dropped', CK, "isRecord(paged)) findings.push(...pageViewFindings(paged, findings));", "isRecord(paged)) findings.push();"),
    ('ck-findings-from-stripped', CK, "isRecord(paged)) findings.push(...pageViewFindings(paged, findings));", "isRecord(paged)) findings.push(...pageViewFindings(doc as Readonly<Record<string, unknown>>, findings));"),
    ('ck-unstripped', CK, "  doc = withoutPageScaffolding(doc);\n", ""),
    ('rd-unstripped', RD, "  doc = withoutPageScaffolding(withoutFigurePlan(doc));", "  doc = withoutFigurePlan(doc);"),
    ('rd-question-unscreened', RD, "{ question: held ? WITHHELD_LABEL : title(diagram[QUESTION_FIELD]) }", "{ question: held ? WITHHELD_LABEL : String(diagram[QUESTION_FIELD]) }"),
    ('rd-question-held-shown', RD, "{ question: held ? WITHHELD_LABEL : title(diagram[QUESTION_FIELD]) }", "{ question: title(diagram[QUESTION_FIELD]) }"),
    ('rd-question-any-version', RD, "(hasPageViewForm(doc['schemaVersion']) && typeof diagram[QUESTION_FIELD] === 'string' ?", "(typeof diagram[QUESTION_FIELD] === 'string' ?"),
    ('rd-figure-question-dropped', RD, "disposition: disposition(diagram['disposition']), ...questionOf(diagram, held),\n", "disposition: disposition(diagram['disposition']),\n"),
    ('rd-graph-question-dropped', RD, "        ...questionOf(diagram, held),\n", ""),
    # Brief.
    ('br-paragraph-dropped', BR, "    PAGE_VIEW_PARAGRAPH,\n    '',\n", ""),
    ('br-version-v31', BR, "export const BRIEF_VERSION = 'polaris-dossier-brief-v32';", "export const BRIEF_VERSION = 'polaris-dossier-brief-v31';"),
    # The caption and its rule.
    ('site-question-unescaped', SITE, "const questionSpan = (question: string): string => `${QUESTION_SPAN_OPEN}${escape(question)}</span>`;", "const questionSpan = (question: string): string => `${QUESTION_SPAN_OPEN}${question}</span>`;"),
    ('site-question-before-title', SITE, "<figcaption${ids.title}>${escape(d.title)}${figureQuestion(d, from)}</figcaption>${chip}", "<figcaption${ids.title}>${figureQuestion(d, from)}${escape(d.title)}</figcaption>${chip}"),
    ('site-containment-dropped', SITE, "<figcaption${ids.title}>${escape(d.title)}${figureQuestion(d, from)}</figcaption>${drawnBase === undefined", "<figcaption${ids.title}>${escape(d.title)}</figcaption>${drawnBase === undefined"),
    ('site-rule-never', SITE, "${markup.includes(QUESTION_SPAN_OPEN) ? FIGURE_QUESTION_CSS : ''}", "${''}"),
    ('site-rule-everywhere', SITE, "${markup.includes(QUESTION_SPAN_OPEN) ? FIGURE_QUESTION_CSS : ''}", "${FIGURE_QUESTION_CSS}"),
    ('site-unasked', SITE, "  const asked = local?.figureQuestions === true;\n", "  const asked = false;\n"),
    ('site-always-asked', SITE, "  const asked = local?.figureQuestions === true;\n", "  const asked = local !== undefined;\n"),
    ('site-code-question', SITE, "  code: 'What do these lines of the file say?',", "  code: 'What does this code do?',"),
    ('site-derived-question', SITE, "  derived: 'What does the repository hold at its top level?',", "  derived: 'What is in the repository?',"),
    ('site-directories-question', SITE, "  directories: 'What are the repository\\'s top-level directories?',", "  directories: 'Which directories are there?',"),
    ('site-units-question', SITE, "  units: 'Which packages and modules does this place declare?',", "  units: 'Which units are there?',"),
    ('site-ci-question', SITE, "  ci: 'Which jobs does this workflow run, and what does each need?',", "  ci: 'Which jobs run?',"),
    ('site-unverified-unasked', SITE, "as the agent gave them, unverified</span>${asked ? questionSpan(FIXED_FIGURE_QUESTIONS.code) : ''}</figcaption>", "as the agent gave them, unverified</span></figcaption>"),
    ('site-derived-unasked', SITE, "renderDerivedRegion(local.derivedStructure, maps !== undefined, asked);", "renderDerivedRegion(local.derivedStructure, maps !== undefined);"),
    ('site-map-question-dropped', SITE, "${escape(caption)}${question === undefined ? '' : questionSpan(question)}</figcaption>", "${escape(caption)}</figcaption>"),
    ('rd-flag-dropped', RD, "      ...(hasPageViewForm(doc['schemaVersion']) ? { figureQuestions: true as const } : {}),\n", ""),
    ('site-rule-inline', SITE, "'.figure-question{display:block;font-weight:normal;color:var(--muted)}'", "'.figure-question{display:inline;font-weight:normal;color:var(--muted)}'"),
    # Review R41-CODE repairs (round 3 runs these alone, MUT_ONLY).
    ('ds-section-takes-question', DS, "[VIEW_OMITTED_FIELD]: member(VIEW_OMITTED_DESCRIPTION) }) }) as unknown as ArraySchema;", "[VIEW_OMITTED_FIELD]: member(VIEW_OMITTED_DESCRIPTION), [QUESTION_FIELD]: member(QUESTION_DESCRIPTION) }) }) as unknown as ArraySchema;"),
    ('ds-root-takes-pagetype', DS, "properties: { ...top.properties, diagrams: { ...diagrams, items: { oneOf: arms } },", "properties: { ...top.properties, [PAGE_TYPE_FIELD]: member(PAGE_TYPE_DESCRIPTION), diagrams: { ...diagrams, items: { oneOf: arms } },"),
    ('pv-deployment-takes-dependency', PV, "  deployment: Object.freeze(['placement']),", "  deployment: Object.freeze(['placement', 'dependency']),"),
    ('pv-home-arm-target-only', PV, "atOrBelow(finding.at, `$.diagrams[${i}].home`)));", "atOrBelow(finding.at, `$.diagrams[${i}].home.target`)));"),
    ('rm-unstripped', RM, "withoutWalks(withoutPageScaffolding(withoutFigurePlan(doc)))", "withoutWalks(withoutFigurePlan(doc))"),
]
ONLY = [m for m in os.environ.get('MUT_ONLY', '').split(',') if m]
if ONLY:
    MUTANTS = [m for m in MUTANTS if m[0] in ONLY]
    assert len(MUTANTS) == len(ONLY), 'MUT_ONLY names an unknown mutant'
EQUIVALENT = {
    'ck-unstripped': 'check hands its stripped draft to deriveFindings, the ledgers and the records, and each reads a section or deep dive by the members it names (id, title, paragraphs, subsections, disposition, walk), never by enumerating its members; the schema check admits any string at pageType and viewOmitted, so with them left in place every finding and record is the same. The strip is the requirement\'s "every other reader is handed a v24 draft without them", kept as a guard for a later reader; the reader that does enumerate members, the review packet, is pinned by the packet test',
    'rd-unstripped': 'render builds DossierDraft from named members of each section and deep dive and re-derives findings over a draft whose schema admits any string at pageType and viewOmitted, so the pages, machine.json and records are the same bytes with them left in place; the byte-identity test pins the outcome, and the strip stays as the requirement\'s guard',
    'rm-unstripped': 'measureDraft checks the shape against the draft\'s own schema, which for v24 admits any string at pageType and viewOmitted, and then hands the draft to figureFit and readingLedger, which read a section or deep dive by the members they name, never by enumerating its members; the probe test "measures a draft with its pages\' types and omissions as the same draft without them" passes under this mutant, so the measure is the same',
    'rd-question-any-version': 'a draft of schema v23 or earlier that carries `question` draws a field-version finding, so it never passes check and render refuses it before reading a diagram; no rendered draft of an earlier schema can carry a question for the ungated reading to show',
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
        'format': 'mutation-run/1', 'bead': 'syzygy-3efd.41', 'date': '2026-11-30', 'ranAt': commit, 'subject': subject,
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
