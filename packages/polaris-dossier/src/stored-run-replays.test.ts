import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { encodeCanonicalJson } from '@syzygy/polaris-generation-core/live';
import { sha256 } from '@syzygy/support';
import { tempDir } from '@syzygy/test-kit';
import { COVERAGE_RULE } from './inventory-coverage.js';
import { FIDELITY_DELTA_PACKET_FORMAT, FULL_REVIEW_CADENCE } from './fidelity-delta.js';
import { FIDELITY_PACKET_FORMAT, type PacketSpan } from './review-model.js';
import { fidelityCriteriaOf } from './review-packet.js';
import { REPLAY_FORMAT, runStoredRunReplays } from './stored-run-replays.js';

// syzygy-5dhm.128 (R27 S2 — the (c) and (d) replays using the real check and packet code):
// Hermetic fixture unit tests asserting exact literal recall, noise, rounds saved, bytes saved,
// carried vs reviewed counts, third-round full, inventory-changed fallback, Unknown disclosures,
// directory safety (never opening .agents/.sessions/symlinks), and SEC-5/Rule-11 output hygiene.

const PIN = 'a'.repeat(40);
const POLICY = Object.freeze({
  policyId: 'fixture-policy',
  policyVersion: '1.0.0',
  sha256: 'b'.repeat(64),
});
const CANONICAL_LIMITS = Object.freeze({ maxBytes: 16 * 1024 * 1024, maxNodes: 1_000_000, maxDepth: 64 });

const RUN_A = 'run-11111111111111111111111111111111';
const RUN_B = 'run-22222222222222222222222222222222';
const RUN_UNKNOWN_EMPTY = 'run-33333333333333333333333333333333';
const RUN_UNKNOWN_NO_VERDICT = 'run-44444444444444444444444444444444';
const RUN_UNKNOWN_TAMPERED = 'run-55555555555555555555555555555555';
const RUN_UNKNOWN_V2_PACKET = 'run-66666666666666666666666666666666';
const RUN_SYMLINK = 'run-77777777777777777777777777777777';

const SENTINEL_SECRET_PATH = 'src/private-engine/secret-alpha.c';
const SENTINEL_CLAIM_TEXT = 'SENTINEL_PROSE_NEVER_LEAKED_TO_REPLAY_OUTPUT';

function writeJson(file: string, value: unknown): { readonly bytes: string; readonly sha256: string } {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const bytes = `${JSON.stringify(value, null, 2)}\n`;
  fs.writeFileSync(file, bytes, 'utf8');
  return { bytes, sha256: sha256(bytes) };
}

function makeDraft(opts: {
  readonly schemaVersion?: string;
  readonly introText?: string;
  readonly p1Text?: string;
  readonly p2Text?: string;
  readonly omissions?: readonly { readonly entryId: string; readonly reason: string }[];
}): Record<string, unknown> {
  return {
    schemaVersion: opts.schemaVersion ?? 'polaris-dossier-local-draft-v5',
    pinnedRevision: PIN,
    sessionId: 'author-1',
    title: 'Fixture Dossier',
    introduction: {
      id: 'intro',
      label: 'observed',
      basis: 'source',
      text: opts.introText ?? `Intro covers alpha (${SENTINEL_CLAIM_TEXT}).`,
      citations: [{ id: 'c-intro', path: SENTINEL_SECRET_PATH, startLine: 1, endLine: 5 }],
      quotations: [],
    },
    sections: [
      {
        id: 'sec-1',
        title: 'Core',
        paragraphs: [
          {
            id: 'p1',
            label: 'observed',
            basis: 'source',
            text: opts.p1Text ?? 'Names src/beta.c directly in prose.',
            citations: [{ id: 'c-p1', path: 'src/core.c', startLine: 10, endLine: 20 }],
            quotations: [],
            children: [],
          },
          {
            id: 'p2',
            label: 'observed',
            basis: 'source',
            text: opts.p2Text ?? 'Gamma subsystem handles persistence.',
            citations: [{ id: 'c-p2', path: 'src/gamma.c', startLine: 1, endLine: 10 }],
            quotations: [],
            children: [],
          },
        ],
      },
    ],
    diagrams: [],
    deepDives: [],
    unresolved: [],
    ...(opts.omissions === undefined ? {} : { inventoryOmissions: opts.omissions }),
  };
}

function makeInventory(entries: readonly { readonly id: string; readonly path: string; readonly start: number; readonly end: number; readonly statement?: string }[]): Record<string, unknown> {
  return {
    schemaVersion: 'polaris-dossier-inventory-v1',
    pinnedRevision: PIN,
    sessionId: 'inventory-1',
    entries: entries.map((e, i) => ({
      id: e.id,
      kind: 'subsystem',
      statement: e.statement ?? `Statement for ${e.id} (${SENTINEL_CLAIM_TEXT})`,
      citations: [{ id: `inv-c-${i + 1}`, path: e.path, startLine: e.start, endLine: e.end }],
    })),
  };
}

function makeSpans(draftDoc: Record<string, unknown>, invDoc: Record<string, unknown>): PacketSpan[] {
  const spans: PacketSpan[] = [];
  const add = (subject: 'draft' | 'inventory', citationId: string, filePath: string, startLine: number, endLine: number, filler: string) => {
    const existing = spans.find((s) => s.path === filePath && s.startLine === startLine && s.endLine === endLine);
    if (existing !== undefined) {
      (existing.citedBy as { subject: 'draft' | 'inventory'; citationId: string }[]).push({ subject, citationId });
      return;
    }
    spans.push({
      id: `span-${spans.length + 1}`,
      path: filePath,
      startLine,
      endLine,
      objectId: 'c'.repeat(40),
      outcome: 'admitted',
      text: `${filler.repeat(40)}\n`,
      citedBy: [{ subject, citationId }],
    });
  };
  const intro = draftDoc['introduction'] as { citations: { id: string; path: string; startLine: number; endLine: number }[] };
  for (const c of intro.citations) add('draft', c.id, c.path, c.startLine, c.endLine, `intro:${c.path}:`);
  const sections = draftDoc['sections'] as { paragraphs: { citations: { id: string; path: string; startLine: number; endLine: number }[] }[] }[];
  for (const s of sections) {
    for (const p of s.paragraphs) {
      for (const c of p.citations) add('draft', c.id, c.path, c.startLine, c.endLine, `para:${c.path}:`);
    }
  }
  const entries = invDoc['entries'] as { citations: { id: string; path: string; startLine: number; endLine: number }[] }[];
  for (const e of entries) {
    for (const c of e.citations) add('inventory', c.id, c.path, c.startLine, c.endLine, `inv:${c.path}:`);
  }
  return spans;
}

