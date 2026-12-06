import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { LocalPage } from '@syzygy/polaris-generation-core/live';
import {
  BENCHMARK_SCORECARD_RECORD_FORMAT,
  NO_EARLIER_BENCHMARK_SCORECARD,
  WITHHELD_SCORECARD_TEXT,
  benchmarkScorecardGroup,
  compareBenchmarkScorecards,
  parseBenchmarkScorecardRecord,
  readRunBenchmarkScorecard,
  round4,
  scorecardRecordFromVerdictV4,
  withBenchmarkScorecard,
  type BenchmarkScorecardRecord,
} from './benchmark-scorecard.js';
import { evaluatePanelCalibration } from './benchmark-panel-calibration.js';
import { PROTOCOL_MODEL, scoreBenchmarkV4 } from './benchmark-win-rule-v4.js';
import { declaredSubjectFixture } from './full-run.testkit.js';
import { parseRunConfig } from './run-config.js';
import { NO_WORK_ITEM_REASON, encodeRunRecord, readRunRecord } from './run-record.js';
import { RUN_LAYOUT } from './state-directory.js';
import { RUN_TREE_BOUNDS } from './run-tree-read.js';

const DIGEST = 'a'.repeat(64);
const OTHER_DIGEST = 'f'.repeat(64);
const REPO_ID = 'repo-test-123';
const OTHER_REPO_ID = 'repo-other-456';
const identity = (value: string): string => value;

const record = (overrides: Partial<BenchmarkScorecardRecord> = {}): BenchmarkScorecardRecord => ({
  format: BENCHMARK_SCORECARD_RECORD_FORMAT,
  mechanismVersion: 'mech-v1.0.0',
  recordedAt: '2026-12-06T10:00:00.000Z',
  protocolVersion: 'polaris-benchmark-protocol/4',
  protocolSha256: DIGEST,
  opponent: 'full-reach',
  verdict: 'unresolved',
  dimensions: {
    truth: 'pass',
    'answer-economy': 'pass',
    comprehension: 'unresolved',
    depth: 'pass',
    cost: 'pass',
  },
  metrics: {
    comprehensionShare: 0.75,
    depthShare: 0.8,
    tasksShare: 0.65,
    claimErrorRate: 0.025,
    polarisTokens: 45_000,
    opponentTokens: 12_000,
  },
  ...overrides,
});

const tempDirs: string[] = [];
const mkTemp = (): string => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'benchmark-scorecard-')));
  tempDirs.push(dir);
  return dir;
};

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

const writeRunJson = (runDir: string, repositoryId: string): void => {
  fs.mkdirSync(runDir, { recursive: true });
  const parsed = parseRunConfig(JSON.stringify({
    operator: 'Tzeusy',
    agentTool: 'claude-code',
    agentToolVersion: '2.1.0',
    agentProvider: 'anthropic',
    model: 'claude-opus-5-5',
    deadline: 'PT1H',
    agentTokenBudget: 100_000,
    maxRepairCycles: 3,
    maxQuestions: 1,
    audience: 'an operator',
    operatorIsOwner: true,
  }));
  if (!parsed.ok) throw new Error('fixture run config refused');
  const encoded = encodeRunRecord(parsed.config, {
    repository: { repositoryId, url: `github.com/example/${repositoryId}`, role: 'observed-source' },
    clone: { path: '/tmp/clone', declaredBy: 'operator', label: 'Inferred', use: 'read' },
    pinnedRevision: { commit: 'b'.repeat(40), label: 'fixture', pinnedAt: '2026-12-06T09:00:00.000Z' },
    ...declaredSubjectFixture(),
    visibility: { value: 'public', source: 'declaration', declaredBy: 'Tzeusy', label: 'Inferred' },
    governed: { kind: 'non-governed', because: ['fixture'] },
    workItem: { identity: null, reason: NO_WORK_ITEM_REASON },
  });
  const check = readRunRecord(encoded);
  if (!check.ok) throw new Error(`fixture run.json invalid: ${check.detail}`);
  fs.writeFileSync(path.join(runDir, RUN_LAYOUT.config), encoded);
};

