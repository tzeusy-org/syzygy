import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256 } from '@syzygy/support';
import { describe, expect, it } from 'vitest';
import {
  MODEL_GRADED_MEASURES,
  PANEL_CALIBRATION_AGREEMENT_BOUND,
  PANEL_CALIBRATION_FORMAT,
  PANEL_CALIBRATION_FREEZE_FORMAT,
  PANEL_CALIBRATION_MIN_SAMPLE,
  applyCalibrationToVerdict,
  evaluatePanelCalibration,
  meetsAgreementBound,
  parsePanelCalibrationSummary,
  type PanelSittingCalibrationInput,
} from './benchmark-panel-calibration.js';

// Tier: unit (unlisted in vitest.tiers.ts). Reads only tracked repository files named literally below and starts no process.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const FREEZE_PATH = 'docs/evidence/syzygy-5dhm-102/panel-calibration-freeze-v1.json';
const ADDENDUM_PATH = 'docs/polaris-generation/BENCHMARK-PANEL-CALIBRATION-v1.md';
const MODULE_PATH = 'packages/polaris-dossier/src/benchmark-panel-calibration.ts';
const PARENT_FREEZE_PATH = 'docs/evidence/syzygy-5dhm-147/protocol-freeze-v4-r5.json';
const PARENT_PROTOCOL_PATH = 'docs/polaris-generation/BENCHMARK-v4.md';

const PINNED_PARENT_PROTOCOL_SHA256 = '1b5d29ef3733a25f7091c7f07a06f9c09d4e8498d8f6503a359d9da97885693b';
const PINNED_PARENT_FREEZE_SHA256 = '0fb0a498ce51cb3686a8403b152fa1fd95220048e680bdf4e55becbcf6e63b34';
const PINNED_ADDENDUM_SHA256 = '87b449592570b3dce96c6138277272f095702bd406185f0b63d77af9367932ec';
const PINNED_MODULE_SHA256 = '284d64991c3ccca0ecb6dd1d553104e9ea0dccfbb43b7e707e34427142da8707';

function makeSitting(
  overrides: Partial<PanelSittingCalibrationInput> = {},
): PanelSittingCalibrationInput {
  return {
    sittingId: 'sitting-001',
    passId: 'pass-1',
    repository: 'psf/requests',
    familiarity: 'unfamiliar',
    panelMinutes: 18.5,
    humanEpistemicLabel: 'Observed',
    modelEpistemicLabel: 'Inferred',
    measures: {
      comprehension: { agreed: 9, total: 10 },
      depth: { agreed: 8, total: 10 },
      tasks: { agreed: 9, total: 10 },
      truth: { agreed: 10, total: 10 },
    },
    ...overrides,
  };
}

describe('panel-calibration-freeze-v1.json integrity', () => {
  it('pins the exact SHA-256 digests of the addendum, evaluator module, and parent protocol v4 freeze', () => {
    const freeze = JSON.parse(fs.readFileSync(path.join(ROOT, FREEZE_PATH), 'utf8')) as {
      format: string;
      version: string;
      bead: string;
      moves: string;
      parentProtocol: {
        protocolPath: string;
        protocolSha256: string;
        freezePath: string;
        freezeSha256: string;
      };
      parts: readonly { role: string; path: string; sha256: string }[];
    };

    expect(freeze.format).toBe(PANEL_CALIBRATION_FREEZE_FORMAT);
    expect(freeze.version).toBe(PANEL_CALIBRATION_FORMAT);
    expect(freeze.bead).toBe('syzygy-5dhm.102');
    expect(freeze.moves).toBe('syzygy-5dhm.98');

    expect(freeze.parentProtocol.protocolPath).toBe(PARENT_PROTOCOL_PATH);
    expect(freeze.parentProtocol.protocolSha256).toBe(PINNED_PARENT_PROTOCOL_SHA256);
    expect(freeze.parentProtocol.freezePath).toBe(PARENT_FREEZE_PATH);
    expect(freeze.parentProtocol.freezeSha256).toBe(PINNED_PARENT_FREEZE_SHA256);
    expect(sha256(fs.readFileSync(path.join(ROOT, PARENT_PROTOCOL_PATH)))).toBe(PINNED_PARENT_PROTOCOL_SHA256);
    expect(sha256(fs.readFileSync(path.join(ROOT, PARENT_FREEZE_PATH)))).toBe(PINNED_PARENT_FREEZE_SHA256);

    expect(freeze.parts).toEqual([
      { role: 'protocol-addendum', path: ADDENDUM_PATH, sha256: PINNED_ADDENDUM_SHA256 },
      { role: 'evaluator-and-gate', path: MODULE_PATH, sha256: PINNED_MODULE_SHA256 },
    ]);
    expect(sha256(fs.readFileSync(path.join(ROOT, ADDENDUM_PATH)))).toBe(PINNED_ADDENDUM_SHA256);
    expect(sha256(fs.readFileSync(path.join(ROOT, MODULE_PATH)))).toBe(PINNED_MODULE_SHA256);
  });
});

