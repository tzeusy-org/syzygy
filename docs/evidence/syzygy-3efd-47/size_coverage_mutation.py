#!/usr/bin/env python3
"""Mutation run for syzygy-3efd.47 (size tier, partition and coverage map, REQ-polaris-generation-034 version 2.70): each mutant replaces
`old` with `new` exactly once in a scratch worktree detached at the reviewed commit, runs the tests, and restores the file.
Usage: size_coverage_mutation.py <worktree> <out.json> [--dry]"""
import hashlib, json, os, subprocess, sys, tempfile

WT = sys.argv[1]
OUT = sys.argv[2]
TMP = os.environ.get('TMPDIR', tempfile.gettempdir())
TESTS = ['packages/polaris-dossier/src/size-coverage.test.ts', 'packages/polaris-dossier/src/git-object-reader.test.ts',
         'packages/polaris-dossier/src/render.test.ts', 'apps/three-surface-poc/src/polaris-generation/dossier-size-coverage.test.ts']
SC = 'packages/polaris-dossier/src/size-coverage.ts'
DR = 'packages/polaris-dossier/src/derive-rules.ts'
GOR = 'packages/polaris-dossier/src/git-object-reader.ts'
RD = 'packages/polaris-dossier/src/render.ts'
PG = 'apps/three-surface-poc/src/polaris-generation/dossier-size-coverage.ts'
SITE = 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts'
METHOD = ('Each mutant replaces old with new once in the named file at ranAt, in a scratch worktree detached at ranAt, runs the four test '
          'files named in command, and restores the file')
