#!/usr/bin/env python3
"""Mutation run for syzygy-3efd.42 (the deployment view, REQ-polaris-generation-034 version 2.77): each mutant replaces `old` with `new`
exactly once, runs the command, restores the file."""
import hashlib, json, os, subprocess, sys, tempfile

WT = '/home/orca/orca/projects/syzygy/.worktrees/parallel-agents/syzygy-3efd.42'
OUT = sys.argv[1]
TESTS = ['packages/polaris-dossier/src/deployment-view.test.ts', 'packages/polaris-dossier/src/deployment-view-pages.test.ts',
         'packages/polaris-dossier/src/brief.test.ts', 'packages/polaris-dossier/src/draft-schema.test.ts', 'packages/polaris-dossier/src/page-views.test.ts',
         'apps/three-surface-poc/src/polaris-generation/dossier-infrastructure-map.test.ts']
DV = 'packages/polaris-dossier/src/deployment-view.ts'
PV = 'packages/polaris-dossier/src/page-views.ts'
DS = 'packages/polaris-dossier/src/draft-schema.ts'
CK = 'packages/polaris-dossier/src/check.ts'
RD = 'packages/polaris-dossier/src/render.ts'
BR = 'packages/polaris-dossier/src/brief.ts'
SITE = 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts'
CORE = 'packages/polaris-generation-core/src/local-render.ts'
METHOD = 'Each mutant replaces old with new once in the named file at ranAt, runs the listed test files, and restores the file'
MUTANTS = [
    # The rule.
    ('dv-reads-makefile', DV, "Object.freeze([COMPOSE_FILE.id, KUBERNETES_MANIFEST.id, TERRAFORM_CONFIGURATION.id]);", "Object.freeze([COMPOSE_FILE.id, KUBERNETES_MANIFEST.id, TERRAFORM_CONFIGURATION.id, 'makefile']);"),
    ('dv-drops-terraform', DV, "Object.freeze([COMPOSE_FILE.id, KUBERNETES_MANIFEST.id, TERRAFORM_CONFIGURATION.id]);", "Object.freeze([COMPOSE_FILE.id, KUBERNETES_MANIFEST.id]);"),
    ('dv-bound-26', CORE, "export const COMPUTED_MAP_MAX_BOXES = 25;", "export const COMPUTED_MAP_MAX_BOXES = 26;"),
    ('dv-bound-24', CORE, "export const COMPUTED_MAP_MAX_BOXES = 25;", "export const COMPUTED_MAP_MAX_BOXES = 24;"),
    ('dv-bound-own', DV, "export const DEPLOYMENT_VIEW_MAX_BOXES = COMPUTED_MAP_MAX_BOXES;", "export const DEPLOYMENT_VIEW_MAX_BOXES = 26;"),
    ('dv-entries-not-required', DV, "  if (!DEPLOYMENT_VIEW_RULES.every((rule) => entries.some((r) => r.rule === rule))) return 'manifests';\n", ""),
    ('dv-entries-any', DV, "if (!DEPLOYMENT_VIEW_RULES.every((rule) => entries.some((r) => r.rule === rule))) return 'manifests';", "if (entries.length === 0) return 'manifests';"),
    ('dv-image-any-file', DV, "other.fact === 'service-image' && other.path === fact.path && ", "other.fact === 'service-image' && "),
    ('dv-image-any-service', DV, " && text(other, 'service') === text(fact, 'service'));", ");"),
    ('dv-image-dropped', DV, "label: image.length === 1 ? `service ${text(fact, 'service')}: ${text(image[0]!, 'image')}` : `service ${text(fact, 'service')}` }];", "label: `service ${text(fact, 'service')}` }];"),
    ('dv-image-first-of-many', DV, "label: image.length === 1 ? ", "label: image.length >= 1 ? "),
    ('dv-kind-name-swapped', DV, "`${text(fact, 'kind')} ${fact['name']}`", "`${fact['name']} ${text(fact, 'kind')}`"),
    ('dv-null-name-words', DV, "`${text(fact, 'kind')} with no name`", "`${text(fact, 'kind')}`"),
    ('dv-resource-dropped', DV, "      case 'terraform-resource': return [{ id: fact.id, label: `${text(fact, 'type')} ${text(fact, 'name')}` }];\n", ""),
    ('dv-module-dropped', DV, "      case 'terraform-module': return [{ id: fact.id, label: `module ${text(fact, 'name')}` }];\n", ""),
    ('dv-module-word', DV, "label: `module ${text(fact, 'name')}`", "label: `${text(fact, 'name')}`"),
    ('dv-port-boxed', DV, "      default: return [];", "      case 'service-port': return [{ id: fact.id, label: text(fact, 'port') }];\n      default: return [];"),
    ('dv-too-many-drawn', DV, "  if (boxes.length > DEPLOYMENT_VIEW_MAX_BOXES) return { state: 'too-many', reason, boxes, arrows: [] };\n", ""),
    ('dv-arrow-any-file', DV, "facts.find((fact) => fact.fact === 'service' && fact.path === path && ", "facts.find((fact) => fact.fact === 'service' && "),
    ('dv-arrow-reversed', DV, "[{ id: fact.id, from, to }]", "[{ id: fact.id, from: to, to: from }]"),
    ('dv-arrow-undeclared-drawn', DV, "return from === undefined || to === undefined ? [] : [{ id: fact.id, from, to }];", "return from === undefined ? [] : [{ id: fact.id, from, to: to ?? from }];"),
    ('dv-unread-ignored', DV, "  if (entries.some((r) => r.unknown > 0 || r.filesNotListed > 0)) return 'unread';\n", ""),
    ('dv-unread-unknown-only', DV, "r.unknown > 0 || r.filesNotListed > 0", "r.unknown > 0"),
    ('dv-not-listed-ignored', DV, "  if (member.factsNotListed > 0) return 'not-listed';\n", ""),
    ('dv-withheld-ignored', DV, "  if (entries.some((r) => r.secretPathsLeftOut > 0)) return 'withheld';\n", ""),
    ('dv-set-apart-ignored', DV, "  if (entries.some((r) => r.setApart > 0)) return 'set-apart';\n", ""),
    ('dv-values-ignored', DV, "  if (entries.some((r) => r.valuesLeftOut > 0)) return 'values-left-out';\n", ""),
    ('dv-order-unread-first', DV, "  if (entries.some((r) => r.setApart > 0)) return 'set-apart';\n  if (entries.some((r) => r.unknown > 0 || r.filesNotListed > 0)) return 'unread';\n", "  if (entries.some((r) => r.unknown > 0 || r.filesNotListed > 0)) return 'unread';\n  if (entries.some((r) => r.setApart > 0)) return 'set-apart';\n"),
    ('dv-unknown-member-none', DV, "  if (member === undefined || member.state !== 'derived') return 'manifests';", "  if (member === undefined || member.state !== 'derived') return null;"),
    ('dv-unread-all-recognizers', DV, "const entries = member.recognizers.filter((r) => DEPLOYMENT_VIEW_RULES.includes(r.rule));", "const entries = member.recognizers;"),
    ('dv-partial-dropped', DV, "    return { state: 'drawn', reason, boxes, arrows };", "    return { state: 'drawn', reason: null, boxes, arrows };"),
    ('dv-none-despite-reason', DV, "  return reason === null ? { state: 'none-declared', reason, boxes: [], arrows: [] } : ", "  return true ? { state: 'none-declared', reason, boxes: [], arrows: [] } : "),
    # Table v2 and the findings.
    ('pv-v2-for-v25', DS, "export const hasDeploymentViewForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V26;", "export const hasDeploymentViewForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V26 || version === LOCAL_DRAFT_SCHEMA_VERSION_V25;"),
    ('ds-v26-not-v25', DS, "export const hasTermForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V25 || hasDeploymentViewForm(version);", "export const hasTermForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V25;"),
    ('pv-derived-any-state', PV, " && deploymentViewState === 'drawn';", ";"),
    ('pv-derived-dropped', PV, "    if (derived) { if (omits) out.push(", "    if (false) { if (omits) out.push("),
    ('pv-derived-omit-silent', PV, "    if (derived) { if (omits) out.push({ kind: 'page-view', at: `${at}.${VIEW_OMITTED_FIELD}`, detail: PAGE_VIEW_DETAIL.derived(place) }); }", "    if (derived) { /* none */ }"),
    ('pv-derived-detail', PV, "Syzygy draws the deployment view the repository declares on this page; remove", "Syzygy draws the deployment view on this page; remove"),
    ('pv-derived-any-row', PV, "(PAGE_VIEW_DERIVED_V2[type as string] ?? []).length > 0 && ", ""),
    ('ck-state-not-passed', CK, "findings.push(...pageViewFindings(paged, findings, deploymentView(manifestFacts).state));", "findings.push(...pageViewFindings(paged, findings));"),
    ('ds-v26-unread', DS, "LOCAL_DRAFT_SCHEMA_VERSION_V25, LOCAL_DRAFT_SCHEMA_VERSION_V26] as const);", "LOCAL_DRAFT_SCHEMA_VERSION_V25] as const);"),
    ('ds-issues-v25', DS, "export const LOCAL_DRAFT_SCHEMA_VERSION = LOCAL_DRAFT_SCHEMA_VERSION_V26;", "export const LOCAL_DRAFT_SCHEMA_VERSION = LOCAL_DRAFT_SCHEMA_VERSION_V25;"),
    ('ds-table-v1-named', DS, "from page-view table polaris-dossier-page-views-v2:", "from page-view table polaris-dossier-page-views-v1:"),
    ('pv-pages-unproduced', PV, "if (page[PAGE_TYPE_FIELD] !== type || typeof id !== 'string' || !produced(page) || ", "if (page[PAGE_TYPE_FIELD] !== type || typeof id !== 'string' || "),
    ('pv-pages-own-placement', PV, "    return has ? [] : [{ kind: home, id }];", "    return [{ kind: home, id }];"),
    ('pv-pages-any-type', PV, "if (page[PAGE_TYPE_FIELD] !== type || typeof id !== 'string'", "if (typeof id !== 'string'"),
    ('pv-pages-no-dives', PV, "  return pagesOf(doc).flatMap(({ page, home }) => {", "  return pagesOf(doc).filter(({ home }) => home === 'section').flatMap(({ page, home }) => {"),
    # The render.
    ('rd-view-for-v25', RD, "const deploymentPages = hasDeploymentViewForm(doc['schemaVersion']) ? pagesShowingDeploymentView(doc) : undefined;", "const deploymentPages = pagesShowingDeploymentView(doc);"),
    ('pv-showing-omitting', PV, "  return pagesOwingView(doc, 'deployment').filter((page) => !omitting.has(`${page.kind} ${page.id}`));", "  return pagesOwingView(doc, 'deployment');"),
    ('site-not-derived-silent', SITE, "return drawn === undefined ? deploymentNotDerived(view) : `${drawn.html}${deploymentPartial(view)}`;", "return drawn === undefined ? '' : `${drawn.html}${deploymentPartial(view)}`;"),
    ('site-not-derived-unmarked', SITE, "`<p class=\"deployment-omitted\" data-deployment-view=\"${view.state}\" data-epistemic=\"unknown\">${DEPLOYMENT_VIEW_NOT_DERIVED}</p>`", "`<p class=\"deployment-omitted\" data-deployment-view=\"${view.state}\">${DEPLOYMENT_VIEW_NOT_DERIVED}</p>`"),
    ('site-not-derived-words', SITE, "check drew it from the tree, and this render did not derive it.';", "it is not drawn here.';"),
    ('site-inferred-unmarked', SITE, "(oneForm && element.epistemic === 'inferred' ? ' (inferred)' : '')", "''"),
    ('site-inferred-on-map', SITE, "(oneForm && element.epistemic === 'inferred' ? ' (inferred)' : '')", "(element.epistemic === 'inferred' ? ' (inferred)' : '')"),
    ('site-inferred-arrows-unmarked', SITE, "${shown(byId.get(arrow.to)!)}${marked(arrow)}</li>", "${shown(byId.get(arrow.to)!)}</li>"),
    ('site-page-figure-dropped', SITE, "      + deploymentOn('section', section.id);", "      + '';"),
    ('site-dive-figure-dropped', SITE, "      + deploymentOn('deep-dive', dive.id);", "      + '';"),
    ('site-page-two-forms', SITE, "const drawn = deploymentFigure(view, `_deployment-${kind}-${id}`, true);", "const drawn = deploymentFigure(view, `_deployment-${kind}-${id}`);"),
    ('site-page-index', SITE, "const drawn = deploymentFigure(view, `_deployment-${kind}-${id}`, true);", "const drawn = deploymentFigure(view, `deployment-${id}`, true);"),
    ('site-page-partial-dropped', SITE, "return drawn === undefined ? deploymentNotDerived(view) : `${drawn.html}${deploymentPartial(view)}`;", "return drawn === undefined ? deploymentNotDerived(view) : drawn.html;"),
    ('site-map-partial-dropped', SITE, "    case 'drawn': return deploymentPartial(view);", "    case 'drawn': return '';"),
    ('site-one-form-list-hidden', SITE, "<ol class=\"deployment-list\" id=\"diagram-text-${index}\">", "<ol class=\"map-list\" id=\"diagram-text-${index}\">"),
    ('site-not-declared-dropped', SITE, "${reason === 'manifests' ? '' : DEPLOYMENT_VIEW_NOT_DECLARED}", ""),
    ('site-withheld-reason', SITE, "  withheld: 'a candidate file of these rules is left out because its path matches a secret detector',", "  withheld: 'a file was left out',"),
    ('site-set-apart-reason', SITE, "  'set-apart': 'a candidate file of these rules is set apart as vendored, generated or test content',", "  'set-apart': 'a file was set apart',"),
    ('site-values-reason', SITE, "  'values-left-out': 'a value in a file of these rules was left out by the value check, so its fact is not recorded',", "  'values-left-out': 'a value was left out',"),
    ('site-machine-reason', SITE, "state: view.state, reason: view.reason, boxes:", "state: view.state, boxes:"),
    ('site-page-kind-ignored', SITE, ".some(page => page.kind === kind && page.id === id)", ".some(page => page.id === id)"),
    ('site-caption', SITE, "export const DEPLOYMENT_VIEW_CAPTION = 'Deployment view: what the Compose, Kubernetes and Terraform files declare';", "export const DEPLOYMENT_VIEW_CAPTION = 'Deployment view';"),
    ('site-question', SITE, "  deployment: 'What does the repository declare it deploys, and what depends on what?',", "  deployment: 'What is deployed?',"),
    ('site-question-dropped', SITE, "    FIXED_FIGURE_QUESTIONS.deployment, oneForm);", "    undefined, oneForm);"),
    ('site-arrow-label', SITE, "label: 'depends on', epistemic: 'inferred' as const", "label: 'needs', epistemic: 'inferred' as const"),
    ('site-ids-dropped', SITE, "view.boxes.map(box => ({ id: box.id, label: box.label, epistemic: 'inferred' as const, attributes: ` data-manifest-id=\"${escape(box.id)}\"` })),", "view.boxes.map(box => ({ id: box.id, label: box.label, epistemic: 'inferred' as const, attributes: '' })),"),
    ('site-map-index', SITE, "deploymentFigure(view, 'map-infrastructure-1')", "deploymentFigure(view, 'map-infrastructure-0')"),
    ('site-figure-after-list', SITE, "const body = `${view === undefined ? '' : `${figure?.html ?? ''}${deploymentNote(view)}`}<h2>Every declared fact</h2><ul class=\"map-facts\">${list}</ul>`;", "const body = `<h2>Every declared fact</h2><ul class=\"map-facts\">${list}</ul>${view === undefined ? '' : `${figure?.html ?? ''}${deploymentNote(view)}`}`;"),
    ('site-ending-old', SITE, "  const ending = view === undefined ? 'No figure is drawn: no rule of this version draws one from these facts.'\n    : ", "  const ending = view === undefined || true ? 'No figure is drawn: no rule of this version draws one from these facts.'\n    : "),
    ('site-figures-zero', SITE, "widths: figure === undefined ? [] : [figure.width], figures: figure === undefined ? 0 : 1,", "widths: figure === undefined ? [] : [figure.width], figures: 0,"),
    ('site-unknown-note-dropped', SITE, "`${manifestUnknown(revision, 'infrastructure files')}${view === undefined ? '' : deploymentNote(view)}`", "`${manifestUnknown(revision, 'infrastructure files')}`"),
    ('site-none-sentence', SITE, "No deployment view is drawn: no Compose file, Kubernetes manifest or Terraform configuration of the tree declares", "No deployment view is drawn: the tree declares"),
    ('site-unread-reason', SITE, "  unread: 'a candidate file of these rules is Unknown, or is read and counted and not listed',", "  unread: 'a file was not read',"),
    ('site-not-listed-reason', SITE, "  'not-listed': 'facts of the manifest files are counted and not listed',", "  'not-listed': 'facts are not listed',"),
    ('site-manifests-reason', SITE, "  manifests: 'the infrastructure files of the tree are not established at this render',", "  manifests: 'not established',"),
    ('site-unknown-unmarked', SITE, "data-deployment-view=\"unknown\" data-epistemic=\"unknown\">", "data-deployment-view=\"unknown\">"),
    ('site-too-many-silent', SITE, "    case 'too-many': return `<p class=\"map-note\">${view.boxes.length} deployment boxes are declared: too many to draw in one figure, so they are listed below.</p>${deploymentPartial(view)}`;", "    case 'too-many': return deploymentPartial(view);"),
    ('site-machine-dropped', SITE, "    ...(view === undefined ? {} : { deploymentView: { rule: 'deployment-view', ruleVersion: 1, state: view.state, reason: view.reason, boxes: view.boxes.length, arrows: view.arrows.length } }),\n", ""),
    ('site-machine-counts', SITE, "boxes: view.boxes.length, arrows: view.arrows.length } }", "boxes: view.boxes.length, arrows: view.boxes.length } }"),
    ('site-view-unpassed', SITE, "infrastructureMap(maps.manifests, maps.derived, local?.deploymentView),", "infrastructureMap(maps.manifests, maps.derived),"),
    # The brief.
    ('br-version', BR, "export const BRIEF_VERSION = 'polaris-dossier-brief-v34';", "export const BRIEF_VERSION = 'polaris-dossier-brief-v32';"),
    ('br-table-v1', BR, "PAGE_VIEW_PARAGRAPH.replace('polaris-dossier-page-views-v1', 'polaris-dossier-page-views-v2');", "PAGE_VIEW_PARAGRAPH;"),
    ('br-paragraph-dropped', BR, "    DEPLOYMENT_VIEW_PARAGRAPH,\n    '',\n", ""),
    ('br-paragraph-word', BR, "that page then has its view, so give it no `viewOmitted`.", "that page then has its view."),
]
ONLY = [m for m in os.environ.get('MUT_ONLY', '').split(',') if m]
if ONLY:
    MUTANTS = [m for m in MUTANTS if m[0] in ONLY]
    assert len(MUTANTS) == len(ONLY), 'MUT_ONLY names an unknown mutant'
EQUIVALENT = {
    'pv-pages-unproduced': 'the renderer draws a page\'s figures only on a produced section (an unproduced one renders its notice and returns before its figures) and only produced deep dives have pages, so a page that is not produced, listed or not, never shows the view; the list that pagesOwingView returns reaches no byte through an unproduced page',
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
        'format': 'mutation-run/1', 'bead': 'syzygy-3efd.42', 'date': '2026-12-01', 'ranAt': commit, 'subject': subject,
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
