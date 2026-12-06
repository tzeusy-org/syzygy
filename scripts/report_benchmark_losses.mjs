#!/usr/bin/env node
// R18 S1 (syzygy-5dhm.95). Build with npm run build first. Takes the evaluator's
// projected pass JSON. stdout is the loss report. Only --file creates repair
// beads in Syzygy's local tracker, and only from the report's selected packets.
import { spawnSync } from 'node:child_process';
import { basename, dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDossierPagePath, parseBoundedJson } from '@syzygy/polaris-generation-core/live';
import { build } from 'esbuild';
import { decodeUtf8, isRecord, sha256 } from '@syzygy/support';
import { fileRepairIssues, repairIssues } from '../packages/polaris-dossier/dist/benchmark-loss-filing.js';
import { LOSS_JSON_LIMITS, reportBenchmarkLosses } from '../packages/polaris-dossier/dist/benchmark-loss-report.js';
import { readBoundedFile } from '../packages/polaris-dossier/dist/check-record-read.js';
import { readCommittedBytes } from '../packages/polaris-dossier/dist/policy-snapshot.js';
import { loadDossierScreen } from '../packages/polaris-dossier/dist/screen.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const parent = 'syzygy-5dhm.18';
const protocolPath = 'docs/polaris-generation/BENCHMARK.md';
const freezePath = 'docs/evidence/syzygy-5dhm-83/protocol-freeze.json';
const v3FreezePath = 'docs/evidence/syzygy-5dhm-143/protocol-freeze-v3.json';
const v3ProtocolPath = 'docs/polaris-generation/BENCHMARK-v3.md';
const v3RulePath = 'packages/polaris-dossier/src/benchmark-win-rule-v3.ts';
const v1RulePath = 'packages/polaris-dossier/src/benchmark-win-rule.ts';
const supportRecordPath = 'packages/support/src/is-record.ts';
const witnessPath = 'docs/evidence/polaris-benchmark-loss-witnesses-v1.json';
const witnessRef = 'refs/remotes/origin/main';
const usage = 'usage: node scripts/report_benchmark_losses.mjs <pass.json> [--file]';
const help = `${usage}

Build with npm run build. The command takes an already evaluated corpus pass.
  { format: "polaris-benchmark-loss-input/1", pass, protocolSha256, records }
Each entry contains a benchmark "record" and may carry item attributions.
V1 takes one already selected run per repository and opponent. V3 reports
each run's losses and uses the frozen weaker-run rule after at least two runs
per repository and opponent. An incomplete subject produces no repair packet.
A pass uses one protocol digest throughout and starts at number 1.
  { comparison: "benchmark", dimension, recordSha256, cause, items }
The report returns recordSha256 for each entry (SHA-256 of polaris-json-v1
canonical JSON). Cause is coverage, depth, prose, figure or navigation. Each
missed item carries { id, polaris, comparator, possible, basis }, where scores
are recorded grade points and basis lists relative dossier HTML page paths.
Use item identifiers from the graded key, with no question or answer bodies.
Filing also requires the independently retained ${witnessPath} from this
checkout's local ${witnessRef}. The command does not fetch. The witness file
has format polaris-benchmark-loss-witnesses/1. Each witness binds the same protocol, pass, exact record and run, recorded grade rows, page
inventory, and the assessor's exact item-to-page links and cause. Only item-graded
comprehension and depth are eligible. Unsupported losses stay visible
with Unknown attribution. V1 binds its selected record with run: null.

Each candidate's attributed missed points are summed. A packet ranks by its
largest candidate, with the comparison and cause breaking ties. The report
includes unmatched losses and retains packets beyond the five selected for
filing. Protocols 1 and 3 supply no fixed maintainer-depth margin, so that
comparison is Unknown. Only --file writes to the configured Syzygy tracker. Reuse the
same pass input and loss report when retrying a partial or uncertain filing.
`;

function readBytes(path) {
  try { return readBoundedFile(path, LOSS_JSON_LIMITS.maxBytes, { followLink: false, refuseGrowth: true }); }
  catch { throw new Error('a required input could not be read as a bounded regular file'); }
}

function readJson(bytes) {
  const text = decodeUtf8(bytes);
  if (text === undefined) throw new Error('a required input is not UTF-8');
  return parseBoundedJson(text, LOSS_JSON_LIMITS);
}

function committed(path) {
  const file = readCommittedBytes(root, path);
  if (!file.ok) throw new Error('the frozen benchmark files are unavailable at the checked-out revision');
  return file.bytes;
}

