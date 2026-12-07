import * as fs from 'node:fs';
import * as path from 'node:path';
import { sha256 } from '@syzygy/support';
import { REVIEW_STATUS_REGION_OPEN } from '@syzygy/polaris-generation-core/live';
import { tempDir } from '@syzygy/test-kit';
import { describe, expect, it } from 'vitest';
import { NO_PROVIDER_STATEMENTS, type GateSources } from './gate-sources.js';
import type { OpenedRun } from './inventory.js';
import { writeLaunchedMarker } from './launched.js';
import { DOSSIER_POLICY_PATH } from './policy-snapshot.js';
import { DOSSIER_CONTENT_CLASSES, NO_WORK_ITEM_REASON, encodeRunRecord } from './run-record.js';
import { buildDesignPacket } from './design-review.js';
import { buildNewcomerPacket, NEWCOMER_ANSWERS_SCHEMA, newcomerQuestions } from './newcomer-probe.js';
import {
  formatUnchangedEvent, recordUnchangedDispatch, supervisorVerdictState, unchangedFromStep,
  type SupervisorState,
} from './polaris.js';
import {
  REVIEW_CHECKS, REVIEW_CHECK_FORMAT, UNCHANGED_PACKET_RECORD_LINE, unchangedPacketVerdict,
  type BuiltReviewPacket, type PacketBuild, type ReviewKind,
} from './review.js';
import { LAUNCH_FORM_FORMAT, SESSION_PROMPT_FORMAT } from './session-handover.js';
import { RUN_LAYOUT } from './state-directory.js';
import { stepMeasures } from './step-measures.js';
import { DELIVERY_FORMAT, latestDeliveryRecord } from './waiting-sessions.js';

// syzygy-5dhm.31 (R5 S1 — the unchanged-packet stop): hermetic unit tests covering exact digest matching,
// 1-byte mutation sensitivity, review-kind isolation, failed/missing/unverdicted/tampered prior rounds,
// supervisor carried-verdict resolution, and step-measures compatibility.

const COMMIT = 'a'.repeat(40);
const RUN_ID = 'run-2026-12-07-001';
const NOW = Date.UTC(2026, 11, 7, 12, 0, 0);

const SOURCES: GateSources = {
  recordsRoot: '/nonexistent-records-root',
  declaredPolicy: async () => { throw new Error('unused in hermetic unit test'); },
  repositoryIdsFor: async () => ['owner-repo'],
  consentedRevisionsFor: async () => [{ label: 'fixture', commitId: COMMIT }],
  observationConsentFor: async () => ({ satisfied: true, record: 'FIXTURE@1' }),
  observationConsentNaming: async () => ({ satisfied: true, record: 'FIXTURE@1' }),
  observationRecords: async () => ({ ok: true, records: [] }),
  registryEntry: async () => ({ state: 'ok', record: 'FIXTURE' }),
  screeningPolicy: async () => ({ state: 'ok', record: 'FIXTURE' }),
  d9: async () => ({ state: 'ok', record: 'FIXTURE' }),
  rfc720Ruling: async () => ({ state: 'ok', record: 'FIXTURE' }),
  projectInput: { drawerFor: async () => ({ stated: true, drawer: 'absent', record: 'FIXTURE@1' }) },
  providerStatements: NO_PROVIDER_STATEMENTS,
};

function makeOpenedRun(run: string): Extract<OpenedRun, { ok: true }> {
  const clonePath = path.join(path.dirname(run), 'clone');
  const subject: Extract<OpenedRun, { ok: true }>['subject'] = {
    repository: { url: 'github.com/example/kestrel', repositoryId: 'example-kestrel', role: 'observed-source' },
    clone: { path: clonePath, declaredBy: 'operator', label: 'Inferred', use: 'read' },
    pinnedRevision: { commit: COMMIT, label: 'fixture', pinnedAt: '2026-12-07T12:00:00.000Z' },
    screeningPolicy: { policyId: 'fixture-policy', policyVersion: '1', path: DOSSIER_POLICY_PATH, commit: COMMIT, sha256: 'c'.repeat(64) },
    contentClasses: DOSSIER_CONTENT_CLASSES,
    visibility: { value: 'public', source: 'declaration', declaredBy: 'operator', label: 'Inferred' },
    governed: { kind: 'non-governed', because: ['fixture'] },
    workItem: { identity: null, reason: NO_WORK_ITEM_REASON },
  };
  const declared: Extract<OpenedRun, { ok: true }>['declared'] = {
    operator: 'Tzeusy', agentTool: 'claude-code', agentToolVersion: '2.1.0', agentProvider: 'anthropic',
    model: 'claude-opus-5-5', modelVersion: null, deadline: { declared: 'PT1H', seconds: 3600 },
    agentTokenBudget: 100_000, agentTurnBudget: 100, maxRepairCycles: 6, maxQuestions: 1,
    audience: 'an operator', operatorIsOwner: true, poleLimit: null,
  };
  return {
    ok: true,
    run,
    runId: RUN_ID,
    subject,
    declared,
    poleLimit: 6,
    deadlineEnds: NOW + 3_600_000,
    revision: { label: 'Observed' } as unknown as Extract<OpenedRun, { ok: true }>['revision'],
    contentClasses: DOSSIER_CONTENT_CLASSES,
  };
}

