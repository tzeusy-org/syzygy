import * as fs from 'node:fs';
import * as path from 'node:path';
import { tempDir } from '@syzygy/test-kit';
import { describe, expect, it } from 'vitest';
import { declaredSubjectFixture } from './full-run.testkit.js';
import {
  POLARIS_USAGE, authorPrompt, endScreen, fastLoopTick, fastResumeRefusal, parsePolarisArgs,
  type SupervisorState,
} from './polaris.js';
import { parseRunConfig, type RunConfig } from './run-config.js';
import { NO_WORK_ITEM_REASON, encodeRunRecord, readRunRecord, type RunSubject } from './run-record.js';
import { RUN_LAYOUT } from './state-directory.js';
import { runStatus } from './status.js';

// syzygy-5dhm.34 (R5 S4 — the fast mode, its banner and its record flag): hermetic unit tests
// covering run-record serialization/validation, status reporting, CLI option parsing, fast-mode
// supervisor loop behavior, and anti-promotion resume guards.

const SUBJECT: RunSubject = {
  repository: { url: 'github.com/example/kestrel', repositoryId: 'example-kestrel', role: 'observed-source' },
  clone: { path: '/srv/clones/kestrel', declaredBy: 'operator', label: 'Inferred', use: 'read' },
  pinnedRevision: { commit: 'a'.repeat(40), label: 'fixture', pinnedAt: '2026-12-07T10:00:00.000Z' },
  ...declaredSubjectFixture(),
  governed: { kind: 'non-governed', because: ['fixture'] },
  workItem: { identity: null, reason: NO_WORK_ITEM_REASON },
};

function makeConfig(over: Record<string, unknown> = {}): RunConfig {
  const parsed = parseRunConfig(JSON.stringify({
    operator: 'Tzeusy', agentTool: 'claude-code', agentToolVersion: '2.1.0', agentProvider: 'anthropic',
    model: 'claude-opus-5-5', deadline: 'PT1H', agentTokenBudget: 100_000, maxRepairCycles: 3, maxQuestions: 2,
    audience: 'an operator', operatorIsOwner: true, ...over,
  }));
  if (!parsed.ok) throw new Error('fixture configuration refused');
  return parsed.config;
}

describe('fast-mode run record (R5 S4)', () => {
  it('writes fast: true when fast mode is requested and omits it for full runs', () => {
    const fullText = encodeRunRecord(makeConfig(), SUBJECT);
    const fastText = encodeRunRecord(makeConfig(), SUBJECT, { fast: true });
    const fullJson = JSON.parse(fullText) as Record<string, unknown>;
    const fastJson = JSON.parse(fastText) as Record<string, unknown>;

    expect(Object.hasOwn(fullJson, 'fast')).toBe(false);
    expect(fastJson['fast']).toBe(true);

    const readFull = readRunRecord(fullText);
    expect(readFull.ok).toBe(true);
    expect(readFull.ok && readFull.record.fast).toBeUndefined();

    const readFast = readRunRecord(fastText);
    expect(readFast.ok).toBe(true);
    expect(readFast.ok && readFast.record.fast).toBe(true);
  });

  it('supports explicit poleLimit with fast: true and refuses any non-true fast value fail-closed', () => {
    const explicitFast = encodeRunRecord(makeConfig({ poleLimit: 4 }), SUBJECT, { fast: true });
    const parsedExplicit = JSON.parse(explicitFast) as Record<string, unknown>;
    expect(Object.hasOwn(parsedExplicit, 'defaultPoleLimit')).toBe(false);
    expect(parsedExplicit['fast']).toBe(true);
    const readExplicit = readRunRecord(explicitFast);
    expect(readExplicit.ok && readExplicit.record.fast).toBe(true);

    const base = JSON.parse(encodeRunRecord(makeConfig(), SUBJECT, { fast: true })) as Record<string, unknown>;
    for (const bad of [false, 0, 1, 'true', 'fast', null, {}]) {
      const read = readRunRecord(`${JSON.stringify({ ...base, fast: bad }, null, 2)}\n`);
      expect(read.ok).toBe(false);
      expect(!read.ok && read.detail).toBe('run.json fast must be true when present; omit it for a full run');
    }
  });

  it('reports fast mode honestly in status without claiming reviews or close eligibility', () => {
    const runDir = tempDir('dossier-fast-status-');
    fs.writeFileSync(path.join(runDir, RUN_LAYOUT.config), encodeRunRecord(makeConfig(), SUBJECT, { fast: true }));
    const res = runStatus(runDir);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.report.fast).toBe(true);
    expect(res.report.executionRecord).toContain('fast mode runs cannot reach a reviewed close');
    expect(res.report.reviewsStillRequired).toEqual([
      'not applicable in fast mode (unreviewed draft: no independent inventory, no fidelity or design review; replace with a full run for reviewed delivery)',
    ]);
  });
});

