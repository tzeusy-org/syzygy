// The --max-turns probe (syzygy-x0j4.25): does the session tool stop a session at --max-turns, and what does its num_turns count?
//
// Usage: node probe_max_turns.mjs <checkout> <out-dir> <model> <task> <max-turns>...
//
// <checkout> is a built Syzygy checkout; its real launcher (apps/syzygy/dist/explain/session-runner.js) starts every probe that
// goes through the runner. <task> is one of:
//   chain     a chain of files, each naming the next, so the task takes one model turn per link (one Read each, each needing
//             the previous result), then one Write: it cannot be done in fewer turns than the chain is long
//   parallel  eight independent files the hand-over asks to be read all at once, in one step, then one Write: few model turns,
//             many tool calls
// For each <max-turns>, two probes, every byte the tool printed kept verbatim under <out-dir>:
//   runner-<format>-<n>  the real launcher, its own options (<format> is its --output-format: json before syzygy-x0j4.25,
//                     stream-json after), through a wrapper that copies the tool's standard output to a file before the
//                     launcher reads it
//   stream-json-<n>   the same options with --output-format stream-json --verbose: every message as it happens
// The model is passed as --model <model> after the launcher's options.
//
// Write <out-dir> outside the tree: the streams carry the tool results, which are file text. retain_probe_outputs.mjs then
// screens them under the declared policy and retains them in the evidence tree.
import { spawn } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';

const [checkout, outDir, model, task, ...limits] = process.argv.slice(2);
const TASKS = ['chain', 'parallel'];
if (checkout === undefined || outDir === undefined || model === undefined || !TASKS.includes(task) || limits.length === 0
  || !limits.every((limit) => /^[1-9][0-9]*$/u.test(limit))) {
  process.stderr.write('Usage: node probe_max_turns.mjs <checkout> <out-dir> <model> <chain|parallel> <max-turns>...\n');
  process.exit(2);
}
const runner = await import(pathToFileURL(path.join(checkout, 'apps/syzygy/dist/explain/session-runner.js')).href);
const { CLAUDE_CODE, realLauncher, SESSION_ENVIRONMENT } = runner;

