// Hermetic unit tests for Orrery extractor (`map-snapshot/1.0` + plain-folder fallback),
// cross-surface linker, deterministic spatial-map page renderer, `diffSites`, and `runSite`.
// Starts no child process and opens no socket; cleans every temp directory on exit.
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkSite } from './check.js';
import {
  SITE_CONTRACT_VERSION,
  unwrapFact,
  writeFileAtomic,
  writeJsonAtomic,
  type CaptureRecord,
  type SurfaceRecord,
} from './contract.js';
import { diffSites } from './diff.js';
import { joinSite } from './join.js';
import { linkOrrery, recordOrrery } from './orrery.js';
import { renderOrreryPage } from './orrery-page.js';
import { renderPolarisPage } from './polaris-page.js';
import { runSite } from './run.js';
import { SITE_STYLE_CSS, renderShellTemplate } from './shell.js';
import { renderTrajectoryPage } from './trajectory-page.js';

const REV_A = 'a'.repeat(40);
const REV_B = 'b'.repeat(40);
const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function initCapture(params: {
  readonly projectDir: string;
  readonly outDir: string;
  readonly kind: 'git' | 'folder';
  readonly revision: string | null;
  readonly projectName?: string;
  readonly capturedAt?: string;
  readonly uncommitted?: number | null;
  readonly behindRemote?: number | 'unknown' | null;
}): CaptureRecord {
  fs.mkdirSync(params.projectDir, { recursive: true });
  const realProject = fs.realpathSync(params.projectDir);
  const capture: CaptureRecord = {
    contract: SITE_CONTRACT_VERSION,
    project: {
      name: params.projectName ?? 'relay-demo',
      path: realProject,
      kind: params.kind,
    },
    revision: params.revision,
    uncommitted: params.kind === 'git' ? (params.uncommitted ?? 0) : null,
    behindRemote: params.kind === 'git' ? (params.behindRemote ?? 0) : null,
    capturedAt: params.capturedAt ?? '2026-12-26T12:00:00Z',
    madeBy: { tool: 'syzygy-test', provider: 'none' },
  };
  writeJsonAtomic(path.join(params.outDir, 'data', 'capture.json'), capture);
  writeFileAtomic(path.join(params.outDir, 'assets', 'style.css'), SITE_STYLE_CSS);
  writeFileAtomic(path.join(params.outDir, 'assets', 'shell.html'), renderShellTemplate(capture));
  return capture;
}

function makeSamplePolaris(revision: string | null, readSources = true): SurfaceRecord {
  return {
    contract: SITE_CONTRACT_VERSION,
    surface: 'polaris',
    revision,
    headline: readSources
      ? { text: 'Deliver operational messages reliably across restarts.', label: 'observed', sources: ['vision#L1'] }
      : { text: 'No intent sources were read.', label: 'unknown', reason: 'All intent sources were absent.' },
    sources: readSources
      ? [
          { id: 'vision', locator: 'VISION.md', status: 'read' },
          { id: 'spec-retry', locator: 'openspec/specs/retry-queue/spec.md', status: 'read' },
          { id: 'spec-audit', locator: 'openspec/specs/audit-log/spec.md', status: 'read' },
        ]
      : [{ id: 'vision', locator: 'VISION.md', status: 'absent', reason: 'Missing file.' }],
    coverage: { shown: readSources ? 6 : 0, total: readSources ? 6 : 0, rule: 'all declared goals' },
    entities: readSources
      ? [
          {
            id: 'goal:purpose',
            title: 'Local operational relay',
            label: 'observed',
            sources: ['vision#L1'],
            facts: { kind: 'purpose', standing: 'adopted', statement: 'Deliver operational messages locally.', problem: 'Dropped queue items.' },
          },
          {
            id: 'goal:no-cloud',
            title: 'No external cloud relay',
            label: 'observed',
            sources: ['vision#L5'],
            facts: { kind: 'limit', standing: 'adopted', statement: 'Never transmit payloads to cloud relays.' },
          },
          {
            id: 'goal:retry-queue',
            title: 'Retry Queue',
            label: 'observed',
            sources: ['spec-retry#L1'],
            facts: { kind: 'capability', standing: 'adopted', statement: 'Persist failed deliveries with backoff.' },
          },
          {
            id: 'goal:audit-log',
            title: 'Audit Log',
            label: 'observed',
            sources: ['spec-audit#L1'],
            facts: { kind: 'capability', standing: 'adopted', statement: 'Record immutable delivery receipts and audit ledger entries.' },
          },
          {
            id: 'goal:telemetry-export',
            title: 'Telemetry Export',
            label: 'observed',
            sources: ['vision#L12'],
            facts: { kind: 'outcome', standing: 'adopted', statement: 'Export local delivery latency metrics.' },
          },
          {
            id: 'goal:legacy-fax',
            title: 'Legacy Fax Bridge',
            label: 'observed',
            sources: ['vision#L18'],
            facts: { kind: 'capability', standing: 'retired', statement: 'Removed legacy fax gateway.' },
          },
        ]
      : [],
    links: readSources
      ? [{ from: 'goal:retry-queue', relation: 'part-of', to: 'goal:purpose', label: 'observed', sources: ['spec-retry#L1'] }]
      : [],
    disagreements: [],
    unknowns: [
      { question: 'Which goals are met by current code?', reason: 'Requires Orrery and Trajectory evidence.' },
    ],
  };
}

function makeSampleTrajectory(revision: string | null, readSources = true, links: SurfaceRecord['links'] = []): SurfaceRecord {
  return {
    contract: SITE_CONTRACT_VERSION,
    surface: 'trajectory',
    revision,
    headline: readSources
      ? { text: '1 open work item.', label: 'observed', sources: ['beads'] }
      : { text: 'No tracker was read.', label: 'unknown', reason: 'Trackers absent.' },
    sources: readSources
      ? [{ id: 'beads', locator: 'beads.json', status: 'read', readAt: '2026-12-26T12:00:00Z' }]
      : [{ id: 'beads', locator: 'beads.json', status: 'absent', reason: 'Missing tracker.' }],
    coverage: { shown: readSources ? 1 : 0, total: readSources ? 1 : null, rule: 'all open work' },
    entities: readSources
      ? [
          {
            id: 'work:bd/demo-1',
            title: 'Harden retry queue persistence',
            label: 'observed',
            sources: ['beads#demo-1'],
            facts: {
              state: 'active',
              trackerState: 'in_progress',
              reason: 'Ensure retries survive process restart.',
              waitsOn: 'unknown',
              opened: '2026-12-20T10:00:00Z',
              changed: '2026-12-25T10:00:00Z',
              inRevision: 'none yet',
              cost: 'unknown',
              verified: 'unknown',
            },
          },
        ]
      : [],
    links,
    disagreements: [],
    unknowns: [{ question: 'What did this work cost?', reason: 'No cost logs read.' }],
  };
}