describe('meetsAgreementBound (exact BigInt rational arithmetic)', () => {
  it('decides exact 4/5 boundaries with zero floating-point drift', () => {
    expect(meetsAgreementBound(16, 20)).toBe(true);
    expect(meetsAgreementBound(15, 20)).toBe(false);
    expect(meetsAgreementBound(4, 5)).toBe(true);
    expect(meetsAgreementBound(3, 5)).toBe(false);
    expect(meetsAgreementBound(800_000_000_000, 1_000_000_000_000)).toBe(true);
    expect(meetsAgreementBound(799_999_999_999, 1_000_000_000_000)).toBe(false);
    expect(meetsAgreementBound(0, 0)).toBe(false);
    expect(meetsAgreementBound(21, 20)).toBe(false);
    expect(meetsAgreementBound(-1, 20)).toBe(false);
    expect(meetsAgreementBound(Number.NaN, 20)).toBe(false);
  });
});

describe('evaluatePanelCalibration (pooling, familiarity stratification, panel minutes)', () => {
  it('pools answers across passes, reports literal agreement with and without familiar samples, and sums panel minutes', () => {
    const sittings: PanelSittingCalibrationInput[] = [
      makeSitting({
        sittingId: 'sitting-p1-unfamiliar',
        passId: 'pass-1',
        repository: 'psf/requests',
        familiarity: 'unfamiliar',
        panelMinutes: 22.5,
        measures: {
          comprehension: { agreed: 9, total: 10 },
          depth: { agreed: 8, total: 10 },
          tasks: { agreed: 9, total: 10 },
          truth: { agreed: 10, total: 10 },
        },
      }),
      makeSitting({
        sittingId: 'sitting-p2-somewhat',
        passId: 'pass-2',
        repository: 'pallets/flask',
        familiarity: 'somewhat-familiar',
        panelMinutes: 17.25,
        measures: {
          comprehension: { agreed: 8, total: 10 },
          depth: { agreed: 8, total: 10 },
          tasks: { agreed: 7, total: 10 },
          truth: { agreed: 9, total: 10 },
        },
      }),
      makeSitting({
        sittingId: 'sitting-p2-familiar',
        passId: 'pass-2',
        repository: 'redis/redis',
        familiarity: 'familiar',
        panelMinutes: 10.25,
        measures: {
          comprehension: { agreed: 10, total: 10 },
          depth: { agreed: 9, total: 10 },
          tasks: { agreed: 10, total: 10 },
          truth: { agreed: 10, total: 10 },
        },
      }),
    ];

    const res = evaluatePanelCalibration(sittings);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const summary = res.value;
    expect(Object.isFrozen(summary)).toBe(true);
    expect(summary.format).toBe(PANEL_CALIBRATION_FORMAT);
    expect(summary.minSample).toBe(PANEL_CALIBRATION_MIN_SAMPLE);
    expect(summary.agreementBound).toEqual(PANEL_CALIBRATION_AGREEMENT_BOUND);
    expect(summary.humanEpistemicLabel).toBe('Observed');
    expect(summary.modelEpistemicLabel).toBe('Inferred');
    expect(summary.sittingsCount).toBe(3);
    expect(summary.familiarSittingsCount).toBe(1);
    expect(summary.withoutFamiliarSittingsCount).toBe(2);
    expect(summary.passIds).toEqual(['pass-1', 'pass-2']);
    expect(summary.totalPanelMinutes).toBe(50);

    // comprehension: all = 27/30 (0.9000, calibrated), withoutFamiliar = 17/20 (0.8500, calibrated)
    expect(summary.measures.comprehension).toEqual({
      measure: 'comprehension',
      status: 'calibrated',
      allSamples: { agreed: 27, total: 30, status: 'calibrated', agreementRate: 0.9 },
      withoutFamiliar: { agreed: 17, total: 20, status: 'calibrated', agreementRate: 0.85 },
      humanEpistemicLabel: 'Observed',
      modelEpistemicLabel: 'Inferred',
    });

    // depth: all = 25/30 (0.8333, calibrated), withoutFamiliar = 16/20 (0.8000, calibrated)
    expect(summary.measures.depth).toEqual({
      measure: 'depth',
      status: 'calibrated',
      allSamples: { agreed: 25, total: 30, status: 'calibrated', agreementRate: 0.8333 },
      withoutFamiliar: { agreed: 16, total: 20, status: 'calibrated', agreementRate: 0.8 },
      humanEpistemicLabel: 'Observed',
      modelEpistemicLabel: 'Inferred',
    });

    // tasks: all = 26/30 (0.8667, calibrated), withoutFamiliar = 16/20 (0.8000, calibrated)
    expect(summary.measures.tasks).toEqual({
      measure: 'tasks',
      status: 'calibrated',
      allSamples: { agreed: 26, total: 30, status: 'calibrated', agreementRate: 0.8667 },
      withoutFamiliar: { agreed: 16, total: 20, status: 'calibrated', agreementRate: 0.8 },
      humanEpistemicLabel: 'Observed',
      modelEpistemicLabel: 'Inferred',
    });

    // truth: all = 29/30 (0.9667, calibrated), withoutFamiliar = 19/20 (0.9500, calibrated)
    expect(summary.measures.truth).toEqual({
      measure: 'truth',
      status: 'calibrated',
      allSamples: { agreed: 29, total: 30, status: 'calibrated', agreementRate: 0.9667 },
      withoutFamiliar: { agreed: 19, total: 20, status: 'calibrated', agreementRate: 0.95 },
      humanEpistemicLabel: 'Observed',
      modelEpistemicLabel: 'Inferred',
    });

    // Round-trips cleanly through strict parsePanelCalibrationSummary.
    expect(parsePanelCalibrationSummary(JSON.parse(JSON.stringify(summary)))).toEqual({
      ok: true,
      summary,
    });
  });

  it('keeps measures calibrating with null agreementRate below minimum sample, and null panelMinutes for zero sittings', () => {
    const empty = evaluatePanelCalibration([]);
    expect(empty.ok).toBe(true);
    if (!empty.ok) return;
    expect(empty.value.totalPanelMinutes).toBeNull();
    for (const measure of MODEL_GRADED_MEASURES) {
      expect(empty.value.measures[measure].status).toBe('calibrating');
      expect(empty.value.measures[measure].allSamples.agreementRate).toBeNull();
      expect(empty.value.measures[measure].withoutFamiliar.agreementRate).toBeNull();
    }

    // 19 items is still below PANEL_CALIBRATION_MIN_SAMPLE (20) -> calibrating, null agreementRate!
    const underMin = evaluatePanelCalibration([
      makeSitting({
        sittingId: 'sitting-19',
        measures: {
          comprehension: { agreed: 19, total: 19 },
          depth: { agreed: 19, total: 19 },
          tasks: { agreed: 19, total: 19 },
          truth: { agreed: 19, total: 19 },
        },
      }),
    ]);
    expect(underMin.ok).toBe(true);
    if (!underMin.ok) return;
    for (const measure of MODEL_GRADED_MEASURES) {
      expect(underMin.value.measures[measure].status).toBe('calibrating');
      expect(underMin.value.measures[measure].allSamples.agreementRate).toBeNull();
      expect(underMin.value.measures[measure].withoutFamiliar.agreementRate).toBeNull();
    }
  });

  it('marks a measure uncalibrated when without-familiar agreement is below 4/5 even if familiar samples lift all-samples above 4/5', () => {
    const res = evaluatePanelCalibration([
      makeSitting({
        sittingId: 'sitting-unfamiliar-low',
        familiarity: 'unfamiliar',
        measures: {
          comprehension: { agreed: 15, total: 20 }, // 0.75 < 0.80 -> uncalibrated!
          depth: { agreed: 18, total: 20 },
          tasks: { agreed: 18, total: 20 },
          truth: { agreed: 19, total: 20 },
        },
      }),
      makeSitting({
        sittingId: 'sitting-familiar-high',
        familiarity: 'familiar',
        measures: {
          comprehension: { agreed: 20, total: 20 }, // lifts allSamples to 35/40 = 0.875
          depth: { agreed: 20, total: 20 },
          tasks: { agreed: 20, total: 20 },
          truth: { agreed: 20, total: 20 },
        },
      }),
    ]);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.measures.comprehension.allSamples.status).toBe('calibrated');
    expect(res.value.measures.comprehension.allSamples.agreementRate).toBe(0.875);
    expect(res.value.measures.comprehension.withoutFamiliar.status).toBe('uncalibrated');
    expect(res.value.measures.comprehension.withoutFamiliar.agreementRate).toBe(0.75);
    expect(res.value.measures.comprehension.status).toBe('uncalibrated');
  });

  it('refuses duplicate sittingIds, extra keys, __proto__, non-Observed human labels, negative/NaN counts, and agreed > total', () => {
    expect(evaluatePanelCalibration('not-array').ok).toBe(false);
    expect(evaluatePanelCalibration([makeSitting(), makeSitting()]).ok).toBe(false);
    expect(evaluatePanelCalibration([{ ...makeSitting(), extra: 1 }]).ok).toBe(false);
    const withProto = JSON.parse(`{"__proto__":{"x":1},${JSON.stringify(makeSitting()).slice(1)}`);
    expect(evaluatePanelCalibration([withProto]).ok).toBe(false);
    expect(evaluatePanelCalibration([{ ...makeSitting(), humanEpistemicLabel: 'Inferred' as never }]).ok).toBe(false);
    expect(evaluatePanelCalibration([{ ...makeSitting(), modelEpistemicLabel: 'Observed' as never }]).ok).toBe(false);
    expect(evaluatePanelCalibration([{ ...makeSitting(), panelMinutes: -1 }]).ok).toBe(false);
    expect(evaluatePanelCalibration([{ ...makeSitting(), panelMinutes: Number.NaN }]).ok).toBe(false);
    expect(evaluatePanelCalibration([
      makeSitting({
        measures: {
          comprehension: { agreed: 11, total: 10 },
          depth: { agreed: 8, total: 10 },
          tasks: { agreed: 8, total: 10 },
          truth: { agreed: 8, total: 10 },
        },
      }),
    ]).ok).toBe(false);
  });

  it('parsePanelCalibrationSummary refuses forged status or agreementRate inconsistent with integer counts', () => {
    const valid = evaluatePanelCalibration([
      makeSitting({
        sittingId: 'sitting-uncal',
        measures: {
          comprehension: { agreed: 15, total: 20 },
          depth: { agreed: 18, total: 20 },
          tasks: { agreed: 18, total: 20 },
          truth: { agreed: 18, total: 20 },
        },
      }),
    ]);
    expect(valid.ok).toBe(true);
    if (!valid.ok) return;

    const forgedStatus = JSON.parse(JSON.stringify(valid.value));
    forgedStatus.measures.comprehension.status = 'calibrated';
    expect(parsePanelCalibrationSummary(forgedStatus).ok).toBe(false);

    const forgedStratumStatus = JSON.parse(JSON.stringify(valid.value));
    forgedStratumStatus.measures.comprehension.allSamples.status = 'calibrated';
    expect(parsePanelCalibrationSummary(forgedStratumStatus).ok).toBe(false);

    const forgedRate = JSON.parse(JSON.stringify(valid.value));
    forgedRate.measures.comprehension.allSamples.agreementRate = 0.99;
    expect(parsePanelCalibrationSummary(forgedRate).ok).toBe(false);
  });
});

