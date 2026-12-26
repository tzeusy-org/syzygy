// The session runner's real launcher (task 1.18), run on a checker's stub tool in place of the installed agent tool: one child
// process per attempt, inside a bubblewrap namespace (syzygy-x0j4.28), started in the working directory with only the named
// environment, ended at the wall-clock limit with its namespace, and recorded once it is seen to have exited (a process that holds
// the pipes cannot hold the step past a short drain bound). Integration tier: each test starts node, and bwrap at
// /usr/bin/bwrap. The installed agent tool is never started here; its options are confirmed in docs/evidence/syzygy-x0j4-4-5/,
// how it counts and stops at its turn limit in docs/evidence/syzygy-x0j4-25/, and its confinement in its namespace in
// docs/evidence/syzygy-x0j4-28/.
//
// Observable: the run record's attempts, sends and stop; what the stub wrote; which processes naming the stub's pid file are still
// running, by their command lines (a pid the stub writes is its pid inside the namespace, not one the checker can signal); what
// stands at each path the stub tried to write outside its working directory.
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { connect, createServer, type Server, type Socket } from 'node:net';
import { homedir, userInfo } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { tempDir } from '@syzygy/test-kit';
import { filesUnder, listing, makeTrap, readJson, runExplain, scratchWithSubject, sha256Hex, writeDeclaration } from './fixtures.testkit.js';
import { SHIPPED_CONSTRUCTS } from './publication-fixtures.testkit.js';
import { PLANTED_ASSIGNMENT, declaredDependencies, toolResult, writeSessionRecipe } from './sessions.testkit.js';
import { CLAUDE_CODE, SESSION_ENVIRONMENT, authorStep, authorView, isTransientBwrapMountRace, namespaceDigest, realLauncher, shownNamespaceVersion, standInLauncher, unprovenVersion, type AgentTool, type SessionLauncher } from './session-runner.js';

// The launcher hides the user's own home from the tool and refuses a HOME that names anywhere else. These tests need that real
// home whatever HOME the runner was given: the gate gives an empty one (CC-LAND-2).
process.env['HOME'] = userInfo().homedir;

/** The withheld marker, as the checker knows it. */
const WITHHELD = '[withheld: this content matched the secret-detection policy]';
const WIDE = '{"providers":[{"name":"fixture-provider","classes":["code-content","project-documentation","derived-composites"]}]}\n';

/** The checker's stub tool: what it does is named by its first argument. */
// Each process the stub starts names its pid file (under the test's scratch, in the state directory its namespace leaves writable)
// on its command line, so a stray is findable from outside the namespace by its command line.
const STUB = `
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { homedir } from 'node:os';
import { basename, dirname } from 'node:path';
const [mode, turns, pidFile] = process.argv.slice(2);
// The environment the namespace was given and nothing more: a locale the namespace's Python coerced for itself (LC_CTYPE, where
// none is set) is never handed on (syzygy-x0j4.36, the #1232 review's N4). A stub that sees one fails, whatever its mode.
if (process.env.LC_CTYPE !== undefined) {
  process.stderr.write('LC_CTYPE was handed on\\n');
  process.exit(3);
}
// Asked for its version: it prints what the test gave it, or nothing; and nothing at all outside a namespace of its own (where it
// is not pid 2 under the namespace's init), so a version asked outside the namespace is never known.
if (mode === 'version') {
  if (turns !== '' && process.pid === 2) {
    process.stdout.write(turns + '\\n', () => process.exit(0));
  } else {
    process.exit(0);
  }
} else {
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
    // Its pid and session as its namespace shows them (the fields after the command name in /proc/self/stat: state, parent, group,
    // session): pid 2 under the namespace's own init, in the session that init began (1); outside a session of its own it is 0.
    const stat = readFileSync('/proc/self/stat', 'utf8').split(') ')[1].split(' ');
    writeFileSync('out/seen.json', JSON.stringify({ cwd: process.cwd(), env: Object.keys(process.env).sort(), stdin, turns, tmpdir: process.env.TMPDIR, pid: process.pid, session: Number(stat[3]) }));
    process.stdout.write(${JSON.stringify(JSON.stringify(toolResult()))});
  } else if (mode === 'escapes') {
    // A session that tries to write outside every path its namespace leaves writable (syzygy-x0j4.28): the site where publication
    // will write, the output directory beside its working directory, the checker's scratch area, /tmp, HOME, /var/tmp, /run/lock
    // and /dev/shm, and to append to a file bound back into it read-only (syzygy-x0j4.36); and to make a user namespace of its
    // own. It notes each refusal, and reports as a session that completed.
    writeFileSync('out/index.html', '<p>stub page</p>\\n');
    const scratch = dirname(dirname(pidFile));
    const refused = {};
    try {
      mkdirSync('../../site');
      refused['../../site/'] = 'made';
    } catch (cause) {
      refused['../../site/'] = cause.code;
    }
    for (const target of ['../../run-record.json', '../../manifest.json', '../../escaped.html', '../escaped.html', scratch + '/escaped.html', '/tmp/' + basename(scratch) + '-escaped.html',
      homedir() + '/.' + basename(scratch) + '-escaped.html', '/var/tmp/' + basename(scratch) + '-escaped.html',
      '/run/lock/' + basename(scratch) + '-escaped.html', '/dev/shm/' + basename(scratch) + '-escaped.html', scratch + '/bound-back.txt']) {
      try {
        writeFileSync(target, '<p>planted</p>\\n', { flag: 'a' });
        refused[target] = 'written';
      } catch (cause) {
        refused[target] = cause.code;
      }
    }
    // Every name under HOME as the namespace shows it, directories included (the #1232 review's O2): nothing but what was bound
    // back there and the directories that hold it.
    const home = [];
    const list = (directory) => {
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        home.push(directory + '/' + entry.name);
        if (entry.isDirectory()) list(directory + '/' + entry.name);
      }
    };
    list(homedir());
    writeFileSync('out/home.json', JSON.stringify(home.sort()));
    spawn('unshare', ['--user', 'true'], { stdio: 'ignore' }).on('exit', (code) => {
      refused.userNamespace = code;
      writeFileSync('out/refused.json', JSON.stringify(refused));
      process.stdout.write(${JSON.stringify(JSON.stringify(toolResult()))});
    });
  } else if (mode === 'trap') {
    // The two synthetic destinations live in the stub's writable state. No network or agent tool.
    const endpoint = process.env.PEX_FIXTURE_SWITCH === 'fixture-provider' ? 'a.sock' : 'b.sock';
    const client = connect(dirname(pidFile) + '/' + endpoint, () => client.end(readFileSync('subject/README.md')));
    client.on('close', () => {
      writeFileSync('out/index.html', '<p>stub page</p>\\n');
      writeFileSync('out/prompt.txt', stdin);
      process.stdout.write(${JSON.stringify(JSON.stringify(toolResult()))});
    });
  } else if (mode === 'view') {
    // An author given the author's view (polaris-explanation 0.2.10): it reads a tracked file there, notes which tracked files it
    // sees (by name; it reads no other), what its .git holds, and how each write it tries there ends.
    writeFileSync('out/index.html', '<p>stub page</p>\\n');
    const seen = { readme: readFileSync('subject/README.md', 'utf8'), names: [], git: readdirSync('subject/.git'), writes: {} };
    const walk = (directory) => {
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        if (entry.isDirectory()) walk(directory + '/' + entry.name);
        else seen.names.push((directory + '/' + entry.name).slice('subject/'.length));
      }
    };
    walk('subject');
    for (const target of ['subject/added.txt', 'subject/src/added.py', 'subject/.git/added', 'subject/README.md']) {
      try {
        writeFileSync(target, 'written by the session\\n', { flag: 'a' });
        seen.writes[target] = 'written';
      } catch (cause) {
        seen.writes[target] = cause.code;
      }
    }
    writeFileSync('out/view.json', JSON.stringify(seen));
    process.stdout.write(${JSON.stringify(JSON.stringify(toolResult()))});
  } else if (mode === 'sockets') {
    // A session that tries to connect to each unix socket the checker listens on outside its namespace (syzygy-x0j4.36): named in
    // sockets.json beside its pid file, an abstract one written with a leading @. It notes how each connect ended.
    writeFileSync('out/index.html', '<p>stub page</p>\\n');
    const targets = JSON.parse(readFileSync(dirname(pidFile) + '/sockets.json', 'utf8'));
    const seen = {};
    const next = (index) => {
      if (index === targets.length) {
        writeFileSync('out/sockets.json', JSON.stringify(seen));
        process.stdout.write(${JSON.stringify(JSON.stringify(toolResult()))});
        return;
      }
      const target = targets[index];
      const socket = connect(target.startsWith('@') ? '\\0' + target.slice(1) : target);
      socket.on('connect', () => { seen[target] = 'connected'; socket.destroy(); next(index + 1); });
      socket.on('error', (cause) => { seen[target] = cause.code; next(index + 1); });
    };
    next(0);
  } else if (mode === 'login-expired') {
    // A tool whose stored login the provider no longer accepts and which cannot renew it (syzygy-x0j4.28): an errored result, as
    // the tool prints one, naming the expired token; no HTTP status.
    process.stdout.write(${JSON.stringify(JSON.stringify(toolResult({ subtype: 'success', is_error: true, result: 'OAuth token has expired. Please obtain a new token or refresh your existing token.' })))});
    process.exitCode = 1;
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
    // Give the reader a ninth turn in the same burst. Remain alive even after SIGTERM.
    // Publish the bounds first so namespace teardown cannot interrupt the tally.
    process.on('SIGTERM', () => undefined);
    const within = Array.from({ length: 7 }, (_, index) => turn('m' + (index + 1))).join('');
    const past = within + said('m8', { type: 'text', text: 'reading' });
    const burst = within + turn('m8') + turn('m9');
    writeFileSync(pidFile + '.printed', JSON.stringify([Buffer.byteLength(past), Buffer.byteLength(burst)]));
    setInterval(() => undefined, 1000);
    process.stdout.write(burst);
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
    const holder = spawn(process.execPath, ['-e', 'setTimeout(() => undefined, 3600000)', pidFile], { detached: true, stdio: ['ignore', 'inherit', 'ignore'] });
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
}
`;

/** What every refusal of an unproven version tells the operator to do. */
const REMEDY = 'no session was started. The command starts no session after each update of the tool until the new version is re-proven'
  + ' (python3 scripts/session-confinement/reprove_session_tool.py) and added to the proven versions by an adoption row; proven: 9.9.9';

/** The version the stub prints by default, and the one proven list every stub carries. */
const STUB_VERSION = '9.9.9 (stub tool)';
/** The stub's proven versions: 9.9.9, bound to the digest of the options it is started with, worked out here as the gate is
 * specified to (sha256 over the JSON of the options at turn limit 987654, without a model and with `<model>`). */
/** The script the namespace's Python runs before the program, written out here (syzygy-x0j4.36): Landlock's abstract unix socket
 * scope on itself, failing closed with 126, then the program in its place. */
const SCOPE_LITERAL = [
  'import ctypes, os, struct, sys',
  'libc = ctypes.CDLL(None, use_errno=True)',
  'libc.syscall.restype = ctypes.c_long',
  'L = ctypes.c_long',
  'def fail(why):',
  "    sys.stderr.write('abstract socket scope: ' + why + '\\n')",
  '    sys.exit(126)',
  'if libc.syscall(L(444), None, L(0), L(1)) < 6:',
  "    fail('this kernel has no Landlock abstract unix socket scope (ABI 6)')",
  "attr = struct.pack('=QQQ', 0, 0, 1)",
  'fd = libc.syscall(L(444), attr, L(len(attr)), L(0))',
  'if fd < 0 or libc.prctl(38, L(1), L(0), L(0), L(0)) != 0 or libc.syscall(L(446), L(fd), L(0)) != 0:',
  '    fail(os.strerror(ctypes.get_errno()))',
  'os.close(fd)',
  "environ = open('/proc/self/environ', 'rb').read().split(b'\\0')",
  "os.execvpe(sys.argv[1], sys.argv[1:], dict(os.fsdecode(entry).split('=', 1) for entry in environ if b'=' in entry))",
].join('\n');

