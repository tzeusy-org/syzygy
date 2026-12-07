import { randomBytes } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  BoundedJsonError,
  encodeCanonicalJson,
  FAST_MODE_BANNER,
  isDossierPagePath,
  PAGE_SINK_CONTRACT,
  pageSinkCspFinding,
  pageSinkScriptFinding,
  parseBoundedJson,
  scanHtmlLinkStructure,
} from '@syzygy/polaris-generation-core/live';
import { isRecord, sha256 } from '@syzygy/support';
import { FIGURE_ABLATION_MARKER_FILE, inspectAblationMarkerPath, isNoFiguresVariantHtml } from './benchmark-figure-ablation.js';
import { NotARegularFileError, readBoundedFile } from './check-record-read.js';
import type { GateSources } from './gate-sources.js';
import type { Outcome } from './outcome.js';
import { readRunRecord } from './run-record.js';
import { RUN_TREE_BOUNDS, isMissingEntry, readCause } from './run-tree-read.js';
import { placementSubjectOf, screenLoaderOf, type DossierScreen, type ScreenLoader } from './screen.js';
import { RUN_LAYOUT, resolvePathIntent, within } from './state-directory.js';

/** Portable single-directory dossier bundle with provenance first page (REQ-polaris-generation-034 v2.121; R13 S3, syzygy-5dhm.65).
 *
 * Writes a self-contained static directory containing:
 *   - `index.html`: self-contained provenance first page (strict CSP, zero `<script>`, dark/light/print/reduced-motion CSS)
 *     naming commit, deterministic UTC date from run/render record, honest review state, declared provider (`[Inferred]`),
 *     source screening policy version & SHA-256 digest (`[Inferred]`), non-circular `contentDigest`, and relative links into
 *     `dossier/` and `bundle-manifest.json`; carries `FAST_MODE_BANNER` for fast drafts.
 *   - `dossier/<path>`: byte-for-byte copy of every admitted `.html` and `.json` file from `site/<n>/`.
 *   - `bundle-manifest.json`: canonical manifest (`polaris-dossier-bundle-manifest/1`) carrying sorted `{ path, bytes, sha256 }`
 *     entries for `index.html` and every `dossier/*` file, `contentDigest`, provenance metadata, and non-circular `manifestDigest`.
 *
 * Strictly local and read-only on `<run>`: writes nothing into `<run>`, imports no network module, opens no socket, and exposes
 * no flag or command for sharing beyond the tailnet (VIS-4 class 4). */

export const BUNDLE_FORMAT = 'polaris-dossier-bundle/1' as const;
export const BUNDLE_CONTENT_FORMAT = 'polaris-dossier-bundle-content/1' as const;
export const BUNDLE_MANIFEST_FORMAT = 'polaris-dossier-bundle-manifest/1' as const;
export const BUNDLE_REPORT_FORMAT = 'polaris-dossier-bundle-report/1' as const;
export const BUNDLE_MANIFEST_FILE = 'bundle-manifest.json' as const;
export const BUNDLE_PROVENANCE_PAGE = 'index.html' as const;
export const BUNDLE_DOSSIER_DIR = 'dossier' as const;

export const BUNDLE_MAX_FILES = 20_000;
export const BUNDLE_MAX_BYTES = 64 * 1024 * 1024;
export const BUNDLE_MAX_DEPTH = 16;
export const BUNDLE_MANIFEST_MAX_BYTES = 16 * 1024 * 1024;
const BRIEF_RECORD_MAX_BYTES = 262_144;

const BUNDLE_CANONICAL_LIMITS = Object.freeze({ maxBytes: BUNDLE_MANIFEST_MAX_BYTES, maxNodes: 500_000, maxDepth: 16 });
const MACHINE_JSON_LIMITS = Object.freeze({ maxBytes: BUNDLE_MANIFEST_MAX_BYTES, maxNodes: 1_000_000, maxDepth: 24 });
const BRIEF_JSON_LIMITS = Object.freeze({ maxBytes: BRIEF_RECORD_MAX_BYTES, maxNodes: 4096, maxDepth: 8 });
const UTF8_FATAL = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const INSTANT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/u;
const SITE_NUM_RE = /^(0|[1-9][0-9]*)$/u;
const SHA256_HEX_RE = /^[0-9a-f]{64}$/u;
const COMMIT_HEX_RE = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u;

export const BUNDLE_CSP_META = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">`;

export const BUNDLE_FAST_BANNER_MARKUP = `<div class="fast-draft-banner" role="note" data-fast-mode="true">${FAST_MODE_BANNER}</div>`;

export interface BundleFileEntry {
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
}

export type BundleReviewStatusKind = 'reviewed' | 'partially-reviewed' | 'unreviewed' | 'fast-draft-unreviewed';

export interface BundleReviewChannelStatus {
  readonly counts: boolean;
  readonly text: string;
  readonly label: 'Inferred' | 'Unknown';
}

export interface BundleReviewState {
  readonly status: BundleReviewStatusKind;
  readonly summary: string;
  readonly label: 'Inferred' | 'Unknown';
  readonly fidelity: BundleReviewChannelStatus;
  readonly design: BundleReviewChannelStatus;
}

export interface BundleProvenance {
  readonly title: string;
  readonly repository: {
    readonly url: string;
    readonly repositoryId: string;
    readonly role: 'observed-source';
  };
  readonly commit: string;
  readonly revisionLabel: string;
  readonly date: string;
  readonly dateBasis: 'render-step' | 'pinned-at';
  readonly pinnedAt: string;
  readonly siteNumber: number;
  readonly fastMode: boolean;
  readonly fastBanner: typeof FAST_MODE_BANNER | null;
  readonly reviewState: BundleReviewState;
  readonly declaredProvider: {
    readonly provider: string;
    readonly agentTool: string;
    readonly agentToolVersion: string;
    readonly model: string;
    readonly label: 'Inferred';
  };
  readonly sourcePolicy: {
    readonly policyId: string;
    readonly policyVersion: string;
    readonly sha256: string;
    readonly path: string;
    readonly commit: string;
    readonly label: 'Inferred';
  };
  readonly tailnetExposure: 'none';
}

export interface BundleManifest {
  readonly format: typeof BUNDLE_MANIFEST_FORMAT;
  readonly manifestDigest: string;
  readonly contentDigest: string;
  readonly provenance: BundleProvenance;
  readonly files: readonly BundleFileEntry[];
}

export type BundleStage = 'out' | 'site-arg' | 'run' | 'fast-mode' | 'ablation-variant' | 'screen' | 'site' | 'links' | 'write';

export interface BundleRequest {
  readonly outDir: string;
  readonly site?: string;
}

export interface BundleDeps {
  readonly sources: GateSources;
  readonly now: () => number;
  readonly loadScreen?: ScreenLoader;
}

export interface BundleRefusal {
  readonly command: 'bundle';
  readonly outcome: 'refused';
  readonly stage: BundleStage;
  readonly reason: string;
  readonly details?: readonly string[];
  readonly disclosures: readonly string[];
}

export interface BundleReport {
  readonly format: typeof BUNDLE_REPORT_FORMAT;
  readonly command: 'bundle';
  readonly outcome: 'bundled';
  readonly run: string;
  readonly siteNumber: number;
  readonly out: string;
  readonly entryPage: typeof BUNDLE_PROVENANCE_PAGE;
  readonly manifestFile: typeof BUNDLE_MANIFEST_FILE;
  readonly contentDigest: string;
  readonly manifestDigest: string;
  readonly files: number;
  readonly htmlPages: number;
  readonly linksVerified: number;
  readonly fragmentsVerified: number;
  readonly fast?: true;
  readonly provenance: BundleProvenance;
  readonly disclosures: readonly string[];
}

export type BundleResult = Outcome<BundleReport, BundleRefusal>;

export type BundleLinkAuditResult =
  | { readonly ok: true; readonly htmlFilesChecked: number; readonly linksChecked: number; readonly fragmentsChecked: number }
  | { readonly ok: false; readonly reason: string; readonly details: readonly string[] };

export type BundleVerifyResult =
  | {
      readonly ok: true;
      readonly bundleDir: string;
      readonly filesVerified: number;
      readonly htmlFilesChecked: number;
      readonly linksChecked: number;
      readonly fragmentsChecked: number;
      readonly contentDigest: string;
      readonly manifestDigest: string;
      readonly provenance: BundleProvenance;
    }
  | { readonly ok: false; readonly reason: string; readonly details?: readonly string[] };

const DISCLOSURES: readonly string[] = [
  'Single-directory static bundle written locally; Syzygy wrote nothing into the run directory, opened no socket, and exposed nothing beyond the tailnet.',
  'Sharing beyond the tailnet is an owner-class decision (VIS-4) and is not offered as a command or flag.',
  'Provider, source policy binding, and review verdict values come from stored run records and rendered machine metadata and remain Inferred or Unknown.',
];

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/gu, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

function hasRawPathFault(raw: string, label: string): string | null {
  if (raw.trim() === '') return `${label} must be a non-empty path`;
  if (raw.includes('\0')) return `${label} contains a null byte`;
  if (raw.length > 4096) return `${label} exceeds maximum path length`;
  const parts = raw.split(/[\\/]/u);
  for (const part of parts) {
    if (part === '..') return `${label} contains a path traversal segment ('..')`;
  }
  return null;
}

/** Walk every prefix component of `absPath` with `lstatSync` and refuse any symbolic link or non-directory intermediate. */
function rejectSymlinkAncestors(absPath: string, label: string): string | null {
  const parsed = path.parse(absPath);
  const components = absPath.slice(parsed.root.length).split(path.sep).filter((part) => part !== '');
  let current = parsed.root;
  for (let i = 0; i < components.length; i++) {
    current = path.join(current, components[i]!);
    let stats: fs.Stats;
    try {
      stats = fs.lstatSync(current);
    } catch (cause) {
      if ((cause as NodeJS.ErrnoException).code === 'ENOENT') return null;
      return `${label} inspection failed at ${current} (${readCause(cause)})`;
    }
    if (stats.isSymbolicLink()) return `${label} traverses a symbolic link at ${current}; symbolic links are refused`;
    if (i < components.length - 1 && !stats.isDirectory()) return `${label} parent ${current} is not a directory`;
  }
  return null;
}

