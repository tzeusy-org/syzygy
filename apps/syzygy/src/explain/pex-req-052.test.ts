// PEX-REQ-052 — The run record names what was made, checked and spent: the minimal record of task 1.14, for a run with no loop.
// It is written as the run goes, reads as incomplete until a stop is recorded, holds the content digest of the manifest and of
// every published file, and the command prints the closed record's digest as its last line.
//
// Observable: the run record; the published files; the last line the command prints. What this file does not exercise, and
// why, is in docs/evidence/syzygy-x0j4-4-1/ and docs/evidence/syzygy-x0j4-4-5/: the author attempt's entry is recorded here
// (task 1.17, through the stand-in launcher), while the usage totals and their coverage arrive with the loop (task 3.5).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  dependencies, filesUnder, readJson, runExplain, scratchWithSubject, sha256Hex, standInPolicy, withholdPlanted, writeDeclaration, writeRecipe,
} from './fixtures.testkit.js';
import { declaredDependencies, toolResult, writeSessionRecipe, writeStandIn } from './sessions.testkit.js';
import { standInLauncher } from './session-runner.js';
import { CANDIDATE, asText, runAssessed, wellFormed } from './assessment-fixtures.testkit.js';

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

describe('PEX-REQ-052: every session attempt is recorded with how it was launched, how it ended and its usage as reported', () => {
  const WIDE = '{"providers":[{"name":"fixture-provider","classes":["code-content","project-documentation","derived-composites"]}]}\n';
  async function authorRun(result?: unknown) {
    const { scratch, subject } = scratchWithSubject();
    const out = join(scratch, 'out');
    const standIn = writeStandIn(scratch, { 'index.html': '<p>fixture page</p>\n' }, result);
    const args = ['--repo', subject, '--commit', 'HEAD', '--out', out, '--declaration', writeDeclaration(scratch, WIDE), '--budget', '1000',
      '--recipe', writeSessionRecipe(scratch), '--stand-in', standIn];
    const run = await runExplain(args, { ...declaredDependencies(), launcher: (dir) => standInLauncher(dir!) });
    expect(run.status).toBe(0);
    return readJson(join(out, 'run-record.json'));
  }

  it('records the provider, the launch, the limits, the ceiling, the end, the model and each usage measure as the tool reported it', async () => {
    const record = await authorRun(toolResult());
    expect(record['attempts']).toEqual([{
      attempt: 'author-1',
      role: 'author',
      provider: 'fixture-provider',
      launch: { mode: 'stand-in', from: 'author/' },
      limits: { wallClockSeconds: 60, maxTurns: 5 },
      ceiling: { measure: 'output-tokens', amount: 1000 },
      started: '2026-12-08T00:00:02.000Z',
      ended: '2026-12-08T00:00:03.000Z',
      end: 'completed',
      exit: { unknown: 'a stand-in attempt has no process' },
      models: ['fixture-model'],
      usage: { 'input-tokens': 12, 'output-tokens': 640, 'cache-creation-input-tokens': 2048, 'cache-read-input-tokens': 4096 },
      // A stand-in has no stream, and the result's num_turns is not the count the turn limit bounds (syzygy-x0j4.25).
      turns: { unknown: "the session tool's result does not count model turns: its num_turns counts something else, and only the stream the command reads shows each turn" },
      outputBytes: { unknown: 'the attempt ran no process whose output the command read' },
      costUsd: { value: 0.25, label: 'Inferred', how: "the session tool's total_cost_usd, which the tool works out from its token counts" },
      charged: { measure: 'output-tokens', amount: 640, basis: 'reported' },
      resultTaken: true,
      // Its working directory as listed at the hand-over and at the step's end, pinned entry by entry in
      // working-directory.test.ts (syzygy-x0j4.14).
      workingDirectory: { built: expect.any(Array), handedOver: expect.any(Array), atEnd: expect.any(Array) },
    }]);
    // The kept result is published as the stand-in's, and is the run's kept candidate (PEX-REQ-051: the first published one;
    // syzygy-x0j4.20 item 11). The stand-in records no coach result, so no coach attempt is started, and the run stops for want
    // of a coach: an input it lacked, not a defect of its recipe (syzygy-x0j4.11).
    const candidates = record['candidates'] as { identity: string; origin: string }[];
    expect(candidates.map((candidate) => candidate.origin)).toEqual(['stand-in']);
    expect(record['keptCandidate']).toBe(candidates[0]!.identity);
    expect(record['stop']).toEqual({
      reason: 'evidence or access blocked',
      detail: `candidate ${candidates[0]!.identity} was published, and the run had no coach to assess it: ${'the stand-in records no coach result (no coach/ directory) and no coach attempt was started'}; an assessment needs a coach, so the run could not go on`,
      instant: '2026-12-08T00:00:04.000Z',
    });
  });

  it('records each figure the stand-in did not report as Unknown with why, never zero, and charges the step at its ceiling', async () => {
    const record = await authorRun();
    const why = { unknown: 'the stand-in recorded no result for this attempt' };
    expect(record['attempts']).toEqual([expect.objectContaining({
      end: 'completed',
      models: why,
      usage: { 'input-tokens': why, 'output-tokens': why, 'cache-creation-input-tokens': why, 'cache-read-input-tokens': why },
      turns: why,
      costUsd: why,
      charged: { measure: 'output-tokens', amount: 1000, basis: 'ceiling' },
    })]);
  });
});

