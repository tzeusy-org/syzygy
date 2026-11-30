#!/usr/bin/env python3
"""Mutation run for syzygy-3efd.48 (atlas pages, rules atlas-trigger and atlas-cards version 1, REQ-polaris-generation-034 version 2.73):
each mutant replaces `old` with `new` exactly once in a scratch worktree detached at the reviewed commit, runs the tests, and restores the
file. Usage: atlas_pages_mutation.py <worktree> <out.json> [--dry]"""
import hashlib, json, os, subprocess, sys, tempfile

WT = sys.argv[1]
OUT = sys.argv[2]
TMP = os.environ.get('TMPDIR', tempfile.gettempdir())
TESTS = ['packages/polaris-dossier/src/atlas.test.ts', 'packages/polaris-dossier/src/render.test.ts',
         'apps/three-surface-poc/src/polaris-generation/dossier-atlas.test.ts', 'apps/three-surface-poc/src/polaris-generation/dossier-size-coverage.test.ts']
AT = 'packages/polaris-dossier/src/atlas.ts'
SC = 'packages/polaris-dossier/src/size-coverage.ts'
DR = 'packages/polaris-dossier/src/derive-rules.ts'
RD = 'packages/polaris-dossier/src/render.ts'
AP = 'apps/three-surface-poc/src/polaris-generation/dossier-atlas.ts'
PG = 'apps/three-surface-poc/src/polaris-generation/dossier-size-coverage.ts'
SITE = 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts'
METHOD = ('Each mutant replaces old with new once in the named file at ranAt, in a scratch worktree detached at ranAt, runs the four test '
          'files named in command, and restores the file')
