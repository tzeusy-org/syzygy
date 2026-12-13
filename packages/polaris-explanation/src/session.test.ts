// The core's part of a session attempt: the recipe's settings, the session tool's final result read field by field, how an
// attempt ended and what it is charged (tasks 1.17 and 1.18; PEX-REQ-050, PEX-REQ-052). Expected values are literals; the tool
// results are shaped like the installed tool's JSON result (fields observed on 2026-12-08, version 2.1.339).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { chargeAttempt, processReport, readSettings, readStepSettings, readToolResult, readToolStream, recordAttempt, type ToolStream } from './session.js';

/** Why a result read alone gives no turn count, as the core says it. */
const NO_PROCESS_OUTPUT = 'the attempt ran no process whose output the command read';
const NO_RESULT_TURNS = "the session tool's result does not count model turns: its num_turns counts something else, and only the stream the command reads shows each turn";

/** A stream read from the given lines, as the command reads the tool's standard output. */
function streamOf(...lines: readonly string[]): ToolStream {
  const stream = readToolStream();
  for (const line of lines) stream.line(line);
  return stream;
}

/** One message of the model, as the stream prints it (one event per content block, each naming the message). */
const said = (id: string | undefined, block: unknown = { type: 'text', text: 'working' }): string =>
  JSON.stringify({ type: 'assistant', message: { ...(id === undefined ? {} : { id }), role: 'assistant', content: [block] }, parent_tool_use_id: null });

const encode = (value: unknown): Uint8Array => new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value));

const SETTINGS = {
  format: 'polaris-explanation/settings/1',
  dimensions: ['orientation', 'explanation and useful depth', 'information structure', 'navigation and evidence access', 'visual explanation', 'accessible use'],
  bounds: { repairRounds: 2, repairsPerRound: 3, escalations: 1 },
  ceilings: { measure: 'output-tokens', steps: { author: 120000, repair: 60000, coach: 4000, escalation: 4000 } },
  captures: 3,
  sessions: {
    author: { wallClockSeconds: 2400, maxTurns: 80 },
    repair: { wallClockSeconds: 1200, maxTurns: 40 },
    coach: { wallClockSeconds: 900, maxTurns: 30 },
    escalation: { wallClockSeconds: 300, maxTurns: 5 },
  },
};

const SUCCESS = {
  type: 'result',
  subtype: 'success',
  is_error: false,
  api_error_status: null,
  num_turns: 7,
  total_cost_usd: 0.4125,
  usage: { input_tokens: 31, output_tokens: 5120, cache_creation_input_tokens: 20480, cache_read_input_tokens: 90112 },
  modelUsage: { 'claude-opus-5-5': { outputTokens: 5120 } },
};

