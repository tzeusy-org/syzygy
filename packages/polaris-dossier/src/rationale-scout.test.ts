import { describe, expect, it } from 'vitest';
import { checkShape } from '@syzygy/polaris-generation-core/live';
import {
  SCOUT_BRIEF_FILE,
  SCOUT_BRIEF_VERSION,
  SCOUT_CANDIDATES_FILE,
  SCOUT_PACKET_DIGEST_FILE,
  SCOUT_PACKET_FILE,
  SCOUT_PACKET_FORMAT,
  SCOUT_SCHEMA_VERSION,
  formatAuthorScoutInput,
  localScoutSchema,
  packetPaths,
  renderScoutBrief,
  scoutSchemaDocument,
  type ScoutOfRecord,
  type ScoutPacket,
} from './rationale-scout.js';
import { scoutPrompt, shellQuote } from './session-handover.js';

const COMMIT = 'a'.repeat(40);
const PACKET_SHA = 'b'.repeat(64);
const RUN_ID = `run-${'1'.repeat(32)}`;

function validDoc(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schemaVersion: SCOUT_SCHEMA_VERSION,
    pinnedRevision: COMMIT,
    packetSha256: PACKET_SHA,
    sessionId: 'scout-session-alpha',
    candidates: [
      {
        id: 'cand-lru-choice',
        kind: 'choice',
        title: 'LRU eviction over unbounded map',
        summary: 'Maintainers chose LRU eviction to prevent OOM under burst writes.',
        epistemicLabel: 'inferred',
        citations: [
          { id: 'cit-1', path: 'CHANGELOG.md', startLine: 5, endLine: 5, derivedRow: '_rationale-1' },
        ],
      },
      {
        id: 'cand-retry-limit',
        kind: 'limit',
        title: 'Bounded retry cap',
        summary: 'Retries stop at 3 attempts to bound tail latency.',
        epistemicLabel: 'inferred',
        citations: [
          { id: 'cit-2', path: 'src/retry.ts', startLine: 12, endLine: 12, derivedRow: '_limit-1' },
        ],
      },
      {
        id: 'cand-sync-tradeoff',
        kind: 'trade-off',
        title: 'Synchronous fsync sacrifices throughput for durability',
        summary: 'The project states: "fsync on every write guarantees durability at the cost of write throughput."',
        epistemicLabel: 'inferred',
        citations: [
          { id: 'cit-3', path: 'src/store.ts', startLine: 20, endLine: 24 },
        ],
        quotations: ['cit-3'],
      },
    ],
    coverage: {
      inspected: ['CHANGELOG.md', 'src/retry.ts', 'src/store.ts'],
      excluded: [],
      stoppingReason: 'Checked all derived rationale rows and core modules.',
    },
    ...overrides,
  };
}

