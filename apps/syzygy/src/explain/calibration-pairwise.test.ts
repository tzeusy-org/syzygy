// The calibration's pairwise judgement (syzygy-x0j4.5.2, tasks 2.4 and 2.5). Two things are pinned:
//
// - It is calibration-only: no module the command's loop can load (everything `../main.ts` reaches by a relative import, static
//   or dynamic) names it, and `productionDependencies()` gives the command no session step that could run it.
// - Run through the command with a stand-in launcher, it judges the two sites in both orders through the command's own runner:
//   each attempt is sent, recorded and taken back through the screened intake, is handed both sites and no label, and its
//   `pairwise.json` is read or refused whole. Nothing reaches a provider.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { productionDependencies } from './command.js';
import { PAIRWISE_FORMAT, pairwiseStep, readPairwise, type PairwiseJudgement } from './calibration-pairwise.js';
import { liveStandIn, writeCoachRecipe, type SeenStart } from './coach-fixtures.testkit.js';
import { dependencies, readJson, runExplain, scratchWithSubject, writeDeclaration } from './fixtures.testkit.js';
import { loadDeclaredPolicy } from './screening-policy.js';
import { steppingClock } from './sessions.testkit.js';

const SOURCE_ROOT = fileURLToPath(new URL('..', import.meta.url));
const RELATIVE_IMPORT = /(?:from\s+|import\s*\(\s*)'(\.{1,2}\/[^']+)'/gu;

/** Every module `entry` reaches by relative imports, static or dynamic, as paths under `apps/syzygy/src/`. */
function reachable(entry: string): Set<string> {
  const seen = new Set<string>();
  const visit = (file: string): void => {
    if (seen.has(file)) return;
    seen.add(file);
    const text = readFileSync(join(SOURCE_ROOT, file), 'utf8');
    for (const match of text.matchAll(RELATIVE_IMPORT)) {
      visit(join(dirname(file), match[1]!).replace(/\.js$/u, '.ts'));
    }
  };
  visit(entry);
  return seen;
}