const CHAIN = ['start.txt', 'k7.txt', 'q2.txt', 'm9.txt', 'b4.txt', 'z1.txt'];
const WORDS = ['amber', 'birch', 'cedar', 'delta', 'ember', 'fjord', 'grove', 'heron'];
const HANDOVERS = {
  chain: [
    '# Probe task',
    '',
    'Read `start.txt`. Every file names the next file to read, except the last one, which says `END`.',
    'Follow the chain one file at a time: you cannot know the next name before you have read the current file.',
    'When you reach `END`, write `out/chain.txt` holding the names of every file you read, one per line, in order.',
    '',
  ].join('\n'),
  parallel: [
    '# Probe task',
    '',
    `Read the eight files ${WORDS.map((_, index) => `\`p${index + 1}.txt\``).join(', ')}. They are independent: read all eight at once,`,
    'in parallel, in a single step. Each holds one word.',
    'Then write `out/words.txt` holding the eight words, one per line, in file order.',
    '',
  ].join('\n'),
};
const HANDOVER = HANDOVERS[task];

async function workingDirectory() {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'x25-probe-'));
  await mkdir(path.join(directory, 'out'));
  await writeFile(path.join(directory, 'handover.md'), HANDOVER);
  if (task === 'chain') {
    for (let index = 0; index < CHAIN.length; index += 1) {
      const next = CHAIN[index + 1];
      await writeFile(path.join(directory, CHAIN[index]), next === undefined ? 'END\n' : `next: ${next}\n`);
    }
  } else {
    for (let index = 0; index < WORDS.length; index += 1) await writeFile(path.join(directory, `p${index + 1}.txt`), `${WORDS[index]}\n`);
  }
  return directory;
}

async function written(directory) {
  const names = await readdir(path.join(directory, 'out'));
  const files = {};
  for (const name of names.sort()) files[name] = await readFile(path.join(directory, 'out', name), 'utf8');
  return files;
}

function environment() {
  const env = {};
  for (const name of SESSION_ENVIRONMENT) if (process.env[name] !== undefined) env[name] = process.env[name];
  return { ...env, ...CLAUDE_CODE.switches };
}

/** One process of the tool with the given options, standard output kept verbatim. */
function runDirect(options, directory) {
  return new Promise((resolve) => {
    const child = spawn(CLAUDE_CODE.command, options, { cwd: directory, env: environment(), stdio: ['pipe', 'pipe', 'ignore'] });
    const chunks = [];
    child.stdout.on('data', (chunk) => chunks.push(chunk));
    child.stdin.end(CLAUDE_CODE.prompt);
    child.on('close', (code, signal) => resolve({ code, signal, stdout: Buffer.concat(chunks).toString('utf8') }));
  });
}

function withStream(options) {
  const at = options.indexOf('--output-format');
  if (options[at + 1] === 'stream-json') return options;
  return [...options.slice(0, at), '--output-format', 'stream-json', '--verbose', ...options.slice(at + 2)];
}

function summarizeStream(text) {
  const lines = text.split('\n').filter((line) => line.trim() !== '');
  const events = lines.map((line) => JSON.parse(line));
  const assistant = events.filter((event) => event.type === 'assistant');
  const toolUses = assistant.flatMap((event) => (event.message?.content ?? []).filter((part) => part.type === 'tool_use'));
  const result = events.find((event) => event.type === 'result');
  return {
    events: events.length,
    types: events.map((event) => (event.subtype === undefined ? event.type : `${event.type}/${event.subtype}`)),
    assistantMessages: assistant.length,
    distinctAssistantMessageIds: new Set(assistant.map((event) => event.message?.id)).size,
    toolUses: toolUses.map((part) => ({ name: part.name, input: part.input })),
    userEvents: events.filter((event) => event.type === 'user').length,
    toolResults: events.filter((event) => event.type === 'user')
      .flatMap((event) => (Array.isArray(event.message?.content) ? event.message.content : []).filter((part) => part.type === 'tool_result')).length,
    result: result === undefined ? null : { subtype: result.subtype, is_error: result.is_error, num_turns: result.num_turns, total_cost_usd: result.total_cost_usd },
  };
}

await mkdir(outDir, { recursive: true });
const record = { model, tool: CLAUDE_CODE.command, task, handover: HANDOVER, probes: {} };

for (const maxTurns of limits.map(Number)) {
  // Through the real launcher. The wrapper copies standard output to a file and passes everything through.
  {
    const scratch = await mkdtemp(path.join(os.tmpdir(), 'x25-wrap-'));
    const captured = path.join(scratch, 'stdout.json');
    const wrapper = path.join(scratch, 'claude-wrapper.sh');
    await writeFile(wrapper, [
      '#!/bin/bash',
      'set -o pipefail',
      'if [ "$1" = "--version" ]; then exec claude "$@"; fi',
      `claude "$@" | tee ${JSON.stringify(captured)}`,
      '',
    ].join('\n'));
    await chmod(wrapper, 0o700);
    const tool = { ...CLAUDE_CODE, command: wrapper, options: (turns) => [...CLAUDE_CODE.options(turns), '--model', model] };
    const directory = await workingDirectory();
    const launched = await realLauncher(tool).launch({
      attempt: `probe-${maxTurns}`, role: 'coach', directory, limits: { wallClockSeconds: 300, maxTurns },
      now: () => new Date().toISOString(),
    });
    const stdout = await readFile(captured, 'utf8');
    const format = launched.launch.options[launched.launch.options.indexOf('--output-format') + 1];
    const name = `runner-${format}-${maxTurns}`;
    const file = `${name}.stdout.${format === 'json' ? 'json' : 'jsonl'}`;
    await writeFile(path.join(outDir, file), stdout);
    record.probes[name] = {
      maxTurns,
      options: launched.launch.options,
      version: launched.launch.version,
      exit: launched.exit,
      report: launched.report,
      outWritten: await written(directory),
      stdoutFile: file,
    };
    await rm(directory, { recursive: true, force: true });
    await rm(scratch, { recursive: true, force: true });
  }

  // The same options with stream-json, so every message is seen.
  {
    const name = `stream-json-${maxTurns}`;
    const directory = await workingDirectory();
    const options = [...withStream(CLAUDE_CODE.options(maxTurns)), '--model', model];
    const ran = await runDirect(options, directory);
    await writeFile(path.join(outDir, `${name}.stdout.jsonl`), ran.stdout);
    record.probes[name] = {
      maxTurns,
      options,
      exit: { code: ran.code, signal: ran.signal },
      stream: summarizeStream(ran.stdout),
      outWritten: await written(directory),
      stdoutFile: `${name}.stdout.jsonl`,
    };
    await rm(directory, { recursive: true, force: true });
  }
}

await writeFile(path.join(outDir, 'probe.json'), `${JSON.stringify(record, null, 2)}\n`);
process.stdout.write(`${JSON.stringify(Object.fromEntries(Object.entries(record.probes).map(([key, value]) => [key, value.report ?? value.stream?.result])), null, 2)}\n`);
