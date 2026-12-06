import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { digestCanonicalJson } from '@syzygy/polaris-generation-core/live';
import { git, gitRepo, tempDir, type GitRepo } from '@syzygy/test-kit';
import { build } from 'esbuild';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LOSS_JSON_LIMITS, type LossReport } from './benchmark-loss-report.js';
import { DOSSIER_POLICY_PATH } from './policy-snapshot.js';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const command = 'scripts/report_benchmark_losses.mjs';
const v1Freeze = 'docs/evidence/syzygy-5dhm-83/protocol-freeze.json';
const v3Freeze = 'docs/evidence/syzygy-5dhm-143/protocol-freeze-v3.json';
const v1Source = 'packages/polaris-dossier/src/benchmark-win-rule.ts';
const dossierDist = 'packages/polaris-dossier/dist';
const v1Build = `${dossierDist}/benchmark-win-rule.js`;
const witnessPath = 'docs/evidence/polaris-benchmark-loss-witnesses-v1.json';
const witnessRef = 'refs/remotes/origin/main';
const frozen1 = JSON.parse(readFileSync(join(root, v1Freeze), 'utf8')) as {
  protocol: { path: string; sha256: string }; rule: { path: string };
};
const frozen3 = JSON.parse(readFileSync(join(root, v3Freeze), 'utf8')) as {
  parts: { role: string; path: string; sha256: string }[];
};
const subject = { repository: 'github.com/example/synthetic', commit: 'a'.repeat(40) };
const share = (awarded: number) => ({ awarded, possible: 1 });
const claimTally = { sampled: 80, supported: 80, partly: 0, contradicted: 0, notFound: 0 };
const reading = (score: number) => ({ comprehension: share(score), depth: share(1), correct: 5, tokens: 10, seconds: 10 });
const alone = (score: number) => ({ comprehension: share(score), depth: share(1), tasks: null, notStated: null, words: null });
const v1Record = {
  format: 'polaris-benchmark-record/1', protocolSha256: frozen1.protocol.sha256, pass: 1, opponent: 'full-reach', subject,
  artifactAlone: { polaris: alone(0), opponent: alone(1) }, claims: { polaris: claimTally, opponent: claimTally },
  cost: { polarisTokens: 1100, opponentTokens: 100 }, withAsking: { polaris: reading(0), sourceReader: reading(1) },
};
const model = ['claude-opus-5-5'];
const v3Record = (run: string, solo: number) => ({
  ...v1Record, format: 'polaris-benchmark-record/3', protocolSha256: frozen3.parts.find((part) => part.role === 'protocol')!.sha256,
  run, artifactAlone: { polaris: alone(solo), opponent: alone(1) },
  models: { polaris: model, opponent: model, mayAsk: model, sourceReader: model, others: model },
  reportedCost: { polarisSeconds: 20, opponentSeconds: 10, polarisOperatorMinutes: 4, opponentOperatorMinutes: 5 },
});
type RecordValue = typeof v1Record | ReturnType<typeof v3Record>;
const recordDigest = (record: RecordValue) => digestCanonicalJson(record, LOSS_JSON_LIMITS).digest;
const claim = (record: RecordValue) => ({
  comparison: 'benchmark', dimension: 'comprehension', cause: 'coverage', recordSha256: recordDigest(record),
  items: [{ id: 'q1', polaris: 0, comparator: 1, possible: 1, basis: ['site/system.html'] }],
});
const pass = (protocolSha256: string, records: unknown[], extra = {}) => ({
  format: 'polaris-benchmark-loss-input/1', pass: 1, protocolSha256, records, ...extra,
});

// Independent fixture data: the single graded question and assessed page link
// are recorded independently of the claims supplied to individual CLI tests.
function witness(record: RecordValue) {
  return {
    format: 'polaris-benchmark-loss-witnesses/1',
    runs: [{
      protocolSha256: record.protocolSha256, pass: 1, recordSha256: recordDigest(record),
      subject, opponent: 'full-reach', run: 'run' in record ? record.run : null,
      pageInventory: { pages: 2, perPageWords: { 'site/system.html': 17, 'site/unlinked.html': 23 } },
      comparisons: [{
        dimension: 'comprehension', comparison: 'benchmark',
        grades: [{ id: 'q1', polaris: 0, comparator: 1, possible: 1 }],
        assessor: { cause: 'coverage', links: [{ id: 'q1', basis: ['site/system.html'] }] },
      }],
    }],
  };
}

const fakeBd = `#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const [sandbox, directory, checkout, action, ...args] = process.argv.slice(2);
if (sandbox !== '--sandbox' || directory !== '-C' || process.env.BEADS_DIR !== path.join(checkout, '.beads')) process.exit(4);
const base = process.env.TEST_TRACKER;
fs.appendFileSync(base + '.calls', action + '\\n');
const id = args[args.indexOf('--id') + 1];
if (action === 'list') {
  const rows = id === 'syzygy-5dhm.18' ? [{ id }] : fs.existsSync(base) ? [JSON.parse(fs.readFileSync(base, 'utf8'))] : [];
  process.stdout.write(JSON.stringify(rows));
} else if (action === 'create' && id === 'syzygy-r18p1s1' && args.includes('discovered-from:syzygy-5dhm.18')) {
  const metadata = JSON.parse(args[args.indexOf('--metadata') + 1]);
  if (!fs.readFileSync(0, 'utf8').includes('site/system.html')) process.exit(5);
  fs.writeFileSync(base, JSON.stringify({ id, metadata }), { flag: 'wx' });
} else process.exit(6);
`;

