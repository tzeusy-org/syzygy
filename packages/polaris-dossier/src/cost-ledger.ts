import { isRecord } from '@syzygy/support';
import { isSessionUsage, NO_PRICE_RECEIPT, type Count } from './session-usage.js';
import { REVIEW_KINDS, STEP_LINES_MAX, STEP_MEASURES_FORMAT } from './step-measures.js';

/** Numeric and fixed Unknown data that both close and the offline ledger take from an Execution Record. */
export interface CostLedgerRecord {
  readonly runId: string;
  readonly closedAt: string;
  readonly stepMeasures?: unknown;
  readonly sessionUsage?: unknown;
}

const TOKEN_COMPONENTS = ['input', 'output', 'cacheCreation', 'cacheRead'] as const;
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const known = (value: number) => ({ label: 'Inferred', value } as const);
const unknown = (why: string) => ({ label: 'Unknown', why } as const);
const PEOPLE_MEASUREMENT = unknown('no-people-measurement-in-record');

function countMatchesSum(total: Count, counts: readonly Count[]): boolean {
  return total.state === 'counted' && counts.every((count) => count.state === 'counted')
    && counts.reduce((sum, count) => sum + count.value, 0) === total.value;
}

function tokensOf(record: CostLedgerRecord) {
  if (!Object.hasOwn(record, 'sessionUsage')) return unknown('session-usage-not-recorded');
  const usage = record.sessionUsage;
  if (!isSessionUsage(usage)) return unknown('session-usage-unreadable');
  if (usage.label === 'Unknown') return unknown(usage.why);
  const measuredSessions = usage.sessions.filter((session) => session.label === 'Inferred');
  if (measuredSessions.length !== usage.sessions.length) return unknown('session-unknown');

  const run = usage.total.tokens;
  if (run.total.state === 'unknown') return unknown(run.total.why);
  const roles = measuredSessions.map((session) => session.tokens);
  const componentsAgree = TOKEN_COMPONENTS.every((field) => countMatchesSum(run[field], roles.map((tokens) => tokens[field])));
  const totalsAgree = [run, ...roles].every((tokens) => countMatchesSum(tokens.total, TOKEN_COMPONENTS.map((field) => tokens[field])));
  return componentsAgree && totalsAgree ? known(run.total.value) : unknown('session-usage-unreadable');
}

function pairedRounds(value: unknown, retainedRows: number) {
  if (isRecord(value) && value['state'] === 'counted' && isCount(value['opened'])
      && isCount(value['paired']) && isCount(value['unfinished'])
      && value['opened'] - value['paired'] === value['unfinished']
      && value['opened'] + value['paired'] <= retainedRows) {
    return known(value['paired']);
  }
  return unknown('review-rounds-unavailable');
}

function measuredSteps(measures: unknown) {
  if (!isRecord(measures) || measures['format'] !== STEP_MEASURES_FORMAT || measures['label'] !== 'Inferred') return;
  const rows = measures['rows'];
  if (!isRecord(rows) || !isCount(rows['retained']) || rows['retained'] === 0 || rows['retained'] > STEP_LINES_MAX
      || rows['rejected'] !== 0 || rows['omitted'] !== 0) return;
  const times = measures['elapsedMs'];
  const rounds = measures['reviewRounds'];
  return {
    retainedRows: rows['retained'],
    elapsed: isRecord(times) ? times['toClose'] : undefined,
    rounds: isRecord(rounds) ? rounds : undefined,
  };
}

function elapsedOf(value: unknown) {
  return isRecord(value) && value['state'] === 'measured' && isCount(value['ms'])
    ? known(value['ms']) : unknown('elapsed-time-unavailable');
}

export function projectCostLedgerRow(record: CostLedgerRecord) {
  const steps = measuredSteps(record.stepMeasures);
  const unavailable = unknown(Object.hasOwn(record, 'stepMeasures') ? 'step-measures-unavailable' : 'step-measures-not-recorded');
  const pairedReviewRounds = Object.fromEntries(REVIEW_KINDS.map((kind) => [
    kind, steps === undefined ? unavailable : pairedRounds(steps.rounds?.[kind], steps.retainedRows),
  ]));
  return {
    runId: record.runId,
    closedAt: record.closedAt,
    label: 'Inferred' as const,
    elapsedMs: steps === undefined ? unavailable : elapsedOf(steps.elapsed),
    tokens: tokensOf(record),
    money: NO_PRICE_RECEIPT,
    pairedReviewRounds,
    operatorActions: PEOPLE_MEASUREMENT,
    operatorMinutes: PEOPLE_MEASUREMENT,
    panelMinutes: PEOPLE_MEASUREMENT,
  };
}
