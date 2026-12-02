#!/usr/bin/env node
// Compare stored, closed dossier runs. The only output is counts and run provenance.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { parseBoundedJson } from '@syzygy/polaris-generation-core/live';
import { buildDossierScreen } from '@syzygy/polaris-dossier/screen';
import { isRecord, sha256 } from '@syzygy/support';
import { readBoundedFile } from '../packages/polaris-dossier/dist/check-record-read.js';
import { dossierLocator, isNormalisedLocator } from '../packages/polaris-dossier/dist/launch-identity.js';

const RUN_ID = /^run-[0-9a-f]{32}$/u;
const GIT_ID = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u;
const DIGEST = /^[0-9a-f]{64}$/u;
const SITE_MACHINE = /^site\/((?:0|[1-9][0-9]*))\/machine\.json$/u;
const CLASSES = ['code-content', 'project-documentation', 'governance-text'];
const RECORD_LIMIT = 16_777_216;
const MACHINE_LIMIT = 64 * 1024 * 1024;
const DIRECTORY_FLAGS = fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW;
const fdPath = (fd) => `/proc/self/fd/${fd}`;

class ReachError extends Error {}

const inSessionDirectory = (file) => file.split(path.sep).some((part) => /^run-.*\.(?:agents|sessions)$/u.test(part));

