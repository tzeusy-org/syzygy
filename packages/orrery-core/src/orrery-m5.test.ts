/**
 * M5 Unit Tests — Per-codebase generated live-service helpers, deterministic classifier
 * bootstrap, timelapse milestone chapters, and Strict Data-Backed Delight living-city cues.
 *
 * Traces:
 *   REQ-orrery-map-surface-016
 *   REQ-orrery-map-surface-017
 *   REQ-orrery-map-surface-018
 */
import { describe, expect, it } from 'vitest';
import {
  bootstrapDeterministicClassifier,
  buildClassifierRefinementPrompt,
  buildInstanceMcpConfig,
  buildK3sEnvoyAuthentikManifest,
  buildObserverImportIndex,
  buildSampleOntologicalOtlpTrace,
  classifyObservedFileRole,
  compileOtlpTrace,
  computeLivingCityCues,
  computeTimelapseMilestones,
  deriveInstanceSlug,
  detectUnclassifiableContent,
  extractGoImportPaths,
  extractPythonImportSpecs,
  extractRustImportSpecs,
  extractTsImportSpecifiers,
  hasRustInlineTests,
  hasSecretContent,
  isTailnetHostname,
  isTestLinkageObservedLanguage,
  parseGoModModulePath,
  parsePackageJsonDecl,
  parseTsConfigAliases,
  projectCity,
  reconstructTimelapseFrameSnapshot,
  requireRegisteredChannel,
  resolveDefaultOrreryHome,
  resolveGoImports,
  resolveManagedInstanceLocation,
  resolvePythonImports,
  resolveRustImports,
  resolveTsImports,
  SEC5_WITHHELD_PLACEHOLDER,
  SECRET_CONTENT_PATTERNS,
  sha256Hex,
  sha256HexPureJs,
  validateTempoBaseUrl,
  vaultGroupForObservedPath,
  type OrrerySnapshot,
} from './index.js';