function makeRunDir(): { readonly root: string; readonly run: string; readonly opened: Extract<OpenedRun, { ok: true }> } {
  const root = tempDir('unchanged-packet-unit-');
  const run = path.join(root, RUN_ID);
  fs.mkdirSync(path.join(run, REVIEW_CHECKS), { recursive: true });
  const opened = makeOpenedRun(run);
  fs.writeFileSync(path.join(run, RUN_LAYOUT.config), encodeRunRecord(opened.declared, opened.subject));
  return { root, run, opened };
}

function writeJson(file: string, doc: unknown): string {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const text = `${JSON.stringify(doc, null, 2)}\n`;
  fs.writeFileSync(file, text);
  return text;
}

function writeSessionAndLaunch(
  run: string,
  kind: ReviewKind,
  session: number,
  options: { readonly form?: 'terminal' | 'bang' | 'syzygy-launched'; readonly launched?: boolean; readonly skipLaunch?: boolean; readonly provider?: string } = {},
): void {
  const prompt = `Prompt for ${kind} session ${session}.`;
  const promptSha256 = sha256(prompt);
  if (options.launched) {
    writeLaunchedMarker(run, RUN_ID, NOW);
  }
  writeJson(path.join(run, RUN_LAYOUT.reviews, `${kind}-session-${session}.json`), {
    format: SESSION_PROMPT_FORMAT,
    role: 'review',
    kind,
    runId: RUN_ID,
    session,
    pinnedRevision: COMMIT,
    directory: `${RUN_ID}.sessions/${kind}-${session}`,
    prompt,
    promptSha256,
    context: { agentTool: 'claude-code', agentToolVersion: '2.1.0', model: 'claude-opus-5-5', provider: options.provider ?? 'anthropic' },
    label: 'Inferred',
  });
  if (!options.skipLaunch) {
    const value = options.form ?? (options.launched ? 'syzygy-launched' : 'terminal');
    writeJson(path.join(run, RUN_LAYOUT.reviews, `${kind}-session-${session}.launch.json`), {
      format: LAUNCH_FORM_FORMAT,
      role: 'review',
      kind,
      runId: RUN_ID,
      session,
      form: value === 'syzygy-launched' ? { value, declaredBy: 'syzygy', label: 'Observed' } : { value, declaredBy: 'operator', label: 'Inferred' },
      promptSha256,
      label: 'Inferred',
    });
  }
}

function writeVerdictAndCheck(
  run: string,
  kind: ReviewKind,
  number: number,
  session: number,
  verdict: Record<string, unknown>,
  packet: Record<string, unknown>,
  outcome: 'validated' | 'refused' = 'validated',
  checkKind: ReviewKind = kind,
): { readonly verdictSha256: string; readonly frozenRel: string } {
  const frozenRel = path.join(RUN_LAYOUT.reviews, `${kind}-verdict-${number}.json`);
  const bytes = writeJson(path.join(run, frozenRel), verdict);
  const verdictSha256 = sha256(bytes);
  writeJson(path.join(run, REVIEW_CHECKS, `${kind}-verdict-${number}.json`), {
    format: REVIEW_CHECK_FORMAT,
    runId: RUN_ID,
    kind: checkKind,
    number,
    checkedAt: '2026-12-07T12:01:00.000Z',
    outcome,
    verdict: { file: frozenRel, sha256: verdictSha256, bytes: Buffer.byteLength(bytes, 'utf8'), packetSha256Named: verdict['packetSha256'] ?? null },
    packet,
    session: { number: session, sessionId: verdict['sessionId'] ?? null, declaredBy: 'the review session', label: 'Inferred', distinctFrom: 'authoring' },
    problems: outcome === 'validated' ? [] : [{ kind: 'schema', at: '$', detail: 'refused in fixture' }],
    readiness: { declared: verdict['readiness'] ?? null, blocking: verdict['readiness'] === 'ready' ? false : verdict['readiness'] === 'not-ready' ? true : null, basis: 'rows', declaredBy: 'the review session', label: 'Inferred' },
    counts: outcome === 'validated' ? 'counts' : 'never: the verdict failed validation',
    label: 'Inferred',
  });
  return { verdictSha256, frozenRel };
}

