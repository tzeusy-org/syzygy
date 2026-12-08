// Retains the calibration's run records and pairwise results in the evidence tree (syzygy-x0j4.5.2, review finding S2),
// screened under the run's declared policy: a file any detector of the policy matches, or that cannot be screened, is
// retained as its digest only (`<name>.withheld.json`), never its bytes. Every other file is copied verbatim.
//
// Usage: node retain_run_records.mjs <checkout> <evidence-dir> <runs-dir> <pairwise-dir|-> [<target>]
// <target> is the directory under <evidence-dir> to retain into (default calibration); `-` retains no pairwise runs.
// Needs the checkout built (`npm run build`): it loads the declared policy and the screen from the built modules.
import { copyFileSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

const [checkout, evidence, runs, pairwise, target = 'calibration'] = process.argv.slice(2);
const { loadDeclaredPolicy, DECLARED_POLICY_FILE } = await import(pathToFileURL(join(checkout, 'apps/syzygy/dist/explain/screening-policy.js')).href);
const { screenGeneratedBytes } = await import(pathToFileURL(join(checkout, 'packages/polaris-explanation/dist/index.js')).href);
const load = await loadDeclaredPolicy();
if (!load.policy) throw new Error(`no declared policy: ${load.unreadable ?? 'the policy file holds no detectors'}`);
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const cal = join(evidence, target);

const inputs = [];
for (const model of readdirSync(runs).sort()) {
  if (!statSync(join(runs, model)).isDirectory()) continue;
  for (const run of readdirSync(join(runs, model)).sort()) {
    if (statSync(join(runs, model, run)).isDirectory()) inputs.push([join(runs, model, run, 'run-record.json'), join(cal, 'runs', model, run, 'run-record.json')]);
  }
}
for (const name of pairwise === '-' ? [] : readdirSync(pairwise).sort()) {
  if (statSync(join(pairwise, name)).isDirectory()) {
    inputs.push([join(pairwise, name, 'run-record.json'), join(cal, 'pairwise', name, 'run-record.json')]);
    inputs.push([join(pairwise, `${name}-result.json`), join(cal, 'pairwise', `${name}.json`)]);
  }
}

const retained = [];
for (const [from, to] of inputs) {
  const bytes = readFileSync(from);
  const screened = screenGeneratedBytes(load.policy, bytes);
  mkdirSync(dirname(to), { recursive: true });
  const at = relative(evidence, to);
  if (screened.kind === 'clean') {
    copyFileSync(from, to);
    retained.push({ file: at, sha256: sha(bytes), retained: 'verbatim' });
  } else {
    writeFileSync(`${to}.withheld.json`, `${JSON.stringify({ sha256: screened.sha256, class: screened.class, detectors: screened.detectors }, null, 2)}\n`);
    retained.push({ file: at, sha256: screened.sha256, retained: 'digest only', class: screened.class, detectors: screened.detectors });
  }
}
const policySha = sha(readFileSync(DECLARED_POLICY_FILE));
writeFileSync(join(cal, 'RETAINED-RECORDS.json'), `${JSON.stringify({
  format: 'syzygy-x0j4.5.2/retained-records/1',
  note: 'The calibration run records and pairwise results, retained from the session scratch directory and screened under the declared policy before retention. A file the policy withholds is retained as its digest only.',
  policy: { file: relative(checkout, DECLARED_POLICY_FILE), sha256: policySha },
  files: retained,
}, null, 2)}\n`);
console.log(`retained ${retained.length}: verbatim ${retained.filter((f) => f.retained === 'verbatim').length}, digest only ${retained.filter((f) => f.retained !== 'verbatim').length}`);