describe('the recipe settings', () => {
  it('reads settings that hold exactly the named keys', () => {
    expect(readSettings(encode(SETTINGS))).toEqual({
      format: 'polaris-explanation/settings/1',
      dimensions: ['orientation', 'explanation and useful depth', 'information structure', 'navigation and evidence access', 'visual explanation', 'accessible use'],
      bounds: { repairRounds: 2, repairsPerRound: 3, escalations: 1 },
      ceilings: { measure: 'output-tokens', steps: { author: 120000, repair: 60000, coach: 4000, escalation: 4000 } },
      captures: 3,
      sessions: {
        author: { wallClockSeconds: 2400, maxTurns: 80 },
        repair: { wallClockSeconds: 1200, maxTurns: 40 },
        coach: { wallClockSeconds: 900, maxTurns: 30 },
        escalation: { wallClockSeconds: 300, maxTurns: 5 },
      },
    });
  });

  it('reads a step\'s model when the settings name one, and no model for the steps that do not', () => {
    const settings = readSettings(encode({ ...SETTINGS, sessions: { ...SETTINGS.sessions, coach: { wallClockSeconds: 900, maxTurns: 30, model: 'claude-sonnet-5-5' } } }));
    expect('fault' in settings ? settings : settings.sessions).toEqual({
      author: { wallClockSeconds: 2400, maxTurns: 80 },
      repair: { wallClockSeconds: 1200, maxTurns: 40 },
      coach: { wallClockSeconds: 900, maxTurns: 30, model: 'claude-sonnet-5-5' },
      escalation: { wallClockSeconds: 300, maxTurns: 5 },
    });
  });

  it('reads the settings the package ships, with no automatic repairs and the 30-turn coach budget', () => {
    const shipped = readSettings(readFileSync(new URL('../recipe/settings.json', import.meta.url)));
    expect(shipped).toEqual({
      format: 'polaris-explanation/settings/1',
      dimensions: ['orientation', 'explanation and useful depth', 'information structure', 'navigation and evidence access', 'visual explanation', 'accessible use'],
      bounds: { repairRounds: 0, repairsPerRound: 3, escalations: 1 },
      ceilings: { measure: 'output-tokens', steps: { author: 120000, repair: 60000, coach: 22000, escalation: 4000 } },
      captures: 3,
      sessions: {
        author: { wallClockSeconds: 2400, maxTurns: 80 },
        repair: { wallClockSeconds: 1200, maxTurns: 40 },
        coach: { wallClockSeconds: 900, maxTurns: 30 },
        escalation: { wallClockSeconds: 300, maxTurns: 5 },
      },
    });
    expect('fault' in shipped ? 0 : shipped.sessions.coach.maxTurns).toBe(30);
  });

  it.each([
    ['no file', undefined, 'the recipe holds no settings.json'],
    ['not UTF-8', new Uint8Array([0xff, 0xfe]), 'settings.json is not UTF-8'],
    ['not JSON', encode('{'), 'settings.json is not JSON'],
    ['an extra key', encode({ ...SETTINGS, total: 1 }), 'settings.json must hold exactly format, dimensions, bounds, ceilings, captures and sessions'],
    ['another format', encode({ ...SETTINGS, format: 'x' }), 'settings.json is not format polaris-explanation/settings/1'],
    ['five dimensions', encode({ ...SETTINGS, dimensions: SETTINGS.dimensions.slice(1) }), 'settings.json must name six distinct dimensions'],
    ['a repeated dimension', encode({ ...SETTINGS, dimensions: [...SETTINGS.dimensions.slice(1), 'accessible use'] }), 'settings.json must name six distinct dimensions'],
    ['a fractional bound', encode({ ...SETTINGS, bounds: { ...SETTINGS.bounds, repairRounds: 1.5 } }), 'settings.json bounds must be repairRounds, repairsPerRound and escalations, each a whole number'],
    ['an unknown measure', encode({ ...SETTINGS, ceilings: { ...SETTINGS.ceilings, measure: 'dollars' } }), 'settings.json ceilings must name one usage measure (input-tokens, output-tokens, cache-creation-input-tokens, cache-read-input-tokens) and the steps'],
    ['a zero ceiling', encode({ ...SETTINGS, ceilings: { ...SETTINGS.ceilings, steps: { ...SETTINGS.ceilings.steps, author: 0 } } }), 'settings.json ceilings must give each of author, repair, coach, escalation a whole number of at least 1'],
    ['a missing step', encode({ ...SETTINGS, sessions: { author: SETTINGS.sessions.author } }), 'settings.json sessions must give the limits of each of author, repair, coach, escalation'],
    ['a zero turn limit', encode({ ...SETTINGS, sessions: { ...SETTINGS.sessions, coach: { wallClockSeconds: 900, maxTurns: 0 } } }), 'settings.json sessions.coach must be wallClockSeconds and maxTurns, each a whole number of at least 1, and optionally model'],
    ['a key beside the model', encode({ ...SETTINGS, sessions: { ...SETTINGS.sessions, coach: { wallClockSeconds: 900, maxTurns: 30, model: 'claude-sonnet-5-5', effort: 'high' } } }), 'settings.json sessions.coach must be wallClockSeconds and maxTurns, each a whole number of at least 1, and optionally model'],
    ['a model that reads as an option', encode({ ...SETTINGS, sessions: { ...SETTINGS.sessions, coach: { wallClockSeconds: 900, maxTurns: 30, model: '--dangerously-skip-permissions' } } }), "settings.json sessions.coach.model must be a lowercase model name of letters, digits, '.', '_' and '-'"],
    ['a model with a space', encode({ ...SETTINGS, sessions: { ...SETTINGS.sessions, author: { wallClockSeconds: 2400, maxTurns: 80, model: 'claude sonnet' } } }), "settings.json sessions.author.model must be a lowercase model name of letters, digits, '.', '_' and '-'"],
    ['a model that is not text', encode({ ...SETTINGS, sessions: { ...SETTINGS.sessions, coach: { wallClockSeconds: 900, maxTurns: 30, model: 5 } } }), "settings.json sessions.coach.model must be a lowercase model name of letters, digits, '.', '_' and '-'"],
  ])('refuses %s', (_name, bytes, fault) => {
    expect(readSettings(bytes)).toEqual({ fault });
  });

  // syzygy-x0j4.20 item 10: a step starts only when the recipe's ceilings are in the measure the run's budget is in.
  it('gives a step its settings only when the ceilings are in the budget\'s measure', () => {
    expect(readStepSettings(encode(SETTINGS), 'output-tokens')).toEqual(readSettings(encode(SETTINGS)));
    expect(readStepSettings(encode(SETTINGS), 'input-tokens')).toEqual({ fault: "settings.json gives its ceilings in output-tokens, and the run's budget is in input-tokens" });
    expect(readStepSettings(undefined, 'output-tokens')).toEqual({ fault: 'the recipe holds no settings.json' });
  });
});

