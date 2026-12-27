import { describe, expect, it } from 'vitest';
import { PWB_SECRET_POLICY } from '@syzygy/three-surface-poc-core';
import {
  buildCanonicalObserverManifests,
  buildObserverImportIndex,
  classifyPrFileResourceKind,
  compileOtlpTrace,
  compilePullRequestDiff,
  extractGoImportPaths,
  extractPythonImportSpecs,
  extractRustImportSpecs,
  extractTsImportSpecifiers,
  findRustInlineTestRanges,
  hasRustInlineTests,
  hasSecretContent,
  parseLcovCoverage,
  parseUnifiedDiffAddedLines,
  parseUnifiedDiffHunks,
  projectCity,
  RESOURCE_KINDS,
  resolveFileImportsWithWatchlist,
  resolveRustImports,
  revisionsEqualExact,
  revisionsMatchStrict,
  sanitizeOtlpPayloadAtIngest,
  sanitizePullRequestInput,
  screenTextFailClosed,
  SEC5_WITHHELD_PLACEHOLDER,
  SECRET_POLICY_DIGEST,
  selectPrBuildingVisualState,
  selectPrVisualOverlayState,
  unquoteGitPath,
  type OrrerySnapshot,
  type PullRequestInput,
} from '@syzygy/orrery-core';

type PwbDetector = (typeof PWB_SECRET_POLICY.detectors)[number];

function matchesDetector(detector: PwbDetector, text: string): boolean {
  if (detector.kind === 'literal-fragment') {
    return detector.values.some((v) => text.includes(v));
  }
  return new RegExp(detector.pattern, detector.flags).test(text);
}

const DETECTOR_FIXTURES: Readonly<Record<string, readonly string[]>> = {
  'private-key-material': [
    '-----BEGIN PRIVATE KEY-----\nMIIE...\n-----END PRIVATE KEY-----',
    '-----BEGIN RSA PRIVATE KEY-----\nMIIE...',
    '-----BEGIN OPENSSH PRIVATE KEY-----\nb3Bl...',
  ],
  'known-token-formats': [
    '\\nghp_1234567890abcdefghijklmnopQRSTUV',
    'prefix_gho_1234567890abcdefghijklmnop_suffix',
    'xghu_1234567890abcdefghijklmnop',
    'xghs_1234567890abcdefghijklmnop',
    'xghr_1234567890abcdefghijklmnop',
    'prefix_AKIAIOSFODNN7EXAMPLE_suffix',
    'xAKIAIOSFODNN7EXAMPLEy',
    '_xoxb-1234567890-abcdef123456_',
    'prefix_xoxp-1234567890-abcdef123456',
    'xoxa-1234567890-abcdef',
  ],
  'credential-assignment': [
    'password = "My!Secret#Value99"',
    'passwd: supersecretvalue1',
    'secret="abcd1234efgh"',
    'token=tok_live_9876543210',
    'api_key: my-key-value-1234',
    'api-key=my-key-value-1234',
    'client_secret = "cli_sec_9876543210"',
  ],
  'credential-bearing-url': [
    'https://alice:Sup3rS3cret!@git.internal/repo.git',
    'http://bot:passw0rd99@127.0.0.1:8080/api',
  ],
};

function makeMiniSnapshot(): OrrerySnapshot {
  return {
    schemaVersion: 'map-snapshot/1.0',
    projectId: 'demo',
    projectName: 'Demo',
    selfObservation: false,
    evaluation: {
      snapshotRevision: 'abc123456789',
      capturedAt: '2026-12-27T00:00:00Z',
      asOfInstant: '2026-12-27T00:00:00Z',
      sourceLabel: 'main',
      freshness: 'fresh',
    },
    capabilities: [{ id: 'core', name: 'Core', declaredBy: 'spec.md' }],
    files: [
      {
        id: 'f1',
        path: 'src/app.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 40,
        sizeBytes: 900,
        commitCount: 3,
        lastCommitDaysAgo: 1,
        hasPairedTest: false,
        testFileCount: 0,
        testLinkage: 'none',
        imports: [],
        capabilityIds: ['core'],
      },
      {
        id: 'f2',
        path: 'src/caller.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 20,
        sizeBytes: 400,
        commitCount: 2,
        lastCommitDaysAgo: 1,
        hasPairedTest: false,
        testFileCount: 0,
        testLinkage: 'none',
        imports: ['src/app.ts'],
        capabilityIds: ['core'],
      },
    ],
    secretExclusions: {
      sealedZoneCount: 0,
      minimumAggregationThreshold: 3,
      suppressedBelowThreshold: false,
      excludedPathDigests: [],
    },
  };
}

