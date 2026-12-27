// Integration tests for `apps/orrery-study/build-study.mjs` offline Check-7 cleanliness,
// parameterized CLI flags (`--snapshot`, `--classifier`, `--out`, `--title`, `--back-href`, `--back-label`),
// Ontological preset isolation, and fail-closed validation.
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

const execFileAsync = promisify(execFile);

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const ORRERY_STUDY_DIR = resolve(REPO_ROOT, 'apps/orrery-study');
const BUILD_SCRIPT = resolve(ORRERY_STUDY_DIR, 'build-study.mjs');
const DIST_APP_JS = resolve(ORRERY_STUDY_DIR, 'dist/app.js');
const DIST_LIVE_HTML = resolve(ORRERY_STUDY_DIR, 'dist/live.html');
const DEFAULT_INDEX_HTML = resolve(ORRERY_STUDY_DIR, 'index.html');

const ALLOWED_XML_NS = new Set(['http://www.w3.org/2000/svg', 'http://www.w3.org/1999/xhtml']);
const MAX_HUMAN_BYTES = 2 * 1024 * 1024;

async function runBuild(args: readonly string[], cwd = ORRERY_STUDY_DIR): Promise<string> {
  const { stdout } = await execFileAsync(process.execPath, [BUILD_SCRIPT, ...args], {
    cwd,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  });
  return stdout;
}

