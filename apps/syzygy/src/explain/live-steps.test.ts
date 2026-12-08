// `--live <roles>` beside `--stand-in` (syzygy-x0j4.5.2, the M2-B calibration, tasks 2.4 and 2.5): the steps it names launch as
// they would with no stand-in, and the rest stand in. It is how a recorded candidate is assessed by a real coach. The "real"
// launcher here is the checker's stand-in for it (`liveStandIn`): recorded results under a directory of its own, launched with a
// provider and no `recorded`, as the launcher the command is given for no stand-in. Nothing reaches a provider.
//
// Observable: which launcher saw each attempt start, the run record's configuration, attempts and assessments, and the command's
// refusals.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { asText, wellFormed } from './assessment-fixtures.testkit.js';
import { runCoached } from './coach-fixtures.testkit.js';
import { dependencies, runExplain, scratchWithSubject, writeDeclaration } from './fixtures.testkit.js';
import { loadDeclaredPolicy } from './screening-policy.js';

const asked = (question: string): string => asText({ ...wellFormed(), question });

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
    const run = await runCoached({ answer: 'stand-in answer\n', live: { roles: 'coach', coach: asked('Which file sets the encoding?') } });
    expect(run.liveSeen.map(({ attempt }) => attempt)).toEqual(['coach-1']);
    expect(run.seen.map(({ attempt }) => attempt)).toEqual(['author-1', 'escalation-1']);
  });

  it('an escalation --live names is live too', async () => {
    const run = await runCoached({ live: { roles: 'coach,escalation', coach: asked('Which file sets the encoding?'), answer: 'live answer\n' } });
    expect(run.liveSeen.map(({ attempt }) => attempt)).toEqual(['coach-1', 'escalation-1']);
    expect(run.seen.map(({ attempt }) => attempt)).toEqual(['author-1']);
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
