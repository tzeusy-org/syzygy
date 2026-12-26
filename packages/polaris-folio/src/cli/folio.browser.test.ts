import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { sha256 } from '@syzygy/support';
import { bundleFolio, type FolioBundleFiles } from '../core/bundle.js';
import { FOLIO_EDITION_VERSION, type PinnedSourceFile, type PolarisFolioEditionInput } from '../core/edition.js';
import { buildSyntheticTwoDecisionFixture } from './branch-verify.js';
import { measureFolioInChromium } from './browser-oracle.js';
import { createEditionTextScreener, loadScreeningPolicy } from './screen.js';

const tempDirs: string[] = [];

function writeBundle(files: FolioBundleFiles): string {
  const dir = mkdtempSync(join(tmpdir(), 'polaris-e2e-'));
  tempDirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(dir, name), content, 'utf8');
  }
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

function buildRichMultiDiagramSubject(): {
  readonly edition: PolarisFolioEditionInput;
  readonly sources: Readonly<Record<string, PinnedSourceFile>>;
} {
  // Construct a >260 line file to exercise Focused Lens folding & unfolding in Chromium.
  const longLines: string[] = ['// Long scheduler file exercising Focused Lens'];
  for (let i = 2; i <= 265; i++) {
    if (i === 120) longLines.push('export function dispatch(item: string): boolean {');
    else if (i === 121) longLines.push('  if (!canAdmit()) return false;');
    else if (i === 122) longLines.push('  return runNow(item);');
    else if (i === 123) longLines.push('}');
    else if (i === 210) longLines.push('export function settle(id: string): void {');
    else if (i === 211) longLines.push('  releaseSlot(id);');
    else if (i === 212) longLines.push('}');
    else longLines.push(`const helperLine${i} = ${i};`);
  }
  const longText = longLines.join('\n');
  const routerText = [
    'export function route(path: string): string {',
    '  if (path === "/health") return "ok";',
    '  return "handler";',
    '}',
  ].join('\n');

  const sources: Record<string, PinnedSourceFile> = {
    'src/scheduler.ts': { sha256: sha256(longText), lineCount: longLines.length, lines: longLines, redactedLines: [] },
    'src/router.ts': { sha256: sha256(routerText), lineCount: 4, lines: routerText.split('\n'), redactedLines: [] },
  };

  // Zero manual x/y/w/h coordinates anywhere — exercises all 4 diagram kinds + module map + checks.
  const edition: PolarisFolioEditionInput = {
    version: FOLIO_EDITION_VERSION,
    subject: {
      name: 'e2e/multi-diagram',
      shortName: 'multi-diagram',
      tagline: 'Exercises flow, tree, cyclic state, sequence, Focused Lens, and self-checks offline.',
      commit: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      tag: 'v1.0.0',
      language: 'ts',
      scope: 'src/scheduler.ts (265 lines), src/router.ts (4 lines)',
      facts: [
        { label: 'Dispatch entry', value: 'dispatch()', ref: 'src/scheduler.ts:120-123' },
        { label: 'Health route', value: '/health', ref: 'src/router.ts:1-4' },
      ],
    },
    prelude: {
      example: {
        caption: 'Calling dispatch()',
        code: 'const started = dispatch("job-1");',
        ref: 'src/scheduler.ts:120-123',
      },
      beats: [
        {
          tab: 'Flow',
          title: 'Admission flow',
          text: 'Work passes through canAdmit() before reaching runNow().',
          diagram: {
            kind: 'flow',
            caption: 'Top-level admission flow',
            nodes: [
              { id: 'in', label: 'dispatch()', sub: 'L120' },
              { id: 'chk', label: 'canAdmit()', sub: 'L121' },
              { id: 'run', label: 'runNow()', sub: 'L122', tone: 'ok' },
            ],
            edges: [
              { id: 'f1', from: 'in', to: 'chk', label: 'check' },
              { id: 'f2', from: 'chk', to: 'run', label: 'allowed' },
            ],
          },
          activeNodes: ['in', 'chk'],
          activeEdges: ['f1'],
        },
      ],
    },
    groups: [
      { id: 'intro', label: 'Intro', start: 0 },
      { id: 'diagrams', label: 'Diagrams', start: 1 },
      { id: 'check', label: 'Check', start: 4 },
    ],
    scenes: [
      {
        key: 'tree-scene',
        group: 'diagrams',
        label: 'Route tree',
        takeaway: 'Vertical tree layout without coordinates.',
        location: 'Diagrams · 1 of 4',
        title: 'Tree dispatch structure',
        anchor: { file: 'src/router.ts', lines: [1, 4] },
        prose: ['`route` dispatches `/health` before falling back to the default handler.'],
        diagram: {
          kind: 'tree',
          caption: 'Vertical route tree',
          nodes: [
            { id: 'r', label: '/' },
            { id: 'h', label: '/health', sub: 'fast path', tone: 'ok' },
            { id: 'd', label: '/*', sub: 'handler' },
          ],
          edges: [
            { id: 't1', from: 'r', to: 'h', label: 'exact' },
            { id: 't2', from: 'r', to: 'd', label: 'fallback' },
          ],
        },
        scenarios: [
          {
            id: 'health',
            label: 'GET /health',
            anchor: { file: 'src/router.ts', lines: [2, 2] },
            activeNodes: ['r', 'h'],
            activeEdges: ['t1'],
            state: { path: '"/health"', result: '"ok"' },
            note: 'Matches the exact branch on line 2.',
          },
          {
            id: 'other',
            label: 'GET /users',
            anchor: { file: 'src/router.ts', lines: [3, 3] },
            activeNodes: ['r', 'd'],
            activeEdges: ['t2'],
            state: { path: '"/users"', result: '"handler"' },
            note: 'Falls through to line 3.',
          },
        ],
      },
      {
        key: 'state-scene',
        group: 'diagrams',
        label: 'Cyclic state',
        takeaway: 'Cyclic state machine + Focused Lens on a 265-line file.',
        location: 'Diagrams · 2 of 4',
        title: 'Cyclic scheduler states with Focused Lens',
        anchor: { file: 'src/scheduler.ts', lines: [120, 123] },
        callStack: ['dispatch()', 'canAdmit()', 'runNow()'],
        prose: ['`dispatch` runs inside a 265-line file so Focused Lens folds distant lines cleanly.'],
        diagram: {
          kind: 'state',
          caption: 'Cyclic scheduler state machine',
          nodes: [
            { id: 'idle', label: 'Idle', sub: 'active == 0' },
            { id: 'busy', label: 'Running', sub: 'active > 0', tone: 'ok' },
            { id: 'full', label: 'At Cap', sub: 'deferred', tone: 'warn' },
          ],
          edges: [
            { id: 's1', from: 'idle', to: 'busy', label: 'admit' },
            { id: 's2', from: 'busy', to: 'full', label: 'reach cap' },
            { id: 's3', from: 'full', to: 'busy', label: 'settle' },
            { id: 's4', from: 'busy', to: 'idle', label: 'drain' },
          ],
        },
        scenarios: [
          {
            id: 'start',
            label: 'Admit work',
            anchor: { file: 'src/scheduler.ts', lines: [120, 123] },
            activeNodes: ['idle', 'busy'],
            activeEdges: ['s1'],
            state: { line: '120-123', lens: 'folded' },
            note: 'Starts work at line 122.',
          },
          {
            id: 'settle',
            label: 'Release slot',
            anchor: { file: 'src/scheduler.ts', lines: [210, 212] },
            activeNodes: ['full', 'busy'],
            activeEdges: ['s3'],
            state: { line: '210-212', action: 'releaseSlot' },
            note: 'Releases a slot at line 211.',
          },
        ],
      },
      {
        key: 'seq-scene',
        group: 'diagrams',
        label: 'Sequence trace',
        takeaway: 'Sequence swimlanes with self-message on rightmost participant.',
        location: 'Diagrams · 3 of 4',
        title: 'Async handoff sequence',
        anchor: { file: 'src/scheduler.ts', lines: [120, 123] },
        prose: ['Tracks caller, scheduler, and slot release timer across time.'],
        diagram: {
          kind: 'sequence',
          caption: 'Caller to scheduler handoff',
          participants: [
            { id: 'caller', label: 'Caller', sub: 'dispatch()' },
            { id: 'sched', label: 'Scheduler', sub: 'canAdmit()' },
            { id: 'worker', label: 'WorkerSlot', sub: 'settle()' },
          ],
          messages: [
            { id: 'm1', from: 'caller', to: 'sched', label: 'dispatch(item)' },
            { id: 'm2', from: 'sched', to: 'worker', label: 'runNow(item)' },
            { id: 'm3', from: 'worker', to: 'worker', label: 'finish work' },
            { id: 'm4', from: 'worker', to: 'sched', label: 'releaseSlot()', dashed: true },
          ],
        },
        scenarios: [
          {
            id: 'handoff',
            label: 'Normal handoff',
            anchor: { file: 'src/scheduler.ts', lines: [120, 123] },
            activeEdges: ['m1', 'm2'],
            state: { step: 'handoff' },
            note: 'Dispatches directly to WorkerSlot.',
          },
        ],
      },
      {
        key: 'check-scene',
        group: 'check',
        label: 'Self-check',
        takeaway: 'Verify understanding against lines 120-123.',
        location: 'Check · 4 of 4',
        title: 'Predict dispatch outcome',
        anchor: { file: 'src/scheduler.ts', lines: [120, 123] },
        prose: ['Check what happens when `canAdmit()` returns false.'],
        isCheckScene: true,
      },
    ],
    symbols: {
      dispatch: { kind: 'function', summary: 'Checks canAdmit before calling runNow.', ref: 'src/scheduler.ts:120-123' },
      route: { kind: 'function', summary: 'Routes /health vs fallback.', ref: 'src/router.ts:1-4' },
    },
    map: {
      caption: 'Two-file map',
      nodes: [
        { id: 'rt', label: 'router.ts', sub: 'HTTP match', scene: 'tree-scene' },
        { id: 'sc', label: 'scheduler.ts', sub: 'slot gate', scene: 'state-scene' },
      ],
      edges: [{ id: 'me1', from: 'rt', to: 'sc', label: 'dispatch()' }],
    },
    checks: [
      {
        id: 'chk1',
        prompt: 'What does dispatch("job") return when canAdmit() is false?',
        choices: [
          { id: 'a', label: 'false immediately on line 121', correct: true },
          { id: 'b', label: 'throws an exception' },
        ],
        explanation: 'Line 121 guards with if (!canAdmit()) return false.',
        anchor: { file: 'src/scheduler.ts', lines: [120, 122] },
        scene: 'state-scene',
      },
    ],
  };

  return { edition, sources };
}