function makeFidelityBuilt(bytesOverride?: string): Extract<PacketBuild, { ok: true }> {
  const draftDoc: Record<string, unknown> = {
    schemaVersion: 'polaris-dossier-local-draft-v2',
    pinnedRevision: COMMIT,
    sessionId: 'author-1',
    title: 'Kestrel',
    introduction: { id: 'intro', label: 'inferred', basis: 'source', text: 'Kestrel keeps keys in memory.', citations: [{ id: 'c-1', path: 'src/kestrel.c', startLine: 1, endLine: 1 }], quotations: [] },
    sections: [],
    diagrams: [],
    deepDives: [],
  };
  const inventoryDoc: Record<string, unknown> = {
    schemaVersion: 'polaris-dossier-local-inventory-v1',
    pinnedRevision: COMMIT,
    sessionId: 'inventory-1',
    entries: [{ id: 'e-1', kind: 'purpose', label: 'inferred', statement: 'Keeps keys in memory.', citations: [{ id: 'i-1', path: 'src/kestrel.c', startLine: 1, endLine: 1 }], quotations: [] }],
  };
  const spans = [{
    id: 'span-1', path: 'src/kestrel.c', startLine: 1, endLine: 1, objectId: 'c'.repeat(40), outcome: 'admitted' as const,
    text: '/* Kestrel keeps keys in memory. */\n', citedBy: [{ subject: 'draft' as const, citationId: 'c-1' }, { subject: 'inventory' as const, citationId: 'i-1' }],
  }];
  const bytes = bytesOverride ?? `${JSON.stringify({ kind: 'fidelity', draftDoc, inventoryDoc, spans }, null, 2)}\n`;
  return {
    ok: true,
    bytes,
    sha256: sha256(bytes),
    spans,
    draft: { revision: 0, sha256: sha256(JSON.stringify(draftDoc)), doc: draftDoc, sessionId: 'author-1' },
    inventory: { revision: 0, sha256: sha256(JSON.stringify(inventoryDoc)), doc: inventoryDoc, sessionId: 'inventory-1', session: 1 },
    blobs: new Map([['src/kestrel.c', '/* Kestrel keeps keys in memory. */\n']]),
  };
}

function makeFidelityVerdict(packetSha256: string, blocking = false): Record<string, unknown> {
  return {
    schemaVersion: 'polaris-dossier-local-fidelity-verdict-v1',
    pinnedRevision: COMMIT,
    packetSha256,
    sessionId: 'fidelity-reviewer-1',
    inventoryCoverage: [{ entryId: 'e-1', disposition: 'represented', blockIds: ['intro'], reason: 'Covered.', quotations: [] }],
    inventoryAccuracy: [{ entryId: 'e-1', accuracy: 'accurate', spanIds: ['span-1'], reason: 'Accurate.', quotations: [] }],
    blockSupport: [{ blockId: 'intro', verdict: blocking ? 'anchor-does-not-support' : 'supported', spanIds: ['span-1'], reason: blocking ? 'Needs revision.' : 'Supported.', quotations: [] }],
    findings: blocking ? [{ severity: 'blocking', subject: 'argument', target: 'intro', message: 'Needs revision.', quotations: [] }] : [],
    readiness: blocking ? 'not-ready' : 'ready',
  };
}

function makeSiteFiles(bodyNote = 'Kestrel overview.'): Map<string, string> {
  const html = `<!doctype html><html><body><section id="overview"><p>${bodyNote}</p></section>${REVIEW_STATUS_REGION_OPEN}status</aside></body></html>\n`;
  const machine = `${JSON.stringify({ title: 'Kestrel', reviewStatus: [{ id: 'r', text: 'status' }] }, null, 2)}\n`;
  return new Map([['index.html', html], ['machine.json', machine]]);
}

