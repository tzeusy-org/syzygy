import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  CONTAINMENT_KIND,
  DIAGRAM_KINDS,
  FIGURE_KINDS,
  HTML_FIGURE_KINDS,
  STATE_KIND,
  isDossierPagePath,
  parseBoundedJson,
} from '@syzygy/polaris-generation-core/live';
import { isRecord, sha256 } from '@syzygy/support';
import { CHART_KINDS } from './chart-draft.js';
import { readBoundedFile } from './check-record-read.js';
import { corpusRefusals, corpusSeal, type Corpus } from './corpus.js';
import { isMissingEntry, readCause } from './run-tree-read.js';

/** Figure-ablation measure per figure kind for pursuit 2026-11-21b R1 slice 7 (`syzygy-5dhm.112`).
 *
 * Implements R1's figure-ablation requirement (`syzygy-5dhm.1`):
 * - Tags frozen questions with the exact figure kind(s) each question tests, drawn strictly from the
 *   repository's closed figure-kind taxonomy (`DIAGRAM_KINDS`, `FIGURE_KINDS`, `CONTAINMENT_KIND`,
 *   `HTML_FIGURE_KINDS`, `STATE_KIND`, and `CHART_KINDS`).
 * - Builds a machine-marked no-figures ablation variant by replacing non-code `<figure>` elements with
 *   their structured text alternatives (preserving `<figure class="code-excerpt">` source quotations
 *   untouched) so the variant can never be mistaken for a shareable dossier.
 * - Provides a fail-closed close/render/site guard (`checkFigureAblationCloseGuard`) used by
 *   `close.ts`, `render.ts`, and `design-review.ts` so no no-figures ablation variant (whether marked
 *   by JSON marker or HTML marker, and including symlinked, non-regular, or unreadable paths) can ever
 *   be closed, re-rendered, or shared as a dossier.
 * - Computes and stores per-repository, per-figure-kind ablation gain (`withFigures - withoutFigures`)
 *   in exact micro-unit integer (`BigInt`) arithmetic to eliminate IEEE-754 summation drift, preserving
 *   exact awarded/possible counts and denominators, recording `Unknown` whenever either arm or sample
 *   is missing/unscored (VIS-2 — never zero for missing evidence), and explicitly listing every
 *   measured figure kind with `gain <= 0` for R22 (`noGainKindsForR22`). */

export const ABLATION_FIGURE_KINDS = Object.freeze([
  ...DIAGRAM_KINDS,
  ...FIGURE_KINDS,
  CONTAINMENT_KIND,
  ...HTML_FIGURE_KINDS,
  STATE_KIND,
  ...CHART_KINDS,
] as const);
export type AblationFigureKind = (typeof ABLATION_FIGURE_KINDS)[number];

const ABLATION_FIGURE_KIND_SET: ReadonlySet<string> = new Set(ABLATION_FIGURE_KINDS);
export const isAblationFigureKind = (value: unknown): value is AblationFigureKind =>
  typeof value === 'string' && ABLATION_FIGURE_KIND_SET.has(value);

/** Micro-unit scale (6 decimal places, matching `benchmark-loss-report.ts`) for exact integer score math. */
export const SCORE_MICRO_SCALE = 1_000_000;
const SCORE_MICRO_SCALE_BIGINT = 1_000_000n;

export const FIGURE_ABLATION_MARKER_FILE = 'figure-ablation-variant.json' as const;
export const FIGURE_ABLATION_MARKER_FORMAT = 'polaris-dossier-figure-ablation-variant/1' as const;
export const FIGURE_ABLATION_MARKER_MAX_BYTES = 65_536;
export const FIGURE_ABLATION_MARKER_JSON_LIMITS = Object.freeze({
  maxBytes: FIGURE_ABLATION_MARKER_MAX_BYTES,
  maxNodes: 4_096,
  maxDepth: 8,
});

/** Explicit traversal and byte caps for fail-closed site inspection in `checkFigureAblationCloseGuard`. */
export const GUARD_SITE_MAX_ENTRIES = 20_000;
export const GUARD_SITE_MAX_DEPTH = 16;
export const GUARD_SITE_MAX_TOTAL_BYTES = 64 * 1024 * 1024;
export const GUARD_HTML_FILE_MAX_BYTES = 8 * 1024 * 1024;

export const FIGURE_ABLATION_HTML_META_NAME = 'polaris-figure-ablation' as const;
export const FIGURE_ABLATION_HTML_META_CONTENT = 'no-figures; not-a-shareable-dossier' as const;
export const FIGURE_ABLATION_HTML_ATTR = 'data-polaris-figure-ablation="no-figures"' as const;

export const FIGURE_ABLATION_INPUT_FORMAT = 'polaris-benchmark-figure-ablation-input/1' as const;
export const FIGURE_ABLATION_REPORT_FORMAT = 'polaris-benchmark-figure-ablation-report/1' as const;
export const FIGURE_ABLATION_STORE_FORMAT = 'polaris-benchmark-figure-ablation-store/1' as const;

const CORPUS_ID_PATTERN = /^C[0-9]{2}$/u;
const HEX40 = /^[0-9a-f]{40}$/u;
const HEX64 = /^[0-9a-f]{64}$/u;
const compareCodeUnits = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const normalizeZero = (value: number): number => (Object.is(value, -0) || value === 0 ? 0 : value);

/** Quantize a finite non-negative score to exact integer micro-units (1e-6), returning undefined if
 * out of range or not representable at 6 decimal places (matching `benchmark-loss-report.ts`). */
export function quantizeAwardedMicros(awarded: number, possible: number): bigint | undefined {
  if (typeof awarded !== 'number' || !Number.isFinite(awarded) || awarded < 0) return undefined;
  if (typeof possible !== 'number' || !Number.isSafeInteger(possible) || possible < 1) return undefined;
  if (awarded > possible) return undefined;
  const units = Math.round(awarded * SCORE_MICRO_SCALE);
  if (!Number.isSafeInteger(units) || units / SCORE_MICRO_SCALE !== awarded) return undefined;
  return BigInt(units);
}

function exactArmTotals(awardedMicros: bigint, possibleTotal: bigint): AblationArmTotals {
  const possibleMicros = possibleTotal * SCORE_MICRO_SCALE_BIGINT;
  return {
    awarded: normalizeZero(Number(awardedMicros) / SCORE_MICRO_SCALE),
    possible: Number(possibleTotal),
    rate: normalizeZero(Number(awardedMicros) / Number(possibleMicros)),
  };
}

function exactGainMetrics(withMicros: bigint, withoutMicros: bigint, possibleTotal: bigint): {
  readonly gain: number;
  readonly awardedDelta: number;
  readonly noGainForR22: boolean;
} {
  const deltaMicros = withMicros - withoutMicros;
  const possibleMicros = possibleTotal * SCORE_MICRO_SCALE_BIGINT;
  return {
    gain: normalizeZero(Number(deltaMicros) / Number(possibleMicros)),
    awardedDelta: normalizeZero(Number(deltaMicros) / SCORE_MICRO_SCALE),
    noGainForR22: withMicros <= withoutMicros,
  };
}

// ---- Subject and corpus validation ----

export interface FigureAblationSubject {
  readonly corpusId: string;
  readonly repository: string;
  readonly commit: string;
}