function writeV1Packet(
  runDir: string,
  runId: string,
  draftRevision: number,
  inventoryRevision: number,
  draftDoc: Record<string, unknown>,
  invDoc: Record<string, unknown>,
): { readonly packetSha256: string; readonly fileBytes: number; readonly canonicalBytes: number; readonly spans: PacketSpan[] } {
  const spans = makeSpans(draftDoc, invDoc);
  const packetObj: Record<string, unknown> = {
    format: FIDELITY_PACKET_FORMAT,
    kind: 'fidelity',
    runId,
    pinnedRevision: PIN,
    draft: {
      revision: draftRevision,
      sha256: sha256(JSON.stringify(draftDoc)),
      omitted: ['discovery'],
      document: draftDoc,
    },
    inventory: {
      revision: inventoryRevision,
      sha256: sha256(JSON.stringify(invDoc)),
      coverage: { declaredBy: 'the inventory session', label: 'Inferred', basis: 'fixture' },
      document: invDoc,
    },
    spans,
    screeningPolicy: POLICY,
    criteria: fidelityCriteriaOf(runId, draftDoc),
    verdictSchema: { type: 'object' },
  };
  const bytes = `${JSON.stringify(packetObj, null, 2)}\n`;
  const digest = sha256(bytes);
  const packetPath = path.join(runDir, 'reviews', `fidelity-packet-${digest}`, 'packet.json');
  fs.mkdirSync(path.dirname(packetPath), { recursive: true });
  fs.writeFileSync(packetPath, bytes, 'utf8');
  return {
    packetSha256: digest,
    fileBytes: Buffer.byteLength(bytes, 'utf8'),
    canonicalBytes: Buffer.byteLength(encodeCanonicalJson(packetObj, CANONICAL_LIMITS), 'utf8'),
    spans,
  };
}

function writeVerdict(
  runDir: string,
  number: number,
  packetSha256: string,
  opts: {
    readonly blockSupport: readonly { readonly blockId: string; readonly verdict: string }[];
    readonly inventoryCoverage: readonly { readonly entryId: string; readonly disposition: string; readonly blockIds: readonly string[] }[];
    readonly inventoryAccuracy: readonly { readonly entryId: string; readonly accuracy: string }[];
    readonly findings?: readonly { readonly severity: 'blocking' | 'advisory'; readonly subject: string; readonly target: string; readonly message: string }[];
    readonly readiness?: 'ready' | 'not-ready';
  },
): string {
  const verdictObj = {
    schemaVersion: 'polaris-dossier-local-fidelity-verdict-v1',
    pinnedRevision: PIN,
    packetSha256,
    sessionId: `reviewer-${number}`,
    readiness: opts.readiness ?? 'not-ready',
    blockSupport: opts.blockSupport,
    inventoryCoverage: opts.inventoryCoverage,
    inventoryAccuracy: opts.inventoryAccuracy,
    findings: opts.findings ?? [],
  };
  const { sha256: verdictSha } = writeJson(path.join(runDir, 'reviews', `fidelity-verdict-${number}.json`), verdictObj);
  writeJson(path.join(runDir, 'reviews', 'checks', `fidelity-verdict-${number}.json`), {
    format: 'polaris-dossier-review-check/1',
    kind: 'fidelity',
    number,
    outcome: 'validated',
    packet: { sha256: packetSha256 },
    verdict: { sha256: verdictSha },
  });
  return verdictSha;
}

function writeDelivery(runDir: string, kind: 'fidelity' | 'design', session: number, round: number, packetSha256: string): void {
  writeJson(path.join(runDir, 'reviews', `${kind}-session-${session}.delivery-${round}.json`), {
    kind,
    session,
    round,
    packetSha256,
  });
}

