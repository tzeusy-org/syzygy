// Two-decision branch verification engine (PFOL-REQ-009, syzygy-3c97).
// Strips single-line and multi-line comments from line 1 of each file using language-aware syntax
// (so indented TS/JS #private fields are preserved and mid-block-comment slices cannot bypass stripping),
// catches uncalled helper-definition guardAnchors across languages, checks scenario distinctiveness,
// and enforces VIS-2 (0 traces -> unknown, never pass).
import { sha256 } from '@syzygy/support';
import {
  FOLIO_EDITION_VERSION,
  type PinnedSourceFile,
  type PolarisFolioEditionInput,
  type PredicateTrace,
  type SourceAnchor,
} from '../core/edition.js';
import { detectLanguage, LANGUAGE_GRAMMARS } from '../core/highlight.js';

export type BranchDefectCode =
  | 'predicate-missing-at-guard'
  | 'comment-gate-conflation'
  | 'indistinguishable-scenarios';

export interface BranchDefect {
  readonly code: BranchDefectCode;
  readonly path: string;
  readonly message: string;
}

export interface BranchVerificationReport {
  readonly status: 'pass' | 'fail' | 'unknown';
  readonly tracesChecked: number;
  readonly scenariosChecked: number;
  readonly checksVerified: number;
  readonly unknownCount: number;
  readonly defects: readonly BranchDefect[];
}

/**
 * Strips single-line and multi-line comments while preserving exact 1-to-1 line count, string literals,
 * and JS/TS `#privateFields`. When `filePath` is supplied, uses language-specific comment syntax so
 * `#` only opens a comment in `#`-comment languages (py, rb, sh, yaml), never in TS/JS/Go/Rust/C/Java.
 */
export function stripLineComments(lines: readonly string[], filePath?: string): string {
  const lang = filePath !== undefined ? detectLanguage(filePath) : 'plain';
  const grammar = lang !== 'plain' ? LANGUAGE_GRAMMARS[lang] : undefined;
  const lineComment = grammar !== undefined ? grammar.lineComment : null;
  const blockComment = grammar !== undefined ? grammar.blockComment : true;
  // When filePath is unknown ('plain', e.g. .kt/.swift/.cs) or omitted, support //, /* */, and whitespace-prefixed #.
  const unknownOrOmitted = filePath === undefined || lang === 'plain';
  const allowSlashSlash = unknownOrOmitted ? true : lineComment === '//';
  const allowHash = unknownOrOmitted ? true : lineComment === '#';
  const allowDashDash = filePath !== undefined && lineComment === '--';

  const src = lines.join('\n');
  let out = '';
  let i = 0;
  const n = src.length;
  let inQuote: string | null = null;
  let inBlockComment = false;
  let inLineComment = false;

  while (i < n) {
    const ch = src[i]!;
    const next = src[i + 1];

    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        out += '  ';
        i += 2;
      } else {
        if (ch === '\n') out += '\n';
        i += 1;
      }
      continue;
    }

    if (inLineComment) {
      if (ch === '\n') {
        inLineComment = false;
        out += '\n';
      }
      i += 1;
      continue;
    }

    if (inQuote !== null) {
      out += ch;
      if (ch === '\\' && next !== undefined) {
        out += next;
        i += 2;
        continue;
      }
      if (ch === inQuote) inQuote = null;
      i += 1;
      continue;
    }

    if (ch === '"' || ch === "'" || ch === '`') {
      // In Rust, skip lifetime tokens like `'a` or `'static` so they don't open an unclosed char literal.
      if (lang === 'rs' && ch === "'" && next !== '\\' && src[i + 2] !== "'") {
        out += ch;
        i += 1;
        continue;
      }
      inQuote = ch;
      out += ch;
      i += 1;
      continue;
    }

    if (blockComment && ch === '/' && next === '*') {
      inBlockComment = true;
      i += 2;
      continue;
    }

    if (allowSlashSlash && ch === '/' && next === '/') {
      inLineComment = true;
      i += 2;
      continue;
    }

    if (allowDashDash && ch === '-' && next === '-') {
      inLineComment = true;
      i += 2;
      continue;
    }

    if (allowHash && ch === '#' && (!unknownOrOmitted || i === 0 || src[i - 1] === '\n' || /[\t ]/u.test(src[i - 1]!))) {
      inLineComment = true;
      i += 1;
      continue;
    }

    out += ch;
    i += 1;
  }
  return out;
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