function validateSubject(value: unknown, at: string, out: string[], corpus?: Corpus): FigureAblationSubject | undefined {
  if (!isRecord(value)) {
    out.push(`${at}: must be an object with corpusId, repository, and commit`);
    return undefined;
  }
  const corpusId = value['corpusId'];
  const repository = value['repository'];
  const commit = value['commit'];
  let ok = true;
  if (typeof corpusId !== 'string' || !CORPUS_ID_PATTERN.test(corpusId)) {
    out.push(`${at}.corpusId: expected C followed by two digits`);
    ok = false;
  }
  if (typeof repository !== 'string' || repository.length === 0) {
    out.push(`${at}.repository: must be a non-empty string`);
    ok = false;
  }
  if (typeof commit !== 'string' || !HEX40.test(commit)) {
    out.push(`${at}.commit: must be 40 lower-case hex digits`);
    ok = false;
  }
  if (!ok) return undefined;
  const subject: FigureAblationSubject = {
    corpusId: corpusId as string,
    repository: repository as string,
    commit: commit as string,
  };
  if (corpus !== undefined) {
    const corpusProblems = corpusRefusals(corpus);
    if (corpusProblems.length > 0) {
      out.push(`${at}: corpus document refused (${corpusProblems[0]})`);
      return undefined;
    }
    if (corpus.seal.sha256 !== corpusSeal(corpus)) {
      out.push(`${at}: corpus seal digest does not match its sealed members`);
      return undefined;
    }
    const entry = corpus.entries.find((candidate) => candidate.id === subject.corpusId);
    if (entry === undefined) {
      out.push(`${at}.corpusId: ${subject.corpusId} is not present in the corpus`);
      return undefined;
    }
    if (entry.repository !== subject.repository) {
      out.push(`${at}.repository: expected ${entry.repository} for ${subject.corpusId}, got ${subject.repository}`);
      return undefined;
    }
    if (entry.commit !== subject.commit) {
      out.push(`${at}.commit: expected ${entry.commit} for ${subject.corpusId}, got ${subject.commit}`);
      return undefined;
    }
  }
  return subject;
}

function sameSubject(a: FigureAblationSubject, b: FigureAblationSubject): boolean {
  return a.corpusId === b.corpusId && a.repository === b.repository && a.commit === b.commit;
}

// ---- No-figures ablation variant marker & builder ----

export interface FigureAblationVariantMarker {
  readonly format: typeof FIGURE_ABLATION_MARKER_FORMAT;
  readonly variant: 'no-figures';
  readonly shareable: false;
  readonly closable: false;
  readonly reason: string;
  readonly subject: FigureAblationSubject;
  readonly sourceSiteSha256: string;
  readonly variantSha256: string;
  readonly figuresReplaced: number;
  readonly pagesProcessed: number;
}

/** Validate a figure-ablation no-figures variant marker; empty when valid. */
export function ablationMarkerRefusals(value: unknown, corpus?: Corpus): string[] {
  if (!isRecord(value)) return ['$: ablation marker must be a JSON object'];
  const out: string[] = [];
  if (value['format'] !== FIGURE_ABLATION_MARKER_FORMAT) {
    out.push(`$.format: expected ${FIGURE_ABLATION_MARKER_FORMAT}`);
  }
  if (value['variant'] !== 'no-figures') {
    out.push('$.variant: expected "no-figures"');
  }
  if (value['shareable'] !== false) {
    out.push('$.shareable: must be false');
  }
  if (value['closable'] !== false) {
    out.push('$.closable: must be false');
  }
  if (typeof value['reason'] !== 'string' || value['reason'].trim().length === 0) {
    out.push('$.reason: must be a non-empty string');
  }
  validateSubject(value['subject'], '$.subject', out, corpus);
  if (typeof value['sourceSiteSha256'] !== 'string' || !HEX64.test(value['sourceSiteSha256'])) {
    out.push('$.sourceSiteSha256: must be 64 lower-case hex digits');
  }
  if (typeof value['variantSha256'] !== 'string' || !HEX64.test(value['variantSha256'])) {
    out.push('$.variantSha256: must be 64 lower-case hex digits');
  }
  if (!isCount(value['figuresReplaced'])) {
    out.push('$.figuresReplaced: must be a non-negative integer');
  }
  if (!isCount(value['pagesProcessed'])) {
    out.push('$.pagesProcessed: must be a non-negative integer');
  }
  return out;
}

const escapeHtml = (text: string): string =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

const decodeBasicEntities = (text: string): string =>
  text
    .replaceAll('&nbsp;', ' ')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');

const normalizeWhitespace = (text: string): string =>
  decodeBasicEntities(text).replace(/\s+/gu, ' ').trim();

const stripTags = (fragment: string): string =>
  normalizeWhitespace(fragment.replace(/<[^>]+>/gu, ' '));

/** Extract the inner HTML of every balanced `<tagName ...>...</tagName>` element whose opening tag
 * matches `openRe` (must include the `g` flag and capture the tag name in group 1). Handles nested
 * elements of the same tag name (e.g., nested `<div>` inside `#chart-details-*`). */
function extractBalancedInnerBlocks(html: string, openRe: RegExp): string[] {
  const results: string[] = [];
  const matcher = new RegExp(openRe.source, openRe.flags.includes('g') ? openRe.flags : `${openRe.flags}g`);
  let match: RegExpExecArray | null;
  while ((match = matcher.exec(html)) !== null) {
    const tag = (match[1] ?? '').toLowerCase();
    if (tag.length === 0) continue;
    const contentStart = match.index + match[0].length;
    const tagRe = new RegExp(`<(\\/)?${tag}\\b[^>]*>`, 'giu');
    tagRe.lastIndex = contentStart;
    let depth = 1;
    let end = -1;
    let step: RegExpExecArray | null;
    while ((step = tagRe.exec(html)) !== null) {
      if (step[1] === '/') {
        depth -= 1;
        if (depth === 0) {
          end = step.index;
          break;
        }
      } else if (!step[0].endsWith('/>')) {
        depth += 1;
      }
    }
    if (end !== -1) {
      results.push(html.slice(contentStart, end));
      matcher.lastIndex = end + tag.length + 3;
    }
  }
  return results;
}

function hasCssClass(attrs: string, className: string): boolean {
  const m = /\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/iu.exec(attrs);
  if (m === null) return false;
  const raw = m[1] ?? m[2] ?? '';
  return raw.split(/\s+/u).includes(className);
}

/** Extract the structured text alternative of one non-code `<figure>` block:
 * 1. Caption (`<figcaption>`).
 * 2. Real rendered structured text alternatives outside `<svg>` (e.g., `#chart-details-*`,
 *    `#flamegraph-details-*`, `#diagram-text-*`, `.chart-values`, `.figure-stepper`, `.figure-outline`,
 *    `.map-list`, `.deployment-list`, `Read every derived fact`, `<details class="diagram-source">`,
 *    `<p class="diagram-relationship">`, or non-SVG HTML figure text / `<img alt>`).
 * 3. Fall back to SVG `<title>`/`<desc>`/`<text>` labels ONLY when no external structured text
 *    alternative exists outside `<svg>`. */