describe('stored-run-replays (syzygy-5dhm.128, R27 S2)', () => {
  it('computes exact literal recall, noise, rounds saved, bytes saved, third-round full, inventory-changed fallback, Unknown disclosures, and directory/SEC-5 hygiene', () => {
    const stateRoot = tempDir('stored-run-replays-');

    // --- RUN_A: 5 inventory entries, 5 fidelity deliveries + 2 identical design deliveries ---
    const runADir = path.join(stateRoot, RUN_A);
    const invA1 = makeInventory([
      { id: 'e-1', path: SENTINEL_SECRET_PATH, start: 2, end: 4 }, // covered by overlapping citation -> represented
      { id: 'e-2', path: 'src/beta.c', start: 1, end: 5 },         // covered by path named in p1 prose -> represented
      { id: 'e-3', path: 'src/uncov-unsup.c', start: 1, end: 5 },  // uncovered -> reviewer unsupported (TP)
      { id: 'e-4', path: 'src/uncov-rep.c', start: 1, end: 5 },    // uncovered -> reviewer represented (noise!)
      { id: 'e-5', path: 'src/uncov-omit.c', start: 1, end: 5 },   // uncovered -> reviewer justified-omission
    ]);
    const draftA1 = makeDraft({});
    const pktA1 = writeV1Packet(runADir, RUN_A, 1, 1, draftA1, invA1);
    writeVerdict(runADir, 0, pktA1.packetSha256, {
      blockSupport: [
        { blockId: 'intro', verdict: 'supported' },
        { blockId: 'p1', verdict: 'supported' },
        { blockId: 'p2', verdict: 'supported' },
      ],
      inventoryCoverage: [
        { entryId: 'e-1', disposition: 'represented', blockIds: ['intro'] },
        { entryId: 'e-2', disposition: 'represented', blockIds: ['p1'] },
        { entryId: 'e-3', disposition: 'unsupported', blockIds: [] },
        { entryId: 'e-4', disposition: 'represented', blockIds: ['p2'] },
        { entryId: 'e-5', disposition: 'justified-omission', blockIds: [] },
      ],
      inventoryAccuracy: ['e-1', 'e-2', 'e-3', 'e-4', 'e-5'].map((entryId) => ({ entryId, accuracy: 'accurate' })),
      findings: [{ severity: 'blocking', subject: 'coverage', target: 'e-3', message: 'e-3 not covered' }],
    });

    // Delivery 1: first-round full
    writeDelivery(runADir, 'fidelity', 1, 1, pktA1.packetSha256);
    // Delivery 2: EXACT same packetSha256 as validated Delivery 1 -> unchanged-packet-stop!
    writeDelivery(runADir, 'fidelity', 1, 2, pktA1.packetSha256);

    // Delivery 3 (effective round 2): edit ONLY p2, same inventory rev 1 -> changed-blocks!
    // intro & p1 stay unchanged + supported -> carriedBlocks = 2, reviewBlocks = 1 (p2).
    // e-1 (covered by carried intro), e-2 (covered by carried p1), e-5 (justified-omission, unchanged) -> carriedInventoryEntries = 3!
    // e-3 (open-finding / unsupported) and e-4 (covering block p2 changed) -> openInventoryEntries = 2!
    const draftA2 = makeDraft({ p2Text: 'Gamma subsystem handles persistence and snapshots (edited).' });
    const pktA2 = writeV1Packet(runADir, RUN_A, 2, 1, draftA2, invA1);
    writeVerdict(runADir, 1, pktA2.packetSha256, {
      blockSupport: [
        { blockId: 'intro', verdict: 'supported' },
        { blockId: 'p1', verdict: 'supported' },
        { blockId: 'p2', verdict: 'supported' },
      ],
      inventoryCoverage: [
        { entryId: 'e-1', disposition: 'represented', blockIds: ['intro'] },
        { entryId: 'e-2', disposition: 'represented', blockIds: ['p1'] },
        { entryId: 'e-3', disposition: 'represented', blockIds: ['p2'] },
        { entryId: 'e-4', disposition: 'represented', blockIds: ['p2'] },
        { entryId: 'e-5', disposition: 'justified-omission', blockIds: [] },
      ],
      inventoryAccuracy: ['e-1', 'e-2', 'e-3', 'e-4', 'e-5'].map((entryId) => ({ entryId, accuracy: 'accurate' })),
      readiness: 'ready',
    });
    writeDelivery(runADir, 'fidelity', 1, 3, pktA2.packetSha256);

    // Delivery 4 (effective round 3): third-round-full forced!
    const draftA3 = makeDraft({ p2Text: 'Gamma subsystem handles persistence and snapshots (round 3).' });
    const pktA3 = writeV1Packet(runADir, RUN_A, 3, 1, draftA3, invA1);
    writeVerdict(runADir, 2, pktA3.packetSha256, {
      blockSupport: [
        { blockId: 'intro', verdict: 'supported' },
        { blockId: 'p1', verdict: 'supported' },
        { blockId: 'p2', verdict: 'supported' },
      ],
      inventoryCoverage: [
        { entryId: 'e-1', disposition: 'represented', blockIds: ['intro'] },
        { entryId: 'e-2', disposition: 'represented', blockIds: ['p1'] },
        { entryId: 'e-3', disposition: 'represented', blockIds: ['p2'] },
        { entryId: 'e-4', disposition: 'represented', blockIds: ['p2'] },
        { entryId: 'e-5', disposition: 'justified-omission', blockIds: [] },
      ],
      inventoryAccuracy: ['e-1', 'e-2', 'e-3', 'e-4', 'e-5'].map((entryId) => ({ entryId, accuracy: 'accurate' })),
      readiness: 'ready',
    });
    writeDelivery(runADir, 'fidelity', 1, 4, pktA3.packetSha256);

    // Delivery 5 (effective round 4): inventory revised (inv 1 -> inv 2) -> inventory-changed forced full!
    const invA2 = makeInventory([
      { id: 'e-1', path: SENTINEL_SECRET_PATH, start: 2, end: 4 },
      { id: 'e-2', path: 'src/beta.c', start: 1, end: 5 },
      { id: 'e-3', path: 'src/uncov-unsup.c', start: 1, end: 5 },
      { id: 'e-4', path: 'src/uncov-rep.c', start: 1, end: 5 },
      { id: 'e-5', path: 'src/uncov-omit.c', start: 1, end: 5, statement: 'Revised statement' },
    ]);
    const draftA4 = makeDraft({ p2Text: 'Gamma subsystem handles persistence and snapshots (round 4).' });
    const pktA4 = writeV1Packet(runADir, RUN_A, 4, 2, draftA4, invA2);
    writeVerdict(runADir, 3, pktA4.packetSha256, {
      blockSupport: [
        { blockId: 'intro', verdict: 'supported' },
        { blockId: 'p1', verdict: 'supported' },
        { blockId: 'p2', verdict: 'supported' },
      ],
      inventoryCoverage: [
        { entryId: 'e-1', disposition: 'represented', blockIds: ['intro'] },
        { entryId: 'e-2', disposition: 'represented', blockIds: ['p1'] },
        { entryId: 'e-3', disposition: 'represented', blockIds: ['p2'] },
        { entryId: 'e-4', disposition: 'represented', blockIds: ['p2'] },
        { entryId: 'e-5', disposition: 'justified-omission', blockIds: [] },
      ],
      inventoryAccuracy: ['e-1', 'e-2', 'e-3', 'e-4', 'e-5'].map((entryId) => ({ entryId, accuracy: 'accurate' })),
      readiness: 'ready',
    });
    writeDelivery(runADir, 'fidelity', 1, 5, pktA4.packetSha256);

    // Design deliveries: delivery 2 repeats delivery 1's validated packet -> 1 design unchanged-packet stop.
    const designSha = 'd'.repeat(64);
    writeJson(path.join(runADir, 'reviews', 'design-verdict-0.json'), { packetSha256: designSha, readiness: 'ready' });
    writeDelivery(runADir, 'design', 1, 1, designSha);
    writeDelivery(runADir, 'design', 1, 2, designSha);

    fs.writeFileSync(
      path.join(runADir, 'steps.jsonl'),
      [
        { step: 'review-check', kind: 'fidelity', number: 0, outcome: 'validated' },
        { step: 'review-check', kind: 'fidelity', number: 1, outcome: 'validated' },
        { step: 'review-check', kind: 'fidelity', number: 2, outcome: 'validated' },
        { step: 'review-check', kind: 'fidelity', number: 3, outcome: 'validated' },
        { step: 'review-check', kind: 'design', number: 0, outcome: 'validated' },
      ].map((row) => JSON.stringify(row)).join('\n') + '\n',
      'utf8',
    );

    // --- RUN_B: single-round run with 1 omitted entry + 1 missed unsupported (covered by path name, still marked unsupported) ---
    const runBDir = path.join(stateRoot, RUN_B);
    const invB1 = makeInventory([
      { id: 'b-1', path: 'src/beta.c', start: 1, end: 5 },       // covered by path name in p1 -> reviewer unsupported (FN!)
      { id: 'b-2', path: 'src/omitted.c', start: 1, end: 5 },    // in inventoryOmissions -> not listed
    ]);
    const draftB1 = makeDraft({ omissions: [{ entryId: 'b-2', reason: 'out of scope for operator' }] });
    const pktB1 = writeV1Packet(runBDir, RUN_B, 1, 1, draftB1, invB1);
    writeVerdict(runBDir, 0, pktB1.packetSha256, {
      blockSupport: [
        { blockId: 'intro', verdict: 'supported' },
        { blockId: 'p1', verdict: 'supported' },
        { blockId: 'p2', verdict: 'supported' },
      ],
      inventoryCoverage: [
        { entryId: 'b-1', disposition: 'unsupported', blockIds: [] },
        { entryId: 'b-2', disposition: 'justified-omission', blockIds: [] },
      ],
      inventoryAccuracy: [
        { entryId: 'b-1', accuracy: 'accurate' },
        { entryId: 'b-2', accuracy: 'accurate' },
      ],
    });
    fs.writeFileSync(
      path.join(runBDir, 'steps.jsonl'),
      `${JSON.stringify({ step: 'review-check', kind: 'fidelity', number: 0, outcome: 'validated' })}\n`,
      'utf8',
    );

    // --- Unknown runs (VIS-2) ---
    fs.mkdirSync(path.join(stateRoot, RUN_UNKNOWN_EMPTY), { recursive: true });

    fs.mkdirSync(path.join(stateRoot, RUN_UNKNOWN_NO_VERDICT), { recursive: true });
    fs.writeFileSync(path.join(stateRoot, RUN_UNKNOWN_NO_VERDICT, 'steps.jsonl'), `${JSON.stringify({ step: 'check', outcome: 'passed' })}\n`, 'utf8');

    // Tampered packet digest run
    const tamperedDir = path.join(stateRoot, RUN_UNKNOWN_TAMPERED);
    const fakeSha = 'e'.repeat(64);
    writeVerdict(tamperedDir, 0, fakeSha, { blockSupport: [], inventoryCoverage: [], inventoryAccuracy: [] });
    writeJson(path.join(tamperedDir, 'reviews', `fidelity-packet-${fakeSha}`, 'packet.json'), { format: FIDELITY_PACKET_FORMAT, tampered: true });
    writeDelivery(tamperedDir, 'fidelity', 1, 1, fakeSha);
    fs.writeFileSync(path.join(tamperedDir, 'steps.jsonl'), `${JSON.stringify({ step: 'review-check', kind: 'fidelity', number: 0, outcome: 'validated' })}\n`, 'utf8');

    // Non-v1 (already delta v2) packet run
    const v2Dir = path.join(stateRoot, RUN_UNKNOWN_V2_PACKET);
    const v2Bytes = `${JSON.stringify({ format: FIDELITY_DELTA_PACKET_FORMAT, kind: 'fidelity' }, null, 2)}\n`;
    const v2Sha = sha256(v2Bytes);
    fs.mkdirSync(path.join(v2Dir, 'reviews', `fidelity-packet-${v2Sha}`), { recursive: true });
    fs.writeFileSync(path.join(v2Dir, 'reviews', `fidelity-packet-${v2Sha}`, 'packet.json'), v2Bytes, 'utf8');
    writeVerdict(v2Dir, 0, v2Sha, { blockSupport: [], inventoryCoverage: [], inventoryAccuracy: [] });
    writeDelivery(v2Dir, 'fidelity', 1, 1, v2Sha);
    fs.writeFileSync(path.join(v2Dir, 'steps.jsonl'), `${JSON.stringify({ step: 'review-check', kind: 'fidelity', number: 0, outcome: 'validated' })}\n`, 'utf8');

    // --- Forbidden siblings & symlink that must NEVER be opened ---
    fs.mkdirSync(path.join(stateRoot, `${RUN_A}.agents`), { recursive: true });
    fs.writeFileSync(path.join(stateRoot, `${RUN_A}.agents`, 'secret.txt'), 'NEVER_READ_AGENTS', 'utf8');
    fs.mkdirSync(path.join(stateRoot, `${RUN_A}.sessions`), { recursive: true });
    fs.writeFileSync(path.join(stateRoot, `${RUN_A}.sessions`, 'secret.txt'), 'NEVER_READ_SESSIONS', 'utf8');
    fs.symlinkSync(runADir, path.join(stateRoot, RUN_SYMLINK));

    // --- Run Replay ---
    const result = runStoredRunReplays(stateRoot, { pinnedRunIds: [RUN_A] });

    expect(result.format).toBe(REPLAY_FORMAT);
    expect(result.coverageRule).toEqual(COVERAGE_RULE);
    expect(result.fullReviewCadence).toBe(FULL_REVIEW_CADENCE);

    // Symlink and .agents/.sessions must NEVER appear in runs or inputs
    expect(result.c_r4_replay.pooled.runIds).not.toContain(RUN_SYMLINK);
    expect(result.inputs.some((i) => i.name.includes('.agents') || i.name.includes('.sessions') || i.name.includes(RUN_SYMLINK))).toBe(false);

    // --- Replay (c) assertions ---
    const cA = result.c_r4_replay.runs.find((r) => r.runId === RUN_A)!;
    expect(cA.state).toBe('replayed');
    if (cA.state !== 'replayed') throw new Error('unreachable');
    expect(cA.entries).toBe(5);
    expect(cA.covered).toBe(2);
    expect(cA.omitted).toBe(0);
    expect(cA.listed).toBe(3);
    expect(cA.reviewer).toEqual({ unsupported: 1, represented: 3, 'justified-omission': 1, unresolved: 0, withheld: 0, noDisposition: 0 });
    expect(cA.listedBy).toEqual({ unsupported: 1, represented: 1, 'justified-omission': 1, unresolved: 0, withheld: 0, noDisposition: 0 });
    expect(cA.recall).toEqual({ numerator: 1, denominator: 1, rate: 1 });
    expect(cA.noiseRepresented).toEqual({ numerator: 1, denominator: 3, rate: 0.3333 });
    expect(cA.noiseNonUnsupported).toEqual({ numerator: 2, denominator: 3, rate: 0.6667 });

    const cB = result.c_r4_replay.runs.find((r) => r.runId === RUN_B)!;
    expect(cB.state).toBe('replayed');
    if (cB.state !== 'replayed') throw new Error('unreachable');
    expect(cB.entries).toBe(2);
    expect(cB.covered).toBe(1);
    expect(cB.omitted).toBe(1);
    expect(cB.listed).toBe(0);
    expect(cB.omissionRows).toBe(1);
    expect(cB.recall).toEqual({ numerator: 0, denominator: 1, rate: 0 });

    // Pooled Replay (c): RUN_A + RUN_B replayed, 4 unknown runs disclosed explicitly
    expect(result.c_r4_replay.pooled.replayedRuns).toBe(2);
    expect(result.c_r4_replay.pooled.unknownRuns).toBe(4);
    expect(result.c_r4_replay.pooled.unknownRunIds).toEqual([
      RUN_UNKNOWN_EMPTY, RUN_UNKNOWN_NO_VERDICT, RUN_UNKNOWN_TAMPERED, RUN_UNKNOWN_V2_PACKET,
    ]);
    expect(result.c_r4_replay.pooled.recall).toEqual({ numerator: 1, denominator: 2, rate: 0.5 });
    expect(result.c_r4_replay.pooled.noiseRepresented).toEqual({ numerator: 1, denominator: 3, rate: 0.3333 });
    expect(result.c_r4_replay.pooled.decisionRule.meetsDefaultStepCriteria).toBe(false);
    // Pinned population (RUN_A only)
    expect(result.c_r4_replay.pinned?.replayedRuns).toBe(1);
    expect(result.c_r4_replay.pinned?.recall).toEqual({ numerator: 1, denominator: 1, rate: 1 });

    // --- Replay (d) assertions ---
    const dA = result.d_r5_replay.runs.find((r) => r.runId === RUN_A)!;
    expect(dA.state).toBe('replayed');
    if (dA.state !== 'replayed') throw new Error('unreachable');
    expect(dA.sequenceBasis).toBe('deliveries');
    expect(dA.totalDeliveries).toBe(5);
    expect(dA.laterDeliveries).toBe(4);
    expect(dA.unchangedPacketStops).toBe(1);
    expect(dA.laterByReason).toEqual({
      'unchanged-packet-stop': 1,
      'first-round': 0,
      'third-round-full': 1,
      'requested-full': 0,
      'prior-verdict-unavailable': 0,
      'inventory-changed': 1,
      'changed-blocks': 1,
    });

    // Check every individual round of RUN_A
    const [r1, r2, r3, r4, r5] = dA.rounds;
    expect(r1?.state === 'replayed' && r1.mode === 'full' && r1.reason === 'first-round').toBe(true);

    // Delivery 2: unchanged-packet stop!
    expect(r2?.state).toBe('replayed');
    if (r2?.state !== 'replayed') throw new Error('unreachable');
    expect(r2.unchangedPacketStop).toBe(true);
    expect(r2.mode).toBe('stopped');
    expect(r2.reason).toBe('unchanged-packet-stop');
    expect(r2.blocks.reviewed).toBe(0);
    expect(r2.blocks.carried).toBe(3);
    expect(r2.bytes.replayedFile).toBe(0);
    expect(r2.bytes.savedVsRebuiltFullFile).toBe(r2.bytes.rebuiltFullFile);
    expect(r2.bytes.savedVsStoredFile).toBe(pktA1.fileBytes);

    // Delivery 3: changed-blocks!
    expect(r3?.state).toBe('replayed');
    if (r3?.state !== 'replayed') throw new Error('unreachable');
    expect(r3.effectiveRound).toBe(2);
    expect(r3.mode).toBe('changed-blocks');
    expect(r3.reason).toBe('changed-blocks');
    expect(r3.blocks).toEqual({
      total: 3,
      reviewed: 1,
      carried: 2,
      byReason: { new: 0, changed: 1, 'open-finding': 0, 'full-review': 0 },
    });
    expect(r3.inventoryEntries).toEqual({
      total: 5,
      open: 2,
      carried: 3,
      byReason: {
        new: 0, changed: 0, 'open-coverage': 0, 'open-accuracy': 0,
        'open-finding': 1, 'covering-block-changed': 1, 'omission-changed': 0, 'full-review': 0,
      },
    });
    expect(r3.spans.retained).toBeLessThan(r3.spans.total);
    expect(r3.bytes.replayedFile).toBeLessThan(r3.bytes.rebuiltFullFile);
    expect(r3.bytes.savedVsRebuiltFullFile).toBe(r3.bytes.rebuiltFullFile - r3.bytes.replayedFile);
    expect(r3.bytes.savedVsRebuiltFullCanonical).toBeGreaterThan(0);

    // Delivery 4: third-round-full!
    expect(r4?.state).toBe('replayed');
    if (r4?.state !== 'replayed') throw new Error('unreachable');
    expect(r4.effectiveRound).toBe(3);
    expect(r4.mode).toBe('full');
    expect(r4.reason).toBe('third-round-full');
    expect(r4.blocks.carried).toBe(0);
    expect(r4.bytes.savedVsRebuiltFullFile).toBe(0);

    // Delivery 5: inventory-changed forced full!
    expect(r5?.state).toBe('replayed');
    if (r5?.state !== 'replayed') throw new Error('unreachable');
    expect(r5.effectiveRound).toBe(4);
    expect(r5.mode).toBe('full');
    expect(r5.reason).toBe('inventory-changed');
    expect(r5.blocks.carried).toBe(0);
    expect(r5.bytes.savedVsRebuiltFullFile).toBe(0);

    // Design unchanged-packet stop counted!
    expect(dA.design).toEqual({
      deliveries: 2,
      laterDeliveries: 1,
      unchangedPacketStops: 1,
      sameAsPreviousDelivery: 1,
      unknownDeliveries: 0,
    });

    // RUN_B fell back to validated-verdicts sequence basis
    const dB = result.d_r5_replay.runs.find((r) => r.runId === RUN_B)!;
    expect(dB.state === 'replayed' && dB.sequenceBasis === 'validated-verdicts' && dB.totalDeliveries === 1).toBe(true);

    // Tampered & v2 runs disclose unknown deliveries explicitly (never zero-invented)
    const dTampered = result.d_r5_replay.runs.find((r) => r.runId === RUN_UNKNOWN_TAMPERED)!;
    expect(dTampered.state === 'replayed' && dTampered.unknownDeliveries === 1 && dTampered.replayedDeliveries === 0).toBe(true);
    const dV2 = result.d_r5_replay.runs.find((r) => r.runId === RUN_UNKNOWN_V2_PACKET)!;
    expect(dV2.state === 'replayed' && dV2.unknownDeliveries === 1 && dV2.replayedDeliveries === 0).toBe(true);

    // Pooled Replay (d) unknown runs & deliveries
    expect(result.d_r5_replay.pooled.unknownRuns).toBe(2);
    expect(result.d_r5_replay.pooled.unknownRunIds).toEqual([RUN_UNKNOWN_EMPTY, RUN_UNKNOWN_NO_VERDICT]);
    expect(result.d_r5_replay.pooled.fidelity.unknownDeliveries).toBe(2);
    expect(result.d_r5_replay.pooled.fidelity.unchangedPacketStops).toEqual({ numerator: 1, denominator: 4, rate: 0.25 });

    // SEC-5 & Rule-11 hygiene: no observed repository path, claim text, or local temp path leaked into the output JSON
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain(SENTINEL_SECRET_PATH);
    expect(serialized).not.toContain(SENTINEL_CLAIM_TEXT);
    expect(serialized).not.toContain('NEVER_READ_AGENTS');
    expect(serialized).not.toContain('NEVER_READ_SESSIONS');
    expect(serialized).not.toContain(stateRoot);
    expect(result.inputs.length).toBeGreaterThan(0);
    for (const input of result.inputs) {
      expect(input.sha256).toMatch(/^[0-9a-f]{64}$/u);
      expect(input.bytes).toBeGreaterThan(0);
    }
  });

  it('handles refused intermediate verdicts without advancing effectiveRound, does not trigger unchanged-packet stop across an intervening delivery, and throws on missing pinned runs', () => {
    const stateRoot = tempDir('stored-run-replays-refused-');
    const runDir = path.join(stateRoot, RUN_A);
    const inv1 = makeInventory([{ id: 'e-1', path: 'src/core.c', start: 10, end: 15 }]);
    const d1 = makeDraft({});
    const p1 = writeV1Packet(runDir, RUN_A, 1, 1, d1, inv1);
    writeVerdict(runDir, 0, p1.packetSha256, {
      blockSupport: [
        { blockId: 'intro', verdict: 'supported' },
        { blockId: 'p1', verdict: 'supported' },
        { blockId: 'p2', verdict: 'supported' },
      ],
      inventoryCoverage: [{ entryId: 'e-1', disposition: 'represented', blockIds: ['p1'] }],
      inventoryAccuracy: [{ entryId: 'e-1', accuracy: 'accurate' }],
      readiness: 'ready',
    });

    // Delivery 2: different draft revision whose verdict was REFUSED (no validated verdict in steps.jsonl)
    const d2 = makeDraft({ p2Text: 'Edited for refused delivery.' });
    const p2 = writeV1Packet(runDir, RUN_A, 2, 1, d2, inv1);

    // Delivery 3: repeats p1 AFTER the intervening refused delivery 2 -> must NOT trigger unchanged-packet stop!
    writeDelivery(runDir, 'fidelity', 1, 1, p1.packetSha256);
    writeDelivery(runDir, 'fidelity', 1, 2, p2.packetSha256);
    writeDelivery(runDir, 'fidelity', 1, 3, p1.packetSha256);

    fs.writeFileSync(
      path.join(runDir, 'steps.jsonl'),
      [
        { step: 'review-check', kind: 'fidelity', number: 0, outcome: 'validated' },
        { step: 'review-check', kind: 'fidelity', number: 1, outcome: 'refused' },
      ].map((row) => JSON.stringify(row)).join('\n') + '\n',
      'utf8',
    );

    const result = runStoredRunReplays(stateRoot);
    const dRun = result.d_r5_replay.runs[0]!;
    expect(dRun.state).toBe('replayed');
    if (dRun.state !== 'replayed') throw new Error('unreachable');
    expect(dRun.unchangedPacketStops).toBe(0);
    const [, round2, round3] = dRun.rounds;
    expect(round2?.state === 'replayed' && round2.effectiveRound === 2 && round2.verdictOutcome === 'refused-or-none' && round2.mode === 'changed-blocks').toBe(true);
    // Because round 2 was refused, history only holds round 1's pair (1/1), so repeating (1/1) sees empty priorHistory and does NOT trigger unchangedPacketStop.
    expect(round3?.state === 'replayed' && round3.unchangedPacketStop === false && round3.sameAsPreviousDelivery === false).toBe(true);

    // Missing pinned run fails closed.
    expect(() => runStoredRunReplays(stateRoot, { pinnedRunIds: [RUN_B] })).toThrow(/pinned run\(s\) absent/u);
  });

  it('rejects symlinked intermediate directories (reviews/ and fidelity-packet-<sha>/) and never records or reads their targets', () => {
    const stateRoot = tempDir('stored-run-replays-symlinks-');
    const agentsDir = path.join(stateRoot, `${RUN_A}.agents`);
    const inv1 = makeInventory([{ id: 'e-1', path: 'src/core.c', start: 10, end: 15 }]);
    const d1 = makeDraft({});
    // Plant valid-looking packet & verdict inside `.agents` so any symlink traversal would succeed if unguarded.
    const pkt = writeV1Packet(agentsDir, RUN_A, 1, 1, d1, inv1);
    writeVerdict(agentsDir, 0, pkt.packetSha256, {
      blockSupport: [
        { blockId: 'intro', verdict: 'supported' },
        { blockId: 'p1', verdict: 'supported' },
        { blockId: 'p2', verdict: 'supported' },
      ],
      inventoryCoverage: [{ entryId: 'e-1', disposition: 'represented', blockIds: ['p1'] }],
      inventoryAccuracy: [{ entryId: 'e-1', accuracy: 'accurate' }],
      readiness: 'ready',
    });
    writeDelivery(agentsDir, 'fidelity', 1, 1, pkt.packetSha256);

    // Run 1: `reviews` itself is a symlink to `../run-a.agents/reviews`
    const run1Dir = path.join(stateRoot, RUN_A);
    fs.mkdirSync(run1Dir, { recursive: true });
    fs.symlinkSync(path.join(agentsDir, 'reviews'), path.join(run1Dir, 'reviews'));
    fs.writeFileSync(
      path.join(run1Dir, 'steps.jsonl'),
      `${JSON.stringify({ step: 'review-check', kind: 'fidelity', number: 0, outcome: 'validated' })}\n`,
      'utf8',
    );

    // Run 2: real `reviews/` directory, but `reviews/fidelity-packet-<sha>` is a symlink into `.agents`
    const run2Dir = path.join(stateRoot, RUN_B);
    writeVerdict(run2Dir, 0, pkt.packetSha256, {
      blockSupport: [
        { blockId: 'intro', verdict: 'supported' },
        { blockId: 'p1', verdict: 'supported' },
        { blockId: 'p2', verdict: 'supported' },
      ],
      inventoryCoverage: [{ entryId: 'e-1', disposition: 'represented', blockIds: ['p1'] }],
      inventoryAccuracy: [{ entryId: 'e-1', accuracy: 'accurate' }],
      readiness: 'ready',
    });
    writeDelivery(run2Dir, 'fidelity', 1, 1, pkt.packetSha256);
    fs.symlinkSync(
      path.join(agentsDir, 'reviews', `fidelity-packet-${pkt.packetSha256}`),
      path.join(run2Dir, 'reviews', `fidelity-packet-${pkt.packetSha256}`),
    );
    fs.writeFileSync(
      path.join(run2Dir, 'steps.jsonl'),
      `${JSON.stringify({ step: 'review-check', kind: 'fidelity', number: 0, outcome: 'validated' })}\n`,
      'utf8',
    );

    const result = runStoredRunReplays(stateRoot);
    const c1 = result.c_r4_replay.runs.find((r) => r.runId === RUN_A)!;
    const c2 = result.c_r4_replay.runs.find((r) => r.runId === RUN_B)!;
    expect(c1.state).toBe('unknown');
    expect(c2.state).toBe('unknown');

    const d1Run = result.d_r5_replay.runs.find((r) => r.runId === RUN_A)!;
    expect(d1Run.state).toBe('unknown');
    const d2Run = result.d_r5_replay.runs.find((r) => r.runId === RUN_B)!;
    expect(d2Run.state).toBe('replayed');
    if (d2Run.state !== 'replayed') throw new Error('unreachable');
    expect(d2Run.unknownDeliveries).toBe(1);
    expect(d2Run.replayedDeliveries).toBe(0);
    expect(d2Run.rounds[0]?.state).toBe('unknown');

    // Neither packet.json nor any file under symlinked reviews/ entered inputs.
    expect(result.inputs.some((i) => i.name.includes('packet.json'))).toBe(false);
    expect(result.inputs.some((i) => i.name.startsWith(`${RUN_A}/reviews/`))).toBe(false);
    expect(result.inputs.some((i) => i.name.includes('.agents'))).toBe(false);
  });

  it('does not look ahead to future validated verdicts on retry-after-refusal (P1 refused -> P1 validated) and refuses unchangedPacketStop across session changes', () => {
    const stateRoot = tempDir('stored-run-replays-chronology-');
    const inv1 = makeInventory([{ id: 'e-1', path: 'src/core.c', start: 10, end: 15 }]);
    const d1 = makeDraft({});

    // --- RUN_A: retry-after-refusal WITH steps.jsonl session-prompt + timestamps (P1 refused -> P1 validated) ---
    const runADir = path.join(stateRoot, RUN_A);
    const pktA = writeV1Packet(runADir, RUN_A, 1, 1, d1, inv1);
    writeJson(path.join(runADir, 'reviews', 'fidelity-session-1.delivery-1.json'), {
      kind: 'fidelity', session: 1, round: 1, packetSha256: pktA.packetSha256, deliveredAt: '2026-12-01T10:00:00.000Z',
    });
    writeJson(path.join(runADir, 'reviews', 'checks', 'fidelity-verdict-0.json'), {
      format: 'polaris-dossier-review-check/1', kind: 'fidelity', number: 0, outcome: 'refused',
      checkedAt: '2026-12-01T10:05:00.000Z', session: { number: 1 }, packet: { sha256: pktA.packetSha256 },
    });
    writeJson(path.join(runADir, 'reviews', 'fidelity-session-1.delivery-2.json'), {
      kind: 'fidelity', session: 1, round: 2, packetSha256: pktA.packetSha256, deliveredAt: '2026-12-01T10:10:00.000Z',
    });
    const v1Sha = writeVerdict(runADir, 1, pktA.packetSha256, {
      blockSupport: [
        { blockId: 'intro', verdict: 'supported' },
        { blockId: 'p1', verdict: 'supported' },
        { blockId: 'p2', verdict: 'supported' },
      ],
      inventoryCoverage: [{ entryId: 'e-1', disposition: 'represented', blockIds: ['p1'] }],
      inventoryAccuracy: [{ entryId: 'e-1', accuracy: 'accurate' }],
      readiness: 'ready',
    });
    writeJson(path.join(runADir, 'reviews', 'checks', 'fidelity-verdict-1.json'), {
      format: 'polaris-dossier-review-check/1', kind: 'fidelity', number: 1, outcome: 'validated',
      checkedAt: '2026-12-01T10:15:00.000Z', session: { number: 1 },
      packet: { sha256: pktA.packetSha256 }, verdict: { sha256: v1Sha },
    });
    fs.writeFileSync(
      path.join(runADir, 'steps.jsonl'),
      [
        { step: 'session-prompt', kind: 'fidelity', outcome: 'delivered', session: 1, round: 1, at: '2026-12-01T10:00:00.000Z' },
        { step: 'review-check', kind: 'fidelity', number: 0, outcome: 'refused', at: '2026-12-01T10:05:00.000Z' },
        { step: 'session-prompt', kind: 'fidelity', outcome: 'delivered', session: 1, round: 2, at: '2026-12-01T10:10:00.000Z' },
        { step: 'review-check', kind: 'fidelity', number: 1, outcome: 'validated', at: '2026-12-01T10:15:00.000Z' },
      ].map((row) => JSON.stringify(row)).join('\n') + '\n',
      'utf8',
    );

    // --- RUN_B: retry-after-refusal WITHOUT timestamps or session-prompt rows (tests monotonic fallback) ---
    const runBDir = path.join(stateRoot, RUN_B);
    const pktB = writeV1Packet(runBDir, RUN_B, 1, 1, d1, inv1);
    writeDelivery(runBDir, 'fidelity', 1, 1, pktB.packetSha256);
    writeDelivery(runBDir, 'fidelity', 1, 2, pktB.packetSha256);
    writeJson(path.join(runBDir, 'reviews', 'checks', 'fidelity-verdict-0.json'), {
      format: 'polaris-dossier-review-check/1', kind: 'fidelity', number: 0, outcome: 'refused',
      packet: { sha256: pktB.packetSha256 },
    });
    writeVerdict(runBDir, 1, pktB.packetSha256, {
      blockSupport: [
        { blockId: 'intro', verdict: 'supported' },
        { blockId: 'p1', verdict: 'supported' },
        { blockId: 'p2', verdict: 'supported' },
      ],
      inventoryCoverage: [{ entryId: 'e-1', disposition: 'represented', blockIds: ['p1'] }],
      inventoryAccuracy: [{ entryId: 'e-1', accuracy: 'accurate' }],
      readiness: 'ready',
    });
    fs.writeFileSync(
      path.join(runBDir, 'steps.jsonl'),
      [
        { step: 'review-check', kind: 'fidelity', number: 0, outcome: 'refused' },
        { step: 'review-check', kind: 'fidelity', number: 1, outcome: 'validated' },
      ].map((row) => JSON.stringify(row)).join('\n') + '\n',
      'utf8',
    );

    // --- RUN_UNKNOWN_EMPTY reused as cross-session repeated delivery (session 1 -> session 2, same P1!) ---
    const runCrossDir = path.join(stateRoot, RUN_UNKNOWN_EMPTY);
    const pktC = writeV1Packet(runCrossDir, RUN_UNKNOWN_EMPTY, 1, 1, d1, inv1);
    writeJson(path.join(runCrossDir, 'reviews', 'fidelity-session-1.delivery-1.json'), {
      kind: 'fidelity', session: 1, round: 1, packetSha256: pktC.packetSha256, deliveredAt: '2026-12-01T11:00:00.000Z',
    });
    const vc0Sha = writeVerdict(runCrossDir, 0, pktC.packetSha256, {
      blockSupport: [
        { blockId: 'intro', verdict: 'supported' },
        { blockId: 'p1', verdict: 'supported' },
        { blockId: 'p2', verdict: 'supported' },
      ],
      inventoryCoverage: [{ entryId: 'e-1', disposition: 'represented', blockIds: ['p1'] }],
      inventoryAccuracy: [{ entryId: 'e-1', accuracy: 'accurate' }],
      readiness: 'ready',
    });
    writeJson(path.join(runCrossDir, 'reviews', 'checks', 'fidelity-verdict-0.json'), {
      format: 'polaris-dossier-review-check/1', kind: 'fidelity', number: 0, outcome: 'validated',
      checkedAt: '2026-12-01T11:05:00.000Z', session: { number: 1 },
      packet: { sha256: pktC.packetSha256 }, verdict: { sha256: vc0Sha },
    });
    writeJson(path.join(runCrossDir, 'reviews', 'fidelity-session-2.delivery-1.json'), {
      kind: 'fidelity', session: 2, round: 1, packetSha256: pktC.packetSha256, deliveredAt: '2026-12-01T11:10:00.000Z',
    });
    // Also cross-session design deliveries
    const desSha = 'f'.repeat(64);
    writeJson(path.join(runCrossDir, 'reviews', 'design-session-1.delivery-1.json'), {
      kind: 'design', session: 1, round: 1, packetSha256: desSha, deliveredAt: '2026-12-01T11:20:00.000Z',
    });
    const desV0 = writeJson(path.join(runCrossDir, 'reviews', 'design-verdict-0.json'), { packetSha256: desSha, readiness: 'ready' });
    writeJson(path.join(runCrossDir, 'reviews', 'checks', 'design-verdict-0.json'), {
      format: 'polaris-dossier-review-check/1', kind: 'design', number: 0, outcome: 'validated',
      checkedAt: '2026-12-01T11:25:00.000Z', session: { number: 1 },
      packet: { sha256: desSha }, verdict: { sha256: desV0.sha256 },
    });
    writeJson(path.join(runCrossDir, 'reviews', 'design-session-2.delivery-1.json'), {
      kind: 'design', session: 2, round: 1, packetSha256: desSha, deliveredAt: '2026-12-01T11:30:00.000Z',
    });
    fs.writeFileSync(
      path.join(runCrossDir, 'steps.jsonl'),
      [
        { step: 'session-prompt', kind: 'fidelity', outcome: 'delivered', session: 1, round: 1, at: '2026-12-01T11:00:00.000Z' },
        { step: 'review-check', kind: 'fidelity', number: 0, outcome: 'validated', at: '2026-12-01T11:05:00.000Z' },
        { step: 'session-prompt', kind: 'fidelity', outcome: 'delivered', session: 2, round: 1, at: '2026-12-01T11:10:00.000Z' },
        { step: 'session-prompt', kind: 'design', outcome: 'delivered', session: 1, round: 1, at: '2026-12-01T11:20:00.000Z' },
        { step: 'review-check', kind: 'design', number: 0, outcome: 'validated', at: '2026-12-01T11:25:00.000Z' },
        { step: 'session-prompt', kind: 'design', outcome: 'delivered', session: 2, round: 1, at: '2026-12-01T11:30:00.000Z' },
      ].map((row) => JSON.stringify(row)).join('\n') + '\n',
      'utf8',
    );

    const result = runStoredRunReplays(stateRoot);

    for (const runId of [RUN_A, RUN_B]) {
      const dRun = result.d_r5_replay.runs.find((r) => r.runId === runId)!;
      expect(dRun.state).toBe('replayed');
      if (dRun.state !== 'replayed') throw new Error('unreachable');
      expect(dRun.unchangedPacketStops).toBe(0);
      const [first, second] = dRun.rounds;
      expect(first?.state === 'replayed' && first.verdictOutcome === 'refused-or-none').toBe(true);
      expect(second?.state === 'replayed' && second.unchangedPacketStop === false && second.verdictOutcome === 'validated' && second.validatedVerdictNumber === 1).toBe(true);
    }

    const dCross = result.d_r5_replay.runs.find((r) => r.runId === RUN_UNKNOWN_EMPTY)!;
    expect(dCross.state).toBe('replayed');
    if (dCross.state !== 'replayed') throw new Error('unreachable');
    expect(dCross.unchangedPacketStops).toBe(0);
    expect(dCross.rounds[1]?.state === 'replayed' && dCross.rounds[1].sameAsPreviousDelivery === true && dCross.rounds[1].unchangedPacketStop === false).toBe(true);
    expect(dCross.design.sameAsPreviousDelivery).toBe(1);
    expect(dCross.design.unchangedPacketStops).toBe(0);
  });

  it('cross-checks verdict digests in replayCoverageForRun, ignores negative verdict numbers, and avoids double-appending scopeCriterion on post-R5 full packets', () => {
    const stateRoot = tempDir('stored-run-replays-polish-');
    const inv1 = makeInventory([{ id: 'e-1', path: 'src/core.c', start: 10, end: 15 }]);
    const d1 = makeDraft({});

    // RUN_A: tampered reviews/checks/fidelity-verdict-0.json digest -> Replay (c) fails closed to Unknown.
    const runADir = path.join(stateRoot, RUN_A);
    const pktA = writeV1Packet(runADir, RUN_A, 1, 1, d1, inv1);
    writeVerdict(runADir, 0, pktA.packetSha256, {
      blockSupport: [],
      inventoryCoverage: [{ entryId: 'e-1', disposition: 'represented', blockIds: ['p1'] }],
      inventoryAccuracy: [{ entryId: 'e-1', accuracy: 'accurate' }],
    });
    writeJson(path.join(runADir, 'reviews', 'checks', 'fidelity-verdict-0.json'), {
      format: 'polaris-dossier-review-check/1', kind: 'fidelity', number: 0, outcome: 'validated',
      packet: { sha256: pktA.packetSha256 }, verdict: { sha256: '0'.repeat(64) },
    });
    fs.writeFileSync(
      path.join(runADir, 'steps.jsonl'),
      `${JSON.stringify({ step: 'review-check', kind: 'fidelity', number: 0, outcome: 'validated' })}\n`,
      'utf8',
    );

    // RUN_B: negative verdict number only -> Unknown.
    const runBDir = path.join(stateRoot, RUN_B);
    fs.mkdirSync(runBDir, { recursive: true });
    fs.writeFileSync(
      path.join(runBDir, 'steps.jsonl'),
      `${JSON.stringify({ step: 'review-check', kind: 'fidelity', number: -1, outcome: 'validated' })}\n`,
      'utf8',
    );

    // RUN_UNKNOWN_EMPTY: post-R5 full v1 packet carrying `reviewScope` + appended `scopeCriterion` does not double-append it.
    const runPostDir = path.join(stateRoot, RUN_UNKNOWN_EMPTY);
    const pkt1 = writeV1Packet(runPostDir, RUN_UNKNOWN_EMPTY, 1, 1, d1, inv1);
    writeVerdict(runPostDir, 0, pkt1.packetSha256, {
      blockSupport: [
        { blockId: 'intro', verdict: 'supported' },
        { blockId: 'p1', verdict: 'supported' },
        { blockId: 'p2', verdict: 'supported' },
      ],
      inventoryCoverage: [{ entryId: 'e-1', disposition: 'represented', blockIds: ['p1'] }],
      inventoryAccuracy: [{ entryId: 'e-1', accuracy: 'accurate' }],
      readiness: 'ready',
    });
    const baseCriteria = fidelityCriteriaOf(RUN_UNKNOWN_EMPTY, d1);
    const extraLine = 'Full fidelity re-review (round 2, inventory revised): judge every claim block and every inventory entry afresh from this full packet; carried rows are not permitted on a full review.';
    const postR5PacketObj: Record<string, unknown> = {
      format: FIDELITY_PACKET_FORMAT,
      kind: 'fidelity',
      runId: RUN_UNKNOWN_EMPTY,
      pinnedRevision: PIN,
      reviewScope: {
        mode: 'full',
        round: 2,
        reason: 'inventory-changed',
        baseVerdict: null,
        reviewBlocks: [],
        carriedBlocks: [],
        openInventoryEntries: [],
        carriedInventoryEntries: [],
        previousOpenFindings: [],
      },
      draft: { revision: 2, sha256: sha256(JSON.stringify(d1)), omitted: ['discovery'], document: d1 },
      inventory: {
        revision: 2,
        sha256: sha256(JSON.stringify(inv1)),
        coverage: { declaredBy: 'the inventory session', label: 'Inferred', basis: 'fixture' },
        document: inv1,
      },
      spans: pkt1.spans,
      screeningPolicy: POLICY,
      criteria: [...baseCriteria, extraLine],
      verdictSchema: { type: 'object' },
    };
    const postR5Bytes = `${JSON.stringify(postR5PacketObj, null, 2)}\n`;
    const postR5Sha = sha256(postR5Bytes);
    const postR5Path = path.join(runPostDir, 'reviews', `fidelity-packet-${postR5Sha}`, 'packet.json');
    fs.mkdirSync(path.dirname(postR5Path), { recursive: true });
    fs.writeFileSync(postR5Path, postR5Bytes, 'utf8');
    writeDelivery(runPostDir, 'fidelity', 1, 1, pkt1.packetSha256);
    writeDelivery(runPostDir, 'fidelity', 1, 2, postR5Sha);
    fs.writeFileSync(
      path.join(runPostDir, 'steps.jsonl'),
      `${JSON.stringify({ step: 'review-check', kind: 'fidelity', number: 0, outcome: 'validated' })}\n`,
      'utf8',
    );

    const result = runStoredRunReplays(stateRoot);
    const cA = result.c_r4_replay.runs.find((r) => r.runId === RUN_A)!;
    expect(cA.state).toBe('unknown');
    if (cA.state === 'unknown') expect(cA.why).toMatch(/digest does not match/u);
    const cB = result.c_r4_replay.runs.find((r) => r.runId === RUN_B)!;
    expect(cB.state).toBe('unknown');

    // Verify that `rebuiltFullFile` for post-R5 round 2 matches replaying a clean v1 round 2 without duplicating `extraLine`.
    const dPost = result.d_r5_replay.runs.find((r) => r.runId === RUN_UNKNOWN_EMPTY)!;
    expect(dPost.state).toBe('replayed');
    if (dPost.state !== 'replayed') throw new Error('unreachable');
    const cleanR2Dir = tempDir('stored-run-replays-clean-r2-');
    const cleanRun = path.join(cleanR2Dir, RUN_UNKNOWN_EMPTY);
    const cleanPkt1 = writeV1Packet(cleanRun, RUN_UNKNOWN_EMPTY, 1, 1, d1, inv1);
    const cleanPkt2 = writeV1Packet(cleanRun, RUN_UNKNOWN_EMPTY, 2, 2, d1, inv1);
    writeVerdict(cleanRun, 0, cleanPkt1.packetSha256, {
      blockSupport: [
        { blockId: 'intro', verdict: 'supported' },
        { blockId: 'p1', verdict: 'supported' },
        { blockId: 'p2', verdict: 'supported' },
      ],
      inventoryCoverage: [{ entryId: 'e-1', disposition: 'represented', blockIds: ['p1'] }],
      inventoryAccuracy: [{ entryId: 'e-1', accuracy: 'accurate' }],
      readiness: 'ready',
    });
    writeDelivery(cleanRun, 'fidelity', 1, 1, cleanPkt1.packetSha256);
    writeDelivery(cleanRun, 'fidelity', 1, 2, cleanPkt2.packetSha256);
    fs.writeFileSync(
      path.join(cleanRun, 'steps.jsonl'),
      `${JSON.stringify({ step: 'review-check', kind: 'fidelity', number: 0, outcome: 'validated' })}\n`,
      'utf8',
    );
    const cleanRes = runStoredRunReplays(cleanR2Dir);
    const cleanD = cleanRes.d_r5_replay.runs[0]!;
    expect(cleanD.state === 'replayed' && dPost.rounds[1]?.state === 'replayed' && cleanD.rounds[1]?.state === 'replayed'
      && dPost.rounds[1].bytes.rebuiltFullFile === cleanD.rounds[1].bytes.rebuiltFullFile).toBe(true);
  });
});