MUTANTS = [
    # Private repositories read no size (the lead's B2 ruling).
    ('sc-private-sizes-read', SC, "screen.visibility === 'public' ? entries.filter(firstParty) : [];", "entries.filter(firstParty);"),
    ('sc-private-size-looked-up', SC, "const size = screen.visibility === 'public' ? sizes.get(entry.path) ?? null : null;", "const size = sizes.get(entry.path) ?? null;"),
    ('rd-all-entries-sized', RD, "const sized = sizedPaths(entries, sizeScreen);", "const sized = entries;"),
    # No part shows a withheld size.
    ('sc-withheld-in-part-bytes', SC, "(file.withheld ? 0 : file.size ?? 0)", "(file.size ?? 0)"),
    ('sc-withheld-in-part-state', SC, "files.filter((file) => !file.withheld && file.size !== null)", "files.filter((file) => file.size !== null)"),
    # Bands and set-apart.
    ('sc-deep-read-before-withheld', SC, "bands[withheld ? 'withheld' : read?.has(entry.path) ? 'deep-read' : 'derived-only']", "bands[read?.has(entry.path) ? 'deep-read' : withheld ? 'withheld' : 'derived-only']"),
    ('sc-vendored-in-band', SC, "if (vendoredPath(entry.path)) { setApart.vendored += 1; continue; }", "if (vendoredPath(entry.path)) { setApart.vendored += 1; }"),
    ('sc-generated-in-band', SC, "if (generatedPath(entry.path)) { setApart.generated += 1; continue; }", "if (generatedPath(entry.path)) { setApart.generated += 1; }"),
    ('sc-links-sized', SC, "new Set(['100644', '100755'])", "new Set(['100644', '100755', '120000'])"),
    ('sc-unread-discovery-counted', SC, "    if (name !== 'withheld' && read === null) return { files: null, bytes: null, state: 'unknown' };\n", ""),
    # Unknown, never zero.
    ('sc-figure-unknown-as-zero', SC, "if (known.length === 0) return { bytes: null, state: 'unknown' };", "if (known.length === 0) return { bytes: 0, state: 'unknown' };"),
    ('sc-partial-as-complete', SC, "state: known.length === sizes.length ? 'complete' : 'partial' };", "state: 'complete' };"),
    ('sc-private-total-zero', SC, " || (holding.length > 0 && holding.every((f) => f.bytes === null))", ""),
    ('sc-private-empty-total-zero', SC, "screen.visibility !== 'public' || all.every(", "all.every("),
    ('sc-tier-of-null-total', SC, "if (bytes === null) return null;", "if (bytes === null) bytes = 0;"),
    ('sc-floor-never', SC, "floor: totalState === 'partial'", "floor: false"),
    # Tier bounds.
    ('sc-tier-bytes-strict', SC, "if (bytes <= maxBytes && units <= maxUnits) return tier;", "if (bytes < maxBytes && units <= maxUnits) return tier;"),
    ('sc-tier-units-strict', SC, "if (bytes <= maxBytes && units <= maxUnits) return tier;", "if (bytes <= maxBytes && units < maxUnits) return tier;"),
    ('sc-tier-units-ignored', SC, "if (bytes <= maxBytes && units <= maxUnits) return tier;", "if (bytes <= maxBytes) return tier;"),
    ('sc-units-not-listed-ignored', SC, " + structure.unitsNotListed;", ";"),
    ('dr-whole-units-13', DR, "{ tier: 'whole', bytes: 1_000_000, units: 12 }", "{ tier: 'whole', bytes: 1_000_000, units: 13 }"),
    ('dr-ranked-bytes-off', DR, "{ tier: 'ranked', bytes: 40_000_000, units: 300 }", "{ tier: 'ranked', bytes: 40_000_001, units: 300 }"),
    ('dr-otherwise-ranked', DR, "otherwise: 'atlas',", "otherwise: 'ranked',"),
    # Partition.
    ('dr-partition-bound-off', DR, "bound: 1_000_000, listed: 500", "bound: 1_000_001, listed: 500"),
    ('sc-partition-bound-strict', SC, "partBytes(candidate.files) <= SIZE_PARTITION.bound) { done.push(candidate); continue; }", "partBytes(candidate.files) < SIZE_PARTITION.bound) { done.push(candidate); continue; }"),
    ('sc-over-inclusive', SC, "over: partBytes(candidate.files) > SIZE_PARTITION.bound", "over: partBytes(candidate.files) >= SIZE_PARTITION.bound"),
    ('sc-secret-dir-named', SC, " || secretOrUnder(file.segments.slice(0, depth + 1), isSecretPath)) { rest.push(file); continue; }", ") { rest.push(file); continue; }"),
    ('sc-all-secret-group-kept', SC, "for (const [key, held] of groups) if (held.every((file) => file.secret))", "for (const [key, held] of groups) if (false && held.every((file) => file.secret))"),
    ('sc-root-part-dropped', SC, "root.length === 0 ? [] : [{ name: ROOT_PART", "true ? [] : [{ name: ROOT_PART"),
    ('sc-own-files-dropped', SC, "if (own.length > 0) done.push(", "if (false) done.push("),
    ('sc-parts-unsorted', SC, "    .sort((a, b) => byCodeUnit(a.name, b.name))\n", ""),
    ('sc-parts-unshortened', SC, "path.length <= CENSUS_PATH_LIMIT ? path :", "true ? path :"),
    ('sc-parts-all-listed', SC, "parts: parts.slice(0, SIZE_PARTITION.listed),", "parts,"),
    ('sc-not-listed-zero', SC, "partsNotListed: Math.max(0, parts.length - SIZE_PARTITION.listed),", "partsNotListed: 0,"),
    # Header-only size read.
    ('gor-refusal-throws', GOR, "catch (e) { if (e instanceof GitObjectReadRefusal) out.push(null); else throw e; }", "catch (e) { throw e; }"),
    ('gor-loose-type-unchecked', GOR, "return loose.type === 'blob' ? loose.size : refuse(", "return true ? loose.size : refuse("),
    ('gor-packed-type-unchecked', GOR, "return PACK_TYPES[kind] === 'blob' ? size : refuse(", "return true ? size : refuse("),
    ('gor-delta-base-size', GOR, "        return sizes[1]!;", "        return sizes[0]!;"),
    ('gor-ofs-varint-unskipped', GOR, "        c = head[i++]!;\n      } while (c & 0x80);\n    } else if (kind === REF_DELTA) {", "        c = head[i]!;\n      } while (false);\n    } else if (kind === REF_DELTA) {"),
    ('gor-ref-id-unskipped', GOR, "    } else if (kind === REF_DELTA) {\n      i += HEX[this.algorithm] / 2;", "    } else if (kind === REF_DELTA) {\n      i += 0;"),
    # Render wiring.
    ('rd-refusal-throws', RD, "        sized.forEach((entry, i) => sizes.set(entry.path, read[i] ?? null));\n      } catch (e) { if (!(e instanceof GitObjectReadRefusal)) throw e; }", "        sized.forEach((entry, i) => sizes.set(entry.path, read[i] ?? null));\n      } catch (e) { throw e; }"),
    ('rd-empty-list-read', RD, "    if (sized.length > 0) {", "    if (true) {"),
    ('rd-sizes-misaligned', RD, "sizes.set(entry.path, read[i] ?? null)", "sizes.set(entry.path, read[0] ?? null)"),
    ('rd-inspected-ignored', RD, "screen: sizeScreen, inspected });", "screen: sizeScreen, inspected: null });"),
    # Page.
    ('pg-null-as-zero', PG, "if (bytes === null) return unknownCell();", "if (bytes === null) return '<td>0</td>';"),
    ('pg-floor-unmarked', PG, "const value = state === 'partial' ? `at least ${bytes}` : `${bytes}`;", "const value = `${bytes}`;"),
    ('pg-over-unmarked', PG, "${over ? `${value}, over the bound` : value}", "${value}"),
    ('pg-share-truncated', PG, "Math.floor((band.bytes * 2000 + total.bytes) / (2 * total.bytes))", "Math.floor((band.bytes * 2000) / (2 * total.bytes))"),
    ('pg-share-of-partial', PG, "if (band.state !== 'complete' || total.state !== 'complete' || band.bytes", "if (band.bytes"),
    ('pg-tier-floor-unmarked', PG, "Tier: ${floor ? 'at least ' : ''}", "Tier: "),
    ('pg-private-note-dropped', PG, "(member.visibility === 'private' ?", "(false ?"),
    ('pg-header-clause-always', PG, "(member.visibility === 'public' ? 'Each size", "(true ? 'Each size"),
    ('pg-not-listed-unshown', PG, "member.partsNotListed === 0 ? ''", "true ? ''"),
    # Site wiring.
    ('site-page-unlinked', SITE, ", ...(sizeCoverage === undefined ? [] : [SIZE_COVERAGE_PAGE])]", "]"),
    ('site-machine-dropped', SITE, "      ...(sizeCoverage === undefined ? {} : { sizeMap: sizeCoverageMachine(sizeCoverage.member) }),\n", ""),
    ('site-legend-dropped', SITE, "path === SIZE_COVERAGE_PAGE.path ? `${SALIENCE_LEGEND}${main}`", "path === SIZE_COVERAGE_PAGE.path ? `${main}`"),
]

EQUIVALENT = {
    'sc-secret-dir-named': ('Equivalent (R47 code review, note 2): every file under a directory a detector matches is itself secret, since '
                            'secretOrUnder tests every leading prefix, so the all-secret drop removes its group anyway; the test is kept as '
                            'defence in depth and says so in a comment.'),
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
        'format': 'mutation-run/1', 'bead': 'syzygy-3efd.47', 'date': os.environ.get('MUT_DATE', '2026-11-30'), 'ranAt': commit, 'subject': subject,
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
