import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  encodeCanonicalJson,
  FAST_MODE_BANNER,
  PAGE_SINK_CONTRACT,
  pageSinkCspFinding,
  pageSinkScriptFinding,
  scanHtmlLinkStructure,
} from '@syzygy/polaris-generation-core/live';
import { sha256 } from '@syzygy/support';
import { tempDir } from '@syzygy/test-kit';
import {
  auditBundleLinks,
  BUNDLE_CONTENT_FORMAT,
  BUNDLE_CSP_META,
  BUNDLE_FAST_BANNER_MARKUP,
  BUNDLE_MANIFEST_FILE,
  BUNDLE_MANIFEST_FORMAT,
  BUNDLE_PROVENANCE_PAGE,
  bundleRun,
  computeContentDigest,
  computeManifestDigest,
  renderProvenancePage,
  verifyDossierBundle,
  type BundleFileEntry,
  type BundleProvenance,
} from './bundle.js';
import { EXIT, runDossierCli } from './cli.js';
import { FIGURE_ABLATION_MARKER_FILE } from './benchmark-figure-ablation.js';
import { declaredSubjectFixture, FIXTURE_POLICY, FIXTURE_SCREEN, fixtureSources, NOW, PLANTED_SECRET } from './full-run.testkit.js';
import { parseRunConfig } from './run-config.js';
import { encodeRunRecord, NO_WORK_ITEM_REASON, type RunSubject } from './run-record.js';
import { RUN_LAYOUT } from './state-directory.js';

const COMMIT = '498ecd0d6d007db11ddb3aea9428552598a78622';
const PINNED_AT = '2026-10-07T10:00:00.000Z';
const RENDERED_AT = '2026-10-07T12:01:00.000Z';
const POLICY_SHA = 'a'.repeat(64);
const POLICY_COMMIT = 'b'.repeat(40);

function sampleProvenance(overrides: Partial<BundleProvenance> = {}): BundleProvenance {
  return {
    title: 'Kestrel Dossier',
    repository: { url: 'github.com/example/kestrel', repositoryId: 'example-kestrel', role: 'observed-source' },
    commit: COMMIT,
    revisionLabel: 'v1.0.0',
    date: RENDERED_AT,
    dateBasis: 'render-step',
    pinnedAt: PINNED_AT,
    siteNumber: 0,
    fastMode: false,
    fastBanner: null,
    reviewState: {
      status: 'reviewed',
      summary: 'Reviewed (fidelity review and rendered-design review counted at render; verdicts are Inferred)',
      label: 'Inferred',
      fidelity: { counts: true, text: 'Fidelity review: one counts, bound to packet 0000; its verdict, ready, is the review session\'s.', label: 'Inferred' },
      design: { counts: true, text: 'Rendered-design review: one counts, bound to packet 1111; its verdict, ready, is the review session\'s.', label: 'Inferred' },
    },
    declaredProvider: {
      provider: 'anthropic',
      agentTool: 'claude-code',
      agentToolVersion: '2.1.0',
      model: 'claude-opus-5-5',
      label: 'Inferred',
    },
    sourcePolicy: {
      policyId: 'fixture-public-source',
      policyVersion: '1',
      sha256: POLICY_SHA,
      path: '.syzygy/governance/policies/POLARIS-DOSSIER-SCREENING-POLICY-V6.json',
      commit: POLICY_COMMIT,
      label: 'Inferred',
    },
    tailnetExposure: 'none',
    ...overrides,
  };
}

