import { describe, expect, it } from 'vitest';
import { PWB_SECRET_POLICY } from '@syzygy/three-surface-poc-core';
import {
  compileOtlpTrace,
  compilePullRequestDiff,
  extractTsImportSpecifiers,
  findRustInlineTestLine,
  findRustInlineTestRanges,
  hasRustInlineTests,
  hasSecretContent,
  parseUnifiedDiffAddedLines,
  projectCity,
  RESOURCE_KINDS,
  revisionsMatchStrict,
  sanitizeOtlpPayloadAtIngest,
  sanitizePullRequestInput,
  screenTextFailClosed,
  SEC5_WITHHELD_PLACEHOLDER,
  type OrrerySnapshot,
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
    expect(compAws.spans[1]?.spanId).toBe('1122334455667788');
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
    expect(findRustInlineTestLine(testBeforeProd)).toBe(1);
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
});
