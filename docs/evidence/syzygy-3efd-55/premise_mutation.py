#!/usr/bin/env python3
"""syzygy-3efd.55, rule 6: mutate each predicate of the premise rule (REQ-polaris-generation-034 version 2.71) and confirm the tests fail.

Usage: premise_mutation.py <worktree> <out.json>. Each mutant replaces one fragment, asserted to occur exactly once in its file (within the
named function where the fragment recurs elsewhere), runs derive.test.ts and running-example.test.ts, and restores the file. The record stores
each mutant's file, old and new fragment, outcome and the commit it ran at.
"""
import datetime
import json
import os
import pathlib
import subprocess
import sys

W = pathlib.Path(sys.argv[1])
OUT = pathlib.Path(sys.argv[2])
DERIVE = 'packages/polaris-dossier/src/derive.ts'
EXAMPLE = 'packages/polaris-dossier/src/running-example.ts'
CHECK = 'packages/polaris-dossier/src/check.ts'
RENDER = 'packages/polaris-dossier/src/render.ts'
PREMISE_FN = 'export function isPremisePath('
FINDING_FN = 'export function premiseFindings('
HELD_FN = 'export function premiseHeldPaths('
VOG_FN = 'export function vendoredOrGeneratedPath('
MUTANTS = [
    ('vendored-or-generated-kept', DERIVE, PREMISE_FN, '  if (vendoredOrGeneratedPath(path)) return false;\n', ''),
    ('vendored-segment-ignored', DERIVE, VOG_FN, 'return outermostUnder(segments, VENDORED_PATH.segments) !== undefined || ', 'return '),
    ('generated-name-ignored', DERIVE, VOG_FN, '    || (GENERATED_PATH.basenames as readonly string[]).includes(basename) || GENERATED_PATH.suffixes.some((suffix) => basename.endsWith(suffix));', ';'),
    ('held-ignored', DERIVE, PREMISE_FN, '  if (!held.has(path)) return false;\n', ''),
    ('held-admits-excluded', DERIVE, HELD_FN, "blob.outcome === 'admitted' && ", ''),
    ('held-admits-unnamed', DERIVE, HELD_FN, 'blob.path !== null && ', ''),
    ('held-admits-secret-directory', DERIVE, HELD_FN, " && !secretOrUnder(blob.path.split('/'), isSecretPath)", ''),
    ('check-holds-every-cited', CHECK, None, 'premiseHeldPaths(citedBlobs, secretPathOf(screen))', 'new Set(citedBlobs.flatMap((b) => (b.path === null ? [] : [b.path])))'),
    ('pathless-citation-counts', EXAMPLE, FINDING_FN, "typeof cited === 'string' && isPremisePath(cited, held)", "typeof cited !== 'string' || isPremisePath(cited, held)"),
    ('test-path-ignored', DERIVE, PREMISE_FN, 'if (isTest(segments, basename) || underExample(segments)) return true;', 'if (underExample(segments)) return true;'),
    ('example-segment-ignored', DERIVE, PREMISE_FN, 'if (isTest(segments, basename) || underExample(segments)) return true;', 'if (isTest(segments, basename)) return true;'),
    ('docs-tree-ignored', DERIVE, PREMISE_FN, 'if (segments.length > 1 && (DOCS_TREE.topLevel as readonly string[]).includes(segments[0]!)) return true;', ''),
    ('docs-tree-single-segment', DERIVE, PREMISE_FN, 'if (segments.length > 1 && (DOCS_TREE', 'if (segments.length > 0 && (DOCS_TREE'),
    ('documentation-language-ignored', DERIVE, None, "const PREMISE_DOCUMENT_LANGUAGES = ['Markdown', 'reStructuredText', 'AsciiDoc'] as const;", 'const PREMISE_DOCUMENT_LANGUAGES = [] as const;'),
    ('plain-text-documentation', DERIVE, None, "const PREMISE_DOCUMENT_LANGUAGES = ['Markdown', 'reStructuredText', 'AsciiDoc'] as const;", "const PREMISE_DOCUMENT_LANGUAGES = ['Markdown', 'reStructuredText', 'AsciiDoc', 'Plain text'] as const;"),
    ('uncited-step-reported', EXAMPLE, FINDING_FN, 'if (found === undefined || !citedInferred(found.block) || ', 'if (found === undefined || '),
    ('undrawn-step-reported', EXAMPLE, FINDING_FN, ' || sectionPlacement(doc).sectionPage(found.section) === null) return [];', ') return [];'),
    ('every-citation-required', EXAMPLE, FINDING_FN, 'if (paths.some((cited) =>', 'if (paths.every((cited) =>'),
    ('later-step-read', EXAMPLE, FINDING_FN, "const first = list(example['steps'])[0];", "const first = list(example['steps']).at(-1);"),
    ('v21-read', EXAMPLE, FINDING_FN, "if (!hasExampleForm(doc['schemaVersion']) || !isRecord(example)", "if (!isRecord(example)"),
    ('check-omits-finding', CHECK, None, '    findings.push(...premiseFindings(walked, schemaPaths, premiseHeldPaths(citedBlobs, secretPathOf(screen))));\n', ''),
    ('render-reports-finding', RENDER, None, 'findings.push(...analogyFindings(walked, schemaPaths), ...exampleFindings(walked, schemaPaths));',
     "findings.push(...analogyFindings(walked, schemaPaths), ...exampleFindings(walked, schemaPaths), ...(await import('./running-example.js')).premiseFindings(walked, schemaPaths, new Set()));"),
]
TESTS = ['packages/polaris-dossier/src/derive.test.ts', 'packages/polaris-dossier/src/running-example.test.ts']


def run_tests() -> tuple[int, str]:
    env = {**os.environ}
    proc = subprocess.run(['npx', 'vitest', 'run', *TESTS], cwd=W, env=env, capture_output=True, text=True)
    tail = [line for line in (proc.stdout + proc.stderr).splitlines() if line.strip().startswith('Tests ')]
    return proc.returncode, tail[-1].strip() if tail else ''


commit = subprocess.run(['git', 'rev-parse', 'HEAD'], cwd=W, capture_output=True, text=True, check=True).stdout.strip()
assert subprocess.run(['git', 'status', '--porcelain', '--', 'packages'], cwd=W, capture_output=True, text=True).stdout == '', 'packages/ is not clean'
code, tail = run_tests()
assert code == 0, f'the unmutated tests fail: {tail}'
results = [{'mutant': 'none', 'outcome': 'baseline-passed', 'tests': tail}]
for name, rel, within, old, new in MUTANTS:
    path = W / rel
    original = path.read_text(encoding='utf-8')
    start = original.index(within) if within else 0
    end = original.index('\n}\n', start) if within else len(original)
    region = original[start:end]
    assert region.count(old) == 1, (name, region.count(old))
    path.write_text(original[:start] + region.replace(old, new, 1) + original[end:], encoding='utf-8')
    try:
        code, tail = run_tests()
    finally:
        path.write_text(original, encoding='utf-8')
    results.append({'mutant': name, 'file': rel, 'within': within, 'old': old, 'new': new, 'outcome': 'killed' if code != 0 else 'SURVIVED', 'tests': tail})
    print(name, results[-1]['outcome'], tail, flush=True)
OUT.write_text(json.dumps({'bead': 'syzygy-3efd.55', 'subject': 'REQ-polaris-generation-034 version 2.71 premise rule', 'commit': commit,
                           'date': datetime.date.today().isoformat(), 'tests': TESTS, 'results': results}, indent=2) + '\n', encoding='utf-8')
