// `syzygy site check`: runs all seven site-contract checks over `<out>/` with
// bounded symlink-contained reads, external/inline CSS visibility inspection,
// local + cross-surface link parity, source provenance validation, HTML/CSS SEC-5 scanning,
// and non-zero checked counts so empty checks fail closed.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { isRecord } from '@syzygy/support';
import { resolvePathIntent } from '../path-intent.js';
import {
  LABELS,
  SITE_CONTRACT_VERSION,
  SOURCE_STATUSES,
  SURFACES,
  computeGaps,
  detectSurfacePagesPresent,
  isActiveGoal,
  isWithinPath,
  loadLinkedStylesheetHidingRules,
  parseIsoInstant,
  readBoundedRegularFile,
  readValidatedSurfaceRecord,
  unwrapFact,
  validateCaptureRecord,
  verifyHeaderMetaFreshness,
  type CaptureRecord,
  type ContractCheckItem,
  type ContractCheckResult,
  type GapKey,
  type GapMetric,
  type SurfaceEntity,
  type SurfaceLink,
  type SurfaceName,
  type SurfaceRecord,
} from './contract.js';
import {
  HTML_VOID_TAGS,
  computeVisibleText,
  decodeHtmlEntities,
  extractUnconditionalCssHidingRules,
  findMatchingHidingRule,
  findTagEnd,
  hasElementDirectHiding,
  parseTagAttributes,
  stripCssCommentsLinear,
  type CompiledHidingRule,
  type HtmlElementSnapshot,
  type VisibleTextSegment,
} from './css-html-scan.js';
import { formatGapSharePercent, formatOverviewHeadline } from './join.js';
import { normalizeLabel } from './page-shared.js';
import { findSecretPathsInRecord, hasSecretInRecord } from './screen.js';

type PageRel = 'index.html' | 'polaris/index.html' | 'orrery/index.html' | 'trajectory/index.html';

const REQUIRED_PAGES: readonly PageRel[] = ['index.html', 'polaris/index.html', 'orrery/index.html', 'trajectory/index.html'];
const REQUIRED_PAGE_SET: ReadonlySet<string> = new Set(REQUIRED_PAGES);
const SURFACE_PAGE: Readonly<Record<SurfaceName, PageRel>> = {
  polaris: 'polaris/index.html',
  orrery: 'orrery/index.html',
  trajectory: 'trajectory/index.html',
};
const SURFACE_ID_PREFIX: Readonly<Record<SurfaceName, string>> = {
  polaris: 'goal:',
  orrery: 'part:',
  trajectory: 'work:',
};
const ENTITY_ID_PREFIXES: readonly { readonly prefix: string; readonly owner: SurfaceName }[] = [
  { prefix: 'goal:', owner: 'polaris' },
  { prefix: 'part:', owner: 'orrery' },
  { prefix: 'work:', owner: 'trajectory' },
];
const RESOURCE_ATTRS = new Set(['src', 'poster', 'data', 'xlink:href', 'background']);
const HREF_RESOURCE_TAGS = new Set(['link', 'base', 'image', 'use', 'feimage', 'script']);
const LIVE_TRACKER_SOURCE_IDS = new Set(['beads', 'gh-issues', 'gh-prs']);
const NON_FILE_FOLDER_SOURCE_IDS = new Set([
  'git-log',
  'git-diff-tree',
  'git-tree',
  'folder-tree',
  'project-tree',
  'tree',
  'beads',
  'gh-issues',
  'gh-prs',
  'issues',
  'sec5-screening',
  'orrery-snapshot',
  'orrery-secret-exclusions',
  'credential-paths',
]);
const COMMAND_LOCATOR_RE = /^(?:git|bd|gh)\s/iu;
const SHA256_HEX = /^[0-9a-f]{64}$/u;
const MAX_SRCDOC_DEPTH = 8;

interface ScannedId {
  readonly id: string;
  readonly insideClosedDetails: boolean;
  readonly insideTemplate: boolean;
  readonly directHiddenReason: string | null;
  readonly ancestors: readonly HtmlElementSnapshot[];
}

interface ScannedFigure {
  readonly tag: 'figure' | 'svg';
  readonly insideClosedDetails: boolean;
  readonly insideTemplate: boolean;
  readonly directHiddenReason: string | null;
  readonly ancestors: readonly HtmlElementSnapshot[];
}

interface ScannedTable {
  readonly insideClosedDetails: boolean;
  readonly insideTemplate: boolean;
  readonly directHiddenReason: string | null;
  readonly ancestors: readonly HtmlElementSnapshot[];
}

interface ScannedHeadline {
  readonly directHiddenReason: string | null;
  readonly insideClosedDetails: boolean;
  readonly insideTemplate: boolean;
  readonly ancestors: readonly HtmlElementSnapshot[];
  readonly segments: readonly VisibleTextSegment[];
}

interface ScannedRef {
  readonly attr: 'href' | 'src';
  readonly tag: string;
  readonly value: string;
}

interface ScannedLabel {
  readonly classes: readonly string[];
  readonly segments: readonly VisibleTextSegment[];
  readonly unclosed: boolean;
}

interface ScannedGap {
  readonly key: string;
  readonly count: string | undefined;
  readonly total: string | undefined;
  readonly statSegments: readonly VisibleTextSegment[] | undefined;
  readonly directHiddenReason: string | null;
  readonly insideTemplate: boolean;
  readonly insideClosedDetails: boolean;
  readonly statDirectHiddenReason: string | null;
  readonly statInsideTemplate: boolean;
  readonly statInsideClosedDetails: boolean;
  readonly ancestors: readonly HtmlElementSnapshot[];
  readonly statAncestors: readonly HtmlElementSnapshot[] | undefined;
}

interface ScannedHtml {
  readonly ids: readonly ScannedId[];
  readonly idsById: ReadonlyMap<string, readonly ScannedId[]>;
  readonly idSet: ReadonlySet<string>;
  readonly figures: readonly ScannedFigure[];
  readonly tables: readonly ScannedTable[];
  readonly dataLinks: ReadonlySet<string>;
  readonly dataLinkHrefs: ReadonlyMap<string, readonly (readonly string[])[]>;
  readonly dataLinkLabels: ReadonlyMap<string, readonly (readonly string[])[]>;
  readonly dataHeadlineCount: number;
  readonly headlines: readonly ScannedHeadline[];
  readonly headlineLabels: readonly string[];
  readonly entityLabelsById: ReadonlyMap<string, readonly string[]>;
  readonly gapElements: readonly ScannedGap[];
  readonly refs: readonly ScannedRef[];
  readonly labelSpans: readonly ScannedLabel[];
  readonly networkLoads: readonly string[];
  readonly inlineStyles: readonly string[];
  readonly stylesheetHrefs: readonly string[];
}

interface SiteResourceFiles {
  readonly htmlFiles: readonly string[];
  readonly extraHtmlFiles: readonly string[];
  readonly cssFiles: readonly string[];
  readonly svgFiles: readonly string[];
  readonly jsFiles: readonly string[];
  readonly jsonFiles: readonly string[];
  readonly errors: readonly string[];
}

interface CrossLinkRecord {
  readonly link: SurfaceLink;
  readonly fromPage: PageRel;
  readonly toPage: PageRel;
}

interface LocalLinkRecord {
  readonly surface: SurfaceName;
  readonly page: PageRel;
  readonly link: SurfaceLink;
}

interface Check1State {
  readonly check: ContractCheckItem;
  readonly capture: CaptureRecord | null;
  readonly surfaces: Partial<Record<SurfaceName, SurfaceRecord>>;
  readonly allSurfacesLoaded: boolean;
  readonly pages: Partial<Record<PageRel, ScannedHtml>>;
  readonly pageRawHtml: Partial<Record<PageRel, string>>;
  readonly pageHidingRules: Partial<Record<PageRel, readonly CompiledHidingRule[]>>;
  readonly rawDataRecords: readonly { readonly name: string; readonly data: unknown }[];
  readonly entitiesBySurface: Readonly<Record<SurfaceName, ReadonlyMap<string, SurfaceEntity>>>;
  readonly allEntities: ReadonlyMap<string, { readonly surface: SurfaceName; readonly entity: SurfaceEntity }>;
}

function isNetworkUrl(raw: string): boolean {
  const cleaned = raw.replace(/[\u0000-\u001f\u007f]+/gu, '').trim();
  return /^(?:https?:|ftp:|wss?:|\/\/)/iu.test(cleaned);
}

