import { describe, expect, it } from 'vitest';
import { extractJsonObject } from './author.js';
import {
  buildSyntheticTwoDecisionFixture,
  stripLineComments,
  summarizeBranchReport,
  verifyBranches,
} from './branch-verify.js';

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

  it('catches docstring/string traps, wide guard==action anchors, reversed polarity, and wrong-choice checks (ASR R1)', () => {
    const fixture = buildSyntheticTwoDecisionFixture();

    // 1. Wide window guardAnchor === actionAnchor ([9, 22]) naming uncalled helper is_window_paused MUST fail
    const wide = structuredClone(fixture.trueEdition);
    (wide.checks as unknown[]).length = 0;
    (wide.scenes[0]!.scenarios as unknown[]).length = 1;
    (wide.scenes[0]!.scenarios![0] as { predicateTrace?: unknown }).predicateTrace = {
      predicate: 'is_window_paused',
      guardAnchor: { file: 'dispatch_gate.py', lines: [9, 22] },
      actionAnchor: { file: 'dispatch_gate.py', lines: [9, 22] },
    };
    const wideRep = verifyBranches(wide, fixture.sources);
    expect(wideRep.status).toBe('fail');
    expect(wideRep.defects.some((d) => d.code === 'comment-gate-conflation')).toBe(true);

    // 2. Python triple-quoted docstring trap MUST fail
    const pyDocLines = [
      'def try_start():',
      '    """NOTE: pauses new starts when is_window_paused() is set."""',
      '    if not can_admit_slot():',
      '        return "deferred"',
      '    return "ok"',
    ];
    const pyDocSources = {
      'doc.py': { sha256: 'e', lineCount: pyDocLines.length, lines: pyDocLines, redactedLines: [] },
    };
    const pyDocEd = structuredClone(fixture.trueEdition);
    (pyDocEd.checks as unknown[]).length = 0;
    (pyDocEd.scenes[0]!.scenarios as unknown[]).length = 1;
    (pyDocEd.scenes[0]!.scenarios![0] as { predicateTrace?: unknown }).predicateTrace = {
      predicate: 'is_window_paused',
      guardAnchor: { file: 'doc.py', lines: [2, 4] },
      actionAnchor: { file: 'doc.py', lines: [3, 4] },
    };
    const pyDocRep = verifyBranches(pyDocEd, pyDocSources);
    expect(pyDocRep.status).toBe('fail');
    expect(pyDocRep.defects.some((d) => d.code === 'comment-gate-conflation')).toBe(true);

    // 3. String-literal-only predicate trap MUST fail
    const strLines = ['const msg = "isPaused blocks dispatch";', 'run();'];
    const strSources = { 's.ts': { sha256: 'f', lineCount: 2, lines: strLines, redactedLines: [] } };
    const strEd = structuredClone(fixture.trueEdition);
    (strEd.checks as unknown[]).length = 0;
    (strEd.scenes[0]!.scenarios as unknown[]).length = 1;
    (strEd.scenes[0]!.scenarios![0] as { predicateTrace?: unknown }).predicateTrace = {
      predicate: 'isPaused',
      guardAnchor: { file: 's.ts', lines: [1, 2] },
      actionAnchor: { file: 's.ts', lines: [1, 2] },
    };
    expect(verifyBranches(strEd, strSources).status).toBe('fail');

    // 4. Action after a closed non-exiting conditional block MUST NOT pass (returns unknown)
    const closedLines = ['if (ready) { log(); }', 'start();'];
    const closedSources = { 'c.ts': { sha256: 'g', lineCount: 2, lines: closedLines, redactedLines: [] } };
    const closedEd = structuredClone(fixture.trueEdition);
    (closedEd.checks as unknown[]).length = 0;
    (closedEd.scenes[0]!.scenarios as unknown[]).length = 1;
    (closedEd.scenes[0]!.scenarios![0] as { predicateTrace?: unknown }).predicateTrace = {
      predicate: 'ready',
      guardAnchor: { file: 'c.ts', lines: [1, 1] },
      actionAnchor: { file: 'c.ts', lines: [2, 2] },
    };
    expect(verifyBranches(closedEd, closedSources).status).toBe('unknown');

    // 5. Reversed `negated: false` on negated-only deferred branch MUST NOT pass
    const revNeg = structuredClone(fixture.trueEdition);
    (revNeg.scenes[0]!.scenarios![1]!.predicateTrace as { negated?: boolean }).negated = false;
    expect(verifyBranches(revNeg, fixture.sources).status).toBe('unknown');

    // 6. Flipping `correct: true` onto wrong choice naming nonGatingHelper MUST fail
    const wrongChoice = structuredClone(fixture.trueEdition);
    (wrongChoice.checks![0]!.choices[0] as { correct?: boolean }).correct = true;
    (wrongChoice.checks![0]!.choices[1] as { correct?: boolean }).correct = false;
    const wrongChoiceRep = verifyBranches(wrongChoice, fixture.sources);
    expect(wrongChoiceRep.status).toBe('fail');
    expect(wrongChoiceRep.defects.some((d) => d.code === 'comment-gate-conflation')).toBe(true);

    // 7. Partial coverage (missing trace on 1 scenario or self-check) MUST return unknown, never pass
    const partial = structuredClone(fixture.trueEdition);
    delete (partial.checks![0] as { predicateTrace?: unknown }).predicateTrace;
    const partialRep = verifyBranches(partial, fixture.sources);
    expect(partialRep.status).toBe('unknown');
    expect(partialRep.checksTotal).toBe(1);
    expect(partialRep.checksTraced).toBe(0);
    expect(partialRep.checksVerified).toBe(0);
  });

  it('accepts valid Go/Rust enclosing ifs, multiline TS ifs, >3-line Python branches, truthful timer notes, and state-distinct scenarios (ASR R1)', () => {
    const base = buildSyntheticTwoDecisionFixture().trueEdition;
    const validCases = [
      {
        file: 'ok.go',
        lines: ['package ok', 'func run() {', '  if ready() {', '    start()', '  }', '}'],
        pred: 'ready',
        guard: [3, 3] as const,
        action: [4, 4] as const,
      },
      {
        file: 'ok.rs',
        lines: ['fn run() {', '  if ready() {', '    start();', '  }', '}'],
        pred: 'ready',
        guard: [2, 2] as const,
        action: [3, 3] as const,
      },
      {
        file: 'multiline.ts',
        lines: ['function run() {', '  if (', '    active < cap &&', '    this.#allowNext', '  ) {', '    start();', '  }', '}'],
        pred: '#allowNext',
        guard: [2, 5] as const,
        action: [6, 6] as const,
      },
      {
        file: 'span.py',
        lines: ['def run():', '    if can_admit():', '        log("1")', '        log("2")', '        log("3")', '        log("4")', '        start()'],
        pred: 'can_admit',
        guard: [2, 2] as const,
        action: [7, 7] as const,
      },
    ];

    for (const tc of validCases) {
      const ed = structuredClone(base);
      (ed.checks as unknown[]).length = 0;
      (ed.scenes[0]!.scenarios as unknown[]).length = 1;
      (ed.scenes[0]!.scenarios![0] as { note: string; predicateTrace?: unknown }).note =
        'Predicate controls start while is_window_paused pauses the timer.';
      (ed.scenes[0]!.scenarios![0] as { predicateTrace?: unknown }).predicateTrace = {
        predicate: tc.pred,
        guardAnchor: { file: tc.file, lines: tc.guard },
        actionAnchor: { file: tc.file, lines: tc.action },
        nonGatingHelper: 'is_window_paused',
      };
      const rep = verifyBranches(ed, {
        [tc.file]: { sha256: 'h', lineCount: tc.lines.length, lines: tc.lines, redactedLines: [] },
      });
      expect(rep.status, `${tc.file}: ${JSON.stringify(rep)}`).toBe('pass');
    }

    // Go raw backtick string and JS regex literal must not suppress comment stripping
    expect(stripLineComments(['p := `C:\\` // isPaused blocks'], 'a.go')).not.toContain('isPaused');
    expect(stripLineComments(["const r = /don't/;", '// isPaused blocks'], 'a.ts')).not.toContain('isPaused');

    // Distinct state on identical anchor passes; permuted activeNodes with identical state fails
    const fixture = buildSyntheticTwoDecisionFixture();
    const stateDiff = structuredClone(fixture.trueEdition);
    const s0 = stateDiff.scenes[0]!.scenarios![0]!;
    (stateDiff.scenes[0] as { scenarios?: readonly unknown[] }).scenarios = [
      s0,
      { ...s0, id: 'alt-state', state: { ...s0.state, outcome: '"other"' } },
    ];
    expect(verifyBranches(stateDiff, fixture.sources).status).toBe('pass');

    const permDup = structuredClone(fixture.trueEdition);
    const p0 = permDup.scenes[0]!.scenarios![0]!;
    (permDup.scenes[0] as { scenarios?: readonly unknown[] }).scenarios = [
      p0,
      { ...p0, id: 'permuted-dup', activeNodes: [...(p0.activeNodes ?? [])].reverse() },
      permDup.scenes[0]!.scenarios![1]!,
    ];
    const permRep = verifyBranches(permDup, fixture.sources);
    expect(permRep.status).toBe('fail');
    expect(permRep.defects.some((d) => d.code === 'indistinguishable-scenarios')).toBe(true);
  });

  it('rejects bare mentions, widened closed-if anchors, early-return polarity inversions, and dedented Python actions (ASR R2)', () => {
    const base = buildSyntheticTwoDecisionFixture().trueEdition;
    const runSingle = (
      file: string,
      lines: readonly string[],
      trace: { predicate: string; guardAnchor: { file: string; lines: [number, number] }; actionAnchor: { file: string; lines: [number, number] }; negated?: boolean },
    ) => {
      const ed = structuredClone(base);
      (ed.checks as unknown[]).length = 0;
      (ed.scenes[0]!.scenarios as unknown[]).length = 1;
      (ed.scenes[0]!.scenarios![0] as { predicateTrace?: unknown }).predicateTrace = trace;
      return verifyBranches(ed, {
        [file]: { sha256: 'r2', lineCount: lines.length, lines, redactedLines: [] },
      });
    };

    // 1. Bare identifier passed to logger (Codex E1) -> MUST return unknown, never pass
    expect(
      runSingle(
        'log.ts',
        ['function ready() { return true; }', 'log(ready);', 'start();'],
        { predicate: 'ready', guardAnchor: { file: 'log.ts', lines: [1, 1] }, actionAnchor: { file: 'log.ts', lines: [2, 3] } },
      ).status,
    ).toBe('unknown');

    // 2. Logging call before the actual gate (Claude E3) -> MUST return unknown
    expect(
      runSingle(
        'logcall.ts',
        ['log(this.isPaused());', 'if (this.canAdmit()) { start(); }'],
        { predicate: 'isPaused', guardAnchor: { file: 'logcall.ts', lines: [1, 1] }, actionAnchor: { file: 'logcall.ts', lines: [1, 2] } },
      ).status,
    ).toBe('unknown');

    // 3. Closed non-exiting if with widened actionAnchor [1,2] (Claude E3) -> MUST return unknown
    expect(
      runSingle(
        'wide-closed.ts',
        ['if (ready) { log(); }', 'start();'],
        { predicate: 'ready', guardAnchor: { file: 'wide-closed.ts', lines: [1, 1] }, actionAnchor: { file: 'wide-closed.ts', lines: [1, 2] } },
      ).status,
    ).toBe('unknown');

    // 4. Early-return fallthrough polarity (Claude E3 & Gemini R2-2): `if (isClosed()) { return; } start();`
    const earlyLines = ['if (isClosed()) {', '  return;', '}', 'start();'];
    expect(
      runSingle('early.ts', earlyLines, {
        predicate: 'isClosed',
        guardAnchor: { file: 'early.ts', lines: [1, 1] },
        actionAnchor: { file: 'early.ts', lines: [4, 4] },
        negated: false,
      }).status,
    ).toBe('unknown');
    expect(
      runSingle('early.ts', earlyLines, {
        predicate: 'isClosed',
        guardAnchor: { file: 'early.ts', lines: [1, 1] },
        actionAnchor: { file: 'early.ts', lines: [4, 4] },
        negated: true,
      }).status,
    ).toBe('pass');

    // 5. Split-anchor negated conditional (Codex E1): `if (!ready()) { start(); }`
    const negLines = ['if (!ready()) {', '  start();', '}'];
    expect(
      runSingle('neg.ts', negLines, {
        predicate: 'ready',
        guardAnchor: { file: 'neg.ts', lines: [1, 1] },
        actionAnchor: { file: 'neg.ts', lines: [2, 2] },
        negated: false,
      }).status,
    ).toBe('unknown');
    expect(
      runSingle('neg.ts', negLines, {
        predicate: 'ready',
        guardAnchor: { file: 'neg.ts', lines: [1, 1] },
        actionAnchor: { file: 'neg.ts', lines: [2, 2] },
        negated: true,
      }).status,
    ).toBe('pass');

    // 6. Python dedented start() on wide guardAnchor [1,3] (Codex E1) -> MUST return unknown
    const pyDedented = ['if can_admit():', '    log()', 'start()'];
    expect(
      runSingle('dedent.py', pyDedented, {
        predicate: 'can_admit',
        guardAnchor: { file: 'dedent.py', lines: [1, 3] },
        actionAnchor: { file: 'dedent.py', lines: [3, 3] },
      }).status,
    ).toBe('unknown');

    // 7. summarizeBranchReport matches verifyBranches counts cleanly
    const fixture = buildSyntheticTwoDecisionFixture();
    const sum = summarizeBranchReport(verifyBranches(fixture.trueEdition, fixture.sources));
    expect(sum).toEqual({
      status: 'pass',
      tracesVerified: 3,
      tracesUnknown: 0,
      scenariosTraced: 2,
      scenariosChecked: 2,
      checksVerified: 1,
      checksTotal: 1,
      defectCount: 0,
    });
  });

  it('handles else polarity, undeclared polarity, single-line trailing calls, nested conditional returns, compound/grouped conditions, and TS ?: (ASR R3)', () => {
    const base = buildSyntheticTwoDecisionFixture().trueEdition;
    const runSingle = (
      file: string,
      lines: readonly string[],
      trace: { predicate: string; guardAnchor: { file: string; lines: [number, number] }; actionAnchor: { file: string; lines: [number, number] }; negated?: boolean },
    ) => {
      const ed = structuredClone(base);
      (ed.checks as unknown[]).length = 0;
      (ed.scenes[0]!.scenarios as unknown[]).length = 1;
      (ed.scenes[0]!.scenarios![0] as { predicateTrace?: unknown }).predicateTrace = trace;
      return verifyBranches(ed, {
        [file]: { sha256: 'r3', lineCount: lines.length, lines, redactedLines: [] },
      });
    };

    // 1. Ordinary `} else {` branch polarity (Codex E1): negated: false / omitted -> unknown; negated: true -> pass
    const elseLines = ['if (ready()) {', '  log();', '} else {', '  start();', '}'];
    expect(
      runSingle('else.ts', elseLines, {
        predicate: 'ready',
        guardAnchor: { file: 'else.ts', lines: [1, 1] },
        actionAnchor: { file: 'else.ts', lines: [4, 4] },
        negated: false,
      }).status,
    ).toBe('unknown');
    expect(
      runSingle('else.ts', elseLines, {
        predicate: 'ready',
        guardAnchor: { file: 'else.ts', lines: [1, 1] },
        actionAnchor: { file: 'else.ts', lines: [4, 4] },
      }).status,
    ).toBe('unknown');
    expect(
      runSingle('else.ts', elseLines, {
        predicate: 'ready',
        guardAnchor: { file: 'else.ts', lines: [1, 1] },
        actionAnchor: { file: 'else.ts', lines: [4, 4] },
        negated: true,
      }).status,
    ).toBe('pass');

    // 2. Single-line trailing statement after closed if block (Codex E1) -> unknown
    expect(
      runSingle('inline-trail.ts', ['if (ready()) { log(); } start();'], {
        predicate: 'ready',
        guardAnchor: { file: 'inline-trail.ts', lines: [1, 1] },
        actionAnchor: { file: 'inline-trail.ts', lines: [1, 1] },
      }).status,
    ).toBe('unknown');

    // 3. Nested conditional return inside if block is NOT a guaranteed early exit (Codex E1 & Claude #1) -> unknown
    const nestedRetTs = ['if (isClosed()) {', '  if (verbose) return;', '}', 'start();'];
    expect(
      runSingle('nested-ret.ts', nestedRetTs, {
        predicate: 'isClosed',
        guardAnchor: { file: 'nested-ret.ts', lines: [1, 1] },
        actionAnchor: { file: 'nested-ret.ts', lines: [4, 4] },
        negated: true,
      }).status,
    ).toBe('unknown');

    const nestedRetPy = ['if is_closed():', '    if verbose:', '        return', 'start()'];
    expect(
      runSingle('nested_ret.py', nestedRetPy, {
        predicate: 'is_closed',
        guardAnchor: { file: 'nested_ret.py', lines: [1, 1] },
        actionAnchor: { file: 'nested_ret.py', lines: [4, 4] },
        negated: true,
      }).status,
    ).toBe('unknown');

    // 4. Undeclared polarity (missing `negated`) is treated as false (Claude #1)
    const earlyRetLines = ['if (isClosed()) {', '  return;', '}', 'start();'];
    expect(
      runSingle('undecl.ts', earlyRetLines, {
        predicate: 'isClosed',
        guardAnchor: { file: 'undecl.ts', lines: [1, 1] },
        actionAnchor: { file: 'undecl.ts', lines: [4, 4] },
      }).status,
    ).toBe('unknown');

    // 5. Compound disjunction `if (ready || force)` cannot prove `ready` in true branch (Claude #1) -> unknown
    expect(
      runSingle('disj.ts', ['if (ready || force) {', '  start();', '}'], {
        predicate: 'ready',
        guardAnchor: { file: 'disj.ts', lines: [1, 1] },
        actionAnchor: { file: 'disj.ts', lines: [2, 2] },
      }).status,
    ).toBe('unknown');

    // 6. Grouped negation `if (!(ready))` must detect negation across parens (Claude #1)
    const groupedNeg = ['if (!(ready)) {', '  start();', '}'];
    expect(
      runSingle('gneg.ts', groupedNeg, {
        predicate: 'ready',
        guardAnchor: { file: 'gneg.ts', lines: [1, 1] },
        actionAnchor: { file: 'gneg.ts', lines: [2, 2] },
        negated: false,
      }).status,
    ).toBe('unknown');
    expect(
      runSingle('gneg.ts', groupedNeg, {
        predicate: 'ready',
        guardAnchor: { file: 'gneg.ts', lines: [1, 1] },
        actionAnchor: { file: 'gneg.ts', lines: [2, 2] },
        negated: true,
      }).status,
    ).toBe('pass');

    // 7. TS optional parameter `?:` must not trigger ternary match (Gemini note 1) -> unknown
    expect(
      runSingle('optparam.ts', ['function foo(ready?: boolean): void { start(); }'], {
        predicate: 'ready',
        guardAnchor: { file: 'optparam.ts', lines: [1, 1] },
        actionAnchor: { file: 'optparam.ts', lines: [1, 1] },
      }).status,
    ).toBe('unknown');

    // 8. Action line starting with `}` closing if-block before trailing statement (ASR R4 Codex E1) -> unknown
    expect(
      runSingle('close-trail.ts', ['if (ready()) {', '  log();', '} start();'], {
        predicate: 'ready',
        guardAnchor: { file: 'close-trail.ts', lines: [1, 1] },
        actionAnchor: { file: 'close-trail.ts', lines: [3, 3] },
      }).status,
    ).toBe('unknown');

    // 9. Nested braceless `if (other())\n  return;` inside if-body is NOT guaranteed exit (ASR R4 Codex E1) -> unknown
    expect(
      runSingle('braceless-nested.ts', ['if (isClosed()) {', '  if (other())', '    return;', '}', 'start();'], {
        predicate: 'isClosed',
        guardAnchor: { file: 'braceless-nested.ts', lines: [1, 1] },
        actionAnchor: { file: 'braceless-nested.ts', lines: [5, 5] },
        negated: true,
      }).status,
    ).toBe('unknown');

    // 10. Parenthesized Python conditions with trailing `or force:` (ASR R4 Codex E1 & Claude #1) -> unknown
    expect(
      runSingle('paren_or.py', ['if (ready) or force:', '    start()'], {
        predicate: 'ready',
        guardAnchor: { file: 'paren_or.py', lines: [1, 1] },
        actionAnchor: { file: 'paren_or.py', lines: [2, 2] },
      }).status,
    ).toBe('unknown');
    expect(
      runSingle('paren_and_or.py', ['if (ready and quota) or force:', '    start()'], {
        predicate: 'ready',
        guardAnchor: { file: 'paren_and_or.py', lines: [1, 1] },
        actionAnchor: { file: 'paren_and_or.py', lines: [2, 2] },
      }).status,
    ).toBe('unknown');

    // 11. Ternary expressions return unknown for both polarities (ASR R4 Codex E1 & Claude #1)
    for (const neg of [false, true] as const) {
      expect(
        runSingle('tern.ts', ['isClosed() ? skip() : start();'], {
          predicate: 'isClosed',
          guardAnchor: { file: 'tern.ts', lines: [1, 1] },
          actionAnchor: { file: 'tern.ts', lines: [1, 1] },
          negated: neg,
        }).status,
      ).toBe('unknown');
    }

    // 12. Cross-function early return MUST NOT gate a different function in Python or TS (ASR R4 Claude #1)
    expect(
      runSingle('cross_fn.py', ['def a():', '    if closed():', '        return', 'def b():', '    start()'], {
        predicate: 'closed',
        guardAnchor: { file: 'cross_fn.py', lines: [2, 2] },
        actionAnchor: { file: 'cross_fn.py', lines: [5, 5] },
        negated: true,
      }).status,
    ).toBe('unknown');
    expect(
      runSingle('cross-fn.ts', ['function a() {', '  if (closed()) {', '    return;', '  }', '}', 'function b() {', '  start();', '}'], {
        predicate: 'closed',
        guardAnchor: { file: 'cross-fn.ts', lines: [2, 2] },
        actionAnchor: { file: 'cross-fn.ts', lines: [7, 7] },
        negated: true,
      }).status,
    ).toBe('unknown');

    // 13. `elif` / `else if` early return MUST NOT prove fallthrough because earlier `if` bypasses it (ASR R4 Claude #1)
    expect(
      runSingle('elif_ret.py', ['if force:', '    log()', 'elif is_closed():', '    return', 'start()'], {
        predicate: 'is_closed',
        guardAnchor: { file: 'elif_ret.py', lines: [3, 3] },
        actionAnchor: { file: 'elif_ret.py', lines: [5, 5] },
        negated: true,
      }).status,
    ).toBe('unknown');

    // 14. ASR R5 Claude & Codex E1 counterexamples (both polarities where applicable):
    // 14a. Multiline Go condition continuing with `|| force`
    expect(
      runSingle('multi.go', ['if ready && quota ||', '\tforce {', '\tstart()', '}'], {
        predicate: 'ready',
        guardAnchor: { file: 'multi.go', lines: [1, 3] },
        actionAnchor: { file: 'multi.go', lines: [3, 3] },
      }).status,
    ).toBe('unknown');
    // 14b. Python slice colon inside `[...]` followed by `or force:`
    expect(
      runSingle('slice_or.py', ['if ready and argv[1:] or force:', '    start()'], {
        predicate: 'ready',
        guardAnchor: { file: 'slice_or.py', lines: [1, 1] },
        actionAnchor: { file: 'slice_or.py', lines: [2, 2] },
      }).status,
    ).toBe('unknown');
    // 14c. Python `is False:` after closing `)`
    for (const neg of [false, true] as const) {
      expect(
        runSingle('is_false.py', ['if (ready) is False:', '    start()'], {
          predicate: 'ready',
          guardAnchor: { file: 'is_false.py', lines: [1, 1] },
          actionAnchor: { file: 'is_false.py', lines: [2, 2] },
          negated: neg,
        }).status,
      ).toBe('unknown');
    }
    // 14d. Sibling `case` label in `switch` MUST NOT inherit guard from prior `case`
    expect(
      runSingle(
        'switch.go',
        ['switch kind {', 'case A:', '\tif closed() {', '\t\treturn', '\t}', 'case B:', '\tstart()', '}'],
        {
          predicate: 'closed',
          guardAnchor: { file: 'switch.go', lines: [3, 3] },
          actionAnchor: { file: 'switch.go', lines: [7, 7] },
          negated: true,
        },
      ).status,
    ).toBe('unknown');
    // 14e. Ruby postfix `return if verbose` is NOT an unconditional exit
    expect(
      runSingle('postfix.rb', ['if closed', '  return if verbose', 'end', 'start'], {
        predicate: 'closed',
        guardAnchor: { file: 'postfix.rb', lines: [1, 1] },
        actionAnchor: { file: 'postfix.rb', lines: [4, 4] },
        negated: true,
      }).status,
    ).toBe('unknown');
    // 14f. `while (closed()) { break; }` exits loop while `closed()` is still true
    expect(
      runSingle('while_break.ts', ['while (closed()) {', '  break;', '}', 'start();'], {
        predicate: 'closed',
        guardAnchor: { file: 'while_break.ts', lines: [1, 1] },
        actionAnchor: { file: 'while_break.ts', lines: [4, 4] },
        negated: true,
      }).status,
    ).toBe('unknown');
    // 14g. Single-line braceless multi-statement & ternary `:` on same line
    for (const neg of [false, true] as const) {
      expect(
        runSingle('braceless-multi.ts', ['if (ready()) log(); count++;'], {
          predicate: 'ready',
          guardAnchor: { file: 'braceless-multi.ts', lines: [1, 1] },
          actionAnchor: { file: 'braceless-multi.ts', lines: [1, 1] },
          negated: neg,
        }).status,
      ).toBe('unknown');
      expect(
        runSingle('braceless-tern.ts', ['if (ready()) log(); start(x ? 1 : 2);'], {
          predicate: 'ready',
          guardAnchor: { file: 'braceless-tern.ts', lines: [1, 1] },
          actionAnchor: { file: 'braceless-tern.ts', lines: [1, 1] },
          negated: neg,
        }).status,
      ).toBe('unknown');
    }
    // 14h. Mid-line `}` closing `if` before trailing `start();` AND `if ... else ... start();`
    for (const neg of [false, true] as const) {
      expect(
        runSingle('midclose.ts', ['if (ready()) {', '  log(); } start();'], {
          predicate: 'ready',
          guardAnchor: { file: 'midclose.ts', lines: [1, 1] },
          actionAnchor: { file: 'midclose.ts', lines: [2, 2] },
          negated: neg,
        }).status,
      ).toBe('unknown');
      expect(
        runSingle('ifelse-trail.ts', ['if (ready) { log(); } else { stop(); } start();'], {
          predicate: 'ready',
          guardAnchor: { file: 'ifelse-trail.ts', lines: [1, 1] },
          actionAnchor: { file: 'ifelse-trail.ts', lines: [1, 1] },
          negated: neg,
        }).status,
      ).toBe('unknown');
    }
    // 14i. Python unrelated `else:` after a second `if` MUST NOT reopen the first `if`
    expect(
      runSingle('unrelated_else.py', ['if ready:', '    log()', 'if other:', '    stop()', 'else:', '    start()'], {
        predicate: 'ready',
        guardAnchor: { file: 'unrelated_else.py', lines: [1, 1] },
        actionAnchor: { file: 'unrelated_else.py', lines: [6, 6] },
        negated: true,
      }).status,
    ).toBe('unknown');
  });
});
