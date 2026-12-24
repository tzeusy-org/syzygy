// Proves the current code still reads what earlier versions wrote and still serves what their readers expect
// (compatibility/README.md). From the repository root, after `npm run build`:
//   node scripts/staging/compatibility.mjs                   checks every baseline under compatibility/
//   node scripts/staging/compatibility.mjs --record v1.2.0   records the outputs of a new baseline whose inputs/ exist
//
// The last line is `compatibility: N files, M cases, K failed`; N counts the baseline files whose digest was checked.
// Exit 0: compatible. Exit 1: not.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { readMaterializationRecordFile, readTestArtifactRecordFile } from '../../packages/three-surface-poc-core/dist/index.js';
import { ROOT, commitAll, differences, request, runProduct, start, stop, writeFiles } from './instance.mjs';

const HOME = join(ROOT, 'compatibility');
const FORMAT = 'syzygy-compatibility/1';
const READER = join(ROOT, 'apps/syzygy/dist/explain/working-directory-check-main.js');

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const filesUnder = (directory) => readdirSync(directory, { recursive: true, withFileTypes: true })
  .filter((entry) => !entry.isDirectory()).map((entry) => relative(directory, join(entry.parentPath, entry.name))).sort();
const digests = (directory) => Object.fromEntries(filesUnder(directory).filter((name) => name !== 'manifest.json')
  .map((name) => [name, sha256(readFileSync(join(directory, name)))]));

/** Every place of a JSON value with the type found there. List items share one place, and so do the entries of a map keyed by
 * data; `lost` counts them. */
function shape(value, maps, place = '', found = new Set()) {
  const type = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  found.add(`${place || '/'} ${type}`);
  if (type === 'array') for (const item of value) shape(item, maps, `${place}/*`, found);
  if (type === 'object') for (const [key, item] of Object.entries(value)) shape(item, maps, `${place}/${maps.includes(place) ? '*' : key}`, found);
  return found;
}

/** Lists that got shorter and map entries that vanished. A baseline's inputs never change, so an entry that is gone is lost. */
function lost(old, now, maps, place = '') {
  if (Array.isArray(old)) {
    if (!Array.isArray(now)) return []; // `shape` reports that
    return [...(now.length < old.length ? [`${place || '/'}: ${old.length} entries before, ${now.length} now`] : []),
      ...old.slice(0, now.length).flatMap((item, index) => lost(item, now[index], maps, `${place}/${index}`))];
  }
  if (old === null || typeof old !== 'object' || now === null || typeof now !== 'object') return [];
  return Object.entries(old).flatMap(([key, item]) => (Object.hasOwn(now, key) ? lost(item, now[key], maps, `${place}/${key}`)
    : maps.includes(place) ? [`${place}: no longer holds ${key}`] : []));
}

/** What a reader of the old output would miss in the new one. New places and entries are welcome; a missing or retyped one is not. */
function missing(before, after, maps = []) {
  const [old, current] = [JSON.parse(before), JSON.parse(after)];
  const now = shape(current, maps);
  return [...[...shape(old, maps)].filter((place) => !now.has(place)).map((place) => `no longer there: ${place}`), ...lost(old, current, maps)];
}

/** Runs the current product on a baseline's inputs in a scratch directory. */
async function produce(inputs, scratch) {
  const text = (name) => readFileSync(join(inputs, name), 'utf8');
  const project = join(scratch, 'project');
  writeFiles(project, JSON.parse(text('project.json')));
  writeFiles(join(scratch, 'recipe'), JSON.parse(text('recipe.json')));
  writeFiles(join(scratch, 'stand-in'), JSON.parse(text('stand-in.json')));
  writeFiles(scratch, { 'declaration.json': text('declaration.json') });
  commitAll(project);
  // Git keeps no such modes, and the daemon rightly refuses a credential that others could read.
  const state = join(scratch, 'state');
  mkdirSync(state, { mode: 0o700 });
  const stored = JSON.parse(text('state.json'));
  for (const [name, body] of Object.entries(stored)) writeFileSync(join(state, name), body, { mode: 0o600 });

  const token = stored['machine-credential.token'];
  const { daemon, credential } = await start(ROOT, project, state);
  let served;
  let refused;
  try {
    served = await request(daemon, '/api/project', token);
    refused = await request(daemon, '/api/project');
  } finally {
    await stop(daemon);
  }
  const explained = await runProduct(ROOT, ['explain', '--repo', project, '--commit', 'HEAD', '--declaration', join(scratch, 'declaration.json'),
    '--budget', '142000', '--recipe', join(scratch, 'recipe'), '--stand-in', join(scratch, 'stand-in'), '--admitted-only', '--out', join(scratch, 'explanation')]);
  const record = join(scratch, 'explanation/run-record.json');
  return { credential, served, refused, explained, record: existsSync(record) ? readFileSync(record, 'utf8') : '{}' };
}

async function inScratch(work) {
  const scratch = mkdtempSync(join(tmpdir(), 'syzygy-compatibility-'));
  try { return await work(scratch); } finally { rmSync(scratch, { recursive: true, force: true }); }
}

/** Baseline files that a commit held and that are now gone or different. In the gate and after a landing, HEAD^ is the state of
 * `main` before the change; HEAD catches an edit that is not committed yet. */
