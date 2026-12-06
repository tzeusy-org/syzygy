import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  CONTAINMENT_KIND,
  DIAGRAM_KINDS,
  FIGURE_KINDS,
  HTML_FIGURE_KINDS,
  STATE_KIND,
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
 * - Builds a machine-marked no-figures ablation variant by replacing figures with their text
 *   alternatives so it can never be mistaken for a shareable dossier.
 * - Provides a fail-closed close guard (`checkFigureAblationCloseGuard`) used by `close.ts` so no
 *   no-figures ablation variant (and no unreadable or symlinked ablation marker) can ever be closed
 *   or shared as a dossier.
 * - Computes and stores per-repository, per-figure-kind ablation gain (`withFigures - withoutFigures`),
 *   preserving exact awarded/possible counts and denominators, recording `Unknown` whenever either arm
 *   or sample is missing/unscored (VIS-2 — never zero for missing evidence), and explicitly listing
 *   every measured figure kind with `gain <= 0` for R22 (`noGainKindsForR22`). */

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

export const FIGURE_ABLATION_MARKER_FILE = 'figure-ablation-variant.json' as const;
export const FIGURE_ABLATION_MARKER_FORMAT = 'polaris-dossier-figure-ablation-variant/1' as const;
export const FIGURE_ABLATION_MARKER_MAX_BYTES = 65_536;
export const FIGURE_ABLATION_MARKER_JSON_LIMITS = Object.freeze({
  maxBytes: FIGURE_ABLATION_MARKER_MAX_BYTES,
  maxNodes: 4_096,
  maxDepth: 8,
});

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

  for (const svgMatch of figureHtml.matchAll(/<svg\b[^>]*>([\s\S]*?)<\/svg>/giu)) {
    const svgBody = svgMatch[1] ?? '';
    const labels: string[] = [];
    for (const labelMatch of svgBody.matchAll(/<(?:title|desc|text)\b[^>]*>([\s\S]*?)<\/(?:title|desc|text)>/giu)) {
      const label = stripTags(labelMatch[1] ?? '');
      if (label.length > 0 && !labels.includes(label)) labels.push(label);
    }
    if (labels.length > 0) pushUnique(`Figure text: ${labels.join('; ')}`);
  }

  for (const imgMatch of figureHtml.matchAll(/<img\b[^>]*\balt=(?:"([^"]*)"|'([^']*)')[^>]*>/giu)) {
    const alt = normalizeWhitespace(imgMatch[1] ?? imgMatch[2] ?? '');
    if (alt.length > 0) pushUnique(`Image alt: ${alt}`);
  }

  // For HTML figures (record, stack, timeline, matrix) or figures without SVG/img, extract non-caption visible text.
  if (!/<svg\b/iu.test(figureHtml) && !/<img\b/iu.test(figureHtml)) {
    const withoutCaption = figureHtml.replace(/<figcaption\b[^>]*>[\s\S]*?<\/figcaption>/giu, ' ');
    const bodyText = stripTags(withoutCaption);
    if (bodyText.length > 0) pushUnique(`Figure text: ${bodyText}`);
  }

  return parts.length > 0 ? parts.join(' | ') : 'text alternative unavailable';
}

const FIGURE_BLOCK_RE = /<figure\b[^>]*>[\s\S]*?<\/figure>/giu;
const ABLATION_META_TAG = `<meta name="${FIGURE_ABLATION_HTML_META_NAME}" content="${FIGURE_ABLATION_HTML_META_CONTENT}">`;
const ABLATION_BANNER_HTML = `<aside class="figure-ablation-banner" ${FIGURE_ABLATION_HTML_ATTR}>Figure-ablation no-figures variant: figures are replaced by their text alternatives. Not a shareable dossier.</aside>`;

/** Replace every `<figure>...</figure>` block in one HTML page with its inert text alternative and
 * stamp the page with machine-readable no-figures ablation markers (meta tag, attribute, banner).
 * Emits no `<script>` tag. */
