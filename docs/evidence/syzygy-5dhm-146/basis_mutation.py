#!/usr/bin/env python3
"""syzygy-5dhm.146 rule-6 mutants: each mutant removes or weakens one basis behaviour, and the named tests must fail.

Each mutant replaces exactly one fragment (`old` -> `new`) in one source file, runs the named unit tests, restores the file's bytes and
records whether the tests failed (killed) or passed (survived). Rewrites sources in place while it runs: never edit or commit meanwhile.

Usage: python3 basis_mutation.py <repo-root> <out.json>
"""
import json, os, subprocess, sys

G = 'apps/three-surface-poc/src/polaris-generation'
T = lambda *names: [f'{G}/{n}' for n in names]

MUTANTS = [
    ('M1', f'{G}/dossier-size-coverage.ts', '${shareCell(band, total)}${basisCell(basis)}</tr>', '${shareCell(band, total)}</tr>', T('dossier-size-coverage.test.ts')),
    ('M2', f'{G}/dossier-size-coverage.ts', '${bytesCell(part.bytes, part.state, part.over)}${basisCell(basis)}</tr>', '${bytesCell(part.bytes, part.state, part.over)}</tr>', T('dossier-size-coverage.test.ts')),
    ('M3', f'{G}/dossier-size-coverage.ts', "`<h2>Coverage</h2>${basisNote(bandBasis)}", "`<h2>Coverage</h2>", T('dossier-size-coverage.test.ts')),
    ('M4', f'{G}/dossier-basis.ts', "files the run\\'s screen withholds are counted, so a copy", "a copy", T('dossier-basis.test.ts', 'dossier-derived-region.test.ts')),
    ('M5', f'{G}/dossier-basis.ts', "files the run\\'s screen withholds included in the file counts; bytes are each blob\\'s size as the object store\\'s header records it, a withheld file\\'s size left out", "bytes are each blob\\'s size as the object store\\'s header records it", T('dossier-basis.test.ts')),
    ('M6', f'{G}/dossier-basis.ts', "a withheld, secret, vendored or generated file, or one past the limit, is not read and adds nothing", "a file not read adds nothing", T('dossier-basis.test.ts')),
    ('M7', f'{G}/dossier-basis.ts', '<a href="#${basisAnchor(basis)}">', '<a href="#${basis.id}">', T('dossier-basis.test.ts', 'dossier-size-coverage.test.ts')),
    ('M8', f'{G}/dossier-basis.ts', 'basis.revision.slice(0, 7)', 'basis.revision.slice(0, 8)', T('dossier-basis.test.ts')),
    ('M9', f'{G}/dossier-basis.ts', 'at revision ${basis.revision}, over', 'over', T('dossier-basis.test.ts')),
    ('M10', f'{G}/dossier-site.ts', '<span class="visually-hidden ev"> ${escape(evidence(fact))}</span>${basisMark(basis)}</li>', '<span class="visually-hidden ev"> ${escape(evidence(fact))}</span></li>', T('dossier-derived-region.test.ts', 'dossier-computed-maps.test.ts')),
    ('M11', f'{G}/dossier-site.ts', "<h2>Every derived fact</h2>${basisNote(derivedBasis(derived))}", "<h2>Every derived fact</h2>", T('dossier-computed-maps.test.ts')),
    ('M12', f'{G}/dossier-site.ts', '${escape(line)}</p>${basisNote(basis)}<ul class="map-remainder">', '${escape(line)}</p><ul class="map-remainder">', T('dossier-infrastructure-map.test.ts')),
    ('M13', f'{G}/dossier-site.ts', 'candidates of no rule ${place.notCandidates}.`)}${basisMark(basis)}</li>`)).join', 'candidates of no rule ${place.notCandidates}.`)}</li>`)).join', T('dossier-infrastructure-map.test.ts')),
    ('M14', f'{G}/dossier-rough-edges.ts', '<td>${u.markers}</td>${basisCell(basis)}</tr>', '<td>${u.markers}</td></tr>', T('dossier-rough-edges.test.ts')),
    ('M15', f'{G}/dossier-cliffs.ts', '<td>${u.valuesUnknown}</td>${basisCell(basis)}</tr>', '<td>${u.valuesUnknown}</td></tr>', T('dossier-cliffs.test.ts')),
    ('M16', f'{G}/dossier-docs-and-code.ts', '<td>${file.unknown ?? 0}</td>${basisCell(basis)}</tr>', '<td>${file.unknown ?? 0}</td></tr>', T('dossier-docs-and-code.test.ts')),
    ('M17', f'{G}/dossier-docs-and-code.ts', '<th scope="row">Unknown</th><td>${k.unknown}</td>${basisCell(basis)}</tr>', '<th scope="row">Unknown</th><td>${k.unknown}</td></tr>', T('dossier-docs-and-code.test.ts')),
    ('M18', f'{G}/dossier-salience.ts', '${cell(unit.tests, member.terms.tests.state, true)}${basisCell(basis)}</tr>', '${cell(unit.tests, member.terms.tests.state, true)}</tr>', T('dossier-salience.test.ts')),
    ('M19', f'{G}/dossier-salience.ts', "population: 'salience' }", "population: 'tree' }", T('dossier-salience.test.ts')),
    ('M20', f'{G}/dossier-test-names.ts', '<td>${u.names}</td>${basisCell(basis)}</tr>', '<td>${u.names}</td></tr>', T('dossier-test-names.test.ts')),
    ('M21', f'{G}/dossier-rough-edges.ts', "population: 'read' }", "population: 'tree' }", T('dossier-rough-edges.test.ts')),
    ('M22', f'{G}/dossier-site.ts', "revision: derived.recordRevision, population: 'tree' }", "revision: derived.revision, population: 'tree' }", T('dossier-derived-region.test.ts')),
    ('M23', f'{G}/dossier-cliffs.ts', ': `${basisNote(basis)}<div class="table-scroll"><table class="cliffs-units">', ': `<div class="table-scroll"><table class="cliffs-units">', T('dossier-cliffs.test.ts')),
    ('M24', f'{G}/dossier-rough-edges.ts', ': `${basisNote(basis)}<div class="table-scroll"><table class="rough-edges-units">', ': `<div class="table-scroll"><table class="rough-edges-units">', T('dossier-rough-edges.test.ts')),
    ('M25', f'{G}/dossier-docs-and-code.ts', 'const classes = `${basisNote(basis)}<div class="table-scroll"><table class="docs-and-code-classes">', 'const classes = `<div class="table-scroll"><table class="docs-and-code-classes">', T('dossier-docs-and-code.test.ts')),
    ('M26', f'{G}/dossier-salience.ts', ': `${basisNote(basis)}<div class="table-scroll"><table class="salience-units">', ': `<div class="table-scroll"><table class="salience-units">', T('dossier-salience.test.ts')),
    ('M27', f'{G}/dossier-test-names.ts', ': `${basisNote(basis, false)}<div class="table-scroll"><table class="test-names-units">', ': `<div class="table-scroll"><table class="test-names-units">', T('dossier-test-names.test.ts')),
    ('M28', f'{G}/dossier-basis.ts', 'export const basisAnchor = (basis: Basis): string => escape(`basis-${basis.id}`);', 'export const basisAnchor = (basis: Basis): string => `basis-${basis.id}`;', T('dossier-basis.test.ts')),
    ('M29', f'{G}/dossier-basis.ts', "if (rules.length === 0) throw new Error('basis requires at least one rule');", '', T('dossier-basis.test.ts')),
    ('M30', f'{G}/dossier-site.ts', '${legend}${basisNote(derivedBasis(derived))}<details><summary>Read every derived fact</summary>', '${legend}<details><summary>Read every derived fact</summary>${basisNote(derivedBasis(derived))}', T('dossier-basis.test.ts', 'dossier-derived-region.test.ts')),
    ('M31', f'{G}/dossier-test-names.ts', '<details class="details test-names-appendix"${member.units.length === 0 ? \'\' : ` id="${basisAnchor(basis)}"`}>', '<details class="details test-names-appendix">', T('dossier-basis.test.ts', 'dossier-test-names.test.ts')),
]

