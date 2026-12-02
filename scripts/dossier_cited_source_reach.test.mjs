import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./dossier_cited_source_reach.mjs', import.meta.url));
const policy = (version) => fileURLToPath(new URL(
  `../.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v${version}.json`, import.meta.url));
const oldPolicy = policy(1);
const newPolicy = policy(2);
const syntheticSentinel = 'a synthetic statement the comparison must never emit';
const oid = 'a'.repeat(40);
const runId = (hex) => `run-${hex.repeat(32)}`;
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dossier-reach-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

function putRun(root, {
  id, closedAt, policyFile, files,
  repositoryId = 'synthetic-project', url = 'example.test/group/project', pinned = oid, legacy = false,
}) {
  const dir = path.join(root, id);
  const stored = [];
  const writeBytes = (relative, bytes) => {
    fs.mkdirSync(path.dirname(path.join(dir, relative)), { recursive: true });
    fs.writeFileSync(path.join(dir, relative), bytes);
    stored.push({ path: relative, bytes: bytes.length, sha256: digest(bytes) });
  };
  const write = (relative, value) => writeBytes(relative, Buffer.from(JSON.stringify(value)));
  const policyBytes = fs.readFileSync(policyFile);
  const { policyId, policyVersion } = JSON.parse(policyBytes);
  const binding = { policyId, policyVersion, sha256: digest(policyBytes) };
  write('site/0/machine.json', { format: 'polaris-dossier-local-machine-view/1', sources: [] });
  write('site/10/machine.json', {
    format: 'polaris-dossier-local-machine-view/1',
    sources: files.map((pathLabel) => ({
      anchor: { targetClass: 'evidence-artifact-identifier-with-integrity-digest', targetState: pinned, pathLabel },
    })),
    claims: [{ text: syntheticSentinel }],
  });
  if (legacy) {
    writeBytes('steps.jsonl', Buffer.from(JSON.stringify({
      format: 'polaris-dossier-step/1', step: 'render', at: closedAt, outcome: 'rendered', site: 'site/10', draftRevision: 4,
    }) + '\n'));
    write('checks/rev-4.json', {
      format: 'polaris-dossier-check/1', runId: id, pinnedRevision: pinned, revision: 4, outcome: 'passed', screeningPolicy: binding,
    });
  }
  write('record.json', {
    format: `polaris-dossier-execution-record/${legacy ? 1 : 2}`, runId: id, mode: 'operator-agent', closedAt,
    subject: { repository: { repositoryId, url }, pinnedRevision: { commit: pinned }, ...(legacy ? {} : { screeningPolicy: binding }) },
    configuration: { declared: { operatorIsOwner: true } },
    steps: { entries: [{ step: 'render', at: closedAt, outcome: 'rendered' }], unreadable: 0, label: 'Inferred' },
    stored: { files: stored },
  });
  if (legacy) {
    fs.appendFileSync(path.join(dir, 'steps.jsonl'), JSON.stringify({
      format: 'polaris-dossier-step/1', step: 'close', at: closedAt, outcome: 'closed', usage: 'not-recorded',
    }) + '\n');
  }
  return dir;
}

function compare(root, successor = runId('f')) {
  return spawnSync(process.execPath, [script, '--state-root', root, '--successor-run', successor,
    '--baseline-policy', oldPolicy, '--successor-policy', newPolicy], { encoding: 'utf8' });
}