function extractFigureTextAlternative(figureHtml: string): string {
  const parts: string[] = [];
  const pushUnique = (text: string): void => {
    const clean = text.trim();
    if (clean.length > 0 && !parts.includes(clean)) parts.push(clean);
  };

  for (const match of figureHtml.matchAll(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/giu)) {
    const caption = stripTags(match[1] ?? '');
    if (caption.length > 0) pushUnique(`Caption: ${caption}`);
  }

  // Strip `<svg>...</svg>` and `<figcaption>...</figcaption>` so we inspect only real rendered external text alternatives.
  const withoutSvg = figureHtml.replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/giu, ' ');
  const withoutSvgOrCaption = withoutSvg.replace(/<figcaption\b[^>]*>[\s\S]*?<\/figcaption>/giu, ' ');

  let foundStructuredAlternative = false;
  const addStructured = (label: string, blocks: readonly string[]): void => {
    for (const block of blocks) {
      const cleaned = stripTags(block);
      if (cleaned.length > 0) {
        pushUnique(`${label}: ${cleaned}`);
        foundStructuredAlternative = true;
      }
    }
  };

  // Optional relationship summary line on graph diagrams (outside SVG).
  for (const relMatch of withoutSvgOrCaption.matchAll(/<p\b[^>]*\bclass="[^"]*\bdiagram-relationship\b[^"]*"[^>]*>([\s\S]*?)<\/p>/giu)) {
    const rel = stripTags(relMatch[1] ?? '');
    if (rel.length > 0) pushUnique(`Relationship: ${rel}`);
  }

  // Primary structured text-alternative containers emitted by dossier-quantitative.ts, dossier-flamegraph.ts, and dossier-site.ts.
  addStructured(
    'Chart details',
    extractBalancedInnerBlocks(withoutSvgOrCaption, /<(div)\b[^>]*\bid="chart-details-[^"]*"[^>]*>/giu),
  );
  addStructured(
    'Flamegraph details',
    extractBalancedInnerBlocks(withoutSvgOrCaption, /<(div)\b[^>]*\bid="flamegraph-details-[^"]*"[^>]*>/giu),
  );
  addStructured(
    'Diagram text',
    extractBalancedInnerBlocks(withoutSvgOrCaption, /<(div|ol|ul)\b[^>]*\bid="diagram-text-[^"]*"[^>]*>/giu),
  );

  // Additional renderer text-alternative lists when not already captured via the id containers above.
  if (!foundStructuredAlternative) {
    addStructured(
      'Chart values',
      extractBalancedInnerBlocks(withoutSvgOrCaption, /<(ol|ul)\b[^>]*\bclass="[^"]*\bchart-values\b[^"]*"[^>]*>/giu),
    );
    addStructured(
      'Figure stepper',
      extractBalancedInnerBlocks(withoutSvgOrCaption, /<(ol|ul)\b[^>]*\bclass="[^"]*\bfigure-stepper\b[^"]*"[^>]*>/giu),
    );
    addStructured(
      'Figure outline',
      extractBalancedInnerBlocks(withoutSvgOrCaption, /<(ul|ol)\b[^>]*\bclass="[^"]*\bfigure-outline\b[^"]*"[^>]*>/giu),
    );
    addStructured(
      'Map list',
      extractBalancedInnerBlocks(withoutSvgOrCaption, /<(ol|ul)\b[^>]*\bclass="[^"]*\b(?:map-list|deployment-list)\b[^"]*"[^>]*>/giu),
    );
  }

  // Derived figure details or declarative source fallback when no primary text container existed.
  if (!foundStructuredAlternative) {
    for (const detailsBlock of extractBalancedInnerBlocks(withoutSvgOrCaption, /<(details)\b[^>]*>/giu)) {
      const stripped = stripTags(detailsBlock.replace(/<summary\b[^>]*>[\s\S]*?<\/summary>/giu, ' '));
      if (stripped.length > 0) {
        pushUnique(`Figure details: ${stripped}`);
        foundStructuredAlternative = true;
      }
    }
  }

  // Image alt attributes.
  for (const imgMatch of withoutSvgOrCaption.matchAll(/<img\b[^>]*\balt=(?:"([^"]*)"|'([^']*)')[^>]*>/giu)) {
    const alt = normalizeWhitespace(imgMatch[1] ?? imgMatch[2] ?? '');
    if (alt.length > 0) {
      pushUnique(`Image alt: ${alt}`);
      foundStructuredAlternative = true;
    }
  }

  // Pure HTML figures (record, stack, timeline, matrix) have no <svg> and no <img>: use remaining visible text.
  if (!foundStructuredAlternative && !/<svg\b/iu.test(figureHtml) && !/<img\b/iu.test(figureHtml)) {
    const bodyText = stripTags(withoutSvgOrCaption);
    if (bodyText.length > 0) {
      pushUnique(`Figure text: ${bodyText}`);
      foundStructuredAlternative = true;
    }
  }

  // Fallback to SVG <title>/<desc>/<text> labels ONLY when no external structured text alternative exists.
  if (!foundStructuredAlternative) {
    for (const svgMatch of figureHtml.matchAll(/<svg\b[^>]*>([\s\S]*?)<\/svg>/giu)) {
      const svgBody = svgMatch[1] ?? '';
      const labels: string[] = [];
      for (const labelMatch of svgBody.matchAll(/<(?:title|desc|text)\b[^>]*>([\s\S]*?)<\/(?:title|desc|text)>/giu)) {
        const label = stripTags(labelMatch[1] ?? '');
        if (label.length > 0 && !labels.includes(label)) labels.push(label);
      }
      if (labels.length > 0) pushUnique(`Figure text: ${labels.join('; ')}`);
    }
  }

  return parts.length > 0 ? parts.join(' | ') : 'text alternative unavailable';
}

const FIGURE_BLOCK_RE = /<figure\b([^>]*)>([\s\S]*?)<\/figure>/giu;
const ABLATION_META_TAG = `<meta name="${FIGURE_ABLATION_HTML_META_NAME}" content="${FIGURE_ABLATION_HTML_META_CONTENT}">`;
const ABLATION_BANNER_HTML = `<aside class="figure-ablation-banner" ${FIGURE_ABLATION_HTML_ATTR}>Figure-ablation no-figures variant: figures are replaced by their text alternatives. Not a shareable dossier.</aside>`;

/** Replace every non-code `<figure>...</figure>` block in one HTML page with its inert structured text
 * alternative and stamp the page with machine-readable no-figures ablation markers (meta tag, attribute,
 * banner). Preserves `<figure class="code-excerpt">` verified source quotations intact and emits no
 * `<script>` tag. */
export function replaceFiguresWithTextAlternatives(html: string): {
  readonly html: string;
  readonly figuresReplaced: number;
} {
  let figuresReplaced = 0;
  let transformed = html.replace(FIGURE_BLOCK_RE, (fullMatch, attrs: string) => {
    // Verified code excerpts (`DraftElement` kind `'code'`) are NOT figures and stay untouched.
    if (hasCssClass(attrs, 'code-excerpt')) return fullMatch;
    figuresReplaced += 1;
    const alt = extractFigureTextAlternative(fullMatch);
    return `<div class="figure-ablation-replacement" ${FIGURE_ABLATION_HTML_ATTR}><p>[Figure replaced by text alternative for ablation] ${escapeHtml(alt)}</p></div>`;
  });

  if (!transformed.includes(FIGURE_ABLATION_HTML_ATTR)) {
    if (/<html\b([^>]*)>/iu.test(transformed)) {
      transformed = transformed.replace(/<html\b([^>]*)>/iu, `<html$1 ${FIGURE_ABLATION_HTML_ATTR}>`);
    }
  }
  if (!transformed.includes(`name="${FIGURE_ABLATION_HTML_META_NAME}"`)) {
    if (/<head\b[^>]*>/iu.test(transformed)) {
      transformed = transformed.replace(/<head\b[^>]*>/iu, (head) => `${head}\n${ABLATION_META_TAG}`);
    } else {
      transformed = `${ABLATION_META_TAG}\n${transformed}`;
    }
  }
  if (!transformed.includes('class="figure-ablation-banner"')) {
    if (/<main\b[^>]*>/iu.test(transformed)) {
      transformed = transformed.replace(/<main\b[^>]*>/iu, (main) => `${main}\n${ABLATION_BANNER_HTML}`);
    } else if (/<body\b[^>]*>/iu.test(transformed)) {
      transformed = transformed.replace(/<body\b[^>]*>/iu, (body) => `${body}\n${ABLATION_BANNER_HTML}`);
    } else {
      transformed = `${ABLATION_BANNER_HTML}\n${transformed}`;
    }
  }

  return { html: transformed, figuresReplaced };
}

/** True when an HTML page carries the machine-readable no-figures ablation marker. */
export function isNoFiguresVariantHtml(html: string): boolean {
  return html.includes(`name="${FIGURE_ABLATION_HTML_META_NAME}"`) || html.includes(FIGURE_ABLATION_HTML_ATTR);
}

function siteMapDigest(files: ReadonlyMap<string, string>): string {
  const sorted = [...files.entries()].sort(([a], [b]) => compareCodeUnits(a, b));
  const payload = sorted.map(([filePath, content]) => `${filePath}\0${sha256(content)}\n`).join('');
  return sha256(payload);
}

export interface BuildNoFiguresVariantInput {
  readonly subject: FigureAblationSubject;
  readonly pages: ReadonlyMap<string, string> | Readonly<Record<string, string>>;
  readonly corpus?: Corpus;
}

export type BuildNoFiguresVariantResult =
  | {
      readonly ok: true;
      readonly files: ReadonlyMap<string, string>;
      readonly marker: FigureAblationVariantMarker;
      readonly markerJson: string;
    }
  | { readonly ok: false; readonly refusals: readonly string[] };

/** Build a deterministic, machine-marked no-figures ablation variant from rendered dossier pages.
 * Validates every page path with `isDossierPagePath`, rejects reserved marker names, requires at least
 * one `.html` page, refuses any `<script` tag in transformed HTML, replaces every non-code `<figure>`
 * with its structured text alternative, stamps HTML pages with the ablation meta tag and attribute,
 * and includes `figure-ablation-variant.json` in `files` so the variant can never be closed or shared
 * as a dossier. */
