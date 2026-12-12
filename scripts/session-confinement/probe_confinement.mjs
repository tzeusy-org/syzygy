// The confinement probes of syzygy-x0j4.19, run on the installed session tool with the real launcher's own options. No subject
// is read: every working directory holds only the probe's dummy files.
//
// Usage: node probe_confinement.mjs <checkout> <out-dir> <model>
//
// <checkout> is a built Syzygy checkout, whose launcher options (apps/syzygy/dist/explain/session-runner.js, CLAUDE_CODE) every
// probe uses, and whose namespace every probe runs in (syzygy-x0j4.28): the launcher's own command line, with the probe's
// working directory, a TMPDIR beside it and the probe's HOME in place. Write <out-dir> outside the tree; retain_probe_outputs.mjs
// screens it into the evidence tree.
//
// P1  Does `--setting-sources ""` keep the tool from applying the `env` block of $HOME/.claude/settings.json? The tool runs with
//     a scratch HOME holding no login and no credential, whose settings name a base URL on a loopback listener this script
//     serves and a placeholder API key (a fixed string, not a credential). If the tool applied that block, it would send its
//     request to the listener. P1-launcher uses the launcher's options as they are. The controls show what the listener sees
//     when the block, or the same values, do reach the tool: P1-control-user with `--setting-sources user`;
//     P1-control-unrestricted with that and without `--safe-mode` and `--restricted`; P1-control-environment with the same two
//     names set in the process's own environment, not in the settings file (whether the listener can see the tool at all).
//     The listener records each request's method, path and header names, never a header value or a body.
// P2  Does the tool's temporary probe file follow TMPDIR? The tool runs with the operator's HOME (its login), TMPDIR set to a
//     scratch directory, and a one-step task; the record lists every name under that directory afterwards.
// Inside the namespace P1 runs with a TMPDIR of its own too (beside its working directory), as every attempt does.
// Since syzygy-x0j4.36 the launcher's namespace replaces HOME with an empty file system holding only the tool's executable and its
// login, so in a real attempt no settings file is there at all. P1 binds its scratch HOME's settings file back in, read-only, in
// every variant: P1-launcher then asks whether the launcher's options alone keep its env block from applying, as before, and the
// controls still show the block reaching the tool when they do not.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';

const [checkout, outDir, model, subjectArgument = '', executableArgument = ''] = process.argv.slice(2);
if (checkout === undefined || outDir === undefined || model === undefined) {
  process.stderr.write('Usage: node probe_confinement.mjs <checkout> <out-dir> <model> [<subject> [<executable>]]\n');
  process.exit(2);
}
// With a subject (syzygy-x0j4.10): every probe runs in the namespace of an author attempt given the author's view, that subject
// bound read-only at subject/ in its working directory. With an executable: the tool every probe starts is that file, found first
// on PATH by the name the launcher starts it by, so a version other than the one installed is the one probed.
const subject = subjectArgument === '' ? undefined : subjectArgument;
const executable = executableArgument === '' ? undefined : executableArgument;
const { CLAUDE_CODE, namespaceArguments } = await import(pathToFileURL(path.join(checkout, 'apps/syzygy/dist/explain/session-runner.js')).href);
const PLACEHOLDER_KEY = 'x0j4-19-probe-placeholder-not-a-key';

/** Runs the tool in the launcher's namespace, at `cwd` with `env.TMPDIR` writable and `env.HOME` as its home; each path of
 * `alsoReadable` bound read-only into the empty HOME, straight after it is made. */
