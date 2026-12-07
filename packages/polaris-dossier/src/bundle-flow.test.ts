import * as fs from 'node:fs';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { encodeCanonicalJson, FAST_MODE_BANNER } from '@syzygy/polaris-generation-core/live';
import { sha256 } from '@syzygy/support';
import { tempDir } from '@syzygy/test-kit';
import {
  BUNDLE_CONTENT_FORMAT,
  BUNDLE_FAST_BANNER_MARKUP,
  BUNDLE_MANIFEST_FILE,
  BUNDLE_MANIFEST_FORMAT,
  BUNDLE_PROVENANCE_PAGE,
  computeContentDigest,
  computeManifestDigest,
  renderProvenancePage,
  verifyDossierBundle,
  type BundleManifest,
} from './bundle.js';
import { FIGURE_ABLATION_HTML_ATTR, FIGURE_ABLATION_MARKER_FILE } from './benchmark-figure-ablation.js';
import { EXIT, runDossierCli } from './cli.js';
import {
  draft,
  FIXTURE_SCREEN,
  FIXTURE_URL,
  fixtureSources,
  fullFixtureRun,
  LATER,
  makeClone,
  NOW,
  REAL_ROOT,
} from './full-run.testkit.js';
import type { DossierRenderer } from './render.js';
import { RUN_LAYOUT } from './state-directory.js';

// syzygy-5dhm.65 (R13 S3 — portable single-directory bundle with provenance first page):
// end-to-end integration tests over real Git clones and the real multi-page dossier renderer.

let renderer: DossierRenderer;
beforeAll(async () => {
  const mod = pathToFileURL(path.join(REAL_ROOT, 'apps/three-surface-poc/src/polaris-generation/dossier-site.ts')).href;
  renderer = ((await import(mod)) as { renderLocalDossier: DossierRenderer }).renderLocalDossier;
});

type Doc = Record<string, unknown>;

async function runCli(argv: readonly string[], commit: string, now = NOW): Promise<{ readonly exit: number; readonly doc: Doc; readonly stdout: string; readonly stderr: string }> {
  let stdout = '';
  let stderr = '';
  const exit = await runDossierCli(argv, { stdout: (t) => { stdout += t; }, stderr: (t) => { stderr += t; } }, {
    sources: fixtureSources(commit),
    now: () => now,
    loadScreen: async () => FIXTURE_SCREEN,
    renderer,
    waitModeSigned: () => true,
    env: {},
  });
  return { exit, doc: stdout.trim() === '' ? {} : (JSON.parse(stdout) as Doc), stdout, stderr };
}

function listAllFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) out.push(path.relative(root, full).split(path.sep).join('/'));
    }
  };
  walk(root);
  return out;
}

function snapshotTree(root: string): ReadonlyMap<string, string> {
  const snap = new Map<string, string>();
  for (const rel of listAllFiles(root)) {
    snap.set(rel, sha256(fs.readFileSync(path.join(root, rel))));
  }
  return snap;
}

function chmodRecursive(target: string, dirMode: number, fileMode: number): void {
  const stats = fs.lstatSync(target);
  if (stats.isDirectory()) {
    for (const entry of fs.readdirSync(target)) {
      chmodRecursive(path.join(target, entry), dirMode, fileMode);
    }
    fs.chmodSync(target, dirMode);
  } else if (stats.isFile()) {
    fs.chmodSync(target, fileMode);
  }
}

function resignManifest(bundleDir: string, mutate?: (manifest: BundleManifest) => BundleManifest): void {
  const manifestPath = path.join(bundleDir, BUNDLE_MANIFEST_FILE);
  const current = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as BundleManifest;
  const diskPaths = listAllFiles(bundleDir).filter((p) => p !== BUNDLE_MANIFEST_FILE).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const files = diskPaths.map((p) => {
    const buf = fs.readFileSync(path.join(bundleDir, p));
    return { path: p, bytes: buf.byteLength, sha256: sha256(buf) };
  });
  const dossierFiles = files.filter((f) => f.path.startsWith('dossier/'));
  const contentDigest = computeContentDigest(dossierFiles);
  let next: BundleManifest = {
    format: BUNDLE_MANIFEST_FORMAT,
    manifestDigest: '',
    contentDigest,
    provenance: current.provenance,
    files,
  };
  if (mutate !== undefined) next = mutate(next);
  const manifestDigest = computeManifestDigest({
    format: next.format,
    contentDigest: next.contentDigest,
    provenance: next.provenance,
    files: next.files,
  });
  fs.writeFileSync(manifestPath, `${JSON.stringify({ ...next, manifestDigest }, null, 2)}\n`);
}

