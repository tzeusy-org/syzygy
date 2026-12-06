import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Benchmark protocol version 4's scripts (docs/polaris-generation/BENCHMARK-v4.md, syzygy-5dhm.144), run as a reader runs them. Each
// Python script's selftest holds its own fixtures and mutations; this file runs them, and the sampler's three commands end to end.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const script = (name: string) => path.join(ROOT, 'scripts', name);
const run = (command: string, args: readonly string[]) => spawnSync(command, [...args], { encoding: 'utf8', cwd: ROOT });

const REV = 'a'.repeat(40);
let scratch = '';
beforeAll(() => { scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'benchmark-v4-')); });
afterAll(() => { fs.rmSync(scratch, { recursive: true, force: true }); });

describe('benchmark protocol version 4 scripts', () => {
  it.each(['benchmark_claim_sample_v4.py', 'benchmark_v4_tally.py', 'benchmark_screened_clone_v4.py', 'benchmark_tree_facts_v4.py'])('%s passes its selftest', (name) => {
    const result = run('python3', [script(name), '--selftest']);
    expect(result.stdout.trim()).toBe('selftest PASS');
    expect(result.status).toBe(0);
  });

  it('draws a table row with its header, keeps a note as its basis, and tallies a derived-shown claim', () => {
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
    expect(run('python3', [script('benchmark_claim_sample_v4.py'), 'sample', site, '--label', 'p', '--size', '100', '--out', sample]).status).toBe(0);
    const drawn = JSON.parse(fs.readFileSync(sample, 'utf8')) as { sample: { id: string; text: string; basis: string[] }[] };
    const row = drawn.sample.find((item) => item.text.startsWith('Table under'));
    expect(row?.text).toBe('Table under "Sizes": Part: src/ (own files); Files: 217; Bytes: 8307908');
    expect(row?.basis.join(' ')).toContain('first-party-bytes');
    const pool = drawn.sample.find((item) => item.text === 'The pool holds at most 1024 entries in total.');
    expect(pool?.basis).toHaveLength(1);
    expect(drawn.sample.some((item) => item.text.includes('Evidence'))).toBe(false);

    const input = path.join(scratch, 'input.json'), map = path.join(scratch, 'map.json'), checks = path.join(scratch, 'checks.json');
    expect(run('python3', [script('benchmark_claim_sample_v4.py'), 'checker-input', sample, '--out', input, '--map-out', map]).status).toBe(0);
    const given = JSON.parse(fs.readFileSync(input, 'utf8')) as { sentences: { id: string; text: string }[] };
    expect(given.sentences.every((sentence) => Object.keys(sentence).sort().join() === 'id,text')).toBe(true);
    const verdictOf = (text: string) => (text === pool?.text || text === row?.text ? 'not-found' : 'supported');
    fs.writeFileSync(checks, JSON.stringify(given.sentences.map((sentence) => ({ id: sentence.id, verdict: verdictOf(sentence.text) }))));
    const tallied = run('python3', [script('benchmark_claim_sample_v4.py'), 'tally', map, checks, '--samples', sample, '--revision', REV, '--tree', tree]);
    expect(tallied.status).toBe(0);
    const counted = (JSON.parse(tallied.stdout) as Record<string, Record<string, number>>)['p']!;
    expect([counted['sampled'], counted['derivedShown'], counted['notFound']]).toEqual([drawn.sample.length, 2, 0]);
    const elsewhere = run('python3', [script('benchmark_claim_sample_v4.py'), 'tally', map, checks, '--samples', sample, '--revision', 'b'.repeat(40), '--tree', tree]);
    expect((JSON.parse(elsewhere.stdout) as Record<string, Record<string, number>>)['p']!['notFound']).toBe(2);
  });

  it('refuses a --keep path outside the session directory before anything starts', () => {
    const result = run('node', [script('benchmark_session_v4.mjs'), '--name', 'x', '--work', path.join(scratch, 'w'), '--turn', 'plain-revise.txt=1',
      '--keep', '../out.md', '--log', path.join(scratch, 'log.jsonl')]);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('--keep is a path inside --work');
    expect(fs.existsSync(path.join(scratch, 'w'))).toBe(false);
  });
});
