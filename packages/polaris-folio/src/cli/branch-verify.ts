// Two-decision branch verification engine (PFOL-REQ-009, syzygy-3c97).
// Catches comment-vs-gate conflations (single-line //, #, and multi-line /* ... */ comments,
// as well as helper-definition anchors not actually called at actionAnchor), verifies predicateTrace
// anchors, checks scenario branch distinctiveness, and enforces VIS-2 (0 traces -> unknown, never pass).
import { sha256 } from '@syzygy/support';
import {
  FOLIO_EDITION_VERSION,
  type PinnedSourceFile,
  type PolarisFolioEditionInput,
  type PredicateTrace,
  type SourceAnchor,
} from '../core/edition.js';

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

/** Strips single-line (// and #) and multi-line (/* ... *\/) comments while preserving string literals and JS #privateFields. */
export function stripLineComments(lines: readonly string[]): string {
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
      inQuote = ch;
      out += ch;
      i += 1;
      continue;
    }

    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i += 2;
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      i += 2;
      continue;
    }

    if (ch === '#' && (i === 0 || src[i - 1] === '\n' || /[\t ]/u.test(src[i - 1]!))) {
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

function sliceLines(sources: Readonly<Record<string, PinnedSourceFile>>, anchor: SourceAnchor): readonly string[] {
  const src = Object.hasOwn(sources, anchor.file) ? sources[anchor.file] : undefined;
  if (src === undefined) return [];
  return src.lines.slice(anchor.lines[0] - 1, anchor.lines[1]);
}

function isDefinitionOnlySnippet(code: string, pred: string): boolean {
  const escaped = escapeRegExp(pred);
  const defRe = new RegExp(`(?:^|[\\n\\r])[ \\t]*(?:async\\s+)?(?:def|func|function|fn|get|private|public|protected)\\s+${escaped}\\b`, 'u');
  return defRe.test(code);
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

  const verbGroup = '(?:blocks?|gates?|prevents?|stops?|refuses?|decides?|controls?|pauses?|halts?)';
  const subjectClaims = new RegExp(
    `(?<![A-Za-z0-9_#])${escaped}(?![A-Za-z0-9_])(?:\\s*\\(\\s*\\))?\\s+(?:is\\s+what\\s+)?${verbGroup}`,
    'iu',
  );
  const passiveClaims = new RegExp(
    `${verbGroup}\\s+(?:new\\s+|starting\\s+|execution|dispatch|work|items?|tasks?|admission)?[^.;,]{0,24}(?:by|via|on|when)\\s+[^.;,]{0,16}(?<![A-Za-z0-9_#])${escaped}(?![A-Za-z0-9_])`,
    'iu',
  );
  return subjectClaims.test(text) || passiveClaims.test(text);
}

function checkPredicateTrace(
  path: string,
  trace: PredicateTrace,
  claimText: string,
  sources: Readonly<Record<string, PinnedSourceFile>>,
  defects: BranchDefect[],
): void {
  const guardLines = sliceLines(sources, trace.guardAnchor);
  const guardCode = stripLineComments(guardLines);
  const guardRaw = guardLines.join('\n');
  const actionLines = sliceLines(sources, trace.actionAnchor);
  const actionCode = stripLineComments(actionLines);
  const actionRaw = actionLines.join('\n');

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

  if (anchorsDiffer && !identifierInText(actionCode, trace.predicate)) {
    // Check if the predicate appears in comments in actionAnchor OR in adjacent lines around actionAnchor,
    // or if guardAnchor is merely a helper definition that actionAnchor never invokes!
    const src = Object.hasOwn(sources, trace.actionAnchor.file) ? sources[trace.actionAnchor.file] : undefined;
    const nearbyRaw = src
      ? src.lines
          .slice(Math.max(0, trace.actionAnchor.lines[0] - 4), Math.min(src.lineCount, trace.actionAnchor.lines[1] + 2))
          .join('\n')
      : actionRaw;

    if (identifierInText(actionRaw, trace.predicate) || (isDefinitionOnlySnippet(guardCode, trace.predicate) && identifierInText(nearbyRaw, trace.predicate))) {
      defects.push({
        code: 'comment-gate-conflation',
        path: `${path}.actionAnchor`,
        message: `Predicate ${JSON.stringify(trace.predicate)} is not invoked in executable code at actionAnchor ${trace.actionAnchor.file}:${trace.actionAnchor.lines[0]}-${trace.actionAnchor.lines[1]} (only present in nearby comments or separate helper definition)`,
      });
      return;
    }
    if (isDefinitionOnlySnippet(guardCode, trace.predicate)) {
      defects.push({
        code: 'comment-gate-conflation',
        path: `${path}.actionAnchor`,
        message: `guardAnchor defines helper ${JSON.stringify(trace.predicate)}, which is never invoked in executable code at actionAnchor ${trace.actionAnchor.file}:${trace.actionAnchor.lines[0]}-${trace.actionAnchor.lines[1]}`,
      });
      return;
    }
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

  // VIS-2: zero checked predicate traces yields 'unknown', never green 'pass'.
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