/** Extract bare quoted strings inside CSS `image-set(...)` / `-webkit-image-set(...)` functions. */
function findImageSetNetworkLoads(strippedCss: string): string[] {
  const hits: string[] = [];
  const fnRe = /(?:-[a-z]+-)?image-set\(/giu;
  for (const match of strippedCss.matchAll(fnRe)) {
    let i = (match.index ?? 0) + match[0].length;
    let depth = 1;
    let quote: '"' | "'" | null = null;
    let buf = '';
    let inUrlFn = false;
    while (i < strippedCss.length && depth > 0) {
      const ch = strippedCss[i]!;
      if (quote !== null) {
        if (ch === '\\' && i + 1 < strippedCss.length) {
          buf += strippedCss[i + 1]!;
          i += 2;
          continue;
        }
        if (ch === quote) {
          if (!inUrlFn && isNetworkUrl(buf)) hits.push(`image-set(${buf})`);
          quote = null;
          buf = '';
        } else {
          buf += ch;
        }
        i += 1;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        buf = '';
        i += 1;
        continue;
      }
      if (ch === '(') {
        const before = strippedCss.slice(Math.max(0, i - 3), i).toLowerCase();
        if (before === 'url') inUrlFn = true;
        depth += 1;
      } else if (ch === ')') {
        depth -= 1;
        if (inUrlFn && depth === 1) inUrlFn = false;
      }
      i += 1;
    }
  }
  return hits;
}

function findCssNetworkLoads(css: string): string[] {
  const stripped = stripCssCommentsLinear(css);
  const hits: string[] = [];
  for (const match of stripped.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s'"]+))\s*\)/giu)) {
    const url = (match[1] ?? match[2] ?? match[3] ?? '').trim();
    if (isNetworkUrl(url)) hits.push(`url(${url})`);
  }
  for (const match of stripped.matchAll(/@import\s+(?:url\(\s*)?(?:"([^"]*)"|'([^']*)'|([^\s;)]+))/giu)) {
    const url = (match[1] ?? match[2] ?? match[3] ?? '').trim();
    if (isNetworkUrl(url)) hits.push(`@import ${url}`);
  }
  for (const hit of findImageSetNetworkLoads(stripped)) {
    hits.push(hit);
  }
  return hits;
}

const STANDARD_DOM_XML_NAMESPACES: ReadonlySet<string> = new Set([
  'http://www.w3.org/2000/svg',
  'http://www.w3.org/1999/xhtml',
]);

const PURE_WINDOW_JSON_PREFIX_RE = /^(?:window|globalThis)\.([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*/u;

// Window/Global builtin or setter-bearing properties where assignment can navigate or execute code.
const FORBIDDEN_WINDOW_DATA_PROPS: ReadonlySet<string> = new Set([
  'location',
  'href',
  'document',
  'opener',
  'top',
  'parent',
  'frames',
  'self',
  'window',
  'globalThis',
  'status',
  'name',
  'eval',
  'Function',
  'setTimeout',
  'setInterval',
  '__proto__',
  'constructor',
  'prototype',
]);

/**
 * True ONLY when an external `.js` file is a single strict JSON object assignment onto a safe,
 * non-builtin `window`/`globalThis` data property (`window.POLARIS_EDITION = {...};`) whose RHS
 * parses cleanly via `JSON.parse`. Rejects arrays, setter/navigation properties (`location`, `on*`,
 * etc.), extra statements, and non-JSON JS expressions so any bypass falls through fail-closed.
 */
function isPureWindowJsonDataScript(script: string): boolean {
  let trimmed = script.trim();
  if (trimmed.endsWith(';')) trimmed = trimmed.slice(0, -1).trimEnd();
  const prefixMatch = PURE_WINDOW_JSON_PREFIX_RE.exec(trimmed);
  if (prefixMatch === null) return false;
  const propName = prefixMatch[1]!;
  if (FORBIDDEN_WINDOW_DATA_PROPS.has(propName) || /^on/iu.test(propName)) {
    return false;
  }
  const rhs = trimmed.slice(prefixMatch[0].length);
  if (!(rhs.startsWith('{') && rhs.endsWith('}'))) {
    return false;
  }
  try {
    const parsed: unknown = JSON.parse(rhs);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed);
  } catch {
    return false;
  }
}

/**
 * HTML5-compliant linear scanner for raw-text `<style>` and script-data `<script>` closing tags.
 * Handles end tags with trailing attributes/slashes (`</script x>`, `</script/>`) and WHATWG §13.2.5.18–31
 * script-data escaped (`<!--`) and double-escaped (`<!--<script>...</script>`) states so parser
 * differentials cannot smuggle executable code inside an inert data block.
 */
function isHtmlTagDelimiter(ch: string | undefined): boolean {
  return ch === '\t' || ch === '\n' || ch === '\f' || ch === '\r' || ch === ' ' || ch === '/' || ch === '>';
}

function findRawTextElementClose(
  html: string,
  start: number,
  tag: 'script' | 'style',
): { readonly bodyEnd: number; readonly nextPos: number } {
  const len = html.length;
  if (tag === 'style') {
    const closeRe = /<\/style(?=[\t\n\f\r />])/giu;
    closeRe.lastIndex = start;
    const match = closeRe.exec(html);
    if (match === null) return { bodyEnd: len, nextPos: len };
    const gt = findTagEnd(html, match.index + 2);
    return { bodyEnd: match.index, nextPos: gt < 0 ? len : gt + 1 };
  }

  let state: 'normal' | 'escaped' | 'double-escaped' = 'normal';
  let i = start;
  while (i < len) {
    const ch = html[i]!;
    if (state === 'normal') {
      if (ch === '<') {
        if (html.startsWith('<!--', i)) {
          state = 'escaped';
          i += 4;
          continue;
        }
        if (
          i + 8 < len &&
          html.slice(i, i + 8).toLowerCase() === '</script' &&
          isHtmlTagDelimiter(html[i + 8])
        ) {
          const gt = findTagEnd(html, i + 2);
          return { bodyEnd: i, nextPos: gt < 0 ? len : gt + 1 };
        }
      }
      i += 1;
    } else if (state === 'escaped') {
      if (ch === '-' && html.startsWith('-->', i)) {
        state = 'normal';
        i += 3;
        continue;
      }
      if (ch === '<') {
        if (
          i + 8 < len &&
          html.slice(i, i + 8).toLowerCase() === '</script' &&
          isHtmlTagDelimiter(html[i + 8])
        ) {
          const gt = findTagEnd(html, i + 2);
          return { bodyEnd: i, nextPos: gt < 0 ? len : gt + 1 };
        }
        if (
          i + 7 < len &&
          html.slice(i, i + 7).toLowerCase() === '<script' &&
          isHtmlTagDelimiter(html[i + 7])
        ) {
          state = 'double-escaped';
          i += 7;
          continue;
        }
      }
      i += 1;
    } else {
      // double-escaped state: `-->` returns to normal; `</script[delim]` exits to escaped (does NOT close `<script>`).
      if (ch === '-' && html.startsWith('-->', i)) {
        state = 'normal';
        i += 3;
        continue;
      }
      if (
        ch === '<' &&
        i + 8 < len &&
        html.slice(i, i + 8).toLowerCase() === '</script' &&
        isHtmlTagDelimiter(html[i + 8])
      ) {
        state = 'escaped';
        i += 8;
        continue;
      }
      i += 1;
    }
  }
  return { bodyEnd: len, nextPos: len };
}

/** Scan inline `<script>` bodies, `on*` handlers, and external `.js` files for network APIs or external URLs. */
function findScriptNetworkLoads(
  script: string,
  options?: { readonly allowWindowJsonData?: boolean },
): string[] {
  if (options?.allowWindowJsonData === true && isPureWindowJsonDataScript(script)) return [];
  const hits: string[] = [];
  const apiChecks: readonly { readonly re: RegExp; readonly label: string }[] = [
    { re: /\bfetch\s*\(/u, label: 'fetch(' },
    { re: /\bXMLHttpRequest\b/u, label: 'XMLHttpRequest' },
    { re: /\bWebSocket\b/u, label: 'WebSocket' },
    { re: /\bEventSource\b/u, label: 'EventSource' },
    { re: /\bsendBeacon\b/u, label: 'sendBeacon' },
    { re: /\bimport\s*\(/u, label: `${'import'}(` },
  ];
  for (const check of apiChecks) {
    if (check.re.test(script)) hits.push(check.label);
  }
  for (const match of script.matchAll(/(?:https?|ftp|wss?):\/\/[^\s"'`)<>]+/giu)) {
    const url = match[0]!;
    if (STANDARD_DOM_XML_NAMESPACES.has(url)) continue;
    hits.push(url);
  }
  for (const match of script.matchAll(/(?:["'`])\s*(\/\/[^/\s"'`<>\\][^\s"'`<>]*)/gu)) {
    hits.push(match[1]!);
  }
  return hits;
}

function scanSrcsetNetworkLoads(tag: string, attrName: string, rawValue: string, networkLoads: string[]): void {
  for (const candidate of rawValue.split(',')) {
    const candidateUrl = candidate.trim().split(/\s+/u)[0] ?? '';
    if (isNetworkUrl(candidateUrl)) {
      networkLoads.push(`<${tag} ${attrName}="${candidateUrl}">`);
    }
  }
}

function isEpistemicLabel(value: string): boolean {
  return (LABELS as readonly string[]).includes(value);
}

function ownerOfEntityPrefix(id: string): SurfaceName | null {
  for (const entry of ENTITY_ID_PREFIXES) {
    if (id.startsWith(entry.prefix)) return entry.owner;
  }
  return null;
}

function scanHtml(html: string, depth = 0): ScannedHtml {
  const ids: ScannedId[] = [];
  const idsById = new Map<string, ScannedId[]>();
  const idSet = new Set<string>();
  const figures: ScannedFigure[] = [];
  const tables: ScannedTable[] = [];
  const dataLinks = new Set<string>();
  const dataLinkHrefs = new Map<string, string[][]>();
  const dataLinkLabels = new Map<string, string[][]>();
  let dataHeadlineCount = 0;
  const headlines: ScannedHeadline[] = [];
  const headlineLabels: string[] = [];
  const entityLabelsById = new Map<string, string[]>();
  const gapElements: ScannedGap[] = [];
  const refs: ScannedRef[] = [];
  const labelSpans: ScannedLabel[] = [];
  const networkLoads: string[] = [];
  const inlineStyles: string[] = [];
  const stylesheetHrefs: string[] = [];

  const elementStack: HtmlElementSnapshot[] = [];
  const detailsStack: { readonly closed: boolean; inSummary: boolean }[] = [];
  let templateDepth = 0;
  const hiddenContainers: { readonly tag: string; readonly reason: string; nested: number }[] = [];
  const foreignStack: ('svg' | 'math')[] = [];
  const activeLabels: { readonly tag: string; readonly classes: readonly string[]; nested: number; readonly segments: VisibleTextSegment[] }[] = [];
  const activeDataLinks: { readonly link: string; nestedLi: number; readonly hrefs: string[]; readonly labels: string[] }[] = [];
  const activeHeadlines: {
    readonly tag: string;
    nested: number;
    readonly directHiddenReason: string | null;
    readonly insideClosedDetails: boolean;
    readonly insideTemplate: boolean;
    readonly ancestors: readonly HtmlElementSnapshot[];
    readonly segments: VisibleTextSegment[];
  }[] = [];
  const activeEntities: { readonly id: string; readonly tag: string; nested: number }[] = [];
  const activeGaps: {
    readonly tag: string;
    nested: number;
    readonly key: string;
    readonly count: string | undefined;
    readonly total: string | undefined;
    statSegments: VisibleTextSegment[] | undefined;
    readonly directHiddenReason: string | null;
    readonly insideTemplate: boolean;
    readonly insideClosedDetails: boolean;
    statDirectHiddenReason: string | null;
    statInsideTemplate: boolean;
    statInsideClosedDetails: boolean;
    readonly ancestors: readonly HtmlElementSnapshot[];
    statAncestors: readonly HtmlElementSnapshot[] | undefined;
  }[] = [];
  const activeGapStats: {
    readonly tag: string;
    nested: number;
    readonly segments: VisibleTextSegment[];
    readonly gap: {
      statSegments: VisibleTextSegment[] | undefined;
    };
  }[] = [];

  const currentDirectHiddenReason = (): string | null =>
    hiddenContainers.length > 0 ? hiddenContainers[0]!.reason : null;

  const isTextHiddenOutsideDetails = (): boolean =>
    hiddenContainers.length > 0 || templateDepth > 0;

  const isTextDirectlyHiddenNow = (): boolean =>
    isTextHiddenOutsideDetails() || detailsStack.some((d) => d.closed && !d.inSummary);

  const recordDataLinkEntry = (link: string, hrefs: readonly string[], labels: readonly string[]): void => {
    const existingHrefs = dataLinkHrefs.get(link) ?? [];
    existingHrefs.push([...hrefs]);
    dataLinkHrefs.set(link, existingHrefs);
    const existingLabels = dataLinkLabels.get(link) ?? [];
    existingLabels.push([...labels]);
    dataLinkLabels.set(link, existingLabels);
  };

  const appendTextChunk = (chunk: string): void => {
    if (
      activeLabels.length === 0 &&
      activeGapStats.length === 0 &&
      activeHeadlines.length === 0
    ) {
      return;
    }
    const ancestorsSnapshot = [...elementStack];
    if (activeLabels.length > 0) {
      // `.label` spans legitimately live inside `<details class="folded-links">` when link lists fold >10 items.
      const labelSeg: VisibleTextSegment = {
        text: chunk,
        directlyHidden: isTextHiddenOutsideDetails(),
        ancestors: ancestorsSnapshot,
      };
      for (const active of activeLabels) active.segments.push(labelSeg);
    }
    if (activeGapStats.length > 0 || (activeHeadlines.length > 0 && activeLabels.length === 0)) {
      const seg: VisibleTextSegment = {
        text: chunk,
        directlyHidden: isTextDirectlyHiddenNow(),
        ancestors: ancestorsSnapshot,
      };
      for (const active of activeGapStats) active.segments.push(seg);
      if (activeLabels.length === 0) {
        for (const active of activeHeadlines) active.segments.push(seg);
      }
    }
  };

  let pos = 0;
  const len = html.length;
  while (pos < len) {
    const lt = html.indexOf('<', pos);
    if (lt < 0) {
      appendTextChunk(html.slice(pos));
      break;
    }
    if (lt > pos) {
      appendTextChunk(html.slice(pos, lt));
    }

    // HTML comments
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4);
      pos = end < 0 ? len : end + 3;
      continue;
    }
    // Doctype / declarations / processing instructions
    if (html[lt + 1] === '!' || html[lt + 1] === '?') {
      const end = html.indexOf('>', lt + 2);
      pos = end < 0 ? len : end + 1;
      continue;
    }

    const gt = findTagEnd(html, lt + 1);
    if (gt < 0) break;
    const rawInside = html.slice(lt + 1, gt);
    pos = gt + 1;

    const trimmed = rawInside.trim();
    if (trimmed === '') continue;

    if (trimmed.startsWith('/')) {
      const closeName = trimmed.slice(1).trim().split(/\s+/u)[0]?.toLowerCase() ?? '';
      for (let idx = elementStack.length - 1; idx >= 0; idx -= 1) {
        if (elementStack[idx]!.tag === closeName) {
          elementStack.length = idx;
          break;
        }
      }
      if (closeName === 'summary' && detailsStack.length > 0) {
        detailsStack[detailsStack.length - 1]!.inSummary = false;
      }
      if (closeName === 'details' && detailsStack.length > 0) {
        detailsStack.pop();
      }
      if (closeName === 'template' && templateDepth > 0) {
        templateDepth -= 1;
      }
      if ((closeName === 'svg' || closeName === 'math') && foreignStack.at(-1) === closeName) {
        foreignStack.pop();
      }
      for (let idx = hiddenContainers.length - 1; idx >= 0; idx -= 1) {
        const container = hiddenContainers[idx]!;
        if (container.tag === closeName) {
          if (container.nested > 0) container.nested -= 1;
          else hiddenContainers.splice(idx, 1);
          break;
        }
      }
      for (let idx = activeLabels.length - 1; idx >= 0; idx -= 1) {
        const active = activeLabels[idx]!;
        if (active.tag === closeName) {
          if (active.nested > 0) {
            active.nested -= 1;
          } else {
            activeLabels.splice(idx, 1);
            labelSpans.push({
              classes: active.classes,
              segments: active.segments,
              unclosed: false,
            });
          }
          break;
        }
      }
      if (closeName === 'li') {
        for (let idx = activeDataLinks.length - 1; idx >= 0; idx -= 1) {
          const active = activeDataLinks[idx]!;
          if (active.nestedLi > 0) {
            active.nestedLi -= 1;
          } else {
            activeDataLinks.splice(idx, 1);
            recordDataLinkEntry(active.link, active.hrefs, active.labels);
          }
          break;
        }
      }
      for (let idx = activeHeadlines.length - 1; idx >= 0; idx -= 1) {
        const active = activeHeadlines[idx]!;
        if (active.tag === closeName) {
          if (active.nested > 0) {
            active.nested -= 1;
          } else {
            activeHeadlines.splice(idx, 1);
            headlines.push({
              directHiddenReason: active.directHiddenReason,
              insideClosedDetails: active.insideClosedDetails,
              insideTemplate: active.insideTemplate,
              ancestors: active.ancestors,
              segments: active.segments,
            });
          }
          break;
        }
      }
      for (let idx = activeEntities.length - 1; idx >= 0; idx -= 1) {
        const active = activeEntities[idx]!;
        if (active.tag === closeName) {
          if (active.nested > 0) active.nested -= 1;
          else activeEntities.splice(idx, 1);
          break;
        }
      }
      for (let idx = activeGapStats.length - 1; idx >= 0; idx -= 1) {
        const active = activeGapStats[idx]!;
        if (active.tag === closeName) {
          if (active.nested > 0) {
            active.nested -= 1;
          } else {
            activeGapStats.splice(idx, 1);
            if (active.gap.statSegments === undefined) {
              active.gap.statSegments = active.segments;
            }
          }
          break;
        }
      }
      for (let idx = activeGaps.length - 1; idx >= 0; idx -= 1) {
        const active = activeGaps[idx]!;
        if (active.tag === closeName) {
          if (active.nested > 0) {
            active.nested -= 1;
          } else {
            activeGaps.splice(idx, 1);
            gapElements.push({
              key: active.key,
              count: active.count,
              total: active.total,
              statSegments: active.statSegments,
              directHiddenReason: active.directHiddenReason,
              insideTemplate: active.insideTemplate,
              insideClosedDetails: active.insideClosedDetails,
              statDirectHiddenReason: active.statDirectHiddenReason,
              statInsideTemplate: active.statInsideTemplate,
              statInsideClosedDetails: active.statInsideClosedDetails,
              ancestors: active.ancestors,
              statAncestors: active.statAncestors,
            });
          }
          break;
        }
      }
      continue;
    }

    const nameMatch = /^([a-zA-Z][a-zA-Z0-9:-]*)/u.exec(trimmed);
    if (nameMatch === null) continue;
    const tag = nameMatch[1]!.toLowerCase();
    const attrSlice = trimmed.slice(tag.length);
    const { attrs, hasTrailingSlash, duplicateAttrNames } = parseTagAttributes(attrSlice);

    // Per HTML parsing rules, `/>` only self-closes foreign (SVG/MathML) elements;
    // regular HTML elements only self-close if they are void elements.
    const inForeign = foreignStack.length > 0 || tag === 'svg' || tag === 'math';
    const isSelfClosing = inForeign ? hasTrailingSlash || HTML_VOID_TAGS.has(tag) : HTML_VOID_TAGS.has(tag);

    const classAttr = attrs.get('class');
    const classes = classAttr === undefined ? [] : classAttr.trim().split(/\s+/u).filter((c) => c.length > 0);
    const idVal = attrs.get('id');
    const selfSnapshot: HtmlElementSnapshot = {
      tag,
      id: idVal !== undefined && idVal !== '' ? idVal : undefined,
      classes,
      attrs,
    };
    const currentChain: readonly HtmlElementSnapshot[] = [...elementStack, selfSnapshot];
    if (!isSelfClosing && tag !== 'script' && tag !== 'style') {
      elementStack.push(selfSnapshot);
    }

    if ((tag === 'svg' || tag === 'math') && !isSelfClosing) {
      foreignStack.push(tag);
    }

    if (tag === 'details' && !isSelfClosing) {
      detailsStack.push({ closed: !attrs.has('open'), inSummary: false });
    }
    if (tag === 'summary' && !isSelfClosing && detailsStack.length > 0) {
      detailsStack[detailsStack.length - 1]!.inSummary = true;
    }

    if (tag === 'template' && !isSelfClosing) {
      templateDepth += 1;
    }

    const selfHiddenReason = hasElementDirectHiding(tag, attrs);
    const directHiddenNow = currentDirectHiddenReason() ?? selfHiddenReason;
    if (!isSelfClosing && tag !== 'script' && tag !== 'style') {
      for (const container of hiddenContainers) {
        if (container.tag === tag) container.nested += 1;
      }
      if (selfHiddenReason !== null) {
        hiddenContainers.push({ tag, reason: selfHiddenReason, nested: 0 });
      }
    }

    const insideClosedDetailsNow = detailsStack.some((d) => d.closed);
    const insideTemplateNow = templateDepth > 0;

    if (tag === 'figure' || tag === 'svg') {
      figures.push({
        tag,
        insideClosedDetails: insideClosedDetailsNow,
        insideTemplate: insideTemplateNow,
        directHiddenReason: directHiddenNow,
        ancestors: currentChain,
      });
    }

    if (tag === 'table') {
      tables.push({
        insideClosedDetails: insideClosedDetailsNow,
        insideTemplate: insideTemplateNow,
        directHiddenReason: directHiddenNow,
        ancestors: currentChain,
      });
    }

    if (idVal !== undefined && idVal !== '') {
      const entry: ScannedId = {
        id: idVal,
        insideClosedDetails: insideClosedDetailsNow,
        insideTemplate: insideTemplateNow,
        directHiddenReason: directHiddenNow,
        ancestors: currentChain,
      };
      ids.push(entry);
      const list = idsById.get(idVal) ?? [];
      list.push(entry);
      idsById.set(idVal, list);
      idSet.add(idVal);
    }

    if (!isSelfClosing) {
      for (const active of activeEntities) {
        if (active.tag === tag) active.nested += 1;
      }
      if (idVal !== undefined && ownerOfEntityPrefix(idVal) !== null) {
        activeEntities.push({ id: idVal, tag, nested: 0 });
      }
    }

    if (tag === 'li') {
      if (!isSelfClosing) {
        for (const active of activeDataLinks) active.nestedLi += 1;
      }
      const linkVal = attrs.get('data-link');
      if (linkVal !== undefined) {
        dataLinks.add(linkVal);
        if (!isSelfClosing) {
          activeDataLinks.push({ link: linkVal, nestedLi: 0, hrefs: [], labels: [] });
        } else {
          recordDataLinkEntry(linkVal, [], []);
        }
      }
    }

    if (!isSelfClosing) {
      for (const active of activeHeadlines) {
        if (active.tag === tag) active.nested += 1;
      }
    }
    if (attrs.has('data-headline')) {
      dataHeadlineCount += 1;
      if (!isSelfClosing) {
        activeHeadlines.push({
          tag,
          nested: 0,
          directHiddenReason: directHiddenNow,
          insideClosedDetails: insideClosedDetailsNow,
          insideTemplate: insideTemplateNow,
          ancestors: currentChain,
          segments: [],
        });
      } else {
        headlines.push({
          directHiddenReason: directHiddenNow,
          insideClosedDetails: insideClosedDetailsNow,
          insideTemplate: insideTemplateNow,
          ancestors: currentChain,
          segments: [],
        });
      }
    }

    if (!isSelfClosing) {
      for (const active of activeGaps) {
        if (active.tag === tag) active.nested += 1;
      }
      for (const active of activeGapStats) {
        if (active.tag === tag) active.nested += 1;
      }
    }
    const gapKey = attrs.get('data-gap');
    if (gapKey !== undefined) {
      if (!isSelfClosing) {
        activeGaps.push({
          tag,
          nested: 0,
          key: gapKey,
          count: attrs.get('data-count'),
          total: attrs.get('data-total'),
          statSegments: undefined,
          directHiddenReason: directHiddenNow,
          insideTemplate: insideTemplateNow,
          insideClosedDetails: insideClosedDetailsNow,
          statDirectHiddenReason: null,
          statInsideTemplate: false,
          statInsideClosedDetails: false,
          ancestors: currentChain,
          statAncestors: undefined,
        });
      } else {
        gapElements.push({
          key: gapKey,
          count: attrs.get('data-count'),
          total: attrs.get('data-total'),
          statSegments: undefined,
          directHiddenReason: directHiddenNow,
          insideTemplate: insideTemplateNow,
          insideClosedDetails: insideClosedDetailsNow,
          statDirectHiddenReason: null,
          statInsideTemplate: false,
          statInsideClosedDetails: false,
          ancestors: currentChain,
          statAncestors: undefined,
        });
      }
    }
    if (classes.includes('gap-stat') && activeGaps.length > 0) {
      const owningGap = activeGaps[activeGaps.length - 1]!;
      if (directHiddenNow !== null && owningGap.statDirectHiddenReason === null) {
        owningGap.statDirectHiddenReason = directHiddenNow;
      }
      if (insideTemplateNow) owningGap.statInsideTemplate = true;
      if (insideClosedDetailsNow) owningGap.statInsideClosedDetails = true;
      if (owningGap.statAncestors === undefined) {
        owningGap.statAncestors = currentChain;
      }
      if (!isSelfClosing) {
        activeGapStats.push({
          tag,
          nested: 0,
          segments: [],
          gap: owningGap,
        });
      }
    }

    const hrefVal = attrs.get('href');
    if (hrefVal !== undefined) {
      refs.push({ attr: 'href', tag, value: hrefVal });
      if (tag === 'link' && !insideTemplateNow) {
        const relTokens = (attrs.get('rel') ?? '').toLowerCase().trim().split(/\s+/u);
        if (relTokens.includes('stylesheet') && hrefVal.trim().length > 0) {
          stylesheetHrefs.push(hrefVal.trim());
        }
      }
      if (tag === 'a' && activeDataLinks.length > 0) {
        for (const active of activeDataLinks) {
          active.hrefs.push(hrefVal);
        }
      }
      if (HREF_RESOURCE_TAGS.has(tag) && isNetworkUrl(hrefVal)) {
        networkLoads.push(`<${tag} href="${hrefVal}">`);
      }
    }

    const srcVal = attrs.get('src');
    if (srcVal !== undefined) {
      refs.push({ attr: 'src', tag, value: srcVal });
    }

    for (const attrName of RESOURCE_ATTRS) {
      const val = attrs.get(attrName);
      if (val !== undefined && isNetworkUrl(val)) {
        networkLoads.push(`<${tag} ${attrName}="${val}">`);
      }
    }

    // Check 7: scan ALL inline `on*` event-handler attributes for network URLs or API calls.
    for (const [attrName, attrVal] of attrs) {
      if (/^on[a-z]+$/iu.test(attrName)) {
        for (const hit of findScriptNetworkLoads(attrVal)) {
          networkLoads.push(`<${tag} ${attrName}="${hit}">`);
        }
      }
    }

    // `ping` holds a space-separated list of URLs: check every token.
    const pingVal = attrs.get('ping');
    if (pingVal !== undefined) {
      for (const token of pingVal.trim().split(/\s+/u)) {
        if (token.length > 0 && isNetworkUrl(token)) {
          networkLoads.push(`<${tag} ping="${token}">`);
        }
      }
    }

    const srcsetVal = attrs.get('srcset');
    if (srcsetVal !== undefined) scanSrcsetNetworkLoads(tag, 'srcset', srcsetVal, networkLoads);
    const imageSrcsetVal = attrs.get('imagesrcset');
    if (imageSrcsetVal !== undefined) scanSrcsetNetworkLoads(tag, 'imagesrcset', imageSrcsetVal, networkLoads);

    if (tag === 'iframe') {
      const srcdocVal = attrs.get('srcdoc');
      if (srcdocVal !== undefined) {
        if (depth >= MAX_SRCDOC_DEPTH) {
          networkLoads.push('<iframe srcdoc> exceeded maximum nesting depth');
        } else {
          const inner = scanHtml(srcdocVal, depth + 1);
          for (const hit of inner.networkLoads) {
            networkLoads.push(`<iframe srcdoc> -> ${hit}`);
          }
        }
      }
    }

    if (tag === 'meta' && attrs.get('http-equiv')?.toLowerCase() === 'refresh') {
      const content = attrs.get('content') ?? '';
      const urlMatch = /url\s*=\s*['"]?([^'";\s]+)/iu.exec(content);
      if (urlMatch !== null && isNetworkUrl(urlMatch[1]!)) {
        networkLoads.push(`<meta http-equiv="refresh" url="${urlMatch[1]!}">`);
      }
    }

    const inlineStyle = attrs.get('style');
    if (inlineStyle !== undefined) {
      for (const hit of findCssNetworkLoads(inlineStyle)) {
        networkLoads.push(`<${tag} style="${hit}">`);
      }
    }

    // Track `.label` elements to check text vs class AND headline/entity/link label parity.
    if (classes.includes('label')) {
      const kinds = classes.filter((cls) => isEpistemicLabel(cls));
      if (kinds.length === 1) {
        const labelKind = kinds[0]!;
        if (activeHeadlines.length > 0) {
          headlineLabels.push(labelKind);
        }
        for (const activeEntity of activeEntities) {
          const list = entityLabelsById.get(activeEntity.id) ?? [];
          list.push(labelKind);
          entityLabelsById.set(activeEntity.id, list);
        }
        for (const activeLink of activeDataLinks) {
          activeLink.labels.push(labelKind);
        }
      }
    }
    if (!isSelfClosing) {
      for (const active of activeLabels) {
        if (active.tag === tag) active.nested += 1;
      }
      if (classes.includes('label')) {
        activeLabels.push({ tag, classes, nested: 0, segments: [] });
      }
    } else if (classes.includes('label')) {
      labelSpans.push({ classes, segments: [], unclosed: false });
    }

    // Scan raw text inside <script> and <style> for network calls, CSS network URLs, and CSS hiding rules.
    if (!isSelfClosing && (tag === 'script' || tag === 'style')) {
      const closed = findRawTextElementClose(html, pos, tag);
      const rawBody = html.slice(pos, closed.bodyEnd);
      if (tag === 'style') {
        for (const hit of findCssNetworkLoads(rawBody)) {
          networkLoads.push(`<style>${hit}</style>`);
        }
        if (!insideTemplateNow) {
          inlineStyles.push(rawBody);
        }
      } else {
        const scriptType = (attrs.get('type') ?? '').trim().toLowerCase().split(';')[0]!.trim();
        const isInertDataScript =
          !duplicateAttrNames.has('type') &&
          (scriptType === 'application/json' ||
            scriptType === 'application/ld+json' ||
            scriptType === 'text/plain') &&
          !/<\/script(?=[\t\n\f\r />])/iu.test(rawBody);
        if (!isInertDataScript) {
          for (const hit of findScriptNetworkLoads(rawBody, { allowWindowJsonData: false })) {
            networkLoads.push(`<script>${hit}</script>`);
          }
        }
      }
      pos = closed.nextPos;
    }
  }

  // Flush any unclosed elements at EOF so checks fail closed rather than dropping them.
  for (const active of activeLabels) {
    labelSpans.push({
      classes: active.classes,
      segments: active.segments,
      unclosed: true,
    });
  }
  for (const active of activeDataLinks) {
    recordDataLinkEntry(active.link, active.hrefs, active.labels);
  }
  for (const active of activeHeadlines) {
    headlines.push({
      directHiddenReason: active.directHiddenReason,
      insideClosedDetails: active.insideClosedDetails,
      insideTemplate: active.insideTemplate,
      ancestors: active.ancestors,
      segments: active.segments,
    });
  }
  for (const active of activeGapStats) {
    if (active.gap.statSegments === undefined) {
      active.gap.statSegments = active.segments;
    }
  }
  for (const active of activeGaps) {
    gapElements.push({
      key: active.key,
      count: active.count,
      total: active.total,
      statSegments: active.statSegments,
      directHiddenReason: active.directHiddenReason,
      insideTemplate: active.insideTemplate,
      insideClosedDetails: active.insideClosedDetails,
      statDirectHiddenReason: active.statDirectHiddenReason,
      statInsideTemplate: active.statInsideTemplate,
      statInsideClosedDetails: active.statInsideClosedDetails,
      ancestors: active.ancestors,
      statAncestors: active.statAncestors,
    });
  }

  return {
    ids,
    idsById,
    idSet,
    figures,
    tables,
    dataLinks,
    dataLinkHrefs,
    dataLinkLabels,
    dataHeadlineCount,
    headlines,
    headlineLabels,
    entityLabelsById,
    gapElements,
    refs,
    labelSpans,
    networkLoads,
    inlineStyles,
    stylesheetHrefs,
  };
}

function isSourceStatus(value: string): boolean {
  return (SOURCE_STATUSES as readonly string[]).includes(value);
}

function matchesFragment(idSet: ReadonlySet<string>, fragment: string): boolean {
  if (idSet.has(fragment)) return true;
  try {
    const decoded = decodeURIComponent(fragment);
    return idSet.has(decoded);
  } catch {
    return false;
  }
}

function matchesExactFragment(fragment: string, expectedId: string): boolean {
  if (fragment === expectedId) return true;
  try {
    return decodeURIComponent(fragment) === expectedId;
  } catch {
    return false;
  }
}

function hrefResolvesToCounterpart(
  outReal: string,
  fromPageRel: PageRel,
  hrefValue: string,
  expectedPageRel: PageRel,
  expectedFragment: string,
): boolean {
  const value = hrefValue.trim();
  const hashIdx = value.indexOf('#');
  if (hashIdx < 0) return false;
  const rawPathWithQuery = value.slice(0, hashIdx);
  const fragment = value.slice(hashIdx + 1);
  if (fragment.length === 0 || !matchesExactFragment(fragment, expectedFragment)) return false;

  const queryIdx = rawPathWithQuery.indexOf('?');
  const rawPath = queryIdx >= 0 ? rawPathWithQuery.slice(0, queryIdx) : rawPathWithQuery;
  if (rawPath === '') {
    return fromPageRel === expectedPageRel;
  }
  if (rawPath.startsWith('/') || path.isAbsolute(rawPath) || /^[a-z][a-z0-9+.-]*:/iu.test(rawPath)) {
    return false;
  }
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(rawPath);
  } catch {
    return false;
  }
  if (decodedPath.startsWith('/') || path.isAbsolute(decodedPath)) return false;

  const pageAbs = path.join(outReal, fromPageRel);
  const candidate = path.resolve(path.dirname(pageAbs), decodedPath);
  const intent = resolvePathIntent(candidate);
  if (!intent.resolved || !isWithinPath(outReal, intent.realPath)) return false;

  const expectedAbs = path.resolve(outReal, expectedPageRel);
  const expectedIntent = resolvePathIntent(expectedAbs);
  const expectedReal = expectedIntent.resolved ? expectedIntent.realPath : expectedAbs;
  return intent.realPath === expectedReal;
}

function validateSourceRefs(
  refs: readonly string[] | undefined,
  declaredSources: ReadonlyMap<string, string>,
  context: string,
  failures: string[],
  required: boolean,
  requireReadOrPartial = false,
): void {
  if (refs === undefined || refs.length === 0) {
    if (required) failures.push(`${context}: missing non-empty sources array`);
    return;
  }
  let hasReadOrPartial = false;
  for (const ref of refs) {
    const baseId = ref.split('#')[0] ?? '';
    const status = declaredSources.get(baseId);
    if (baseId === '' || status === undefined) {
      failures.push(`${context}: source ref ${JSON.stringify(ref)} names undeclared source ${JSON.stringify(baseId)}`);
    } else if (status === 'read' || status === 'partial') {
      hasReadOrPartial = true;
    }
  }
  if (requireReadOrPartial && !hasReadOrPartial) {
    failures.push(`${context}: cites no source with status "read" or "partial"`);
  }
}

function validateLabeledItem(
  item: {
    readonly label: string;
    readonly sources?: readonly string[];
    readonly why?: string;
    readonly reason?: string;
  },
  kind: 'headline' | 'entity' | 'link' | 'fact',
  declaredSources: ReadonlyMap<string, string>,
  context: string,
  failures: string[],
): void {
  if (!isEpistemicLabel(item.label)) {
    failures.push(`${context}: invalid label ${JSON.stringify(item.label)} (must be observed, inferred, or unknown)`);
    return;
  }
  if (item.label === 'observed') {
    validateSourceRefs(item.sources, declaredSources, context, failures, true, true);
  } else if (item.label === 'inferred') {
    validateSourceRefs(item.sources, declaredSources, context, failures, true, true);
    if (kind === 'link' && (typeof item.why !== 'string' || item.why.trim().length === 0)) {
      failures.push(`${context}: inferred link missing non-empty "why"`);
    }
  } else if (item.label === 'unknown') {
    if (typeof item.reason !== 'string' || item.reason.trim().length === 0) {
      failures.push(`${context}: unknown item missing non-empty "reason"`);
    }
    validateSourceRefs(item.sources, declaredSources, context, failures, false, false);
  }
}

/** Recursively collect all `.html`/`.htm`, `.css`, `.svg`, `.js`/`.mjs`/`.cjs`, and `.json` files under `outReal`, enforcing symlink containment. */
function collectSiteResourceFiles(outReal: string): SiteResourceFiles {
  const htmlFiles: string[] = [];
  const extraHtmlFiles: string[] = [];
  const cssFiles: string[] = [];
  const svgFiles: string[] = [];
  const jsFiles: string[] = [];
  const jsonFiles: string[] = [];
  const errors: string[] = [];
  const visitedDirs = new Set<string>();

  const walk = (dirPath: string): void => {
    const dirIntent = resolvePathIntent(dirPath);
    if (!dirIntent.resolved) {
      errors.push(`${path.relative(outReal, dirPath) || '.'}: directory cannot be resolved (${dirIntent.reason})`);
      return;
    }
    if (!isWithinPath(outReal, dirIntent.realPath)) {
      errors.push(`${path.relative(outReal, dirPath)}: symlink escapes site directory`);
      return;
    }
    if (visitedDirs.has(dirIntent.realPath)) return;
    visitedDirs.add(dirIntent.realPath);

    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dirIntent.realPath, { withFileTypes: true });
    } catch (cause) {
      errors.push(`${path.relative(outReal, dirPath) || '.'}: cannot list directory (${(cause as NodeJS.ErrnoException).code ?? 'unreadable'})`);
      return;
    }
    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const childPath = path.join(dirIntent.realPath, entry.name);
      const rel = path.relative(outReal, childPath).split(path.sep).join('/');
      const childIntent = resolvePathIntent(childPath);
      if (!childIntent.resolved) {
        errors.push(`${rel}: cannot resolve entry (${childIntent.reason})`);
        continue;
      }
      if (!isWithinPath(outReal, childIntent.realPath)) {
        errors.push(`${rel}: symlink escapes site directory`);
        continue;
      }
      let stats: fs.Stats;
      try {
        stats = fs.statSync(childIntent.realPath);
      } catch (cause) {
        errors.push(`${rel}: cannot inspect (${(cause as NodeJS.ErrnoException).code ?? 'unreadable'})`);
        continue;
      }
      if (stats.isDirectory()) {
        walk(childIntent.realPath);
      } else if (stats.isFile()) {
        const lower = entry.name.toLowerCase();
        if (lower.endsWith('.css')) cssFiles.push(rel);
        else if (lower.endsWith('.svg')) svgFiles.push(rel);
        else if (lower.endsWith('.js') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) jsFiles.push(rel);
        else if (lower.endsWith('.json')) jsonFiles.push(rel);
        else if (lower.endsWith('.html') || lower.endsWith('.htm')) {
          htmlFiles.push(rel);
          if (!REQUIRED_PAGE_SET.has(rel)) {
            extraHtmlFiles.push(rel);
          }
        }
      }
    }
  };

  walk(outReal);
  return {
    htmlFiles: htmlFiles.sort(),
    extraHtmlFiles: extraHtmlFiles.sort(),
    cssFiles: cssFiles.sort(),
    svgFiles: svgFiles.sort(),
    jsFiles: jsFiles.sort(),
    jsonFiles: jsonFiles.sort(),
    errors,
  };
}

/** Resolve all linked local stylesheets plus inline `<style>` blocks on a page into compiled hiding rules. */
function collectPageHidingRules(
  outReal: string,
  pageRel: PageRel,
  scanned: ScannedHtml,
  cssRuleCache: Map<string, readonly CompiledHidingRule[]>,
): readonly CompiledHidingRule[] {
  const rules: CompiledHidingRule[] = [];
  for (const styleBody of scanned.inlineStyles) {
    for (const rule of extractUnconditionalCssHidingRules(styleBody, '<style>')) {
      rules.push(rule);
    }
  }
  for (const rule of loadLinkedStylesheetHidingRules(outReal, pageRel, scanned.stylesheetHrefs, cssRuleCache)) {
    rules.push(rule);
  }
  return rules;
}

/** Check 1: All 4 pages, 4 data files, and required shell assets (`assets/style.css`, `assets/shell.html`) exist, parse, share contract: 1, one revision & required captureId, and fresh visible HTML headers. */
function runCheck1FilesAndRevision(
  outReal: string,
  outIntent: ReturnType<typeof resolvePathIntent>,
): Check1State {
  const failures: string[] = [];
  let checked = 0;

  if (!outIntent.resolved) {
    failures.push(`site root cannot be resolved (${outIntent.reason}): ${outIntent.detail}`);
  }

  let capture: CaptureRecord | null = null;
  const surfaces: Partial<Record<SurfaceName, SurfaceRecord>> = {};
  const pages: Partial<Record<PageRel, ScannedHtml>> = {};
  const pageRawHtml: Partial<Record<PageRel, string>> = {};
  const pageHidingRules: Partial<Record<PageRel, readonly CompiledHidingRule[]>> = {};
  const rawDataRecords: { readonly name: string; readonly data: unknown }[] = [];

  const captureRead = readBoundedRegularFile(path.join(outReal, 'data', 'capture.json'), undefined, outReal);
  checked += 1;
  if (!captureRead.ok) {
    failures.push(`data/capture.json: ${captureRead.error}`);
  } else {
    try {
      const parsed = JSON.parse(captureRead.text) as unknown;
      rawDataRecords.push({ name: 'data/capture.json', data: parsed });
      const validated = validateCaptureRecord(parsed);
      if (!validated.ok) {
        failures.push(`data/capture.json: ${validated.errors.join('; ')}`);
      } else {
        capture = validated.value;
      }
    } catch {
      failures.push('data/capture.json: invalid JSON syntax');
    }
  }

  for (const requiredAsset of ['assets/style.css', 'assets/shell.html'] as const) {
    const read = readBoundedRegularFile(path.join(outReal, requiredAsset), undefined, outReal);
    checked += 1;
    if (!read.ok) {
      failures.push(`${requiredAsset}: ${read.error}`);
    } else if (read.text.trim().length === 0) {
      failures.push(`${requiredAsset}: required site asset is empty`);
    }
  }

  for (const surface of SURFACES) {
    const rel = `data/${surface}.json`;
    checked += 1;
    const loaded = readValidatedSurfaceRecord(
      outReal,
      surface,
      capture ?? { revision: null, captureId: '' },
    );
    if (loaded.status === 'ok') {
      rawDataRecords.push({ name: rel, data: loaded.rawData });
      surfaces[surface] = loaded.record;
      if (loaded.record.contract !== SITE_CONTRACT_VERSION) {
        failures.push(`${rel}: contract is not ${SITE_CONTRACT_VERSION}`);
      }
    } else if (loaded.status === 'revision-mismatch' || loaded.status === 'capture-mismatch') {
      rawDataRecords.push({ name: rel, data: loaded.rawData });
      surfaces[surface] = loaded.record;
      if (capture !== null) {
        failures.push(`${rel}: ${loaded.reason}`);
      }
    } else if (loaded.status === 'invalid') {
      if (loaded.rawData !== undefined) {
        rawDataRecords.push({ name: rel, data: loaded.rawData });
      }
      failures.push(`${rel}: ${loaded.reason}`);
    } else {
      failures.push(`${rel}: ${loaded.reason}`);
    }
  }

  const cssRuleCache = new Map<string, readonly CompiledHidingRule[]>();
  for (const pageRel of REQUIRED_PAGES) {
    const read = readBoundedRegularFile(path.join(outReal, pageRel), undefined, outReal);
    checked += 1;
    if (!read.ok) {
      failures.push(`${pageRel}: ${read.error}`);
    } else if (read.text.trim().length === 0) {
      failures.push(`${pageRel}: HTML file is empty`);
    } else {
      pageRawHtml[pageRel] = read.text;
      const scanned = scanHtml(read.text);
      pages[pageRel] = scanned;
      const hidingRules = collectPageHidingRules(outReal, pageRel, scanned, cssRuleCache);
      pageHidingRules[pageRel] = hidingRules;
      if (capture !== null) {
        const freshness = verifyHeaderMetaFreshness(outReal, read.text, capture, {
          pageRel,
          linkedCssRules: hidingRules,
        });
        for (const failure of freshness.failures) {
          failures.push(`${pageRel}: ${failure}`);
        }
      }
    }
  }

  const allSurfacesLoaded = surfaces.polaris !== undefined && surfaces.orrery !== undefined && surfaces.trajectory !== undefined;

  const entitiesBySurface: Record<SurfaceName, Map<string, SurfaceEntity>> = {
    polaris: new Map(),
    orrery: new Map(),
    trajectory: new Map(),
  };
  const allEntities = new Map<string, { readonly surface: SurfaceName; readonly entity: SurfaceEntity }>();

  for (const surface of SURFACES) {
    const record = surfaces[surface];
    if (record === undefined) continue;
    for (const entity of record.entities) {
      entitiesBySurface[surface].set(entity.id, entity);
      allEntities.set(entity.id, { surface, entity });
    }
  }

  return {
    check: {
      id: 1,
      name: 'files-and-revision',
      passed: failures.length === 0 && checked === 10,
      checked,
      detail: `Checked ${checked} required files (4 data files, 4 HTML pages, assets/style.css, assets/shell.html) for contract ${SITE_CONTRACT_VERSION}, shared revision/captureId, and visible capture freshness`,
      failures,
    },
    capture,
    surfaces,
    allSurfacesLoaded,
    pages,
    pageRawHtml,
    pageHidingRules,
    rawDataRecords,
    entitiesBySurface,
    allEntities,
  };
}

/** Check 2: Every link has both ends in the data files and respects surface relation ownership. */
function runCheck2DataLinks(state: Check1State): {
  readonly check: ContractCheckItem;
  readonly crossSurfaceLinks: readonly CrossLinkRecord[];
  readonly localLinks: readonly LocalLinkRecord[];
} {
  const failures: string[] = [];
  let linksChecked = 0;
  const crossSurfaceLinks: CrossLinkRecord[] = [];
  const localLinks: LocalLinkRecord[] = [];

  if (!state.allSurfacesLoaded) {
    failures.push('skipped: one or more surface data files failed to load in Check 1');
  } else {
    const relationRules: Readonly<
      Record<
        SurfaceName,
        Readonly<
          Record<
            string,
            { readonly from: SurfaceName; readonly to: SurfaceName; readonly targetActiveGoal?: boolean; readonly crossSurface?: boolean }
          >
        >
      >
    > = {
      polaris: {
        'part-of': { from: 'polaris', to: 'polaris' },
      },
      orrery: {
        'depends-on': { from: 'orrery', to: 'orrery' },
        realizes: { from: 'orrery', to: 'polaris', targetActiveGoal: true, crossSurface: true },
      },
      trajectory: {
        requires: { from: 'trajectory', to: 'trajectory' },
        serves: { from: 'trajectory', to: 'polaris', targetActiveGoal: true, crossSurface: true },
        touches: { from: 'trajectory', to: 'orrery', crossSurface: true },
      },
    };

    for (const surface of SURFACES) {
      const record = state.surfaces[surface]!;
      const allowed = relationRules[surface];
      for (const link of record.links) {
        linksChecked += 1;
        const ctx = `${surface}.json link (${link.from} ${link.relation} ${link.to})`;
        const fromEntry = state.allEntities.get(link.from);
        const toEntry = state.allEntities.get(link.to);
        if (fromEntry === undefined) failures.push(`${ctx}: "from" entity ${JSON.stringify(link.from)} does not exist in any data file`);
        if (toEntry === undefined) failures.push(`${ctx}: "to" entity ${JSON.stringify(link.to)} does not exist in any data file`);

        const rule = allowed[link.relation];
        if (rule === undefined) {
          failures.push(`${ctx}: relation ${JSON.stringify(link.relation)} is not owned by surface ${surface}`);
          continue;
        }
        if (fromEntry !== undefined && fromEntry.surface !== rule.from) {
          failures.push(`${ctx}: "from" entity ${link.from} belongs to ${fromEntry.surface}, expected ${rule.from}`);
        }
        if (toEntry !== undefined && toEntry.surface !== rule.to) {
          failures.push(`${ctx}: "to" entity ${link.to} belongs to ${toEntry.surface}, expected ${rule.to}`);
        }
        if (rule.targetActiveGoal && toEntry !== undefined && toEntry.surface === 'polaris' && !isActiveGoal(toEntry.entity)) {
          failures.push(`${ctx}: ${link.relation} targets non-active goal ${link.to} (must be outcome/capability and not retired)`);
        }
        if (surface === 'trajectory' && fromEntry !== undefined && unwrapFact(fromEntry.entity.facts['state']) === 'closed' && link.label !== 'observed') {
          failures.push(`${ctx}: closed work item ${link.from} may only carry observed links (got ${JSON.stringify(link.label)})`);
        }
        if (rule.crossSurface) {
          crossSurfaceLinks.push({
            link,
            fromPage: SURFACE_PAGE[rule.from],
            toPage: SURFACE_PAGE[rule.to],
          });
        } else if (
          fromEntry !== undefined &&
          toEntry !== undefined &&
          fromEntry.surface === surface &&
          toEntry.surface === surface
        ) {
          localLinks.push({
            surface,
            page: SURFACE_PAGE[surface],
            link,
          });
        }
      }
    }
    if (linksChecked === 0 && state.allEntities.size === 0) {
      failures.push('0 links and 0 entities found across all data files (empty check fails closed)');
    }
  }

  const checked = linksChecked > 0 ? linksChecked : state.allEntities.size;
  return {
    check: {
      id: 2,
      name: 'data-links',
      passed: failures.length === 0 && checked > 0,
      checked,
      detail: `Checked ${linksChecked} link(s) across ${state.allEntities.size} indexed entity(ies) for valid endpoints, relation ownership, active-goal targets, and closed-work rules`,
      failures,
    },
    crossSurfaceLinks,
    localLinks,
  };
}

/** Check 3: Cross-surface links on both pages, required local relationships on both ends, and all relative HTML href/src/#fragment references. */
function runCheck3CrossSurfaceAndHtmlLinks(
  outReal: string,
  state: Check1State,
  crossSurfaceLinks: readonly CrossLinkRecord[],
  localLinks: readonly LocalLinkRecord[],
): ContractCheckItem {
  const failures: string[] = [];
  let crossChecked = 0;
  let localChecked = 0;
  let refsChecked = 0;

  for (const item of crossSurfaceLinks) {
    crossChecked += 1;
    const expectedAttr = `${item.link.from} ${item.link.relation} ${item.link.to}`;
    const fromHtml = state.pages[item.fromPage];
    const toHtml = state.pages[item.toPage];

    if (fromHtml === undefined) {
      failures.push(`cross-surface link "${expectedAttr}": missing page ${item.fromPage}`);
    } else if (!fromHtml.dataLinks.has(expectedAttr)) {
      failures.push(`cross-surface link "${expectedAttr}" missing <li data-link="${expectedAttr}"> on ${item.fromPage}`);
    } else {
      const occurrences = fromHtml.dataLinkHrefs.get(expectedAttr) ?? [];
      const hasValidHref = occurrences.some((hrefs) =>
        hrefs.some((href) => hrefResolvesToCounterpart(outReal, item.fromPage, href, item.toPage, item.link.to)),
      );
      if (!hasValidHref) {
        failures.push(
          `cross-surface link "${expectedAttr}" on ${item.fromPage}: <li data-link="..."> has no <a href> resolving to ${item.toPage}#${item.link.to}`,
        );
      }
    }

    if (toHtml === undefined) {
      failures.push(`cross-surface link "${expectedAttr}": missing page ${item.toPage}`);
    } else if (!toHtml.dataLinks.has(expectedAttr)) {
      failures.push(`cross-surface link "${expectedAttr}" missing <li data-link="${expectedAttr}"> on ${item.toPage}`);
    } else {
      const occurrences = toHtml.dataLinkHrefs.get(expectedAttr) ?? [];
      const hasValidHref = occurrences.some((hrefs) =>
        hrefs.some((href) => hrefResolvesToCounterpart(outReal, item.toPage, href, item.fromPage, item.link.from)),
      );
      if (!hasValidHref) {
        failures.push(
          `cross-surface link "${expectedAttr}" on ${item.toPage}: <li data-link="..."> has no <a href> resolving to ${item.fromPage}#${item.link.from}`,
        );
      }
    }
  }

  // Check every intra-surface local link (`part-of`, `depends-on`, `requires`) is rendered as `<li data-link="...">` on both ends.
  for (const item of localLinks) {
    localChecked += 1;
    const expectedAttr = `${item.link.from} ${item.link.relation} ${item.link.to}`;
    const pageHtml = state.pages[item.page];
    if (pageHtml === undefined) {
      failures.push(`local link "${expectedAttr}": missing page ${item.page}`);
      continue;
    }
    if (!pageHtml.dataLinks.has(expectedAttr)) {
      failures.push(`local link "${expectedAttr}" missing <li data-link="${expectedAttr}"> on ${item.page}`);
      continue;
    }
    const occurrences = pageHtml.dataLinkHrefs.get(expectedAttr) ?? [];
    const hasToHref = occurrences.some((hrefs) =>
      hrefs.some((href) => hrefResolvesToCounterpart(outReal, item.page, href, item.page, item.link.to)),
    );
    if (!hasToHref) {
      failures.push(
        `local link "${expectedAttr}" on ${item.page}: missing outgoing <li data-link="..."> linking to #${item.link.to}`,
      );
    }
    if (item.link.from !== item.link.to) {
      const hasFromHref = occurrences.some((hrefs) =>
        hrefs.some((href) => hrefResolvesToCounterpart(outReal, item.page, href, item.page, item.link.from)),
      );
      if (!hasFromHref) {
        failures.push(
          `local link "${expectedAttr}" on ${item.page}: missing reciprocal <li data-link="..."> linking to #${item.link.from}`,
        );
      }
    }
  }

  // Extra HTML id cache for any supplemental HTML pages linked inside outReal.
  const extraPageIdCache = new Map<string, ReadonlySet<string>>();
  const getHtmlIds = (resolvedFile: string): ReadonlySet<string> | null => {
    const rel = path.relative(outReal, resolvedFile).split(path.sep).join('/') as PageRel;
    const known = state.pages[rel];
    if (known !== undefined) return known.idSet;
    const cached = extraPageIdCache.get(resolvedFile);
    if (cached !== undefined) return cached;
    const read = readBoundedRegularFile(resolvedFile, undefined, outReal);
    if (!read.ok) return null;
    const scanned = scanHtml(read.text).idSet;
    extraPageIdCache.set(resolvedFile, scanned);
    return scanned;
  };

  for (const pageRel of REQUIRED_PAGES) {
    const scanned = state.pages[pageRel];
    if (scanned === undefined) {
      failures.push(`cannot check HTML links on missing page ${pageRel}`);
      continue;
    }
    const pageAbs = path.join(outReal, pageRel);
    for (const ref of scanned.refs) {
      const value = ref.value.trim();
      // Network resource loads are enforced by Check 7; non-file URI schemes are skipped here.
      if (isNetworkUrl(value) || /^(?:mailto:|tel:|data:)/iu.test(value)) continue;
      refsChecked += 1;
      if (value === '') {
        failures.push(`${pageRel}: empty ${ref.attr} on <${ref.tag}>`);
        continue;
      }
      const hashIdx = value.indexOf('#');
      const rawPathWithQuery = hashIdx >= 0 ? value.slice(0, hashIdx) : value;
      const fragment = hashIdx >= 0 ? value.slice(hashIdx + 1) : undefined;
      const queryIdx = rawPathWithQuery.indexOf('?');
      const rawPath = queryIdx >= 0 ? rawPathWithQuery.slice(0, queryIdx) : rawPathWithQuery;

      if (rawPath === '') {
        if (fragment === undefined || fragment === '') {
          failures.push(`${pageRel}: empty fragment in ${ref.attr}="${value}"`);
        } else if (!matchesFragment(scanned.idSet, fragment)) {
          failures.push(`${pageRel}: fragment ${ref.attr}="${value}" has no matching id="${fragment}" on ${pageRel}`);
        }
        continue;
      }

      if (/^[a-z][a-z0-9+.-]*:/iu.test(rawPath)) {
        failures.push(`${pageRel}: non-relative ${ref.attr}="${value}" on <${ref.tag}>`);
        continue;
      }
      if (rawPath.startsWith('/') || path.isAbsolute(rawPath)) {
        failures.push(`${pageRel}: host-absolute ${ref.attr}="${value}" is not a relative site address`);
        continue;
      }

      let decodedPath: string;
      try {
        decodedPath = decodeURIComponent(rawPath);
      } catch {
        failures.push(`${pageRel}: malformed percent-encoding in ${ref.attr}="${value}"`);
        continue;
      }
      if (decodedPath.startsWith('/') || path.isAbsolute(decodedPath)) {
        failures.push(`${pageRel}: host-absolute ${ref.attr}="${value}" is not a relative site address`);
        continue;
      }

      const candidate = path.resolve(path.dirname(pageAbs), decodedPath);
      const intent = resolvePathIntent(candidate);
      if (!intent.resolved) {
        failures.push(`${pageRel}: ${ref.attr}="${value}" cannot be resolved (${intent.reason})`);
        continue;
      }
      if (!isWithinPath(outReal, intent.realPath)) {
        failures.push(`${pageRel}: ${ref.attr}="${value}" escapes the site directory`);
        continue;
      }
      let targetStats: fs.Stats;
      try {
        targetStats = fs.statSync(intent.realPath);
      } catch {
        failures.push(`${pageRel}: broken ${ref.attr}="${value}" (target file does not exist)`);
        continue;
      }
      if (!targetStats.isFile()) {
        failures.push(`${pageRel}: broken ${ref.attr}="${value}" (target is not a file)`);
        continue;
      }
      if (fragment !== undefined) {
        if (fragment === '') {
          failures.push(`${pageRel}: empty fragment in ${ref.attr}="${value}"`);
          continue;
        }
        const targetIds = getHtmlIds(intent.realPath);
        if (targetIds === null || !matchesFragment(targetIds, fragment)) {
          failures.push(`${pageRel}: broken fragment in ${ref.attr}="${value}" (target has no id="${fragment}")`);
        }
      }
    }
  }

  const totalChecked = crossChecked + localChecked + refsChecked;
  return {
    id: 3,
    name: 'cross-surface-and-html-links',
    passed: failures.length === 0 && refsChecked > 0,
    checked: totalChecked,
    detail: `Checked ${crossChecked} cross-surface link(s), ${localChecked} local link(s), and ${refsChecked} relative HTML href/src/#fragment reference(s)`,
    failures,
  };
}

function pageLinksSharedStylesheet(outReal: string, pageRel: PageRel, scanned: ScannedHtml): boolean {
  const expectedStyleAbs = path.resolve(outReal, 'assets', 'style.css');
  const expectedStyleIntent = resolvePathIntent(expectedStyleAbs);
  const expectedStyleReal = expectedStyleIntent.resolved ? expectedStyleIntent.realPath : expectedStyleAbs;
  const pageDir = path.dirname(path.join(outReal, pageRel));
  for (const href of scanned.stylesheetHrefs) {
    if (isNetworkUrl(href) || /^(?:data:|mailto:|tel:)/iu.test(href)) continue;
    const rawPath = href.split('#')[0]!.split('?')[0]!;
    if (rawPath === '' || rawPath.startsWith('/') || path.isAbsolute(rawPath) || /^[a-z][a-z0-9+.-]*:/iu.test(rawPath)) {
      continue;
    }
    let decodedPath: string;
    try {
      decodedPath = decodeURIComponent(rawPath);
    } catch {
      continue;
    }
    if (decodedPath.startsWith('/') || path.isAbsolute(decodedPath)) continue;
    const candidate = path.resolve(pageDir, decodedPath);
    const intent = resolvePathIntent(candidate);
    if (intent.resolved && isWithinPath(outReal, intent.realPath) && intent.realPath === expectedStyleReal) {
      return true;
    }
  }
  return false;
}

/** Check 4: Every entity appears on its owning page EXACTLY ONCE, visible under inline & external CSS, not inside closed `<details>`/`<template>`, every primary page links the shared stylesheet, every surface page carries a visible `<figure>` with `<svg>` and a visible `<table>` text equivalent, rendered `<figure>`/`<svg>` elements are visible, and zero stray entity IDs appear. */
function runCheck4EntitiesOnPages(outReal: string, state: Check1State): ContractCheckItem {
  const failures: string[] = [];
  let checked = 0;

  // Verify every primary page links the shared stylesheet (`assets/style.css` / `../assets/style.css`),
  // that every rendered `<figure>` and `<svg>` is visible under direct attributes, `<style>`, and linked CSS,
  // and that every surface page renders at least one visible `<figure>` containing a visible `<svg>` plus a visible `<table>` text equivalent.
  for (const pageRel of REQUIRED_PAGES) {
    const scanned = state.pages[pageRel];
    if (scanned === undefined) {
      failures.push(`${pageRel}: missing page for stylesheet and figure visibility checks`);
      continue;
    }
    checked += 1;
    if (!pageLinksSharedStylesheet(outReal, pageRel, scanned)) {
      const expectedHref = pageRel === 'index.html' ? 'assets/style.css' : '../assets/style.css';
      failures.push(`${pageRel}: missing <link rel="stylesheet" href="${expectedHref}"> linking shared stylesheet`);
    }
    const hidingRules = state.pageHidingRules[pageRel] ?? [];
    for (const fig of scanned.figures) {
      checked += 1;
      if (fig.insideClosedDetails) {
        failures.push(`${pageRel}: <${fig.tag}> element is inside a closed <details> element`);
      }
      if (fig.insideTemplate) {
        failures.push(`${pageRel}: <${fig.tag}> element is inside a <template> element`);
      }
      if (fig.directHiddenReason !== null) {
        failures.push(`${pageRel}: <${fig.tag}> element is hidden via ${fig.directHiddenReason}`);
      }
      const hit = findMatchingHidingRule(fig.ancestors, hidingRules);
      if (hit !== null) {
        failures.push(`${pageRel}: <${fig.tag}> element is hidden by ${hit.sourceLabel} rule "${hit.rawSelector}"`);
      }
    }
    if (pageRel !== 'index.html') {
      checked += 2;
      const hasVisibleFigureWithSvg = scanned.figures.some(
        (fig) =>
          fig.tag === 'svg' &&
          fig.ancestors.some((ancestor) => ancestor.tag === 'figure') &&
          !fig.insideClosedDetails &&
          !fig.insideTemplate &&
          fig.directHiddenReason === null &&
          findMatchingHidingRule(fig.ancestors, hidingRules) === null,
      );
      if (!hasVisibleFigureWithSvg) {
        failures.push(`${pageRel}: missing required visible <figure> containing a visible <svg>`);
      }
      const hasVisibleTable = scanned.tables.some(
        (tbl) =>
          !tbl.insideClosedDetails &&
          !tbl.insideTemplate &&
          tbl.directHiddenReason === null &&
          findMatchingHidingRule(tbl.ancestors, hidingRules) === null,
      );
      if (!hasVisibleTable) {
        failures.push(`${pageRel}: missing required visible <table> text equivalent`);
      }
    }
  }

  let entitiesChecked = 0;
  if (!state.allSurfacesLoaded) {
    failures.push('skipped: one or more surface data files failed to load in Check 1');
  } else {
    for (const surface of SURFACES) {
      const record = state.surfaces[surface]!;
      const pageRel = SURFACE_PAGE[surface];
      const scanned = state.pages[pageRel];
      const hidingRules = state.pageHidingRules[pageRel] ?? [];
      const expectedPrefix = SURFACE_ID_PREFIX[surface];
      const seenDataIds = new Set<string>();

      for (const entity of record.entities) {
        checked += 1;
        entitiesChecked += 1;
        if (!entity.id.startsWith(expectedPrefix)) {
          failures.push(`${surface}.json: entity id ${JSON.stringify(entity.id)} does not start with ${JSON.stringify(expectedPrefix)}`);
        }
        if (seenDataIds.has(entity.id)) {
          failures.push(`${surface}.json: duplicate entity id ${JSON.stringify(entity.id)}`);
        }
        seenDataIds.add(entity.id);

        if (scanned === undefined) {
          failures.push(`${pageRel}: missing page for entity ${entity.id}`);
          continue;
        }
        const matches = scanned.idsById.get(entity.id) ?? [];
        if (matches.length === 0) {
          failures.push(`${pageRel}: entity ${JSON.stringify(entity.id)} is missing from its owning page`);
        } else if (matches.length > 1) {
          failures.push(`${pageRel}: entity ${JSON.stringify(entity.id)} appears ${matches.length} times (must appear exactly once)`);
        }
        if (matches.some((entry) => entry.insideClosedDetails)) {
          failures.push(`${pageRel}: entity ${JSON.stringify(entity.id)} is inside a closed <details> element`);
        }
        if (matches.some((entry) => entry.insideTemplate)) {
          failures.push(`${pageRel}: entity ${JSON.stringify(entity.id)} is inside a <template> element`);
        }
        const directHidden = matches.find((entry) => entry.directHiddenReason !== null);
        if (directHidden !== undefined) {
          failures.push(`${pageRel}: entity ${JSON.stringify(entity.id)} is hidden via ${directHidden.directHiddenReason}`);
        }
        for (const entry of matches) {
          const hit = findMatchingHidingRule(entry.ancestors, hidingRules);
          if (hit !== null) {
            failures.push(
              `${pageRel}: entity ${JSON.stringify(entity.id)} is hidden by ${hit.sourceLabel} rule "${hit.rawSelector}"`,
            );
            break;
          }
        }
      }
    }

    // Check every HTML page for stray goal:/part:/work: IDs outside their owning data file.
    for (const pageRel of REQUIRED_PAGES) {
      const scanned = state.pages[pageRel];
      if (scanned === undefined) continue;
      for (const entry of scanned.ids) {
        const owner = ownerOfEntityPrefix(entry.id);
        if (owner === null) continue;
        if (pageRel === 'index.html') {
          failures.push(`index.html: stray entity id ${JSON.stringify(entry.id)} must not appear on the front page`);
        } else if (SURFACE_PAGE[owner] !== pageRel) {
          failures.push(`${pageRel}: stray entity id ${JSON.stringify(entry.id)} belongs to ${SURFACE_PAGE[owner]}`);
        } else if (!state.entitiesBySurface[owner].has(entry.id)) {
          failures.push(`${pageRel}: stray entity id ${JSON.stringify(entry.id)} is not in data/${owner}.json`);
        }
      }
    }

    if (entitiesChecked === 0) {
      failures.push('0 entities found across data files (empty check fails closed)');
    }
  }

  return {
    id: 4,
    name: 'entities-on-pages',
    passed: failures.length === 0 && entitiesChecked > 0,
    checked,
    detail: `Checked ${entitiesChecked} entity definition(s), shared stylesheet links, required surface <figure>/<svg> + <table> text equivalents, inline/external CSS visibility, closed <details>/<template> absence, and stray entity IDs across all 4 pages`,
    failures,
  };
}

/** Check 5: SEC-5 data & whole-site HTML/CSS/SVG/JS/JSON screening, source provenance (`readAt` / folder `sha256`), labels, visible `[data-headline]`, and HTML `.label` parity. */
function runCheck5LabelsAndSources(
  outReal: string,
  state: Check1State,
  siteFiles: SiteResourceFiles,
): ContractCheckItem {
  const failures: string[] = [];
  let checked = 0;

  // Fail closed if ANY serialized string in capture.json / polaris.json / orrery.json / trajectory.json triggers SEC-5.
  const scannedJsonRels = new Set<string>();
  for (const item of state.rawDataRecords) {
    checked += 1;
    scannedJsonRels.add(item.name);
    const secretPaths = findSecretPathsInRecord(item.data, item.name);
    for (const secretPath of secretPaths) {
      failures.push(`${secretPath}: contains secret material forbidden under SEC-5`);
    }
  }

  // Fail closed on directory walk / symlink-escape errors during SEC-5 whole-site scan.
  for (const err of siteFiles.errors) {
    failures.push(`SEC-5 file inventory: ${err}`);
  }

  // Fail closed if ANY bounded regular .html, .htm, .css, .svg, .js/.mjs/.cjs, or extra/unparsed .json file anywhere under outReal
  // contains secret material under SEC-5 (never echoing secret bytes).
  const sec5ScanFiles: readonly string[] = [
    ...siteFiles.htmlFiles,
    ...siteFiles.cssFiles,
    ...siteFiles.svgFiles,
    ...siteFiles.jsFiles,
    ...siteFiles.jsonFiles.filter((rel) => !scannedJsonRels.has(rel)),
  ];
  for (const rel of sec5ScanFiles) {
    let rawText: string | undefined;
    if (REQUIRED_PAGE_SET.has(rel)) {
      rawText = state.pageRawHtml[rel as PageRel];
    }
    if (rawText === undefined) {
      const read = readBoundedRegularFile(path.join(outReal, rel), undefined, outReal);
      if (!read.ok) {
        failures.push(`${rel}: cannot read for SEC-5 scan (${read.error})`);
        continue;
      }
      rawText = read.text;
    }
    checked += 1;
    const lower = rel.toLowerCase();
    const isMarkup = lower.endsWith('.html') || lower.endsWith('.htm') || lower.endsWith('.svg');
    const triggers =
      hasSecretInRecord(rawText) || (isMarkup && rawText.includes('&') && hasSecretInRecord(decodeHtmlEntities(rawText)));
    if (triggers) {
      failures.push(`${rel}: contains secret material forbidden under SEC-5`);
    }
  }

  const isFolderCapture = state.capture !== null && state.capture.project.kind === 'folder';

  if (!state.allSurfacesLoaded) {
    failures.push('skipped: one or more surface data files failed to load in Check 1');
  } else {
    const linkLabelsByAttr = new Map<string, Set<string>>();
    for (const surface of SURFACES) {
      for (const link of state.surfaces[surface]!.links) {
        const key = `${link.from} ${link.relation} ${link.to}`;
        const set = linkLabelsByAttr.get(key) ?? new Set<string>();
        set.add(normalizeLabel(link.label));
        linkLabelsByAttr.set(key, set);
      }
    }

    for (const surface of SURFACES) {
      const record = state.surfaces[surface]!;
      const declaredSources = new Map<string, string>();
      for (const source of record.sources) {
        checked += 1;
        if (declaredSources.has(source.id)) {
          failures.push(`${surface}.json: duplicate source id ${JSON.stringify(source.id)}`);
        }
        declaredSources.set(source.id, source.status);
        if (!isSourceStatus(source.status)) {
          failures.push(`${surface}.json source ${JSON.stringify(source.id)}: invalid status ${JSON.stringify(source.status)}`);
        } else if (source.status !== 'read' && (typeof source.reason !== 'string' || source.reason.trim().length === 0)) {
          failures.push(`${surface}.json source ${JSON.stringify(source.id)}: status ${JSON.stringify(source.status)} requires a non-empty reason`);
        }

        // Source provenance checks (site-contract.md): live external trackers need `readAt`; folder file sources need `sha256`.
        if (source.status === 'read' || source.status === 'partial') {
          if (LIVE_TRACKER_SOURCE_IDS.has(source.id)) {
            if (typeof source.readAt !== 'string' || parseIsoInstant(source.readAt) === null) {
              failures.push(
                `${surface}.json source ${JSON.stringify(source.id)}: status ${JSON.stringify(source.status)} live tracker requires valid ISO-8601 readAt`,
              );
            }
          }
          if (
            isFolderCapture &&
            !NON_FILE_FOLDER_SOURCE_IDS.has(source.id) &&
            !COMMAND_LOCATOR_RE.test(source.locator)
          ) {
            if (typeof source.sha256 !== 'string' || !SHA256_HEX.test(source.sha256)) {
              failures.push(
                `${surface}.json source ${JSON.stringify(source.id)}: folder file source with status ${JSON.stringify(source.status)} requires a 64-hex sha256 digest`,
              );
            }
          }
        }
      }

      checked += 1;
      validateLabeledItem(record.headline, 'headline', declaredSources, `${surface}.json headline`, failures);

      for (const entity of record.entities) {
        checked += 1;
        validateLabeledItem(entity, 'entity', declaredSources, `${surface}.json entity ${entity.id}`, failures);
        for (const [factKey, factVal] of Object.entries(entity.facts)) {
          if (isRecord(factVal) && 'value' in factVal) {
            checked += 1;
            const factCtx = `${surface}.json entity ${entity.id} fact.${factKey}`;
            if (typeof factVal['label'] !== 'string') {
              failures.push(`${factCtx}: wrapped fact must carry a string "label"`);
              continue;
            }
            const rawSources = factVal['sources'];
            if (rawSources !== undefined && (!Array.isArray(rawSources) || !rawSources.every((item) => typeof item === 'string'))) {
              failures.push(`${factCtx}: wrapped fact "sources" must be an array of strings`);
              continue;
            }
            validateLabeledItem(
              {
                label: factVal['label'],
                sources: rawSources,
                reason: typeof factVal['reason'] === 'string' ? factVal['reason'] : undefined,
              },
              'fact',
              declaredSources,
              factCtx,
              failures,
            );
          }
        }
      }

      for (const link of record.links) {
        checked += 1;
        validateLabeledItem(link, 'link', declaredSources, `${surface}.json link (${link.from} ${link.relation} ${link.to})`, failures);
      }

      for (const disagreement of record.disagreements) {
        checked += 1;
        validateSourceRefs(disagreement.sources, declaredSources, `${surface}.json disagreement`, failures, true, false);
      }

      // Verify surface HTML page renders visible headline text & label, entity labels, and link labels matching data/*.json.
      const pageRel = SURFACE_PAGE[surface];
      const scanned = state.pages[pageRel];
      if (scanned !== undefined) {
        const hidingRules = state.pageHidingRules[pageRel] ?? [];
        const expectedHeadlineLabel = normalizeLabel(record.headline.label);
        checked += 1;
        if (scanned.headlineLabels.length === 0 || scanned.headlineLabels[0] !== expectedHeadlineLabel) {
          failures.push(
            `${pageRel}: [data-headline] label (${scanned.headlineLabels[0] ?? 'missing'}) does not match data/${surface}.json headline.label (${expectedHeadlineLabel})`,
          );
        }
        const expectedHeadlineText = record.headline.text.replace(/\s+/gu, ' ').trim();
        const firstHeadline = scanned.headlines[0];
        const renderedHeadlineText =
          firstHeadline !== undefined ? computeVisibleText(firstHeadline.segments, hidingRules) : '';
        checked += 1;
        if (renderedHeadlineText !== expectedHeadlineText) {
          failures.push(
            `${pageRel}: [data-headline] visible text (${JSON.stringify(renderedHeadlineText)}) does not match data/${surface}.json headline.text (${JSON.stringify(expectedHeadlineText)})`,
          );
        }
        for (const entity of record.entities) {
          const expectedEntityLabel = normalizeLabel(entity.label);
          const renderedLabels = scanned.entityLabelsById.get(entity.id) ?? [];
          checked += 1;
          if (renderedLabels.length === 0 || renderedLabels[0] !== expectedEntityLabel) {
            failures.push(
              `${pageRel}: entity ${JSON.stringify(entity.id)} rendered label (${renderedLabels[0] ?? 'missing'}) does not match data/${surface}.json label (${expectedEntityLabel})`,
            );
          }
        }
        for (const [linkAttr, occurrences] of scanned.dataLinkLabels) {
          const expectedSet = linkLabelsByAttr.get(linkAttr);
          for (const renderedLabels of occurrences) {
            checked += 1;
            if (expectedSet === undefined) {
              failures.push(
                `${pageRel}: <li data-link=${JSON.stringify(linkAttr)}> has no matching link in data/*.json`,
              );
            } else if (renderedLabels.length === 0) {
              failures.push(
                `${pageRel}: <li data-link=${JSON.stringify(linkAttr)}> is missing a .label span matching data link label (${[...expectedSet].join('/')})`,
              );
            } else if (!expectedSet.has(renderedLabels[0]!)) {
              failures.push(
                `${pageRel}: <li data-link=${JSON.stringify(linkAttr)}> rendered label (${renderedLabels[0]!}) does not match data link label (${[...expectedSet].join('/')})`,
              );
            }
          }
        }
      }
    }
  }

  let htmlLabelsChecked = 0;
  for (const pageRel of REQUIRED_PAGES) {
    const scanned = state.pages[pageRel];
    if (scanned === undefined) {
      failures.push(`${pageRel}: missing page for headline and label checks`);
      continue;
    }
    const hidingRules = state.pageHidingRules[pageRel] ?? [];
    checked += 1;
    if (scanned.dataHeadlineCount !== 1) {
      failures.push(`${pageRel}: expected exactly 1 [data-headline] element, found ${scanned.dataHeadlineCount}`);
    }
    for (const hl of scanned.headlines) {
      if (hl.directHiddenReason !== null) {
        failures.push(`${pageRel}: [data-headline] is hidden via ${hl.directHiddenReason}`);
      }
      if (hl.insideTemplate) {
        failures.push(`${pageRel}: [data-headline] is inside a <template> element`);
      }
      if (hl.insideClosedDetails) {
        failures.push(`${pageRel}: [data-headline] is inside a closed <details> element`);
      }
      const hit = findMatchingHidingRule(hl.ancestors, hidingRules);
      if (hit !== null) {
        failures.push(`${pageRel}: [data-headline] is hidden by ${hit.sourceLabel} rule "${hit.rawSelector}"`);
      }
    }
    for (const span of scanned.labelSpans) {
      checked += 1;
      htmlLabelsChecked += 1;
      if (span.unclosed) {
        failures.push(`${pageRel}: unclosed .label element (${span.classes.join(' ')})`);
      }
      const kinds = span.classes.filter((cls) => isEpistemicLabel(cls));
      if (kinds.length !== 1) {
        failures.push(`${pageRel}: .label element with classes "${span.classes.join(' ')}" must carry exactly one of observed/inferred/unknown`);
      } else {
        const expectedWord = kinds[0]!;
        const visibleText = computeVisibleText(span.segments, hidingRules);
        if (visibleText.toLowerCase() !== expectedWord) {
          failures.push(`${pageRel}: .label.${expectedWord} visible text ${JSON.stringify(visibleText)} does not match class "${expectedWord}"`);
        }
      }
    }
  }
  if (htmlLabelsChecked === 0) {
    failures.push('0 .label elements found across HTML pages (empty check fails closed)');
  }

  return {
    id: 5,
    name: 'labels-and-sources',
    passed: failures.length === 0 && checked > 0 && htmlLabelsChecked > 0,
    checked,
    detail: `Checked ${checked} SEC-5 data/HTML/CSS/SVG/JS/JSON, provenance, label, source, visible headline, page-label parity, and HTML .label span invariants (${htmlLabelsChecked} HTML labels)`,
    failures,
  };
}

/** Check 6: All 4 front-page `[data-gap]` attributes, visible `.gap-stat` text, AND visible Overview `[data-headline]` match computed values and are visible under inline & external CSS. */
function runCheck6FrontPageGaps(outReal: string, state: Check1State): ContractCheckItem {
  const failures: string[] = [];
  let checked = 0;

  if (!state.allSurfacesLoaded || state.pages['index.html'] === undefined) {
    failures.push('skipped: index.html or surface data files failed to load in Check 1');
  } else {
    const frontPage = state.pages['index.html'];
    const hidingRules = state.pageHidingRules['index.html'] ?? [];
    const pagesPresent =
      state.capture !== null
        ? detectSurfacePagesPresent(outReal, state.capture)
        : {
            polaris: state.pages['polaris/index.html'] !== undefined,
            orrery: state.pages['orrery/index.html'] !== undefined,
            trajectory: state.pages['trajectory/index.html'] !== undefined,
          };
    const expectedGaps = computeGaps(state.surfaces.polaris!, state.surfaces.orrery!, state.surfaces.trajectory!, {
      pagesPresent,
    });
    const expectedByKey = new Map<GapKey, GapMetric>();
    for (const gap of expectedGaps) {
      expectedByKey.set(gap.key, gap);
    }
    const foundByKey = new Map<string, ScannedGap[]>();
    for (const el of frontPage.gapElements) {
      const list = foundByKey.get(el.key) ?? [];
      list.push(el);
      foundByKey.set(el.key, list);
      if (!expectedByKey.has(el.key as GapKey)) {
        failures.push(`index.html: unrecognized [data-gap=${JSON.stringify(el.key)}]`);
      }
    }
    for (const [key, expected] of expectedByKey) {
      checked += 1;
      const matches = foundByKey.get(key) ?? [];
      if (matches.length !== 1) {
        failures.push(`index.html: expected exactly 1 [data-gap="${key}"], found ${matches.length}`);
        continue;
      }
      const el = matches[0]!;
      if (el.directHiddenReason !== null || el.insideTemplate || el.insideClosedDetails) {
        failures.push(
          `index.html: [data-gap="${key}"] is hidden via ${el.directHiddenReason ?? (el.insideTemplate ? '<template>' : 'closed <details>')}`,
        );
      }
      if (el.statDirectHiddenReason !== null || el.statInsideTemplate || el.statInsideClosedDetails) {
        failures.push(
          `index.html: [data-gap="${key}"] .gap-stat is hidden via ${el.statDirectHiddenReason ?? (el.statInsideTemplate ? '<template>' : 'closed <details>')}`,
        );
      }
      const cardHide = findMatchingHidingRule(el.ancestors, hidingRules);
      if (cardHide !== null) {
        failures.push(`index.html: [data-gap="${key}"] is hidden by ${cardHide.sourceLabel} rule "${cardHide.rawSelector}"`);
      }
      if (el.statAncestors !== undefined) {
        const statHide = findMatchingHidingRule(el.statAncestors, hidingRules);
        if (statHide !== null) {
          failures.push(`index.html: [data-gap="${key}"] .gap-stat is hidden by ${statHide.sourceLabel} rule "${statHide.rawSelector}"`);
        }
      }
      const countOk = expected.count === 'unknown'
        ? el.count === 'unknown'
        : el.count !== undefined && /^[0-9]+$/u.test(el.count) && Number.parseInt(el.count, 10) === expected.count;
      if (!countOk) {
        failures.push(`index.html: [data-gap="${key}"] data-count=${JSON.stringify(el.count)} does not match computed ${String(expected.count)}`);
      }
      const totalOk = expected.total === 'unknown'
        ? el.total === 'unknown'
        : el.total !== undefined && /^[0-9]+$/u.test(el.total) && Number.parseInt(el.total, 10) === expected.total;
      if (!totalOk) {
        failures.push(`index.html: [data-gap="${key}"] data-total=${JSON.stringify(el.total)} does not match computed ${String(expected.total)}`);
      }

      // Verify visible `.gap-stat` text (excluding hidden descendants) matches computed count and total too.
      const visibleStatText =
        el.statSegments !== undefined ? computeVisibleText(el.statSegments, hidingRules) : '';
      if (visibleStatText.length === 0) {
        failures.push(`index.html: [data-gap="${key}"] missing visible .gap-stat text`);
      } else {
        const statMatch = /^([0-9]+|unknown)\s*\/\s*([0-9]+|unknown)(?:\s|$)/iu.exec(visibleStatText);
        if (statMatch === null) {
          failures.push(`index.html: [data-gap="${key}"] visible .gap-stat ${JSON.stringify(visibleStatText)} does not start with "<count> / <total>"`);
        } else {
          const visCount = statMatch[1]!.toLowerCase();
          const visTotal = statMatch[2]!.toLowerCase();
          if (visCount !== String(expected.count) || visTotal !== String(expected.total)) {
            failures.push(
              `index.html: [data-gap="${key}"] visible .gap-stat ${JSON.stringify(visibleStatText)} does not match computed ${String(expected.count)} / ${String(expected.total)}`,
            );
          }
          const expectedPct = formatGapSharePercent(expected);
          if (expectedPct !== null) {
            const pctTokens = [...visibleStatText.matchAll(/\d+(?:\.\d+)?%+/gu)].map((m) => m[0]!);
            if (pctTokens.length !== 1 || pctTokens[0] !== expectedPct) {
              failures.push(
                `index.html: [data-gap="${key}"] visible .gap-stat ${JSON.stringify(visibleStatText)} does not match expected share percentage ${JSON.stringify(expectedPct)}`,
              );
            }
          }
        }
      }
    }

    // Verify Overview's visible `[data-headline]` text and label match `formatOverviewHeadline(expectedGaps)`.
    checked += 1;
    const expectedOverviewHeadline = formatOverviewHeadline(expectedGaps);
    const expectedHeadlineText = expectedOverviewHeadline.text.replace(/\s+/gu, ' ').trim();
    const frontHeadline = frontPage.headlines[0];
    const renderedOverviewText =
      frontHeadline !== undefined ? computeVisibleText(frontHeadline.segments, hidingRules) : '';
    if (renderedOverviewText !== expectedHeadlineText) {
      failures.push(
        `index.html: [data-headline] visible text (${JSON.stringify(renderedOverviewText)}) does not match computed Overview headline (${JSON.stringify(expectedHeadlineText)})`,
      );
    }
    if (frontPage.headlineLabels.length === 0 || frontPage.headlineLabels[0] !== expectedOverviewHeadline.label) {
      failures.push(
        `index.html: [data-headline] label (${frontPage.headlineLabels[0] ?? 'missing'}) does not match computed Overview headline label (${expectedOverviewHeadline.label})`,
      );
    }
  }

  return {
    id: 6,
    name: 'front-page-gaps',
    passed: failures.length === 0 && checked === 5,
    checked,
    detail: `Checked ${checked} front-page gap invariants (4 [data-gap] cards + Overview [data-headline], visible text, and inline/external CSS visibility) against computed gap counts and totals`,
    failures,
  };
}

/** Check 7: Zero network resource loads across all 4 HTML pages and all .css / .svg / .js / supplemental .html files under outReal. */
function runCheck7NoNetworkLoads(
  outReal: string,
  state: Check1State,
  collected: SiteResourceFiles,
): ContractCheckItem {
  const failures: string[] = [];
  let checked = 0;

  for (const pageRel of REQUIRED_PAGES) {
    const scanned = state.pages[pageRel];
    if (scanned === undefined) {
      failures.push(`${pageRel}: missing page for network-load scan`);
      continue;
    }
    checked += 1;
    for (const load of scanned.networkLoads) {
      failures.push(`${pageRel}: external network load forbidden: ${load}`);
    }
  }

  for (const err of collected.errors) {
    failures.push(`resource scan: ${err}`);
  }
  if (!collected.cssFiles.includes('assets/style.css')) {
    failures.push('assets/style.css: required stylesheet missing');
  }
  for (const cssRel of collected.cssFiles) {
    const read = readBoundedRegularFile(path.join(outReal, cssRel), undefined, outReal);
    checked += 1;
    if (!read.ok) {
      failures.push(`${cssRel}: ${read.error}`);
      continue;
    }
    for (const hit of findCssNetworkLoads(read.text)) {
      failures.push(`${cssRel}: external network load forbidden: ${hit}`);
    }
  }
  for (const svgRel of collected.svgFiles) {
    const read = readBoundedRegularFile(path.join(outReal, svgRel), undefined, outReal);
    checked += 1;
    if (!read.ok) {
      failures.push(`${svgRel}: ${read.error}`);
      continue;
    }
    const scannedSvg = scanHtml(read.text);
    for (const hit of scannedSvg.networkLoads) {
      failures.push(`${svgRel}: external network load forbidden: ${hit}`);
    }
  }
  for (const jsRel of collected.jsFiles) {
    const read = readBoundedRegularFile(path.join(outReal, jsRel), undefined, outReal);
    checked += 1;
    if (!read.ok) {
      failures.push(`${jsRel}: ${read.error}`);
      continue;
    }
    for (const hit of findScriptNetworkLoads(read.text, { allowWindowJsonData: true })) {
      failures.push(`${jsRel}: external network load forbidden: ${hit}`);
    }
  }
  for (const htmlRel of collected.extraHtmlFiles) {
    const read = readBoundedRegularFile(path.join(outReal, htmlRel), undefined, outReal);
    checked += 1;
    if (!read.ok) {
      failures.push(`${htmlRel}: ${read.error}`);
      continue;
    }
    const scannedExtra = scanHtml(read.text);
    for (const hit of scannedExtra.networkLoads) {
      failures.push(`${htmlRel}: external network load forbidden: ${hit}`);
    }
  }

  return {
    id: 7,
    name: 'no-network-loads',
    passed: failures.length === 0 && checked >= 5,
    checked,
    detail: `Scanned ${checked} file(s) (4 HTML pages + ${collected.cssFiles.length} .css + ${collected.svgFiles.length} .svg + ${collected.jsFiles.length} .js + ${collected.extraHtmlFiles.length} extra .html) for external network resource loads`,
    failures,
  };
}

/** Run all seven Syzygy site-contract checks over `outDir`. */
export function checkSite(outDir: string): ContractCheckResult {
  const resolvedOut = path.resolve(outDir);
  const outIntent = resolvePathIntent(resolvedOut);
  const outReal = outIntent.resolved ? outIntent.realPath : resolvedOut;

  const state = runCheck1FilesAndRevision(outReal, outIntent);
  const siteFiles = collectSiteResourceFiles(outReal);
  const { check: check2, crossSurfaceLinks, localLinks } = runCheck2DataLinks(state);
  const check3 = runCheck3CrossSurfaceAndHtmlLinks(outReal, state, crossSurfaceLinks, localLinks);
  const check4 = runCheck4EntitiesOnPages(outReal, state);
  const check5 = runCheck5LabelsAndSources(outReal, state, siteFiles);
  const check6 = runCheck6FrontPageGaps(outReal, state);
  const check7 = runCheck7NoNetworkLoads(outReal, state, siteFiles);

  const checks: readonly ContractCheckItem[] = [state.check, check2, check3, check4, check5, check6, check7];
  return {
    passed: checks.every((item) => item.passed),
    outDir: outReal,
    checks,
  };
}