let template: GitRepo;
let modules: string;
let checkout: string;

beforeAll(async () => {
  // Name the v3 scorer in the fixture inputs so its changes select this command test.
  const frozen = new Set([v1Freeze, v3Freeze, frozen1.protocol.path, frozen1.rule.path,
    'packages/polaris-dossier/src/benchmark-win-rule-v3.ts', ...frozen3.parts.map(({ path }) => path),
    'packages/support/src/is-record.ts', DOSSIER_POLICY_PATH]);
  const files = Object.fromEntries([command, ...frozen].map((name) => [name, readFileSync(join(root, name), 'utf8')]));
  template = gitRepo({ files: { ...files, 'package.json': '{"type":"module"}', '.gitignore': 'dist/\nnode_modules/\n' } });
  modules = tempDir('benchmark-command-modules-');
  const bundles = ['benchmark-loss-report', 'benchmark-loss-filing', 'benchmark-win-rule', 'check-record-read', 'policy-snapshot', 'screen'];
  const common = { absWorkingDir: root, bundle: true, format: 'esm' as const, platform: 'node' as const, conditions: ['source'] };
  await Promise.all([
    build({ ...common, entryPoints: bundles.map((name) => `packages/polaris-dossier/src/${name}.ts`), outdir: join(modules, dossierDist),
      plugins: [{ name: 'preserve-built-scorer-import', setup(bundler) {
        bundler.onResolve({ filter: /^\.\/benchmark-win-rule\.js$/ }, ({ path }) => ({ path, external: true }));
      } }],
    }),
    build({ ...common, entryPoints: ['packages/polaris-generation-core/src/live.ts'],
      outfile: join(modules, 'node_modules/@syzygy/polaris-generation-core/live.js') }),
    build({ ...common, entryPoints: ['packages/support/src/index.ts'], outfile: join(modules, 'node_modules/@syzygy/support/index.js') }),
  ]);
  writeFileSync(join(modules, 'node_modules/@syzygy/polaris-generation-core/package.json'), '{"type":"module","exports":{"./live":"./live.js"}}');
  writeFileSync(join(modules, 'node_modules/@syzygy/support/package.json'), '{"type":"module","exports":"./index.js"}');
});

beforeEach(() => {
  checkout = template.copy();
  cpSync(modules, checkout, { recursive: true });
  symlinkSync(join(root, 'node_modules/esbuild'), join(checkout, 'node_modules/esbuild'));
  git(checkout, 'update-ref', witnessRef, template.commit);
  mkdirSync(join(checkout, 'bin'));
  writeFileSync(join(checkout, 'bin/package.json'), '{"type":"commonjs"}');
  writeFileSync(join(checkout, 'bin/bd'), fakeBd, { mode: 0o755 });
});

function commitFile(path: string, contents: string, protect = false) {
  mkdirSync(dirname(join(checkout, path)), { recursive: true });
  writeFileSync(join(checkout, path), contents);
  git(checkout, 'add', '--', path);
  git(checkout, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'synthetic test evidence');
  if (protect) git(checkout, 'update-ref', witnessRef, git(checkout, 'rev-parse', 'HEAD'));
}

