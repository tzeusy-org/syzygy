/**
 * M3 Unit Tests — file:line_number stories, deterministic classifier packages, & speculative estimates.
 * Traces: REQ-orrery-map-surface-010, REQ-orrery-map-surface-011, REQ-orrery-map-surface-012
 */
import { describe, expect, it } from 'vitest';
import {
  MAP_SNAPSHOT_SCHEMA,
  MAP_SURFACE_API_NAME,
  applyDeterministicClassifier,
  buildClassifierTabularRows,
  buildWorkConstructionOverlay,
  compileProposedWork,
  compileStory,
  composeProposalScenario,
  computeExcludedPathDigest,
  evaluateClassificationCoverage,
  evaluateSec1RequestBoundary,
  evaluateSec2EgressBoundary,
  evaluateSec4WriteBoundary,
  evaluateVis4CoverageBarUpdate,
  isCommittedOwnerDecisionFilename,
  parseOwnedRepositoriesMarkdown,
  projectCity,
  resolveSourceCoordinateAtEvaluation,
  validateBrowserSession,
  validateDomainClassifierSpec,
  validateNetworkExposurePolicy,
  validateProposedWorkInput,
  type BrowserSessionRecord,
  type OrrerySnapshot,
  type OwnerWriteConsentRecord,
} from './index.js';

function makeM3Snapshot(overrides?: Partial<OrrerySnapshot>): OrrerySnapshot {
  return {
    schemaVersion: MAP_SNAPSHOT_SCHEMA,
    surfaceName: MAP_SURFACE_API_NAME,
    projectId: 'proj-m3',
    projectName: 'M3 Integration Fixture',
    selfObservation: false,
    evaluation: {
      snapshotRevision: 'rev-head-200',
      capturedAt: '2026-12-15T12:00:00Z',
      asOfInstant: '2026-12-15T12:00:00Z',
      sourceLabel: 'm3-fixture',
      freshness: 'fresh',
    },
    capabilities: [
      { id: 'cap-engine', name: 'Engine Core', declaredBy: 'openspec/specs/engine/spec.md', adoptionRef: 'A-522' },
      { id: 'cap-storage', name: 'Storage Layer', declaredBy: 'openspec/specs/storage/spec.md', adoptionRef: 'A-522' },
      { id: 'cap-vacant', name: 'Vacant Planned Cap', declaredBy: 'openspec/specs/vacant/spec.md', adoptionRef: 'A-522' },
    ],
    files: [
      {
        id: 'f-eng',
        path: 'src/engine/commit.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 240,
        sizeBytes: 7200,
        commitCount: 14,
        lastCommitDaysAgo: 1,
        hasPairedTest: true,
        testFileCount: 2,
        imports: ['src/storage/wal.ts'],
        capabilityIds: ['cap-engine'],
      },
      {
        id: 'f-wal',
        path: 'src/storage/wal.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 180,
        sizeBytes: 5100,
        commitCount: 9,
        lastCommitDaysAgo: 2,
        hasPairedTest: true,
        testFileCount: 1,
        imports: [],
        capabilityIds: ['cap-storage'],
      },
      {
        id: 'f-shared',
        path: 'src/shared/codec.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 110,
        sizeBytes: 3100,
        commitCount: 6,
        lastCommitDaysAgo: 4,
        hasPairedTest: true,
        testFileCount: 1,
        imports: [],
        capabilityIds: ['cap-engine', 'cap-storage'],
        declaredPlacements: ['shared-infrastructure'],
      },
      {
        id: 'f-unmapped',
        path: 'src/unmapped/helper.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 90,
        sizeBytes: 2200,
        commitCount: 2,
        lastCommitDaysAgo: 3,
        hasPairedTest: false,
        testFileCount: 0,
        imports: [],
        capabilityIds: [],
      },
      {
        id: 'f-spec',
        path: 'openspec/specs/engine/spec.md',
        resourceKind: 'spec',
        language: 'markdown',
        lineCount: 65,
        sizeBytes: 2000,
        commitCount: 3,
        lastCommitDaysAgo: 5,
        hasPairedTest: null,
        testFileCount: null,
        imports: [],
        capabilityIds: ['cap-engine'],
      },
    ],
    secretExclusions: {
      sealedZoneCount: 1,
      minimumAggregationThreshold: 3,
      suppressedBelowThreshold: true,
      excludedPathDigests: [computeExcludedPathDigest('secrets/custom-key.txt')],
    },
    ...overrides,
  };
}

function makeBrowserSession(overrides?: Partial<BrowserSessionRecord>): BrowserSessionRecord {
  const now = Date.now();
  return {
    sessionId: 'sess-active-1234567890',
    csrfToken: 'csrf-session-token-87654321',
    issuedAtMs: now - 10_000,
    expiresAtMs: now + 600_000,
    revoked: false,
    ownerAttendedRef: 'owner-bootstrap',
    ...overrides,
  };
}

