#!/usr/bin/env node
// Run one benchmark session of protocol version 4 (docs/polaris-generation/BENCHMARK-v4.md; syzygy-5dhm.144) and record its usage.
// Version 3's runner (scripts/benchmark_session.mjs) stays as it was frozen; this one reads the version 4 templates and adds --keep.
//
//   node scripts/benchmark_session.mjs --name <session> --work <new dir> --read <path> [--read <path> ...] \
//       --turn <template>=<minutes> [--turn <template>=<minutes> ...] [--set NAME=value ...] [--keep <file>] --log <usage.jsonl>
//
// Each --turn names one frozen prompt template under docs/polaris-generation/benchmark-v4/ and that turn's wall-time limit. The runner
// fills the template's placeholders itself, from the --set values and `<PUBLIC_QUESTIONS>` from public-questions.txt, and refuses a
// template with a placeholder left unfilled. The second and later turns resume the same session. With --keep, a path relative to
// --work, the file there is copied after every turn that ended ok (after the credential purge) to `<work>.turn<n>-<basename>`, beside
// --work and outside it, and its SHA-256 is logged as `kept`; a missing file logs `kept: null`. This is how the plain arm's first-turn
// text, the sensitivity arm, is kept before the revision turn rewrites it.
//
// What the runner enforces:
// - the session runs `claude -p` under the protocol's model (claude-opus-5-5) inside a bubblewrap view that holds the system
//   directories read-only, the agent tool's own directory read-only, every --read path read-only at its own path, the session's --work
//   directory writable, and its private home; nothing else of this machine is in the view;
// - the tools are Read, Glob, Grep, Write and Edit and no other (no Bash, so no session runs observed code; no web tool, no subagent);
// - the private home holds a copy of the operator's agent-tool credentials (mode 0600). It lies outside --work and outside every --read
//   path, every tool is denied on it by path, it is deleted when the session ends, and after each turn every file under --work is
//   compared, in this process and without printing, with the credential's strings: a file that holds one is deleted and the session
//   fails;
// - --work must be new and must not lie inside a Git work tree, so no session output lands in a repository by itself.
// What it does not enforce: the network is left to the agent tool, as in a launched dossier run's views, and a session could reach the
// web through the agent tool's own fetches; nothing records that it did not.
//
// For every turn one JSON line goes to --log: the session and turn, the template and its SHA-256, the SHA-256 of the prompt sent, the
// tools, each model the tool reported with its four token counts, the total over every model, the tool's own duration and the wall
// time this script measured, the turn count, the error flag, and operator minutes (0: an agent started the session and no person
// attended it). The reply text of an ok turn is not logged. A turn that errs, passes its limit or leaves a credential string fails and
// stops the session. Exit 0 when every turn ended ok, 1 otherwise, 2 on bad arguments.
//
// A failed turn (syzygy-5dhm.147) is recorded as failed and says why, as far as the output shows it:
// - `ok: false`, the sandbox's exit code and signal (`exit`, `signal`: bubblewrap's process status, which passes the agent tool's exit
//   code on; a signal inside the sandbox shows as an exit code), the spawn error code if any (`spawnError`), and the agent tool's own
//   error flag (`isError`). A non-zero exit fails the turn whatever the reply says. [Inferred, from one probe with an unknown model]
//   `claude -p --output-format json` reports a refused turn with exit 1, `is_error: true` and the subtype `success`, and writes the
//   reason into the reply's `result` on stdout, not to stderr (which carried one tagged line). The subtype is the tool's own field,
//   copied as given; it never means the turn passed;
// - `cause`: `timed-out` (the turn's limit passed), `credential-copy-deleted`, `usage-limit` when stderr, or the result of a reply
//   flagged `is_error`, uses the agent tool's usage-limit wording (USAGE_LIMIT below), `no-reply` when stdout held no reply, else
//   `Unknown`. An ok turn has `cause: null`;
// - `resultTail`, `stderrTail`, and `stdoutTail` when stdout held no reply: the last 400 characters of each, screened before anything
//   is written: every credential string in its raw, JSON-escaped and percent-encoded forms, every run of 12 or more characters that is
//   part of a credential string, and every unbroken run of 32 or more token characters are replaced by a marker. The last also masks
//   long paths with no spaces, so a tail can lose diagnostic text; it never holds a credential;
// - `usage`: `counted` when the tool reported per-model usage, else `Unknown` with `usageUnknownReason`, and then `totalTokens: null`.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEMPLATES = path.join(ROOT, 'docs/polaris-generation/benchmark-v4');
const MODEL = 'claude-opus-5-5';
const TOOLS = ['Read', 'Glob', 'Grep', 'Write', 'Edit'];
const SYSTEM = ['/usr', '/etc', '/opt', '/run/systemd/resolve'];
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const TAIL = 400;
// The agent tool's own usage-limit wording, and the API's rate-limit error; never a bare "limit reached" (a context or output limit).
const USAGE_LIMIT = /\busage limit\b|\bhit your (?:usage )?limit\b|\b(?:5-hour|weekly) limit\b|\bout of extra usage\b|\brate[ _]limit(?:_error\b| reached\b| exceeded\b)/i;
const GRAM = 12;
// Screen this much of a text's end, so that a credential string straddling the tail's start is still seen whole.
const SCREEN_WINDOW = 8 * 1024;