describe('PEX-REQ-052: a check that cannot run is recorded as not run, never passed, and stops the run a recipe defect (syzygy-x0j4.21)', () => {
  // The case 0.2.7 names: a figure whose drawing has no label a parser reads as text (PEX-REQ-012), on a candidate whose one
  // assessment is valid, so the stop turns on the check alone.
  const UNLABELLED = {
    ...CANDIDATE,
    'notes.html': CANDIDATE['notes.html']!.replace('</main>', [
      '<figure data-pex-figure="" data-pex-kind="implementation">',
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect x="1" y="1" width="20" height="20" data-pex-ref="src/main.py#L1"></rect></svg>',
      '<div data-pex-text-equivalent=""><p>One box: the script.</p></div>',
      '</figure>',
      '</main>',
    ].join('\n')),
  };

  it('records the label check not run with why, marks it at the figure, and stops recipe defect naming it', async () => {
    const run = await runAssessed(asText(wellFormed()), { candidate: UNLABELLED });
    expect(run.result.status).toBe(0);
    const identity = String((run.record['candidates'] as Record<string, unknown>[])[0]!['identity']);
    expect((run.record['assessments'] as { valid: boolean }[]).map((entry) => entry.valid)).toEqual([true]);
    const label = (run.record['checks'] as Record<string, unknown>[]).filter((check) => check['check'] === 'text-equivalent');
    expect(label.map((check) => [check['candidate'], check['subject'], check['result'], check['detail']])).toEqual([
      [identity, 'pages/notes.html#pex-figure-1', 'not-run', 'label check not run: the drawing has no label a parser reads as text'],
    ]);
    // Not run is never passed: no check on the figure reads passed.
    expect(label.filter((check) => check['result'] === 'passed')).toEqual([]);
    expect(readFileSync(join(run.site, 'pages/notes.html'), 'utf8')).toContain('<p data-pex-shell="check-not-run" data-pex-check="text-equivalent">Label check not run: the drawing has no label a parser reads as text.</p>');
    const stop = run.record['stop'] as { reason: string; detail: string };
    expect(stop.reason).toBe('recipe defect');
    expect(stop.detail).toContain('text-equivalent on pages/notes.html#pex-figure-1');
  });

  it('the same candidate with a labelled drawing does not stop recipe defect: the check ran', async () => {
    const labelled = { ...UNLABELLED, 'notes.html': UNLABELLED['notes.html']!.replace('</rect></svg>', '</rect><text x="2" y="30">script</text></svg>') };
    const run = await runAssessed(asText(wellFormed()), { candidate: labelled });
    const label = (run.record['checks'] as Record<string, unknown>[]).filter((check) => check['check'] === 'text-equivalent');
    expect(label.map((check) => check['result'])).toEqual(['passed']);
    expect((run.record['stop'] as { reason: string }).reason).not.toBe('recipe defect');
  });
});
