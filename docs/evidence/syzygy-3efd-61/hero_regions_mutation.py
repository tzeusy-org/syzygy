#!/usr/bin/env python3
"""Mutation run for syzygy-3efd.61: each mutant replaces `old` with `new` exactly once, runs the command, restores the file."""
import hashlib, json, os, subprocess, sys, tempfile

WT = '/home/orca/orca/projects/syzygy/.worktrees/parallel-agents/syzygy-3efd.61'
OUT = sys.argv[1]
TESTS = ['packages/polaris-dossier/src/hero-regions.test.ts', 'apps/three-surface-poc/src/polaris-generation/hero-poles.browser.test.ts', 'packages/polaris-dossier/src/brief.test.ts', 'packages/polaris-dossier/src/draft-schema.test.ts', 'packages/polaris-dossier/src/containment-figure.test.ts', 'apps/three-surface-poc/src/polaris-generation/dossier-reading.test.ts']
HR = 'packages/polaris-dossier/src/hero-regions.ts'
CD = 'packages/polaris-dossier/src/check-derive.ts'
CK = 'packages/polaris-dossier/src/check.ts'
RD = 'packages/polaris-dossier/src/render.ts'
DS = 'packages/polaris-dossier/src/draft-schema.ts'
BR = 'packages/polaris-dossier/src/brief.ts'
SITE = 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts'
WALK = 'apps/three-surface-poc/src/polaris-generation/dossier-walk.ts'
MUTANTS = [
    ('bounds-lower', HR, "regions.length < HERO_REGION_BOUNDS[0] || ", ""),
    ('bounds-upper', HR, "Object.freeze([1, 50] as const)", "Object.freeze([1, 51] as const)"),
    ('members-not-exact', HR, "!exactly(region, ['element', 'pole'])", "!isRecord(region)"),
    ('element-type', HR, "typeof region['element'] !== 'string' || ", ""),
    ('element-unchecked', HR, "if (!drawn.has(region.element)) out.push(", "if (drawn.size < 0) out.push("),
    ('duplicate-unchecked', HR, "else if (seen.has(region.element))", "else if (false && seen.has(region.element))"),
    ('pole-missing-unchecked', HR, "if (count === 0) out.push(", "if (count < 0) out.push("),
    ('pole-shared-unchecked', HR, "else if (count > 1) out.push(", "else if (count > 2) out.push("),
    ('strip-dropped', HR, "return hero === undefined ? doc : withoutMember(doc, hero) as T;", "return doc;"),
    ('omitted-guard-dropped', HR, " && !Object.hasOwn(hero, 'omitted') ? hero", " ? hero"),
    ('field-version-dropped', HR, "  if (hero === undefined || !exactly(hero, ['figure', HERO_REGIONS_FIELD]) ||", "  if (true ||"),
    ('field-version-any-shape', HR, "  if (hero === undefined || !exactly(hero, ['figure', HERO_REGIONS_FIELD]) ||", "  if (hero === undefined ||"),
    ('render-pole-not-unique', HR, "if (indices.length === 1 && !out.has(region.element))", "if (indices.length >= 1 && !out.has(region.element))"),
    ('detail-name-unscreened', HR, ".length === 0 ? value : `\\`${at}\\``", ".length >= 0 ? value : `\\`${at}\\``"),
    ('graph-kind-unread', HR, "return diagram !== undefined && GRAPH_KINDS.has(diagram['kind']) ? diagram : undefined;", "return diagram;"),
    ('hero-kind-members', CD, "if (!(DIAGRAM_KINDS as readonly unknown[]).includes(diagram['kind'])) {", "if (membersOfKind(diagram['kind'], doc['schemaVersion'])?.[0] !== 'nodes') {"),
    ('field-version-unprepended', CD, "  return [...regions, ...heroFormFindings(doc)];", "  return heroFormFindings(given);"),
    ('check-findings-dropped', CK, "findings.push(...heroRegionFindings(walked));", "void heroRegionFindings;"),
    ('check-strip-dropped', CK, "doc = withoutHeroRegions(withoutCodeMarks(withoutLevels(withoutWalks(doc))));", "doc = withoutCodeMarks(withoutLevels(withoutWalks(doc))); void withoutHeroRegions;"),
    ('render-strip-dropped', RD, "doc = withoutHeroRegions(withoutCodeMarks(withoutLevels(withoutWalks(doc))));", "doc = withoutCodeMarks(withoutLevels(withoutWalks(doc))); void withoutHeroRegions;"),
    ('render-findings-dropped', RD, "  findings.push(...heroRegionFindings(walked));\n", "  void heroRegionFindings;\n"),
    ('render-regions-unpassed', RD, ", ...(heroRegions.size === 0 ? {} : { heroRegions })", ""),
    ('form-is-v18', DS, "export const hasHeroRegionForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V19;", "export const hasHeroRegionForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V18;"),
    ('schema-doc-unregioned', DS, "root: withHeroRegions(planned)", "root: planned"),
    ('brief-paragraph-dropped', BR, "    REGIONS_PARAGRAPH,\n    '',\n", ""),
    ('site-hue-dropped', SITE, '<span class="walk-node"${regionHue(box.id)} style=', '<span class="walk-node" style='),
    ('site-link-dropped', SITE, "${regionAt(box.id)}${zoomAt(box.id)}</span>`).join('');", "${zoomAt(box.id)}</span>`).join('');"),
    ('site-hidden-label-dropped', SITE, '<span class="visually-hidden">${escape(nodes.get(id)!.label)}, explained in </span>', ''),
    ('site-list-dropped', SITE, "poleText(item, regionPole(from, d.nodes[k]!.id))", "item"),
    ('site-not-hero-only', SITE, "const pole = asHero && !isBase(n.id) ? regionPole(from, n.id)", "const pole = !isBase(n.id) ? regionPole(from, n.id)"),
    ('site-css-unflagged', SITE, "    if (regions.size > 0) heroPolePages.add(from);\n", ""),
    ('site-layer-needs-zoom', SITE, "if (steps === undefined && zooms.size === 0 && regions.size === 0) return undefined;", "if (steps === undefined && zooms.size === 0) return undefined;"),
    ('site-href-not-map', SITE, "href: poleTarget(from, pole) };", "href: pole.path ?? '' };"),
    ('css-border-hairline', WALK, "box-sizing:border-box;border:${tokens.line.focus} solid var(--line)", "box-sizing:border-box;border:${tokens.line.hairline} solid var(--line)"),
    ('css-pointer-none', WALK, ".zoom-only .hero-pole{pointer-events:auto}", ""),
    ('css-hue-border-dropped', WALK, "[data-hue]>.hero-pole{border-color:var(--accent)}", ""),
    ('css-pass-through-dropped', WALK, ": heroPole ? ZOOM_PASS_THROUGH_CSS : ''}", ": ''}"),
    ('css-outline-solid', WALK, "outline:${tokens.line.emphasis} dashed var(--ink);outline-offset:${tokens.line.focus}}`\n  + `.hero-pole-name", "outline:${tokens.line.emphasis} solid var(--ink);outline-offset:${tokens.line.focus}}`\n  + `.hero-pole-name"),
    ('css-name-small', WALK, "text-overflow:ellipsis;font-size:${tokens.type.walkBadge};", "text-overflow:ellipsis;font-size:10px;"),
    ('css-name-top-right', WALK, ".hero-pole-name{position:absolute;left:${tokens.length.none};", ".hero-pole-name{position:absolute;right:${tokens.length.none};"),
    ('css-name-wraps', WALK, "white-space:nowrap;overflow:hidden;", "overflow:hidden;"),
    ('css-name-no-ellipsis', WALK, "overflow:hidden;text-overflow:ellipsis;", "overflow:hidden;"),
    ('css-name-unbounded', WALK, "top:${tokens.length.none};max-width:${tokens.length.full};box-sizing:border-box;`", "top:${tokens.length.none};box-sizing:border-box;`"),
    ('css-name-beside-zoom-full', WALK, "\n  + `.hero-pole:has(~.zoom-link) .hero-pole-name{max-width:${tokens.length.heroPoleNameBesideZoom}}`;", ";"),
    ('css-zoom-moved-down', WALK, "max-width:${tokens.length.heroPoleNameBesideZoom}}`;", "max-width:${tokens.length.heroPoleNameBesideZoom}}.hero-pole~.zoom-link{top:auto;bottom:${tokens.length.none}}`;"),
]