describe('the session tool\'s final result', () => {
  it('reads a completed attempt: each measure, the model, the turns, and the tool\'s cost as Inferred', () => {
    expect(readToolResult(JSON.stringify(SUCCESS))).toEqual({
      end: 'completed',
      models: ['claude-opus-5-5'],
      usage: { 'input-tokens': 31, 'output-tokens': 5120, 'cache-creation-input-tokens': 20480, 'cache-read-input-tokens': 90112 },
      // The result's num_turns (7) is not read: it counts something other than the turns the turn limit bounds.
      turns: { unknown: NO_RESULT_TURNS },
      costUsd: { value: 0.4125, label: 'Inferred', how: "the session tool's total_cost_usd, which the tool works out from its token counts" },
    });
  });

  it('leaves each figure the tool did not report Unknown with the field it lacked, never zero', () => {
    const report = readToolResult(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, usage: { output_tokens: 12 } }));
    expect(report).toEqual({
      end: 'completed',
      models: { unknown: "the session tool's result reported no model (modelUsage)" },
      usage: {
        'input-tokens': { unknown: "the session tool's result reported no usage.input_tokens" },
        'output-tokens': 12,
        'cache-creation-input-tokens': { unknown: "the session tool's result reported no usage.cache_creation_input_tokens" },
        'cache-read-input-tokens': { unknown: "the session tool's result reported no usage.cache_read_input_tokens" },
      },
      turns: { unknown: NO_RESULT_TURNS },
      costUsd: { unknown: "the session tool's result reported no total_cost_usd" },
    });
  });

  it.each([
    ['the turn limit', { ...SUCCESS, subtype: 'error_max_turns', is_error: true }, 'turn-limit'],
    ['a provider refusal (401)', { ...SUCCESS, subtype: 'success', is_error: true, api_error_status: 401 }, 'provider-refused'],
    ['a provider refusal (403)', { ...SUCCESS, subtype: 'success', is_error: true, api_error_status: 403 }, 'provider-refused'],
    ['an error during execution', { ...SUCCESS, subtype: 'error_during_execution', is_error: true }, 'tool-error'],
    ['a success flagged as an error', { ...SUCCESS, is_error: true }, 'tool-error'],
    ['a success with no error flag', { ...SUCCESS, is_error: undefined }, 'tool-error'],
  ])('ends an attempt on %s as %s', (_name, result, end) => {
    expect(readToolResult(JSON.stringify(result)).end).toBe(end);
  });

  // A login the provider did not accept, or the tool could not renew, is named plainly beside the end, in the command's words
  // (syzygy-x0j4.28): never folded into a bare tool error. The tool's text is matched, never copied.
  const NOT_ACCEPTED = "the provider answered HTTP 401: it did not accept the session tool's login";
  const NOT_RENEWED = "the session tool's result reports an authentication failure: its login was not accepted, or could not be renewed";
  it.each([
    ['an HTTP 401', { ...SUCCESS, is_error: true, api_error_status: 401 }, 'provider-refused', NOT_ACCEPTED],
    ['an expired OAuth token', { ...SUCCESS, is_error: true, result: 'OAuth token has expired. Please obtain a new token or refresh your existing token.' }, 'tool-error', NOT_RENEWED],
    ['an invalid key', { ...SUCCESS, is_error: true, result: 'Invalid API key \u00b7 Please run /login' }, 'tool-error', NOT_RENEWED],
    ['a refresh that failed', { ...SUCCESS, subtype: 'error_during_execution', is_error: true, result: 'Failed to refresh access token' }, 'tool-error', NOT_RENEWED],
    ['an HTTP 403', { ...SUCCESS, is_error: true, api_error_status: 403 }, 'provider-refused', undefined],
    // The rule: any errored result whose text names a login term is a login problem, a 403 among them (the #1229 review's N2).
    ['an HTTP 403 whose text names a login term', { ...SUCCESS, is_error: true, api_error_status: 403, result: 'OAuth token revoked' }, 'provider-refused', NOT_RENEWED],
    ['another error', { ...SUCCESS, is_error: true, result: 'Request timed out' }, 'tool-error', undefined],
    ['an error with no text', { ...SUCCESS, is_error: true }, 'tool-error', undefined],
    ['a completed session that mentions a login', { ...SUCCESS, result: 'The page explains how to /login with an API key.' }, 'completed', undefined],
  ])('names an authentication failure on %s', (_name, result, end, authentication) => {
    const report = readToolResult(JSON.stringify(result));
    expect([report.end, report.authentication]).toEqual([end, authentication]);
    expect(JSON.stringify(report)).not.toContain('Please');
  });

  // Each term the match knows, alone in an errored result's text, is named; the same text in a completed result is not (the #1229
  // review's N2: a term dropped from the match fails here).
  it.each([
    ['oauth', 'Your OAuth session ended.'],
    ['api key', 'The API key was revoked.'],
    ['authenticat', 'Authentication required.'],
    ['unauthorized', 'Request unauthorized.'],
    ['unauthorised', 'Request unauthorised.'],
    ['/login', 'Please run /login.'],
    ['log in again', 'Please log in again.'],
    ['refresh token', 'The refresh token was rejected.'],
    ['access token', 'The access token was rejected.'],
    ['token expired', 'Your token expired.'],
    ['token has expired', 'Your token has expired.'],
    ['credential', 'Stored credentials could not be used.'],
    ['nothing', 'The request timed out.'],
  ])('reads the login term %s', (term, text) => {
    const errored = readToolResult(JSON.stringify({ ...SUCCESS, is_error: true, result: text }));
    expect(errored.authentication).toBe(term === 'nothing' ? undefined : NOT_RENEWED);
    expect(readToolResult(JSON.stringify({ ...SUCCESS, result: text })).authentication).toBeUndefined();
  });

  it.each([
    ['nothing printed', undefined, 'tool-error', 'the session tool exited without printing a result'],
    ['only whitespace', ' \n', 'tool-error', 'the session tool exited without printing a result'],
    ['text that is not JSON', 'Error: login expired', 'unreadable-result', 'what the session tool printed is not JSON'],
    ['JSON that is not a result', '{"type":"assistant"}', 'unreadable-result', 'what the session tool printed is not its result'],
    ['a JSON list', '[]', 'unreadable-result', 'what the session tool printed is not its result'],
  ])('reads %s as %s, every figure Unknown with why', (_name, text, end, why) => {
    expect(readToolResult(text)).toEqual({
      end,
      models: { unknown: why },
      usage: { 'input-tokens': { unknown: why }, 'output-tokens': { unknown: why }, 'cache-creation-input-tokens': { unknown: why }, 'cache-read-input-tokens': { unknown: why } },
      turns: { unknown: why },
      costUsd: { unknown: why },
    });
  });

  it('does not read a result the command ended at the wall clock: that end, and nothing reported', () => {
    const why = 'the command ended the process at the wall-clock limit of 30 seconds, before it reported a result';
    expect(processReport({ stopped: 'wall-clock-limit', limits: { wallClockSeconds: 30, maxTurns: 5 }, stream: streamOf(JSON.stringify(SUCCESS)) })).toEqual({
      end: 'wall-clock-limit',
      models: { unknown: why },
      usage: { 'input-tokens': { unknown: why }, 'output-tokens': { unknown: why }, 'cache-creation-input-tokens': { unknown: why }, 'cache-read-input-tokens': { unknown: why } },
      // The stream was read up to the stop: its turns are the command's own count.
      turns: 0,
      costUsd: { unknown: why },
    });
    expect(processReport({ stopped: undefined, limits: { wallClockSeconds: 30, maxTurns: 5 }, stream: streamOf(JSON.stringify(SUCCESS)) }).end).toBe('completed');
  });

  it('does not read a result the command ended at the turn limit: that end, nothing reported, and the turns it counted', () => {
    const why = 'the command ended the process when model turn 3 began, past the turn limit of 2, before it reported a result';
    expect(processReport({ stopped: 'turn-limit', limits: { wallClockSeconds: 30, maxTurns: 2 }, stream: streamOf(said('m1'), said('m2'), said('m3'), JSON.stringify(SUCCESS)) })).toEqual({
      end: 'turn-limit',
      models: { unknown: why },
      usage: { 'input-tokens': { unknown: why }, 'output-tokens': { unknown: why }, 'cache-creation-input-tokens': { unknown: why }, 'cache-read-input-tokens': { unknown: why } },
      turns: 3,
      costUsd: { unknown: why },
    });
  });

  it('does not read a result whose output ran past a bound: unreadable-result, nothing reported, and the turns it counted first', () => {
    const why = 'the session tool printed a line longer than 8388608 bytes';
    const report = processReport({ stopped: undefined, limits: { wallClockSeconds: 30, maxTurns: 5 }, stream: streamOf(said('m1'), said('m2'), JSON.stringify(SUCCESS)), overflow: why });
    expect(report).toEqual({
      end: 'unreadable-result',
      models: { unknown: why },
      usage: { 'input-tokens': { unknown: why }, 'output-tokens': { unknown: why }, 'cache-creation-input-tokens': { unknown: why }, 'cache-read-input-tokens': { unknown: why } },
      turns: 2,
      costUsd: { unknown: why },
    });
    // Past a bound before any event, the turns stay Unknown for that reason.
    expect(processReport({ stopped: undefined, limits: { wallClockSeconds: 30, maxTurns: 5 }, stream: streamOf(), overflow: why }).turns).toEqual({ unknown: why });
  });

  it('records the turns the command counted beside the result it read, and keeps the result\'s reason when no event was read', () => {
    const limits = { wallClockSeconds: 30, maxTurns: 5 };
    expect(processReport({ stopped: undefined, limits, stream: streamOf(said('m1'), said('m2'), JSON.stringify(SUCCESS)) })).toMatchObject({ end: 'completed', turns: 2 });
    expect(processReport({ stopped: undefined, limits, stream: streamOf() }).turns).toEqual({ unknown: 'the session tool exited without printing a result' });
    expect(processReport({ stopped: undefined, limits, stream: streamOf('Error: login expired') }).turns).toEqual({ unknown: 'what the session tool printed is not JSON' });
  });
});

