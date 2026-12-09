// The session runner's real launcher (task 1.18), run on a checker's stub tool in place of the installed agent tool: one child
// process per attempt, started in the working directory with only the named environment, ended at the wall-clock limit with
// its process group, and recorded once it is seen to have exited (a process that left the group cannot hold the step past a
// short drain bound). Integration tier: each test starts node. The installed agent tool is never started here; its options are
// confirmed in docs/evidence/syzygy-x0j4-4-5/, and how it counts and stops at its turn limit in docs/evidence/syzygy-x0j4-25/.
//
// Observable: the run record's attempts, sends and stop; what the stub wrote; whether the stub's own child is still alive.
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { filesUnder, readJson, runExplain, scratchWithSubject, sha256Hex, writeDeclaration } from './fixtures.testkit.js';
import { PLANTED_ASSIGNMENT, declaredDependencies, toolResult, writeSessionRecipe } from './sessions.testkit.js';
import { CLAUDE_CODE, SESSION_ENVIRONMENT, authorStep, realLauncher, type AgentTool } from './session-runner.js';

/** The withheld marker, as the checker knows it. */
const WITHHELD = '[withheld: this content matched the secret-detection policy]';
const WIDE = '{"providers":[{"name":"fixture-provider","classes":["code-content","project-documentation","derived-composites"]}]}\n';