MUTANTS = [
    # Rule atlas-trigger version 1: bounds and conditions.
    ('dr-bound-301', DR, "id: 'atlas-trigger', version: 1, bound: 300,", "id: 'atlas-trigger', version: 1, bound: 301,"),
    ('at-units-inclusive', AT, "units = sizeMap.tier.units > ATLAS_TRIGGER.bound ? 'holds' : 'false';", "units = sizeMap.tier.units >= ATLAS_TRIGGER.bound ? 'holds' : 'false';"),
    ('at-manifest-inclusive', AT, "manifestUnits > ATLAS_TRIGGER.bound ? 'holds' : 'false';", "manifestUnits >= ATLAS_TRIGGER.bound ? 'holds' : 'false';"),
    ('at-floor-decides', AT, "t !== null && !floor ? 'false' : 'undecided';", "t !== null ? 'false' : 'undecided';"),
    ('at-null-tier-false', AT, "t !== null && !floor ? 'false' : 'undecided';", "!floor ? 'false' : 'undecided';"),
    ('at-tier-ignored', AT, "tier = t === 'atlas' ? 'holds' :", "tier = false ? 'holds' :"),
    ('at-unknown-map-false', AT, "    tier = 'undecided'; units = 'undecided';\n", "    tier = 'false'; units = 'false';\n"),
    ('at-unlisted-false', AT, "manifestUnits === null ? 'undecided' :", "manifestUnits === null ? 'false' :"),
    ('at-undecided-as-not-triggered', AT, "if (!holds && undecided.length === 0) return", "if (!holds) return"),
    ('at-manifest-ignored', AT, " || manifestCondition === 'holds';", ";"),
    ('at-units-ignored', AT, " || unitCondition === 'holds' ||", " ||"),
    ('at-no-listing-derived', AT, "if (entries === null || units === null) return atlasUnknown(", "if (false) return atlasUnknown("),
    ('dr-words', DR, "or more than 300 manifest units", "or more than 300 units"),
    # Manifest units: path-only population, secret first, set apart.
    ('at-gitlinks-counted', AT, "new Set(['100644', '100755', '120000'])", "new Set(['100644', '100755', '120000', '160000'])"),
    ('at-five-recognizers', AT, "MANIFEST_RECOGNIZERS.slice(0, 4)", "MANIFEST_RECOGNIZERS.slice(0, 5)"),
    ('at-set-apart-counted', AT, "    if (!leftOut && recognizer.setsApart && setApartPath(entry.path)) continue;\n", ""),
    ('at-secret-after-set-apart', AT, "if (!leftOut && recognizer.setsApart", "if (recognizer.setsApart"),
    ('at-secret-path-only', AT, "secretOrUnder(entry.path.split('/'), isSecretPath)", "isSecretPath(entry.path)"),
    ('at-secret-not-left-out', AT, "    if (unit.leftOut) { leftOut++; continue; }\n", ""),
    ('at-units-unsorted', AT, "return units.sort((a, b) => byCodeUnit(a.path, b.path));", "return units;"),
    # The split: read in depth.
    ('sc-deep-read-unscreened', SC, " && screen.screenPath(entry.path) === undefined && read.has(entry.path)", " && read.has(entry.path)"),
    ('sc-deep-read-vendored', SC, "entries.filter((entry) => firstParty(entry) && screen.screenPath", "entries.filter((entry) => screen.screenPath"),
    ('sc-null-inspected-empty', SC, "  if (inspected === null) return null;\n  const read = new Set(inspected);", "  const read = new Set(inspected ?? []);"),
    ('at-read-nearest-not-stopped', AT, "      for (const unit of held) unit.read = true;\n      break;", "      for (const unit of held) unit.read = true;"),
    ('at-read-one-of-dir', AT, "for (const unit of held) unit.read = true;", "held[0]!.read = true;"),
    ('at-read-root-skipped', AT, "byDir.get(i === 0 ? '.' : segments.slice(0, i).join('/'))", "byDir.get(segments.slice(0, i).join('/'))"),
    ('at-split-unknown-not-carded', AT, "if (deepRead !== null && unit.read)", "if (unit.read)"),
    ('at-read-count-null-zero', AT, "readInDepth: deepRead === null ? null : readCount,", "readInDepth: readCount,"),
    ('at-split-always-derived', AT, "split: deepRead === null ? 'unknown' : 'derived',", "split: 'derived',"),
    ('at-read-list-unbounded', AT, "readUnits.slice(0, ATLAS_CARDS.listed)", "readUnits"),
    ('at-read-not-listed-zero', AT, "readInDepthNotListed: readUnits.length - readInDepth.length,", "readInDepthNotListed: 0,"),
    # Names.
    ('at-name-any-fact', AT, "    if (fact.fact !== 'package' && fact.fact !== 'module') continue;\n", ""),
    ('at-name-last-fact', AT, "if (!names.has(key) && typeof name === 'string')", "if (typeof name === 'string')"),
    ('at-name-other-rule', AT, "const key = `${fact.rule}\\u0000${fact.path}`;", "const key = `${NPM_RULE}\\u0000${fact.path}`;"),
    ('at-name-not-withheld', AT, "return screen.isSecretPath(name) ? { name: null, nameState: 'withheld' } : { name, nameState: 'declared' };", "return { name, nameState: 'declared' };"),
    ('at-name-withheld-shown', AT, "{ name: null, nameState: 'withheld' }", "{ name, nameState: 'withheld' }"),
    ('at-name-unknown-guessed', AT, "if (name === undefined) return { name: null, nameState: 'unknown' };", "if (name === undefined) return { name: unit.path, nameState: 'declared' };"),
    ('at-names-unknown-uncounted', AT, "    if (nameState === 'unknown') namesUnknown++;\n    else if", "    if"),
    ('at-names-withheld-uncounted', AT, "    else if (nameState === 'withheld') namesWithheld++;\n", ""),
    # Dependents.
    ('at-dependents-scanned-zero', AT, "if (imports.state !== 'derived' || imports.scanned === 0) return null;", "if (imports.state !== 'derived') return null;"),
    ('at-dependents-self-counted', AT, "    if (edge.from === edge.to) continue;\n", ""),
    ('at-dependents-not-distinct', AT, "into.size) : null,", "dependents.size) : null,"),
    ('at-dependents-any-rule', AT, "dependents: unit.rule === NPM_RULE && dependents !== null", "dependents: dependents !== null"),
    ('at-dependents-absent-null', AT, "(into === undefined ? 0 : into.size)", "(into === undefined ? null : into.size)"),
    # Domains, pages and bounds.
    ('at-root-domain-unlisted', AT, "if (at < 0) return ATLAS_ROOT_DOMAIN;", "if (at < 0) return ATLAS_UNLISTED_DOMAIN;"),
    ('at-unlisted-dir-domain', AT, "return listedDirs.has(top) ? `${top}/` : ATLAS_UNLISTED_DOMAIN;", "return `${top}/`;"),
    ('at-domain-rank-root-last', AT, "domain === ATLAS_ROOT_DOMAIN ? [0, ''] :", "domain === ATLAS_ROOT_DOMAIN ? [3, ''] :"),
    ('at-domain-rank-unlisted-first', AT, "domain === ATLAS_UNLISTED_DOMAIN ? [2, ''] :", "domain === ATLAS_UNLISTED_DOMAIN ? [-1, ''] :"),
    ('dr-per-page-51', DR, "perPage: 50, listed: 2_000", "perPage: 51, listed: 2_000"),
    ('dr-listed-2001', DR, "perPage: 50, listed: 2_000", "perPage: 50, listed: 2_001"),
    ('at-room-per-domain', AT, "Math.max(0, ATLAS_CARDS.listed - cards.length)", "ATLAS_CARDS.listed"),
    ('at-domain-dropped-when-empty', AT, "    domains.push({ domain, cards: held.length,", "    if (listed.length > 0) domains.push({ domain, cards: held.length,"),
    ('at-domain-not-listed-zero', AT, "cardsNotListed: held.length - listed.length, pages: domainPages", "cardsNotListed: 0, pages: domainPages"),
    ('at-cards-not-listed-zero', AT, "    cardsNotListed: carded.length - cards.length,\n", "    cardsNotListed: 0,\n"),
    ('at-cards-count-listed', AT, "cards: carded.length, namesUnknown", "cards: cards.length, namesUnknown"),
    ('at-ids-per-domain', AT, "id: `_atlas-${cards.length + 1}`", "id: `_atlas-${i + 1}`"),
    ('at-index-not-a-page', AT, "const pages: string[] = [ATLAS_INDEX_PATH];", "const pages: string[] = [];"),
    ('at-throw-escapes', AT, "    return derive(inputs);\n  } catch (cause) {", "    return derive(inputs);\n  } catch (cause) { throw cause;"),
    # The stored import edges.
    ('rd-edges-scanned-unchecked', RD, " || typeof scanned !== 'number' || !Number.isSafeInteger(scanned) || scanned < 0) return { state: 'unknown' };", ") return { state: 'unknown' };"),
    ('rd-edges-unvalidated', RD, "    if (!isRecord(edge) || typeof edge['from'] !== 'string' || typeof edge['to'] !== 'string') return { state: 'unknown' };\n", ""),
    ('rd-edges-state-unchecked', RD, "if (member['state'] !== 'derived' || !Array.isArray(member['edges'])", "if (!Array.isArray(member['edges'])"),
    ('rd-atlas-not-built', RD, " salience, sizeMap, atlas, ...(edgeRelations", " salience, sizeMap, ...(edgeRelations"),
    # The pages.
    ('ap-held-all-conditions', AP, ".filter((c) => trigger.conditions[c] === 'holds')", ""),
    ('ap-unknown-unmarked', AP, "<p class=\"atlas-state\" data-epistemic=\"unknown\" data-unknown-reason=\"${UNKNOWN_REASON}\">", "<p class=\"atlas-state\">"),
    ('ap-split-sentence-index-dropped', AP, "const split = member.split === 'unknown' ? SPLIT_SENTENCE : '';", "const split = '';"),
    ('ap-split-sentence-domain-dropped', AP, "<p class=\"atlas-pager\">${links}</p>${member.split === 'unknown' ? SPLIT_SENTENCE : ''}", "<p class=\"atlas-pager\">${links}</p>"),
    ('ap-read-count-shown-when-null', AP, "const read = c.readInDepth === null ? '' :", "const read = false ? '' :"),
    ('ap-card-provenance-dropped', AP, "data-atlas-id=\"${escape(c.id)}\" data-provenance=\"derived\"", "data-atlas-id=\"${escape(c.id)}\""),
    ('ap-path-provenance-dropped', AP, "<code class=\"atlas-path\" data-provenance=\"derived\">", "<code class=\"atlas-path\">"),
    ('ap-rule-provenance-dropped', AP, "<span class=\"atlas-rule\" data-provenance=\"derived\">", "<span class=\"atlas-rule\">"),
    ('ap-name-unknown-unmarked', AP, "    : `<span class=\"atlas-name\" data-provenance=\"derived\" data-epistemic=\"unknown\" data-unknown-reason=\"${UNKNOWN_REASON}\">", "    : `<span class=\"atlas-name\" data-provenance=\"derived\" data-epistemic=\"inferred\">"),
    ('ap-withheld-as-unknown', AP, "c.nameState === 'withheld' ? 'Name: withheld.' : 'Name: Unknown.'", "'Name: Unknown.'"),
    ('ap-dependents-unknown-zero', AP, ">Dependents: Unknown.</span>", ">Dependents: at least 0.</span>"),
    ('ap-dependents-not-floor', AP, ">Dependents: at least ${c.dependents}.</span>", ">Dependents: ${c.dependents}.</span>"),
    ('ap-cards-of-every-page', AP, "member.cards.filter((c) => c.page === path)", "member.cards"),
    ('ap-prev-on-first', AP, "...(i === 0 ? [] :", "...(false ? [] :"),
    ('ap-next-on-last', AP, "...(i === domain.pages.length - 1 ? [] :", "...(false ? [] :"),
    ('ap-none-empty', AP, "d.pages.length === 0 ? 'None' :", "d.pages.length === 0 ? '' :"),
    ('ap-read-list-on-unknown', AP, "const readList = member.split === 'unknown' ? '' :", "const readList = false ? '' :"),
    ('ap-read-not-listed-dropped', AP, "${member.readInDepthNotListed === 0 ? '' :", "${true ? '' :"),
    # The size and coverage page and the site.
    ('pg-note-unchanged', PG, "'The tier chooses nothing but whether atlas pages are published: no session, scout or brief depends on it.'", "'The tier chooses nothing yet: no session, scout, brief or page depends on it.'"),
    ('pg-line-dropped', PG, "const atlasState = atlas === undefined ? '' : atlasLine(atlas);", "const atlasState = '';"),
    ('pg-line-dropped-unknown-form', PG, "return `${open}${atlasState}<p class", "return `${open}<p class"),
    ('site-index-not-in-contents', SITE, "...(atlasPages === undefined ? [] : [ATLAS_PAGE])];", "];"),
    ('site-pages-on-not-triggered', SITE, "const atlasPages = atlas?.state === 'derived' ? atlas : undefined;", "const atlasPages = atlas as never;"),
    ('site-domain-pages-dropped', SITE, "    for (const page of atlasDomainPages(atlasPages)) add(page.path, 1, page.title, page.main);\n", ""),
    ('site-machine-dropped', SITE, "      ...(atlas === undefined ? {} : { atlas: atlasMachine(atlas) }),\n", ""),
    ('site-coverage-no-atlas', SITE, "sizeCoverage.derived.revision, atlas));", "sizeCoverage.derived.revision));"),
]

EQUIVALENT = {
    'at-split-unknown-not-carded': ('Equivalent: markRead runs only where deepRead is not null, so with the split Unknown no unit is ever marked '
                                    'read and `unit.read` alone gives the same classes; the guard is kept so the split reads at the site.'),
}

def run_tests():
    with tempfile.NamedTemporaryFile('r', suffix='.json', dir=TMP, delete=False) as f:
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
    ids = [m[0] for m in MUTANTS]
    if len(set(ids)) != len(ids):
        sys.exit('duplicate mutant id')
    for mid, path, old, new in MUTANTS:
        text = open(os.path.join(WT, path), encoding='utf-8').read()
        if text.count(old) != 1:
            sys.exit(f'{mid}: old fragment occurs {text.count(old)} times in {path}')
    if len(sys.argv) > 3 and sys.argv[3] == '--dry':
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
        'format': 'mutation-run/1', 'bead': 'syzygy-3efd.48', 'date': os.environ.get('MUT_DATE', '2026-11-30'), 'ranAt': commit, 'subject': subject,
        'command': 'npx vitest run ' + ' '.join(TESTS) + ' --reporter=json',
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