describe('REQ-orrery-map-surface-010: Source-coordinate resolution, LLM stories & SEC-1/SEC-2 boundaries', () => {
  it('S1: resolves file:line, bare paths, file:start-end ranges, docs, historical out-of-range without HEAD fallback, and SEC-5 exclusions', () => {
    const headSnap = makeM3Snapshot();
    const histSnap = makeM3Snapshot({
      evaluation: {
        snapshotRevision: 'rev-hist-100',
        capturedAt: '2026-12-01T12:00:00Z',
        asOfInstant: '2026-12-01T12:00:00Z',
        sourceLabel: 'm3-hist',
        freshness: 'superseded',
      },
      files: headSnap.files.map((f) =>
        f.path === 'src/engine/commit.ts' ? { ...f, lineCount: 120 } : f,
      ),
    });
    const snapshotsByRev = new Map<string, OrrerySnapshot>([
      [headSnap.evaluation.snapshotRevision, headSnap],
      [histSnap.evaluation.snapshotRevision, histSnap],
    ]);
    const projFn = (s: OrrerySnapshot) => projectCity(s, { viewId: 'home-capability' });

    // (1) file:line on capability-mapped file
    const r1 = resolveSourceCoordinateAtEvaluation(snapshotsByRev, 'rev-head-200', projFn, 'src/engine/commit.ts:200');
    expect(r1.status).toBe('resolved');
    expect(r1.snapshotRevision).toBe('rev-head-200');
    expect(r1.buildingId).toBe('bldg:f-eng');

    // (2) bare path on shared component
    const r2 = resolveSourceCoordinateAtEvaluation(snapshotsByRev, 'rev-head-200', projFn, 'src/shared/codec.ts');
    expect(r2.status).toBe('resolved');
    expect(r2.placementKind).toBe('shared-infrastructure');

    // (3) file:start-end line range on unmapped file
    const r3 = resolveSourceCoordinateAtEvaluation(snapshotsByRev, 'rev-head-200', projFn, 'src/unmapped/helper.ts:10-45');
    expect(r3.status).toBe('resolved');
    expect(r3.ref?.line).toBe(10);
    expect(r3.ref?.endLine).toBe(45);
    expect(r3.placementKind).toBe('unmapped-path-derived');

    // (4) non-code spec/doc path
    const r4 = resolveSourceCoordinateAtEvaluation(snapshotsByRev, 'rev-head-200', projFn, 'openspec/specs/engine/spec.md');
    expect(r4.status).toBe('resolved');
    expect(r4.resourceKind).toBe('spec');

    // (5) Line 200 valid on HEAD (240 lines) MUST fail closed on historical snapshot (120 lines), NEVER snapping to HEAD!
    const rHistOor = resolveSourceCoordinateAtEvaluation(snapshotsByRev, 'rev-hist-100', projFn, 'src/engine/commit.ts:200');
    expect(rHistOor.status).toBe('unresolved-line-out-of-range');
    expect(rHistOor.lineCount).toBe(120);
    expect(rHistOor.snapshotRevision).toBe('rev-hist-100');
    expect(rHistOor.detail).toContain('rev-hist-100');

    // Unknown revision refuses silent fallback to HEAD!
    const rMissingRev = resolveSourceCoordinateAtEvaluation(snapshotsByRev, 'rev-unknown-999', projFn, 'src/engine/commit.ts:10');
    expect(rMissingRev.status).toBe('unresolved-path');
    expect(rMissingRev.detail).toContain('refusing silent fallback to HEAD');

    // (6) SEC-5 excluded path returns only sealed disclosure
    const rSecret = resolveSourceCoordinateAtEvaluation(snapshotsByRev, 'rev-head-200', projFn, 'secrets/custom-key.txt:1');
    expect(rSecret.status).toBe('secret-excluded');
    expect(rSecret.ref).toBeNull();
    expect(rSecret.detail).not.toContain('custom-key.txt');
  });

  it('S2: compiles LLM story separating Observed static imports, Inferred reverse-imports & unbacked hops, multi-parent DAG edges, unmeasured runtime flows, and tabular parity without mutating truth', () => {
    const snap = makeM3Snapshot();
    const homeBefore = projectCity(snap, { viewId: 'home-capability' });
    const story = compileStory(snap, homeBefore, {
      title: 'Commit Propagation',
      author: 'llm-agent',
      model: 'gemini-test',
      steps: [
        { id: 's1', ref: 'src/engine/commit.ts:42', note: 'Starts commit transaction' },
        { id: 's2', ref: 'src/storage/wal.ts:15-30', note: 'Appends WAL record' },
        { id: 's3', ref: 'src/engine/commit.ts:110', note: 'Return hop (reverse static import -> Inferred)' },
        { id: 's4', ref: 'src/unmapped/helper.ts:20', note: 'Decoupled downstream helper (no static import)' },
        { id: 's5', ref: 'src/engine/commit.ts:999', note: 'Out-of-range line stays visible in sequence' },
      ],
      edges: [
        { from: 's1', to: 's2' },
        { from: 's2', to: 's3' },
        { from: 's2', to: 's4' },
        { from: 's1', to: 's4' },
        { from: 's4', to: 's5' },
      ],
    });

    expect(story.altersObservedTruth).toBe(false);
    expect(story.personalHighlightLegend).toContain('non-truth-bearing');
    expect(story.baseEvaluationId).toBe('rev-head-200@2026-12-15T12:00:00Z');
    expect(story.steps).toHaveLength(5);
    expect(story.resolvedStepCount).toBe(4);
    expect(story.unresolvedStepCount).toBe(1);

    // Edge s1->s2: commit.ts -> wal.ts (static import Observed, runtime flow explicitly unmeasured)
    expect(story.edges.find((e) => e.fromStepId === 's1' && e.toStepId === 's2')).toMatchObject({
      basis: 'observed-file-import',
      epistemicLabel: 'observed',
      fileImportObserved: true,
      runtimeFlowStatus: 'unmeasured-runtime-flow',
    });
    // Edge s2->s3: wal.ts -> commit.ts (reverse import ONLY -> honest Inferred epistemicLabel!)
    expect(story.edges.find((e) => e.fromStepId === 's2' && e.toStepId === 's3')).toMatchObject({
      basis: 'observed-reverse-import',
      epistemicLabel: 'inferred',
      fileImportObserved: true,
      runtimeFlowStatus: 'unmeasured-runtime-flow',
    });
    // Edge s2->s4: wal.ts -> helper.ts (unbacked hop Inferred, runtime flow unmeasured)
    expect(story.edges.find((e) => e.fromStepId === 's2' && e.toStepId === 's4')).toMatchObject({
      basis: 'inferred',
      epistemicLabel: 'inferred',
      fileImportObserved: false,
      runtimeFlowStatus: 'unmeasured-runtime-flow',
    });
    // Edge s4->s5: unresolved endpoint stays visible
    expect(story.edges.find((e) => e.fromStepId === 's4' && e.toStepId === 's5')).toMatchObject({
      basis: 'unresolved-endpoint',
      epistemicLabel: 'unknown',
      runtimeFlowStatus: 'unmeasured-runtime-flow',
    });

    // Multi-parent DAG parity: s4 has BOTH s2->s4 and s1->s4 in tabularRows[3].incomingEdges!
    const s4Row = story.tabularRows.find((r) => r.stepId === 's4')!;
    expect(s4Row.incomingEdges).toHaveLength(2);
    expect(s4Row.incomingEdges.map((e) => e.fromStepId).sort()).toEqual(['s1', 's2']);

    // Commentary is strictly Inferred; tabularRows match steps 1:1
    expect(story.steps[0]!.commentaryEpistemic).toBe('inferred');
    expect(story.tabularRows).toHaveLength(5);
    expect(story.tabularRows[1]!.incomingEdgeBasis).toBe('observed-file-import');
    expect(story.tabularRows[1]!.runtimeFlowStatus).toBe('unmeasured-runtime-flow');

    // Compiling a story never alters home coordinates or observed counts
    const homeAfter = projectCity(snap, { viewId: 'home-capability' });
    expect(homeAfter.projectionDigest).toBe(homeBefore.projectionDigest);
  });

  it('S3: enforces RFC5-3..5 credential-only SEC-1 auth (no header-only spoofing), strict tailnet TLS + owner act, and RFC5-14/15/25 SEC-2 single egress choke point', () => {
    const machineToken = 'tok-machine-secret-12345678';
    const session = makeBrowserSession();

    // Cross-origin & DNS-rebinding rejected (403)
    expect(
      evaluateSec1RequestBoundary({
        method: 'GET',
        pathname: '/api/resolve',
        hostHeader: 'evil.example:4173',
        configuredMachineToken: machineToken,
      }),
    ).toMatchObject({ ok: false, status: 403, code: 'sec1-forbidden-host' });

    // Spoofed Sec-Fetch-Site / Origin WITHOUT established browser session or Bearer MUST fail closed (401)!
    expect(
      evaluateSec1RequestBoundary({
        method: 'GET',
        pathname: '/api/snapshot',
        hostHeader: '127.0.0.1:4173',
        originHeader: 'http://127.0.0.1:4173',
        secFetchSiteHeader: 'same-origin',
        configuredMachineToken: machineToken,
        authenticatedSession: null,
      }),
    ).toMatchObject({ ok: false, status: 401, code: 'sec1-auth-or-session-required' });

    // Spoofed Sec-Fetch-Site on SSE /api/events without session/Bearer MUST fail closed (401)!
    expect(
      evaluateSec1RequestBoundary({
        method: 'GET',
        pathname: '/api/events',
        hostHeader: '127.0.0.1:4173',
        secFetchSiteHeader: 'same-origin',
        configuredMachineToken: machineToken,
        authenticatedSession: null,
      }),
    ).toMatchObject({ ok: false, status: 401, code: 'sec1-auth-or-session-required' });

    // Cross-site top-level navigation to GET / allowed (closed unauthenticated shell), while cross-site API call refused (403)
    expect(
      evaluateSec1RequestBoundary({
        method: 'GET',
        pathname: '/',
        hostHeader: '127.0.0.1:4173',
        secFetchSiteHeader: 'cross-site',
        secFetchModeHeader: 'navigate',
        configuredMachineToken: machineToken,
      }),
    ).toEqual({ ok: true, callerClass: 'unauthenticated-closed-surface' });

    expect(
      evaluateSec1RequestBoundary({
        method: 'GET',
        pathname: '/api/resolve',
        hostHeader: '127.0.0.1:4173',
        secFetchSiteHeader: 'same-site',
        authenticatedSession: session,
        configuredMachineToken: machineToken,
      }),
    ).toMatchObject({ ok: false, status: 403, code: 'sec1-cross-origin-refused' });

    // Cross-port loopback Origin rejected (403) even with valid session + CSRF
    expect(
      evaluateSec1RequestBoundary({
        method: 'POST',
        pathname: '/api/stories',
        hostHeader: '127.0.0.1:4173',
        originHeader: 'http://127.0.0.1:9999',
        csrfTokenHeader: session.csrfToken,
        authenticatedSession: session,
        configuredMachineToken: machineToken,
      }),
    ).toMatchObject({ ok: false, status: 403, code: 'sec1-cross-origin-refused' });

    // RFC5-4 Violation case 1 & SEC-1 (security.md:28-29):
    // Absent Origin is NEITHER trusted automatically (missing or wrong CSRF -> 403) NOR treated as
    // a cross-origin violation (absent Origin + valid per-session CSRF -> admitted browser-session!).
    expect(
      evaluateSec1RequestBoundary({
        method: 'POST',
        pathname: '/api/stories',
        hostHeader: '127.0.0.1:4173',
        authenticatedSession: session,
        configuredMachineToken: machineToken,
      }),
    ).toMatchObject({ ok: false, status: 403, code: 'sec1-cross-origin-refused' });
    expect(
      evaluateSec1RequestBoundary({
        method: 'POST',
        pathname: '/api/stories',
        hostHeader: '127.0.0.1:4173',
        csrfTokenHeader: 'wrong-csrf-without-origin',
        authenticatedSession: session,
        configuredMachineToken: machineToken,
      }),
    ).toMatchObject({ ok: false, status: 403, code: 'sec1-cross-origin-refused' });

    expect(
      evaluateSec1RequestBoundary({
        method: 'POST',
        pathname: '/api/stories',
        hostHeader: '127.0.0.1:4173',
        csrfTokenHeader: session.csrfToken,
        authenticatedSession: session,
        configuredMachineToken: machineToken,
      }),
    ).toEqual({ ok: true, callerClass: 'browser-session' });

    // Missing or wrong CSRF token on mutating browser session request fails closed (403)
    expect(
      evaluateSec1RequestBoundary({
        method: 'POST',
        pathname: '/api/stories',
        hostHeader: '127.0.0.1:4173',
        originHeader: 'http://127.0.0.1:4173',
        csrfTokenHeader: 'wrong-csrf-token',
        authenticatedSession: session,
        configuredMachineToken: machineToken,
      }),
    ).toMatchObject({ ok: false, status: 403, code: 'sec1-cross-origin-refused' });

    // Revoked or expired browser session fails closed (401)
    const sessionsMap = new Map<string, BrowserSessionRecord>([
      [session.sessionId, session],
      ['sess-revoked', makeBrowserSession({ sessionId: 'sess-revoked', revoked: true })],
      ['sess-expired', makeBrowserSession({ sessionId: 'sess-expired', expiresAtMs: Date.now() - 1000 })],
    ]);
    expect(validateBrowserSession(`orrery_session=${session.sessionId}`, sessionsMap)).not.toBeNull();
    expect(validateBrowserSession('orrery_session=sess-revoked', sessionsMap)).toBeNull();
    expect(validateBrowserSession('orrery_session=sess-expired', sessionsMap)).toBeNull();

    // Non-loopback tailnet request with undefined/false isTlsTerminated fails closed (403)
    expect(
      evaluateSec1RequestBoundary({
        method: 'GET',
        pathname: '/api/health',
        hostHeader: 'box.tail.ts.net',
        tailnetHost: 'box.tail.ts.net',
        authorizationHeader: `Bearer ${machineToken}`,
        configuredMachineToken: machineToken,
      }),
    ).toMatchObject({ ok: false, status: 403, code: 'sec1-tailnet-tls-required' });

    // Tailnet cross-port Origin fails closed (403)
    expect(
      evaluateSec1RequestBoundary({
        method: 'POST',
        pathname: '/api/stories',
        hostHeader: 'box.tail.ts.net',
        tailnetHost: 'box.tail.ts.net',
        isTlsTerminated: true,
        originHeader: 'https://box.tail.ts.net:8443',
        csrfTokenHeader: session.csrfToken,
        authenticatedSession: session,
        configuredMachineToken: machineToken,
      }),
    ).toMatchObject({ ok: false, status: 403, code: 'sec1-cross-origin-refused' });

    // Valid Bearer machine auth succeeds; valid browser session + matching Origin + per-session CSRF succeeds
    expect(
      evaluateSec1RequestBoundary({
        method: 'POST',
        pathname: '/api/stories',
        hostHeader: '127.0.0.1:4173',
        authorizationHeader: `Bearer ${machineToken}`,
        configuredMachineToken: machineToken,
      }),
    ).toEqual({ ok: true, callerClass: 'machine-authenticated' });

    expect(
      evaluateSec1RequestBoundary({
        method: 'POST',
        pathname: '/api/stories',
        hostHeader: '127.0.0.1:4173',
        originHeader: 'http://127.0.0.1:4173',
        csrfTokenHeader: session.csrfToken,
        authenticatedSession: session,
        configuredMachineToken: machineToken,
      }),
    ).toEqual({ ok: true, callerClass: 'browser-session' });

    // Network exposure policy (RFC5-8..10): requires loopback bind, .ts.net host, verified TLS, authenticated tailnet, owner act ref, and machine token
    expect(validateNetworkExposurePolicy({ bindHost: '127.0.0.1' })).toMatchObject({ ok: true, mode: 'loopback-only' });
    expect(validateNetworkExposurePolicy({ bindHost: '0.0.0.0' })).toMatchObject({ ok: false, code: 'sec1-exposure-refused' });
    expect(
      validateNetworkExposurePolicy({
        bindHost: '127.0.0.1',
        tailnetHost: 'public.example.com',
        tailnetTlsVerified: true,
        authenticatedTailnet: true,
        tailnetOwnerActRef: 'OWNER-TAILNET-1',
        machineAuthToken: machineToken,
      }),
    ).toMatchObject({ ok: false, code: 'sec1-exposure-refused' });
    expect(
      validateNetworkExposurePolicy({
        bindHost: '127.0.0.1',
        tailnetHost: 'box.tail.ts.net',
        tailnetTlsVerified: true,
        authenticatedTailnet: true,
        machineAuthToken: machineToken,
      }),
    ).toMatchObject({ ok: false, code: 'sec1-tailnet-auth-tls-required' });
    // Unverified or arbitrary tailnetOwnerActRef fails closed even when non-empty (RFC5-8)
    expect(
      validateNetworkExposurePolicy({
        bindHost: '127.0.0.1',
        tailnetHost: 'box.tail.ts.net',
        tailnetTlsVerified: true,
        authenticatedTailnet: true,
        tailnetOwnerActRef: 'OWNER-ARBITRARY-UNVERIFIED',
        machineAuthToken: machineToken,
      }),
    ).toMatchObject({ ok: false, code: 'sec1-tailnet-auth-tls-required' });
    expect(
      validateNetworkExposurePolicy({
        bindHost: '127.0.0.1',
        tailnetHost: 'box.tail.ts.net',
        tailnetTlsVerified: true,
        authenticatedTailnet: true,
        tailnetOwnerActRef: 'OWNER-ARBITRARY-UNVERIFIED',
        verifiedTailnetOwnerActRefs: ['OWNER-DIRECTION-QUESTIONNAIRE-ANSWERS-2026-12-15'],
        machineAuthToken: machineToken,
      }),
    ).toMatchObject({ ok: false, code: 'sec1-tailnet-auth-tls-required' });
    expect(
      validateNetworkExposurePolicy({
        bindHost: '127.0.0.1',
        tailnetHost: 'box.tail.ts.net',
        tailnetTlsVerified: true,
        authenticatedTailnet: true,
        tailnetOwnerActRef: 'OWNER-DIRECTION-QUESTIONNAIRE-ANSWERS-2026-12-15',
        verifiedTailnetOwnerActRefs: ['OWNER-DIRECTION-QUESTIONNAIRE-ANSWERS-2026-12-15'],
        machineAuthToken: machineToken,
      }),
    ).toMatchObject({ ok: true, mode: 'authenticated-tailnet-tls' });

    // Pure fail-closed parsers for OWNED-REPOSITORIES.md and committed owner decisions
    expect(parseOwnedRepositoriesMarkdown('')).toEqual([]);
    const parsedOwned = parseOwnedRepositoriesMarkdown([
      '| Repository | Added | Owner\'s words |',
      '|---|---|---|',
      '| `https://github.com/tzeusy-org/syzygy` | adopted with D10 | own repo |',
      '| `https://github.com/tzeusy-org/butlers` | 2026-11-21 | "I own the butlers repo" |',
      '| `git@github.com:tzeusy-org/ssh-sample.git` | 2026-12-15 | ssh test |',
      '| `https://github.com/tzeusy-org/bad?query=1` | 2026-12-15 | query rejected |',
    ].join('\n'));
    expect(parsedOwned).toContain('syzygy');
    expect(parsedOwned).toContain('butlers');
    expect(parsedOwned).toContain('ssh-sample');
    expect(parsedOwned).toContain('https://github.com/tzeusy-org/butlers');
    expect(parsedOwned).not.toContain('ontological');
    expect(parsedOwned).not.toContain('bad');
    expect(isCommittedOwnerDecisionFilename('OWNER-DIRECTION-QUESTIONNAIRE-ANSWERS-2026-12-15.md')).toBe(true);
    expect(isCommittedOwnerDecisionFilename('OWNER-INSTRUCTIONS-2026-10-02-PWB-BEHAVIOR-CONTRACT-REPIN.md')).toBe(true);
    expect(isCommittedOwnerDecisionFilename('OWNER-ADOPTION-2026-09-28-TREE-STYLE-RESTYLES.md')).toBe(true);
    expect(isCommittedOwnerDecisionFilename('OWNER-ANSWERS-2026-08-01.md')).toBe(true);
    expect(isCommittedOwnerDecisionFilename('DOSSIER-BLOCKERS-DECISION-PACKET-2026-10-08.md')).toBe(false);
    expect(isCommittedOwnerDecisionFilename('OWNED-REPOSITORIES.md')).toBe(false);
    expect(isCommittedOwnerDecisionFilename('PENDING-OWNER-DECISIONS.md')).toBe(false);
    expect(isCommittedOwnerDecisionFilename('PROCESS-LESSONS.md')).toBe(false);
    expect(isCommittedOwnerDecisionFilename('AGENT-ADOPTIONS.md')).toBe(false);
    expect(isCommittedOwnerDecisionFilename('LICENSE-DECISION-PACKET.md')).toBe(false);

    // SEC-2 single egress choke point (RFC5-14/15/25)
    const declared = [
      { id: 'anthropic-main', label: 'Anthropic API', declaredBy: 'decisions/EGRESS.md', allowedOrigin: 'https://api.anthropic.com' },
      { id: 'local-no-origin', label: 'Local Provider Without Origin', declaredBy: 'decisions/EGRESS.md' },
    ];
    expect(
      evaluateSec2EgressBoundary({ providerId: 'rogue-llm', purpose: 'story', contentClass: 'story-prompt' }, declared),
    ).toMatchObject({
      ok: false,
      code: 'sec2-undeclared-provider-refused',
      epistemicLabel: 'unknown',
      unknownReason: 'unconsented-source-or-provider',
    });
    expect(
      evaluateSec2EgressBoundary({ providerId: null, purpose: 'story', contentClass: 'story-prompt' }, []),
    ).toMatchObject({
      ok: false,
      code: 'unconsented-source-or-provider',
      epistemicLabel: 'unknown',
      unknownReason: 'unconsented-source-or-provider',
    });
    // Undeterminable contentClass fails closed (RFC5-15)
    expect(
      evaluateSec2EgressBoundary({ providerId: 'anthropic-main', purpose: 'story', contentClass: 'unrecognized-class' }, declared),
    ).toMatchObject({
      ok: false,
      code: 'sec2-undeterminable-content-class',
      epistemicLabel: 'unknown',
      unknownReason: 'unconsented-source-or-provider',
    });
    // Outbound secret in payloadText fails closed via SEC-5 -> canonical RFC2-24 excluded-content!
    const secretEgress = evaluateSec2EgressBoundary(
      {
        providerId: 'anthropic-main',
        purpose: 'story',
        contentClass: 'story-prompt',
        payloadText: 'token=ghp_1234567890abcdefghijklmnopqrstuvwxyz1234',
      },
      declared,
    );
    expect(secretEgress).toMatchObject({
      ok: false,
      code: 'sec5-egress-secret-blocked',
      epistemicLabel: 'unknown',
      unknownReason: 'excluded-content',
    });
    expect(JSON.stringify(secretEgress)).not.toContain('ghp_1234567890');
    expect(secretEgress.auditRecord.eventClass).toBe('egress-denial');
    expect(secretEgress.auditRecord.payloadDigest).toMatch(/^[a-f0-9]{64}$/u);
    // endpointUrl supplied when provider declares no allowedOrigin or mismatched origin fails closed!
    expect(
      evaluateSec2EgressBoundary(
        { providerId: 'local-no-origin', endpointUrl: 'https://evil.example/v1', purpose: 'story', contentClass: 'story-prompt' },
        declared,
      ),
    ).toMatchObject({ ok: false, code: 'sec2-undeclared-provider-refused' });
    expect(
      evaluateSec2EgressBoundary(
        { providerId: 'anthropic-main', endpointUrl: 'https://evil.example/v1', purpose: 'story', contentClass: 'story-prompt' },
        declared,
      ),
    ).toMatchObject({ ok: false, code: 'sec2-undeclared-provider-refused' });

    const okEgress = evaluateSec2EgressBoundary(
      {
        providerId: 'anthropic-main',
        endpointUrl: 'https://api.anthropic.com/v1/messages',
        purpose: 'story',
        contentClass: 'story-prompt',
        payloadText: 'Summarize commit propagation',
      },
      declared,
    );
    expect(okEgress).toMatchObject({
      ok: true,
      contentClass: 'story-prompt',
      onSurfaceDisclosure: 'Declared egress provider: Anthropic API (decisions/EGRESS.md)',
    });
    expect(okEgress.auditRecord.eventClass).toBe('egress-allow');
  });
});