function inDirectory(root, parts, operation) {
  // Each non-link directory descriptor pins the parent for the next open.
  let parent = root;
  let fd;
  try {
    for (const part of parts) {
      const previous = fd;
      fd = fs.openSync(path.join(parent, part), DIRECTORY_FLAGS);
      parent = fdPath(fd);
      if (previous !== undefined) fs.closeSync(previous);
    }
    return operation(parent, fd);
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function inAbsoluteDirectory(absolute, operation) {
  if (inSessionDirectory(absolute)) throw new ReachError('artifact directory is outside the read scope');
  const root = path.parse(absolute).root;
  return inDirectory(root, absolute.slice(root.length).split(path.sep).filter(Boolean), operation);
}

function readArtifact(root, relative, limit, prefixLength) {
  const parts = relative.split('/');
  const leaf = parts.pop();
  return inDirectory(root, parts, (parent) => {
    const contents = readBoundedFile(path.join(parent, leaf), limit, { followLink: false, refuseGrowth: true });
    const bytes = prefixLength === undefined ? contents : contents.subarray(0, prefixLength);
    return { bytes, sha256: sha256(bytes) };
  });
}

const utf8 = new TextDecoder('utf-8', { fatal: true });

function readObject(artifact) {
  const value = parseBoundedJson(utf8.decode(artifact.bytes),
    { maxBytes: artifact.bytes.length, maxNodes: 1_000_000, maxDepth: 64 });
  if (!isRecord(value)) throw new ReachError('artifact must be a JSON object');
  return value;
}

function readClosedRun(stateRoot, runId) {
  let artifact, record, identity;
  try {
    ({ artifact, identity } = inDirectory(stateRoot, [runId], (dir, fd) => ({
      artifact: readArtifact(dir, 'record.json', RECORD_LIMIT),
      identity: fs.fstatSync(fd, { bigint: true }),
    })));
    record = readObject(artifact);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw new ReachError(`${runId}: execution record unavailable`);
  }
  const version = record.format;
  const commit = record.subject?.pinnedRevision?.commit;
  const repositoryId = record.subject?.repository?.repositoryId;
  const url = record.subject?.repository?.url;
  const locator = typeof url !== 'string' ? undefined
    : isNormalisedLocator(url) ? url : dossierLocator(url).url;
  const closed = typeof record.closedAt === 'string' ? Date.parse(record.closedAt) : NaN;
  if (!['polaris-dossier-execution-record/1', 'polaris-dossier-execution-record/2'].includes(version)
    || record.mode !== 'operator-agent' || record.runId !== runId || typeof commit !== 'string' || !GIT_ID.test(commit)
    || typeof repositoryId !== 'string' || repositoryId.length === 0 || locator === undefined
    || !Number.isFinite(closed) || new Date(closed).toISOString() !== record.closedAt
    || !Array.isArray(record.stored?.files)) {
    throw new ReachError(`${runId}: execution record has invalid provenance`);
  }
  const renders = record.stored.files.filter((file) => typeof file?.path === 'string' && SITE_MACHINE.test(file.path));
  if (renders.some(({ path: file }) => !Number.isSafeInteger(Number(SITE_MACHINE.exec(file)[1])))) {
    throw new ReachError(`${runId}: stored site number is invalid`);
  }
  const latest = renders.sort((a, b) => Number(SITE_MACHINE.exec(b.path)[1]) - Number(SITE_MACHINE.exec(a.path)[1]))[0];
  if (latest === undefined) return null;
  return { stateRoot, runId, identity, repositoryId, locator, commit, closed, record, latest, recordSha256: artifact.sha256 };
}

function readRetained(run, relative, limit, { appendOnly = false } = {}) {
  const rows = run.record.stored.files.filter((row) => row?.path === relative);
  if (rows.length !== 1 || !Number.isSafeInteger(rows[0].bytes) || rows[0].bytes <= 0 || rows[0].bytes > limit
    || typeof rows[0].sha256 !== 'string' || !DIGEST.test(rows[0].sha256)) {
    throw new ReachError(`${run.runId}: no unique retained binding for ${relative}`);
  }
  let artifact;
  try {
    artifact = inDirectory(run.stateRoot, [run.runId], (dir, fd) => {
      const opened = fs.fstatSync(fd, { bigint: true });
      if (opened.dev !== run.identity.dev || opened.ino !== run.identity.ino) {
        throw new ReachError('run directory changed after the execution record was read');
      }
      const recordedLength = rows[0].bytes;
      return appendOnly
        ? readArtifact(dir, relative, limit, recordedLength)
        : readArtifact(dir, relative, recordedLength);
    });
  } catch {
    throw new ReachError(`${run.runId}: unreadable retained ${relative}`);
  }
  if (artifact.bytes.length !== rows[0].bytes || artifact.sha256 !== rows[0].sha256) {
    throw new ReachError(`${run.runId}: retained ${relative} differs from the execution record`);
  }
  return artifact;
}

function policyBinding(run) {
  let binding = run.record.subject.screeningPolicy;
  if (run.record.format === 'polaris-dossier-execution-record/1') {
    // Earlier records placed the screen binding on the checked draft. The
    // execution record snapshots the step log before appending its close
    // receipt, so the render receipt must be in the exact stored prefix.
    const site = path.posix.dirname(run.latest.path);
    const steps = readRetained(run, 'steps.jsonl', RECORD_LIMIT, { appendOnly: true });
    let render;
    try {
      for (const line of utf8.decode(steps.bytes).split('\n').filter(Boolean)) {
        const step = JSON.parse(line);
        if (step?.format === 'polaris-dossier-step/1' && step.step === 'render' && step.outcome === 'rendered' && step.site === site) render = step;
      }
    } catch {
      throw new ReachError(`${run.runId}: retained step log cannot be read`);
    }
    const revision = render?.draftRevision;
    if (!Number.isSafeInteger(revision) || revision < 0) throw new ReachError(`${run.runId}: rendered draft revision is unknown`);
    const check = readObject(readRetained(run, `checks/rev-${revision}.json`, RECORD_LIMIT));
    if (check.format !== 'polaris-dossier-check/1' || check.runId !== run.runId || check.revision !== revision
      || check.pinnedRevision !== run.commit || check.outcome !== 'passed') {
      throw new ReachError(`${run.runId}: check record does not bind the rendered draft`);
    }
    binding = check.screeningPolicy;
  }
  if (!isRecord(binding) || typeof binding.policyId !== 'string' || typeof binding.policyVersion !== 'string'
    || typeof binding.sha256 !== 'string' || !DIGEST.test(binding.sha256)) {
    throw new ReachError(`${run.runId}: screening policy binding is unknown`);
  }
  return binding;
}

function readPolicy(file) {
  try {
    const absolute = path.resolve(file);
    const policy = inAbsoluteDirectory(path.dirname(absolute),
      (dir) => readArtifact(dir, path.basename(absolute), 1_048_576));
    const { policyId, policyVersion } = readObject(policy);
    if (typeof policyId !== 'string' || typeof policyVersion !== 'string') throw new ReachError('policy identity is invalid');
    return { bytes: policy.bytes, sha256: policy.sha256, policyId, policyVersion };
  } catch {
    throw new ReachError('screening policy input is unreadable');
  }
}

const samePolicy = (binding, policy) => binding.policyId === policy.policyId
  && binding.policyVersion === policy.policyVersion && binding.sha256 === policy.sha256;

function measure(run, policy) {
  const visibility = run.record.subject.visibility?.value;
  const applied = buildDossierScreen(policy.bytes, true,
    { repository: `repository:${run.repositoryId}`, commit: run.commit },
    visibility === 'private' || visibility === 'public' ? visibility : undefined);
  if (!applied.ok || applied.screen.policySha256 !== policy.sha256) throw new ReachError(`${run.runId}: bound policy cannot be applied`);
  const machine = readRetained(run, run.latest.path, MACHINE_LIMIT);
  const value = readObject(machine);
  if (value.format !== 'polaris-dossier-local-machine-view/1' || !Array.isArray(value.sources)) {
    throw new ReachError(`${run.runId}: rendered source population is unavailable`);
  }
  const paths = new Set();
  for (const source of value.sources) {
    const anchor = source?.anchor;
    if (anchor?.targetClass !== 'evidence-artifact-identifier-with-integrity-digest'
      || anchor.targetState !== run.commit || typeof anchor.pathLabel !== 'string' || anchor.pathLabel.length === 0) {
      throw new ReachError(`${run.runId}: a rendered source anchor has invalid provenance`);
    }
    paths.add(anchor.pathLabel);
  }
  const byClass = Object.fromEntries(CLASSES.map((name) => [name, 0]));
  let unclassified = 0;
  for (const repositoryPath of paths) {
    const kind = applied.screen.contentClass(repositoryPath);
    if (CLASSES.includes(kind)) byClass[kind]++;
    else unclassified++;
  }
  return {
    runId: run.runId, pinnedRevision: run.commit, closedAt: run.record.closedAt,
    policySha256: policy.sha256, recordSha256: run.recordSha256, machineSha256: machine.sha256,
    sourceEntries: value.sources.length, distinctPaths: paths.size, byClass, unclassified,
  };
}

function compare(stateRoot, successorId, baselinePolicy, successorPolicy) {
  if (!RUN_ID.test(successorId)) throw new ReachError('successor requires a run ID of the form run-<32 hex digits>');
  if (baselinePolicy.sha256 === successorPolicy.sha256) throw new ReachError('comparison requires two policy digests');
  return inAbsoluteDirectory(path.resolve(stateRoot),
    (root) => compareClosedRuns(root, successorId, baselinePolicy, successorPolicy));
}

function compareClosedRuns(root, successorId, baselinePolicy, successorPolicy) {
  const successor = readClosedRun(root, successorId);
  if (successor === null || !samePolicy(policyBinding(successor), successorPolicy)) {
    throw new ReachError('successor requires a closed rendered run bound to the successor policy');
  }
  if (successor.record.configuration?.declared?.operatorIsOwner !== true) {
    throw new ReachError('successor run does not declare the operator as the owner');
  }
  const earlier = fs.readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && RUN_ID.test(entry.name) && entry.name !== successorId)
    .map((entry) => readClosedRun(root, entry.name))
    .filter((run) => run !== null && run.repositoryId === successor.repositoryId
      && run.locator === successor.locator && run.closed < successor.closed)
    .sort((a, b) => b.closed - a.closed || a.runId.localeCompare(b.runId));
  const baseline = earlier.find((run) => samePolicy(policyBinding(run), baselinePolicy));
  if (baseline === undefined) throw new ReachError('no earlier closed render of the same repository binds the baseline policy');

  const before = measure(baseline, baselinePolicy);
  const after = measure(successor, successorPolicy);
  return {
    format: 'syzygy-dossier-cited-source-reach/1',
    label: 'Inferred',
    metric: 'Distinct repository paths in the latest stored rendered source-anchor list, classified under each run’s bound screening policy.',
    samePinnedRevision: before.pinnedRevision === after.pinnedRevision,
    baseline: before,
    successor: after,
    delta: {
      distinctPaths: after.distinctPaths - before.distinctPaths,
      byClass: Object.fromEntries(CLASSES.map((name) => [name, after.byClass[name] - before.byClass[name]])),
      unclassified: after.unclassified - before.unclassified,
    },
  };
}

const USAGE = 'node scripts/dossier_cited_source_reach.mjs --state-root DIR --successor-run run-HEX --baseline-policy FILE --successor-policy FILE';

export function main(argv) {
  const options = Object.fromEntries(['state-root', 'successor-run', 'baseline-policy', 'successor-policy'].map((name) => [name, { type: 'string' }]));
  try {
    const { values } = parseArgs({ args: argv, options });
    if (Object.keys(options).some((name) => !values[name])) throw new ReachError(USAGE);
    if (process.platform !== 'linux' || !fs.existsSync('/proc/self/fd')) {
      throw new ReachError('comparison requires Linux with /proc/self/fd available');
    }
    const report = compare(values['state-root'], values['successor-run'], readPolicy(values['baseline-policy']), readPolicy(values['successor-policy']));
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return 0;
  } catch (error) {
    // Files, JSON values and OS errors from the supplied run may hold secrets.
    process.stderr.write(`Unknown: ${error instanceof ReachError ? error.message : 'invalid arguments or unreadable state root'}\n`);
    return 1;
  }
}

if (path.resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