describe('parseBenchmarkScorecardRecord (version 2.106)', () => {
  it('accepts a valid record with all fields and nullable metrics', () => {
    const valid = record({
      metrics: {
        comprehensionShare: null,
        depthShare: 1,
        tasksShare: 0,
        claimErrorRate: null,
        polarisTokens: null,
        opponentTokens: 0,
      },
    });
    expect(parseBenchmarkScorecardRecord(valid)).toEqual({ ok: true, record: valid });
  });

  it('rejects non-plain objects, wrong format, invalid fields, NaN/Infinity, and out-of-range values', () => {
    expect(parseBenchmarkScorecardRecord(null).ok).toBe(false);
    expect(parseBenchmarkScorecardRecord([]).ok).toBe(false);
    expect(parseBenchmarkScorecardRecord(new Date()).ok).toBe(false);
    expect(parseBenchmarkScorecardRecord({ ...record(), format: 'other/1' }).ok).toBe(false);
    expect(parseBenchmarkScorecardRecord({ ...record(), mechanismVersion: '   ' }).ok).toBe(false);
    expect(parseBenchmarkScorecardRecord({ ...record(), mechanismVersion: 'bad\nver' }).ok).toBe(false);
    expect(parseBenchmarkScorecardRecord({ ...record(), recordedAt: '2026-02-30T10:00:00.000Z' }).ok).toBe(false);
    expect(parseBenchmarkScorecardRecord({ ...record(), protocolSha256: 'not-hex' }).ok).toBe(false);
    expect(parseBenchmarkScorecardRecord({ ...record(), opponent: 'unknown-arm' as never }).ok).toBe(false);
    expect(parseBenchmarkScorecardRecord({ ...record(), verdict: 'pass' as never }).ok).toBe(false);
    expect(parseBenchmarkScorecardRecord({
      ...record(),
      dimensions: { ...record().dimensions, truth: 'win' as never },
    }).ok).toBe(false);
    expect(parseBenchmarkScorecardRecord({
      ...record(),
      metrics: { ...record().metrics, comprehensionShare: Number.NaN },
    }).ok).toBe(false);
    expect(parseBenchmarkScorecardRecord({
      ...record(),
      metrics: { ...record().metrics, depthShare: Number.POSITIVE_INFINITY },
    }).ok).toBe(false);
    expect(parseBenchmarkScorecardRecord({
      ...record(),
      metrics: { ...record().metrics, tasksShare: 1.01 },
    }).ok).toBe(false);
    expect(parseBenchmarkScorecardRecord({
      ...record(),
      metrics: { ...record().metrics, claimErrorRate: -0.01 },
    }).ok).toBe(false);
    expect(parseBenchmarkScorecardRecord({
      ...record(),
      metrics: { ...record().metrics, polarisTokens: -1 },
    }).ok).toBe(false);
    expect(parseBenchmarkScorecardRecord({
      ...record(),
      metrics: { ...record().metrics, opponentTokens: 12.5 },
    }).ok).toBe(false);
    const missingMetric = { ...record(), metrics: { comprehensionShare: 0.5 } };
    expect(parseBenchmarkScorecardRecord(missingMetric).ok).toBe(false);
  });

  it('rejects extra keys on top-level, dimensions, and metrics as well as JSON __proto__ properties', () => {
    const extraTop = parseBenchmarkScorecardRecord({ ...record(), secretKeyName: 'nope' });
    expect(extraTop).toEqual({ ok: false, why: 'record contains unexpected key(s)' });

    const extraDim = parseBenchmarkScorecardRecord({
      ...record(),
      dimensions: { ...record().dimensions, extraDim: 'pass' },
    });
    expect(extraDim).toEqual({ ok: false, why: 'dimensions contains unexpected key(s)' });

    const extraMetric = parseBenchmarkScorecardRecord({
      ...record(),
      metrics: { ...record().metrics, extraMetric: 0.5 },
    });
    expect(extraMetric).toEqual({ ok: false, why: 'metrics contains unexpected key(s)' });

    const protoTop = JSON.parse(`{"__proto__": {"polluted": true}, ${JSON.stringify(record()).slice(1)}`);
    expect(parseBenchmarkScorecardRecord(protoTop)).toEqual({ ok: false, why: 'record contains unexpected key(s)' });

    const protoMetrics = JSON.parse(
      JSON.stringify(record()).replace('"metrics":{', '"metrics":{"__proto__":{"x":1},'),
    );
    expect(parseBenchmarkScorecardRecord(protoMetrics)).toEqual({ ok: false, why: 'metrics contains unexpected key(s)' });
  });

  it('normalizes -0 to +0 in parsed metrics and round4/deltas', () => {
    expect(Object.is(round4(-0.00004), 0)).toBe(true);
    expect(Object.is(round4(-0), 0)).toBe(true);

    const parsedNegZero = JSON.parse(
      JSON.stringify(record({
        metrics: {
          comprehensionShare: 0,
          depthShare: 0,
          tasksShare: 0,
          claimErrorRate: 0,
          polarisTokens: 0,
          opponentTokens: 0,
        },
      })).replace(/:0(?=[,}])/gu, ':-0'),
    );
    expect(Object.is(parsedNegZero.metrics.comprehensionShare, -0)).toBe(true);
    const result = parseBenchmarkScorecardRecord(parsedNegZero);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(Object.is(result.record.metrics.comprehensionShare, 0)).toBe(true);
    expect(Object.is(result.record.metrics.polarisTokens, 0)).toBe(true);

    const delta = compareBenchmarkScorecards(
      record({ metrics: { ...record().metrics, comprehensionShare: 0.10004, polarisTokens: 100 } }),
      record({ metrics: { ...record().metrics, comprehensionShare: 0.10000, polarisTokens: 100 } }),
    );
    expect(Object.is(delta.metrics.comprehensionShare, 0)).toBe(true);
    expect(Object.is(delta.metrics.polarisTokens, 0)).toBe(true);
  });
});