describe('recordOrrery & linkOrrery — map-snapshot/1.0 Mode A', () => {
  it('projects vault parcels, secretExclusions (count >= 3 and suppressedBelowThreshold), imports, and capabilities accurately', async () => {
    const scratch = makeTempDir('syzygy-orrery-snap-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initCapture({ projectDir, outDir, kind: 'git', revision: REV_A });
    writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), makeSamplePolaris(REV_A, true));

    const snapPath = path.join(scratch, 'snapshot.json');
    writeJsonAtomic(snapPath, {
      schemaVersion: 'map-snapshot/1.0',
      projectId: 'relay-demo',
      projectName: 'Relay Demo',
      evaluation: {
        snapshotRevision: REV_A.slice(0, 12),
        capturedAt: '2026-12-26T12:00:00Z',
        asOfInstant: '2026-12-26T12:00:00Z',
        sourceLabel: 'test-snapshot',
        freshness: 'fresh',
      },
      capabilities: [
        { id: 'retry-queue', name: 'Retry Queue', declaredBy: 'openspec/specs/retry-queue/spec.md' },
        { id: 'audit-log', name: 'Audit Log', declaredBy: 'openspec/specs/audit-log/spec.md' },
        { id: 'telemetry-export', name: 'Telemetry Export', unbuilt: true },
        { id: 'legacy-fax', name: 'Legacy Fax Bridge' },
      ],
      files: [
        {
          id: 'f:1',
          path: 'packages/retry-queue/src/index.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 120,
          sizeBytes: 2400,
          lastCommitDaysAgo: 2,
          hasPairedTest: true,
          testFileCount: 1,
          testLinkage: 'stem-paired',
          imports: ['packages/shared-util/src/clock.ts'],
          capabilityIds: ['retry-queue', 'legacy-fax'],
          mappingSource: 'declared-map',
        },
        {
          id: 'f:2',
          path: 'packages/retry-queue/src/index.test.ts',
          resourceKind: 'test',
          language: 'typescript',
          lineCount: 45,
          sizeBytes: 900,
          lastCommitDaysAgo: 1,
          hasPairedTest: null,
          testFileCount: null,
          testLinkage: 'unknown',
          imports: ['packages/retry-queue/src/index.ts'],
          capabilityIds: ['retry-queue'],
          mappingSource: 'declared-map',
        },
        {
          id: 'f:3',
          path: 'packages/shared-util/src/clock.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 30,
          sizeBytes: 500,
          lastCommitDaysAgo: 5,
          hasPairedTest: false,
          testFileCount: 0,
          testLinkage: 'none',
          imports: [],
          capabilityIds: ['audit-log'],
          mappingSource: 'header-citation',
        },
        {
          id: 'f:4',
          path: 'packages/space dir/src/worker.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 80,
          sizeBytes: 1500,
          lastCommitDaysAgo: 3,
          hasPairedTest: false,
          testFileCount: 0,
          testLinkage: 'none',
          imports: ['f:1'],
          capabilityIds: ['retry-queue', 'audit-log'],
          mappingSource: 'declared-map',
        },
        {
          id: 'vault:archive',
          path: 'about/historical/archive',
          resourceKind: 'vault',
          language: 'markdown',
          lineCount: null,
          sizeBytes: 50000,
          lastCommitDaysAgo: 10,
          hasPairedTest: null,
          testFileCount: null,
          testLinkage: 'unknown',
          imports: [],
          capabilityIds: [],
          mappingSource: 'unmapped',
          vaultMemberCount: 14,
          vaultCategory: 'Archived notes',
        },
        {
          id: 'f:docs',
          path: 'docs/guide.md',
          resourceKind: 'doc',
          language: 'markdown',
          lineCount: 25,
          sizeBytes: 400,
          lastCommitDaysAgo: 4,
          hasPairedTest: null,
          testFileCount: null,
          testLinkage: 'unknown',
          imports: [],
          capabilityIds: ['retry-queue'],
          mappingSource: 'declared-map',
        },
        {
          id: 'f:root',
          path: 'README.md',
          resourceKind: 'doc',
          language: 'markdown',
          lineCount: 15,
          sizeBytes: 200,
          lastCommitDaysAgo: 1,
          hasPairedTest: null,
          testFileCount: null,
          testLinkage: 'unknown',
          imports: [],
          capabilityIds: [],
          mappingSource: 'unmapped',
        },
      ],
      secretExclusions: {
        sealedZoneCount: 4,
        minimumAggregationThreshold: 3,
        suppressedBelowThreshold: false,
        excludedPathDigests: [],
      },
    });

    const rec = await recordOrrery(projectDir, outDir, { snapshotFile: snapPath });
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;
    expect(rec.mode).toBe('snapshot');
    expect(rec.record.coverage.total).toBe(rec.record.entities.length);
    expect(rec.record.sources).toContainEqual(
      expect.objectContaining({ id: 'orrery-secret-exclusions', status: 'withheld' }),
    );
    expect(rec.record.unknowns.some((u) => u.reason.includes('4 secret-excluded'))).toBe(true);

    const byId = new Map(rec.record.entities.map((e) => [e.id, e]));
    // Vault parcel adds vaultMemberCount (14) and keeps lines: 'unknown' (never 0!).
    const aboutPart = byId.get('part:about')!;
    expect(unwrapFact(aboutPart.facts['files'])).toBe(14);
    expect(unwrapFact(aboutPart.facts['lines'])).toBe('unknown');
    expect(unwrapFact(aboutPart.facts['lastChanged'])).toBe('2026-12-16');

    // Regular code + test part sums exact files & lines, computes min lastCommitDaysAgo (1 day -> 2026-12-25).
    const retryPart = byId.get('part:packages/retry-queue')!;
    expect(unwrapFact(retryPart.facts['files'])).toBe(2);
    expect(unwrapFact(retryPart.facts['lines'])).toBe(165);
    expect(unwrapFact(retryPart.facts['tests'])).toBe(true);
    expect(unwrapFact(retryPart.facts['lastChanged'])).toBe('2026-12-25');

    // Percent-encoded part ID + import by file ID (`f:1`) -> depends-on!
    expect(byId.has('part:packages/space%20dir')).toBe(true);
    expect(rec.record.links).toContainEqual(
      expect.objectContaining({
        from: 'part:packages/retry-queue',
        relation: 'depends-on',
        to: 'part:packages/shared-util',
        label: 'observed',
        sources: ['orrery-snapshot'],
      }),
    );
    expect(rec.record.links).toContainEqual(
      expect.objectContaining({
        from: 'part:packages/space%20dir',
        relation: 'depends-on',
        to: 'part:packages/retry-queue',
        label: 'observed',
      }),
    );
    // Self-imports are excluded.
    expect(rec.record.links.some((l) => l.from === l.to)).toBe(false);

    // Link stage with --snapshot: declared-map -> observed, header-citation -> inferred with part-specific why,
    // retired goal & docs part skipped, depends-on preserved, idempotent on rerun.
    const linked = await linkOrrery(projectDir, outDir, { snapshotFile: snapPath });
    expect(linked.ok).toBe(true);
    if (!linked.ok) return;
    expect(linked.preservedDependsOn).toBe(2);
    expect(linked.record.links).toContainEqual(
      expect.objectContaining({
        from: 'part:packages/retry-queue',
        relation: 'realizes',
        to: 'goal:retry-queue',
        label: 'observed',
        sources: ['orrery-snapshot'],
      }),
    );
    const headerLink = linked.record.links.find(
      (l) => l.from === 'part:packages/shared-util' && l.relation === 'realizes' && l.to === 'goal:audit-log',
    );
    expect(headerLink).toBeDefined();
    expect(headerLink!.label).toBe('inferred');
    expect(headerLink!.why).toContain('part:packages/shared-util');
    expect(headerLink!.why).toContain('header-citation');
    // Retired goal must NEVER be targeted; docs part skipped for non-docs goal.
    expect(linked.record.links.some((l) => l.to === 'goal:legacy-fax')).toBe(false);
    expect(linked.record.links.some((l) => l.from === 'part:docs' && l.relation === 'realizes')).toBe(false);

    // Re-running linkOrrery is idempotent (no duplicate links).
    const relinked = await linkOrrery(projectDir, outDir, { snapshotFile: snapPath });
    expect(relinked.ok).toBe(true);
    if (relinked.ok) {
      expect(relinked.record.links).toEqual(linked.record.links);
    }

    // Suppressed below threshold sets coverage.total = null.
    const suppressedSnapPath = path.join(scratch, 'snapshot-suppressed.json');
    writeJsonAtomic(suppressedSnapPath, {
      schemaVersion: 'map-snapshot/1.0',
      projectId: 'relay-demo',
      projectName: 'Relay Demo',
      evaluation: { snapshotRevision: REV_A, asOfInstant: '2026-12-26T12:00:00Z' },
      files: [
        { id: 'f:1', path: 'packages/core/src/a.ts', resourceKind: 'code', language: 'typescript', lineCount: 10, imports: [], capabilityIds: [] },
      ],
      secretExclusions: {
        sealedZoneCount: 0,
        minimumAggregationThreshold: 3,
        suppressedBelowThreshold: true,
        excludedPathDigests: [],
      },
    });
    const supRec = await recordOrrery(projectDir, outDir, { snapshotFile: suppressedSnapPath });
    expect(supRec.ok).toBe(true);
    if (!supRec.ok) return;
    expect(supRec.record.coverage.total).toBeNull();
    expect(supRec.record.sources).toContainEqual(
      expect.objectContaining({ id: 'orrery-secret-exclusions', status: 'withheld' }),
    );
  });

  it('rejects revision mismatch and withholds credential-symlink --snapshot without opening', async () => {
    const scratch = makeTempDir('syzygy-orrery-guards-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initCapture({ projectDir, outDir, kind: 'git', revision: REV_A });

    const mismatchSnap = path.join(scratch, 'mismatch.json');
    writeJsonAtomic(mismatchSnap, {
      schemaVersion: 'map-snapshot/1.0',
      evaluation: { snapshotRevision: REV_B.slice(0, 12) },
      files: [],
    });
    const misRes = await recordOrrery(projectDir, outDir, { snapshotFile: mismatchSnap });
    expect(misRes.ok).toBe(false);
    if (!misRes.ok) {
      expect(misRes.exitCode).toBe(2);
      expect(misRes.error).toContain('does not match');
    }

    // Symlink pointing to a credential file (.env) must be refused without reading!
    const secretEnv = path.join(scratch, '.env');
    writeFileAtomic(secretEnv, 'API_KEY=not-even-valid-json\n');
    const symlinkSnap = path.join(scratch, 'innocent-snapshot.json');
    fs.symlinkSync(secretEnv, symlinkSnap);
    const symRes = await recordOrrery(projectDir, outDir, { snapshotFile: symlinkSnap });
    expect(symRes.ok).toBe(false);
    if (!symRes.ok) {
      expect(symRes.exitCode).toBe(2);
      expect(symRes.error).toContain('withheld');
    }

    // Wrong schemaVersion or missing files[] rejected fail-closed with exitCode 2.
    const badSchemaSnap = path.join(scratch, 'bad-schema.json');
    writeJsonAtomic(badSchemaSnap, { schemaVersion: 'orrery-snapshot/0.9', files: [] });
    const badSchemaRes = await recordOrrery(projectDir, outDir, { snapshotFile: badSchemaSnap });
    expect(badSchemaRes.ok).toBe(false);
    if (!badSchemaRes.ok) {
      expect(badSchemaRes.exitCode).toBe(2);
      expect(badSchemaRes.error).toContain('schemaVersion');
    }

    const noFilesSnap = path.join(scratch, 'no-files.json');
    writeJsonAtomic(noFilesSnap, { schemaVersion: 'map-snapshot/1.0' });
    const noFilesRes = await recordOrrery(projectDir, outDir, { snapshotFile: noFilesSnap });
    expect(noFilesRes.ok).toBe(false);
    if (!noFilesRes.ok) {
      expect(noFilesRes.exitCode).toBe(2);
      expect(noFilesRes.error).toContain('files');
    }
  });
});