describe('latestDeliveryRecord', () => {
  it('returns none when no delivery exists or session is invalid', () => {
    const { run } = makeRunDir();
    expect(latestDeliveryRecord(run, 'fidelity', 0)).toEqual({ state: 'none' });
    expect(latestDeliveryRecord(run, 'fidelity', 1)).toEqual({ state: 'none' });
  });

  it('returns the highest round digest and fails closed when the highest round record is unreadable', () => {
    const { run } = makeRunDir();
    const d1 = '1'.repeat(64);
    const d2 = '2'.repeat(64);
    writeJson(path.join(run, RUN_LAYOUT.reviews, 'fidelity-session-1.delivery-1.json'), {
      format: DELIVERY_FORMAT, round: 1, packetSha256: d1,
    });
    expect(latestDeliveryRecord(run, 'fidelity', 1)).toEqual({ state: 'recorded', round: 1, packetSha256: d1 });

    // Round 2 exists with invalid JSON: must NOT fall back to round 1.
    fs.writeFileSync(path.join(run, RUN_LAYOUT.reviews, 'fidelity-session-1.delivery-2.json'), '{not-json');
    expect(latestDeliveryRecord(run, 'fidelity', 1)).toEqual({ state: 'unreadable', round: 2 });

    // Round 2 valid -> returns round 2.
    writeJson(path.join(run, RUN_LAYOUT.reviews, 'fidelity-session-1.delivery-2.json'), {
      format: DELIVERY_FORMAT, round: 2, packetSha256: d2,
    });
    expect(latestDeliveryRecord(run, 'fidelity', 1)).toEqual({ state: 'recorded', round: 2, packetSha256: d2 });
  });
});

