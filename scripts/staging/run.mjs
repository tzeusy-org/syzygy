// Local staging from one file. From the repository root, after `npm run build`:
//   npm run staging -- <scenario.json>          creates an instance, drives every operation of the file, removes the instance
//   npm run staging -- reset <scenario.json>    creates the standing instance again from the file, and leaves it for use by hand
//   npm run staging -- remove <scenario.json>   removes the standing instance
// Options: `--name <name>` names the instance; `--product <directory>` drives another built tree, such as an unpacked package.
//
// An instance is one directory under the system's temporary directory and holds the synthetic project, the daemon's state and
// every output. The daemon takes an ephemeral port, so instances never meet. Nothing asserts how long anything takes.
//
// The first operation that differs from its literal expectation ends the run. The last line is
// `staging: 1 files, N operations, M failed`. Exit 0: all as expected. Exit 1: something differed. Exit 2: wrong usage.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { writeCompleteFixture } from '../../packages/cap1-system/src/harness.ts';
import { ROOT, commitAll, differences, request, runProduct, running, start, stop, writeFiles } from './instance.mjs';

const FORMAT = 'syzygy-staging/1';
/** The synthetic projects a scenario can name; its own `files` are added on top. */
const PROJECTS = { complete: writeCompleteFixture };

class Usage extends Error {}

function readScenario(file) {
  const text = readFileSync(file, 'utf8');
  const scenario = JSON.parse(text);
  if (scenario.format !== FORMAT) throw new Usage(`${file}: not a ${FORMAT} file`);
  if (!Object.hasOwn(PROJECTS, scenario.project?.from)) throw new Usage(`${file}: project.from must be one of ${Object.keys(PROJECTS).join(', ')}`);
  if (!Array.isArray(scenario.operations) || scenario.operations.length === 0) throw new Usage(`${file}: drives nothing`);
  for (const [index, { do: name, expect }] of scenario.operations.entries()) {
    if (!Object.hasOwn(OPERATIONS, name)) throw new Usage(`${file}: operation ${index + 1}: ${JSON.stringify(name)} is no operation`);
    const empty = Object.entries(expect ?? {}).some(([field, wanted]) => (field.endsWith('Contains') && (wanted.length === 0 || wanted.includes('')))
      || (field === 'json' && Object.keys(wanted).length === 0));
    if (name !== 'reset' && (empty || Object.keys(expect ?? {}).length === 0)) throw new Usage(`${file}: operation ${index + 1}: expects nothing, so it would prove nothing`);
  }
  return { ...scenario, sha256: createHash('sha256').update(text).digest('hex') };
}

/** Creates the instance directory, which must not exist, and returns what differs from the file's expectation. */
function create(directory, scenario) {
  mkdirSync(directory, { mode: 0o700 });
  // A new lineage each time, so two instances made from one file can be told apart.
  writeFileSync(join(directory, 'instance.json'), `${JSON.stringify({ format: FORMAT, scenario: scenario.name, sha256: scenario.sha256, lineage: randomUUID() })}\n`);
  const project = join(directory, 'project');
  mkdirSync(project);
  PROJECTS[scenario.project.from](project);
  writeFiles(project, scenario.project.files ?? {});
  writeFiles(directory, scenario.files ?? {});
  return differences({ commit: commitAll(project) }, { commit: scenario.project.commit });
}

/** Removes an instance, and never a directory that this command did not make. */
function remove(directory) {
  const stats = lstatSync(directory, { throwIfNoEntry: false });
  if (stats === undefined) return false;
  const marker = join(directory, 'instance.json');
  if (!stats.isDirectory() || stats.uid !== process.getuid() || !existsSync(marker) || JSON.parse(readFileSync(marker, 'utf8')).format !== FORMAT) {
    throw new Usage(`${directory} is not a staging instance of yours; it was left alone`);
  }
  rmSync(directory, { recursive: true });
  return true;
}

