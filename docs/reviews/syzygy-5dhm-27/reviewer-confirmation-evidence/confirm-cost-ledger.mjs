import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve('confirmation-fixtures');
const runId = 'run-0123456789abcdef0123456789abcdef';
const closedAt = '2026-12-03T00:00:00.000Z';
const format = 'polaris-dossier-execution-record/2';
const mode = 'operator-agent';
const inference = (value) => ({ label: 'Inferred', value });
const unknown = (why) => ({ label: 'Unknown', why });
const counted = (value) => ({ state: 'counted', value });
const base = { format, runId, mode, label: 'Inferred', closedAt };
const people = unknown('no-people-measurement-in-record');
const noMoney = unknown('no-price-receipt');
const sharedUnavailable = unknown('step-measures-unavailable');
const stepMissing = unknown('step-measures-not-recorded');
const missingTokens = unknown('session-usage-not-recorded');
const canary = 'synthetic-value-must-stay-out-of-a-refusal';
const row = (elapsedMs, fidelity, design, tokens = missingTokens) => ({
  runId, closedAt, label: 'Inferred', elapsedMs, tokens, money: noMoney,
  pairedReviewRounds: { fidelity, design }, operatorActions: people, operatorMinutes: people, panelMinutes: people,
});
const emptySteps = row(stepMissing, stepMissing, stepMissing);
const consistent = {
  format: 'polaris-dossier-step-measures/1', label: 'Inferred', rows: { retained: 3, rejected: 0, omitted: 0 },
  elapsedMs: { toClose: { state: 'measured', ms: 0 } },
  reviewRounds: {
    fidelity: { state: 'counted', opened: 0, paired: 0, unfinished: 0 },
    design: { state: 'counted', opened: 1, paired: 1, unfinished: 0 },
  },
};
const tokenParts = (n) => ({ input: counted(n), output: counted(0), cacheCreation: counted(0), cacheRead: counted(0), total: counted(n) });
const used = {
  format: 'polaris-dossier-session-usage/1',
  basis: "read by Syzygy from the agent tool's own transcripts in the private home Syzygy gave each session it launched; each session can write its home, so every figure is Inferred and none is a provider receipt",
  label: 'Inferred', money: noMoney,
  sessions: ['author', 'inventory', 'fidelity', 'design'].map((role) => ({
    role, label: 'Inferred', transcripts: 1, responses: 1, tokens: tokenParts(7), spanMs: { state: 'measured', ms: 1 },
  })),
  total: { responses: counted(4), tokens: tokenParts(28), spanMs: { state: 'measured', ms: 1 } },
};
const wholeUsage = (why) => ({ format: used.format, basis: used.basis, label: 'Unknown', money: noMoney, why });
function pathname(name) {
  const dir = path.join(root, name, runId);
  mkdirSync(dir, { recursive: true });
  return path.join(dir, 'record.json');
}
function write(name, doc) {
  const file = pathname(name);
  writeFileSync(file, JSON.stringify(doc));
  return file;
}
function ledger(...files) {
  return spawnSync(process.execPath, [path.resolve('repo/scripts/dossier_cost_ledger.mjs'), ...files], { encoding: 'utf8' });
}
function succeeds(expected, ...files) {
  const result = ledger(...files);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  assert.deepEqual(JSON.parse(result.stdout).runs, [expected]);
  return result.stdout;
}
const original = '/home/orca/.tmp/syzygy-looper-4.qjXaYO/lane4-r3s3-residual/normative-draft/ordinary-close-contradictory-retained-measures.record.json';
const originalFixture = pathname('exact-original-contradiction');
copyFileSync(original, originalFixture);
writeFileSync('confirmation-original-contradiction.actual.json', succeeds(row(sharedUnavailable, sharedUnavailable, sharedUnavailable), originalFixture));
console.log('Original byte-exact contradictory record produced the three expected step-measures-unavailable values and no known zeros.');

