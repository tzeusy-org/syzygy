#!/usr/bin/env node
// Rule-6 mutation run for syzygy-5dhm.138 (one blob session serves the rough-edges and docs-and-code body reads).
// Usage: node docs/evidence/syzygy-5dhm-138/shared_reads_mutation.mjs <out.json>
// Applies each mutant (an exact, unique old -> new fragment) to a clean tree, runs the test files below, records the failed-test count
// read from vitest's output, and restores the file byte for byte. Refuses to start on a dirty source or test file.
import { execFileSync, spawnSync } from 'node:child_process';
import * as fs from 'node:fs';

const SRC = 'packages/polaris-dossier/src';
const READER = `${SRC}/git-object-reader.ts`;
const RENDER = `${SRC}/render.ts`;
const MEMBER = `${SRC}/doc-references.ts`;
const TESTS = [`${SRC}/body-reads.test.ts`];

// [id, layer, file, old, new]
const MUTANTS = [
  // The reader's blob session.
  ['M1-store-per-read', 'reader', READER, 'store ??= await ObjectStore.open(options.gitDir, algorithm, limits);', 'store = await ObjectStore.open(options.gitDir, algorithm, limits);'],
  ['M2-budget-shared', 'reader', READER, '          store.resetCall();\n', ''],
  ['M3-refusal-keeps-store', 'reader', READER, '        } catch (e) {\n          await drop();\n          return failure(e);', '        } catch (e) {\n          return failure(e);'],
  ['M4-blob-kept-between-reads', 'reader', READER, 'return await new Walk(store, revision).blob(target);',
    'const kept = ((openBlobSession as unknown as { kept?: Map<string, VerifiedBlob> }).kept ??= new Map()); return kept.get(target) ?? await new Walk(store, revision).blob(target).then(b => (kept.set(target, b), b));'],
  // The render: one session shared by both members.
  ['M5-session-ignored', 'render', RENDER, 'const session = reader.openBlobSession?.();', 'const session = undefined as ReturnType<NonNullable<typeof reader.openBlobSession>> | undefined;'],
  ['M6-docs-own-reads', 'render', RENDER, '  if (read !== undefined) return deriveDocsAndCode({ entries, screen, consented, read });\n', ''],
  ['M7-markers-own-reads', 'render', RENDER, '  if (read !== undefined) return deriveRoughEdges({ entries, screen, consented, read });\n', ''],
  // Screening is unchanged and still refuses: the excluded-body arm.
  ['M8-excluded-body-admitted', 'screen', MEMBER, "if (screened.kind === 'excluded')", "if (screened.kind === ('never' as string))"],
];

const out = process.argv[2];
if (!out) throw new Error('usage: shared_reads_mutation.mjs <out.json>');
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
  subject: 'one blob session for the rough-edges and docs-and-code body reads (syzygy-5dhm.138)',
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
