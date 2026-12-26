// `syzygy site check`: runs all seven site-contract checks over `<out>/` with
// non-zero checked counts required so empty checks fail closed.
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
  isActiveGoal,
  isWithinPath,
  unwrapFact,
  validateCaptureRecord,
  validateSurfaceRecord,
  type CaptureRecord,
  type ContractCheckItem,
  type ContractCheckResult,
  type GapKey,
  type SurfaceEntity,
  type SurfaceLink,
  type SurfaceName,
  type SurfaceRecord,
} from './contract.js';

type PageRel = 'index.html' | 'polaris/index.html' | 'orrery/index.html' | 'trajectory/index.html';

const REQUIRED_PAGES: readonly PageRel[] = ['index.html', 'polaris/index.html', 'orrery/index.html', 'trajectory/index.html'];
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
const VOID_TAGS = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
const RESOURCE_ATTRS = new Set(['src', 'poster', 'data', 'xlink:href', 'background', 'ping']);
const HREF_RESOURCE_TAGS = new Set(['link', 'base', 'image', 'use', 'feimage', 'script']);
const MAX_SRCDOC_DEPTH = 8;

interface ScannedId {
  readonly id: string;
  readonly insideClosedDetails: boolean;
}

interface ScannedRef {
  readonly attr: 'href' | 'src';
  readonly tag: string;
  readonly value: string;
}

interface ScannedLabel {
  readonly classes: readonly string[];
  readonly text: string;
  readonly unclosed: boolean;
}

interface ScannedGap {
  readonly key: string;
  readonly count: string | undefined;
  readonly total: string | undefined;
}

interface ScannedHtml {
  readonly ids: readonly ScannedId[];
  readonly idSet: ReadonlySet<string>;
  readonly dataLinks: ReadonlySet<string>;
  readonly dataHeadlineCount: number;
  readonly gapElements: readonly ScannedGap[];
  readonly refs: readonly ScannedRef[];
  readonly labelSpans: readonly ScannedLabel[];
  readonly networkLoads: readonly string[];
}

