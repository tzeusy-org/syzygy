import { describe, expect, it } from 'vitest';
import { extractJsonObject } from './author.js';
import { buildSyntheticTwoDecisionFixture, stripLineComments, verifyBranches } from './branch-verify.js';

describe('two-decision branch verifier (PFOL-REQ-009, syzygy-3c97)', () => {
  it('separates matched true, false-comment-trap, and unknown variants on the synthetic fixture', () => {
    const fixture = buildSyntheticTwoDecisionFixture();

    const trueReport = verifyBranches(fixture.trueEdition, fixture.sources);
    expect(trueReport.status).toBe('pass');
    expect(trueReport.defects).toEqual([]);
    expect(trueReport.tracesChecked).toBe(3);

    const falseReport = verifyBranches(fixture.falseCommentTrapEdition, fixture.sources);
    expect(falseReport.status).toBe('fail');
    expect(falseReport.defects.length).toBeGreaterThanOrEqual(2);
    expect(falseReport.defects.every((d) => d.code === 'comment-gate-conflation')).toBe(true);

    const unknownReport = verifyBranches(fixture.unknownEdition, fixture.sources);
    expect(unknownReport.status).toBe('unknown');
    expect(unknownReport.defects).toEqual([]);
    expect(unknownReport.unknownCount).toBeGreaterThanOrEqual(2);
  });

  it('catches indistinguishable scenarios that share identical anchor lines and diagram highlights', () => {
    const fixture = buildSyntheticTwoDecisionFixture();
    const broken = structuredClone(fixture.trueEdition);
    const s0 = broken.scenes[0]!.scenarios![0]!;
    (broken.scenes[0] as { scenarios?: readonly unknown[] }).scenarios = [
      s0,
      { ...s0, id: 'duplicate-branch', label: 'Claims to be another branch' },
    ];
    const report = verifyBranches(broken, fixture.sources);
    expect(report.status).toBe('fail');
    expect(report.defects.some((d) => d.code === 'indistinguishable-scenarios')).toBe(true);
  });

  it('strips single-line and multi-line /* ... */ comments while preserving JS #privateFields and strings (F8)', () => {
    const code = stripLineComments([
      '/* multi-line comment mentioning',
      ' * isPaused() and stale gate claims',
      ' */',
      'if (this.#doesIntervalAllowAnother) { // ignore #isIntervalPausedAt',
      '  const msg = "not // a comment"; # python comment',
      '}',
    ]);
    expect(code).not.toContain('isPaused');
    expect(code).toContain('this.#doesIntervalAllowAnother');
    expect(code).not.toContain('#isIntervalPausedAt');
    expect(code).toContain('"not // a comment"');
    expect(code).not.toContain('python comment');
  });

  it('catches helper-definition guardAnchor whose predicate is never called in actionAnchor (F8)', () => {
    const fixture = buildSyntheticTwoDecisionFixture();
    const sneaky = structuredClone(fixture.trueEdition);
    (sneaky.scenes[0]!.scenarios![0] as { predicateTrace?: unknown }).predicateTrace = {
      predicate: 'is_window_paused',
      guardAnchor: { file: 'dispatch_gate.py', lines: [9, 11] },
      actionAnchor: { file: 'dispatch_gate.py', lines: [18, 22] },
    };
    const report = verifyBranches(sneaky, fixture.sources);
    expect(report.status).toBe('fail');
    expect(report.defects.some((d) => d.code === 'comment-gate-conflation')).toBe(true);
  });

  it('does not falsely flag unrelated verbs and returns unknown when zero traces exist (F8, VIS-2)', () => {
    const fixture = buildSyntheticTwoDecisionFixture();
    const truthful = structuredClone(fixture.trueEdition);
    (truthful.scenes[0]!.scenarios![0] as { note: string }).note =
      'can_admit_slot() checks capacity while is_window_paused is for the timer.';
    expect(verifyBranches(truthful, fixture.sources).status).toBe('pass');

    const zeroTrace = structuredClone(fixture.unknownEdition);
    delete (zeroTrace as { unknowns?: unknown }).unknowns;
    (zeroTrace.scenes[0] as { unknown?: null }).unknown = null;
    expect(verifyBranches(zeroTrace, fixture.sources).status).toBe('unknown');
  });

  it('extractJsonObject parses valid raw JSON containing triple backticks inside prose (F7)', () => {
    const raw = JSON.stringify({ version: 1, prose: ['Use ```js\ncode()\n``` safely'] });
    expect(extractJsonObject(raw)).toEqual({ version: 1, prose: ['Use ```js\ncode()\n``` safely'] });
  });
});
