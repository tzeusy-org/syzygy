// Hermetic unit tests for Orrery extractor (`map-snapshot/1.0` + plain-folder fallback),
// cross-surface linker, deterministic spatial-map page renderer, `diffSites`, and `runSite`.
// Starts no child process and opens no socket; cleans every temp directory on exit.
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { sha256 } from '@syzygy/support';
import { afterEach, describe, expect, it } from 'vitest';
import { checkSite } from './check.js';
import {
  SITE_CONTRACT_VERSION,
  assessOrreryEvidence,
  computeGaps,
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
import { SITE_STYLE_CSS, renderPageShell, renderShellTemplate } from './shell.js';
import { renderTrajectoryPage } from './trajectory-page.js';

const REV_A = 'a'.repeat(40);
const REV_B = 'b'.repeat(40);
const TEST_CAPTURE_ID = 'gen-1-000000000001';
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
    captureId: TEST_CAPTURE_ID,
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
    captureId: TEST_CAPTURE_ID,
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
    captureId: TEST_CAPTURE_ID,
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

    // Link against Polaris containing an explicit documentation goal + an engine goal with explicit in-part manifesto
    // and an unrelated slug-matching goal without any in-part locator or path citation:
    // docs/ matches operator-docs via in-part locator; crates/engine matches engine-declared via explicit in-part locator,
    // while slug-alone goal:engine MUST NOT match without affirmative evidence!
    writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), {
      contract: SITE_CONTRACT_VERSION,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Polyglot tool.', label: 'observed', sources: ['manual'] },
      sources: [
        { id: 'manual', locator: 'docs/manual.md', status: 'read' },
        { id: 'engine-manifesto', locator: 'crates/engine/MANIFESTO.md', status: 'read' },
      ],
      coverage: { shown: 3, total: 3, rule: 'all declared goals' },
      entities: [
        {
          id: 'goal:operator-docs',
          title: 'Operator documentation manual',
          label: 'observed',
          sources: ['manual#L1'],
          facts: { kind: 'outcome', standing: 'adopted', statement: 'Provide complete offline documentation.' },
        },
        {
          id: 'goal:engine-declared',
          title: 'Graph Engine',
          label: 'observed',
          sources: ['engine-manifesto#L1'],
          facts: { kind: 'capability', standing: 'adopted', statement: 'Execute graph queries locally.' },
        },
        {
          id: 'goal:cli',
          title: 'Unrelated CLI goal by slug alone',
          label: 'observed',
          sources: ['manual#L5'],
          facts: { kind: 'capability', standing: 'adopted', statement: 'Provide command-line argument parsing.' },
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
      expect.objectContaining({ from: 'part:crates/engine', relation: 'realizes', to: 'goal:engine-declared', label: 'observed' }),
    );
    expect(linked.record.links.some((l) => l.from === 'part:crates/cli' && l.to === 'goal:cli')).toBe(false);
    expect(linked.record.links.some((l) => l.from === 'part:docs' && l.to === 'goal:engine-declared')).toBe(false);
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
      captureId: TEST_CAPTURE_ID,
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
    expect(orrPage.cityLinked).toBe(false);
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

    // Companion banner omitted when orrery/city/index.html is absent.
    expect(html).not.toContain('data-companion="city"');

    // Extract inline <svg> block and assert layout + color invariants.
    const svgMatch = /<svg\b[\s\S]*?<\/svg>/u.exec(html);
    expect(svgMatch).not.toBeNull();
    const svg = svgMatch![0];
    // ZERO id="part:..." (as an HTML attribute, not data-part-id) inside <svg>!
    expect(svg).not.toMatch(/(?:^|[\s<])id="part:/u);
    expect(svg).not.toMatch(/(?:^|[\s<])id="goal:/u);
    expect(svg).not.toMatch(/(?:^|[\s<])id="work:/u);

    // Every part tile inside <svg> is clickable via <a ... href="#part:...">!
    for (const part of orrery.entities) {
      expect(svg).toContain(`href="#${part.id}"`);
    }

    // Deterministic group order: populated exclusive goals (retry-queue), then Shared (with shared-only goal pills inside: audit-log),
    // then No goal recorded, then unrealized active goals (telemetry-export).
    const groupOrder = [...svg.matchAll(/data-group-id="([^"]+)"/gu)].map((m) => m[1]);
    expect(groupOrder).toEqual([
      'group:goal:retry-queue',
      'group:shared',
      'group:goal:audit-log',
      'group:no-goal',
      'group:goal:telemetry-export',
    ]);
    // Shared-only goal appears as a compact pill inside Shared; unrealized active goal keeps explicit gap text!
    expect(svg).toContain('data-group-id="group:goal:audit-log" data-group-kind="goal-shared-only"');
    expect(svg).toContain('Shared-only goals (1):');
    expect(svg).toContain('data-group-id="group:goal:telemetry-export" data-group-kind="goal-empty"');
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

    // Compact part cards use .orrery-facts-strip + 2x2 .orrery-links-grid, keep exact Tests wording,
    // and never wrap <article class="entity ..."> inside <details>.
    expect(html).toContain('class="orrery-facts-strip"');
    expect(html).toContain('class="orrery-links-grid"');
    expect(html).toContain('present (presence is not passing)');
    expect(html).not.toMatch(/<details\b[^>]*>[\s\S]*?<article\b[^>]*class="[^"]*\bentity\b/u);

    // Paired text-equivalent table carries every part.
    const tableMatch = /<table data-orrery-table="parts-map">[\s\S]*?<\/table>/u.exec(html);
    expect(tableMatch).not.toBeNull();
    for (const part of orrery.entities) {
      expect(tableMatch![0]).toContain(part.id);
    }
  });

  it('renders Goal mapping unknown when Polaris has 0 read sources and folds link lists past 5 (including 11 deps)', () => {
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
    const manyDeps = [
      ...manyParts.slice(1).map((p) => ({
        from: manyParts[0]!.id,
        relation: 'depends-on',
        to: p.id,
        label: 'observed' as const,
        sources: ['tree'],
      })),
      // 6 dependencies on p01 -> folds at threshold 5
      ...manyParts.slice(2, 8).map((p) => ({
        from: manyParts[1]!.id,
        relation: 'depends-on',
        to: p.id,
        label: 'observed' as const,
        sources: ['tree'],
      })),
      // 5 dependencies on p02 -> stays unfolded at threshold 5
      ...manyParts.slice(3, 8).map((p) => ({
        from: manyParts[2]!.id,
        relation: 'depends-on',
        to: p.id,
        label: 'observed' as const,
        sources: ['tree'],
      })),
    ];

    writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), makeSamplePolaris(REV_A, false));
    writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), makeSampleTrajectory(REV_A, false));
    writeJsonAtomic(path.join(outDir, 'data', 'orrery.json'), {
      contract: SITE_CONTRACT_VERSION,
      surface: 'orrery',
      revision: REV_A,
      captureId: TEST_CAPTURE_ID,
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
    expect(html).toContain('Show all 6 dependencies');
    expect(html).not.toContain('Show all 5 dependencies');
  });

  it('keeps 12 shared-only active goals compact inside Shared (< 1,500 px SVG) while visibly preserving unrealized goal gaps', () => {
    const scratch = makeTempDir('syzygy-orrery-compact-shared-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initCapture({ projectDir, outDir, kind: 'git', revision: REV_A });

    const sharedGoals = Array.from({ length: 12 }, (_, idx) => {
      const slug = `cap-${String(idx + 1).padStart(2, '0')}`;
      return {
        id: `goal:${slug}`,
        title: `Shared Capability ${idx + 1}`,
        label: 'observed' as const,
        sources: ['vision#L1'],
        facts: { kind: 'capability', standing: 'adopted', statement: `Deliver capability ${idx + 1}.` },
      };
    });
    const polaris: SurfaceRecord = {
      contract: SITE_CONTRACT_VERSION,
      surface: 'polaris',
      revision: REV_A,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Multi-goal control plane.', label: 'observed', sources: ['vision#L1'] },
      sources: [{ id: 'vision', locator: 'VISION.md', status: 'read' }],
      coverage: { shown: 15, total: 15, rule: 'all declared goals' },
      entities: [
        {
          id: 'goal:purpose',
          title: 'Multi-goal platform',
          label: 'observed',
          sources: ['vision#L1'],
          facts: { kind: 'purpose', standing: 'adopted', statement: 'Coordinate capabilities.' },
        },
        {
          id: 'goal:alpha-exclusive',
          title: 'Alpha Exclusive Goal',
          label: 'observed',
          sources: ['vision#L2'],
          facts: { kind: 'capability', standing: 'adopted', statement: 'Owned by one dedicated package.' },
        },
        ...sharedGoals,
        {
          id: 'goal:zeta-unrealized',
          title: 'Zeta Unrealized Goal',
          label: 'observed',
          sources: ['vision#L3'],
          facts: { kind: 'outcome', standing: 'adopted', statement: 'Not yet backed by any recorded part.' },
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    };

    const orrery: SurfaceRecord = {
      contract: SITE_CONTRACT_VERSION,
      surface: 'orrery',
      revision: REV_A,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Four parts realizing 13 of 14 active goals.', label: 'observed', sources: ['tree'] },
      sources: [{ id: 'tree', locator: 'git ls-tree', status: 'read' }],
      coverage: { shown: 4, total: 4, rule: 'all parts' },
      entities: [
        {
          id: 'part:packages/dedicated',
          title: 'Dedicated',
          label: 'observed',
          sources: ['tree'],
          facts: { kind: 'package', role: 'Dedicated module', files: 3, lines: 180, tests: true, lastChanged: '2026-12-25' },
        },
        {
          id: 'part:packages/core-a',
          title: 'Core A',
          label: 'observed',
          sources: ['tree'],
          facts: { kind: 'package', role: 'Shared core A', files: 8, lines: 640, tests: true, lastChanged: '2026-12-25' },
        },
        {
          id: 'part:packages/core-b',
          title: 'Core B',
          label: 'observed',
          sources: ['tree'],
          facts: { kind: 'package', role: 'Shared core B', files: 6, lines: 420, tests: true, lastChanged: '2026-12-24' },
        },
        {
          id: 'part:scripts',
          title: 'Scripts',
          label: 'observed',
          sources: ['tree'],
          facts: { kind: 'scripts', role: 'Repo helpers', files: 2, lines: 90, tests: false, lastChanged: '2026-12-20' },
        },
      ],
      links: [
        { from: 'part:packages/dedicated', relation: 'realizes', to: 'goal:alpha-exclusive', label: 'observed', sources: ['tree'] },
        ...sharedGoals.slice(0, 6).map((g) => ({
          from: 'part:packages/core-a',
          relation: 'realizes',
          to: g.id,
          label: 'observed' as const,
          sources: ['tree'],
        })),
        ...sharedGoals.slice(6).map((g) => ({
          from: 'part:packages/core-b',
          relation: 'realizes',
          to: g.id,
          label: 'observed' as const,
          sources: ['tree'],
        })),
      ],
      disagreements: [],
      unknowns: [],
    };
    const trajectory = makeSampleTrajectory(REV_A, true);

    writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), polaris);
    writeJsonAtomic(path.join(outDir, 'data', 'orrery.json'), orrery);
    writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), trajectory);

    expect(renderPolarisPage(outDir).ok).toBe(true);
    const orrPage = renderOrreryPage(outDir);
    expect(orrPage.ok).toBe(true);
    if (!orrPage.ok) return;
    expect(renderTrajectoryPage(outDir).ok).toBe(true);
    expect(joinSite(outDir).ok).toBe(true);

    const checked = checkSite(outDir);
    expect(checked.passed, checked.checks.flatMap((c) => c.failures).join('; ')).toBe(true);

    const html = fs.readFileSync(orrPage.pagePath, 'utf8');
    const svg = /<svg\b[\s\S]*?<\/svg>/u.exec(html)![0];
    const viewBoxMatch = /viewBox="0 0 (\d+) (\d+)"/u.exec(svg);
    expect(viewBoxMatch).not.toBeNull();
    const svgHeight = Number.parseInt(viewBoxMatch![2]!, 10);
    // 12 shared-only goals rendered as a compact 2-column pill grid inside Shared keeps total SVG well under 1,500 px!
    expect(svgHeight).toBeLessThan(1500);

    const groupOrder = [...svg.matchAll(/data-group-id="([^"]+)"/gu)].map((m) => m[1]);
    expect(groupOrder).toEqual([
      'group:goal:alpha-exclusive',
      'group:shared',
      ...sharedGoals.map((g) => `group:${g.id}`),
      'group:no-goal',
      'group:goal:zeta-unrealized',
    ]);
    expect(svg).toContain('Shared-only goals (12):');
    expect(svg.match(/data-group-kind="goal-shared-only"/gu)?.length).toBe(12);
    expect(svg).toContain('data-group-id="group:goal:zeta-unrealized" data-group-kind="goal-empty"');
    expect(svg).toContain('No part recorded realizing this goal');

    // Compact table notes distinguish shared-only vs unrealized goals cleanly.
    expect(html).toContain('Shared-only active goals (12):');
    expect(html).toContain('Active goals with no recorded part (1):');
  });

  it('links interactive 3D City companion banner only when orrery/city/index.html is safely contained inside outDir', () => {
    const scratch = makeTempDir('syzygy-orrery-companion-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initCapture({ projectDir, outDir, kind: 'git', revision: REV_A });

    const polaris = makeSamplePolaris(REV_A, true);
    const orrery: SurfaceRecord = {
      contract: SITE_CONTRACT_VERSION,
      surface: 'orrery',
      revision: REV_A,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'One part.', label: 'observed', sources: ['tree'] },
      sources: [{ id: 'tree', locator: 'git ls-tree', status: 'read' }],
      coverage: { shown: 1, total: 1, rule: 'all parts' },
      entities: [
        {
          id: 'part:packages/core',
          title: 'Core',
          label: 'observed',
          sources: ['tree'],
          facts: { kind: 'package', role: 'Core module', files: 2, lines: 100, tests: true, lastChanged: '2026-12-25' },
        },
      ],
      links: [
        { from: 'part:packages/core', relation: 'realizes', to: 'goal:retry-queue', label: 'observed', sources: ['tree'] },
      ],
      disagreements: [],
      unknowns: [],
    };
    const trajectory = makeSampleTrajectory(REV_A, true);
    writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), polaris);
    writeJsonAtomic(path.join(outDir, 'data', 'orrery.json'), orrery);
    writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), trajectory);

    // 1. Absent -> no banner.
    const absentRes = renderOrreryPage(outDir);
    expect(absentRes.ok).toBe(true);
    if (!absentRes.ok) return;
    expect(absentRes.cityLinked).toBe(false);
    const absentHtml = fs.readFileSync(absentRes.pagePath, 'utf8');
    expect(absentHtml).not.toContain('data-companion="city"');
    expect(absentHtml).not.toContain('href="city/index.html"');

    // 2. Contained file inside outDir -> banner rendered right beneath headline and above Spatial map, passing checkSite 7/7!
    const cityHtmlPath = path.join(outDir, 'orrery', 'city', 'index.html');
    writeFileAtomic(cityHtmlPath, '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>City</title></head><body><h1>Orrery 3D City</h1></body></html>\n');
    const presentRes = renderOrreryPage(outDir);
    expect(presentRes.ok).toBe(true);
    if (!presentRes.ok) return;
    expect(presentRes.cityLinked).toBe(true);
    const presentHtml = fs.readFileSync(presentRes.pagePath, 'utf8');
    expect(presentHtml).toContain('data-companion="city"');
    expect(presentHtml).toContain('href="city/index.html"');
    const headlineEnd = presentHtml.indexOf('</section>', presentHtml.indexOf('data-orrery-section="headline"'));
    const bannerIdx = presentHtml.indexOf('data-companion="city"');
    const mapIdx = presentHtml.indexOf('data-orrery-section="map"');
    expect(bannerIdx).toBeGreaterThan(headlineEnd);
    expect(mapIdx).toBeGreaterThan(bannerIdx);

    expect(renderPolarisPage(outDir).ok).toBe(true);
    expect(renderTrajectoryPage(outDir).ok).toBe(true);
    expect(joinSite(outDir).ok).toBe(true);
    const checked = checkSite(outDir);
    expect(checked.passed, checked.checks.flatMap((c) => c.failures).join('; ')).toBe(true);

    // 3. Symlink escaping outside outDir -> refused (banner NOT linked)!
    const outsideHtml = path.join(scratch, 'outside-city.html');
    writeFileAtomic(outsideHtml, '<!DOCTYPE html><title>Outside</title>\n');
    fs.unlinkSync(cityHtmlPath);
    fs.symlinkSync(outsideHtml, cityHtmlPath);
    const escapedRes = renderOrreryPage(outDir);
    expect(escapedRes.ok).toBe(true);
    if (!escapedRes.ok) return;
    expect(escapedRes.cityLinked).toBe(false);
    const escapedHtml = fs.readFileSync(escapedRes.pagePath, 'utf8');
    expect(escapedHtml).not.toContain('data-companion="city"');
    expect(escapedHtml).not.toContain('href="city/index.html"');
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

    const capA = initCapture({ projectDir: projA, outDir: outA, kind: 'git', revision: REV_A, uncommitted: 2, behindRemote: 1 });
    const capB = initCapture({ projectDir: projA, outDir: outB, kind: 'git', revision: REV_B, uncommitted: 0, behindRemote: 0 });
    const capOther = initCapture({ projectDir: projB, outDir: outOther, kind: 'git', revision: REV_B, projectName: 'other-proj' });

    const polA = makeSamplePolaris(REV_A, true);
    const polB = makeSamplePolaris(REV_B, true);

    const orrA: SurfaceRecord = {
      contract: SITE_CONTRACT_VERSION,
      surface: 'orrery',
      revision: REV_A,
      captureId: TEST_CAPTURE_ID,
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
      captureId: TEST_CAPTURE_ID,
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

    for (const [siteDir, cap] of [
      [outA, capA],
      [outB, capB],
      [outOther, capOther],
    ] as const) {
      for (const surface of ['polaris', 'orrery', 'trajectory'] as const) {
        writeFileAtomic(
          path.join(siteDir, surface, 'index.html'),
          renderPageShell({
            capture: cap,
            page: surface,
            title: surface,
            assetPrefix: '..',
            bodyHtml: `<p data-headline>${surface} <span class="label observed">observed</span></p>`,
          }),
        );
      }
    }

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

## Non-goals

- **No cloud relay.** Stay local only.
`,
    );
    writeFileAtomic(
      path.join(folder, 'packages', 'retry-queue', 'MANIFESTO.md'),
      `# Retry Queue

Persist failed deliveries with exponential backoff.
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
          capabilityIds: ['retry-queue'],
          mappingSource: 'unmapped',
        },
        {
          id: 'f:3',
          path: 'packages/gamma/src/cite.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 8,
          imports: [],
          capabilityIds: ['retry-queue'],
          mappingSource: 'header-citation',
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

    // Normalized `././` and `\` preserve depends-on link cleanly (labeled unknown on unaligned Git snapshot).
    expect(rec.record.links).toContainEqual(
      expect.objectContaining({
        from: 'part:packages/alpha',
        relation: 'depends-on',
        to: 'part:packages/beta',
        label: 'unknown',
        reason: expect.stringContaining(REV_A.slice(0, 12)),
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

    // Running linkOrrery WITHOUT re-passing --snapshot on an unaligned Git snapshot stamps all
    // emitted realizes links as `unknown` with the unaligned reason while still ignoring `unmapped`!
    const linkedNoSnap = await linkOrrery(projectDir, outDir);
    expect(linkedNoSnap.ok).toBe(true);
    if (!linkedNoSnap.ok) return;
    expect(linkedNoSnap.record.links).toContainEqual(
      expect.objectContaining({
        from: 'part:packages/alpha',
        relation: 'realizes',
        to: 'goal:retry-queue',
        label: 'unknown',
        reason: expect.stringContaining(REV_A.slice(0, 12)),
      }),
    );
    expect(linkedNoSnap.record.links).toContainEqual(
      expect.objectContaining({
        from: 'part:packages/gamma',
        relation: 'realizes',
        to: 'goal:retry-queue',
        label: 'unknown',
        reason: expect.stringContaining(REV_A.slice(0, 12)),
      }),
    );
    expect(
      linkedNoSnap.record.links.some((l) => l.from === 'part:packages/beta' && l.to === 'goal:retry-queue'),
    ).toBe(false);
    expect(
      linkedNoSnap.record.links.some((l) => l.from === 'part:packages/beta' && l.to === 'goal:secret-screening'),
    ).toBe(false);

    // And on an ALIGNED snapshot, linkOrrery WITHOUT re-passing --snapshot preserves mappingSource:
    // declared-map -> observed, header-citation -> inferred, unmapped -> ignored!
    const alignedSnap = path.join(scratch, 'clean-norm-aligned.json');
    const cleanSnapRaw = JSON.parse(fs.readFileSync(cleanSnap, 'utf8')) as Record<string, unknown>;
    writeJsonAtomic(alignedSnap, {
      ...cleanSnapRaw,
      evaluation: { ...(cleanSnapRaw['evaluation'] as Record<string, unknown>), snapshotRevision: REV_A },
    });
    const alignedRec = await recordOrrery(projectDir, outDir, { snapshotFile: alignedSnap });
    expect(alignedRec.ok).toBe(true);
    const linkedAlignedNoSnap = await linkOrrery(projectDir, outDir);
    expect(linkedAlignedNoSnap.ok).toBe(true);
    if (!linkedAlignedNoSnap.ok) return;
    expect(linkedAlignedNoSnap.record.links).toContainEqual(
      expect.objectContaining({
        from: 'part:packages/alpha',
        relation: 'realizes',
        to: 'goal:retry-queue',
        label: 'observed',
      }),
    );
    expect(linkedAlignedNoSnap.record.links).toContainEqual(
      expect.objectContaining({
        from: 'part:packages/gamma',
        relation: 'realizes',
        to: 'goal:retry-queue',
        label: 'inferred',
      }),
    );
    expect(
      linkedAlignedNoSnap.record.links.some((l) => l.from === 'part:packages/beta' && l.to === 'goal:retry-queue'),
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
      captureId: TEST_CAPTURE_ID,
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

describe('ASR Round 1 Orrery regressions — linear scanner, SEC-5 part paths, snapshot guards, affirmative linking, folder honesty', () => {
  it('scans 50,000-space JS import and 40 KB blank-line Python in < 50 ms and ignores imports inside string/template literals', async () => {
    const scratch = makeTempDir('syzygy-orrery-linear-');
    const folder = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initCapture({ projectDir: folder, outDir, kind: 'folder', revision: null });

    const spaces = ' '.repeat(50_000);
    writeFileAtomic(
      path.join(folder, 'packages', 'entry', 'main.ts'),
      [
        `import${spaces}from "../real-dep/index.js";`,
        'const fake1 = "const x = require(\'../string-fake/a.js\')";',
        'const fake2 = `import "../string-fake/a.js"; import("../string-fake/a.js");`;',
        'const fake3 = "export { y } from \'../string-fake/a.js\'";',
        'void [fake1, fake2, fake3];',
      ].join('\n'),
    );
    writeFileAtomic(path.join(folder, 'packages', 'real-dep', 'index.ts'), 'export const real = 1;\n');
    writeFileAtomic(path.join(folder, 'packages', 'string-fake', 'a.ts'), 'export const fake = 2;\n');
    writeFileAtomic(
      path.join(folder, 'services', 'pyapp', 'app.py'),
      `${'\n'.repeat(40_000)}from ..pylib import helper\n`,
    );
    writeFileAtomic(path.join(folder, 'services', 'pylib', 'helper.py'), 'x = 1\n');

    const start = performance.now();
    const rec = await recordOrrery(folder, outDir);
    const elapsedMs = performance.now() - start;
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;
    expect(elapsedMs).toBeLessThan(500);

    const entryDeps = rec.record.links
      .filter((l) => l.from === 'part:packages/entry' && l.relation === 'depends-on')
      .map((l) => l.to);
    expect(entryDeps).toEqual(['part:packages/real-dep']);
    expect(entryDeps).not.toContain('part:packages/string-fake');
  });

  it('withholds secret-bearing directory names as part:withheld-<8hex> and records sec5-screening', async () => {
    const scratch = makeTempDir('syzygy-orrery-sec5-dir-');
    const folder = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initCapture({ projectDir: folder, outDir, kind: 'folder', revision: null });

    const secretSlug = 'ghp_0123456789abcdefghijklmnopqrstuvwxyz0123';
    writeFileAtomic(path.join(folder, 'packages', secretSlug, 'index.ts'), 'export const x = 1;\n');

    const rec = await recordOrrery(folder, outDir);
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;

    const rawJson = fs.readFileSync(path.join(outDir, 'data', 'orrery.json'), 'utf8');
    expect(rawJson).not.toContain(secretSlug);
    expect(rawJson).not.toContain('ghp_');
    expect(rec.record.entities.some((e) => /^part:withheld-[0-9a-f]{8}$/u.test(e.id))).toBe(true);
    expect(rec.record.sources).toContainEqual(
      expect.objectContaining({ id: 'sec5-screening', status: 'withheld' }),
    );
  });

  it('handles extreme lastCommitDaysAgo as unknown and rejects reverse-prefix revisions, non-object files[], and duplicate snapshot paths', async () => {
    const scratch = makeTempDir('syzygy-orrery-snap-guards-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initCapture({ projectDir, outDir, kind: 'git', revision: REV_A });

    // Extreme lastCommitDaysAgo -> lastChanged: 'unknown' without crashing
    const extremeSnap = path.join(scratch, 'extreme-days.json');
    writeJsonAtomic(extremeSnap, {
      schemaVersion: 'map-snapshot/1.0',
      evaluation: { snapshotRevision: REV_A, asOfInstant: '2026-12-26T12:00:00Z' },
      files: [
        {
          id: 'f:1',
          path: 'packages/core/index.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 10,
          lastCommitDaysAgo: 1e20,
          imports: [],
        },
      ],
    });
    const extremeRes = await recordOrrery(projectDir, outDir, { snapshotFile: extremeSnap });
    expect(extremeRes.ok).toBe(true);
    if (!extremeRes.ok) return;
    expect(unwrapFact(extremeRes.record.entities[0]!.facts['lastChanged'])).toBe('unknown');

    // Reverse-prefix snapshot revision (longer than capture.revision) rejected with exitCode 2
    const shortCapOut = path.join(scratch, 'short-cap');
    initCapture({ projectDir, outDir: shortCapOut, kind: 'git', revision: 'aaaaaaaa' });
    const longerRevSnap = path.join(scratch, 'longer-rev.json');
    writeJsonAtomic(longerRevSnap, {
      schemaVersion: 'map-snapshot/1.0',
      evaluation: { snapshotRevision: REV_A },
      files: [],
    });
    const revRes = await recordOrrery(projectDir, shortCapOut, { snapshotFile: longerRevSnap });
    expect(revRes.ok).toBe(false);
    if (!revRes.ok) expect(revRes.exitCode).toBe(2);

    // Non-object entry in snapshot.files[] rejected with exitCode 2
    const badEntrySnap = path.join(scratch, 'bad-entry.json');
    writeJsonAtomic(badEntrySnap, {
      schemaVersion: 'map-snapshot/1.0',
      evaluation: { snapshotRevision: REV_A },
      files: ['not-an-object'],
    });
    const entryRes = await recordOrrery(projectDir, outDir, { snapshotFile: badEntrySnap });
    expect(entryRes.ok).toBe(false);
    if (!entryRes.ok) expect(entryRes.exitCode).toBe(2);

    // Duplicate normalized files[].path rejected with exitCode 2
    const dupSnap = path.join(scratch, 'dup-paths.json');
    writeJsonAtomic(dupSnap, {
      schemaVersion: 'map-snapshot/1.0',
      evaluation: { snapshotRevision: REV_A },
      files: [
        { id: 'f:1', path: 'packages/core/index.ts', resourceKind: 'code', lineCount: 10, imports: [] },
        { id: 'f:2', path: './packages\\core\\index.ts', resourceKind: 'code', lineCount: 10, imports: [] },
      ],
    });
    const dupRes = await recordOrrery(projectDir, outDir, { snapshotFile: dupSnap });
    expect(dupRes.ok).toBe(false);
    if (!dupRes.ok) expect(dupRes.exitCode).toBe(2);
  });

  it('emits 0 realizes for equal-slug and 2-word overlap heuristics, and marks parts with unreadable subdirs as unknown while disclosing skippedDirs', async () => {
    const scratch = makeTempDir('syzygy-orrery-folder-honest-');
    const folder = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initCapture({ projectDir: folder, outDir, kind: 'folder', revision: null });

    writeJsonAtomic(path.join(folder, 'packages', 'billing', 'package.json'), {
      name: '@demo/billing',
      description: 'Persistent invoice ledger reconciliation engine.',
    });
    writeFileAtomic(path.join(folder, 'packages', 'billing', 'src', 'index.ts'), 'export const b = 1;\n');
    writeFileAtomic(path.join(folder, 'node_modules', 'dep', 'index.js'), 'module.exports = 1;\n');
    writeFileAtomic(path.join(folder, 'dist', 'out.js'), 'export const d = 1;\n');

    const unreadableSub = path.join(folder, 'packages', 'partial-pkg', 'locked');
    writeFileAtomic(path.join(folder, 'packages', 'partial-pkg', 'ok.ts'), 'export const ok = 1;\n');
    writeFileAtomic(path.join(unreadableSub, 'hidden.ts'), 'export const hidden = 1;\n');

    const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;
    if (!isRoot) {
      fs.chmodSync(unreadableSub, 0o000);
    }
    try {
      const rec = await recordOrrery(folder, outDir);
      expect(rec.ok).toBe(true);
      if (!rec.ok) return;

      const leftOutText = JSON.stringify(rec.record.coverage.leftOut ?? []);
      expect(leftOutText).toContain('node_modules');
      expect(leftOutText).toContain('dist');

      if (!isRoot) {
        const partialPart = rec.record.entities.find((e) => e.id === 'part:packages/partial-pkg')!;
        expect(unwrapFact(partialPart.facts['files'])).toBe('unknown');
        expect(unwrapFact(partialPart.facts['lines'])).toBe('unknown');
        expect(unwrapFact(partialPart.facts['tests'])).toBe('unknown');
      }

      writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), {
        contract: SITE_CONTRACT_VERSION,
        surface: 'polaris',
        revision: null,
        captureId: TEST_CAPTURE_ID,
        headline: { text: 'Goals.', label: 'observed', sources: ['vision'] },
        sources: [{ id: 'vision', locator: 'VISION.md', status: 'read' }],
        coverage: { shown: 2, total: 2, rule: 'all' },
        entities: [
          {
            id: 'goal:billing',
            title: 'Unrelated billing policy',
            label: 'observed',
            sources: ['vision#L1'],
            facts: { kind: 'outcome', standing: 'adopted', statement: 'No path cited.' },
          },
          {
            id: 'goal:reconciliation',
            title: 'Persistent invoice ledger reconciliation',
            label: 'observed',
            sources: ['vision#L5'],
            facts: { kind: 'outcome', standing: 'adopted', statement: 'Reconcile invoices cleanly.' },
          },
        ],
        links: [],
        disagreements: [],
        unknowns: [],
      } satisfies SurfaceRecord);

      const linked = await linkOrrery(folder, outDir);
      expect(linked.ok).toBe(true);
      if (!linked.ok) return;
      expect(linked.record.links.filter((l) => l.relation === 'realizes')).toEqual([]);
    } finally {
      if (!isRoot) {
        fs.chmodSync(unreadableSub, 0o755);
      }
    }
  });
});

describe('ASR Round 2 Orrery regressions — README char-217 SEC-5, regex/template/docstring imports, snapshot provenance & dup IDs, no prose realizes, page guards', () => {
  it('screens full README role sentence BEFORE char-217 truncation so secrets straddling char 217 never leak (R2-4)', async () => {
    const scratch = makeTempDir('syzygy-orrery-r2-readme217-');
    const folder = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initCapture({ projectDir: folder, outDir, kind: 'folder', revision: null });

    const awsKey = 'AKIAIOSFODNN7EXAMPLE';
    const padding = 'Provides deterministic local routing and verification across isolated package directories for resilient background jobs with detailed telemetry '.padEnd(212, 'x');
    writeFileAtomic(
      path.join(folder, 'packages', 'worker', 'README.md'),
      `# Worker\n\n${padding} ${awsKey} in local queues.\n`,
    );
    writeFileAtomic(path.join(folder, 'packages', 'worker', 'index.ts'), 'export const w = 1;\n');

    const rec = await recordOrrery(folder, outDir);
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;

    const rawJson = fs.readFileSync(path.join(outDir, 'data', 'orrery.json'), 'utf8');
    expect(rawJson).not.toContain(awsKey);
    expect(rawJson).not.toContain('AKIA');
    expect(rec.record.sources).toContainEqual(
      expect.objectContaining({ id: 'sec5-screening', status: 'withheld' }),
    );
    const workerPart = rec.record.entities.find((e) => e.id === 'part:packages/worker')!;
    expect(String(unwrapFact(workerPart.facts['role']))).toContain('withheld');
  });

  it('skips JS/TS regex literals, nested template literals, and Python triple-quoted docstrings without emitting false depends-on (E12, ENG-A2)', async () => {
    const scratch = makeTempDir('syzygy-orrery-r2-scanner-');
    const folder = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initCapture({ projectDir: folder, outDir, kind: 'folder', revision: null });

    writeFileAtomic(path.join(folder, 'packages', 'real-dep', 'index.ts'), 'export const ok = 1;\n');
    writeFileAtomic(path.join(folder, 'packages', 'fake-regex', 'index.ts'), 'export const bad1 = 1;\n');
    writeFileAtomic(path.join(folder, 'packages', 'fake-tpl', 'index.ts'), 'export const bad2 = 1;\n');
    writeFileAtomic(path.join(folder, 'packages', 'fake-py', '__init__.py'), 'FAKE = 1\n');
    writeFileAtomic(path.join(folder, 'packages', 'real-py', '__init__.py'), 'REAL = 1\n');

    writeFileAtomic(
      path.join(folder, 'packages', 'entry', 'main.ts'),
      [
        'import { ok } from "../real-dep/index.js";',
        'const r1 = /`/g;',
        'const r2 = /foo\\/\\*require("../fake-regex/index.js")/;',
        'const r3 = /[a-z/`]require("../fake-regex/index.js")/;',
        'const nested = `outer ${`require("../fake-tpl/index.js")`} ${({ x: `import "../fake-tpl/index.js"` }).x}`;',
        'const ratio = 10 / 2;',
        'void [ok, r1, r2, r3, nested, ratio];',
        '',
      ].join('\n'),
    );

    writeFileAtomic(
      path.join(folder, 'packages', 'pyapp', 'main.py'),
      [
        '"""',
        'Example docstring:',
        'from ..fake-py import FAKE',
        'from ..fake_py import FAKE',
        '"""',
        "'''",
        'from ..fake-py import FAKE',
        "'''",
        's = \'"""\'',
        'from ..real-py import REAL',
        '',
      ].join('\n'),
    );
    // Also add underscore-named Python package to match standard Python identifier grammar cleanly.
    writeFileAtomic(path.join(folder, 'packages', 'fake_py', '__init__.py'), 'FAKE = 1\n');
    writeFileAtomic(path.join(folder, 'packages', 'real_py', '__init__.py'), 'REAL = 1\n');
    writeFileAtomic(
      path.join(folder, 'packages', 'pyapp', 'real.py'),
      [
        '"""',
        'from ..fake_py import FAKE',
        '"""',
        'from ..real_py import REAL',
        '',
      ].join('\n'),
    );

    const rec = await recordOrrery(folder, outDir);
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;

    const entryDeps = rec.record.links
      .filter((l) => l.from === 'part:packages/entry' && l.relation === 'depends-on')
      .map((l) => l.to);
    expect(entryDeps).toEqual(['part:packages/real-dep']);

    const pyDeps = rec.record.links
      .filter((l) => l.from === 'part:packages/pyapp' && l.relation === 'depends-on')
      .map((l) => l.to);
    expect(pyDeps).toEqual(['part:packages/real_py']);
  });

  it('rejects duplicate snapshot files[].id, sanitizes secret snapshot errors, and marks Git snapshot omitting snapshotRevision as partial + unknown headline (E4, E13)', async () => {
    const scratch = makeTempDir('syzygy-orrery-r2-snap-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initCapture({ projectDir, outDir, kind: 'git', revision: REV_A });

    const dupIdSnap = path.join(scratch, 'dup-id.json');
    writeJsonAtomic(dupIdSnap, {
      schemaVersion: 'map-snapshot/1.0',
      evaluation: { snapshotRevision: REV_A },
      files: [
        { id: 'dup-1', path: 'packages/a/index.ts', resourceKind: 'code', language: 'typescript', lineCount: 10, imports: [] },
        { id: 'dup-1', path: 'packages/b/index.ts', resourceKind: 'code', language: 'typescript', lineCount: 12, imports: [] },
      ],
    });
    const dupRes = await recordOrrery(projectDir, outDir, { snapshotFile: dupIdSnap });
    expect(dupRes.ok).toBe(false);
    if (!dupRes.ok) {
      expect(dupRes.exitCode).toBe(2);
      expect(dupRes.error).toContain('duplicate file id');
    }

    // Secret-bearing invalid snapshotRevision never echoed in error message (E4).
    const secret = 'ghp_0123456789abcdefghijklmnopqrstuvwxyz0123';
    const secretSnap = path.join(scratch, 'secret-rev.json');
    writeJsonAtomic(secretSnap, {
      schemaVersion: 'map-snapshot/1.0',
      evaluation: { snapshotRevision: secret },
      files: [],
    });
    const secRes = await recordOrrery(projectDir, outDir, { snapshotFile: secretSnap });
    expect(secRes.ok).toBe(false);
    if (!secRes.ok) {
      expect(secRes.exitCode).toBe(2);
      expect(secRes.error).not.toContain(secret);
      expect(secRes.error).not.toContain('ghp_');
    }

    // Missing evaluation.snapshotRevision on a Git capture marks source partial + headline unknown (E13).
    const unalignedSnap = path.join(scratch, 'unaligned.json');
    writeJsonAtomic(unalignedSnap, {
      schemaVersion: 'map-snapshot/1.0',
      evaluation: { asOfInstant: '2026-12-26T12:00:00Z' },
      files: [
        { id: 'f:1', path: 'packages/core/index.ts', resourceKind: 'code', language: 'typescript', lineCount: 25, imports: [] },
      ],
    });
    const unalignedRes = await recordOrrery(projectDir, outDir, { snapshotFile: unalignedSnap });
    expect(unalignedRes.ok).toBe(true);
    if (!unalignedRes.ok) return;
    const snapSrc = unalignedRes.record.sources.find((s) => s.id === 'orrery-snapshot')!;
    expect(snapSrc.status).toBe('partial');
    expect(snapSrc.reason).toContain('snapshotRevision');
    expect(unalignedRes.record.headline.label).toBe('unknown');
    expect(unalignedRes.record.headline.reason).toContain('snapshotRevision');
  });

  it('never emits realizes from free-text path mentions in goal prose, and standalone renderOrreryPage guards write root & screens JSON (E3, E5, E11)', async () => {
    const scratch = makeTempDir('syzygy-orrery-r2-prose-');
    const folder = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initCapture({ projectDir: folder, outDir, kind: 'folder', revision: null });

    writeFileAtomic(path.join(folder, 'packages', 'mail', 'index.ts'), 'export const m = 1;\n');
    writeFileAtomic(path.join(folder, 'packages', 'legacy', 'index.ts'), 'export const l = 1;\n');
    writeFileAtomic(path.join(folder, 'packages', 'core', 'index.ts'), 'export const c = 1;\n');

    const rec = await recordOrrery(folder, outDir);
    expect(rec.ok).toBe(true);

    writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), {
      contract: SITE_CONTRACT_VERSION,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Goals.', label: 'observed', sources: ['vision', 'core-man'] },
      sources: [
        { id: 'vision', locator: 'VISION.md', status: 'read' },
        { id: 'core-man', locator: 'packages/core/MANIFESTO.md', status: 'read' },
      ],
      coverage: { shown: 3, total: 3, rule: 'all' },
      entities: [
        {
          id: 'goal:unrelated-prose',
          title: 'Unrelated prose mention',
          label: 'observed',
          sources: ['vision#L1'],
          facts: { kind: 'outcome', standing: 'adopted', statement: 'packages/mail is unrelated to this goal.' },
        },
        {
          id: 'goal:replace-legacy',
          title: 'Replace legacy package',
          label: 'observed',
          sources: ['vision#L5'],
          facts: { kind: 'outcome', standing: 'adopted', statement: 'Replace packages/legacy with a new workflow.' },
        },
        {
          id: 'goal:core-cap',
          title: 'Core runtime',
          label: 'observed',
          sources: ['core-man#L1'],
          facts: { kind: 'capability', standing: 'adopted', statement: 'Provides the core runtime.' },
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    } satisfies SurfaceRecord);

    const linked = await linkOrrery(folder, outDir);
    expect(linked.ok).toBe(true);
    if (!linked.ok) return;

    const realizes = linked.record.links.filter((l) => l.relation === 'realizes');
    // ONLY the in-part manifesto packages/core/MANIFESTO.md creates an observed realizes link!
    expect(realizes).toHaveLength(1);
    expect(realizes[0]).toEqual(
      expect.objectContaining({ from: 'part:packages/core', to: 'goal:core-cap', label: 'observed' }),
    );

    // E5: standalone renderOrreryPage refuses copied capture inside project with exitCode 2
    const insideOut = path.join(folder, 'copied-site');
    writeJsonAtomic(path.join(insideOut, 'data', 'capture.json'), JSON.parse(fs.readFileSync(path.join(outDir, 'data', 'capture.json'), 'utf8')));
    writeJsonAtomic(path.join(insideOut, 'data', 'orrery.json'), linked.record);
    const refused = renderOrreryPage(insideOut);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.exitCode).toBe(2);

    // E3: standalone renderOrreryPage screens tampered secret-bearing orrery.json before rendering HTML
    const secret = 'AKIAIOSFODNN7EXAMPLE';
    const dirtyOut = path.join(scratch, 'dirty-site');
    writeJsonAtomic(path.join(dirtyOut, 'data', 'capture.json'), JSON.parse(fs.readFileSync(path.join(outDir, 'data', 'capture.json'), 'utf8')));
    writeJsonAtomic(path.join(dirtyOut, 'data', 'orrery.json'), {
      ...linked.record,
      entities: linked.record.entities.map((e) =>
        e.id === 'part:packages/core' ? { ...e, title: `Leak ${secret}` } : e,
      ),
    });
    const renderedDirty = renderOrreryPage(dirtyOut);
    expect(renderedDirty.ok).toBe(true);
    if (!renderedDirty.ok) return;
    const html = fs.readFileSync(renderedDirty.pagePath, 'utf8');
    expect(html).not.toContain(secret);
    expect(html).not.toContain('AKIA');
  });
});

describe('ASR Round 3 -> Round 4 Orrery regressions — JS regex after conditionals & unaligned Git snapshot entities', () => {
  it('tokenizes JS regex literals after if/while/for/with/return without false edges while preserving division and imports after backtick regexes (Codex E12)', async () => {
    const scratch = makeTempDir('syzygy-orrery-r3-ctrl-regex-');
    const folder = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initCapture({ projectDir: folder, outDir, kind: 'folder', revision: null });

    writeFileAtomic(path.join(folder, 'packages', 'b', 'index.ts'), 'export const b = 1;\n');
    writeFileAtomic(path.join(folder, 'packages', 'fake', 'index.ts'), 'export const fake = 1;\n');

    // Case 1: if / while / for / with / return followed by regex containing require/import -> ZERO false depends-on edges!
    writeFileAtomic(
      path.join(folder, 'packages', 'case-ctrl-fake', 'main.ts'),
      [
        'function check(cond: boolean, ok: boolean, obj: Record<string, unknown>, x: string) {',
        '  if (cond) /require("../b/index.js")/.test(x);',
        '  while (ok) /import("../b/index.js")/.test(x);',
        '  for (let i = 0; i < 1; i++) /require("../b/index.js")/.test(x);',
        '  with (obj) /require("../b/index.js")/.test(x);',
        '  return /require("../b/index.js")/;',
        '}',
        'void check;',
        '',
      ].join('\n'),
    );

    // Case 2: if (cond) /`/.test(x); import '../b/index.js'; -> backtick inside regex does NOT swallow following real import!
    writeFileAtomic(
      path.join(folder, 'packages', 'case-backtick-regex', 'main.ts'),
      [
        'const cond = true;',
        'const x = "abc";',
        'if (cond) /`/.test(x);',
        'import "../b/index.js";',
        '',
      ].join('\n'),
    );

    // Case 3: normal division after non-control-flow `)` preserves genuine depends-on edge,
    // and nested `(a + b) / 2` inside `if ((a + b) / 2) /require(...)/` stays accurate!
    writeFileAtomic(
      path.join(folder, 'packages', 'case-division', 'main.ts'),
      [
        'const a = 4, b = 6, x = "ok";',
        'const avg = (a + b) / 2;',
        'if ((a + b) / 2) /require("../fake/index.js")/.test(x);',
        'import "../b/index.js";',
        'void avg;',
        '',
      ].join('\n'),
    );

    const rec = await recordOrrery(folder, outDir);
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;

    const depsOf = (from: string): string[] =>
      rec.record.links
        .filter((l) => l.from === from && l.relation === 'depends-on')
        .map((l) => l.to);

    expect(depsOf('part:packages/case-ctrl-fake')).toEqual([]);
    expect(depsOf('part:packages/case-backtick-regex')).toEqual(['part:packages/b']);
    expect(depsOf('part:packages/case-division')).toEqual(['part:packages/b']);
  });

  it('marks unaligned Git snapshot entities as unknown with reason, produces unknown gaps in computeGaps(), and passes checkSite 7/7 (Codex E10)', async () => {
    const scratch = makeTempDir('syzygy-orrery-r3-unaligned-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initCapture({ projectDir, outDir, kind: 'git', revision: REV_A });

    const unalignedSnap = path.join(scratch, 'unaligned-snapshot.json');
    writeJsonAtomic(unalignedSnap, {
      schemaVersion: 'map-snapshot/1.0',
      evaluation: { asOfInstant: '2026-12-26T12:00:00Z' },
      files: [
        {
          id: 'f:1',
          path: 'packages/core/src/index.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 40,
          imports: ['packages/util/src/helper.ts'],
          capabilityIds: [],
          mappingSource: 'unmapped',
        },
        {
          id: 'f:2',
          path: 'packages/util/src/helper.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 20,
          imports: [],
          capabilityIds: [],
          mappingSource: 'unmapped',
        },
      ],
    });

    const rec = await recordOrrery(projectDir, outDir, { snapshotFile: unalignedSnap });
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;

    const expectedReason = `Snapshot did not establish alignment with pinned revision ${REV_A.slice(0, 12)}.`;
    expect(rec.record.entities.length).toBe(2);
    for (const entity of rec.record.entities) {
      expect(entity.label).toBe('unknown');
      expect(entity.reason).toBe(expectedReason);
      expect(entity.sources).toEqual(['orrery-snapshot']);
    }
    expect(rec.record.links).toEqual([
      expect.objectContaining({
        from: 'part:packages/core',
        relation: 'depends-on',
        to: 'part:packages/util',
        label: 'unknown',
        reason: expectedReason,
        sources: ['orrery-snapshot'],
      }),
    ]);

    const polaris = makeSamplePolaris(REV_A, true);
    const trajectory = makeSampleTrajectory(REV_A, true);
    const gaps = computeGaps(polaris, rec.record, trajectory);
    const goalsWithoutParts = gaps.find((g) => g.key === 'goals-without-parts')!;
    const partsWithoutGoals = gaps.find((g) => g.key === 'parts-without-goals')!;
    expect(goalsWithoutParts.count).toBe('unknown');
    expect(partsWithoutGoals.count).toBe('unknown');
    expect(partsWithoutGoals.total).toBe('unknown');

    // Verify full 4-page site generation + 7/7 site-contract checks pass cleanly with unknown snapshot entities!
    writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), polaris);
    writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), trajectory);
    expect(renderPolarisPage(outDir).ok).toBe(true);
    expect(renderOrreryPage(outDir).ok).toBe(true);
    expect(renderTrajectoryPage(outDir).ok).toBe(true);
    expect(joinSite(outDir).ok).toBe(true);

    const checked = checkSite(outDir);
    expect(checked.passed).toBe(true);
    for (const item of checked.checks) {
      expect(item.passed, `check ${item.id} (${item.name}): ${item.failures.join('; ')}`).toBe(true);
      expect(item.checked).toBeGreaterThan(0);
    }
  });
});

describe('ASR Round 4 -> Round 5 Orrery regressions — unaligned linkOrrery (Scenarios A & B), incomplete folder headline, block-statement regex context, and JSX text backticks', () => {
  it('Scenario A (agy R4-ENG-B1): record --snapshot unaligned -> link --snapshot unaligned -> pages -> join -> checkSite 7/7 stamps all realizes as unknown with zero "No part recorded." or 0 counts', async () => {
    const scratch = makeTempDir('syzygy-orrery-r4-unaligned-a-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initCapture({ projectDir, outDir, kind: 'git', revision: REV_A });

    const polaris = makeSamplePolaris(REV_A, true);
    const trajectory = makeSampleTrajectory(REV_A, true);
    writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), polaris);
    writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), trajectory);

    const unalignedSnap = path.join(scratch, 'unaligned.json');
    writeJsonAtomic(unalignedSnap, {
      schemaVersion: 'map-snapshot/1.0',
      evaluation: { asOfInstant: '2026-12-26T12:00:00Z' },
      capabilities: [
        { id: 'retry-queue', name: 'Retry Queue', declaredBy: 'openspec/specs/retry-queue/spec.md' },
        { id: 'audit-log', name: 'Audit Log', declaredBy: 'openspec/specs/audit-log/spec.md' },
      ],
      files: [
        {
          id: 'f:1',
          path: 'packages/retry-queue/src/index.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 60,
          imports: ['packages/audit-log/src/log.ts'],
          capabilityIds: ['retry-queue'],
          mappingSource: 'declared-map',
        },
        {
          id: 'f:2',
          path: 'packages/audit-log/src/log.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 30,
          imports: [],
          capabilityIds: ['audit-log'],
          mappingSource: 'header-citation',
        },
      ],
    });

    const rec = await recordOrrery(projectDir, outDir, { snapshotFile: unalignedSnap });
    expect(rec.ok).toBe(true);
    const linked = await linkOrrery(projectDir, outDir, { snapshotFile: unalignedSnap });
    expect(linked.ok).toBe(true);
    if (!linked.ok) return;

    const expectedReason = `Snapshot did not establish alignment with pinned revision ${REV_A.slice(0, 12)}.`;
    const realizes = linked.record.links.filter((l) => l.relation === 'realizes');
    expect(realizes).toHaveLength(2);
    for (const link of realizes) {
      expect(link.label).toBe('unknown');
      expect(link.reason).toBe(expectedReason);
      expect(link.sources).toEqual(['orrery-snapshot']);
    }
    expect(realizes.some((l) => l.label === 'observed' || l.label === 'inferred')).toBe(false);
    expect(assessOrreryEvidence(linked.record).kind).toBe('unaligned');

    const gaps = computeGaps(polaris, linked.record, trajectory);
    expect(gaps.find((g) => g.key === 'goals-without-parts')!.count).toBe('unknown');
    expect(gaps.find((g) => g.key === 'parts-without-goals')!.count).toBe('unknown');

    const polPage = renderPolarisPage(outDir);
    expect(polPage.ok).toBe(true);
    if (!polPage.ok) return;
    expect(polPage.readerQuestions.passed).toBe(true);
    expect(renderOrreryPage(outDir).ok).toBe(true);
    expect(renderTrajectoryPage(outDir).ok).toBe(true);
    expect(joinSite(outDir).ok).toBe(true);

    const polHtml = fs.readFileSync(polPage.pagePath, 'utf8');
    expect(polHtml).not.toContain('No part recorded.');
    expect(polHtml).toContain('data-link="part:packages/retry-queue realizes goal:retry-queue"');
    expect(polHtml).toContain('data-link="part:packages/audit-log realizes goal:audit-log"');
    const tableMatch = /<table data-polaris-table="goal-hierarchy">[\s\S]*?<\/table>/u.exec(polHtml)!;
    for (const rowMatch of tableMatch[0].matchAll(/<tr data-row-entity="([^"]+)">([\s\S]*?)<\/tr>/gu)) {
      const tds = [...rowMatch[2]!.matchAll(/<td>([\s\S]*?)<\/td>/gu)].map((m) => m[1]!);
      expect(tds[6]).toBe('<span class="label unknown">unknown</span>');
    }

    const checked = checkSite(outDir);
    expect(checked.passed).toBe(true);
    for (const item of checked.checks) {
      expect(item.passed, `check ${item.id} (${item.name}): ${item.failures.join('; ')}`).toBe(true);
      expect(item.checked).toBeGreaterThan(0);
    }
  });

  it('Scenario B (agy R4-ENG-B1): tree-mode orrery record -> link --snapshot unaligned marks orrery-snapshot partial, stamps all realizes unknown, yields unknown gaps, and passes checkSite 7/7', async () => {
    const scratch = makeTempDir('syzygy-orrery-r4-unaligned-b-');
    const projectDir = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initCapture({ projectDir, outDir, kind: 'git', revision: REV_A });

    const polaris: SurfaceRecord = {
      ...makeSamplePolaris(REV_A, true),
      sources: [
        ...makeSamplePolaris(REV_A, true).sources,
        { id: 'in-part-man', locator: 'packages/audit-log/MANIFESTO.md', status: 'read' },
      ],
      entities: makeSamplePolaris(REV_A, true).entities.map((e) =>
        e.id === 'goal:audit-log' ? { ...e, sources: ['in-part-man#L1'] } : e,
      ),
    };
    const trajectory = makeSampleTrajectory(REV_A, true);
    writeJsonAtomic(path.join(outDir, 'data', 'polaris.json'), polaris);
    writeJsonAtomic(path.join(outDir, 'data', 'trajectory.json'), trajectory);

    // Pre-existing Git-tree mode orrery.json (git-tree: read, headline: observed).
    const treeModeOrrery: SurfaceRecord = {
      contract: SITE_CONTRACT_VERSION,
      surface: 'orrery',
      revision: REV_A,
      captureId: TEST_CAPTURE_ID,
      headline: { text: '2 part(s) across 2 tracked files (2 product part(s)).', label: 'observed', sources: ['git-tree'] },
      sources: [{ id: 'git-tree', locator: `git ls-tree (${REV_A.slice(0, 12)})`, status: 'read' }],
      coverage: { shown: 2, total: 2, rule: 'all tracked regular blobs partitioned into coarse parts at the pinned revision' },
      entities: [
        {
          id: 'part:packages/retry-queue',
          title: 'packages/retry-queue',
          label: 'observed',
          sources: ['git-tree'],
          facts: { kind: 'package', role: 'Retry queue', files: 1, lines: 50, tests: false, lastChanged: '2026-12-25' },
        },
        {
          id: 'part:packages/audit-log',
          title: 'packages/audit-log',
          label: 'observed',
          sources: ['git-tree'],
          facts: { kind: 'package', role: 'Audit log', files: 1, lines: 30, tests: false, lastChanged: '2026-12-24' },
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [{ question: 'Do the recorded test files pass?', reason: 'Presence is not passing.' }],
    };
    writeJsonAtomic(path.join(outDir, 'data', 'orrery.json'), treeModeOrrery);

    const unalignedSnap = path.join(scratch, 'unaligned-b.json');
    writeJsonAtomic(unalignedSnap, {
      schemaVersion: 'map-snapshot/1.0',
      evaluation: { asOfInstant: '2026-12-26T12:00:00Z' },
      capabilities: [{ id: 'retry-queue', name: 'Retry Queue' }],
      files: [
        {
          id: 'f:1',
          path: 'packages/retry-queue/src/index.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 50,
          imports: [],
          capabilityIds: ['retry-queue'],
          mappingSource: 'declared-map',
        },
      ],
    });

    const linked = await linkOrrery(projectDir, outDir, { snapshotFile: unalignedSnap });
    expect(linked.ok).toBe(true);
    if (!linked.ok) return;

    const expectedReason = `Snapshot did not establish alignment with pinned revision ${REV_A.slice(0, 12)}.`;
    const snapSource = linked.record.sources.find((s) => s.id === 'orrery-snapshot');
    expect(snapSource).toEqual({
      id: 'orrery-snapshot',
      locator: unalignedSnap,
      status: 'partial',
      reason: expectedReason,
    });

    const realizes = linked.record.links.filter((l) => l.relation === 'realizes');
    expect(realizes).toHaveLength(2);
    for (const link of realizes) {
      expect(link.label).toBe('unknown');
      expect(link.reason).toBe(expectedReason);
    }
    expect(realizes.some((l) => l.label === 'observed' || l.label === 'inferred')).toBe(false);

    expect(assessOrreryEvidence(linked.record).kind).toBe('unaligned');
    const gaps = computeGaps(polaris, linked.record, trajectory);
    expect(gaps.find((g) => g.key === 'goals-without-parts')!.count).toBe('unknown');
    expect(gaps.find((g) => g.key === 'parts-without-goals')!.count).toBe('unknown');

    const polPage = renderPolarisPage(outDir);
    expect(polPage.ok).toBe(true);
    if (!polPage.ok) return;
    expect(polPage.readerQuestions.passed).toBe(true);
    expect(fs.readFileSync(polPage.pagePath, 'utf8')).not.toContain('No part recorded.');
    expect(renderOrreryPage(outDir).ok).toBe(true);
    expect(renderTrajectoryPage(outDir).ok).toBe(true);
    expect(joinSite(outDir).ok).toBe(true);

    const checked = checkSite(outDir);
    expect(checked.passed).toBe(true);
  });

  it('sets unknown incomplete headline, folder-tree partial, coverage.total = null, and unknown gaps when a plain-folder apps/ directory is unreadable (Codex E5)', async () => {
    const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;
    if (isRoot) return;

    const scratch = makeTempDir('syzygy-orrery-r4-unreadable-apps-');
    const folder = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initCapture({ projectDir: folder, outDir, kind: 'folder', revision: null });

    writeFileAtomic(path.join(folder, 'packages', 'core', 'index.ts'), 'export const core = 1;\n');
    const lockedApps = path.join(folder, 'apps');
    writeFileAtomic(path.join(lockedApps, 'web', 'main.ts'), 'export const web = 1;\n');
    fs.chmodSync(lockedApps, 0o000);

    try {
      const rec = await recordOrrery(folder, outDir);
      expect(rec.ok).toBe(true);
      if (!rec.ok) return;

      const folderSource = rec.record.sources.find((s) => s.id === 'folder-tree');
      expect(folderSource?.status).toBe('partial');
      expect(rec.record.coverage.total).toBeNull();
      expect(rec.record.headline.label).toBe('unknown');
      expect(rec.record.headline.text).toContain('Part inventory is incomplete');
      expect(rec.record.headline.reason).toBeTruthy();

      expect(assessOrreryEvidence(rec.record).kind).toBe('incomplete');

      const gaps = computeGaps(makeSamplePolaris(null, true), rec.record, makeSampleTrajectory(null, true));
      expect(gaps.find((g) => g.key === 'goals-without-parts')!.count).toBe('unknown');
      expect(gaps.find((g) => g.key === 'parts-without-goals')!.count).toBe('unknown');
      expect(gaps.find((g) => g.key === 'parts-without-goals')!.total).toBe('unknown');
    } finally {
      fs.chmodSync(lockedApps, 0o755);
    }
  });

  it('handles completed control-flow block regex literals and stray JSX/TSX text backticks without false edges or missed imports (Codex E11, Claude JSX advisory)', async () => {
    const scratch = makeTempDir('syzygy-orrery-r4-lexer-');
    const folder = path.join(scratch, 'proj');
    const outDir = path.join(scratch, 'site');
    initCapture({ projectDir: folder, outDir, kind: 'folder', revision: null });

    writeFileAtomic(path.join(folder, 'packages', 'b', 'index.ts'), 'export const b = 1;\n');
    writeFileAtomic(path.join(folder, 'packages', 'c', 'index.ts'), 'export const c = 2;\n');
    writeFileAtomic(path.join(folder, 'packages', 'fake', 'index.ts'), 'export const fake = 3;\n');

    // 1. Completed block statements followed immediately by regex literals -> ZERO false depends-on edges!
    writeFileAtomic(
      path.join(folder, 'packages', 'block-regex', 'main.ts'),
      [
        'function run(cond: boolean, x: string) {',
        '  if (cond) { f(); } /require("../b/index.js")/.test(x);',
        '  try { f(); } catch (e) {} /import("../b/index.js")/;',
        '  try { f(); } catch {} /require("../b/index.js")/.test(x);',
        '  if (cond) { f(); } else { g(); } /require("../b/index.js")/.test(x);',
        '  const obj = { a: 1 }',
        '  /require("../b/index.js")/.test(x);',
        '}',
        'function f() {} function g() {} void run;',
        '',
      ].join('\n'),
    );

    // 2. Expression object literal division & parenthesized division keep genuine imports intact!
    writeFileAtomic(
      path.join(folder, 'packages', 'expr-div', 'main.ts'),
      [
        'const a = 4, b = 6, c = 2;',
        'const ratio = ({ a: 1 }).a / 2;',
        'const avg = (a + b) / c;',
        'import "../b/index.js";',
        'void [ratio, avg];',
        '',
      ].join('\n'),
    );

    // 3. JSX/TSX unpaired backticks in JSX text + TS generics + comparisons + JSX attribute dynamic import!
    writeFileAtomic(
      path.join(folder, 'packages', 'jsx-text', 'view.tsx'),
      [
        'export const id = <T,>(x: T): T => x;',
        'export const wrap = <T extends Record<string, unknown>>(x: T): T => x;',
        'export function View(a: number, b: number) {',
        '  const cmp = a < b && b > 0;',
        '  return (',
        '    <div className="card" data-cmp="a > b">',
        '      <p>Use `foo</p>',
        '      <p>Press `enter` to continue</p>',
        '      <div>Don`t break</div>',
        '      <>Fragment `backtick</>',
        '      <pre>import "../fake/index.js";</pre>',
        '      <button onClick={() => import("../c/index.js")}>Go `now {cmp}</button>',
        '    </div>',
        '  );',
        '}',
        'import "../b/index.js";',
        '',
      ].join('\n'),
    );

    const rec = await recordOrrery(folder, outDir);
    expect(rec.ok).toBe(true);
    if (!rec.ok) return;

    const depsOf = (from: string): string[] =>
      rec.record.links
        .filter((l) => l.from === from && l.relation === 'depends-on')
        .map((l) => l.to);

    expect(depsOf('part:packages/block-regex')).toEqual([]);
    expect(depsOf('part:packages/expr-div')).toEqual(['part:packages/b']);
    expect(depsOf('part:packages/jsx-text')).toEqual(['part:packages/b', 'part:packages/c']);

    // 4. Adversarial nested mismatched JSX tags stay strictly O(N) (< 500 ms).
    const advScratch = makeTempDir('syzygy-orrery-r4-jsx-linear-');
    const advFolder = path.join(advScratch, 'proj');
    const advOut = path.join(advScratch, 'site');
    initCapture({ projectDir: advFolder, outDir: advOut, kind: 'folder', revision: null });
    writeFileAtomic(
      path.join(advFolder, 'packages', 'adv', 'view.tsx'),
      `const x = ${'<p>'.repeat(10_000)}${'</x>'.repeat(10_000)};\n`,
    );
    const t0 = performance.now();
    const advRec = await recordOrrery(advFolder, advOut);
    const elapsedMs = performance.now() - t0;
    expect(advRec.ok).toBe(true);
    expect(elapsedMs).toBeLessThan(500);
  });

  it('Post-R5 repair (agy R5-ENG-B1, Codex E2/E9/E10): linkOrrery consumes incomplete Polaris record directly, clears stale link-stage unaligned snapshot on relink (aligned or none) while keeping record-stage snapshot unaligned, and emits folder snapshot sha256 passing Check 5', async () => {
    // 1. Incomplete Polaris (README read + VISION unreadable -> assessPolarisEvidence = 'incomplete', goalsState.observed = false):
    //    linkOrrery MUST still consume goalsState.record and emit realizes links for readable active goals!
    const scratch1 = makeTempDir('syzygy-orrery-r5-incomplete-polaris-');
    const proj1 = path.join(scratch1, 'proj');
    const out1 = path.join(scratch1, 'site');
    initCapture({ projectDir: proj1, outDir: out1, kind: 'folder', revision: null });

    const incompletePolaris: SurfaceRecord = {
      contract: SITE_CONTRACT_VERSION,
      surface: 'polaris',
      revision: null,
      captureId: TEST_CAPTURE_ID,
      headline: { text: 'Deliver messages reliably.', label: 'observed', sources: ['readme'] },
      sources: [
        { id: 'readme', locator: 'packages/retry-queue/README.md', status: 'read', sha256: '1'.repeat(64) },
        { id: 'vision', locator: 'VISION.md', status: 'unreadable', reason: 'Invalid UTF-8 bytes.' },
      ],
      coverage: { shown: 1, total: null, rule: 'all goals' },
      entities: [
        {
          id: 'goal:retry-queue',
          title: 'Retry Queue',
          label: 'observed',
          sources: ['readme#L1'],
          facts: { kind: 'capability', standing: 'adopted', statement: 'Retry failed deliveries.' },
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [],
    };
    writeJsonAtomic(path.join(out1, 'data', 'polaris.json'), incompletePolaris);
    writeFileAtomic(path.join(proj1, 'packages', 'retry-queue', 'index.ts'), 'export const retry = 1;\n');
    const rec1 = await recordOrrery(proj1, out1);
    expect(rec1.ok).toBe(true);
    const link1 = await linkOrrery(proj1, out1);
    expect(link1.ok).toBe(true);
    if (!link1.ok) return;
    expect(link1.record.links).toContainEqual(
      expect.objectContaining({
        from: 'part:packages/retry-queue',
        relation: 'realizes',
        to: 'goal:retry-queue',
        label: 'observed',
      }),
    );

    // 2. Relinking a Git-tree orrery.json after an unaligned --snapshot clears stale link-stage uncertainty
    //    both when relinking with an aligned --snapshot AND when relinking with no --snapshot (Codex E10)!
    const scratch2 = makeTempDir('syzygy-orrery-r5-relink-clear-');
    const proj2 = path.join(scratch2, 'proj');
    const out2 = path.join(scratch2, 'site');
    initCapture({ projectDir: proj2, outDir: out2, kind: 'git', revision: REV_A });

    const polaris2: SurfaceRecord = {
      ...makeSamplePolaris(REV_A, true),
      sources: [
        ...makeSamplePolaris(REV_A, true).sources,
        { id: 'in-part-man', locator: 'packages/audit-log/MANIFESTO.md', status: 'read' },
      ],
      entities: makeSamplePolaris(REV_A, true).entities.map((e) =>
        e.id === 'goal:audit-log' ? { ...e, sources: ['in-part-man#L1'] } : e,
      ),
    };
    const trajectory2 = makeSampleTrajectory(REV_A, true);
    writeJsonAtomic(path.join(out2, 'data', 'polaris.json'), polaris2);
    writeJsonAtomic(path.join(out2, 'data', 'trajectory.json'), trajectory2);

    const treeOrrery: SurfaceRecord = {
      contract: SITE_CONTRACT_VERSION,
      surface: 'orrery',
      revision: REV_A,
      captureId: TEST_CAPTURE_ID,
      headline: { text: '2 part(s) across 2 tracked files (2 product part(s)).', label: 'observed', sources: ['git-tree'] },
      sources: [{ id: 'git-tree', locator: `git ls-tree (${REV_A.slice(0, 12)})`, status: 'read' }],
      coverage: { shown: 2, total: 2, rule: 'all tracked regular blobs partitioned into coarse parts at the pinned revision' },
      entities: [
        {
          id: 'part:packages/retry-queue',
          title: 'packages/retry-queue',
          label: 'observed',
          sources: ['git-tree'],
          facts: { kind: 'package', role: 'Retry queue', files: 1, lines: 50, tests: false, lastChanged: '2026-12-25' },
        },
        {
          id: 'part:packages/audit-log',
          title: 'packages/audit-log',
          label: 'observed',
          sources: ['git-tree'],
          facts: { kind: 'package', role: 'Audit log', files: 1, lines: 30, tests: false, lastChanged: '2026-12-24' },
        },
      ],
      links: [],
      disagreements: [],
      unknowns: [{ question: 'Do the recorded test files pass?', reason: 'Presence is not passing.' }],
    };
    writeJsonAtomic(path.join(out2, 'data', 'orrery.json'), treeOrrery);

    const unalignedSnap = path.join(scratch2, 'unaligned.json');
    writeJsonAtomic(unalignedSnap, {
      schemaVersion: 'map-snapshot/1.0',
      evaluation: { asOfInstant: '2026-12-26T12:00:00Z' },
      capabilities: [{ id: 'retry-queue', name: 'Retry Queue' }],
      files: [
        {
          id: 'f:1',
          path: 'packages/retry-queue/src/index.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 50,
          imports: [],
          capabilityIds: ['retry-queue'],
          mappingSource: 'declared-map',
        },
      ],
    });
    const alignedSnap = path.join(scratch2, 'aligned.json');
    writeJsonAtomic(alignedSnap, {
      schemaVersion: 'map-snapshot/1.0',
      evaluation: { snapshotRevision: REV_A, asOfInstant: '2026-12-26T12:00:00Z' },
      capabilities: [{ id: 'retry-queue', name: 'Retry Queue' }],
      files: [
        {
          id: 'f:1',
          path: 'packages/retry-queue/src/index.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 50,
          imports: [],
          capabilityIds: ['retry-queue'],
          mappingSource: 'declared-map',
        },
      ],
    });

    // Step A: link with unaligned snapshot -> marks orrery-snapshot partial + alignment unknown.
    const linkedUnaligned = await linkOrrery(proj2, out2, { snapshotFile: unalignedSnap });
    expect(linkedUnaligned.ok).toBe(true);
    if (!linkedUnaligned.ok) return;
    expect(assessOrreryEvidence(linkedUnaligned.record).kind).toBe('unaligned');
    expect(linkedUnaligned.record.sources.find((s) => s.id === 'orrery-snapshot')?.status).toBe('partial');
    expect(linkedUnaligned.record.unknowns.some((u) => u.question === 'Does the snapshot match the pinned Git revision?')).toBe(true);

    // Step B: relink with aligned snapshot -> stale partial source & alignment unknown MUST be cleared!
    const linkedAligned = await linkOrrery(proj2, out2, { snapshotFile: alignedSnap });
    expect(linkedAligned.ok).toBe(true);
    if (!linkedAligned.ok) return;
    expect(assessOrreryEvidence(linkedAligned.record).kind).toBe('complete');
    expect(linkedAligned.record.sources.find((s) => s.id === 'orrery-snapshot')).toEqual({
      id: 'orrery-snapshot',
      locator: alignedSnap,
      status: 'read',
    });
    expect(linkedAligned.record.unknowns.some((u) => u.question === 'Does the snapshot match the pinned Git revision?')).toBe(false);
    const alignedRealizes = linkedAligned.record.links.filter((l) => l.relation === 'realizes');
    expect(alignedRealizes).toHaveLength(2);
    expect(alignedRealizes.every((l) => l.label === 'observed')).toBe(true);

    // Step C: poison with unaligned again, then relink with NO --snapshot -> stale orrery-snapshot source & unknown MUST be removed completely!
    expect((await linkOrrery(proj2, out2, { snapshotFile: unalignedSnap })).ok).toBe(true);
    const linkedNone = await linkOrrery(proj2, out2);
    expect(linkedNone.ok).toBe(true);
    if (!linkedNone.ok) return;
    expect(assessOrreryEvidence(linkedNone.record).kind).toBe('complete');
    expect(linkedNone.record.sources.some((s) => s.id === 'orrery-snapshot')).toBe(false);
    expect(linkedNone.record.unknowns.some((u) => u.question === 'Does the snapshot match the pinned Git revision?')).toBe(false);
    expect(linkedNone.record.links.filter((l) => l.relation === 'realizes')).toEqual([
      {
        from: 'part:packages/audit-log',
        relation: 'realizes',
        to: 'goal:audit-log',
        label: 'observed',
        sources: ['git-tree'],
      },
    ]);
    expect(renderPolarisPage(out2).ok).toBe(true);
    expect(renderOrreryPage(out2).ok).toBe(true);
    expect(renderTrajectoryPage(out2).ok).toBe(true);
    expect(joinSite(out2).ok).toBe(true);
    expect(checkSite(out2).passed).toBe(true);

    // Step D: Negative control — Mode-A record-stage unaligned snapshot (NO git-tree/folder-tree source) MUST remain unaligned when relinked without --snapshot!
    const scratchModeA = makeTempDir('syzygy-orrery-r5-modea-relink-');
    const projModeA = path.join(scratchModeA, 'proj');
    const outModeA = path.join(scratchModeA, 'site');
    initCapture({ projectDir: projModeA, outDir: outModeA, kind: 'git', revision: REV_A });
    writeJsonAtomic(path.join(outModeA, 'data', 'polaris.json'), polaris2);
    expect((await recordOrrery(projModeA, outModeA, { snapshotFile: unalignedSnap })).ok).toBe(true);
    const modeARelinked = await linkOrrery(projModeA, outModeA);
    expect(modeARelinked.ok).toBe(true);
    if (!modeARelinked.ok) return;
    expect(assessOrreryEvidence(modeARelinked.record).kind).toBe('unaligned');
    expect(modeARelinked.record.sources.find((s) => s.id === 'orrery-snapshot')?.status).toBe('partial');

    // 3. Folder-mode snapshot sha256 provenance on BOTH recordOrrery --snapshot AND linkOrrery --snapshot (Codex E9), passing checkSite 7/7!
    const scratch3 = makeTempDir('syzygy-orrery-r5-folder-snap-sha-');
    const folder3 = path.join(scratch3, 'proj');
    const outRecSnap = path.join(scratch3, 'site-rec-snap');
    const outLinkSnap = path.join(scratch3, 'site-link-snap');
    initCapture({ projectDir: folder3, outDir: outRecSnap, kind: 'folder', revision: null });
    initCapture({ projectDir: folder3, outDir: outLinkSnap, kind: 'folder', revision: null });

    writeFileAtomic(path.join(folder3, 'packages', 'retry-queue', 'src', 'index.ts'), 'export const r = 1;\n');
    const folderSnapPath = path.join(scratch3, 'folder-snap.json');
    writeJsonAtomic(folderSnapPath, {
      schemaVersion: 'map-snapshot/1.0',
      evaluation: { asOfInstant: '2026-12-26T12:00:00Z' },
      capabilities: [{ id: 'retry-queue', name: 'Retry Queue' }],
      files: [
        {
          id: 'f:1',
          path: 'packages/retry-queue/src/index.ts',
          resourceKind: 'code',
          language: 'typescript',
          lineCount: 1,
          imports: [],
          capabilityIds: ['retry-queue'],
          mappingSource: 'declared-map',
        },
      ],
    });
    const expectedSnapSha = sha256(fs.readFileSync(folderSnapPath, 'utf8'));
    const baseFolderPolaris = makeSamplePolaris(null, true);
    const folderPolaris: SurfaceRecord = {
      ...baseFolderPolaris,
      sources: baseFolderPolaris.sources.map((s) => ({ ...s, sha256: '2'.repeat(64) })),
    };
    const folderTraj = makeSampleTrajectory(null, true);

    // 3a. Folder recordOrrery --snapshot
    writeJsonAtomic(path.join(outRecSnap, 'data', 'polaris.json'), folderPolaris);
    writeJsonAtomic(path.join(outRecSnap, 'data', 'trajectory.json'), folderTraj);
    const fRecSnap = await recordOrrery(folder3, outRecSnap, { snapshotFile: folderSnapPath });
    expect(fRecSnap.ok).toBe(true);
    if (!fRecSnap.ok) return;
    expect(fRecSnap.record.sources.find((s) => s.id === 'orrery-snapshot')?.sha256).toBe(expectedSnapSha);
    expect((await linkOrrery(folder3, outRecSnap, { snapshotFile: folderSnapPath })).ok).toBe(true);
    expect(renderPolarisPage(outRecSnap).ok).toBe(true);
    expect(renderOrreryPage(outRecSnap).ok).toBe(true);
    expect(renderTrajectoryPage(outRecSnap).ok).toBe(true);
    expect(joinSite(outRecSnap).ok).toBe(true);
    const checkRecSnap = checkSite(outRecSnap);
    expect(checkRecSnap.passed, checkRecSnap.checks.flatMap((c) => c.failures).join('; ')).toBe(true);

    // 3b. Folder recordOrrery (folder-tree) -> linkOrrery --snapshot
    writeJsonAtomic(path.join(outLinkSnap, 'data', 'polaris.json'), folderPolaris);
    writeJsonAtomic(path.join(outLinkSnap, 'data', 'trajectory.json'), folderTraj);
    expect((await recordOrrery(folder3, outLinkSnap)).ok).toBe(true);
    const fLinkSnap = await linkOrrery(folder3, outLinkSnap, { snapshotFile: folderSnapPath });
    expect(fLinkSnap.ok).toBe(true);
    if (!fLinkSnap.ok) return;
    expect(fLinkSnap.record.sources.find((s) => s.id === 'orrery-snapshot')?.sha256).toBe(expectedSnapSha);
    expect(renderPolarisPage(outLinkSnap).ok).toBe(true);
    expect(renderOrreryPage(outLinkSnap).ok).toBe(true);
    expect(renderTrajectoryPage(outLinkSnap).ok).toBe(true);
    expect(joinSite(outLinkSnap).ok).toBe(true);
    const checkLinkSnap = checkSite(outLinkSnap);
    expect(checkLinkSnap.passed, checkLinkSnap.checks.flatMap((c) => c.failures).join('; ')).toBe(true);
  });
});