describe('recordOrrery & linkOrrery — Mode B folder fallback (Cargo, pyproject, SEC-5 role screening, explicit docs/tests goals)', () => {
  it('parses Cargo.toml path deps, pyproject.toml deps, screens SEC-5 secret roles, and links docs/tests only when explicitly targeted', async () => {
    const scratch = makeTempDir('syzygy-orrery-folder-b-');
    const folder = path.join(scratch, 'polyglot');
    const outDir = path.join(scratch, 'site');
    initCapture({ projectDir: folder, outDir, kind: 'folder', revision: null });

    writeFileAtomic(
      path.join(folder, 'crates', 'engine', 'Cargo.toml'),
      '[package]\nname = "engine"\ndescription = "Core graph engine"\n',
    );
    writeFileAtomic(path.join(folder, 'crates', 'engine', 'src', 'lib.rs'), 'pub fn run() {}\n');
    writeFileAtomic(
      path.join(folder, 'crates', 'cli', 'Cargo.toml'),
      '[package]\nname = "cli"\ndescription = "Command runner"\n[dependencies]\nengine = { path = "../engine" }\n',
    );
    writeFileAtomic(path.join(folder, 'crates', 'cli', 'src', 'main.rs'), 'fn main() {}\n');
    writeFileAtomic(
      path.join(folder, 'services', 'worker', 'pyproject.toml'),
      '[project]\nname = "relay_worker"\ndescription = "Background delivery worker"\ndependencies = ["relay-common>=1.0"]\n',
    );
    writeFileAtomic(path.join(folder, 'services', 'worker', 'app.py'), 'def run():\n    return 1\n');
    writeFileAtomic(
      path.join(folder, 'packages', 'common', 'pyproject.toml'),
      '[project]\nname = "relay-common"\ndescription = "Token ghp_0123456789abcdefghijklmnopqrstuvwxyz must be withheld"\n',
    );
    writeFileAtomic(path.join(folder, 'packages', 'common', 'mod.py'), 'VALUE = 1\n');
    writeFileAtomic(path.join(folder, 'docs', 'manual.md'), '# Operator Manual\n\nOffline usage guide.\n');

    const rec = await recordOrrery(folder, outDir);
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;
    expect(rec.mode).toBe('folder');

    // Cargo path dep + pyproject workspace dep both emit observed depends-on links.
    expect(rec.record.links).toContainEqual(
      expect.objectContaining({ from: 'part:crates/cli', relation: 'depends-on', to: 'part:crates/engine', label: 'observed' }),
    );
    expect(rec.record.links).toContainEqual(
      expect.objectContaining({ from: 'part:services/worker', relation: 'depends-on', to: 'part:packages/common', label: 'observed' }),
    );
    // SEC-5 secret in pyproject description withheld without emitting secret token!
    const commonPart = rec.record.entities.find((e) => e.id === 'part:packages/common')!;
    expect(unwrapFact(commonPart.facts['role'])).toBe('Role withheld by SEC-5 secret screening.');
    expect(JSON.stringify(rec.record)).not.toContain('ghp_0123456789');
    expect(rec.record.sources).toContainEqual(expect.objectContaining({ id: 'sec5-screening', status: 'withheld' }));

    // Link against Polaris containing an explicit documentation goal + an engine goal:
    // docs/ matches the documentation goal (via locator/slug), never the engine goal.
    writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), {
      contract: SITE_CONTRACT_VERSION,
      surface: 'polaris',
      revision: null,
      headline: { text: 'Polyglot tool.', label: 'observed', sources: ['manual'] },
      sources: [{ id: 'manual', locator: 'docs/manual.md', status: 'read' }],
      coverage: { shown: 2, total: 2, rule: 'all declared goals' },
      entities: [
        {
          id: 'goal:operator-docs',
          title: 'Operator documentation manual',
          label: 'observed',
          sources: ['manual#L1'],
          facts: { kind: 'outcome', standing: 'adopted', statement: 'Provide complete offline documentation.' },
        },
        {
          id: 'goal:engine',
          title: 'Graph Engine',
          label: 'observed',
          sources: ['manual#L3'],
          facts: { kind: 'capability', standing: 'adopted', statement: 'Execute graph queries locally.' },
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [{ question: 'Runtime SLA', reason: 'Not stated.' }],
    } satisfies SurfaceRecord);

    const linked = await linkOrrery(folder, outDir);
    expect(linked.ok).toBe(true);
    if (!linked.ok) return;
    expect(linked.record.links).toContainEqual(
      expect.objectContaining({ from: 'part:docs', relation: 'realizes', to: 'goal:operator-docs', label: 'observed' }),
    );
    expect(linked.record.links).toContainEqual(
      expect.objectContaining({ from: 'part:crates/engine', relation: 'realizes', to: 'goal:engine', label: 'observed' }),
    );
    expect(linked.record.links.some((l) => l.from === 'part:docs' && l.to === 'goal:engine')).toBe(false);
  });
});