function minimalHtml(body: string, title = 'Page', fast = false): string {
  const banner = fast ? BUNDLE_FAST_BANNER_MARKUP : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${BUNDLE_CSP_META}<title>${title}</title><style>body{margin:0}</style></head><body>${banner}<main id="content">${body}</main></body></html>`;
}

function makeSyntheticRun(options: {
  readonly fast?: boolean;
  readonly reviewKind?: 'reviewed' | 'fidelity-only' | 'design-only' | 'unreviewed';
  readonly includeSteps?: boolean;
  readonly includeBrief?: boolean;
  readonly title?: string;
} = {}): { readonly root: string; readonly runDir: string; readonly cloneDir: string; readonly siteDir: string } {
  const root = tempDir('dossier-bundle-unit-');
  const cloneDir = path.join(root, 'clone');
  const runDir = path.join(root, 'run-0123456789abcdef0123456789abcdef');
  const siteDir = path.join(runDir, RUN_LAYOUT.site, '0');
  fs.mkdirSync(cloneDir, { recursive: true });
  fs.mkdirSync(path.join(siteDir, 'sources'), { recursive: true });

  const parsed = parseRunConfig(JSON.stringify({
    operator: 'Tzeusy',
    agentTool: 'claude-code',
    agentToolVersion: '2.1.0',
    agentProvider: 'anthropic',
    model: 'claude-opus-5-5',
    deadline: 'PT1H',
    agentTokenBudget: 100_000,
    maxRepairCycles: 2,
    maxQuestions: 2,
    audience: 'an operator',
    operatorIsOwner: true,
  }));
  if (!parsed.ok) throw new Error('bad fixture config');

  const subject: RunSubject = {
    repository: { url: 'github.com/redis/redis', repositoryId: 'redis-redis', role: 'observed-source' },
    clone: { path: cloneDir, declaredBy: 'operator', label: 'Inferred', use: 'read' },
    pinnedRevision: { commit: COMMIT, label: '8.10.2', pinnedAt: PINNED_AT },
    ...declaredSubjectFixture(FIXTURE_POLICY),
    governed: { kind: 'non-governed', because: ['synthetic fixture'] },
    workItem: { identity: null, reason: NO_WORK_ITEM_REASON },
  };
  const fast = options.fast === true;
  fs.writeFileSync(path.join(runDir, RUN_LAYOUT.config), encodeRunRecord(parsed.config, subject, fast ? { fast: true } : undefined));

  if (options.includeBrief !== false) {
    fs.writeFileSync(path.join(runDir, RUN_LAYOUT.briefRecord), JSON.stringify({
      format: 'polaris-dossier-brief/1',
      issuedAt: PINNED_AT,
      ...(fast ? { fast: true } : {}),
    }, null, 2));
  }

  if (options.includeSteps !== false) {
    fs.writeFileSync(
      path.join(runDir, RUN_LAYOUT.steps),
      `${JSON.stringify({ step: 'render', at: RENDERED_AT, outcome: 'rendered', site: 'site/0', draftRevision: 0 })}\n`,
    );
  }

  const kind = fast ? 'unreviewed' : (options.reviewKind ?? 'reviewed');
  const fidelityCounts = kind === 'reviewed' || kind === 'fidelity-only';
  const designCounts = kind === 'reviewed' || kind === 'design-only';
  const reviewStatus = [
    fidelityCounts
      ? { id: 'review-status/fidelity', text: 'Fidelity review: one counts, bound to packet 0000; its verdict, ready, is the review session\'s.', label: 'Inferred' }
      : { id: 'review-status/fidelity', text: fast ? 'Fidelity review: none counts (fast mode).' : 'Fidelity review: none counts (not reviewed).', label: 'Unknown' },
    designCounts
      ? { id: 'review-status/design', text: 'Rendered-design review: one counts, bound to packet 1111; its verdict, ready, is the review session\'s.', label: 'Inferred' }
      : { id: 'review-status/design', text: fast ? 'Rendered-design review: none counts (fast mode).' : 'Rendered-design review: none counts (not reviewed).', label: 'Unknown' },
  ];

  const machine: Record<string, unknown> = {
    format: 'polaris-dossier-local-machine-view/1',
    title: options.title ?? 'Kestrel',
    ...(fast ? { fastMode: true, fastBanner: FAST_MODE_BANNER } : {}),
    reviewStatus,
  };
  fs.writeFileSync(path.join(siteDir, 'machine.json'), `${JSON.stringify(machine, null, 2)}\n`);
  fs.writeFileSync(
    path.join(siteDir, 'index.html'),
    minimalHtml(
      '<h1 id="top">Kestrel</h1><p><a href="sources/src.html#L1">Cite</a> · <a href="review.html">Review</a></p>'
      + '<svg viewBox="0 0 10 10"><defs><marker id="arrow-0"></marker></defs><path d="M0 0 L5 5" marker-end="url(#arrow-0)"/></svg>',
      'Kestrel',
      fast,
    ),
  );
  fs.writeFileSync(
    path.join(siteDir, 'review.html'),
    minimalHtml('<h1 id="review">Review</h1><p><a href="index.html#top">Overview</a></p>', 'Review', fast),
  );
  fs.writeFileSync(
    path.join(siteDir, 'sources', 'src.html'),
    minimalHtml('<span id="L1">line 1</span><a href="../index.html#content">Back</a>', 'Source', fast),
  );

  return { root, runDir, cloneDir, siteDir };
}

describe('non-circular bundle digest computation (R13 S3)', () => {
  it('computes deterministic canonical contentDigest and manifestDigest independently of input order', () => {
    const a: BundleFileEntry = { path: 'dossier/a.html', bytes: 10, sha256: '1'.repeat(64) };
    const b: BundleFileEntry = { path: 'dossier/b.html', bytes: 20, sha256: '2'.repeat(64) };
    const d1 = computeContentDigest([b, a]);
    const d2 = computeContentDigest([a, b]);
    expect(d1).toBe(d2);

    const expectedContent = sha256(encodeCanonicalJson({ format: BUNDLE_CONTENT_FORMAT, files: [a, b] }, { maxBytes: 1_000_000, maxNodes: 10_000, maxDepth: 16 }));
    expect(d1).toBe(expectedContent);

    const prov = sampleProvenance();
    const indexEntry: BundleFileEntry = { path: BUNDLE_PROVENANCE_PAGE, bytes: 100, sha256: '3'.repeat(64) };
    const payload = { format: BUNDLE_MANIFEST_FORMAT, contentDigest: d1, provenance: prov, files: [a, b, indexEntry] };
    const m1 = computeManifestDigest(payload);
    const m2 = computeManifestDigest({ ...payload, provenance: { ...prov, commit: 'f'.repeat(40) } });
    expect(m1).toMatch(/^[0-9a-f]{64}$/u);
    expect(m1).not.toBe(m2);
  });

  it('refuses non-dossier paths or duplicate paths in computeContentDigest', () => {
    expect(() => computeContentDigest([{ path: 'index.html', bytes: 1, sha256: '1'.repeat(64) }])).toThrow(/dossier\//u);
    const e: BundleFileEntry = { path: 'dossier/a.html', bytes: 1, sha256: '1'.repeat(64) };
    expect(() => computeContentDigest([e, e])).toThrow(/duplicate/u);
  });
});

describe('provenance first page rendering (R13 S3)', () => {
  it('renders required provenance fields, strict CSP, zero scripts, print & reduced-motion CSS, and only existing dossier links', () => {
    const prov = sampleProvenance({ title: 'Kestrel <Engine> & "Core"' });
    const contentDigest = 'c'.repeat(64);
    const html = renderProvenancePage(prov, contentDigest, new Set(['index.html', 'review.html']));

    expect(pageSinkCspFinding(html)).toBeNull();
    expect(pageSinkScriptFinding(html, PAGE_SINK_CONTRACT)).toBeNull();
    expect(html).not.toMatch(/<script\b/iu);
    expect(html).toContain(COMMIT);
    expect(html).toContain(RENDERED_AT);
    expect(html).toContain(PINNED_AT);
    expect(html).toContain(prov.reviewState.summary);
    expect(html).toContain('anthropic');
    expect(html).toContain('fixture-public-source');
    expect(html).toContain(POLICY_SHA);
    expect(html).toContain(`sha256:${contentDigest}`);
    expect(html).toContain('Kestrel &lt;Engine&gt; &amp; &quot;Core&quot;');
    expect(html).not.toContain('<Engine>');
    expect(html).toContain('@media print{');
    expect(html).toContain('color-scheme:light');
    expect(html).toContain('@media (prefers-reduced-motion:reduce){');
    expect(html).toContain('href="dossier/index.html"');
    expect(html).toContain('href="dossier/review.html"');
    expect(html).toContain(`href="${BUNDLE_MANIFEST_FILE}"`);
    // Absent optional pages are not linked
    expect(html).not.toContain('href="dossier/contents.html"');
    expect(html).not.toContain('href="dossier/appendix.html"');
    expect(html).not.toContain(FAST_MODE_BANNER);
    expect(html).not.toContain('data-fast-mode');
  });

  it('carries exact FAST_MODE_BANNER and data-fast-mode on fast drafts', () => {
    const prov = sampleProvenance({
      fastMode: true,
      fastBanner: FAST_MODE_BANNER,
      reviewState: {
        status: 'fast-draft-unreviewed',
        summary: 'Unreviewed fast draft (0 independent inventory, 0 fidelity review, 0 rendered-design review)',
        label: 'Unknown',
        fidelity: { counts: false, text: 'Fidelity review: none counts (fast mode).', label: 'Unknown' },
        design: { counts: false, text: 'Rendered-design review: none counts (fast mode).', label: 'Unknown' },
      },
    });
    const html = renderProvenancePage(prov, 'd'.repeat(64), new Set(['index.html']));
    expect(html).toContain(BUNDLE_FAST_BANNER_MARKUP);
    expect(html).toContain('data-fast-mode="true"');
    expect(html).toContain('data-review-status="fast-draft-unreviewed"');
  });
});

describe('relative-link and fragment auditor (R13 S3)', () => {
  it('verifies all relative links, cross-directory links, fragments, and SVG url(#id) references with exact denominators', () => {
    const files = new Map<string, string>([
      ['index.html', minimalHtml('<a href="dossier/index.html#top">Dossier</a><a href="bundle-manifest.json">Manifest</a>')],
      ['dossier/index.html', minimalHtml('<h1 id="top">Top</h1><a href="sub/p.html#sec">Sub</a><svg><marker id="m1"></marker><path marker-end="url(#m1)"/></svg>')],
      ['dossier/sub/p.html', minimalHtml('<section id="sec"><a href="../index.html#top">Up</a><a href="#sec">Self</a></section>')],
    ]);
    const audit = auditBundleLinks(files, [BUNDLE_MANIFEST_FILE]);
    expect(audit).toEqual({ ok: true, htmlFilesChecked: 3, linksChecked: 6, fragmentsChecked: 5 });
  });

  it.each([
    ['root-relative path', '<a href="/dossier/index.html">root</a>'],
    ['protocol-relative URL', '<a href="//example.com/x.html">proto</a>'],
    ['https URL', '<a href="https://example.com/">ext</a>'],
    ['http URL', '<a href="http://127.0.0.1:7477/">http</a>'],
    ['file URI', '<a href="file:///tmp/x.html">file</a>'],
    ['javascript URI', '<a href="javascript:alert(1)">js</a>'],
    ['data URI', '<img src="data:image/png;base64,AAAA">'],
    ['query string', '<a href="dossier/index.html?x=1">q</a>'],
    ['parent traversal escape', '<a href="../outside.html">escape</a>'],
    ['missing target file', '<a href="dossier/missing.html">missing</a>'],
    ['broken fragment', '<a href="#nonexistent">frag</a>'],
    ['empty fragment', '<a href="#">empty-frag</a>'],
    ['empty href', '<a href="">empty</a>'],
    ['external CSS url', '<style>body{background:url(https://example.com/bg.png)}</style><a href="#content">ok</a>'],
    ['broken SVG url(#id)', '<svg><path marker-end="url(#missing-marker)"/></svg>'],
    ['HTML5 abrupt comment close <!-->', '<!--><a href="https://evil.example">x</a><!-- --><a href="#content">ok</a>'],
    ['HTML5 abrupt comment close <!--->', '<!---><a href="https://evil.example">x</a><!-- --><a href="#content">ok</a>'],
    ['HTML5 bang comment close --!>', '<!-- a --!><a href="https://evil.example">x</a><!-- --><a href="#content">ok</a>'],
    ['HTML5 </style x> end-tag bypass', '<style>body{}</style x><a href="https://evil.example">x</a></style><a href="#content">ok</a>'],
    ['HTML5 </style/> end-tag bypass', '<style>body{}</style/><a href="https://evil.example">x</a></style><a href="#content">ok</a>'],
    ['mixed-case Url() in style attr', '<div style="background:Url(https://evil.example/a.png)"></div><a href="#content">ok</a>'],
    ['mixed-case Url() in SVG attr', '<svg><path marker-end="Url(#missing-marker)"/></svg><a href="#content">ok</a>'],
    ['object data external URL', '<object data="https://evil.example/a.swf"></object><a href="#content">ok</a>'],
    ['img srcset external URL', '<img srcset="https://evil.example/a.png 2x"><a href="#content">ok</a>'],
    ['source srcset second external candidate', '<source srcset="dossier/index.html 1x, https://evil.example/b.png 2x"><a href="#content">ok</a>'],
    ['a ping external URL', '<a href="#content" ping="https://evil.example/ping">ok</a>'],
    ['iframe srcdoc attribute', '<iframe srcdoc="<a href=https://evil.example>x</a>"></iframe><a href="#content">ok</a>'],
    ['base element', '<base href="https://evil.example/"><a href="#content">ok</a>'],
    ['CSS @import double-quoted external', '<style>@import "https://evil.example/a.css";</style><a href="#content">ok</a>'],
    ['CSS @import single-quoted external', "<style>@import 'https://evil.example/b.css';</style><a href=\"#content\">ok</a>"],
    ['CSS @import with comment external', '<style>@import /* c */ "https://evil.example/c.css";</style><a href="#content">ok</a>'],
    ['CSS @import no-space double-quoted external (B1)', '<style>@import"https://evil.example/nospace.css";</style><a href="#content">ok</a>'],
    ['CSS @import no-space single-quoted external (B1)', "<style>@import'https://evil.example/nospace.css';</style><a href=\"#content\">ok</a>"],
    ['CSS escaped u\\rl() external (B1)', '<style>body{background:u\\rl("https://evil.example/a.png")}</style><a href="#content">ok</a>'],
    ['CSS hex-escaped u\\72 l() external (B1)', '<style>body{background:u\\72 l("https://evil.example/a.png")}</style><a href="#content">ok</a>'],
    ['CSS escaped @im\\port external (B1)', '<style>@im\\port "https://evil.example/esc.css";</style><a href="#content">ok</a>'],
    ['inline style escaped u\\rl() external (B1)', '<div style="background:u\\rl(\'https://evil.example/a.png\')"></div><a href="#content">ok</a>'],
    ['CSS image-set() string external (B1)', '<style>body{background:image-set("https://evil.example/a.png" 1x)}</style><a href="#content">ok</a>'],
    ['CSS -webkit-image-set() string external (B1)', "<style>body{background:-webkit-image-set('https://evil.example/a.png' 1x)}</style><a href=\"#content\">ok</a>"],
    ['CSS escaped image-\\set() external (B1)', '<style>body{background:image-\\set("https://evil.example/a.png" 1x)}</style><a href="#content">ok</a>'],
    ['CSS hex-escaped im\\61 ge-set() external (B1)', '<style>body{background:im\\61 ge-set("https://evil.example/a.png" 1x)}</style><a href="#content">ok</a>'],
    ['inline style image-set() external (B1)', '<div style="background:image-set(\'https://evil.example/a.png\' 1x)"></div><a href="#content">ok</a>'],
    ['CSS src() function external (B1)', '<style>body{background:src("https://evil.example/a.png")}</style><a href="#content">ok</a>'],
    ['link imagesrcset external (B1)', '<link rel="preload" as="image" imagesrcset="https://evil.example/a.png 2x"><a href="#content">ok</a>'],
    ['body background attr external (B1)', '<div background="https://evil.example/bg.png"></div><a href="#content">ok</a>'],
    ['blockquote cite attr external (B1)', '<blockquote cite="https://evil.example/src">q</blockquote><a href="#content">ok</a>'],
    ['img longdesc attr external (B1)', '<img longdesc="https://evil.example/desc" src="dossier/index.html"><a href="#content">ok</a>'],
    ['manifest attr external (B1)', '<div manifest="https://evil.example/app.manifest"></div><a href="#content">ok</a>'],
    ['meta http-equiv="refresh" redirect (P3)', '<meta http-equiv="refresh" content="0;url=https://evil.example"><a href="#content">ok</a>'],
    ['meta http-equiv="REFRESH" uppercase redirect (P3)', '<meta http-equiv="REFRESH" content="0;url=https://evil.example"><a href="#content">ok</a>'],
    ['WHATWG C0 tab scheme bypass java&#9;script: (B3)', '<a href="java&#9;script:alert(1).html">x</a>'],
    ['WHATWG C0 leading control scheme bypass &#1;javascript: (B3)', '<a href="&#1;javascript:alert(1).html">x</a>'],
    ['template fragment external link', '<template><a href="https://evil.example">t</a></template><a href="#content">ok</a>'],
    ['fragment targeting inert template id', '<template><div id="ghost"></div></template><a href="#ghost">ghost</a>'],
    ['noscript external link', '<noscript><a href="https://evil.example">ns</a></noscript><a href="#content">ok</a>'],
    ['percent-encoded slash %2f in path (P1)', '<a href="dossier%2findex.html">enc</a>'],
    ['percent-encoded backslash %5c in path (P1)', '<a href="dossier%5cindex.html">enc</a>'],
  ])('refuses %s', (_label, body) => {
    const files = new Map<string, string>([
      ['index.html', minimalHtml(body)],
      ['dossier/index.html', minimalHtml('<h1 id="top">Top</h1>')],
    ]);
    const audit = auditBundleLinks(files, [BUNDLE_MANIFEST_FILE]);
    expect(audit.ok).toBe(false);
  });

  it('refuses vacuous zero-link bundles', () => {
    const files = new Map<string, string>([['index.html', minimalHtml('<p>No links at all.</p>')]]);
    const audit = auditBundleLinks(files);
    expect(audit.ok).toBe(false);
  });

  it('scans pathological CSS inputs in strictly linear O(N) time without backtracking (B1 ReDoS canary)', () => {
    const cases = [
      `<style>${'url('.repeat(20_000)}</style>`,
      `<style>${'@import /*'.repeat(20_000)}</style>`,
      `<style>${'url( '.repeat(20_000)}</style>`,
    ];
    for (const html of cases) {
      const start = performance.now();
      scanHtmlLinkStructure(html);
      const elapsedMs = performance.now() - start;
      expect(elapsedMs, `CSS scan took ${elapsedMs.toFixed(1)}ms on 20k pathological tokens`).toBeLessThan(200);
    }
  });
});

describe('bundleRun fail-closed behavior and review-state mapping (R13 S3)', () => {
  it.each([
    ['reviewed', 'reviewed', 'Inferred'],
    ['fidelity-only', 'partially-reviewed', 'Unknown'],
    ['design-only', 'partially-reviewed', 'Unknown'],
    ['unreviewed', 'unreviewed', 'Unknown'],
  ] as const)('maps %s run to reviewState.status=%s (label %s) and succeeds with deterministic digests', async (reviewKind, expectedStatus, expectedLabel) => {
    const { root, runDir } = makeSyntheticRun({ reviewKind });
    const out1 = path.join(root, 'bundle-1');
    const out2 = path.join(root, 'bundle-2');

    const r1 = await bundleRun(runDir, { outDir: out1 }, { sources: fixtureSources(COMMIT), now: () => NOW, loadScreen: async () => FIXTURE_SCREEN });
    const r2 = await bundleRun(runDir, { outDir: out2 }, { sources: fixtureSources(COMMIT), now: () => NOW + 999_999, loadScreen: async () => FIXTURE_SCREEN });
    expect(r1.ok, JSON.stringify(r1)).toBe(true);
    expect(r2.ok, JSON.stringify(r2)).toBe(true);
    if (!r1.ok || !r2.ok) return;

    expect(r1.report.provenance.reviewState.status).toBe(expectedStatus);
    expect(r1.report.provenance.reviewState.label).toBe(expectedLabel);
    expect(r1.report.provenance.date).toBe(RENDERED_AT);
    expect(r1.report.provenance.dateBasis).toBe('render-step');
    // Identical across different wall-clock invocations
    expect(r1.report.contentDigest).toBe(r2.report.contentDigest);
    expect(r1.report.manifestDigest).toBe(r2.report.manifestDigest);

    const verified = verifyDossierBundle(out1);
    expect(verified.ok).toBe(true);
    if (verified.ok) {
      expect(verified.linksChecked).toBeGreaterThan(0);
      expect(verified.contentDigest).toBe(r1.report.contentDigest);
      expect(verified.manifestDigest).toBe(r1.report.manifestDigest);
    }
  });

  it('falls back deterministically to pinnedAt when steps.jsonl is absent, and fails closed on malformed steps.jsonl', async () => {
    const { root, runDir } = makeSyntheticRun({ includeSteps: false });
    const out = path.join(root, 'bundle-pinned-date');
    const okRes = await bundleRun(runDir, { outDir: out }, { sources: fixtureSources(COMMIT), now: () => NOW, loadScreen: async () => FIXTURE_SCREEN });
    expect(okRes.ok, JSON.stringify(okRes)).toBe(true);
    if (okRes.ok) {
      expect(okRes.report.provenance.date).toBe(PINNED_AT);
      expect(okRes.report.provenance.dateBasis).toBe('pinned-at');
    }

    fs.writeFileSync(path.join(runDir, RUN_LAYOUT.steps), '{not valid json\n');
    const badRes = await bundleRun(runDir, { outDir: path.join(root, 'bundle-bad-steps') }, { sources: fixtureSources(COMMIT), now: () => NOW, loadScreen: async () => FIXTURE_SCREEN });
    expect(badRes.ok).toBe(false);
    if (!badRes.ok) expect(badRes.refusal.stage).toBe('run');
  });

  it('refuses fast-mode mismatches across run.json, brief.json, machine.json, and HTML pages fail-closed', async () => {
    // 1. run.json non-fast, brief.json says fast: true
    {
      const { root, runDir } = makeSyntheticRun({ fast: false });
      fs.writeFileSync(path.join(runDir, RUN_LAYOUT.briefRecord), JSON.stringify({ format: 'polaris-dossier-brief/1', fast: true }));
      const res = await bundleRun(runDir, { outDir: path.join(root, 'out') }, { sources: fixtureSources(COMMIT), now: () => NOW, loadScreen: async () => FIXTURE_SCREEN });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.refusal.stage).toBe('fast-mode');
    }

    // 2. run.json fast, one HTML page missing banner
    {
      const { root, runDir, siteDir } = makeSyntheticRun({ fast: true });
      fs.writeFileSync(path.join(siteDir, 'review.html'), minimalHtml('<h1 id="review">Review</h1><a href="index.html">Back</a>', 'Review', false));
      const res = await bundleRun(runDir, { outDir: path.join(root, 'out') }, { sources: fixtureSources(COMMIT), now: () => NOW, loadScreen: async () => FIXTURE_SCREEN });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.refusal.stage).toBe('fast-mode');
    }

    // 3. run.json non-fast, machine.json carries fastMode
    {
      const { root, runDir, siteDir } = makeSyntheticRun({ fast: false });
      const m = JSON.parse(fs.readFileSync(path.join(siteDir, 'machine.json'), 'utf8')) as Record<string, unknown>;
      m['fastMode'] = true;
      fs.writeFileSync(path.join(siteDir, 'machine.json'), JSON.stringify(m));
      const res = await bundleRun(runDir, { outDir: path.join(root, 'out') }, { sources: fixtureSources(COMMIT), now: () => NOW, loadScreen: async () => FIXTURE_SCREEN });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.refusal.stage).toBe('fast-mode');
    }

    // 4. run.json non-fast, HTML carries fast banner
    {
      const { root, runDir, siteDir } = makeSyntheticRun({ fast: false });
      fs.writeFileSync(path.join(siteDir, 'review.html'), minimalHtml('<h1 id="review">Review</h1><a href="index.html">Back</a>', 'Review', true));
      const res = await bundleRun(runDir, { outDir: path.join(root, 'out') }, { sources: fixtureSources(COMMIT), now: () => NOW, loadScreen: async () => FIXTURE_SCREEN });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.refusal.stage).toBe('fast-mode');
    }
  });

  it('refuses symlinks, path traversal, existing/overlapping --out, figure ablation, scripts, and SEC-5 secret matches fail-closed', async () => {
    const { root, runDir, cloneDir, siteDir } = makeSyntheticRun();
    const deps = { sources: fixtureSources(COMMIT), now: () => NOW, loadScreen: async () => FIXTURE_SCREEN };

    // Existing --out
    const taken = path.join(root, 'taken');
    fs.mkdirSync(taken);
    expect((await bundleRun(runDir, { outDir: taken }, deps)).ok).toBe(false);

    // --out inside <run> and inside clone
    expect((await bundleRun(runDir, { outDir: path.join(runDir, 'nested-out') }, deps)).ok).toBe(false);
    expect((await bundleRun(runDir, { outDir: path.join(cloneDir, 'nested-out') }, deps)).ok).toBe(false);

    // Path traversal & null byte
    expect((await bundleRun(runDir, { outDir: `${root}/../escape` }, deps)).ok).toBe(false);
    expect((await bundleRun(`${runDir}/../other`, { outDir: path.join(root, 'ok-out') }, deps)).ok).toBe(false);
    expect((await bundleRun(runDir, { outDir: `${root}/bad\0out` }, deps)).ok).toBe(false);

    // Symlinked --out parent ancestor
    const realParent = path.join(root, 'real-parent');
    fs.mkdirSync(realParent);
    const linkParent = path.join(root, 'link-parent');
    fs.symlinkSync(realParent, linkParent);
    const linkOut = await bundleRun(runDir, { outDir: path.join(linkParent, 'bundle') }, deps);
    expect(linkOut.ok).toBe(false);
    if (!linkOut.ok) expect(linkOut.refusal.stage).toBe('out');

    // Symlinked run directory
    const linkRun = path.join(root, 'link-run');
    fs.symlinkSync(runDir, linkRun);
    expect((await bundleRun(linkRun, { outDir: path.join(root, 'from-link-run') }, deps)).ok).toBe(false);

    // Symlinked leaf file inside site/0
    const decoy = path.join(root, 'decoy.html');
    fs.writeFileSync(decoy, minimalHtml('<p>decoy</p>'));
    fs.symlinkSync(decoy, path.join(siteDir, 'extra.html'));
    expect((await bundleRun(runDir, { outDir: path.join(root, 'from-link-leaf') }, deps)).ok).toBe(false);
    fs.unlinkSync(path.join(siteDir, 'extra.html'));

    // HTML carrying <script>
    fs.writeFileSync(path.join(siteDir, 'review.html'), `${minimalHtml('<script>alert(1)</script><a href="index.html">Back</a>')}`);
    expect((await bundleRun(runDir, { outDir: path.join(root, 'with-script') }, deps)).ok).toBe(false);
    fs.writeFileSync(path.join(siteDir, 'review.html'), minimalHtml('<h1 id="review">Review</h1><p><a href="index.html#top">Overview</a></p>'));

    // Figure-ablation marker
    fs.writeFileSync(path.join(siteDir, FIGURE_ABLATION_MARKER_FILE), '{}');
    const ablation = await bundleRun(runDir, { outDir: path.join(root, 'ablation-out') }, deps);
    expect(ablation.ok).toBe(false);
    if (!ablation.ok) expect(ablation.refusal.stage).toBe('ablation-variant');
    fs.unlinkSync(path.join(siteDir, FIGURE_ABLATION_MARKER_FILE));

    // SEC-5 secret in provenance title -> fails closed with zero secret echo and zero output written
    const secRun = makeSyntheticRun({ title: `Secret ${PLANTED_SECRET}` });
    const secOut = path.join(secRun.root, 'sec-out');
    const secRes = await bundleRun(secRun.runDir, { outDir: secOut }, deps);
    expect(secRes.ok).toBe(false);
    if (!secRes.ok) {
      expect(secRes.refusal.stage).toBe('screen');
      expect(secRes.refusal.reason).toContain('matches an unchanged SEC-5 secret detector');
      expect(secRes.refusal.reason).not.toContain(PLANTED_SECRET);
    }
    expect(fs.existsSync(secOut)).toBe(false);
  });

  it('exposes no tailnet-external / serve / share / upload flag on the CLI (exit 2)', async () => {
    const { root, runDir } = makeSyntheticRun();
    const out = path.join(root, 'cli-out');
    const forbiddenFlags = [
      ['--serve'],
      ['--port', '8080'],
      ['--host', '0.0.0.0'],
      ['--listen', '0.0.0.0:8080'],
      ['--publish'],
      ['--share'],
      ['--upload', 'https://example.com'],
      ['--public'],
      ['--remote', 'origin'],
      ['--expose'],
    ];
    for (const flag of forbiddenFlags) {
      let stderr = '';
      const code = await runDossierCli(
        ['bundle', runDir, '--out', out, ...flag],
        { stdout: () => {}, stderr: (t) => { stderr += t; } },
        { sources: fixtureSources(COMMIT), now: () => NOW, loadScreen: async () => FIXTURE_SCREEN },
      );
      expect(code, `flag ${flag.join(' ')} must exit 2`).toBe(EXIT.usage);
      expect(stderr).toContain('unknown option');
      expect(fs.existsSync(out)).toBe(false);
    }

    // Missing --out exits 2
    let stderr = '';
    const missingOut = await runDossierCli(['bundle', runDir], { stdout: () => {}, stderr: (t) => { stderr += t; } });
    expect(missingOut).toBe(EXIT.usage);
    expect(stderr).toContain('bundle requires --out <dir>');
  });

  it('screens site/<n>/ file paths and redacts secrets in link-audit failure details (B3)', async () => {
    const deps = { sources: fixtureSources(COMMIT), now: () => NOW, loadScreen: async () => FIXTURE_SCREEN };

    // 1. Secret token inside a site file name -> refused at stage: 'screen' with ZERO secret echo
    {
      const { root, runDir, siteDir } = makeSyntheticRun();
      fs.writeFileSync(path.join(siteDir, `leak-${PLANTED_SECRET}.json`), '{}\n');
      const out = path.join(root, 'secret-path-out');
      const res = await bundleRun(runDir, { outDir: out }, deps);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.refusal.stage).toBe('screen');
        expect(JSON.stringify(res.refusal)).not.toContain(PLANTED_SECRET);
      }
      expect(fs.existsSync(out)).toBe(false);
    }

    // 2. Secret token inside a broken link href -> refused at stage: 'links' with ZERO secret echo
    {
      const { root, runDir, siteDir } = makeSyntheticRun();
      fs.writeFileSync(
        path.join(siteDir, 'review.html'),
        minimalHtml(`<h1 id="review">Review</h1><a href="missing-${PLANTED_SECRET}.html">broken</a>`),
      );
      const out = path.join(root, 'secret-link-out');
      const res = await bundleRun(runDir, { outDir: out }, deps);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.refusal.stage).toBe('links');
        expect(JSON.stringify(res.refusal).toLowerCase()).not.toContain(PLANTED_SECRET.toLowerCase());
        expect(JSON.stringify(res.refusal.details)).toContain('[withheld: SEC-5 secret match]');
      }
      expect(fs.existsSync(out)).toBe(false);
    }

    // 3. B2: Secret token inside an HTML attribute name -> refused at stage: 'links' with ZERO secret echo
    {
      const { root, runDir, siteDir } = makeSyntheticRun();
      fs.writeFileSync(
        path.join(siteDir, 'review.html'),
        minimalHtml(`<h1 id="review">Review</h1><div data-${PLANTED_SECRET}="url(https://evil.example/a.png)"></div>`),
      );
      const out = path.join(root, 'secret-attr-out');
      const res = await bundleRun(runDir, { outDir: out }, deps);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.refusal.stage).toBe('links');
        expect(JSON.stringify(res.refusal).toLowerCase()).not.toContain(PLANTED_SECRET.toLowerCase());
        expect(JSON.stringify(res.refusal.details)).toContain('[withheld: SEC-5 secret match]');
      }
      expect(fs.existsSync(out)).toBe(false);
    }

    // 4. B2: Secret token inside a malformed CSP content attribute -> refused at stage: 'screen' with ZERO secret echo
    {
      const { root, runDir, siteDir } = makeSyntheticRun();
      const badCspHtml = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; ${PLANTED_SECRET} 'none'"><title>T</title></head><body><main id="content">hi</main></body></html>`;
      fs.writeFileSync(path.join(siteDir, 'review.html'), badCspHtml);
      const out = path.join(root, 'secret-csp-out');
      const res = await bundleRun(runDir, { outDir: out }, deps);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.refusal.stage).toBe('screen');
        expect(JSON.stringify(res.refusal)).not.toContain(PLANTED_SECRET);
      }
      expect(fs.existsSync(out)).toBe(false);
    }
  });

  it('enforces dossier/-prefixed path length cap (P1) and DOM-level fast-draft banner checks (P2)', async () => {
    const deps = { sources: fixtureSources(COMMIT), now: () => NOW, loadScreen: async () => FIXTURE_SCREEN };

    // P1: Path whose rel is <= 300 chars (296 chars) but dossier/<rel> exceeds 300 chars -> refused at stage: 'site'
    {
      const { root, runDir, siteDir } = makeSyntheticRun();
      const seg = 'a'.repeat(95);
      const longDir = path.join(siteDir, seg, seg);
      fs.mkdirSync(longDir, { recursive: true });
      const relFile = `${'b'.repeat(99)}.json`; // 95 + 1 + 95 + 1 + 104 = 296 chars; dossier/ adds 8 -> 304 > 300
      fs.writeFileSync(path.join(longDir, relFile), '{}\n');
      const res = await bundleRun(runDir, { outDir: path.join(root, 'long-path-out') }, deps);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.refusal.stage).toBe('site');
    }

    // P2: Fast-mode site with commented-out banner does NOT satisfy DOM fast-draft banner check -> refused
    {
      const { root, runDir, siteDir } = makeSyntheticRun({ fast: true });
      fs.writeFileSync(
        path.join(siteDir, 'review.html'),
        minimalHtml(`<!-- ${BUNDLE_FAST_BANNER_MARKUP} --><h1 id="review">Review</h1>`),
      );
      const res = await bundleRun(runDir, { outDir: path.join(root, 'commented-banner-out') }, deps);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.refusal.stage).toBe('fast-mode');
    }

    // P2: Non-fast site quoting FAST_MODE_BANNER in ordinary prose (e.g., Syzygy's own dossier) is ACCEPTED
    {
      const { root, runDir, siteDir } = makeSyntheticRun({ fast: false });
      fs.writeFileSync(
        path.join(siteDir, 'review.html'),
        minimalHtml(`<h1 id="review">Review</h1><p>Fast mode renders the banner text: "${FAST_MODE_BANNER}".</p>`),
      );
      const out = path.join(root, 'quoted-banner-prose-out');
      const res = await bundleRun(runDir, { outDir: out }, deps);
      expect(res.ok, JSON.stringify(res)).toBe(true);
      expect(verifyDossierBundle(out).ok).toBe(true);
    }

    // P2: Non-fast site carrying an actual fast-draft-banner DOM element -> refused
    {
      const { root, runDir, siteDir } = makeSyntheticRun({ fast: false });
      fs.writeFileSync(
        path.join(siteDir, 'review.html'),
        minimalHtml(`<div class="fast-draft-banner">spoof</div><h1 id="review">Review</h1>`),
      );
      const res = await bundleRun(runDir, { outDir: path.join(root, 'spoof-banner-out') }, deps);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.refusal.stage).toBe('fast-mode');
    }
  });

  it('preserves UTF-8 BOM bytes identically (P2), fails closed on clone symlink loop (P4), duplicate reviewStatus (P5), and overflow numeric site dir (P6)', async () => {
    const deps = { sources: fixtureSources(COMMIT), now: () => NOW, loadScreen: async () => FIXTURE_SCREEN };

    // P2: UTF-8 BOM file in site/0/ copied byte-for-byte
    {
      const { root, runDir, siteDir } = makeSyntheticRun();
      const bomBytes = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('{"ok":true}\n', 'utf8')]);
      fs.writeFileSync(path.join(siteDir, 'bom.json'), bomBytes);
      const out = path.join(root, 'bom-out');
      const res = await bundleRun(runDir, { outDir: out }, deps);
      expect(res.ok, JSON.stringify(res)).toBe(true);
      expect(fs.readFileSync(path.join(out, 'dossier', 'bom.json'))).toEqual(bomBytes);
      expect(verifyDossierBundle(out).ok).toBe(true);
    }

    // P4: Symlink loop in recorded clone path -> refused fail-closed
    {
      const { root, runDir } = makeSyntheticRun();
      const loopA = path.join(root, 'loop-a');
      const loopB = path.join(root, 'loop-b');
      fs.symlinkSync(loopB, loopA);
      fs.symlinkSync(loopA, loopB);
      const runRec = JSON.parse(fs.readFileSync(path.join(runDir, RUN_LAYOUT.config), 'utf8')) as Record<string, unknown>;
      const subj = runRec['subject'] as Record<string, unknown>;
      (subj['clone'] as Record<string, unknown>)['path'] = loopA;
      fs.writeFileSync(path.join(runDir, RUN_LAYOUT.config), `${JSON.stringify(runRec, null, 2)}\n`);
      const res = await bundleRun(runDir, { outDir: path.join(root, 'loop-out') }, deps);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.refusal.stage).toBe('run');
    }

    // P5: Duplicate review-status/fidelity entries in machine.json -> refused fail-closed
    {
      const { root, runDir, siteDir } = makeSyntheticRun();
      const machine = JSON.parse(fs.readFileSync(path.join(siteDir, 'machine.json'), 'utf8')) as { reviewStatus: unknown[] };
      machine.reviewStatus.push(machine.reviewStatus[0]);
      fs.writeFileSync(path.join(siteDir, 'machine.json'), `${JSON.stringify(machine, null, 2)}\n`);
      const res = await bundleRun(runDir, { outDir: path.join(root, 'dup-review-out') }, deps);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.refusal.stage).toBe('site');
    }

    // P6: Out-of-range numeric site directory name -> refused fail-closed
    {
      const { root, runDir } = makeSyntheticRun();
      fs.mkdirSync(path.join(runDir, RUN_LAYOUT.site, '999999999999999999999'), { recursive: true });
      const res = await bundleRun(runDir, { outDir: path.join(root, 'overflow-site-out') }, deps);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.refusal.stage).toBe('site');
    }
  });
});