async function invoke(input: unknown, file = false) {
  writeFileSync(join(checkout, 'pass.json'), JSON.stringify(input));
  return new Promise<{ status: number | null; stdout: string; stderr: string; body: (LossReport & { filing: unknown }) | undefined }>((resolve, reject) => {
    const child = spawn(process.execPath, [command, 'pass.json', ...(file ? ['--file'] : [])], {
      cwd: checkout, env: { PATH: `${join(checkout, 'bin')}:${process.env.PATH ?? ''}`, HOME: checkout, TEST_TRACKER: join(checkout, 'tracker.json') },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (status) => {
      try { resolve({ status, stdout, stderr, body: stdout === '' ? undefined : JSON.parse(stdout) }); }
      catch (error) { reject(error); }
    });
  });
}

const noTrackerCalls = () => expect(existsSync(join(checkout, 'tracker.json.calls'))).toBe(false);

function expectVisibleUnknown(outcome: Awaited<ReturnType<typeof invoke>>, dimensions: readonly string[]) {
  expect(outcome.status, outcome.stderr).toBe(0);
  expect(Object.keys(outcome.body!)[0]).toBe('losses');
  expect(outcome.body!.losses.map(({ dimension, attribution }) => [dimension, attribution.state])).toEqual(dimensions.map((dimension) => [dimension, 'Unknown']));
  expect(outcome.body!.selected).toEqual([]);
  expect(outcome.body!.filing).toEqual({ state: 'complete', confirmed: [] });
  noTrackerCalls();
}

describe('benchmark loss command evidence boundary', () => {
  it('scores v1 from its frozen source even when only the ignored built scorer changes', async () => {
    const input = pass(v1Record.protocolSha256, [{ record: v1Record }]);
    const baseline = await invoke(input);
    expect(baseline.status, baseline.stderr).toBe(0);
    expect(baseline.body?.losses.map(({ dimension }) => dimension)).toContain('cost');
    const original = readFileSync(join(checkout, v1Build), 'utf8');
    expect(original).toContain('COST_MULTIPLE = 10;');
    writeFileSync(join(checkout, v1Build), original.replace('COST_MULTIPLE = 10;', 'COST_MULTIPLE = 20;'));
    expect(await invoke(input)).toEqual(baseline);
    noTrackerCalls();
  });

  it('refuses a changed committed v1 rule under the original frozen digest', async () => {
    const original = readFileSync(join(checkout, v1Source), 'utf8');
    expect(original).toContain('COST_MULTIPLE = 10;');
    commitFile(v1Source, original.replace('COST_MULTIPLE = 10;', 'COST_MULTIPLE = 20;'));
    const result = await invoke(pass(v1Record.protocolSha256, [{ record: v1Record }]), true);
    expect(result).toMatchObject({ status: 2, stdout: '' });
    expect(result.stderr).toContain('committed v1 rule differs from its frozen digest');
    noTrackerCalls();
  });

  it('leaves asserted losses Unknown for inline or checkout-only evidence and for forged items, pages or points', async () => {
    const projection = claim(v1Record);
    const evidence = witness(v1Record);
    const request = pass(v1Record.protocolSha256, [{ record: v1Record, attributions: [projection] }], { evidence });
    commitFile(witnessPath, JSON.stringify(evidence));
    expectVisibleUnknown(await invoke(request, true), ['comprehension', 'cost']);
    git(checkout, 'update-ref', witnessRef, git(checkout, 'rev-parse', 'HEAD'));
    const item = projection.items[0]!;
    for (const changed of [
      { ...projection, items: [{ ...item, id: 'not-in-the-key-991' }] },
      { ...projection, items: [{ ...item, basis: ['site/nonexistent-991.html'] }] },
      { ...projection, items: [{ ...item, basis: ['site/unlinked.html'] }] },
      { ...projection, items: [{ ...item, polaris: 0.5 }] },
      { ...projection, dimension: 'cost', items: [{ ...item, possible: 1_000_000, comparator: 1_000_000 }] },
    ]) {
      expectVisibleUnknown(await invoke(pass(v1Record.protocolSha256, [{ record: v1Record, attributions: [changed] }]), true), ['comprehension', 'cost']);
    }
  });

  it('confirms one fixed slot only for a matched protected witness and explicit local filing', async () => {
    const projection = claim(v1Record);
    commitFile(witnessPath, JSON.stringify(witness(v1Record)), true);
    const input = pass(v1Record.protocolSha256, [{ record: v1Record, attributions: [projection] }]);
    const report = await invoke(input);
    expect(report.status, report.stderr).toBe(0);
    expect(report.body?.filing).toEqual({ state: 'report-only', confirmed: [] });
    noTrackerCalls();
    const filed = await invoke(input, true);
    expect(filed.status, filed.stderr || JSON.stringify(filed.body?.filing)).toBe(0);
    expect(filed.body?.selected).toMatchObject([{ cause: 'coverage', largestLoss: 1, candidates: [{ attribution: { items: projection.items } }] }]);
    expect(filed.body?.filing).toEqual({ state: 'complete', confirmed: ['syzygy-r18p1s1'] });
    expect(readFileSync(join(checkout, 'tracker.json.calls'), 'utf8').split('\n')).toContain('create');
  });

  it('requires the exact v3 run and positive pass even when the record digest matches', async () => {
    const weaker = v3Record('run-z', 0);
    const other = v3Record('run-a', 1);
    const evidence = witness(weaker);
    const binding = evidence.runs[0]!;
    const input = pass(weaker.protocolSha256, [{ record: weaker, attributions: [claim(weaker)] }, { record: other }]);
    const expected = ['comprehension', 'cost', 'comprehension', 'cost'];
    commitFile(witnessPath, JSON.stringify({ ...evidence, runs: [{ ...binding, run: 'run-a' }] }), true);
    expectVisibleUnknown(await invoke(input, true), expected);
    commitFile(witnessPath, JSON.stringify({ ...evidence, runs: [{ ...binding, pass: 0 }] }), true);
    expectVisibleUnknown(await invoke(input, true), expected);
    commitFile(witnessPath, JSON.stringify(evidence), true);
    const out = await invoke(input);
    expect(out.status, out.stderr).toBe(0);
    expect(out.body?.selected).toMatchObject([{ largestLoss: 1, candidates: [{ runSelection: { run: 'run-z', countsForSubject: true } }] }]);
    noTrackerCalls();
  });
});