describe('the session tool\'s stream', () => {
  it('counts one turn per message of the model, however many events print it, and a message with no id alone', () => {
    const stream = readToolStream();
    expect(stream.line(JSON.stringify({ type: 'system', subtype: 'init' }))).toBe(0);
    expect(stream.line(said('m1', { type: 'thinking', thinking: '' }))).toBe(1);
    expect(stream.line(said('m1', { type: 'text', text: 'reading' }))).toBe(1);
    expect(stream.line(said('m1', { type: 'tool_use', id: 't1', name: 'Read', input: {} }))).toBe(1);
    // Tool results, however many, are no turn of the model.
    expect(stream.line(JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1' }] } }))).toBe(1);
    expect(stream.line(JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't2' }] } }))).toBe(1);
    expect(stream.line(said('m2'))).toBe(2);
    expect(stream.line(said(undefined))).toBe(3);
    expect(stream.line(said(undefined))).toBe(4);
    expect(stream.line(JSON.stringify({ type: 'assistant', message: 'not an object' }))).toBe(5);
    expect(stream.turns).toBe(5);
    expect(stream.events).toBe(10);
  });

  it('keeps the last result event as the result, and the last line printed when there is none; a line that is no event is not counted', () => {
    const result = JSON.stringify(SUCCESS);
    expect(streamOf(said('m1'), result, '').result).toBe(result);
    expect(streamOf(said('m1'), 'not json', '  ').result).toBe('not json');
    expect(streamOf().result).toBeUndefined();
    const lines = streamOf('not json', '[]', '{"subtype":"no type"}', said('m1'));
    expect([lines.events, lines.turns]).toEqual([1, 1]);
  });
});

