import { describe, expect, it } from 'vitest';
import { sha256 } from '@syzygy/support';
import {
  blockContentDigest,
  computeClaimBlocks,
  computeInventoryEntries,
  computeThirdRoundDrift,
  fullReviewScope,
  isForcedFullRound,
  selectFidelityDelta,
  type PriorValidatedVerdict,
} from './fidelity-delta.js';
import type { PacketBuild, PacketSpan } from './review-model.js';
import { standingBySubject, validateVerdict } from './review-verdict.js';

// syzygy-5dhm.32 (R5 S2 — fidelity packets of changed blocks with carried verdict rows and a full
// re-review every third round): hermetic unit tests covering canonical block/entry digests, 1-char
// mutation sensitivity, literal delta membership, third-round full cadence, transitive carry chains,
// fail-closed carried-row validation, and third-round drift calculation.

const COMMIT = 'a'.repeat(40);
const POLICY_SHA = 'b'.repeat(64);

function makeSpans(): PacketSpan[] {
  return [
    {
      id: 'span-1', path: 'docs/notes.txt', startLine: 1, endLine: 1, objectId: '1'.repeat(40),
      outcome: 'admitted', text: 'Snapshots are written periodically.\n',
      citedBy: [{ subject: 'draft', citationId: 'c-p2' }, { subject: 'inventory', citationId: 'c-e-snap' }],
    },
    {
      id: 'span-2', path: 'src/kestrel.c', startLine: 1, endLine: 1, objectId: '2'.repeat(40),
      outcome: 'admitted', text: '/* Kestrel keeps every key in memory. */\n',
      citedBy: [{ subject: 'draft', citationId: 'c-intro' }, { subject: 'inventory', citationId: 'c-e-purpose' }],
    },
    {
      id: 'span-3', path: 'src/kestrel.c', startLine: 2, endLine: 3, objectId: '2'.repeat(40),
      outcome: 'admitted', text: '/* Each command runs to completion. */\n',
      citedBy: [{ subject: 'draft', citationId: 'c-p1' }],
    },
  ];
}

function makeDraft(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: 'polaris-dossier-local-draft-v4',
    pinnedRevision: COMMIT,
    sessionId: 'author-1',
    title: 'Kestrel',
    introduction: {
      id: 'intro', label: 'inferred', basis: 'source',
      text: 'Kestrel keeps every key in memory.',
      citations: [{ id: 'c-intro', path: 'src/kestrel.c', startLine: 1, endLine: 1 }],
      quotations: [],
    },
    sections: [{
      id: 'core', title: 'Core',
      paragraphs: [
        {
          id: 'p1', label: 'inferred', basis: 'source',
          text: 'Each command runs to completion.',
          citations: [{ id: 'c-p1', path: 'src/kestrel.c', startLine: 2, endLine: 3 }],
          quotations: [],
          children: [{ id: 'p1a', label: 'unknown', reason: 'missing-evidence', text: 'Expiry is unspecified.', citations: [] }],
        },
        {
          id: 'p2', label: 'inferred', basis: 'source',
          text: 'Snapshots are written periodically.',
          citations: [{ id: 'c-p2', path: 'docs/notes.txt', startLine: 1, endLine: 1 }],
          quotations: [],
          children: [],
        },
      ],
    }],
    diagrams: [],
    deepDives: [],
    ...overrides,
  };
}

function makeInventory(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: 'polaris-dossier-local-inventory-v1',
    pinnedRevision: COMMIT,
    sessionId: 'inventory-1',
    entries: [
      { id: 'e-purpose', kind: 'purpose', label: 'inferred', statement: 'Keeps keys in memory.', citations: [{ id: 'c-e-purpose', path: 'src/kestrel.c', startLine: 1, endLine: 1 }], quotations: [] },
      { id: 'e-snap', kind: 'capability', label: 'inferred', statement: 'Writes snapshots.', citations: [{ id: 'c-e-snap', path: 'docs/notes.txt', startLine: 1, endLine: 1 }], quotations: [] },
    ],
    ...overrides,
  };
}

function blocksOf(draftDoc: Record<string, unknown>, spans: readonly PacketSpan[] = makeSpans(), policySha = POLICY_SHA, pinned = COMMIT) {
  const standing = standingBySubject(spans);
  return computeClaimBlocks({ draftDoc, spans, pinnedRevision: pinned, screeningPolicySha256: policySha, draftStanding: standing.draft });
}

function entriesOf(inventoryDoc: Record<string, unknown>, draftDoc: Record<string, unknown>, spans: readonly PacketSpan[] = makeSpans()) {
  const standing = standingBySubject(spans);
  return computeInventoryEntries({ inventoryDoc, draftDoc, spans, pinnedRevision: COMMIT, screeningPolicySha256: POLICY_SHA, inventoryStanding: standing.inventory });
}

