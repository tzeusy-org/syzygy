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

  it('catches mid-block-comment slices AND Go/Rust/TS uncalled helper-definition guardAnchors (F8)', () => {
    const base = buildSyntheticTwoDecisionFixture().trueEdition;

    // Case 1: /* starts on line 1, anchor slices lines [2, 5] missing the opening /*
    const blockSrcLines = [
      '/*',
      ' * Stale comment: isPaused() blocks dispatch',
      ' */',
      'export function run() {',
      '  if (canAdmit()) start();',
      '}',
    ];
    const blockSources = {
      'gate.ts': { sha256: 'a', lineCount: blockSrcLines.length, lines: blockSrcLines, redactedLines: [] },
    };
    const blockEd = structuredClone(base);
    (blockEd.scenes[0]!.scenarios![0] as { predicateTrace?: unknown }).predicateTrace = {
      predicate: 'isPaused',
      guardAnchor: { file: 'gate.ts', lines: [2, 5] },
      actionAnchor: { file: 'gate.ts', lines: [2, 5] },
    };
    (blockEd.checks as unknown[]).length = 0;
    const blockRep = verifyBranches(blockEd, blockSources);
    expect(blockRep.status).toBe('fail');
    expect(blockRep.defects.some((d) => d.code === 'comment-gate-conflation')).toBe(true);

    // Case 2: Go receiver method, Rust pub fn, TS class method — guardAnchor defines helper never called in actionAnchor
    const multiLangCases = [
      {
        file: 'q.go',
        lines: ['package q', 'func (q *Q) isPaused() bool {', '  return q.paused', '}', 'func (q *Q) Run() {', '  if q.canAdmit() { q.start() }', '}'],
        pred: 'isPaused',
      },
      {
        file: 'q.rs',
        lines: ['struct Q { paused: bool }', 'impl Q { pub fn is_paused(&self) -> bool {', '  self.paused', '}', 'pub fn run(&self) {', '  if self.can_admit() { self.start(); }', '} }'],
        pred: 'is_paused',
      },
      {
        file: 'q.ts',
        lines: ['class Q {', '  isPaused() {', '    return this.paused;', '  }', '  run() {', '    if (this.canAdmit()) this.start();', '  }', '}'],
        pred: 'isPaused',
      },
    ];
    for (const tc of multiLangCases) {
      const ed = structuredClone(base);
      (ed.checks as unknown[]).length = 0;
      (ed.scenes[0]!.scenarios as unknown[]).length = 1;
      (ed.scenes[0]!.scenarios![0] as { predicateTrace?: unknown }).predicateTrace = {
        predicate: tc.pred,
        guardAnchor: { file: tc.file, lines: [2, 4] },
        actionAnchor: { file: tc.file, lines: [5, 7] },
      };
      const rep = verifyBranches(ed, {
        [tc.file]: { sha256: 'b', lineCount: tc.lines.length, lines: tc.lines, redactedLines: [] },
      });
      expect(rep.status, tc.file).toBe('fail');
      expect(rep.defects.some((d) => d.code === 'comment-gate-conflation'), tc.file).toBe(true);
    }
  });

  it('preserves indented TS/JS #privateMethod and get #privateProp declarations in branch verification (F9, N5)', () => {
    const tsLines = [
      'class PQueue {',
      '  get #doesIntervalAllowAnother(): boolean {',
      '    return this.#intervalCount < this.#intervalCap;',
      '  }',
      '  #startNextTask(): boolean {',
      '    if (!this.#doesIntervalAllowAnother) {',
      '      return false;',
      '    }',
      '    return true;',
      '  }',
      '}',
    ];
    const base = buildSyntheticTwoDecisionFixture().trueEdition;
    const ed = structuredClone(base);
    (ed.checks as unknown[]).length = 0;
    (ed.scenes[0]!.scenarios as unknown[]).length = 1;
    (ed.scenes[0]!.scenarios![0] as { note: string; predicateTrace?: unknown }).note =
      'Only #doesIntervalAllowAnother gates starting.';
    (ed.scenes[0]!.scenarios![0] as { predicateTrace?: unknown }).predicateTrace = {
      predicate: '#doesIntervalAllowAnother',
      guardAnchor: { file: 'source/index.ts', lines: [2, 4] },
      actionAnchor: { file: 'source/index.ts', lines: [5, 9] },
      nonGatingHelper: '#isIntervalPausedAt',
    };
    const sources = {
      'source/index.ts': { sha256: 'c', lineCount: tsLines.length, lines: tsLines, redactedLines: [] },
    };
    expect(verifyBranches(ed, sources).status).toBe('pass');

    // Passive past-participle false attribution ("blocked by #isIntervalPausedAt") must fail (N5)
    (ed.scenes[0]!.scenarios![0] as { note: string }).note =
      'Starting is blocked by #isIntervalPausedAt during idle wake.';
    const passiveFail = verifyBranches(ed, sources);
    expect(passiveFail.status).toBe('fail');
    expect(passiveFail.defects.some((d) => d.code === 'comment-gate-conflation')).toBe(true);
  });

  it('catches adjacent uncalled helpers whose body contains an internal if statement (F12)', () => {
    const base = buildSyntheticTwoDecisionFixture().trueEdition;
    const cases = [
      {
        file: 'q.go',
        lines: [
          'package q',
          'func (q *Q) isPaused() bool {',
          '  if q.paused { return true }',
          '  return false',
          '}',
          'func (q *Q) Run() {',
          '  if q.canAdmit() { q.start() }',
          '}',
        ],
        pred: 'isPaused',
        guard: [2, 5] as const,
        action: [6, 8] as const,
      },
      {
        file: 'q.ts',
        lines: [
          'class Q {',
          '  get #isIntervalPaused(): boolean {',
          '    if (this.#id === undefined) return false;',
          '    return this.#paused;',
          '  }',
          '  #tryToStart(): boolean {',
          '    if (!this.#doesIntervalAllow) return false;',
          '    return true;',
          '  }',
          '}',
        ],
        pred: '#isIntervalPaused',
        guard: [2, 5] as const,
        action: [6, 9] as const,
      },
      {
        file: 'single.ts',
        lines: [
          'class Q {',
          '  #isIntervalPaused(): boolean { if (this.#id === undefined) return false; return this.#paused; }',
          '  #tryToStart(): boolean { if (!this.#doesIntervalAllow) return false; return true; }',
          '}',
        ],
        pred: '#isIntervalPaused',
        guard: [2, 2] as const,
        action: [3, 3] as const,
      },
      {
        file: 'arrow.ts',
        lines: [
          'const isPaused = () => { if (paused) return true; return false; };',
          'export function run() { if (canAdmit()) start(); }',
        ],
        pred: 'isPaused',
        guard: [1, 1] as const,
        action: [2, 2] as const,
      },
      {
        file: 'Q.java',
        lines: [
          'class Q {',
          '  private boolean isPaused() { if (this.paused) return true; return false; }',
          '  void run() { if (this.canAdmit()) start(); }',
          '}',
        ],
        pred: 'isPaused',
        guard: [2, 2] as const,
        action: [3, 3] as const,
      },
      {
        file: 'defexport.ts',
        lines: [
          'export default function isPaused() { if (paused) return true; return false; }',
          'export function run() { if (canAdmit()) start(); }',
        ],
        pred: 'isPaused',
        guard: [1, 1] as const,
        action: [2, 2] as const,
      },
    ];
    for (const tc of cases) {
      const ed = structuredClone(base);
      (ed.checks as unknown[]).length = 0;
      (ed.scenes[0]!.scenarios as unknown[]).length = 1;
      (ed.scenes[0]!.scenarios![0] as { predicateTrace?: unknown }).predicateTrace = {
        predicate: tc.pred,
        guardAnchor: { file: tc.file, lines: tc.guard },
        actionAnchor: { file: tc.file, lines: tc.action },
      };
      const rep = verifyBranches(ed, {
        [tc.file]: { sha256: 'd', lineCount: tc.lines.length, lines: tc.lines, redactedLines: [] },
      });
      expect(rep.status, tc.file).toBe('fail');
      expect(rep.defects.some((d) => d.code === 'comment-gate-conflation'), tc.file).toBe(true);
    }
  });
});