/** Every GRAM-character piece of every credential string, in its raw, JSON-escaped and percent-encoded forms. */
function credentialGrams(strings) {
  const grams = new Set();
  const forms = new Set();
  for (const value of strings) {
    const raw = value.toString('utf8');
    for (const form of [raw, JSON.stringify(raw).slice(1, -1), encodeURIComponent(raw)]) forms.add(form);
  }
  for (const form of forms) for (let i = 0; i + GRAM <= form.length; i += 1) grams.add(form.slice(i, i + GRAM));
  return grams;
}

/** The last TAIL characters of text, screened (see the header); never the bytes it replaced. */
function screenedTail(text, grams) {
  const input = (typeof text === 'string' ? text : '').slice(-SCREEN_WINDOW);
  const masked = new Uint8Array(input.length);
  for (let i = 0; i + GRAM <= input.length; i += 1) if (grams.has(input.slice(i, i + GRAM))) masked.fill(1, i, i + GRAM);
  let out = '';
  for (let i = 0; i < input.length; i += 1) {
    if (!masked[i]) out += input[i];
    else if (i === 0 || !masked[i - 1]) out += '[withheld: credential string]';
  }
  out = out.replace(/[A-Za-z0-9_\-+/=.]{32,}/g, '[withheld: long token]');
  return out.slice(-TAIL);
}

/** Why a turn failed, as far as its output shows. */
function failureCause({ timedOut, purged, reply, stderr }) {
  if (timedOut) return 'timed-out';
  if (purged > 0) return 'credential-copy-deleted';
  const result = reply?.is_error === true && typeof reply.result === 'string' ? reply.result : '';
  if (USAGE_LIMIT.test(result) || USAGE_LIMIT.test(stderr ?? '')) return 'usage-limit';
  if (reply === null) return 'no-reply';
  return 'Unknown';
}

function usage(why) {
  process.stderr.write(`benchmark_session: ${why}\n`);
  process.exit(2);
}

function parse(argv) {
  const out = { read: [], turns: [], set: {} };
  for (let i = 0; i < argv.length; i += 2) {
    const [flag, value] = [argv[i], argv[i + 1]];
    if (value === undefined) usage(`${flag} needs a value`);
    if (flag === '--read') out.read.push(path.resolve(value));
    else if (flag === '--turn') {
      const [template, minutes] = value.split('=');
      if (!/^[a-z-]+\.txt$/.test(template ?? '') || !(Number(minutes) > 0)) usage(`--turn takes <template>.txt=<minutes>, not ${value}`);
      out.turns.push({ template, minutes: Number(minutes) });
    } else if (flag === '--set') {
      const at = value.indexOf('=');
      if (!/^[A-Z_]+$/.test(value.slice(0, at))) usage(`--set takes NAME=value, not ${value}`);
      out.set[value.slice(0, at)] = value.slice(at + 1);
    } else if (flag === '--keep') {
      if (path.isAbsolute(value) || value.split('/').includes('..')) usage('--keep is a path inside --work');
      out.keep = value;
    } else if (['--name', '--work', '--log'].includes(flag)) out[flag.slice(2)] = value;
    else usage(`unknown flag ${flag}`);
  }
  for (const key of ['name', 'work', 'log']) if (out[key] === undefined) usage(`--${key} is required`);
  if (out.turns.length === 0) usage('at least one --turn');
  out.work = path.resolve(out.work);
  return out;
}