describe('the pairwise judgement is calibration-only: the command\'s loop cannot reach it', () => {
  it('no module the dispatcher reaches imports or names it', () => {
    const loaded = reachable('main.ts');
    // The denominator: the dispatcher reaches the command, its steps and the coach.
    for (const module of ['main.ts', 'explain/main.ts', 'explain/command.ts', 'explain/session-runner.ts', 'explain/coach-step.ts']) {
      expect(loaded.has(module), module).toBe(true);
    }
    expect([...loaded].filter((module) => module.includes('calibration'))).toEqual([]);
    for (const module of loaded) expect(readFileSync(join(SOURCE_ROOT, module), 'utf8'), module).not.toContain('calibration-pairwise');
  });

  it('every dynamic import in a module the dispatcher reaches names its module literally, so the walk above sees it', () => {
    // A computed specifier (`import(parts.join('-'))`) would load a module the walk cannot follow and no name check can see.
    for (const module of reachable('main.ts')) {
      const text = readFileSync(join(SOURCE_ROOT, module), 'utf8');
      const dynamic = [...text.matchAll(/\bimport\s*\(/gu)].length;
      const literal = [...text.matchAll(/\bimport\s*\(\s*'[^']+'\s*\)/gu)].length;
      expect(literal, module).toBe(dynamic);
    }
  });

  it('the command is given no session step in place of the author step', () => {
    expect('sessions' in productionDependencies()).toBe(false);
  });
});

const PAGE = (title: string): string => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title></head><body><p>${title}</p></body></html>\n`;
const VALID = { format: PAIRWISE_FORMAT, tasks: [1, 2, 3, 4, 5].map((task) => ({ task, better: task === 2 ? 'first' : 'neither', why: `task ${task} reason` })) };

async function runPairwise(answers: Readonly<Record<string, string | undefined>>, extra: readonly string[] = []) {
  const { scratch, subject } = scratchWithSubject();
  const site = (name: string): string => {
    const directory = join(scratch, name, 'site');
    mkdirSync(join(directory, 'pages'), { recursive: true });
    writeFileSync(join(directory, 'index.html'), PAGE(`${name} shell`));
    writeFileSync(join(directory, 'pages', 'index.html'), PAGE(`${name} page`));
    return directory;
  };
  const sites = [{ label: 'CASE-ALPHA', site: site('alpha') }, { label: 'CASE-BETA', site: site('beta') }] as const;
  // The launcher's recorded results: one directory per attempt, so each order can answer differently.
  const recorded = join(scratch, 'recorded');
  for (const [attempt, answer] of Object.entries(answers)) {
    mkdirSync(join(recorded, attempt, 'coach', 'out'), { recursive: true });
    if (answer !== undefined) writeFileSync(join(recorded, attempt, 'coach', 'out', 'pairwise.json'), answer);
  }
  const seen: SeenStart[] = [];
  const judgements: PairwiseJudgement[] = [];
  const launcher = {
    provider: 'fixture-provider',
    origin: 'author-session' as const,
    launch: (request: Parameters<ReturnType<typeof liveStandIn>['launch']>[0]) =>
      liveStandIn(join(recorded, request.attempt), seen, ['handover.md']).launch(request),
  };
  const out = join(scratch, 'out');
  const args = ['--repo', subject, '--commit', 'HEAD~1', '--out', out, '--declaration',
    writeDeclaration(scratch, '{"providers":[{"name":"fixture-provider","classes":["code-content","project-documentation","derived-composites"]}]}\n'),
    '--budget', '1000', '--recipe', writeCoachRecipe(scratch), ...extra];
  const result = await runExplain(args, {
    ...dependencies(() => loadDeclaredPolicy()),
    now: steppingClock(),
    sessions: pairwiseStep({ sites, launcher, judged: (judgement) => { judgements.push(judgement); } }),
  });
  return { result, seen, judgements, record: readJson(join(out, 'run-record.json')) };
}

describe('the pairwise step, through the command\'s own runner', () => {
  it('judges the two sites in both orders, each attempt sent, recorded and read back', async () => {
    const run = await runPairwise({ 'pairwise-1': `${JSON.stringify(VALID)}\n`, 'pairwise-2': `${JSON.stringify(VALID)}\n` });
    expect(run.result.status).toBe(0);
    expect(run.judgements).toEqual([
      { attempt: 'pairwise-1', first: 'CASE-ALPHA', second: 'CASE-BETA', result: { tasks: VALID.tasks } },
      { attempt: 'pairwise-2', first: 'CASE-BETA', second: 'CASE-ALPHA', result: { tasks: VALID.tasks } },
    ]);
    // Each attempt is handed both sites in its order, the two recipe files and the hand-over, and never a label.
    const handed = run.seen.map(({ attempt, role, files }) => ({
      attempt,
      role,
      built: Object.keys(files).filter((name) => !name.startsWith('source/')).sort(),
    }));
    expect(handed).toEqual(['pairwise-1', 'pairwise-2'].map((attempt) => ({
      attempt,
      role: 'coach',
      built: ['first/index.html', 'first/pages/index.html', 'handover.md', 'recipe/conventions.md', 'recipe/reader-tasks.md', 'second/index.html', 'second/pages/index.html'],
    })));
    for (const start of run.seen) {
      expect(start.texts['handover.md']).toContain(`# Hand-over: pairwise attempt ${start.attempt}`);
      expect(start.texts['handover.md']).not.toContain('CASE-');
    }
    const attempts = run.record['attempts'] as { attempt: string; role: string; provider: string }[];
    expect(attempts.map(({ attempt, role, provider }) => ({ attempt, role, provider }))).toEqual([
      { attempt: 'pairwise-1', role: 'coach', provider: 'fixture-provider' },
      { attempt: 'pairwise-2', role: 'coach', provider: 'fixture-provider' },
    ]);
    expect((run.record['sends'] as { attempt: string }[]).map(({ attempt }) => attempt)).toEqual(['pairwise-1', 'pairwise-2']);
    expect(run.record['candidates']).toEqual([]);
  });

  it('records an attempt that returned no judgement, and a judgement refused whole, without stopping the other order', async () => {
    const run = await runPairwise({ 'pairwise-1': undefined, 'pairwise-2': '{"format":"x"}\n' });
    expect(run.judgements).toEqual([
      { attempt: 'pairwise-1', first: 'CASE-ALPHA', second: 'CASE-BETA', result: { noResult: 'the attempt returned no out/pairwise.json' } },
      { attempt: 'pairwise-2', first: 'CASE-BETA', second: 'CASE-ALPHA', result: { invalid: [
        'it must hold exactly format and tasks',
        `its format is not ${PAIRWISE_FORMAT}`,
        'its tasks is not a list',
      ] } },
    ]);
  });

  it('starts no attempt when the recipe\'s ceilings are in another measure than the run\'s budget (PEX-REQ-050; #1233 S1)', async () => {
    const run = await runPairwise({ 'pairwise-1': `${JSON.stringify(VALID)}\n`, 'pairwise-2': `${JSON.stringify(VALID)}\n` }, ['--budget-measure', 'input-tokens']);
    expect(run.seen).toEqual([]);
    expect(run.judgements).toEqual([]);
    expect(run.record['attempts']).toEqual([]);
    expect(run.record['stop']).toMatchObject({
      reason: 'recipe defect',
      detail: 'no candidate was published: no pairwise attempt was started: settings.json gives its ceilings in output-tokens, and the run\'s budget is in input-tokens',
    });
  });
});

describe('a pairwise judgement is read whole or refused with every defect', () => {
  const encode = (value: unknown): Uint8Array => new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value));
  it.each([
    ['not JSON', encode('{'), ['pairwise.json is not JSON']],
    ['a task twice', encode({ ...VALID, tasks: [...VALID.tasks.slice(0, 4), VALID.tasks[0]] }), ['its tasks must name each reader task 1 to 5 once']],
    ['a task missing', encode({ ...VALID, tasks: VALID.tasks.slice(1) }), ['its tasks must name each reader task 1 to 5 once']],
    ['an unknown preference', encode({ ...VALID, tasks: [{ task: 1, better: 'both', why: 'x' }, ...VALID.tasks.slice(1)] }),
      ['task entry 1 is not exactly a task number, a preference of first, second or neither, and a why', 'its tasks must name each reader task 1 to 5 once']],
    ['an empty why', encode({ ...VALID, tasks: [{ task: 1, better: 'first', why: '' }, ...VALID.tasks.slice(1)] }),
      ['task entry 1 is not exactly a task number, a preference of first, second or neither, and a why', 'its tasks must name each reader task 1 to 5 once']],
    ['a score beside the tasks', encode({ ...VALID, total: 3 }), ['it must hold exactly format and tasks']],
  ])('refuses %s', (_name, bytes, invalid) => {
    expect(readPairwise(bytes)).toEqual({ invalid });
  });

  it('reads a judgement of each task once, in task order', () => {
    expect(readPairwise(encode({ ...VALID, tasks: [...VALID.tasks].reverse() }))).toEqual({ tasks: VALID.tasks });
  });
});
