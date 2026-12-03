#!/usr/bin/env node
// Offline R3 cost ledger for an explicit list of closed Execution Records.
// Build: node scripts/clean_build.mjs packages/polaris-dossier
// Usage: node scripts/dossier_cost_ledger.mjs <run-dir>/record.json [...] > cost-ledger.json
// The script reads no other run files and writes only to stdout and stderr.
import { closeSync, constants, openSync } from 'node:fs';
import path from 'node:path';
import { parseBoundedJson } from '@syzygy/polaris-generation-core/live';
import { decodeUtf8, isRecord } from '@syzygy/support';
import { readBoundedFile } from '../packages/polaris-dossier/dist/check-record-read.js';
import {
  CLOSE_RECORD_JSON_LIMITS, EXECUTION_RECORD_FORMAT,
} from '../packages/polaris-dossier/dist/close.js';
import { isSessionUsage, NO_PRICE_RECEIPT } from '../packages/polaris-dossier/dist/session-usage.js';
import { RUN_ID, RUN_LAYOUT } from '../packages/polaris-dossier/dist/state-directory.js';
import {
  REVIEW_KINDS, STEP_MEASURES_FORMAT, utcInstantMs,
} from '../packages/polaris-dossier/dist/step-measures.js';

const USAGE = 'usage: node scripts/dossier_cost_ledger.mjs <run-dir>/record.json [...]';
const CLOSE_FORMATS = new Set(['polaris-dossier-execution-record/1', EXECUTION_RECORD_FORMAT]);
const PRIVATE_DIRECTORY = /^run-.*\.(agents|sessions)$/u;
const DIRECTORY_FLAGS = constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW;
const BASIS = 'Numeric projection of the supplied closed Execution Records. Stored values are Inferred.';
const TOKEN_COMPONENTS = ['input', 'output', 'cacheCreation', 'cacheRead'];
const isCount = (value) => Number.isSafeInteger(value) && value >= 0;
const known = (value) => ({ label: 'Inferred', value });
const unknown = (why) => ({ label: 'Unknown', why });
const PEOPLE_MEASUREMENT = unknown('no-people-measurement-in-record');