function assertCheck7CleanOfflineHtml(htmlPath: string): string {
  const html = readFileSync(htmlPath, 'utf8');
  const totalBytes = Buffer.byteLength(html, 'utf8');
  expect(totalBytes).toBeLessThan(MAX_HUMAN_BYTES);

  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/giu)];
  expect(scripts.length).toBe(2);

  const execScript = scripts.find((m) => !/type\s*=\s*["']text\/plain["']/iu.test(m[1] ?? ''));
  expect(execScript).toBeDefined();

  for (const [, , body] of scripts) {
    const text = body ?? '';
    expect([...text.matchAll(/\bfetch\s*\(/gu)]).toHaveLength(0);
    expect([...text.matchAll(/\bXMLHttpRequest\b/gu)]).toHaveLength(0);
    expect([...text.matchAll(/\bWebSocket\b/gu)]).toHaveLength(0);
    expect([...text.matchAll(/\bEventSource\b/gu)]).toHaveLength(0);
    expect([...text.matchAll(/\bsendBeacon\b/gu)]).toHaveLength(0);
    expect([...text.matchAll(/\bimport\s*\(/gu)]).toHaveLength(0);
    const urls = [...text.matchAll(/(?:https?|ftp|wss?):\/\/[^\s"'`)<>]+/giu)].map((m) => m[0]);
    const disallowedUrls = urls.filter((u) => !ALLOWED_XML_NS.has(u));
    expect(disallowedUrls).toEqual([]);
    const protoRel = [...text.matchAll(/(?:["'`])\s*(\/\/[^/\s"'`<>\\][^\s"'`<>]*)/gu)].map((m) => m[1]);
    expect(protoRel).toEqual([]);
  }

  return html;
}

interface BootstrapPayload {
  readonly mode: string;
  readonly rawSnapshot: { readonly projectId: string };
  readonly presets: readonly unknown[];
  readonly presetProposals: readonly unknown[];
  readonly timelapse: unknown;
  readonly classifierSpec: { readonly id: string } | null;
  readonly backHref?: string;
  readonly backLabel?: string;
}

function decodeBootstrap(html: string): BootstrapPayload {
  const m = /<script\b[^>]*id="orrery-bootstrap"[^>]*>([\s\S]*?)<\/script>/iu.exec(html);
  expect(m).not.toBeNull();
  const jsonText = gunzipSync(Buffer.from(m![1]!.trim(), 'base64')).toString('utf8');
  return JSON.parse(jsonText) as BootstrapPayload;
}

function makeMinimalSnapshot(projectId = 'butlers-fixture'): Record<string, unknown> {
  return {
    schemaVersion: 'map-snapshot/1.0',
    projectId,
    projectName: 'Butlers Fixture',
    selfObservation: false,
    evaluation: {
      snapshotRevision: 'abc1234deadbeef',
      capturedAt: '2026-12-27T00:00:00Z',
      asOfInstant: '2026-12-27T00:00:00Z',
      sourceLabel: 'git@abc1234',
      freshness: 'fresh',
      gitHistoryFidelity: 'shallow',
    },
    capabilities: [{ id: 'core', name: 'Core', declaredBy: 'openspec/specs/core/spec.md' }],
    files: [
      {
        id: 'f-1',
        path: 'src/main.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 120,
        sizeBytes: 3200,
        commitCount: 5,
        lastCommitDaysAgo: 1,
        hasPairedTest: true,
        testFileCount: 1,
        testLinkage: 'direct-import',
        imports: [],
        capabilityIds: ['core'],
        crateOrGroup: 'src',
      },
      {
        id: 'f-2',
        path: 'src/unclassified.ts',
        resourceKind: 'code',
        language: 'typescript',
        lineCount: 80,
        sizeBytes: 2100,
        commitCount: 2,
        lastCommitDaysAgo: 3,
        hasPairedTest: false,
        testFileCount: 0,
        testLinkage: 'none',
        imports: ['src/main.ts'],
        capabilityIds: [],
        crateOrGroup: 'src',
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

describe('apps/orrery-study/build-study.mjs', () => {
  it('builds a Check-7-clean standalone offline HTML via --out without modifying dist/ or index.html', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'orrery-build-test-'));
    try {
      const distAppMtimeBefore = existsSync(DIST_APP_JS) ? statSync(DIST_APP_JS).mtimeMs : null;
      const distLiveMtimeBefore = existsSync(DIST_LIVE_HTML) ? statSync(DIST_LIVE_HTML).mtimeMs : null;
      const indexMtimeBefore = existsSync(DEFAULT_INDEX_HTML) ? statSync(DEFAULT_INDEX_HTML).mtimeMs : null;

      const outPath = join(tmp, 'nested/orrery/city/index.html');
      const stdout = await runBuild(['--out', outPath]);
      const report = JSON.parse(stdout) as { ok: boolean; under2MiB: boolean; outputs: string[] };
      expect(report.ok).toBe(true);
      expect(report.under2MiB).toBe(true);
      expect(report.outputs).toEqual([outPath]);

      const html = assertCheck7CleanOfflineHtml(outPath);
      const boot = decodeBootstrap(html);
      expect(boot.mode).toBe('offline');
      expect(Array.isArray(boot.presets) && boot.presets.length > 0).toBe(true);
      expect(boot.backHref).toBeUndefined();

      expect(existsSync(DIST_APP_JS) ? statSync(DIST_APP_JS).mtimeMs : null).toBe(distAppMtimeBefore);
      expect(existsSync(DIST_LIVE_HTML) ? statSync(DIST_LIVE_HTML).mtimeMs : null).toBe(distLiveMtimeBefore);
      expect(existsSync(DEFAULT_INDEX_HTML) ? statSync(DEFAULT_INDEX_HTML).mtimeMs : null).toBe(indexMtimeBefore);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('supports custom --snapshot, --title, --back-href, --back-label, and clears Ontological presets/defaults', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'orrery-build-custom-'));
    try {
      const snapPath = join(tmp, 'butlers.json');
      writeFileSync(snapPath, JSON.stringify(makeMinimalSnapshot('butlers')), 'utf8');
      const outPath = join(tmp, 'site/orrery/city/index.html');

      const stdout = await runBuild([
        '--snapshot',
        snapPath,
        '--out',
        outPath,
        '--title',
        'Butlers <City> & "Map"',
        '--back-href',
        '../index.html#orrery',
        '--back-label',
        'Orrery Ledger',
      ]);
      const report = JSON.parse(stdout) as { ok: boolean; under2MiB: boolean };
      expect(report.ok).toBe(true);
      expect(report.under2MiB).toBe(true);

      const html = assertCheck7CleanOfflineHtml(outPath);
      expect(html).toContain('<title>Butlers &lt;City&gt; &amp; &quot;Map&quot;</title>');

      const boot = decodeBootstrap(html);
      expect(boot.mode).toBe('offline');
      expect(boot.rawSnapshot.projectId).toBe('butlers');
      expect(boot.presets).toEqual([]);
      expect(boot.presetProposals).toEqual([]);
      expect(boot.timelapse).toBeNull();
      expect(boot.classifierSpec).toBeNull();
      expect(boot.backHref).toBe('../index.html#orrery');
      expect(boot.backLabel).toBe('Orrery Ledger');
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('enforces classifier bar by default and allows override via --no-enforce-bar', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'orrery-build-cls-'));
    try {
      const snapPath = join(tmp, 'snap.json');
      const clsPath = join(tmp, 'cls.json');
      const outPath = join(tmp, 'out.html');
      writeFileSync(snapPath, JSON.stringify(makeMinimalSnapshot('cls-test')), 'utf8');
      writeFileSync(
        clsPath,
        JSON.stringify({
          schemaVersion: 'orrery-domain-classifier/1.0',
          id: 'partial-classifier',
          name: 'Partial Test Classifier',
          kind: 'deterministic-rules',
          author: 'test-fixture',
          minClassificationBar: 0.9,
          rules: [
            {
              id: 'core-main',
              description: 'Match main.ts only',
              pathPrefix: 'src/main.ts',
              capabilityIds: ['core'],
            },
          ],
        }),
        'utf8',
      );

      await expect(runBuild(['--snapshot', snapPath, '--classifier', clsPath, '--out', outPath])).rejects.toThrow();

      const stdout = await runBuild(['--snapshot', snapPath, '--classifier', clsPath, '--no-enforce-bar', '--out', outPath]);
      const report = JSON.parse(stdout) as { ok: boolean };
      expect(report.ok).toBe(true);
      const html = assertCheck7CleanOfflineHtml(outPath);
      const boot = decodeBootstrap(html);
      expect(boot.classifierSpec?.id).toBe('partial-classifier');
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('rejects unsafe --back-href values fail-closed', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'orrery-build-href-'));
    try {
      const snapPath = join(tmp, 'snap.json');
      writeFileSync(snapPath, JSON.stringify(makeMinimalSnapshot('href-test')), 'utf8');
      const outPath = join(tmp, 'out.html');

      const badHrefs = [
        'javascript:alert(1)',
        'https://example.com/index.html',
        'http://127.0.0.1:4173/',
        '/orrery/index.html',
        '//evil.example/index.html',
        'foo/../bar.html',
        '..',
        '../',
        '../../../../../etc/passwd',
        'index.html?query=1',
        '   ',
      ];
      for (const bad of badHrefs) {
        await expect(runBuild(['--snapshot', snapPath, '--out', outPath, '--back-href', bad])).rejects.toThrow();
      }
      expect(existsSync(outPath)).toBe(false);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('rejects conflicting CLI flag combinations fail-closed', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'orrery-build-flags-'));
    try {
      await expect(runBuild(['--live-only', '--out', join(tmp, 'x.html')])).rejects.toThrow();
      await expect(runBuild(['--timelapse', join(tmp, 't.json'), '--no-timelapse', '--out', join(tmp, 'x.html')])).rejects.toThrow();
      await expect(runBuild(['--classifier', join(tmp, 'c.json'), '--no-classifier', '--out', join(tmp, 'x.html')])).rejects.toThrow();
      await expect(runBuild(['--unknown-flag'])).rejects.toThrow();
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