/** Non-circular digest of all bundled dossier content files (`dossier/*`), sorted by path in code-unit order. */
export function computeContentDigest(dossierEntries: readonly BundleFileEntry[]): string {
  const sorted = [...dossierEntries].sort((a, b) => byCodeUnit(a.path, b.path));
  for (let i = 0; i < sorted.length; i++) {
    const entry = sorted[i]!;
    if (!entry.path.startsWith(`${BUNDLE_DOSSIER_DIR}/`)) {
      throw new Error(`content entry path must start with ${BUNDLE_DOSSIER_DIR}/: ${entry.path}`);
    }
    if (i > 0 && sorted[i - 1]!.path === entry.path) {
      throw new Error(`duplicate content entry path: ${entry.path}`);
    }
  }
  return sha256(encodeCanonicalJson({ format: BUNDLE_CONTENT_FORMAT, files: sorted }, BUNDLE_CANONICAL_LIMITS));
}

/** Non-circular digest of the full bundle manifest payload (excluding `manifestDigest` itself). */
export function computeManifestDigest(payload: Omit<BundleManifest, 'manifestDigest'>): string {
  return sha256(encodeCanonicalJson(payload, BUNDLE_CANONICAL_LIMITS));
}

const PROVENANCE_CSS = `:root{--bg:#13161b;--panel:#1b2028;--panel-2:#222833;--ink:#e7ebf2;--muted:#9aa5b6;--line:#303846;--accent:#7cc4fa;--amber:#e3b341;--warn-bg:#2c2313;--ok:#7ee787;--focus:#9ecbff;color-scheme:dark}`
  + `@media (prefers-color-scheme:light){:root{--bg:#faf9f6;--panel:#ffffff;--panel-2:#f2f0ea;--ink:#1b1f24;--muted:#525c68;--line:#d5d8de;--accent:#0b5cad;--amber:#9a6700;--warn-bg:#fff5db;--ok:#1a7f37;--focus:#0969da;color-scheme:light}}`
  + `*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}`
  + `a{color:var(--accent);text-underline-offset:.2em}a:focus-visible{outline:3px solid var(--focus);outline-offset:3px}`
  + `.skip{position:absolute;left:1rem;top:-5rem}.skip:focus{top:1rem;background:var(--panel);padding:.75rem 1rem;z-index:2}`
  + `.fast-draft-banner{background:var(--warn-bg);color:var(--ink);border:1px solid var(--amber);border-left:4px solid var(--amber);padding:.75rem 1.25rem;margin:0;font-weight:600;font-size:.92rem}`
  + `main{max-width:58rem;margin:0 auto;padding:2rem 1.5rem 3rem}`
  + `header{border-bottom:1px solid var(--line);padding-bottom:1.25rem;margin-bottom:1.5rem}`
  + `.eyebrow{font:600 .8rem/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin:0 0 .35rem}`
  + `h1{font-size:clamp(1.75rem,3vw,2.5rem);line-height:1.2;margin:.2rem 0 .5rem;overflow-wrap:anywhere}`
  + `.subtitle{color:var(--muted);margin:0}`
  + `section{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:1.25rem 1.5rem;margin:1.25rem 0}`
  + `h2{font-size:1.15rem;margin:0 0 .9rem;padding-bottom:.45rem;border-bottom:1px solid var(--line)}`
  + `dl.provenance-facts{display:grid;grid-template-columns:minmax(12rem,max-content) 1fr;gap:.6rem 1.25rem;margin:0}`
  + `dl.provenance-facts dt{font-weight:600;color:var(--muted)}dl.provenance-facts dd{margin:0;overflow-wrap:anywhere}`
  + `code{font:.88rem/1.45 ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--panel-2);border:1px solid var(--line);border-radius:4px;padding:.05rem .35rem;word-break:break-all}`
  + `.badge{display:inline-block;font:.78rem/1.3 ui-monospace,SFMono-Regular,Menlo,monospace;padding:.1rem .45rem;border-radius:4px;border:1px solid var(--line);background:var(--panel-2);margin-left:.35rem}`
  + `.nav-list{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(14rem,1fr));gap:.75rem}`
  + `.nav-list li a{display:block;padding:.75rem 1rem;background:var(--panel-2);border:1px solid var(--line);border-radius:6px;text-decoration:none;font-weight:600}`
  + `.nav-list li a:hover{border-color:var(--accent)}`
  + `.nav-list .nav-desc{display:block;font-weight:400;font-size:.86rem;color:var(--muted);margin-top:.2rem}`
  + `.notice{font-size:.9rem;color:var(--muted);margin:.75rem 0 0}`
  + `@media (max-width:640px){dl.provenance-facts{grid-template-columns:1fr}}`
  + `@media (prefers-reduced-motion:reduce){*,*::before,*::after{transition-duration:0s!important;transition-delay:0s!important;animation-duration:0s!important;animation-iteration-count:1!important}}`
  + `@media print{:root{--bg:#ffffff;--panel:#ffffff;--panel-2:#f4f5f7;--ink:#111111;--muted:#444444;--line:#cccccc;--accent:#0b5cad;--amber:#7c5200;--warn-bg:#fff8e6;color-scheme:light}`
  + `body{background:#ffffff;color:#111111}.skip{display:none!important}main{max-width:none;padding:0}section,.fast-draft-banner{border-radius:0;box-shadow:none;break-inside:avoid}}`;

const OPTIONAL_DOSSIER_LINKS: readonly { readonly file: string; readonly label: string; readonly description: string }[] = [
  { file: 'index.html', label: 'Open dossier overview', description: 'Main landing page, thesis, and Pole map' },
  { file: 'contents.html', label: 'Contents', description: 'All pages and deep dives in this dossier' },
  { file: 'find-by-task.html', label: 'Find by task', description: 'Cited task routes through the repository' },
  { file: 'name-index.html', label: 'Name index', description: 'Every indexed file, symbol, and term' },
  { file: 'review.html', label: 'Review status', description: 'Fidelity and rendered-design review details' },
  { file: 'appendix.html', label: 'Run disclosure & appendix', description: 'Full run disclosure and open questions' },
  { file: 'size-report.html', label: 'Size report', description: 'Page weights and reading-level byte counts' },
];