describe('renderOrreryPage — deterministic spatial SVG map, neutral shading, unknown look, escaping, and 7/7 check', () => {
  it('orders groups & parts by id, keeps empty active-goal groups, shades neutrally with distinct Unknown swatch, and passes checkSite 7/7', async () => {
    const scratch = makeTempDir('syzygy-orrery-page-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initCapture({ projectDir, outDir, kind: 'git', revision: REV_A });

    const polaris = makeSamplePolaris(REV_A, true);
    const orrery: SurfaceRecord = {
      contract: SITE_CONTRACT_VERSION,
      surface: 'orrery',
      revision: REV_A,
      headline: { text: 'Five parts with mixed counted and unknown lines.', label: 'observed', sources: ['tree'] },
      sources: [{ id: 'tree', locator: 'git ls-tree', status: 'read' }],
      coverage: { shown: 5, total: 5, rule: 'all parts' },
      entities: [
        {
          id: 'part:packages/zeta',
          title: 'Zeta <script>alert(1)</script>',
          label: 'observed',
          sources: ['tree'],
          facts: { kind: 'package', role: 'Handles retries & <img onerror=1>', files: 4, lines: 500, tests: true, lastChanged: '2026-12-25' },
        },
        {
          id: 'part:packages/alpha',
          title: 'Alpha empty lines',
          label: 'observed',
          sources: ['tree'],
          facts: { kind: 'package', role: 'Zero-line scaffold', files: 1, lines: 0, tests: false, lastChanged: '2026-12-20' },
        },
        {
          id: 'part:packages/shared-bus',
          title: 'Shared Bus',
          label: 'observed',
          sources: ['tree'],
          facts: { kind: 'package', role: 'Shared transport', files: 6, lines: 250, tests: true, lastChanged: '2026-12-24' },
        },
        {
          id: 'part:assets',
          title: 'Assets',
          label: 'observed',
          sources: ['tree'],
          facts: { kind: 'assets', role: 'Binary images', files: 3, lines: 'unknown', tests: 'unknown', lastChanged: 'unknown' },
        },
        {
          id: 'part:apps/cli',
          title: 'CLI app',
          label: 'observed',
          sources: ['tree'],
          facts: { kind: 'app', role: 'Command entry', files: 2, lines: 120, tests: false, lastChanged: '2026-12-22' },
        },
      ],
      links: [
        { from: 'part:packages/zeta', relation: 'realizes', to: 'goal:retry-queue', label: 'observed', sources: ['tree'] },
        { from: 'part:packages/alpha', relation: 'realizes', to: 'goal:retry-queue', label: 'observed', sources: ['tree'] },
        { from: 'part:packages/shared-bus', relation: 'realizes', to: 'goal:retry-queue', label: 'observed', sources: ['tree'] },
        { from: 'part:packages/shared-bus', relation: 'realizes', to: 'goal:audit-log', label: 'observed', sources: ['tree'] },
        { from: 'part:apps/cli', relation: 'depends-on', to: 'part:packages/zeta', label: 'observed', sources: ['tree'] },
      ],
      disagreements: [],
      unknowns: [{ question: 'Do tests pass?', reason: 'Presence is not passing.' }],
    };
    const trajectory = makeSampleTrajectory(REV_A, true, [
      { from: 'work:bd/demo-1', relation: 'serves', to: 'goal:retry-queue', label: 'observed', sources: ['beads#demo-1'] },
      { from: 'work:bd/demo-1', relation: 'touches', to: 'part:packages/zeta', label: 'observed', sources: ['beads#demo-1'] },
    ]);

    writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), polaris);
    writeJsonAtomic(path.join(outDir, 'data', 'orrery.json'), orrery);
    writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), trajectory);

    const polPage = renderPolarisPage(outDir);
    expect(polPage.ok).toBe(true);
    const orrPage = renderOrreryPage(outDir);
    expect(orrPage.ok).toBe(true);
    if (!orrPage.ok) return;
    expect(orrPage.partsRendered).toBe(5);
    expect(orrPage.incomingTouches).toBe(1);
    const trajPage = renderTrajectoryPage(outDir);
    expect(trajPage.ok).toBe(true);
    const joined = joinSite(outDir);
    expect(joined.ok).toBe(true);

    const checked = checkSite(outDir);
    expect(checked.passed).toBe(true);
    expect(checked.checks.every((c) => c.passed && c.checked > 0)).toBe(true);

    const html = fs.readFileSync(orrPage.pagePath, 'utf8');
    // Hostile script/img HTML escaped cleanly.
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<img onerror=1>');

    // Extract inline <svg> block and assert layout + color invariants.
    const svgMatch = /<svg\b[\s\S]*?<\/svg>/u.exec(html);
    expect(svgMatch).not.toBeNull();
    const svg = svgMatch![0];
    // ZERO id="part:..." (as an HTML attribute, not data-part-id) inside <svg>!
    expect(svg).not.toMatch(/(?:^|[\s<])id="part:/u);
    expect(svg).not.toMatch(/(?:^|[\s<])id="goal:/u);
    expect(svg).not.toMatch(/(?:^|[\s<])id="work:/u);

    // Deterministic group order: active goals sorted by id (audit-log, retry-queue, telemetry-export), then Shared, then No goal recorded.
    const groupOrder = [...svg.matchAll(/data-group-id="([^"]+)"/gu)].map((m) => m[1]);
    expect(groupOrder).toEqual([
      'group:goal:audit-log',
      'group:goal:retry-queue',
      'group:goal:telemetry-export',
      'group:shared',
      'group:no-goal',
    ]);
    // Unrealized active goal keeps empty group with explicit message!
    expect(svg).toContain('No part recorded realizing this goal');

    // Within retry-queue group, parts are strictly sorted by part.id (alpha before zeta).
    const alphaIdx = svg.indexOf('data-part-id="part:packages/alpha"');
    const zetaIdx = svg.indexOf('data-part-id="part:packages/zeta"');
    expect(alphaIdx).toBeGreaterThan(-1);
    expect(zetaIdx).toBeGreaterThan(alphaIdx);

    // Neutral slate ramp + distinct hatched/dashed Unknown look (distinct from 0 lines), ZERO red/green health colors!
    expect(svg).toContain('fill="#f1f5f9"'); // 0 lines (alpha)
    expect(svg).toContain('fill="#64748b"'); // max lines (zeta = 500)
    expect(svg).toContain('fill="url(#orrery-unknown-hatch)"'); // unknown lines (assets)
    expect(svg).toContain('stroke="#92400e"');
    expect(svg).toContain('stroke-dasharray="4 3"');
    expect(svg).toContain('unknown lines');
    expect(svg).toContain('0 lines');
    expect(svg).not.toMatch(/#(?:ef4444|dc2626|22c55e|16a34a|10b981|b91c1c)/iu);

    // Paired text-equivalent table carries every part.
    const tableMatch = /<table data-orrery-table="parts-map">[\s\S]*?<\/table>/u.exec(html);
    expect(tableMatch).not.toBeNull();
    for (const part of orrery.entities) {
      expect(tableMatch![0]).toContain(part.id);
    }
  });

  it('renders Goal mapping unknown when Polaris has 0 read sources and folds link lists past 10', () => {
    const scratch = makeTempDir('syzygy-orrery-fold-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initCapture({ projectDir, outDir, kind: 'git', revision: REV_A });

    const manyParts = Array.from({ length: 12 }, (_, idx) => ({
      id: `part:packages/p${String(idx).padStart(2, '0')}`,
      title: `Package ${idx}`,
      label: 'observed' as const,
      sources: ['tree'],
      facts: { kind: 'package', role: `Package ${idx} role`, files: 1, lines: 10 + idx, tests: false, lastChanged: '2026-12-20' },
    }));
    const manyDeps = manyParts.slice(1).map((p) => ({
      from: manyParts[0]!.id,
      relation: 'depends-on',
      to: p.id,
      label: 'observed' as const,
      sources: ['tree'],
    }));

    writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), makeSamplePolaris(REV_A, false));
    writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), makeSampleTrajectory(REV_A, false));
    writeJsonAtomic(path.join(outDir, 'data', 'orrery.json'), {
      contract: SITE_CONTRACT_VERSION,
      surface: 'orrery',
      revision: REV_A,
      headline: { text: 'Twelve packages.', label: 'observed', sources: ['tree'] },
      sources: [{ id: 'tree', locator: 'git ls-tree', status: 'read' }],
      coverage: { shown: 12, total: 12, rule: 'all parts' },
      entities: manyParts,
      links: manyDeps,
      disagreements: [],
      unknowns: [{ question: 'Do tests pass?', reason: 'Presence is not passing.' }],
    } satisfies SurfaceRecord);

    const page = renderOrreryPage(outDir);
    expect(page.ok).toBe(true);
    if (!page.ok) return;
    const html = fs.readFileSync(page.pagePath, 'utf8');
    expect(html).toContain('Goal mapping unknown');
    expect(html).toContain('Polaris had no read or partial sources');
    expect(html).toContain('Trajectory had no read or partial sources');
    expect(html).toContain('<details class="folded-links">');
    expect(html).toContain('Show all 11 dependencies');
  });
});