async function loadFrozenRule(entry, modules) {
  const sources = new Map(modules);
  sources.set(supportRecordPath, committed(supportRecordPath));
  // Resolve only the rule modules admitted by the freeze and the checked-out
  // workspace's shared object predicate. Neither dist nor mutable source is a
  // fallback for the scorer or any dependency.
  const built = await build({
    entryPoints: [entry], bundle: true, write: false,
    format: 'esm', platform: 'node', logLevel: 'silent',
    plugins: [{
      name: 'frozen-benchmark-rules',
      setup(bundler) {
        bundler.onResolve({ filter: /.*/ }, ({ path, kind }) => {
          const admitted = kind === 'entry-point' && path === `./${entry}` ? entry
            : path === '@syzygy/support' ? supportRecordPath
            : path === './benchmark-win-rule.js' ? v1RulePath : path;
          if (!sources.has(admitted)) throw new Error('an unexpected frozen rule import was resolved');
          return { path: admitted, namespace: 'frozen-benchmark-rule' };
        });
        bundler.onLoad({ filter: /.*/, namespace: 'frozen-benchmark-rule' }, ({ path }) => {
          const contents = decodeUtf8(sources.get(path));
          if (contents === undefined) throw new Error('a frozen rule module is not UTF-8');
          return { contents, loader: 'ts' };
        });
      },
    }],
  }).catch(() => { throw new Error('the frozen benchmark rule could not be bundled'); });
  const [{ text }] = built.outputFiles;
  return import(`data:text/javascript;base64,${Buffer.from(text, 'utf8').toString('base64')}`);
}

async function frozenV1(freeze) {
  const protocol = freeze?.protocol;
  if (freeze?.format !== 'polaris-benchmark-protocol-freeze/1' || protocol?.version !== 'polaris-benchmark-protocol/1'
    || protocol.path !== protocolPath || protocol.sha256 !== sha256(committed(protocolPath))) {
    throw new Error('benchmark protocol/1 does not match its frozen digest');
  }
  const bytes = committed(v1RulePath);
  if (freeze?.rule?.path !== v1RulePath || freeze.rule.sha256 !== sha256(bytes)) {
    throw new Error('the committed v1 rule differs from its frozen digest');
  }
  const { scoreBenchmark } = await loadFrozenRule(v1RulePath, [[v1RulePath, bytes]]);
  return { version: 1, sha256: protocol.sha256, score: scoreBenchmark };
}

async function frozenV3(freeze, protocol) {
  const rule = freeze.parts.find((part) => part?.role === 'rule');
  const helper = freeze.parts.find((part) => part?.role === 'rule-v1-helpers');
  if (freeze.format !== 'polaris-benchmark-protocol-freeze/3' || protocol.path !== v3ProtocolPath
    || rule?.path !== v3RulePath || helper?.path !== v1RulePath) {
    throw new Error('benchmark protocol/3 does not match its freeze bindings');
  }
  const modules = new Map();
  const paths = new Set();
  for (const part of freeze.parts) {
    if (!isRecord(part) || !isDossierPagePath(part.path) || paths.has(part.path)) {
      throw new Error('the v3 freeze contains an invalid or repeated part path');
    }
    paths.add(part.path);
    const bytes = committed(part.path);
    if (sha256(bytes) !== part.sha256) throw new Error('a committed v3 part differs from its frozen digest');
    if (part === rule || part === helper) modules.set(part.path, bytes);
  }
  const { scoreBenchmarkV3, subjectVerdict, RUNS_PER_SUBJECT } = await loadFrozenRule(v3RulePath, modules);
  return { version: 3, sha256: protocol.sha256, score: scoreBenchmarkV3, subject: subjectVerdict, runsPerSubject: RUNS_PER_SUBJECT };
}

async function frozenProtocol(digest) {
  if (typeof digest !== 'string' || !/^[a-f0-9]{64}$/u.test(digest)) throw new Error('expected a frozen protocol digest');
  const v1 = readJson(committed(freezePath));
  if (v1?.protocol?.sha256 === digest) return frozenV1(v1);
  const v3 = readJson(committed(v3FreezePath));
  const parts = Array.isArray(v3?.parts) ? v3.parts : [];
  const protocols = parts.filter((part) => isRecord(part) && part.role === 'protocol');
  if (protocols.length === 1 && protocols[0].sha256 === digest) return frozenV3(v3, protocols[0]);
  throw new Error('the pass does not name a supported committed protocol freeze');
}