/** Render the self-contained static provenance first page (`index.html`) for a dossier bundle. */
export function renderProvenancePage(
  provenance: BundleProvenance,
  contentDigest: string,
  dossierFiles: ReadonlySet<string>,
): string {
  const fastBanner = provenance.fastMode ? BUNDLE_FAST_BANNER_MARKUP : '';
  const mainAttr = provenance.fastMode ? ' data-fast-mode="true"' : '';
  const dateBasisWords = provenance.dateBasis === 'render-step'
    ? 'recorded render step in steps.jsonl'
    : 'pinned revision timestamp in run.json (no render step instant recorded)';

  const navItems: string[] = [];
  for (const item of OPTIONAL_DOSSIER_LINKS) {
    if (!dossierFiles.has(item.file)) continue;
    navItems.push(
      `<li><a href="${BUNDLE_DOSSIER_DIR}/${escapeHtml(item.file)}">${escapeHtml(item.label)}<span class="nav-desc">${escapeHtml(item.description)}</span></a></li>`,
    );
  }
  navItems.push(
    `<li><a href="${BUNDLE_MANIFEST_FILE}">Bundle manifest (JSON)<span class="nav-desc">Canonical file inventory, SHA-256 digests, and manifest digest</span></a></li>`,
  );

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${BUNDLE_CSP_META}<title>${escapeHtml(provenance.title)} — Bundle Provenance</title><style>${PROVENANCE_CSS}</style></head>`
    + `<body><a class="skip" href="#content">Skip to content</a>${fastBanner}`
    + `<main id="content" data-page="${BUNDLE_PROVENANCE_PAGE}" data-bundle-format="${BUNDLE_FORMAT}"${mainAttr}>`
    + `<header><p class="eyebrow">Polaris Dossier Portable Bundle · Provenance First Page</p>`
    + `<h1>${escapeHtml(provenance.title)}</h1>`
    + `<p class="subtitle">Self-contained static bundle for <code>${escapeHtml(provenance.repository.url)}</code> (repository identity <code>${escapeHtml(provenance.repository.repositoryId)}</code>).</p></header>`
    + `<section id="provenance" aria-labelledby="provenance-heading"><h2 id="provenance-heading">Provenance and verification binding</h2>`
    + `<dl class="provenance-facts">`
    + `<dt>Target commit</dt><dd data-provenance="commit"><code>${escapeHtml(provenance.commit)}</code> (label: ${escapeHtml(provenance.revisionLabel)}) <span class="badge">[Inferred]</span></dd>`
    + `<dt>Date</dt><dd data-provenance="date"><code>${escapeHtml(provenance.date)}</code> (${escapeHtml(dateBasisWords)}; pinned at <code>${escapeHtml(provenance.pinnedAt)}</code>) <span class="badge">[Inferred]</span></dd>`
    + `<dt>Review state</dt><dd data-provenance="review-state" data-review-status="${escapeHtml(provenance.reviewState.status)}">${escapeHtml(provenance.reviewState.summary)} <span class="badge">[${escapeHtml(provenance.reviewState.label)}]</span></dd>`
    + `<dt>Fidelity review</dt><dd data-provenance="fidelity-review">${escapeHtml(provenance.reviewState.fidelity.text)} <span class="badge">[${escapeHtml(provenance.reviewState.fidelity.label)}]</span></dd>`
    + `<dt>Rendered-design review</dt><dd data-provenance="design-review">${escapeHtml(provenance.reviewState.design.text)} <span class="badge">[${escapeHtml(provenance.reviewState.design.label)}]</span></dd>`
    + `<dt>Declared provider</dt><dd data-provenance="declared-provider"><code>${escapeHtml(provenance.declaredProvider.provider)}</code> (tool: <code>${escapeHtml(provenance.declaredProvider.agentTool)}</code> ${escapeHtml(provenance.declaredProvider.agentToolVersion)}, model: <code>${escapeHtml(provenance.declaredProvider.model)}</code>; operator-declared, Syzygy made no provider call and observed no transmission) <span class="badge">[Inferred]</span></dd>`
    + `<dt>Source policy</dt><dd data-provenance="source-policy"><code>${escapeHtml(provenance.sourcePolicy.policyId)}</code> version <code>${escapeHtml(provenance.sourcePolicy.policyVersion)}</code> · SHA-256 <code>${escapeHtml(provenance.sourcePolicy.sha256)}</code> <span class="badge">[Inferred]</span></dd>`
    + `<dt>Content manifest digest</dt><dd data-provenance="content-digest"><code>sha256:${escapeHtml(contentDigest)}</code> (canonical SHA-256 over all <code>${BUNDLE_DOSSIER_DIR}/</code> files; full bundle <code>manifestDigest</code> including this first page is recorded in <a href="${BUNDLE_MANIFEST_FILE}"><code>${BUNDLE_MANIFEST_FILE}</code></a>)</dd>`
    + `<dt>Rendered site</dt><dd data-provenance="site-number"><code>site/${provenance.siteNumber}</code> copied verbatim under <code>${BUNDLE_DOSSIER_DIR}/</code></dd>`
    + `</dl>`
    + `<p class="notice">Local-only portable bundle: every link is relative and opens directly from any directory with zero scripts and no external network references. Exposure beyond the tailnet is an owner decision (VIS-4) and is not offered by Syzygy.</p>`
    + `</section>`
    + `<section id="bundle-navigation" aria-labelledby="nav-heading"><h2 id="nav-heading">Open the dossier</h2>`
    + `<nav aria-label="Bundle contents"><ul class="nav-list">${navItems.join('')}</ul></nav>`
    + `</section>`
    + `</main></body></html>`;
}

interface ExtractedLink {
  readonly fromFile: string;
  readonly attr: string;
  readonly raw: string;
}

const URI_SCHEME_RE = /^[A-Za-z][A-Za-z0-9+.-]*:/u;
const ASCII_CONTROL_RE = /[\u0000-\u001f\u007f]/u;

/** Resolve a relative POSIX path segment-by-segment, decoding per segment AFTER splitting on `/` so percent-encoded separators
 * (`%2f`, `%5c`), ASCII control characters (C0/DEL), and traversal escapes are refused cleanly. */
function resolveRelativeBundlePath(fromFile: string, relativePath: string): string | null {
  if (ASCII_CONTROL_RE.test(relativePath) || relativePath.includes('\\') || relativePath.startsWith('/')) return null;
  const fromDir = path.posix.dirname(fromFile);
  const stack: string[] = fromDir === '.' ? [] : fromDir.split('/');
  const rawSegments = relativePath.split('/');
  for (const rawSegment of rawSegments) {
    if (rawSegment === '') return null;
    let segment: string;
    try {
      segment = decodeURIComponent(rawSegment);
    } catch {
      return null;
    }
    if (segment === '' || ASCII_CONTROL_RE.test(segment) || segment.includes('/') || segment.includes('\\')) return null;
    if (segment === '.') continue;
    if (segment === '..') {
      if (stack.length === 0) return null;
      stack.pop();
      continue;
    }
    stack.push(segment);
  }
  return stack.length === 0 ? null : stack.join('/');
}

/** Audit every HTML document in `files` using WHATWG HTML5 parsing (`scanHtmlLinkStructure`, both `scriptingEnabled: false` and `true`):
 * verify zero forbidden elements (`<base>`, `<iframe srcdoc>`), and 100% of links and `#fragment` targets are strictly relative and
 * resolve within `knownFiles`. Optional `redact` scrubs sensitive values before reporting them in failure details. */
export function auditBundleLinks(
  files: ReadonlyMap<string, string>,
  extraKnownFiles: readonly string[] = [],
  redact?: (value: string) => string,
): BundleLinkAuditResult {
  const safe = (value: string): string => (redact === undefined ? value : redact(value));
  const knownFiles = new Set<string>(files.keys());
  for (const extra of extraKnownFiles) knownFiles.add(extra);

  const idsByFile = new Map<string, ReadonlySet<string>>();
  const allLinks: ExtractedLink[] = [];
  const failures: string[] = [];
  let htmlFilesChecked = 0;

  const sortedPaths = [...files.keys()].sort(byCodeUnit);
  for (const filePath of sortedPaths) {
    if (!filePath.toLowerCase().endsWith('.html')) continue;
    htmlFilesChecked += 1;
    const scanned = scanHtmlLinkStructure(files.get(filePath)!);
    idsByFile.set(filePath, scanned.ids);
    for (const forbidden of scanned.forbiddenElements) {
      failures.push(`${safe(filePath)}: ${forbidden}`);
    }
    for (const link of scanned.links) {
      allLinks.push({ fromFile: filePath, attr: link.attr, raw: link.raw });
    }
  }

  if (htmlFilesChecked === 0) {
    return { ok: false, reason: 'bundle contains zero HTML files to audit', details: ['no .html files found'] };
  }

  let linksChecked = 0;
  let fragmentsChecked = 0;

  for (const link of allLinks) {
    linksChecked += 1;
    const fromSafe = safe(link.fromFile);
    const attrSafe = safe(link.attr);
    if (ASCII_CONTROL_RE.test(link.raw)) {
      failures.push(`${fromSafe} (${attrSafe}): link reference contains forbidden ASCII control characters`);
      continue;
    }
    const raw = link.raw.trim();
    if (raw === '') {
      failures.push(`${fromSafe} (${attrSafe}): empty link reference`);
      continue;
    }
    if (raw.startsWith('/')) {
      failures.push(`${fromSafe} (${attrSafe}): non-relative root/protocol-relative reference ${JSON.stringify(safe(raw))}`);
      continue;
    }
    if (URI_SCHEME_RE.test(raw)) {
      failures.push(`${fromSafe} (${attrSafe}): external or URI-scheme reference ${JSON.stringify(safe(raw))} is forbidden in portable bundle`);
      continue;
    }
    const hashAt = raw.indexOf('#');
    const pathAndQuery = hashAt === -1 ? raw : raw.slice(0, hashAt);
    const rawFragment = hashAt === -1 ? null : raw.slice(hashAt + 1);
    if (pathAndQuery.includes('?')) {
      failures.push(`${fromSafe} (${attrSafe}): query string reference ${JSON.stringify(safe(raw))} is not supported in static bundle`);
      continue;
    }

    let targetFile: string;
    if (pathAndQuery === '') {
      targetFile = link.fromFile;
    } else {
      const resolved = resolveRelativeBundlePath(link.fromFile, pathAndQuery);
      if (resolved === null) {
        failures.push(`${fromSafe} (${attrSafe}): link ${JSON.stringify(safe(raw))} escapes bundle root or is malformed`);
        continue;
      }
      if (!knownFiles.has(resolved)) {
        failures.push(`${fromSafe} (${attrSafe}): broken relative link ${JSON.stringify(safe(raw))} -> ${safe(resolved)} does not exist`);
        continue;
      }
      targetFile = resolved;
    }

    if (rawFragment !== null) {
      fragmentsChecked += 1;
      if (rawFragment === '') {
        failures.push(`${fromSafe} (${attrSafe}): empty fragment in ${JSON.stringify(safe(raw))}`);
        continue;
      }
      let fragment: string;
      try {
        fragment = decodeURIComponent(rawFragment);
      } catch {
        failures.push(`${fromSafe} (${attrSafe}): malformed percent-encoded fragment in ${JSON.stringify(safe(raw))}`);
        continue;
      }
      if (ASCII_CONTROL_RE.test(fragment)) {
        failures.push(`${fromSafe} (${attrSafe}): decoded fragment contains forbidden ASCII control characters`);
        continue;
      }
      const targetIds = idsByFile.get(targetFile);
      if (targetIds === undefined || !targetIds.has(fragment)) {
        failures.push(`${fromSafe} (${attrSafe}): broken fragment #${safe(fragment)} in ${safe(targetFile)}`);
      }
    }
  }

  if (failures.length > 0) {
    return {
      ok: false,
      reason: `bundle link audit failed with ${failures.length} forbidden, broken, or non-relative reference(s) out of ${linksChecked} checked`,
      details: failures.slice(0, 50),
    };
  }
  if (linksChecked === 0) {
    return { ok: false, reason: 'bundle audit found zero links across HTML pages (vacuous denominator refused)', details: ['linksChecked === 0'] };
  }
  return { ok: true, htmlFilesChecked, linksChecked, fragmentsChecked };
}

function collectStrings(value: unknown, out: string[]): void {
  if (typeof value === 'string') {
    out.push(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, out);
    return;
  }
  if (isRecord(value)) {
    for (const [k, v] of Object.entries(value)) {
      out.push(k);
      collectStrings(v, out);
    }
  }
}

/** Extract exactly one review-status channel entry; refuses missing or duplicate entries fail-closed. */
function parseReviewStatusChannel(
  items: readonly unknown[],
  id: 'review-status/fidelity' | 'review-status/design',
  countsPrefix: string,
): BundleReviewChannelStatus | null {
  const matches: Readonly<Record<string, unknown>>[] = [];
  for (const item of items) {
    if (isRecord(item) && item['id'] === id) matches.push(item);
  }
  if (matches.length !== 1) return null;
  const found = matches[0]!;
  const text = found['text'];
  const label = found['label'];
  if (typeof text !== 'string' || text.trim() === '') return null;
  if (label !== 'Inferred' && label !== 'Unknown') return null;
  const counts = label === 'Inferred' && text.startsWith(countsPrefix);
  return { counts, text, label };
}

function deriveReviewState(fastMode: boolean, fidelity: BundleReviewChannelStatus, design: BundleReviewChannelStatus): BundleReviewState | string {
  if (fastMode) {
    if (fidelity.counts || design.counts) {
      return 'fast-mode site reports a counted review in machine.json; failing closed';
    }
    return {
      status: 'fast-draft-unreviewed',
      summary: 'Unreviewed fast draft (0 independent inventory, 0 fidelity review, 0 rendered-design review)',
      label: 'Unknown',
      fidelity,
      design,
    };
  }
  if (fidelity.counts && design.counts) {
    return {
      status: 'reviewed',
      summary: 'Reviewed (fidelity review and rendered-design review counted at render; verdicts are Inferred)',
      label: 'Inferred',
      fidelity,
      design,
    };
  }
  if (fidelity.counts || design.counts) {
    return {
      status: 'partially-reviewed',
      summary: 'Partially reviewed (only one of fidelity or rendered-design review counted at render; uncounted review remains Unknown)',
      label: 'Unknown',
      fidelity,
      design,
    };
  }
  return {
    status: 'unreviewed',
    summary: 'Not reviewed (no fidelity review or rendered-design review counted at render; Unknown)',
    label: 'Unknown',
    fidelity,
    design,
  };
}

function sameReviewChannel(a: BundleReviewChannelStatus, b: BundleReviewChannelStatus): boolean {
  return a.counts === b.counts && a.text === b.text && a.label === b.label;
}

function sameReviewState(a: BundleReviewState, b: BundleReviewState): boolean {
  return a.status === b.status
    && a.summary === b.summary
    && a.label === b.label
    && sameReviewChannel(a.fidelity, b.fidelity)
    && sameReviewChannel(a.design, b.design);
}

function readRenderStepDate(runDir: string, siteNumber: number): { readonly ok: true; readonly renderedAt: string | null } | { readonly ok: false; readonly reason: string } {
  const stepsPath = path.join(runDir, RUN_LAYOUT.steps);
  let bytes: Buffer;
  try {
    bytes = readBoundedFile(stepsPath, RUN_TREE_BOUNDS.log, { followLink: false });
  } catch (cause) {
    if (isMissingEntry(stepsPath, cause)) return { ok: true, renderedAt: null };
    return { ok: false, reason: `steps.jsonl cannot be read (${readCause(cause, RUN_TREE_BOUNDS.log)})` };
  }
  let text: string;
  try {
    text = UTF8_FATAL.decode(bytes);
  } catch {
    return { ok: false, reason: 'steps.jsonl is not valid UTF-8 text' };
  }
  const targetSite = `site/${siteNumber}`;
  let latest: string | null = null;
  const lines = text.split('\n');
  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx]!;
    if (line.trim() === '') continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      return { ok: false, reason: `steps.jsonl line ${idx + 1} is malformed JSON` };
    }
    if (!isRecord(parsed)) {
      return { ok: false, reason: `steps.jsonl line ${idx + 1} is not a JSON object` };
    }
    if (parsed['step'] === 'render' && parsed['outcome'] === 'rendered' && parsed['site'] === targetSite) {
      const at = parsed['at'];
      if (typeof at !== 'string' || !INSTANT_RE.test(at) || Number.isNaN(Date.parse(at))) {
        return { ok: false, reason: `steps.jsonl line ${idx + 1} carries an invalid render timestamp` };
      }
      latest = at;
    }
  }
  return { ok: true, renderedAt: latest };
}

