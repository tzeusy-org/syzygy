#!/usr/bin/env node
// Rule-6 mutation run for syzygy-5dhm.141 (every single-blob member of a render and a check reads through blob sessions).
// Usage: node docs/evidence/syzygy-5dhm-141/body_reads_mutation.mjs <out.json>
// Applies each mutant (an exact, unique old -> new fragment) to a clean tree, runs the test files below, records the failed-test count
// read from vitest's output, and restores the file byte for byte. Refuses to start on a dirty source or test file.
import { execFileSync, spawnSync } from 'node:child_process';
import * as fs from 'node:fs';

const SRC = 'packages/polaris-dossier/src';
const BODIES = `${SRC}/body-reads.ts`;
const RENDER = `${SRC}/render.ts`;
const CHECK = `${SRC}/check.ts`;
const MEMBER = `${SRC}/doc-references.ts`;
const TESTS = [`${SRC}/body-reads.test.ts`, `${SRC}/check.test.ts`];

const MEMBERS = ['testNames: await renderTestNames', 'roughEdges: await renderRoughEdges', 'docsAndCode: await renderDocsAndCode', 'changelogTimeline: await renderChangelogTimeline']
  .map((call) => `      ${call}(clonePath, pinned, deps, screen, consented, reader, bodies.read),\n`).join('');
// [id, layer, file, old, new]
const MUTANTS = [
  // The shared helpers.
  ['M1-session-ignored', 'helpers', BODIES, 'const session = reader.openBlobSession?.();', 'const session = undefined as ReturnType<NonNullable<typeof reader.openBlobSession>> | undefined;'],
  ['M2-own-reads-never-closed', 'helpers', BODIES, '  try { return await body(own.read); } finally { await own.close(); }', '  return body(own.read);'],
  ['M3-shared-read-ignored', 'helpers', BODIES, '  if (shared !== undefined) return body(shared);\n', ''],
  // The render: one session for the four members after the maps.
  ['M4-test-names-own-reads', 'render', RENDER, 'testNames: await renderTestNames(clonePath, pinned, deps, screen, consented, reader, bodies.read),', 'testNames: await renderTestNames(clonePath, pinned, deps, screen, consented, reader),'],
  ['M5-changelog-own-reads', 'render', RENDER, 'changelogTimeline: await renderChangelogTimeline(clonePath, pinned, deps, screen, consented, reader, bodies.read),', 'changelogTimeline: await renderChangelogTimeline(clonePath, pinned, deps, screen, consented, reader),'],
  ['M6-shared-session-not-closed', 'render', RENDER, '  } finally {\n    await bodies.close();\n  }\n}', '  } finally {\n    void bodies;\n  }\n}'],
  ['M7-manifest-reads-per-call', 'render', RENDER, '(own) => deriveManifestFacts({ entries, screen, consented, read: own })', '() => { const r = (deps.openReader ?? openPinnedObjectReader)({ gitDir: path.join(clonePath, \'.git\'), revision: pinned, maxObjectBytes: MANIFEST_BLOB_LIMIT }); return deriveManifestFacts({ entries, screen, consented, read: async (p) => (await r.readBlobs([p]))[0]! }); }'],
  // The check: manifests, tests, reference tables and harvests through one 1 MiB session; imports through their own 256 KiB one.
  ['M8-imports-at-1MiB', 'check', CHECK, '(imports) => deriveImportFacts({ entries, screen, consented, manifestFacts, read: imports })', '(imports) => deriveImportFacts({ entries, screen, consented, manifestFacts, read })'],
  ['M9-tests-at-256KiB', 'check', CHECK, "    const testNames = await deriveTestNames({ entries, screen, consented, read });\n    return { manifestFacts, importFacts, testNames };", "    const testNames = await withBodyReads(undefined, () => openBoundBodyReads(openReader, clonePath, pinned, IMPORT_BLOB_LIMIT), (t) => deriveTestNames({ entries, screen, consented, read: t }));\n    return { manifestFacts, importFacts, testNames };"],
  ['M10-import-session-shared-not-own', 'check', CHECK, 'const importFacts = await withBodyReads(undefined, () =>', 'const importFacts = await withBodyReads(read, () =>'],
  ['M11-import-bound-1MiB', 'check', CHECK, 'openBoundBodyReads(openReader, clonePath, pinned, IMPORT_BLOB_LIMIT),', 'openBoundBodyReads(openReader, clonePath, pinned, MANIFEST_BLOB_LIMIT),'],
  ['M13-pack-reads-per-call', 'check', CHECK, 'const packInputs = { entries, screen, consented: checked.contentClasses, read: bodies.read };', "const packReader = (deps.openReader ?? openPinnedObjectReader)({ gitDir: path.join(subject.clone.path, '.git'), revision: pinned, maxObjectBytes: MANIFEST_BLOB_LIMIT });\n          const packInputs = { entries, screen, consented: checked.contentClasses, read: async (filePath: string) => (await packReader.readBlobs([filePath]))[0]! };"],
  ['M14-check-session-not-shared', 'check', CHECK, 'consented: checked.contentClasses, read: bodies.read,\n', 'consented: checked.contentClasses,\n'],
  ['M15-check-session-not-closed', 'check', CHECK, '      } finally {\n        await bodies.close();\n      }', '      } finally {\n        void bodies;\n      }'],
  // R-BLOB-SESSIONS-1 finding 1: the close kept but moved out of its `finally`, so a read that throws leaks the session.
  ['M16-own-close-outside-finally', 'helpers', BODIES, '  try { return await body(own.read); } finally { await own.close(); }', '  const result = await body(own.read);\n  await own.close();\n  return result;'],
  ['M17-render-close-outside-finally', 'render', RENDER, '  try {\n    return {\n' + MEMBERS + '    };\n  } finally {\n    await bodies.close();\n  }\n}', '  {\n    const result = {\n' + MEMBERS + '    };\n    await bodies.close();\n    return result;\n  }\n}'],
  ['M18-check-close-outside-finally', 'check', CHECK, '      } finally {\n        await bodies.close();\n      }', '      } finally {\n        void bodies;\n      }\n      await bodies.close();'],
  // Screening is unchanged and still refuses: the excluded-body arm.
  ['M12-excluded-body-admitted', 'screen', MEMBER, "if (screened.kind === 'excluded')", "if (screened.kind === ('never' as string))"],
];