export function replaceFiguresWithTextAlternatives(html: string): {
  readonly html: string;
  readonly figuresReplaced: number;
} {
  let figuresReplaced = 0;
  let transformed = html.replace(FIGURE_BLOCK_RE, (match) => {
    figuresReplaced += 1;
    const alt = extractFigureTextAlternative(match);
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
 * Replaces every HTML `<figure>` with its text alternative, stamps HTML pages with the ablation
 * meta tag and attribute, and includes `figure-ablation-variant.json` in `files` so the variant
 * can never be closed or shared as a dossier. */
export function buildNoFiguresVariant(input: BuildNoFiguresVariantInput): BuildNoFiguresVariantResult {
  const refusals: string[] = [];
  const subject = validateSubject(input.subject, '$.subject', refusals, input.corpus);
  const entries = input.pages instanceof Map ? [...input.pages.entries()] : Object.entries(input.pages);
  if (entries.length === 0) {
    refusals.push('$.pages: at least one rendered page is required');
  }
  const sourceFiles = new Map<string, string>();
  for (const [filePath, content] of entries) {
    if (filePath.length === 0 || filePath === FIGURE_ABLATION_MARKER_FILE) {
      refusals.push(`$.pages[${JSON.stringify(filePath)}]: invalid or reserved page path`);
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
      variantFiles.set(filePath, replaced.html);
      figuresReplaced += replaced.figuresReplaced;
      pagesProcessed += 1;
    } else {
      variantFiles.set(filePath, content);
    }
  }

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

// ---- Fail-closed close guard (SEC-5) ----

export type FigureAblationCloseGuardResult =
  | { readonly allowed: true }
  | { readonly allowed: false; readonly reason: string };

function inspectAblationMarkerPath(markerPath: string, label: string): FigureAblationCloseGuardResult {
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
    bytes = readBoundedFile(markerPath, FIGURE_ABLATION_MARKER_MAX_BYTES);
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

/** Fail-closed close guard for `syzygy dossier close`: refuses to close any run directory carrying
 * `figure-ablation-variant.json` at the run root or inside any rendered `site/<n>/` directory, and
 * fails closed whenever a marker path is a symbolic link, non-regular file, unreadable, or malformed. */
export function checkFigureAblationCloseGuard(runDir: string): FigureAblationCloseGuardResult {
  const rootCheck = inspectAblationMarkerPath(path.join(runDir, FIGURE_ABLATION_MARKER_FILE), FIGURE_ABLATION_MARKER_FILE);
  if (!rootCheck.allowed) return rootCheck;

  const siteRoot = path.join(runDir, 'site');
  let siteStats: fs.Stats | undefined;
  try {
    siteStats = fs.lstatSync(siteRoot);
  } catch (cause) {
    if (isMissingEntry(siteRoot, cause)) return { allowed: true };
    return {
      allowed: false,
      reason: `site directory could not be inspected for figure-ablation markers (${readCause(cause)}); failing closed`,
    };
  }
  if (siteStats.isSymbolicLink() || !siteStats.isDirectory()) return { allowed: true };

  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(siteRoot, { withFileTypes: true });
  } catch (cause) {
    return {
      allowed: false,
      reason: `site directory could not be read for figure-ablation markers (${readCause(cause)}); failing closed`,
    };
  }
  for (const entry of entries.sort((a, b) => compareCodeUnits(a.name, b.name))) {
    if (!entry.isDirectory()) continue;
    const rel = `site/${entry.name}/${FIGURE_ABLATION_MARKER_FILE}`;
    const check = inspectAblationMarkerPath(path.join(siteRoot, entry.name, FIGURE_ABLATION_MARKER_FILE), rel);
    if (!check.allowed) return check;
  }
  return { allowed: true };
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
  return { awarded, possible };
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

/** Evaluate figure-ablation gain per figure kind for one corpus repository.
 * Refuses invalid/unpaired/out-of-range inputs; emits `Unknown` (never zero) for any figure kind
 * with no tagged questions or unscored tagged questions; lists every measured kind with `gain <= 0`
 * in `noGainKindsForR22`. */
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
    let withAwarded = 0;
    let withoutAwarded = 0;
    let possible = 0;
    for (const tag of tagged) {
      const w = withByQ.get(tag.questionId) ?? null;
      const wo = withoutByQ.get(tag.questionId) ?? null;
      if (w === null || wo === null) continue;
      scoredQuestions += 1;
      withAwarded += w.awarded;
      withoutAwarded += wo.awarded;
      possible += w.possible;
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

    const withRate = withAwarded / possible;
    const withoutRate = withoutAwarded / possible;
    const gain = withRate - withoutRate;
    const awardedDelta = withAwarded - withoutAwarded;
    const noGainForR22 = gain <= 0;

    byFigureKind[kind] = {
      kind,
      state: 'measured',
      label: 'Inferred',
      taggedQuestions: tagged.length,
      scoredQuestions,
      unscoredQuestions: 0,
      withFigures: { awarded: withAwarded, possible, rate: withRate },
      withoutFigures: { awarded: withoutAwarded, possible, rate: withoutRate },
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

/** Aggregate and validate per-repository figure-ablation reports into one corpus-level store,
 * refusing duplicate or mixed repositories and computing per-kind pooled/mean gains and the R22
 * no-gain list without ever turning missing evidence into zero. */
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
    if (!isRecord(report) || report.format !== FIGURE_ABLATION_REPORT_FORMAT) {
      refusals.push(`${at}.format: expected ${FIGURE_ABLATION_REPORT_FORMAT}`);
      return;
    }
    const subject = validateSubject(report.subject, `${at}.subject`, refusals, corpus);
    const markerProblems = ablationMarkerRefusals(report['variantMarker'], corpus);
    for (const problem of markerProblems) refusals.push(`${at}.variantMarker (${problem})`);
    if (subject !== undefined && markerProblems.length === 0) {
      const marker = report['variantMarker'] as FigureAblationVariantMarker;
      if (!sameSubject(subject, marker.subject)) {
        refusals.push(`${at}.variantMarker.subject: must match ${at}.subject; repositories must not be mixed`);
      }
    }
    if (subject !== undefined) {
      if (seenCorpusIds.has(subject.corpusId)) {
        refusals.push(`${at}.subject.corpusId: duplicate corpus repository ${subject.corpusId}`);
      } else {
        seenCorpusIds.add(subject.corpusId);
      }
      if (seenRepos.has(subject.repository)) {
        refusals.push(`${at}.subject.repository: duplicate repository ${subject.repository}`);
      } else {
        seenRepos.add(subject.repository);
      }
    }
    if (!isRecord(report.byFigureKind)) {
      refusals.push(`${at}.byFigureKind: must cover every closed figure kind`);
    } else {
      for (const kind of ABLATION_FIGURE_KINDS) {
        if (!isRecord(report.byFigureKind[kind])) {
          refusals.push(`${at}.byFigureKind.${kind}: missing figure kind entry`);
        }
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
    let withAwarded = 0;
    let withoutAwarded = 0;
    let possible = 0;
    let gainSum = 0;

    for (const report of sortedReports) {
      const result = report.byFigureKind[kind];
      if (result.state === 'measured') {
        measuredRepositories.push(report.subject.corpusId);
        withAwarded += result.withFigures.awarded;
        withoutAwarded += result.withoutFigures.awarded;
        possible += result.withFigures.possible;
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
      const pooledWithRate = withAwarded / possible;
      const pooledWithoutRate = withoutAwarded / possible;
      const pooledGain = pooledWithRate - pooledWithoutRate;
      const meanGain = gainSum / measuredRepositories.length;
      const noGainForR22 = pooledGain <= 0;
      summaryByFigureKind[kind] = {
        kind,
        state: 'measured',
        label: 'Inferred',
        measuredRepositories,
        unknownRepositories,
        noGainRepositories,
        pooledWithFigures: { awarded: withAwarded, possible, rate: pooledWithRate },
        pooledWithoutFigures: { awarded: withoutAwarded, possible, rate: pooledWithoutRate },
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