def run(root, tests):
    env = {**os.environ, 'TMPDIR': os.environ.get('TMPDIR', '')}
    proc = subprocess.run(['npx', 'vitest', 'run', '--project', 'unit', *tests], cwd=root, env=env, capture_output=True, text=True)
    return proc.returncode

def main():
    root, out = sys.argv[1], sys.argv[2]
    head = subprocess.run(['git', 'rev-parse', 'HEAD'], cwd=root, capture_output=True, text=True, check=True).stdout.strip()
    results = []
    for ident, path, old, new, tests in MUTANTS:
        full = os.path.join(root, path)
        original = open(full, 'rb').read()
        text = original.decode('utf-8')
        if text.count(old) != 1:
            results.append({'id': ident, 'file': path, 'old': old, 'new': new, 'tests': tests, 'outcome': 'not-applicable', 'occurrences': text.count(old)})
            continue
        try:
            open(full, 'w', encoding='utf-8').write(text.replace(old, new))
            code = run(root, tests)
        finally:
            open(full, 'wb').write(original)
        results.append({'id': ident, 'file': path, 'old': old, 'new': new, 'tests': tests, 'outcome': 'killed' if code != 0 else 'survived'})
        print(ident, results[-1]['outcome'], flush=True)
    killed = sum(1 for r in results if r['outcome'] == 'killed')
    json.dump({'format': 'syzygy-5dhm-146/basis-mutation/1', 'commit': head, 'mutants': len(results), 'killed': killed, 'results': results},
              open(out, 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
    print(f'{killed}/{len(results)} killed at {head}')

if __name__ == '__main__':
    main()