export function buildNoFiguresVariant(input: BuildNoFiguresVariantInput): BuildNoFiguresVariantResult {
  const refusals: string[] = [];
  const subject = validateSubject(input.subject, '$.subject', refusals, input.corpus);
  const entries = input.pages instanceof Map ? [...input.pages.entries()] : Object.entries(input.pages);
  if (entries.length === 0) {
    refusals.push('$.pages: at least one rendered page is required');
  }
  const sourceFiles = new Map<string, string>();
  for (const [filePath, content] of entries) {
    const baseName = filePath.split('/').at(-1);
    if (baseName === FIGURE_ABLATION_MARKER_FILE || !isDossierPagePath(filePath)) {
      refusals.push(`$.pages[${JSON.stringify(filePath)}]: invalid or reserved dossier page path`);
      continue;
    }
    if (typeof content !== 'string') {
      refusals.push(`$.pages[${JSON.stringify(filePath)}]: page content must be a string`);
      continue;
    }
    sourceFiles.set(filePath, content);
  }
  if (refusals.length > 0 || subject === undefined) return { ok: false, refusals };

  const sourceSiteSha256 = siteMapDigest(sourceFiles);
  const variantFiles = new Map<string, string>();
  let figuresReplaced = 0;
  let pagesProcessed = 0;

  for (const [filePath, content] of [...sourceFiles.entries()].sort(([a], [b]) => compareCodeUnits(a, b))) {
    if (filePath.endsWith('.html')) {
      const replaced = replaceFiguresWithTextAlternatives(content);
      if (/<script\b/iu.test(replaced.html)) {
        refusals.push(`$.pages[${JSON.stringify(filePath)}]: transformed no-figures ablation HTML must not contain a <script> tag`);
        continue;
      }
      variantFiles.set(filePath, replaced.html);
      figuresReplaced += replaced.figuresReplaced;
      pagesProcessed += 1;
    } else {
      variantFiles.set(filePath, content);
    }
  }

  if (pagesProcessed === 0 && refusals.length === 0) {
    refusals.push('$.pages: at least one .html dossier page is required');
  }
  if (refusals.length > 0) return { ok: false, refusals };

  const variantSha256 = siteMapDigest(variantFiles);
  const marker: FigureAblationVariantMarker = {
    format: FIGURE_ABLATION_MARKER_FORMAT,
    variant: 'no-figures',
    shareable: false,
    closable: false,
    reason: 'no-figures ablation variant for R1 figure-ablation measurement; figures are replaced by text alternatives and this output is never a shareable dossier',
    subject,
    sourceSiteSha256,
    variantSha256,
    figuresReplaced,
    pagesProcessed,
  };
  const markerJson = `${JSON.stringify(marker, null, 2)}\n`;
  variantFiles.set(FIGURE_ABLATION_MARKER_FILE, markerJson);

  return { ok: true, files: variantFiles, marker, markerJson };
}

// ---- Fail-closed close/render/site guard (SEC-5) ----

export type FigureAblationCloseGuardResult =
  | { readonly allowed: true }
  | { readonly allowed: false; readonly reason: string };

/** Inspect a single candidate marker file path without following symbolic links; always fails closed
 * whenever the path exists (valid, malformed, symlink, non-regular, or unreadable). */
export function inspectAblationMarkerPath(markerPath: string, label: string): FigureAblationCloseGuardResult {
  let stats: fs.Stats;
  try {
    stats = fs.lstatSync(markerPath);
  } catch (cause) {
    if (isMissingEntry(markerPath, cause)) return { allowed: true };
    return {
      allowed: false,
      reason: `figure-ablation marker ${label} could not be inspected (${readCause(cause)}); failing closed so no ablation variant can be closed or shared as a dossier`,
    };
  }
  if (stats.isSymbolicLink()) {
    return {
      allowed: false,
      reason: `figure-ablation marker ${label} is a symbolic link; failing closed so no ablation variant can be closed or shared as a dossier`,
    };
  }
  if (!stats.isFile()) {
    return {
      allowed: false,
      reason: `figure-ablation marker ${label} is not a regular file; failing closed so no ablation variant can be closed or shared as a dossier`,
    };
  }
  let bytes: Buffer;
  try {
    bytes = readBoundedFile(markerPath, FIGURE_ABLATION_MARKER_MAX_BYTES, { followLink: false });
  } catch (cause) {
    return {
      allowed: false,
      reason: `figure-ablation marker ${label} cannot be read (${readCause(cause, FIGURE_ABLATION_MARKER_MAX_BYTES)}); failing closed so no ablation variant can be closed or shared as a dossier`,
    };
  }
  let parsed: unknown;
  try {
    parsed = parseBoundedJson(new TextDecoder('utf-8', { fatal: true }).decode(bytes), FIGURE_ABLATION_MARKER_JSON_LIMITS);
  } catch {
    return {
      allowed: false,
      reason: `figure-ablation marker ${label} is present but not valid bounded UTF-8 JSON; failing closed so no ablation variant can be closed or shared as a dossier`,
    };
  }
  const problems = ablationMarkerRefusals(parsed);
  if (problems.length > 0) {
    return {
      allowed: false,
      reason: `figure-ablation marker ${label} is present (malformed: ${problems[0]}); failing closed so no ablation variant can be closed or shared as a dossier`,
    };
  }
  return {
    allowed: false,
    reason: `no-figures figure-ablation variant (${label}) cannot be closed or shared as a dossier`,
  };
}

/** Fail-closed guard for `syzygy dossier close` and `syzygy dossier render`:
 * - Refuses any run directory carrying `figure-ablation-variant.json` at the run root, directly under
 *   `site/`, or at any depth under `site/`.
 * - Fails closed if `site/` is a symbolic link or non-directory, or if any entry under `site/` is a
 *   symbolic link, special file, exceeds entry/depth/byte caps, or cannot be read.
 * - Bounded-reads every `.html` file under `site/` with `{ followLink: false }` and refuses if any page
 *   carries the no-figures HTML ablation marker (`isNoFiguresVariantHtml`), so deleting the marker JSON
 *   cannot bypass closing stamped no-figures pages. */