interface SiteFileRecord {
  readonly text: string;
  readonly rawBytes: Buffer;
}

function isSecretPathOrText(screen: DossierScreen, value: string): boolean {
  try {
    if (screen.screenBody(value) === 'secret-detector-match') return true;
    const pathOutcome = screen.screenPath(value);
    if (pathOutcome === 'secret-detector-match' || pathOutcome === 'denied-path') return true;
    return false;
  } catch {
    return true;
  }
}

function readSiteStrictly(
  siteDir: string,
  siteNumber: number,
  screen: DossierScreen,
): { readonly ok: true; readonly files: Map<string, SiteFileRecord> } | { readonly ok: false; readonly stage: 'ablation-variant' | 'screen' | 'site'; readonly reason: string } {
  let dirStats: fs.Stats;
  try {
    dirStats = fs.lstatSync(siteDir);
  } catch (cause) {
    return { ok: false, stage: 'site', reason: `site/${siteNumber} cannot be read (${readCause(cause)})` };
  }
  if (dirStats.isSymbolicLink() || !dirStats.isDirectory()) {
    return { ok: false, stage: 'site', reason: `site/${siteNumber} is not a real directory` };
  }

  const files = new Map<string, SiteFileRecord>();
  let totalBytes = 0;

  const walk = (dir: string, prefix: string, depth: number): { readonly stage: 'ablation-variant' | 'screen' | 'site'; readonly reason: string } | null => {
    if (depth > BUNDLE_MAX_DEPTH) {
      return { stage: 'site', reason: `site/${siteNumber} exceeds maximum directory depth (${BUNDLE_MAX_DEPTH})` };
    }
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (cause) {
      return { stage: 'site', reason: `site/${siteNumber} directory cannot be listed (${readCause(cause)})` };
    }
    for (const entry of entries.sort((a, b) => byCodeUnit(a.name, b.name))) {
      const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
      // Screen every site path BEFORE reading or echoing it in any refusal or manifest (SEC-5 fail-closed).
      if (isSecretPathOrText(screen, rel) || isSecretPathOrText(screen, entry.name)) {
        return { stage: 'screen', reason: `a path inside site/${siteNumber} matches an unchanged SEC-5 secret detector; bundle refused fail-closed` };
      }
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) {
        return { stage: 'site', reason: `${rel} in site/${siteNumber} is a symbolic link; symbolic links are refused` };
      }
      if (entry.name === FIGURE_ABLATION_MARKER_FILE) {
        const marker = inspectAblationMarkerPath(full, `site/${siteNumber}/${rel}`);
        return { stage: 'ablation-variant', reason: marker.allowed ? `figure-ablation marker ${rel} in site/${siteNumber} cannot be bundled` : marker.reason };
      }
      let stats: fs.Stats;
      try {
        stats = fs.lstatSync(full);
      } catch (cause) {
        return { stage: 'site', reason: `${rel} in site/${siteNumber} cannot be inspected (${readCause(cause)})` };
      }
      if (stats.isSymbolicLink()) {
        return { stage: 'site', reason: `${rel} in site/${siteNumber} is a symbolic link; symbolic links are refused` };
      }
      if (stats.isDirectory()) {
        const nested = walk(full, rel, depth + 1);
        if (nested !== null) return nested;
        continue;
      }
      if (!stats.isFile()) {
        return { stage: 'site', reason: `${rel} in site/${siteNumber} is not a regular file` };
      }
      if (ASCII_CONTROL_RE.test(rel) || !isDossierPagePath(`${BUNDLE_DOSSIER_DIR}/${rel}`)) {
        return { stage: 'site', reason: `${rel} in site/${siteNumber} is not a lawful dossier path` };
      }
      const lower = rel.toLowerCase();
      if (!lower.endsWith('.html') && !lower.endsWith('.json')) {
        return { stage: 'site', reason: `${rel} in site/${siteNumber} has an unsupported file extension (only .html and .json are admitted)` };
      }
      if (files.size >= BUNDLE_MAX_FILES) {
        return { stage: 'site', reason: `site/${siteNumber} exceeds the ${BUNDLE_MAX_FILES}-file bundle limit` };
      }
      const remaining = BUNDLE_MAX_BYTES - totalBytes;
      if (remaining <= 0) {
        return { stage: 'site', reason: `site/${siteNumber} exceeds the ${BUNDLE_MAX_BYTES}-byte bundle limit` };
      }
      let rawBytes: Buffer;
      try {
        rawBytes = readBoundedFile(full, remaining, { followLink: false });
      } catch (cause) {
        if (cause instanceof NotARegularFileError) return { stage: 'site', reason: `${rel} in site/${siteNumber} is not a regular file` };
        if (cause instanceof BoundedJsonError && cause.code === 'byte-limit') return { stage: 'site', reason: `site/${siteNumber} exceeds the ${BUNDLE_MAX_BYTES}-byte bundle limit` };
        return { stage: 'site', reason: `${rel} in site/${siteNumber} cannot be read (${readCause(cause, remaining)})` };
      }
      totalBytes += rawBytes.byteLength;
      let text: string;
      try {
        text = UTF8_FATAL.decode(rawBytes);
      } catch {
        return { stage: 'site', reason: `${rel} in site/${siteNumber} is not valid UTF-8 text` };
      }
      if (lower.endsWith('.html')) {
        if (isNoFiguresVariantHtml(text)) {
          return { stage: 'ablation-variant', reason: `figure-ablation marker found in ${rel} of site/${siteNumber}; ablation variants cannot be bundled` };
        }
        const csp = pageSinkCspFinding(text);
        if (csp !== null) {
          if (isSecretPathOrText(screen, csp)) {
            return { stage: 'screen', reason: `${rel} in site/${siteNumber} failed CSP check and matched an unchanged SEC-5 secret detector; bundle refused fail-closed` };
          }
          return { stage: 'site', reason: `${rel} in site/${siteNumber} failed CSP check: ${csp}` };
        }
        const script = pageSinkScriptFinding(text, PAGE_SINK_CONTRACT);
        if (script !== null) {
          if (isSecretPathOrText(screen, script)) {
            return { stage: 'screen', reason: `${rel} in site/${siteNumber} failed script check and matched an unchanged SEC-5 secret detector; bundle refused fail-closed` };
          }
          return { stage: 'site', reason: `${rel} in site/${siteNumber} failed script check: ${script}` };
        }
      }
      files.set(rel, { text, rawBytes });
    }
    return null;
  };

  const fault = walk(siteDir, '', 0);
  if (fault !== null) return { ok: false, ...fault };
  return { ok: true, files };
}