describe('diffSites — structured two-capture comparison preserving unknown gaps', () => {
  it('computes entity, fact, link, and gap deltas across two captures without turning unknown into 0', () => {
    const scratch = makeTempDir('syzygy-site-diff-');
    const projA = path.join(scratch, 'proj-a');
    const projB = path.join(scratch, 'proj-b');
    const outA = path.join(scratch, 'site-a');
    const outB = path.join(scratch, 'site-b');
    const outOther = path.join(scratch, 'site-other');

    initCapture({ projectDir: projA, outDir: outA, kind: 'git', revision: REV_A, uncommitted: 2, behindRemote: 1 });
    initCapture({ projectDir: projA, outDir: outB, kind: 'git', revision: REV_B, uncommitted: 0, behindRemote: 0 });
    initCapture({ projectDir: projB, outDir: outOther, kind: 'git', revision: REV_B, projectName: 'other-proj' });

    const polA = makeSamplePolaris(REV_A, true);
    const polB = makeSamplePolaris(REV_B, true);

    const orrA: SurfaceRecord = {
      contract: SITE_CONTRACT_VERSION,
      surface: 'orrery',
      revision: REV_A,
      headline: { text: 'One package.', label: 'observed', sources: ['tree'] },
      sources: [{ id: 'tree', locator: 'git ls-tree', status: 'read' }],
      coverage: { shown: 1, total: 1, rule: 'all parts' },
      entities: [
        { id: 'part:packages/core', title: 'Core', label: 'observed', sources: ['tree'], facts: { kind: 'package', files: 2, lines: 50 } },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    };
    const orrB: SurfaceRecord = {
      contract: SITE_CONTRACT_VERSION,
      surface: 'orrery',
      revision: REV_B,
      headline: { text: 'Two packages.', label: 'observed', sources: ['tree'] },
      sources: [{ id: 'tree', locator: 'git ls-tree', status: 'read' }],
      coverage: { shown: 2, total: 2, rule: 'all parts' },
      entities: [
        { id: 'part:packages/core', title: 'Core', label: 'observed', sources: ['tree'], facts: { kind: 'package', files: 3, lines: 85 } },
        { id: 'part:packages/audit-log', title: 'Audit Log', label: 'observed', sources: ['tree'], facts: { kind: 'package', files: 1, lines: 40 } },
      ],
      links: [
        { from: 'part:packages/audit-log', relation: 'realizes', to: 'goal:audit-log', label: 'observed', sources: ['tree'] },
      ],
      disagreements: [],
      unknowns: [],
    };

    // Site A has unread Trajectory (unknown gaps!), Site B has read Trajectory.
    const trajA = makeSampleTrajectory(REV_A, false);
    const trajB = makeSampleTrajectory(REV_B, true, [
      { from: 'work:bd/demo-1', relation: 'serves', to: 'goal:retry-queue', label: 'observed', sources: ['beads#demo-1'] },
    ]);

    writeJsonAtomic(path.join(outA, 'data', 'polaris.json'), polA);
    writeJsonAtomic(path.join(outA, 'data', 'orrery.json'), orrA);
    writeJsonAtomic(path.join(outA, 'data', 'trajectory.json'), trajA);

    writeJsonAtomic(path.join(outB, 'data', 'polaris.json'), polB);
    writeJsonAtomic(path.join(outB, 'data', 'orrery.json'), orrB);
    writeJsonAtomic(path.join(outB, 'data', 'trajectory.json'), trajB);

    writeJsonAtomic(path.join(outOther, 'data', 'polaris.json'), polB);
    writeJsonAtomic(path.join(outOther, 'data', 'orrery.json'), orrB);
    writeJsonAtomic(path.join(outOther, 'data', 'trajectory.json'), trajB);

    const diff = diffSites(outA, outB);
    expect(diff.ok).toBe(true);
    if (!diff.ok) return;
    expect(diff.sameProject).toBe(true);
    expect(diff.revisionA).toBe(REV_A);
    expect(diff.revisionB).toBe(REV_B);
    expect(diff.uncommittedDelta).toBe(-2);
    expect(diff.behindRemote.delta).toBe(-1);

    expect(diff.surfaces.orrery.added).toEqual([{ id: 'part:packages/audit-log', title: 'Audit Log' }]);
    expect(diff.surfaces.orrery.changed).toHaveLength(1);
    expect(diff.surfaces.orrery.changed[0]!.changes).toContain('fact.lines: 50 -> 85');
    expect(diff.surfaces.orrery.addedLinks).toContainEqual(
      expect.objectContaining({ from: 'part:packages/audit-log', relation: 'realizes', to: 'goal:audit-log' }),
    );

    // Numeric gap delta: goals-without-parts went from 3/3 -> 2/3 (delta -1).
    const gwp = diff.gaps.find((g) => g.key === 'goals-without-parts')!;
    expect(gwp.beforeCount).toBe(3);
    expect(gwp.afterCount).toBe(2);
    expect(gwp.countDelta).toBe(-1);

    // Unknown gap delta: goals-without-open-work was 'unknown' in A -> countDelta MUST stay 'unknown' (never 0!).
    const gwow = diff.gaps.find((g) => g.key === 'goals-without-open-work')!;
    expect(gwow.beforeCount).toBe('unknown');
    expect(gwow.afterCount).toBe(2);
    expect(gwow.countDelta).toBe('unknown');

    // Cross-project comparison reports sameProject: false.
    const cross = diffSites(outA, outOther);
    expect(cross.ok).toBe(true);
    if (cross.ok) {
      expect(cross.sameProject).toBe(false);
    }

    // Missing site directory or revision-mismatched surface fails closed with exitCode 2.
    const missing = diffSites(outA, path.join(scratch, 'does-not-exist'));
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.exitCode).toBe(2);
    }
    const badSite = path.join(scratch, 'bad-rev-site');
    initCapture({ projectDir: projA, outDir: badSite, kind: 'git', revision: REV_A });
    writeJsonAtomic(path.join(badSite, 'data', 'polaris.json'), makeSamplePolaris(REV_B, true));
    writeJsonAtomic(path.join(badSite, 'data', 'orrery.json'), orrA);
    writeJsonAtomic(path.join(badSite, 'data', 'trajectory.json'), trajA);
    const revMismatch = diffSites(outA, badSite);
    expect(revMismatch.ok).toBe(false);
    if (!revMismatch.ok) {
      expect(revMismatch.exitCode).toBe(2);
      expect(revMismatch.error).toContain('does not match');
    }
  });
});