function retainedWitnesses() {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  Object.assign(env, { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1' });
  const git = (...args) => {
    const result = spawnSync('git', ['--no-replace-objects', '-C', root, ...args], {
      env, stdio: ['ignore', 'pipe', 'pipe'], timeout: 10_000, maxBuffer: LOSS_JSON_LIMITS.maxBytes,
    });
    return result.status === 0 ? result.stdout : undefined;
  };
  const objectId = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u;
  const commit = git('rev-parse', '--verify', `${witnessRef}^{commit}`)?.toString('ascii').trim();
  if (commit === undefined || !objectId.test(commit)) return undefined;
  const item = git('ls-tree', '-z', commit, '--', witnessPath)?.toString('ascii');
  if (item === undefined) return undefined;
  const [mode, type, blob] = item.split(' ', 3);
  const identifier = blob?.split('\t', 1)[0];
  if (mode !== '100644' || type !== 'blob' || identifier === undefined || !objectId.test(identifier)
    || item !== `${mode} ${type} ${identifier}\t${witnessPath}\0`) return undefined;
  const bytes = git('cat-file', 'blob', identifier);
  if (bytes === undefined) return undefined;
  try { return readJson(bytes); }
  catch { return undefined; }
}

function trackerRoot() {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  const git = spawnSync('git', ['--no-replace-objects', '-C', root, 'rev-parse', '--path-format=absolute', '--git-common-dir'], {
    env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 10_000,
  });
  const directory = git.stdout?.trimEnd();
  if (git.status !== 0 || directory === undefined || !isAbsolute(directory) || basename(directory) !== '.git') {
    throw new Error('cannot locate the primary Syzygy checkout for its tracker');
  }
  return dirname(directory);
}

function bd(checkout, args, body) {
  const connection = new Set(['BEADS_DOLT_SERVER_HOST', 'BEADS_DOLT_SERVER_PORT', 'BEADS_ACTOR']);
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => connection.has(key)
    || (!key.startsWith('BEADS_') && !key.startsWith('BD_') && !key.startsWith('GIT_'))));
  env.BEADS_DIR = join(checkout, '.beads');
  const result = spawnSync('bd', ['--sandbox', '-C', checkout, ...args], {
    env, input: body, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: LOSS_JSON_LIMITS.maxBytes, timeout: 15_000,
  });
  if (result.error !== undefined || result.status !== 0) throw new Error('the local tracker command did not complete');
  return result.stdout;
}

function list(checkout, ids) {
  const rows = parseBoundedJson(bd(checkout, ['list', '--all', '--flat', '--id', ids.join(','), '--json']), LOSS_JSON_LIMITS);
  if (!Array.isArray(rows) || !rows.every((row) => isRecord(row) && ids.includes(row.id))
    || new Set(rows.map((row) => row.id)).size !== rows.length) throw new Error('the tracker did not return exact slots');
  return rows;
}

const tracker = (checkout) => ({
  read: (ids) => list(checkout, ids).map((row) => ({
    id: row.id, planSha256: row.metadata?.benchmarkLossPlanSha256, packetSha256: row.metadata?.benchmarkLossPacketSha256,
  })),
  create: (issue) => {
    bd(checkout, [
      'create', '--type', 'task', '--id', issue.id, '--title', issue.title, '--body-file', '-', '--deps', `discovered-from:${parent}`,
      '--metadata', JSON.stringify({ benchmarkLossPlanSha256: issue.planSha256, benchmarkLossPacketSha256: issue.packetSha256 }),
      '--silent',
    ], issue.body);
  },
});

async function main([passPath, mode, ...rest]) {
  if (passPath === '--help' && mode === undefined) {
    process.stdout.write(help);
    return 0;
  }
  if (passPath === undefined || passPath.startsWith('-') || (mode !== undefined && mode !== '--file') || rest.length !== 0) {
    throw new Error(usage);
  }
  const pass = readJson(readBytes(passPath));
  const report = reportBenchmarkLosses(pass, await frozenProtocol(pass?.protocolSha256), retainedWitnesses());
  const issues = mode === '--file' ? repairIssues(report) : [];
  const loaded = await loadDossierScreen(root, 0);
  if (!loaded.ok) throw new Error('the committed dossier screening policy is unavailable');
  if ([JSON.stringify(report), ...issues.map(({ title, body }) => `${title}\n${body}`)]
    .some((text) => loaded.screen.screenBody(text) !== undefined)) {
    throw new Error('the loss report or repair text was excluded by the dossier screening policy');
  }
  let filing = { state: 'report-only', confirmed: [] };
  if (mode === '--file') {
    if (issues.length > 0) {
      try {
        const checkout = trackerRoot();
        if (list(checkout, [parent]).length !== 1) throw new Error('the benchmark repair parent is unavailable');
        filing = fileRepairIssues(report.pass, issues, tracker(checkout));
      } catch {
        filing = { state: 'incomplete', confirmed: [], why: 'cannot verify the benchmark repair parent in the local tracker' };
      }
    } else {
      filing = { state: 'complete', confirmed: [] };
    }
  }
  process.stdout.write(`${JSON.stringify({ ...report, filing }, null, 2)}\n`);
  return filing.state === 'incomplete' ? 1 : 0;
}

main(process.argv.slice(2)).then((status) => { process.exitCode = status; }, (error) => {
  process.stderr.write(`report_benchmark_losses: ${error instanceof Error ? error.message : 'unexpected failure'}\n`);
  process.exitCode = 2;
});