/** Export one rendered site of `<run>` into a portable single-directory bundle at `request.outDir`. Writes nothing into `<run>`. */
export async function bundleRun(runDir: string, request: BundleRequest, deps: BundleDeps): Promise<BundleResult> {
  const refuse = (stage: BundleStage, reason: string, details?: readonly string[]): BundleResult => ({
    ok: false,
    refusal: { command: 'bundle', outcome: 'refused', stage, reason, ...(details === undefined ? {} : { details }), disclosures: DISCLOSURES },
  });

  const runPathFault = hasRawPathFault(runDir, 'run directory');
  if (runPathFault !== null) return refuse('run', runPathFault);
  const outPathFault = hasRawPathFault(request.outDir, 'output directory');
  if (outPathFault !== null) return refuse('out', outPathFault);

  if (request.site !== undefined && (!SITE_NUM_RE.test(request.site) || !Number.isSafeInteger(Number(request.site)))) {
    return refuse('site-arg', `--site must be a non-negative integer; got ${JSON.stringify(request.site)}`);
  }

  const absRun = path.resolve(runDir);
  const absOut = path.resolve(request.outDir);

  const runLinkFault = rejectSymlinkAncestors(absRun, 'run directory');
  if (runLinkFault !== null) return refuse('run', runLinkFault);
  let runStats: fs.Stats;
  try {
    runStats = fs.lstatSync(absRun);
  } catch (cause) {
    return refuse('run', `run directory ${absRun} cannot be read (${readCause(cause)})`);
  }
  if (runStats.isSymbolicLink() || !runStats.isDirectory()) {
    return refuse('run', `run directory ${absRun} is not a real directory`);
  }

  const outLinkFault = rejectSymlinkAncestors(absOut, 'output directory');
  if (outLinkFault !== null) return refuse('out', outLinkFault);
  let outExists = false;
  try {
    fs.lstatSync(absOut);
    outExists = true;
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code !== 'ENOENT') {
      return refuse('out', `output directory ${absOut} cannot be inspected (${readCause(cause)})`);
    }
  }
  if (outExists) {
    return refuse('out', `output directory ${absOut} already exists; choose a new directory path`);
  }
  if (within(absOut, absRun) || within(absRun, absOut)) {
    return refuse('out', `output directory ${absOut} must not overlap the run directory ${absRun}`);
  }

  // Ablation markers at run root
  const rootMarker = inspectAblationMarkerPath(path.join(absRun, FIGURE_ABLATION_MARKER_FILE), FIGURE_ABLATION_MARKER_FILE);
  if (!rootMarker.allowed) return refuse('ablation-variant', rootMarker.reason);

  // Read run.json strictly (followLink: false)
  const runJsonPath = path.join(absRun, RUN_LAYOUT.config);
  let runJsonBytes: Buffer;
  try {
    runJsonBytes = readBoundedFile(runJsonPath, RUN_TREE_BOUNDS.runRecord, { followLink: false });
  } catch (cause) {
    return refuse('run', `run.json cannot be read (${readCause(cause, RUN_TREE_BOUNDS.runRecord)})`);
  }
  let runJsonText: string;
  try {
    runJsonText = UTF8_FATAL.decode(runJsonBytes);
  } catch {
    return refuse('run', 'run.json is not valid UTF-8 text');
  }
  const parsedRun = readRunRecord(runJsonText);
  if (!parsedRun.ok) return refuse('run', parsedRun.detail);
  const runRecord = parsedRun.record;
  const { subject, declared } = runRecord;
  const runFast = runRecord.fast === true;

  // Check output directory does not overlap the recorded clone directory (fail closed on unresolvable clone path)
  const lexicalClone = path.resolve(subject.clone.path);
  if (within(absOut, lexicalClone) || within(lexicalClone, absOut)) {
    return refuse('out', `output directory ${absOut} must not overlap the observed clone directory ${lexicalClone}`);
  }
  const cloneIntent = resolvePathIntent(subject.clone.path);
  if (!cloneIntent.resolved) {
    return refuse('run', `recorded clone path could not be resolved safely (${cloneIntent.reason}): ${cloneIntent.detail}`);
  }
  if (within(absOut, cloneIntent.realPath) || within(cloneIntent.realPath, absOut)) {
    return refuse('out', `output directory ${absOut} must not overlap the observed clone directory ${cloneIntent.realPath}`);
  }

  // Check optional brief.json fail-closed when present
  const briefPath = path.join(absRun, RUN_LAYOUT.briefRecord);
  let briefBytes: Buffer | null = null;
  try {
    briefBytes = readBoundedFile(briefPath, BRIEF_RECORD_MAX_BYTES, { followLink: false });
  } catch (cause) {
    if (!isMissingEntry(briefPath, cause)) {
      return refuse('run', `brief.json cannot be read (${readCause(cause, BRIEF_RECORD_MAX_BYTES)})`);
    }
  }
  if (briefBytes !== null) {
    let briefParsed: unknown;
    try {
      briefParsed = parseBoundedJson(UTF8_FATAL.decode(briefBytes), BRIEF_JSON_LIMITS);
    } catch {
      return refuse('run', 'brief.json is not valid bounded JSON');
    }
    if (!isRecord(briefParsed)) return refuse('run', 'brief.json is not a JSON object');
    if (Object.hasOwn(briefParsed, 'fast') && briefParsed['fast'] !== true) {
      return refuse('fast-mode', 'brief.json carries a non-true fast flag; failing closed');
    }
    const briefFast = briefParsed['fast'] === true;
    if (briefFast !== runFast) {
      return refuse('fast-mode', `brief.json fast flag (${briefFast}) disagrees with run.json fast flag (${runFast}); failing closed`);
    }
  }

  // Load SEC-5 screening policy BEFORE inspecting site files so every path and string is screened fail-closed
  const screenLoad = await screenLoaderOf(deps.loadScreen, deps.sources.recordsRoot, deps.now())(placementSubjectOf(subject));
  if (!screenLoad.ok) return refuse('screen', `SEC-5 screening policy could not be loaded: ${screenLoad.why}`);
  const { screen } = screenLoad;

  // Inspect site/ directory and pick siteNumber
  const siteRoot = path.join(absRun, RUN_LAYOUT.site);
  let siteRootStats: fs.Stats;
  try {
    siteRootStats = fs.lstatSync(siteRoot);
  } catch (cause) {
    return refuse('site', `no rendered site found under ${absRun} (${readCause(cause)})`);
  }
  if (siteRootStats.isSymbolicLink() || !siteRootStats.isDirectory()) {
    return refuse('site', `site directory in ${absRun} is not a real directory`);
  }
  const siteMarker = inspectAblationMarkerPath(path.join(siteRoot, FIGURE_ABLATION_MARKER_FILE), `site/${FIGURE_ABLATION_MARKER_FILE}`);
  if (!siteMarker.allowed) return refuse('ablation-variant', siteMarker.reason);

  let siteNumber: number;
  if (request.site !== undefined) {
    siteNumber = Number(request.site);
  } else {
    let entries: string[];
    try {
      entries = fs.readdirSync(siteRoot);
    } catch (cause) {
      return refuse('site', `site directory cannot be listed (${readCause(cause)})`);
    }
    const numbers: number[] = [];
    for (const name of entries) {
      if (!SITE_NUM_RE.test(name)) continue;
      const n = Number(name);
      if (!Number.isSafeInteger(n)) {
        return refuse('site', `site directory contains out-of-range numeric site name ${JSON.stringify(name)}`);
      }
      numbers.push(n);
    }
    if (numbers.length === 0) {
      return refuse('site', `no rendered site found under ${siteRoot}: run \`syzygy dossier render ${absRun}\` first`);
    }
    siteNumber = numbers.reduce((max, n) => (n > max ? n : max), numbers[0]!);
  }

  // Read steps.jsonl strictly for deterministic render timestamp (fail-closed if symlink/corrupt)
  const stepDate = readRenderStepDate(absRun, siteNumber);
  if (!stepDate.ok) return refuse('run', stepDate.reason);
  const date = stepDate.renderedAt ?? subject.pinnedRevision.pinnedAt;
  const dateBasis: 'render-step' | 'pinned-at' = stepDate.renderedAt !== null ? 'render-step' : 'pinned-at';

  // Read every file in site/<n>/ strictly with SEC-5 path screening and exact byte preservation
  const siteDir = path.join(siteRoot, String(siteNumber));
  const siteRead = readSiteStrictly(siteDir, siteNumber, screen);
  if (!siteRead.ok) return refuse(siteRead.stage, siteRead.reason);
  const siteFiles = siteRead.files;

  if (!siteFiles.has('index.html')) {
    return refuse('site', `site/${siteNumber} is missing index.html`);
  }
  const machineEntry = siteFiles.get('machine.json');
  if (machineEntry === undefined) {
    return refuse('site', `site/${siteNumber} is missing machine.json`);
  }
  let machineParsed: unknown;
  try {
    machineParsed = parseBoundedJson(machineEntry.text, MACHINE_JSON_LIMITS);
  } catch {
    return refuse('site', `site/${siteNumber}/machine.json is not valid bounded JSON`);
  }
  if (!isRecord(machineParsed) || machineParsed['format'] !== 'polaris-dossier-local-machine-view/1') {
    return refuse('site', `site/${siteNumber}/machine.json is not a valid polaris-dossier-local-machine-view/1 document`);
  }
  const title = machineParsed['title'];
  if (typeof title !== 'string' || title.trim() === '') {
    return refuse('site', `site/${siteNumber}/machine.json is missing a non-empty title`);
  }
  const reviewStatusRaw = machineParsed['reviewStatus'];
  if (!Array.isArray(reviewStatusRaw)) {
    return refuse('site', `site/${siteNumber}/machine.json is missing reviewStatus array`);
  }
  const fidelity = parseReviewStatusChannel(reviewStatusRaw, 'review-status/fidelity', 'Fidelity review: one counts,');
  const design = parseReviewStatusChannel(reviewStatusRaw, 'review-status/design', 'Rendered-design review: one counts,');
  if (fidelity === null || design === null) {
    return refuse('site', `site/${siteNumber}/machine.json reviewStatus is missing or duplicates required fidelity or design entries`);
  }

  // Fail-closed fast-mode cross-check across run.json, machine.json, and 100% of rendered HTML pages
  const machineHasFastKey = Object.hasOwn(machineParsed, 'fastMode') || Object.hasOwn(machineParsed, 'fastBanner');
  if (runFast) {
    if (machineParsed['fastMode'] !== true || machineParsed['fastBanner'] !== FAST_MODE_BANNER) {
      return refuse('fast-mode', `fast-mode run site/${siteNumber}/machine.json is missing required fastMode/fastBanner metadata; failing closed`);
    }
    const missingBanner: string[] = [];
    for (const [rel, rec] of siteFiles) {
      if (!rel.toLowerCase().endsWith('.html')) continue;
      if (!scanHtmlLinkStructure(rec.text).fastDraftBannerTexts.includes(FAST_MODE_BANNER)) missingBanner.push(rel);
    }
    if (missingBanner.length > 0) {
      return refuse('fast-mode', `fast-mode site/${siteNumber} is missing required unreviewed-draft banner on ${missingBanner.length} page(s); failing closed`, missingBanner);
    }
  } else {
    if (machineHasFastKey) {
      return refuse('fast-mode', `site/${siteNumber}/machine.json carries fast-mode markers while run.json is not marked fast; failing closed`);
    }
    const unexpectedFast: string[] = [];
    for (const [rel, rec] of siteFiles) {
      if (!rel.toLowerCase().endsWith('.html')) continue;
      if (scanHtmlLinkStructure(rec.text).hasFastModeElement) {
        unexpectedFast.push(rel);
      }
    }
    if (unexpectedFast.length > 0) {
      return refuse('fast-mode', `site/${siteNumber} carries fast-mode banner markers while run.json is not marked fast; failing closed`, unexpectedFast);
    }
  }

  const reviewState = deriveReviewState(runFast, fidelity, design);
  if (typeof reviewState === 'string') return refuse('fast-mode', reviewState);

  const provenance: BundleProvenance = {
    title,
    repository: {
      url: subject.repository.url,
      repositoryId: subject.repository.repositoryId,
      role: 'observed-source',
    },
    commit: subject.pinnedRevision.commit,
    revisionLabel: subject.pinnedRevision.label,
    date,
    dateBasis,
    pinnedAt: subject.pinnedRevision.pinnedAt,
    siteNumber,
    fastMode: runFast,
    fastBanner: runFast ? FAST_MODE_BANNER : null,
    reviewState,
    declaredProvider: {
      provider: declared.agentProvider,
      agentTool: declared.agentTool,
      agentToolVersion: declared.agentToolVersion,
      model: declared.model,
      label: 'Inferred',
    },
    sourcePolicy: {
      policyId: subject.screeningPolicy.policyId,
      policyVersion: subject.screeningPolicy.policyVersion,
      sha256: subject.screeningPolicy.sha256,
      path: subject.screeningPolicy.path,
      commit: subject.screeningPolicy.commit,
      label: 'Inferred',
    },
    tailnetExposure: 'none',
  };

  // SEC-5 fail-closed screening over every provenance string before emitting anything
  const provenanceStrings: string[] = [];
  collectStrings(provenance, provenanceStrings);
  for (const str of provenanceStrings) {
    let screened: string | undefined;
    try {
      screened = screen.screenBody(str);
    } catch {
      return refuse('screen', 'SEC-5 secret screening threw on provenance metadata; failing closed');
    }
    if (screened === 'secret-detector-match') {
      return refuse('screen', 'a provenance metadata field matches an unchanged SEC-5 secret detector; bundle refused fail-closed');
    }
  }

  // Build non-circular contentDigest over dossier/* files using exact raw bytes (preserving BOM if present)
  const dossierEntries: BundleFileEntry[] = [];
  const sortedSitePaths = [...siteFiles.keys()].sort(byCodeUnit);
  for (const rel of sortedSitePaths) {
    const buf = siteFiles.get(rel)!.rawBytes;
    dossierEntries.push({
      path: `${BUNDLE_DOSSIER_DIR}/${rel}`,
      bytes: buf.byteLength,
      sha256: sha256(buf),
    });
  }
  const contentDigest = computeContentDigest(dossierEntries);

  // Render provenance first page index.html and confirm strict CSP & zero scripts
  const provenanceHtml = renderProvenancePage(provenance, contentDigest, new Set(siteFiles.keys()));
  const provCsp = pageSinkCspFinding(provenanceHtml);
  if (provCsp !== null) return refuse('site', `generated provenance page failed CSP check: ${provCsp}`);
  const provScript = pageSinkScriptFinding(provenanceHtml, PAGE_SINK_CONTRACT);
  if (provScript !== null) return refuse('site', `generated provenance page failed script check: ${provScript}`);

  // Assemble complete file maps (decoded text for link auditing, raw Buffers for byte-identical disk output)
  const provenanceBytes = Buffer.from(provenanceHtml, 'utf8');
  const bundleTextFiles = new Map<string, string>();
  const bundleByteFiles = new Map<string, Buffer>();
  bundleTextFiles.set(BUNDLE_PROVENANCE_PAGE, provenanceHtml);
  bundleByteFiles.set(BUNDLE_PROVENANCE_PAGE, provenanceBytes);
  for (const rel of sortedSitePaths) {
    const rec = siteFiles.get(rel)!;
    const bundlePath = `${BUNDLE_DOSSIER_DIR}/${rel}`;
    bundleTextFiles.set(bundlePath, rec.text);
    bundleByteFiles.set(bundlePath, rec.rawBytes);
  }

  const redactSec5 = (value: string): string => (isSecretPathOrText(screen, value) ? '[withheld: SEC-5 secret match]' : value);
  const linkAudit = auditBundleLinks(bundleTextFiles, [BUNDLE_MANIFEST_FILE], redactSec5);
  if (!linkAudit.ok) return refuse('links', linkAudit.reason, linkAudit.details);

  // Build non-circular manifestDigest over index.html + dossier/* (excluding bundle-manifest.json itself)
  const allEntries: BundleFileEntry[] = [
    ...dossierEntries,
    { path: BUNDLE_PROVENANCE_PAGE, bytes: provenanceBytes.byteLength, sha256: sha256(provenanceBytes) },
  ].sort((a, b) => byCodeUnit(a.path, b.path));

  const manifestPayload: Omit<BundleManifest, 'manifestDigest'> = {
    format: BUNDLE_MANIFEST_FORMAT,
    contentDigest,
    provenance,
    files: allEntries,
  };
  const manifestDigest = computeManifestDigest(manifestPayload);
  const manifestDoc: BundleManifest = {
    format: BUNDLE_MANIFEST_FORMAT,
    manifestDigest,
    contentDigest,
    provenance,
    files: allEntries,
  };
  const manifestJson = `${JSON.stringify(manifestDoc, null, 2)}\n`;

  // Write atomically via sibling staging directory
  const parentDir = path.dirname(absOut);
  try {
    fs.mkdirSync(parentDir, { recursive: true, mode: 0o700 });
  } catch (cause) {
    return refuse('write', `parent directory ${parentDir} could not be created (${readCause(cause)})`);
  }
  const parentLinkFault = rejectSymlinkAncestors(parentDir, 'output parent directory');
  if (parentLinkFault !== null) return refuse('out', parentLinkFault);

  const staging = path.join(parentDir, `.bundle-partial-${randomBytes(8).toString('hex')}`);
  try {
    fs.mkdirSync(staging, { mode: 0o700 });
    for (const [rel, buf] of bundleByteFiles) {
      const target = path.join(staging, rel);
      fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
      fs.writeFileSync(target, buf, { mode: 0o600, flag: 'wx' });
    }
    fs.writeFileSync(path.join(staging, BUNDLE_MANIFEST_FILE), manifestJson, { mode: 0o600, flag: 'wx' });

    // Confirm target still does not exist before atomic rename
    let existsNow = false;
    try {
      fs.lstatSync(absOut);
      existsNow = true;
    } catch (cause) {
      if ((cause as NodeJS.ErrnoException).code !== 'ENOENT') throw cause;
    }
    if (existsNow) throw new Error('output-directory-exists');
    fs.renameSync(staging, absOut);
  } catch (cause) {
    fs.rmSync(staging, { recursive: true, force: true });
    return refuse('write', `bundle could not be written to ${absOut} (${cause instanceof Error && cause.message === 'output-directory-exists' ? 'output directory already exists' : readCause(cause)})`);
  }

  const report: BundleReport = {
    format: BUNDLE_REPORT_FORMAT,
    command: 'bundle',
    outcome: 'bundled',
    run: absRun,
    siteNumber,
    out: absOut,
    entryPage: BUNDLE_PROVENANCE_PAGE,
    manifestFile: BUNDLE_MANIFEST_FILE,
    contentDigest,
    manifestDigest,
    files: allEntries.length,
    htmlPages: linkAudit.htmlFilesChecked,
    linksVerified: linkAudit.linksChecked,
    fragmentsVerified: linkAudit.fragmentsChecked,
    ...(runFast ? { fast: true as const } : {}),
    provenance,
    disclosures: DISCLOSURES,
  };
  return { ok: true, report };
}

