import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { sha256 } from '@syzygy/support';
import { mustBeBetter, tolerance } from './benchmark-win-rule.js';
import {
  TIGHTENING_DIMENSIONS,
  TIGHTENING_SCHEDULE,
  TIGHTENING_SCHEDULE_FORMAT,
  TIGHTENING_SCHEDULE_FREEZE_FORMAT,
  TIGHTENING_STAGE_IDS,
  evaluateTighteningSchedule,
  stageForCompletedPasses,
  stageForPass,
  tighteningInputRefusals,
} from './benchmark-tightening-schedule.js';

// Tier: unit (unlisted in vitest.tiers.ts). Reads only tracked repository files named literally below and starts no process.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const FREEZE_PATH = 'docs/evidence/syzygy-5dhm-96/tightening-schedule-freeze-v1.json';
const ADDENDUM_PATH = 'docs/polaris-generation/BENCHMARK-TIGHTENING-SCHEDULE-v1.md';
const EVALUATOR_PATH = 'packages/polaris-dossier/src/benchmark-tightening-schedule.ts';
const PARENT_FREEZE_PATH = 'docs/evidence/syzygy-5dhm-147/protocol-freeze-v4-r5.json';
const PARENT_PROTOCOL_PATH = 'docs/polaris-generation/BENCHMARK-v4.md';

const evalOk = (
  completedPasses: number,
  polaris: { comprehension: number | null; depth: number | null },
  baseline: { comprehension: number | null; depth: number | null },
) => {
  const result = evaluateTighteningSchedule({ completedPasses, polaris, baseline });
  if (!result.ok) throw new Error(result.refusals.join('; '));
  return result.evaluation;
};