describe('unchangedPacketVerdict (syzygy-5dhm.31)', () => {
  it('stops dispatch and preserves full provenance when fidelity packet digest equals the standing previous verdict (ready and blocking)', async () => {
    for (const blocking of [false, true]) {
      const { run, opened } = makeRunDir();
      const built = makeFidelityBuilt();
      writeSessionAndLaunch(run, 'fidelity', 1, { launched: true });
      const { verdictSha256, frozenRel } = writeVerdictAndCheck(
        run, 'fidelity', 0, 1, makeFidelityVerdict(built.sha256, blocking),
        { sha256: built.sha256, draftRevision: 0, inventoryRevision: 0 },
      );
      const subject: BuiltReviewPacket = { kind: 'fidelity', built };
      const check = await unchangedPacketVerdict(opened, subject, {
        sources: SOURCES, now: () => NOW, latestDelivery: { state: 'recorded', round: 1, packetSha256: built.sha256 },
      });
      expect(check).toEqual({
        unchanged: true,
        recordLine: 'unchanged, previous verdict stands',
        previous: {
          kind: 'fidelity',
          number: 0,
          file: frozenRel,
          sha256: verdictSha256,
          session: 1,
          round: 1,
          packetSha256: built.sha256,
          sessionId: { value: 'fidelity-reviewer-1', declaredBy: 'the review session', label: 'Inferred' },
          launchForm: { value: 'syzygy-launched', declaredBy: 'syzygy', label: 'Observed' },
          readiness: blocking ? 'not-ready' : 'ready',
          blocking,
          providerStatement: null,
          label: 'Inferred',
        },
      });
    }
  });

  it('dispatches on a 1-byte change in the packet', async () => {
    const { run, opened } = makeRunDir();
    const first = makeFidelityBuilt();
    writeSessionAndLaunch(run, 'fidelity', 1);
    writeVerdictAndCheck(run, 'fidelity', 0, 1, makeFidelityVerdict(first.sha256), { sha256: first.sha256, draftRevision: 0, inventoryRevision: 0 });

    const mutated = makeFidelityBuilt(`${first.bytes} `);
    expect(mutated.sha256).not.toBe(first.sha256);
    const check = await unchangedPacketVerdict(opened, { kind: 'fidelity', built: mutated }, { sources: SOURCES, now: () => NOW });
    expect(check.unchanged).toBe(false);
  });

  it('does not cross-carry verdicts across different review kinds', async () => {
    const { run, opened } = makeRunDir();
    const fid = makeFidelityBuilt();
    writeSessionAndLaunch(run, 'fidelity', 1);
    writeVerdictAndCheck(run, 'fidelity', 0, 1, makeFidelityVerdict(fid.sha256), { sha256: fid.sha256, draftRevision: 0, inventoryRevision: 0 });

    // Valid fidelity verdict must never stop a design check.
    const design = buildDesignPacket({ run, runId: RUN_ID, pinnedRevision: COMMIT, audience: 'an operator', files: makeSiteFiles() });
    if (!design.ok) throw new Error(design.reason);
    expect((await unchangedPacketVerdict(opened, { kind: 'design', built: design }, { sources: SOURCES, now: () => NOW })).unchanged).toBe(false);

    // Even if a check record with kind='fidelity' is planted at design-verdict-0.json, check['kind'] !== 'design' rejects it.
    writeSessionAndLaunch(run, 'design', 1);
    writeVerdictAndCheck(run, 'design', 0, 1, {
      schemaVersion: 'polaris-dossier-local-design-verdict-v1',
      pinnedRevision: COMMIT, packetSha256: design.sha256, sessionId: 'design-1',
      pageReview: [{ page: 'index.html', verdict: 'acceptable', reason: 'Ok.' }], findings: [], readiness: 'ready',
    }, { sha256: design.sha256, site: 0 }, 'validated', 'fidelity');
    expect((await unchangedPacketVerdict(opened, { kind: 'design', built: design }, { sources: SOURCES, now: () => NOW })).unchanged).toBe(false);
  });

  it('refuses carry-forward when prior round is missing, refused, tampered, unlaunched, superseded by a newer session, or followed by another delivery', async () => {
    const built = makeFidelityBuilt();
    const subject: BuiltReviewPacket = { kind: 'fidelity', built };

    // 1. No verdict yet (only session exists)
    {
      const { run, opened } = makeRunDir();
      writeSessionAndLaunch(run, 'fidelity', 1);
      expect((await unchangedPacketVerdict(opened, subject, { sources: SOURCES, now: () => NOW })).unchanged).toBe(false);
    }

    // 2. Prior verdict failed validation (outcome: 'refused')
    {
      const { run, opened } = makeRunDir();
      writeSessionAndLaunch(run, 'fidelity', 1);
      writeVerdictAndCheck(run, 'fidelity', 0, 1, makeFidelityVerdict(built.sha256), { sha256: built.sha256, draftRevision: 0, inventoryRevision: 0 }, 'refused');
      expect((await unchangedPacketVerdict(opened, subject, { sources: SOURCES, now: () => NOW })).unchanged).toBe(false);
    }

    // 3. Check record missing packet.sha256
    {
      const { run, opened } = makeRunDir();
      writeSessionAndLaunch(run, 'fidelity', 1);
      writeVerdictAndCheck(run, 'fidelity', 0, 1, makeFidelityVerdict(built.sha256), { draftRevision: 0, inventoryRevision: 0 });
      expect((await unchangedPacketVerdict(opened, subject, { sources: SOURCES, now: () => NOW })).unchanged).toBe(false);
    }

    // 4. Frozen verdict bytes altered after check
    {
      const { run, opened } = makeRunDir();
      writeSessionAndLaunch(run, 'fidelity', 1);
      writeVerdictAndCheck(run, 'fidelity', 0, 1, makeFidelityVerdict(built.sha256), { sha256: built.sha256, draftRevision: 0, inventoryRevision: 0 });
      fs.appendFileSync(path.join(run, RUN_LAYOUT.reviews, 'fidelity-verdict-0.json'), ' ');
      expect((await unchangedPacketVerdict(opened, subject, { sources: SOURCES, now: () => NOW })).unchanged).toBe(false);
    }

    // 5. Missing launch-form record
    {
      const { run, opened } = makeRunDir();
      writeSessionAndLaunch(run, 'fidelity', 1, { skipLaunch: true });
      writeVerdictAndCheck(run, 'fidelity', 0, 1, makeFidelityVerdict(built.sha256), { sha256: built.sha256, draftRevision: 0, inventoryRevision: 0 });
      expect((await unchangedPacketVerdict(opened, subject, { sources: SOURCES, now: () => NOW })).unchanged).toBe(false);
    }

    // 6. Newer session handed over after standing verdict's session
    {
      const { run, opened } = makeRunDir();
      writeSessionAndLaunch(run, 'fidelity', 1);
      writeVerdictAndCheck(run, 'fidelity', 0, 1, makeFidelityVerdict(built.sha256), { sha256: built.sha256, draftRevision: 0, inventoryRevision: 0 });
      writeSessionAndLaunch(run, 'fidelity', 2);
      expect((await unchangedPacketVerdict(opened, subject, { sources: SOURCES, now: () => NOW })).unchanged).toBe(false);
    }

    // 7. Waiting session has a later delivery for a different packet digest or an unreadable delivery record
    {
      const { run, opened } = makeRunDir();
      writeSessionAndLaunch(run, 'fidelity', 1);
      writeVerdictAndCheck(run, 'fidelity', 0, 1, makeFidelityVerdict(built.sha256), { sha256: built.sha256, draftRevision: 0, inventoryRevision: 0 });
      expect((await unchangedPacketVerdict(opened, subject, {
        sources: SOURCES, now: () => NOW, latestDelivery: { state: 'recorded', round: 2, packetSha256: 'f'.repeat(64) },
      })).unchanged).toBe(false);
      expect((await unchangedPacketVerdict(opened, subject, {
        sources: SOURCES, now: () => NOW, latestDelivery: { state: 'unreadable', round: 2 },
      })).unchanged).toBe(false);
    }
  });

  it('works identically for design and newcomer packets and detects 1-byte page mutations outside the review-status region', async () => {
    const { run, opened } = makeRunDir();
    const design1 = buildDesignPacket({ run, runId: RUN_ID, pinnedRevision: COMMIT, audience: 'an operator', files: makeSiteFiles('Kestrel overview.') });
    if (!design1.ok) throw new Error(design1.reason);
    writeSessionAndLaunch(run, 'design', 1);
    writeVerdictAndCheck(run, 'design', 0, 1, {
      schemaVersion: 'polaris-dossier-local-design-verdict-v1',
      pinnedRevision: COMMIT, packetSha256: design1.sha256, sessionId: 'design-reviewer-1',
      pageReview: [{ page: 'index.html', verdict: 'acceptable', reason: 'Clean.' }], findings: [], readiness: 'ready',
    }, { sha256: design1.sha256, site: 0 });

    // Region-only change keeps the exact design digest -> unchanged.
    const sameOutside = makeSiteFiles('Kestrel overview.');
    sameOutside.set('index.html', sameOutside.get('index.html')!.replace('>status<', '>updated status region<'));
    const design2 = buildDesignPacket({ run, runId: RUN_ID, pinnedRevision: COMMIT, audience: 'an operator', files: sameOutside });
    if (!design2.ok) throw new Error(design2.reason);
    expect(design2.sha256).toBe(design1.sha256);
    const designStop = await unchangedPacketVerdict(opened, { kind: 'design', built: design2 }, { sources: SOURCES, now: () => NOW });
    expect(designStop).toMatchObject({ unchanged: true, recordLine: UNCHANGED_PACKET_RECORD_LINE, previous: { kind: 'design', number: 0, session: 1, readiness: 'ready', blocking: false } });

    // 1-byte change outside the region -> dispatches.
    const designMutated = buildDesignPacket({ run, runId: RUN_ID, pinnedRevision: COMMIT, audience: 'an operator', files: makeSiteFiles('Kestrel overview!') });
    if (!designMutated.ok) throw new Error(designMutated.reason);
    expect(designMutated.sha256).not.toBe(design1.sha256);
    expect((await unchangedPacketVerdict(opened, { kind: 'design', built: designMutated }, { sources: SOURCES, now: () => NOW })).unchanged).toBe(false);

    // Newcomer probe: equal packet stops, 1-byte change dispatches.
    const newcomer1 = buildNewcomerPacket({ run, runId: RUN_ID, pinnedRevision: COMMIT, files: makeSiteFiles('Kestrel overview.') });
    if (!newcomer1.ok) throw new Error(newcomer1.reason);
    writeSessionAndLaunch(run, 'newcomer', 1);
    writeVerdictAndCheck(run, 'newcomer', 0, 1, {
      schema: NEWCOMER_ANSWERS_SCHEMA,
      packetSha256: newcomer1.sha256,
      sessionId: 'newcomer-reader-1',
      answers: newcomerQuestions().map((q) => ({ questionId: q.id, kind: 'cannot-answer', reason: 'Not stated.', attemptedPaths: ['index.html'] })),
    }, { sha256: newcomer1.sha256, site: 0 });
    const newcomerStop = await unchangedPacketVerdict(opened, { kind: 'newcomer', built: newcomer1 }, { sources: SOURCES, now: () => NOW });
    expect(newcomerStop).toMatchObject({ unchanged: true, recordLine: UNCHANGED_PACKET_RECORD_LINE, previous: { kind: 'newcomer', number: 0, session: 1, readiness: null, blocking: null } });

    const newcomerMutated = buildNewcomerPacket({ run, runId: RUN_ID, pinnedRevision: COMMIT, files: makeSiteFiles('Kestrel overview!') });
    if (!newcomerMutated.ok) throw new Error(newcomerMutated.reason);
    expect((await unchangedPacketVerdict(opened, { kind: 'newcomer', built: newcomerMutated }, { sources: SOURCES, now: () => NOW })).unchanged).toBe(false);
  });

  it('fails closed in latestDeliveryRecord on wrong format or non-safe-integer round filenames', () => {
    const { run } = makeRunDir();
    const digest = 'c'.repeat(64);
    const reviews = path.join(run, RUN_LAYOUT.reviews);
    fs.writeFileSync(path.join(reviews, 'fidelity-session-1.delivery-1.json'), JSON.stringify({
      format: DELIVERY_FORMAT, round: 1, packetSha256: digest,
    }));
    expect(latestDeliveryRecord(run, 'fidelity', 1)).toEqual({ state: 'recorded', round: 1, packetSha256: digest });

    // Wrong format on a later delivery fails closed as unreadable instead of falling back to round 1.
    fs.writeFileSync(path.join(reviews, 'fidelity-session-1.delivery-2.json'), JSON.stringify({
      format: 'polaris-dossier-delivery/999', round: 2, packetSha256: digest,
    }));
    expect(latestDeliveryRecord(run, 'fidelity', 1)).toEqual({ state: 'unreadable', round: 2 });

    // Non-safe-integer round filename fails closed as unreadable.
    const huge = '999999999999999999999';
    fs.writeFileSync(path.join(reviews, `fidelity-session-1.delivery-${huge}.json`), JSON.stringify({
      format: DELIVERY_FORMAT, round: Number(huge), packetSha256: digest,
    }));
    const hugeResult = latestDeliveryRecord(run, 'fidelity', 1);
    expect(hugeResult.state).toBe('unreadable');
  });
});