describe('applyCalibrationToVerdict (fail-closed win-rule gate)', () => {
  it('never allows a win when calibration is absent, calibrating, or uncalibrated, while preserving loss', () => {
    // Absent calibration -> demotes win to unresolved, keeps loss as loss.
    const absentWin = applyCalibrationToVerdict('win', null);
    expect(absentWin.effectiveVerdict).toBe('unresolved');
    expect(absentWin.demotedFromWin).toBe(true);
    expect(absentWin.calibrationGatePassed).toBe(false);
    expect(absentWin.blockedByMeasures).toEqual([...MODEL_GRADED_MEASURES]);

    const absentLoss = applyCalibrationToVerdict('loss', null);
    expect(absentLoss.effectiveVerdict).toBe('loss');
    expect(absentLoss.demotedFromWin).toBe(false);

    // Calibrating (below min sample) -> demotes win to unresolved.
    const calibrating = evaluatePanelCalibration([makeSitting({ sittingId: 's-small' })]);
    expect(calibrating.ok).toBe(true);
    if (!calibrating.ok) return;
    const calWin = applyCalibrationToVerdict('win', calibrating.value);
    expect(calWin.effectiveVerdict).toBe('unresolved');
    expect(calWin.demotedFromWin).toBe(true);
    expect(calWin.blockedByMeasures).toEqual([...MODEL_GRADED_MEASURES]);

    // One uncalibrated measure (depth 15/20 = 0.75 < 4/5) -> demotes win to unresolved.
    const oneUncalibrated = evaluatePanelCalibration([
      makeSitting({
        sittingId: 's-one-uncal',
        measures: {
          comprehension: { agreed: 18, total: 20 },
          depth: { agreed: 15, total: 20 },
          tasks: { agreed: 18, total: 20 },
          truth: { agreed: 19, total: 20 },
        },
      }),
    ]);
    expect(oneUncalibrated.ok).toBe(true);
    if (!oneUncalibrated.ok) return;
    const uncalWin = applyCalibrationToVerdict('win', oneUncalibrated.value);
    expect(uncalWin.effectiveVerdict).toBe('unresolved');
    expect(uncalWin.demotedFromWin).toBe(true);
    expect(uncalWin.blockedByMeasures).toEqual(['depth']);

    // All four measures calibrated with and without familiar samples -> admits win.
    const allCalibrated = evaluatePanelCalibration([
      makeSitting({
        sittingId: 's-all-cal',
        measures: {
          comprehension: { agreed: 16, total: 20 },
          depth: { agreed: 17, total: 20 },
          tasks: { agreed: 18, total: 20 },
          truth: { agreed: 19, total: 20 },
        },
      }),
    ]);
    expect(allCalibrated.ok).toBe(true);
    if (!allCalibrated.ok) return;
    const admittedWin = applyCalibrationToVerdict('win', allCalibrated.value);
    expect(admittedWin.effectiveVerdict).toBe('win');
    expect(admittedWin.demotedFromWin).toBe(false);
    expect(admittedWin.calibrationGatePassed).toBe(true);
    expect(admittedWin.blockedByMeasures).toEqual([]);
  });
});