function makeBaseVerdict(overrides: Partial<PriorValidatedVerdict> & { verdictOverrides?: Record<string, unknown> } = {}): PriorValidatedVerdict {
  const verdict: Record<string, unknown> = {
    schemaVersion: 'polaris-dossier-local-fidelity-verdict-v2',
    pinnedRevision: COMMIT,
    packetSha256: 'c'.repeat(64),
    sessionId: 'reviewer-1',
    inventoryCoverage: [
      { entryId: 'e-purpose', disposition: 'represented', blockIds: ['intro'], reason: 'Covered.', quotations: [] },
      { entryId: 'e-snap', disposition: 'represented', blockIds: ['p2'], reason: 'Covered.', quotations: [] },
    ],
    inventoryAccuracy: [
      { entryId: 'e-purpose', accuracy: 'accurate', spanIds: ['span-2'], reason: 'Accurate.', quotations: [] },
      { entryId: 'e-snap', accuracy: 'accurate', spanIds: ['span-1'], reason: 'Accurate.', quotations: [] },
    ],
    blockSupport: [
      { blockId: 'intro', verdict: 'supported', spanIds: ['span-2'], reason: 'Supported.', quotations: [] },
      { blockId: 'p1', verdict: 'supported', spanIds: ['span-3'], reason: 'Supported.', quotations: [] },
      { blockId: 'p1a', verdict: 'supported', spanIds: [], reason: 'Unknown fits.', quotations: [] },
      { blockId: 'p2', verdict: 'supported', spanIds: ['span-1'], reason: 'Supported.', quotations: [] },
    ],
    findings: [],
    readiness: 'ready',
    ...(overrides.verdictOverrides ?? {}),
  };
  return {
    number: overrides.number ?? 0,
    round: overrides.round ?? 1,
    verdictSha256: overrides.verdictSha256 ?? sha256(JSON.stringify(verdict)),
    packetSha256: overrides.packetSha256 ?? 'c'.repeat(64),
    draftRevision: overrides.draftRevision ?? 0,
    inventoryRevision: overrides.inventoryRevision ?? 0,
    verdict,
  };
}

describe('isForcedFullRound (third-round full cadence)', () => {
  it('forces a full review on round 1 and every third round (3, 6, 9, 12), and allows changed-blocks on 2, 4, 5, 7, 8, 10, 11', () => {
    const expected: Record<number, boolean> = {
      1: true, 2: false, 3: true,
      4: false, 5: false, 6: true,
      7: false, 8: false, 9: true,
      10: false, 11: false, 12: true,
    };
    for (const [round, full] of Object.entries(expected)) {
      expect(isForcedFullRound(Number(round))).toBe(full);
    }
  });
});

describe('canonical block content digest (1-character mutation sensitivity)', () => {
  it('is deterministic across key orderings and independent of ephemeral span-N indices and child blocks', () => {
    const baseBlocks = blocksOf(makeDraft());
    const reordered = makeDraft({
      introduction: {
        quotations: [],
        citations: [{ endLine: 1, startLine: 1, path: 'src/kestrel.c', id: 'c-intro' }],
        text: 'Kestrel keeps every key in memory.',
        basis: 'source',
        label: 'inferred',
        id: 'intro',
      },
    });
    const reorderedBlocks = blocksOf(reordered);
    expect(reorderedBlocks.find((b) => b.blockId === 'intro')!.contentSha256)
      .toBe(baseBlocks.find((b) => b.blockId === 'intro')!.contentSha256);

    // Shifting span ids (e.g. span-1 -> span-99) does NOT perturb unchanged block digests.
    const shiftedSpans = makeSpans().map((s, i) => ({ ...s, id: `span-${i + 50}` }));
    const shiftedBlocks = blocksOf(makeDraft(), shiftedSpans);
    expect(shiftedBlocks.map((b) => [b.blockId, b.contentSha256])).toEqual(baseBlocks.map((b) => [b.blockId, b.contentSha256]));

    // Mutating a child block (`p1a`) changes ONLY `p1a`'s digest, leaving parent `p1` identical.
    const childMutated = makeDraft();
    (((childMutated['sections'] as Record<string, unknown>[])[0]!['paragraphs'] as Record<string, unknown>[])[0]!['children'] as Record<string, unknown>[])[0]!['text'] = 'Expiry is unspecified!';
    const childBlocks = blocksOf(childMutated);
    expect(childBlocks.find((b) => b.blockId === 'p1')!.contentSha256).toBe(baseBlocks.find((b) => b.blockId === 'p1')!.contentSha256);
    expect(childBlocks.find((b) => b.blockId === 'p1a')!.contentSha256).not.toBe(baseBlocks.find((b) => b.blockId === 'p1a')!.contentSha256);
  });

  it('changes block digest on any 1-character mutation in text, citation path/lines/id, label, judgement, span bytes, policy or revision', () => {
    const baseline = blocksOf(makeDraft()).find((b) => b.blockId === 'p2')!.contentSha256;

    const mutateP2 = (fn: (p2: Record<string, unknown>) => void): string => {
      const d = makeDraft();
      const p2 = ((d['sections'] as Record<string, unknown>[])[0]!['paragraphs'] as Record<string, unknown>[])[1]!;
      fn(p2);
      return blocksOf(d).find((b) => b.blockId === 'p2')!.contentSha256;
    };

    // 1-char text mutation
    expect(mutateP2((p) => { p['text'] = 'Snapshots are written periodically!'; })).not.toBe(baseline);
    // 1-char citation path mutation
    expect(mutateP2((p) => { (p['citations'] as Record<string, unknown>[])[0]!['path'] = 'docs/notez.txt'; })).not.toBe(baseline);
    // citation line range mutation
    expect(mutateP2((p) => { (p['citations'] as Record<string, unknown>[])[0]!['endLine'] = 2; })).not.toBe(baseline);
    // citation id mutation
    expect(mutateP2((p) => { (p['citations'] as Record<string, unknown>[])[0]!['id'] = 'c-p2x'; })).not.toBe(baseline);
    // label mutation
    expect(mutateP2((p) => { p['label'] = 'unknown'; p['reason'] = 'missing-evidence'; delete p['basis']; })).not.toBe(baseline);
    // judgement field mutation
    expect(mutateP2((p) => { p['judgement'] = true; })).not.toBe(baseline);
    // quotations mutation
    expect(mutateP2((p) => { p['quotations'] = ['c-p2']; })).not.toBe(baseline);

    // 1-byte mutation in pinned span text
    const mutatedSpans = makeSpans().map((s) => (s.path === 'docs/notes.txt' && s.outcome === 'admitted' ? { ...s, text: 'Snapshots are written periodically!\n' } : s));
    expect(blocksOf(makeDraft(), mutatedSpans).find((b) => b.blockId === 'p2')!.contentSha256).not.toBe(baseline);

    // Screening policy or pinned revision change
    expect(blocksOf(makeDraft(), makeSpans(), 'f'.repeat(64)).find((b) => b.blockId === 'p2')!.contentSha256).not.toBe(baseline);
    expect(blocksOf(makeDraft(), makeSpans(), POLICY_SHA, 'e'.repeat(40)).find((b) => b.blockId === 'p2')!.contentSha256).not.toBe(baseline);
  });
});