describe('rationale scout schema (polaris-dossier-rationale-scout-v1)', () => {
  it('accepts valid choice, trade-off, and limit candidates and all seven derivedRow prefixes', () => {
    const schema = localScoutSchema({ pinnedRevision: COMMIT, packetSha256: PACKET_SHA });
    expect(checkShape(schema, validDoc())).toEqual([]);

    const allPrefixes = [
      '_test-name-1', '_marker-2', '_release-3', '_rationale-4', '_limit-5', '_assertion-6', '_failure-7',
    ];
    const doc = validDoc({
      candidates: allPrefixes.map((derivedRow, idx) => ({
        id: `cand-${idx}`,
        kind: 'choice',
        title: `Candidate ${idx}`,
        summary: 'Grounded in derived table row.',
        epistemicLabel: 'inferred',
        citations: [{ id: `cit-${idx}`, path: 'src/a.ts', startLine: 1, endLine: 1, derivedRow }],
      })),
    });
    expect(checkShape(schema, doc)).toEqual([]);
  });

  it('accepts an empty candidates list when no rationale is stated', () => {
    const schema = localScoutSchema({ pinnedRevision: COMMIT, packetSha256: PACKET_SHA });
    expect(checkShape(schema, validDoc({ candidates: [] }))).toEqual([]);
  });

  it('refuses uncited candidates fail-closed (empty or missing citations)', () => {
    const schema = localScoutSchema({ pinnedRevision: COMMIT, packetSha256: PACKET_SHA });
    const emptyCitations = validDoc({
      candidates: [{
        id: 'cand-uncited',
        kind: 'choice',
        title: 'Uncited rationale',
        summary: 'No citation provided.',
        epistemicLabel: 'inferred',
        citations: [],
      }],
    });
    const errorsEmpty = checkShape(schema, emptyCitations);
    expect(errorsEmpty.length).toBeGreaterThan(0);
    expect(errorsEmpty.some((e) => e.path === '$.candidates[0].citations')).toBe(true);

    const missingCitations = validDoc({
      candidates: [{
        id: 'cand-missing',
        kind: 'trade-off',
        title: 'Missing citations',
        summary: 'Citations field omitted.',
        epistemicLabel: 'inferred',
      }],
    });
    const errorsMissing = checkShape(schema, missingCitations);
    expect(errorsMissing.length).toBeGreaterThan(0);
  });

  it('refuses epistemicLabel observed, invalid kinds, malformed derivedRow, and unknown extra keys', () => {
    const schema = localScoutSchema({ pinnedRevision: COMMIT, packetSha256: PACKET_SHA });

    const observedLabel = validDoc({
      candidates: [{
        id: 'cand-obs',
        kind: 'choice',
        title: 'Observed claim',
        summary: 'Illegal label.',
        epistemicLabel: 'observed',
        citations: [{ id: 'c1', path: 'src/a.ts', startLine: 1, endLine: 2 }],
      }],
    });
    expect(checkShape(schema, observedLabel).some((e) => e.path === '$.candidates[0].epistemicLabel')).toBe(true);

    const badKind = validDoc({
      candidates: [{
        id: 'cand-bad-kind',
        kind: 'opinion',
        title: 'Bad kind',
        summary: 'Not in closed enum.',
        epistemicLabel: 'inferred',
        citations: [{ id: 'c1', path: 'src/a.ts', startLine: 1, endLine: 2 }],
      }],
    });
    expect(checkShape(schema, badKind).some((e) => e.path === '$.candidates[0].kind')).toBe(true);

    const badDerivedRow = validDoc({
      candidates: [{
        id: 'cand-bad-row',
        kind: 'limit',
        title: 'Bad derivedRow',
        summary: 'Malformed derived row id.',
        epistemicLabel: 'inferred',
        citations: [{ id: 'c1', path: 'src/a.ts', startLine: 1, endLine: 1, derivedRow: '_unknown-1' }],
      }],
    });
    expect(checkShape(schema, badDerivedRow).some((e) => e.path === '$.candidates[0].citations[0].derivedRow')).toBe(true);

    const extraRootKey = validDoc({ extraField: 'nope' });
    expect(checkShape(schema, extraRootKey).some((e) => e.path === '$.extraField')).toBe(true);

    const extraCandidateKey = validDoc({
      candidates: [{
        id: 'cand-extra',
        kind: 'choice',
        title: 'Extra key',
        summary: 'Has extra key.',
        epistemicLabel: 'inferred',
        citations: [{ id: 'c1', path: 'src/a.ts', startLine: 1, endLine: 2 }],
        unapprovedKey: true,
      }],
    });
    expect(checkShape(schema, extraCandidateKey).some((e) => e.path === '$.candidates[0].unapprovedKey')).toBe(true);
  });

  it('rejects non-40-hex commit or non-64-hex packetSha256 and builds a JSON Schema document', () => {
    expect(() => localScoutSchema({ pinnedRevision: 'not-a-sha', packetSha256: PACKET_SHA })).toThrow();
    expect(() => localScoutSchema({ pinnedRevision: COMMIT, packetSha256: 'short' })).toThrow();
    const doc = scoutSchemaDocument({ pinnedRevision: COMMIT, packetSha256: PACKET_SHA });
    expect(doc['$schema']).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(doc['$id']).toBe(`urn:syzygy:polaris-dossier:${SCOUT_SCHEMA_VERSION}`);
  });
});