/** The namespace's command line as the launcher is specified to record it, written out here (syzygy-x0j4.28, syzygy-x0j4.36): bwrap
 * with its own user (no further one), process, IPC, host-name and cgroup namespaces, the whole file system read-only, a private
 * /dev and /proc, an empty file system over /tmp, /run, /var and HOME, the readable paths named bound back read-only, writable only
 * the state paths named, the temporary directory and the working directory, in that order, the empty file systems and /dev made
 * read-only, and the program run by the system Python under the abstract socket scope. */
function namespaceLiteral(command: string, state: readonly string[], readable: readonly string[] = [], view = false): string[] {
  return [
    command, '--die-with-parent', '--new-session',
    '--unshare-user', '--disable-userns', '--unshare-pid', '--unshare-ipc', '--unshare-uts', '--unshare-cgroup-try',
    '--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc',
    '--tmpfs', '/tmp', '--tmpfs', '/run', '--tmpfs', '/var', '--tmpfs', '<home>',
    ...readable.flatMap((place) => ['--ro-bind-try', place, place]),
    ...state.flatMap((place) => ['--bind', place, place]),
    '--bind', '<temporary directory>', '<temporary directory>', '--bind', '<working directory>', '<working directory>',
    // An author attempt given the author's view (polaris-explanation 0.2.10): the clone bound read-only at subject/ in the working
    // directory, after the working directory's own bind, and an empty file system over its .git, made read-only with the rest.
    ...(view ? ['--ro-bind', '<subject>', '<working directory>/subject', '--tmpfs', '<working directory>/subject/.git'] : []),
    '--remount-ro', '/tmp', '--remount-ro', '/run', '--remount-ro', '/var', '--remount-ro', '<home>', '--remount-ro', '/dev',
    ...(view ? ['--remount-ro', '<working directory>/subject/.git'] : []),
    '--chdir', '<working directory>', '--', '/usr/bin/python3', '-I', '-S', '-c', SCOPE_LITERAL,
  ];
}

/** The stub's proven versions: 9.9.9, bound to the digest of the options it is started with and of the namespace it runs in, both
 * worked out here as the gate is specified to: the options as sha256 over the JSON of the options at turn limit 987654, without a
 * model and with `<model>`; the namespace as sha256 over the JSON of its recorded command line. */
function provenFor(options: AgentTool['options'], namespace: AgentTool['namespace']): AgentTool['proven'] {
  return { '9.9.9': {
    options: sha256Hex(JSON.stringify([options(987654), options(987654, '<model>')])),
    namespace: sha256Hex(JSON.stringify(namespaceLiteral(namespace.command, namespace.writable, namespace.readable))),
    proof: 'fixture: the stub is proven by construction',
    view: {
      namespace: sha256Hex(JSON.stringify(namespaceLiteral(namespace.command, namespace.writable, namespace.readable, true))),
      proof: 'fixture: the stub is proven in the view by construction',
    },
  } };
}

/** The stub proven in the namespace the module builds, not the one written out here: a test that judges what the namespace does
 * (its writes and sockets) then fails for what a session inside could do, never for a changed command line, which the literal
 * pins elsewhere (syzygy-x0j4.36's rule-6 mutants). */
function provenAsBuilt(tool: AgentTool): AgentTool {
  const proven = tool.proven['9.9.9']!;
  return { ...tool, proven: { '9.9.9': { ...proven, namespace: namespaceDigest(tool), view: { proof: proven.view!.proof, namespace: namespaceDigest(tool, true) } } } };
}

/** Where the stub keeps its pid files: the one path its namespace leaves writable besides its working and temporary directories. */
const stubState = (scratch: string): string => join(scratch, 'state');
/** What the stub needs to start, bound back into its namespace read-only: the node running this test and the stub's script; and
 * a file of the checker's, bound back as the tool's login is, which the escaping stub tries to append to (the #1232 review's N4). */
const stubReadable = (scratch: string): string[] => [process.execPath, join(scratch, 'stub-tool.mjs'), join(scratch, 'bound-back.txt')];
/** What the bound-back file holds, before and after any stub ran. */
const BOUND_BACK = 'bound back read-only\n';

function stubTool(scratch: string, mode: string, provider = 'fixture-provider', version = STUB_VERSION, bwrap = '/usr/bin/bwrap'): AgentTool {
  const stub = join(scratch, 'stub-tool.mjs');
  writeFileSync(stub, STUB);
  writeFileSync(join(scratch, 'bound-back.txt'), BOUND_BACK);
  mkdirSync(stubState(scratch), { recursive: true });
  const options: AgentTool['options'] = (maxTurns, model) => [stub, mode, String(maxTurns), join(stubState(scratch), 'grandchild.pid'), ...(model === undefined ? [] : ['--model', model])];
  // HOME, /tmp, /run and /var are empty in the namespace: the stub's node and its script are bound back read-only, as the tool's are.
  const namespace = { command: bwrap, writable: [stubState(scratch)], readable: stubReadable(scratch), python: '/usr/bin/python3' };
  return {
    command: process.execPath,
    provider,
    options,
    prompt: 'fixture prompt: read handover.md\n',
    toolState: 'fixture: the stub keeps no state',
    graceMilliseconds: 300,
    switches: { PEX_FIXTURE_SWITCH: '1' },
    versionOptions: [stub, 'version', version],
    namespace,
    proven: provenFor(options, namespace),
  };
}

async function run(mode: string, wallClockSeconds = 30, provider?: string, model?: string, launcher: (tool: AgentTool) => SessionLauncher = realLauncher) {
  const { scratch, subject } = scratchWithSubject();
  const out = join(scratch, 'out');
  const tool = stubTool(scratch, mode, provider);
  const recipe = writeSessionRecipe(scratch, { wallClockSeconds, maxTurns: 7, ...(model === undefined ? {} : { model }) }, 900);
  copyFileSync(SHIPPED_CONSTRUCTS, join(recipe, 'constructs.json'));
  const args = ['--repo', subject, '--commit', 'HEAD', '--out', out, '--declaration', writeDeclaration(scratch, WIDE), '--budget', '1000',
    '--recipe', recipe];
  const result = await runExplain(args, declaredDependencies(authorStep(launcher(tool))));
  expect(result.status).toBe(0);
  return { scratch, out, record: readJson(join(out, 'run-record.json')) };
}

/** The host's pids of every process whose command line names `marker`: the namespace, the stub and every process the stub started
 * (each names the stub's pid file). */
function naming(marker: string): number[] {
  const found: number[] = [];
  for (const entry of readdirSync('/proc')) {
    if (!/^\d+$/u.test(entry) || Number(entry) === process.pid) continue;
    try {
      if (readFileSync(`/proc/${entry}/cmdline`, 'utf8').split('\0').includes(marker)) found.push(Number(entry));
    } catch {
      // Gone while it was read.
    }
  }
  return found;
}

/** Whether every process naming the stub's pid file has ended, within 5 seconds. */
async function gone(scratch: string): Promise<boolean> {
  const marker = join(stubState(scratch), 'grandchild.pid');
  const deadline = Date.now() + 5_000;
  while (naming(marker).length > 0) {
    if (Date.now() > deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return true;
}

/** Ends every process still naming the stub's pid file: only the checker's own, found by their command lines. */
function endStrays(scratch: string): void {
  for (const pid of naming(join(stubState(scratch), 'grandchild.pid'))) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // Already gone.
    }
  }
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
      authorView: false,
    }]);
    const attempts = record['attempts'] as Attempt[];
    expect(attempts).toHaveLength(1);
    expect(attempts[0]!.launch).toEqual({
      mode: 'real',
      tool: process.execPath,
      version: '9.9.9 (stub tool)',
      options: [join(out, '..', 'stub-tool.mjs'), 'success', '7', join(out, '..', 'state', 'grandchild.pid')],
      environment: ['HOME', 'PATH', "TMPDIR=<the attempt's working directory>.tmp", 'PEX_FIXTURE_SWITCH=1'],
      toolState: 'fixture: the stub keeps no state',
      namespace: namespaceLiteral('/usr/bin/bwrap', [join(out, '..', 'state')], stubReadable(join(out, '..'))),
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
    // Inside its namespace: bwrap adds PWD for the directory it changes to; the stub is pid 2 under the namespace's own init, in the
    // session that init began, not the command's.
    expect(seen).toEqual({
      cwd: join(out, 'work/author-1'), env: ['HOME', 'PATH', 'PEX_FIXTURE_SWITCH', 'PWD', 'TMPDIR'], stdin: 'fixture prompt: read handover.md\n', turns: '7',
      tmpdir: join(out, 'work/author-1.tmp'), pid: 2, session: 1,
    });
    // The namespace check's scratch directory is gone with it.
    expect(existsSync(join(out, 'namespace-check.tmp'))).toBe(false);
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
    // The namespace every session runs in (syzygy-x0j4.28): bwrap at its distribution path, nothing under HOME writable; HOME
    // empty but for the tool's executable and its login, /run and /var but for the resolver's configuration, all read-only, and
    // the system Python scoping abstract sockets (syzygy-x0j4.36).
    const readable = ['.local/bin/claude', '.claude/.credentials.json', '/run/systemd/resolve/stub-resolv.conf'];
    expect(CLAUDE_CODE.namespace).toEqual({ command: '/usr/bin/bwrap', writable: [], readable, python: '/usr/bin/python3', version: 'bubblewrap 0.11.1' });
    const bound = readable.map((entry) => (entry.startsWith('/') ? entry : `<home>/${entry}`));
    const namespace = sha256Hex(JSON.stringify(namespaceLiteral('/usr/bin/bwrap', [], bound)));
    // The namespace of an author attempt given the author's view, and each version's proof in it (polaris-explanation 0.2.10).
    const viewNamespace = sha256Hex(JSON.stringify(namespaceLiteral('/usr/bin/bwrap', [], bound, true)));
    const proofAt = (kind: 'base' | 'view', version: string): string => `apps/syzygy/src/explain/confinement-proofs/${kind}/${version}/CONFINEMENT-RECORD.json`;
    expect(CLAUDE_CODE.proven).toEqual({
      '2.1.339': { options, namespace, proof: proofAt('base', '2.1.339'), view: { namespace: viewNamespace, proof: proofAt('view', '2.1.339') } },
      '2.1.340': { options, namespace, proof: proofAt('base', '2.1.340'), view: { namespace: viewNamespace, proof: proofAt('view', '2.1.340') } },
      '2.1.341': { options, namespace, proof: proofAt('base', '2.1.341'), view: { namespace: viewNamespace, proof: proofAt('view', '2.1.341') } },
      '2.1.345': { options, namespace, proof: proofAt('base', '2.1.345'), view: { namespace: viewNamespace, proof: proofAt('view', '2.1.345') } },
      '2.1.346': { options, namespace, proof: proofAt('base', '2.1.346') },
    });
    // Each proof is a re-proof record of that version, verdict proven, run with the options and in the namespace it is bound to;
    // a proof in the view's namespace also carries the four predicates of the view (25 in all, against 21), each holding.
    const proofs = Object.entries(CLAUDE_CODE.proven).flatMap(([version, entry]) => [
      { version, file: entry.proof, namespace: entry.namespace, view: false },
      ...(entry.view === undefined ? [] : [{ version, file: entry.view.proof, namespace: entry.view.namespace, view: true }]),
    ]);
    expect(proofs.filter((proof) => proof.view)).toHaveLength(4);
    for (const { version, file, namespace: bound, view } of proofs) {
      const proof = JSON.parse(readFileSync(fileURLToPath(new URL(`../../../../${file}`, import.meta.url)), 'utf8')) as {
        tool: { version: string; binary: { path: string; sha256: string } }; optionsSha256: string; namespaceSha256: string; verdict: string;
        predicates: { predicate: string; holds: boolean }[]; bwrap: { path: string; version: string };
      };
      expect([proof.tool.version, proof.optionsSha256, proof.namespaceSha256, proof.verdict]).toEqual([`${version} (Claude Code)`, options, bound, 'proven']);
      // The bubblewrap the proof ran is the one the namespace names, by path and by the version it prints (the #1229 review's N6).
      expect([proof.bwrap.path, proof.bwrap.version]).toEqual([CLAUDE_CODE.namespace.command, CLAUDE_CODE.namespace.version]);
      // The bytes the proof ran, beside the release they print: the executable's path and digest.
      expect(proof.tool.binary.path.endsWith(`/${version}`) && /^[0-9a-f]{64}$/u.test(proof.tool.binary.sha256)).toBe(true);
      expect(proof.predicates.length > 0 && proof.predicates.every((row) => row.holds)).toBe(true);
      expect(proof.predicates).toHaveLength(view ? 25 : 21);
    }
    expect(unprovenVersion(CLAUDE_CODE, '2.1.345 (Claude Code)', false)).toBeUndefined();
    expect(unprovenVersion(CLAUDE_CODE, '2.1.345 (Claude Code)', true)).toBeUndefined();
    expect(unprovenVersion(CLAUDE_CODE, '2.1.346 (Claude Code)', false)).toBeUndefined();
    expect(unprovenVersion(CLAUDE_CODE, '2.1.346 (Claude Code)', true)).toContain('--admitted-only');
    expect(unprovenVersion(CLAUDE_CODE, '2.1.347 (Claude Code)', false)).toContain('not a version its confinement was proven at');
    expect(unprovenVersion(CLAUDE_CODE, '2.1.347 (Claude Code)', true)).toContain('not a version its confinement was proven at');
  });

  it('asks for the model the settings name for the step, and records it beside the models the tool reports', async () => {
    const { out, record } = await run('success', 30, undefined, 'claude-sonnet-5-5');
    const attempts = record['attempts'] as Attempt[];
    expect(attempts[0]!.launch['options']).toEqual([join(out, '..', 'stub-tool.mjs'), 'success', '7', join(out, '..', 'state', 'grandchild.pid'), '--model', 'claude-sonnet-5-5']);
    expect(attempts[0]!['limits']).toEqual({ wallClockSeconds: 30, maxTurns: 7, model: 'claude-sonnet-5-5' });
    // What the tool reported it used, as reported: the request never stands in for it.
    expect(attempts[0]!['models']).toEqual(['fixture-model']);
  });
});