function identifierInText(text: string, ident: string): boolean {
  const escaped = escapeRegExp(ident);
  const re = new RegExp(`(?<![A-Za-z0-9_#])${escaped}(?![A-Za-z0-9_])`, 'u');
  return re.test(text);
}

/** Strips comments across the ENTIRE file from line 1 first, then slices 1-based inclusive `[start, end]`. */
function sliceStrippedAndRaw(
  sources: Readonly<Record<string, PinnedSourceFile>>,
  anchor: SourceAnchor,
  strippedCache: Map<string, readonly string[]>,
): { readonly code: string; readonly raw: string } {
  const src = Object.hasOwn(sources, anchor.file) ? sources[anchor.file] : undefined;
  if (src === undefined) return { code: '', raw: '' };
  let strippedLines = strippedCache.get(anchor.file);
  if (strippedLines === undefined) {
    strippedLines = stripLineComments(src.lines, anchor.file).split('\n');
    strippedCache.set(anchor.file, strippedLines);
  }
  const code = strippedLines.slice(anchor.lines[0] - 1, anchor.lines[1]).join('\n');
  const raw = src.lines.slice(anchor.lines[0] - 1, anchor.lines[1]).join('\n');
  return { code, raw };
}

/**
 * True ONLY when `guardAnchor` is a conditional/exception-dispatch branch directly guarding `actionAnchor`
 * in the same function (e.g., `if (pred) {` or `except SignatureExpired:` directly above `actionAnchor`),
 * where a conditional line itself references `predicate` and `guardCode` does not declare a separate helper
 * named `predicate`.
 */
function isDirectlyEnclosingConditionalGuard(
  guardCode: string,
  predicate: string,
  guardAnchor: SourceAnchor,
  actionAnchor: SourceAnchor,
): boolean {
  if (guardAnchor.file !== actionAnchor.file) return false;
  if (actionAnchor.lines[0] < guardAnchor.lines[0]) return false;
  if (actionAnchor.lines[0] - guardAnchor.lines[1] > 3) return false;

  const escaped = escapeRegExp(predicate);
  // Reject if guardCode declares a helper/method/arrow function signature naming `predicate`.
  const helperHeaderRe = new RegExp(
    `(?:^|[\\n\\r])[ \\t]*(?:(?:pub(?:\\([^)]*\\))?|export|default|async|static|private|public|protected|override|final|synchronized|virtual)\\s+)*(?:(?:def|func(?:\\s*\\([^)]*\\))?|function|fn|get|const|let|var)\\s+${escaped}(?![A-Za-z0-9_])|(?:[A-Za-z0-9_<>\\[\\]?,\\s]+\\s+)?${escaped}\\s*\\([^)]*\\)\\s*(?::[^{;]+)?\\{)`,
    'u',
  );
  if (helperHeaderRe.test(guardCode)) return false;

  const condRe = /^[ \t]*(?:\}[ \t]*)?(?:if|elif|else[ \t]+if|while|switch|case|match|when|unless|except|catch|rescue)\b/u;
  return guardCode.split('\n').some((line) => condRe.test(line) && identifierInText(line, predicate));
}