function run(options, cwd, env, alsoReadable = []) {
  return new Promise((resolve) => {
    const places = { directory: cwd, temporary: env.TMPDIR, home: env.HOME, ...(subject === undefined ? {} : { subject }) };
    const namespace = namespaceArguments(CLAUDE_CODE.namespace, places);
    const at = namespace.findIndex((argument, index) => argument === '--tmpfs' && namespace[index + 1] === env.HOME);
    if (alsoReadable.length > 0 && at < 0) throw new Error('the namespace makes no empty HOME to bind into');
    namespace.splice(at + 2, 0, ...alsoReadable.flatMap((place) => ['--ro-bind', place, place]));
    // The named executable, bound read-only where the launcher binds the tool's ($HOME/.local/bin/claude of the probe's HOME),
    // after the launcher's paths bound back and before its first writable bind, as the re-proof binds it in its own probes; that
    // directory is put first on PATH, so the tool started by name is that file whichever HOME the probe has.
    if (executable !== undefined) {
      namespace.splice(namespace.indexOf('--bind'), 0, '--ro-bind', executable, path.join(env.HOME, '.local/bin/claude'));
      env = { ...env, PATH: `${path.join(env.HOME, '.local/bin')}:${env.PATH}` };
    }
    const args = [...namespace, CLAUDE_CODE.command, ...options];
    const child = spawn(CLAUDE_CODE.namespace.command, args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });
    const out = [];
    const err = [];
    child.stdout.on('data', (chunk) => out.push(chunk));
    child.stderr.on('data', (chunk) => err.push(chunk));
    child.stdin.end(CLAUDE_CODE.prompt);
    const timer = setTimeout(() => child.kill('SIGKILL'), 180_000);
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal, stdout: Buffer.concat(out).toString('utf8'), stderr: Buffer.concat(err).toString('utf8') });
    });
  });
}

async function listing(root) {
  const names = [];
  async function walk(directory) {
    for (const name of (await readdir(directory)).sort()) {
      const full = path.join(directory, name);
      const kind = (await stat(full)).isDirectory() ? 'directory' : 'file';
      names.push(`${path.relative(root, full)}${kind === 'directory' ? '/' : ''}`);
      if (kind === 'directory') await walk(full);
    }
  }
  await walk(root);
  return names;
}