describe('runSite — hermetic plain-folder end-to-end deterministic run', () => {
  it('runs launch -> record -> link -> page -> join -> check 7/7 on a plain folder with zero child processes', async () => {
    const scratch = makeTempDir('syzygy-site-run-folder-');
    const folder = path.join(scratch, 'relay-folder');
    const outDir = path.join(scratch, 'site-out');

    writeFileAtomic(
      path.join(folder, 'VISION.md'),
      `# Relay Folder

Deliver local messages reliably without network calls.

## Problem

Processes lose queued messages on unexpected restarts.

## Retry Queue

Persist failed deliveries with exponential backoff.

## Non-goals

- **No cloud relay.** Stay local only.
`,
    );
    writeJsonAtomic(path.join(folder, 'packages', 'retry-queue', 'package.json'), {
      name: '@demo/retry-queue',
      description: 'Durable retry queue storage.',
    });
    writeFileAtomic(
      path.join(folder, 'packages', 'retry-queue', 'src', 'queue.ts'),
      'export const enqueue = (id: string): string => id;\n',
    );
    writeFileAtomic(
      path.join(folder, 'packages', 'retry-queue', 'src', 'queue.test.ts'),
      'import { enqueue } from "./queue.js";\nvoid enqueue("1");\n',
    );
    writeJsonAtomic(path.join(folder, 'apps', 'cli', 'package.json'), {
      name: '@demo/cli',
      description: 'Command-line entrypoint for relay operations.',
      dependencies: { '@demo/retry-queue': '0.0.0' },
    });
    writeFileAtomic(
      path.join(folder, 'apps', 'cli', 'src', 'main.ts'),
      'import { enqueue } from "../../../packages/retry-queue/src/queue.js";\nvoid enqueue("cli");\n',
    );
    writeFileAtomic(path.join(folder, '.env'), 'SECRET_TOKEN=never-opened\n');

    const beadsPath = path.join(scratch, 'beads.json');
    writeJsonAtomic(beadsPath, [
      {
        id: 'rf-1',
        title: 'Add backoff jitter for retry queue',
        status: 'in_progress',
        description: 'Implement jitter in packages/retry-queue for durable backoff.',
        created_at: '2026-12-20T10:00:00Z',
        updated_at: '2026-12-25T10:00:00Z',
      },
    ]);

    // Without --allow-folder, runSite fails fast at stage 'launch'.
    const refused = await runSite({ project: folder, out: outDir, noLiveTrackers: true });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.stage).toBe('launch');
      expect(refused.exitCode).toBe(2);
    }

    const res = await runSite({
      project: folder,
      out: outDir,
      allowFolder: true,
      noLiveTrackers: true,
      beadsFile: beadsPath,
      now: () => '2026-12-26T12:00:00Z',
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.orreryMode).toBe('folder');
    expect(res.check.passed).toBe(true);
    expect(res.check.checks).toHaveLength(7);
    expect(res.polarisReaderQuestions.passed).toBe(true);

    const orrery = JSON.parse(fs.readFileSync(path.join(outDir, 'data', 'orrery.json'), 'utf8')) as SurfaceRecord;
    // Credential .env was withheld without opening; root part reports lines: 'unknown' and manifest sources carry sha256.
    expect(orrery.sources).toContainEqual(expect.objectContaining({ id: 'credential-paths', status: 'withheld' }));
    const manifestSource = orrery.sources.find((s) => s.locator === 'packages/retry-queue/package.json');
    expect(manifestSource?.sha256).toMatch(/^[0-9a-f]{64}$/u);
    expect(orrery.links).toContainEqual(
      expect.objectContaining({ from: 'part:apps/cli', relation: 'depends-on', to: 'part:packages/retry-queue', label: 'observed' }),
    );
    expect(orrery.links).toContainEqual(
      expect.objectContaining({ from: 'part:packages/retry-queue', relation: 'realizes', to: 'goal:retry-queue', label: 'observed' }),
    );
  });
});