/** Checks whether claimText specifically attributes gating/blocking to `helper` (never matching unrelated earlier clauses). */
function textClaimsHelperGates(text: string, helper: string): boolean {
  if (!identifierInText(text, helper)) return false;
  const escaped = escapeRegExp(helper);
  const disclaimerRe = new RegExp(
    `(?:not|never|rather than|instead of|ignores?|does not (?:call|check|consult|inspect|use)|doesn't (?:call|check|consult|inspect|use)|separate from|distinct from)[^.;]{0,48}${escaped}|${escaped}[^.;]{0,48}(?:does not|doesn't|never|is not|isn't)[^.;]{0,36}(?:gate|block|prevent|control|decide|called)`,
    'iu',
  );
  if (disclaimerRe.test(text)) return false;

  const activeVerb = '(?:blocks?|gates?|prevents?|stops?|refuses?|decides?|controls?|pauses?|halts?)';
  const passiveVerb = '(?:blocks?|blocked|gates?|gated|prevents?|prevented|stops?|stopped|refuses?|refused|decides?|decided|controls?|controlled|pauses?|paused|halts?|halted)';
  const subjectClaims = new RegExp(
    `(?<![A-Za-z0-9_#])${escaped}(?![A-Za-z0-9_])(?:\\s*\\(\\s*\\))?\\s+(?:is\\s+what\\s+)?${activeVerb}`,
    'iu',
  );
  const passiveClaims = new RegExp(
    `${passiveVerb}\\s+(?:new\\s+|starting\\s+|execution|dispatch|work|items?|tasks?|admission)?[^.;,]{0,24}(?:by|via|on|when)\\s+[^.;,]{0,16}(?<![A-Za-z0-9_#])${escaped}(?![A-Za-z0-9_])`,
    'iu',
  );
  return subjectClaims.test(text) || passiveClaims.test(text);
}

function checkPredicateTrace(
  path: string,
  trace: PredicateTrace,
  claimText: string,
  sources: Readonly<Record<string, PinnedSourceFile>>,
  strippedCache: Map<string, readonly string[]>,
  defects: BranchDefect[],
): void {
  const { code: guardCode, raw: guardRaw } = sliceStrippedAndRaw(sources, trace.guardAnchor, strippedCache);
  const { code: actionCode, raw: actionRaw } = sliceStrippedAndRaw(sources, trace.actionAnchor, strippedCache);

  if (!identifierInText(guardCode, trace.predicate)) {
    if (identifierInText(guardRaw, trace.predicate) || identifierInText(actionRaw, trace.predicate)) {
      defects.push({
        code: 'comment-gate-conflation',
        path: `${path}.predicate`,
        message: `Predicate ${JSON.stringify(trace.predicate)} appears only in comments at ${trace.guardAnchor.file}:${trace.guardAnchor.lines[0]}-${trace.guardAnchor.lines[1]}, not in executable guard code`,
      });
    } else {
      defects.push({
        code: 'predicate-missing-at-guard',
        path: `${path}.guardAnchor`,
        message: `Predicate ${JSON.stringify(trace.predicate)} not found in executable code at ${trace.guardAnchor.file}:${trace.guardAnchor.lines[0]}-${trace.guardAnchor.lines[1]}`,
      });
    }
    return;
  }

  const anchorsDiffer =
    trace.guardAnchor.file !== trace.actionAnchor.file
    || trace.guardAnchor.lines[0] !== trace.actionAnchor.lines[0]
    || trace.guardAnchor.lines[1] !== trace.actionAnchor.lines[1];

  // When guardAnchor and actionAnchor differ, either actionCode must invoke/reference the predicate
  // OR guardAnchor must be the directly enclosing conditional branch right above actionAnchor.
  if (
    anchorsDiffer
    && !identifierInText(actionCode, trace.predicate)
    && !isDirectlyEnclosingConditionalGuard(guardCode, trace.predicate, trace.guardAnchor, trace.actionAnchor)
  ) {
    defects.push({
      code: 'comment-gate-conflation',
      path: `${path}.actionAnchor`,
      message: `Predicate ${JSON.stringify(trace.predicate)} from ${trace.guardAnchor.file}:${trace.guardAnchor.lines[0]}-${trace.guardAnchor.lines[1]} is not invoked in executable code at actionAnchor ${trace.actionAnchor.file}:${trace.actionAnchor.lines[0]}-${trace.actionAnchor.lines[1]}`,
    });
    return;
  }

  if (trace.nonGatingHelper !== undefined && trace.nonGatingHelper.length > 0) {
    const helperInActionCode = identifierInText(actionCode, trace.nonGatingHelper);
    if (!helperInActionCode && textClaimsHelperGates(claimText, trace.nonGatingHelper)) {
      defects.push({
        code: 'comment-gate-conflation',
        path,
        message: `Claim attributes gating to non-gating helper ${JSON.stringify(trace.nonGatingHelper)}, which is not invoked in executable code at ${trace.actionAnchor.file}:${trace.actionAnchor.lines[0]}-${trace.actionAnchor.lines[1]}`,
      });
    }
  }
}

