// Reusable hermetic fixtures for @syzygy/polaris-folio unit tests.
import { sha256 } from '@syzygy/support';
import {
  FOLIO_EDITION_VERSION,
  type PinnedSourceFile,
  type PolarisFolioEditionInput,
  type TextScreener,
} from './edition.js';

export function makePinnedSource(text: string, redactedLines: readonly number[] = []): PinnedSourceFile {
  const lines = text.split('\n');
  return {
    sha256: sha256(text),
    lineCount: lines.length,
    lines,
    redactedLines,
  };
}

export const PASS_THROUGH_SCREENER: TextScreener = () => ({ matched: false, detectors: [] });

export const SYNTHETIC_SECRET_SCREENER: TextScreener = (_path, text) => {
  if (text.includes('SYNTH_SECRET_TOKEN_99999') || /AKIA[0-9A-Z]{16}/u.test(text)) {
    return { matched: true, detectors: ['known-token-formats'] };
  }
  return { matched: false, detectors: [] };
};

export function makeSampleSources(): Readonly<Record<string, PinnedSourceFile>> {
  const routerPy = [
    'class Dispatcher:',
    '    def __init__(self, limit: int):',
    '        self.limit = limit',
    '        self.running = 0',
    '        self.paused_timer = False',
    '',
    '    def is_timer_paused(self) -> bool:',
    '        # True when the refill timer is waiting',
    '        return self.paused_timer',
    '',
    '    def can_start_now(self) -> bool:',
    '        return self.running < self.limit',
    '',
    '    def try_dispatch(self, item: str) -> str:',
    '        if self.can_start_now():',
    '            self.running += 1',
    '            return f"started:{item}"',
    '        return "queued"',
  ].join('\n');

  const configPy = [
    'DEFAULT_LIMIT = 4',
    'API_KEY = "[REDACTED:SEC-5:known-token-formats]"',
    'TIMEOUT_MS = 5000',
  ].join('\n');

  return {
    'src/dispatcher.py': makePinnedSource(routerPy),
    'src/config.py': makePinnedSource(configPy, [2]),
  };
}