describe('selectFidelityDelta (literal packet membership & provenance)', () => {
  it('places ONLY the 1-char changed block and affected inventory entry in reviewBlocks/openInventoryEntries, carrying all unchanged supported blocks', () => {
    const baseDraft = makeDraft();
    const nextDraft = makeDraft();
    ((nextDraft['sections'] as Record<string, unknown>[])[0]!['paragraphs'] as Record<string, unknown>[])[1]!['text'] = 'Snapshots are written periodically!';
    const inv = makeInventory();
    const base = makeBaseVerdict();

    const scope = selectFidelityDelta({
      round: 2,
      currentBlocks: blocksOf(nextDraft),
      currentEntries: entriesOf(inv, nextDraft),
      baseBlocks: blocksOf(baseDraft),
      baseEntries: entriesOf(inv, baseDraft),
      base,
      history: [base],
    });

    expect(scope.mode).toBe('changed-blocks');
    expect(scope.round).toBe(2);
    expect(scope.reason).toBe('changed-blocks');
    expect(scope.reviewBlocks.map((b) => [b.blockId, b.reason])).toEqual([['p2', 'changed']]);
    expect(scope.carriedBlocks.map((b) => [b.blockId, b.fromRound, b.fromVerdictNumber, b.priorVerdict])).toEqual([
      ['intro', 1, 0, 'supported'],
      ['p1', 1, 0, 'supported'],
      ['p1a', 1, 0, 'supported'],
    ]);
    // Because p2 covered e-snap and p2 changed, e-snap MUST be re-reviewed while e-purpose is carried!
    expect(scope.openInventoryEntries.map((e) => [e.entryId, e.reason])).toEqual([['e-snap', 'covering-block-changed']]);
    expect(scope.carriedInventoryEntries.map((e) => [e.entryId, e.fromRound, e.fromVerdictNumber, e.priorDisposition, e.priorAccuracy])).toEqual([
      ['e-purpose', 1, 0, 'represented', 'accurate'],
    ]);
  });

  it('never carries blocks that were unsupported or targeted by a prior finding, and carries previousOpenFindings into packet context', () => {
    const d = makeDraft();
    const inv = makeInventory();
    const base = makeBaseVerdict({
      verdictOverrides: {
        blockSupport: [
          { blockId: 'intro', verdict: 'supported', spanIds: ['span-2'], reason: 'Supported.', quotations: [] },
          { blockId: 'p1', verdict: 'anchor-does-not-support', spanIds: ['span-3'], reason: 'Overstated.', quotations: [] },
          { blockId: 'p1a', verdict: 'supported', spanIds: [], reason: 'Fits.', quotations: [] },
          { blockId: 'p2', verdict: 'supported', spanIds: ['span-1'], reason: 'Supported.', quotations: [] },
        ],
        findings: [
          { severity: 'blocking', subject: 'argument', target: 'p1', message: 'Overstated claim.', quotations: [] },
          { severity: 'advisory', subject: 'prose', target: 'intro', message: 'Tighten wording.', quotations: [] },
        ],
        readiness: 'not-ready',
      },
    });

    const scope = selectFidelityDelta({
      round: 2,
      currentBlocks: blocksOf(d),
      currentEntries: entriesOf(inv, d),
      baseBlocks: blocksOf(d),
      baseEntries: entriesOf(inv, d),
      base,
      history: [base],
    });

    // Both `intro` (targeted by advisory finding) and `p1` (unsupported + blocking finding) MUST stay in reviewBlocks!
    expect(scope.reviewBlocks.map((b) => [b.blockId, b.reason])).toEqual([
      ['intro', 'open-finding'],
      ['p1', 'open-finding'],
    ]);
    expect(scope.carriedBlocks.map((b) => b.blockId)).toEqual(['p1a', 'p2']);
    expect(scope.previousOpenFindings).toEqual([
      { severity: 'blocking', subject: 'argument', target: 'p1', message: 'Overstated claim.' },
      { severity: 'advisory', subject: 'prose', target: 'intro', message: 'Tighten wording.' },
    ]);
    // Because `intro` was not carried, `e-purpose` (covered by `intro`) also stays open!
    expect(scope.openInventoryEntries.map((e) => [e.entryId, e.reason])).toEqual([['e-purpose', 'covering-block-changed']]);
    expect(scope.carriedInventoryEntries.map((e) => e.entryId)).toEqual(['e-snap']);
  });

  it('tracks transitive carry origins back to the originating freshly reviewed round (round 5 <- round 4 <- round 3)', () => {
    const d3 = makeDraft();
    const inv = makeInventory();
    const b3 = blocksOf(d3);
    const e3 = entriesOf(inv, d3);
    const d3Map = new Map(b3.map((b) => [b.blockId, b.contentSha256]));
    const e3Map = new Map(e3.map((e) => [e.entryId, e.contentSha256]));

    // Round 3 (verdict 2): full fresh review of everything.
    const v3 = makeBaseVerdict({ number: 2, round: 3, draftRevision: 2 });

    // Round 4 (verdict 3): `p2` changed and freshly reviewed; `intro`, `p1`, `p1a` carried from Round 3 (verdict 2).
    const d4 = makeDraft();
    ((d4['sections'] as Record<string, unknown>[])[0]!['paragraphs'] as Record<string, unknown>[])[1]!['text'] = 'Snapshots are written every minute.';
    const v4 = makeBaseVerdict({
      number: 3, round: 4, draftRevision: 3,
      verdictOverrides: {
        schemaVersion: 'polaris-dossier-local-fidelity-verdict-v3',
        inventoryCoverage: [
          { entryId: 'e-purpose', disposition: 'represented', blockIds: ['intro'], reason: 'Carried.', quotations: [], carried: { fromRound: 3, fromVerdictNumber: 2, contentSha256: e3Map.get('e-purpose')! } },
          { entryId: 'e-snap', disposition: 'represented', blockIds: ['p2'], reason: 'Freshly reviewed.', quotations: [] },
        ],
        inventoryAccuracy: [
          { entryId: 'e-purpose', accuracy: 'accurate', spanIds: [], reason: 'Carried.', quotations: [], carried: { fromRound: 3, fromVerdictNumber: 2, contentSha256: e3Map.get('e-purpose')! } },
          { entryId: 'e-snap', accuracy: 'accurate', spanIds: ['span-1'], reason: 'Freshly reviewed.', quotations: [] },
        ],
        blockSupport: [
          { blockId: 'intro', verdict: 'supported', spanIds: [], reason: 'Carried.', quotations: [], carried: { fromRound: 3, fromVerdictNumber: 2, contentSha256: d3Map.get('intro')! } },
          { blockId: 'p1', verdict: 'supported', spanIds: [], reason: 'Carried.', quotations: [], carried: { fromRound: 3, fromVerdictNumber: 2, contentSha256: d3Map.get('p1')! } },
          { blockId: 'p1a', verdict: 'supported', spanIds: [], reason: 'Carried.', quotations: [], carried: { fromRound: 3, fromVerdictNumber: 2, contentSha256: d3Map.get('p1a')! } },
          { blockId: 'p2', verdict: 'supported', spanIds: ['span-1'], reason: 'Freshly reviewed.', quotations: [] },
        ],
      },
    });

    // Round 5: `p1` changes; `intro` and `p1a` carry transitively from Round 3 (verdict 2), while `p2` carries from Round 4 (verdict 3)!
    const d5 = makeDraft();
    ((d5['sections'] as Record<string, unknown>[])[0]!['paragraphs'] as Record<string, unknown>[])[0]!['text'] = 'Each command runs atomically.';
    ((d5['sections'] as Record<string, unknown>[])[0]!['paragraphs'] as Record<string, unknown>[])[1]!['text'] = 'Snapshots are written every minute.';

    const scope5 = selectFidelityDelta({
      round: 5,
      currentBlocks: blocksOf(d5),
      currentEntries: entriesOf(inv, d5),
      baseBlocks: blocksOf(d4),
      baseEntries: entriesOf(inv, d4),
      base: v4,
      history: [v3, v4],
    });

    expect(scope5.reviewBlocks.map((b) => [b.blockId, b.reason])).toEqual([['p1', 'changed']]);
    expect(scope5.carriedBlocks.map((b) => [b.blockId, b.fromRound, b.fromVerdictNumber])).toEqual([
      ['intro', 3, 2],
      ['p1a', 3, 2],
      ['p2', 4, 3],
    ]);
    expect(scope5.carriedInventoryEntries.map((e) => [e.entryId, e.fromRound, e.fromVerdictNumber])).toEqual([
      ['e-purpose', 3, 2],
      ['e-snap', 4, 3],
    ]);
  });
});