describe('benchmark tightening schedule (R18)', () => {
  it('freezes the schedule constants and stage definitions', () => {
    expect(Object.isFrozen(TIGHTENING_DIMENSIONS)).toBe(true);
    expect(Object.isFrozen(TIGHTENING_STAGE_IDS)).toBe(true);
    expect(Object.isFrozen(TIGHTENING_SCHEDULE)).toBe(true);
    for (const stage of TIGHTENING_SCHEDULE) expect(Object.isFrozen(stage)).toBe(true);
    expect(TIGHTENING_SCHEDULE.map((s) => s.id)).toEqual(['initial-tolerance', 'not-worse', 'better-on-at-least-one']);
    expect(TIGHTENING_SCHEDULE.map((s) => s.toleranceFactor)).toEqual([0.9, 1, 1]);
    expect(TIGHTENING_SCHEDULE.map((s) => s.requireStrictlyBetterOnAtLeastOne)).toEqual([false, false, true]);
  });

  it('maps completedPasses 0..5+ to the exact three R18 stages', () => {
    expect(stageForCompletedPasses(0).id).toBe('initial-tolerance');
    expect(stageForCompletedPasses(1).id).toBe('initial-tolerance');
    expect(stageForCompletedPasses(2).id).toBe('not-worse');
    expect(stageForCompletedPasses(3).id).toBe('not-worse');
    expect(stageForCompletedPasses(4).id).toBe('better-on-at-least-one');
    expect(stageForCompletedPasses(5).id).toBe('better-on-at-least-one');
    expect(stageForCompletedPasses(100).id).toBe('better-on-at-least-one');
  });

  it('maps calibration (pass 0) and corpus passes 1..6 identically to benchmark-win-rule helpers', () => {
    expect(stageForPass(0).id).toBe('initial-tolerance');
    expect(stageForPass(1).id).toBe('initial-tolerance');
    expect(stageForPass(2).id).toBe('initial-tolerance');
    expect(stageForPass(3).id).toBe('not-worse');
    expect(stageForPass(4).id).toBe('not-worse');
    expect(stageForPass(5).id).toBe('better-on-at-least-one');
    expect(stageForPass(6).id).toBe('better-on-at-least-one');
    for (const pass of [0, 1, 2, 3, 4, 5, 6, 10]) {
      const stage = stageForPass(pass);
      expect(stage.toleranceFactor).toBe(tolerance(pass));
      expect(stage.requireStrictlyBetterOnAtLeastOne).toBe(mustBeBetter(pass));
    }
  });

  it('refuses invalid pass counts on stageForCompletedPasses and stageForPass', () => {
    for (const bad of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => stageForCompletedPasses(bad)).toThrow(RangeError);
      expect(() => stageForPass(bad)).toThrow(RangeError);
    }
  });

  it('enforces the exact ten percent tolerance boundary in passes 1–2 (completedPasses 0, 1)', () => {
    for (const completedPasses of [0, 1]) {
      // Exact 10% boundary cases, including 0.72 vs 0.8 and 0.63 vs 0.7 where float 0.9 * x drifts.
      const exactOne = evalOk(completedPasses, { comprehension: 0.9, depth: 0.72 }, { comprehension: 1.0, depth: 0.8 });
      expect(exactOne.format).toBe(TIGHTENING_SCHEDULE_FORMAT);
      expect(exactOne.stage.id).toBe('initial-tolerance');
      expect(exactOne.outcome).toBe('pass');
      expect(exactOne.lost).toEqual([]);
      expect(exactOne.open).toEqual([]);

      const exactSixtyThree = evalOk(completedPasses, { comprehension: 0.63, depth: 0 }, { comprehension: 0.7, depth: 0 });
      expect(exactSixtyThree.outcome).toBe('pass');

      // Just below 10% tolerance fails.
      const belowComp = evalOk(completedPasses, { comprehension: 0.8999, depth: 0.72 }, { comprehension: 1.0, depth: 0.8 });
      expect(belowComp.outcome).toBe('loss');
      expect(belowComp.lost).toEqual(['comprehension']);

      const belowDepth = evalOk(completedPasses, { comprehension: 0.9, depth: 0.7199 }, { comprehension: 1.0, depth: 0.8 });
      expect(belowDepth.outcome).toBe('loss');
      expect(belowDepth.lost).toEqual(['depth']);
    }
  });

  it('tightens to not-worse (zero negative tolerance) after two passes (completedPasses 2, 3)', () => {
    for (const completedPasses of [2, 3]) {
      // Exact tie passes.
      const tie = evalOk(completedPasses, { comprehension: 0.8, depth: 0.7 }, { comprehension: 0.8, depth: 0.7 });
      expect(tie.stage.id).toBe('not-worse');
      expect(tie.outcome).toBe('pass');
      expect(tie.lost).toEqual([]);

      // Previously passing 10% tolerance now loses.
      const withinTen = evalOk(completedPasses, { comprehension: 0.72, depth: 0.7 }, { comprehension: 0.8, depth: 0.7 });
      expect(withinTen.outcome).toBe('loss');
      expect(withinTen.lost).toEqual(['comprehension']);

      const slightlyBelowDepth = evalOk(completedPasses, { comprehension: 0.9, depth: 0.6999 }, { comprehension: 0.8, depth: 0.7 });
      expect(slightlyBelowDepth.outcome).toBe('loss');
      expect(slightlyBelowDepth.lost).toEqual(['depth']);
    }
  });

  it('tightens to better-on-at-least-one after four passes (completedPasses 4, 5)', () => {
    for (const completedPasses of [4, 5]) {
      // Exact tie on both now loses both dimensions.
      const tie = evalOk(completedPasses, { comprehension: 0.8, depth: 0.7 }, { comprehension: 0.8, depth: 0.7 });
      expect(tie.stage.id).toBe('better-on-at-least-one');
      expect(tie.outcome).toBe('loss');
      expect(tie.lost).toEqual(['comprehension', 'depth']);
      expect(tie.strictlyBetterOn).toEqual([]);
      expect(tie.terms.comprehension.why).toContain('strictly better on comprehension or depth');

      // Strictly better on comprehension only passes.
      const betterComp = evalOk(completedPasses, { comprehension: 0.81, depth: 0.7 }, { comprehension: 0.8, depth: 0.7 });
      expect(betterComp.outcome).toBe('pass');
      expect(betterComp.lost).toEqual([]);
      expect(betterComp.strictlyBetterOn).toEqual(['comprehension']);

      // Strictly better on depth only passes.
      const betterDepth = evalOk(completedPasses, { comprehension: 0.8, depth: 0.71 }, { comprehension: 0.8, depth: 0.7 });
      expect(betterDepth.outcome).toBe('pass');
      expect(betterDepth.lost).toEqual([]);
      expect(betterDepth.strictlyBetterOn).toEqual(['depth']);

      // Strictly better on both passes.
      const betterBoth = evalOk(completedPasses, { comprehension: 0.85, depth: 0.75 }, { comprehension: 0.8, depth: 0.7 });
      expect(betterBoth.outcome).toBe('pass');
      expect(betterBoth.strictlyBetterOn).toEqual(['comprehension', 'depth']);

      // Worse on one, strictly better on the other MUST STILL LOSE.
      const worseDepth = evalOk(completedPasses, { comprehension: 0.95, depth: 0.69 }, { comprehension: 0.8, depth: 0.7 });
      expect(worseDepth.outcome).toBe('loss');
      expect(worseDepth.lost).toEqual(['depth']);
      expect(worseDepth.terms.comprehension.outcome).toBe('pass');
      expect(worseDepth.strictlyBetterOn).toEqual(['comprehension']);

      const worseComp = evalOk(completedPasses, { comprehension: 0.79, depth: 0.95 }, { comprehension: 0.8, depth: 0.7 });
      expect(worseComp.outcome).toBe('loss');
      expect(worseComp.lost).toEqual(['comprehension']);
      expect(worseComp.terms.depth.outcome).toBe('pass');
      expect(worseComp.strictlyBetterOn).toEqual(['depth']);
    }
  });

  it('keeps missing or Unknown dimensions unresolved (VIS-2) and preserves losses alongside unknown', () => {
    const missingComp = evalOk(0, { comprehension: null, depth: 0.8 }, { comprehension: 0.8, depth: 0.8 });
    expect(missingComp.outcome).toBe('unresolved');
    expect(missingComp.open).toEqual(['comprehension']);
    expect(missingComp.lost).toEqual([]);
    expect(missingComp.terms.comprehension.outcome).toBe('unknown');

    const missingBaseline = evalOk(2, { comprehension: 0.9, depth: 0.9 }, { comprehension: 0.8, depth: null });
    expect(missingBaseline.outcome).toBe('unresolved');
    expect(missingBaseline.open).toEqual(['depth']);
    expect(missingBaseline.lost).toEqual([]);

    // A loss on one dimension still yields overall loss when the other dimension is unknown.
    const lossAndUnknown = evalOk(2, { comprehension: null, depth: 0.5 }, { comprehension: 0.8, depth: 0.8 });
    expect(lossAndUnknown.outcome).toBe('loss');
    expect(lossAndUnknown.lost).toEqual(['depth']);
    expect(lossAndUnknown.open).toEqual(['comprehension']);

    // Stage 3: unknown depth + tied comprehension stays unresolved (not a premature tie-loss and never pass).
    const stage3UnknownTie = evalOk(4, { comprehension: 0.8, depth: null }, { comprehension: 0.8, depth: 0.8 });
    expect(stage3UnknownTie.outcome).toBe('unresolved');
    expect(stage3UnknownTie.open).toEqual(['depth']);
    expect(stage3UnknownTie.lost).toEqual([]);

    // Stage 3: unknown depth + strictly better comprehension stays unresolved (never pass).
    const stage3UnknownBetter = evalOk(4, { comprehension: 0.9, depth: null }, { comprehension: 0.8, depth: 0.8 });
    expect(stage3UnknownBetter.outcome).toBe('unresolved');
    expect(stage3UnknownBetter.open).toEqual(['depth']);
    expect(stage3UnknownBetter.lost).toEqual([]);
  });

  it('fails closed with explicit refusals on malformed inputs', () => {
    expect(tighteningInputRefusals(null)).toEqual(['$: input must be a JSON object']);
    expect(evaluateTighteningSchedule({
      completedPasses: -1,
      polaris: { comprehension: 0.8, depth: 0.8 },
      baseline: { comprehension: 0.8, depth: 0.8 },
    })).toEqual({ ok: false, refusals: ['$.completedPasses: must be a non-negative safe integer'] });

    expect(evaluateTighteningSchedule({
      completedPasses: 0.5,
      polaris: { comprehension: Number.NaN, depth: -0.1 },
      baseline: { comprehension: Number.POSITIVE_INFINITY, depth: '0.8' },
    })).toEqual({
      ok: false,
      refusals: [
        '$.completedPasses: must be a non-negative safe integer',
        '$.polaris.comprehension: must be a finite non-negative number or null',
        '$.polaris.depth: must be a finite non-negative number or null',
        '$.baseline.comprehension: must be a finite non-negative number or null',
        '$.baseline.depth: must be a finite non-negative number or null',
      ],
    });

    expect(evaluateTighteningSchedule({
      completedPasses: 0,
      polaris: { comprehension: 0.8 },
      baseline: { comprehension: 0.8, depth: 0.8 },
    })).toEqual({
      ok: false,
      refusals: ['$.polaris.depth: must be a finite non-negative number or null'],
    });
  });

  it('pins the frozen SHA-256 digests of the tightening schedule addendum, evaluator, and parent v4 freeze', () => {
    const freeze = JSON.parse(fs.readFileSync(path.join(ROOT, FREEZE_PATH), 'utf8')) as {
      format: string;
      version: string;
      bead: string;
      moves: string;
      parentProtocol: {
        version: string;
        protocolPath: string;
        protocolSha256: string;
        freezePath: string;
        freezeSha256: string;
      };
      parts: { role: string; path: string; sha256: string }[];
    };

    expect(freeze.format).toBe(TIGHTENING_SCHEDULE_FREEZE_FORMAT);
    expect(freeze.version).toBe(TIGHTENING_SCHEDULE_FORMAT);
    expect(freeze.bead).toBe('syzygy-5dhm.96');
    expect(freeze.moves).toBe('syzygy-5dhm.18');

    // Verify parent protocol v4 and its freeze record remain intact.
    expect(freeze.parentProtocol.protocolPath).toBe(PARENT_PROTOCOL_PATH);
    expect(freeze.parentProtocol.freezePath).toBe(PARENT_FREEZE_PATH);
    expect(sha256(fs.readFileSync(path.join(ROOT, PARENT_PROTOCOL_PATH)))).toBe(freeze.parentProtocol.protocolSha256);
    expect(sha256(fs.readFileSync(path.join(ROOT, PARENT_FREEZE_PATH)))).toBe(freeze.parentProtocol.freezeSha256);

    // Verify every frozen part of the tightening schedule addendum matches its committed SHA-256 digest.
    expect(freeze.parts.map((part) => part.path)).toEqual([ADDENDUM_PATH, EVALUATOR_PATH]);
    const addendumPart = freeze.parts.find((part) => part.path === ADDENDUM_PATH);
    const evaluatorPart = freeze.parts.find((part) => part.path === EVALUATOR_PATH);
    expect(addendumPart).toBeDefined();
    expect(evaluatorPart).toBeDefined();
    expect(sha256(fs.readFileSync(path.join(ROOT, ADDENDUM_PATH)))).toBe(addendumPart!.sha256);
    expect(sha256(fs.readFileSync(path.join(ROOT, EVALUATOR_PATH)))).toBe(evaluatorPart!.sha256);
  });
});
