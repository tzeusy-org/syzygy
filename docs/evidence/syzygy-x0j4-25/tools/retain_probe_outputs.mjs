// Retains the --max-turns probe's outputs in the evidence tree (syzygy-x0j4.25), screened under the declared policy first: the
// tool's stream carries its tool results, which are file text. A file any detector of the policy matches is retained as its
// digest only (`<name>.withheld.json`), never its bytes; every other file is copied verbatim. Writes <to>/SCREENING.json.
//
// Usage: node retain_probe_outputs.mjs <checkout> <from-dir> <to-dir>
// <from-dir> is probe_max_turns.mjs's output, written outside the tree; <to-dir> is docs/evidence/syzygy-x0j4-25/probe-<date>.
// Needs the checkout built (`npm run build`): it loads the declared policy and the screen from the built modules.
import { copyFileSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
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

const files = [];
for (const source of walk(from)) {
  const at = relative(from, source);
  const target = join(to, at);
  const bytes = readFileSync(source);
  const screened = screenGeneratedBytes(load.policy, bytes);
  mkdirSync(dirname(target), { recursive: true });
  if (screened.kind === 'clean') {
    copyFileSync(source, target);
    files.push({ file: at, sha256: sha(bytes), retained: 'verbatim' });
  } else {
    writeFileSync(`${target}.withheld.json`, `${JSON.stringify({ sha256: screened.sha256, class: screened.class, detectors: screened.detectors }, null, 2)}\n`);
    files.push({ file: at, sha256: screened.sha256, retained: 'digest only', class: screened.class, detectors: screened.detectors });
  }
}
writeFileSync(join(to, 'SCREENING.json'), `${JSON.stringify({
  format: 'syzygy-x0j4.25/retained-probe-outputs/1',
  note: "The probe's outputs, screened under the declared policy before retention: the tool's stream carries its tool results. A file the policy withholds is retained as its digest only.",
  policy: { file: relative(checkout, DECLARED_POLICY_FILE), sha256: sha(readFileSync(DECLARED_POLICY_FILE)) },
  files,
}, null, 2)}\n`);
console.log(`retained ${files.length}: verbatim ${files.filter((f) => f.retained === 'verbatim').length}, digest only ${files.filter((f) => f.retained !== 'verbatim').length}`);