describe('the charge and the attempt\'s entry', () => {
  it('charges the reported figure in the budget\'s measure, and the step\'s ceiling when it was not reported', () => {
    expect(chargeAttempt(readToolResult(JSON.stringify(SUCCESS)), 'output-tokens', 120000)).toEqual({ measure: 'output-tokens', amount: 5120, basis: 'reported' });
    expect(chargeAttempt(readToolResult(undefined), 'output-tokens', 120000)).toEqual({ measure: 'output-tokens', amount: 120000, basis: 'ceiling' });
    expect(chargeAttempt(readToolResult(JSON.stringify({ ...SUCCESS, usage: { input_tokens: 9 } })), 'output-tokens', 7)).toEqual({ measure: 'output-tokens', amount: 7, basis: 'ceiling' });
    // A reported figure above the ceiling is charged as reported, never capped.
    expect(chargeAttempt(readToolResult(JSON.stringify(SUCCESS)), 'output-tokens', 100)).toEqual({ measure: 'output-tokens', amount: 5120, basis: 'reported' });
  });

  it('takes the result only of a completed attempt', () => {
    const base = {
      attempt: 'author-1', role: 'author' as const, provider: 'fixture-provider', launch: { mode: 'stand-in' as const, from: 'author/' },
      limits: { wallClockSeconds: 60, maxTurns: 5 }, ceiling: 1000, measure: 'output-tokens' as const,
      started: '2026-12-08T00:00:01.000Z', ended: '2026-12-08T00:00:02.000Z', exit: { unknown: 'a stand-in attempt has no process' },
      workingDirectory: { built: [], handedOver: [{ path: 'out', kind: 'directory' as const }], atEnd: { unknown: 'fixture: not listed' } },
    };
    expect(recordAttempt({ ...base, report: readToolResult(JSON.stringify(SUCCESS)) })).toEqual({
      attempt: 'author-1',
      role: 'author',
      provider: 'fixture-provider',
      launch: { mode: 'stand-in', from: 'author/' },
      limits: { wallClockSeconds: 60, maxTurns: 5 },
      ceiling: { measure: 'output-tokens', amount: 1000 },
      started: '2026-12-08T00:00:01.000Z',
      ended: '2026-12-08T00:00:02.000Z',
      end: 'completed',
      exit: { unknown: 'a stand-in attempt has no process' },
      models: ['claude-opus-5-5'],
      usage: { 'input-tokens': 31, 'output-tokens': 5120, 'cache-creation-input-tokens': 20480, 'cache-read-input-tokens': 90112 },
      turns: { unknown: NO_RESULT_TURNS },
      outputBytes: { unknown: NO_PROCESS_OUTPUT },
      costUsd: { value: 0.4125, label: 'Inferred', how: "the session tool's total_cost_usd, which the tool works out from its token counts" },
      charged: { measure: 'output-tokens', amount: 5120, basis: 'reported' },
      resultTaken: true,
      workingDirectory: { built: [], handedOver: [{ path: 'out', kind: 'directory' }], atEnd: { unknown: 'fixture: not listed' } },
    });
    for (const result of [{ ...SUCCESS, subtype: 'error_max_turns' }, { ...SUCCESS, api_error_status: 401 }]) {
      expect(recordAttempt({ ...base, report: readToolResult(JSON.stringify(result)) }).resultTaken).toBe(false);
    }
    expect(recordAttempt({ ...base, report: processReport({ stopped: 'wall-clock-limit', limits: base.limits, stream: streamOf() }), outputBytes: 4096 })).toMatchObject({
      end: 'wall-clock-limit',
      outputBytes: 4096,
      charged: { measure: 'output-tokens', amount: 1000, basis: 'ceiling' },
      resultTaken: false,
    });
  });
});
