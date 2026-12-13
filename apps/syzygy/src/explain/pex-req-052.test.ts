// PEX-REQ-052 — The run record names what was made, checked and spent: the minimal record of task 1.14, for a run with no loop.
// It is written as the run goes, reads as incomplete until a stop is recorded, holds the content digest of the manifest and of
// every published file, and the command prints the closed record's digest as its last line.
//
// Observable: the run record; the published files; the last line the command prints. What this file does not exercise, and
// why, is in docs/evidence/syzygy-x0j4-4-1/ and docs/evidence/syzygy-x0j4-4-5/: the author attempt's entry is recorded here
// (task 1.17, through the stand-in launcher). The usage totals (task 3.5, syzygy-x0j4.6.2): one per measure, each saying how many
// attempts it covers out of how many, never complete when one is Unknown, the tool's dollar figures apart and labelled Inferred,
// and the spend against the budget; every attempt's provider is the one its send record names.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  dependencies, filesUnder, readJson, runExplain, scratchWithSubject, sha256Hex, standInPolicy, withholdPlanted, writeDeclaration, writeRecipe,
} from './fixtures.testkit.js';
import { declaredDependencies, toolResult, writeStandIn } from './sessions.testkit.js';
import { writePublishingRecipe } from './publication-fixtures.testkit.js';
import { standInLauncher } from './session-runner.js';
import { CANDIDATE, asText, fixtureRepair, runAssessed, wellFormed } from './assessment-fixtures.testkit.js';
import { runCoached } from './coach-fixtures.testkit.js';

const RECIPE_IDENTITY = '187bb21a814bdacd3eb29eb641505f4774d3de11c44b25d17c30f0e62725e0b3';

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
    expect(midway['repairLimit']).toMatchObject({ unknown: expect.any(String) });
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
    expect(record['repairLimit']).toBe(2);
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
      '--recipe', writePublishingRecipe(scratch), '--stand-in', standIn];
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
    const run = await runCoached({ recipe: 'default', budget: '124000', coach: asText(wellFormed()), candidate: UNLABELLED });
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

