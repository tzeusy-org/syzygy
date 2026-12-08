// PEX-REQ-050 — the loop is bounded before it starts: this file holds the part the session runner owns (tasks 1.17 and 1.18).
// No attempt is tried again: an attempt that ends with no usable result, because it stopped at its turn limit or returned
// something that cannot be read, ends its step and is charged, and the step's result is then no candidate. An attempt whose
// usage was not reported is charged at its ceiling. A stalled or expired attempt (the wall-clock limit) needs a process, so it
// is exercised with the real launcher on a checker's stub in session-runner.test.ts. The rounds, repairs, escalations and the
// budget's fit and exhaustion belong to the loop (task 3.3) and are not exercised here.
//
// Observable: the run record's sends, attempts (end, charge) and stop; the output directory's candidates, and the attempt's directory as the step answers.
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readJson, runExplain, scratchWithSubject, writeDeclaration } from './fixtures.testkit.js';
import { declaredDependencies, toolResult, writeSessionRecipe, writeStandIn } from './sessions.testkit.js';
import { authorStep, standInLauncher } from './session-runner.js';

const WIDE = '{"providers":[{"name":"fixture-provider","classes":["code-content","project-documentation","derived-composites"]}]}\n';

async function authorRun(result: unknown) {
  const { scratch, subject } = scratchWithSubject();
  const out = join(scratch, 'out');
  const standIn = writeStandIn(scratch, { 'index.html': '<p>partial page</p>\n' }, result);
  const args = ['--repo', subject, '--commit', 'HEAD', '--out', out, '--declaration', writeDeclaration(scratch, WIDE), '--budget', '1000',
    '--recipe', writeSessionRecipe(scratch, { wallClockSeconds: 60, maxTurns: 5 }, 900), '--stand-in', standIn];
  // Whether the attempt's directory is still there when the step answers: observed inside the step, since the command also
  // removes `work/` once the step has ended.
  let leftWhenAnswered: boolean | undefined;
  const step = authorStep(standInLauncher(standIn), () => { leftWhenAnswered = existsSync(join(out, 'work/author-1')); });
  const run = await runExplain(args, { ...declaredDependencies(step) });
  expect(run.status).toBe(0);
  return { out, record: readJson(join(out, 'run-record.json')), leftWhenAnswered };
}

describe('PEX-REQ-050: an attempt with no usable result ends its step, is charged, and is not tried again', () => {
  it.each([
    ['stops at its turn limit, charged as reported', toolResult({ subtype: 'error_max_turns', is_error: true }), 'turn-limit', { measure: 'output-tokens', amount: 640, basis: 'reported' }],
    ['returns a result that cannot be read, charged at the ceiling', 'Error: the login has expired', 'unreadable-result', { measure: 'output-tokens', amount: 900, basis: 'ceiling' }],
    ['is refused by the tool with no usage, charged at the ceiling', toolResult({ subtype: 'error_during_execution', is_error: true, usage: {} }), 'tool-error', { measure: 'output-tokens', amount: 900, basis: 'ceiling' }],
  ])('an attempt that %s: one send, one attempt, no candidate', async (_name, result, end, charged) => {
    const { out, record, leftWhenAnswered } = await authorRun(result);
    expect((record['sends'] as unknown[]).length).toBe(1);
    expect((record['attempts'] as { end: string; charged: unknown; resultTaken: boolean }[]).map(({ end: ended, charged: charge, resultTaken }) => ({ end: ended, charged: charge, resultTaken })))
      .toEqual([{ end, charged, resultTaken: false }]);
    expect(existsSync(join(out, 'candidates'))).toBe(false);
    expect(leftWhenAnswered).toBe(false);
    expect(existsSync(join(out, 'work'))).toBe(false);
    expect(record['stop']).toEqual({
      reason: 'recipe defect',
      detail: `no candidate was published: the author attempt ended ${end}, so its result is no candidate`,
      instant: '2026-12-08T00:00:04.000Z',
    });
  });

  it('stops the run evidence or access blocked when the provider refuses the attempt, after recording it', async () => {
    const { record } = await authorRun(toolResult({ is_error: true, api_error_status: 401 }));
    expect((record['attempts'] as { end: string }[]).map((attempt) => attempt.end)).toEqual(['provider-refused']);
    expect(record['stop']).toEqual({ reason: 'evidence or access blocked', detail: 'the provider fixture-provider refused the author attempt', instant: '2026-12-08T00:00:04.000Z' });
  });
});