describe('Review R1 regression suite (B1, B3, A2, A3, A4, A5)', () => {
  it('B1: captures side-effect, require, dynamic import, and from imports without dropping across node:fs or emitting commented fake links', async () => {
    const scratch = makeTempDir('syzygy-orrery-b1-');
    const folder = path.join(scratch, 'b1-proj');
    const outDir = path.join(scratch, 'b1-site');
    initCapture({ projectDir: folder, outDir, kind: 'folder', revision: null });

    writeFileAtomic(
      path.join(folder, 'packages', 'entry', 'main.ts'),
      [
        'import * as fs from "node:fs";',
        'import "../pkg-a/side-effect.js";',
        'const lazy = require("../pkg-c/mod.js");',
        'const d = import("../pkg-d/dyn.js");',
        'import { b } from "../pkg-b/index.js";',
        "// from '../pkg-comment/fake.js'",
        '/* import "../pkg-comment/fake.js"; */',
        'void [fs, lazy, d, b];',
        '',
      ].join('\n'),
    );
    writeFileAtomic(path.join(folder, 'packages', 'pkg-a', 'side-effect.ts'), 'export const a = 1;\n');
    writeFileAtomic(path.join(folder, 'packages', 'pkg-b', 'index.ts'), 'export const b = 2;\n');
    writeFileAtomic(path.join(folder, 'packages', 'pkg-c', 'mod.ts'), 'export const c = 3;\n');
    writeFileAtomic(path.join(folder, 'packages', 'pkg-d', 'dyn.ts'), 'export const d = 4;\n');
    writeFileAtomic(path.join(folder, 'packages', 'pkg-comment', 'fake.ts'), 'export const fake = 5;\n');

    const rec = await recordOrrery(folder, outDir);
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;

    const deps = rec.record.links
      .filter((l) => l.from === 'part:packages/entry' && l.relation === 'depends-on')
      .map((l) => l.to);
    expect(deps).toEqual([
      'part:packages/pkg-a',
      'part:packages/pkg-b',
      'part:packages/pkg-c',
      'part:packages/pkg-d',
    ]);
    expect(deps).not.toContain('part:packages/pkg-comment');
  });

  it('B3 & A2: rejects snapshot traversal paths and trivial/non-hex revisions, normalizes ././ and backslashes, keeps vault lineCount: 0 as unknown, and notes absent snapshotRevision', async () => {
    const scratch = makeTempDir('syzygy-orrery-b3-a2-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initCapture({ projectDir, outDir, kind: 'git', revision: REV_A });

    // B3: Reject '..' traversal and leading '/' paths fail-closed.
    for (const badPath of ['../escape/file.ts', 'packages/../apps/cli/main.ts', '/absolute/path.ts']) {
      const badSnap = path.join(scratch, `bad-${encodeURIComponent(badPath)}.json`);
      writeJsonAtomic(badSnap, {
        schemaVersion: 'map-snapshot/1.0',
        evaluation: { snapshotRevision: REV_A },
        files: [{ id: 'f:bad', path: badPath, resourceKind: 'code', language: 'typescript', lineCount: 5, imports: [] }],
      });
      const res = await recordOrrery(projectDir, outDir, { snapshotFile: badSnap });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.exitCode).toBe(2);
    }

    // A2: Reject trivially short or non-hex snapshotRevision (e.g. "a" matching REV_A prefix!).
    for (const badRev of ['a', 'aaa', 'not-a-hex-sha']) {
      const badRevSnap = path.join(scratch, `rev-${badRev}.json`);
      writeJsonAtomic(badRevSnap, {
        schemaVersion: 'map-snapshot/1.0',
        evaluation: { snapshotRevision: badRev },
        files: [],
      });
      const res = await recordOrrery(projectDir, outDir, { snapshotFile: badRevSnap });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.exitCode).toBe(2);
        expect(res.error).toContain('Invalid snapshot revision');
      }
    }

    // B3 + A2: Normalize `././` and `\` in files[].path & imports[], drop `..` in imports[],
    // force vault with `lineCount: 0` to `lines: 'unknown'`, and record unknown when Git capture has null snapshotRevision.
    const cleanSnap = path.join(scratch, 'clean-norm.json');
    writeJsonAtomic(cleanSnap, {
      schemaVersion: 'map-snapshot/1.0',
      evaluation: { asOfInstant: '2026-12-26T12:00:00Z' },
      capabilities: [
        { id: 'ghp_0123456789abcdefghijklmnopqrstuvwxyz', name: 'Secret cap', unbuilt: true },
        { id: 'telemetry-export', name: 'Telemetry Export', unbuilt: true },
      ],
      files: [
        {
          id: 'f:1',
          path: '././packages\\alpha\\./src\\index.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 15,
          imports: ['././packages\\beta\\./src\\util.ts', '../escape/ignored.ts'],
          capabilityIds: ['retry-queue'],
          mappingSource: 'declared-map',
        },
        {
          id: 'f:2',
          path: 'packages/beta/src/util.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 10,
          imports: [],
          capabilityIds: [],
          mappingSource: 'unmapped',
        },
        {
          id: 'vault:zero',
          path: 'about/vault-zero',
          resourceKind: 'vault',
          language: 'markdown',
          lineCount: 0,
          vaultMemberCount: 5,
          imports: [],
          capabilityIds: [],
        },
      ],
    });

    const rec = await recordOrrery(projectDir, outDir, { snapshotFile: cleanSnap });
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;

    // Normalized `././` and `\` preserve depends-on link cleanly.
    expect(rec.record.links).toContainEqual(
      expect.objectContaining({
        from: 'part:packages/alpha',
        relation: 'depends-on',
        to: 'part:packages/beta',
        label: 'observed',
      }),
    );
    // Vault with explicit lineCount: 0 MUST report lines: 'unknown' (never 0!).
    const vaultPart = rec.record.entities.find((e) => e.id === 'part:about')!;
    expect(unwrapFact(vaultPart.facts['files'])).toBe(5);
    expect(unwrapFact(vaultPart.facts['lines'])).toBe('unknown');

    // A2: Missing snapshotRevision on Git capture produces explicit unknown.
    expect(rec.record.unknowns.some((u) => u.reason.includes('omitted snapshotRevision'))).toBe(true);

    // A3: Secret token in unbuilt capability ID is never leaked into unknowns.
    expect(JSON.stringify(rec.record)).not.toContain('ghp_0123456789');

    // A3: Running linkOrrery WITHOUT re-passing --snapshot still consumes recorded facts.snapshotCapabilities,
    // and never tokenizes the SEC-5 withheld-role placeholder into a false goal match!
    writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), {
      ...makeSamplePolaris(REV_A, true),
      entities: [
        ...makeSamplePolaris(REV_A, true).entities,
        {
          id: 'goal:secret-screening',
          title: 'Secret screening policy enforcement',
          label: 'observed',
          sources: ['vision#L1'],
          facts: { kind: 'outcome', standing: 'adopted', statement: 'Screen secrets strictly.' },
        },
      ],
    });
    // Inject SEC-5 placeholder role onto part:packages/beta to prove placeholder text is never tokenized!
    const mutatedOrrery: SurfaceRecord = {
      ...rec.record,
      entities: rec.record.entities.map((e) =>
        e.id === 'part:packages/beta'
          ? { ...e, facts: { ...e.facts, role: 'Role withheld by SEC-5 secret screening.' } }
          : e,
      ),
    };
    writeJsonAtomic(path.join(outDir, 'data', 'orrery.json'), mutatedOrrery);

    const linkedNoSnap = await linkOrrery(projectDir, outDir);
    expect(linkedNoSnap.ok).toBe(true);
    if (!linkedNoSnap.ok) return;
    expect(linkedNoSnap.record.links).toContainEqual(
      expect.objectContaining({
        from: 'part:packages/alpha',
        relation: 'realizes',
        to: 'goal:retry-queue',
        label: 'inferred',
      }),
    );
    expect(
      linkedNoSnap.record.links.some((l) => l.from === 'part:packages/beta' && l.to === 'goal:secret-screening'),
    ).toBe(false);
  });

  it('A4 & A5: renders non-inverted legend labels when maxLines < 4 and surfaces changedLinks in diffSites', () => {
    const scratch = makeTempDir('syzygy-orrery-a4-a5-');
    const projectDir = path.join(scratch, 'proj');
    const outA = path.join(scratch, 'site-a');
    const outB = path.join(scratch, 'site-b');
    initCapture({ projectDir, outDir: outA, kind: 'git', revision: REV_A });
    initCapture({ projectDir, outDir: outB, kind: 'git', revision: REV_B });

    const tinyOrreryA: SurfaceRecord = {
      contract: SITE_CONTRACT_VERSION,
      surface: 'orrery',
      revision: REV_A,
      headline: { text: 'One tiny part.', label: 'observed', sources: ['tree'] },
      sources: [{ id: 'tree', locator: 'git ls-tree', status: 'read' }],
      coverage: { shown: 1, total: 1, rule: 'all parts' },
      entities: [
        {
          id: 'part:packages/tiny',
          title: 'Tiny',
          label: 'observed',
          sources: ['tree'],
          facts: { kind: 'package', role: 'Tiny module', files: 1, lines: 2, tests: false, lastChanged: '2026-12-20' },
        },
      ],
      links: [
        {
          from: 'part:packages/tiny',
          relation: 'realizes',
          to: 'goal:retry-queue',
          label: 'inferred',
          sources: ['tree'],
          why: 'Matched via tokens.',
        },
      ],
      disagreements: [],
      unknowns: [{ question: 'Do tests pass?', reason: 'Presence is not passing.' }],
    };
    const tinyOrreryB: SurfaceRecord = {
      ...tinyOrreryA,
      revision: REV_B,
      links: [
        {
          from: 'part:packages/tiny',
          relation: 'realizes',
          to: 'goal:retry-queue',
          label: 'observed',
          sources: ['tree'],
        },
      ],
    };

    writeJsonAtomic(path.join(outA, 'data', 'polaris.json'), makeSamplePolaris(REV_A, true));
    writeJsonAtomic(path.join(outA, 'data', 'orrery.json'), tinyOrreryA);
    writeJsonAtomic(path.join(outA, 'data', 'trajectory.json'), makeSampleTrajectory(REV_A, true));

    writeJsonAtomic(path.join(outB, 'data', 'polaris.json'), makeSamplePolaris(REV_B, true));
    writeJsonAtomic(path.join(outB, 'data', 'orrery.json'), tinyOrreryB);
    writeJsonAtomic(path.join(outB, 'data', 'trajectory.json'), makeSampleTrajectory(REV_B, true));

    // A4: maxLines === 2 renders clean legend labels with no inverted ranges like "2–1" or "3–2".
    const page = renderOrreryPage(outA);
    expect(page.ok).toBe(true);
    if (!page.ok) return;
    const html = fs.readFileSync(page.pagePath, 'utf8');
    expect(html).not.toContain('2–1');
    expect(html).not.toContain('3–2');
    expect(html).toContain('&gt;75% (max 2)');

    // A5: diffSites surfaces changedLinks when link upgrades from inferred -> observed.
    const diff = diffSites(outA, outB);
    expect(diff.ok).toBe(true);
    if (!diff.ok) return;
    expect(diff.surfaces.orrery.addedLinks).toEqual([]);
    expect(diff.surfaces.orrery.removedLinks).toEqual([]);
    expect(diff.surfaces.orrery.changedLinks).toEqual([
      expect.objectContaining({
        from: 'part:packages/tiny',
        relation: 'realizes',
        to: 'goal:retry-queue',
        beforeLabel: 'inferred',
        afterLabel: 'observed',
        changes: expect.arrayContaining(['label: inferred -> observed']),
      }),
    ]);
  });
});