describe('scorecardRecordFromVerdictV4 and compareBenchmarkScorecards', () => {
  it('converts a version-4 verdict into a valid scorecard record', () => {
    const scored = scoreBenchmarkV4({
      format: 'polaris-benchmark-record/4',
      protocolSha256: DIGEST,
      subject: { repository: 'r', commit: 'c' },
      run: 'run-a',
      pass: 1,
      opponent: 'full-reach',
      models: { polaris: [PROTOCOL_MODEL], opponent: [PROTOCOL_MODEL], mayAsk: [], sourceReader: [], others: [PROTOCOL_MODEL] },
      artifactAlone: {
        polaris: { comprehension: { awarded: 8, possible: 10 }, depth: { awarded: 7, possible: 10 }, tasks: { awarded: 6, possible: 10 }, notStated: 1, words: 1200 },
        opponent: { comprehension: { awarded: 6, possible: 10 }, depth: { awarded: 5, possible: 10 }, tasks: { awarded: 5, possible: 10 }, notStated: 2, words: 1000 },
      },
      claims: { polaris: null, opponent: null },
      cost: { polarisTokens: 50_000, opponentTokens: 10_000 },
      reportedCost: { polarisSeconds: 100, opponentSeconds: 50, polarisOperatorMinutes: 2, opponentOperatorMinutes: 1 },
      withAsking: null,
    }, DIGEST);
    expect(scored.ok).toBe(true);
    if (!scored.ok) return;
    const rec = scorecardRecordFromVerdictV4(scored.verdict, {
      mechanismVersion: 'mech-v4',
      recordedAt: '2026-12-06T12:00:00.000Z',
      polarisTokens: 50_000,
      opponentTokens: 10_000,
    });
    expect(parseBenchmarkScorecardRecord(rec)).toEqual({ ok: true, record: rec });
    expect(rec.dimensions.truth).toBe('unknown');
    expect(rec.dimensions.cost).toBe('pass');
    expect(rec.metrics.comprehensionShare).toBe(0.8);
    expect(rec.metrics.claimErrorRate).toBeNull();
  });

  it('demotes a tentative win in scorecardRecordFromVerdictV4 when panelCalibration is omitted or uncalibrated, and admits win only when calibrated', () => {
    const winVerdict = scoreBenchmarkV4({
      format: 'polaris-benchmark-record/4',
      protocolSha256: DIGEST,
      subject: { repository: 'r', commit: 'c' },
      run: 'run-win',
      pass: 1,
      opponent: 'full-reach',
      models: {
        polaris: [PROTOCOL_MODEL],
        opponent: [PROTOCOL_MODEL],
        mayAsk: [PROTOCOL_MODEL],
        sourceReader: [PROTOCOL_MODEL],
        others: [PROTOCOL_MODEL],
      },
      artifactAlone: {
        polaris: { comprehension: { awarded: 9, possible: 10 }, depth: { awarded: 9, possible: 10 }, tasks: { awarded: 9, possible: 10 }, notStated: 0, words: 1200 },
        opponent: { comprehension: { awarded: 7, possible: 10 }, depth: { awarded: 7, possible: 10 }, tasks: { awarded: 7, possible: 10 }, notStated: 1, words: 1000 },
      },
      claims: {
        polaris: { sampled: 80, supported: 80, partly: 0, contradicted: 0, notFound: 0, derivedShown: 0 },
        opponent: { sampled: 80, supported: 80, partly: 0, contradicted: 0, notFound: 0, derivedShown: 0 },
      },
      cost: { polarisTokens: 50_000, opponentTokens: 10_000 },
      reportedCost: { polarisSeconds: 100, opponentSeconds: 50, polarisOperatorMinutes: 2, opponentOperatorMinutes: 1 },
      withAsking: {
        polaris: { correct: 10, tokens: 5_000, seconds: 30, comprehension: { awarded: 9, possible: 10 }, depth: { awarded: 9, possible: 10 } },
        sourceReader: { correct: 10, tokens: 20_000, seconds: 120, comprehension: { awarded: 9, possible: 10 }, depth: { awarded: 9, possible: 10 } },
      },
    }, DIGEST);
    expect(winVerdict.ok).toBe(true);
    if (!winVerdict.ok) return;
    expect(winVerdict.verdict.verdict).toBe('win');

    // Omitted panelCalibration -> fail-closed demotion from 'win' to 'unresolved'.
    const omitted = scorecardRecordFromVerdictV4(winVerdict.verdict, {
      mechanismVersion: 'mech-v4-uncal',
      recordedAt: '2026-12-06T12:00:00.000Z',
    });
    expect(omitted.verdict).toBe('unresolved');
    expect(omitted.panelCalibration).toBeUndefined();

    // Calibrated panelCalibration -> admits 'win'.
    const cal = evaluatePanelCalibration([
      {
        sittingId: 'sitting-v4-cal',
        passId: 'pass-1',
        repository: 'r',
        familiarity: 'unfamiliar',
        panelMinutes: 20,
        humanEpistemicLabel: 'Observed',
        modelEpistemicLabel: 'Inferred',
        measures: {
          comprehension: { agreed: 18, total: 20 },
          depth: { agreed: 18, total: 20 },
          tasks: { agreed: 18, total: 20 },
          truth: { agreed: 18, total: 20 },
        },
      },
    ]);
    expect(cal.ok).toBe(true);
    if (!cal.ok) return;
    const calibratedRec = scorecardRecordFromVerdictV4(winVerdict.verdict, {
      mechanismVersion: 'mech-v4-cal',
      recordedAt: '2026-12-06T12:00:00.000Z',
      panelCalibration: cal.value,
    });
    expect(calibratedRec.verdict).toBe('win');
  });

  it('computes exact deltas per mechanism version, gates verdict transitions through calibration, and keeps absent metrics null (never zero)', () => {
    const cal = evaluatePanelCalibration([
      {
        sittingId: 'sitting-cmp-cal',
        passId: 'pass-1',
        repository: 'r',
        familiarity: 'unfamiliar',
        panelMinutes: 15,
        humanEpistemicLabel: 'Observed',
        modelEpistemicLabel: 'Inferred',
        measures: {
          comprehension: { agreed: 18, total: 20 },
          depth: { agreed: 18, total: 20 },
          tasks: { agreed: 18, total: 20 },
          truth: { agreed: 18, total: 20 },
        },
      },
    ]);
    expect(cal.ok).toBe(true);
    if (!cal.ok) return;

    const before = record({
      mechanismVersion: 'mech-v1',
      verdict: 'unresolved',
      dimensions: { truth: 'pass', 'answer-economy': 'pass', comprehension: 'unresolved', depth: 'unknown', cost: 'pass' },
      metrics: { comprehensionShare: 0.7, depthShare: null, tasksShare: 0.6, claimErrorRate: 0.05, polarisTokens: 40_000, opponentTokens: 10_000 },
    });
    const afterUncalibrated = record({
      mechanismVersion: 'mech-v2',
      recordedAt: '2026-12-06T11:00:00.000Z',
      verdict: 'win',
      dimensions: { truth: 'pass', 'answer-economy': 'pass', comprehension: 'pass', depth: 'pass', cost: 'pass' },
      metrics: { comprehensionShare: 0.85, depthShare: 0.8, tasksShare: null, claimErrorRate: 0.025, polarisTokens: 38_000, opponentTokens: 10_000 },
    });
    const uncalDelta = compareBenchmarkScorecards(before, afterUncalibrated);
    expect(uncalDelta.verdict).toEqual({ before: 'unresolved', after: 'unresolved', changed: false });

    const afterCalibrated = record({
      ...afterUncalibrated,
      panelCalibration: cal.value,
    });
    const delta = compareBenchmarkScorecards(before, afterCalibrated);
    expect(delta.compatible).toBe(true);
    expect(delta.mechanismVersion).toEqual({ before: 'mech-v1', after: 'mech-v2', changed: true });
    expect(delta.verdict).toEqual({ before: 'unresolved', after: 'win', changed: true });
    expect(delta.dimensions.comprehension).toEqual({ before: 'unresolved', after: 'pass', changed: true });
    expect(delta.dimensions.depth).toEqual({ before: 'unknown', after: 'pass', changed: true });
    expect(delta.dimensions.truth).toEqual({ before: 'pass', after: 'pass', changed: false });
    expect(delta.metrics).toEqual({
      comprehensionShare: 0.15,
      depthShare: null,
      tasksShare: null,
      claimErrorRate: -0.025,
      polarisTokens: -2_000,
      opponentTokens: 0,
    });
  });

  it('guards incompatible opponent or protocolSha256 by producing null (Unknown) numeric deltas', () => {
    const diffOpponent = compareBenchmarkScorecards(
      record({ opponent: 'equal-reach' }),
      record({ opponent: 'full-reach' }),
    );
    expect(diffOpponent.compatible).toBe(false);
    expect(diffOpponent.metrics).toEqual({
      comprehensionShare: null,
      depthShare: null,
      tasksShare: null,
      claimErrorRate: null,
      polarisTokens: null,
      opponentTokens: null,
    });

    const diffProtocol = compareBenchmarkScorecards(
      record({ protocolSha256: DIGEST }),
      record({ protocolSha256: OTHER_DIGEST }),
    );
    expect(diffProtocol.compatible).toBe(false);
    expect(diffProtocol.metrics).toEqual({
      comprehensionShare: null,
      depthShare: null,
      tasksShare: null,
      claimErrorRate: null,
      polarisTokens: null,
      opponentTokens: null,
    });
  });
});

