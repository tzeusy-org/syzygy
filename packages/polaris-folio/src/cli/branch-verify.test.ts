import { describe, expect, it } from 'vitest';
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

  it('strips comments while preserving JS/TS private field #identifiers and string literals', () => {
    const code = stripLineComments([
      'if (this.#doesIntervalAllowAnother) { // ignore #isIntervalPausedAt',
      '  const msg = "not // a comment"; # python comment',
      '}',
    ]);
    expect(code).toContain('this.#doesIntervalAllowAnother');
    expect(code).not.toContain('#isIntervalPausedAt');
    expect(code).toContain('"not // a comment"');
    expect(code).not.toContain('python comment');
  });
});