/** Verifies branch claims, predicate traces, comment-vs-gate integrity, and VIS-2 unknown preservation. */
export function verifyBranches(
  edition: PolarisFolioEditionInput,
  sources: Readonly<Record<string, PinnedSourceFile>>,
): BranchVerificationReport {
  const defects: BranchDefect[] = [];
  const strippedCache = new Map<string, readonly string[]>();
  let tracesChecked = 0;
  let scenariosChecked = 0;
  let checksVerified = 0;
  let unknownCount = (edition.unknowns ?? []).length;

  edition.scenes.forEach((scene, si) => {
    if (typeof scene.unknown === 'string' && scene.unknown.trim().length > 0) {
      unknownCount += 1;
    }

    const scenarios = scene.scenarios ?? [];
    scenariosChecked += scenarios.length;

    if (scenarios.length >= 2) {
      const fingerprints = new Set(
        scenarios.map((s) =>
          JSON.stringify({
            file: s.anchor.file,
            lines: s.anchor.lines,
            nodes: s.activeNodes ?? [],
            edges: s.activeEdges ?? [],
          }),
        ),
      );
      if (fingerprints.size === 1) {
        defects.push({
          code: 'indistinguishable-scenarios',
          path: `$.scenes[${si}].scenarios`,
          message: `All ${scenarios.length} scenarios in scene ${JSON.stringify(scene.key)} share identical anchor lines and diagram highlights`,
        });
      }
    }

    scenarios.forEach((sc, k) => {
      if (sc.predicateTrace !== undefined) {
        tracesChecked += 1;
        checkPredicateTrace(
          `$.scenes[${si}].scenarios[${k}].predicateTrace`,
          sc.predicateTrace,
          `${sc.label} ${sc.note}`,
          sources,
          strippedCache,
          defects,
        );
      }
    });
  });

  (edition.checks ?? []).forEach((chk, ci) => {
    checksVerified += 1;
    if (chk.predicateTrace !== undefined) {
      tracesChecked += 1;
      const winning = chk.choices.find((c) => c.correct === true)?.label ?? '';
      checkPredicateTrace(
        `$.checks[${ci}].predicateTrace`,
        chk.predicateTrace,
        `${winning} ${chk.explanation}`,
        sources,
        strippedCache,
        defects,
      );
    }
  });

  if (defects.length > 0) {
    return {
      status: 'fail',
      tracesChecked,
      scenariosChecked,
      checksVerified,
      unknownCount,
      defects,
    };
  }

  const status: 'pass' | 'unknown' = tracesChecked === 0 ? 'unknown' : 'pass';
  return {
    status,
    tracesChecked,
    scenariosChecked,
    checksVerified,
    unknownCount,
    defects,
  };
}

// ── Built-in Synthetic Two-Decision Fixture (syzygy-3c97) ────────────────

export interface SyntheticTwoDecisionFixture {
  readonly sources: Readonly<Record<string, PinnedSourceFile>>;
  readonly trueEdition: PolarisFolioEditionInput;
  readonly falseCommentTrapEdition: PolarisFolioEditionInput;
  readonly unknownEdition: PolarisFolioEditionInput;
}