describe('readRunBenchmarkScorecard: fail-closed filesystem reading and sibling comparison', () => {
  it('returns absent when benchmark-scorecard.json does not exist', () => {
    const root = mkTemp();
    const runDir = path.join(root, `run-${'1'.repeat(32)}`);
    writeRunJson(runDir, REPO_ID);
    expect(readRunBenchmarkScorecard(runDir, REPO_ID)).toEqual({ state: 'absent' });
  });

  it('rejects symlinks (valid and dangling), invalid UTF-8, oversized files, invalid JSON, and schema-invalid records', () => {
    const root = mkTemp();
    const target = path.join(root, 'outside.json');
    fs.writeFileSync(target, JSON.stringify(record()));

    const symRun = path.join(root, `run-${'1'.repeat(32)}`);
    writeRunJson(symRun, REPO_ID);
    fs.symlinkSync(target, path.join(symRun, RUN_LAYOUT.benchmarkScorecard));
    expect(readRunBenchmarkScorecard(symRun, REPO_ID)).toEqual({ state: 'unreadable', why: 'not a regular file' });

    const danglingRun = path.join(root, `run-${'a'.repeat(32)}`);
    writeRunJson(danglingRun, REPO_ID);
    fs.symlinkSync(path.join(root, 'does-not-exist.json'), path.join(danglingRun, RUN_LAYOUT.benchmarkScorecard));
    expect(readRunBenchmarkScorecard(danglingRun, REPO_ID)).toEqual({ state: 'unreadable', why: 'not a regular file' });

    const badUtf8Run = path.join(root, `run-${'b'.repeat(32)}`);
    writeRunJson(badUtf8Run, REPO_ID);
    fs.writeFileSync(path.join(badUtf8Run, RUN_LAYOUT.benchmarkScorecard), Buffer.from([0xff, 0xfe, 0xfd]));
    expect(readRunBenchmarkScorecard(badUtf8Run, REPO_ID)).toEqual({ state: 'unreadable', why: 'invalid UTF-8' });

    const bigRun = path.join(root, `run-${'2'.repeat(32)}`);
    writeRunJson(bigRun, REPO_ID);
    fs.writeFileSync(path.join(bigRun, RUN_LAYOUT.benchmarkScorecard), ' '.repeat(RUN_TREE_BOUNDS.benchmarkScorecard + 1));
    expect(readRunBenchmarkScorecard(bigRun, REPO_ID)).toEqual({
      state: 'unreadable',
      why: `larger than ${RUN_TREE_BOUNDS.benchmarkScorecard} bytes`,
    });

    const badJsonRun = path.join(root, `run-${'3'.repeat(32)}`);
    writeRunJson(badJsonRun, REPO_ID);
    fs.writeFileSync(path.join(badJsonRun, RUN_LAYOUT.benchmarkScorecard), '{not-json');
    expect(readRunBenchmarkScorecard(badJsonRun, REPO_ID)).toEqual({ state: 'unreadable', why: 'invalid JSON' });

    const badSchemaRun = path.join(root, `run-${'4'.repeat(32)}`);
    writeRunJson(badSchemaRun, REPO_ID);
    fs.writeFileSync(path.join(badSchemaRun, RUN_LAYOUT.benchmarkScorecard), JSON.stringify({ ...record(), format: 'wrong/1' }));
    expect(readRunBenchmarkScorecard(badSchemaRun, REPO_ID)).toEqual({
      state: 'unreadable',
      why: `format must be ${BENCHMARK_SCORECARD_RECORD_FORMAT}`,
    });
  });

  it('compares only against matching (repositoryId, opponent, protocolSha256), ignores run-*.agents/, and counts unreadable siblings', () => {
    const root = mkTemp();
    const runOld = path.join(root, `run-${'1'.repeat(32)}`);
    const runPrev = path.join(root, `run-${'2'.repeat(32)}`);
    const runDiffOpponent = path.join(root, `run-${'8'.repeat(32)}`);
    const runDiffProtocol = path.join(root, `run-${'9'.repeat(32)}`);
    const runCur = path.join(root, `run-${'3'.repeat(32)}`);
    const runOtherRepo = path.join(root, `run-${'4'.repeat(32)}`);
    const runBadConfig = path.join(root, `run-${'5'.repeat(32)}`);
    const runBadScorecard = path.join(root, `run-${'6'.repeat(32)}`);
    const agentsDir = path.join(root, `run-${'7'.repeat(32)}.agents`);

    writeRunJson(runOld, REPO_ID);
    fs.writeFileSync(path.join(runOld, RUN_LAYOUT.benchmarkScorecard), JSON.stringify(record({
      mechanismVersion: 'mech-v0',
      recordedAt: '2026-12-06T08:00:00.000Z',
    })));

    writeRunJson(runPrev, REPO_ID);
    fs.writeFileSync(path.join(runPrev, RUN_LAYOUT.benchmarkScorecard), JSON.stringify(record({
      mechanismVersion: 'mech-v1',
      recordedAt: '2026-12-06T10:00:00.000Z',
      verdict: 'unresolved',
    })));

    // Newer than runPrev, but incompatible opponent / protocolSha256 -> MUST be skipped!
    writeRunJson(runDiffOpponent, REPO_ID);
    fs.writeFileSync(path.join(runDiffOpponent, RUN_LAYOUT.benchmarkScorecard), JSON.stringify(record({
      mechanismVersion: 'mech-equal-reach',
      recordedAt: '2026-12-06T11:00:00.000Z',
      opponent: 'equal-reach',
    })));

    writeRunJson(runDiffProtocol, REPO_ID);
    fs.writeFileSync(path.join(runDiffProtocol, RUN_LAYOUT.benchmarkScorecard), JSON.stringify(record({
      mechanismVersion: 'mech-other-proto',
      recordedAt: '2026-12-06T11:30:00.000Z',
      protocolSha256: OTHER_DIGEST,
    })));

    const calCur = evaluatePanelCalibration([
      {
        sittingId: 'sitting-read-cal',
        passId: 'pass-1',
        repository: REPO_ID,
        familiarity: 'unfamiliar',
        panelMinutes: 18,
        humanEpistemicLabel: 'Observed',
        modelEpistemicLabel: 'Inferred',
        measures: {
          comprehension: { agreed: 18, total: 20 },
          depth: { agreed: 18, total: 20 },
          tasks: { agreed: 18, total: 20 },
          truth: { agreed: 18, total: 20 },
        },
      },
    ]);
    expect(calCur.ok).toBe(true);
    if (!calCur.ok) return;

    writeRunJson(runCur, REPO_ID);
    fs.writeFileSync(path.join(runCur, RUN_LAYOUT.benchmarkScorecard), JSON.stringify(record({
      mechanismVersion: 'mech-v2',
      recordedAt: '2026-12-06T12:00:00.000Z',
      verdict: 'win',
      panelCalibration: calCur.value,
    })));

    writeRunJson(runOtherRepo, OTHER_REPO_ID);
    fs.writeFileSync(path.join(runOtherRepo, RUN_LAYOUT.benchmarkScorecard), JSON.stringify(record({
      mechanismVersion: 'mech-other',
      recordedAt: '2026-12-06T11:45:00.000Z',
    })));

    fs.mkdirSync(runBadConfig, { recursive: true });
    fs.writeFileSync(path.join(runBadConfig, RUN_LAYOUT.config), 'not-json');

    writeRunJson(runBadScorecard, REPO_ID);
    fs.writeFileSync(path.join(runBadScorecard, RUN_LAYOUT.benchmarkScorecard), '{"bad":true}');

    // Never opened or counted:
    fs.mkdirSync(agentsDir, { recursive: true });
    fs.writeFileSync(path.join(agentsDir, RUN_LAYOUT.config), 'not-json');

    const report = readRunBenchmarkScorecard(runCur, REPO_ID);
    expect(report.state).toBe('present');
    if (report.state !== 'present') return;
    expect(report.comparison.state).toBe('compared');
    if (report.comparison.state !== 'compared') return;
    expect(report.comparison.against).toEqual({
      runId: `run-${'2'.repeat(32)}`,
      mechanismVersion: 'mech-v1',
      recordedAt: '2026-12-06T10:00:00.000Z',
    });
    expect(report.comparison.delta.compatible).toBe(true);
    expect(report.comparison.delta.mechanismVersion).toEqual({ before: 'mech-v1', after: 'mech-v2', changed: true });
    expect(report.comparison.delta.verdict).toEqual({ before: 'unresolved', after: 'win', changed: true });
    expect(report.comparison.unreadableRuns).toBe(1);
    expect(report.comparison.unreadableBenchmarkRecords).toBe(1);
  });

  it('reports Unknown comparison when only incompatible opponent or protocolSha256 siblings exist', () => {
    const root = mkTemp();
    const runPrev = path.join(root, `run-${'a'.repeat(32)}`);
    const runCur = path.join(root, `run-${'b'.repeat(32)}`);
    writeRunJson(runPrev, REPO_ID);
    fs.writeFileSync(path.join(runPrev, RUN_LAYOUT.benchmarkScorecard), JSON.stringify(record({
      opponent: 'equal-reach',
      recordedAt: '2026-12-06T10:00:00.000Z',
    })));
    writeRunJson(runCur, REPO_ID);
    fs.writeFileSync(path.join(runCur, RUN_LAYOUT.benchmarkScorecard), JSON.stringify(record({
      opponent: 'full-reach',
      recordedAt: '2026-12-06T12:00:00.000Z',
    })));

    const report = readRunBenchmarkScorecard(runCur, REPO_ID);
    expect(report.state).toBe('present');
    if (report.state !== 'present') return;
    expect(report.comparison).toEqual({
      state: 'unknown',
      why: NO_EARLIER_BENCHMARK_SCORECARD,
      unreadableRuns: 0,
      unreadableBenchmarkRecords: 0,
    });
  });
});

