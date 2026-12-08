// PEX-REQ-052 — The run record names what was made, checked and spent: the minimal record of task 1.14, for a run with no loop.
// It is written as the run goes, reads as incomplete until a stop is recorded, holds the content digest of the manifest and of
// every published file, and the command prints the closed record's digest as its last line.
//
// Observable: the run record; the published files; the last line the command prints. What this file does not exercise, and
// why, is in docs/evidence/syzygy-x0j4-4-1/: a run with no loop has no session attempt, so the usage rows, and a session's
// attempt to write the record or a page, wait for the session runner (task 1.17).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  dependencies, filesUnder, readJson, runExplain, scratchWithSubject, sha256Hex, standInPolicy, withholdPlanted, writeDeclaration, writeRecipe,
} from './fixtures.testkit.js';

const RECIPE_IDENTITY = '37fbb9c1756e3ddb588d78b3761ce494bec6c5eea7cfbc9aad10f63c7585a4d5';

function argsFor(scratch: string, subject: string, out: string, declaration = writeDeclaration(scratch)): string[] {
  return ['--repo', subject, '--commit', 'HEAD~1', '--out', out, '--declaration', declaration, '--budget', '1000', '--recipe', writeRecipe(scratch)];
}

describe('PEX-REQ-052: a stopped run names what was made, checked and spent', () => {
  it('names the subject and pin, the recipe identity, the candidates, checks, assessments, attempts, the kept candidate and one stop', async () => {
    const { scratch, subject } = scratchWithSubject();
    const out = join(scratch, 'out');
    const result = await runExplain(argsFor(scratch, subject, out), dependencies(standInPolicy('pex-fixture-policy-1', withholdPlanted)));
    expect(result.status).toBe(0);
    const record = readJson(join(out, 'run-record.json'));
    expect(record['format']).toBe('polaris-explanation/run-record/1');
    expect(record['state']).toBe('stopped');
    expect(record['subject']).toEqual({ clone: subject, revision: 'HEAD~1', commit: expect.stringMatching(/^[0-9a-f]{40}$/u) });
    expect(record['recipe']).toEqual({ identity: RECIPE_IDENTITY });
    expect(record['screeningPolicy']).toEqual({ identity: 'pex-fixture-policy-1' });
    expect(record['declaration']).toEqual({ providers: [{ name: 'fixture-provider', classes: ['code-content'] }] });
    expect(record['attempts']).toEqual([]);
    expect(record['candidates']).toEqual([]);
    expect(record['checks']).toEqual([]);
    expect(record['assessments']).toEqual([]);
    expect(record['keptCandidate']).toBeNull();
    expect(record['stop']).toEqual({
      reason: 'recipe defect',
      detail: 'no candidate was published: this version of the explain command prepares the source and has no author step yet',
      instant: '2026-12-08T00:00:00.000Z',
    });
    expect(result.stdout.split('\n')[0]).toBe('syzygy explain: stopped: recipe defect');
  });

  it('holds the digest of the manifest and of every published file, each equal to the checker\'s, and prints the record\'s digest last', async () => {
    const { scratch, subject } = scratchWithSubject();
    const out = join(scratch, 'out');
    const result = await runExplain(argsFor(scratch, subject, out), dependencies(standInPolicy('pex-fixture-policy-1', withholdPlanted)));
    const record = readJson(join(out, 'run-record.json'));
    const published = ['manifest.json', ...filesUnder(join(out, 'site')).map((file) => `site/${file}`)].sort();
    expect(published).toEqual(['manifest.json', 'site/disclosure.html', 'site/source.html']);
    expect(Object.keys(record['files'] as object).sort()).toEqual(published);
    for (const file of published) expect((record['files'] as Record<string, string>)[file], file).toBe(sha256Hex(readFileSync(join(out, file))));
    const lines = result.stdout.split('\n');
    expect(lines.at(-1)).toBe('');
    expect(lines.at(-2)).toBe(sha256Hex(readFileSync(join(out, 'run-record.json'))));
  });

  it('records a blocked run as stopped too, with its stop reason, its Unknowns and its digests', async () => {
    const { scratch, subject } = scratchWithSubject();
    const out = join(scratch, 'out');
    const result = await runExplain(argsFor(scratch, subject, out), dependencies(async () => ({ unreadable: 'the fixture removed the policy' })));
    expect(result.status).toBe(0);
    const record = readJson(join(out, 'run-record.json'));
    expect(record['state']).toBe('stopped');
    expect((record['stop'] as Record<string, unknown>)['reason']).toBe('evidence or access blocked');
    expect(record['screeningPolicy']).toEqual({ identity: { unknown: 'the fixture removed the policy' } });
    expect(record['admitted']).toEqual({ unknown: 'not reached: the run stopped first (evidence or access blocked)' });
    expect(result.stdout.split('\n').at(-2)).toBe(sha256Hex(readFileSync(join(out, 'run-record.json'))));
  });
});

describe('PEX-REQ-052: a run ended between two steps leaves a record that reads as incomplete', () => {
  it('holds no stop reason and says incomplete while the run waits between opening its record and reading its declaration', async () => {
    const { scratch, subject } = scratchWithSubject();
    const out = join(scratch, 'out');
    // A named pipe as the declaration: the run opens its record, then waits on the pipe until the checker writes it. What is on
    // disk while it waits is what a process killed at that moment would leave.
    const fifo = join(scratch, 'declaration.fifo');
    execFileSync('mkfifo', [fifo]);
    const running = runExplain(argsFor(scratch, subject, out, fifo), dependencies(standInPolicy('pex-fixture-policy-1', withholdPlanted)));
    const deadline = Date.now() + 20_000;
    while (!existsSync(join(out, 'run-record.json'))) {
      if (Date.now() > deadline) throw new Error('the run never wrote its record');
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    const midway = readJson(join(out, 'run-record.json'));
    expect(midway['state']).toBe('incomplete');
    expect('stop' in midway).toBe(false);
    expect('files' in midway).toBe(false);
    expect(existsSync(join(out, 'manifest.json'))).toBe(false);
    await writeFile(fifo, '{"providers":[]}\n');
    expect((await running).status).toBe(0);
    expect(readJson(join(out, 'run-record.json'))['state']).toBe('stopped');
  });

  it('stays incomplete, with no stop reason, when the command fails between two steps', async () => {
    const { scratch, subject } = scratchWithSubject();
    const out = join(scratch, 'out');
    const result = await runExplain(argsFor(scratch, subject, out), dependencies(async () => { throw new Error('the fixture ended the run here'); }));
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    const record = readJson(join(out, 'run-record.json'));
    expect(record['state']).toBe('incomplete');
    expect('stop' in record).toBe(false);
  });
});