describe('validateVerdict fail-closed carried-row checks', () => {
  function buildDeltaPacket(): { readonly built: Extract<PacketBuild, { ok: true }>; readonly validVerdict: Record<string, unknown> } {
    const baseDraft = makeDraft();
    const nextDraft = makeDraft();
    ((nextDraft['sections'] as Record<string, unknown>[])[0]!['paragraphs'] as Record<string, unknown>[])[1]!['text'] = 'Snapshots are written periodically!';
    const inv = makeInventory();
    const allSpans = makeSpans();
    const base = makeBaseVerdict();
    const scope = selectFidelityDelta({
      round: 2,
      currentBlocks: blocksOf(nextDraft, allSpans),
      currentEntries: entriesOf(inv, nextDraft, allSpans),
      baseBlocks: blocksOf(baseDraft, allSpans),
      baseEntries: entriesOf(inv, baseDraft, allSpans),
      base,
      history: [base],
    });
    // Slimmed spans: only docs/notes.txt (`span-1`) for `p2` and `e-snap`.
    const deltaSpans: PacketSpan[] = [allSpans[0]!];
    const bytes = JSON.stringify({ scope, deltaSpans });
    const packetSha = sha256(bytes);
    const built: Extract<PacketBuild, { ok: true }> = {
      ok: true,
      bytes,
      sha256: packetSha,
      spans: deltaSpans,
      allSpans,
      draft: { revision: 1, sha256: sha256(JSON.stringify(nextDraft)), doc: nextDraft, sessionId: 'author-1' },
      inventory: { revision: 0, sha256: sha256(JSON.stringify(inv)), doc: inv, sessionId: 'inventory-1', session: 1 },
      blobs: new Map([['docs/notes.txt', 'Snapshots are written periodically.\n']]),
      reviewScope: scope,
    };
    const carriedBlock = (id: string) => {
      const c = scope.carriedBlocks.find((b) => b.blockId === id)!;
      return { fromRound: c.fromRound, fromVerdictNumber: c.fromVerdictNumber, contentSha256: c.contentSha256 };
    };
    const carriedEntry = (id: string) => {
      const c = scope.carriedInventoryEntries.find((e) => e.entryId === id)!;
      return { fromRound: c.fromRound, fromVerdictNumber: c.fromVerdictNumber, contentSha256: c.contentSha256 };
    };
    const validVerdict: Record<string, unknown> = {
      schemaVersion: 'polaris-dossier-local-fidelity-verdict-v3',
      pinnedRevision: COMMIT,
      packetSha256: packetSha,
      sessionId: 'reviewer-2',
      inventoryCoverage: [
        { entryId: 'e-purpose', disposition: 'represented', blockIds: ['intro'], reason: 'Carried from round 1.', quotations: [], carried: carriedEntry('e-purpose') },
        { entryId: 'e-snap', disposition: 'represented', blockIds: ['p2'], reason: 'Reviewed fresh.', quotations: [] },
      ],
      inventoryAccuracy: [
        { entryId: 'e-purpose', accuracy: 'accurate', spanIds: [], reason: 'Carried from round 1.', quotations: [], carried: carriedEntry('e-purpose') },
        { entryId: 'e-snap', accuracy: 'accurate', spanIds: ['span-1'], reason: 'Reviewed fresh.', quotations: [] },
      ],
      blockSupport: [
        { blockId: 'intro', verdict: 'supported', spanIds: [], reason: 'Carried from round 1.', quotations: [], carried: carriedBlock('intro') },
        { blockId: 'p1', verdict: 'supported', spanIds: [], reason: 'Carried from round 1.', quotations: [], carried: carriedBlock('p1') },
        { blockId: 'p1a', verdict: 'supported', spanIds: [], reason: 'Carried from round 1.', quotations: [], carried: carriedBlock('p1a') },
        { blockId: 'p2', verdict: 'supported', spanIds: ['span-1'], reason: 'Reviewed fresh.', quotations: [] },
      ],
      findings: [],
      readiness: 'ready',
    };
    return { built, validVerdict };
  }

  it('validates a changed-blocks verdict whose carried rows match exact digests and provenance and whose reviewBlocks are freshly reviewed', () => {
    const { built, validVerdict } = buildDeltaPacket();
    expect(validateVerdict(validVerdict, built, new Set(['author-1']))).toEqual([]);
  });

  it('refuses carrying a changed block, a wrong contentSha256, a forged fromRound/fromVerdictNumber, a forged verdict status, or omitting a reviewBlock', () => {
    const { built, validVerdict } = buildDeltaPacket();
    const clone = () => JSON.parse(JSON.stringify(validVerdict)) as Record<string, unknown>;

    // 1. Attempting to carry changed block `p2`
    const carryChanged = clone();
    (carryChanged['blockSupport'] as Record<string, unknown>[])[3]!['carried'] = {
      fromRound: 1, fromVerdictNumber: 0, contentSha256: '0'.repeat(64),
    };
    expect(validateVerdict(carryChanged, built, new Set(['author-1'])).some((p) => p.kind === 'invalid-carried-row' && p.at === '$.blockSupport[3].carried')).toBe(true);

    // 2. 1-char mutated contentSha256 on carried block `intro`
    const badDigest = clone();
    const introCarried = (badDigest['blockSupport'] as Record<string, unknown>[])[0]!['carried'] as Record<string, unknown>;
    const origSha = introCarried['contentSha256'] as string;
    introCarried['contentSha256'] = (origSha.startsWith('0') ? '1' : '0') + origSha.slice(1);
    expect(validateVerdict(badDigest, built, new Set(['author-1'])).some((p) => p.kind === 'invalid-carried-row' && p.at === '$.blockSupport[0].carried.contentSha256')).toBe(true);

    // 3. Forged fromRound on carried block `intro`
    const badRound = clone();
    ((badRound['blockSupport'] as Record<string, unknown>[])[0]!['carried'] as Record<string, unknown>)['fromRound'] = 2;
    expect(validateVerdict(badRound, built, new Set(['author-1'])).some((p) => p.kind === 'invalid-carried-row' && p.at === '$.blockSupport[0].carried.fromRound')).toBe(true);

    // 4. Forged fromVerdictNumber on carried block `intro`
    const badVerdictNum = clone();
    ((badVerdictNum['blockSupport'] as Record<string, unknown>[])[0]!['carried'] as Record<string, unknown>)['fromVerdictNumber'] = 9;
    expect(validateVerdict(badVerdictNum, built, new Set(['author-1'])).some((p) => p.kind === 'invalid-carried-row' && p.at === '$.blockSupport[0].carried.fromVerdictNumber')).toBe(true);

    // 5. Forged carried inventory coverage on open entry `e-snap`
    const carryOpenInv = clone();
    (carryOpenInv['inventoryCoverage'] as Record<string, unknown>[])[1]!['carried'] = {
      fromRound: 1, fromVerdictNumber: 0, contentSha256: '0'.repeat(64),
    };
    expect(validateVerdict(carryOpenInv, built, new Set(['author-1'])).some((p) => p.kind === 'invalid-carried-row' && p.at === '$.inventoryCoverage[1].carried')).toBe(true);

    // 6. Omitted `reviewBlock` (`p2`)
    const omitted = clone();
    omitted['blockSupport'] = (omitted['blockSupport'] as Record<string, unknown>[]).filter((r) => r['blockId'] !== 'p2');
    expect(validateVerdict(omitted, built, new Set(['author-1'])).some((p) => p.kind === 'support-incomplete')).toBe(true);

    // 7. Full packet (round 3 `third-round-full`) REFUSES any carried row!
    const fullBuilt: Extract<PacketBuild, { ok: true }> = {
      ...built,
      spans: built.allSpans!,
      reviewScope: fullReviewScope({
        round: 3,
        reason: 'third-round-full',
        base: makeBaseVerdict({ number: 1, round: 2 }),
        currentBlocks: blocksOf(built.draft.doc as Record<string, unknown>, built.allSpans!),
        currentEntries: entriesOf(built.inventory.doc as Record<string, unknown>, built.draft.doc as Record<string, unknown>, built.allSpans!),
      }),
    };
    const fullWithCarried = clone();
    expect(validateVerdict(fullWithCarried, fullBuilt, new Set(['author-1'])).some((p) => p.kind === 'invalid-carried-row')).toBe(true);
  });
});