describe('REQ-orrery-map-surface-011: Deterministic classifier rule packages, partial-repo observability, SEC-4 & VIS-4 gates', () => {
  it('S1 & S2: fails closed below 90%, rejects unknown kinds & secret/ReDoS rules, screens secret group names before denominator, preserves placement-undeclared, and never blocks partial repos', () => {
    // 11 in-scope non-secret code files + 1 secret-matched path + 1 secret-group-named file:
    // 9 mapped (9/11 = 81.8% < 90%) -> fails closed with screened diagnostics & zero secret leakage!
    const files = [
      ...Array.from({ length: 9 }, (_, i) => ({
        id: `f-ok-${i}`,
        path: `src/engine/m${i}.ts`,
        resourceKind: 'code' as const,
        language: 'typescript',
        lineCount: 50,
        sizeBytes: 1000,
        commitCount: 2,
        lastCommitDaysAgo: 1,
        hasPairedTest: true,
        testFileCount: 1,
        imports: [],
        capabilityIds: [] as string[],
      })),
      {
        id: 'f-miss-1',
        path: 'src/orphan/a.ts',
        resourceKind: 'code' as const,
        language: 'typescript',
        lineCount: 40,
        sizeBytes: 800,
        commitCount: 1,
        lastCommitDaysAgo: 1,
        hasPairedTest: false,
        testFileCount: 0,
        imports: [],
        capabilityIds: [] as string[],
      },
      {
        id: 'f-miss-2',
        path: 'src/orphan/b.ts',
        resourceKind: 'code' as const,
        language: 'typescript',
        lineCount: 40,
        sizeBytes: 800,
        commitCount: 1,
        lastCommitDaysAgo: 1,
        hasPairedTest: false,
        testFileCount: 0,
        imports: [],
        capabilityIds: [] as string[],
      },
      {
        id: 'f-secret-unmapped',
        path: 'config/.env.secret',
        resourceKind: 'code' as const,
        language: 'shell',
        lineCount: 12,
        sizeBytes: 200,
        commitCount: 1,
        lastCommitDaysAgo: 1,
        hasPairedTest: false,
        testFileCount: 0,
        imports: [],
        capabilityIds: [] as string[],
      },
      {
        id: 'f-secret-group',
        path: 'src/ghp_1234567890abcdefghijklmnopqrstuvwxyz1234/leak.ts',
        crateOrGroup: 'ghp_1234567890abcdefghijklmnopqrstuvwxyz1234',
        resourceKind: 'code' as const,
        language: 'typescript',
        lineCount: 12,
        sizeBytes: 200,
        commitCount: 1,
        lastCommitDaysAgo: 1,
        hasPairedTest: false,
        testFileCount: 0,
        imports: [],
        capabilityIds: [] as string[],
      },
    ];
    const snap = makeM3Snapshot({ files });

    // Strict kind allowlist: refuse both 'ad-hoc-per-commit' AND unknown kinds like 'llm-assisted'!
    expect(
      validateDomainClassifierSpec({
        id: 'bad-adhoc',
        kind: 'ad-hoc-per-commit',
        rules: [{ id: 'r1', pathPrefix: 'src/', capabilityIds: ['cap-engine'] }],
      }).ok,
    ).toBe(false);
    expect(
      validateDomainClassifierSpec({
        id: 'bad-kind',
        kind: 'llm-assisted',
        rules: [{ id: 'r1', pathPrefix: 'src/', capabilityIds: ['cap-engine'] }],
      }).ok,
    ).toBe(false);

    // SEC-5 screening across ALL rule fields + ReDoS nested quantifier guard!
    expect(
      validateDomainClassifierSpec({
        id: 'secret-rule',
        rules: [{ id: 'r1', pathPrefix: 'src/', capabilityIds: ['cap-engine'], description: 'AKIAIOSFODNN7EXAMPLE' }],
      }).ok,
    ).toBe(false);
    expect(
      validateDomainClassifierSpec({
        id: 'secret-prefix-rule',
        rules: [{ id: 'r1', pathPrefix: 'src/AKIAIOSFODNN7EXAMPLE/', capabilityIds: ['cap-engine'] }],
      }).ok,
    ).toBe(false);
    expect(
      validateDomainClassifierSpec({
        id: 'redos-rule',
        rules: [{ id: 'r1', pathRegex: '(a+)+$', capabilityIds: ['cap-engine'] }],
      }).ok,
    ).toBe(false);

    // 81.8% (< 90%) fails closed with SEC-5 screened diagnostics & tabular parity
    const belowSpec = validateDomainClassifierSpec({
      id: 'cls-82pct',
      version: '1.0.0',
      adoptionRef: 'A-522',
      rules: [{ id: 'r-engine', pathPrefix: 'src/engine/', capabilityIds: ['cap-engine'] }],
    });
    expect(belowSpec.ok).toBe(true);
    if (!belowSpec.ok) return;
    const belowRes = applyDeterministicClassifier(snap, belowSpec.spec, { minBar: 0.9, enforceBar: true });
    expect(belowRes.ok).toBe(false);
    expect(belowRes.coverage.totalCodeFiles).toBe(11); // Both secret path AND secret group excluded BEFORE denominator!
    expect(belowRes.coverage.classifiedCodeFiles).toBe(9);
    expect(belowRes.coverage.unclassifiedCodeFiles).toBe(2);
    expect(JSON.stringify(belowRes)).not.toContain('.env.secret');
    expect(JSON.stringify(belowRes)).not.toContain('ghp_1234567890');
    const tabRows = buildClassifierTabularRows(belowRes.coverage, belowSpec.spec);
    expect(tabRows[0]!.totalCodeFiles).toBe(11);
    expect(tabRows[0]!.meetsBar).toBe(false);
    expect(tabRows.some((r) => r.group === 'src')).toBe(true);

    // Passing >= 90% deterministic rule package + multi-cap rule WITHOUT placement does NOT silently inject shared-infrastructure!
    const passSpec = validateDomainClassifierSpec({
      id: 'cls-100pct',
      version: '1.1.0',
      adoptionRef: 'A-522',
      rules: [
        { id: 'r-engine', pathPrefix: 'src/engine/', capabilityIds: ['cap-engine'] },
        { id: 'r-orphan-multi', pathPrefix: 'src/orphan/', capabilityIds: ['cap-engine', 'cap-storage'] },
      ],
    });
    expect(passSpec.ok).toBe(true);
    if (!passSpec.ok) return;
    const passRes = applyDeterministicClassifier(snap, passSpec.spec, { minBar: 0.9, enforceBar: true });
    expect(passRes.ok).toBe(true);
    expect(passRes.coverage.coverageRatio).toBe(1);
    const orphanA = passRes.snapshot.files.find((f) => f.path === 'src/orphan/a.ts')!;
    expect(orphanA.declaredPlacements).toBeUndefined();
    const homeAfter = projectCity(passRes.snapshot, { viewId: 'home-capability' });
    const orphanBldg = homeAfter.buildings.find((b) => b.path === 'src/orphan/a.ts')!;
    expect(orphanBldg.placementKind).toBe('placement-undeclared');
    expect(orphanBldg.epistemicLabel).toBe('unknown');

    // Separately, a 40%-mapped partial repo observes and projects cleanly (RFC9-45)!
    const partialSnap = makeM3Snapshot({
      files: files.slice(0, 5).map((f, i) => ({ ...f, capabilityIds: i < 2 ? ['cap-engine'] : [] })),
    });
    const partialCov = evaluateClassificationCoverage(partialSnap, 0.9);
    expect(partialCov.coverageRatio).toBe(0.4);
    const partialProj = projectCity(partialSnap, { viewId: 'home-capability' });
    expect(partialProj.aggregates.unmappedBuildings).toBe(3);
  });

  it('S3: enforces SEC-4 verified server-held owner consent, atomic no-silent-overwrite, .syzygy/map/** namespace, RFC5-25 audit records, and verified VIS-4 coverage-bar gate', () => {
    const validConsent: OwnerWriteConsentRecord = {
      consentId: 'CONSENT-EXT-1',
      targetRepoId: 'external-unowned-repo',
      scope: 'governed-map-write',
      grantedBy: 'owner',
      grantedAt: '2026-12-15T00:00:00Z',
      revoked: false,
    };
    const revokedConsent: OwnerWriteConsentRecord = {
      ...validConsent,
      consentId: 'CONSENT-REVOKED',
      revoked: true,
    };

    // Unowned repository with self-asserted ownerConsentRef (NOT in server recordedOwnerConsents) refuses (403)!
    const selfAsserted = evaluateSec4WriteBoundary({
      targetRepoId: 'external-unowned-repo',
      targetPath: '.syzygy/map/classifiers/rules.json',
      ownedRepositories: ['proj-m3'],
      storageScope: 'governed-map',
      ownerConsentRef: 'self-signed-consent',
      recordedOwnerConsents: [validConsent],
      adoptionRef: 'A-522',
      actor: 'agent:worker',
      expectedExistingDigest: null,
      actualExistingDigest: null,
    });
    expect(selfAsserted).toMatchObject({ ok: false, status: 403, code: 'sec4-unowned-repo-refused', targetUnchanged: true });
    expect(selfAsserted.auditRecord.eventClass).toBe('write-denial');

    // Revoked server consent refuses (403)
    expect(
      evaluateSec4WriteBoundary({
        targetRepoId: 'external-unowned-repo',
        targetPath: '.syzygy/map/classifiers/rules.json',
        ownedRepositories: ['proj-m3'],
        storageScope: 'governed-map',
        ownerConsentRef: 'CONSENT-REVOKED',
        recordedOwnerConsents: [revokedConsent],
        adoptionRef: 'A-522',
        actor: 'agent:worker',
        expectedExistingDigest: null,
        actualExistingDigest: null,
      }),
    ).toMatchObject({ ok: false, status: 403, code: 'sec4-unowned-repo-refused', targetUnchanged: true });

    // Verified non-revoked server owner consent succeeds (200)
    expect(
      evaluateSec4WriteBoundary({
        targetRepoId: 'external-unowned-repo',
        targetPath: '.syzygy/map/classifiers/rules.json',
        ownedRepositories: ['proj-m3'],
        storageScope: 'governed-map',
        ownerConsentRef: 'CONSENT-EXT-1',
        recordedOwnerConsents: [validConsent],
        adoptionRef: 'A-522',
        actor: 'agent:worker',
        expectedExistingDigest: null,
        actualExistingDigest: null,
      }),
    ).toMatchObject({ ok: true, status: 200, storageNamespace: '.syzygy/map/' });

    // Path traversal refuses (400)
    expect(
      evaluateSec4WriteBoundary({
        targetRepoId: 'proj-m3',
        targetPath: '.syzygy/map/../src/pwn.ts',
        ownedRepositories: ['proj-m3'],
        storageScope: 'governed-map',
        adoptionRef: 'A-522',
        actor: 'agent:worker',
        expectedExistingDigest: null,
        actualExistingDigest: null,
      }),
    ).toMatchObject({ ok: false, status: 400, code: 'sec4-invalid-path', targetUnchanged: true });

    // Silent overwrite with digest mismatch refuses atomically (409)
    expect(
      evaluateSec4WriteBoundary({
        targetRepoId: 'proj-m3',
        targetPath: '.syzygy/map/classifiers/rules.json',
        ownedRepositories: ['proj-m3'],
        storageScope: 'governed-map',
        adoptionRef: 'A-522',
        actor: 'agent:worker',
        expectedExistingDigest: 'old-digest',
        actualExistingDigest: 'newer-digest-on-disk',
      }),
    ).toMatchObject({ ok: false, status: 409, code: 'sec4-conflict-no-silent-overwrite', targetUnchanged: true });

    // Writing outside .syzygy/map/** into observed source tree refuses (403)
    expect(
      evaluateSec4WriteBoundary({
        targetRepoId: 'proj-m3',
        targetPath: 'src/engine/commit.ts',
        ownedRepositories: ['proj-m3'],
        storageScope: 'governed-map',
        adoptionRef: 'A-522',
        actor: 'agent:worker',
        expectedExistingDigest: null,
        actualExistingDigest: null,
      }),
    ).toMatchObject({ ok: false, status: 403, code: 'vis6-storage-boundary-violation', targetUnchanged: true });

    // VIS-4 coverage bar gate refuses unadopted or fabricated/unrecorded refs and retains last adopted bar
    expect(
      evaluateVis4CoverageBarUpdate({
        currentMinBar: 0.9,
        requestedMinBar: 0.75,
        adoptionRef: '',
      }),
    ).toMatchObject({ ok: false, status: 403, code: 'vis4-adoption-required', retainedMinBar: 0.9 });

    expect(
      evaluateVis4CoverageBarUpdate({
        currentMinBar: 0.9,
        requestedMinBar: 0.75,
        adoptionRef: 'VIS-4-UI-SESSION',
        recordedAdoptionRefs: ['A-522'],
      }),
    ).toMatchObject({ ok: false, status: 403, code: 'vis4-adoption-required', retainedMinBar: 0.9 });

    expect(
      evaluateVis4CoverageBarUpdate({
        currentMinBar: 0.9,
        requestedMinBar: 0.95,
        adoptionRef: 'A-522',
        recordedAdoptionRefs: ['A-522'],
      }),
    ).toMatchObject({ ok: true, status: 200, nextMinBar: 0.95, adoptionRef: 'A-522' });
  });
});

