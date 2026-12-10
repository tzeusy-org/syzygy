// `--live <roles>` beside `--stand-in` (syzygy-x0j4.5.2, the M2-B calibration, tasks 2.4 and 2.5): the steps it names launch as
// they would with no stand-in, and the rest stand in. It is how a recorded candidate is assessed by a real coach. The "real"
// launcher here is the checker's stand-in for it (`liveStandIn`): recorded results under a directory of its own, launched with a
// provider and no `recorded`, as the launcher the command is given for no stand-in. Nothing reaches a provider.
//
// Observable: which launcher saw each attempt start, the run record's configuration, attempts and assessments, and the command's
// refusals.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CANDIDATE, asText, fixtureRepair, wellFormed } from './assessment-fixtures.testkit.js';
import { runCoached } from './coach-fixtures.testkit.js';
import { dependencies, runExplain, scratchWithSubject, writeDeclaration } from './fixtures.testkit.js';
import { loadDeclaredPolicy } from './screening-policy.js';

// The escalation is asked on the way to a repair round, so the assessment that asks names a repair too.
const asked = (question: string): string => asText({ ...wellFormed(), repairs: [fixtureRepair(1)], question });

describe('--live: the steps it names start on the launcher given no stand-in', () => {
  it('a live coach assesses the stand-in author\'s candidate, though the stand-in records no coach', async () => {
    const run = await runCoached({ live: { roles: 'coach', coach: asText(wellFormed()) } });
    expect(run.result.status).toBe(0);
    expect(run.seen.map(({ attempt, role }) => ({ attempt, role }))).toEqual([{ attempt: 'author-1', role: 'author' }]);
    expect(run.liveSeen.map(({ attempt, role }) => ({ attempt, role }))).toEqual([{ attempt: 'coach-1', role: 'coach' }]);
    const configuration = run.record['configuration'] as Record<string, unknown>;
    expect(configuration['live']).toEqual(['coach']);
    const attempts = run.record['attempts'] as { attempt: string; provider: string; launch: { mode: string; from: string } }[];
    expect(attempts.map(({ attempt, provider }) => ({ attempt, provider }))).toEqual([
      { attempt: 'author-1', provider: 'fixture-provider' },
      { attempt: 'coach-1', provider: 'fixture-provider' },
    ]);
    const assessments = run.record['assessments'] as { attempt: string; origin: string; valid: boolean }[];
    expect(assessments.map(({ attempt, origin, valid }) => ({ attempt, origin, valid }))).toEqual([{ attempt: 'coach-1', origin: 'session', valid: true }]);
  });

  it('without --live, a stand-in that records no coach starts no coach attempt, and the run records no live step', async () => {
    const run = await runCoached({});
    expect(run.liveSeen).toEqual([]);
    expect(run.seen.map(({ attempt }) => attempt)).toEqual(['author-1']);
    expect('live' in (run.record['configuration'] as Record<string, unknown>)).toBe(false);
    expect(run.record['assessments']).toEqual([]);
  });

  it('an escalation --live does not name stands in, though the coach that asked was live', async () => {
    const run = await runCoached({ answer: 'stand-in answer\n', repair: CANDIDATE, live: { roles: 'coach', coach: asked('Which file sets the encoding?') } });
    expect(run.liveSeen.map(({ attempt }) => attempt)).toEqual(['coach-1']);
    expect(run.seen.map(({ attempt }) => attempt)).toEqual(['author-1', 'escalation-1', 'repair-1']);
  });

  it('an escalation --live names is live too', async () => {
    const run = await runCoached({ repair: CANDIDATE, live: { roles: 'coach,escalation', coach: asked('Which file sets the encoding?'), answer: 'live answer\n' } });
    expect(run.liveSeen.map(({ attempt }) => attempt)).toEqual(['coach-1', 'escalation-1']);
    expect(run.seen.map(({ attempt }) => attempt)).toEqual(['author-1', 'repair-1']);
  });

  it('a repair --live names is live, though the stand-in records no repair (syzygy-x0j4.6.2)', async () => {
    const run = await runCoached({ coach: asked('Which file sets the encoding?'), answer: 'stand-in answer\n', live: { roles: 'repair', repair: CANDIDATE } });
    expect(run.seen.map(({ attempt }) => attempt)).toEqual(['author-1', 'coach-1', 'escalation-1']);
    expect(run.liveSeen.map(({ attempt, role }) => ({ attempt, role }))).toEqual([{ attempt: 'repair-1', role: 'repair' }]);
    expect((run.record['configuration'] as Record<string, unknown>)['live']).toEqual(['repair']);
    expect((run.record['rounds'] as { attempt: string; candidate: unknown }[]).map(({ attempt, candidate }) => ({ attempt, candidate }))).toEqual([
      { attempt: 'repair-1', candidate: run.record['keptCandidate'] },
    ]);
  });

  it('a live coach is asked for the model the settings name, and the record keeps the request beside what was reported', async () => {
    const run = await runCoached({ recipe: { coachModel: 'claude-sonnet-5-5' }, live: { roles: 'coach', coach: asText(wellFormed()) } });
    const attempts = run.record['attempts'] as { attempt: string; limits: Record<string, unknown>; models: unknown }[];
    expect(attempts.map(({ attempt, limits }) => ({ attempt, limits }))).toEqual([
      { attempt: 'author-1', limits: { wallClockSeconds: 60, maxTurns: 5 } },
      { attempt: 'coach-1', limits: { wallClockSeconds: 60, maxTurns: 5, model: 'claude-sonnet-5-5' } },
    ]);
    expect(attempts[1]!.models).toEqual({ unknown: 'the stand-in recorded no result for this attempt' });
  });
});