function decodeHtmlEntities(input: string): string {
  return input.replace(/&(?:#x([0-9a-f]+)|#([0-9]+)|([a-z]+));/giu, (whole, hex?: string, dec?: string, named?: string) => {
    if (hex !== undefined) {
      const code = Number.parseInt(hex, 16);
      return Number.isSafeInteger(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    if (dec !== undefined) {
      const code = Number.parseInt(dec, 10);
      return Number.isSafeInteger(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    switch (named?.toLowerCase()) {
      case 'amp': return '&';
      case 'lt': return '<';
      case 'gt': return '>';
      case 'quot': return '"';
      case 'apos': return "'";
      case 'nbsp': return '\u00a0';
      default: return whole;
    }
  });
}

function isNetworkUrl(raw: string): boolean {
  const cleaned = raw.replace(/[\u0000-\u001f\u007f]+/gu, '').trim();
  return /^(?:https?:|ftp:|wss?:|\/\/)/iu.test(cleaned);
}

/** Remove CSS block comments while respecting single- and double-quoted strings and backslash escapes. */
function stripCssComments(css: string): string {
  let out = '';
  let i = 0;
  let quote: '"' | "'" | null = null;
  const len = css.length;
  while (i < len) {
    const ch = css[i]!;
    if (quote !== null) {
      out += ch;
      if (ch === '\\' && i + 1 < len) {
        out += css[i + 1]!;
        i += 2;
        continue;
      }
      if (ch === quote) quote = null;
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      out += ' ';
      i = end < 0 ? len : end + 2;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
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
  const stripped = stripCssComments(css);
  const hits: string[] = [];
  for (const match of stripped.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s'"]+))\s*\)/giu)) {
    const url = (match[1] ?? match[2] ?? match[3] ?? '').trim();
    if (isNetworkUrl(url)) hits.push(`url(${url})`);
  }
  for (const match of stripped.matchAll(/@import\s+(?:url\(\s*)?(?:"([^"]*)"|'([^']*)'|([^\s;)]+))/giu)) {
    const url = (match[1] ?? match[2] ?? match[3] ?? '').trim();
    if (isNetworkUrl(url)) hits.push(`@import ${url}`);
  }
  hits.push(...findImageSetNetworkLoads(stripped));
  return hits;
}

function parseAttributesAndSelfClosing(raw: string): { readonly attrs: Map<string, string>; readonly hasTrailingSlash: boolean } {
  const attrs = new Map<string, string>();
  let hasTrailingSlash = false;
  let i = 0;
  const len = raw.length;
  while (i < len) {
    while (i < len && /\s/u.test(raw[i]!)) i += 1;
    if (i >= len) break;
    if (raw[i] === '/') {
      const rest = raw.slice(i + 1).trim();
      if (rest === '') {
        hasTrailingSlash = true;
        break;
      }
      i += 1;
      continue;
    }
    const nameStart = i;
    while (i < len && !/[\s=/>]/u.test(raw[i]!)) i += 1;
    const name = raw.slice(nameStart, i).toLowerCase();
    if (name === '') {
      i += 1;
      continue;
    }
    while (i < len && /\s/u.test(raw[i]!)) i += 1;
    if (raw[i] !== '=') {
      attrs.set(name, '');
      continue;
    }
    i += 1;
    while (i < len && /\s/u.test(raw[i]!)) i += 1;
    let value = '';
    const quote = raw[i];
    if (quote === '"' || quote === "'") {
      i += 1;
      const valStart = i;
      while (i < len && raw[i] !== quote) i += 1;
      value = raw.slice(valStart, i);
      if (i < len) i += 1;
    } else {
      // Per HTML5 §13.2.5.38, `/` is part of an unquoted attribute value.
      const valStart = i;
      while (i < len && !/[\s>]/u.test(raw[i]!)) i += 1;
      value = raw.slice(valStart, i);
    }
    attrs.set(name, decodeHtmlEntities(value));
  }
  return { attrs, hasTrailingSlash };
}

function findTagEnd(html: string, start: number): number {
  let quote: '"' | "'" | null = null;
  for (let i = start; i < html.length; i += 1) {
    const ch = html[i]!;
    if (quote !== null) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return -1;
}

function scanSrcsetNetworkLoads(tag: string, attrName: string, rawValue: string, networkLoads: string[]): void {
  for (const candidate of rawValue.split(',')) {
    const candidateUrl = candidate.trim().split(/\s+/u)[0] ?? '';
    if (isNetworkUrl(candidateUrl)) {
      networkLoads.push(`<${tag} ${attrName}="${candidateUrl}">`);
    }
  }
}

function scanHtml(html: string, depth = 0): ScannedHtml {
  const ids: ScannedId[] = [];
  const idSet = new Set<string>();
  const dataLinks = new Set<string>();
  let dataHeadlineCount = 0;
  const gapElements: ScannedGap[] = [];
  const refs: ScannedRef[] = [];
  const labelSpans: ScannedLabel[] = [];
  const networkLoads: string[] = [];

  const detailsClosedStack: boolean[] = [];
  const foreignStack: ('svg' | 'math')[] = [];
  const activeLabels: { readonly tag: string; readonly classes: readonly string[]; nested: number; text: string }[] = [];

  let pos = 0;
  const len = html.length;
  while (pos < len) {
    const lt = html.indexOf('<', pos);
    if (lt < 0) {
      if (activeLabels.length > 0) {
        const chunk = html.slice(pos);
        for (const active of activeLabels) active.text += chunk;
      }
      break;
    }
    if (lt > pos && activeLabels.length > 0) {
      const chunk = html.slice(pos, lt);
      for (const active of activeLabels) active.text += chunk;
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
      if (closeName === 'details' && detailsClosedStack.length > 0) {
        detailsClosedStack.pop();
      }
      if ((closeName === 'svg' || closeName === 'math') && foreignStack.at(-1) === closeName) {
        foreignStack.pop();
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
              text: decodeHtmlEntities(active.text).trim(),
              unclosed: false,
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
    const { attrs, hasTrailingSlash } = parseAttributesAndSelfClosing(attrSlice);

    // Per HTML parsing rules, `/>` only self-closes foreign (SVG/MathML) elements;
    // regular HTML elements only self-close if they are void elements.
    const inForeign = foreignStack.length > 0 || tag === 'svg' || tag === 'math';
    const isSelfClosing = inForeign ? hasTrailingSlash || VOID_TAGS.has(tag) : VOID_TAGS.has(tag);

    if ((tag === 'svg' || tag === 'math') && !isSelfClosing) {
      foreignStack.push(tag);
    }

    if (tag === 'details' && !isSelfClosing) {
      detailsClosedStack.push(!attrs.has('open'));
    }

    const idVal = attrs.get('id');
    if (idVal !== undefined && idVal !== '') {
      ids.push({ id: idVal, insideClosedDetails: detailsClosedStack.some(Boolean) });
      idSet.add(idVal);
    }

    if (tag === 'li') {
      const linkVal = attrs.get('data-link');
      if (linkVal !== undefined) dataLinks.add(linkVal);
    }

    if (attrs.has('data-headline')) {
      dataHeadlineCount += 1;
    }

    const gapKey = attrs.get('data-gap');
    if (gapKey !== undefined) {
      gapElements.push({
        key: gapKey,
        count: attrs.get('data-count'),
        total: attrs.get('data-total'),
      });
    }

    const hrefVal = attrs.get('href');
    if (hrefVal !== undefined) {
      refs.push({ attr: 'href', tag, value: hrefVal });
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

    // Track `.label` elements to check their text against their class.
    const classAttr = attrs.get('class');
    const classes = classAttr === undefined ? [] : classAttr.trim().split(/\s+/u).filter((c) => c.length > 0);
    if (!isSelfClosing) {
      for (const active of activeLabels) {
        if (active.tag === tag) active.nested += 1;
      }
      if (classes.includes('label')) {
        activeLabels.push({ tag, classes, nested: 0, text: '' });
      }
    } else if (classes.includes('label')) {
      labelSpans.push({ classes, text: '', unclosed: false });
    }

    // Skip raw text inside <script> and <style>, scanning <style> bodies for network CSS URLs.
    if (!isSelfClosing && (tag === 'script' || tag === 'style')) {
      const closeRe = new RegExp(`<\\/${tag}\\s*>`, 'giu');
      closeRe.lastIndex = pos;
      const closeMatch = closeRe.exec(html);
      const rawEnd = closeMatch === null ? len : closeMatch.index;
      if (tag === 'style') {
        const styleBody = html.slice(pos, rawEnd);
        for (const hit of findCssNetworkLoads(styleBody)) {
          networkLoads.push(`<style>${hit}</style>`);
        }
      }
      pos = closeMatch === null ? len : closeMatch.index + closeMatch[0].length;
    }
  }

  // Flush any unclosed `.label` elements at EOF so Check 5 never silently drops them.
  for (const active of activeLabels) {
    labelSpans.push({
      classes: active.classes,
      text: decodeHtmlEntities(active.text).trim(),
      unclosed: true,
    });
  }

  return { ids, idSet, dataLinks, dataHeadlineCount, gapElements, refs, labelSpans, networkLoads };
}

function readRegularFile(filePath: string): { readonly ok: true; readonly text: string } | { readonly ok: false; readonly error: string } {
  try {
    const stats = fs.statSync(filePath);
    if (!stats.isFile()) return { ok: false, error: 'not a regular file' };
    return { ok: true, text: fs.readFileSync(filePath, 'utf8') };
  } catch (cause) {
    return { ok: false, error: (cause as NodeJS.ErrnoException).code ?? 'unreadable' };
  }
}

function isEpistemicLabel(value: string): boolean {
  return (LABELS as readonly string[]).includes(value);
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

function validateSourceRefs(
  refs: readonly string[] | undefined,
  declaredSources: ReadonlySet<string>,
  context: string,
  failures: string[],
  required: boolean,
): void {
  if (refs === undefined || refs.length === 0) {
    if (required) failures.push(`${context}: missing non-empty sources array`);
    return;
  }
  for (const ref of refs) {
    const baseId = ref.split('#')[0] ?? '';
    if (baseId === '' || !declaredSources.has(baseId)) {
      failures.push(`${context}: source ref ${JSON.stringify(ref)} names undeclared source ${JSON.stringify(baseId)}`);
    }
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
  declaredSources: ReadonlySet<string>,
  context: string,
  failures: string[],
): void {
  if (!isEpistemicLabel(item.label)) {
    failures.push(`${context}: invalid label ${JSON.stringify(item.label)} (must be observed, inferred, or unknown)`);
    return;
  }
  if (item.label === 'observed') {
    validateSourceRefs(item.sources, declaredSources, context, failures, true);
  } else if (item.label === 'inferred') {
    validateSourceRefs(item.sources, declaredSources, context, failures, true);
    if (kind === 'link' && (typeof item.why !== 'string' || item.why.trim().length === 0)) {
      failures.push(`${context}: inferred link missing non-empty "why"`);
    }
  } else if (item.label === 'unknown') {
    if (typeof item.reason !== 'string' || item.reason.trim().length === 0) {
      failures.push(`${context}: unknown item missing non-empty "reason"`);
    }
    validateSourceRefs(item.sources, declaredSources, context, failures, false);
  }
}

function ownerOfEntityPrefix(id: string): SurfaceName | null {
  for (const entry of ENTITY_ID_PREFIXES) {
    if (id.startsWith(entry.prefix)) return entry.owner;
  }
  return null;
}

/** Recursively collect all `.css` and `.svg` files under `outReal`, enforcing symlink containment. */
function collectSiteResourceFiles(outReal: string): {
  readonly cssFiles: readonly string[];
  readonly svgFiles: readonly string[];
  readonly errors: readonly string[];
} {
  const cssFiles: string[] = [];
  const svgFiles: string[] = [];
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
      }
    }
  };

  walk(outReal);
  return { cssFiles: cssFiles.sort(), svgFiles: svgFiles.sort(), errors };
}

/** Run all seven Syzygy site-contract checks over `outDir`. */
export function checkSite(outDir: string): ContractCheckResult {
  const resolvedOut = path.resolve(outDir);
  const outIntent = resolvePathIntent(resolvedOut);
  const outReal = outIntent.resolved ? outIntent.realPath : resolvedOut;

  // --- Check 1: All 4 pages and 4 data files exist, parse, share contract: 1 and one revision.
  const c1Failures: string[] = [];
  let c1Checked = 0;

  let capture: CaptureRecord | null = null;
  const surfaces: Partial<Record<SurfaceName, SurfaceRecord>> = {};
  const pages: Partial<Record<PageRel, ScannedHtml>> = {};

  const captureRead = readRegularFile(path.join(outReal, 'data', 'capture.json'));
  c1Checked += 1;
  if (!captureRead.ok) {
    c1Failures.push(`data/capture.json: ${captureRead.error}`);
  } else {
    try {
      const parsed = JSON.parse(captureRead.text) as unknown;
      const validated = validateCaptureRecord(parsed);
      if (!validated.ok) {
        c1Failures.push(`data/capture.json: ${validated.errors.join('; ')}`);
      } else {
        capture = validated.value;
      }
    } catch (cause) {
      c1Failures.push(`data/capture.json: invalid JSON (${cause instanceof Error ? cause.message : String(cause)})`);
    }
  }

  for (const surface of SURFACES) {
    const rel = `data/${surface}.json`;
    const read = readRegularFile(path.join(outReal, 'data', `${surface}.json`));
    c1Checked += 1;
    if (!read.ok) {
      c1Failures.push(`${rel}: ${read.error}`);
      continue;
    }
    try {
      const parsed = JSON.parse(read.text) as unknown;
      const validated = validateSurfaceRecord(parsed, surface);
      if (!validated.ok) {
        c1Failures.push(`${rel}: ${validated.errors.join('; ')}`);
      } else {
        surfaces[surface] = validated.value;
        if (validated.value.contract !== SITE_CONTRACT_VERSION) {
          c1Failures.push(`${rel}: contract is not ${SITE_CONTRACT_VERSION}`);
        }
        if (capture !== null && validated.value.revision !== capture.revision) {
          c1Failures.push(
            `${rel}: revision ${JSON.stringify(validated.value.revision)} does not match capture revision ${JSON.stringify(capture.revision)}`,
          );
        }
      }
    } catch (cause) {
      c1Failures.push(`${rel}: invalid JSON (${cause instanceof Error ? cause.message : String(cause)})`);
    }
  }

  for (const pageRel of REQUIRED_PAGES) {
    const read = readRegularFile(path.join(outReal, pageRel));
    c1Checked += 1;
    if (!read.ok) {
      c1Failures.push(`${pageRel}: ${read.error}`);
    } else if (read.text.trim().length === 0) {
      c1Failures.push(`${pageRel}: HTML file is empty`);
    } else {
      pages[pageRel] = scanHtml(read.text);
    }
  }

  const check1: ContractCheckItem = {
    id: 1,
    name: 'files-and-revision',
    passed: c1Failures.length === 0 && c1Checked === 8,
    checked: c1Checked,
    detail: `Checked ${c1Checked} required files (4 data files, 4 HTML pages) for contract ${SITE_CONTRACT_VERSION} and shared revision`,
    failures: c1Failures,
  };

  const allSurfacesLoaded = surfaces.polaris !== undefined && surfaces.orrery !== undefined && surfaces.trajectory !== undefined;

  // Build entity indexes when surface records are available.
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

  // --- Check 2: Every link has both ends in the data files and respects surface relation ownership.
  const c2Failures: string[] = [];
  let c2LinksChecked = 0;

  interface CrossLinkRecord {
    readonly link: SurfaceLink;
    readonly fromPage: PageRel;
    readonly toPage: PageRel;
  }
  const crossSurfaceLinks: CrossLinkRecord[] = [];

  if (!allSurfacesLoaded) {
    c2Failures.push('skipped: one or more surface data files failed to load in Check 1');
  } else {
    const relationRules: Readonly<Record<SurfaceName, Readonly<Record<string, { readonly from: SurfaceName; readonly to: SurfaceName; readonly targetActiveGoal?: boolean; readonly crossSurface?: boolean }>>>> = {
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
      const record = surfaces[surface]!;
      const allowed = relationRules[surface];
      for (const link of record.links) {
        c2LinksChecked += 1;
        const ctx = `${surface}.json link (${link.from} ${link.relation} ${link.to})`;
        const fromEntry = allEntities.get(link.from);
        const toEntry = allEntities.get(link.to);
        if (fromEntry === undefined) c2Failures.push(`${ctx}: "from" entity ${JSON.stringify(link.from)} does not exist in any data file`);
        if (toEntry === undefined) c2Failures.push(`${ctx}: "to" entity ${JSON.stringify(link.to)} does not exist in any data file`);

        const rule = allowed[link.relation];
        if (rule === undefined) {
          c2Failures.push(`${ctx}: relation ${JSON.stringify(link.relation)} is not owned by surface ${surface}`);
          continue;
        }
        if (fromEntry !== undefined && fromEntry.surface !== rule.from) {
          c2Failures.push(`${ctx}: "from" entity ${link.from} belongs to ${fromEntry.surface}, expected ${rule.from}`);
        }
        if (toEntry !== undefined && toEntry.surface !== rule.to) {
          c2Failures.push(`${ctx}: "to" entity ${link.to} belongs to ${toEntry.surface}, expected ${rule.to}`);
        }
        if (rule.targetActiveGoal && toEntry !== undefined && toEntry.surface === 'polaris' && !isActiveGoal(toEntry.entity)) {
          c2Failures.push(`${ctx}: ${link.relation} targets non-active goal ${link.to} (must be outcome/capability and not retired)`);
        }
        if (surface === 'trajectory' && fromEntry !== undefined && unwrapFact(fromEntry.entity.facts['state']) === 'closed' && link.label !== 'observed') {
          c2Failures.push(`${ctx}: closed work item ${link.from} may only carry observed links (got ${JSON.stringify(link.label)})`);
        }
        if (rule.crossSurface) {
          crossSurfaceLinks.push({
            link,
            fromPage: SURFACE_PAGE[rule.from],
            toPage: SURFACE_PAGE[rule.to],
          });
        }
      }
    }
    if (c2LinksChecked === 0 && allEntities.size === 0) {
      c2Failures.push('0 links and 0 entities found across all data files (empty check fails closed)');
    }
  }

  const c2Checked = c2LinksChecked > 0 ? c2LinksChecked : allEntities.size;
  const check2: ContractCheckItem = {
    id: 2,
    name: 'data-links',
    passed: c2Failures.length === 0 && c2Checked > 0,
    checked: c2Checked,
    detail: `Checked ${c2LinksChecked} link(s) across ${allEntities.size} indexed entity(ies) for valid endpoints, relation ownership, active-goal targets, and closed-work rules`,
    failures: c2Failures,
  };

  // --- Check 3: Cross-surface links appear on BOTH pages as <li data-link="...">, and all relative href/src/#fragment resolve.
  const c3Failures: string[] = [];
  let c3CrossChecked = 0;
  let c3RefsChecked = 0;

  for (const item of crossSurfaceLinks) {
    c3CrossChecked += 1;
    const expectedAttr = `${item.link.from} ${item.link.relation} ${item.link.to}`;
    const fromHtml = pages[item.fromPage];
    const toHtml = pages[item.toPage];
    if (fromHtml === undefined) {
      c3Failures.push(`cross-surface link "${expectedAttr}": missing page ${item.fromPage}`);
    } else if (!fromHtml.dataLinks.has(expectedAttr)) {
      c3Failures.push(`cross-surface link "${expectedAttr}" missing <li data-link="${expectedAttr}"> on ${item.fromPage}`);
    }
    if (toHtml === undefined) {
      c3Failures.push(`cross-surface link "${expectedAttr}": missing page ${item.toPage}`);
    } else if (!toHtml.dataLinks.has(expectedAttr)) {
      c3Failures.push(`cross-surface link "${expectedAttr}" missing <li data-link="${expectedAttr}"> on ${item.toPage}`);
    }
  }

  // Extra HTML id cache for any supplemental HTML pages linked inside outReal.
  const extraPageIdCache = new Map<string, ReadonlySet<string>>();
  const getHtmlIds = (resolvedFile: string): ReadonlySet<string> | null => {
    const rel = path.relative(outReal, resolvedFile).split(path.sep).join('/') as PageRel;
    const known = pages[rel];
    if (known !== undefined) return known.idSet;
    const cached = extraPageIdCache.get(resolvedFile);
    if (cached !== undefined) return cached;
    const read = readRegularFile(resolvedFile);
    if (!read.ok) return null;
    const scanned = scanHtml(read.text).idSet;
    extraPageIdCache.set(resolvedFile, scanned);
    return scanned;
  };

  for (const pageRel of REQUIRED_PAGES) {
    const scanned = pages[pageRel];
    if (scanned === undefined) {
      c3Failures.push(`cannot check HTML links on missing page ${pageRel}`);
      continue;
    }
    const pageAbs = path.join(outReal, pageRel);
    for (const ref of scanned.refs) {
      const value = ref.value.trim();
      // Network resource loads are enforced by Check 7; non-file URI schemes are skipped here.
      if (isNetworkUrl(value) || /^(?:mailto:|tel:|data:)/iu.test(value)) continue;
      c3RefsChecked += 1;
      if (value === '') {
        c3Failures.push(`${pageRel}: empty ${ref.attr} on <${ref.tag}>`);
        continue;
      }
      const hashIdx = value.indexOf('#');
      const rawPathWithQuery = hashIdx >= 0 ? value.slice(0, hashIdx) : value;
      const fragment = hashIdx >= 0 ? value.slice(hashIdx + 1) : undefined;
      const queryIdx = rawPathWithQuery.indexOf('?');
      const rawPath = queryIdx >= 0 ? rawPathWithQuery.slice(0, queryIdx) : rawPathWithQuery;

      if (rawPath === '') {
        if (fragment === undefined || fragment === '') {
          c3Failures.push(`${pageRel}: empty fragment in ${ref.attr}="${value}"`);
        } else if (!matchesFragment(scanned.idSet, fragment)) {
          c3Failures.push(`${pageRel}: fragment ${ref.attr}="${value}" has no matching id="${fragment}" on ${pageRel}`);
        }
        continue;
      }

      if (/^[a-z][a-z0-9+.-]*:/iu.test(rawPath)) {
        c3Failures.push(`${pageRel}: non-relative ${ref.attr}="${value}" on <${ref.tag}>`);
        continue;
      }
      if (rawPath.startsWith('/') || path.isAbsolute(rawPath)) {
        c3Failures.push(`${pageRel}: host-absolute ${ref.attr}="${value}" is not a relative site address`);
        continue;
      }

      let decodedPath: string;
      try {
        decodedPath = decodeURIComponent(rawPath);
      } catch {
        c3Failures.push(`${pageRel}: malformed percent-encoding in ${ref.attr}="${value}"`);
        continue;
      }
      if (decodedPath.startsWith('/') || path.isAbsolute(decodedPath)) {
        c3Failures.push(`${pageRel}: host-absolute ${ref.attr}="${value}" is not a relative site address`);
        continue;
      }

      const candidate = path.resolve(path.dirname(pageAbs), decodedPath);
      const intent = resolvePathIntent(candidate);
      if (!intent.resolved) {
        c3Failures.push(`${pageRel}: ${ref.attr}="${value}" cannot be resolved (${intent.reason})`);
        continue;
      }
      if (!isWithinPath(outReal, intent.realPath)) {
        c3Failures.push(`${pageRel}: ${ref.attr}="${value}" escapes the site directory`);
        continue;
      }
      let targetStats: fs.Stats;
      try {
        targetStats = fs.statSync(intent.realPath);
      } catch {
        c3Failures.push(`${pageRel}: broken ${ref.attr}="${value}" (target file does not exist)`);
        continue;
      }
      if (!targetStats.isFile()) {
        c3Failures.push(`${pageRel}: broken ${ref.attr}="${value}" (target is not a file)`);
        continue;
      }
      if (fragment !== undefined) {
        if (fragment === '') {
          c3Failures.push(`${pageRel}: empty fragment in ${ref.attr}="${value}"`);
          continue;
        }
        const targetIds = getHtmlIds(intent.realPath);
        if (targetIds === null || !matchesFragment(targetIds, fragment)) {
          c3Failures.push(`${pageRel}: broken fragment in ${ref.attr}="${value}" (target has no id="${fragment}")`);
        }
      }
    }
  }

  const c3TotalChecked = c3CrossChecked + c3RefsChecked;
  const check3: ContractCheckItem = {
    id: 3,
    name: 'cross-surface-and-html-links',
    passed: c3Failures.length === 0 && c3RefsChecked > 0,
    checked: c3TotalChecked,
    detail: `Checked ${c3CrossChecked} cross-surface link(s) on both pages and ${c3RefsChecked} relative HTML href/src/#fragment reference(s)`,
    failures: c3Failures,
  };

  // --- Check 4: Every entity appears on its owning page EXACTLY ONCE, not inside closed <details>, no stray entity IDs.
  const c4Failures: string[] = [];
  let c4Checked = 0;

  if (!allSurfacesLoaded) {
    c4Failures.push('skipped: one or more surface data files failed to load in Check 1');
  } else {
    for (const surface of SURFACES) {
      const record = surfaces[surface]!;
      const pageRel = SURFACE_PAGE[surface];
      const scanned = pages[pageRel];
      const expectedPrefix = SURFACE_ID_PREFIX[surface];
      const seenDataIds = new Set<string>();

      for (const entity of record.entities) {
        c4Checked += 1;
        if (!entity.id.startsWith(expectedPrefix)) {
          c4Failures.push(`${surface}.json: entity id ${JSON.stringify(entity.id)} does not start with ${JSON.stringify(expectedPrefix)}`);
        }
        if (seenDataIds.has(entity.id)) {
          c4Failures.push(`${surface}.json: duplicate entity id ${JSON.stringify(entity.id)}`);
        }
        seenDataIds.add(entity.id);

        if (scanned === undefined) {
          c4Failures.push(`${pageRel}: missing page for entity ${entity.id}`);
          continue;
        }
        const matches = scanned.ids.filter((entry) => entry.id === entity.id);
        if (matches.length === 0) {
          c4Failures.push(`${pageRel}: entity ${JSON.stringify(entity.id)} is missing from its owning page`);
        } else if (matches.length > 1) {
          c4Failures.push(`${pageRel}: entity ${JSON.stringify(entity.id)} appears ${matches.length} times (must appear exactly once)`);
        }
        if (matches.some((entry) => entry.insideClosedDetails)) {
          c4Failures.push(`${pageRel}: entity ${JSON.stringify(entity.id)} is inside a closed <details> element`);
        }
      }
    }

    // Check every HTML page for stray goal:/part:/work: IDs outside their owning data file.
    for (const pageRel of REQUIRED_PAGES) {
      const scanned = pages[pageRel];
      if (scanned === undefined) continue;
      for (const entry of scanned.ids) {
        const owner = ownerOfEntityPrefix(entry.id);
        if (owner === null) continue;
        if (pageRel === 'index.html') {
          c4Failures.push(`index.html: stray entity id ${JSON.stringify(entry.id)} must not appear on the front page`);
        } else if (SURFACE_PAGE[owner] !== pageRel) {
          c4Failures.push(`${pageRel}: stray entity id ${JSON.stringify(entry.id)} belongs to ${SURFACE_PAGE[owner]}`);
        } else if (!entitiesBySurface[owner].has(entry.id)) {
          c4Failures.push(`${pageRel}: stray entity id ${JSON.stringify(entry.id)} is not in data/${owner}.json`);
        }
      }
    }

    if (c4Checked === 0) {
      c4Failures.push('0 entities found across data files (empty check fails closed)');
    }
  }

  const check4: ContractCheckItem = {
    id: 4,
    name: 'entities-on-pages',
    passed: c4Failures.length === 0 && c4Checked > 0,
    checked: c4Checked,
    detail: `Checked ${c4Checked} entity definition(s) across owning pages, closed <details> absence, and stray entity IDs on all 4 pages`,
    failures: c4Failures,
  };

  // --- Check 5: Labels, companion fields, source refs, non-read reasons, single [data-headline], .label span text.
  const c5Failures: string[] = [];
  let c5Checked = 0;

  if (!allSurfacesLoaded) {
    c5Failures.push('skipped: one or more surface data files failed to load in Check 1');
  } else {
    for (const surface of SURFACES) {
      const record = surfaces[surface]!;
      const declaredSources = new Set<string>();
      for (const source of record.sources) {
        c5Checked += 1;
        if (declaredSources.has(source.id)) {
          c5Failures.push(`${surface}.json: duplicate source id ${JSON.stringify(source.id)}`);
        }
        declaredSources.add(source.id);
        if (!isSourceStatus(source.status)) {
          c5Failures.push(`${surface}.json source ${JSON.stringify(source.id)}: invalid status ${JSON.stringify(source.status)}`);
        } else if (source.status !== 'read' && (typeof source.reason !== 'string' || source.reason.trim().length === 0)) {
          c5Failures.push(`${surface}.json source ${JSON.stringify(source.id)}: status ${JSON.stringify(source.status)} requires a non-empty reason`);
        }
      }

      c5Checked += 1;
      validateLabeledItem(record.headline, 'headline', declaredSources, `${surface}.json headline`, c5Failures);

      for (const entity of record.entities) {
        c5Checked += 1;
        validateLabeledItem(entity, 'entity', declaredSources, `${surface}.json entity ${entity.id}`, c5Failures);
        for (const [factKey, factVal] of Object.entries(entity.facts)) {
          if (isRecord(factVal) && 'value' in factVal) {
            c5Checked += 1;
            const factCtx = `${surface}.json entity ${entity.id} fact.${factKey}`;
            if (typeof factVal['label'] !== 'string') {
              c5Failures.push(`${factCtx}: wrapped fact must carry a string "label"`);
              continue;
            }
            const rawSources = factVal['sources'];
            if (rawSources !== undefined && (!Array.isArray(rawSources) || !rawSources.every((item) => typeof item === 'string'))) {
              c5Failures.push(`${factCtx}: wrapped fact "sources" must be an array of strings`);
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
              c5Failures,
            );
          }
        }
      }

      for (const link of record.links) {
        c5Checked += 1;
        validateLabeledItem(link, 'link', declaredSources, `${surface}.json link (${link.from} ${link.relation} ${link.to})`, c5Failures);
      }

      for (const disagreement of record.disagreements) {
        c5Checked += 1;
        validateSourceRefs(disagreement.sources, declaredSources, `${surface}.json disagreement`, c5Failures, true);
      }
    }
  }

  let c5HtmlLabelsChecked = 0;
  for (const pageRel of REQUIRED_PAGES) {
    const scanned = pages[pageRel];
    if (scanned === undefined) {
      c5Failures.push(`${pageRel}: missing page for headline and label checks`);
      continue;
    }
    c5Checked += 1;
    if (scanned.dataHeadlineCount !== 1) {
      c5Failures.push(`${pageRel}: expected exactly 1 [data-headline] element, found ${scanned.dataHeadlineCount}`);
    }
    for (const span of scanned.labelSpans) {
      c5Checked += 1;
      c5HtmlLabelsChecked += 1;
      if (span.unclosed) {
        c5Failures.push(`${pageRel}: unclosed .label element (${span.classes.join(' ')})`);
      }
      const kinds = span.classes.filter((cls) => isEpistemicLabel(cls));
      if (kinds.length !== 1) {
        c5Failures.push(`${pageRel}: .label element with classes "${span.classes.join(' ')}" must carry exactly one of observed/inferred/unknown`);
      } else {
        const expectedWord = kinds[0]!;
        if (span.text.toLowerCase() !== expectedWord) {
          c5Failures.push(`${pageRel}: .label.${expectedWord} text ${JSON.stringify(span.text)} does not match class "${expectedWord}"`);
        }
      }
    }
  }
  if (c5HtmlLabelsChecked === 0) {
    c5Failures.push('0 .label elements found across HTML pages (empty check fails closed)');
  }

  const check5: ContractCheckItem = {
    id: 5,
    name: 'labels-and-sources',
    passed: c5Failures.length === 0 && c5Checked > 0 && c5HtmlLabelsChecked > 0,
    checked: c5Checked,
    detail: `Checked ${c5Checked} label, source, headline, and HTML .label span invariants (${c5HtmlLabelsChecked} HTML labels)`,
    failures: c5Failures,
  };

  // --- Check 6: All 4 front-page [data-gap] counts and totals match computed values.
  const c6Failures: string[] = [];
  let c6Checked = 0;

  if (!allSurfacesLoaded || pages['index.html'] === undefined) {
    c6Failures.push('skipped: index.html or surface data files failed to load in Check 1');
  } else {
    const expectedGaps = computeGaps(surfaces.polaris!, surfaces.orrery!, surfaces.trajectory!);
    const expectedByKey = new Map<GapKey, { readonly count: number | 'unknown'; readonly total: number | 'unknown' }>();
    for (const gap of expectedGaps) {
      expectedByKey.set(gap.key, { count: gap.count, total: gap.total });
    }
    const foundByKey = new Map<string, ScannedGap[]>();
    for (const el of pages['index.html'].gapElements) {
      const list = foundByKey.get(el.key) ?? [];
      list.push(el);
      foundByKey.set(el.key, list);
      if (!expectedByKey.has(el.key as GapKey)) {
        c6Failures.push(`index.html: unrecognized [data-gap=${JSON.stringify(el.key)}]`);
      }
    }
    for (const [key, expected] of expectedByKey) {
      c6Checked += 1;
      const matches = foundByKey.get(key) ?? [];
      if (matches.length !== 1) {
        c6Failures.push(`index.html: expected exactly 1 [data-gap="${key}"], found ${matches.length}`);
        continue;
      }
      const el = matches[0]!;
      const countOk = expected.count === 'unknown'
        ? el.count === 'unknown'
        : el.count !== undefined && /^[0-9]+$/u.test(el.count) && Number.parseInt(el.count, 10) === expected.count;
      if (!countOk) {
        c6Failures.push(`index.html: [data-gap="${key}"] data-count=${JSON.stringify(el.count)} does not match computed ${String(expected.count)}`);
      }
      const totalOk = expected.total === 'unknown'
        ? el.total === 'unknown'
        : el.total !== undefined && /^[0-9]+$/u.test(el.total) && Number.parseInt(el.total, 10) === expected.total;
      if (!totalOk) {
        c6Failures.push(`index.html: [data-gap="${key}"] data-total=${JSON.stringify(el.total)} does not match computed ${String(expected.total)}`);
      }
    }
  }

  const check6: ContractCheckItem = {
    id: 6,
    name: 'front-page-gaps',
    passed: c6Failures.length === 0 && c6Checked === 4,
    checked: c6Checked,
    detail: `Checked ${c6Checked} front-page [data-gap] cards against computed gap counts and totals`,
    failures: c6Failures,
  };

  // --- Check 7: Zero network resource loads across all 4 HTML pages and all .css / .svg files under outReal.
  const c7Failures: string[] = [];
  let c7Checked = 0;

  for (const pageRel of REQUIRED_PAGES) {
    const scanned = pages[pageRel];
    if (scanned === undefined) {
      c7Failures.push(`${pageRel}: missing page for network-load scan`);
      continue;
    }
    c7Checked += 1;
    for (const load of scanned.networkLoads) {
      c7Failures.push(`${pageRel}: external network load forbidden: ${load}`);
    }
  }

  const collected = collectSiteResourceFiles(outReal);
  for (const err of collected.errors) {
    c7Failures.push(`resource scan: ${err}`);
  }
  if (!collected.cssFiles.includes('assets/style.css')) {
    c7Failures.push('assets/style.css: required stylesheet missing');
  }
  for (const cssRel of collected.cssFiles) {
    const read = readRegularFile(path.join(outReal, cssRel));
    c7Checked += 1;
    if (!read.ok) {
      c7Failures.push(`${cssRel}: ${read.error}`);
      continue;
    }
    for (const hit of findCssNetworkLoads(read.text)) {
      c7Failures.push(`${cssRel}: external network load forbidden: ${hit}`);
    }
  }
  for (const svgRel of collected.svgFiles) {
    const read = readRegularFile(path.join(outReal, svgRel));
    c7Checked += 1;
    if (!read.ok) {
      c7Failures.push(`${svgRel}: ${read.error}`);
      continue;
    }
    const scannedSvg = scanHtml(read.text);
    for (const hit of scannedSvg.networkLoads) {
      c7Failures.push(`${svgRel}: external network load forbidden: ${hit}`);
    }
  }

  const check7: ContractCheckItem = {
    id: 7,
    name: 'no-network-loads',
    passed: c7Failures.length === 0 && c7Checked >= 5,
    checked: c7Checked,
    detail: `Scanned ${c7Checked} file(s) (4 HTML pages + ${collected.cssFiles.length} .css + ${collected.svgFiles.length} .svg) for external network resource loads`,
    failures: c7Failures,
  };

  const checks: readonly ContractCheckItem[] = [check1, check2, check3, check4, check5, check6, check7];
  return {
    passed: checks.every((item) => item.passed),
    outDir: outReal,
    checks,
  };
}