describe('fast-mode supervisor CLI and loop (R5 S4)', () => {
  it('documents --fast in POLARIS_USAGE, parses it for new runs, and refuses it on attach/stop/resume', () => {
    expect(POLARIS_USAGE).toContain('--fast');
    const started = parsePolarisArgs([
      'https://github.com/example/kestrel', '--fast', '--deadline', 'PT1H', '--repair-cycles', '2',
      '--questions', '0', '--token-budget', '10000', '--turn-budget', '20', '--audience', 'engineers',
    ]);
    expect(typeof started).toBe('object');
    if (typeof started === 'string') return;
    expect(started.mode).toBe('start');
    expect(started.fast).toBe(true);

    const standard = parsePolarisArgs([
      'https://github.com/example/kestrel', '--deadline', 'PT1H', '--repair-cycles', '2',
      '--questions', '0', '--token-budget', '10000', '--turn-budget', '20', '--audience', 'engineers',
    ]);
    expect(typeof standard).toBe('object');
    if (typeof standard === 'string') return;
    expect(standard.fast).toBe(false);

    for (const flag of ['--attach', '--stop', '--resume']) {
      expect(parsePolarisArgs([flag, 'run-123', '--fast'])).toBe('--fast applies only when starting a new run');
      expect(parsePolarisArgs(['--supervise', flag, 'run-123', '--fast'])).toBe('--fast applies only when starting a new run');
    }
  });

  it('uses an unreviewed fast-draft authoring prompt and never tells fast runs to run close on endScreen', () => {
    const fastPrompt = authorPrompt('run-abc', '/state/run-abc', true);
    expect(fastPrompt).toContain('fast-mode run run-abc');
    expect(fastPrompt).toContain('unreviewed draft: author, deterministic layers and check only; no independent inventory, no fidelity or design review, and no promotion path');
    expect(fastPrompt).not.toContain('reviewVisibility');

    const fullPrompt = authorPrompt('run-abc', '/state/run-abc');
    expect(fullPrompt).toContain('reviewVisibility');
    expect(fullPrompt).not.toContain('fast-mode');

    const fastEnd = endScreen('run-abc', '/state/run-abc', 'deadline passed', false, true);
    expect(fastEnd.join('\n')).not.toContain('dossier close');
    expect(fastEnd.join('\n')).toContain('cannot be closed as reviewed');

    const fullEnd = endScreen('run-abc', '/state/run-abc', 'deadline passed', false, false);
    expect(fullEnd.join('\n')).toContain('dossier close /state/run-abc');
  });

  it('runs only author check and render in fastLoopTick, never inventory, review, or close', async () => {
    const baseState = (): SupervisorState => ({
      format: 'polaris-supervisor/1',
      run: '/state/run-fast-1',
      runId: 'run-fast-1',
      tmuxSession: 'polaris-fast-1',
      clone: '/clones/kestrel',
      url: 'https://github.com/example/kestrel',
      model: 'claude-opus-5-5',
      authorSkipPermissions: false,
      fast: true,
      briefIssuedAt: 1_000_000,
      deadlineSeconds: 3600,
      sessions: [{ role: 'author', session: 1, directory: '/state/run-fast-1', prompt: 'p', promptSha256: 'a'.repeat(64), allowedTools: null }],
      fidelityDeliveredFor: [],
      designDeliveredFor: [],
      notified: [],
      siteFor: {},
      launches: [],
    });

    // 1. Waiting while no draft passed: render is never called.
    let renderCalls = 0;
    const events: string[] = [];
    const saved: SupervisorState[] = [];
    const state1 = baseState();
    const waiting = await fastLoopTick(state1, 3, {
      now: () => 1_060_000,
      latestChecks: () => ({ draft: { n: 0, doc: { outcome: 'findings' } }, inventory: null }),
      cycleBreakdown: () => '',
      render: async () => { renderCalls++; return { exit: 0, doc: { outcome: 'rendered' }, stderr: '' }; },
      latestSite: () => 1,
      saveState: (s) => { saved.push(s); },
      event: (line) => { events.push(line); },
    });
    expect(waiting.done).toBe(false);
    expect(waiting.phase).toContain('fast drafting');
    expect(renderCalls).toBe(0);
    expect(saved).toHaveLength(0);

    // 2. Passed draft triggers render once and ends the run as an unreviewed fast draft.
    const passed = await fastLoopTick(state1, 3, {
      now: () => 1_120_000,
      latestChecks: () => ({ draft: { n: 1, doc: { outcome: 'passed' } }, inventory: null }),
      cycleBreakdown: () => '',
      render: async () => { renderCalls++; return { exit: 0, doc: { outcome: 'rendered' }, stderr: '' }; },
      latestSite: () => 1,
      saveState: (s) => { saved.push(s); },
      event: (line) => { events.push(line); },
    });
    expect(passed.done).toBe(true);
    expect(passed.site).toBe(1);
    expect(passed.phase).toContain('fast draft rendered (unreviewed)');
    expect(passed.phase).toContain('not closed as reviewed');
    expect(renderCalls).toBe(1);
    expect(state1.siteFor['1']).toBe(1);
    expect(state1.done).toBeDefined();
    expect(saved).toHaveLength(1);
    expect(state1.fidelityDeliveredFor).toEqual([]);
    expect(state1.designDeliveredFor).toEqual([]);

    // 3. Deadline stop and repair-cycle limit stop both terminate without rendering.
    const state2 = baseState();
    const timedOut = await fastLoopTick(state2, 3, {
      now: () => 1_000_000 + 3600 * 1000,
      latestChecks: () => ({ draft: null, inventory: null }),
      cycleBreakdown: () => '',
      render: async () => { throw new Error('must not render past deadline'); },
      latestSite: () => null,
      saveState: () => {},
      event: () => {},
    });
    expect(timedOut).toMatchObject({ done: true, phase: 'deadline passed' });

    const limitHit = await fastLoopTick(state2, 2, {
      now: () => 1_060_000,
      latestChecks: () => ({ draft: { n: 2, doc: { outcome: 'findings' } }, inventory: null }),
      cycleBreakdown: () => ' (2 on drafts check refused, 0 on drafts that passed check)',
      render: async () => { throw new Error('must not render when refused at limit'); },
      latestSite: () => null,
      saveState: () => {},
      event: () => {},
    });
    expect(limitHit.done).toBe(true);
    expect(limitHit.phase).toContain('blocked: draft revision 2 was refused by check');
  });

  it('refuses resuming a fast-marked run record under a non-fast supervisor state, with non-author sessions, or under record tampering', () => {
    const runDir = tempDir('dossier-fast-resume-');
    const runFile = path.join(runDir, RUN_LAYOUT.config);
    const briefFile = path.join(runDir, RUN_LAYOUT.briefRecord);
    fs.writeFileSync(runFile, encodeRunRecord(makeConfig(), SUBJECT, { fast: true }));

    const authorOnly = [{ role: 'author' as const, session: 1, directory: runDir, prompt: 'p', promptSha256: 'a'.repeat(64), allowedTools: null }];
    const withInventory = [...authorOnly, { role: 'inventory' as const, session: 1, directory: `${runDir}.sessions/session-1`, prompt: 'p', promptSha256: 'b'.repeat(64), allowedTools: null }];

    expect(fastResumeRefusal({ run: runDir, fast: true, sessions: authorOnly })).toBeNull();
    expect(fastResumeRefusal({ run: runDir, fast: false, sessions: authorOnly })).toContain('cannot be resumed as a full run');
    expect(fastResumeRefusal({ run: runDir, sessions: authorOnly })).toContain('cannot be resumed as a full run');
    expect(fastResumeRefusal({ run: runDir, fast: true, sessions: withInventory })).toContain('cannot be resumed as a full run');

    // Corrupt run.json fails closed (never falls through to null).
    fs.writeFileSync(runFile, '{corrupt json');
    expect(fastResumeRefusal({ run: runDir, fast: false, sessions: authorOnly })).toContain('failing closed on resume');

    // Symlinked run.json fails closed.
    const external = tempDir('dossier-fast-resume-ext-');
    const extRun = path.join(external, 'run.json');
    fs.writeFileSync(extRun, encodeRunRecord(makeConfig(), SUBJECT));
    fs.unlinkSync(runFile);
    fs.symlinkSync(extRun, runFile);
    expect(fastResumeRefusal({ run: runDir, fast: false, sessions: authorOnly })).toContain('failing closed on resume');

    // Missing run.json fails closed.
    fs.unlinkSync(runFile);
    expect(fastResumeRefusal({ run: runDir, fast: false, sessions: authorOnly })).toContain('failing closed on resume');

    // Non-fast run.json with state.fast: true and non-author sessions fails closed immediately.
    fs.writeFileSync(runFile, encodeRunRecord(makeConfig(), SUBJECT));
    expect(fastResumeRefusal({ run: runDir, fast: true, sessions: withInventory })).toContain('cannot be resumed as a full run');

    // Clean non-fast run.json with no brief.json allows non-fast resume (positive control).
    expect(fastResumeRefusal({ run: runDir, fast: false, sessions: authorOnly })).toBeNull();

    // Stripped run.json (non-fast) with brief.json still carrying fast: true refuses non-fast resume.
    fs.writeFileSync(briefFile, JSON.stringify({ fast: true }));
    expect(fastResumeRefusal({ run: runDir, fast: false, sessions: authorOnly })).toContain('cannot be resumed as a full run');
    expect(fastResumeRefusal({ run: runDir, fast: true, sessions: authorOnly })).toBeNull();

    // Non-true fast flag or corrupt brief.json fails closed.
    fs.writeFileSync(briefFile, JSON.stringify({ fast: false }));
    expect(fastResumeRefusal({ run: runDir, fast: false, sessions: authorOnly })).toContain('invalid fast flag');
    fs.writeFileSync(briefFile, '{not-json');
    expect(fastResumeRefusal({ run: runDir, fast: false, sessions: authorOnly })).toContain('failing closed on resume');
  });
});
