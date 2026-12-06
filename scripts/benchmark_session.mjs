#!/usr/bin/env node
// Run one benchmark session of protocol version 2 (docs/polaris-generation/BENCHMARK-v2.md; syzygy-5dhm.143) and record its usage.
//
//   node scripts/benchmark_session.mjs --name <session> --work <new dir> --read <path> [--read <path> ...] \
//       --prompt-file <turn 1> [--prompt-file <turn 2> ...] --model <id> --tools <Read,Glob,...> --minutes <n> --log <usage.jsonl>
//
// The session runs `claude -p` inside a bubblewrap view that holds the system directories read-only, the agent tool's own directory
// read-only, every --read path read-only at its own path, and the session's --work directory writable. Nothing else of this machine is
// in the view: the session cannot read another arm, the key or this checkout, whatever its prompt says (version 1 only asked it not to).
// The session gets a private home inside --work with a copy of the operator's agent-tool credentials (mode 0600), no user instructions
// file, no MCP server and no Bash tool; the home is deleted when the last turn ends. Each --prompt-file is one turn, the second and later
// resuming the same session. Network is left to the agent tool, as in a launched dossier run's views.
//
// For every turn one JSON line goes to --log: the session and turn, the model ids the tool reported, the four token counts, the tool's
// own duration and the wall time this script measured, the turn count, the error flag, and operator minutes (0: an agent started the
// session and no person attended it). The model's reply text is not logged. A turn that ends in an error or past --minutes is logged
// with `ok: false` and stops the session. Exit 0 when every turn ended ok, 1 otherwise, 2 on bad arguments.
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const SYSTEM = ['/usr', '/etc', '/opt', '/run/systemd/resolve'];

function parse(argv) {
  const out = { read: [], prompts: [] };
  for (let i = 0; i < argv.length; i += 2) {
    const [flag, value] = [argv[i], argv[i + 1]];
    if (value === undefined) usage(`${flag} needs a value`);
    if (flag === '--read') out.read.push(path.resolve(value));
    else if (flag === '--prompt-file') out.prompts.push(path.resolve(value));
    else if (['--name', '--work', '--model', '--tools', '--minutes', '--log'].includes(flag)) out[flag.slice(2)] = value;
    else usage(`unknown flag ${flag}`);
  }
  for (const key of ['name', 'work', 'model', 'tools', 'minutes', 'log']) if (out[key] === undefined) usage(`--${key} is required`);
  if (out.prompts.length === 0) usage('at least one --prompt-file');
  out.work = path.resolve(out.work);
  out.minutes = Number(out.minutes);
  if (!(out.minutes > 0)) usage('--minutes is a positive number');
  return out;
}

function usage(why) {
  process.stderr.write(`benchmark_session: ${why}\n`);
  process.exit(2);
}

function claudeDir() {
  const which = spawnSync('sh', ['-c', 'command -v claude'], { encoding: 'utf8' });
  if (which.status !== 0) usage('claude is not on PATH');
  return fs.realpathSync(which.stdout.trim());
}

function viewArgs(options, home, executable) {
  const args = ['--unshare-all', '--share-net', '--die-with-parent', '--clearenv', '--dev', '/dev', '--proc', '/proc', '--tmpfs', '/tmp',
    '--symlink', 'usr/bin', '/bin', '--symlink', 'usr/lib', '/lib', '--symlink', 'usr/lib64', '/lib64', '--symlink', 'usr/sbin', '/sbin'];
  for (const dir of SYSTEM) args.push('--ro-bind-try', dir, dir);
  args.push('--ro-bind', path.dirname(executable), path.dirname(executable));
  for (const dir of options.read) args.push('--ro-bind', dir, dir);
  args.push('--bind', options.work, options.work);
  const env = { HOME: home, CLAUDE_CONFIG_DIR: path.join(home, '.claude'), PATH: '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8', TERM: 'dumb' };
  for (const [key, value] of Object.entries(env)) args.push('--setenv', key, value);
  args.push('--chdir', options.work);
  return args;
}

