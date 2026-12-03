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

function measuredUsage(scale) {
  const tokens = (factor) => ({
    input: count(3 * factor), output: count(2 * factor), cacheCreation: count(factor),
    cacheRead: count(0), total: count(6 * factor),
  });
  const session = { label: 'Inferred', transcripts: 1, responses: 1, tokens: tokens(scale), spanMs: { state: 'measured', ms: 500 } };
  return {
    format: SESSION_USAGE_FORMAT, basis: SESSION_USAGE_BASIS, money: NO_PRICE_RECEIPT, label: 'Inferred',
    sessions: SESSION_ROLES.map((role) => ({ role, ...session })),
    total: { responses: count(4), tokens: tokens(4 * scale), spanMs: { state: 'measured', ms: 4000 } },
  };
}

test('projects a stable ordered row per run from current and historical close records', (t) => {
  const root = directory(t);
  const first = runId('a');
  const second = runId('b');
  const current = writeRecord(root, second, record(second, {
    sessionUsage: measuredUsage(1),
    stepMeasures: {
      format: STEP_MEASURES_FORMAT, label: 'Inferred',
      rows: { retained: 8, rejected: 0, omitted: 0 },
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

test('deduplicates earlier and stored rows against an independent numeric oracle', (t) => {
  const root = directory(t);
  const id = runId('a');
  const historical = record(id, {
    sessionUsage: measuredUsage(1),
    stepMeasures: {
      format: STEP_MEASURES_FORMAT, label: 'Inferred', rows: { retained: 3, rejected: 0, omitted: 0 },
      elapsedMs: { toClose: { state: 'measured', ms: 0 } },
      reviewRounds: {
        fidelity: { state: 'counted', opened: 0, paired: 0, unfinished: 0 },
        design: { state: 'counted', opened: 1, paired: 1, unfinished: 0 },
      },
    },
  });
  const row = {
    runId: id, closedAt, label: 'Inferred',
    elapsedMs: { label: 'Inferred', value: 0 },
    tokens: { label: 'Inferred', value: 24 },
    money: { label: 'Unknown', why: 'no-price-receipt' },
    pairedReviewRounds: {
      fidelity: { label: 'Inferred', value: 0 },
      design: { label: 'Inferred', value: 1 },
    },
    operatorActions: { label: 'Unknown', why: 'no-people-measurement-in-record' },
    operatorMinutes: { label: 'Unknown', why: 'no-people-measurement-in-record' },
    panelMinutes: { label: 'Unknown', why: 'no-people-measurement-in-record' },
  };
  const reorderedRow = {
    ...Object.fromEntries(Object.entries(row).reverse()),
    tokens: { value: 24, label: 'Inferred' },
    pairedReviewRounds: { design: { value: 1, label: 'Inferred' }, fidelity: { value: 0, label: 'Inferred' } },
  };
  const earlier = writeRecord(path.join(root, 'earlier'), id, historical);
  const stored = writeRecord(path.join(root, 'stored'), id, { ...historical, costLedger: reorderedRow });
  const mixed = ledger(earlier, stored);
  const reversed = ledger(stored, earlier);
  assert.equal(mixed.status, 0, mixed.stderr);
  assert.equal(reversed.status, 0, reversed.stderr);
  assert.equal(reversed.stdout, mixed.stdout);
  assert.deepEqual(JSON.parse(mixed.stdout).runs, [row]);

  const tampered = writeRecord(root, id, { ...historical, costLedger: { ...row, tokens: { label: 'Unknown', why: canary } } });
  const signedZero = writeRecord(path.join(root, 'signed-zero'), id, { ...historical, costLedger: row });
  const text = readFileSync(signedZero, 'utf8');
  const mutated = text.replace('"elapsedMs":{"label":"Inferred","value":0}', '"elapsedMs":{"label":"Inferred","value":-0}');
  assert.notEqual(mutated, text);
  writeFileSync(signedZero, mutated);
  for (const file of [tampered, signedZero]) {
    const refused = ledger(earlier, file);
    assert.equal(refused.status, 1);
    assert.equal(refused.stdout, '');
    assert.match(refused.stderr, /record 2: stored cost ledger row disagrees/u);
    assert.equal(refused.stderr.includes(canary), false);
  }
});

test('keeps contradictory step-measure bases separate from independently admitted quantities', (t) => {
  const root = directory(t);
  const id = runId('a');
  const measures = {
    format: STEP_MEASURES_FORMAT, label: 'Inferred',
    elapsedMs: { toClose: { state: 'measured', ms: 0 } },
    reviewRounds: {
      fidelity: { state: 'counted', opened: 0, paired: 0, unfinished: 0 },
      design: { state: 'counted', opened: 0, paired: 0, unfinished: 0 },
    },
  };
  const stepUnknown = { label: 'Unknown', why: 'step-measures-unavailable' };
  for (const rows of [
    { retained: 1, rejected: 1, omitted: 1 },
    { retained: 0, rejected: 0, omitted: 0 },
    { retained: 10_001, rejected: 0, omitted: 0 },
    undefined,
  ]) {
    const result = ledger(writeRecord(root, id, record(id, { stepMeasures: { ...measures, rows }, sessionUsage: measuredUsage(1) })));
    assert.equal(result.status, 0, result.stderr);
    const [row] = JSON.parse(result.stdout).runs;
    assert.deepEqual(row.elapsedMs, stepUnknown);
    assert.deepEqual(row.pairedReviewRounds, { fidelity: stepUnknown, design: stepUnknown });
    assert.deepEqual(row.tokens, { label: 'Inferred', value: 24 });
  }
  const result = ledger(writeRecord(root, id, record(id, {
    stepMeasures: {
      ...measures,
      rows: { retained: 1, rejected: 0, omitted: 0 },
      elapsedMs: { toClose: { state: 'measured', ms: -1 } },
      reviewRounds: { ...measures.reviewRounds, fidelity: { state: 'counted', opened: 1, paired: 1, unfinished: 0 } },
    },
  })));
  assert.equal(result.status, 0, result.stderr);
  const [row] = JSON.parse(result.stdout).runs;
  assert.deepEqual(row.elapsedMs, { label: 'Unknown', why: 'elapsed-time-unavailable' });
  assert.deepEqual(row.pairedReviewRounds, {
    fidelity: { label: 'Unknown', why: 'review-rounds-unavailable' },
    design: { label: 'Inferred', value: 0 },
  });
});

test('requires counted token totals to agree with session rows and keeps measured zero', (t) => {
  const root = directory(t);
  const id = runId('d');
  const zero = measuredUsage(0);
  const unknownAuthor = {
    ...zero,
    sessions: [{ role: 'author', label: 'Unknown', why: 'no-transcript' }, ...zero.sessions.slice(1)],
  };
  const unrelatedTotal = { ...measuredUsage(1), total: zero.total };
  const fieldsDisagree = {
    ...zero,
    total: { ...zero.total, tokens: { ...zero.total.tokens, input: count(1) } },
  };
  const author = zero.sessions[0];
  const roleTotalDisagrees = {
    ...zero,
    sessions: [{ ...author, tokens: { ...author.tokens, total: count(1) } }, ...zero.sessions.slice(1)],
  };
  const examples = [
    [zero, { label: 'Inferred', value: 0 }],
    [unknownAuthor, { label: 'Unknown', why: 'session-unknown' }],
    [unrelatedTotal, { label: 'Unknown', why: 'session-usage-unreadable' }],
    [fieldsDisagree, { label: 'Unknown', why: 'session-usage-unreadable' }],
    [roleTotalDisagrees, { label: 'Unknown', why: 'session-usage-unreadable' }],
  ];
  for (const [sessionUsage, expected] of examples) {
    const file = writeRecord(root, id, record(id, { sessionUsage }));
    const projected = ledger(file);
    assert.equal(projected.status, 0, projected.stderr);
    assert.deepEqual(JSON.parse(projected.stdout).runs[0].tokens, expected);
  }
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

test('refuses parent traversal before a symlink can select a different record', (t) => {
  const root = directory(t);
  const id = runId('e');
  const publicDirectory = path.join(root, 'public');
  const linkParent = path.join(root, 'link-parent');
  const lexicalRecord = writeRecord(publicDirectory, id, record(id));
  const targetRecord = writeRecord(linkParent, id, record(id, { closedAt: '2026-12-03T00:01:00.000Z' }));
  const linkTarget = path.join(linkParent, 'subdir');
  mkdirSync(linkTarget);
  const link = path.join(publicDirectory, 'link');
  symlinkSync(linkTarget, link, 'dir');
  const ambiguous = `${link}/../${id}/record.json`;
  assert.equal(path.resolve(ambiguous), lexicalRecord);
  assert.equal(realpathSync.native(ambiguous), targetRecord);

  const refused = ledger(ambiguous);
  assert.equal(refused.status, 1);
  assert.equal(refused.stdout, '');
  assert.match(refused.stderr, /record 1: expected a run directory's record\.json/u);
});