const out = process.argv[2];
if (!out) throw new Error('usage: body_reads_mutation.mjs <out.json>');
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const files = [...new Set(MUTANTS.map((m) => m[2]))];
const dirty = execFileSync('git', ['status', '--porcelain', '--', ...files, ...TESTS], { encoding: 'utf8' });
if (dirty !== '') throw new Error(`refusing: source or test files differ from HEAD:\n${dirty}`);

const run = () => {
  const result = spawnSync('npx', ['vitest', 'run', '--project', 'integration', '--project', 'unit', ...TESTS], { encoding: 'utf8', env: process.env, maxBuffer: 64 * 1024 * 1024 });
  const text = `${result.stdout}\n${result.stderr}`.replace(/\u001b\[[0-9;]*m/gu, '');
  const failed = Number(/Tests\s+(\d+) failed/u.exec(text)?.[1] ?? 0);
  const passed = Number(/(\d+) passed/u.exec(/Tests\s+[^\n]*/u.exec(text)?.[0] ?? '')?.[1] ?? 0);
  const fileFailures = Number(/Test Files\s+(\d+) failed/u.exec(text)?.[1] ?? 0);
  return { exit: result.status, failed, passed, fileFailures };
};

const baseline = run();
if (baseline.exit !== 0 || baseline.failed !== 0 || baseline.passed === 0) throw new Error(`baseline not green: ${JSON.stringify(baseline)}`);
const results = [];
for (const [id, layer, file, oldText, newText] of MUTANTS) {
  const original = fs.readFileSync(file, 'utf8');
  const occurrences = original.split(oldText).length - 1;
  if (occurrences !== 1) { results.push({ id, layer, file, old: oldText, new: newText, outcome: 'not-applied', occurrences }); console.log(id, 'not-applied', occurrences); continue; }
  fs.writeFileSync(file, original.replace(oldText, () => newText));
  try {
    const outcome = run();
    results.push({ id, layer, file, old: oldText, new: newText, outcome: outcome.exit !== 0 && (outcome.failed > 0 || outcome.fileFailures > 0) ? 'killed' : 'survived', ...outcome });
  } finally {
    fs.writeFileSync(file, original);
  }
  console.log(id, results.at(-1).outcome);
}
const after = run();
const record = {
  subject: 'blob sessions for every single-blob member of a render and a check (syzygy-5dhm.141)',
  rule: 'AGENTS.md verification rule 6',
  commit,
  files,
  tests: TESTS,
  command: `npx vitest run --project integration --project unit ${TESTS.join(' ')}`,
  baseline,
  restored: after,
  mutants: results.length,
  killed: results.filter((r) => r.outcome === 'killed').length,
  survived: results.filter((r) => r.outcome === 'survived').map((r) => r.id),
  notApplied: results.filter((r) => r.outcome === 'not-applied').map((r) => r.id),
  byLayer: Object.fromEntries([...new Set(results.map((r) => r.layer))].map((layer) => [layer, { mutants: results.filter((r) => r.layer === layer).length, killed: results.filter((r) => r.layer === layer && r.outcome === 'killed').length }])),
  results,
};
fs.writeFileSync(out, `${JSON.stringify(record, null, 2)}\n`);
console.log(JSON.stringify({ mutants: record.mutants, killed: record.killed, survived: record.survived, notApplied: record.notApplied }));