const stepCases = [
  ['step missing', undefined, stepMissing, stepMissing, stepMissing],
  ['step malformed', { ...consistent, format: 'wrong' }, sharedUnavailable, sharedUnavailable, sharedUnavailable],
  ['step rejected', { ...consistent, rows: { retained: 3, rejected: 1, omitted: 0 } }, sharedUnavailable, sharedUnavailable, sharedUnavailable],
  ['step omitted', { ...consistent, rows: { retained: 3, rejected: 0, omitted: 1 } }, sharedUnavailable, sharedUnavailable, sharedUnavailable],
  ['step over limit', { ...consistent, rows: { retained: 10001, rejected: 0, omitted: 0 } }, sharedUnavailable, sharedUnavailable, sharedUnavailable],
  ['step limit', { ...consistent, rows: { retained: 10000, rejected: 0, omitted: 0 } }, inference(0), inference(0), inference(1)],
  ['step capacity', { ...consistent, label: 'Unknown', why: 'record-capacity' }, sharedUnavailable, sharedUnavailable, sharedUnavailable],
  ['step elapsed invalid', { ...consistent, elapsedMs: { toClose: { state: 'measured', ms: -1 } } }, unknown('elapsed-time-unavailable'), inference(0), inference(1)],
  ['step round count impossible', { ...consistent, rows: { retained: 1, rejected: 0, omitted: 0 } }, inference(0), inference(0), unknown('review-rounds-unavailable')],
];
for (const [name, stepMeasures, elapsed, fidelity, design] of stepCases) {
  succeeds(row(elapsed, fidelity, design, inference(28)), write(name, { ...base, stepMeasures, sessionUsage: used }));
  console.log(name);
}
const runTokenUnknown = (why) => ({ ...used, total: { ...used.total, tokens: { ...used.total.tokens, total: { state: 'unknown', why } } } });
const firstRole = (value) => [value, ...used.sessions.slice(1)];
const tokenCases = [
  ['token missing', undefined, missingTokens],
  ['token malformed', { ...used, sessions: [] }, unknown('session-usage-unreadable')],
  ['operator-started', wholeUsage('operator-started'), unknown('operator-started')],
  ['launched-marker-unreadable', wholeUsage('launched-marker-unreadable'), unknown('launched-marker-unreadable')],
  ['token role has precedence', { ...runTokenUnknown('field-unreadable'), sessions: firstRole({ role: 'author', label: 'Unknown', why: 'no-transcript' }) }, unknown('session-unknown')],
  ...['field-unreadable', 'sum-not-exact-integer', 'session-unknown'].map((why) => [`token run reason ${why}`, runTokenUnknown(why), unknown(why)]),
  ['token components disagree', { ...used, total: { ...used.total, tokens: tokenParts(29) } }, unknown('session-usage-unreadable')],
  ['token role total disagrees', { ...used, sessions: firstRole({ ...used.sessions[0], tokens: { ...tokenParts(7), total: counted(6) } }) }, unknown('session-usage-unreadable')],
  ['token valid measured zero', { ...used, sessions: used.sessions.map((role) => ({ ...role, tokens: tokenParts(0) })), total: { ...used.total, tokens: tokenParts(0) } }, inference(0)],
];
for (const [name, sessionUsage, tokens] of tokenCases) {
  succeeds({ ...emptySteps, tokens }, write(name, { ...base, sessionUsage }));
  console.log(name);
}
const clean = { ...base, stepMeasures: consistent, sessionUsage: used };
const expected = row(inference(0), inference(0), inference(1), inference(28));
const reordered = JSON.parse(JSON.stringify(expected), (_key, value) => value !== null && typeof value === 'object'
  ? Object.fromEntries(Object.entries(value).reverse()) : value);
const legacy = write('mixed-earlier', clean);
const stored = write('mixed-persisted', { ...clean, costLedger: reordered });
const forward = succeeds(expected, legacy, stored);
assert.equal(succeeds(expected, stored, legacy), forward);
writeFileSync('confirmation-mixed-rows.actual.json', forward);
console.log('Both mixed-input orders emitted the same single independently literal row after nested key reversal.');

const wrong = write('wrong-value', { ...clean, costLedger: { ...expected, tokens: unknown(canary) } });
const extra = write('extra-member', { ...clean, costLedger: { ...expected, other: canary } });
const type = write('wrong-type', { ...clean, costLedger: { ...expected, tokens: { label: 'Inferred', value: '28' } } });
const signed = write('signed-zero', { ...clean, costLedger: expected });
const text = readFileSync(signed, 'utf8');
const mutated = text.replace('"elapsedMs":{"label":"Inferred","value":0}', '"elapsedMs":{"label":"Inferred","value":-0}');
assert.notEqual(mutated, text);
writeFileSync(signed, mutated);
for (const file of [wrong, extra, type, signed]) {
  const result = ledger(legacy, file);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, 'record 2: stored cost ledger row disagrees with the Execution Record\n');
  assert(!result.stderr.includes(canary));
}
console.log('Extra member, different type, canary tampering and signed negative zero each refused with the fixed diagnostic and empty stdout.');