describe('--live is refused unless it names distinct steps beside --stand-in', () => {
  it.each([
    ['without --stand-in', ['--live', 'coach'], '--live is given without --stand-in: with no stand-in every step is live already'],
    ['an unknown step', ['--stand-in', 'SI', '--live', 'pairwise'], '--live must name distinct steps among author, repair, coach, escalation, comma-separated; got "pairwise"'],
    ['a step twice', ['--stand-in', 'SI', '--live', 'coach,coach'], '--live must name distinct steps among author, repair, coach, escalation, comma-separated; got "coach,coach"'],
    ['an empty name', ['--stand-in', 'SI', '--live', 'coach,'], '--live must name distinct steps among author, repair, coach, escalation, comma-separated; got "coach,"'],
  ])('%s', async (_name, extra, refusal) => {
    const { scratch, subject } = scratchWithSubject();
    const out = join(scratch, 'out');
    const args = ['--repo', subject, '--commit', 'HEAD', '--out', out, '--declaration', writeDeclaration(scratch, '{"providers":[]}\n'), '--budget', '10',
      ...extra.map((word) => (word === 'SI' ? join(scratch, 'stand-in') : word))];
    const result = await runExplain(args, dependencies(() => loadDeclaredPolicy()));
    expect(result.status).toBe(2);
    expect(result.stderr.split('\n')[0]).toBe(`syzygy explain: refused to start: ${refusal}`);
    expect(existsSync(out)).toBe(false);
  });
});

describe('--live author is refused beside a stand-in whose author reads the unscreened clone', () => {
  const start = async (flag: boolean, live: string) => {
    const { scratch, subject } = scratchWithSubject();
    const out = join(scratch, 'out');
    const standIn = join(scratch, 'stand-in');
    mkdirSync(standIn, { recursive: true });
    writeFileSync(join(standIn, 'configuration.json'), `${JSON.stringify({ authorReadsUnscreenedClone: flag })}\n`);
    const args = ['--repo', subject, '--commit', 'HEAD', '--out', out, '--declaration', writeDeclaration(scratch, '{"providers":[]}\n'), '--budget', '10',
      '--stand-in', standIn, '--live', live];
    return { out, result: await runExplain(args, dependencies(() => loadDeclaredPolicy())) };
  };

  it('refused when the stand-in says its author reads the unscreened clone, before any output exists', async () => {
    const { out, result } = await start(true, 'author');
    expect(result.status).toBe(2);
    expect(result.stderr.split('\n')[0]).toBe('syzygy explain: refused to start: --live author is refused beside a stand-in whose configuration says its author reads the unscreened clone: the live author is not that author');
    expect(existsSync(out)).toBe(false);
  });

  it('not refused for that reason when the stand-in\'s author reads only the admitted set, or when the author stands in', async () => {
    for (const [flag, live] of [[false, 'author'], [true, 'coach']] as const) {
      const { result } = await start(flag, live);
      expect(result.stderr).not.toContain('--live author is refused');
    }
  });
});


describe('--admitted-only is refused beside a stand-in author that reads the unscreened clone (polaris-explanation 0.2.10)', () => {
  const start = async (flag: boolean, extra: readonly string[]) => {
    const { scratch, subject } = scratchWithSubject();
    const out = join(scratch, 'out');
    const standIn = join(scratch, 'stand-in');
    mkdirSync(standIn, { recursive: true });
    writeFileSync(join(standIn, 'configuration.json'), `${JSON.stringify({ authorReadsUnscreenedClone: flag })}\n`);
    const args = ['--repo', subject, '--commit', 'HEAD', '--out', out, '--declaration', writeDeclaration(scratch, '{"providers":[]}\n'), '--budget', '10',
      '--stand-in', standIn, '--admitted-only', ...extra];
    return { out, result: await runExplain(args, dependencies(() => loadDeclaredPolicy())) };
  };

  it('refused when the stand-in author, not live, is configured as reading it: the flag would say otherwise', async () => {
    const { out, result } = await start(true, []);
    expect(result.status).toBe(2);
    expect(result.stderr.split('\n')[0]).toBe('syzygy explain: refused to start: --admitted-only is refused beside a stand-in whose configuration says its author reads the unscreened clone: the stand-in author is not live, and its configuration says otherwise');
    expect(existsSync(out)).toBe(false);
  });

  it('not refused for that reason beside a stand-in author that reads only the admitted set, or beside a live author', async () => {
    for (const [flag, extra] of [[false, []], [false, ['--live', 'author']]] as const) {
      const { result } = await start(flag, extra);
      expect(result.stderr).not.toContain('--admitted-only is refused');
    }
  });
});