export function checkFigureAblationCloseGuard(runDir: string): FigureAblationCloseGuardResult {
  const rootCheck = inspectAblationMarkerPath(path.join(runDir, FIGURE_ABLATION_MARKER_FILE), FIGURE_ABLATION_MARKER_FILE);
  if (!rootCheck.allowed) return rootCheck;

  const siteRoot = path.join(runDir, 'site');
  let siteStats: fs.Stats;
  try {
    siteStats = fs.lstatSync(siteRoot);
  } catch (cause) {
    if (isMissingEntry(siteRoot, cause)) return { allowed: true };
    return {
      allowed: false,
      reason: `site directory could not be inspected for figure-ablation markers (${readCause(cause)}); failing closed`,
    };
  }
  if (siteStats.isSymbolicLink()) {
    return {
      allowed: false,
      reason: 'site directory is a symbolic link; failing closed so no ablation variant can be closed or shared as a dossier',
    };
  }
  if (!siteStats.isDirectory()) {
    return {
      allowed: false,
      reason: 'site path is not a directory; failing closed so no ablation variant can be closed or shared as a dossier',
    };
  }

  const directSiteMarker = inspectAblationMarkerPath(
    path.join(siteRoot, FIGURE_ABLATION_MARKER_FILE),
    `site/${FIGURE_ABLATION_MARKER_FILE}`,
  );
  if (!directSiteMarker.allowed) return directSiteMarker;

  const decoder = new TextDecoder('utf-8', { fatal: true });
  let seenEntries = 0;
  let totalHtmlBytes = 0;

  const walk = (dir: string, prefix: string, depth: number): FigureAblationCloseGuardResult => {
    if (depth > GUARD_SITE_MAX_DEPTH) {
      return {
        allowed: false,
        reason: `site directory exceeds maximum inspection depth (${GUARD_SITE_MAX_DEPTH}) at ${prefix}; failing closed`,
      };
    }
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (cause) {
      return {
        allowed: false,
        reason: `site directory ${prefix} could not be read for figure-ablation markers (${readCause(cause)}); failing closed`,
      };
    }
    for (const entry of entries.sort((a, b) => compareCodeUnits(a.name, b.name))) {
      seenEntries += 1;
      if (seenEntries > GUARD_SITE_MAX_ENTRIES) {
        return {
          allowed: false,
          reason: `site directory exceeds entry inspection cap (${GUARD_SITE_MAX_ENTRIES}); failing closed`,
        };
      }
      const rel = `${prefix}/${entry.name}`;
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) {
        return {
          allowed: false,
          reason: `${rel} is a symbolic link; failing closed so no ablation variant can be closed or shared as a dossier`,
        };
      }
      if (entry.isDirectory()) {
        let subStats: fs.Stats;
        try {
          subStats = fs.lstatSync(full);
        } catch (cause) {
          return {
            allowed: false,
            reason: `${rel} could not be inspected (${readCause(cause)}); failing closed`,
          };
        }
        if (subStats.isSymbolicLink() || !subStats.isDirectory()) {
          return {
            allowed: false,
            reason: `${rel} is not a real directory; failing closed`,
          };
        }
        const nested = walk(full, rel, depth + 1);
        if (!nested.allowed) return nested;
        continue;
      }
      if (!entry.isFile()) {
        return {
          allowed: false,
          reason: `${rel} is not a regular file or directory; failing closed so no ablation variant can be closed or shared as a dossier`,
        };
      }
      if (entry.name === FIGURE_ABLATION_MARKER_FILE) {
        const markerCheck = inspectAblationMarkerPath(full, rel);
        if (!markerCheck.allowed) return markerCheck;
        continue;
      }
      if (entry.name.toLowerCase().endsWith('.html')) {
        const remaining = Math.min(GUARD_HTML_FILE_MAX_BYTES, GUARD_SITE_MAX_TOTAL_BYTES - totalHtmlBytes);
        if (remaining <= 0) {
          return {
            allowed: false,
            reason: `site HTML inspection exceeded byte cap (${GUARD_SITE_MAX_TOTAL_BYTES}); failing closed`,
          };
        }
        let bytes: Buffer;
        try {
          bytes = readBoundedFile(full, remaining, { followLink: false });
        } catch (cause) {
          return {
            allowed: false,
            reason: `${rel} could not be read for figure-ablation markers (${readCause(cause, remaining)}); failing closed`,
          };
        }
        totalHtmlBytes += bytes.byteLength;
        let html: string;
        try {
          html = decoder.decode(bytes);
        } catch {
          return {
            allowed: false,
            reason: `${rel} is not valid UTF-8 text; failing closed so no ablation variant can be closed or shared as a dossier`,
          };
        }
        if (isNoFiguresVariantHtml(html)) {
          return {
            allowed: false,
            reason: `no-figures figure-ablation HTML marker found in ${rel}; ablation variants cannot be closed or shared as a dossier`,
          };
        }
      }
    }
    return { allowed: true };
  };

  return walk(siteRoot, 'site', 0);
}

// ---- Per-repository figure-ablation scoring & evaluation ----

export interface AblationScore {
  readonly awarded: number;
  readonly possible: number;
}

export interface AblationQuestionScore {
  readonly questionId: string;
  readonly score: AblationScore | null;
}

export interface FigureAblationQuestionTag {
  readonly questionId: string;
  readonly figureKinds: readonly AblationFigureKind[];
  readonly figureIds?: readonly string[];
}

export interface FigureAblationInput {
  readonly format: typeof FIGURE_ABLATION_INPUT_FORMAT;
  readonly subject: FigureAblationSubject;
  readonly questionFileSha256: string;
  readonly variantMarker: FigureAblationVariantMarker;
  readonly questionTags: readonly FigureAblationQuestionTag[];
  readonly withFigures: readonly AblationQuestionScore[];
  readonly withoutFigures: readonly AblationQuestionScore[];
}

export interface AblationArmTotals {
  readonly awarded: number;
  readonly possible: number;
  readonly rate: number;
}

export type FigureKindAblationResult =
  | {
      readonly kind: AblationFigureKind;
      readonly state: 'measured';
      readonly label: 'Inferred';
      readonly taggedQuestions: number;
      readonly scoredQuestions: number;
      readonly unscoredQuestions: 0;
      readonly withFigures: AblationArmTotals;
      readonly withoutFigures: AblationArmTotals;
      readonly gain: number;
      readonly awardedDelta: number;
      readonly noGainForR22: boolean;
    }
  | {
      readonly kind: AblationFigureKind;
      readonly state: 'unknown';
      readonly label: 'Unknown';
      readonly reason: 'no-tagged-questions' | 'unscored-questions';
      readonly taggedQuestions: number;
      readonly scoredQuestions: number;
      readonly unscoredQuestions: number;
      readonly withFigures: null;
      readonly withoutFigures: null;
      readonly gain: null;
      readonly awardedDelta: null;
      readonly noGainForR22: false;
    };

export interface RepositoryFigureAblationReport {
  readonly format: typeof FIGURE_ABLATION_REPORT_FORMAT;
  readonly subject: FigureAblationSubject;
  readonly questionFileSha256: string;
  readonly variantMarker: FigureAblationVariantMarker;
  readonly label: 'Inferred' | 'Unknown';
  readonly byFigureKind: Readonly<Record<AblationFigureKind, FigureKindAblationResult>>;
  readonly measuredKinds: readonly AblationFigureKind[];
  readonly unknownKinds: readonly AblationFigureKind[];
  readonly positiveGainKinds: readonly AblationFigureKind[];
  /** Every measured figure kind whose gain is <= 0 (no positive measured gain), listed for R22. */
  readonly noGainKindsForR22: readonly AblationFigureKind[];
}

function validateScoreValue(value: unknown, at: string, out: string[]): AblationScore | null | undefined {
  if (value === null) return null;
  if (!isRecord(value)) {
    out.push(`${at}: must be { awarded, possible } or null`);
    return undefined;
  }
  const awarded = value['awarded'];
  const possible = value['possible'];
  if (typeof awarded !== 'number' || !Number.isFinite(awarded) || awarded < 0) {
    out.push(`${at}.awarded: must be a finite non-negative number`);
    return undefined;
  }
  if (typeof possible !== 'number' || !Number.isSafeInteger(possible) || possible < 1) {
    out.push(`${at}.possible: must be a positive safe integer`);
    return undefined;
  }
  if (awarded > possible) {
    out.push(`${at}.awarded: ${awarded} exceeds possible ${possible}`);
    return undefined;
  }
  if (quantizeAwardedMicros(awarded, possible) === undefined) {
    out.push(`${at}.awarded: must be representable in exact micro-units (at most 6 decimal places)`);
    return undefined;
  }
  return { awarded: normalizeZero(awarded), possible };
}

function validateArmScores(
  value: unknown,
  at: string,
  taggedIds: ReadonlySet<string>,
  out: string[],
): Map<string, AblationScore | null> | undefined {
  if (!Array.isArray(value)) {
    out.push(`${at}: must be an array of { questionId, score }`);
    return undefined;
  }
  const map = new Map<string, AblationScore | null>();
  value.forEach((entry, index) => {
    const entryAt = `${at}[${index}]`;
    if (!isRecord(entry)) {
      out.push(`${entryAt}: must be an object`);
      return;
    }
    const questionId = entry['questionId'];
    if (typeof questionId !== 'string' || questionId.trim().length === 0) {
      out.push(`${entryAt}.questionId: must be a non-empty string`);
      return;
    }
    if (!taggedIds.has(questionId)) {
      out.push(`${entryAt}.questionId: ${questionId} is not in questionTags`);
      return;
    }
    if (map.has(questionId)) {
      out.push(`${entryAt}.questionId: duplicate score entry for ${questionId}`);
      return;
    }
    const score = validateScoreValue(entry['score'], `${entryAt}.score`, out);
    if (score !== undefined) map.set(questionId, score);
  });
  return map;
}