test('counts distinct rendered paths by bound policy and picks the most recent earlier baseline for the same repository', (t) => {
  const root = fixture(t);
  putRun(root, { id: runId('1'), closedAt: '2026-11-18T00:00:00.000Z', policyFile: oldPolicy, files: [] });
  putRun(root, { id: runId('2'), closedAt: '2026-11-19T00:00:00.000Z', policyFile: oldPolicy,
    url: 'https://example.test/group/project.git', files: ['src/cache.c', 'README.md', 'README.md'], legacy: true });
  putRun(root, { id: runId('3'), closedAt: '2026-11-20T00:00:00.000Z', policyFile: oldPolicy, files: [], repositoryId: 'other-project' });
  putRun(root, { id: runId('4'), closedAt: '2026-11-22T00:00:00.000Z', policyFile: oldPolicy, files: [] });
  putRun(root, { id: runId('5'), closedAt: '2026-11-20T00:00:00.000Z', policyFile: oldPolicy, files: [], url: 'other.example.test/group/project' });
  putRun(root, { id: runId('f'), closedAt: '2026-11-21T00:00:00.000Z', policyFile: newPolicy,
    pinned: 'b'.repeat(40), files: ['src/cache.c', 'README.md', 'packages/cache/README.md', 'docs/architecture.md', 'config/defaults.toml'] });
  fs.mkdirSync(path.join(root, `${runId('f')}.agents`));
  fs.writeFileSync(path.join(root, `${runId('f')}.agents`, 'record.json'), syntheticSentinel);
  const result = compare(root);
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.label, 'Inferred');
  assert.equal(report.baseline.runId, runId('2'));
  assert.equal(report.baseline.sourceEntries, 3);
  assert.equal(report.baseline.distinctPaths, 2);
  assert.deepEqual(report.baseline.byClass, { 'code-content': 1, 'project-documentation': 1, 'governance-text': 0 });
  assert.deepEqual(report.successor.byClass, { 'code-content': 2, 'project-documentation': 2, 'governance-text': 1 });
  assert.deepEqual(report.delta, { distinctPaths: 3, byClass: { 'code-content': 1, 'project-documentation': 1, 'governance-text': 1 }, unclassified: 0 });
  assert.equal(report.samePinnedRevision, false);
  assert.doesNotMatch(result.stdout, /src\/cache\.c|README|synthetic statement/u);
});

test('refuses a stale latest render without falling back to an earlier render or emitting stored text', (t) => {
  const root = fixture(t);
  putRun(root, { id: runId('2'), closedAt: '2026-11-19T00:00:00.000Z', policyFile: oldPolicy, files: ['src/cache.c'] });
  const after = putRun(root, { id: runId('f'), closedAt: '2026-11-21T00:00:00.000Z', policyFile: newPolicy, files: ['src/cache.c'] });
  const machine = path.join(after, 'site', '10', 'machine.json');
  const previous = fs.readFileSync(machine, 'utf8');
  fs.writeFileSync(machine, previous.replace('src/cache.c', 'src/other.c'));
  const result = compare(root);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /Unknown: .*retained site\/10\/machine\.json differs/);
  assert.doesNotMatch(result.stderr, /synthetic statement|src\/other\.c/u);
});

test('refuses missing prior-policy evidence instead of treating it as zero cited paths', (t) => {
  const root = fixture(t);
  putRun(root, { id: runId('f'), closedAt: '2026-11-21T00:00:00.000Z', policyFile: newPolicy, files: ['src/cache.c'] });
  const result = compare(root);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /Unknown: no earlier closed render/u);
});

test('refuses a retained site directory linked into a synthetic session directory', (t) => {
  const root = fixture(t);
  putRun(root, { id: runId('2'), closedAt: '2026-11-19T00:00:00.000Z', policyFile: oldPolicy, files: ['src/cache.c'] });
  const id = runId('f');
  const after = putRun(root, { id, closedAt: '2026-11-21T00:00:00.000Z', policyFile: newPolicy, files: ['src/cache.c'] });
  const site = path.join(after, 'site', '10');
  const sessions = path.join(root, `${id}.agents`);
  const linked = path.join(sessions, 'site');
  fs.mkdirSync(sessions);
  fs.renameSync(site, linked);
  fs.symlinkSync(linked, site);

  const result = compare(root);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /Unknown: .*unreadable retained site\/10\/machine\.json/u);
  assert.doesNotMatch(result.stderr, /synthetic statement|\.agents/u);
});

test('refuses a modified legacy step log prefix even when the close receipt remains', (t) => {
  const root = fixture(t);
  const before = putRun(root, {
    id: runId('2'), closedAt: '2026-11-19T00:00:00.000Z', policyFile: oldPolicy, files: ['src/cache.c'], legacy: true,
  });
  putRun(root, { id: runId('f'), closedAt: '2026-11-21T00:00:00.000Z', policyFile: newPolicy, files: ['src/cache.c'] });
  const steps = path.join(before, 'steps.jsonl');
  const previous = fs.readFileSync(steps, 'utf8');
  fs.writeFileSync(steps, previous.replace('"draftRevision":4', '"draftRevision":5'));

  const result = compare(root);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /Unknown: .*retained steps\.jsonl differs/u);
});