export function makeValidEdition(): PolarisFolioEditionInput {
  return {
    version: FOLIO_EDITION_VERSION,
    subject: {
      name: 'example/dispatcher',
      shortName: 'dispatcher',
      tagline: 'Bounded task dispatcher with explicit capacity gating.',
      commit: '1111111222222233333334444444555555566666',
      tag: 'v1.0.0',
      language: 'py',
      scope: 'Dispatcher core (src/dispatcher.py, src/config.py)',
      facts: [
        { label: 'Default limit', value: '4 concurrent tasks', ref: 'src/config.py:1' },
        { label: 'Dispatch gate', value: 'running < limit', ref: 'src/dispatcher.py:11-12' },
      ],
    },
    prelude: {
      example: {
        caption: 'Dispatching work through Dispatcher',
        code: 'd = Dispatcher(limit=4)\nresult = d.try_dispatch("job-1")',
        ref: 'src/dispatcher.py:14-18',
      },
      beats: [
        {
          tab: 'Entry',
          title: 'Two predicates, one actual gate',
          text: 'Callers enter try_dispatch(), which consults can_start_now() rather than is_timer_paused().',
          diagram: {
            kind: 'flow',
            caption: 'Top-level dispatch flow',
            nodes: [
              { id: 'call', label: 'try_dispatch()', sub: 'caller entry' },
              { id: 'gate', label: 'can_start_now()', sub: 'running < limit' },
              { id: 'run', label: 'start task', sub: 'running += 1', tone: 'ok' },
              { id: 'queue', label: 'queued', sub: 'at capacity', tone: 'warn' },
            ],
            edges: [
              { id: 'e1', from: 'call', to: 'gate', label: 'check capacity' },
              { id: 'e2', from: 'gate', to: 'run', label: 'true' },
              { id: 'e3', from: 'gate', to: 'queue', label: 'false', dashed: true },
            ],
          },
          activeNodes: ['call', 'gate'],
          activeEdges: ['e1'],
        },
      ],
    },
    groups: [
      { id: 'intro', label: 'Intro', start: 0 },
      { id: 'core', label: 'Dispatch', start: 1 },
      { id: 'verify', label: 'Check', start: 2 },
    ],
    scenes: [
      {
        key: 'dispatch',
        group: 'core',
        label: 'Dispatch gate',
        takeaway: 'can_start_now() alone decides immediate start vs queuing.',
        location: 'Dispatch · 1 of 2',
        title: 'Capacity check decides immediate start',
        anchor: {
          file: 'src/dispatcher.py',
          lines: [14, 18],
          quote: 'if self.can_start_now():',
        },
        callStack: ['try_dispatch()', 'can_start_now()'],
        compare: { label: 'Default config', file: 'src/config.py', lines: [1, 1] },
        prose: [
          '`try_dispatch` invokes `can_start_now` before incrementing `running`.',
          'If capacity is full, it returns `"queued"` without inspecting `is_timer_paused`.',
        ],
        diagram: {
          kind: 'state',
          caption: 'Dispatcher states under load',
          nodes: [
            { id: 'idle', label: 'Idle', sub: 'running == 0' },
            { id: 'active', label: 'Active', sub: '0 < running < limit', tone: 'ok' },
            { id: 'full', label: 'At Limit', sub: 'running == limit', tone: 'warn' },
          ],
          edges: [
            { id: 's1', from: 'idle', to: 'active', label: 'dispatch' },
            { id: 's2', from: 'active', to: 'full', label: 'fills limit' },
            { id: 's3', from: 'full', to: 'active', label: 'task finishes' },
            { id: 's4', from: 'active', to: 'idle', label: 'last finishes' },
          ],
        },
        scenarios: [
          {
            id: 'room',
            label: 'Capacity available',
            anchor: { file: 'src/dispatcher.py', lines: [15, 17] },
            activeNodes: ['idle', 'active'],
            activeEdges: ['s1'],
            state: { running: '0 -> 1', limit: '4', outcome: '"started:job-1"' },
            note: 'can_start_now() is True so the item starts immediately.',
            predicateTrace: {
              predicate: 'can_start_now',
              guardAnchor: { file: 'src/dispatcher.py', lines: [11, 12] },
              actionAnchor: { file: 'src/dispatcher.py', lines: [15, 17] },
              nonGatingHelper: 'is_timer_paused',
            },
          },
          {
            id: 'full',
            label: 'At capacity',
            anchor: { file: 'src/dispatcher.py', lines: [18, 18] },
            activeNodes: ['full'],
            activeEdges: ['s2'],
            state: { running: '4', limit: '4', outcome: '"queued"' },
            note: 'running equals limit so try_dispatch returns queued.',
          },
        ],
        asides: [
          {
            ask: 'Why does is_timer_paused exist?',
            answer: '`is_timer_paused` reports timer status only; `try_dispatch` does not call it.',
            anchor: { file: 'src/dispatcher.py', lines: [7, 9] },
          },
        ],
        tensionRef: 't-timer',
      },
      {
        key: 'check',
        group: 'verify',
        label: 'Predict outcome',
        takeaway: 'Predict what happens when paused_timer is True but running < limit.',
        location: 'Check · 2 of 2',
        title: 'Predict the outcome',
        anchor: { file: 'src/dispatcher.py', lines: [14, 18] },
        prose: ['Test your mental model against the code on the left.'],
        isCheckScene: true,
        unknown: 'Thread safety across OS threads is not verified in this static snapshot.',
      },
    ],
    symbols: {
      try_dispatch: {
        kind: 'method',
        summary: 'Attempts to start an item immediately or returns "queued".',
        ref: 'src/dispatcher.py:14-18',
      },
      can_start_now: {
        kind: 'method',
        summary: 'Returns True when running < limit.',
        ref: 'src/dispatcher.py:11-12',
      },
      is_timer_paused: {
        kind: 'method',
        summary: 'Reports whether paused_timer is set; not called by try_dispatch.',
        ref: 'src/dispatcher.py:7-9',
      },
    },
    map: {
      caption: 'Module dependencies',
      nodes: [
        { id: 'cfg', label: 'config.py', sub: 'constants', scene: 'dispatch' },
        { id: 'disp', label: 'dispatcher.py', sub: 'capacity gate', scene: 'dispatch' },
      ],
      edges: [{ id: 'm1', from: 'cfg', to: 'disp', label: 'DEFAULT_LIMIT' }],
    },
    tensions: [
      {
        id: 't-timer',
        title: 'Timer helper is not wired into dispatch',
        declared: {
          text: 'Comment describes a paused refill timer flag.',
          file: 'src/dispatcher.py',
          lines: [7, 9],
        },
        reality: {
          text: 'try_dispatch checks only can_start_now() (running < limit).',
          file: 'src/dispatcher.py',
          lines: [14, 18],
        },
        scene: 'dispatch',
      },
    ],
    unknowns: [
      {
        text: 'Multi-threaded contention behavior',
        reason: 'Static source inspection does not run concurrent workloads.',
      },
    ],
    checks: [
      {
        id: 'c1',
        prompt: 'paused_timer is True, running is 1, limit is 4. What does try_dispatch("x") return?',
        choices: [
          { id: 'a', label: '"queued" because the timer is paused' },
          { id: 'b', label: '"started:x" because can_start_now() checks running < limit', correct: true },
        ],
        explanation: 'try_dispatch() only calls can_start_now() at line 15, never is_timer_paused().',
        anchor: { file: 'src/dispatcher.py', lines: [14, 18] },
        scene: 'dispatch',
        predicateTrace: {
          predicate: 'can_start_now',
          guardAnchor: { file: 'src/dispatcher.py', lines: [11, 12] },
          actionAnchor: { file: 'src/dispatcher.py', lines: [15, 17] },
          nonGatingHelper: 'is_timer_paused',
        },
      },
    ],
  };
}