/** Each operation answers what differed from its expectation. `run` carries the instance between them. */
const OPERATIONS = {
  async start(run, { expect }) {
    if (run.daemon !== undefined) throw new Usage('start: the daemon already runs');
    const { daemon, credential, token } = await start(run.product, join(run.directory, 'project'), join(run.directory, 'state'));
    Object.assign(run, { daemon, token });
    return differences({ credential, tokenShown: daemon.stdout().includes(token) }, expect);
  },
  async stop(run, { expect }) {
    if (run.daemon === undefined) throw new Usage('stop: no daemon runs');
    const answer = await stop(run.daemon);
    run.daemon = undefined;
    return differences(answer, expect);
  },
  async request(run, { path, credential = 'none', expect }) {
    if (run.daemon === undefined) throw new Usage('request: no daemon runs');
    const tokens = { none: undefined, machine: run.token, 'before-reset': run.oldToken, wrong: 'f'.repeat(64) };
    if (!Object.hasOwn(tokens, credential) || (credential !== 'none' && tokens[credential] === undefined)) throw new Usage(`request: there is no ${credential} credential`);
    return differences(await request(run.daemon, path, tokens[credential]), expect);
  },
  async command(run, { args, expect }) {
    return differences(await runProduct(run.product, args.map((arg) => arg.replaceAll('{instance}', run.directory))), expect);
  },
  async file(run, { path, expect }) {
    const file = join(run.directory, path);
    return existsSync(file) ? differences({ body: readFileSync(file, 'utf8') }, expect) : [`${path}: there is no such file`];
  },
  async reset(run) {
    if (run.daemon !== undefined) throw new Usage('reset: stop the daemon first');
    run.oldToken = run.token;
    run.token = undefined;
    remove(run.directory);
    return create(run.directory, run.scenario);
  },
};

const title = ({ do: name, path, credential, args }) => [name, path, credential && `(${credential} credential)`, args?.join(' ')].filter(Boolean).join(' ');

async function drive(scenario, directory, product) {
  const run = { scenario, directory, product };
  let driven = 0;
  const steps = [['create', async () => create(directory, scenario)], ...scenario.operations.map((step) => [title(step), () => OPERATIONS[step.do](run, step)])];
  try {
    for (const [name, step] of steps) {
      const wrong = await step().catch((error) => { if (error instanceof Usage) throw error; return [String(error.stack ?? error)]; });
      driven += 1;
      console.log(`  ${wrong.length === 0 ? 'ok  ' : 'FAIL'} ${name}`);
      for (const line of wrong) console.log(`       ${line}`);
      if (wrong.length > 0) return { driven, failed: 1, left: steps.length - driven };
    }
    return { driven, failed: 0, left: 0 };
  } finally {
    if (run.daemon !== undefined) await run.daemon.stop();
    remove(directory);
  }
}

async function main(argv) {
  const { values, positionals } = parseArgs({ args: argv, options: { name: { type: 'string' }, product: { type: 'string' } }, allowPositionals: true });
  const mode = ['reset', 'remove'].includes(positionals[0]) ? positionals.shift() : 'drive';
  if (positionals.length !== 1) throw new Usage('usage: npm run staging -- [reset|remove] <scenario.json> [--name <name>] [--product <directory>]');
  const scenario = readScenario(positionals[0]);
  const product = resolve(values.product ?? ROOT);
  if (mode !== 'remove' && !existsSync(join(product, 'apps/syzygy/dist/main.js'))) throw new Usage(`${product} holds no built product; run \`npm run build\``);
  // A driven instance gets a name of its own, so two agents can stage the same file at once.
  const name = values.name ?? (mode === 'drive' ? `${scenario.name}-${randomBytes(4).toString('hex')}` : scenario.name);
  if (!/^[a-z0-9][a-z0-9-]*$/u.test(name)) throw new Usage(`${JSON.stringify(name)} is not an instance name`);
  const directory = join(tmpdir(), `syzygy-staging-${name}`);

  if (mode === 'remove') {
    console.log(remove(directory) ? `removed ${directory}` : `there is no instance at ${directory}`);
    return 0;
  }
  if (mode === 'reset') {
    remove(directory);
    const wrong = create(directory, scenario);
    for (const line of wrong) console.log(line);
    console.log(`created ${directory}\nstart it: node ${join(product, 'apps/syzygy/dist/main.js')} --root ${directory}/project --state-dir ${directory}/state --port 0`);
    return wrong.length === 0 ? 0 : 1;
  }
  if (existsSync(directory)) throw new Usage(`${directory} exists; remove that instance or give another --name`);
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      for (const child of running) child.kill('SIGKILL');
      rmSync(directory, { recursive: true, force: true });
      process.exit(130);
    });
  }
  console.log(`staging ${scenario.name} in ${directory}`);
  const { driven, failed, left } = await drive(scenario, directory, product);
  for (const { what, why } of scenario.notDriven ?? []) console.log(`  not driven: ${what}: ${why}`);
  if (left > 0) console.log(`  ${left} later operations were not reached`);
  console.log(`staging: 1 files, ${driven} operations, ${failed} failed`);
  return failed === 0 ? 0 : 1;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  if (!(error instanceof Usage) && !(error instanceof SyntaxError) && !String(error.code).startsWith('ERR_PARSE_ARGS') && error.code !== 'ENOENT') throw error;
  console.error(`staging: ${error.message}`);
  process.exitCode = 2;
}