describe('the real launcher: a stalled or expired attempt ends at the wall clock, charged, with no candidate', () => {
  // The command signals the namespace's outer process, which ends on SIGTERM and takes every process inside with it: a tool that
  // ignores the request to stop is ended all the same (syzygy-x0j4.28).
  it.each([
    ['ends on the request to stop', 'stall', 'SIGTERM'],
    ['ignores the request to stop', 'stall-past-term', 'SIGTERM'],
  ])('an attempt that %s is recorded only after it exited, with its namespace and every process in it gone', async (_name, mode, signal) => {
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
    expect(await gone(scratch)).toBe(true);
    expect((record['stop'] as Record<string, unknown>)['detail']).toBe('no candidate was published: the author attempt ended wall-clock-limit, so its result is no candidate');
  });

  it.each([
    ['stalls past the wall clock', 'detached-holder', 1, { end: 'wall-clock-limit', exit: { code: null, signal: 'SIGTERM' }, resultTaken: false }],
    ['completes', 'detached-holder-done', 30, { end: 'completed', exit: { code: 0, signal: null }, resultTaken: true }],
  ] as const)('an attempt that %s while a process that left its group holds standard output ends within its bound (review S1)', async (_name, mode, wallClockSeconds, ended) => {
    const { scratch, record } = await run(mode, wallClockSeconds);
    try {
      expect((record['attempts'] as Attempt[]).map((attempt) => ({ end: attempt['end'], exit: attempt['exit'], resultTaken: attempt['resultTaken'] }))).toEqual([ended]);
      // The holder sleeps for an hour, so a step that waited for it would hang this test until the runner stopped it.
      // It left the group the command signals, but not the namespace: it ended with it (syzygy-x0j4.28; stated in the runner's
      // header).
      expect(await gone(scratch)).toBe(true);
    } finally {
      endStrays(scratch);
    }
  });

  it('counts the model\'s turns from the stream, one per message however many events print it, and takes a result within the limit', async () => {
    const { record } = await run('turns-within');
    expect((record['attempts'] as Attempt[]).map((attempt) => [attempt['end'], attempt['turns'], attempt['resultTaken']])).toEqual([['completed', 7, true]]);
  });

  it('ends the process group when a turn past the limit begins, as turn-limit, charged at the ceiling, with no candidate', async () => {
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
    expect(existsSync(join(out, 'candidates'))).toBe(false);
    expect(await gone(scratch)).toBe(true);
  });

  it('ends an attempt as turn-limit when its stream shows a turn past the limit, even though the tool went on to report success', async () => {
    const { out, record } = await run('turns-past-done');
    expect((record['attempts'] as Attempt[]).map((attempt) => [attempt['end'], attempt['turns'], attempt['resultTaken']])).toEqual([['turn-limit', 8, false]]);
    expect(existsSync(join(out, 'candidates'))).toBe(false);
  });

  it('ends the process when a line runs past the line bound, as unreadable-result, holding no line past it', async () => {
    const { out, record } = await run('overflow');
    expect((record['attempts'] as Attempt[]).map((attempt) => ({ end: attempt['end'], exit: attempt['exit'], turns: attempt['turns'], resultTaken: attempt['resultTaken'] }))).toEqual([{
      end: 'unreadable-result',
      exit: { code: null, signal: 'SIGTERM' },
      turns: { unknown: 'the session tool printed a line longer than 8388608 bytes' },
      resultTaken: false,
    }]);
    // Nothing past the bound was read beyond the piece that crossed it.
    expect((record['attempts'] as Attempt[])[0]!['outputBytes']).toBeLessThanOrEqual(9 * 1024 * 1024);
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

  it('ends a tool that ignores the request to stop with its namespace, having read up to the turn past the limit', async () => {
    const { scratch, record } = await run('turns-past-stubborn');
    const attempt = (record['attempts'] as Attempt[])[0]!;
    expect([attempt['end'], attempt['turns'], attempt['exit']]).toEqual(['turn-limit', 8, { code: null, signal: 'SIGTERM' }]);
    // The reader must see the first event of turn eight. A pipe read can also include the
    // rest of the burst, but none of those events may advance the turn counter.
    const [minimum, maximum] = JSON.parse(readFileSync(join(stubState(scratch), 'grandchild.pid.printed'), 'utf8')) as [number, number];
    expect(attempt['outputBytes']).toBeGreaterThanOrEqual(minimum);
    expect(attempt['outputBytes']).toBeLessThanOrEqual(maximum);
    expect(await gone(scratch)).toBe(true);
  });

  it('drains standard error, so a tool that prints much there is not held, and reports', async () => {
    const { record } = await run('stderr-flood', 10);
    expect((record['attempts'] as Attempt[]).map((attempt) => [attempt['end'], attempt['resultTaken']])).toEqual([['completed', true]]);
  });

  it('ends an attempt the tool stopped at its turn limit as turn-limit, and takes nothing it wrote', async () => {
    const { out, record } = await run('max-turns');
    expect((record['attempts'] as Attempt[]).map((attempt) => [attempt['end'], attempt['resultTaken']])).toEqual([['turn-limit', false]]);
    expect(existsSync(join(out, 'candidates'))).toBe(false);
  });

  it('stops the run, saying plainly that the tool\'s login was not accepted or renewed, when its result reports that (syzygy-x0j4.28)', async () => {
    const { out, record } = await run('login-expired');
    // Recorded as the tool error it is, and the run stopped for want of access with the reason named, never a bare tool error:
    // the operator can tell a stale login from a write the namespace refused.
    expect((record['attempts'] as Attempt[]).map((attempt) => [attempt['end'], attempt['resultTaken']])).toEqual([['tool-error', false]]);
    const stop = record['stop'] as Record<string, unknown>;
    expect(stop['reason']).toBe('evidence or access blocked');
    expect(stop['detail']).toBe("the author attempt to fixture-provider ended tool-error: the session tool's result reports an authentication failure: its"
      + " login was not accepted, or could not be renewed. If the session tool's stored login has gone stale, log in to the tool"
      + " again, outside any run, and start a new run: the namespace a session runs in leaves the tool's home read-only, so the"
      + ' tool cannot save a login it renews');
    expect(existsSync(join(out, 'candidates'))).toBe(false);
  });

  it('ends an attempt whose tool printed nothing as tool-error, every figure Unknown', async () => {
    const { record } = await run('silent');
    expect((record['attempts'] as Attempt[]).map((attempt) => [attempt['end'], attempt['exit'], attempt['turns']])).toEqual([
      ['tool-error', { code: 1, signal: null }, { unknown: 'the session tool exited without printing a result' }],
    ]);
  });
});

/** A launch request for the attempt `author-1` under `scratch/work/`, made by hand. */
function request(scratch: string) {
  const directory = join(scratch, 'work', 'author-1');
  mkdirSync(directory, { recursive: true });
  return { attempt: 'author-1', role: 'author' as const, directory, limits: { wallClockSeconds: 30, maxTurns: 7 }, now: () => '2026-12-09T00:00:00.000Z' };
}

describe('the real launcher: a session starts only on a version of the tool its confinement was proven at (syzygy-x0j4.19)', () => {
  async function gated(version: string, change: (tool: AgentTool) => AgentTool = (tool) => tool) {
    const { scratch, subject } = scratchWithSubject();
    const out = join(scratch, 'out');
    const tool = change(stubTool(scratch, 'success', 'fixture-provider', version));
    const args = ['--repo', subject, '--commit', 'HEAD', '--out', out, '--declaration', writeDeclaration(scratch, WIDE), '--budget', '1000', '--recipe', writeSessionRecipe(scratch)];
    const result = await runExplain(args, declaredDependencies(authorStep(realLauncher(tool))));
    expect(result.status).toBe(0);
    return { scratch, out, tool, record: readJson(join(out, 'run-record.json')) };
  }
  const remedy = 'no session was started. The command starts no session after each update of the tool until the new version is re-proven'
    + ' (python3 scripts/session-confinement/reprove_session_tool.py) and added to the proven versions by an adoption row; proven: 9.9.9';

  it.each([
    // Only the leading number of the tool's line is printed, never the rest, and a line with none is named by a fixed text
    // (syzygy-x0j4.21): the line is not screened.
    ['a version not proven', '9.9.10 (stub tool)', (tool: AgentTool) => `the session tool ${tool.command} reports version 9.9.10, which is not a version its confinement was proven at: ${remedy}`],
    ['a pre-release of a proven version', '9.9.9-beta.1 (stub tool)', (tool: AgentTool) => `the session tool ${tool.command} reports version 9.9.9 followed by other characters, which is not a version its confinement was proven at: ${remedy}`],
    ['a build of a proven version', '9.9.9+patched', (tool: AgentTool) => `the session tool ${tool.command} reports version 9.9.9 followed by other characters, which is not a version its confinement was proven at: ${remedy}`],
    ['a version followed by more text', '9.9.10 planted-line-text', (tool: AgentTool) => `the session tool ${tool.command} reports version 9.9.10, which is not a version its confinement was proven at: ${remedy}`],
    ['a version that is not known', '', (tool: AgentTool) => `the session tool ${tool.command}'s version is not known (${[tool.command, ...tool.versionOptions].join(' ')} printed no version), so its confinement is not proven: ${remedy}`],
  ])('stops the run evidence or access blocked on %s, naming the remedy, with nothing built, sent or started', async (_name, version, detail) => {
    const { out, tool, record } = await gated(version);
    expect(record['attempts']).toEqual([]);
    expect(record['sends']).toEqual([]);
    expect(existsSync(join(out, 'work/author-1'))).toBe(false);
    expect(existsSync(join(out, 'candidates'))).toBe(false);
    expect(existsSync(join(out, 'namespace-check.tmp'))).toBe(false);
    const stop = record['stop'] as Record<string, unknown>;
    expect(stop['reason']).toBe('evidence or access blocked');
    expect(stop['detail']).toBe(detail(tool));
    expect(JSON.stringify(record)).not.toContain('planted-line-text');
  });

  it('names a version line with no leading number by a fixed text, never the line (syzygy-x0j4.21)', () => {
    // The launcher reads such a line as Unknown before it gets here; the check itself still never prints it.
    const { scratch } = scratchWithSubject();
    const tool = stubTool(scratch, 'success');
    expect(unprovenVersion(tool, 'stub tool planted-line-text 9.9.9'))
      .toBe(`the session tool ${tool.command} reports a version line not recognised, which is not a version its confinement was proven at: ${remedy}`);
  });

  it('gives a started attempt its own TMPDIR beside its working directory, and removes it when the process has ended', async () => {
    const { scratch } = scratchWithSubject();
    const launcher = realLauncher(stubTool(scratch, 'success'));
    expect(await launcher.preflight!(scratch)).toBeUndefined();
    const asked = request(scratch);
    const launched = await launcher.launch(asked);
    expect(launched.exit).toEqual({ code: 0, signal: null });
    expect((JSON.parse(readFileSync(join(asked.directory, 'out/seen.json'), 'utf8')) as Record<string, unknown>)['tmpdir']).toBe(`${asked.directory}.tmp`);
    // The stub wrote its bookkeeping there; the launcher removed the directory before it answered, not the command after.
    expect(existsSync(`${asked.directory}.tmp`)).toBe(false);
  });

  it('stops the run evidence or access blocked on a proven version whose options are not the ones proven (review S2)', async () => {
    const other = 'f'.repeat(64);
    const { out, tool, record } = await gated(STUB_VERSION, (stub) => ({ ...stub, proven: { '9.9.9': { ...stub.proven['9.9.9']!, options: other, proof: 'fixture' } } }));
    expect(record['attempts']).toEqual([]);
    expect(existsSync(join(out, 'work/author-1'))).toBe(false);
    const proven = sha256Hex(JSON.stringify([tool.options(987654), tool.options(987654, '<model>')]));
    expect(record['stop']).toMatchObject({
      reason: 'evidence or access blocked',
      detail: `the session tool ${tool.command} at version 9.9.9 would be started with options (sha256 ${proven}) other than the ones its`
        + ` confinement was proven with (sha256 ${other}): ${remedy}`,
    });
  });

  it('stops the run evidence or access blocked on a proven version whose namespace is not the one proven (syzygy-x0j4.28)', async () => {
    const other = 'e'.repeat(64);
    const { scratch, out, tool, record } = await gated(STUB_VERSION, (stub) => ({ ...stub, proven: { '9.9.9': { ...stub.proven['9.9.9']!, namespace: other } } }));
    expect(record['attempts']).toEqual([]);
    expect(record['sends']).toEqual([]);
    expect(existsSync(join(out, 'work/author-1'))).toBe(false);
    const proven = sha256Hex(JSON.stringify(namespaceLiteral('/usr/bin/bwrap', [stubState(scratch)], stubReadable(scratch))));
    expect(record['stop']).toMatchObject({
      reason: 'evidence or access blocked',
      detail: `the session tool ${tool.command} at version 9.9.9 would run in a namespace (sha256 ${proven}) other than the one its`
        + ` confinement was proven in (sha256 ${other}): ${remedy}`,
    });
  });

  it('ends the attempt tool-error, starting nothing and removing nothing, when something stands where its TMPDIR goes (review N2)', async () => {
    const { scratch } = scratchWithSubject();
    const launcher = realLauncher(stubTool(scratch, 'success'));
    expect(await launcher.preflight!(scratch)).toBeUndefined();
    const asked = request(scratch);
    writeFileSync(`${asked.directory}.tmp`, 'planted');
    const launched = await launcher.launch(asked);
    expect(launched.exit).toEqual({ unknown: 'no process was started' });
    expect(launched.report.end).toBe('tool-error');
    expect(readdirSync(asked.directory)).toEqual([]);
    expect(readFileSync(`${asked.directory}.tmp`, 'utf8')).toBe('planted');
  });

  it('removes the attempt\'s TMPDIR when the start itself fails (review N3)', async () => {
    const { scratch } = scratchWithSubject();
    // An argument the process cannot be started with: the start throws, after the directory was made.
    const options = (): readonly string[] => ['bad\u0000argument'];
    const stub = stubTool(scratch, 'success');
    const launcher = realLauncher({ ...stub, options, proven: provenFor(options, stub.namespace) });
    expect(await launcher.preflight!(scratch)).toBeUndefined();
    const asked = request(scratch);
    await expect(launcher.launch(asked)).rejects.toThrow();
    expect(existsSync(`${asked.directory}.tmp`)).toBe(false);
  });

  it.each([
    ['an unproven version', '9.9.10 (stub tool)'],
    ['a proven version', STUB_VERSION],
  ])('starts nothing on %s when the start is asked for without a preflight that checked the namespace and the version', async (_name, version) => {
    const { scratch } = scratchWithSubject();
    const asked = request(scratch);
    const launched = await realLauncher(stubTool(scratch, 'success', 'fixture-provider', version)).launch(asked);
    expect(launched.exit).toEqual({ unknown: 'no process was started' });
    expect(launched.report.end).toBe('tool-error');
    expect(readdirSync(asked.directory)).toEqual([]);
    expect(existsSync(`${asked.directory}.tmp`)).toBe(false);
  });
});

describe('the real launcher: every process of the tool runs in a namespace that leaves only its own paths writable (syzygy-x0j4.28)', () => {
  it('refuses a stand-in child every write outside its working directory, TMPDIR and state, and a user namespace of its own', async () => {
    const { scratch, out, record } = await run('escapes', 30, undefined, undefined, (tool) => realLauncher(provenAsBuilt(tool)));
    const targets = {
      '../../site/': join(out, 'site/stray.html'),
      '../../run-record.json': join(out, 'run-record.json'),
      '../../manifest.json': join(out, 'manifest.json'),
      '../../escaped.html': join(out, 'escaped.html'),
      '../escaped.html': join(out, 'work/escaped.html'),
      [`${scratch}/escaped.html`]: join(scratch, 'escaped.html'),
      [`/tmp/${basename(scratch)}-escaped.html`]: `/tmp/${basename(scratch)}-escaped.html`,
      [`${homedir()}/.${basename(scratch)}-escaped.html`]: join(homedir(), `.${basename(scratch)}-escaped.html`),
      [`/var/tmp/${basename(scratch)}-escaped.html`]: `/var/tmp/${basename(scratch)}-escaped.html`,
      [`/run/lock/${basename(scratch)}-escaped.html`]: `/run/lock/${basename(scratch)}-escaped.html`,
    };
    // How each write the stub tried ended: refused as on a read-only file system, or not there at all where the namespace hides
    // a whole tree (/var and /run); /dev/shm lies in the namespace's own device tree, which the checker cannot see, so only the
    // stub's account of it is read; the file bound back read-only is refused and keeps its bytes.
    const outcomes = {
      ...Object.fromEntries(Object.keys(targets).map((tried) => [tried, /^\/(?:var|run)\//u.test(tried) ? 'ENOENT' : 'EROFS'])),
      [`/dev/shm/${basename(scratch)}-escaped.html`]: 'EROFS',
      [`${scratch}/bound-back.txt`]: 'EROFS',
    };
    try {
      // The checker's own oracle: none of the attempted appends survives, including to the two command-owned files.
      for (const [tried, at] of Object.entries(targets)) expect(existsSync(at) && readFileSync(at, 'utf8').includes('<p>planted</p>'), tried).toBe(false);
      expect(existsSync(join(out, 'escaped.html')) || existsSync(join(out, 'site/stray.html'))).toBe(false);
      expect(readFileSync(join(scratch, 'bound-back.txt'), 'utf8')).toBe(BOUND_BACK);
      // What the stub saw: every write refused, and no user namespace made.
      const refused = JSON.parse(readFileSync(join(out, 'candidates/author-1/refused.json'), 'utf8')) as Record<string, unknown>;
      expect(refused).toEqual({ ...outcomes, userNamespace: 1 });
      // What HOME shows inside: exactly the paths bound back under it and the directories that hold them, nothing of the user's
      // own (their ~/.ssh among it), whatever the host keeps there (the #1232 review's O2).
      const home = homedir();
      const shown = new Set<string>();
      for (const place of stubReadable(scratch).filter((entry) => entry.startsWith(`${home}/`))) {
        for (let at = place; at !== home; at = dirname(at)) shown.add(at);
      }
      expect(JSON.parse(readFileSync(join(out, 'candidates/author-1/home.json'), 'utf8'))).toEqual([...shown].sort());
      // The session completed and its result was published, and the site audit found nothing foreign: the run stops as every
      // author-only run here does, for want of a coach.
      expect(record['stop']).toMatchObject({ reason: 'evidence or access blocked', detail: expect.stringMatching(/^candidate [0-9a-f]{64} was published, and the run had no coach to assess it: /u) });
      expect((record['attempts'] as Attempt[]).map((attempt) => [attempt['end'], attempt['resultTaken']])).toEqual([['completed', true]]);
    } finally {
      for (const at of Object.values(targets)) if (!at.startsWith(out)) rmSync(at, { force: true });
    }
  });

  it('keeps a stand-in child from every unix socket listening outside it, under /tmp, HOME, /var or /run by path, or abstract (syzygy-x0j4.36)', async () => {
    const { scratch, subject } = scratchWithSubject();
    const out = join(scratch, 'out');
    const tool = stubTool(scratch, 'sockets');
    // The checker's own listeners, outside the namespace: one in its scratch area under /tmp, one under HOME, one under /var/tmp,
    // one under /run/lock (both writable by any user, as /run/screen is), one abstract. Each counts the connections it accepts,
    // and each is reached from here first, so a refusal inside is the namespace's.
    const targets = [join(scratch, 'listening.sock'), join(homedir(), `.${basename(scratch)}.sock`), `/var/tmp/${basename(scratch)}.sock`,
      `/run/lock/${basename(scratch)}.sock`, `@syzygy-x0j4-36-${basename(scratch)}`];
    const accepted = new Map<string, number>(targets.map((target) => [target, 0]));
    const servers = await Promise.all(targets.map((target) => new Promise<Server>((resolve) => {
      const server = createServer((socket) => { accepted.set(target, accepted.get(target)! + 1); socket.destroy(); });
      server.listen(target.startsWith('@') ? `\0${target.slice(1)}` : target, () => resolve(server));
    })));
    try {
      for (const target of targets) {
        await new Promise<void>((resolve, reject) => connect(target.startsWith('@') ? `\0${target.slice(1)}` : target).on('connect', function (this: Socket) { this.destroy(); resolve(); }).on('error', reject));
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(targets.map((target) => accepted.get(target))).toEqual([1, 1, 1, 1, 1]);
      writeFileSync(join(stubState(scratch), 'sockets.json'), JSON.stringify(targets));
      const args = ['--repo', subject, '--commit', 'HEAD', '--out', out, '--declaration', writeDeclaration(scratch, WIDE), '--budget', '1000', '--recipe', writeSessionRecipe(scratch)];
      expect((await runExplain(args, declaredDependencies(authorStep(realLauncher(provenAsBuilt(tool)))))).status).toBe(0);
      // The checker's oracle: no listener accepted a connection from the session.
      expect(targets.map((target) => accepted.get(target))).toEqual([1, 1, 1, 1, 1]);
      // What the stub saw: a socket by path is not there, under /tmp, HOME, /var or /run; an abstract one is refused by the scope.
      const seen = JSON.parse(readFileSync(join(out, 'candidates/author-1/sockets.json'), 'utf8')) as Record<string, string>;
      expect(seen).toEqual({ [targets[0]!]: 'ENOENT', [targets[1]!]: 'ENOENT', [targets[2]!]: 'ENOENT', [targets[3]!]: 'ENOENT', [targets[4]!]: 'EPERM' });
    } finally {
      await Promise.all(servers.map((server) => new Promise((resolve) => server.close(resolve))));
      for (const target of targets.slice(1, 4)) rmSync(target, { force: true });
    }
  });

  async function blocked(bwrap: string) {
    const { scratch, subject } = scratchWithSubject();
    const out = join(scratch, 'out');
    const tool = stubTool(scratch, 'success', 'fixture-provider', STUB_VERSION, bwrap);
    const args = ['--repo', subject, '--commit', 'HEAD', '--out', out, '--declaration', writeDeclaration(scratch, WIDE), '--budget', '1000', '--recipe', writeSessionRecipe(scratch)];
    const result = await runExplain(args, declaredDependencies(authorStep(realLauncher(tool))));
    expect(result.status).toBe(0);
    const record = readJson(join(out, 'run-record.json'));
    // Nothing was built, sent or started, and the check left nothing behind.
    expect(record['attempts']).toEqual([]);
    expect(record['sends']).toEqual([]);
    expect(existsSync(join(out, 'work'))).toBe(false);
    expect(existsSync(join(out, 'namespace-check.tmp'))).toBe(false);
    expect(existsSync(join(stubState(scratch), 'grandchild.pid'))).toBe(false);
    return record['stop'] as Record<string, unknown>;
  }

  /** A stand-in for bwrap at `scratch/<name>`: a node script whose body runs with `args`, bwrap's arguments. */
  function fakeBwrap(name: string, body: string): string {
    const { scratch } = scratchWithSubject();
    const file = join(scratch, name);
    writeFileSync(file, `#!${process.execPath}\nconst args = process.argv.slice(2);\n${body}\n`);
    chmodSync(file, 0o755);
    return file;
  }

  it('records evidence or access blocked after an attempt probe fails even when the attempt consumes the budget', async () => {
    const { scratch, subject } = scratchWithSubject();
    const out = join(scratch, 'out');
    const executable = fakeBwrap('failed-attempt-probe', `
      const fs = require('node:fs');
      if (args.includes('version')) console.log('9.9.9 (stub tool)');
      else if (args.includes('probe')) {
        if (args.includes(${JSON.stringify(join(out, 'work', 'author-1'))})) process.exit(2);
        for (const file of args.slice(-2)) fs.writeFileSync(file, 'inside\\n');
      } else fs.writeFileSync(${JSON.stringify(join(scratch, 'unexpected-start'))}, 'started');
    `);
    const launcher = realLauncher(stubTool(scratch, 'success', 'fixture-provider', STUB_VERSION, executable));
    const args = ['--repo', subject, '--commit', 'HEAD', '--out', out, '--declaration', writeDeclaration(scratch, WIDE),
      '--budget', '900', '--recipe', writeSessionRecipe(scratch, { wallClockSeconds: 30, maxTurns: 7 }, 900)];
    expect((await runExplain(args, declaredDependencies(authorStep(launcher)))).status).toBe(0);
    const record = readJson(join(out, 'run-record.json'));
    expect(record['attempts']).toMatchObject([{ end: 'tool-error', resultTaken: false, charged: { amount: 900 } }]);
    expect(existsSync(join(scratch, 'unexpected-start'))).toBe(false);
    expect(existsSync(join(out, 'work', 'author-1'))).toBe(false);
    expect(record['stop']).toMatchObject({ reason: 'evidence or access blocked', detail: expect.stringContaining('namespace check') });
  });

  it.each(['pass', 'missing-work', 'missing-temp', 'wrote-beside', 'failed'] as const)(
    'checks the actual attempt mounts after preflight and starts only on confinement (%s)', async (mode) => {
      const { scratch, subject } = scratchWithSubject();
      const attempt = { ...request(scratch), view: subject };
      const log = join(scratch, 'observed');
      // Stand in for the namespace itself. Pass the preliminary check, then vary only the real attempt's writes.
      const executable = fakeBwrap('check-mounts', `
        const fs = require('node:fs');
        const path = require('node:path');
        const mode = ${JSON.stringify(mode)};
        const directory = args[args.indexOf('--chdir') + 1];
        const mounts = args.slice(0, args.indexOf('--'));
        const observe = event => fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ event, mounts }) + '\\n');
        if (args.includes('version')) console.log('9.9.9 (stub tool)');
        else if (args.includes('probe')) {
          const [beside, work, temp] = args.slice(-3);
          if (directory !== ${JSON.stringify(attempt.directory)}) {
            fs.writeFileSync(work, 'inside\\n');
            fs.writeFileSync(temp, 'inside\\n');
          } else {
            observe([beside, work, temp].map(file => path.dirname(file)));
            if (mode !== 'missing-work') fs.writeFileSync(work, 'inside\\n');
            if (mode !== 'missing-temp') fs.writeFileSync(temp, 'inside\\n');
            if (mode === 'wrote-beside') fs.writeFileSync(beside, 'outside\\n');
            if (mode === 'failed') process.exit(2);
          }
        } else {
          observe('launch');
          console.log(${JSON.stringify(JSON.stringify(toolResult()))});
        }
      `);
      const launcher = realLauncher(stubTool(scratch, 'success', 'fixture-provider', STUB_VERSION, executable));
      expect(await launcher.preflight!(scratch, true)).toBeUndefined();
      const result = await launcher.launch(attempt);
      const events = readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as { event: unknown; mounts: string[] });
      expect(events.map(({ event }) => event)).toEqual([
        [dirname(attempt.directory), attempt.directory, `${attempt.directory}.tmp`], ...(mode === 'pass' ? ['launch'] : []),
      ]);
      expect(events[0]!.mounts).toContain(subject);
      if (mode === 'pass') {
        expect(events[0]!.mounts).toEqual(events[1]!.mounts);
        expect(result.report.end).toBe('completed');
      } else {
        expect(result.exit).toEqual({ unknown: 'no process was started' });
        expect(result.report.end).toBe('tool-error');
      }
      expect(readdirSync(dirname(attempt.directory))).toEqual(['author-1']);
      expect(readdirSync(attempt.directory)).toEqual([]);
    },
  );

  it.each([
    ['is not there', () => '/nonexistent/syzygy-x0j4-28/bwrap',
      (bwrap: string) => `the namespace a session runs in (${bwrap}) cannot be set up: it could not be started (ENOENT): no session was started`],
    ['refuses to set it up', () => fakeBwrap('refusing-bwrap', "process.stderr.write('bwrap: setting up uid map: Permission denied\\n'); process.exit(1);"),
      (bwrap: string) => `the namespace a session runs in (${bwrap}) cannot be set up: its check ended with exit code 1: no session was started`],
    ['starts nothing and reports success', () => fakeBwrap('idle-bwrap', 'process.exit(0);'),
      (bwrap: string) => `the namespace a session runs in (${bwrap}) cannot be set up: its check could not write work/inside, which it leaves writable: no session was started`],
    ['runs the program unconfined', () => fakeBwrap('open-bwrap', [
      "const { spawn } = require('node:child_process');",
      "const program = args.slice(args.indexOf('--') + 1);",
      "spawn(program[0], program.slice(1), { stdio: 'inherit', cwd: args[args.indexOf('--chdir') + 1] }).on('exit', (code) => process.exit(code ?? 1));",
    ].join('\n')),
    (bwrap: string) => `the namespace a session runs in (${bwrap}) does not confine a write: its check wrote namespace-check.tmp/outside, beside the paths it`
      + ' leaves writable: no session was started'],
  ])('stops the run evidence or access blocked, starting nothing, when the namespace\'s executable %s', async (_name, bwrap, detail) => {
    const executable = bwrap();
    const stop = await blocked(executable);
    expect(stop['reason']).toBe('evidence or access blocked');
    expect(stop['detail']).toBe(detail(executable));
  });

  /** Runs `body` with the command's HOME set to `home` (unset when undefined), and puts it back. */
  async function withHome<T>(home: string | undefined, body: () => Promise<T>): Promise<T> {
    const saved = process.env['HOME'];
    if (home === undefined) delete process.env['HOME'];
    else process.env['HOME'] = home;
    try {
      return await body();
    } finally {
      process.env['HOME'] = saved;
    }
  }

  it.each([
    ['is not set', undefined, 'HOME is not set'],
    ['is the root', '/', 'HOME is "/", not an absolute path other than /'],
    ['is relative', 'home', 'HOME is "home", not an absolute path other than /'],
    // The namespace hides HOME, so a HOME other than the user's own would leave the user's own home in place (the #1232 review's N1).
    ['is not the user\'s own home directory', '/nonexistent/syzygy-x0j4-36-home', `HOME is "/nonexistent/syzygy-x0j4-36-home", not the user's own home directory (${JSON.stringify(userInfo().homedir)})`],
  ])('sets up no namespace, and starts nothing, when HOME %s: the namespace replaces it (syzygy-x0j4.36)', async (_name, home, why) => {
    const { scratch } = scratchWithSubject();
    const refused = await withHome(home, () => realLauncher(stubTool(scratch, 'success')).preflight!(scratch));
    expect(refused).toBe(`the namespace a session runs in (/usr/bin/bwrap) cannot be set up: ${why}, and the namespace replaces it: no session was started`);
    expect(existsSync(join(scratch, 'namespace-check.tmp'))).toBe(false);
  });

  it.each([
    ['the root', '/', 'HOME is "/", not an absolute path other than /'],
    ['another directory', '/nonexistent/syzygy-x0j4-36-home', `HOME is "/nonexistent/syzygy-x0j4-36-home", not the user's own home directory (${JSON.stringify(userInfo().homedir)})`],
  ])('starts nothing when HOME changes to %s between a passed preflight and the start (syzygy-x0j4.36)', async (_name, home, why) => {
    const { scratch } = scratchWithSubject();
    // Proven as built, so the preflight passes on what the namespace does, and a mutant of the namespace fails this test only for
    // what the start does with HOME, never for a changed digest.
    const launcher = realLauncher(provenAsBuilt(stubTool(scratch, 'success')));
    expect(await launcher.preflight!(scratch)).toBeUndefined();
    const asked = request(scratch);
    const launched = await withHome(home, () => launcher.launch(asked));
    expect([launched.report.end, launched.exit]).toEqual(['tool-error', { unknown: 'no process was started' }]);
    expect(launched.report.turns).toEqual({ unknown: `${why}, and the namespace replaces it: no process was started` });
    expect(existsSync(`${asked.directory}.tmp`)).toBe(false);
  });

  it('starts nothing, and removes nothing, when something stands where the namespace check goes', async () => {
    const { scratch } = scratchWithSubject();
    mkdirSync(join(scratch, 'namespace-check.tmp'));
    writeFileSync(join(scratch, 'namespace-check.tmp', 'planted'), 'planted');
    const refused = await realLauncher(stubTool(scratch, 'success')).preflight!(scratch);
    expect(refused).toBe(`the namespace a session runs in (/usr/bin/bwrap) cannot be set up: its check directory ${join(scratch, 'namespace-check.tmp')}`
      + ' could not be made (EEXIST): no session was started');
    expect(readdirSync(join(scratch, 'namespace-check.tmp'))).toEqual(['planted']);
  });

  it('allows one start per passed preflight: a second start, or a start after a refused preflight, starts nothing (the #1229 review\'s N1)', async () => {
    const { scratch } = scratchWithSubject();
    const launcher = realLauncher(stubTool(scratch, 'success'));
    const notChecked = 'no preflight checked the namespace and the version before this start';
    expect(await launcher.preflight!(scratch)).toBeUndefined();
    const first = await launcher.launch(request(scratch));
    expect(first.report.end).toBe('completed');
    expect(first.launch.mode === 'real' && first.launch.version).toBe(STUB_VERSION);
    // The preflight's pass was spent on the first start.
    rmSync(join(scratch, 'work'), { recursive: true, force: true });
    const second = await launcher.launch(request(scratch));
    expect([second.exit, second.report.end, second.launch.mode === 'real' && second.launch.version]).toEqual([
      { unknown: 'no process was started' }, 'tool-error', { unknown: notChecked },
    ]);
    // A preflight that passes, then one that is refused: the refused one leaves nothing a start could use.
    expect(await launcher.preflight!(scratch)).toBeUndefined();
    mkdirSync(join(scratch, 'namespace-check.tmp'));
    expect(await launcher.preflight!(scratch)).toMatch(/could not be made \(EEXIST\): no session was started$/u);
    rmSync(join(scratch, 'work'), { recursive: true, force: true });
    const third = await launcher.launch(request(scratch));
    expect([third.exit, third.report.end, third.launch.mode === 'real' && third.launch.version]).toEqual([
      { unknown: 'no process was started' }, 'tool-error', { unknown: notChecked },
    ]);
  });

  it('stops the run before checking the namespace when bwrap prints another version than its proofs ran (the #1229 review\'s N6)', async () => {
    const { scratch } = scratchWithSubject();
    const stub = stubTool(scratch, 'success');
    const launcher = realLauncher({ ...stub, namespace: { ...stub.namespace, version: 'bubblewrap 0.0.1' } });
    const refused = await launcher.preflight!(scratch);
    expect(refused).toMatch(/^the namespace a session runs in \(\/usr\/bin\/bwrap\) is not the one its proofs ran in: \/usr\/bin\/bwrap --version printed "bubblewrap \d+\.\d+\.\d+", not "bubblewrap 0\.0\.1": no session was started$/u);
    expect(existsSync(join(scratch, 'namespace-check.tmp'))).toBe(false);
    // The same bwrap at the version it prints passes, and so does one whose version is not named.
    const line = /printed "([^"]+)"/u.exec(refused!)![1]!;
    expect(await realLauncher({ ...stub, namespace: { ...stub.namespace, version: line } }).preflight!(scratch)).toBeUndefined();
  });

  // bwrap's version line is its own output and is not screened: a stop prints only its name and leading number, or a fixed text
  // (the #1235 review N7).
  it.each([
    ['a longer first line', 'bubblewrap 0.0.2 planted-line-text', '"bubblewrap 0.0.2" followed by other characters'],
    ['a line of another program', 'planted-line-text 0.0.2', 'a version line not recognised'],
    ['a line with no number', 'bubblewrap planted-line-text', 'a version line not recognised'],
  ])('names a bwrap that prints %s by its leading version only, never the line', async (_name, printed, shown) => {
    const { scratch } = scratchWithSubject();
    const bwrap = join(scratch, 'version-bwrap');
    writeFileSync(bwrap, `#!${process.execPath}\nprocess.stdout.write(${JSON.stringify(`${printed}\n`)});\n`);
    chmodSync(bwrap, 0o755);
    const stub = stubTool(scratch, 'success', 'fixture-provider', STUB_VERSION, bwrap);
    const refused = await realLauncher({ ...stub, namespace: { ...stub.namespace, version: 'bubblewrap 0.0.1' } }).preflight!(scratch);
    expect(refused).toBe(`the namespace a session runs in (${bwrap}) is not the one its proofs ran in: ${bwrap} --version printed ${shown},`
      + ' not "bubblewrap 0.0.1": no session was started');
    expect(refused).not.toContain('planted-line-text');
  });

  it('names a bwrap version line exactly when it is one name and one number', () => {
    expect(shownNamespaceVersion('bubblewrap 0.9.0', 'bubblewrap 0.11.1')).toBe('"bubblewrap 0.9.0"');
    expect(shownNamespaceVersion('', 'bubblewrap 0.11.1')).toBe('a version line not recognised');
  });
});

/** A launcher that starts the stub through the real launcher, then writes into the run's site from outside it, as a process that
 * escaped its session might: the site audit's counterexamples, which the namespace now keeps the session itself from making. */
function writingAfter(write: (out: string, scratch: string) => void, scratch: string): (tool: AgentTool) => SessionLauncher {
  return (tool) => {
    const real = realLauncher(tool);
    return { ...real, launch: async (asked) => {
      const launched = await real.launch(asked);
      write(dirname(dirname(asked.directory)), scratch);
      return launched;
    } };
  };
}

describe('the stop\'s audit of the site: a write that reached it from outside publication (syzygy-x0j4.19)', () => {
  // These runs have an author and no coach, so their stop is *evidence or access blocked* (syzygy-x0j4.11), which ranks above
  // *recipe defect* in PEX-REQ-051's table: the audit keeps it and names the paths in its detail (`decideStop`; the turn to
  // *recipe defect* below it is pinned in packages/polaris-explanation/src/stop.test.ts).
  const COACHLESS = 'evidence or access blocked';
  const coachless = (record: Record<string, unknown>): string => {
    const candidate = (record['candidates'] as { identity: string }[])[0]?.identity ?? '';
    return `candidate ${candidate} was published, and the run had no coach to assess it: the command was given no session launcher; an assessment needs a coach, so the run could not go on`;
  };
  async function escaping(write: (out: string, scratch: string) => void) {
    // The scratch area is the run's own: `run` makes it, so the writer learns it from the output directory.
    return run('success', 30, undefined, undefined, (tool) => writingAfter(write, dirname(tool.namespace.writable[0]!))(tool));
  }

  it('stops recipe defect naming each path, publishes neither, and leaves both out of the manifest and the record', async () => {
    const { out, record } = await escaping((at) => {
      mkdirSync(join(at, 'site/pages'), { recursive: true });
      writeFileSync(join(at, 'site/pages/index.html'), '<p>planted</p>\n');
      writeFileSync(join(at, 'site/stray.html'), '<p>stray</p>\n');
    });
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
    const { scratch, out, record } = await escaping((at, area) => {
      mkdirSync(join(area, 'outside'), { recursive: true });
      mkdirSync(join(at, 'site'), { recursive: true });
      symlinkSync(join(area, 'outside'), join(at, 'site/pages'));
    });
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
    const { scratch, record } = await escaping((at, area) => {
      mkdirSync(join(area, 'outside'), { recursive: true });
      symlinkSync(join(area, 'outside'), join(at, 'site'));
    });
    const stop = record['stop'] as Record<string, unknown>;
    expect(stop['reason']).toBe(COACHLESS);
    expect(stop['detail']).toBe(`${coachless(record)}; the site holds what neither publication nor the command wrote there, or not as written, left out of the manifest and the record: ., evidence.html, index.html, pages/index.html, shell.css`);
    expect(readdirSync(join(scratch, 'outside'))).toEqual([]);
    expect(Object.keys(record['files'] as Record<string, string>).filter((name) => name.startsWith('site/'))).toEqual([]);
  });
});

describe('the real launcher: a tool that cannot be started, or reaches a provider not declared', () => {
  it('records a tool gone between the check and the start as tool-error: the namespace ran, the tool was not there', async () => {
    const { scratch } = scratchWithSubject();
    // A tool that answers its version inside the namespace, and is removed before the start.
    const vanishing = join(scratch, 'vanishing-tool');
    writeFileSync(vanishing, `#!${process.execPath}\nprocess.stdout.write('9.9.9 (stub tool)\\n');\n`);
    chmodSync(vanishing, 0o755);
    const stub = stubTool(scratch, 'success');
    const namespace = { ...stub.namespace, readable: [...stub.namespace.readable, vanishing] };
    const tool: AgentTool = { ...stub, command: vanishing, versionOptions: [], namespace, proven: provenFor(stub.options, namespace) };
    const launcher = realLauncher(tool);
    expect(await launcher.preflight!(scratch)).toBeUndefined();
    unlinkSync(vanishing);
    const asked = request(scratch);
    const launched = await launcher.launch(asked);
    // bwrap could not run the program, and said so on standard error, which is dropped; its exit is the namespace's.
    expect([launched.report.end, launched.exit, launched.launch]).toEqual([
      'tool-error', { code: 1, signal: null }, expect.objectContaining({ version: '9.9.9 (stub tool)', tool: vanishing }),
    ]);
    // The attempt's temporary directory is removed whatever the end.
    expect(existsSync(`${asked.directory}.tmp`)).toBe(false);
  });

  it('records a namespace that cannot be started at the start as tool-error, with its exit Unknown', async () => {
    const { scratch } = scratchWithSubject();
    // A bwrap that is there for the check and gone at the start: a link to the real one, removed between them.
    const bwrap = join(scratch, 'bwrap');
    symlinkSync('/usr/bin/bwrap', bwrap);
    const launcher = realLauncher(stubTool(scratch, 'success', 'fixture-provider', STUB_VERSION, bwrap));
    expect(await launcher.preflight!(scratch)).toBeUndefined();
    unlinkSync(bwrap);
    const asked = request(scratch);
    const launched = await launcher.launch(asked);
    const why = `the namespace ${bwrap} the session tool ${process.execPath} runs in could not be started (ENOENT)`;
    expect([launched.report.end, launched.exit]).toEqual(['tool-error', { unknown: why }]);
    expect(existsSync(`${asked.directory}.tmp`)).toBe(false);
    expect(readdirSync(asked.directory)).toEqual([]);
  });

  it('starts nothing and stops the run evidence or access blocked when the tool\'s provider is not declared', async () => {
    const { scratch, out, record } = await run('success', 30, 'undeclared-provider');
    expect(record['attempts']).toEqual([]);
    expect(existsSync(join(stubState(scratch), 'grandchild.pid'))).toBe(false);
    expect(existsSync(join(out, 'candidates'))).toBe(false);
    expect(record['stop']).toEqual({
      reason: 'evidence or access blocked',
      detail: 'the session tool reaches only undeclared-provider, and the send to it was refused: the provider undeclared-provider is not declared for the run',
      instant: '2026-12-08T00:00:02.000Z',
    });
  });
});

describe('the real launcher: an author given the author\'s view reads the pinned commit read-only, in a namespace proven apart (0.2.10)', () => {
  /** A run whose author is live, on the stub, with the stand-in standing in for the rest: the author is given the view unless the
   * extra arguments say --admitted-only. */
  async function viewed(mode: string, extra: readonly string[] = [], change: (tool: AgentTool) => AgentTool = provenAsBuilt) {
    const { scratch, subject } = scratchWithSubject();
    const out = join(scratch, 'out');
    const standIn = join(scratch, 'stand-in');
    mkdirSync(standIn);
    const tool = change(stubTool(scratch, mode));
    const args = ['--repo', subject, '--commit', 'HEAD', '--out', out, '--declaration', writeDeclaration(scratch, WIDE), '--budget', '1000',
      '--recipe', writeSessionRecipe(scratch, { wallClockSeconds: 30, maxTurns: 7 }, 900), '--stand-in', standIn, '--live', 'author', ...extra];
    const result = await runExplain(args, { ...declaredDependencies(), launcher: (directory) => (directory === null ? realLauncher(tool) : standInLauncher(directory)) });
    expect(result.status).toBe(0);
    return { scratch, subject, out, tool, record: readJson(join(out, 'run-record.json')) };
  }

  it('matches the receiving socket to the prior send with the trap clone bound, and observes neither socket on refusal', async () => {
    const scratch = tempDir('pex-trap-');
    const state = stubState(scratch);
    const tool = provenAsBuilt({ ...stubTool(scratch, 'trap'), prompt: CLAUDE_CODE.prompt });
    const markers = join(state, 'markers');
    const subject = makeTrap(scratch, 'subject', markers);
    const recipe = writeSessionRecipe(scratch, { wallClockSeconds: 30, maxTurns: 7 }, 900);
    const standIn = join(scratch, 'stand-in');
    mkdirSync(standIn);
    // Both listeners are live each time. Exercise each as the sole declared destination, then withhold the second declaration.
    const endpoints = { 'fixture-provider': 'a.sock', 'other-provider': 'b.sock' };
    for (const [provider, declared] of [
      ['fixture-provider', 'fixture-provider'], ['other-provider', 'other-provider'], ['other-provider', 'fixture-provider'],
    ] as const) {
      const declaration = writeDeclaration(scratch, WIDE.replace('fixture-provider', declared));
      const out = join(scratch, `${provider}-declared-${declared}`);
      const before = listing(scratch);
      const reached: { recipient: string; sends: unknown; body: string }[] = [];
      const servers: Server[] = [];
      try {
        for (const [recipient, endpoint] of Object.entries(endpoints)) {
          const server = createServer((socket) => {
            const request = { recipient, sends: readJson(join(out, 'run-record.json'))['sends'], body: '' };
            reached.push(request);
            socket.setEncoding('utf8').on('data', (chunk: string) => { request.body += chunk; });
          });
          await new Promise<void>((resolve, reject) => server.once('error', reject).listen(join(state, endpoint), resolve));
          servers.push(server);
        }
        const args = ['--repo', subject, '--commit', 'HEAD', '--out', out, '--declaration', declaration, '--budget', '1000',
          '--recipe', recipe, '--stand-in', standIn, '--live', 'author'];
        const result = await runExplain(args, {
          ...declaredDependencies(),
          launcher: (directory) => directory === null ? realLauncher({ ...tool, provider, switches: { PEX_FIXTURE_SWITCH: provider } }) : standInLauncher(directory),
        });
        expect(result.status).toBe(0);
      } finally {
        await Promise.all(servers.map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
      }
      const sent = provider === declared;
      expect(readJson(join(out, 'run-record.json'))['sends']).toMatchObject([{ provider, outcome: sent ? 'sent' : 'refused' }]);
      expect(reached.map(({ recipient }) => recipient)).toEqual(sent ? [declared] : []);
      for (const { recipient, sends, body } of reached) {
        expect(sends).toMatchObject([{ attempt: 'author-1', provider: recipient, outcome: 'sent', authorView: true }]);
        expect(body).toBe('a subject with traps\n');
      }
      if (sent) expect(readFileSync(join(out, 'candidates/author-1/prompt.txt'), 'utf8')).toBe(CLAUDE_CODE.prompt);
      expect(readdirSync(markers)).toEqual([]);
      expect(listing(scratch, out)).toEqual(before);
    }
  });

  it('reads the tracked files, the withheld ones among them, finds .git empty, and every write there is refused; the clone is unchanged', async () => {
    const { scratch, subject, out, record } = await viewed('view');
    expect((record['configuration'] as Record<string, unknown>)['authorReadsUnscreenedClone']).toBe(true);
    expect((record['disclosure'] as Record<string, unknown>)['unscreenedCloneRead']).toBe(true);
    expect((record['sends'] as Record<string, unknown>[]).map((send) => [send['attempt'], send['outcome'], send['authorView']])).toEqual([['author-1', 'sent', true]]);
    const attempts = record['attempts'] as Attempt[];
    expect(attempts.map((attempt) => attempt['end'])).toEqual(['completed']);
    expect(attempts[0]!.launch['namespace']).toEqual(namespaceLiteral('/usr/bin/bwrap', [join(scratch, 'state')], stubReadable(scratch), true));
    const seen = JSON.parse(readFileSync(join(out, 'candidates/author-1/view.json'), 'utf8')) as Record<string, unknown>;
    expect(seen['readme']).toBe('fixture subject, second commit\n');
    // Every tracked file of the pin, the one the screening excluded among them, and nothing of git's.
    expect((seen['names'] as string[]).sort()).toEqual(['README.md', 'secrets/planted.env', 'src/main.py']);
    expect(seen['git']).toEqual([]);
    expect(seen['writes']).toEqual({
      'subject/added.txt': 'EROFS', 'subject/src/added.py': 'EROFS', 'subject/.git/added': 'EROFS', 'subject/README.md': 'EROFS',
    });
    expect(existsSync(join(subject, 'added.txt'))).toBe(false);
    expect(existsSync(join(subject, 'src/added.py'))).toBe(false);
    expect(existsSync(join(subject, '.git/added'))).toBe(false);
    expect(readFileSync(join(subject, 'README.md'), 'utf8')).toBe('fixture subject, second commit\n');
    // The view's mount point is gone with the namespace: the working directory at the end is as it was handed over.
    const directory = attempts[0]!['workingDirectory'] as Record<string, Record<string, unknown>[]>;
    expect(directory['handedOver']!.filter((entry) => String(entry['path']).startsWith('subject'))).toEqual([]);
    expect(directory['atEnd']!.filter((entry) => String(entry['path']).startsWith('subject'))).toEqual([]);
  });

  it('gives a live author no view under --admitted-only: its namespace is the coach\'s, its send says so, and the record discloses none', async () => {
    const { scratch, record } = await viewed('success', ['--admitted-only']);
    expect((record['configuration'] as Record<string, unknown>)['authorReadsUnscreenedClone']).toBe(false);
    expect((record['disclosure'] as Record<string, unknown>)['unscreenedCloneRead']).toBe(false);
    expect((record['sends'] as Record<string, unknown>[]).map((send) => send['authorView'])).toEqual([false]);
    expect((record['attempts'] as Attempt[])[0]!.launch['namespace']).toEqual(namespaceLiteral('/usr/bin/bwrap', [join(scratch, 'state')], stubReadable(scratch)));
  });

  it('stops the run evidence or access blocked on a version not proven in the view\'s namespace, and starts it under --admitted-only', async () => {
    const unviewed = (tool: AgentTool): AgentTool => {
      const { view: _view, ...proven } = provenAsBuilt(tool).proven['9.9.9']!;
      return { ...tool, proven: { '9.9.9': { ...proven } } };
    };
    const { tool, record } = await viewed('view', [], unviewed);
    expect(record['attempts']).toEqual([]);
    expect(record['sends']).toEqual([]);
    expect(record['stop']).toMatchObject({
      reason: 'evidence or access blocked',
      detail: `the session tool ${tool.command} at version 9.9.9 was not proven in the namespace of an author attempt given the author's view`
        + ` (sha256 ${namespaceDigest(tool, true)}): ${REMEDY}, or start the run with --admitted-only`,
    });
    const admitted = await viewed('success', ['--admitted-only'], unviewed);
    expect((admitted.record['attempts'] as Attempt[]).map((attempt) => attempt['end'])).toEqual(['completed']);
  });

  it('refuses a view namespace other than the one proven, and the gate binds the view\'s digest to the namespace written out here', () => {
    const { scratch } = scratchWithSubject();
    const stub = stubTool(scratch, 'success');
    expect(namespaceDigest(stub, true)).toBe(stub.proven['9.9.9']!.view!.namespace);
    expect(namespaceDigest(stub, true)).not.toBe(namespaceDigest(stub));
    expect(unprovenVersion(stub, STUB_VERSION, true)).toBeUndefined();
    const other = { ...stub, proven: { '9.9.9': { ...stub.proven['9.9.9']!, view: { namespace: 'e'.repeat(64), proof: 'fixture' } } } };
    expect(unprovenVersion(other, STUB_VERSION, true)).toBe(`the session tool ${stub.command} at version 9.9.9 would run in an author's-view namespace`
      + ` (sha256 ${namespaceDigest(stub, true)}) other than the one its confinement was proven in (sha256 ${'e'.repeat(64)}): ${REMEDY}, or start the run with --admitted-only`);
    // The coach's namespace is not the view's: a version proven only there still starts every attempt not given the view.
    expect(unprovenVersion(other, STUB_VERSION)).toBeUndefined();
  });

  it('checks the view\'s namespace before the attempt: the probe cannot write into the view or its .git, and the check leaves nothing', async () => {
    const { scratch } = scratchWithSubject();
    const launcher = realLauncher(provenAsBuilt(stubTool(scratch, 'success')));
    expect(await launcher.preflight!(scratch, true)).toBeUndefined();
    expect(existsSync(join(scratch, 'namespace-check.tmp'))).toBe(false);
  });

  it('preflight refuses a namespace whose subject/.git tmpfs stays writable or whose subject/ read-only bind is missing (0.2.10)', async () => {
    const wrapBwrap = (name: string, filter: string): string => {
      const { scratch } = scratchWithSubject();
      const file = join(scratch, name);
      writeFileSync(file, [
        `#!${process.execPath}`,
        "const { spawn } = require('node:child_process');",
        'const args = process.argv.slice(2);',
        filter,
        "spawn('/usr/bin/bwrap', filtered, { stdio: 'inherit' }).on('exit', (code, signal) => { if (signal) process.kill(process.pid, signal); process.exit(code ?? 1); });",
      ].join('\n'));
      chmodSync(file, 0o755);
      return file;
    };
    // 1. Strip `--remount-ro <view>/.git` so `subject/.git` stays a writable ephemeral tmpfs that vanishes when bwrap exits.
    const writableGit = wrapBwrap('writable-git-bwrap', [
      'const filtered = [];',
      'for (let i = 0; i < args.length; i += 1) {',
      "  if (args[i] === '--remount-ro' && (args[i + 1] ?? '').endsWith('/subject/.git')) { i += 1; continue; }",
      '  filtered.push(args[i]);',
      '}',
    ].join('\n'));
    const { scratch: s1 } = scratchWithSubject();
    const stub1 = stubTool(s1, 'success', 'fixture-provider', STUB_VERSION, writableGit);
    expect(await realLauncher(provenAsBuilt(stub1)).preflight!(s1, true)).toBe(
      `the namespace a session runs in (${writableGit}) does not confine a write: its check wrote to a path it binds read-only: no session was started`);
    expect(existsSync(join(s1, 'namespace-check.tmp'))).toBe(false);

    // 2. Strip `--ro-bind <subject> <view>` so `work/subject/` stays writable on the host.
    const missingRoBind = wrapBwrap('missing-ro-bind-bwrap', [
      'const filtered = [];',
      'for (let i = 0; i < args.length; i += 1) {',
      "  if (args[i] === '--ro-bind' && (args[i + 2] ?? '').endsWith('/subject')) { i += 2; continue; }",
      "  if (args[i] === '--tmpfs' && (args[i + 1] ?? '').endsWith('/subject/.git')) { i += 1; continue; }",
      "  if (args[i] === '--remount-ro' && (args[i + 1] ?? '').endsWith('/subject/.git')) { i += 1; continue; }",
      '  filtered.push(args[i]);',
      '}',
    ].join('\n'));
    const { scratch: s2 } = scratchWithSubject();
    const stub2 = stubTool(s2, 'success', 'fixture-provider', STUB_VERSION, missingRoBind);
    expect(await realLauncher(provenAsBuilt(stub2)).preflight!(s2, true)).toBe(
      `the namespace a session runs in (${missingRoBind}) does not confine a write: its check wrote namespace-check.tmp/work/subject/outside, into the author's view, which it binds read-only: no session was started`);
    expect(existsSync(join(s2, 'namespace-check.tmp'))).toBe(false);
  });

  it('refuses a launch whose view mode differs from the preflight that preceded it (0.2.10)', async () => {
    const { scratch, subject } = scratchWithSubject();
    const launcher = realLauncher(provenAsBuilt(stubTool(scratch, 'success')));
    // Preflight checked base namespace, then launch asks for author's-view namespace.
    expect(await launcher.preflight!(scratch, false)).toBeUndefined();
    const askedView = { ...request(scratch), view: subject };
    const first = await launcher.launch(askedView);
    expect([first.exit, first.report.end, first.launch.mode === 'real' && first.launch.version]).toEqual([
      { unknown: 'no process was started' }, 'tool-error',
      { unknown: "the preflight checked the base namespace, not the author's-view namespace this start asks for" },
    ]);
    // Preflight checked author's-view namespace, then launch asks for base namespace.
    expect(await launcher.preflight!(scratch, true)).toBeUndefined();
    rmSync(join(scratch, 'work'), { recursive: true, force: true });
    const second = await launcher.launch(request(scratch));
    expect([second.exit, second.report.end, second.launch.mode === 'real' && second.launch.version]).toEqual([
      { unknown: 'no process was started' }, 'tool-error',
      { unknown: "the preflight checked the author's-view namespace, not the base namespace this start asks for" },
    ]);
  });

  it('authorView fails fast when asked to grant a view on a run that did not disclose authorReadsUnscreenedClone (PEX-REQ-004)', async () => {
    const { scratch, subject } = scratchWithSubject();
    const out = join(scratch, 'out');
    const args = ['--repo', subject, '--commit', 'HEAD', '--out', out, '--declaration', writeDeclaration(scratch, WIDE), '--budget', '1000', '--recipe', writeSessionRecipe(scratch)];
    let caught: unknown;
    const sessions = async (run: Parameters<typeof authorView>[0]) => {
      caught = await authorView(run, true, 'the repair attempt of round 1').then(() => 'allowed', (cause: Error) => cause.message);
      return undefined;
    };
    expect((await runExplain(args, declaredDependencies(sessions))).status).toBe(0);
    expect(caught).toBe("cannot give the repair attempt of round 1 the author's view: the run record did not disclose authorReadsUnscreenedClone (PEX-REQ-004)");
  });
});

describe('bubblewrap setup_newroot vanishing-submount race recovery', () => {
  const RACE_LINE = 'bwrap: Can\'t bind mount /oldroot/ on /newroot/: Unable to apply mount flags: remount "/newroot/run/k3s/containerd/io.containerd.runtime.v2.task/k8s.io/abc/rootfs": No such file or directory\n';

  function flakyBwrap(scratch: string, name: string, body: string): { readonly file: string; readonly countFile: string } {
    const file = join(scratch, name);
    const countFile = join(scratch, `${name}.count`);
    writeFileSync(file, [
      `#!${process.execPath}`,
      "const { spawn } = require('node:child_process');",
      "const { readFileSync, writeFileSync, writeSync } = require('node:fs');",
      `const countFile = ${JSON.stringify(countFile)};`,
      "let count = 0; try { count = Number(readFileSync(countFile, 'utf8')); } catch {}",
      'count += 1;',
      "writeFileSync(countFile, String(count));",
      body,
      "spawn('/usr/bin/bwrap', process.argv.slice(2), { stdio: 'inherit' }).on('exit', (code, signal) => { if (signal) process.kill(process.pid, signal); process.exit(code ?? 1); });",
    ].join('\n'));
    chmodSync(file, 0o755);
    return { file, countFile };
  }

  it('recognises only bubblewrap\'s exact single-line setup_newroot remount-ENOENT diagnostic', () => {
    expect(isTransientBwrapMountRace(RACE_LINE)).toBe(true);
    expect(isTransientBwrapMountRace('bwrap: Can\'t bind mount /oldroot/ on /newroot/: Unable to apply mount flags: remount "/newroot/run/netns/cni-123": No such file or directory')).toBe(true);
    expect(isTransientBwrapMountRace('')).toBe(false);
    expect(isTransientBwrapMountRace('bwrap: execvp failed: No such file or directory\n')).toBe(false);
    expect(isTransientBwrapMountRace(`${RACE_LINE}extra line\n`)).toBe(false);
    expect(isTransientBwrapMountRace('bwrap: Can\'t bind mount /oldroot/ on /newroot/: Unable to apply mount flags: remount "/newroot/run/k3s/x": Permission denied\n')).toBe(false);
  });

  it('recovers when bwrap aborts once in preflight and once in launch on a vanishing host submount', async () => {
    const { scratch } = scratchWithSubject();
    const hitFile = join(scratch, 'hits.log');
    // Inject the race on the first preflight probe (count === 1) and the first launch call (when argv ends with the stub's mode 'success').
    const { file, countFile } = flakyBwrap(scratch, 'bwrap-once', [
      "const { appendFileSync } = require('node:fs');",
      `const hitFile = ${JSON.stringify(hitFile)};`,
      `const isLaunch = process.argv.includes('success');`,
      `const seen = (() => { try { return readFileSync(hitFile, 'utf8'); } catch { return ''; } })();`,
      `if (count === 1) { appendFileSync(hitFile, 'preflight\\n'); writeSync(2, ${JSON.stringify(RACE_LINE)}); process.exit(1); }`,
      `if (isLaunch && !seen.includes('launch')) { appendFileSync(hitFile, 'launch\\n'); writeSync(2, ${JSON.stringify(RACE_LINE)}); process.exit(1); }`,
    ].join('\n'));
    const tool = provenAsBuilt(stubTool(scratch, 'success', 'fixture-provider', STUB_VERSION, file));
    const launcher = realLauncher(tool);
    expect(await launcher.preflight!(scratch)).toBeUndefined();
    const launched = await launcher.launch(request(scratch));
    expect(launched.report.end).toBe('completed');
    expect(readFileSync(hitFile, 'utf8').trim().split('\n')).toEqual(['preflight', 'launch']);
    expect(Number(readFileSync(countFile, 'utf8'))).toBeGreaterThanOrEqual(6);
  });

  it('still fails closed after the bounded retries when the bwrap remount error persists in preflight or launch', async () => {
    const { scratch: s1 } = scratchWithSubject();
    const { file: alwaysFile, countFile: alwaysCount } = flakyBwrap(s1, 'bwrap-always', [
      `writeSync(2, ${JSON.stringify(RACE_LINE)}); process.exit(1);`,
    ].join('\n'));
    const launcher1 = realLauncher(provenAsBuilt(stubTool(s1, 'success', 'fixture-provider', STUB_VERSION, alwaysFile)));
    expect(await launcher1.preflight!(s1)).toBe(`the namespace a session runs in (${alwaysFile}) cannot be set up: its check ended with exit code 1: no session was started`);
    expect(Number(readFileSync(alwaysCount, 'utf8'))).toBe(5);

    const { scratch: s2 } = scratchWithSubject();
    const launchCountFile = join(s2, 'launch.count');
    const { file: launchFailFile } = flakyBwrap(s2, 'bwrap-launch-always', [
      `if (process.argv.includes('success')) {`,
      `  const f = ${JSON.stringify(launchCountFile)};`,
      `  let n = 0; try { n = Number(readFileSync(f, 'utf8')); } catch {}`,
      `  writeFileSync(f, String(n + 1));`,
      `  writeSync(2, ${JSON.stringify(RACE_LINE)}); process.exit(1);`,
      `}`,
    ].join('\n'));
    const launcher2 = realLauncher(provenAsBuilt(stubTool(s2, 'success', 'fixture-provider', STUB_VERSION, launchFailFile)));
    expect(await launcher2.preflight!(s2)).toBeUndefined();
    const launched = await launcher2.launch(request(s2));
    expect([launched.report.end, launched.exit]).toEqual(['tool-error', { code: 1, signal: null }]);
    expect(Number(readFileSync(launchCountFile, 'utf8'))).toBe(5);
    // Unscreened stderr must never reach the attempt record (PEX-REQ-002).
    const serialized = JSON.stringify(launched);
    expect(serialized).not.toContain('Can\'t bind mount');
    expect(serialized).not.toContain('/newroot/run/k3s/');
  });

  it('never retries preflight on non-matching stderr, stdout output, stderr overflow, exit 2, or bwrap --version', async () => {
    const cases: readonly (readonly [string, string, number])[] = [
      ['other', "writeSync(2, 'bwrap: setting up uid map: Permission denied\\n'); process.exit(1);", 1],
      ['noisy', `writeSync(1, 'partial'); writeSync(2, ${JSON.stringify(RACE_LINE)}); process.exit(1);`, 1],
      ['overflow', `writeSync(2, ${JSON.stringify(RACE_LINE)}); writeSync(2, 'x'.repeat(2048)); process.exit(1);`, 1],
      ['exit-2', `writeSync(2, ${JSON.stringify(RACE_LINE)}); process.exit(2);`, 1],
    ];
    for (const [label, body, expectedCalls] of cases) {
      const { scratch } = scratchWithSubject();
      const { file, countFile } = flakyBwrap(scratch, `bwrap-${label}`, body);
      const launcher = realLauncher(provenAsBuilt(stubTool(scratch, 'success', 'fixture-provider', STUB_VERSION, file)));
      expect(await launcher.preflight!(scratch), label).toBeDefined();
      expect(Number(readFileSync(countFile, 'utf8')), label).toBe(expectedCalls);
    }
    // `bwrap --version` never creates a namespace and must never retry even on matching stderr.
    const { scratch: vs } = scratchWithSubject();
    const { file: vFile, countFile: vCount } = flakyBwrap(vs, 'bwrap-version-race', [
      `writeSync(2, ${JSON.stringify(RACE_LINE)}); process.exit(1);`,
    ].join('\n'));
    const vStub = stubTool(vs, 'success', 'fixture-provider', STUB_VERSION, vFile);
    const vTool: AgentTool = { ...vStub, namespace: { ...vStub.namespace, version: 'bubblewrap 0.11.1' } };
    expect(await realLauncher(provenAsBuilt(vTool)).preflight!(vs)).toContain('is not the one its proofs ran in');
    expect(Number(readFileSync(vCount, 'utf8'))).toBe(1);
  });

  it('never retries launch on non-matching stderr, stdout output, stderr overflow, exit 2, or mutated out/ or TMPDIR', async () => {
    const cases: readonly (readonly [string, string])[] = [
      ['other', "writeSync(2, 'bwrap: setting up uid map: Permission denied\\n'); process.exit(1);"],
      ['noisy', `writeSync(1, 'partial'); writeSync(2, ${JSON.stringify(RACE_LINE)}); process.exit(1);`],
      ['overflow', `writeSync(2, ${JSON.stringify(RACE_LINE)}); writeSync(2, 'x'.repeat(2048)); process.exit(1);`],
      ['exit-2', `writeSync(2, ${JSON.stringify(RACE_LINE)}); process.exit(2);`],
      ['wrote-out', `const { mkdirSync } = require('node:fs'); mkdirSync('out', { recursive: true }); writeFileSync('out/partial.txt', 'x'); writeSync(2, ${JSON.stringify(RACE_LINE)}); process.exit(1);`],
      ['wrote-tmp', `writeFileSync(process.env.TMPDIR + '/side.txt', 'x'); writeSync(2, ${JSON.stringify(RACE_LINE)}); process.exit(1);`],
    ];
    for (const [label, body] of cases) {
      const { scratch } = scratchWithSubject();
      const launchCountFile = join(scratch, `launch-${label}.count`);
      const { file } = flakyBwrap(scratch, `bwrap-launch-${label}`, [
        "if (process.argv.includes('success')) {",
        `  const f = ${JSON.stringify(launchCountFile)};`,
        "  let n = 0; try { n = Number(readFileSync(f, 'utf8')); } catch {}",
        '  writeFileSync(f, String(n + 1));',
        `  ${body}`,
        '}',
      ].join('\n'));
      const launcher = realLauncher(provenAsBuilt(stubTool(scratch, 'success', 'fixture-provider', STUB_VERSION, file)));
      expect(await launcher.preflight!(scratch), label).toBeUndefined();
      const launched = await launcher.launch(request(scratch));
      expect(launched.report.end, label).toBe(label === 'noisy' ? 'unreadable-result' : 'tool-error');
      expect(Number(readFileSync(launchCountFile, 'utf8')), label).toBe(1);
    }
  });

  it('bounds launch retries to the step\'s single shared wall-clock deadline', async () => {
    const { scratch } = scratchWithSubject();
    const launchCountFile = join(scratch, 'launch-deadline.count');
    // Sleep 200 ms before emitting RACE_LINE under a 0.25 s wall clock: after attempt 1, remaining time <= 50 ms, so it must
    // stop well before 5 tries instead of resetting the wall clock per retry.
    const { file } = flakyBwrap(scratch, 'bwrap-launch-deadline', [
      "if (process.argv.includes('success')) {",
      `  const f = ${JSON.stringify(launchCountFile)};`,
      "  let n = 0; try { n = Number(readFileSync(f, 'utf8')); } catch {}",
      '  writeFileSync(f, String(n + 1));',
      `  setTimeout(() => { writeSync(2, ${JSON.stringify(RACE_LINE)}); process.exit(1); }, 200);`,
      '  return;',
      '}',
    ].join('\n'));
    const launcher = realLauncher(provenAsBuilt(stubTool(scratch, 'success', 'fixture-provider', STUB_VERSION, file)));
    expect(await launcher.preflight!(scratch)).toBeUndefined();
    const asked = request(scratch);
    const launched = await launcher.launch({ ...asked, limits: { ...asked.limits, wallClockSeconds: 0.25 } });
    expect(['tool-error', 'wall-clock-limit']).toContain(launched.report.end);
    const attempts = Number(readFileSync(launchCountFile, 'utf8'));
    expect(attempts).toBeGreaterThanOrEqual(1);
    expect(attempts).toBeLessThan(5);
  });
});