/** Validate a per-repository figure-ablation input; returns every refusal reason, or empty when valid. */
export function figureAblationInputRefusals(value: unknown, corpus?: Corpus): string[] {
  if (!isRecord(value)) return ['$: figure-ablation input must be a JSON object'];
  const out: string[] = [];
  if (value['format'] !== FIGURE_ABLATION_INPUT_FORMAT) {
    out.push(`$.format: expected ${FIGURE_ABLATION_INPUT_FORMAT}`);
  }
  const subject = validateSubject(value['subject'], '$.subject', out, corpus);
  if (typeof value['questionFileSha256'] !== 'string' || !HEX64.test(value['questionFileSha256'])) {
    out.push('$.questionFileSha256: must be 64 lower-case hex digits');
  }
  const markerProblems = ablationMarkerRefusals(value['variantMarker'], corpus);
  for (const problem of markerProblems) {
    out.push(`$.variantMarker (${problem})`);
  }
  if (subject !== undefined && markerProblems.length === 0) {
    const marker = value['variantMarker'] as FigureAblationVariantMarker;
    if (!sameSubject(subject, marker.subject)) {
      out.push('$.variantMarker.subject: must match $.subject; repositories must not be mixed');
    }
  }

  const taggedIds = new Set<string>();
  const rawTags = value['questionTags'];
  if (!Array.isArray(rawTags) || rawTags.length === 0) {
    out.push('$.questionTags: must be a non-empty array of tagged frozen questions');
  } else {
    rawTags.forEach((tag, index) => {
      const at = `$.questionTags[${index}]`;
      if (!isRecord(tag)) {
        out.push(`${at}: must be an object`);
        return;
      }
      const qid = tag['questionId'];
      if (typeof qid !== 'string' || qid.trim().length === 0) {
        out.push(`${at}.questionId: must be a non-empty string`);
      } else if (taggedIds.has(qid)) {
        out.push(`${at}.questionId: duplicate tag for ${qid}`);
      } else {
        taggedIds.add(qid);
      }
      const kinds = tag['figureKinds'];
      if (!Array.isArray(kinds) || kinds.length === 0) {
        out.push(`${at}.figureKinds: must be a non-empty array of known figure kinds`);
      } else {
        const seenKinds = new Set<string>();
        kinds.forEach((kind, kIndex) => {
          if (!isAblationFigureKind(kind)) {
            out.push(`${at}.figureKinds[${kIndex}]: unknown figure kind ${JSON.stringify(kind)}`);
          } else if (seenKinds.has(kind)) {
            out.push(`${at}.figureKinds[${kIndex}]: duplicate figure kind ${kind}`);
          } else {
            seenKinds.add(kind);
          }
        });
      }
      if (tag['figureIds'] !== undefined) {
        const figIds = tag['figureIds'];
        if (!Array.isArray(figIds) || figIds.some((id) => typeof id !== 'string' || id.trim().length === 0)) {
          out.push(`${at}.figureIds: when present, must be an array of non-empty strings`);
        } else if (new Set(figIds).size !== figIds.length) {
          out.push(`${at}.figureIds: must not contain duplicate figure ids`);
        }
      }
    });
  }

  const withMap = validateArmScores(value['withFigures'], '$.withFigures', taggedIds, out);
  const withoutMap = validateArmScores(value['withoutFigures'], '$.withoutFigures', taggedIds, out);
  if (withMap !== undefined && withoutMap !== undefined) {
    for (const qid of [...withMap.keys()].sort(compareCodeUnits)) {
      if (!withoutMap.has(qid)) {
        out.push(`$.withoutFigures: missing paired score for question ${qid} present in withFigures`);
      }
    }
    for (const qid of [...withoutMap.keys()].sort(compareCodeUnits)) {
      if (!withMap.has(qid)) {
        out.push(`$.withFigures: missing paired score for question ${qid} present in withoutFigures`);
      }
    }
    for (const qid of [...withMap.keys()].sort(compareCodeUnits)) {
      if (!withoutMap.has(qid)) continue;
      const w = withMap.get(qid)!;
      const wo = withoutMap.get(qid)!;
      if ((w === null) !== (wo === null)) {
        out.push(`question ${qid}: unpaired scores (one arm is scored and the other is null)`);
      } else if (w !== null && wo !== null && w.possible !== wo.possible) {
        out.push(`question ${qid}: mismatched possible denominator (withFigures ${w.possible} vs withoutFigures ${wo.possible})`);
      }
    }
  }

  return out;
}

export type FigureAblationEvaluationResult =
  | { readonly ok: true; readonly report: RepositoryFigureAblationReport }
  | { readonly ok: false; readonly refusals: readonly string[] };

/** Evaluate figure-ablation gain per figure kind for one corpus repository using exact micro-unit
 * `BigInt` arithmetic. Refuses invalid/unpaired/out-of-range inputs; emits `Unknown` (never zero)
 * for any figure kind with no tagged questions or unscored tagged questions; lists every measured
 * kind with `gain <= 0` in `noGainKindsForR22`. */
export function evaluateFigureAblation(value: unknown, corpus?: Corpus): FigureAblationEvaluationResult {
  const refusals = figureAblationInputRefusals(value, corpus);
  if (refusals.length > 0) return { ok: false, refusals };
  const input = value as FigureAblationInput;

  const withByQ = new Map(input.withFigures.map((entry) => [entry.questionId, entry.score] as const));
  const withoutByQ = new Map(input.withoutFigures.map((entry) => [entry.questionId, entry.score] as const));

  const byFigureKind = {} as Record<AblationFigureKind, FigureKindAblationResult>;
  const measuredKinds: AblationFigureKind[] = [];
  const unknownKinds: AblationFigureKind[] = [];
  const positiveGainKinds: AblationFigureKind[] = [];
  const noGainKindsForR22: AblationFigureKind[] = [];

  for (const kind of ABLATION_FIGURE_KINDS) {
    const tagged = input.questionTags.filter((tag) => tag.figureKinds.includes(kind));
    if (tagged.length === 0) {
      byFigureKind[kind] = {
        kind,
        state: 'unknown',
        label: 'Unknown',
        reason: 'no-tagged-questions',
        taggedQuestions: 0,
        scoredQuestions: 0,
        unscoredQuestions: 0,
        withFigures: null,
        withoutFigures: null,
        gain: null,
        awardedDelta: null,
        noGainForR22: false,
      };
      unknownKinds.push(kind);
      continue;
    }

    let scoredQuestions = 0;
    let withMicros = 0n;
    let withoutMicros = 0n;
    let possibleTotal = 0n;
    for (const tag of tagged) {
      const w = withByQ.get(tag.questionId) ?? null;
      const wo = withoutByQ.get(tag.questionId) ?? null;
      if (w === null || wo === null) continue;
      scoredQuestions += 1;
      withMicros += quantizeAwardedMicros(w.awarded, w.possible)!;
      withoutMicros += quantizeAwardedMicros(wo.awarded, wo.possible)!;
      possibleTotal += BigInt(w.possible);
    }

    const unscoredQuestions = tagged.length - scoredQuestions;
    if (scoredQuestions === 0 || unscoredQuestions > 0) {
      byFigureKind[kind] = {
        kind,
        state: 'unknown',
        label: 'Unknown',
        reason: 'unscored-questions',
        taggedQuestions: tagged.length,
        scoredQuestions,
        unscoredQuestions,
        withFigures: null,
        withoutFigures: null,
        gain: null,
        awardedDelta: null,
        noGainForR22: false,
      };
      unknownKinds.push(kind);
      continue;
    }

    const withFigures = exactArmTotals(withMicros, possibleTotal);
    const withoutFigures = exactArmTotals(withoutMicros, possibleTotal);
    const { gain, awardedDelta, noGainForR22 } = exactGainMetrics(withMicros, withoutMicros, possibleTotal);

    byFigureKind[kind] = {
      kind,
      state: 'measured',
      label: 'Inferred',
      taggedQuestions: tagged.length,
      scoredQuestions,
      unscoredQuestions: 0,
      withFigures,
      withoutFigures,
      gain,
      awardedDelta,
      noGainForR22,
    };
    measuredKinds.push(kind);
    if (noGainForR22) noGainKindsForR22.push(kind);
    else positiveGainKinds.push(kind);
  }

  measuredKinds.sort(compareCodeUnits);
  unknownKinds.sort(compareCodeUnits);
  positiveGainKinds.sort(compareCodeUnits);
  noGainKindsForR22.sort(compareCodeUnits);

  return {
    ok: true,
    report: {
      format: FIGURE_ABLATION_REPORT_FORMAT,
      subject: input.subject,
      questionFileSha256: input.questionFileSha256,
      variantMarker: input.variantMarker,
      label: measuredKinds.length > 0 ? 'Inferred' : 'Unknown',
      byFigureKind,
      measuredKinds,
      unknownKinds,
      positiveGainKinds,
      noGainKindsForR22,
    },
  };
}