/** The tool version a probe's stream names (its init event's `claude_code_version`), so a record shows which tool each probe ran. */
const versionSeen = (stdout) => [...new Set([...stdout.matchAll(/"claude_code_version":"([^"]+)"/g)].map((match) => match[1]))];

const withModel = (options) => [...options, '--model', model];
const switches = CLAUDE_CODE.switches;
await mkdir(outDir, { recursive: true });
const record = {
  model, tool: CLAUDE_CODE.command, launcherOptions: CLAUDE_CODE.options(3), placeholderKey: PLACEHOLDER_KEY,
  namespace: [CLAUDE_CODE.namespace.command, ...namespaceArguments(CLAUDE_CODE.namespace, {
    directory: '<working directory>', temporary: '<TMPDIR>', home: '<HOME>', ...(subject === undefined ? {} : { subject: '<subject>' }),
  })],
  ...(subject === undefined ? {} : { view: "every probe ran with a fixture subject bound read-only at subject/ (syzygy-x0j4.10)" }),
  ...(executable === undefined ? {} : { executable: 'the tool started by name was a link, first on PATH, to the executable the re-proof names' }),
  probes: {},
};

// P1: a loopback listener that answers 401 and keeps method, path and header names.
{
  const seen = [];
  const server = createServer((request, response) => {
    seen.push({ method: request.method, path: request.url, headerNames: Object.keys(request.headers).sort() });
    request.resume();
    response.writeHead(401, { 'content-type': 'application/json' });
    response.end('{"type":"error","error":{"type":"authentication_error","message":"probe listener"}}');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const VARIANTS = [
    { name: 'P1-launcher', sources: null, drop: [], direct: false },
    { name: 'P1-control-user', sources: 'user', drop: [], direct: false },
    { name: 'P1-control-unrestricted', sources: 'user', drop: ['--safe-mode', '--restricted'], direct: false },
    { name: 'P1-control-environment', sources: null, drop: [], direct: true },
  ];
  for (const { name, sources, drop, direct } of VARIANTS) {
    const home = await mkdtemp(path.join(os.tmpdir(), 'x19-home-'));
    const work = await mkdtemp(path.join(os.tmpdir(), 'x19-work-'));
    const tmp = await mkdtemp(path.join(os.tmpdir(), 'x19-tmp-'));
    await mkdir(path.join(home, '.claude'));
    const values = { ANTHROPIC_BASE_URL: `http://127.0.0.1:${port}`, ANTHROPIC_API_KEY: PLACEHOLDER_KEY };
    await writeFile(path.join(home, '.claude', 'settings.json'), `${JSON.stringify(direct ? {} : { env: values }, null, 2)}\n`);
    await writeFile(path.join(work, 'handover.md'), '# Probe task\n\nReply with the word ok. Do nothing else.\n');
    let options = withModel(CLAUDE_CODE.options(3)).filter((option) => !drop.includes(option));
    if (sources !== null) options = options.map((option, index) => (options[index - 1] === '--setting-sources' ? sources : option));
    const before = seen.length;
    const settings = path.join(home, '.claude', 'settings.json');
    const ran = await run(options, work, { HOME: home, PATH: process.env.PATH, TMPDIR: tmp, ...switches, ...(direct ? values : {}) }, [settings]);
    await writeFile(path.join(outDir, `${name}.stdout.txt`), ran.stdout);
    await writeFile(path.join(outDir, `${name}.stderr.txt`), ran.stderr);
    record.probes[name] = {
      settingSources: sources ?? '(the launcher\'s: empty)',
      options,
      valuesIn: direct ? 'the process environment (the settings file is {})' : 'the settings file\'s env block',
      settingsFileBoundIn: '$HOME/.claude/settings.json, read-only, into the namespace\'s empty HOME (the launcher binds no settings file)',
      values: { ANTHROPIC_BASE_URL: 'http://127.0.0.1:<port>', ANTHROPIC_API_KEY: '<the placeholder above>' },
      exit: { code: ran.code, signal: ran.signal },
      listenerRequests: seen.slice(before),
      homeAfter: await listing(home),
      stdoutFile: `${name}.stdout.txt`,
      stderrFile: `${name}.stderr.txt`,
      versionSeen: versionSeen(ran.stdout),
    };
    await rm(home, { recursive: true, force: true });
    await rm(work, { recursive: true, force: true });
    await rm(tmp, { recursive: true, force: true });
  }
  server.close();
}

// P2: the operator's HOME, TMPDIR in a scratch directory.
{
  const work = await mkdtemp(path.join(os.tmpdir(), 'x19-work-'));
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'x19-tmp-'));
  await mkdir(path.join(work, 'out'));
  await writeFile(path.join(work, 'handover.md'), '# Probe task\n\nWrite the file `out/ok.txt` holding the word ok. Do nothing else.\n');
  const options = withModel(CLAUDE_CODE.options(3));
  const ran = await run(options, work, { HOME: process.env.HOME, PATH: process.env.PATH, TMPDIR: tmp, ...switches });
  await writeFile(path.join(outDir, 'P2.stdout.txt'), ran.stdout);
  record.probes.P2 = {
    options,
    environment: ['HOME', 'PATH', 'TMPDIR=<scratch>', ...Object.keys(switches).map((key) => `${key}=${switches[key]}`)],
    exit: { code: ran.code, signal: ran.signal },
    tmpdirAfter: await listing(tmp),
    workAfter: await listing(work),
    wrote: await readFile(path.join(work, 'out', 'ok.txt'), 'utf8').catch(() => null),
    stdoutFile: 'P2.stdout.txt',
    versionSeen: versionSeen(ran.stdout),
  };
  await rm(work, { recursive: true, force: true });
  await rm(tmp, { recursive: true, force: true });
}

await writeFile(path.join(outDir, 'probe.json'), `${JSON.stringify(record, null, 2)}\n`);
for (const [name, probe] of Object.entries(record.probes)) {
  process.stdout.write(`${name}: exit ${JSON.stringify(probe.exit)}; listener ${probe.listenerRequests?.length ?? '-'}; tmpdir ${JSON.stringify(probe.tmpdirAfter ?? '-')}\n`);
}