describe('portable single-directory dossier bundle end-to-end (R13 S3, syzygy-5dhm.65)', () => {
  it('bundles a full reviewed run, opens cleanly after relocating to an unrelated directory with 100% relative links resolving and independently recomputed digests', async () => {
    const dir = tempDir('dossier-bundle-reviewed-');
    const { clone, commit } = makeClone(path.join(dir, 'repo'));
    const stateRoot = path.join(dir, 'state');
    const full = await fullFixtureRun({ clone, commit, stateRoot, renderer });
    expect(full.steps.every((step) => step.exit === 0)).toBe(true);

    const beforeSnap = snapshotTree(full.run);
    const bundleOut = path.join(dir, 'portable-bundle');
    const res = await runCli(['--json', 'bundle', full.run, '--out', bundleOut], commit, LATER);
    expect(res.exit).toBe(EXIT.clean);
    expect(res.doc['outcome']).toBe('bundled');
    expect(res.doc['entryPage']).toBe(BUNDLE_PROVENANCE_PAGE);
    expect(res.doc['manifestFile']).toBe(BUNDLE_MANIFEST_FILE);
    expect(res.doc['linksVerified']).toBeGreaterThan(20);
    expect(res.doc['htmlPages']).toBeGreaterThan(5);

    // Run directory is 100% untouched (zero bytes added or modified)
    expect([...snapshotTree(full.run).entries()]).toEqual([...beforeSnap.entries()]);

    // Copy bundle to an unrelated temp directory and delete original bundle + original run!
    const movedRoot = tempDir('dossier-bundle-relocated-');
    const movedDir = path.join(movedRoot, 'relocated');
    fs.cpSync(bundleOut, movedDir, { recursive: true });
    fs.rmSync(bundleOut, { recursive: true, force: true });
    fs.rmSync(full.run, { recursive: true, force: true });

    // Standalone verifier succeeds from the relocated directory
    const verified = verifyDossierBundle(movedDir);
    expect(verified.ok).toBe(true);
    if (!verified.ok) return;
    expect(verified.contentDigest).toBe(res.doc['contentDigest']);
    expect(verified.manifestDigest).toBe(res.doc['manifestDigest']);
    expect(verified.filesVerified).toBe(res.doc['files']);
    expect(verified.htmlFilesChecked).toBe(res.doc['htmlPages']);
    expect(verified.linksChecked).toBe(res.doc['linksVerified']);
    expect(verified.linksChecked).toBeGreaterThan(20);
    expect(verified.fragmentsChecked).toBeGreaterThan(0);
    expect(verified.provenance.reviewState.status).toBe('reviewed');
    expect(verified.provenance.commit).toBe(commit);
    expect(verified.provenance.declaredProvider.provider).toBe('anthropic');
    expect(verified.provenance.sourcePolicy.policyId).toBe('fixture-public-source');
    expect(verified.provenance.sourcePolicy.policyVersion).toBe('1');
    expect(verified.provenance.sourcePolicy.sha256).toMatch(/^[0-9a-f]{64}$/u);

    // Independently recompute every file SHA-256, contentDigest, and manifestDigest directly from disk
    const manifest = JSON.parse(fs.readFileSync(path.join(movedDir, BUNDLE_MANIFEST_FILE), 'utf8')) as BundleManifest;
    const allDiskFiles = listAllFiles(movedDir).filter((p) => p !== BUNDLE_MANIFEST_FILE);
    expect(allDiskFiles).toEqual(manifest.files.map((f) => f.path));
    for (const entry of manifest.files) {
      const bytes = fs.readFileSync(path.join(movedDir, entry.path));
      expect(bytes.byteLength).toBe(entry.bytes);
      expect(sha256(bytes)).toBe(entry.sha256);
    }
    const recomputedContent = sha256(encodeCanonicalJson(
      { format: BUNDLE_CONTENT_FORMAT, files: manifest.files.filter((f) => f.path.startsWith('dossier/')) },
      { maxBytes: 16 * 1024 * 1024, maxNodes: 500_000, maxDepth: 16 },
    ));
    expect(recomputedContent).toBe(manifest.contentDigest);
    const recomputedManifest = sha256(encodeCanonicalJson(
      { format: BUNDLE_MANIFEST_FORMAT, contentDigest: manifest.contentDigest, provenance: manifest.provenance, files: manifest.files },
      { maxBytes: 16 * 1024 * 1024, maxNodes: 500_000, maxDepth: 16 },
    ));
    expect(recomputedManifest).toBe(manifest.manifestDigest);

    // Zero <script> tags across 100% of bundled HTML files (denominator asserted)
    const htmlFiles = allDiskFiles.filter((p) => p.endsWith('.html'));
    expect(htmlFiles.length).toBe(verified.htmlFilesChecked);
    for (const rel of htmlFiles) {
      const html = fs.readFileSync(path.join(movedDir, rel), 'utf8');
      expect(html, `${rel} must have zero <script>`).not.toMatch(/<script\b/iu);
    }

    // Provenance first page carries all required fields
    const provHtml = fs.readFileSync(path.join(movedDir, BUNDLE_PROVENANCE_PAGE), 'utf8');
    expect(provHtml).toContain(commit);
    expect(provHtml).toContain(manifest.provenance.date);
    expect(provHtml).toContain(manifest.provenance.reviewState.summary);
    expect(provHtml).toContain(manifest.provenance.declaredProvider.provider);
    expect(provHtml).toContain(manifest.provenance.sourcePolicy.policyVersion);
    expect(provHtml).toContain(manifest.provenance.sourcePolicy.sha256);
    expect(provHtml).toContain(`sha256:${manifest.contentDigest}`);
    expect(provHtml).not.toContain(FAST_MODE_BANNER);

    // B2: Re-signed non-fast bundle whose provenance.reviewState is internally consistent but disagrees with dossier/machine.json -> refused
    const falsifiedReviewDir = path.join(movedRoot, 'falsified-review-state');
    fs.cpSync(movedDir, falsifiedReviewDir, { recursive: true });
    const fakeReviewState = {
      status: 'unreviewed' as const,
      label: 'Unknown' as const,
      summary: 'Not reviewed (no fidelity review or rendered-design review counted at render; Unknown)',
      fidelity: { counts: false, text: 'Fidelity review: none counts, 0 not counted', label: 'Unknown' as const },
      design: { counts: false, text: 'Rendered-design review: none counts, 0 not counted', label: 'Unknown' as const },
    };
    resignManifest(falsifiedReviewDir, (m) => ({
      ...m,
      provenance: { ...m.provenance, reviewState: fakeReviewState },
    }));
    const forgedM = JSON.parse(fs.readFileSync(path.join(falsifiedReviewDir, BUNDLE_MANIFEST_FILE), 'utf8')) as BundleManifest;
    const forgedRelSet = new Set(forgedM.files.filter((f) => f.path.startsWith('dossier/')).map((f) => f.path.slice('dossier/'.length)));
    fs.writeFileSync(
      path.join(falsifiedReviewDir, BUNDLE_PROVENANCE_PAGE),
      renderProvenancePage(forgedM.provenance, forgedM.contentDigest, forgedRelSet),
    );
    resignManifest(falsifiedReviewDir, (cur) => ({ ...cur, provenance: forgedM.provenance }));
    const forgedV = verifyDossierBundle(falsifiedReviewDir);
    expect(forgedV.ok).toBe(false);
    if (!forgedV.ok) expect(forgedV.reason).toContain('reviewStatus disagrees');
  });

  it('carries the fast-draft banner into the provenance first page and 100% of bundled HTML pages and verifies after relocation', async () => {
    const dir = tempDir('dossier-bundle-fast-');
    const { clone, commit } = makeClone(path.join(dir, 'repo'));
    const stateRoot = path.join(dir, 'state');
    const configFile = path.join(dir, 'run-config.json');
    fs.writeFileSync(configFile, JSON.stringify({
      operator: 'Tzeusy', agentTool: 'claude-code', agentToolVersion: '2.1.0', agentProvider: 'anthropic',
      model: 'claude-opus-5-5', deadline: 'PT1H', agentTokenBudget: 100_000, maxRepairCycles: 3, maxQuestions: 2,
      audience: 'an operator', operatorIsOwner: true,
    }));

    const init = await runCli(['--json', 'init', clone, '--visibility', 'public', '--url', FIXTURE_URL, '--config', configFile, '--state-root', stateRoot, '--fast'], commit, NOW);
    expect(init.exit).toBe(EXIT.clean);
    const run = String(init.doc['run']);
    expect((await runCli(['--json', 'brief', run], commit, NOW)).exit).toBe(EXIT.clean);

    fs.mkdirSync(path.join(run, RUN_LAYOUT.drafts), { recursive: true });
    fs.writeFileSync(path.join(run, RUN_LAYOUT.drafts, 'next.json'), `${JSON.stringify(draft(commit), null, 2)}\n`);
    expect((await runCli(['--json', 'check', run], commit, LATER)).exit).toBe(EXIT.clean);
    expect((await runCli(['--json', 'render', run], commit, LATER)).exit).toBe(EXIT.clean);

    const bundleOut = path.join(dir, 'fast-bundle');
    const bundled = await runCli(['--json', 'bundle', run, '--out', bundleOut], commit, LATER);
    expect(bundled.exit).toBe(EXIT.clean);
    expect(bundled.doc['fast']).toBe(true);

    const movedDir = path.join(tempDir('dossier-bundle-fast-moved-'), 'moved');
    fs.cpSync(bundleOut, movedDir, { recursive: true });
    const verified = verifyDossierBundle(movedDir);
    expect(verified.ok).toBe(true);
    if (!verified.ok) return;
    expect(verified.provenance.fastMode).toBe(true);
    expect(verified.provenance.fastBanner).toBe(FAST_MODE_BANNER);
    expect(verified.provenance.reviewState.status).toBe('fast-draft-unreviewed');

    const htmlFiles = listAllFiles(movedDir).filter((p) => p.endsWith('.html'));
    expect(htmlFiles.length).toBeGreaterThan(5);
    expect(htmlFiles).toContain(BUNDLE_PROVENANCE_PAGE);
    let withBanner = 0;
    for (const rel of htmlFiles) {
      const html = fs.readFileSync(path.join(movedDir, rel), 'utf8');
      expect(html, `${rel} missing fast banner`).toContain(BUNDLE_FAST_BANNER_MARKUP);
      expect(html, `${rel} must have zero <script>`).not.toMatch(/<script\b/iu);
      withBanner += 1;
    }
    expect(withBanner).toBe(htmlFiles.length);
  });

  it('succeeds on a read-only run directory without writing any bytes into it', async () => {
    const dir = tempDir('dossier-bundle-readonly-');
    const { clone, commit } = makeClone(path.join(dir, 'repo'));
    const stateRoot = path.join(dir, 'state');
    const full = await fullFixtureRun({ clone, commit, stateRoot, renderer });

    const beforeSnap = snapshotTree(full.run);
    chmodRecursive(full.run, 0o555, 0o444);
    try {
      const outDir = path.join(dir, 'ro-bundle');
      const res = await runCli(['--json', 'bundle', full.run, '--out', outDir], commit, LATER);
      expect(res.exit).toBe(EXIT.clean);
      expect(verifyDossierBundle(outDir).ok).toBe(true);
    } finally {
      chmodRecursive(full.run, 0o700, 0o600);
    }
    expect([...snapshotTree(full.run).entries()]).toEqual([...beforeSnap.entries()]);
  });

  it('catches every post-export tampering class (modified file, missing file, extra file, empty dir, symlink, manifest tamper, broken/external link, stripped fast banner)', async () => {
    const dir = tempDir('dossier-bundle-tamper-');
    const { clone, commit } = makeClone(path.join(dir, 'repo'));
    const stateRoot = path.join(dir, 'state');
    const configFile = path.join(dir, 'run-config.json');
    fs.writeFileSync(configFile, JSON.stringify({
      operator: 'Tzeusy', agentTool: 'claude-code', agentToolVersion: '2.1.0', agentProvider: 'anthropic',
      model: 'claude-opus-5-5', deadline: 'PT1H', agentTokenBudget: 100_000, maxRepairCycles: 3, maxQuestions: 2,
      audience: 'an operator', operatorIsOwner: true,
    }));

    const init = await runCli(['--json', 'init', clone, '--visibility', 'public', '--url', FIXTURE_URL, '--config', configFile, '--state-root', stateRoot, '--fast'], commit, NOW);
    const run = String(init.doc['run']);
    await runCli(['--json', 'brief', run], commit, NOW);
    fs.mkdirSync(path.join(run, RUN_LAYOUT.drafts), { recursive: true });
    fs.writeFileSync(path.join(run, RUN_LAYOUT.drafts, 'next.json'), `${JSON.stringify(draft(commit), null, 2)}\n`);
    await runCli(['--json', 'check', run], commit, LATER);
    await runCli(['--json', 'render', run], commit, LATER);

    const cleanBundle = path.join(dir, 'clean');
    const bundled = await runCli(['--json', 'bundle', run, '--out', cleanBundle], commit, LATER);
    expect(bundled.exit).toBe(EXIT.clean);

    const copyClean = (name: string): string => {
      const dst = path.join(dir, name);
      fs.cpSync(cleanBundle, dst, { recursive: true });
      return dst;
    };

    // 1. Modified HTML file
    {
      const b = copyClean('t-modified');
      fs.appendFileSync(path.join(b, 'dossier', 'index.html'), ' ');
      const v = verifyDossierBundle(b);
      expect(v.ok).toBe(false);
    }

    // 2. Deleted file
    {
      const b = copyClean('t-deleted');
      fs.unlinkSync(path.join(b, 'dossier', 'review.html'));
      const v = verifyDossierBundle(b);
      expect(v.ok).toBe(false);
    }

    // 3. Extra unmanifested file
    {
      const b = copyClean('t-extra');
      fs.writeFileSync(path.join(b, 'dossier', 'stray.txt'), 'unexpected');
      const v = verifyDossierBundle(b);
      expect(v.ok).toBe(false);
    }

    // 4. Empty stray directory
    {
      const b = copyClean('t-empty-dir');
      fs.mkdirSync(path.join(b, 'dossier', 'stray-dir'));
      const v = verifyDossierBundle(b);
      expect(v.ok).toBe(false);
    }

    // 5. Injected symlink
    {
      const b = copyClean('t-symlink');
      fs.symlinkSync(path.join(b, 'index.html'), path.join(b, 'dossier', 'link.html'));
      const v = verifyDossierBundle(b);
      expect(v.ok).toBe(false);
    }

    // 6. Tampered manifestDigest
    {
      const b = copyClean('t-manifest');
      const p = path.join(b, BUNDLE_MANIFEST_FILE);
      const m = JSON.parse(fs.readFileSync(p, 'utf8')) as Record<string, unknown>;
      m['manifestDigest'] = '0'.repeat(64);
      fs.writeFileSync(p, `${JSON.stringify(m, null, 2)}\n`);
      const v = verifyDossierBundle(b);
      expect(v.ok).toBe(false);
    }

    // 7. Re-signed manifest with broken link injected into dossier/index.html
    {
      const b = copyClean('t-broken-link');
      const p = path.join(b, 'dossier', 'index.html');
      fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace('</body>', '<a href="does-not-exist.html">broken</a></body>'));
      resignManifest(b);
      // Update contentDigest displayed in index.html? Even if someone updates index.html + resigns, auditBundleLinks catches it!
      const manifest = JSON.parse(fs.readFileSync(path.join(b, BUNDLE_MANIFEST_FILE), 'utf8')) as BundleManifest;
      const oldDigest = (bundled.doc['contentDigest'] as string);
      const idxPath = path.join(b, BUNDLE_PROVENANCE_PAGE);
      fs.writeFileSync(idxPath, fs.readFileSync(idxPath, 'utf8').replace(oldDigest, manifest.contentDigest));
      resignManifest(b);
      const v = verifyDossierBundle(b);
      expect(v.ok).toBe(false);
      if (!v.ok) expect(v.reason).toContain('link audit failed');
    }

    // 8. Re-signed manifest with stripped fast-draft banner on a bundled HTML page
    {
      const b = copyClean('t-stripped-banner');
      const p = path.join(b, 'dossier', 'review.html');
      fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(BUNDLE_FAST_BANNER_MARKUP, ''));
      resignManifest(b);
      const manifest = JSON.parse(fs.readFileSync(path.join(b, BUNDLE_MANIFEST_FILE), 'utf8')) as BundleManifest;
      const oldDigest = (bundled.doc['contentDigest'] as string);
      const idxPath = path.join(b, BUNDLE_PROVENANCE_PAGE);
      fs.writeFileSync(idxPath, fs.readFileSync(idxPath, 'utf8').replace(oldDigest, manifest.contentDigest));
      resignManifest(b);
      const v = verifyDossierBundle(b);
      expect(v.ok).toBe(false);
      if (!v.ok) expect(v.reason).toContain('unreviewed-draft banner');
    }

    // 9. Re-signed manifest flipping fastMode to false while dossier/machine.json still has fastMode
    {
      const b = copyClean('t-flip-fast');
      resignManifest(b, (m) => ({
        ...m,
        provenance: {
          ...m.provenance,
          fastMode: false,
          fastBanner: null,
          reviewState: { ...m.provenance.reviewState, status: 'unreviewed' },
        },
      }));
      const v = verifyDossierBundle(b);
      expect(v.ok).toBe(false);
    }

    // 10. B2: Re-signed manifest with unsupported extension (.svg, .xhtml, .htm) under dossier/ -> refused
    for (const badExt of ['payload.svg', 'payload.xhtml', 'payload.htm']) {
      const b = copyClean(`t-ext-${badExt}`);
      fs.writeFileSync(path.join(b, 'dossier', badExt), '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
      resignManifest(b);
      const v = verifyDossierBundle(b);
      expect(v.ok, `${badExt} must be refused`).toBe(false);
    }

    // 11. B2: Re-signed manifest missing dossier/index.html -> refused
    {
      const b = copyClean('t-no-dossier-index');
      fs.unlinkSync(path.join(b, 'dossier', 'index.html'));
      resignManifest(b);
      const m = JSON.parse(fs.readFileSync(path.join(b, BUNDLE_MANIFEST_FILE), 'utf8')) as BundleManifest;
      const relSet = new Set(m.files.filter((f) => f.path.startsWith('dossier/')).map((f) => f.path.slice('dossier/'.length)));
      fs.writeFileSync(path.join(b, BUNDLE_PROVENANCE_PAGE), renderProvenancePage(m.provenance, m.contentDigest, relSet));
      resignManifest(b);
      const v = verifyDossierBundle(b);
      expect(v.ok).toBe(false);
      if (!v.ok) expect(v.reason).toContain('dossier/index.html');
    }

    // 12. B2: Re-signed manifest containing figure-ablation marker file or no-figures HTML -> refused
    {
      const b = copyClean('t-ablation-file');
      fs.writeFileSync(path.join(b, 'dossier', FIGURE_ABLATION_MARKER_FILE), '{"variant":"no-figures"}\n');
      resignManifest(b);
      expect(verifyDossierBundle(b).ok).toBe(false);
    }
    {
      const b = copyClean('t-ablation-html');
      const p = path.join(b, 'dossier', 'review.html');
      fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace('<main ', `<main ${FIGURE_ABLATION_HTML_ATTR} `));
      resignManifest(b);
      const m = JSON.parse(fs.readFileSync(path.join(b, BUNDLE_MANIFEST_FILE), 'utf8')) as BundleManifest;
      const relSet = new Set(m.files.filter((f) => f.path.startsWith('dossier/')).map((f) => f.path.slice('dossier/'.length)));
      fs.writeFileSync(path.join(b, BUNDLE_PROVENANCE_PAGE), renderProvenancePage(m.provenance, m.contentDigest, relSet));
      resignManifest(b);
      const v = verifyDossierBundle(b);
      expect(v.ok).toBe(false);
      if (!v.ok) expect(v.reason).toContain('figure-ablation');
    }

    // 13. B2: Re-signed manifest with falsified provenance.title or wrong machine.json format -> refused
    {
      const b = copyClean('t-falsified-title');
      resignManifest(b, (m) => ({
        ...m,
        provenance: { ...m.provenance, title: 'Falsified Title' },
      }));
      const m = JSON.parse(fs.readFileSync(path.join(b, BUNDLE_MANIFEST_FILE), 'utf8')) as BundleManifest;
      const relSet = new Set(m.files.filter((f) => f.path.startsWith('dossier/')).map((f) => f.path.slice('dossier/'.length)));
      fs.writeFileSync(path.join(b, BUNDLE_PROVENANCE_PAGE), renderProvenancePage(m.provenance, m.contentDigest, relSet));
      resignManifest(b, (cur) => ({ ...cur, provenance: m.provenance }));
      const v = verifyDossierBundle(b);
      expect(v.ok).toBe(false);
      if (!v.ok) expect(v.reason).toContain('title disagrees');
    }
    {
      const b = copyClean('t-bad-machine-format');
      const mp = path.join(b, 'dossier', 'machine.json');
      const mo = JSON.parse(fs.readFileSync(mp, 'utf8')) as Record<string, unknown>;
      mo['format'] = 'wrong-format/1';
      fs.writeFileSync(mp, `${JSON.stringify(mo, null, 2)}\n`);
      resignManifest(b);
      const m = JSON.parse(fs.readFileSync(path.join(b, BUNDLE_MANIFEST_FILE), 'utf8')) as BundleManifest;
      const relSet = new Set(m.files.filter((f) => f.path.startsWith('dossier/')).map((f) => f.path.slice('dossier/'.length)));
      fs.writeFileSync(path.join(b, BUNDLE_PROVENANCE_PAGE), renderProvenancePage(m.provenance, m.contentDigest, relSet));
      resignManifest(b);
      const v = verifyDossierBundle(b);
      expect(v.ok).toBe(false);
      if (!v.ok) expect(v.reason).toContain('polaris-dossier-local-machine-view/1');
    }

    // 14. P3: Re-signed bundle where index.html is altered while keeping substrings & valid CSP -> refused
    {
      const b = copyClean('t-altered-provenance-html');
      const idxPath = path.join(b, BUNDLE_PROVENANCE_PAGE);
      fs.writeFileSync(idxPath, fs.readFileSync(idxPath, 'utf8').replace('</main>', '<p>Injected claim</p></main>'));
      resignManifest(b);
      const v = verifyDossierBundle(b);
      expect(v.ok).toBe(false);
      if (!v.ok) expect(v.reason).toContain('deterministic rendering');
    }

    // 15. B2: Re-signed bundle with internally contradictory provenance.reviewState -> refused by validateProvenance
    {
      const b = copyClean('t-contradictory-review-state');
      resignManifest(b, (m) => ({
        ...m,
        provenance: {
          ...m.provenance,
          reviewState: {
            ...m.provenance.reviewState,
            label: 'Inferred',
          },
        },
      }));
      const v = verifyDossierBundle(b);
      expect(v.ok).toBe(false);
      if (!v.ok) expect(v.reason).toContain('internally inconsistent');
    }
  });
});
