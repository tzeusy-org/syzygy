// Retains the --max-turns probe's outputs in the evidence tree (syzygy-x0j4.25), reduced and then screened under the declared
// policy: the tool's stream carries its tool results, which are file text. Reduced first (review N3): from every JSON value (each
// line of a .jsonl, the whole of a .json) the members named in DROPPED are removed wherever they occur, and the probe's scratch
// directory, in any string, is replaced by PROBE_DIRECTORY; each value is printed again as the tool printed it (one compact line,
// or a probe summary's two-space form), so nothing else changes. A file any detector of the policy then matches is retained as its
// digest only (`<name>.withheld.json`), never its bytes; every other file is retained as reduced. Writes <to>/SCREENING.json,
// naming each file's digest as the probe wrote it and as retained, and what the reduction removed.
//
// Usage: node retain_probe_outputs.mjs <checkout> <from-dir> <to-dir>
// <from-dir> is probe_max_turns.mjs's output, written outside the tree; <to-dir> is docs/evidence/syzygy-x0j4-25/probe-<date>.
// Needs the checkout built (`npm run build`): it loads the declared policy and the screen from the built modules.
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [checkout, from, to] = process.argv.slice(2);
if (checkout === undefined || from === undefined || to === undefined || resolve(from) === resolve(to)) {
  process.stderr.write('Usage: node retain_probe_outputs.mjs <checkout> <from-dir> <to-dir> (two different directories)\n');
  process.exit(2);
}
const { loadDeclaredPolicy, DECLARED_POLICY_FILE } = await import(pathToFileURL(join(checkout, 'apps/syzygy/dist/explain/screening-policy.js')).href);
const { screenGeneratedBytes } = await import(pathToFileURL(join(checkout, 'packages/polaris-explanation/dist/index.js')).href);
const load = await loadDeclaredPolicy();
if (!load.policy) throw new Error(`no declared policy: ${load.unreadable ?? 'the policy file holds no detectors'}`);
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const walk = (directory) => readdirSync(directory).sort()
  .flatMap((name) => (statSync(join(directory, name)).isDirectory() ? walk(join(directory, name)) : [join(directory, name)]));

// The account's rate-limit state and its login's expiry: neither is what the probe measured, and both describe the account.
const DROPPED = ['rate_limit_info', 'credential_expires_at'];
// Each probe ran in a directory probe_max_turns.mjs made (`x25-probe-` and six characters) under the operator's scratch.
const SCRATCH = /[^\s"'`]*\/x25-probe-[A-Za-z0-9]{6}/gu;
const PROBE_DIRECTORY = '<probe-directory>';

function reduce(value, removed) {
  if (typeof value === 'string') {
    return value.replace(SCRATCH, () => { removed.paths += 1; return PROBE_DIRECTORY; });
  }
  if (Array.isArray(value)) return value.map((item) => reduce(item, removed));
  if (value !== null && typeof value === 'object') {
    const kept = {};
    for (const [key, item] of Object.entries(value)) {
      if (DROPPED.includes(key)) removed.members[key] = (removed.members[key] ?? 0) + 1;
      else kept[key] = reduce(item, removed);
    }
    return kept;
  }
  return value;
}

function reduceFile(name, bytes) {
  const removed = { members: {}, paths: 0 };
  const text = bytes.toString('utf8');
  let out;
  if (name.endsWith('.jsonl')) {
    out = text.split('\n').map((line) => (line === '' ? line : JSON.stringify(reduce(JSON.parse(line), removed)))).join('\n');
  } else if (name.endsWith('.json')) {
    const value = reduce(JSON.parse(text), removed);
    out = (name.endsWith('probe.json') ? JSON.stringify(value, null, 2) : JSON.stringify(value)) + (text.endsWith('\n') ? '\n' : '');
  } else {
    throw new Error(`${name}: not JSON, so it cannot be reduced`);
  }
  // Nothing but the reduction may change a file: printed again unreduced, it must be the bytes the probe wrote.
  const again = name.endsWith('.jsonl')
    ? text.split('\n').map((line) => (line === '' ? line : JSON.stringify(JSON.parse(line)))).join('\n')
    : (name.endsWith('probe.json') ? JSON.stringify(JSON.parse(text), null, 2) : JSON.stringify(JSON.parse(text))) + (text.endsWith('\n') ? '\n' : '');
  if (again !== text) throw new Error(`${name}: printed again it is not the bytes the probe wrote`);
  return { bytes: Buffer.from(out, 'utf8'), removed };
}

const files = [];
for (const source of walk(from)) {
  const at = relative(from, source);
  const target = join(to, at);
  const written = readFileSync(source);
  const { bytes, removed } = reduceFile(at, written);
  if (SCRATCH.test(bytes.toString('utf8'))) throw new Error(`${at}: a scratch path is left after the reduction`);
  SCRATCH.lastIndex = 0;
  for (const key of DROPPED) if (bytes.includes(`"${key}"`)) throw new Error(`${at}: ${key} is left after the reduction`);
  const reduction = { asWrittenSha256: sha(written), removedMembers: removed.members, replacedPaths: removed.paths };
  const screened = screenGeneratedBytes(load.policy, bytes);
  mkdirSync(dirname(target), { recursive: true });
  if (screened.kind === 'clean') {
    writeFileSync(target, bytes);
    files.push({ file: at, sha256: sha(bytes), retained: 'reduced', ...reduction });
  } else {
    writeFileSync(`${target}.withheld.json`, `${JSON.stringify({ sha256: screened.sha256, class: screened.class, detectors: screened.detectors }, null, 2)}\n`);
    files.push({ file: at, sha256: screened.sha256, retained: 'digest only', class: screened.class, detectors: screened.detectors, ...reduction });
  }
}
writeFileSync(join(to, 'SCREENING.json'), `${JSON.stringify({
  format: 'syzygy-x0j4.25/retained-probe-outputs/2',
  note: "The probe's outputs, reduced and then screened under the declared policy before retention: the tool's stream carries its tool results. The reduction removed every member named in `dropped` (the account's rate-limit state and its login's expiry) and replaced the probe's scratch directory, in any string, by `<probe-directory>`; nothing else changed (each value printed again unreduced is the bytes the probe wrote). `asWrittenSha256` is a file's digest as the probe wrote it, `sha256` as retained. A file the policy withholds is retained as its digest only.",
  dropped: DROPPED,
  replacedWith: PROBE_DIRECTORY,
  policy: { file: relative(checkout, DECLARED_POLICY_FILE), sha256: sha(readFileSync(DECLARED_POLICY_FILE)) },
  files,
}, null, 2)}\n`);
console.log(`retained ${files.length}: reduced ${files.filter((f) => f.retained === 'reduced').length}, digest only ${files.filter((f) => f.retained !== 'reduced').length}`);