describe('Polaris Folio offline Chromium geometry & interaction oracle (PFOL-REQ-005, PFOL-REQ-010)', () => {
  it('renders synthetic two-decision Folio offline with 0 overlaps, 0 clipping, 0 errors, and 0 external requests', async () => {
    const policy = loadScreeningPolicy();
    const synth = buildSyntheticTwoDecisionFixture();
    const bundled = bundleFolio(synth.trueEdition, synth.sources, {
      screenText: createEditionTextScreener(policy),
    });
    expect(bundled.ok).toBe(true);
    if (!bundled.ok) return;

    const dir = writeBundle(bundled.files);
    const m = await measureFolioInChromium(dir);

    expect(m.externalRequests).toEqual([]);
    expect(m.consoleErrors).toEqual([]);
    expect(m.pageErrors).toEqual([]);
    expect(m.svgOverlaps).toBe(0);
    expect(m.svgTextClips).toBe(0);
    expect(m.desktopOverflow).toBe(false);
    expect(m.mobileOverflow).toBe(false);
    expect(m.threadRendered).toBe(true);
    expect(m.keyboardNavVerified).toBe(true);
    expect(m.provenanceChecked).toBe(true);
    expect(m.passed).toBe(true);
  }, 45_000);

  it('renders auto-laid-out flow, tree, cyclic state, sequence, module map, and Focused Lens cleanly at desktop and mobile viewports', async () => {
    const policy = loadScreeningPolicy();
    const { edition, sources } = buildRichMultiDiagramSubject();
    const bundled = bundleFolio(edition, sources, {
      screenText: createEditionTextScreener(policy),
    });
    expect(bundled.ok).toBe(true);
    if (!bundled.ok) return;

    const dir = writeBundle(bundled.files);
    const m = await measureFolioInChromium(dir);

    expect(m.externalRequests).toEqual([]);
    expect(m.consoleErrors).toEqual([]);
    expect(m.pageErrors).toEqual([]);
    expect(m.svgNodesMeasured).toBeGreaterThanOrEqual(12);
    expect(m.svgOverlaps).toBe(0);
    expect(m.svgTextClips).toBe(0);
    expect(m.desktopOverflow).toBe(false);
    expect(m.mobileOverflow).toBe(false);
    expect(m.threadRendered).toBe(true);
    expect(m.focusedLensVerified).toBe(true);
    expect(m.keyboardNavVerified).toBe(true);
    expect(m.mapOverlayChecked).toBe(true);
    expect(m.provenanceChecked).toBe(true);
    expect(m.passed).toBe(true);
  }, 45_000);
});