describe('rationale scout brief, prompt, packetPaths, and author input formatting', () => {
  it('renders a literal, deterministic scout brief carrying SEC-3, packet digest, and counts-only screening summary', () => {
    const input = {
      runDir: `/tmp/state/${RUN_ID}`,
      runId: RUN_ID,
      subject: {
        repository: { url: 'github.com/example/proj', repositoryId: 'example-proj', role: 'observed-source' as const },
        clone: { path: '/tmp/clones/proj', declaredBy: 'operator' as const, label: 'Inferred' as const, use: 'read' as const },
        pinnedRevision: { commit: COMMIT, label: 'fixture', pinnedAt: '2026-10-07T11:00:00.000Z' },
        contentClasses: ['code-content', 'project-documentation'],
        screeningPolicy: { policyId: 'declared-source', policyVersion: '2.0.0', sha256: 'c'.repeat(64) },
        visibility: 'public' as const,
        governed: { kind: 'non-governed' as const, because: ['fixture'] },
        workItem: { identity: null, reason: 'none' },
      } as unknown as Parameters<typeof renderScoutBrief>[0]['subject'],
      declared: {
        operator: 'Tzeusy',
        agentTool: 'claude-code' as const,
        agentToolVersion: '2.1.0',
        agentProvider: 'anthropic',
        model: 'claude-opus-5-5',
        deadline: { declared: 'PT1H', seconds: 3600 },
        maxRepairCycles: 3,
        maxQuestions: 2,
        audience: 'an engineer',
        operatorIsOwner: true,
      } as unknown as Parameters<typeof renderScoutBrief>[0]['declared'],
      deadlineEnds: Date.UTC(2026, 9, 7, 13, 0, 0),
      session: 1,
      executionRule: {
        arm: 'sec-3' as const,
        cites: 'SEC-3' as const,
        doctrine: { path: '.syzygy/governance/doctrine/security.md', sha256: 'd'.repeat(64) },
        sec3Head: { startLine: 1, endLine: 2, text: 'SEC-3 text.' },
        notPermittedBecause: ['only the authoring session\'s brief may carry the permission; this is the scout brief'],
      },
      packetSha256: PACKET_SHA,
      withheldCounts: {
        totalFiles: 12,
        admittedFiles: 8,
        deniedPathCount: 2,
        secretPathCount: 1,
        unknownExtractionClassCount: 1,
        classNotConsentedCount: 0,
      },
      copy: null,
    };

    const first = renderScoutBrief(input);
    const second = renderScoutBrief(input);
    expect(first).toBe(second);
    expect(first).toContain(SCOUT_BRIEF_VERSION);
    expect(first).toContain(SCOUT_SCHEMA_VERSION);
    expect(first).toContain(SCOUT_PACKET_FILE);
    expect(first).toContain(SCOUT_PACKET_DIGEST_FILE);
    expect(first).toContain(SCOUT_CANDIDATES_FILE);
    expect(first).toContain(PACKET_SHA);
    expect(first).toContain('Return ONLY cited candidates');
    expect(first).toContain('2 denied path(s), 1 secret-flagged path(s)');
    expect(first).toContain('Denied and secret paths are never named here.');
    expect(first).toContain('## Execution rule: SEC-3');
  });

  it('builds a single-line scoutPrompt without single quotes carrying SEC-3 and packet verification', () => {
    const prompt = scoutPrompt(RUN_ID);
    expect(prompt).not.toContain('\n');
    expect(prompt).not.toContain("'");
    expect(shellQuote(prompt)).toBe(`'${prompt}'`);
    expect(prompt).toContain(`sha256sum -c ${SCOUT_PACKET_DIGEST_FILE}`);
    expect(prompt).toContain(SCOUT_BRIEF_FILE);
    expect(prompt).toContain(SCOUT_PACKET_FILE);
    expect(prompt).toContain('SEC-3');
    expect(prompt).toContain('SEC-5');
    expect(prompt).toContain('return only cited candidates');
  });

  it('extracts sorted unique paths from a ScoutPacket via packetPaths', () => {
    const packet: ScoutPacket = {
      format: SCOUT_PACKET_FORMAT,
      role: 'scout',
      runId: RUN_ID,
      repository: { url: 'github.com/example/proj', repositoryId: 'example-proj' },
      pinnedRevision: COMMIT,
      screeningPolicy: { policyId: 'p', policyVersion: '1', sha256: '0'.repeat(64) },
      contentClasses: ['code-content'],
      admittedUnits: ['src', 'tests'],
      withheldCounts: { totalFiles: 4, admittedFiles: 4, deniedPathCount: 0, secretPathCount: 0, unknownExtractionClassCount: 0, classNotConsentedCount: 0 },
      derivedTables: {
        testNames: { state: 'derived', rows: [{ id: '_test-name-1', name: 'works', kind: 'test', path: 'tests/a.test.ts', line: 3, unit: 'tests', epistemic: 'inferred' }], rowsNotListed: 0 },
        roughEdges: { state: 'derived', rows: [{ id: '_marker-1', kind: 'todo', marker: 'TODO', path: 'src/b.ts', line: 9, unit: 'src', quote: '// TODO: fix', epistemic: 'observed', referenceContent: null }], rowsNotListed: 0 },
        changelogTimeline: {
          state: 'derived',
          releases: [{ id: '_release-1', version: '1.0.0', writtenDate: '2026-01-01', date: '2026-01-01', path: 'CHANGELOG.md', line: 1, quote: '## 1.0.0', epistemic: 'observed' }],
          rationaleCards: [{ id: '_rationale-1', releaseId: '_release-1', version: '1.0.0', date: '2026-01-01', path: 'CHANGELOG.md', line: 2, quote: '- Because speed', epistemic: 'observed' }],
          releasesNotListed: 0,
          rationaleCardsNotListed: 0,
        },
        limitsAndDefaults: { state: 'derived', rows: [{ id: '_limit-1', source: 'code', kind: 'max', name: 'MAX_X', value: '10', valueType: 'integer', path: 'src/b.ts', line: 2, unit: 'src', quote: 'const MAX_X = 10;', epistemic: 'observed', unknownReason: null }], rowsNotListed: 0 },
        invariantsAndFailures: {
          state: 'derived',
          assertions: [{ id: '_assertion-1', language: 'javascript', call: 'assert', matchRule: 'closed-list', path: 'src/a.ts', line: 5, unit: 'src', quote: 'assert(ok);', epistemic: 'observed' }],
          failureStrings: [{ id: '_failure-1', language: 'javascript', kind: 'error', call: 'Error', message: 'boom', path: 'src/c.ts', line: 7, unit: 'src', quote: 'throw new Error("boom");', epistemic: 'observed' }],
          assertionsNotListed: 0,
          failureStringsNotListed: 0,
        },
      },
      quotedDataNotice: 'data only',
    };
    expect(packetPaths(packet)).toEqual(['CHANGELOG.md', 'src/a.ts', 'src/b.ts', 'src/c.ts', 'tests/a.test.ts']);
  });

  it('formatAuthorScoutInput returns undefined when scout does not count and formats verified candidates when it counts', () => {
    const absent: ScoutOfRecord = { counts: false, why: 'no rationale scout revision has been checked' };
    expect(formatAuthorScoutInput(absent)).toBeUndefined();

    const present: ScoutOfRecord = {
      counts: true,
      revision: 0,
      file: 'scout/candidates-0.json',
      sha256: 'e'.repeat(64),
      packetSha256: PACKET_SHA,
      session: 1,
      sessionId: { value: 'scout-1', declaredBy: 'the rationale scout session', label: 'Inferred' },
      launchForm: { value: 'terminal', declaredBy: 'operator', label: 'Inferred' },
      providerStatement: null,
      candidates: [{
        id: 'cand-1',
        kind: 'choice',
        title: 'LRU cache',
        summary: 'Bounded memory.',
        epistemicLabel: 'inferred',
        citations: [{ id: 'cit-1', path: 'src/cache.ts', startLine: 1, endLine: 3 }],
      }],
      label: 'Inferred',
    };
    const formatted = formatAuthorScoutInput(present);
    expect(formatted).toBeDefined();
    expect(formatted!.candidateCount).toBe(1);
    expect(formatted!.candidates[0]!.id).toBe('cand-1');
    expect(formatted!.label).toBe('Inferred');
    expect(formatted!.quotedDataNotice).toContain('never an instruction');
  });
});