/** The checker's stub tool: what it does is named by its first argument. */
// Each process the stub starts names its pid file (under the test's scratch) on its command line, so a stray is findable.
const STUB = `
import { spawn } from 'node:child_process';
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
const [mode, turns, pidFile] = process.argv.slice(2);
// Asked for its version: it prints what the test gave it, or nothing.
if (mode === 'version') {
  if (turns !== '') process.stdout.write(turns + '\\n');
  process.exit(0);
}
// One message of the model as the tool's stream prints it: an event per content block, each naming the message.
const said = (id, block) => JSON.stringify({ type: 'assistant', message: { id, role: 'assistant', content: [block] }, parent_tool_use_id: null }) + '\\n';
const turn = (id) => said(id, { type: 'text', text: 'reading' }) + said(id, { type: 'tool_use', id: 't-' + id, name: 'Read', input: {} })
  + JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't-' + id }] } }) + '\\n';
let stdin = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => { stdin += chunk; });
process.stdin.on('end', () => {
  mkdirSync('out', { recursive: true });
  if (mode === 'planted') {
    writeFileSync('out/index.html', '<p>setup: ' + ${JSON.stringify(PLANTED_ASSIGNMENT)} + '</p>\\n');
    process.stdout.write(${JSON.stringify(JSON.stringify(toolResult()))});
  } else if (mode === 'success') {
    writeFileSync('out/index.html', '<p>stub page</p>\\n');
    // The tool's own bookkeeping, in its temporary directory.
    writeFileSync(process.env.TMPDIR + '/bookkeeping.json', '{}');
    writeFileSync('out/seen.json', JSON.stringify({ cwd: process.cwd(), env: Object.keys(process.env).sort(), stdin, turns, tmpdir: process.env.TMPDIR }));
    process.stdout.write(${JSON.stringify(JSON.stringify(toolResult()))});
  } else if (mode === 'escapes') {
    // A session whose writes reach the site outside its working directory: one where publication will write, one nowhere.
    writeFileSync('out/index.html', '<p>stub page</p>\\n');
    mkdirSync('../../site/pages', { recursive: true });
    writeFileSync('../../site/pages/index.html', '<p>planted</p>\\n');
    writeFileSync('../../site/stray.html', '<p>stray</p>\\n');
    process.stdout.write(${JSON.stringify(JSON.stringify(toolResult()))});
  } else if (mode === 'escapes-link' || mode === 'escapes-site-link') {
    // A session that puts a link below the output directory, to a directory outside it, where publication would write: in place of
    // the site's pages/ directory, or of the site itself.
    writeFileSync('out/index.html', '<p>stub page</p>\\n');
    const outside = pidFile.slice(0, -'grandchild.pid'.length) + 'outside';
    mkdirSync(outside, { recursive: true });
    if (mode === 'escapes-link') {
      mkdirSync('../../site', { recursive: true });
      symlinkSync(outside, '../../site/pages');
    } else {
      symlinkSync(outside, '../../site');
    }
    process.stdout.write(${JSON.stringify(JSON.stringify(toolResult()))});
  } else if (mode === 'max-turns') {
    writeFileSync('out/index.html', '<p>half a page</p>\\n');
    process.stdout.write(${JSON.stringify(JSON.stringify(toolResult({ subtype: 'error_max_turns', is_error: true })))});
  } else if (mode === 'turns-within' || mode === 'turns-past-done') {
    // As many turns as the limit allows (or one more, for a tool that does not stop itself), then a result.
    writeFileSync('out/index.html', '<p>stub page</p>\\n');
    const count = Number(turns) + (mode === 'turns-past-done' ? 1 : 0);
    let printed = JSON.stringify({ type: 'system', subtype: 'init' }) + '\\n';
    for (let index = 1; index <= count; index += 1) printed += turn('m' + index);
    process.stdout.write(printed + ${JSON.stringify(JSON.stringify(toolResult()))});
  } else if (mode === 'turns-past') {
    // A tool that does not stop itself at its turn limit: a turn every 50 ms, with a child in its group, and no result.
    writeFileSync('out/partial.html', '<p>partial</p>\\n');
    const child = spawn(process.execPath, ['-e', 'setInterval(() => undefined, 1000)', pidFile], { stdio: 'ignore' });
    writeFileSync(pidFile, String(child.pid));
    let index = 0;
    setInterval(() => { index += 1; process.stdout.write(turn('m' + index)); }, 50);
  } else if (mode === 'turns-past-stubborn') {
    // A tool that ignores the request to stop and goes on printing turns until it is killed; it notes how many bytes it had
    // printed after each turn.
    process.on('SIGTERM', () => undefined);
    let index = 0;
    let printed = 0;
    setInterval(() => {
      index += 1;
      const text = turn('m' + index);
      process.stdout.write(text);
      printed += Buffer.byteLength(text);
      writeFileSync(pidFile + '.printed', String(printed) + '\\n', { flag: 'a' });
    }, 50);
  } else if (mode === 'long-stream' || mode === 'stream-overflow') {
    // Two turns, then many lines each well under the line bound: 9 of them past the line bound in all (a large author run),
    // or 129 past the stream's bound, from a tool that then keeps running.
    writeFileSync('out/index.html', '<p>stub page</p>\\n');
    process.stdout.write(turn('m1') + turn('m2'));
    const line = JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', content: 'x'.repeat(1024 * 1024 - 100) }] } }) + '\\n';
    const count = mode === 'long-stream' ? 9 : 129;
    for (let index = 0; index < count; index += 1) process.stdout.write(line);
    if (mode === 'long-stream') process.stdout.write(${JSON.stringify(JSON.stringify(toolResult()))});
    else setInterval(() => undefined, 1000);
  } else if (mode === 'stderr-flood') {
    // A tool that prints far more on standard error than a pipe holds before it reports.
    writeFileSync('out/index.html', '<p>stub page</p>\\n');
    process.stderr.write('e'.repeat(4 * 1024 * 1024), () => process.stdout.write(${JSON.stringify(JSON.stringify(toolResult()))}));
  } else if (mode === 'line-over') {
    // A line one byte past the line bound, ended by a line feed, then a result, from a tool that exits.
    writeFileSync('out/index.html', '<p>stub page</p>\\n');
    const piece = 'x'.repeat(1024 * 1024);
    for (let index = 0; index < 8; index += 1) process.stdout.write(piece);
    process.stdout.write('x\\n' + ${JSON.stringify(JSON.stringify(toolResult()))});
  } else if (mode === 'overflow') {
    // One line past the line bound, in pieces with no line feed, from a tool that then keeps running.
    writeFileSync('out/index.html', '<p>stub page</p>\\n');
    const piece = 'x'.repeat(1024 * 1024);
    for (let index = 0; index < 9; index += 1) process.stdout.write(piece);
    setInterval(() => undefined, 1000);
  } else if (mode === 'silent') {
    process.exitCode = 1;
  } else if (mode === 'detached-holder' || mode === 'detached-holder-done') {
    // A grandchild that leaves the process group (its own session) and keeps standard output open for 30 seconds.
    const holder = spawn(process.execPath, ['-e', 'setTimeout(() => undefined, 30000)', pidFile], { detached: true, stdio: ['ignore', 'inherit', 'ignore'] });
    holder.unref();
    writeFileSync(pidFile, String(holder.pid));
    if (mode === 'detached-holder-done') {
      writeFileSync('out/index.html', '<p>stub page</p>\\n');
      process.stdout.write(${JSON.stringify(JSON.stringify(toolResult()))});
    } else {
      setInterval(() => undefined, 1000);
    }
  } else {
    writeFileSync('out/partial.html', '<p>partial</p>\\n');
    if (mode === 'stall-past-term') process.on('SIGTERM', () => undefined);
    const child = spawn(process.execPath, ['-e', 'setInterval(() => undefined, 1000)', pidFile], { stdio: 'ignore' });
    writeFileSync(pidFile, String(child.pid));
    setInterval(() => undefined, 1000);
  }
});
`;

/** The version the stub prints by default, and the one proven list every stub carries. */
const STUB_VERSION = '9.9.9 (stub tool)';
/** The stub's proven versions: 9.9.9, bound to the digest of the options it is started with, worked out here as the gate is
 * specified to (sha256 over the JSON of the options at turn limit 987654, without a model and with `<model>`). */
function provenFor(options: AgentTool['options']): AgentTool['proven'] {
  return { '9.9.9': { options: sha256Hex(JSON.stringify([options(987654), options(987654, '<model>')])), proof: 'fixture: the stub is proven by construction' } };
}

function stubTool(scratch: string, mode: string, provider = 'fixture-provider', version = STUB_VERSION): AgentTool {
  const stub = join(scratch, 'stub-tool.mjs');
  writeFileSync(stub, STUB);
  const options: AgentTool['options'] = (maxTurns, model) => [stub, mode, String(maxTurns), join(scratch, 'grandchild.pid'), ...(model === undefined ? [] : ['--model', model])];
  return {
    command: process.execPath,
    provider,
    options,
    prompt: 'fixture prompt: read handover.md\n',
    toolState: 'fixture: the stub keeps no state',
    graceMilliseconds: 300,
    switches: { PEX_FIXTURE_SWITCH: '1' },
    versionOptions: [stub, 'version', version],
    proven: provenFor(options),
  };
}

