import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  NO_PRICE_RECEIPT, SESSION_ROLES, SESSION_USAGE_BASIS, SESSION_USAGE_FORMAT,
} from '../packages/polaris-dossier/dist/session-usage.js';
import { STEP_MEASURES_FORMAT } from '../packages/polaris-dossier/dist/step-measures.js';

const script = fileURLToPath(new URL('./dossier_cost_ledger.mjs', import.meta.url));
const runId = (character) => `run-${character.repeat(32)}`;
const closedAt = '2026-12-03T00:00:00.000Z';
const canary = 'synthetic record body that must stay local';
const count = (value) => ({ state: 'counted', value });

function directory(t) {
  const root = mkdtempSync(path.join(realpathSync(tmpdir()), 'dossier-cost-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function record(id, fields = {}) {
  return {
    format: 'polaris-dossier-execution-record/2',
    runId: id,
    mode: 'operator-agent',
    label: 'Inferred',
    closedAt,
    ...fields,
  };
}

function writeRecord(root, id, doc) {
  const dir = path.join(root, id);
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'record.json');
  writeFileSync(file, JSON.stringify(doc));
  return file;
}

function ledger(...files) {
  return spawnSync(process.execPath, [script, ...files], { encoding: 'utf8' });
}

test('projects a stable ordered row per run from current and historical close records', (t) => {
  const root = directory(t);
  const first = runId('a');
  const second = runId('b');
  const tokens = (scale) => ({
    input: count(3 * scale), output: count(2 * scale), cacheCreation: count(scale),
    cacheRead: count(0), total: count(6 * scale),
  });
  const session = { label: 'Inferred', transcripts: 1, responses: 1, tokens: tokens(1), spanMs: { state: 'measured', ms: 500 } };
  const current = writeRecord(root, second, record(second, {
    sessionUsage: {
      format: SESSION_USAGE_FORMAT, basis: SESSION_USAGE_BASIS, money: NO_PRICE_RECEIPT, label: 'Inferred',
      sessions: SESSION_ROLES.map((role) => ({ role, ...session })),
      total: { responses: count(4), tokens: tokens(4), spanMs: { state: 'measured', ms: 4000 } },
    },
    stepMeasures: {
      format: STEP_MEASURES_FORMAT, label: 'Inferred',
      elapsedMs: { toClose: { state: 'measured', ms: 6500 } },
      reviewRounds: {
        fidelity: { state: 'counted', opened: 3, paired: 2, unfinished: 1 },
        design: { state: 'unknown', why: canary },
      },
    },
    subject: { text: canary },
  }));
  const historical = writeRecord(root, first, record(first, {
    format: 'polaris-dossier-execution-record/1',
    agentUsage: { state: 'declared', tokens: 1000 },
  }));
  const before = readFileSync(current);
  const forward = ledger(current, historical, current);
  const reverse = ledger(historical, current);
  assert.equal(forward.status, 0, forward.stderr);
  assert.equal(reverse.status, 0, reverse.stderr);
  assert.equal(forward.stdout, reverse.stdout);
  assert.equal(forward.stdout.includes(canary), false);
  assert.deepEqual(readFileSync(current), before);
  assert.deepEqual(JSON.parse(forward.stdout).runs, [
    {
      runId: first, closedAt, label: 'Inferred',
      elapsedMs: { label: 'Unknown', why: 'step-measures-not-recorded' },
      tokens: { label: 'Unknown', why: 'session-usage-not-recorded' },
      money: { label: 'Unknown', why: 'no-price-receipt' },
      pairedReviewRounds: {
        fidelity: { label: 'Unknown', why: 'step-measures-not-recorded' },
        design: { label: 'Unknown', why: 'step-measures-not-recorded' },
      },
      operatorActions: { label: 'Unknown', why: 'no-people-measurement-in-record' },
      operatorMinutes: { label: 'Unknown', why: 'no-people-measurement-in-record' },
      panelMinutes: { label: 'Unknown', why: 'no-people-measurement-in-record' },
    },
    {
      runId: second, closedAt, label: 'Inferred',
      elapsedMs: { label: 'Inferred', value: 6500 },
      tokens: { label: 'Inferred', value: 24 },
      money: { label: 'Unknown', why: 'no-price-receipt' },
      pairedReviewRounds: {
        fidelity: { label: 'Inferred', value: 2 },
        design: { label: 'Unknown', why: 'review-rounds-unavailable' },
      },
      operatorActions: { label: 'Unknown', why: 'no-people-measurement-in-record' },
      operatorMinutes: { label: 'Unknown', why: 'no-people-measurement-in-record' },
      panelMinutes: { label: 'Unknown', why: 'no-people-measurement-in-record' },
    },
  ]);
});

test('preserves a recorded Unknown and refuses to choose between conflicting rows of one run', (t) => {
  const root = directory(t);
  const id = runId('c');
  const unknown = writeRecord(root, id, record(id, {
    sessionUsage: { format: SESSION_USAGE_FORMAT, basis: SESSION_USAGE_BASIS, money: NO_PRICE_RECEIPT, label: 'Unknown', why: 'operator-started' },
  }));
  const projected = ledger(unknown);
  assert.equal(projected.status, 0, projected.stderr);
  assert.deepEqual(JSON.parse(projected.stdout).runs[0].tokens, { label: 'Unknown', why: 'operator-started' });

  const different = writeRecord(path.join(root, 'copy'), id, record(id, {
    closedAt: '2026-12-03T00:01:00.000Z',
  }));
  const conflict = ledger(unknown, different);
  assert.equal(conflict.status, 1);
  assert.equal(conflict.stdout, '');
  assert.match(conflict.stderr, /conflicting projections for run-/u);
});

test('refuses foreign identity, linked records and private session paths without copying input', (t) => {
  const root = directory(t);
  const id = runId('a');
  const good = writeRecord(path.join(root, 'good'), id, record(id));
  const mismatch = writeRecord(root, id, record(runId('f'), { raw: canary }));
  const linked = path.join(root, 'linked', id, 'record.json');
  mkdirSync(path.dirname(linked), { recursive: true });
  symlinkSync(good, linked);
  const alias = path.join(root, 'alias', id, 'record.json');
  mkdirSync(path.dirname(path.dirname(alias)));
  symlinkSync(path.dirname(good), path.dirname(alias), 'dir');
  const privatePath = path.join(root, `${id}.agents`, id, 'record.json');

  const examples = [
    [mismatch, /record 2: unsupported close format, run identity or close instant/u],
    [linked, /record 2: cannot read a bounded Execution Record/u],
    [alias, /record 2: cannot read a bounded Execution Record/u],
    [privatePath, /record 2: expected a run directory's record\.json/u],
  ];
  for (const [given, diagnostic] of examples) {
    const refused = ledger(good, given);
    assert.equal(refused.status, 1);
    assert.equal(refused.stdout, '');
    assert.match(refused.stderr, diagnostic);
    assert.equal(refused.stderr.includes(canary), false);
  }
});