// ---- Strict per-repository report validator ----

function sameKindList(actual: unknown, expected: readonly AblationFigureKind[]): boolean {
  return Array.isArray(actual)
    && actual.length === expected.length
    && expected.every((kind, index) => actual[index] === kind);
}

function validateArmTotalsRecord(
  value: unknown,
  at: string,
  out: string[],
): { readonly micros: bigint; readonly possible: bigint } | undefined {
  if (!isRecord(value)) {
    out.push(`${at}: must be { awarded, possible, rate }`);
    return undefined;
  }
  const awarded = value['awarded'];
  const possible = value['possible'];
  const rate = value['rate'];
  if (typeof awarded !== 'number' || !Number.isFinite(awarded) || awarded < 0) {
    out.push(`${at}.awarded: must be a finite non-negative number`);
    return undefined;
  }
  if (typeof possible !== 'number' || !Number.isSafeInteger(possible) || possible < 1) {
    out.push(`${at}.possible: must be a positive safe integer`);
    return undefined;
  }
  if (awarded > possible) {
    out.push(`${at}.awarded: ${awarded} exceeds possible ${possible}`);
    return undefined;
  }
  const micros = quantizeAwardedMicros(awarded, possible);
  if (micros === undefined) {
    out.push(`${at}.awarded: must be representable in exact micro-units (at most 6 decimal places)`);
    return undefined;
  }
  const possibleBig = BigInt(possible);
  const expected = exactArmTotals(micros, possibleBig);
  if (typeof rate !== 'number' || !Number.isFinite(rate) || normalizeZero(rate) !== expected.rate) {
    out.push(`${at}.rate: expected ${expected.rate}, got ${String(rate)}`);
    return undefined;
  }
  return { micros, possible: possibleBig };
}

/** Strictly validate a `RepositoryFigureAblationReport`, refusing missing/extra figure-kind keys,
 * unknown `state` values, invalid/unbounded scores, mismatched denominators, forged gain/delta/R22
 * fields, or summary arrays disagreeing with `byFigureKind`. */
export function repositoryFigureAblationReportRefusals(value: unknown, corpus?: Corpus): string[] {
  if (!isRecord(value)) return ['$: repository figure-ablation report must be a JSON object'];
  const out: string[] = [];
  if (value['format'] !== FIGURE_ABLATION_REPORT_FORMAT) {
    out.push(`$.format: expected ${FIGURE_ABLATION_REPORT_FORMAT}`);
  }
  const subject = validateSubject(value['subject'], '$.subject', out, corpus);
  if (typeof value['questionFileSha256'] !== 'string' || !HEX64.test(value['questionFileSha256'])) {
    out.push('$.questionFileSha256: must be 64 lower-case hex digits');
  }
  const markerProblems = ablationMarkerRefusals(value['variantMarker'], corpus);
  for (const problem of markerProblems) {
    out.push(`$.variantMarker (${problem})`);
  }
  if (subject !== undefined && markerProblems.length === 0) {
    const marker = value['variantMarker'] as FigureAblationVariantMarker;
    if (!sameSubject(subject, marker.subject)) {
      out.push('$.variantMarker.subject: must match $.subject; repositories must not be mixed');
    }
  }

  const byKind = value['byFigureKind'];
  if (!isRecord(byKind)) {
    out.push('$.byFigureKind: must be an object covering every closed figure kind');
    return out;
  }

  const extraKeys = Object.keys(byKind).filter((key) => !isAblationFigureKind(key));
  if (extraKeys.length > 0) {
    out.push(`$.byFigureKind: unexpected figure kind key(s): ${extraKeys.sort(compareCodeUnits).join(', ')}`);
  }

  const expectedMeasured: AblationFigureKind[] = [];
  const expectedUnknown: AblationFigureKind[] = [];
  const expectedPositive: AblationFigureKind[] = [];
  const expectedNoGain: AblationFigureKind[] = [];
  let allKindsStructurallyValid = extraKeys.length === 0;

  for (const kind of ABLATION_FIGURE_KINDS) {
    const at = `$.byFigureKind.${kind}`;
    const entry = byKind[kind];
    if (!isRecord(entry)) {
      out.push(`${at}: missing or not an object`);
      allKindsStructurallyValid = false;
      continue;
    }
    if (entry['kind'] !== kind) {
      out.push(`${at}.kind: expected ${kind}, got ${String(entry['kind'])}`);
      allKindsStructurallyValid = false;
    }
    const state = entry['state'];
    if (state === 'measured') {
      if (entry['label'] !== 'Inferred') out.push(`${at}.label: measured entry must be Inferred`);
      const tagged = entry['taggedQuestions'];
      const scored = entry['scoredQuestions'];
      if (!isCount(tagged) || tagged < 1) out.push(`${at}.taggedQuestions: must be a positive integer`);
      if (!isCount(scored) || scored !== tagged) out.push(`${at}.scoredQuestions: must equal taggedQuestions`);
      if (entry['unscoredQuestions'] !== 0) out.push(`${at}.unscoredQuestions: must be 0 for measured entry`);
      const w = validateArmTotalsRecord(entry['withFigures'], `${at}.withFigures`, out);
      const wo = validateArmTotalsRecord(entry['withoutFigures'], `${at}.withoutFigures`, out);
      if (w !== undefined && wo !== undefined) {
        if (w.possible !== wo.possible) {
          out.push(`${at}: mismatched possible denominators (withFigures ${w.possible} vs withoutFigures ${wo.possible})`);
          allKindsStructurallyValid = false;
        } else {
          const expected = exactGainMetrics(w.micros, wo.micros, w.possible);
          const gain = entry['gain'];
          const awardedDelta = entry['awardedDelta'];
          const noGainForR22 = entry['noGainForR22'];
          if (typeof gain !== 'number' || !Number.isFinite(gain) || normalizeZero(gain) !== expected.gain) {
            out.push(`${at}.gain: expected ${expected.gain}, got ${String(gain)}`);
          }
          if (typeof awardedDelta !== 'number' || !Number.isFinite(awardedDelta) || normalizeZero(awardedDelta) !== expected.awardedDelta) {
            out.push(`${at}.awardedDelta: expected ${expected.awardedDelta}, got ${String(awardedDelta)}`);
          }
          if (noGainForR22 !== expected.noGainForR22) {
            out.push(`${at}.noGainForR22: expected ${expected.noGainForR22}, got ${String(noGainForR22)}`);
          }
          expectedMeasured.push(kind);
          if (expected.noGainForR22) expectedNoGain.push(kind);
          else expectedPositive.push(kind);
        }
      } else {
        allKindsStructurallyValid = false;
      }
    } else if (state === 'unknown') {
      if (entry['label'] !== 'Unknown') out.push(`${at}.label: unknown entry must be Unknown`);
      const reason = entry['reason'];
      if (reason !== 'no-tagged-questions' && reason !== 'unscored-questions') {
        out.push(`${at}.reason: must be "no-tagged-questions" or "unscored-questions"`);
      }
      const tagged = entry['taggedQuestions'];
      const scored = entry['scoredQuestions'];
      const unscored = entry['unscoredQuestions'];
      if (!isCount(tagged) || !isCount(scored) || !isCount(unscored) || scored + unscored !== tagged) {
        out.push(`${at}: taggedQuestions must equal scoredQuestions + unscoredQuestions`);
      } else if (reason === 'no-tagged-questions' && (tagged !== 0 || scored !== 0 || unscored !== 0)) {
        out.push(`${at}: no-tagged-questions requires taggedQuestions=0, scoredQuestions=0, unscoredQuestions=0`);
      } else if (reason === 'unscored-questions' && (tagged < 1 || unscored < 1)) {
        out.push(`${at}: unscored-questions requires taggedQuestions>=1 and unscoredQuestions>=1`);
      }
      if (entry['withFigures'] !== null || entry['withoutFigures'] !== null || entry['gain'] !== null || entry['awardedDelta'] !== null) {
        out.push(`${at}: unknown entry must carry null withFigures, withoutFigures, gain, and awardedDelta`);
      }
      if (entry['noGainForR22'] !== false) {
        out.push(`${at}.noGainForR22: unknown entry must have noGainForR22=false`);
      }
      expectedUnknown.push(kind);
    } else {
      out.push(`${at}.state: must be "measured" or "unknown", got ${JSON.stringify(state)}`);
      allKindsStructurallyValid = false;
    }
  }

  if (allKindsStructurallyValid) {
    expectedMeasured.sort(compareCodeUnits);
    expectedUnknown.sort(compareCodeUnits);
    expectedPositive.sort(compareCodeUnits);
    expectedNoGain.sort(compareCodeUnits);
    if (!sameKindList(value['measuredKinds'], expectedMeasured)) {
      out.push('$.measuredKinds: must match sorted measured kinds in byFigureKind');
    }
    if (!sameKindList(value['unknownKinds'], expectedUnknown)) {
      out.push('$.unknownKinds: must match sorted unknown kinds in byFigureKind');
    }
    if (!sameKindList(value['positiveGainKinds'], expectedPositive)) {
      out.push('$.positiveGainKinds: must match sorted positive-gain measured kinds in byFigureKind');
    }
    if (!sameKindList(value['noGainKindsForR22'], expectedNoGain)) {
      out.push('$.noGainKindsForR22: must match sorted measured kinds with gain <= 0 in byFigureKind');
    }
    const expectedLabel = expectedMeasured.length > 0 ? 'Inferred' : 'Unknown';
    if (value['label'] !== expectedLabel) {
      out.push(`$.label: expected ${expectedLabel}, got ${String(value['label'])}`);
    }
  }

  return out;
}