function prepareHome(options) {
  const home = path.join(options.work, '.home');
  const config = path.join(home, '.claude');
  fs.mkdirSync(config, { recursive: true, mode: 0o700 });
  const credentials = path.join(os.homedir(), '.claude', '.credentials.json');
  if (!fs.existsSync(credentials)) usage('no agent-tool credentials to copy');
  fs.copyFileSync(credentials, path.join(config, '.credentials.json'));
  fs.chmodSync(path.join(config, '.credentials.json'), 0o600);
  const trusted = { hasTrustDialogAccepted: true, hasCompletedProjectOnboarding: true };
  const projects = Object.fromEntries([options.work, ...options.read].map((dir) => [dir, trusted]));
  fs.writeFileSync(path.join(config, '.claude.json'), JSON.stringify({ hasCompletedOnboarding: true, theme: 'dark', projects }), { mode: 0o600 });
  return home;
}

function main() {
  const options = parse(process.argv.slice(2));
  if (fs.existsSync(options.work)) usage(`${options.work} already exists; a session starts in a new directory`);
  for (const dir of options.read) if (!fs.existsSync(dir)) usage(`--read ${dir} does not exist`);
  fs.mkdirSync(options.work, { recursive: true });
  const executable = claudeDir();
  const home = prepareHome(options);
  let session = null, allOk = true;
  try {
    for (const [index, promptFile] of options.prompts.entries()) {
      const prompt = fs.readFileSync(promptFile, 'utf8');
      const tools = options.tools.split(',');
      const claudeArgs = ['-p', prompt, '--output-format', 'json', '--model', options.model, '--tools', tools.join(','), '--allowedTools', ...tools,
        '--permission-mode', 'acceptEdits', '--strict-mcp-config', ...options.read.flatMap((dir) => ['--add-dir', dir]),
        ...(session === null ? [] : ['--resume', session])];
      const started = Date.now();
      const run = spawnSync('bwrap', [...viewArgs(options, home, executable), executable, ...claudeArgs], {
        encoding: 'utf8', timeout: options.minutes * 60_000, killSignal: 'SIGTERM', maxBuffer: 64 * 1024 * 1024,
      });
      const ended = Date.now();
      let reply = null;
      try { reply = JSON.parse(run.stdout); } catch { reply = null; }
      const usageOf = reply?.usage ?? null;
      const tokens = usageOf === null ? null : {
        input: usageOf.input_tokens ?? 0, output: usageOf.output_tokens ?? 0,
        cacheCreation: usageOf.cache_creation_input_tokens ?? 0, cacheRead: usageOf.cache_read_input_tokens ?? 0,
      };
      const timedOut = run.error?.code === 'ETIMEDOUT' || run.signal === 'SIGTERM';
      const ok = !timedOut && run.status === 0 && reply !== null && reply.is_error === false && tokens !== null;
      const line = {
        session: options.name, turn: index + 1, promptFile: path.basename(promptFile), ok, timedOut,
        startedAt: new Date(started).toISOString(), endedAt: new Date(ended).toISOString(), wallSeconds: Math.round((ended - started) / 1000),
        toolDurationMs: reply?.duration_ms ?? null, modelTurns: reply?.num_turns ?? null, subtype: reply?.subtype ?? null,
        models: reply?.modelUsage ? Object.keys(reply.modelUsage).sort() : [], tokens,
        totalTokens: tokens === null ? null : tokens.input + tokens.output + tokens.cacheCreation + tokens.cacheRead,
        operatorMinutes: 0, operator: 'agent-started; no person attended the session',
        exit: run.status, stderrTail: ok ? '' : (run.stderr || '').slice(-400),
      };
      fs.appendFileSync(options.log, `${JSON.stringify(line)}\n`);
      process.stdout.write(`${options.name} turn ${index + 1}: ${ok ? 'ok' : 'FAILED'}, ${line.totalTokens ?? 'Unknown'} tokens, ${line.wallSeconds} s\n`);
      if (!ok) { allOk = false; break; }
      session = reply.session_id;
    }
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
  return allOk ? 0 : 1;
}

process.exit(main());