describe('REQ-orrery-map-surface-012: Typed speculative work estimates, exclusivity refusal, sub-threshold SEC-5 silence & VIS-6 storage boundaries', () => {
  it('S1 & S2: compiles modify-file, new-file, and non-anchoring new-capability estimates, rejects invalid statusTag, closes sub-threshold ID gap, and enforces VIS-6 boundaries', () => {
    const snap = makeM3Snapshot();
    const homeBefore = projectCity(snap, { viewId: 'home-capability' });
    const execOverlayBefore = buildWorkConstructionOverlay([
      {
        workId: 'w-1',
        targetId: 'bldg:f-eng',
        districtId: 'district:cap:cap-engine',
        normalizedWorkState: 'in-progress',
        reconciliationChainState: 'reconciliation-pending',
      },
    ]);

    // Strict allowlist: invalid statusTag/workState fails closed!
    expect(
      validateProposedWorkInput({
        title: 'Invalid status tag',
        items: [{ kind: 'new-file', path: 'src/storage/x.ts', statusTag: 'shipped', estimatedLines: 50 }],
      }).ok,
    ).toBe(false);

    // Sub-threshold SEC-5 withheld item at index 0 MUST NOT produce an ID gap (visible item gets item-1, not item-2)!
    const secretFiltered = compileProposedWork(snap, homeBefore, {
      id: 'prop-sec5-gap',
      title: 'SEC-5 Gap Test',
      exclusivityGroup: 'sec5-grp',
      items: [
        { kind: 'new-file', path: 'secrets/custom-key.txt', estimatedLines: 40 },
        { kind: 'new-file', path: 'src/storage/clean.ts', capabilityId: 'cap-storage', estimatedLines: 80 },
      ],
    });
    expect(secretFiltered.hollowBuildings).toHaveLength(1);
    expect(secretFiltered.hollowBuildings[0]!.itemId).toBe('item-1');
    expect(secretFiltered.summaryStats.totalItems).toBe(1);
    expect(JSON.stringify(secretFiltered)).not.toContain('custom-key.txt');

    const validated = validateProposedWorkInput({
      id: 'prop-arch-a',
      title: 'Cache & Sync Plan A',
      exclusivityGroup: 'cache-strategy',
      author: 'mcp-agent',
      model: 'claude-sonnet',
      items: [
        { kind: 'modify-file', path: 'src/engine/commit.ts', statusTag: 'in-progress', estimatedDeltaLines: 120 },
        { kind: 'new-file', path: 'src/storage/cache.ts', capabilityId: 'cap-storage', statusTag: 'proposed', estimatedLines: 210 },
        { kind: 'new-capability', capabilityId: 'cap-sync-draft', label: 'Sync Draft', statusTag: 'proposed', estimatedFiles: 2, estimatedLines: 300 },
      ],
    });
    expect(validated.ok).toBe(true);
    if (!validated.ok) return;

    const propA = compileProposedWork(snap, homeBefore, validated.input, { storageScope: 'governed-map' });
    expect(propA.scenarioContext).toBe('proposed'); // Closed RFC6-24 context
    expect(propA.baseEvaluationId).toBe('rev-head-200@2026-12-15T12:00:00Z');
    expect(propA.rendersSolid).toBe(false);
    expect(propA.allowedGreen).toBe(false);
    expect(propA.altersObservedTruth).toBe(false);
    expect(propA.anchorsHomeGeography).toBe(false);
    expect(propA.mutatesExecutionState).toBe(false);

    // All 3 estimate kinds compile to hollow outlines & co-equal non-solid Inferred tabularRows carrying exclusivityGroup & storageScope
    expect(propA.hollowBuildings.some((h) => h.kind === 'modify-file' && h.workState === 'in-progress' && h.estimatedDeltaLines === 120)).toBe(true);
    expect(propA.hollowBuildings.some((h) => h.kind === 'new-file' && h.workState === 'proposed')).toBe(true);
    expect(propA.hollowBuildings.some((h) => h.kind === 'new-capability' && h.workState === 'proposed')).toBe(true);
    expect(propA.wireframeDistricts.some((w) => w.capabilityId === 'cap-sync-draft')).toBe(true);
    expect(propA.tabularRows.length).toBeGreaterThanOrEqual(5);
    expect(
      propA.tabularRows.every(
        (r) =>
          r.epistemicLabel === 'inferred' &&
          r.rendersSolid === false &&
          r.baseEvaluationId === propA.baseEvaluationId &&
          r.exclusivityGroup === 'cache-strategy' &&
          r.storageScope === 'governed-map',
      ),
    ).toBe(true);

    // Zero mutation of observed counts, home geography, or RFC 0008 Execution overlay
    const homeAfter = projectCity(snap, { viewId: 'home-capability' });
    expect(homeAfter.projectionDigest).toBe(homeBefore.projectionDigest);
    expect(homeAfter.districts.some((d) => d.capabilityId === 'cap-sync-draft')).toBe(false);
    const execOverlayAfter = buildWorkConstructionOverlay(
      [
        {
          workId: 'w-1',
          targetId: 'bldg:f-eng',
          districtId: 'district:cap:cap-engine',
          normalizedWorkState: 'in-progress',
          reconciliationChainState: 'reconciliation-pending',
        },
      ],
      propA,
    );
    expect(execOverlayAfter.items).toEqual(execOverlayBefore.items);

    // Exclusivity group collision returns incompatible-scenario with selectable candidate futures
    const propB = compileProposedWork(snap, homeBefore, {
      id: 'prop-arch-b',
      title: 'Cache Plan B',
      exclusivityGroup: 'cache-strategy',
      items: [{ kind: 'new-file', path: 'src/storage/cache_b.ts', capabilityId: 'cap-storage', estimatedLines: 190 }],
    });
    const composed = composeProposalScenario(snap, [{ proposal: propA }, { proposal: propB }]);
    expect(composed.ok).toBe(false);
    if (!composed.ok) {
      expect(composed.errorCode).toBe('incompatible-scenario');
      expect(composed.candidateFutures.map((c) => c.proposalId)).toEqual(['prop-arch-a', 'prop-arch-b']);
    }

    // VIS-6 storage split: ephemeral session under .syzygy/local/ vs governed proposal under .syzygy/map/**
    expect(
      evaluateSec4WriteBoundary({
        targetRepoId: 'proj-m3',
        targetPath: '.syzygy/local/proposals/prop-arch-a.json',
        ownedRepositories: ['proj-m3'],
        storageScope: 'session-local',
        actor: 'mcp-agent',
        expectedExistingDigest: null,
        actualExistingDigest: null,
      }),
    ).toMatchObject({ ok: true, storageNamespace: '.syzygy/local/' });

    expect(
      evaluateSec4WriteBoundary({
        targetRepoId: 'proj-m3',
        targetPath: '.syzygy/map/proposals/prop-arch-a.json',
        ownedRepositories: ['proj-m3'],
        storageScope: 'governed-map',
        adoptionRef: 'A-522',
        actor: 'mcp-agent',
        expectedExistingDigest: null,
        actualExistingDigest: null,
      }),
    ).toMatchObject({ ok: true, storageNamespace: '.syzygy/map/' });

    // Governed proposal into unowned repository without owner consent refuses!
    expect(
      evaluateSec4WriteBoundary({
        targetRepoId: 'unowned-repo',
        targetPath: '.syzygy/map/proposals/prop-arch-a.json',
        ownedRepositories: ['proj-m3'],
        storageScope: 'governed-map',
        adoptionRef: 'A-522',
        actor: 'mcp-agent',
        expectedExistingDigest: null,
        actualExistingDigest: null,
      }),
    ).toMatchObject({ ok: false, status: 403, code: 'sec4-unowned-repo-refused', targetUnchanged: true });
  });
});