EQUIVALENT = {
    'render-findings-dropped': 'render reads only the frozen revision check passed, and check reports the same findings over the same bytes, so no draft reaching this line carries a region finding; the line mirrors 2.54, which render.ts also re-reports',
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
        'format': 'mutation-run/1', 'bead': 'syzygy-3efd.61', 'date': '2026-11-29', 'ranAt': commit, 'subject': subject,
        'command': 'SYZYGY_POC_BROWSER=<chromium-1223> npx vitest run ' + ' '.join(TESTS) + ' --reporter=json',
        'round': int(os.environ.get('MUT_ROUND', '1')), 'method': 'Round 3 aligns the code to the 2.59 text repaired under review R-HEROPOLES-SPEC-1: the Pole name at the top left, cut on one line with an ellipsis and kept short of a zoom link, the zoom link no longer moved, and the field-version finding for a hero of exactly figure and regions; seven CSS mutants and one check mutant are added, and css-name-small and field-version-dropped retarget the changed fragments. Round 1 (at 32809ac55) left six survivors: four closed by tests (a hero of both forms, a shared label at render, a non-graph hero diagram, a non-hero figure drawing a region element), one by removing the never-reported `$.hero.regions` schema path, and one recorded equivalent. Each mutant replaces old with new once in the named file at ranAt, runs the six test files (the browser test with the Chromium named in command), and restores the file', 
        'mutants': out, 'killed': sum(m['killed'] for m in out),
        'killedByAssertion': sum(1 for m in out if m['killed'] and any(f['message'].startswith('AssertionError') for f in m['failedTests'])),
        'total': len(out),
        'equivalent': sum(1 for m in out if 'equivalent' in m),
        'survivedNotEquivalent': [m['id'] for m in out if not m['killed'] and 'equivalent' not in m],
    }
    open(OUT, 'w', encoding='utf-8').write(json.dumps(record, indent=2, ensure_ascii=False) + '\n')

if __name__ == '__main__':
    main()
