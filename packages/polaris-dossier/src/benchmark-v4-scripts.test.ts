import { execFile } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cloneGitDirShape, cloneStoreShape } from './clone-shape.js';
import { openPinnedObjectReader } from './git-object-reader.js';

// Benchmark protocol version 4's scripts (docs/polaris-generation/BENCHMARK-v4.md, syzygy-5dhm.144), run as a reader runs them. Each
// Python script's selftest holds its own fixtures; this file runs them, and the sampler's three commands end to end.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const script = (name: string) => path.join(ROOT, 'scripts', name);
// Asynchronous: the suite's guard (sync-child-process-guard.test.ts) lets only short local tools run synchronously.
const run = (command: string, args: readonly string[]) => new Promise<{ status: number | null; stdout: string; stderr: string }>((resolve) => {
  execFile(command, [...args], { encoding: 'utf8', cwd: ROOT, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
    resolve({ status: error === null ? 0 : typeof error.code === 'number' ? error.code : null, stdout, stderr });
  });
});

const REV = 'a'.repeat(40);
let scratch = '';
beforeAll(() => { scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'benchmark-v4-')); });
afterAll(() => { fs.rmSync(scratch, { recursive: true, force: true }); });

describe('benchmark protocol version 4 scripts', () => {
  it.each(['benchmark_claim_sample_v4.py', 'benchmark_v4_tally.py', 'benchmark_screened_clone_v4.py', 'benchmark_tree_facts_v4.py'])('%s passes its selftest', async (name) => {
    const result = await run('python3', [script(name), '--selftest']);
    expect(result.stdout.trim()).toBe('selftest PASS');
    expect(result.status).toBe(0);
  });

  it('draws a table row with its header, keeps a note as its basis, and tallies a derived-shown claim', async () => {
    const site = path.join(scratch, 'site');
    const tree = path.join(scratch, 'tree');
    fs.mkdirSync(site); fs.mkdirSync(path.join(tree, 'src'), { recursive: true });
    fs.writeFileSync(path.join(tree, 'src', 'server.h'), 'x');
    const filler = Array.from({ length: 60 }, (_, n) => `The module number ${n} keeps its own state in memory.`).join(' ');
    fs.writeFileSync(path.join(site, 'index.md'), [
      '# Sizes', '', `Computed by Syzygy from the tree at revision ${REV}, by rule first-party-bytes version 1, with no model.`, '',
      '| Part | Files | Bytes', '', '| src/ (own files) | 217 | 8307908', '',
      `The pool holds at most 1024 entries in total. Derived by Syzygy Evidence: label Observed; line 3 of src/server.h, blob 00; read by Syzygy by rule limit-default version 1 at revision ${REV}.`,
      '', filler, ''].join('\n'));
    const sample = path.join(scratch, 'sample.json');
    expect((await run('python3', [script('benchmark_claim_sample_v4.py'), 'sample', site, '--label', 'p', '--size', '100', '--out', sample])).status).toBe(0);
    const drawn = JSON.parse(fs.readFileSync(sample, 'utf8')) as { sample: { id: string; text: string; basis: string[] }[] };
    const row = drawn.sample.find((item) => item.text.startsWith('Table under'));
    expect(row?.text).toBe('Table under "Sizes": Part: src/ (own files); Files: 217; Bytes: 8307908');
    expect(row?.basis.join(' ')).toContain('first-party-bytes');
    const pool = drawn.sample.find((item) => item.text === 'The pool holds at most 1024 entries in total.');
    expect(pool?.basis).toHaveLength(1);
    expect(drawn.sample.some((item) => item.text.includes('Evidence'))).toBe(false);

    const input = path.join(scratch, 'input.json'), map = path.join(scratch, 'map.json'), checks = path.join(scratch, 'checks.json');
    expect((await run('python3', [script('benchmark_claim_sample_v4.py'), 'checker-input', sample, '--out', input, '--map-out', map])).status).toBe(0);
    const given = JSON.parse(fs.readFileSync(input, 'utf8')) as { sentences: { id: string; text: string }[] };
    expect(given.sentences.every((sentence) => Object.keys(sentence).sort().join() === 'id,text')).toBe(true);
    const verdictOf = (text: string) => (text === pool?.text || text === row?.text ? 'not-found' : 'supported');
    fs.writeFileSync(checks, JSON.stringify(given.sentences.map((sentence) => ({ id: sentence.id, verdict: verdictOf(sentence.text) }))));
    const tallied = await run('python3', [script('benchmark_claim_sample_v4.py'), 'tally', map, checks, '--samples', sample, '--revision', REV, '--tree', tree]);
    expect(tallied.status).toBe(0);
    const counted = (JSON.parse(tallied.stdout) as Record<string, Record<string, number>>)['p']!;
    expect([counted['sampled'], counted['derivedShown'], counted['notFound']]).toEqual([drawn.sample.length, 2, 0]);
    const elsewhere = await run('python3', [script('benchmark_claim_sample_v4.py'), 'tally', map, checks, '--samples', sample, '--revision', 'b'.repeat(40), '--tree', tree]);
    expect((JSON.parse(elsewhere.stdout) as Record<string, Record<string, number>>)['p']!['notFound']).toBe(2);
  });

  it('refuses a --keep path outside the session directory before anything starts', async () => {
    const result = await run('node', [script('benchmark_session_v4.mjs'), '--name', 'x', '--work', path.join(scratch, 'w'), '--turn', 'plain-revise.txt=1',
      '--keep', '../out.md', '--log', path.join(scratch, 'log.jsonl')]);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('--keep is a path inside --work');
    expect(fs.existsSync(path.join(scratch, 'w'))).toBe(false);
  });

  it('hands over a shared clone that a launched run\'s init admits, with every file its committed bytes', async () => {
    const tree = path.join(scratch, 'shared-tree');
    fs.mkdirSync(path.join(tree, 'pkg'), { recursive: true });
    fs.writeFileSync(path.join(tree, 'pkg', 'core.py'), 'x = 1\r\n');
    fs.writeFileSync(path.join(tree, 'pkg-notes.txt'), 'n\n');
    fs.writeFileSync(path.join(tree, '.gitattributes'), '* text eol=crlf\n');
    const build = path.join(scratch, 'build.json');
    fs.writeFileSync(build, JSON.stringify({ commit: 'c'.repeat(40), policySha256: 'd'.repeat(64), written: { files: 3, bytes: 7 + 2 + 16 } }));
    const out = path.join(scratch, 'shared');
    const made = await run('python3', [script('benchmark_screened_clone_v4.py'), '--tree', tree, '--build', build, '--subject', 'github.com/o/r', '--out', out]);
    expect(made.stderr).toBe('');
    const commit = (JSON.parse(made.stdout) as { commit: string }).commit;
    expect(cloneGitDirShape(path.join(out, '.git'), commit)).toEqual({ ok: true });
    const reader = openPinnedObjectReader({ gitDir: path.join(out, '.git'), revision: commit });
    expect(cloneStoreShape(path.join(out, '.git'), commit, await reader.inventory())).toEqual({ ok: true });
    expect((await reader.listTree()).map((entry) => entry.path).sort()).toEqual(['.gitattributes', 'pkg-notes.txt', 'pkg/core.py']);
    expect(fs.readFileSync(path.join(out, 'pkg', 'core.py'), 'utf8')).toBe('x = 1\r\n');
    expect(fs.readFileSync(path.join(out, 'pkg-notes.txt'), 'utf8')).toBe('n\n');
  });

  it('refuses to score when any frozen v4 part differs from its freeze digest', async () => {
    const freezeRel = 'docs/evidence/syzygy-5dhm-144/protocol-freeze-v4-r4.json';
    const freeze = JSON.parse(fs.readFileSync(path.join(ROOT, freezeRel), 'utf8')) as { parts: { path: string; sha256: string }[] };
    const fakeRoot = path.join(scratch, 'scorer-drift');
    fs.mkdirSync(path.join(fakeRoot, 'docs/evidence/syzygy-5dhm-144'), { recursive: true });
    fs.copyFileSync(path.join(ROOT, freezeRel), path.join(fakeRoot, freezeRel));
    fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(fakeRoot, 'node_modules'), 'dir');
    // Name the frozen workspace rule inputs so their changes select this integration test.
    const frozenPaths = new Set([
      'packages/polaris-dossier/src/benchmark-win-rule-v4.ts',
      'packages/polaris-dossier/src/benchmark-win-rule.ts',
      ...freeze.parts.map((part) => part.path),
    ]);
    for (const relPath of frozenPaths) {
      const dst = path.join(fakeRoot, relPath);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(path.join(ROOT, relPath), dst);
    }
    const recordPath = path.join(fakeRoot, 'record.json');
    fs.writeFileSync(recordPath, '{}\n');
    const mutatedRel = 'docs/polaris-generation/BENCHMARK-v4.md';
    const mutatedAbs = path.join(fakeRoot, mutatedRel);
    const originalBytes = fs.readFileSync(mutatedAbs);
    fs.writeFileSync(mutatedAbs, Buffer.concat([originalBytes, Buffer.from('\n')]));
    const refused = await run('node', [path.join(fakeRoot, 'scripts/score_benchmark_v4.mjs'), '--score', recordPath]);
    expect(refused.status).toBe(1);
    expect((JSON.parse(refused.stdout) as { refused?: string }).refused).toContain(mutatedRel);
    fs.writeFileSync(mutatedAbs, originalBytes);
    const cleared = await run('node', [path.join(fakeRoot, 'scripts/score_benchmark_v4.mjs'), '--score', recordPath]);
    expect(cleared.status).toBe(1);
    const clearedPayload = JSON.parse(cleared.stdout) as { refused?: string; refusals?: string[] };
    expect(clearedPayload.refused).toBeUndefined();
    expect(Array.isArray(clearedPayload.refusals)).toBe(true);
  });
});