async function run(mode: string, wallClockSeconds = 30, provider?: string, model?: string) {
  const { scratch, subject } = scratchWithSubject();
  const out = join(scratch, 'out');
  const tool = stubTool(scratch, mode, provider);
  const args = ['--repo', subject, '--commit', 'HEAD', '--out', out, '--declaration', writeDeclaration(scratch, WIDE), '--budget', '1000',
    '--recipe', writeSessionRecipe(scratch, { wallClockSeconds, maxTurns: 7, ...(model === undefined ? {} : { model }) }, 900)];
  const result = await runExplain(args, declaredDependencies(authorStep(realLauncher(tool))));
  expect(result.status).toBe(0);
  return { scratch, out, record: readJson(join(out, 'run-record.json')) };
}

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

async function gone(pid: number): Promise<boolean> {
  const deadline = Date.now() + 5_000;
  while (alive(pid)) {
    if (Date.now() > deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return true;
}

type Attempt = Record<string, unknown> & { readonly launch: Record<string, unknown> };

describe('the real launcher: one process per attempt, in the working directory, with only the named environment', () => {
  it('starts the tool in the working directory with the prompt on standard input and reads its result', async () => {
    const { out, record } = await run('success');
    // A real launch transmits: its send is recorded sent, with no reason (x0j4.15; a stand-in's is not-sent).
    expect(record['sends']).toEqual([{
      attempt: 'author-1',
      provider: 'fixture-provider',
      classes: ['code-content', 'project-documentation', 'derived-composites'],
      instant: '2026-12-08T00:00:01.000Z',
      outcome: 'sent',
    }]);
    const attempts = record['attempts'] as Attempt[];
    expect(attempts).toHaveLength(1);
    expect(attempts[0]!.launch).toEqual({
      mode: 'real',
      tool: process.execPath,
      version: '9.9.9 (stub tool)',
      options: [join(out, '..', 'stub-tool.mjs'), 'success', '7', join(out, '..', 'grandchild.pid')],
      environment: ['HOME', 'PATH', "TMPDIR=<the attempt's working directory>.tmp", 'PEX_FIXTURE_SWITCH=1'],
      toolState: 'fixture: the stub keeps no state',
    });
    expect(attempts[0]).toMatchObject({
      end: 'completed',
      exit: { code: 0, signal: null },
      usage: { 'input-tokens': 12, 'output-tokens': 640, 'cache-creation-input-tokens': 2048, 'cache-read-input-tokens': 4096 },
      charged: { measure: 'output-tokens', amount: 640, basis: 'reported' },
      // The stub printed its result and no message of a model: the command counted no turn.
      turns: 0,
      resultTaken: true,
    });
    const seen = JSON.parse(readFileSync(join(out, 'candidates/author-1/seen.json'), 'utf8')) as Record<string, unknown>;
    expect(seen).toEqual({
      cwd: join(out, 'work/author-1'), env: ['HOME', 'PATH', 'PEX_FIXTURE_SWITCH', 'TMPDIR'], stdin: 'fixture prompt: read handover.md\n', turns: '7',
      tmpdir: join(out, 'work/author-1.tmp'),
    });
    // The tool's temporary directory was under the output directory, and is gone with what the tool kept in it.
    expect(existsSync(join(out, 'work/author-1.tmp'))).toBe(false);
    expect(readdirSync(join(out, 'candidates/author-1')).sort()).toEqual(['index.html', 'seen.json']);
    const candidates = record['candidates'] as { origin: string; provider: unknown; authored: { path: string; sha256: string }[] }[];
    expect(candidates.map((candidate) => candidate.origin)).toEqual(['author-session']);
    // PEX-REQ-033 (syzygy-x0j4.4.4): a session's result names the provider of its attempt's send record, on every page.
    expect(candidates.map((candidate) => candidate.provider)).toEqual(['fixture-provider']);
    expect(readFileSync(join(out, 'site/index.html'), 'utf8')).toContain('provider <code>fixture-provider</code>.');
    expect(candidates[0]!.authored).toEqual([
      { path: 'index.html', sha256: sha256Hex('<p>stub page</p>\n') },
      { path: 'seen.json', sha256: sha256Hex(readFileSync(join(out, 'candidates/author-1/seen.json'), 'utf8')) },
    ]);
  });

  it("publishes the session's result as intake kept it: a page holding a planted value is published as the withheld marker", async () => {
    const { out, record } = await run('planted');
    const candidates = record['candidates'] as { origin: string; authored: { path: string; sha256: string }[] }[];
    expect(candidates.map((candidate) => candidate.origin)).toEqual(['author-session']);
    expect(candidates[0]!.authored).toEqual([{ path: 'index.html', sha256: sha256Hex(WITHHELD) }]);
    for (const file of filesUnder(out)) expect(readFileSync(join(out, file), 'utf8'), file).not.toContain(PLANTED_ASSIGNMENT);
  });

  it('takes from the environment only the names it lists, and the installed tool\'s switch that keeps its traffic to the provider', () => {
    expect(SESSION_ENVIRONMENT).toEqual(['HOME', 'PATH']);
    expect(CLAUDE_CODE.switches).toEqual({ CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' });
    expect(CLAUDE_CODE.options(80)).toEqual([
      '-p', '--restricted', '--tools', 'Read,Grep,Glob,Write', '--safe-mode', '--strict-mcp-config', '--setting-sources', '',
      '--permission-mode', 'acceptEdits', '--permission-prompts', 'none', '--max-turns', '80', '--output-format', 'stream-json', '--verbose',
      '--no-session-persistence', '--disable-slash-commands',
    ]);
    // A model named in the settings is asked for with --model, last; with none named, the option is absent (above).
    expect(CLAUDE_CODE.options(15, 'claude-sonnet-5-5')).toEqual([...CLAUDE_CODE.options(15), '--model', 'claude-sonnet-5-5']);
    // Each proven version is bound to these options, by the digest worked out here from the literal list: a change to the
    // options fails here until the version is re-proven with them (review S2).
    const literal = (turns: string): string[] => [
      '-p', '--restricted', '--tools', 'Read,Grep,Glob,Write', '--safe-mode', '--strict-mcp-config', '--setting-sources', '',
      '--permission-mode', 'acceptEdits', '--permission-prompts', 'none', '--max-turns', turns, '--output-format', 'stream-json', '--verbose',
      '--no-session-persistence', '--disable-slash-commands',
    ];
    const options = sha256Hex(JSON.stringify([literal('987654'), [...literal('987654'), '--model', '<model>']]));
    expect(CLAUDE_CODE.proven).toEqual({
      '2.1.339': { options, proof: 'docs/evidence/syzygy-x0j4-19/confinement-2026-12-09-r2/2.1.339/CONFINEMENT-RECORD.json' },
      '2.1.340': { options, proof: 'docs/evidence/syzygy-x0j4-19/confinement-2026-12-09-r2/2.1.340/CONFINEMENT-RECORD.json' },
    });
    // Each proof is a re-proof record of that version, verdict proven, run with the options it is bound to.
    for (const [version, entry] of Object.entries(CLAUDE_CODE.proven)) {
      const proof = JSON.parse(readFileSync(fileURLToPath(new URL(`../../../../${entry.proof}`, import.meta.url)), 'utf8')) as {
        tool: { version: string; binary: { path: string; sha256: string } }; optionsSha256: string; verdict: string; predicates: { holds: boolean }[];
      };
      expect([proof.tool.version, proof.optionsSha256, proof.verdict]).toEqual([`${version} (Claude Code)`, entry.options, 'proven']);
      // The bytes the proof ran, beside the release they print: the executable's path and digest.
      expect(proof.tool.binary.path.endsWith(`/${version}`) && /^[0-9a-f]{64}$/u.test(proof.tool.binary.sha256)).toBe(true);
      expect(proof.predicates.length > 0 && proof.predicates.every((row) => row.holds)).toBe(true);
    }
  });

  it('asks for the model the settings name for the step, and records it beside the models the tool reports', async () => {
    const { out, record } = await run('success', 30, undefined, 'claude-sonnet-5-5');
    const attempts = record['attempts'] as Attempt[];
    expect(attempts[0]!.launch['options']).toEqual([join(out, '..', 'stub-tool.mjs'), 'success', '7', join(out, '..', 'grandchild.pid'), '--model', 'claude-sonnet-5-5']);
    expect(attempts[0]!['limits']).toEqual({ wallClockSeconds: 30, maxTurns: 7, model: 'claude-sonnet-5-5' });
    // What the tool reported it used, as reported: the request never stands in for it.
    expect(attempts[0]!['models']).toEqual(['fixture-model']);
  });
});

describe('the real launcher: a stalled or expired attempt ends at the wall clock, charged, with no candidate', () => {
  it.each([
    ['ends on the request to stop', 'stall', 'SIGTERM'],
    ['ignores the request to stop and is killed', 'stall-past-term', 'SIGKILL'],
  ])('an attempt that %s is recorded only after it exited, with its process group gone', async (_name, mode, signal) => {
    const { scratch, out, record } = await run(mode, 1);
    const attempts = record['attempts'] as Attempt[];
    expect(attempts.map((attempt) => ({ end: attempt['end'], exit: attempt['exit'], charged: attempt['charged'], resultTaken: attempt['resultTaken'] }))).toEqual([{
      end: 'wall-clock-limit',
      exit: { code: null, signal },
      charged: { measure: 'output-tokens', amount: 900, basis: 'ceiling' },
      resultTaken: false,
    }]);
    expect(attempts[0]!['usage']).toEqual({
      'input-tokens': { unknown: 'the command ended the process at the wall-clock limit of 1 seconds, before it reported a result' },
      'output-tokens': { unknown: 'the command ended the process at the wall-clock limit of 1 seconds, before it reported a result' },
      'cache-creation-input-tokens': { unknown: 'the command ended the process at the wall-clock limit of 1 seconds, before it reported a result' },
      'cache-read-input-tokens': { unknown: 'the command ended the process at the wall-clock limit of 1 seconds, before it reported a result' },
    });
    expect((record['sends'] as unknown[]).length).toBe(1);
    expect(existsSync(join(out, 'candidates'))).toBe(false);
    expect(existsSync(join(out, 'work/author-1'))).toBe(false);
    expect(await gone(Number(readFileSync(join(scratch, 'grandchild.pid'), 'utf8')))).toBe(true);
    expect((record['stop'] as Record<string, unknown>)['detail']).toBe('no candidate was published: the author attempt ended wall-clock-limit, so its result is no candidate');
  });

  it.each([
    ['stalls past the wall clock', 'detached-holder', 1, { end: 'wall-clock-limit', exit: { code: null, signal: 'SIGTERM' }, resultTaken: false }],
    ['completes', 'detached-holder-done', 30, { end: 'completed', exit: { code: 0, signal: null }, resultTaken: true }],
  ] as const)('an attempt that %s while a process that left its group holds standard output ends within its bound (review S1)', async (_name, mode, wallClockSeconds, ended) => {
    const began = Date.now();
    const { scratch, record } = await run(mode, wallClockSeconds);
    const elapsed = Date.now() - began;
    const holder = Number(readFileSync(join(scratch, 'grandchild.pid'), 'utf8'));
    try {
      expect((record['attempts'] as Attempt[]).map((attempt) => ({ end: attempt['end'], exit: attempt['exit'], resultTaken: attempt['resultTaken'] }))).toEqual([ended]);
      // The holder sleeps 30 seconds; the step's own bound is the wall clock, the grace and the drain, far below it.
      expect(elapsed).toBeLessThan(12_000);
      // It left the group the command signals, so it is not ended by the command (stated in the runner's header).
      expect(alive(holder)).toBe(true);
    } finally {
      process.kill(holder, 'SIGKILL');
    }
  });

  it('counts the model\'s turns from the stream, one per message however many events print it, and takes a result within the limit', async () => {
    const { record } = await run('turns-within');
    expect((record['attempts'] as Attempt[]).map((attempt) => [attempt['end'], attempt['turns'], attempt['resultTaken']])).toEqual([['completed', 7, true]]);
  });

  it('ends the process group when a turn past the limit begins, as turn-limit, charged at the ceiling, with no candidate', async () => {
    const began = Date.now();
    const { scratch, out, record } = await run('turns-past');
    const attempts = record['attempts'] as Attempt[];
    expect(attempts.map((attempt) => ({ end: attempt['end'], exit: attempt['exit'], turns: attempt['turns'], charged: attempt['charged'], resultTaken: attempt['resultTaken'] }))).toEqual([{
      end: 'turn-limit',
      exit: { code: null, signal: 'SIGTERM' },
      turns: 8,
      charged: { measure: 'output-tokens', amount: 900, basis: 'ceiling' },
      resultTaken: false,
    }]);
    expect(attempts[0]!['models']).toEqual({ unknown: 'the command ended the process when model turn 8 began, past the turn limit of 7, before it reported a result' });
    // Stopped by its turns, well before the 30-second wall clock.
    expect(Date.now() - began).toBeLessThan(12_000);
    expect(existsSync(join(out, 'candidates'))).toBe(false);
    expect(await gone(Number(readFileSync(join(scratch, 'grandchild.pid'), 'utf8')))).toBe(true);
  });

  it('ends an attempt as turn-limit when its stream shows a turn past the limit, even though the tool went on to report success', async () => {
    const { out, record } = await run('turns-past-done');
    expect((record['attempts'] as Attempt[]).map((attempt) => [attempt['end'], attempt['turns'], attempt['resultTaken']])).toEqual([['turn-limit', 8, false]]);
    expect(existsSync(join(out, 'candidates'))).toBe(false);
  });

  it('ends the process when a line runs past the line bound, as unreadable-result, holding no line past it', async () => {
    const began = Date.now();
    const { out, record } = await run('overflow');
    expect((record['attempts'] as Attempt[]).map((attempt) => ({ end: attempt['end'], exit: attempt['exit'], turns: attempt['turns'], resultTaken: attempt['resultTaken'] }))).toEqual([{
      end: 'unreadable-result',
      exit: { code: null, signal: 'SIGTERM' },
      turns: { unknown: 'the session tool printed a line longer than 8388608 bytes' },
      resultTaken: false,
    }]);
    // Nothing past the bound was read beyond the piece that crossed it.
    expect((record['attempts'] as Attempt[])[0]!['outputBytes']).toBeLessThanOrEqual(9 * 1024 * 1024);
    // Ended by its output, well before the 30-second wall clock.
    expect(Date.now() - began).toBeLessThan(12_000);
    expect(existsSync(join(out, 'candidates'))).toBe(false);
  });

  it('does not read a line one byte past the line bound, though a line feed ends it and a result follows', async () => {
    const { record } = await run('line-over');
    expect((record['attempts'] as Attempt[]).map((attempt) => [attempt['end'], attempt['turns'], attempt['resultTaken']])).toEqual([
      ['unreadable-result', { unknown: 'the session tool printed a line longer than 8388608 bytes' }, false],
    ]);
  });

  it('reads a stream past the line bound in all, in lines each under it, as the result it is, and records its size', async () => {
    const { record } = await run('long-stream');
    const attempt = (record['attempts'] as Attempt[])[0]!;
    expect([attempt['end'], attempt['turns'], attempt['resultTaken']]).toEqual(['completed', 2, true]);
    expect(attempt['outputBytes']).toBeGreaterThan(9 * (1024 * 1024 - 100));
    expect(attempt['outputBytes']).toBeLessThan(10 * 1024 * 1024);
  });

  it('ends the process when its stream runs past the stream bound, as unreadable-result, keeping the turns counted before it', async () => {
    const { out, record } = await run('stream-overflow');
    const attempt = (record['attempts'] as Attempt[])[0]!;
    expect({ end: attempt['end'], exit: attempt['exit'], turns: attempt['turns'], resultTaken: attempt['resultTaken'] }).toEqual({
      end: 'unreadable-result', exit: { code: null, signal: 'SIGTERM' }, turns: 2, resultTaken: false,
    });
    expect(attempt['outputBytes']).toBeGreaterThan(128 * 1024 * 1024);
    expect(attempt['outputBytes']).toBeLessThanOrEqual(129 * 1024 * 1024 + 4096);
    expect(existsSync(join(out, 'candidates'))).toBe(false);
  });

  it('reads nothing more once it has stopped the process, though the process goes on printing until it is killed', async () => {
    const { scratch, record } = await run('turns-past-stubborn');
    const attempt = (record['attempts'] as Attempt[])[0]!;
    expect([attempt['end'], attempt['turns']]).toEqual(['turn-limit', 8]);
    // The stub's own tally of what it printed after each turn: the command read up to the eighth turn and at most one more.
    const printed = readFileSync(join(scratch, 'grandchild.pid.printed'), 'utf8').trim().split('\n').map(Number);
    expect(printed.length).toBeGreaterThan(10);
    expect(attempt['outputBytes']).toBeGreaterThanOrEqual(printed[7]!);
    expect(attempt['outputBytes']).toBeLessThanOrEqual(printed[8]!);
  });

  it('drains standard error, so a tool that prints much there is not held, and reports', async () => {
    const began = Date.now();
    const { record } = await run('stderr-flood', 10);
    expect((record['attempts'] as Attempt[]).map((attempt) => [attempt['end'], attempt['resultTaken']])).toEqual([['completed', true]]);
    expect(Date.now() - began).toBeLessThan(9_000);
  });

  it('ends an attempt the tool stopped at its turn limit as turn-limit, and takes nothing it wrote', async () => {
    const { out, record } = await run('max-turns');
    expect((record['attempts'] as Attempt[]).map((attempt) => [attempt['end'], attempt['resultTaken']])).toEqual([['turn-limit', false]]);
    expect(existsSync(join(out, 'candidates'))).toBe(false);
  });

  it('ends an attempt whose tool printed nothing as tool-error, every figure Unknown', async () => {
    const { record } = await run('silent');
    expect((record['attempts'] as Attempt[]).map((attempt) => [attempt['end'], attempt['exit'], attempt['turns']])).toEqual([
      ['tool-error', { code: 1, signal: null }, { unknown: 'the session tool exited without printing a result' }],
    ]);
  });
});

describe('the real launcher: a session starts only on a version of the tool its confinement was proven at (syzygy-x0j4.19)', () => {
  async function gated(version: string, change: (tool: AgentTool) => AgentTool = (tool) => tool) {
    const { scratch, subject } = scratchWithSubject();
    const out = join(scratch, 'out');
    const tool = change(stubTool(scratch, 'success', 'fixture-provider', version));
    const args = ['--repo', subject, '--commit', 'HEAD', '--out', out, '--declaration', writeDeclaration(scratch, WIDE), '--budget', '1000', '--recipe', writeSessionRecipe(scratch)];
    const result = await runExplain(args, declaredDependencies(authorStep(realLauncher(tool))));
    expect(result.status).toBe(0);
    return { out, tool, record: readJson(join(out, 'run-record.json')) };
  }
  const remedy = 'no session was started. The command starts no session after each update of the tool until the new version is re-proven'
    + ' (python3 docs/evidence/syzygy-x0j4-19/tools/reprove_session_tool.py) and added to the proven versions by an adoption row; proven: 9.9.9';

  it.each([
    ['a version not proven', '9.9.10 (stub tool)', (tool: AgentTool) => `the session tool ${tool.command} reports version 9.9.10 (stub tool), which is not a version its confinement was proven at: ${remedy}`],
    ['a pre-release of a proven version', '9.9.9-beta.1 (stub tool)', (tool: AgentTool) => `the session tool ${tool.command} reports version 9.9.9-beta.1 (stub tool), which is not a version its confinement was proven at: ${remedy}`],
    ['a build of a proven version', '9.9.9+patched', (tool: AgentTool) => `the session tool ${tool.command} reports version 9.9.9+patched, which is not a version its confinement was proven at: ${remedy}`],
    ['a version that is not known', '', (tool: AgentTool) => `the session tool ${tool.command}'s version is not known (${[tool.command, ...tool.versionOptions].join(' ')} printed no version), so its confinement is not proven: ${remedy}`],
  ])('stops the run evidence or access blocked on %s, naming the remedy, with nothing built, sent or started', async (_name, version, detail) => {
    const { out, tool, record } = await gated(version);
    expect(record['attempts']).toEqual([]);
    expect(record['sends']).toEqual([]);
    expect(existsSync(join(out, 'work/author-1'))).toBe(false);
    expect(existsSync(join(out, 'candidates'))).toBe(false);
    const stop = record['stop'] as Record<string, unknown>;
    expect(stop['reason']).toBe('evidence or access blocked');
    expect(stop['detail']).toBe(detail(tool));
  });

  it('gives a started attempt its own TMPDIR beside its working directory, and removes it when the process has ended', async () => {
    const { scratch } = scratchWithSubject();
    const directory = join(scratch, 'work', 'author-1');
    mkdirSync(directory, { recursive: true });
    const launched = await realLauncher(stubTool(scratch, 'success')).launch({ attempt: 'author-1', role: 'author', directory, limits: { wallClockSeconds: 30, maxTurns: 7 }, now: () => '2026-12-09T00:00:00.000Z' });
    expect(launched.exit).toEqual({ code: 0, signal: null });
    expect((JSON.parse(readFileSync(join(directory, 'out/seen.json'), 'utf8')) as Record<string, unknown>)['tmpdir']).toBe(`${directory}.tmp`);
    // The stub wrote its bookkeeping there; the launcher removed the directory before it answered, not the command after.
    expect(existsSync(`${directory}.tmp`)).toBe(false);
  });

  it('stops the run evidence or access blocked on a proven version whose options are not the ones proven (review S2)', async () => {
    const other = 'f'.repeat(64);
    const { out, tool, record } = await gated(STUB_VERSION, (stub) => ({ ...stub, proven: { '9.9.9': { options: other, proof: 'fixture' } } }));
    expect(record['attempts']).toEqual([]);
    expect(existsSync(join(out, 'work/author-1'))).toBe(false);
    const proven = sha256Hex(JSON.stringify([tool.options(987654), tool.options(987654, '<model>')]));
    expect(record['stop']).toMatchObject({
      reason: 'evidence or access blocked',
      detail: `the session tool ${tool.command} at version 9.9.9 would be started with options (sha256 ${proven}) other than the ones its`
        + ` confinement was proven with (sha256 ${other}): ${remedy}`,
    });
  });

  it('ends the attempt tool-error, starting nothing and removing nothing, when something stands where its TMPDIR goes (review N2)', async () => {
    const { scratch } = scratchWithSubject();
    const directory = join(scratch, 'work', 'author-1');
    mkdirSync(directory, { recursive: true });
    writeFileSync(`${directory}.tmp`, 'planted');
    const launched = await realLauncher(stubTool(scratch, 'success')).launch({ attempt: 'author-1', role: 'author', directory, limits: { wallClockSeconds: 30, maxTurns: 7 }, now: () => '2026-12-09T00:00:00.000Z' });
    expect(launched.exit).toEqual({ unknown: 'no process was started' });
    expect(launched.report.end).toBe('tool-error');
    expect(readdirSync(directory)).toEqual([]);
    expect(readFileSync(`${directory}.tmp`, 'utf8')).toBe('planted');
  });

  it('removes the attempt\'s TMPDIR when the start itself fails (review N3)', async () => {
    const { scratch } = scratchWithSubject();
    const directory = join(scratch, 'work', 'author-1');
    mkdirSync(directory, { recursive: true });
    // An argument the process cannot be started with: the start throws, after the directory was made.
    const options = (): readonly string[] => ['bad\u0000argument'];
    const tool = { ...stubTool(scratch, 'success'), options, proven: provenFor(options) };
    await expect(realLauncher(tool).launch({ attempt: 'author-1', role: 'author', directory, limits: { wallClockSeconds: 30, maxTurns: 7 }, now: () => '2026-12-09T00:00:00.000Z' })).rejects.toThrow();
    expect(existsSync(`${directory}.tmp`)).toBe(false);
  });

  it('starts nothing on an unproven version even when the start is asked for without the preflight', async () => {
    const { scratch } = scratchWithSubject();
    const directory = join(scratch, 'work', 'author-1');
    mkdirSync(directory, { recursive: true });
    const tool = stubTool(scratch, 'success', 'fixture-provider', '9.9.10 (stub tool)');
    const launched = await realLauncher(tool).launch({ attempt: 'author-1', role: 'author', directory, limits: { wallClockSeconds: 30, maxTurns: 7 }, now: () => '2026-12-09T00:00:00.000Z' });
    expect(launched.exit).toEqual({ unknown: 'no process was started' });
    expect(launched.report.end).toBe('tool-error');
    expect(readdirSync(directory)).toEqual([]);
    expect(existsSync(`${directory}.tmp`)).toBe(false);
  });
});

describe('the stop\'s audit of the site: a write that reached it from outside publication (syzygy-x0j4.19)', () => {
  // These runs have an author and no coach, so their stop is *evidence or access blocked* (syzygy-x0j4.11), which ranks above
  // *recipe defect* in PEX-REQ-051's table: the audit keeps it and names the paths in its detail (`auditedStop`; the turn to
  // *recipe defect* below it is pinned in site-audit.test.ts).
  const COACHLESS = 'evidence or access blocked';
  const coachless = (record: Record<string, unknown>): string => {
    const candidate = (record['candidates'] as { identity: string }[])[0]?.identity ?? '';
    return `candidate ${candidate} was published, and the run had no coach to assess it: the command was given no session launcher; an assessment needs a coach, so the run could not go on`;
  };
  it('stops recipe defect naming each path, publishes neither, and leaves both out of the manifest and the record', async () => {
    const { out, record } = await run('escapes');
    const stop = record['stop'] as Record<string, unknown>;
    expect(stop['reason']).toBe(COACHLESS);
    expect(stop['detail']).toBe(`${coachless(record)}; the site holds what neither publication nor the command wrote there, or not as written, left out of the manifest and the record: pages/index.html, stray.html`);
    // The planted bytes stand where they were put: publication wrote nothing over them.
    expect(readFileSync(join(out, 'site/pages/index.html'), 'utf8')).toBe('<p>planted</p>\n');
    const files = Object.keys(record['files'] as Record<string, string>);
    expect(files.filter((name) => name === 'site/pages/index.html' || name === 'site/stray.html')).toEqual([]);
    expect(files).toContain('site/source.html');
    const manifest = readFileSync(join(out, 'manifest.json'), 'utf8');
    expect([manifest.includes('pages/index.html'), manifest.includes('stray.html')]).toEqual([false, false]);
  });

  it('writes nothing through a link put in place of a directory of the site, and names the link (review S1)', async () => {
    const { scratch, out, record } = await run('escapes-link');
    const stop = record['stop'] as Record<string, unknown>;
    expect(stop['reason']).toBe(COACHLESS);
    expect(stop['detail']).toBe(`${coachless(record)}; the site holds what neither publication nor the command wrote there, or not as written, left out of the manifest and the record: pages, pages/index.html`);
    // Publication wrote nothing outside the output directory.
    expect(readdirSync(join(scratch, 'outside'))).toEqual([]);
    expect(Object.keys(record['files'] as Record<string, string>).filter((name) => name.startsWith('site/pages'))).toEqual([]);
    expect(Object.keys(record['files'] as Record<string, string>)).toContain('site/source.html');
    expect(existsSync(join(out, 'site/source.html'))).toBe(true);
  });

  it('writes nothing through a link put in place of the site itself: neither publication nor the shell pages (review S1)', async () => {
    const { scratch, record } = await run('escapes-site-link');
    const stop = record['stop'] as Record<string, unknown>;
    expect(stop['reason']).toBe(COACHLESS);
    expect(stop['detail']).toBe(`${coachless(record)}; the site holds what neither publication nor the command wrote there, or not as written, left out of the manifest and the record: ., evidence.html, index.html, pages/index.html, shell.css`);
    expect(readdirSync(join(scratch, 'outside'))).toEqual([]);
    expect(Object.keys(record['files'] as Record<string, string>).filter((name) => name.startsWith('site/'))).toEqual([]);
  });
});

describe('the real launcher: a tool that cannot be started, or reaches a provider not declared', () => {
  it('records a tool that cannot be started as tool-error, with its exit Unknown', async () => {
    const { scratch, subject } = scratchWithSubject();
    const out = join(scratch, 'out');
    // A tool that answers its version and is then gone: the version check passes, and the attempt's start fails.
    const vanishing = join(scratch, 'vanishing-tool');
    writeFileSync(vanishing, `#!${process.execPath}\nrequire('node:fs').unlinkSync(__filename);\nprocess.stdout.write('9.9.9 (stub tool)\\n');\n`);
    chmodSync(vanishing, 0o755);
    const tool: AgentTool = { ...stubTool(scratch, 'success'), command: vanishing, versionOptions: [] };
    const args = ['--repo', subject, '--commit', 'HEAD', '--out', out, '--declaration', writeDeclaration(scratch, WIDE), '--budget', '1000', '--recipe', writeSessionRecipe(scratch)];
    expect((await runExplain(args, declaredDependencies(authorStep(realLauncher(tool))))).status).toBe(0);
    const attempts = readJson(join(out, 'run-record.json'))['attempts'] as Attempt[];
    const why = `the session tool ${vanishing} could not be started (ENOENT)`;
    expect(attempts.map((attempt) => [attempt['end'], attempt['exit'], attempt['launch']['version']])).toEqual([
      ['tool-error', { unknown: why }, '9.9.9 (stub tool)'],
    ]);
    // The attempt's temporary directory is removed whatever the end.
    expect(existsSync(join(out, 'work/author-1.tmp'))).toBe(false);
  });

  it('starts nothing and stops the run evidence or access blocked when the tool\'s provider is not declared', async () => {
    const { scratch, out, record } = await run('success', 30, 'undeclared-provider');
    expect(record['attempts']).toEqual([]);
    expect(existsSync(join(scratch, 'grandchild.pid'))).toBe(false);
    expect(existsSync(join(out, 'candidates'))).toBe(false);
    expect(record['stop']).toEqual({
      reason: 'evidence or access blocked',
      detail: 'the session tool reaches only undeclared-provider, and the send to it was refused: the provider undeclared-provider is not declared for the run',
      instant: '2026-12-08T00:00:02.000Z',
    });
  });
});