function readRecordBytes(directory) {
  const root = path.parse(directory).root;
  let parent = root;
  let fd;
  try {
    // As in the cited-source report, pin each non-link parent before opening its child.
    for (const name of directory.slice(root.length).split(path.sep)) {
      const previous = fd;
      fd = openSync(path.join(parent, name), DIRECTORY_FLAGS);
      parent = `/proc/self/fd/${fd}`;
      if (previous !== undefined) closeSync(previous);
    }
    return readBoundedFile(path.join(parent, RUN_LAYOUT.record), CLOSE_RECORD_JSON_LIMITS.maxBytes,
      { followLink: false, refuseGrowth: true });
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

function readExecutionRecord(input, position) {
  const pathRefusal = `record ${position}: expected a run directory's record.json`;
  if (input.split(path.sep).includes('..')) throw new Error(pathRefusal);
  const filename = path.resolve(input);
  const directory = path.dirname(filename);
  const runId = path.basename(directory);
  if (directory.split(path.sep).some((name) => PRIVATE_DIRECTORY.test(name))
      || runId.length !== 36 || !RUN_ID.test(runId) || path.basename(filename) !== RUN_LAYOUT.record) {
    throw new Error(pathRefusal);
  }

  let record;
  try {
    const bytes = readRecordBytes(directory);
    const text = decodeUtf8(bytes);
    if (text === undefined) throw new Error('invalid UTF-8');
    record = parseBoundedJson(text, CLOSE_RECORD_JSON_LIMITS);
  } catch {
    throw new Error(`record ${position}: cannot read a bounded Execution Record`);
  }

  if (!isRecord(record) || !CLOSE_FORMATS.has(record.format) || record.runId !== runId
      || record.mode !== 'operator-agent' || record.label !== 'Inferred' || utcInstantMs(record.closedAt) === null) {
    throw new Error(`record ${position}: unsupported close format, run identity or close instant`);
  }
  return record;
}

function countMatchesSum(total, counts) {
  return total.state === 'counted' && counts.every((count) => count.state === 'counted')
    && counts.reduce((sum, count) => sum + count.value, 0) === total.value;
}

function tokensOf(record) {
  if (!Object.hasOwn(record, 'sessionUsage')) return unknown('session-usage-not-recorded');
  const usage = record.sessionUsage;
  if (!isSessionUsage(usage)) return unknown('session-usage-unreadable');
  if (usage.label === 'Unknown') return unknown(usage.why);
  if (usage.sessions.some((session) => session.label === 'Unknown')) return unknown('session-unknown');

  const run = usage.total.tokens;
  if (run.total.state === 'unknown') return unknown(run.total.why);
  const roles = usage.sessions.map((session) => session.tokens);
  const componentsAgree = TOKEN_COMPONENTS.every((field) => countMatchesSum(run[field], roles.map((tokens) => tokens[field])));
  const totalsAgree = [run, ...roles].every((tokens) => countMatchesSum(tokens.total, TOKEN_COMPONENTS.map((field) => tokens[field])));
  return componentsAgree && totalsAgree ? known(run.total.value) : unknown('session-usage-unreadable');
}

function pairedRounds(value) {
  if (isRecord(value) && value.state === 'counted' && isCount(value.opened)
      && isCount(value.paired) && isCount(value.unfinished) && value.opened - value.paired === value.unfinished) {
    return known(value.paired);
  }
  return unknown('review-rounds-unavailable');
}

function project(record) {
  const measures = record.stepMeasures;
  const measured = isRecord(measures) && measures.format === STEP_MEASURES_FORMAT && measures.label === 'Inferred';
  const unavailable = unknown(Object.hasOwn(record, 'stepMeasures') ? 'step-measures-unavailable' : 'step-measures-not-recorded');
  let elapsedMs = unavailable;
  if (measured) {
    const elapsed = measures.elapsedMs?.toClose;
    elapsedMs = isRecord(elapsed) && elapsed.state === 'measured' && isCount(elapsed.ms)
      ? known(elapsed.ms) : unknown('elapsed-time-unavailable');
  }
  const pairedReviewRounds = Object.fromEntries(REVIEW_KINDS.map((kind) => [
    kind, measured ? pairedRounds(measures.reviewRounds?.[kind]) : unavailable,
  ]));
  return {
    runId: record.runId,
    closedAt: record.closedAt,
    label: 'Inferred',
    elapsedMs,
    tokens: tokensOf(record),
    money: NO_PRICE_RECEIPT,
    pairedReviewRounds,
    operatorActions: PEOPLE_MEASUREMENT,
    operatorMinutes: PEOPLE_MEASUREMENT,
    panelMinutes: PEOPLE_MEASUREMENT,
  };
}

function buildLedger(inputs) {
  const rows = new Map();
  for (const [index, filename] of inputs.entries()) {
    const row = project(readExecutionRecord(filename, index + 1));
    const earlier = rows.get(row.runId);
    if (earlier !== undefined && JSON.stringify(earlier) !== JSON.stringify(row)) {
      throw new Error(`conflicting projections for ${row.runId}`);
    }
    rows.set(row.runId, row);
  }
  return { basis: BASIS, runs: [...rows.keys()].sort().map((id) => rows.get(id)) };
}

try {
  const inputs = process.argv.slice(2);
  if (inputs.length === 0) throw new Error(USAGE);
  const help = inputs.length === 1 && inputs[0] === '--help';
  if (!help && process.platform !== 'linux') throw new Error('cost ledger requires Linux with /proc/self/fd available');
  const output = help ? USAGE : JSON.stringify(buildLedger(inputs), null, 2);
  process.stdout.write(`${output}\n`);
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
}