describe('computeThirdRoundDrift', () => {
  it('counts disagreements on unchanged carried blocks in a third-round full re-review', () => {
    const d = makeDraft();
    const digests = new Map(blocksOf(d).map((b) => [b.blockId, b.contentSha256]));
    const baseRound2 = makeBaseVerdict({
      number: 1, round: 2, draftRevision: 1,
      verdictOverrides: {
        schemaVersion: 'polaris-dossier-local-fidelity-verdict-v3',
        blockSupport: [
          { blockId: 'intro', verdict: 'supported', spanIds: [], reason: 'Carried.', quotations: [], carried: { fromRound: 1, fromVerdictNumber: 0, contentSha256: digests.get('intro')! } },
          { blockId: 'p1', verdict: 'supported', spanIds: [], reason: 'Carried.', quotations: [], carried: { fromRound: 1, fromVerdictNumber: 0, contentSha256: digests.get('p1')! } },
          { blockId: 'p2', verdict: 'supported', spanIds: ['span-1'], reason: 'Fresh in round 2.', quotations: [] },
        ],
      },
    });
    const round3Verdict: Record<string, unknown> = {
      blockSupport: [
        { blockId: 'intro', verdict: 'supported', spanIds: ['span-2'], reason: 'Still supported.', quotations: [] },
        { blockId: 'p1', verdict: 'anchor-does-not-support', spanIds: ['span-3'], reason: 'Disagreed on full re-review.', quotations: [] },
        { blockId: 'p2', verdict: 'supported', spanIds: ['span-1'], reason: 'Supported.', quotations: [] },
      ],
      findings: [{ severity: 'blocking', subject: 'argument', target: 'p1', message: 'Not supported.', quotations: [] }],
    };
    const drift = computeThirdRoundDrift({ base: baseRound2, currentVerdict: round3Verdict, currentBlockDigests: digests });
    expect(drift).toEqual({
      baseVerdictNumber: 1,
      baseRound: 2,
      carriedEvaluated: 2,
      disagreedCount: 1,
      disagreedBlockIds: ['p1'],
      rate: 0.5,
      label: 'Inferred',
    });
  });
});