function makeFixtureSnapshot(): OrrerySnapshot {
  return {
    schemaVersion: 'map-snapshot/1.0',
    surfaceName: 'map',
    projectId: 'ontological',
    projectName: 'Ontological',
    selfObservation: false,
    evaluation: {
      snapshotRevision: 'abc12345',
      capturedAt: '2026-12-16T06:00:00Z',
      asOfInstant: '2026-12-16T06:00:00Z',
      sourceLabel: 'git-test-fixture',
      freshness: 'fresh',
    },
    capabilities: [
      {
        id: 'cap-engine',
        name: 'Graph Commit',
        declaredBy: 'specs/graph-commit.md',
        adoptionState: 'adopted',
      },
    ],
    files: [
      {
        id: 'f-commit',
        path: 'core/engine/src/commit.rs',
        language: 'rust',
        resourceKind: 'code',
        crateOrGroup: 'core/engine',
        capabilityIds: ['cap-engine'],
        specCitations: [],
        lineCount: 420,
        sizeBytes: 14000,
        commitCount: 18,
        lastCommitDaysAgo: 3,
        hasPairedTest: true,
        testFileCount: 1,
        testLinkage: 'stem-paired',
        imports: ['core/engine/src/journal.rs'],
        workState: {
          workId: 'work-engine-1',
          normalizedWorkState: 'in-progress',
          reconciliationChainState: 'reconciliation-pending',
        },
      },
      {
        id: 'f-journal',
        path: 'core/engine/src/journal.rs',
        language: 'rust',
        resourceKind: 'code',
        crateOrGroup: 'core/engine',
        capabilityIds: ['cap-engine'],
        specCitations: [],
        lineCount: 310,
        sizeBytes: 10200,
        commitCount: 22,
        lastCommitDaysAgo: 45,
        hasPairedTest: true,
        testFileCount: 1,
        testLinkage: 'stem-paired',
        imports: [],
      },
      {
        id: 'f-doc',
        path: 'docs/architecture.md',
        language: 'markdown',
        resourceKind: 'doc',
        crateOrGroup: 'docs',
        capabilityIds: ['cap-engine'],
        specCitations: [],
        lineCount: 150,
        sizeBytes: 5000,
        commitCount: 5,
        lastCommitDaysAgo: 20,
        hasPairedTest: null,
        testFileCount: null,
        testLinkage: 'unknown',
        imports: [],
      },
      {
        id: 'f-unmapped',
        path: 'tools/helper.rs',
        language: 'rust',
        resourceKind: 'code',
        crateOrGroup: 'tools',
        capabilityIds: [],
        specCitations: [],
        lineCount: 95,
        sizeBytes: 3000,
        commitCount: 2,
        lastCommitDaysAgo: 1,
        hasPairedTest: false,
        testFileCount: 0,
        testLinkage: 'none',
        imports: [],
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

describe('REQ-orrery-map-surface-016: Per-codebase instance generation & classifier bootstrap', () => {
  it('derives deterministic DNS-safe instance slugs (orrery-<slug>)', () => {
    expect(deriveInstanceSlug('/home/orca/orca/projects/ontological/ontological')).toEqual({
      projectSlug: 'ontological',
      instanceName: 'orrery-ontological',
    });
    expect(deriveInstanceSlug('Tze_HUD.git')).toEqual({
      projectSlug: 'tze-hud',
      instanceName: 'orrery-tze-hud',
    });
    expect(deriveInstanceSlug('orrery-demo')).toEqual({
      projectSlug: 'orrery-demo',
      instanceName: 'orrery-demo',
    });
  });

  it('auto-bootstraps an explicitly unadopted deterministic classifier scaffold and SEC-5-screens refinement prompts', () => {
    const snap = makeFixtureSnapshot();
    const res = bootstrapDeterministicClassifier(snap, { projectSlug: 'ontological', minBar: 0.9 });
    expect(res.classifierSpec.adoptionStatus).toBe('unadopted-scaffold');
    expect(res.classifierSpec.kind).toBe('deterministic-rules');
    expect(res.classifierSpec.rules.length).toBe(1);
    expect(res.coverage.meetsBar).toBe(true);
    expect(res.coverage.coverageRatio).toBe(1);
    expect(res.refinementPrompt).toBeNull();

    // Verify SEC-5 screening on refinement prompts when below bar
    const prompt = buildClassifierRefinementPrompt(
      'demo',
      {
        totalCodeFiles: 10,
        classifiedCodeFiles: 5,
        unclassifiedCodeFiles: 5,
        coverageRatio: 0.5,
        minBar: 0.9,
        meetsBar: false,
        unclassifiedByGroup: [
          {
            group: 'secrets',
            count: 2,
            samplePaths: ['.env.production', 'src/normal.ts'],
          },
        ],
        classifierId: 'demo-bootstrap',
        classifierKind: 'deterministic-rules',
        classifierDigest: 'abc',
      },
      'classifier.json',
    );
    expect(prompt).not.toContain('.env.production');
    expect(prompt).toContain('[SEC-5 withheld]');
    expect(prompt).toContain('src/normal.ts');
  });

  it('generates credential-free .mcp.json and non-deployed D19 k3s Envoy+Authentik manifest', () => {
    const mcp = buildInstanceMcpConfig({
      instanceName: 'orrery-ontological',
      baseUrl: 'http://127.0.0.1:4173',
      mcpServerEntrypoint: '/opt/orrery/mcp-server.mjs',
      credentialPathHint: '/var/lib/orrery/machine.token',
    });
    const text = JSON.stringify(mcp);
    expect(text).toContain('orrery-ontological');
    expect(text).toContain('${ORRERY_AUTH_TOKEN}');
    expect(text).not.toMatch(/[a-f0-9]{32,}/u);

    const k3s = buildK3sEnvoyAuthentikManifest({
      instanceName: 'orrery-ontological',
      projectSlug: 'ontological',
      hostname: 'orrery-ontological.tailnet.internal',
      port: 4173,
    });
    expect(k3s).toContain('ORRERY_BIND_HOST');
    expect(k3s).toContain('127.0.0.1');
    expect(k3s).toContain('envoy-authentik');
    expect(k3s).toContain('does NOT deploy');
  });

  it('resolves XDG default Orrery home and deterministically disambiguates colliding repo basenames', () => {
    expect(resolveDefaultOrreryHome({ ORRERY_HOME: '/srv/orrery/' }, '/home/dev')).toBe('/srv/orrery');
    expect(resolveDefaultOrreryHome({ XDG_DATA_HOME: '/home/dev/.data/' }, '/home/dev')).toBe('/home/dev/.data/orrery');
    expect(resolveDefaultOrreryHome({}, '/home/dev')).toBe('/home/dev/.local/share/orrery');

    const registry = new Map<string, string>();
    const reader = (dir: string) => registry.get(dir) ?? null;

    const first = resolveManagedInstanceLocation({
      orreryHome: '/home/dev/.local/share/orrery',
      realToplevel: '/work/team-a/api',
      readTargetRepoPathAt: reader,
    });
    expect(first).toEqual({
      projectSlug: 'api',
      instanceName: 'orrery-api',
      instanceDir: '/home/dev/.local/share/orrery/orrery-api',
      alreadyInitialized: false,
      collisionDisambiguated: false,
    });
    registry.set(first.instanceDir, '/work/team-a/api');

    // Re-running on same repo reuses primary instance cleanly
    const repeat = resolveManagedInstanceLocation({
      orreryHome: '/home/dev/.local/share/orrery',
      realToplevel: '/work/team-a/api',
      readTargetRepoPathAt: reader,
    });
    expect(repeat.alreadyInitialized).toBe(true);
    expect(repeat.collisionDisambiguated).toBe(false);
    expect(repeat.instanceDir).toBe(first.instanceDir);

    // Distinct repo sharing basename disambiguates with deterministic 8-hex hash
    const second = resolveManagedInstanceLocation({
      orreryHome: '/home/dev/.local/share/orrery',
      realToplevel: '/work/team-b/api',
      readTargetRepoPathAt: reader,
    });
    expect(second.alreadyInitialized).toBe(false);
    expect(second.collisionDisambiguated).toBe(true);
    expect(second.instanceDir).toMatch(/^\/home\/dev\/\.local\/share\/orrery\/orrery-api-[0-9a-f]{8}$/u);
    expect(second.instanceDir).not.toBe(first.instanceDir);
  });

  it('resolves multi-language static imports (Rust, TS workspace/tsconfig, Python, Go), VIS-2 observed test languages, and generic vaults', () => {
    const repoPaths = [
      'core/engine/src/lib.rs',
      'core/engine/src/commit.rs',
      'packages/shared/src/index.ts',
      'packages/shared/src/math.ts',
      'frontend/src/App.tsx',
      'frontend/src/components/Button.tsx',
      'src/app/__init__.py',
      'src/app/service.py',
      'src/app/models.py',
      'src/app/utils/format.py',
      'bridge/main.go',
      'bridge/internal/store/store.go',
    ];
    const pkgDecl = parsePackageJsonDecl('packages/shared/package.json', JSON.stringify({ name: '@acme/shared', main: './dist/index.js' }));
    const tsAliases = parseTsConfigAliases(
      'frontend/tsconfig.json',
      `{ /* jsonc comment */ "compilerOptions": { "baseUrl": ".", "paths": { "@/*": ["src/*"], "exact-btn": ["src/components/Button"], }, } }`,
    );
    const goModPath = parseGoModModulePath('module github.com/acme/bridge\n\ngo 1.22\n');
    expect(goModPath).toBe('github.com/acme/bridge');

    const index = buildObserverImportIndex(repoPaths, {
      rustCrates: new Map([['engine', 'core/engine/src']]),
      workspacePackages: pkgDecl ? [pkgDecl] : [],
      tsPathAliases: tsAliases,
      goModules: goModPath ? [{ modulePath: goModPath, rootDir: 'bridge' }] : [],
    });

    const rustSpecs = extractRustImportSpecs('mod commit;\nuse crate::commit::run;\n');
    expect(resolveRustImports('core/engine/src/lib.rs', rustSpecs, index)).toEqual(['core/engine/src/commit.rs']);

    // Multi-line TS imports + glob/URL string literals must never be eaten by comment stripping (F-3),
    // and exact non-wildcard tsconfig aliases must not match longer prefixes (F-9).
    const tsSpecs = extractTsImportSpecifiers(
      [
        `const globA = "src/*";`,
        `const url = "https://example.com/a/*b*/c";`,
        `import {`,
        `  x,`,
        `  type Foo,`,
        `} from '@acme/shared';`,
        `const globB = "*/end";`,
        `import { add } from '@acme/shared/math';`,
        `import { Button } from '@/components/Button';`,
        `import { Ignored } from 'exact-btn-extra';`,
      ].join('\n'),
    );
    expect(resolveTsImports('frontend/src/App.tsx', tsSpecs, index)).toEqual([
      'frontend/src/components/Button.tsx',
      'packages/shared/src/index.ts',
      'packages/shared/src/math.ts',
    ]);
    expect(resolveTsImports('frontend/src/App.tsx', ['exact-btn'], index)).toEqual(['frontend/src/components/Button.tsx']);

    // Backslash-continued Python imports + triple-quoted docstring skip (F-9).
    const pySpecs = extractPythonImportSpecs(
      [
        '"""',
        'from app.ignored import fake',
        '"""',
        'from app import \\',
        '    models',
        'from .utils import (',
        '    format as fmt,',
        ')',
      ].join('\n'),
    );
    expect(resolvePythonImports('src/app/service.py', pySpecs, index)).toEqual([
      'src/app/models.py',
      'src/app/utils/format.py',
    ]);

    const goImps = extractGoImportPaths('package main\nimport (\n  "fmt"\n  "github.com/acme/bridge/internal/store"\n)\n');
    expect(resolveGoImports('bridge/main.go', goImps, index)).toEqual(['bridge/internal/store/store.go']);

    expect(isTestLinkageObservedLanguage('python')).toBe(true);
    expect(isTestLinkageObservedLanguage('go')).toBe(true);
    expect(isTestLinkageObservedLanguage('java')).toBe(false);
    expect(isTestLinkageObservedLanguage('cpp')).toBe(false);

    // Generic vault collapse rules (non-greedy outermost vendor & constant language='text', F-10) vs real code under fixtures/
    expect(vaultGroupForObservedPath('vendor/github.com/pkg/errors/errors.go')?.id).toBe('vault:vendored:vendor');
    const nestedVendor = vaultGroupForObservedPath('a/vendor/b/vendor/c.go');
    expect(nestedVendor?.id).toBe('vault:vendored:a/vendor');
    expect(nestedVendor?.language).toBe('text');
    expect(vaultGroupForObservedPath('third_party/zlib/deflate.c')?.id).toBe('vault:vendored:third_party');
    expect(vaultGroupForObservedPath('pkg/parser/testdata/corpus.txt')?.id).toBe('vault:fixtures:pkg/parser/testdata');
    expect(vaultGroupForObservedPath('frontend/src/__snapshots__/app.snap')?.id).toBe('vault:fixtures:frontend/src/__snapshots__');
    expect(vaultGroupForObservedPath('tests/fixtures/sample.json')?.id).toBe('vault:fixtures:tests/fixtures');
    expect(vaultGroupForObservedPath('tests/fixtures/helpers.py')).toBeNull();
    expect(classifyObservedFileRole('tests/fixtures/helpers.py')).toBe('test');

    // Verify native Node SHA-256 and pure JS browser SHA-256 produce bit-identical digests across ASCII + multi-byte UTF-8
    for (const sample of ['', 'orrery-grid-v2', 'héllo 🌍 ' + 'x'.repeat(250)]) {
      expect(sha256Hex(sample)).toBe(sha256HexPureJs(sample));
    }

    // Verify optimized SEC-5 fast-paths match exact reference predicates without any weakening (VIS-4 Owner-Class 2)
    const secSamples = [
      'normal TypeScript source\t\r\nexport const x = 1;',
      'valid emoji surrogate pair 🚀 and unicode café',
      '-----BEGIN OPENSSH PRIVATE KEY-----',
      'token ghp_1234567890abcdefghijklmnop',
      'github_pat_1234567890abcdefghijkl',
      'AKIAIOSFODNN7EXAMPLE',
      'ASIAIOSFODNN7EXAMPLE',
      'sk-ant-api03-1234567890abcdef1234',
      'xoxb-123456789012345678',
      'Bearer abcdefghijklmnopqrstuvwxyz1234',
      'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTYifQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c',
      'POSTGRES://admin:hunter2@db.local:5432/app',
      'ghp_short',
    ];
    for (const s of secSamples) {
      expect(hasSecretContent(s), s).toBe(SECRET_CONTENT_PATTERNS.some((re) => re.test(s)));
    }
    expect(detectUnclassifiableContent('clean text 🚀\t\n\r').unclassifiable).toBe(false);
    expect(detectUnclassifiableContent('nul\u0000byte').reason).toBe('nul-character');
    expect(detectUnclassifiableContent('bad\ufffdchar').reason).toBe('utf8-replacement-char');
    expect(detectUnclassifiableContent('ctrl\u0007bell').reason).toBe('binary-control-char');
    expect(detectUnclassifiableContent('lone\ud800high').reason).toBe('lone-high-surrogate');
    expect(detectUnclassifiableContent('lone\udc00low').reason).toBe('lone-low-surrogate');
  });
});

describe('REQ-orrery-map-surface-017: Deterministic timelapse milestones and Strict Data-Backed Delight cues', () => {
  it('computes reproducible milestone chapters with deterministic tie-breaks and SEC-5 screening', () => {
    const commits = [
      { index: 0, sha: 'aaaa001', date: '2026-01-01', subject: 'init repo', addedLoc: 100, removedLoc: 0 },
      { index: 1, sha: 'bbbb002', date: '2026-01-05', subject: 'add journal', addedLoc: 500, removedLoc: 10, newDistrictIds: ['d-journal'], newDistrictLabels: ['Journal'] },
      { index: 2, sha: 'cccc003', date: '2026-01-10', subject: 'release v0.1', addedLoc: 20, removedLoc: 0, tags: ['v0.1.0'] },
      { index: 3, sha: 'dddd004', date: '2026-01-12', subject: 'large refactor', addedLoc: 1200, removedLoc: 400 },
      { index: 4, sha: 'eeee005', date: '2026-01-15', subject: 'sk-ant-api03-secretvalue123456789012345678901234567890', addedLoc: 10, removedLoc: 0 },
    ];
    const m1 = computeTimelapseMilestones(commits, { maxPeakCommits: 2 });
    const m2 = computeTimelapseMilestones(commits, { maxPeakCommits: 2 });
    expect(m1).toEqual(m2);
    expect(m1.map((m) => m.kind)).toEqual(['first-commit', 'new-district', 'git-tag', 'peak-growth', 'head']);
    expect(m1[2]?.label).toBe('Tag v0.1.0');
    expect(m1[4]?.detail).not.toContain('sk-ant-api03');
  });

  it('enforces Strict Data-Backed Delight: zero greenery, zero cranes, and zero traffic on Unknown/unmapped districts', () => {
    const snap = makeFixtureSnapshot();
    const proj = projectCity(snap, { viewId: 'home-capability', includeDocs: true, includeVaults: false, includeTests: false });
    const cues = computeLivingCityCues(proj, { churnWindowDays: 14 });

    // D-4: workState propagates onto CityBuilding & CityTableRow identically (RFC9-32 / RFC9-46)
    const commitBldg = proj.buildings.find((b) => b.fileId === 'f-commit');
    expect(commitBldg?.workState?.normalizedWorkState).toBe('in-progress');
    const commitRow = proj.tableRows.find((r) => r.buildingId === commitBldg?.id);
    expect(commitRow?.workState?.normalizedWorkState).toBe('in-progress');

    // D-5: all three diorama living-city channels are registered in fail-closed CHANNEL_REGISTRY (RFC9-26)
    expect(requireRegisteredChannel('diorama-recent-churn-crane').adoptionRef).toBe('RFC-0009/A-547');
    expect(requireRegisteredChannel('diorama-static-road-traffic').adoptionRef).toBe('RFC-0009/A-547');
    expect(requireRegisteredChannel('diorama-plaza-maturity-greenery').adoptionRef).toBe('RFC-0009/A-547');

    // bldg:f-commit (3d ago, Observed in cap-engine) gets an activity crane; bldg:f-unmapped (1d ago, Unmapped/Unknown) MUST NOT!
    expect(cues.recentChurnBuildingIds).toContain('bldg:f-commit');
    expect(cues.recentChurnBuildingIds).not.toContain('bldg:f-journal');
    expect(cues.recentChurnBuildingIds).not.toContain('bldg:f-unmapped');

    // cap-engine has paired tests + doc + settled module -> greenery > 0
    const capDistrict = proj.districts.find((d) => d.capabilityId === 'cap-engine');
    expect(capDistrict).toBeDefined();
    expect(cues.districtGreenery[capDistrict!.id]?.greeneryTier).toBeGreaterThan(0);

    // Unmapped district MUST have strictly 0 greenery and 0 trees (VIS-2)
    const unmapped = proj.districts.find((d) => d.kind === 'unmapped');
    expect(unmapped).toBeDefined();
    expect(cues.districtGreenery[unmapped!.id]?.greeneryTier).toBe(0);
    expect(cues.districtGreenery[unmapped!.id]?.treeCount).toBe(0);

    // Static road traffic routes carry explicit non-runtime disclosure and exclude unmapped
    expect(cues.trafficRoutes.length).toBeGreaterThanOrEqual(1);
    for (const route of cues.trafficRoutes) {
      expect(route.channelDisclosure).toBe('static-observed-coupling-not-runtime-trace');
      expect(route.fromDistrictId).not.toBe(unmapped!.id);
      expect(route.toDistrictId).not.toBe(unmapped!.id);
    }
  });

  it('preserves exact building (x, z) coordinates across all 5 metric lenses (Arch, LOC, Maturity, Verify, Coupling) while varying height/color channels', () => {
    const snap = makeFixtureSnapshot();
    const lenses = ['architecture', 'loc', 'maturity', 'verification', 'coupling'] as const;
    const base = projectCity(snap, { viewId: 'home-capability', lensId: 'architecture' });
    const baseCoords = new Map(base.buildings.map((b) => [b.id, { x: b.x, z: b.z, districtId: b.districtId }]));

    expect(requireRegisteredChannel('color:churn-hotspot').adoptionRef).toBe('RFC-0009/A-547');
    expect(requireRegisteredChannel('color:coupling-direction').adoptionRef).toBe('RFC-0009/A-547');

    const distinctColorChannels = new Set<string>();
    for (const lens of lenses) {
      const p = projectCity(snap, { viewId: 'home-capability', lensId: lens });
      expect(p.isHomeGeography).toBe(true);
      expect(p.lensId).toBe(lens);
      expect(p.buildings.length).toBe(base.buildings.length);
      for (const b of p.buildings) {
        expect({ x: b.x, z: b.z, districtId: b.districtId }).toEqual(baseCoords.get(b.id));
      }
      const colorEntry = p.legend.entries.find((e) => e.channel === 'color');
      expect(colorEntry).toBeDefined();
      distinctColorChannels.add(colorEntry!.id);
    }
    expect(distinctColorChannels.size).toBe(5);

    // Explicit metric lenses also compose cleanly on alternate clustering topologies without changing coordinates
    const dirArch = projectCity(snap, { viewId: 'directory-anatomy', lensId: 'architecture' });
    const dirCoupling = projectCity(snap, { viewId: 'directory-anatomy', lensId: 'coupling' });
    expect(dirCoupling.isHomeGeography).toBe(false);
    expect(dirCoupling.lensId).toBe('coupling');
    expect(dirCoupling.buildings.map((b) => [b.id, b.x, b.z])).toEqual(
      dirArch.buildings.map((b) => [b.id, b.x, b.z]),
    );
  });

  it('REQ-orrery-map-surface-018: compiles OTLP JSON & Tempo batches with 3-tier honest span mapping, self-time, SEC-5 screening, and SEC-1 Tempo URL confinement', () => {
    const snap = makeFixtureSnapshot();
    const proj = projectCity(snap, { viewId: 'home-capability', lensId: 'architecture' });

    expect(requireRegisteredChannel('diorama-runtime-trace-courier').adoptionRef).toBe('RFC-0009/A-549');

    const baseNs = 1_766_000_000_000_000_000n;
    const ns = (ms: number) => (baseNs + BigInt(Math.round(ms * 1_000_000))).toString();

    const tempoTrace = {
      batches: [
        {
          resource: {
            attributes: [
              { key: 'service.name', value: { stringValue: 'ontological-api' } },
              { key: 'api_key', value: { stringValue: 'super-secret-value' } },
            ],
          },
          scopeSpans: [
            {
              scope: { name: 'core.engine' },
              spans: [
                {
                  traceId: 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
                  spanId: '1111111111111111',
                  name: 'commit_handler',
                  kind: 2,
                  startTimeUnixNano: ns(0),
                  endTimeUnixNano: ns(30),
                  status: { code: 1 },
                  attributes: [
                    { key: 'code.file.path', value: { stringValue: '/workspace/ontological/core/engine/src/commit.rs' } },
                    { key: 'code.line.number', value: { intValue: '120' } },
                    { key: 'http.request.header.authorization', value: { stringValue: 'Bearer eyJhbGciOiJIUzI1NiJ9.payloadpayload.signaturesig' } },
                    { key: 'custom.note', value: { stringValue: 'token ghp_1234567890abcdefghijklmnop leaked' } },
                  ],
                },
                {
                  traceId: 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
                  spanId: '2222222222222222',
                  parentSpanId: '1111111111111111',
                  name: 'journal::append_entry',
                  kind: 1,
                  startTimeUnixNano: ns(5),
                  endTimeUnixNano: ns(20),
                  status: { code: 2, message: 'fsync retry' },
                  attributes: [{ key: 'code.namespace', value: { stringValue: 'core::engine::journal' } }],
                  events: [{ name: 'exception', timeUnixNano: ns(12), attributes: [{ key: 'exception.message', value: { stringValue: 'retryable lock' } }] }],
                },
                {
                  traceId: 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
                  spanId: '3333333333333333',
                  parentSpanId: '2222222222222222',
                  name: 'sqlite.insert',
                  kind: 3,
                  startTimeUnixNano: ns(8),
                  endTimeUnixNano: ns(18),
                  status: { code: 1 },
                  attributes: [{ key: 'db.system', value: { stringValue: 'sqlite' } }],
                },
              ],
            },
          ],
        },
      ],
    };

    const compiled = compileOtlpTrace(snap, proj, tempoTrace, { sourceLabel: 'Tempo trace test' });
    expect(compiled.spanCount).toBe(3);
    expect(compiled.mappedObservedCount).toBe(1);
    expect(compiled.mappedInferredCount).toBe(1);
    expect(compiled.externalUnmappedCount).toBe(1);
    expect(compiled.errorSpanCount).toBe(1);
    expect(compiled.totalDurationMs).toBe(30);
    expect(compiled.syntheticSample).toBe(false);

    const s1 = compiled.spans[0]!;
    expect(s1.mappingTier).toBe('observed-code-location');
    expect(s1.epistemicLabel).toBe('observed');
    expect(s1.filePath).toBe('core/engine/src/commit.rs');
    expect(s1.line).toBe(120);
    expect(s1.buildingId).toBe('bldg:f-commit');
    expect(s1.selfTimeMs).toBe(15);

    expect(s1.attributes['http.request.header.authorization']).toBe(SEC5_WITHHELD_PLACEHOLDER);
    expect(s1.attributes['custom.note']).toBe(SEC5_WITHHELD_PLACEHOLDER);
    expect(compiled.resourceAttributes['api_key']).toBe(SEC5_WITHHELD_PLACEHOLDER);
    expect(JSON.stringify(compiled)).not.toContain('ghp_1234567890');
    expect(JSON.stringify(compiled)).not.toContain('super-secret-value');
    expect(compiled.sec5WithheldCount).toBeGreaterThanOrEqual(3);

    const s2 = compiled.spans[1]!;
    expect(s2.mappingTier).toBe('inferred-symbol-match');
    expect(s2.epistemicLabel).toBe('inferred');
    expect(s2.buildingId).toBe('bldg:f-journal');
    expect(s2.depth).toBe(1);
    expect(s2.selfTimeMs).toBe(5);
    expect(s2.statusCode).toBe('ERROR');
    expect(s2.events.length).toBe(1);

    const s3 = compiled.spans[2]!;
    expect(s3.mappingTier).toBe('external-unmapped');
    expect(s3.epistemicLabel).toBe('unknown');
    expect(s3.buildingId).toBeNull();
    expect(s3.externalCategory).toBe('db:sqlite');
    expect(s3.depth).toBe(2);

    expect(compiled.edges.length).toBe(1);
    expect(compiled.edges[0]?.fromBuildingId).toBe('bldg:f-commit');
    expect(compiled.edges[0]?.toBuildingId).toBe('bldg:f-journal');
    expect(compiled.edges[0]?.epistemicLabel).toBe('inferred');

    const sample = compileOtlpTrace(snap, proj, buildSampleOntologicalOtlpTrace(), { syntheticSample: true });
    expect(sample.syntheticSample).toBe(true);
    expect(sample.provenanceDisclosure).toContain('Synthetic OTLP demonstration trace');

    expect(validateTempoBaseUrl('http://127.0.0.1:3200').ok).toBe(true);
    expect(validateTempoBaseUrl('https://tempo.parrot-hen.ts.net').ok).toBe(true);
    expect(validateTempoBaseUrl('http://100.99.218.4:3200').ok).toBe(true);
    expect(validateTempoBaseUrl('https://tempo.example.com').ok).toBe(false);
    expect(validateTempoBaseUrl('http://192.168.1.50:3200').ok).toBe(false);
  });

  it('ASR Cycle 2 core regressions: canonical PWB secret-policy parity, strict tailnet DNS labels, nested package exports, string/comment-safe TS/Rust parsers, OTLP closed kind, and shallow timelapse reconstruction', () => {
    // 1. Canonical PWB_SECRET_POLICY parity (Claude Blocker 3)
    expect(hasSecretContent('password = "P@ss!w0rd#99"')).toBe(true);
    expect(hasSecretContent('token = superSecretValue123')).toBe(true);
    expect(hasSecretContent('api-key: liveKey99887766')).toBe(true);
    expect(hasSecretContent('DB_PASSWORD=mySecretDbPass1')).toBe(true);
    expect(hasSecretContent('xoxb-1234567890')).toBe(true);
    expect(hasSecretContent('ghp_abc_12345678901234567890')).toBe(true);

    // 2. Strict tailnet DNS label validation (agy E-4)
    expect(isTailnetHostname('node-1.tail1234.ts.net')).toBe(true);
    expect(isTailnetHostname('.ts.net')).toBe(false);
    expect(isTailnetHostname('..ts.net')).toBe(false);
    expect(isTailnetHostname('-.ts.net')).toBe(false);
    expect(isTailnetHostname('a..ts.net')).toBe(false);

    // 3. Nested conditional package.json exports prioritizing "source" (agy E-6)
    const declSource = parsePackageJsonDecl(
      'packages/example/package.json',
      JSON.stringify({
        name: '@syzygy/example',
        exports: { '.': { source: './src/index.ts', import: { types: './dist/index.d.ts', default: './dist/index.js' } } },
      }),
    );
    expect(declSource?.mainRel).toBe('./src/index.ts');
    const declNested = parsePackageJsonDecl(
      'packages/nested/package.json',
      JSON.stringify({
        name: '@syzygy/nested',
        exports: { '.': { import: { default: './dist/main.js' } } },
      }),
    );
    expect(declNested?.mainRel).toBe('./dist/main.js');

    // 4. TS/JS string/template literals and Rust comments/raw-strings NEVER produce false-positive imports or inline tests (Codex E10)
    const tsWithFakeStrings = [
      'import { real } from "./real.js";',
      'const doc = "import { fake1 } from \'./fake1.js\';";',
      'const tmpl = `import { fake2 } from "./fake2.js"; require("./fake3.js")`;',
      '// import { fake4 } from "./fake4.js";',
      '/* export * from "./fake5.js"; */',
      'obj.require("./not-a-require.js");',
    ].join('\n');
    expect(extractTsImportSpecifiers(tsWithFakeStrings)).toEqual(['./real.js']);

    const rustDocOnly = [
      '// #[cfg(test)]',
      'const DOC: &str = "#[cfg(test)] use fake_crate::bad;";',
      'const RAW: &str = r#"#[cfg(test)] mod fake_mod;"#;',
      'pub fn real() {}',
    ].join('\n');
    expect(hasRustInlineTests(rustDocOnly)).toBe(false);
    expect(extractRustImportSpecs(rustDocOnly).uses).toEqual([]);
    expect(extractRustImportSpecs(rustDocOnly).mods).toEqual([]);
    expect(hasRustInlineTests('pub fn ok() {}\n#[cfg(test)]\nmod tests {}')).toBe(false);
    expect(hasRustInlineTests('pub fn ok() {}\n#[cfg(test)]\nmod tests { #[test] fn works() {} }')).toBe(true);

    // 5. OTLP span.kind closed enum prevents SEC-5 bypass through externalCategory/mappingBasis (Codex M1)
    const snap = makeFixtureSnapshot();
    const proj = projectCity(snap, { viewId: 'home-capability', lensId: 'architecture' });
    const badKindTrace = compileOtlpTrace(snap, proj, {
      resourceSpans: [
        {
          resource: { attributes: [{ key: 'service.name', value: { stringValue: 'api' } }] },
          scopeSpans: [
            {
              spans: [
                {
                  traceId: '11112222333344445555666677778888',
                  spanId: 'aaaa1111bbbb2222',
                  name: 'http.get',
                  kind: '.env.production',
                  startTimeUnixNano: '1700000000000000000',
                  endTimeUnixNano: '1700000000010000000',
                  attributes: [{ key: 'http.request.method', value: { stringValue: 'GET' } }],
                },
              ],
            },
          ],
        },
      ],
    });
    expect(badKindTrace.spans[0]?.kind).toBe('UNSPECIFIED');
    expect(badKindTrace.spans[0]?.externalCategory).toBe('http:unspecified');
    expect(JSON.stringify(badKindTrace)).not.toContain('.env.production');

    // 6. Shared timelapse frame reconstruction preserves shallow fidelity and sealedSecretSuppressed (Codex D2)
    const recon = reconstructTimelapseFrameSnapshot(
      {
        schemaVersion: 'map-timelapse/2.0',
        projectId: 'shallow-repo',
        projectName: 'Shallow Repo',
        gitHistoryFidelity: 'shallow',
        frames: [
          {
            frameIndex: 0,
            sha: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
            shortSha: 'aaaaaaaaaaaa',
            iso: '2026-12-26T00:00:00Z',
            sealedSecretSuppressed: true,
            upserts: [],
          },
        ],
      },
      0,
    );
    expect(recon?.evaluation.gitHistoryFidelity).toBe('shallow');
    expect(recon?.secretExclusions.suppressedBelowThreshold).toBe(true);
    expect(recon?.secretExclusions.sealedZoneCount).toBe(0);
  });
});