function validateManifestEntry(value: unknown): BundleFileEntry | null {
  if (!isRecord(value)) return null;
  const keys = Object.keys(value).sort().join(',');
  if (keys !== 'bytes,path,sha256') return null;
  const p = value['path'];
  const bytes = value['bytes'];
  const digest = value['sha256'];
  if (typeof p !== 'string' || ASCII_CONTROL_RE.test(p) || !isDossierPagePath(p) || p === BUNDLE_MANIFEST_FILE) return null;
  if (p !== BUNDLE_PROVENANCE_PAGE) {
    if (!p.startsWith(`${BUNDLE_DOSSIER_DIR}/`)) return null;
    const lower = p.toLowerCase();
    if (!lower.endsWith('.html') && !lower.endsWith('.json')) return null;
    if (p.split('/').includes(FIGURE_ABLATION_MARKER_FILE)) return null;
  }
  if (typeof bytes !== 'number' || !Number.isSafeInteger(bytes) || bytes < 0) return null;
  if (typeof digest !== 'string' || !SHA256_HEX_RE.test(digest)) return null;
  return { path: p, bytes, sha256: digest };
}

function validateProvenance(value: unknown): BundleProvenance | string {
  if (!isRecord(value)) return 'provenance must be an object';
  const expectedKeys = ['commit', 'date', 'dateBasis', 'declaredProvider', 'fastBanner', 'fastMode', 'pinnedAt', 'repository', 'reviewState', 'revisionLabel', 'siteNumber', 'sourcePolicy', 'tailnetExposure', 'title'];
  if (Object.keys(value).sort().join(',') !== expectedKeys.join(',')) return 'provenance keys do not match schema';

  const title = value['title'];
  const commit = value['commit'];
  const revisionLabel = value['revisionLabel'];
  const date = value['date'];
  const dateBasis = value['dateBasis'];
  const pinnedAt = value['pinnedAt'];
  const siteNumber = value['siteNumber'];
  const fastMode = value['fastMode'];
  const fastBanner = value['fastBanner'];
  const tailnetExposure = value['tailnetExposure'];

  if (typeof title !== 'string' || title.trim() === '') return 'provenance.title must be non-empty string';
  if (typeof commit !== 'string' || !COMMIT_HEX_RE.test(commit)) return 'provenance.commit must be a full commit SHA';
  if (typeof revisionLabel !== 'string' || revisionLabel.trim() === '') return 'provenance.revisionLabel must be non-empty string';
  if (typeof date !== 'string' || !INSTANT_RE.test(date) || Number.isNaN(Date.parse(date))) return 'provenance.date must be a UTC ISO-8601 instant';
  if (dateBasis !== 'render-step' && dateBasis !== 'pinned-at') return 'provenance.dateBasis must be render-step or pinned-at';
  if (typeof pinnedAt !== 'string' || !INSTANT_RE.test(pinnedAt) || Number.isNaN(Date.parse(pinnedAt))) return 'provenance.pinnedAt must be a UTC ISO-8601 instant';
  if (typeof siteNumber !== 'number' || !Number.isSafeInteger(siteNumber) || siteNumber < 0) return 'provenance.siteNumber must be a non-negative integer';
  if (typeof fastMode !== 'boolean') return 'provenance.fastMode must be a boolean';
  if (fastMode ? fastBanner !== FAST_MODE_BANNER : fastBanner !== null) return 'provenance.fastBanner inconsistent with fastMode';
  if (tailnetExposure !== 'none') return 'provenance.tailnetExposure must be "none"';

  const repo = value['repository'];
  if (!isRecord(repo) || Object.keys(repo).sort().join(',') !== 'repositoryId,role,url'
    || typeof repo['url'] !== 'string' || repo['url'].trim() === ''
    || typeof repo['repositoryId'] !== 'string' || repo['repositoryId'].trim() === ''
    || repo['role'] !== 'observed-source') {
    return 'provenance.repository is invalid';
  }

  const provider = value['declaredProvider'];
  if (!isRecord(provider) || Object.keys(provider).sort().join(',') !== 'agentTool,agentToolVersion,label,model,provider'
    || typeof provider['provider'] !== 'string' || provider['provider'].trim() === ''
    || typeof provider['agentTool'] !== 'string' || provider['agentTool'].trim() === ''
    || typeof provider['agentToolVersion'] !== 'string' || provider['agentToolVersion'].trim() === ''
    || typeof provider['model'] !== 'string' || provider['model'].trim() === ''
    || provider['label'] !== 'Inferred') {
    return 'provenance.declaredProvider is invalid';
  }

  const policy = value['sourcePolicy'];
  if (!isRecord(policy) || Object.keys(policy).sort().join(',') !== 'commit,label,path,policyId,policyVersion,sha256'
    || typeof policy['policyId'] !== 'string' || policy['policyId'].trim() === ''
    || typeof policy['policyVersion'] !== 'string' || policy['policyVersion'].trim() === ''
    || typeof policy['sha256'] !== 'string' || !SHA256_HEX_RE.test(policy['sha256'])
    || typeof policy['path'] !== 'string' || policy['path'].trim() === ''
    || typeof policy['commit'] !== 'string' || !COMMIT_HEX_RE.test(policy['commit'])
    || policy['label'] !== 'Inferred') {
    return 'provenance.sourcePolicy is invalid';
  }

  const review = value['reviewState'];
  const validStatus = (s: unknown): s is BundleReviewStatusKind =>
    s === 'reviewed' || s === 'partially-reviewed' || s === 'unreviewed' || s === 'fast-draft-unreviewed';
  const validChannel = (c: unknown): c is BundleReviewChannelStatus =>
    isRecord(c) && Object.keys(c).sort().join(',') === 'counts,label,text'
    && typeof c['counts'] === 'boolean' && typeof c['text'] === 'string' && c['text'].trim() !== ''
    && (c['label'] === 'Inferred' || c['label'] === 'Unknown');
  if (!isRecord(review) || Object.keys(review).sort().join(',') !== 'design,fidelity,label,status,summary'
    || !validStatus(review['status']) || typeof review['summary'] !== 'string' || review['summary'].trim() === ''
    || (review['label'] !== 'Inferred' && review['label'] !== 'Unknown')
    || !validChannel(review['fidelity']) || !validChannel(review['design'])) {
    return 'provenance.reviewState is invalid';
  }
  const derived = deriveReviewState(fastMode, review['fidelity'], review['design']);
  if (typeof derived === 'string') return derived;
  if (!sameReviewState(review as unknown as BundleReviewState, derived)) {
    return 'provenance.reviewState is internally inconsistent with fastMode and fidelity/design channels';
  }

  return value as unknown as BundleProvenance;
}