describe('blockContexts coverage and large-span pre-hashing (review findings 3 & polish)', () => {
  const cite = (id: string, p: string, startLine: number, endLine: number) => ({ id, path: p, startLine, endLine });

  it('changes block contentSha256 on 1-character mutations to table rowHeaders/caption, definitions.term, cards.label, pillars.id, analogy.likeness, and modelClaims context', () => {
    const baseDraft = (): Record<string, unknown> => ({
      schemaVersion: 'polaris-dossier-local-draft-v29',
      pinnedRevision: COMMIT,
      sessionId: 'author-1',
      introduction: { id: 'intro', label: 'observed', text: 'Intro.', citations: [cite('c-intro', 'README.md', 1, 1)], quotations: [] },
      sections: [
        {
          id: 's1',
          title: 'Elements',
          paragraphs: [
            {
              kind: 'table',
              id: 'tbl-1',
              caption: 'Storage modes',
              columns: ['Mode', 'Guarantee'],
              rowHeaders: true,
              rows: [
                {
                  id: 'row-1',
                  cells: [
                    { id: 'cell-head', label: 'observed', text: 'Durable', citations: [cite('c-ch', 'README.md', 1, 1)], quotations: [] },
                    { id: 'cell-val', label: 'observed', text: 'Flushes to disk.', citations: [cite('c-cv', 'README.md', 1, 1)], quotations: [] },
                  ],
                },
              ],
            },
            {
              kind: 'definitions',
              id: 'defs-1',
              entries: [
                { term: 'Snapshot', definition: { id: 'def-snap', label: 'observed', text: 'Point-in-time image.', citations: [cite('c-def', 'README.md', 1, 1)], quotations: [] } },
              ],
            },
            {
              kind: 'cards',
              id: 'cards-1',
              items: [
                { label: 'Reader', body: { id: 'card-body', label: 'observed', text: 'Reads objects.', citations: [cite('c-card', 'README.md', 1, 1)], quotations: [] } },
              ],
            },
            {
              kind: 'analogy',
              id: 'ana-1',
              likeness: { id: 'ana-like', label: 'non-normative', text: 'Like a ledger.', citations: [], quotations: [] },
              limit: { id: 'ana-limit', label: 'inferred', text: 'Stops when compacted.', citations: [cite('c-ana', 'README.md', 1, 1)], quotations: [] },
            },
          ],
        },
      ],
      pillars: [
        {
          id: 'history-and-decisions',
          notApplicable: { id: 'pillar-na', label: 'inferred', basis: 'source', text: 'No ADRs present.', citations: [cite('c-pna', 'README.md', 1, 1)], quotations: [] },
        },
      ],
      model: {
        elements: [
          { id: 'el-api', label: 'API Service', type: 'service', epistemic: 'observed', citations: [cite('c-api', 'README.md', 1, 1)] },
          { id: 'el-db', label: 'State Store', type: 'store', epistemic: 'observed', citations: [cite('c-db', 'README.md', 1, 1)] },
        ],
        relationships: [
          { id: 'rel-1', from: 'el-api', to: 'el-db', relation: 'reads', label: 'reads state', epistemic: 'observed', citations: [cite('c-rel', 'README.md', 1, 1)] },
        ],
      },
      systemMapDeclarations: [
        { fact: 'deploy-1', element: 'el-api', citation: 'c-api' },
      ],
    });

    const spans: PacketSpan[] = [
      {
        id: 'span-1', path: 'README.md', startLine: 1, endLine: 1, objectId: 'obj-readme', outcome: 'admitted', text: 'Readme line.',
        citedBy: ['c-intro', 'c-ch', 'c-cv', 'c-def', 'c-card', 'c-ana', 'c-pna', 'c-api', 'c-db', 'c-rel']
          .map((citationId) => ({ subject: 'draft' as const, citationId })),
      },
    ];

    const digests = (doc: Record<string, unknown>): Map<string, string> => {
      const model = doc['model'] as { elements: Record<string, unknown>[]; relationships: Record<string, unknown>[] };
      const claims = computeClaimBlocks({
        draftDoc: doc,
        modelClaims: [...model.elements, ...model.relationships],
        spans,
        pinnedRevision: COMMIT,
        screeningPolicySha256: POLICY_SHA,
        draftStanding: () => 'admitted',
      });
      return new Map(claims.map((c) => [c.blockId, c.contentSha256]));
    };

    const baseline = digests(baseDraft());

    // 1. Mutate table row header (`row.cells[0].text`) -> changes sibling cell `cell-val` digest
    const dRowHead = baseDraft();
    (((dRowHead['sections'] as Record<string, unknown>[])[0]!['paragraphs'] as Record<string, unknown>[])[0]!['rows'] as Record<string, unknown>[])[0]!['cells'] = [
      { id: 'cell-head', label: 'observed', text: 'Durablx', citations: [cite('c-ch', 'README.md', 1, 1)], quotations: [] },
      { id: 'cell-val', label: 'observed', text: 'Flushes to disk.', citations: [cite('c-cv', 'README.md', 1, 1)], quotations: [] },
    ];
    expect(digests(dRowHead).get('cell-val')).not.toBe(baseline.get('cell-val'));

    // 2. Mutate `table.caption` -> changes table cells' digests
    const dCaption = baseDraft();
    ((dCaption['sections'] as Record<string, unknown>[])[0]!['paragraphs'] as Record<string, unknown>[])[0]!['caption'] = 'Storage modez';
    expect(digests(dCaption).get('cell-val')).not.toBe(baseline.get('cell-val'));
    expect(digests(dCaption).get('cell-head')).not.toBe(baseline.get('cell-head'));

    // 3. Toggle `table.rowHeaders` -> changes table cells' digests
    const dRowFlag = baseDraft();
    ((dRowFlag['sections'] as Record<string, unknown>[])[0]!['paragraphs'] as Record<string, unknown>[])[0]!['rowHeaders'] = false;
    expect(digests(dRowFlag).get('cell-val')).not.toBe(baseline.get('cell-val'));

    // 4. Mutate `definitions[].term` -> changes `def-snap` digest
    const dDefTerm = baseDraft();
    (((dDefTerm['sections'] as Record<string, unknown>[])[0]!['paragraphs'] as Record<string, unknown>[])[1]!['entries'] as Record<string, unknown>[])[0]!['term'] = 'Snapshox';
    expect(digests(dDefTerm).get('def-snap')).not.toBe(baseline.get('def-snap'));

    // 5. Mutate `cards[].label` -> changes `card-body` digest
    const dCardLabel = baseDraft();
    (((dCardLabel['sections'] as Record<string, unknown>[])[0]!['paragraphs'] as Record<string, unknown>[])[2]!['items'] as Record<string, unknown>[])[0]!['label'] = 'Readex';
    expect(digests(dCardLabel).get('card-body')).not.toBe(baseline.get('card-body'));

    // 6. Mutate `analogy.likeness.text` -> changes `ana-limit` digest
    const dAnalogy = baseDraft();
    (((dAnalogy['sections'] as Record<string, unknown>[])[0]!['paragraphs'] as Record<string, unknown>[])[3]!['likeness'] as Record<string, unknown>)['text'] = 'Like a ledgex.';
    expect(digests(dAnalogy).get('ana-limit')).not.toBe(baseline.get('ana-limit'));

    // 7. Mutate `pillars[].id` -> changes `pillar-na` digest
    const dPillar = baseDraft();
    (dPillar['pillars'] as Record<string, unknown>[])[0]!['id'] = 'performance-and-cost';
    expect(digests(dPillar).get('pillar-na')).not.toBe(baseline.get('pillar-na'));

    // 8. Mutate model relationship endpoint element's `label` -> changes `rel-1` digest
    const dModelEnd = baseDraft();
    ((dModelEnd['model'] as Record<string, unknown>)['elements'] as Record<string, unknown>[])[0]!['label'] = 'API Servicx';
    expect(digests(dModelEnd).get('rel-1')).not.toBe(baseline.get('rel-1'));

    // 9. Mutate `systemMapDeclarations` entry -> changes bound element `el-api` digest
    const dDecl = baseDraft();
    (dDecl['systemMapDeclarations'] as Record<string, unknown>[])[0]!['fact'] = 'deploy-2';
    expect(digests(dDecl).get('el-api')).not.toBe(baseline.get('el-api'));
  });

  it('pre-hashes each cited span individually so 50 large spans (> 4 MiB aggregate) hash cleanly and stay 1-character sensitive', () => {
    const bigBody = 'x'.repeat(100_000);
    const makeSpans = (lastChar: string): Record<string, unknown>[] => Array.from({ length: 50 }, (_, i) => ({
      citationId: `c-${i}`,
      path: `src/f-${i}.ts`,
      startLine: 1,
      endLine: 100,
      objectId: `obj-${i}`,
      outcome: 'admitted',
      text: i === 49 ? `${bigBody}${lastChar}` : bigBody,
    }));
    const d1 = blockContentDigest({
      blockId: 'big-block',
      ownFields: { id: 'big-block', label: 'observed', text: 'Summarizes 50 files.' },
      citedSpans: makeSpans('A'),
      pinnedRevision: COMMIT,
      screeningPolicySha256: POLICY_SHA,
      withheld: false,
      uncitedJudgement: false,
    });
    const d2 = blockContentDigest({
      blockId: 'big-block',
      ownFields: { id: 'big-block', label: 'observed', text: 'Summarizes 50 files.' },
      citedSpans: makeSpans('B'),
      pinnedRevision: COMMIT,
      screeningPolicySha256: POLICY_SHA,
      withheld: false,
      uncitedJudgement: false,
    });
    expect(d1).toMatch(/^[0-9a-f]{64}$/u);
    expect(d2).toMatch(/^[0-9a-f]{64}$/u);
    expect(d1).not.toBe(d2);
  });
});