function fill(template, set) {
  const bytes = fs.readFileSync(path.join(TEMPLATES, template));
  const values = { ...set, PUBLIC_QUESTIONS: fs.readFileSync(path.join(TEMPLATES, 'public-questions.txt'), 'utf8').replace(/\n+$/, '') };
  const text = bytes.toString('utf8').replace(/<([A-Z_]+)>/g, (whole, name) => (name in values ? values[name] : whole));
  const left = text.match(/<[A-Z_]+>/g);
  if (left) usage(`${template}: unfilled ${[...new Set(left)].join(', ')}`);
  return { text, templateSha256: sha256(bytes), promptSha256: sha256(Buffer.from(text, 'utf8')) };
}

function insideGitWorkTree(dir) {
  const probe = spawnSync('git', ['-C', dir, 'rev-parse', '--is-inside-work-tree'], { encoding: 'utf8' });
  return probe.status === 0 && probe.stdout.trim() === 'true';
}

function claudeExecutable() {
  const which = spawnSync('sh', ['-c', 'command -v claude'], { encoding: 'utf8' });
  if (which.status !== 0) usage('claude is not on PATH');
  return fs.realpathSync(which.stdout.trim());
}

function credentialStrings(file) {
  const out = [];
  const walk = (value) => {
    if (typeof value === 'string' && value.length >= 20) out.push(Buffer.from(value, 'utf8'));
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value !== null && typeof value === 'object') Object.values(value).forEach(walk);
  };
  walk(JSON.parse(fs.readFileSync(file, 'utf8')));
  return out;
}

/** Delete every file under dir that holds one of the strings; return how many were deleted. Prints nothing of their content. */
function purgeCredentialCopies(dir, strings) {
  let deleted = 0;
  const walk = (at) => {
    for (const entry of fs.readdirSync(at, { withFileTypes: true })) {
      const full = path.join(at, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && strings.some((value) => fs.readFileSync(full).includes(value))) { fs.rmSync(full); deleted += 1; }
    }
  };
  walk(dir);
  return deleted;
}

function viewArgs(options, home, executable) {
  const args = ['--unshare-all', '--share-net', '--die-with-parent', '--clearenv', '--dev', '/dev', '--proc', '/proc', '--tmpfs', '/tmp',
    '--symlink', 'usr/bin', '/bin', '--symlink', 'usr/lib', '/lib', '--symlink', 'usr/lib64', '/lib64', '--symlink', 'usr/sbin', '/sbin'];
  for (const dir of SYSTEM) args.push('--ro-bind-try', dir, dir);
  args.push('--ro-bind', path.dirname(executable), path.dirname(executable));
  for (const dir of options.read) args.push('--ro-bind', dir, dir);
  args.push('--bind', options.work, options.work, '--bind', home, home);
  const env = { HOME: home, CLAUDE_CONFIG_DIR: path.join(home, '.claude'), PATH: '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8', TERM: 'dumb' };
  for (const [key, value] of Object.entries(env)) args.push('--setenv', key, value);
  args.push('--chdir', options.work);
  return args;
}

function prepareHome(options, credentials) {
  const home = `${options.work}.home`;
  if (fs.existsSync(home)) usage(`${home} already exists`);
  const config = path.join(home, '.claude');
  fs.mkdirSync(config, { recursive: true, mode: 0o700 });
  fs.chmodSync(home, 0o700);
  fs.copyFileSync(credentials, path.join(config, '.credentials.json'));
  fs.chmodSync(path.join(config, '.credentials.json'), 0o600);
  const trusted = { hasTrustDialogAccepted: true, hasCompletedProjectOnboarding: true };
  const projects = Object.fromEntries([options.work, ...options.read].map((dir) => [dir, trusted]));
  fs.writeFileSync(path.join(config, '.claude.json'), JSON.stringify({ hasCompletedOnboarding: true, theme: 'dark', projects }), { mode: 0o600 });
  return home;
}