describe('benchmarkScorecardGroup and withBenchmarkScorecard', () => {
  it('renders absent and unreadable states explicitly as Unknown, never zero', () => {
    const absentGroup = benchmarkScorecardGroup({ state: 'absent' }, identity);
    expect(absentGroup.id).toBe('review-benchmark-scorecard');
    expect(absentGroup.items).toHaveLength(1);
    expect(absentGroup.items[0]).toMatchObject({
      id: 'review/benchmark-scorecard/status',
      marking: 'unknown',
      unknownReason: 'missing-evidence',
    });
    expect(absentGroup.items[0]!.text).toContain('Unknown');
    expect(absentGroup.items[0]!.text).not.toMatch(/\b0\b/);

    const unreadableGroup = benchmarkScorecardGroup({ state: 'unreadable', why: 'not a regular file' }, identity);
    expect(unreadableGroup.items[0]!.marking).toBe('unknown');
    expect(unreadableGroup.items[0]!.text).toContain('Unknown');
    expect(unreadableGroup.items[0]!.details).toEqual(['Reason: not a regular file']);
  });

  it('sanitizes mechanismVersion, protocolVersion, and previous mechanismVersion fail-closed when sanitizer matches or throws', () => {
    const before = record({ mechanismVersion: 'prev-SECRET', recordedAt: '2026-12-06T10:00:00.000Z' });
    const after = record({ mechanismVersion: 'cur-SECRET', protocolVersion: 'proto-SECRET', recordedAt: '2026-12-06T12:00:00.000Z' });
    const report = {
      state: 'present' as const,
      record: after,
      comparison: {
        state: 'compared' as const,
        against: { runId: `run-${'1'.repeat(32)}`, mechanismVersion: before.mechanismVersion, recordedAt: before.recordedAt },
        before,
        delta: compareBenchmarkScorecards(before, after),
        unreadableRuns: 0,
        unreadableBenchmarkRecords: 0,
      },
    };
    const throwingSanitizer = (): string => { throw new Error('screen failed'); };
    const group = benchmarkScorecardGroup(report, throwingSanitizer);
    const serialized = JSON.stringify(group);
    expect(serialized).not.toContain('SECRET');
    expect(serialized).toContain(WITHHELD_SCORECARD_TEXT);
  });

  it('inserts review-benchmark-scorecard immediately after review-prose-measures and immediately before review-design on review.html only', () => {
    const pages: LocalPage[] = [
      { path: 'discovery.html', title: 'Discovery', intro: '', groups: [] },
      {
        path: 'review.html',
        title: 'Review',
        intro: '',
        groups: [
          { id: 'review-fidelity', heading: 'Fidelity', note: '', empty: '', items: [] },
          { id: 'review-prose-measures', heading: 'Prose measures', note: '', empty: '', items: [] },
          { id: 'review-design', heading: 'Design', note: '', empty: '', items: [] },
        ],
      },
    ];
    const updated = withBenchmarkScorecard(pages, { state: 'absent' }, identity);
    expect(updated[0]!.groups).toEqual([]);
    expect(updated[1]!.groups.map((g) => g.id)).toEqual([
      'review-fidelity',
      'review-prose-measures',
      'review-benchmark-scorecard',
      'review-design',
    ]);
  });

  it('renders panel calibration per model-graded measure, panel minutes on the cost line, and blocks wins on calibrating/uncalibrated measures (version 2.107)', () => {
    // 1. No panelCalibration on record -> calibrating fail-closed, panel minutes Unknown, tentative win demoted to unresolved.
    const noCalRecord = record({ verdict: 'win' });
    const noCalGroup = benchmarkScorecardGroup({
      state: 'present',
      record: noCalRecord,
      comparison: { state: 'unknown', why: NO_EARLIER_BENCHMARK_SCORECARD, unreadableRuns: 0, unreadableBenchmarkRecords: 0 },
    }, identity);
    const noCalSummary = noCalGroup.items.find((i) => i.id === 'review/benchmark-scorecard/summary')!;
    expect(noCalSummary.text).toContain('Verdict: unresolved (tentative win blocked by panel calibration: comprehension, depth, tasks, truth)');
    expect(noCalSummary.text).toContain('panel minutes Unknown.');
    const noCalComp = noCalGroup.items.find((i) => i.id === 'review/benchmark-scorecard/calibration/comprehension')!;
    expect(noCalComp.marking).toBe('unknown');
    expect(noCalComp.text).toContain('Status: calibrating');
    expect(noCalComp.text).toContain('Cannot carry a win');
    expect(noCalComp.text).toContain('Human answers: Observed; model answers: Inferred.');

    // 2. Uncalibrated measure -> shows both all-samples and without-familiar agreement, panel minutes on cost line, demotes win to unresolved.
    const uncalRes = evaluatePanelCalibration([
      {
        sittingId: 'sitting-u1',
        passId: 'pass-1',
        repository: 'psf/requests',
        familiarity: 'unfamiliar',
        panelMinutes: 25,
        humanEpistemicLabel: 'Observed',
        modelEpistemicLabel: 'Inferred',
        measures: {
          comprehension: { agreed: 18, total: 20 },
          depth: { agreed: 14, total: 20 },
          tasks: { agreed: 17, total: 20 },
          truth: { agreed: 19, total: 20 },
        },
      },
      {
        sittingId: 'sitting-f1',
        passId: 'pass-2',
        repository: 'redis/redis',
        familiarity: 'familiar',
        panelMinutes: 15,
        humanEpistemicLabel: 'Observed',
        modelEpistemicLabel: 'Inferred',
        measures: {
          comprehension: { agreed: 10, total: 10 },
          depth: { agreed: 10, total: 10 },
          tasks: { agreed: 10, total: 10 },
          truth: { agreed: 10, total: 10 },
        },
      },
    ]);
    expect(uncalRes.ok).toBe(true);
    if (!uncalRes.ok) return;
    const uncalRec = record({ verdict: 'win', panelCalibration: uncalRes.value });
    expect(parseBenchmarkScorecardRecord(uncalRec)).toEqual({ ok: true, record: uncalRec });
    const uncalGroup = benchmarkScorecardGroup({
      state: 'present',
      record: uncalRec,
      comparison: { state: 'unknown', why: NO_EARLIER_BENCHMARK_SCORECARD, unreadableRuns: 0, unreadableBenchmarkRecords: 0 },
    }, identity);
    const uncalSummary = uncalGroup.items.find((i) => i.id === 'review/benchmark-scorecard/summary')!;
    expect(uncalSummary.text).toContain('Verdict: unresolved (tentative win blocked by panel calibration: depth)');
    expect(uncalSummary.text).toContain('panel minutes 40 min.');
    const depthItem = uncalGroup.items.find((i) => i.id === 'review/benchmark-scorecard/calibration/depth')!;
    expect(depthItem.text).toContain('Status: uncalibrated');
    expect(depthItem.text).toContain('all samples 24/30 (0.8000, calibrated)');
    expect(depthItem.text).toContain('without familiar 14/20 (0.7000, uncalibrated)');
    expect(depthItem.text).toContain('Cannot carry a win');

    // 3. All measures calibrated -> admits win and shows panel minutes on the cost line.
    const calRes = evaluatePanelCalibration([
      {
        sittingId: 'sitting-c1',
        passId: 'pass-1',
        repository: 'psf/requests',
        familiarity: 'unfamiliar',
        panelMinutes: 32.5,
        humanEpistemicLabel: 'Observed',
        modelEpistemicLabel: 'Inferred',
        measures: {
          comprehension: { agreed: 17, total: 20 },
          depth: { agreed: 16, total: 20 },
          tasks: { agreed: 18, total: 20 },
          truth: { agreed: 19, total: 20 },
        },
      },
    ]);
    expect(calRes.ok).toBe(true);
    if (!calRes.ok) return;
    const calRec = record({ verdict: 'win', panelCalibration: calRes.value });
    const calGroup = benchmarkScorecardGroup({
      state: 'present',
      record: calRec,
      comparison: { state: 'unknown', why: NO_EARLIER_BENCHMARK_SCORECARD, unreadableRuns: 0, unreadableBenchmarkRecords: 0 },
    }, identity);
    const calSummary = calGroup.items.find((i) => i.id === 'review/benchmark-scorecard/summary')!;
    expect(calSummary.text).toContain('Verdict: win against full-reach');
    expect(calSummary.text).toContain('panel minutes 32.5 min.');

    // 4. Loss verdict is preserved verbatim even with calibrating/uncalibrated calibration, and comparison matches summary.
    const lossRec = record({ verdict: 'loss', panelCalibration: uncalRes.value });
    const lossGroup = benchmarkScorecardGroup({
      state: 'present',
      record: lossRec,
      comparison: {
        state: 'compared',
        against: { runId: `run-${'1'.repeat(32)}`, mechanismVersion: 'mech-prev', recordedAt: '2026-12-06T09:00:00.000Z' },
        before: noCalRecord,
        delta: compareBenchmarkScorecards(noCalRecord, lossRec),
        unreadableRuns: 0,
        unreadableBenchmarkRecords: 0,
      },
    }, identity);
    const lossSummary = lossGroup.items.find((i) => i.id === 'review/benchmark-scorecard/summary')!;
    const lossComparison = lossGroup.items.find((i) => i.id === 'review/benchmark-scorecard/comparison')!;
    expect(lossSummary.text).toContain('Verdict: loss against full-reach');
    expect(lossComparison.text).toContain('verdict: unresolved -> loss');

    // 5. SEC-5: panelCalibration.passIds pass through sanitizer fail-closed.
    const secretPassRes = evaluatePanelCalibration([
      {
        sittingId: 'sitting-sec-pass',
        passId: 'pass-SECRET-token',
        repository: 'psf/requests',
        familiarity: 'unfamiliar',
        panelMinutes: 10,
        humanEpistemicLabel: 'Observed',
        modelEpistemicLabel: 'Inferred',
        measures: {
          comprehension: { agreed: 18, total: 20 },
          depth: { agreed: 18, total: 20 },
          tasks: { agreed: 18, total: 20 },
          truth: { agreed: 18, total: 20 },
        },
      },
    ]);
    expect(secretPassRes.ok).toBe(true);
    if (!secretPassRes.ok) return;
    const secRec = record({ verdict: 'win', panelCalibration: secretPassRes.value });
    const secGroup = benchmarkScorecardGroup({
      state: 'present',
      record: secRec,
      comparison: { state: 'unknown', why: NO_EARLIER_BENCHMARK_SCORECARD, unreadableRuns: 0, unreadableBenchmarkRecords: 0 },
    }, (val) => (val.includes('SECRET') ? WITHHELD_SCORECARD_TEXT : val));
    const secSerialized = JSON.stringify(secGroup);
    expect(secSerialized).not.toContain('SECRET');
    expect(secSerialized).toContain(`Pooled passes: ${WITHHELD_SCORECARD_TEXT}`);
  });
});