function rewritten(revision) {
  const git = (...args) => spawnSync('git', ['-C', ROOT, ...args], { encoding: 'utf8' });
  const listed = git('ls-tree', '-r', '-z', '--full-tree', revision, '--', 'compatibility/');
  if (listed.status !== 0) return [`cannot read ${revision}, so nothing shows that no baseline was rewritten: ${listed.stderr.trim()}`];
  return listed.stdout.split('\0').filter((entry) => /\tcompatibility\/v/u.test(entry)).flatMap((entry) => {
    const [, oid, path] = /^\d+ blob ([0-9a-f]+)\t(.*)$/su.exec(entry);
    const file = join(ROOT, path);
    if (!existsSync(file)) return [`${path}: removed since ${revision}`];
    const bytes = readFileSync(file);
    return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex') === oid ? [] : [`${path}: changed since ${revision}`];
  });
}

/** The cases of one baseline: a name and what is wrong. */
async function check(version, scratch) {
  const baseline = join(HOME, version);
  const text = (name) => readFileSync(join(baseline, name), 'utf8');
  const manifest = JSON.parse(text('manifest.json'));
  const actual = digests(baseline);
  const altered = [...new Set([...Object.keys(manifest.files), ...Object.keys(actual)])]
    .filter((name) => manifest.files[name] !== actual[name]).map((name) => `${name}: not as the manifest lists it`);
  const cases = [['the files are those of the manifest', manifest.format === FORMAT && manifest.version === version ? altered : ['manifest.json: wrong format or version']]];

  const promises = JSON.parse(text('promises.json'));
  const now = await produce(join(baseline, 'inputs'), scratch);
  const old = join(baseline, 'outputs/run-record.json');
  cases.push(
    ['the old credential file is reused, not replaced', differences(now, { credential: 'reused' })],
    ['the old credential is admitted, and what a client selects by is unchanged', differences(now.served, promises.served)],
    ['the machine answer still holds everything the old one held', missing(text('outputs/api-project.json'), now.served.body)],
    ['a request without a credential is refused as before', differences(now.refused, promises.refused)],
    ['explain still accepts the old recipe, declaration and recording', differences({ ...now.explained, body: now.record }, promises.explained)],
    ['the run record still holds everything the old one held', missing(text('outputs/run-record.json'), now.record, ['/files'])],
    // The two programs that read a stored run record, each on the old one.
    ['the working-directory checker reads the old run record', differences(await runProduct(ROOT, [old, join(scratch, 'recipe')], READER), promises.checked)],
  );
  // The proof of concept keeps two more records in its state directory. Its readers throw on one they cannot take.
  const stored = JSON.parse(text('inputs/state.json'));
  for (const [name, read] of [['materialization-record.json', readMaterializationRecordFile], ['test-artifact-record.json', readTestArtifactRecordFile]]) {
    let body;
    try { body = JSON.stringify(read(join(scratch, 'state'))); } catch (error) { body = JSON.stringify(String(error)); }
    cases.push([`the old ${name} is read whole`, differences({ body }, { json: { '': JSON.parse(stored[name]) } })]);
  }
  const record = JSON.parse(text('outputs/run-record.json'));
  const project = JSON.parse(text('inputs/project.json'));
  const drafts = spawnSync('python3', ['-B', join(ROOT, 'scripts/polaris_drafts.py'), old, sha256(readFileSync(old))],
    { encoding: 'utf8', input: JSON.stringify(Object.fromEntries(record.admitted.map(({ path }) => [path, project[path]]))) });
  cases.push(['the first-draft tool reads the old run record', differences({ exit: drafts.status, stderr: drafts.stderr, body: drafts.stdout }, promises.drafted)]);
  return { files: Object.keys(actual).length, cases };
}

async function record(version) {
  const baseline = join(HOME, version);
  if (!/^v\d+\.\d+\.\d+$/u.test(version)) throw new Error(`${version} is not a version such as v1.2.0`);
  if (existsSync(join(baseline, 'manifest.json')) || existsSync(join(baseline, 'outputs'))) throw new Error(`${version} is already recorded, and a baseline is never recorded again`);
  await inScratch(async (scratch) => {
    const now = await produce(join(baseline, 'inputs'), scratch);
    // The scratch path is this host's and no reader uses it.
    writeFiles(join(baseline, 'outputs'), { 'api-project.json': now.served.body, 'run-record.json': now.record.replaceAll(scratch, '/instance') });
  });
  writeFileSync(join(baseline, 'manifest.json'), `${JSON.stringify({ format: FORMAT, version, files: digests(baseline) }, null, 2)}\n`);
  console.log(`recorded compatibility/${version}; read the outputs, then commit them with the change that needs them`);
}

async function main([option, version, ...rest]) {
  if (option === '--record' && version !== undefined && rest.length === 0) {
    await record(version);
    return 0;
  }
  if (option !== undefined) throw new Error('usage: node scripts/staging/compatibility.mjs [--record v<major>.<minor>.<patch>]');
  const versions = readdirSync(HOME).filter((name) => name.startsWith('v')).sort();
  let files = 0;
  const cases = [['no baseline changed or vanished', [...rewritten('HEAD'), ...rewritten('HEAD^')]]];
  for (const each of versions) {
    const checked = await inScratch((scratch) => check(each, scratch));
    files += checked.files;
    cases.push(...checked.cases.map(([name, wrong]) => [`${each}: ${name}`, wrong]));
  }
  for (const [name, wrong] of cases) {
    console.log(`  ${wrong.length === 0 ? 'ok  ' : 'FAIL'} ${name}`);
    for (const line of wrong) console.log(`       ${line}`);
  }
  const failed = cases.filter(([, wrong]) => wrong.length > 0).length;
  console.log(`compatibility: ${files} files, ${cases.length} cases, ${failed} failed`);
  return failed === 0 && files > 0 ? 0 : 1;
}

process.exitCode = await main(process.argv.slice(2));