function main() {
  const options = parse(process.argv.slice(2));
  const prompts = options.turns.map((turn) => ({ ...turn, ...fill(turn.template, options.set) }));
  if (fs.existsSync(options.work)) usage(`${options.work} already exists; a session starts in a new directory`);
  for (const dir of options.read) if (!fs.existsSync(dir)) usage(`--read ${dir} does not exist`);
  const parent = path.dirname(options.work);
  if (!fs.existsSync(parent)) usage(`${parent} does not exist`);
  if (insideGitWorkTree(parent)) usage(`${options.work} lies inside a Git work tree; session output never lands in a repository by itself`);
  const credentials = path.join(os.homedir(), '.claude', '.credentials.json');
  if (!fs.existsSync(credentials)) usage('no agent-tool credentials to copy');
  const strings = credentialStrings(credentials);
  const grams = credentialGrams(strings);
  fs.mkdirSync(options.work);
  const executable = claudeExecutable();
  const home = prepareHome(options, credentials);
  const denied = TOOLS.map((tool) => `${tool}(/${home}/**)`);
  let session = null, allOk = true;
  try {
    for (const [index, prompt] of prompts.entries()) {
      const claudeArgs = ['-p', prompt.text, '--output-format', 'json', '--model', MODEL, '--tools', TOOLS.join(','), '--allowedTools', ...TOOLS,
        '--disallowedTools', ...denied, '--permission-mode', 'acceptEdits', '--strict-mcp-config', ...options.read.flatMap((dir) => ['--add-dir', dir]),
        ...(session === null ? [] : ['--resume', session])];
      const started = Date.now();
      const run = spawnSync('bwrap', [...viewArgs(options, home, executable), executable, ...claudeArgs], {
        encoding: 'utf8', timeout: prompt.minutes * 60_000, killSignal: 'SIGTERM', maxBuffer: 64 * 1024 * 1024,
      });
      const ended = Date.now();
      let reply = null;
      try { reply = JSON.parse(run.stdout); } catch { reply = null; }
      const perModel = {};
      for (const [model, use] of Object.entries(reply?.modelUsage ?? {})) {
        perModel[model] = { input: use.inputTokens ?? 0, output: use.outputTokens ?? 0, cacheCreation: use.cacheCreationInputTokens ?? 0, cacheRead: use.cacheReadInputTokens ?? 0 };
      }
      const models = Object.keys(perModel).sort();
      const total = models.length === 0 ? null : models.reduce((sum, model) => sum + Object.values(perModel[model]).reduce((a, b) => a + b, 0), 0);
      const purged = purgeCredentialCopies(options.work, strings);
      const timedOut = run.error?.code === 'ETIMEDOUT';
      const ok = !timedOut && purged === 0 && run.status === 0 && reply !== null && reply.is_error === false && total !== null;
      let kept;
      if (ok && options.keep !== undefined) {
        const source = path.join(options.work, options.keep);
        if (fs.existsSync(source) && fs.lstatSync(source).isFile()) {
          const target = `${options.work}.turn${index + 1}-${path.basename(options.keep)}`;
          fs.copyFileSync(source, target, fs.constants.COPYFILE_EXCL);
          kept = { path: path.basename(target), sha256: sha256(fs.readFileSync(target)) };
        } else kept = null;
      }
      const line = {
        session: options.name, turn: index + 1, template: prompt.template, templateSha256: prompt.templateSha256, promptSha256: prompt.promptSha256,
        limitMinutes: prompt.minutes, ok, cause: ok ? null : failureCause({ timedOut, purged, reply, stderr: run.stderr }),
        ...(kept === undefined ? {} : { kept }), timedOut, credentialCopiesDeleted: purged, tools: TOOLS, requestedModel: MODEL, models, perModel,
        usage: total === null ? 'Unknown' : 'counted', ...(total === null ? { usageUnknownReason: 'the agent tool reported no per-model usage' } : {}), totalTokens: total,
        startedAt: new Date(started).toISOString(), endedAt: new Date(ended).toISOString(), wallSeconds: Math.round((ended - started) / 1000),
        toolDurationMs: reply?.duration_ms ?? null, modelTurns: reply?.num_turns ?? null, subtype: reply?.subtype ?? null,
        operatorMinutes: 0, operator: 'agent-started; no person attended the session',
        exit: run.status, signal: run.signal ?? null, spawnError: run.error?.code ?? null, isError: typeof reply?.is_error === 'boolean' ? reply.is_error : null,
        resultTail: ok ? '' : screenedTail(reply?.result, grams), stderrTail: ok ? '' : screenedTail(run.stderr, grams),
        ...(!ok && reply === null ? { stdoutTail: screenedTail(run.stdout, grams) } : {}),
      };
      fs.appendFileSync(options.log, `${JSON.stringify(line)}\n`);
      process.stdout.write(`${options.name} turn ${index + 1}: ${ok ? 'ok' : `FAILED (exit ${run.status ?? run.signal}, cause ${line.cause})`}, ${total ?? 'Unknown'} tokens, ${line.wallSeconds} s${purged > 0 ? `, ${purged} credential cop(ies) deleted` : ''}\n`);
      if (!ok) { allOk = false; break; }
      session = reply.session_id;
    }
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
  return allOk ? 0 : 1;
}

process.exit(main());