describe('PEX-REQ-052: every attempt\'s usage totalled, each measure apart, saying what each total covers', () => {
  // Three attempts: an author that reports usage, a coach whose usage report is absent, and a repair that fails after its provider
  // reported usage (an escalation until the loop had a repair step, syzygy-x0j4.6.2). The figures are the checker's stand-in values.
  const AUTHOR = toolResult({ total_cost_usd: 0.25, usage: { input_tokens: 12, output_tokens: 640, cache_creation_input_tokens: 2048, cache_read_input_tokens: 4096 } });
  const FAILED = toolResult({
    subtype: 'error_during_execution', is_error: true, total_cost_usd: 0.125,
    usage: { input_tokens: 5, output_tokens: 30, cache_creation_input_tokens: 0, cache_read_input_tokens: 7 },
  });
  it('persists the limit before the first author send even when the author fails', async () => {
    const run = await runCoached({
      recipe: { repairRounds: 1 }, args: ['--admitted-only'],
      live: { roles: 'author', attempts: { 'author/result.json': JSON.stringify(FAILED), 'author/out/index.html': CANDIDATE['index.html']! } },
    });
    expect(run.liveSeen.map(({ attempt }) => attempt)).toEqual(['author-1']);
    expect(run.recordsAtStart.map(({ record }) => record['repairLimit'])).toEqual([1]);
    expect(run.record).toMatchObject({
      repairLimit: 1, rounds: [], candidates: [], sends: [{ attempt: 'author-1', outcome: 'sent' }],
      attempts: [{ attempt: 'author-1', end: 'tool-error', usage: { 'output-tokens': 30 }, charged: { amount: 30, basis: 'reported' } }],
    });
  });

  it('names an unreadable bound and never sends, even from an injected session', async () => {
    const recipe = { repairRounds: -1 };
    const run = await runCoached({ recipe, live: { roles: 'author' }, args: ['--admitted-only'] });
    expect(run.record).toMatchObject({
      repairLimit: { unknown: expect.stringContaining('settings.json bounds') },
      sends: [], attempts: [], rounds: [], stop: { reason: 'recipe defect' },
    });
    expect([run.liveSeen, run.seen]).toEqual([[], []]);
    const starts: string[] = [];
    let result: unknown;
    const injected = await runCoached({ recipe, sessions: async (session) => {
      await session.workingDirectory('author-1');
      result = await session.send('author-1', 'fixture-provider', async () => { starts.push('author-1'); });
      return undefined;
    } });
    expect(result).toMatchObject({ refused: expect.stringContaining('repair limit is unknown') });
    expect([starts, injected.record['sends']]).toEqual([[], []]);
  });

  it('does not opt in when the recipe installed at the default path permits two rounds', async () => {
    const { scratch, subject } = scratchWithSubject();
    const out = join(scratch, 'out');
    const args = argsFor(scratch, subject, out);
    const result = await runExplain(args.slice(0, -2), { ...declaredDependencies(), defaultRecipe: args.at(-1)! });
    expect(result.status).toBe(0);
    expect(readJson(join(out, 'run-record.json'))['repairLimit']).toBe(0);
  });

  it('keeps a legacy record distinct from an explicit zero and selects the limit afresh for each run on the same pin', async () => {
    const options = { recipe: { repairRounds: 1 }, coach: asText(wellFormed()) };
    const first = await runCoached(options);
    const { scratch, subject } = first;
    const legacy = { ...first.record };
    delete legacy['repairLimit'];
    const out = join(scratch, 'legacy');
    await mkdir(out);
    const file = join(out, 'run-record.json');
    await writeFile(file, JSON.stringify(legacy));
    expect((await runExplain(argsFor(scratch, subject, out), declaredDependencies())).status).toBe(2);
    expect(readFileSync(file, 'utf8')).toBe(JSON.stringify(legacy));
    const next = await runCoached({ ...options, subject, recipe: 'default' });
    const restored = await runCoached({ ...options, subject });
    expect([first, next, restored].map(({ record }) => record['repairLimit'])).toEqual([1, 0, 1]);
    expect(first.record['recipe']).not.toEqual(next.record['recipe']);
    expect(first.record['recipe']).toEqual(restored.record['recipe']);
  });

  const coached = () => runCoached({
    coach: asText({ ...wellFormed(), repairs: [fixtureRepair(1)] }),
    repair: CANDIDATE,
    results: { author: AUTHOR, repair: FAILED },
  });

  it('lists all three attempts, the failed one with its usage and the absent one Unknown with why, never zero', async () => {
    const run = await coached();
    expect((run.record['attempts'] as { attempt: string; end: string; usage: unknown; charged: unknown }[]).map(({ attempt, end, usage, charged }) => ({ attempt, end, usage, charged }))).toEqual([
      { attempt: 'author-1', end: 'completed', usage: { 'input-tokens': 12, 'output-tokens': 640, 'cache-creation-input-tokens': 2048, 'cache-read-input-tokens': 4096 }, charged: { measure: 'output-tokens', amount: 640, basis: 'reported' } },
      { attempt: 'coach-1', end: 'completed', usage: {
        'input-tokens': { unknown: 'the stand-in recorded no result for this attempt' },
        'output-tokens': { unknown: 'the stand-in recorded no result for this attempt' },
        'cache-creation-input-tokens': { unknown: 'the stand-in recorded no result for this attempt' },
        'cache-read-input-tokens': { unknown: 'the stand-in recorded no result for this attempt' },
      }, charged: { measure: 'output-tokens', amount: 100, basis: 'ceiling' } },
      { attempt: 'repair-1', end: 'tool-error', usage: { 'input-tokens': 5, 'output-tokens': 30, 'cache-creation-input-tokens': 0, 'cache-read-input-tokens': 7 }, charged: { measure: 'output-tokens', amount: 30, basis: 'reported' } },
    ]);
  });

  it('totals each measure over two of three attempts, not complete, the dollars apart and Inferred, and the spend in full', async () => {
    const run = await coached();
    expect(run.record['usage']).toEqual({
      attempts: 3,
      measures: [
        { measure: 'input-tokens', amount: 17, covers: 2, of: 3, complete: false },
        { measure: 'output-tokens', amount: 670, covers: 2, of: 3, complete: false },
        { measure: 'cache-creation-input-tokens', amount: 2048, covers: 2, of: 3, complete: false },
        { measure: 'cache-read-input-tokens', amount: 4103, covers: 2, of: 3, complete: false },
      ],
      costUsd: {
        value: 0.375, covers: 2, of: 3, complete: false, label: 'Inferred',
        how: "the sum of the session tool's total_cost_usd over the attempts that reported one; the tool works each out from its token counts",
      },
      spend: { measure: 'output-tokens', budget: 100000, charged: 770, chargedAtCeiling: 1, remaining: 99230, overrun: null },
    });
  });

  it('records for each attempt the provider its send record names', async () => {
    const run = await coached();
    const sends = run.record['sends'] as { attempt: string; provider: string }[];
    const attempts = run.record['attempts'] as { attempt: string; provider: string }[];
    expect(attempts.map((attempt) => [attempt.attempt, attempt.provider])).toEqual([
      ['author-1', 'fixture-provider'], ['coach-1', 'fixture-provider'], ['repair-1', 'fixture-provider'],
    ]);
    expect(attempts.map((attempt) => sends.filter((send) => send.attempt === attempt.attempt).map((send) => send.provider)))
      .toEqual(attempts.map((attempt) => [attempt.provider]));
  });

  it('says a run that started no attempt used nothing, over none of none: an observed absence, not an Unknown', async () => {
    const run = await runCoached({ coach: asText(wellFormed()), budget: '10' });
    expect((run.record['usage'] as { attempts: number; measures: unknown[] }).measures[1]).toEqual({ measure: 'output-tokens', amount: 0, covers: 0, of: 0, complete: true });
  });
});