// ---- Multi-repository corpus store ----

export type CorpusFigureKindSummary =
  | {
      readonly kind: AblationFigureKind;
      readonly state: 'measured';
      readonly label: 'Inferred';
      readonly measuredRepositories: readonly string[];
      readonly unknownRepositories: readonly string[];
      readonly noGainRepositories: readonly string[];
      readonly pooledWithFigures: AblationArmTotals;
      readonly pooledWithoutFigures: AblationArmTotals;
      readonly pooledGain: number;
      readonly meanGain: number;
      readonly noGainForR22: boolean;
    }
  | {
      readonly kind: AblationFigureKind;
      readonly state: 'unknown';
      readonly label: 'Unknown';
      readonly reason: 'no-measured-repositories';
      readonly measuredRepositories: readonly [];
      readonly unknownRepositories: readonly string[];
      readonly noGainRepositories: readonly [];
      readonly pooledWithFigures: null;
      readonly pooledWithoutFigures: null;
      readonly pooledGain: null;
      readonly meanGain: null;
      readonly noGainForR22: false;
    };

export interface CorpusFigureAblationStore {
  readonly format: typeof FIGURE_ABLATION_STORE_FORMAT;
  readonly corpus: {
    readonly format: Corpus['format'];
    readonly version: number;
    readonly sealSha256: string;
  } | null;
  readonly repositories: readonly RepositoryFigureAblationReport[];
  readonly summaryByFigureKind: Readonly<Record<AblationFigureKind, CorpusFigureKindSummary>>;
  /** Every measured figure kind whose pooled corpus gain is <= 0, listed for R22. */
  readonly noGainKindsForR22: readonly AblationFigureKind[];
  readonly unknownKinds: readonly AblationFigureKind[];
}

export type BuildCorpusStoreResult =
  | { readonly ok: true; readonly store: CorpusFigureAblationStore }
  | { readonly ok: false; readonly refusals: readonly string[] };

/** Aggregate and strictly validate per-repository figure-ablation reports into one corpus-level store,
 * refusing malformed, forged, duplicate, or mixed-repository reports and computing per-kind pooled/mean
 * gains in exact micro-unit arithmetic without ever turning missing evidence into zero. */
export function buildCorpusFigureAblationStore(
  reports: readonly RepositoryFigureAblationReport[],
  corpus?: Corpus,
): BuildCorpusStoreResult {
  const refusals: string[] = [];
  if (!Array.isArray(reports) || reports.length === 0) {
    return { ok: false, refusals: ['at least one repository figure-ablation report is required'] };
  }
  if (corpus !== undefined) {
    const corpusProblems = corpusRefusals(corpus);
    if (corpusProblems.length > 0) {
      return { ok: false, refusals: [`corpus document refused: ${corpusProblems[0]}`] };
    }
    if (corpus.seal.sha256 !== corpusSeal(corpus)) {
      return { ok: false, refusals: ['corpus seal digest does not match its sealed members'] };
    }
  }

  const seenCorpusIds = new Set<string>();
  const seenRepos = new Set<string>();
  reports.forEach((report, index) => {
    const at = `reports[${index}]`;
    const problems = repositoryFigureAblationReportRefusals(report, corpus);
    for (const problem of problems) refusals.push(`${at} (${problem})`);
    if (problems.length === 0) {
      if (seenCorpusIds.has(report.subject.corpusId)) {
        refusals.push(`${at}.subject.corpusId: duplicate corpus repository ${report.subject.corpusId}`);
      } else {
        seenCorpusIds.add(report.subject.corpusId);
      }
      if (seenRepos.has(report.subject.repository)) {
        refusals.push(`${at}.subject.repository: duplicate repository ${report.subject.repository}`);
      } else {
        seenRepos.add(report.subject.repository);
      }
    }
  });
  if (refusals.length > 0) return { ok: false, refusals };

  const sortedReports = [...reports].sort((a, b) => compareCodeUnits(a.subject.corpusId, b.subject.corpusId));
  const summaryByFigureKind = {} as Record<AblationFigureKind, CorpusFigureKindSummary>;
  const noGainKindsForR22: AblationFigureKind[] = [];
  const unknownKinds: AblationFigureKind[] = [];

  for (const kind of ABLATION_FIGURE_KINDS) {
    const measuredRepositories: string[] = [];
    const unknownRepositories: string[] = [];
    const noGainRepositories: string[] = [];
    let withMicros = 0n;
    let withoutMicros = 0n;
    let possibleTotal = 0n;
    let gainSum = 0;

    for (const report of sortedReports) {
      const result = report.byFigureKind[kind];
      if (result.state === 'measured') {
        measuredRepositories.push(report.subject.corpusId);
        withMicros += quantizeAwardedMicros(result.withFigures.awarded, result.withFigures.possible)!;
        withoutMicros += quantizeAwardedMicros(result.withoutFigures.awarded, result.withoutFigures.possible)!;
        possibleTotal += BigInt(result.withFigures.possible);
        gainSum += result.gain;
        if (result.noGainForR22) noGainRepositories.push(report.subject.corpusId);
      } else {
        unknownRepositories.push(report.subject.corpusId);
      }
    }

    if (measuredRepositories.length === 0) {
      summaryByFigureKind[kind] = {
        kind,
        state: 'unknown',
        label: 'Unknown',
        reason: 'no-measured-repositories',
        measuredRepositories: [],
        unknownRepositories,
        noGainRepositories: [],
        pooledWithFigures: null,
        pooledWithoutFigures: null,
        pooledGain: null,
        meanGain: null,
        noGainForR22: false,
      };
      unknownKinds.push(kind);
    } else {
      const pooledWithFigures = exactArmTotals(withMicros, possibleTotal);
      const pooledWithoutFigures = exactArmTotals(withoutMicros, possibleTotal);
      const { gain: pooledGain, noGainForR22 } = exactGainMetrics(withMicros, withoutMicros, possibleTotal);
      const meanGain = normalizeZero(gainSum / measuredRepositories.length);
      summaryByFigureKind[kind] = {
        kind,
        state: 'measured',
        label: 'Inferred',
        measuredRepositories,
        unknownRepositories,
        noGainRepositories,
        pooledWithFigures,
        pooledWithoutFigures,
        pooledGain,
        meanGain,
        noGainForR22,
      };
      if (noGainForR22) noGainKindsForR22.push(kind);
    }
  }

  noGainKindsForR22.sort(compareCodeUnits);
  unknownKinds.sort(compareCodeUnits);

  return {
    ok: true,
    store: {
      format: FIGURE_ABLATION_STORE_FORMAT,
      corpus: corpus === undefined
        ? null
        : { format: corpus.format, version: corpus.version, sealSha256: corpus.seal.sha256 },
      repositories: sortedReports,
      summaryByFigureKind,
      noGainKindsForR22,
      unknownKinds,
    },
  };
}