describe('polaris supervisor unchanged-packet helpers (syzygy-5dhm.31)', () => {
  const digest = 'a'.repeat(64);
  const validStepDoc = (kind: 'fidelity' | 'design'): Record<string, unknown> => ({
    command: 'session-prompt',
    outcome: 'unchanged',
    role: 'review',
    kind,
    dispatched: false,
    packetSha256: digest,
    packet: kind === 'fidelity'
      ? { sha256: digest, draftRevision: 2, inventoryRevision: 1 }
      : { sha256: digest, site: 1 },
    recordLine: UNCHANGED_PACKET_RECORD_LINE,
    previousVerdict: { number: 2, session: 1, round: 3, packetSha256: digest },
  });

  it('extracts carried provenance and packet-bound subject key only from a well-formed unchanged report of the matching review kind', () => {
    const carriedDesign = unchangedFromStep(validStepDoc('design'), 'design');
    expect(carriedDesign).toEqual({
      kind: 'design', subjectKey: '1', site: 1, verdictNumber: 2, session: 1, round: 3, packetSha256: digest, recordLine: 'unchanged, previous verdict stands',
    });
    expect(formatUnchangedEvent('design', 'site 1', carriedDesign!)).toBe(
      `design review for site 1: unchanged, previous verdict stands (verdict 2, session 1, packet ${digest.slice(0, 12)})`,
    );

    const carriedFidelity = unchangedFromStep(validStepDoc('fidelity'), 'fidelity');
    expect(carriedFidelity).toEqual({
      kind: 'fidelity', subjectKey: '2/1', draftRevision: 2, inventoryRevision: 1,
      verdictNumber: 2, session: 1, round: 3, packetSha256: digest, recordLine: 'unchanged, previous verdict stands',
    });

    // Rejects wrong kind, dispatched !== false, wrong recordLine, mismatched/missing packet, non-unchanged outcome, bad numbers.
    expect(unchangedFromStep(validStepDoc('fidelity'), 'design')).toBeNull();
    expect(unchangedFromStep({ ...validStepDoc('design'), dispatched: true }, 'design')).toBeNull();
    expect(unchangedFromStep({ ...validStepDoc('design'), recordLine: 'other' }, 'design')).toBeNull();
    expect(unchangedFromStep({ ...validStepDoc('design'), outcome: 'delivered' }, 'design')).toBeNull();
    expect(unchangedFromStep({ ...validStepDoc('design'), packet: undefined }, 'design')).toBeNull();
    expect(unchangedFromStep({ ...validStepDoc('design'), packet: { sha256: 'b'.repeat(64), site: 1 } }, 'design')).toBeNull();
    expect(unchangedFromStep({ ...validStepDoc('design'), packet: { sha256: digest, site: -1 } }, 'design')).toBeNull();
    expect(unchangedFromStep({ ...validStepDoc('fidelity'), packet: { sha256: digest, draftRevision: 2 } }, 'fidelity')).toBeNull();
    expect(unchangedFromStep({ ...validStepDoc('design'), previousVerdict: { number: 2, session: 1, round: 3, packetSha256: 'b'.repeat(64) } }, 'design')).toBeNull();
    expect(unchangedFromStep({ ...validStepDoc('design'), previousVerdict: { number: -1, session: 1, round: 3, packetSha256: digest } }, 'design')).toBeNull();
    expect(unchangedFromStep({ ...validStepDoc('design'), previousVerdict: { number: 2, session: 0, round: 3, packetSha256: digest } }, 'design')).toBeNull();
    expect(unchangedFromStep(null, 'design')).toBeNull();
  });

  it('resolves carried ready and blocking verdicts only when exact packet digest and verdict number still match, and fails closed on malformed persisted state', () => {
    const state: Pick<SupervisorState, 'unchangedReviews'> = {};
    const carriedDesign = unchangedFromStep(validStepDoc('design'), 'design')!;
    recordUnchangedDispatch(state, 'design', carriedDesign.subjectKey, carriedDesign);

    const designCheck = { n: 2, doc: { kind: 'design', outcome: 'validated', packet: { site: 0, sha256: digest }, readiness: { blocking: false } } };
    expect(supervisorVerdictState('design', designCheck, { site: 0 }, state.unchangedReviews)).toEqual({ state: 'ready', carried: false });
    expect(supervisorVerdictState('design', designCheck, { site: 1 }, state.unchangedReviews)).toEqual({ state: 'ready', carried: true });
    expect(supervisorVerdictState('design', designCheck, { site: 2 }, state.unchangedReviews)).toEqual({ state: 'none', carried: false });

    // Carried blocking verdict resolves to blocking.
    const blockingCheck = { n: 2, doc: { kind: 'design', outcome: 'validated', packet: { site: 0, sha256: digest }, readiness: { blocking: true } } };
    expect(supervisorVerdictState('design', blockingCheck, { site: 1 }, state.unchangedReviews)).toEqual({ state: 'blocking', carried: true });

    // Refused check, different verdict number, or 1-hex-char digest change refuses carry-forward.
    expect(supervisorVerdictState('design', { ...designCheck, doc: { ...designCheck.doc, outcome: 'refused' } }, { site: 1 }, state.unchangedReviews)).toEqual({ state: 'none', carried: false });
    expect(supervisorVerdictState('design', { ...designCheck, n: 3 }, { site: 1 }, state.unchangedReviews)).toEqual({ state: 'none', carried: false });
    expect(supervisorVerdictState('design', { ...designCheck, doc: { ...designCheck.doc, packet: { site: 0, sha256: `${'a'.repeat(63)}b` } } }, { site: 1 }, state.unchangedReviews)).toEqual({ state: 'none', carried: false });
    expect(supervisorVerdictState('design', { ...designCheck, doc: { ...designCheck.doc, kind: 'fidelity' } }, { site: 1 }, state.unchangedReviews)).toEqual({ state: 'none', carried: false });

    // Malformed / null persisted unchangedReviews entries fail closed to none without throwing.
    expect(supervisorVerdictState('design', designCheck, { site: 1 }, null as unknown as SupervisorState['unchangedReviews'])).toEqual({ state: 'none', carried: false });
    expect(supervisorVerdictState('design', designCheck, { site: 1 }, { design: null as unknown as Record<string, never> })).toEqual({ state: 'none', carried: false });
    expect(supervisorVerdictState('design', designCheck, { site: 1 }, { design: { '1': null as unknown as never } })).toEqual({ state: 'none', carried: false });
    expect(supervisorVerdictState('design', designCheck, { site: 1 }, { design: { '1': 'corrupt' as unknown as never } })).toEqual({ state: 'none', carried: false });
  });

  it('keeps stepMeasures clean when steps.jsonl records an unchanged-packet stop', () => {
    const row = (step: string, minute: number, extra: Record<string, unknown>): string => JSON.stringify({
      format: 'polaris-dossier-step/1', step, at: `2026-12-07T12:${String(minute).padStart(2, '0')}:00.000Z`, ...extra,
    });
    const measures = stepMeasures({
      state: 'read',
      lines: [
        row('brief', 0, { outcome: 'issued' }),
        row('session-prompt', 1, { outcome: 'delivered', role: 'review', kind: 'design', session: 1, round: 1, packetSha256: digest }),
        row('review-check', 3, { outcome: 'validated', kind: 'design', number: 0, problems: 0 }),
        row('session-prompt', 4, {
          outcome: 'unchanged', role: 'review', kind: 'design', packetSha256: digest,
          previousVerdictNumber: 0, previousSession: 1, previousRound: 1, recordLine: UNCHANGED_PACKET_RECORD_LINE,
        }),
      ],
    }, Date.UTC(2026, 11, 7, 12, 5, 0));
    expect(measures.label).toBe('Inferred');
    if (measures.label !== 'Inferred') throw new Error('expected Inferred measures');
    expect(measures.rows).toEqual({ retained: 4, rejected: 0, omitted: 0 });
    expect(measures.reviewRounds.design).toEqual({ state: 'counted', opened: 1, paired: 1, unfinished: 0, pairedMs: { state: 'measured', ms: 120_000 } });
  });
});