describe('Orrery SEC-5 fixture parity, OTLP ingest sanitizer, upgraded import/Rust lexers & PR contracts', () => {
  it('exercises every canonical PWB_SECRET_POLICY detector ID with adversarial boundary-adjacent fixtures (Codex W3/S6, Claude B1)', () => {
    // Fail loudly if a new detector is ever added to PWB_SECRET_POLICY without explicit fixture coverage!
    const policyIds = PWB_SECRET_POLICY.detectors.map((d) => d.id).sort();
    expect(Object.keys(DETECTOR_FIXTURES).sort()).toEqual(policyIds);

    for (const detector of PWB_SECRET_POLICY.detectors) {
      const samples = DETECTOR_FIXTURES[detector.id] ?? [];
      expect(samples.length, `Missing fixtures for PWB detector ${detector.id}`).toBeGreaterThan(0);
      for (const sample of samples) {
        expect(matchesDetector(detector, sample), `Fixture did not trigger ${detector.id}: ${sample}`).toBe(true);
        expect(hasSecretContent(sample), `Orrery hasSecretContent missed (${detector.id}): ${sample}`).toBe(true);
        expect(screenTextFailClosed(sample).ok, `Orrery screenTextFailClosed passed (${detector.id}): ${sample}`).toBe(
          false,
        );
      }
    }
  });

  it('sanitizeOtlpPayloadAtIngest screens every OTLP field/key and preserves doubleValue strings, plain-object attrs, kvlistValue, and counts (agy R4-1/S-1, Claude A2/S1)', () => {
    const snap = makeMiniSnapshot();
    const proj = projectCity(snap, { viewId: 'home-capability', lensId: 'architecture' });
    const fakeTok = 'ghp_1234567890abcdefghijklmnopQRSTUV';
    const manyEvents = Array.from({ length: 70 }, (_, idx) => ({
      name: `ev-${idx}`,
      timeUnixNano: String(1_700_000_000_000_000_000n + BigInt(idx) * 1_000_000n),
      attributes: [{ key: 'idx', value: { intValue: String(idx) } }],
    }));

    const rawOtlp = {
      resourceSpans: [
        {
          resource: {
            attributes: {
              'service.name': 'edge-svc',
              'db.dsn': 'postgres://internal/prod',
              'api-key': 'raw-key-val',
              'private-key': 'raw-priv-val',
              session_id: 'sess-12345',
              bearer: 'raw-bearer',
              jwt: 'raw-jwt',
              'connection-string': 'Server=db;Uid=u;',
            },
          },
          scopeSpans: [
            {
              scope: { name: 'edge.scope' },
              spans: [
                {
                  traceId: 'aabbccddeeff00112233445566778899',
                  spanId: '1122334455667788',
                  name: 'handle_req',
                  kind: fakeTok,
                  startTimeUnixNano: fakeTok,
                  endTimeUnixNano: '1700000000010000000',
                  status: { code: fakeTok, message: 'ok' },
                  attributes: [
                    { key: 'code.file.path', value: { stringValue: 'src/app.ts' } },
                    { key: 'code.line.number', value: { intValue: '10' } },
                    { key: 'latency.ratio', value: { doubleValue: '1.5' } },
                    {
                      key: 'baggage.kv',
                      value: {
                        kvlistValue: {
                          values: [
                            { key: 'region', value: { stringValue: 'sg' } },
                            { key: 'db.dsn', value: { stringValue: 'secret-dsn' } },
                          ],
                        },
                      },
                    },
                  ],
                  events: [
                    { name: 'tainted-ev', timeUnixNano: fakeTok, attributes: [] },
                    ...manyEvents,
                  ],
                },
              ],
            },
          ],
        },
      ],
    };

    const sanitized = sanitizeOtlpPayloadAtIngest(rawOtlp);
    const serialized = JSON.stringify(sanitized.payload);
    expect(serialized).not.toContain(fakeTok);
    expect(serialized).not.toContain('postgres://internal/prod');
    expect(serialized).not.toContain('raw-key-val');
    expect(serialized).not.toContain('raw-priv-val');
    expect(serialized).not.toContain('sess-12345');
    expect(serialized).not.toContain('raw-bearer');
    expect(serialized).not.toContain('raw-jwt');
    expect(serialized).not.toContain('Server=db;Uid=u;');
    expect(serialized).not.toContain('secret-dsn');
    // 7 resource sensitive keys + 1 nested kvlist sensitive key + 4 fakeTok fields (kind, start, status.code, ev.time) = 12
    expect(sanitized.withheldCount).toBe(12);

    const compiled1 = compileOtlpTrace(snap, proj, sanitized.payload, {
      preSanitizedWithheldCount: sanitized.withheldCount,
    });
    const compiled2 = compileOtlpTrace(snap, proj, sanitized.payload, {
      preSanitizedWithheldCount: compiled1.sec5WithheldCount,
      title: compiled1.title,
      sourceLabel: compiled1.sourceLabel,
    });
    expect(compiled1).toEqual(compiled2);
    expect(compiled1.sec5WithheldCount).toBe(12);
    expect(compiled1.spans[0]?.kind).toBe('UNSPECIFIED');
    expect(compiled1.spans[0]?.attributes['latency.ratio']).toBe('1.5');
    expect(compiled1.spans[0]?.attributes['baggage.kv']).toBe(`{region=sg, db.dsn=${SEC5_WITHHELD_PLACEHOLDER}}`);
    expect(compiled1.spans[0]?.events.length).toBe(71);
    expect(compiled1.resourceAttributes['service.name']).toBe('edge-svc');
    expect(compiled1.resourceAttributes['db.dsn']).toBe(SEC5_WITHHELD_PLACEHOLDER);

    // Post-R5 regressions:
    // (1) agy E-1: 20-char AWS keys in traceId/spanId MUST be withheld BEFORE Base64 decoding!
    // (2) Claude Eng A4: nested plain-object sensitive keys MUST be recursively screened!
    // (3) Codex M5: null doubleValue does not become "0" and string boolValue "false" does not coerce to "true"!
    const rawAwsAndNested = {
      resourceSpans: [
        {
          resource: {
            attributes: {
              'service.name': 'auth-svc',
              config: { password: 'NestedSecretValue123', region: 'us-east-1' },
            },
          },
          scopeSpans: [
            {
              spans: [
                {
                  traceId: 'AKIAIOSFODNN7EXAMPLE',
                  spanId: 'ASIAIOSFODNN7EXAMPLE',
                  name: 'check_aws_id',
                  attributes: [
                    { key: 'code.file.path', value: { stringValue: 'src/app.ts' } },
                    { key: 'bad.double', value: { doubleValue: null } },
                    { key: 'str.false', value: { boolValue: 'false' } },
                    { key: 'real.false', value: { boolValue: false } },
                  ],
                },
                {
                  // Valid 16-byte (24-char Base64) traceId & 8-byte (12-char Base64) spanId MUST still decode cleanly!
                  traceId: 'qrvM3e7/ABEiM0RVZneImQ==',
                  spanId: 'ESIzRFVmd4g=',
                  name: 'valid_b64_span',
                },
              ],
            },
          ],
        },
      ],
    };
    const sanAws = sanitizeOtlpPayloadAtIngest(rawAwsAndNested);
    const sanAwsText = JSON.stringify(sanAws.payload);
    expect(sanAwsText).not.toContain('AKIAIOSFODNN7EXAMPLE');
    expect(sanAwsText).not.toContain('ASIAIOSFODNN7EXAMPLE');
    expect(sanAwsText).not.toContain('00a20020e48538334dec45c030f2c4');
    expect(sanAwsText).not.toContain('NestedSecretValue123');
    // 1 nested config.password + 2 AWS IDs = 3 withheld
    expect(sanAws.withheldCount).toBe(3);

    const compAws = compileOtlpTrace(snap, proj, sanAws.payload, {
      preSanitizedWithheldCount: sanAws.withheldCount,
    });
    expect(compAws.sec5WithheldCount).toBe(3);
    expect(compAws.spans[0]?.attributes['bad.double']).toBe('');
    expect(compAws.spans[0]?.attributes['bad.double']).not.toBe('0');
    expect(compAws.spans[0]?.attributes['str.false']).toBe('false');
    expect(compAws.spans[0]?.attributes['real.false']).toBe('false');
    // Multi-trace partitioning excludes span 1 (distinct traceId) unless explicitly selected (`Codex R2-1 T2`)!
    expect(compAws.excludedOtherTraceSpanCount).toBe(1);
    const compB64 = compileOtlpTrace(snap, proj, sanAws.payload, {
      traceId: 'aabbccddeeff00112233445566778899',
      preSanitizedWithheldCount: sanAws.withheldCount,
    });
    expect(compB64.spans[0]?.spanId).toBe('1122334455667788');
    expect(sanAwsText).toContain('aabbccddeeff00112233445566778899');
  });

  it('extractTsImportSpecifiers handles JSX text/apostrophes/backticks, control-statement regexes, and 2-arg dynamic imports (Codex E5, Claude R4 A1)', () => {
    expect(extractTsImportSpecifiers("const re = /'/;\nimport { real } from './real';")).toEqual(['./real']);
    expect(extractTsImportSpecifiers("const re = /require('fake')/g;\nimport { real } from './real';")).toEqual(['./real']);
    expect(
      extractTsImportSpecifiers('const s = `a ${x.replace("{", "")} b`;\nimport { real } from "./real";'),
    ).toEqual(['./real']);
    expect(extractTsImportSpecifiers('const s = `loaded: ${await import("./dyn")}`;\n')).toEqual(['./dyn']);

    // Codex E5 counterexamples
    expect(extractTsImportSpecifiers("const x=<div>Don't break</div>; import './real'")).toEqual(['./real']);
    expect(extractTsImportSpecifiers("const a=<p>import x from './fake'</p>;import './real'")).toEqual(['./real']);
    expect(extractTsImportSpecifiers("if(ok) /require('fake')/.test(foo);")).toEqual([]);

    // Claude R4 Eng A1 counterexamples
    expect(extractTsImportSpecifiers("const x = <p>use `foo` here</p>; import './real'")).toEqual(['./real']);
    expect(extractTsImportSpecifiers("if (ok) /`/.test(x); import './real'")).toEqual(['./real']);
    expect(extractTsImportSpecifiers("const a = <p>hi</p>; import './real'; const b = <p>bye</p>;")).toEqual(['./real']);
    expect(extractTsImportSpecifiers("const m = await import('./mod', { with: { type: 'json' } });")).toEqual(['./mod']);

    // TypeScript generic functions & expressions inside JSX `{...}` remain intact
    expect(extractTsImportSpecifiers("const id = <T extends string>(x: T) => import('./real');")).toEqual(['./real']);
    expect(extractTsImportSpecifiers("const el = <div>{await import('./jsx-dyn')}</div>;")).toEqual(['./jsx-dyn']);

    // Post-R5 regressions:
    // (1) Claude B2: deeply nested unclosed JSX-like tags MUST NOT exhibit exponential backtracking!
    const t0 = performance.now();
    const dosResult = extractTsImportSpecifiers(`x = ${'<a>'.repeat(400)} import './ok';`);
    expect(performance.now() - t0).toBeLessThan(500);
    expect(dosResult).toEqual(['./ok']);
    // (2) agy E-3: generic TSX element `<List<Item> ...>` MUST scan cleanly!
    expect(extractTsImportSpecifiers("const el = <List<Item> items={xs}>Don't break</List>; import './after';")).toEqual([
      './after',
    ]);
  });

  it('findRustInlineTestRanges & hasRustInlineTests emit bounded test-fn ranges only and reject empty cfg(test) mods or helpers (Codex E2, agy R4-5)', () => {
    const testBeforeProd = [
      '#[test]',
      'fn check() {}',
      '',
      'pub fn prod() -> i32 { 2 }',
    ].join('\n');
    expect(hasRustInlineTests(testBeforeProd)).toBe(true);
    expect(findRustInlineTestRanges(testBeforeProd)[0]?.startLine).toBe(1);
    expect(findRustInlineTestRanges(testBeforeProd)).toEqual([{ startLine: 1, endLine: 2 }]);

    // Empty cfg(test) mod and standalone helper without #[test] are NOT inline test evidence
    expect(hasRustInlineTests('#[cfg(test)]\nmod empty {}\n')).toBe(false);
    expect(findRustInlineTestRanges('#[cfg(test)]\nmod empty {}\n')).toEqual([]);
    expect(hasRustInlineTests('#[cfg(test)]\nfn helper() {}\n')).toBe(false);
    expect(hasRustInlineTests('#[cfg(test)]\nuse crate::mock::FakeClock;\nfn prod() {}\n')).toBe(false);

    // Qualified test_case & cfg(all(test, ...)) mod with helper + real test credits ONLY the test fn range
    const cfgAllMod = [
      'pub fn before() {}',
      '#[cfg(all(test, feature = "slow"))]',
      'mod tests {',
      '  fn helper() {}',
      '  #[test_case::test_case(1)]',
      '  fn works(x: i32) {',
      '    assert_eq!(x, 1);',
      '  }',
      '}',
      'pub fn after() {}',
    ].join('\n');
    expect(hasRustInlineTests(cfgAllMod)).toBe(true);
    expect(findRustInlineTestRanges(cfgAllMod)).toEqual([{ startLine: 5, endLine: 8 }]);

    // Post-R5 regressions (agy E-3, Claude Eng A3): array return type `[u8; 32]`, `'{'` char literal,
    // nested-paren `#[test_case(Some(1))]`, `#[wasm_bindgen_test]`, and `#[quickcheck]`
    const advancedRust = [
      '#[test]',
      "fn check_hash() -> Result<[u8; 32], String> { let c = '{'; Ok([0u8; 32]) }",
      'pub fn prod() -> i32 { 7 }',
      '#[test_case(Some(1))]',
      'fn nested_case(_x: Option<i32>) {}',
      '#[wasm_bindgen_test]',
      'fn wasm_ok() {}',
      '#[quickcheck]',
      'fn prop_ok() -> bool { true }',
    ].join('\n');
    expect(hasRustInlineTests(advancedRust)).toBe(true);
    expect(findRustInlineTestRanges(advancedRust)).toEqual([
      { startLine: 1, endLine: 2 },
      { startLine: 4, endLine: 5 },
      { startLine: 6, endLine: 7 },
      { startLine: 8, endLine: 9 },
    ]);
  });

  it('parseUnifiedDiffAddedLines handles +++ counter; inside hunk bodies and RESOURCE_KINDS preserves spec/ontology (Codex E6/E7/E8, agy R4-3)', () => {
    const twoHunkDiff = [
      'diff --git a/x.ts b/x.ts',
      '--- a/x.ts',
      '+++ b/x.ts',
      '@@ -1,0 +1,1 @@',
      '+++ counter;',
      '@@ -7,0 +8,1 @@',
      '+const ok = true;',
    ].join('\n');
    expect(parseUnifiedDiffAddedLines(twoHunkDiff)).toEqual({ 'x.ts': [1, 8] });

    const snap = makeMiniSnapshot();
    const proj = projectCity(snap, { viewId: 'home-capability', lensId: 'verification' });

    // Every shared RESOURCE_KINDS entry (including spec & ontology on opaque filenames) round-trips without coercion
    expect(RESOURCE_KINDS).toContain('spec');
    expect(RESOURCE_KINDS).toContain('ontology');
    const allKindsPr = compilePullRequestDiff(snap, proj, {
      metadata: { title: 'All kinds', baseRef: 'main', headRef: 'feat/kinds', mergeBaseSha: 'abc123456789' },
      files: RESOURCE_KINDS.map((kind, idx) => ({
        path: `opaque/item_${idx}`,
        status: 'added' as const,
        additions: 3,
        deletions: 0,
        resourceKind: kind,
      })),
    });
    for (let idx = 0; idx < RESOURCE_KINDS.length; idx += 1) {
      expect(allKindsPr.byPath[`opaque/item_${idx}`]?.resourceKind).toBe(RESOURCE_KINDS[idx]);
    }

    // Core gateVerified coverage MUST reject missing headSha/boundRevision AND 1-char headSha (`Codex E8`)
    const missingRevCov = compilePullRequestDiff(snap, proj, {
      metadata: { title: 'No headSha', baseRef: 'main', headRef: 'feat/no-head' },
      files: [{ path: 'src/app.ts', status: 'modified', additions: 1, deletions: 0, addedLines: [1] }],
      coverage: {
        format: 'json',
        files: { 'src/app.ts': { coveredLines: [1], uncoveredLines: [] } },
        evidenceRef: 'ci-run-1',
        gateVerified: true,
      },
    });
    expect(missingRevCov.summary.coverageGateBacked).toBe(false);

    const shortHeadCov = compilePullRequestDiff(snap, proj, {
      metadata: { title: 'Short headSha', baseRef: 'main', headRef: 'feat/short', headSha: 'd' },
      files: [{ path: 'src/app.ts', status: 'modified', additions: 1, deletions: 0, addedLines: [1] }],
      coverage: {
        format: 'json',
        files: { 'src/app.ts': { coveredLines: [1], uncoveredLines: [] } },
        evidenceRef: 'ci-run-1',
        boundRevision: 'deadbeef1234',
        gateVerified: true,
      },
    });
    expect(shortHeadCov.summary.coverageGateBacked).toBe(false);

    // Strict revision matching rejects 7-char prefix conflict (`Codex M2`)
    expect(revisionsMatchStrict('2c6711f2a7b8', '2c6711ff00000000000000000000000000000000')).toBe(false);
    expect(revisionsMatchStrict('2c6711f2a7b8', '2c6711f2a7b89999000000000000000000000000')).toBe(true);

    // Post-R5 regressions (agy E-2, Codex E3/E4):
    // (1) OpenSpec & docs/specs markdown files MUST NOT be misclassified as `'test'` or credit `tested-in-pr-direct`!
    // (2) Unrelated crate test `crates/b/tests/foo.rs` MUST NOT credit `crates/a/src/foo.rs` by global stem!
    const crateSnap: OrrerySnapshot = {
      ...snap,
      files: [
        {
          id: 'fa',
          path: 'crates/a/src/foo.rs',
          resourceKind: 'code',
          language: 'rust',
          lineCount: 30,
          sizeBytes: 600,
          commitCount: 2,
          lastCommitDaysAgo: 1,
          hasPairedTest: false,
          testFileCount: 0,
          testLinkage: 'none',
          imports: [],
          capabilityIds: ['core'],
          crateOrGroup: 'crates/a',
        },
        {
          id: 'fd',
          path: 'src/design.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 25,
          sizeBytes: 500,
          commitCount: 2,
          lastCommitDaysAgo: 1,
          hasPairedTest: false,
          testFileCount: 0,
          testLinkage: 'none',
          imports: [],
          capabilityIds: ['core'],
          crateOrGroup: 'src',
        },
      ],
    };
    const crateProj = projectCity(crateSnap, { viewId: 'home-capability', lensId: 'maturity' });
    const specAndCratePr = compilePullRequestDiff(crateSnap, crateProj, {
      metadata: { title: 'Spec & cross-crate stem check', baseRef: 'main', headRef: 'feat/spec-stem', mergeBaseSha: 'abc123456789' },
      files: [
        { path: 'openspec/specs/new-cap/spec.md', status: 'added', additions: 10, deletions: 0 },
        { path: 'docs/specs/design.md', status: 'added', additions: 8, deletions: 0 },
        { path: 'src/design.ts', status: 'modified', additions: 5, deletions: 0 },
        { path: 'crates/a/src/foo.rs', status: 'modified', additions: 4, deletions: 0 },
        { path: 'crates/b/tests/foo.rs', status: 'added', additions: 12, deletions: 0, imports: [] },
      ],
    });
    expect(specAndCratePr.byPath['openspec/specs/new-cap/spec.md']?.resourceKind).toBe('spec');
    expect(specAndCratePr.byPath['docs/specs/design.md']?.resourceKind).toBe('doc');
    expect(specAndCratePr.summary.changedTestFiles).toBe(1); // ONLY crates/b/tests/foo.rs
    expect(specAndCratePr.byPath['src/design.ts']?.staticTestDelta).toBe('untested-in-pr');
    expect(specAndCratePr.byPath['crates/a/src/foo.rs']?.staticTestDelta).toBe('untested-in-pr');
  });

  it('sanitizePullRequestInput preserves sec5WithheldTextCount and RFC9-29 minimum aggregation for unscreenedExcludedCount (Claude R4 B1, Codex M1/S3)', () => {
    const snap = makeMiniSnapshot();
    const proj = projectCity(snap, { viewId: 'home-capability', lensId: 'verification' });
    const fakeTok = 'ghp_1234567890abcdefghijklmnopQRSTUV';

    // Case A: sub-threshold unscreened count (1..2) MUST suppress exact count under RFC9-29 AND keep withheld text count!
    const rawSmall = {
      metadata: {
        id: 'pr-small-unscreened',
        title: `Title with ${fakeTok}`,
        author: `author-${fakeTok}`,
        baseRef: 'main',
        headRef: `feat/${fakeTok}`,
        mergeBaseSha: 'abc123456789',
        headSha: 'deadbeef1234',
      },
      files: [{ path: 'src/app.ts', status: 'modified' as const, additions: 2, deletions: 0, addedLines: [1, 2] }],
      unscreenedExcludedCount: 1,
    };
    const cs1 = compilePullRequestDiff(snap, proj, rawSmall);
    expect(cs1.summary.sec5WithheldTextCount).toBe(3);
    expect(cs1.summary.unscreenedExcludedCount).toBeNull();
    expect(cs1.summary.unscreenedSuppressedBelowThreshold).toBe(true);
    expect(cs1.summary.sec5DisclosureLabel).toContain('3 secret-matched metadata/patch field(s) withheld');
    expect(cs1.summary.sec5DisclosureLabel).toContain('suppressed below minimum aggregation threshold 3');

    const ss1 = sanitizePullRequestInput(rawSmall, cs1, snap);
    expect(ss1.sec5WithheldTextCount).toBe(3);
    expect(ss1.unscreenedExcludedCount).toBeUndefined();
    expect(ss1.unscreenedExcludedSuppressed).toBe(true);

    const cs2 = compilePullRequestDiff(snap, proj, ss1);
    const ss2 = sanitizePullRequestInput(ss1, cs2, snap);
    expect(ss2).toEqual(ss1);
    expect(cs2.summary.sec5WithheldTextCount).toBe(3);
    expect(cs2.summary.unscreenedExcludedCount).toBeNull();
    expect(cs2.summary.unscreenedSuppressedBelowThreshold).toBe(true);
    expect(cs2.summary.sec5DisclosureLabel).toBe(cs1.summary.sec5DisclosureLabel);

    // Case B: >= 3 unscreened count + tainted coverage evidenceRef preserves BOTH counts identically across reload!
    const rawLarge = {
      metadata: {
        id: 'pr-canon',
        title: 'Add logo images and tweak app',
        baseRef: 'main',
        headRef: 'feat/logo',
        mergeBaseSha: 'abc123456789',
        headSha: 'deadbeef1234',
      },
      files: [{ path: 'src/app.ts', status: 'modified' as const, additions: 2, deletions: 0, addedLines: [1, 2] }],
      unscreenedExcludedCount: 4,
      coverage: {
        format: 'lcov' as const,
        rawLcov: 'SF:.env\nDA:1,1\nend_of_record\nSF:src/app.ts\nDA:1,3\nDA:2,3\nend_of_record\n',
        evidenceRef: fakeTok,
        boundRevision: 'deadbeef1234',
        gateVerified: true,
      },
    };
    const c1 = compilePullRequestDiff(snap, proj, rawLarge);
    expect(c1.summary.sec5ExcludedPathCount).toBe(0);
    // Codex R5 M3: 1 withheld text field is below RFC9-29 threshold 3 -> suppressed!
    expect(c1.summary.sec5WithheldTextCount).toBeNull();
    expect(c1.summary.sec5WithheldTextSuppressedBelowThreshold).toBe(true);
    expect(c1.summary.sec5DisclosureLabel).toContain('suppressed below minimum aggregation threshold 3');
    expect(c1.summary.unscreenedExcludedCount).toBe(4);
    expect(c1.summary.unscreenedSuppressedBelowThreshold).toBe(false);
    expect(c1.summary.coverageEvidenceRef).toBe(SEC5_WITHHELD_PLACEHOLDER);

    const s1 = sanitizePullRequestInput(rawLarge, c1, snap);
    expect(s1.coverage?.format).toBe('json');
    expect(s1.coverage?.evidenceRef).toBeUndefined();
    expect(s1.coverage?.gateVerified).toBe(false);
    expect(s1.sec5WithheldTextCount).toBeUndefined();
    expect(s1.sec5WithheldTextSuppressed).toBe(true);
    expect(s1.unscreenedExcludedCount).toBe(4);

    const c2 = compilePullRequestDiff(snap, proj, s1);
    const s2 = sanitizePullRequestInput(s1, c2, snap);
    expect(s2).toEqual(s1);
    expect(c2.summary.coverageGateBacked).toBe(false);
    expect(c2.summary.sec5WithheldTextCount).toBeNull();
    expect(c2.summary.sec5WithheldTextSuppressedBelowThreshold).toBe(true);
    expect(c2.summary.unscreenedExcludedCount).toBe(4);
    expect(c2.summary.sec5DisclosureLabel).toBe(c1.summary.sec5DisclosureLabel);
  });

  it('ASR Run 2 core regressions: camelCase OTLP keys, direct-compile screening, uint64/missing OTLP timestamps, multi-trace & duplicate spanId isolation, 12k iterative DFS, O(N) parsers, strict PR resourceKind/scoping/diff/LCOV/timestamps', () => {
    const snap = makeMiniSnapshot();
    const proj = projectCity(snap, { viewId: 'home-capability', lensId: 'verification' });
    expect(SECRET_POLICY_DIGEST).toMatch(/^[0-9a-f]{16}$/u);

    // 1. OTLP camelCase sensitive keys + direct unsanitized compileOtlpTrace() nested kvlistValue & plain objects (`Claude`, `agy E-1`)
    const directRaw = {
      resourceSpans: [
        {
          resource: {
            attributes: {
              'service.name': 'edge-svc',
              dbPassword: 'plain-camel-password',
              nested: { clientSecret: 'plain-nested-client-secret' },
            },
          },
          scopeSpans: [
            {
              spans: [
                {
                  traceId: '11112222333344445555666677778888',
                  spanId: 'AKIAIOSFODNN7EXAMPLE',
                  parentSpanId: 'ASIAIOSFODNN7EXAMPLE',
                  name: 'camel_check',
                  // Missing startTimeUnixNano MUST NOT fabricate 56-year duration (`Codex T1`, `agy M-1`, `Claude`)!
                  endTimeUnixNano: '1700000000000000000',
                  attributes: [
                    { key: 'accessToken', value: { stringValue: 'plain-access-token' } },
                    {
                      key: 'meta',
                      value: {
                        kvlistValue: {
                          values: [{ key: 'apiKey', value: { stringValue: 'plain-kv-apikey' } }],
                        },
                      },
                    },
                  ],
                },
                {
                  traceId: '11112222333344445555666677778888',
                  spanId: 'AKIAIOSFODNN7EXAMPLE',
                  name: 'second_withheld_span_must_not_collide',
                  startTimeUnixNano: '9'.repeat(315), // exceeds uint64 -> timingUnknown!
                  endTimeUnixNano: '1700000000001000000',
                },
              ],
            },
          ],
        },
      ],
    };
    const directCompiled = compileOtlpTrace(snap, proj, directRaw);
    const directText = JSON.stringify(directCompiled);
    expect(directText).not.toContain('plain-camel-password');
    expect(directText).not.toContain('plain-nested-client-secret');
    expect(directText).not.toContain('plain-access-token');
    expect(directText).not.toContain('plain-kv-apikey');
    expect(directText).not.toContain('AKIAIOSFODNN7EXAMPLE');
    expect(directText).not.toContain('ASIAIOSFODNN7EXAMPLE');
    expect(directCompiled.spans).toHaveLength(2);
    expect(directCompiled.spans[0]?.spanId).not.toBe(directCompiled.spans[1]?.spanId);
    expect(directCompiled.spans[0]?.parentSpanId).toBeNull();
    expect(directCompiled.spans[0]?.durationMs).toBe(0);
    expect(directCompiled.spans[0]?.timingUnknown).toBe(true);
    expect(directCompiled.spans[1]?.timingUnknown).toBe(true);
    expect(directCompiled.totalDurationMs).toBe(0);
    expect(Number.isFinite(directCompiled.totalDurationMs)).toBe(true);

    // 2. Multi-trace partitioning (`Codex T2`), duplicate spanId preservation (`Claude`), and 12,000 chained spans iterative DFS (`Claude`)
    const multiAndDup = {
      resourceSpans: [
        {
          scopeSpans: [
            {
              spans: [
                {
                  traceId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
                  spanId: '1111111111111111',
                  name: 'client_span',
                  startTimeUnixNano: '1700000000000000000',
                  endTimeUnixNano: '1700000000010000000',
                },
                {
                  traceId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
                  spanId: '1111111111111111',
                  name: 'server_span_same_id',
                  startTimeUnixNano: '1700000000002000000',
                  endTimeUnixNano: '1700000000008000000',
                },
                {
                  traceId: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
                  spanId: '2222222222222222',
                  parentSpanId: '1111111111111111',
                  name: 'other_trace_span_excluded',
                  startTimeUnixNano: '1700000000003000000',
                  endTimeUnixNano: '1700000000007000000',
                },
              ],
            },
          ],
        },
      ],
    };
    const compMulti = compileOtlpTrace(snap, proj, multiAndDup);
    expect(compMulti.spans).toHaveLength(2);
    expect(compMulti.duplicateSpanIdCount).toBe(1);
    expect(compMulti.excludedOtherTraceSpanCount).toBe(1);
    expect(compMulti.spans.every((s) => s.name !== 'other_trace_span_excluded')).toBe(true);

    const deepSpans = Array.from({ length: 12_000 }, (_, i) => ({
      traceId: 'cccccccccccccccccccccccccccccccc',
      spanId: i.toString(16).padStart(16, '0'),
      ...(i > 0 ? { parentSpanId: (i - 1).toString(16).padStart(16, '0') } : {}),
      name: `sp_${i}`,
      startTimeUnixNano: String(1700000000000000000n + BigInt(i * 1000)),
      endTimeUnixNano: String(1700000000000000000n + BigInt((i + 1) * 1000)),
    }));
    const compDeep = compileOtlpTrace(snap, proj, { resourceSpans: [{ scopeSpans: [{ spans: deepSpans }] }] });
    expect(compDeep.spans).toHaveLength(12_000);
    expect(compDeep.spans[11_999]?.depth).toBe(11_999);

    // 3. O(N) TS/JS, Python, Go, and Rust parsers (`Claude`, `agy E-2/E-3`, `Codex T3`)
    const tQuad = performance.now();
    expect(extractTsImportSpecifiers(`${'import a '.repeat(20_000)}import './end';`, { allowJsx: false })).toEqual(['./end']);
    expect(performance.now() - tQuad).toBeLessThan(1500);

    const tJsx = performance.now();
    expect(extractTsImportSpecifiers(`const x = ${'<a>'.repeat(4_000)}; import './ok';`, { allowJsx: true })).toEqual(['./ok']);
    expect(performance.now() - tJsx).toBeLessThan(1500);

    expect(extractTsImportSpecifiers("const f = <T>(x: T) => x; import './ok';", { allowJsx: false })).toEqual(['./ok']);
    expect(extractTsImportSpecifiers("</ab>; import './ok';", { allowJsx: true })).toEqual(['./ok']);
    expect(extractTsImportSpecifiers("import from from './from-mod'; import { \"a-b\" as ab } from './quoted'; const d = import(`./tpl`);")).toEqual([
      './from-mod',
      './quoted',
      './tpl',
    ]);
    // Deep nested template literals must not overflow call stack (`Claude`)
    const deepTpl = `${'`${'.repeat(2_000)}1${'}`'.repeat(2_000)}; import './safe';`;
    expect(() => extractTsImportSpecifiers(deepTpl, { allowJsx: false })).not.toThrow();

    expect(
      extractPythonImportSpecs('S = """\nimport fake\n"""\nx = 1; import actual\n').map((s) => s.module),
    ).toEqual(['actual']);
    expect(extractGoImportPaths('package p\nconst s = `import "fake/pkg"`\nimport "real/pkg"\n')).toEqual(['real/pkg']);

    const rustTricky = [
      'const C: &CStr = cr#"#[test] fn fake() {}"#;',
      'macro_rules! mk { () => { #[test] fn macro_fake() {} }; }',
      '#[cfg(any())]',
      '#[test]',
      'fn disabled_fake() {}',
      '#[test]',
      'fn const_generic<const N: usize = { 1 }>() -> Result<[u8; N], ()> { Ok([0; N]) }',
    ].join('\n');
    expect(findRustInlineTestRanges(rustTricky)).toEqual([{ startLine: 6, endLine: 7 }]);

    // 15 KB deeply nested Rust mods must not overflow call stack (`Claude`)
    const deepRust = `${'mod m { '.repeat(2_000)}#[test] fn leaf() {}${' }'.repeat(2_000)}`;
    expect(findRustInlineTestRanges(deepRust).length).toBe(1);

    // 4. PR resourceKind, scoped test matching, contextual diff & `.env` isolation, strict LCOV, secret ID, timestamps & null blastRadiusCallerCount
    expect(classifyPrFileResourceKind('docs/specs/model.xml')).toBe('config');
    expect(classifyPrFileResourceKind('openspec/specs/hello/model.csv')).toBe('config');
    expect(classifyPrFileResourceKind('docs/specs/model.json')).toBe('config');
    expect(classifyPrFileResourceKind('package.json')).toBe('config');
    expect(classifyPrFileResourceKind('Cargo.toml')).toBe('config');
    expect(classifyPrFileResourceKind('.gitignore')).toBe('config');
    expect(classifyPrFileResourceKind('.syzygy/notes/a.txt')).toBe('doc');
    expect(classifyPrFileResourceKind('src/spec/parser.ts')).toBe('code');

    const scopedPr = compilePullRequestDiff(snap, proj, {
      metadata: {
        id: 'ghp_1234567890abcdefghijklmnopQRSTUV',
        title: 'Scoped PR',
        baseRef: 'main',
        headRef: 'feat/scoped',
        mergeBaseSha: '999999999999', // mismatch against snap abc123456789
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-02T00:00:00Z',
      },
      files: [
        { path: 'rust/crates/a/src/foo.rs', status: 'added', additions: 5, deletions: 0 },
        { path: 'rust/crates/b/tests/foo.rs', status: 'added', additions: 5, deletions: 0 },
        { path: 'workspace/a/src/bar.rs', status: 'added', additions: 5, deletions: 0 },
        { path: 'workspace/b/tests/bar.rs', status: 'added', additions: 5, deletions: 0 },
        { path: 'src/baz.rs', status: 'added', additions: 5, deletions: 0 },
        { path: 'tests/baz.rs', status: 'added', additions: 5, deletions: 0 },
      ],
    });
    expect(scopedPr.id).toMatch(/^pr-withheld-/u);
    expect(scopedPr.id).not.toContain('ghp');
    expect(scopedPr.byPath['rust/crates/a/src/foo.rs']?.staticTestDelta).toBe('untested-in-pr');
    expect(scopedPr.byPath['workspace/a/src/bar.rs']?.staticTestDelta).toBe('untested-in-pr');
    expect(scopedPr.byPath['src/baz.rs']?.staticTestDelta).toBe('tested-in-pr-direct');
    expect(scopedPr.summary.blastRadiusUnknown).toBe(true);
    expect(scopedPr.tabularRows.every((r) => r.blastRadiusCallerCount === null)).toBe(true);
    expect(scopedPr.metadata.createdAt).toBe('2026-12-01T00:00:00Z');
    expect(scopedPr.metadata.updatedAt).toBe('2026-12-02T00:00:00Z');
    const sanScoped = sanitizePullRequestInput(
      {
        metadata: {
          id: 'ghp_1234567890abcdefghijklmnopQRSTUV',
          title: 'Scoped PR',
          baseRef: 'main',
          headRef: 'feat/scoped',
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-02T00:00:00Z',
        },
        files: [],
      },
      scopedPr,
      snap,
    );
    expect(sanScoped.metadata.createdAt).toBe('2026-12-01T00:00:00Z');
    expect(sanScoped.metadata.updatedAt).toBe('2026-12-02T00:00:00Z');

    // Contextual `-U3` diff emits ONLY `+` lines, and `.env` hunk body `++ b/src/a.ts` cannot fabricate lines (`Codex P4`, `agy E-6`, `Claude`)
    const ctxDiff = [
      'diff --git a/.env b/.env',
      '--- a/.env',
      '+++ b/.env',
      '@@ -1,0 +1,2 @@',
      '+++ b/src/a.ts',
      '+@@ -1,0 +12,3 @@',
      'diff --git a/src/ctx.ts b/src/ctx.ts',
      '--- a/src/ctx.ts',
      '+++ b/src/ctx.ts',
      '@@ -1,2 +1,3 @@',
      ' const a = 1;',
      '+const inserted = 2;',
      ' const b = 3;',
    ].join('\n');
    const hunks = parseUnifiedDiffHunks(ctxDiff);
    expect(hunks.addedLinesByPath['src/a.ts']).toBeUndefined();
    expect(hunks.addedLinesByPath['.env']).toBeUndefined();
    expect(hunks.addedLinesByPath['src/ctx.ts']).toEqual([2]);

    // Strict LCOV parsing rejects trailing nonnumeric hit text (`Codex P5`)
    const parsedLcov = parseLcovCoverage('SF:src/app.ts\nDA:1,1abc\nDA:2,3\nend_of_record\n');
    expect(parsedLcov['src/app.ts']?.coveredLines).toEqual([2]);

    // Contradictory JSON line (both covered and uncovered) fails closed to Unknown (`Codex P5`)
    const contraPr = compilePullRequestDiff(snap, proj, {
      metadata: { title: 'Contra', baseRef: 'main', headRef: 'feat/c', headSha: 'deadbeef1234' },
      files: [{ path: 'src/app.ts', status: 'modified', additions: 1, deletions: 0, addedLines: [1] }],
      coverage: {
        format: 'json',
        files: { 'src/app.ts': { coveredLines: [1], uncoveredLines: [1] } },
      },
    });
    expect(contraPr.byPath['src/app.ts']?.executedCoverage.diffCoveragePct).toBeNull();
    expect(contraPr.byPath['src/app.ts']?.executedCoverage.status).toBe('unknown');
  });

  it('ASR Run 2 Round 2 regressions: acronym OTLP keys, order-independent traces, O(N) TSX/Rust parsers, language escapes, strict PR linkage & coverage, and UTF-8 Git paths', () => {
    const snap: OrrerySnapshot = {
      schemaVersion: 'map-snapshot/1.0',
      projectId: 'asr2-r2-unit',
      projectName: 'ASR2 R2 Unit',
      selfObservation: false,
      evaluation: {
        snapshotRevision: '1234567890ab',
        snapshotFullSha: '1234567890ab1111111111111111111111111111',
        capturedAt: '2026-12-27T00:00:00Z',
        asOfInstant: '2026-12-27T00:00:00Z',
        sourceLabel: 'git@1234567890ab',
        freshness: 'fresh',
      },
      capabilities: [{ id: 'core', name: 'Core', declaredBy: 'openspec/specs/core/spec.md' }],
      files: [
        {
          id: 'f:app',
          path: 'src/app.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 20,
          sizeBytes: 400,
          commitCount: 2,
          lastCommitDaysAgo: 0,
          hasPairedTest: false,
          testFileCount: 0,
          testLinkage: 'none',
          imports: [],
          capabilityIds: ['core'],
        },
      ],
      secretExclusions: {
        sealedZoneCount: 0,
        minimumAggregationThreshold: 3,
        suppressedBelowThreshold: false,
        excludedPathDigests: [],
      },
    };
    const proj = projectCity(snap, { viewId: 'home-capability', lensId: 'architecture', includeDocs: true, includeVaults: true });

    // 1. Acronym-PascalCase & joined-word OTLP sensitive keys + secret options.traceId (`agy E2`, `Claude`)
    const acronymKeys = [
      'DBPassword', 'AWSSecretAccessKey', 'JWTToken', 'PGPASSWORD', 'DB_PASS',
      'HTTPAuthorization', 'HTTPCookie', 'JWTSecret', 'SQLDsn', 'TLSPrivateKey',
      'credentials', 'secrets', 'tokens', 'passphrase', 'signingKey',
    ];
    const acronymCompiled = compileOtlpTrace(snap, proj, {
      resourceSpans: [{
        scopeSpans: [{
          spans: [{
            traceId: '11111111111111111111111111111111',
            spanId: '2222222222222222',
            name: 'op',
            startTimeUnixNano: '1700000000000000000',
            endTimeUnixNano: '1700000000000000000', // exact 0ms duration!
            attributes: acronymKeys.map((k, i) => ({ key: k, value: { stringValue: `plain_sensitive_val_${i}` } })),
          }],
        }],
      }],
    });
    const acronymJson = JSON.stringify(acronymCompiled);
    for (let i = 0; i < acronymKeys.length; i += 1) {
      expect(acronymJson).not.toContain(`plain_sensitive_val_${i}`);
    }
    // Exact 0ms valid trace preserves totalDurationMs === 0 (never 0.01; `Codex T2`)
    expect(acronymCompiled.totalDurationMs).toBe(0);
    expect(acronymCompiled.tabularRows[0]?.timingUnknown).toBe(false);

    // Secret options.traceId must never echo in thrown error (`agy E2`)
    expect(() =>
      compileOtlpTrace(
        snap,
        proj,
        {
          resourceSpans: [{
            scopeSpans: [{
              spans: [{
                traceId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
                spanId: '1111111111111111',
                name: 'other',
                startTimeUnixNano: '1700000000000000000',
                endTimeUnixNano: '1700000000001000000',
              }],
            }],
          }],
        },
        { traceId: 'ghp_1234567890abcdefghijklmnopQRSTUV' },
      ),
    ).toThrow(/withheld/iu);

    // 2. Order-independent multi-trace selection & unidentified span quarantine + fractional timestamp rejection (`Codex T1/T2`, `agy M3`)
    const spanIded = {
      traceId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      spanId: '1111111111111111',
      name: 'identified',
      startTimeUnixNano: '1700000000000000000',
      endTimeUnixNano: '1700000000009000000',
    };
    const spanUnided = {
      spanId: '2222222222222222',
      name: 'unidentified',
      startTimeUnixNano: 1700000.5, // fractional float -> timingUnknown!
      endTimeUnixNano: '1700000000005000000',
    };
    const ordA = compileOtlpTrace(snap, proj, { resourceSpans: [{ scopeSpans: [{ spans: [spanIded, spanUnided] }] }] });
    const ordB = compileOtlpTrace(snap, proj, { resourceSpans: [{ scopeSpans: [{ spans: [spanUnided, spanIded] }] }] });
    expect(ordA.spans.length).toBe(ordB.spans.length);
    expect(ordA.totalDurationMs).toBe(ordB.totalDurationMs);
    expect(ordA.totalDurationMs).toBe(9);
    const unidRow = ordA.tabularRows.find((r) => r.name === 'unidentified');
    expect(unidRow?.timingUnknown).toBe(true);

    // Multi-trace batch quarantines unidentified spans & honors explicit options.traceId
    const spanTrace2 = {
      traceId: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      spanId: '3333333333333333',
      name: 'second_trace',
      startTimeUnixNano: '1700000000000000000',
      endTimeUnixNano: '1700000000004000000',
    };
    const multiAuto = compileOtlpTrace(snap, proj, {
      resourceSpans: [{ scopeSpans: [{ spans: [spanUnided, spanIded, spanTrace2] }] }],
    });
    expect(multiAuto.spans.map((s) => s.name)).toEqual(['identified']);
    expect(multiAuto.excludedOtherTraceSpanCount).toBe(2);
    const multiPick2 = compileOtlpTrace(
      snap,
      proj,
      { resourceSpans: [{ scopeSpans: [{ spans: [spanUnided, spanIded, spanTrace2] }] }] },
      { traceId: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' },
    );
    expect(multiPick2.spans.map((s) => s.name)).toEqual(['second_trace']);

    // 3. O(N) TSX/JSX, 300-symbol barrel import, multi-line generic arrow, iterative Rust use-tree, opaque macros & cfg(not(test)), Python/JS/Go escapes (`agy E1/E3`, `Claude`, `Codex P1/P2/P3`)
    const tHostile = performance.now();
    expect(extractTsImportSpecifiers(`${'<a>'.repeat(32_000)}; import './a';`, { allowJsx: true })).toEqual(['./a']);
    expect(extractTsImportSpecifiers(`${'=<a<'.repeat(20_000)}; import './b';`, { allowJsx: true })).toEqual(['./b']);
    expect(extractTsImportSpecifiers(`${'x=<a>{'.repeat(20_000)}; import './c';`, { allowJsx: true })).toEqual(['./c']);
    expect(performance.now() - tHostile).toBeLessThan(1500);

    const barrel = `import { ${Array.from({ length: 300 }, (_, i) => `sym${i}`).join(', ')} } from './barrel';`;
    expect(extractTsImportSpecifiers(barrel, { allowJsx: false })).toEqual(['./barrel']);
    expect(
      extractTsImportSpecifiers("const fn = <T>(\n  x: T,\n): T => x;\nimport './after-arrow';", { allowJsx: true }),
    ).toEqual(['./after-arrow']);
    expect(extractTsImportSpecifiers('import "./\\x61"; const d = import(`./\\u0062`);', { allowJsx: false })).toEqual(['./a', './b']);
    expect(extractGoImportPaths('package p\nimport "example.org/\\x61"\n')).toEqual(['example.org/a']);
    expect(
      extractPythonImportSpecs('S = r"""foo\\\\"""\nif debug: import local\n').map((s) => s.module),
    ).toEqual(['local']);

    const deepUse = `${'use a::{'.repeat(20_000)}b${'}'.repeat(20_000)};`;
    expect(() => extractRustImportSpecs(deepUse)).not.toThrow();
    expect(findRustInlineTestRanges('const X: &str = stringify!(#[test] fn demo() {});')).toEqual([]);
    expect(findRustInlineTestRanges('#[cfg(not(test))] mod foo { #[test] fn x() {} }')).toEqual([]);

    // 4. PR stem language/subsystem tightening, LCOV colliding roots, whole-file JSON contradiction, bounded addedLines, full-SHA base check & UTF-8 Git paths (`Codex P4/P5/E6/M2`)
    const tightPr = compilePullRequestDiff(snap, proj, {
      metadata: {
        title: 'Tight PR',
        baseRef: 'main',
        headRef: 'feat/tight',
        mergeBaseSha: '1234567890ab2222222222222222222222222222', // shares 12-char prefix with snap full SHA!
        headSha: 'dddddddddddddddddddddddddddddddddddddddd',
      },
      files: [
        { path: 'src/foo.rs', status: 'added', additions: 5, deletions: 0 },
        { path: 'tests/foo.py', status: 'added', additions: 5, deletions: 0 },
        { path: 'src/engine/user.ts', status: 'added', additions: 5, deletions: 0 },
        { path: 'src/api/user.test.ts', status: 'added', additions: 5, deletions: 0 },
        { path: 'src/app.ts', status: 'modified', additions: 1, deletions: 0, lineCount: 1, addedLines: [1, 2] },
      ],
      coverage: {
        format: 'json',
        files: {
          'src/app.ts': { coveredLines: [1, 2], uncoveredLines: [2] },
        },
      },
    });
    expect(tightPr.baseEvaluation.targetRevisionStatus).toBe('mismatch');
    expect(tightPr.summary.blastRadiusUnknown).toBe(true);
    expect(tightPr.byPath['src/foo.rs']?.staticTestDelta).toBe('untested-in-pr');
    expect(tightPr.byPath['src/engine/user.ts']?.staticTestDelta).toBe('untested-in-pr');
    expect(tightPr.byPath['src/app.ts']?.addedLineCount).toBe(0);
    expect(tightPr.byPath['src/app.ts']?.executedCoverage.status).toBe('unknown');
    expect(tightPr.byPath['src/app.ts']?.executedCoverage.diffCoveragePct).toBeNull();

    const collidingLcov = parseLcovCoverage([
      'SF:/workspace/a/src/foo.ts',
      'DA:1,1',
      'end_of_record',
      'SF:/workspace/b/src/foo.ts',
      'DA:1,0',
      'end_of_record',
    ].join('\n'));
    expect(collidingLcov['src/foo.ts']).toBeUndefined();

    expect(unquoteGitPath('"\\360\\237\\230\\200\\"hi\\".ts"')).toBe('😀"hi".ts');
    const specialDiff = [
      'diff --git a/ leading.ts b/ leading.ts',
      '--- a/ leading.ts',
      '+++ b/ leading.ts',
      '@@ -0,0 +1,1 @@',
      '+export const x = 1;',
      'diff --git "a/\\360\\237\\230\\200\\"hi\\".ts" "b/\\360\\237\\230\\200\\"hi\\".ts"',
      '--- "a/\\360\\237\\230\\200\\"hi\\".ts"',
      '+++ "b/\\360\\237\\230\\200\\"hi\\".ts"',
      '@@ -0,0 +1,1 @@',
      '+export const y = 2;',
    ].join('\n');
    const specialHunks = parseUnifiedDiffHunks(specialDiff);
    expect(specialHunks.addedLinesByPath[' leading.ts']).toEqual([1]);
    expect(specialHunks.addedLinesByPath['😀"hi".ts']).toEqual([1]);
  });

  it('ASR Run 2 Round 3 core regressions: O(N) parsers, Rust proptest!/cfg/cfg_attr, Python suites+Unicode, Go octal, OTLP two-sided keys+service isolation+dup parent, PR tab/collision/bounds/stem/roundtrip/visual-parity', () => {
    const snap: OrrerySnapshot = {
      schemaVersion: 'map-snapshot/1.0',
      surfaceName: 'map',
      projectId: 'r3-core',
      projectName: 'R3 Core',
      selfObservation: false,
      evaluation: {
        snapshotRevision: '1234567890ab',
        snapshotFullSha: '1234567890ab1111111111111111111111111111',
        capturedAt: '2026-12-27T00:00:00Z',
        asOfInstant: '2026-12-27T00:00:00Z',
        sourceLabel: 'r3-core-fixture',
        freshness: 'fresh',
      },
      capabilities: [{ id: 'core', name: 'Core', declaredBy: 'openspec/specs/core/spec.md' }],
      files: [
        {
          id: 'f:a',
          path: 'src/a.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 10,
          sizeBytes: 200,
          commitCount: 1,
          lastCommitDaysAgo: 0,
          hasPairedTest: false,
          testFileCount: 0,
          testLinkage: 'none',
          imports: ['src/b.ts'],
          capabilityIds: ['core'],
          mappingSource: 'declared-map',
          crateOrGroup: 'src',
        },
        {
          id: 'f:b',
          path: 'src/b.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 10,
          sizeBytes: 200,
          commitCount: 1,
          lastCommitDaysAgo: 0,
          hasPairedTest: false,
          testFileCount: 0,
          testLinkage: 'none',
          imports: [],
          capabilityIds: ['core'],
          mappingSource: 'declared-map',
          crateOrGroup: 'src',
        },
      ],
      secretExclusions: { sealedZoneCount: 0, minimumAggregationThreshold: 3, suppressedBelowThreshold: false, excludedPathDigests: [] },
    };
    const proj = projectCity(snap, { viewId: 'home-capability', includeDocs: true, includeVaults: true, includeTests: false });

    // 1. O(N) performance on crafted TS `import {`, 20k distinct JSX tags, and 20k nested Rust `use a::{` (`Claude`, `Codex E6`)
    const tTs = performance.now();
    expect(extractTsImportSpecifiers(`${'import {'.repeat(20_000)}(`, { allowJsx: false })).toEqual([]);
    expect(performance.now() - tTs).toBeLessThan(1000);

    const tJsx = performance.now();
    const distinctTags = Array.from({ length: 20_000 }, (_, i) => `<Tag${i}>`).join('');
    expect(extractTsImportSpecifiers(`const x = ${distinctTags}; import './end';`, { allowJsx: true })).toEqual(['./end']);
    expect(performance.now() - tJsx).toBeLessThan(1000);

    const tRust = performance.now();
    const nestedRust = `use ${'a::{'.repeat(20_000)}b${'}'.repeat(20_000)};`;
    // Over-deep nesting (>64) omits fabricated valid-looking paths while completing in O(N) time (`Codex E6`).
    expect(extractRustImportSpecs(nestedRust).uses).toEqual([]);
    expect(performance.now() - tRust).toBeLessThan(1000);

    // 2. Rust `proptest! { #[test] }`, nested `#[cfg(all(not(test)))]`, `#[cfg_attr(test, test)]`, and typed watchlist on `use std::fs;` (`Claude`, `Codex E6`)
    expect(hasRustInlineTests('proptest! { #[test] fn prop_ok(x in 0..10) { assert!(x < 10); } }')).toBe(true);
    expect(hasRustInlineTests('#[cfg(all(not(test)))] mod t { #[test] fn demo() {} }')).toBe(false);
    expect(hasRustInlineTests('#[cfg_attr(test, test)] fn attr_demo() {}')).toBe(true);
    expect(hasRustInlineTests('#[cfg_attr(not(test), test)] fn disabled_attr() {}')).toBe(false);
    const rsIdx = buildObserverImportIndex(['crates/app/src/lib.rs', 'crates/app/src/foo/mod.rs'], {
      rustCrates: new Map([['app', 'crates/app/src']]),
    });
    const rsWatch = resolveFileImportsWithWatchlist(
      'crates/app/src/lib.rs',
      'rust',
      { rustSpecs: extractRustImportSpecs('use std::fs;\nmod foo;\n') },
      rsIdx,
    );
    expect(rsWatch.imports).toEqual(['crates/app/src/foo/mod.rs']);
    expect(rsWatch.watchedPaths).toContain('crates/app/src/foo.rs');

    // 3. Python compound single-line suites + Unicode identifiers; Go 3-digit octal escapes (`Codex E6`, `Claude`)
    const pyMods = extractPythonImportSpecs(
      [
        'def f(x: str): import local_a',
        'if vals[1:]: import local_b',
        'async def g(): import local_c',
        'case 1: import local_d',
        'import café',
      ].join('\n'),
    ).map((s) => s.module);
    expect(pyMods).toEqual(['local_a', 'local_b', 'local_c', 'local_d', 'café']);
    expect(extractGoImportPaths('package p\nimport "example.org/\\141"\n')).toEqual(['example.org/a']);

    // 4. OTLP strictly monotonic sensitive vs exact AI usage keys (`VIS-4`, `Claude`)
    const sensitiveKeys = [
      'pwd', 'MYSQL_PWD', 'PGPASS', 'api_keys', 'otp', 'pin',
      'sessiontoken', 'csrftoken', 'bearertoken', 'idtoken', 'basic_auth',
      'oauth.cached_token', 'security.context_token', 'login.input_token',
      'token_count', 'pat', 'github_pat', 'auth', 'webhook_url', 'slackWebhookUrl',
    ];
    const harmlessKeys = [
      'gen_ai.usage.input_tokens', 'gen_ai.usage.output_tokens', 'llm.max_tokens',
      'llm.usage.total_tokens', 'pass_count', 'passed',
    ];
    const attrCheckPayload = {
      resourceSpans: [
        {
          resource: { attributes: [{ key: 'service.name', value: { stringValue: 'ai-svc' } }] },
          scopeSpans: [
            {
              spans: [
                {
                  traceId: '11111111111111111111111111111111',
                  spanId: '1111111111111111',
                  name: 'llm_call',
                  startTimeUnixNano: '1700000000000000000',
                  endTimeUnixNano: '1700000000005000000',
                  attributes: [
                    ...sensitiveKeys.map((k) => ({ key: k, value: { stringValue: 'plain-val-123' } })),
                    ...harmlessKeys.map((k) => ({ key: k, value: { stringValue: '42' } })),
                    { key: 'notify.endpoint', value: { stringValue: 'https://hooks.slack.com/services/T00000000/B00000000/XXXXXXXXXXXXXXXXXXXX' } },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    const screenedTrace = compileOtlpTrace(snap, proj, attrCheckPayload);
    const outAttrs = screenedTrace.spans[0]!.attributes;
    for (const k of sensitiveKeys) expect(outAttrs[k]).toBe(SEC5_WITHHELD_PLACEHOLDER);
    for (const k of harmlessKeys) expect(outAttrs[k]).toBe('42');
    expect(outAttrs['notify.endpoint']).toBe(SEC5_WITHHELD_PLACEHOLDER);

    // 5. OTLP trace-first service/resource isolation, order-independent auto-selection, and ambiguous dup parent (`Codex E12`)
    const rsAlpha = {
      resource: { attributes: [{ key: 'service.name', value: { stringValue: 'Alpha' } }, { key: 'env.alpha', value: { stringValue: 'yes' } }] },
      scopeSpans: [
        {
          spans: [
            { traceId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', spanId: 'aaaa111111111111', name: 'alpha_op', startTimeUnixNano: '1700000000001000000', endTimeUnixNano: '1700000000002000000' },
          ],
        },
      ],
    };
    const rsBeta = {
      resource: { attributes: [{ key: 'service.name', value: { stringValue: 'Beta' } }, { key: 'env.beta', value: { stringValue: 'yes' } }] },
      scopeSpans: [
        {
          spans: [
            { traceId: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', spanId: 'bbbb111111111111', name: 'beta_op', startTimeUnixNano: '1700000000003000000', endTimeUnixNano: '1700000000004000000' },
          ],
        },
      ],
    };
    const selB = compileOtlpTrace(snap, proj, { resourceSpans: [rsAlpha, rsBeta] }, { traceId: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' });
    expect(selB.serviceName).toBe('Beta');
    expect(selB.title).toBe('Beta: beta_op');
    expect(selB.resourceAttributes['env.beta']).toBe('yes');
    expect(selB.resourceAttributes['env.alpha']).toBeUndefined();

    const autoAB = compileOtlpTrace(snap, proj, { resourceSpans: [rsAlpha, rsBeta] });
    const autoBA = compileOtlpTrace(snap, proj, { resourceSpans: [rsBeta, rsAlpha] });
    expect(autoAB.traceId).toBe(autoBA.traceId);
    expect(autoAB.serviceName).toBe(autoBA.serviceName);

    const dupParentA = { traceId: 'cccccccccccccccccccccccccccccccc', spanId: '1111111111111111', name: 'parent_one', startTimeUnixNano: '1700000000001000000', endTimeUnixNano: '1700000000009000000' };
    const dupParentB = { traceId: 'cccccccccccccccccccccccccccccccc', spanId: '1111111111111111', name: 'parent_two', startTimeUnixNano: '1700000000002000000', endTimeUnixNano: '1700000000008000000' };
    const dupChild = { traceId: 'cccccccccccccccccccccccccccccccc', spanId: '2222222222222222', parentSpanId: '1111111111111111', name: 'child_op', startTimeUnixNano: '1700000000003000000', endTimeUnixNano: '1700000000004000000' };
    const dupOrder1 = compileOtlpTrace(snap, proj, { resourceSpans: [{ scopeSpans: [{ spans: [dupParentA, dupParentB, dupChild] }] }] });
    const dupOrder2 = compileOtlpTrace(snap, proj, { resourceSpans: [{ scopeSpans: [{ spans: [dupParentB, dupParentA, dupChild] }] }] });
    expect(dupOrder1.ambiguousParentLinkCount).toBe(1);
    expect(dupOrder2.ambiguousParentLinkCount).toBe(1);
    expect(dupOrder1.spans.find((s) => s.name === 'child_op')?.parentSpanId).toBeNull();
    expect(dupOrder2.spans.find((s) => s.name === 'child_op')?.parentSpanId).toBeNull();
    expect(dupOrder1.provenanceDisclosure).toContain('ambiguous');

    // 6. PR diff trailing tab on `+++ b/a b.ts\t`, Git path + parseFailed round-trip, order-independent LCOV & JSON collision fail-closed, invalid addedLines -> Unknown, tightened stem matching, and Canvas2D/WebGL `selectPrVisualOverlayState` (`Codex E8/E9/E10/D4`, `Claude`)
    const spacedDiff = [
      'diff --git a/a b.ts b/a b.ts',
      '--- /dev/null',
      '+++ b/a b.ts\t',
      '@@ -0,0 +1,1 @@',
      '+export const spaced = 1;',
    ].join('\n');
    expect(parseUnifiedDiffHunks(spacedDiff).addedLinesByPath['a b.ts']).toEqual([1]);

    const specialInput = {
      metadata: { id: 'pr-special-r3', title: 'Special Paths & ParseFailed', baseRef: 'main', headRef: 'feat/r3', mergeBaseSha: snap.evaluation.snapshotFullSha, headSha: 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee' },
      files: [
        { path: 'src/a\\b.rs', status: 'added' as const, additions: 3, deletions: 0, parseFailed: true },
        { path: ' leading.ts', status: 'added' as const, additions: 2, deletions: 0 },
        { path: 'src/b.ts', status: 'deleted' as const, additions: 0, deletions: 10 },
      ],
    };
    const comp1 = compilePullRequestDiff(snap, proj, specialInput);
    const san1 = sanitizePullRequestInput(specialInput, comp1, snap);
    const comp2 = compilePullRequestDiff(snap, proj, san1);
    expect(comp1.files.map((f) => f.path)).toEqual(comp2.files.map((f) => f.path));
    expect(comp2.byPath['src/a\\b.rs']).toBeDefined();
    expect(comp2.byPath[' leading.ts']).toBeDefined();
    expect(comp1.summary.parseFailureCount).toBe(1);
    expect(comp2.summary.parseFailureCount).toBe(1);

    // LCOV & JSON distinct-root collisions fail closed order-independently (even on disjoint lines!)
    const lcovRecA = 'SF:/one/src/x.ts\nDA:1,1\nend_of_record\n';
    const lcovRecB = 'SF:/two/src/x.ts\nDA:2,0\nend_of_record\n';
    expect(parseLcovCoverage(lcovRecA + lcovRecB)['src/x.ts']).toBeUndefined();
    expect(parseLcovCoverage(lcovRecB + lcovRecA)['src/x.ts']).toBeUndefined();

    const jsonOrder1 = compilePullRequestDiff(snap, proj, {
      metadata: { title: 'JSON Order 1', baseRef: 'main', headRef: 'feat/j1' },
      files: [{ path: 'src/x.ts', status: 'modified', additions: 1, deletions: 0, addedLines: [1] }],
      coverage: { format: 'json', files: { '/one/src/x.ts': { coveredLines: [], uncoveredLines: [1] }, '/two/src/x.ts': { coveredLines: [1], uncoveredLines: [] } } },
    });
    const jsonOrder2 = compilePullRequestDiff(snap, proj, {
      metadata: { title: 'JSON Order 2', baseRef: 'main', headRef: 'feat/j2' },
      files: [{ path: 'src/x.ts', status: 'modified', additions: 1, deletions: 0, addedLines: [1] }],
      coverage: { format: 'json', files: { '/two/src/x.ts': { coveredLines: [1], uncoveredLines: [] }, '/one/src/x.ts': { coveredLines: [], uncoveredLines: [1] } } },
    });
    expect(jsonOrder1.byPath['src/x.ts']?.executedCoverage.status).toBe('unknown');
    expect(jsonOrder2.byPath['src/x.ts']?.executedCoverage.status).toBe('unknown');

    // Invalid/excess/out-of-range addedLines -> Unknown (never 100%)
    const badBoundsPr = compilePullRequestDiff(snap, proj, {
      metadata: { title: 'Bounds', baseRef: 'main', headRef: 'feat/b' },
      files: [
        { path: 'src/excess.ts', status: 'modified', additions: 2, deletions: 0, lineCount: 50, addedLines: [10, 20, 30, 40] },
        { path: 'src/outofrange.ts', status: 'added', additions: 1, deletions: 0, lineCount: 1, addedLines: [2] },
        { path: 'src/zero.ts', status: 'modified', additions: 0, deletions: 0, lineCount: 0, addedLines: [1] },
      ],
      coverage: {
        format: 'json',
        files: {
          'src/excess.ts': { coveredLines: [10, 20], uncoveredLines: [30, 40] },
          'src/outofrange.ts': { coveredLines: [1, 2, 3], uncoveredLines: [] },
          'src/zero.ts': { coveredLines: [1], uncoveredLines: [] },
        },
      },
    });
    expect(badBoundsPr.byPath['src/excess.ts']?.executedCoverage.status).toBe('unknown');
    expect(badBoundsPr.byPath['src/outofrange.ts']?.executedCoverage.status).toBe('unknown');
    expect(badBoundsPr.byPath['src/zero.ts']?.executedCoverage.status).toBe('unknown');

    // Tightened direct stem matching (`Codex E10`)
    const stemPr = compilePullRequestDiff(snap, proj, {
      metadata: { title: 'Stem Tightening', baseRef: 'main', headRef: 'feat/stem' },
      files: [
        { path: 'packages/a/src/engine/user.ts', status: 'added', additions: 5, deletions: 0 },
        { path: 'packages/a/src/api/user.test.ts', status: 'added', additions: 5, deletions: 0 },
        { path: 'src/a/b/item.ts', status: 'added', additions: 5, deletions: 0 },
        { path: 'src/a/c/item.test.ts', status: 'added', additions: 5, deletions: 0 },
        { path: 'src/engine/order.ts', status: 'added', additions: 5, deletions: 0 },
        { path: 'tests/api/order.test.ts', status: 'added', additions: 5, deletions: 0 },
        { path: 'src/engine/ok.ts', status: 'added', additions: 5, deletions: 0 },
        { path: 'tests/engine/ok.test.ts', status: 'added', additions: 5, deletions: 0 },
      ],
    });
    expect(stemPr.byPath['packages/a/src/engine/user.ts']?.staticTestDelta).toBe('tested-in-pr-suite');
    expect(stemPr.byPath['src/a/b/item.ts']?.staticTestDelta).toBe('tested-in-pr-suite');
    expect(stemPr.byPath['src/engine/order.ts']?.staticTestDelta).not.toBe('tested-in-pr-direct');
    expect(stemPr.byPath['src/engine/ok.ts']?.staticTestDelta).toBe('tested-in-pr-direct');

    // Shared Canvas2D / WebGL PR overlay selection parity (`Codex D4`)
    const visArch = selectPrVisualOverlayState(comp1, 'architecture', true);
    const visCoup = selectPrVisualOverlayState(comp1, 'coupling', true);
    const visLoc = selectPrVisualOverlayState(comp1, 'loc', true);
    expect(visArch.deletedBuildings.map((b) => b.path)).toEqual(['src/b.ts']);
    expect(visCoup.blastRadiusArcs.length).toBe(1);
    expect(visArch.blastRadiusArcs.length).toBe(0);
    expect(visLoc.testLinkageArcs.length).toBe(0);
    expect(visLoc.blastRadiusArcs.length).toBe(0);
  });

  it('ASR Run 2 Round 4 regressions: canonical manifest precedence, parser edge/linearity fixes, OTLP resend/cycle/skew/untimed canonicalization, and PR coverage persistence/completeness/duplicates', () => {
    const snap: OrrerySnapshot = {
      schemaVersion: 'map-snapshot/1.0',
      projectId: 'r4-unit',
      projectName: 'R4 Unit',
      selfObservation: false,
      evaluation: {
        snapshotRevision: 'aaaaaaaaaaaa',
        snapshotFullSha: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        capturedAt: '2026-12-27T00:00:00Z',
        asOfInstant: '2026-12-27T00:00:00Z',
        sourceLabel: 'test',
        freshness: 'fresh',
      },
      capabilities: [{ id: 'core', name: 'Core', declaredBy: 'openspec/specs/core/spec.md' }],
      files: [
        { id: 'f:foo', path: 'src/foo.ts', resourceKind: 'code', language: 'typescript', lineCount: 20, sizeBytes: 400, commitCount: 2, lastCommitDaysAgo: 1, hasPairedTest: false, testFileCount: 0, testLinkage: 'none', imports: [], capabilityIds: ['core'], crateOrGroup: 'src' },
        { id: 'f:caller', path: 'src/caller.ts', resourceKind: 'code', language: 'typescript', lineCount: 15, sizeBytes: 300, commitCount: 1, lastCommitDaysAgo: 1, hasPairedTest: false, testFileCount: 0, testLinkage: 'none', imports: ['src/foo.ts'], capabilityIds: ['core'], crateOrGroup: 'src' },
        { id: 'f:other', path: 'src/other.ts', resourceKind: 'code', language: 'typescript', lineCount: 10, sizeBytes: 200, commitCount: 1, lastCommitDaysAgo: 1, hasPairedTest: false, testFileCount: 0, testLinkage: 'none', imports: [], capabilityIds: ['core'], crateOrGroup: 'src' },
      ],
      secretExclusions: { sealedZoneCount: 0, minimumAggregationThreshold: 3, suppressedBelowThreshold: false, excludedPathDigests: [] },
    };
    const proj = projectCity(snap, { viewId: 'home-capability', lensId: 'architecture' });

    // 1. Canonical manifest precedence (`Codex E1`): declared Cargo name outranks directory slug regardless of input order; collisions omitted
    const mA = buildCanonicalObserverManifests(
      [
        { path: 'z/utils/Cargo.toml', cargoRaw: '[package]\nname = "utils"\n' },
        { path: 'a/utils/Cargo.toml', cargoRaw: '[package]\nname = "other-utils"\n' },
      ],
      'demo',
    );
    const mB = buildCanonicalObserverManifests(
      [
        { path: 'a/utils/Cargo.toml', cargoRaw: '[package]\nname = "other-utils"\n' },
        { path: 'z/utils/Cargo.toml', cargoRaw: '[package]\nname = "utils"\n' },
      ],
      'demo',
    );
    expect(mA.rustCrates?.get('utils')).toBe('z/utils/src');
    expect(mB.rustCrates?.get('utils')).toBe('z/utils/src');
    expect(mA.rustCrates?.get('other_utils')).toBe('a/utils/src');
    // Colliding workspace package names omitted as ambiguous
    const wsDup = buildCanonicalObserverManifests(
      [
        { path: 'packages/a/package.json', pkgRaw: '{"name":"@demo/dup"}' },
        { path: 'packages/b/package.json', pkgRaw: '{"name":"@demo/dup"}' },
      ],
      'demo',
    );
    expect(wsDup.workspacePackages).toEqual([]);

    // 2. Static parser correctness & O(N) guarantees (`agy R4-E1`, `Codex E6`, `Claude`)
    expect(extractTsImportSpecifiers('import { import as x } from "./x"; export { export as y } from "./y";')).toEqual(['./x', './y']);
    expect(extractTsImportSpecifiers('const v = <Café>hi</Café>; import "./ok";', { allowJsx: true })).toEqual(['./ok']);
    const t0 = Date.now();
    extractTsImportSpecifiers('=/['.repeat(10_000));
    expect(Date.now() - t0).toBeLessThan(500);

    // Rust `src/outer.rs` `mod child` resolves ONLY `src/outer/child.rs`, not `src/child.rs`; depth >64 omits fabricated path
    const rustIdx = buildObserverImportIndex(['src/outer.rs', 'src/child.rs', 'src/outer/child.rs']);
    expect(resolveRustImports('src/outer.rs', extractRustImportSpecs('mod child;'), rustIdx)).toEqual(['src/outer/child.rs']);
    expect(extractRustImportSpecs(`use ${'a::{'.repeat(70)}leaf${'}'.repeat(70)};`).uses).toEqual([]);
    // Rust macros fail closed (`parse_quote!`, `discard!` rejected) and unresolved `#[cfg_attr(feature="ci", test)]` rejected; 5k nested cfg_attr stays O(1)
    expect(findRustInlineTestRanges('parse_quote! { #[test] fn fake() {} }\ndiscard! { #[test] fn fake2() {} }\n#[cfg_attr(feature="ci", test)] fn cond() {}')).toEqual([]);
    const tCfg = Date.now();
    expect(findRustInlineTestRanges(`#[${'cfg_attr(test,'.repeat(5_000)}test${')'.repeat(5_000)}] fn deep() {}`)).toEqual([]);
    expect(Date.now() - tCfg).toBeLessThan(500);
    // Python `while lambda: 0: import z` & zero-backtracking dots/spaces
    expect(extractPythonImportSpecs('while lambda: 0: import z').map((s) => s.module)).toEqual(['z']);
    const tPy = Date.now();
    extractPythonImportSpecs(`from ${'.'.repeat(10_000)} import x`);
    expect(Date.now() - tPy).toBeLessThan(500);

    // 3. OTLP exact resend collapsing, root-first primaryService under clock skew, order-independent untitled/attr-differing spans, cycle breaking, untimed disclosures (`Codex E11`, `Claude`)
    const rootSpan = { traceId: 'dddddddddddddddddddddddddddddddd', spanId: '1111111111111111', name: 'root', startTimeUnixNano: '1700000000010000000', endTimeUnixNano: '1700000000020000000' };
    const childSkew = { traceId: 'dddddddddddddddddddddddddddddddd', spanId: '2222222222222222', parentSpanId: '1111111111111111', name: 'child', startTimeUnixNano: '1700000000009000000', endTimeUnixNano: '1700000000015000000' };
    const resendTrace = compileOtlpTrace(snap, proj, {
      resourceSpans: [
        { resource: { attributes: [{ key: 'service.name', value: { stringValue: 'front' } }] }, scopeSpans: [{ spans: [rootSpan, { ...rootSpan }] }] },
        { resource: { attributes: [{ key: 'service.name', value: { stringValue: 'back' } }] }, scopeSpans: [{ spans: [childSkew] }] },
      ],
    });
    expect(resendTrace.spanCount).toBe(2);
    expect(resendTrace.ambiguousParentLinkCount).toBeUndefined();
    expect(resendTrace.spans.find((s) => s.spanId === '2222222222222222')?.parentSpanId).toBe('1111111111111111');
    expect(resendTrace.serviceName).toBe('front');

    // Distinct duplicate spanIds differing only in attributes stay permutation-invariant
    const dAttr1 = { traceId: 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee', spanId: '1111111111111111', name: 'op', startTimeUnixNano: '1700000000001000000', endTimeUnixNano: '1700000000002000000', attributes: [{ key: 'k', value: { stringValue: 'a' } }] };
    const dAttr2 = { traceId: 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee', spanId: '1111111111111111', name: 'op', startTimeUnixNano: '1700000000001000000', endTimeUnixNano: '1700000000002000000', attributes: [{ key: 'k', value: { stringValue: 'b' } }] };
    const da12 = compileOtlpTrace(snap, proj, { resourceSpans: [{ scopeSpans: [{ spans: [dAttr1, dAttr2] }] }] });
    const da21 = compileOtlpTrace(snap, proj, { resourceSpans: [{ scopeSpans: [{ spans: [dAttr2, dAttr1] }] }] });
    expect(da12.spans.map((s) => [s.spanId, s.attributes['k']])).toEqual(da21.spans.map((s) => [s.spanId, s.attributes['k']]));

    // Spans without spanId are permutation-invariant
    const noIdA = { traceId: 'ffffffffffffffffffffffffffffffff', name: 'alpha', startTimeUnixNano: '1700000000001000000', endTimeUnixNano: '1700000000002000000' };
    const noIdB = { traceId: 'ffffffffffffffffffffffffffffffff', name: 'beta', startTimeUnixNano: '1700000000001000000', endTimeUnixNano: '1700000000002000000' };
    const ni1 = compileOtlpTrace(snap, proj, { resourceSpans: [{ scopeSpans: [{ spans: [noIdA, noIdB] }] }] });
    const ni2 = compileOtlpTrace(snap, proj, { resourceSpans: [{ scopeSpans: [{ spans: [noIdB, noIdA] }] }] });
    expect(ni1.spans.map((s) => [s.name, s.spanId])).toEqual(ni2.spans.map((s) => [s.name, s.spanId]));

    // 2-span parent cycle breaks cleanly & untimed trace/event disclose Unknown
    const cycTrace = compileOtlpTrace(snap, proj, {
      resourceSpans: [{ scopeSpans: [{ spans: [
        { traceId: '12121212121212121212121212121212', spanId: 'aaaa111111111111', parentSpanId: 'bbbb222222222222', name: 'c1', events: [{ name: 'untimed-ev' }] },
        { traceId: '12121212121212121212121212121212', spanId: 'bbbb222222222222', parentSpanId: 'aaaa111111111111', name: 'c2' },
      ] }] }],
    });
    expect(cycTrace.ambiguousParentLinkCount).toBe(2);
    expect(cycTrace.spans.every((s) => s.parentSpanId === null && s.depth === 0)).toBe(true);
    expect(cycTrace.totalDurationUnknown).toBe(true);
    expect(cycTrace.spans.find((s) => s.name === 'c1')?.events[0]?.timingUnknown).toBe(true);

    // 4. PR coverage ambiguity persistence across sanitize -> recompile (`Codex E7`, `Claude Blocker #3`, `agy R4-E2`)
    const ambCovInput = {
      metadata: { title: 'Ambiguous Cov + Suffix', baseRef: 'main', headRef: 'feat/amb', headSha: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' },
      files: [{ path: 'src/foo.ts', status: 'modified' as const, additions: 1, deletions: 0, addedLines: [1] }],
      coverage: {
        format: 'json' as const,
        files: {
          '/one/src/foo.ts': { coveredLines: [1], uncoveredLines: [] },
          '/two/src/foo.ts': { coveredLines: [], uncoveredLines: [1] },
          'foo.ts': { coveredLines: [1], uncoveredLines: [] },
        },
      },
    };
    const ambC1 = compilePullRequestDiff(snap, proj, ambCovInput);
    const ambSan = sanitizePullRequestInput(ambCovInput, ambC1, snap);
    const ambC2 = compilePullRequestDiff(snap, proj, ambSan);
    expect(ambC1.byPath['src/foo.ts']?.executedCoverage.status).toBe('unknown');
    expect(ambC2.byPath['src/foo.ts']?.executedCoverage.status).toBe('unknown');

    // Direct core sanitize round-trip preserves invalid `addedLines` & secret-bearing mismatched `boundRevision` (`agy R4-E2`)
    const badAddedIn = {
      metadata: { title: 'Bad Added', baseRef: 'main', headRef: 'feat/bad', headSha: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' },
      files: [{ path: 'src/foo.ts', status: 'modified' as const, additions: 2, deletions: 0, addedLines: [1, 'bad' as unknown as number] }],
      coverage: { format: 'json' as const, files: { 'src/foo.ts': { coveredLines: [1], uncoveredLines: [] } } },
    };
    const ba1 = compilePullRequestDiff(snap, proj, badAddedIn);
    const ba2 = compilePullRequestDiff(snap, proj, sanitizePullRequestInput(badAddedIn, ba1, snap));
    expect(ba1.byPath['src/foo.ts']?.executedCoverage.status).toBe('unknown');
    expect(ba2.byPath['src/foo.ts']?.executedCoverage.status).toBe('unknown');

    const secBoundIn = {
      metadata: { title: 'Secret Bound', baseRef: 'main', headRef: 'feat/sb', headSha: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' },
      files: [{ path: 'src/foo.ts', status: 'modified' as const, additions: 1, deletions: 0, addedLines: [1] }],
      coverage: { format: 'json' as const, boundRevision: 'ghp_123456789012345678901234567890123456', files: { 'src/foo.ts': { coveredLines: [1], uncoveredLines: [] } } },
    };
    const sb1 = compilePullRequestDiff(snap, proj, secBoundIn);
    const sb2 = compilePullRequestDiff(snap, proj, sanitizePullRequestInput(secBoundIn, sb1, snap));
    expect(sb1.summary.coverageRevisionMismatch).toBe(true);
    expect(sb2.summary.coverageRevisionMismatch).toBe(true);
    expect(sb2.byPath['src/foo.ts']?.executedCoverage.status).toBe('unknown');

    // Incomplete explicit `addedLines` and contradictory whole-file `added` fail closed as `unknown` (`Codex E8`, `Claude Blocker #4`)
    const incompleteCov = compilePullRequestDiff(snap, proj, {
      metadata: { title: 'Incomplete', baseRef: 'main', headRef: 'feat/inc' },
      files: [
        { path: 'src/foo.ts', status: 'modified', additions: 10, deletions: 0, addedLines: [1] },
        { path: 'src/new3.ts', status: 'added', additions: 1, deletions: 0, lineCount: 3 },
      ],
      coverage: {
        format: 'json',
        files: {
          'src/foo.ts': { coveredLines: [1], uncoveredLines: [2, 3] },
          'src/new3.ts': { coveredLines: [1, 2, 3], uncoveredLines: [] },
        },
      },
    });
    expect(incompleteCov.byPath['src/foo.ts']?.executedCoverage.status).toBe('unknown');
    expect(incompleteCov.byPath['src/new3.ts']?.executedCoverage.status).toBe('unknown');

    // Contradictory duplicate PR rows throw order-independently (`Codex E9`)
    expect(() =>
      compilePullRequestDiff(snap, proj, {
        metadata: { title: 'Dup', baseRef: 'main', headRef: 'feat/dup' },
        files: [
          { path: 'src/foo.ts', status: 'added', additions: 1, deletions: 0 },
          { path: 'src/foo.ts', status: 'deleted', additions: 0, deletions: 1 },
        ],
      }),
    ).toThrow(/Conflicting duplicate PR file entries/u);

    // `parseFailed` on changed production file reports `unknown` (not `untested-in-pr`) and surfaces on `tabularRows` (`Codex E9`, `Claude`)
    const pfPr = compilePullRequestDiff(snap, proj, {
      metadata: { title: 'ParseFailed', baseRef: 'main', headRef: 'feat/pf', mergeBaseSha: snap.evaluation.snapshotFullSha },
      files: [{ path: 'src/foo.ts', status: 'modified', additions: 1, deletions: 0, addedLines: [1], parseFailed: true }],
    });
    expect(pfPr.byPath['src/foo.ts']?.staticTestDelta).toBe('unknown');
    expect(pfPr.tabularRows.find((r) => r.path === 'src/foo.ts')?.parseFailed).toBe(true);

    // Exact reload SHA equality (`Codex M3`) & shared Canvas2D/WebGL per-building visual parity (`Codex D4`)
    const fullA = 'a'.repeat(40);
    expect(revisionsEqualExact(fullA, fullA.slice(0, 7))).toBe(false);
    expect(revisionsEqualExact(fullA, fullA.slice(0, 12))).toBe(false);
    expect(revisionsEqualExact(fullA, fullA)).toBe(true);

    const callerBldgId = proj.buildings.find((b) => b.path === 'src/caller.ts')!.id;
    const otherBldgId = proj.buildings.find((b) => b.path === 'src/other.ts')!.id;
    const callerArch = selectPrBuildingVisualState(pfPr, callerBldgId, 'f:caller', 'architecture', true);
    const callerCoup = selectPrBuildingVisualState(pfPr, callerBldgId, 'f:caller', 'coupling', true);
    const otherDim = selectPrBuildingVisualState(pfPr, otherBldgId, 'f:other', 'architecture', true);
    const otherNoFocus = selectPrBuildingVisualState(pfPr, otherBldgId, 'f:other', 'architecture', false);
    expect(callerArch.isBlastHighlighted).toBe(false);
    expect(callerCoup.isBlastHighlighted).toBe(true);
    expect(otherDim.isDimmedByPr).toBe(true);
    expect(otherNoFocus.isDimmedByPr).toBe(false);
  });

  it('ASR Run 2 Round 5 post-cap regressions: O(N) OTLP cycle scan, retry-invariant trace selection, true-root naming, Slack workflows, Rust src/bin/* roots, LCOV/backslash/suffix/whole-file PR coverage, and complete duplicate rowSignature', () => {
    // 1. Slack workflow webhook URLs screened globally (`Claude R5 Low`, VIS-4 strictly stronger than main)
    expect(screenTextFailClosed('https://hooks.slack.com/workflows/T00000000/A00000000/1234567890abcdef').ok).toBe(false);

    // 2. Rust binary crate roots (`src/bin/tool.rs`, `src/bin/tool/main.rs`) resolve `mod` edges (`Claude R5 #3`)
    const rustBinFiles = [
      'src/lib.rs',
      'src/bin/tool.rs',
      'src/bin/util.rs',
      'src/bin/app/main.rs',
      'src/bin/app/helper.rs',
    ];
    const rustBinIdx = buildObserverImportIndex(rustBinFiles, { rustCrates: new Map([['demo', 'src']]) });
    expect(resolveRustImports('src/bin/tool.rs', extractRustImportSpecs('mod util;'), rustBinIdx)).toEqual(['src/bin/util.rs']);
    expect(resolveRustImports('src/bin/app/main.rs', extractRustImportSpecs('mod helper;'), rustBinIdx)).toEqual([
      'src/bin/app/helper.rs',
    ]);

    const snap: OrrerySnapshot = {
      schemaVersion: 'map-snapshot/1.0',
      projectId: 'r5-core',
      projectName: 'R5 Core',
      selfObservation: false,
      evaluation: {
        snapshotRevision: '111122223333',
        snapshotFullSha: '1111222233334444555566667777888899990000',
        capturedAt: '2026-12-27T00:00:00Z',
        asOfInstant: '2026-12-27T00:00:00Z',
        sourceLabel: 'r5-core-fixture',
        freshness: 'fresh',
      },
      capabilities: [{ id: 'core', name: 'Core', declaredBy: 'openspec/specs/core/spec.md' }],
      files: [
        {
          id: 'f:x',
          path: 'src/x.rs',
          resourceKind: 'code',
          language: 'rust',
          lineCount: 10,
          sizeBytes: 100,
          commitCount: 1,
          lastCommitDaysAgo: 0,
          hasPairedTest: false,
          testFileCount: 0,
          testLinkage: 'none',
          imports: [],
          capabilityIds: ['core'],
          mappingSource: 'header-citation',
          crateOrGroup: 'src',
        },
        {
          id: 'f:leadspace',
          path: ' src/foo.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 5,
          sizeBytes: 50,
          commitCount: 1,
          lastCommitDaysAgo: 0,
          hasPairedTest: false,
          testFileCount: 0,
          testLinkage: 'none',
          imports: [],
          capabilityIds: ['core'],
          mappingSource: 'header-citation',
          crateOrGroup: 'src',
        },
        {
          id: 'f:normalfoo',
          path: 'src/foo.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 5,
          sizeBytes: 50,
          commitCount: 1,
          lastCommitDaysAgo: 0,
          hasPairedTest: false,
          testFileCount: 0,
          testLinkage: 'none',
          imports: [],
          capabilityIds: ['core'],
          mappingSource: 'header-citation',
          crateOrGroup: 'src',
        },
        {
          id: 'f:bs',
          path: 'a\\b.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 5,
          sizeBytes: 50,
          commitCount: 1,
          lastCommitDaysAgo: 0,
          hasPairedTest: false,
          testFileCount: 0,
          testLinkage: 'none',
          imports: [],
          capabilityIds: ['core'],
          mappingSource: 'header-citation',
          crateOrGroup: 'a',
        },
        {
          id: 'f:sl',
          path: 'a/b.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 5,
          sizeBytes: 50,
          commitCount: 1,
          lastCommitDaysAgo: 0,
          hasPairedTest: false,
          testFileCount: 0,
          testLinkage: 'none',
          imports: [],
          capabilityIds: ['core'],
          mappingSource: 'header-citation',
          crateOrGroup: 'a',
        },
      ],
      secretExclusions: { sealedZoneCount: 0, minimumAggregationThreshold: 3, suppressedBelowThreshold: false, excludedPathDigests: [] },
    };
    const proj = projectCity(snap, { viewId: 'home-capability', includeDocs: true, includeVaults: true, includeTests: false });

    // 3. O(N) OTLP cycle detection on a 4,000-span deep chain (`agy R5-H1`, `Codex R5 F12`, `Claude R5 #4`)
    const deepSpans = Array.from({ length: 4000 }, (_, i) => ({
      traceId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      spanId: (i + 1).toString(16).padStart(16, '0'),
      ...(i > 0 ? { parentSpanId: i.toString(16).padStart(16, '0') } : {}),
      name: `span-${i}`,
      startTimeUnixNano: String(1_700_000_000_000_000_000n + BigInt(i) * 1000n),
      endTimeUnixNano: String(1_700_000_000_000_000_000n + BigInt(i + 1) * 1000n),
    }));
    const t0 = performance.now();
    const deepCompiled = compileOtlpTrace(snap, proj, {
      resourceSpans: [{ resource: { attributes: [{ key: 'service.name', value: { stringValue: 'deep-svc' } }] }, scopeSpans: [{ spans: deepSpans }] }],
    });
    const deepMs = performance.now() - t0;
    expect(deepCompiled.spans).toHaveLength(4000);
    expect(deepCompiled.spans[3999]?.depth).toBe(3999);
    expect(deepMs).toBeLessThan(2000);

    // 4. Exact OTLP explicit-ID resends NEVER flip automatic trace selection (`Codex R5 F6`)
    const spanB = {
      traceId: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      spanId: '00000000000000b1',
      name: 'b-op',
      startTimeUnixNano: '1700000000000000000',
      endTimeUnixNano: '1700000000001000000',
    };
    const retryTraceCompiled = compileOtlpTrace(snap, proj, {
      resourceSpans: [
        {
          resource: { attributes: [{ key: 'service.name', value: { stringValue: 'svc' } }] },
          scopeSpans: [
            {
              spans: [
                {
                  traceId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
                  spanId: '00000000000000a1',
                  name: 'a1',
                  startTimeUnixNano: '1700000000000000000',
                  endTimeUnixNano: '1700000000002000000',
                },
                {
                  traceId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
                  spanId: '00000000000000a2',
                  parentSpanId: '00000000000000a1',
                  name: 'a2',
                  startTimeUnixNano: '1700000000000500000',
                  endTimeUnixNano: '1700000000001500000',
                },
                spanB,
                { ...spanB },
                { ...spanB },
              ],
            },
          ],
        },
      ],
    });
    expect(retryTraceCompiled.traceId).toBe('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    expect(retryTraceCompiled.spans).toHaveLength(2);

    // 5. True parentless root beats earlier orphan span for trace name & primaryService (`Claude R5 Low`) + order-independent withheld spanIds
    const orphanFirst = compileOtlpTrace(snap, proj, {
      resourceSpans: [
        {
          resource: { attributes: [{ key: 'service.name', value: { stringValue: 'orphan-svc' } }] },
          scopeSpans: [
            {
              spans: [
                {
                  traceId: 'cccccccccccccccccccccccccccccccc',
                  spanId: 'ghp_aaaaaaaaaaaaaaaaaaaaaaaaaaaa',
                  parentSpanId: 'ffffffffffffffff',
                  name: 'early-orphan',
                  startTimeUnixNano: '1700000000000000000',
                  endTimeUnixNano: '1700000000001000000',
                },
              ],
            },
          ],
        },
        {
          resource: { attributes: [{ key: 'service.name', value: { stringValue: 'true-root-svc' } }] },
          scopeSpans: [
            {
              spans: [
                {
                  traceId: 'cccccccccccccccccccccccccccccccc',
                  spanId: 'ghp_bbbbbbbbbbbbbbbbbbbbbbbbbbbb',
                  name: 'real-root',
                  startTimeUnixNano: '1700000000002000000',
                  endTimeUnixNano: '1700000000003000000',
                },
              ],
            },
          ],
        },
      ],
    });
    expect(orphanFirst.serviceName).toBe('true-root-svc');
    expect(orphanFirst.title).toContain('real-root');
    const orphanReversed = compileOtlpTrace(snap, proj, {
      resourceSpans: [
        {
          resource: { attributes: [{ key: 'service.name', value: { stringValue: 'true-root-svc' } }] },
          scopeSpans: [
            {
              spans: [
                {
                  traceId: 'cccccccccccccccccccccccccccccccc',
                  spanId: 'ghp_bbbbbbbbbbbbbbbbbbbbbbbbbbbb',
                  name: 'real-root',
                  startTimeUnixNano: '1700000000002000000',
                  endTimeUnixNano: '1700000000003000000',
                },
              ],
            },
          ],
        },
        {
          resource: { attributes: [{ key: 'service.name', value: { stringValue: 'orphan-svc' } }] },
          scopeSpans: [
            {
              spans: [
                {
                  traceId: 'cccccccccccccccccccccccccccccccc',
                  spanId: 'ghp_aaaaaaaaaaaaaaaaaaaaaaaaaaaa',
                  parentSpanId: 'ffffffffffffffff',
                  name: 'early-orphan',
                  startTimeUnixNano: '1700000000000000000',
                  endTimeUnixNano: '1700000000001000000',
                },
              ],
            },
          ],
        },
      ],
    });
    expect(orphanFirst.spans.map((s) => s.spanId)).toEqual(orphanReversed.spans.map((s) => s.spanId));

    // 6. Contradictory suffix match fails closed as Unknown (`Claude R5 #1`)
    const suffixPr = compilePullRequestDiff(snap, proj, {
      metadata: { title: 'SuffixAmb', baseRef: 'main', headRef: 'feat/s', mergeBaseSha: snap.evaluation.snapshotFullSha },
      files: [{ path: 'src/x.rs', status: 'modified', additions: 1, deletions: 0, addedLines: [1] }],
      coverage: {
        format: 'json',
        files: {
          'build/src/x.rs': { coveredLines: [1], uncoveredLines: [1] },
          'out/src/x.rs': { coveredLines: [1], uncoveredLines: [] },
        },
      },
    });
    expect(suffixPr.byPath['src/x.rs']?.executedCoverage.status).toBe('unknown');
    expect(suffixPr.byPath['src/x.rs']?.executedCoverage.diffCoveragePct).toBeNull();

    // 7. LCOV `SF:` leading space & JSON literal backslash NEVER credit sibling paths (`agy R5-M1`, `Codex R5 F3`)
    const lcovSpacePr = compilePullRequestDiff(snap, proj, {
      metadata: { title: 'LcovSpace', baseRef: 'main', headRef: 'feat/ls', mergeBaseSha: snap.evaluation.snapshotFullSha },
      files: [
        { path: ' src/foo.ts', status: 'modified', additions: 1, deletions: 0, addedLines: [1] },
        { path: 'src/foo.ts', status: 'modified', additions: 1, deletions: 0, addedLines: [1] },
      ],
      coverage: {
        format: 'lcov',
        rawLcov: 'SF: src/foo.ts\nDA:1,1\nend_of_record\n',
      },
    });
    expect(lcovSpacePr.byPath[' src/foo.ts']?.executedCoverage.diffCoveragePct).toBe(100);
    expect(lcovSpacePr.byPath['src/foo.ts']?.executedCoverage.status).toBe('unknown');

    const bsPr = compilePullRequestDiff(snap, proj, {
      metadata: { title: 'Backslash', baseRef: 'main', headRef: 'feat/bs', mergeBaseSha: snap.evaluation.snapshotFullSha },
      files: [
        { path: 'a\\b.ts', status: 'modified', additions: 1, deletions: 0, addedLines: [1] },
        { path: 'a/b.ts', status: 'modified', additions: 1, deletions: 0, addedLines: [1] },
      ],
      coverage: {
        format: 'json',
        files: { 'a\\b.ts': { coveredLines: [1], uncoveredLines: [] } },
      },
    });
    expect(bsPr.byPath['a\\b.ts']?.executedCoverage.diffCoveragePct).toBe(100);
    expect(bsPr.byPath['a/b.ts']?.executedCoverage.status).toBe('unknown');

    // 8. Contradictory whole-new-file input (`status: 'added', lineCount: 2, additions: 1, addedLines: [1]`) stays Unknown (`Codex R5 F4`)
    const wholeAddedPr = compilePullRequestDiff(snap, proj, {
      metadata: { title: 'WholeAdded', baseRef: 'main', headRef: 'feat/wa', mergeBaseSha: snap.evaluation.snapshotFullSha },
      files: [{ path: 'src/new_added.ts', status: 'added', lineCount: 2, additions: 1, deletions: 0, addedLines: [1] }],
      coverage: { format: 'json', files: { 'src/new_added.ts': { coveredLines: [1], uncoveredLines: [2] } } },
    });
    expect(wholeAddedPr.byPath['src/new_added.ts']?.executedCoverage.status).toBe('unknown');

    // 9. Duplicate PR rows differing only in `imports` or `patchExcerpt` throw; identical retries count `parseFailureCount` once (`agy R5-M2`, `Codex R5 F2`)
    expect(() =>
      compilePullRequestDiff(snap, proj, {
        metadata: { title: 'DupImports', baseRef: 'main', headRef: 'feat/di' },
        files: [
          { path: 'tests/t.test.ts', status: 'modified', additions: 1, deletions: 0, imports: ['src/foo.ts'] },
          { path: 'tests/t.test.ts', status: 'modified', additions: 1, deletions: 0, imports: ['src/x.rs'] },
        ],
      }),
    ).toThrow(/Conflicting duplicate PR file entries/u);

    const identicalRetryInput: PullRequestInput = {
      metadata: { title: 'IdenticalRetry', baseRef: 'main', headRef: 'feat/ir', mergeBaseSha: snap.evaluation.snapshotFullSha },
      files: [
        { path: 'src/foo.ts', status: 'modified', additions: 1, deletions: 0, addedLines: [1], parseFailed: true },
        { path: 'src/foo.ts', status: 'modified', additions: 1, deletions: 0, addedLines: [1], parseFailed: true },
      ],
    };
    const retryCompiled = compilePullRequestDiff(snap, proj, identicalRetryInput);
    expect(retryCompiled.files).toHaveLength(1);
    expect(retryCompiled.summary.parseFailureCount).toBe(1);
    const retrySanitized = sanitizePullRequestInput(identicalRetryInput, retryCompiled, snap);
    expect(retrySanitized.files).toHaveLength(1);
  });
});