/** Independently verify a portable dossier bundle directory from any location:
 * - Rejects symlinks, traversal, non-regular files, unsupported extensions, figure-ablation markers, missing files, and unexpected extra files.
 * - Recomputes every file's byte count and SHA-256, `contentDigest`, and `manifestDigest`.
 * - Verifies `index.html` matches deterministic `renderProvenancePage(...)` output byte-for-byte, cross-checks `dossier/machine.json`
 *   (`format`, `title`, `reviewStatus`, and fast-mode metadata) against `provenance`, verifies strict CSP and zero `<script>` on every HTML page,
 *   and verifies fast-draft banner consistency.
 * - Audits 100% of links and `#fragment` targets across all bundled HTML pages via WHATWG HTML5 parsing with explicit denominators. */
export function verifyDossierBundle(bundleDir: string): BundleVerifyResult {
  const pathFault = hasRawPathFault(bundleDir, 'bundle directory');
  if (pathFault !== null) return { ok: false, reason: pathFault };
  const absBundle = path.resolve(bundleDir);
  const linkFault = rejectSymlinkAncestors(absBundle, 'bundle directory');
  if (linkFault !== null) return { ok: false, reason: linkFault };

  let rootStats: fs.Stats;
  try {
    rootStats = fs.lstatSync(absBundle);
  } catch (cause) {
    return { ok: false, reason: `bundle directory ${absBundle} cannot be read (${readCause(cause)})` };
  }
  if (rootStats.isSymbolicLink() || !rootStats.isDirectory()) {
    return { ok: false, reason: `bundle path ${absBundle} is not a real directory` };
  }

  // Read and parse bundle-manifest.json strictly
  const manifestPath = path.join(absBundle, BUNDLE_MANIFEST_FILE);
  let manifestBytes: Buffer;
  try {
    manifestBytes = readBoundedFile(manifestPath, BUNDLE_MANIFEST_MAX_BYTES, { followLink: false });
  } catch (cause) {
    return { ok: false, reason: `${BUNDLE_MANIFEST_FILE} cannot be read (${readCause(cause, BUNDLE_MANIFEST_MAX_BYTES)})` };
  }
  let manifestRaw: unknown;
  try {
    manifestRaw = parseBoundedJson(UTF8_FATAL.decode(manifestBytes), BUNDLE_CANONICAL_LIMITS);
  } catch {
    return { ok: false, reason: `${BUNDLE_MANIFEST_FILE} is not valid bounded UTF-8 JSON` };
  }
  if (!isRecord(manifestRaw)
    || Object.keys(manifestRaw).sort().join(',') !== 'contentDigest,files,format,manifestDigest,provenance'
    || manifestRaw['format'] !== BUNDLE_MANIFEST_FORMAT) {
    return { ok: false, reason: `${BUNDLE_MANIFEST_FILE} does not match ${BUNDLE_MANIFEST_FORMAT}` };
  }
  const recordedContentDigest = manifestRaw['contentDigest'];
  const recordedManifestDigest = manifestRaw['manifestDigest'];
  if (typeof recordedContentDigest !== 'string' || !SHA256_HEX_RE.test(recordedContentDigest)) {
    return { ok: false, reason: `${BUNDLE_MANIFEST_FILE} contentDigest is invalid` };
  }
  if (typeof recordedManifestDigest !== 'string' || !SHA256_HEX_RE.test(recordedManifestDigest)) {
    return { ok: false, reason: `${BUNDLE_MANIFEST_FILE} manifestDigest is invalid` };
  }
  const provenance = validateProvenance(manifestRaw['provenance']);
  if (typeof provenance === 'string') return { ok: false, reason: `${BUNDLE_MANIFEST_FILE} ${provenance}` };

  const filesRaw = manifestRaw['files'];
  if (!Array.isArray(filesRaw) || filesRaw.length === 0 || filesRaw.length > BUNDLE_MAX_FILES + 1) {
    return { ok: false, reason: `${BUNDLE_MANIFEST_FILE} files list is missing or out of bounds` };
  }
  const entries: BundleFileEntry[] = [];
  for (let i = 0; i < filesRaw.length; i++) {
    const entry = validateManifestEntry(filesRaw[i]);
    if (entry === null) return { ok: false, reason: `${BUNDLE_MANIFEST_FILE} files[${i}] is invalid or carries an unsupported path/extension` };
    if (i > 0 && byCodeUnit(entries[i - 1]!.path, entry.path) >= 0) {
      return { ok: false, reason: `${BUNDLE_MANIFEST_FILE} files must be strictly sorted by path with no duplicates` };
    }
    entries.push(entry);
  }

  // Recompute non-circular contentDigest and manifestDigest independently
  const dossierEntries = entries.filter((e) => e.path.startsWith(`${BUNDLE_DOSSIER_DIR}/`));
  if (dossierEntries.length === 0) {
    return { ok: false, reason: `${BUNDLE_MANIFEST_FILE} lists zero files under ${BUNDLE_DOSSIER_DIR}/` };
  }
  const nonDossierEntries = entries.filter((e) => !e.path.startsWith(`${BUNDLE_DOSSIER_DIR}/`));
  if (nonDossierEntries.length !== 1 || nonDossierEntries[0]!.path !== BUNDLE_PROVENANCE_PAGE) {
    return { ok: false, reason: `${BUNDLE_MANIFEST_FILE} must list exactly ${BUNDLE_PROVENANCE_PAGE} outside ${BUNDLE_DOSSIER_DIR}/` };
  }

  const recomputedContentDigest = computeContentDigest(dossierEntries);
  if (recomputedContentDigest !== recordedContentDigest) {
    return { ok: false, reason: `contentDigest mismatch: manifest states ${recordedContentDigest}, recomputed ${recomputedContentDigest}` };
  }
  const recomputedManifestDigest = computeManifestDigest({
    format: BUNDLE_MANIFEST_FORMAT,
    contentDigest: recordedContentDigest,
    provenance,
    files: entries,
  });
  if (recomputedManifestDigest !== recordedManifestDigest) {
    return { ok: false, reason: `manifestDigest mismatch: manifest states ${recordedManifestDigest}, recomputed ${recomputedManifestDigest}` };
  }

  // Walk the bundle directory strictly (no symlinks, no ablation markers, no extra files, no empty dirs)
  const diskFiles = new Map<string, Buffer>();
  let totalBytes = 0;

  const walk = (dir: string, prefix: string, depth: number): string | null => {
    if (depth > BUNDLE_MAX_DEPTH) return `bundle exceeds maximum directory depth (${BUNDLE_MAX_DEPTH}) at ${prefix}`;
    let dirEntries: fs.Dirent[];
    try {
      dirEntries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (cause) {
      return `bundle directory ${prefix || '.'} cannot be listed (${readCause(cause)})`;
    }
    if (prefix !== '' && dirEntries.length === 0) {
      return `bundle contains unexpected empty directory at ${prefix}`;
    }
    for (const entry of dirEntries.sort((a, b) => byCodeUnit(a.name, b.name))) {
      const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) return `bundle contains symbolic link at ${rel}`;
      if (entry.name === FIGURE_ABLATION_MARKER_FILE) return `bundle contains forbidden figure-ablation marker at ${rel}`;
      let stats: fs.Stats;
      try {
        stats = fs.lstatSync(full);
      } catch (cause) {
        return `bundle entry ${rel} cannot be inspected (${readCause(cause)})`;
      }
      if (stats.isSymbolicLink()) return `bundle contains symbolic link at ${rel}`;
      if (stats.isDirectory()) {
        const nested = walk(full, rel, depth + 1);
        if (nested !== null) return nested;
        continue;
      }
      if (!stats.isFile()) return `bundle contains non-regular file at ${rel}`;
      if (rel === BUNDLE_MANIFEST_FILE) continue;
      if (diskFiles.size >= BUNDLE_MAX_FILES + 1) return `bundle exceeds file cap (${BUNDLE_MAX_FILES + 1})`;
      const remaining = BUNDLE_MAX_BYTES + BUNDLE_MANIFEST_MAX_BYTES - totalBytes;
      if (remaining <= 0) return 'bundle exceeds total byte cap';
      let buf: Buffer;
      try {
        buf = readBoundedFile(full, remaining, { followLink: false });
      } catch (cause) {
        return `bundle file ${rel} cannot be read (${readCause(cause, remaining)})`;
      }
      totalBytes += buf.byteLength;
      diskFiles.set(rel, buf);
    }
    return null;
  };

  const walkFault = walk(absBundle, '', 0);
  if (walkFault !== null) return { ok: false, reason: walkFault };

  // Compare exact file set and verify every byte count and SHA-256
  const manifestMap = new Map<string, BundleFileEntry>(entries.map((e) => [e.path, e]));
  if (!manifestMap.has(`${BUNDLE_DOSSIER_DIR}/index.html`)) {
    return { ok: false, reason: `bundle is missing required ${BUNDLE_DOSSIER_DIR}/index.html` };
  }
  const extraFiles: string[] = [];
  for (const rel of diskFiles.keys()) {
    if (!manifestMap.has(rel)) extraFiles.push(rel);
  }
  if (extraFiles.length > 0) {
    return { ok: false, reason: `bundle contains ${extraFiles.length} unexpected unmanifested file(s)`, details: extraFiles.sort(byCodeUnit) };
  }

  const decodedFiles = new Map<string, string>();
  for (const entry of entries) {
    const buf = diskFiles.get(entry.path);
    if (buf === undefined) {
      return { ok: false, reason: `manifested file ${entry.path} is missing from bundle` };
    }
    if (buf.byteLength !== entry.bytes) {
      return { ok: false, reason: `file ${entry.path} byte size mismatch: manifest states ${entry.bytes}, disk holds ${buf.byteLength}` };
    }
    const actualSha = sha256(buf);
    if (actualSha !== entry.sha256) {
      return { ok: false, reason: `file ${entry.path} SHA-256 mismatch: manifest states ${entry.sha256}, disk holds ${actualSha}` };
    }
    let text: string;
    try {
      text = UTF8_FATAL.decode(buf);
    } catch {
      return { ok: false, reason: `file ${entry.path} is not valid UTF-8 text` };
    }
    decodedFiles.set(entry.path, text);
  }

  // Exact deterministic provenance-page match against manifest provenance and contentDigest (P3)
  const provHtml = decodedFiles.get(BUNDLE_PROVENANCE_PAGE)!;
  const dossierRelSet = new Set(dossierEntries.map((e) => e.path.slice(`${BUNDLE_DOSSIER_DIR}/`.length)));
  const expectedProvHtml = renderProvenancePage(provenance, recordedContentDigest, dossierRelSet);
  if (provHtml !== expectedProvHtml) {
    return { ok: false, reason: `provenance first page (${BUNDLE_PROVENANCE_PAGE}) does not match deterministic rendering of manifest provenance and contentDigest` };
  }

  // Cross-check dossier/machine.json format, title, reviewStatus, and fast-mode metadata against provenance (B2)
  const machineText = decodedFiles.get(`${BUNDLE_DOSSIER_DIR}/machine.json`);
  if (machineText === undefined) {
    return { ok: false, reason: `bundle is missing ${BUNDLE_DOSSIER_DIR}/machine.json` };
  }
  let machineObj: unknown;
  try {
    machineObj = parseBoundedJson(machineText, MACHINE_JSON_LIMITS);
  } catch {
    return { ok: false, reason: `${BUNDLE_DOSSIER_DIR}/machine.json is not valid bounded JSON` };
  }
  if (!isRecord(machineObj) || machineObj['format'] !== 'polaris-dossier-local-machine-view/1') {
    return { ok: false, reason: `${BUNDLE_DOSSIER_DIR}/machine.json is not a valid polaris-dossier-local-machine-view/1 document` };
  }
  if (machineObj['title'] !== provenance.title) {
    return { ok: false, reason: `${BUNDLE_DOSSIER_DIR}/machine.json title disagrees with bundle provenance title` };
  }
  if (!Array.isArray(machineObj['reviewStatus'])) {
    return { ok: false, reason: `${BUNDLE_DOSSIER_DIR}/machine.json is missing reviewStatus array` };
  }
  const machineFidelity = parseReviewStatusChannel(machineObj['reviewStatus'], 'review-status/fidelity', 'Fidelity review: one counts,');
  const machineDesign = parseReviewStatusChannel(machineObj['reviewStatus'], 'review-status/design', 'Rendered-design review: one counts,');
  if (machineFidelity === null || machineDesign === null) {
    return { ok: false, reason: `${BUNDLE_DOSSIER_DIR}/machine.json reviewStatus is missing or duplicates required fidelity or design entries` };
  }
  const expectedReviewState = deriveReviewState(provenance.fastMode, machineFidelity, machineDesign);
  if (typeof expectedReviewState === 'string') {
    return { ok: false, reason: expectedReviewState };
  }
  if (!sameReviewState(provenance.reviewState, expectedReviewState)) {
    return { ok: false, reason: `${BUNDLE_DOSSIER_DIR}/machine.json reviewStatus disagrees with bundle provenance reviewState` };
  }

  const machineHasFast = Object.hasOwn(machineObj, 'fastMode') || Object.hasOwn(machineObj, 'fastBanner');
  if (provenance.fastMode) {
    if (machineObj['fastMode'] !== true || machineObj['fastBanner'] !== FAST_MODE_BANNER) {
      return { ok: false, reason: `fast-mode bundle ${BUNDLE_DOSSIER_DIR}/machine.json is missing fastMode/fastBanner` };
    }
  } else if (machineHasFast) {
    return { ok: false, reason: `${BUNDLE_DOSSIER_DIR}/machine.json carries fast-mode markers while bundle provenance states fastMode=false` };
  }

  for (const [rel, html] of decodedFiles) {
    if (!rel.toLowerCase().endsWith('.html')) continue;
    if (isNoFiguresVariantHtml(html)) {
      return { ok: false, reason: `bundle page ${rel} carries a forbidden figure-ablation HTML marker` };
    }
    const csp = pageSinkCspFinding(html);
    if (csp !== null) return { ok: false, reason: `${rel} failed CSP check: ${csp}` };
    const script = pageSinkScriptFinding(html, PAGE_SINK_CONTRACT);
    if (script !== null) return { ok: false, reason: `${rel} failed script check: ${script}` };
    const scanned = scanHtmlLinkStructure(html);
    if (provenance.fastMode) {
      if (!scanned.fastDraftBannerTexts.includes(FAST_MODE_BANNER)) {
        return { ok: false, reason: `fast-mode bundle page ${rel} is missing the required unreviewed-draft banner` };
      }
    } else if (scanned.hasFastModeElement) {
      return { ok: false, reason: `page ${rel} carries fast-mode banner markers while bundle provenance states fastMode=false` };
    }
  }

  // Audit 100% of links and fragments across all bundled HTML pages
  const linkAudit = auditBundleLinks(decodedFiles, [BUNDLE_MANIFEST_FILE]);
  if (!linkAudit.ok) return { ok: false, reason: linkAudit.reason, details: linkAudit.details };

  return {
    ok: true,
    bundleDir: absBundle,
    filesVerified: entries.length,
    htmlFilesChecked: linkAudit.htmlFilesChecked,
    linksChecked: linkAudit.linksChecked,
    fragmentsChecked: linkAudit.fragmentsChecked,
    contentDigest: recomputedContentDigest,
    manifestDigest: recomputedManifestDigest,
    provenance,
  };
}