export function buildSyntheticTwoDecisionFixture(): SyntheticTwoDecisionFixture {
  const sourceText = [
    'class WindowedDispatcher:',
    '    def __init__(self, cap: int, concurrency: int):',
    '        self.cap = cap',
    '        self.concurrency = concurrency',
    '        self.running = 0',
    '        self.started_in_window = 0',
    '        self.window_timer_paused = False',
    '',
    '    def is_window_paused(self) -> bool:',
    '        # Helper for the background timer loop only.',
    '        return self.window_timer_paused',
    '',
    '    def can_admit_slot(self) -> bool:',
    '        return self.running < self.concurrency and self.started_in_window < self.cap',
    '',
    '    def try_start(self, job_id: str) -> str:',
    '        # NOTE: pauses new starts when is_window_paused() is set (stale comment!)',
    '        if not self.can_admit_slot():',
    '            return "deferred"',
    '        self.running += 1',
    '        self.started_in_window += 1',
    '        return f"running:{job_id}"',
  ].join('\n');

  const lines = sourceText.split('\n');
  const sources: Record<string, PinnedSourceFile> = {
    'dispatch_gate.py': {
      sha256: sha256(sourceText),
      lineCount: lines.length,
      lines,
      redactedLines: [],
    },
  };

  const baseSubject = {
    name: 'synthetic/dispatch-gate',
    shortName: 'dispatch-gate',
    tagline: 'Two-decision synthetic fixture separating a stale comment from the real admission gate.',
    commit: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    tag: 'fixture-v1',
    language: 'py',
    scope: 'dispatch_gate.py (22 lines)',
    facts: [
      { label: 'Timer helper', value: 'is_window_paused()', ref: 'dispatch_gate.py:9-11' },
      { label: 'Actual gate', value: 'can_admit_slot()', ref: 'dispatch_gate.py:13-14' },
    ],
  } as const;

  const basePrelude = {
    example: {
      caption: 'Starting a job through WindowedDispatcher',
      code: 'd = WindowedDispatcher(cap=2, concurrency=2)\nd.window_timer_paused = True\nresult = d.try_start("job-1")',
      ref: 'dispatch_gate.py:16-22',
    },
    beats: [
      {
        tab: 'Two checks',
        title: 'Comment mentions one helper; code calls another',
        text: 'Line 17 claims is_window_paused() pauses starts, while line 18 actually gates on can_admit_slot().',
        diagram: {
          kind: 'flow' as const,
          caption: 'Admission path in try_start()',
          nodes: [
            { id: 'entry', label: 'try_start()', sub: 'L16' },
            { id: 'gate', label: 'can_admit_slot()', sub: 'L13-14 & L18' },
            { id: 'run', label: 'running:job', sub: 'L20-22', tone: 'ok' as const },
            { id: 'def', label: 'deferred', sub: 'L19', tone: 'warn' as const },
          ],
          edges: [
            { id: 'e1', from: 'entry', to: 'gate', label: 'check' },
            { id: 'e2', from: 'gate', to: 'run', label: 'True' },
            { id: 'e3', from: 'gate', to: 'def', label: 'False', dashed: true },
          ],
        },
        activeNodes: ['entry', 'gate'],
        activeEdges: ['e1'],
      },
    ],
  };

  const trueEdition: PolarisFolioEditionInput = {
    version: FOLIO_EDITION_VERSION,
    subject: baseSubject,
    prelude: basePrelude,
    groups: [
      { id: 'intro', label: 'Intro', start: 0 },
      { id: 'gate', label: 'Gate', start: 1 },
    ],
    scenes: [
      {
        key: 'admission',
        group: 'gate',
        label: 'Admission gate',
        takeaway: 'can_admit_slot() controls try_start(); is_window_paused() is never called.',
        location: 'Gate · 1 of 1',
        title: 'Only can_admit_slot() gates try_start()',
        anchor: { file: 'dispatch_gate.py', lines: [16, 22], quote: 'if not self.can_admit_slot():' },
        prose: [
          'Despite the stale comment on line 17, `try_start` checks only `can_admit_slot` on line 18.',
          'Setting `window_timer_paused = True` does not block dispatch while capacity and window quota remain.',
        ],
        diagram: basePrelude.beats[0]!.diagram,
        scenarios: [
          {
            id: 'admit-even-when-timer-paused',
            label: 'Timer paused, slot open',
            anchor: { file: 'dispatch_gate.py', lines: [20, 22] },
            activeNodes: ['entry', 'gate', 'run'],
            activeEdges: ['e1', 'e2'],
            state: { window_timer_paused: 'True', can_admit_slot: 'True', outcome: '"running:job-1"' },
            note: 'can_admit_slot() checks capacity and returns True; is_window_paused is for the timer only.',
            predicateTrace: {
              predicate: 'can_admit_slot',
              guardAnchor: { file: 'dispatch_gate.py', lines: [13, 14] },
              actionAnchor: { file: 'dispatch_gate.py', lines: [18, 22] },
              nonGatingHelper: 'is_window_paused',
            },
          },
          {
            id: 'deferred-at-cap',
            label: 'Window cap exhausted',
            anchor: { file: 'dispatch_gate.py', lines: [18, 19] },
            activeNodes: ['entry', 'gate', 'def'],
            activeEdges: ['e1', 'e3'],
            state: { started_in_window: '2 == cap', can_admit_slot: 'False', outcome: '"deferred"' },
            note: 'can_admit_slot() returns False so line 19 returns deferred.',
            predicateTrace: {
              predicate: 'can_admit_slot',
              negated: true,
              guardAnchor: { file: 'dispatch_gate.py', lines: [13, 14] },
              actionAnchor: { file: 'dispatch_gate.py', lines: [18, 19] },
              nonGatingHelper: 'is_window_paused',
            },
          },
        ],
      },
    ],
    checks: [
      {
        id: 'chk-gate',
        prompt: 'window_timer_paused is True, running is 0, started_in_window is 0, cap is 2. What returns?',
        choices: [
          { id: 'a', label: '"deferred" because is_window_paused() is True' },
          { id: 'b', label: '"running:job-1" because try_start() checks can_admit_slot() only', correct: true },
        ],
        explanation: 'Line 18 checks can_admit_slot(); is_window_paused is never called by try_start().',
        anchor: { file: 'dispatch_gate.py', lines: [18, 22] },
        scene: 'admission',
        predicateTrace: {
          predicate: 'can_admit_slot',
          guardAnchor: { file: 'dispatch_gate.py', lines: [13, 14] },
          actionAnchor: { file: 'dispatch_gate.py', lines: [18, 22] },
          nonGatingHelper: 'is_window_paused',
        },
      },
    ],
  };

  const falseCommentTrapEdition: PolarisFolioEditionInput = {
    ...trueEdition,
    scenes: [
      {
        ...trueEdition.scenes[0]!,
        scenarios: [
          {
            id: 'wrong-paused-blocks',
            label: 'Timer paused blocks start',
            anchor: { file: 'dispatch_gate.py', lines: [17, 19] },
            activeNodes: ['entry', 'gate', 'def'],
            activeEdges: ['e1', 'e3'],
            state: { window_timer_paused: 'True', outcome: '"deferred"' },
            note: 'is_window_paused blocks starting new jobs when window_timer_paused is True.',
            predicateTrace: {
              predicate: 'is_window_paused',
              guardAnchor: { file: 'dispatch_gate.py', lines: [17, 19] },
              actionAnchor: { file: 'dispatch_gate.py', lines: [18, 19] },
              nonGatingHelper: 'is_window_paused',
            },
          },
        ],
      },
    ],
    checks: [
      {
        id: 'chk-gate-wrong',
        prompt: 'window_timer_paused is True and cap is open. What returns?',
        choices: [
          { id: 'a', label: '"deferred" because is_window_paused blocks starting new work', correct: true },
          { id: 'b', label: '"running:job-1"' },
        ],
        explanation: 'is_window_paused blocks dispatch whenever the timer is paused.',
        anchor: { file: 'dispatch_gate.py', lines: [17, 19] },
        scene: 'admission',
        predicateTrace: {
          predicate: 'is_window_paused',
          guardAnchor: { file: 'dispatch_gate.py', lines: [17, 19] },
          actionAnchor: { file: 'dispatch_gate.py', lines: [18, 19] },
        },
      },
    ],
  };

  const unknownEdition: PolarisFolioEditionInput = {
    version: FOLIO_EDITION_VERSION,
    subject: baseSubject,
    prelude: basePrelude,
    groups: [
      { id: 'intro', label: 'Intro', start: 0 },
      { id: 'gate', label: 'Gate', start: 1 },
    ],
    scenes: [
      {
        key: 'admission',
        group: 'gate',
        label: 'Admission gate',
        takeaway: 'External timer caller behavior is unknown in this single-file snapshot.',
        location: 'Gate · 1 of 1',
        title: 'External timer integration is unverified',
        anchor: { file: 'dispatch_gate.py', lines: [16, 22] },
        prose: [
          'Whether an external scheduler mutates `window_timer_paused` concurrently is not present in this snapshot.',
        ],
        unknown: 'External callers of is_window_paused() are outside this snapshot and remain Unknown.',
      },
    ],
    unknowns: [
      {
        text: 'External scheduler loop calling is_window_paused()',
        reason: 'No caller module exists in the pinned snapshot.',
      },
    ],
  };

  return { sources, trueEdition, falseCommentTrapEdition, unknownEdition };
}
