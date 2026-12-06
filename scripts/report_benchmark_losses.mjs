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

function frozenV1(freeze) {
  const protocol = freeze?.protocol;
  if (freeze?.format !== 'polaris-benchmark-protocol-freeze/1' || protocol?.version !== 'polaris-benchmark-protocol/1'
    || protocol.path !== protocolPath || protocol.sha256 !== sha256(committed(protocolPath))) {
    throw new Error('benchmark protocol/1 does not match its frozen digest');
  }
  // Protocol/1 supplies no maintainer-depth margin. A later loader must admit
  // one from a successor's frozen bytes before their ceiling can be assessed.
  return { sha256: protocol.sha256 };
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
    if (part === rule || part === helper) {
      const contents = decodeUtf8(bytes);
      if (contents === undefined) throw new Error('a frozen v3 rule module is not UTF-8');
      modules.set(join(root, part.path), contents);
    }
  }
  // The incumbent v3 scorer bundles with the source condition after checking
  // the freeze. Supply its two digest-checked rule modules directly to esbuild.
  const built = await build({
    absWorkingDir: root, entryPoints: [v3RulePath], bundle: true, write: false,
    format: 'esm', platform: 'node', conditions: ['source'], logLevel: 'silent',
    plugins: [{
      name: 'frozen-benchmark-rules',
      setup(bundler) {
        bundler.onLoad({ filter: /benchmark-win-rule(?:-v3)?\.ts$/ }, ({ path }) => {
          const contents = modules.get(path);
          if (contents === undefined) throw new Error('an unexpected v3 rule path was resolved');
          return { contents, loader: 'ts', resolveDir: dirname(path) };
        });
      },
    }],
  }).catch(() => { throw new Error('the frozen v3 rule could not be bundled'); });
  const [{ text }] = built.outputFiles;
  const code = Buffer.from(text, 'utf8').toString('base64');
  const { scoreBenchmarkV3, subjectVerdict, RUNS_PER_SUBJECT } = await import(`data:text/javascript;base64,${code}`);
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
  const report = reportBenchmarkLosses(pass, await frozenProtocol(pass?.protocolSha256));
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
