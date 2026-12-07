import { Buffer } from 'node:buffer';

import { sha256 } from '@syzygy/support';
import { parse, type DefaultTreeAdapterTypes as Tree } from 'parse5';

/** The page half of the screening scope's `codeContentExemption.renderCondition` (version 7, owner act of 2026-11-06). Every page is read
 * by a real HTML parser (`parse5`, the WHATWG algorithm), because the regex this replaced accepted pages a browser reads differently: a
 * duplicate `content` attribute, and a CSP meta smuggled inside another attribute's value. On such a page a pinned script would run with
 * no policy while the page still confirmed.
 *
 * The parser reads text, and a browser first decodes bytes and picks a parser. So a page must fix what it can: its raw text opens with the
 * fixed head `FIXED_OPENING` describes, up to `utf-8` in the first head element, with no other encoding statement; `render.ts` refuses a page
 * not named `.html`. The raw text is what counts: parse5 keeps a duplicate attribute's first value and a browser's prescan its last, and an
 * ignored end tag before a padded `<meta` makes the browser stop its prescan early, and either way it decodes another encoding while the
 * parsed tree looks lawful (R-SCREENING-SCOPE-V7-INSTALL-2-RAW.md, finding 1).
 *
 * `<noscript>` reads differently with scripting on and off, and a script can hide in either reading, so a page is read both ways and
 * must pass both. Any `http-equiv` meta other than the one policy is refused: it could name an encoding or navigate. */

/** What a page renderer declares (as its `pageSinkContract` property) when it writes every byte of a source body or span it puts on a
 * page as text, each of `& < > " '` as a character reference, never parsed as Markdown or HTML and never minting a link, element,
 * attribute, script or handler: the encoding half of `renderCondition`. The declaration is the renderer's; its own tests must fail if a
 * page path stops encoding. A consumer reads it together with `pageSinkCspFinding` on every page drawn. A page under this contract
 * carries no script and no `script-src`. */
export const PAGE_SINK_CONTRACT = 'polaris/page-sink/escaped-text-under-csp/1';

/** `PAGE_SINK_CONTRACT`, plus the script half: the renderer writes only inline scripts whose bytes it fixes, derived from no body, under
 * the conduct the clause states. Bytes are checked (`pageSinkScriptFinding`); what those bytes do rests on their tests and on review. */
export const PAGE_SINK_SCRIPT_CONTRACT = 'polaris/page-sink/escaped-text-under-csp-with-pinned-scripts/1';

/** Every script hash a page may carry, as its CSP source (`'sha256-<base64>'`), mapped to the retained raw review that quotes it. It sits
 * here and not in the injected renderer, so a script and its pin do not change together unseen: `page-sink.test.ts` requires each entry's
 * raw to carry a confirming verdict and the hash in its head. That is a tripwire over a retained file, not a review gate. Empty: no signed specification version has added a script yet. */
export const PINNED_PAGE_SCRIPT_REVIEWS: Readonly<Record<string, string>> = Object.freeze({});

const CSP_NAME = 'content-security-policy';
const FIXED: readonly (readonly [string, string])[] = [['default-src', '\'none\''], ['style-src', '\'unsafe-inline\''], ['base-uri', '\'none\''], ['form-action', '\'none\'']];
const SCRIPT_FIXED: readonly (readonly [string, string])[] = [['require-trusted-types-for', '\'script\''], ['trusted-types', '\'none\'']];
const LAWFUL = new Set([...FIXED, ...SCRIPT_FIXED].map(([name]) => name).concat('script-src'));
const HASH_SOURCE = /^'sha256-[A-Za-z0-9+/]{43}='$/;
const ASCII_WHITESPACE = /[\t\n\f\r ]+/;
const NON_ASCII = /[^\0-\x7f]/;

/** Why a policy string is not the closed set the clause states, or null when it is. Every token compares exactly, in lower case; a
 * non-ASCII byte fails first, and only ASCII whitespace separates, because Unicode whitespace is not a separator to the browser. */
export function pageSinkPolicyFinding(content: string): string | null {
  if (NON_ASCII.test(content)) return 'holds a non-ASCII byte';
  const directives = content.split(';').map(part => part.split(ASCII_WHITESPACE).filter(token => token !== '')).filter(tokens => tokens.length > 0);
  const names = directives.map(tokens => tokens[0]!);
  for (const name of names) {
    if (!LAWFUL.has(name)) return `carries ${name}`;
    if (names.indexOf(name) !== names.lastIndexOf(name)) return `repeats ${name}`;
  }
  const sources = new Map(directives.map(tokens => [tokens[0]!, tokens.slice(1)]));
  const exactly = (name: string, source: string): boolean => { const found = sources.get(name); return found !== undefined && found.length === 1 && found[0] === source; };
  for (const [name, source] of FIXED) {
    if (!sources.has(name)) return `${name} is absent`;
    if (!exactly(name, source)) return `${name} is not exactly ${source}`;
  }
  const scriptSources = sources.get('script-src');
  if (scriptSources === undefined) {
    const extra = SCRIPT_FIXED.find(([name]) => sources.has(name));
    return extra === undefined ? null : `${extra[0]} without script-src`;
  }
  for (const [name, source] of SCRIPT_FIXED) if (!exactly(name, source)) return `${name} is not exactly ${source}`;
  if (scriptSources.length === 0) return 'script-src has no source';
  for (const source of scriptSources) if (!HASH_SOURCE.test(source)) return `script-src carries ${source}`;
  return null;
}

const isElement = (node: Tree.ChildNode): node is Tree.Element => 'tagName' in node;
const isBlankText = (node: Tree.ChildNode): boolean => node.nodeName === '#text' && !/[^\t\n\f\r ]/.test((node as Tree.TextNode).value);
const attribute = (element: Tree.Element, name: string): string | undefined => element.attrs.find(attr => attr.name === name && attr.prefix === undefined)?.value;

/** Every element, template contents included, with an explicit stack: a page's depth is the renderer's, and recursion is bounded by it. */
function elementsOf(root: Tree.Document): readonly Tree.Element[] {
  const out: Tree.Element[] = [];
  const stack: Tree.ChildNode[] = [...root.childNodes].reverse();
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (!isElement(node)) continue;
    out.push(node);
    for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i]!);
    if (node.tagName === 'template' && 'content' in node) for (const child of (node as Tree.Template).content.childNodes) stack.push(child);
  }
  return out;
}

/** How far into a page the charset element must end. The HTML prescan is specified over the first 1024 bytes; this leaves room to spare, and the
 * shipped renderers end it at about 60. */
const CHARSET_PRESCAN_BOUND = 512;
/** Nothing a browser's prescan could read differently before the charset: a doctype, `<html>` with at most a `lang` attribute, `<head>`, then
 * exactly the charset meta, in any case, separated only by ASCII whitespace. */
const FIXED_OPENING = /^[\t\n\f\r ]*<!doctype html>[\t\n\f\r ]*<html(?: lang="[a-z-]*")?>[\t\n\f\r ]*<head>[\t\n\f\r ]*<meta charset="utf-8">/i;

interface ReadPage { readonly elements: readonly Tree.Element[]; readonly policy: string }

/** A page's one enforced policy, delivered first in `<head>`, or why there is none. Any `http-equiv` naming the policy counts, so a
 * near-spelling cannot sit beside the real one unread. */
function readPage(html: string, scriptingEnabled: boolean): ReadPage | string {
  const document = parse(html, { scriptingEnabled });
  const elements = elementsOf(document);
  const metas = elements.filter(element => element.tagName === 'meta' && (attribute(element, 'http-equiv') ?? '').toLowerCase().includes(CSP_NAME));
  if (metas.length !== 1) return `the page carries ${metas.length} Content-Security-Policy meta elements, not exactly one`;
  const meta = metas[0]!;
  const equiv = attribute(meta, 'http-equiv')!.toLowerCase();
  if (elements.some(element => element !== meta && element.tagName === 'meta' && attribute(element, 'http-equiv') !== undefined)) return 'the page carries another http-equiv meta, which could name an encoding or navigate';
  if (elements.filter(element => element.tagName === 'meta' && attribute(element, 'charset') !== undefined).length !== 1) return 'the page does not state its encoding exactly once as a charset meta';
  if (equiv.includes('report-only')) return 'the page\'s Content-Security-Policy is Report-Only, which enforces nothing';
  const notFirst = 'the page\'s Content-Security-Policy is not delivered first in <head>, before every other element but the charset and viewport metas';
  if (equiv !== CSP_NAME) return notFirst;
  const top = document.childNodes;
  if (document.mode !== 'no-quirks' || top.length !== 2 || top[0]!.nodeName !== '#documentType' || top[1]!.nodeName !== 'html') return notFirst;
  const head = (top[1] as Tree.Element).childNodes.find(node => node.nodeName === 'head') as Tree.Element | undefined;
  if (head === undefined || meta.parentNode !== head) return notFirst;
  const first = head.childNodes.find(node => !isBlankText(node));
  if (first === undefined || !isElement(first) || first.tagName !== 'meta' || first.attrs.length !== 1 || (attribute(first, 'charset') ?? '').toLowerCase() !== 'utf-8') return 'the page does not state utf-8 as the first element of its <head>';
  const opening = FIXED_OPENING.exec(html);
  if (opening === null || opening[0].length > CHARSET_PRESCAN_BOUND) return 'the page does not open with the fixed head that states its encoding for the browser\'s prescan';
  for (const node of head.childNodes) {
    if (node === meta) break;
    if (isBlankText(node) || node === first) continue;
    const allowed = isElement(node) && node.tagName === 'meta' && node.attrs.length === 2 && attribute(node, 'name') === 'viewport' && attribute(node, 'content') !== undefined;
    if (!allowed) return notFirst;
  }
  const policy = attribute(meta, 'content');
  if (policy === undefined) return 'the page\'s Content-Security-Policy meta carries no content attribute';
  return { elements, policy };
}

/** Why an HTML page does not meet the policy half of `renderCondition`, or null when it does: exactly one enforced policy meta, first in
 * `<head>`, whose text is the closed set. The encoding half is the renderer's, confirmed by its own tests. */
export function pageSinkCspFinding(html: string): string | null {
  for (const scripting of [false, true]) {
    const page = readPage(html, scripting);
    if (typeof page === 'string') return page;
    const finding = pageSinkPolicyFinding(page.policy);
    if (finding !== null) return `the page's Content-Security-Policy ${finding}`;
  }
  return null;
}

/** A script's CSP source: the SHA-256 of its text as the parser delivers it, UTF-8. The parser normalises newlines as the browser does
 * before hashing, so a CRLF script hashes by its LF form. */
function scriptSource(script: Tree.Element): string {
  const text = script.childNodes.map(node => (node.nodeName === '#text' ? (node as Tree.TextNode).value : '')).join('');
  return `'sha256-${Buffer.from(sha256(text), 'hex').toString('base64')}'`;
}

/** Why a page's scripts are not lawful under the renderer's declared contract, or null when they are. A page with no script needs
 * neither. With one, the renderer must declare the script half, every script must carry no external reference and hash into `pinned`,
 * every `script-src` hash must be in `pinned`, and the page's policy must allow every script it carries. */
export function pageSinkScriptFinding(html: string, contract: string | undefined, pinned: readonly string[] = Object.keys(PINNED_PAGE_SCRIPT_REVIEWS)): string | null {
  for (const scripting of [false, true]) {
    const finding = scriptFindingIn(readPage(html, scripting), contract, pinned);
    if (finding !== null) return finding;
  }
  return null;
}

function scriptFindingIn(page: ReadPage | string, contract: string | undefined, pinned: readonly string[]): string | null {
  if (typeof page === 'string') return page;
  const scripts = page.elements.filter(element => element.tagName === 'script');
  const directive = page.policy.split(';').map(part => part.split(ASCII_WHITESPACE).filter(token => token !== '')).find(tokens => tokens[0] === 'script-src');
  const allowed = directive?.slice(1) ?? [];
  if (scripts.length === 0 && directive === undefined) return null;
  if (contract !== PAGE_SINK_SCRIPT_CONTRACT) return 'the page carries a script or a script-src, and the injected renderer does not declare the script half';
  for (const script of scripts) {
    if (script.attrs.some(attr => attr.name === 'src' || attr.name === 'href')) return 'the page carries a script with an external reference';
    const source = scriptSource(script);
    if (!pinned.includes(source)) return `the page carries a script outside the pinned set (${source})`;
    if (!allowed.includes(source)) return `the page's script-src does not allow its script (${source})`;
  }
  for (const source of allowed) if (!pinned.includes(source)) return `the page's script-src carries a hash outside the pinned set (${source})`;
  return null;
}

export interface HtmlLinkReference {
  readonly attr: string;
  readonly raw: string;
}

export interface HtmlLinkScan {
  readonly ids: ReadonlySet<string>;
  readonly links: readonly HtmlLinkReference[];
  readonly forbiddenElements: readonly string[];
  /** Exact text contents of live `div.fast-draft-banner[data-fast-mode="true"]` elements outside comments and `<template>`, present in both scripting modes. */
  readonly fastDraftBannerTexts: readonly string[];
  /** True if any element (in either scripting mode, including `<template>`) carries class `fast-draft-banner` or `data-fast-mode="true"`. */
  readonly hasFastModeElement: boolean;
}

const LINK_URL_ATTRS = new Set([
  'href', 'src', 'action', 'formaction', 'poster', 'xlink:href', 'data',
  'background', 'cite', 'longdesc', 'manifest',
]);

const isCssWhitespace = (code: number): boolean =>
  code === 0x09 || code === 0x0a || code === 0x0c || code === 0x0d || code === 0x20;

const isHexDigit = (code: number): boolean =>
  (code >= 0x30 && code <= 0x39) || (code >= 0x41 && code <= 0x46) || (code >= 0x61 && code <= 0x66);

const isCssIdentChar = (code: number): boolean =>
  (code >= 0x61 && code <= 0x7a) || (code >= 0x41 && code <= 0x5a)
  || (code >= 0x30 && code <= 0x39) || code === 0x5f || code === 0x2d || code >= 0x80;

const isNewlineCode = (code: number): boolean => code === 0x0a || code === 0x0d || code === 0x0c;

/** Skip CSS whitespace and `/* ... *\/` comments in O(N); an unclosed `/*` advances straight to EOF without rescanning. */
function skipCssWhitespaceAndComments(css: string, start: number): number {
  let i = start;
  const n = css.length;
  while (i < n) {
    if (isCssWhitespace(css.charCodeAt(i))) {
      i += 1;
      continue;
    }
    if (css.charCodeAt(i) === 0x2f && i + 1 < n && css.charCodeAt(i + 1) === 0x2a) {
      const end = css.indexOf('*/', i + 2);
      if (end === -1) return n;
      i = end + 2;
      continue;
    }
    break;
  }
  return i;
}

/** Decode a CSS escape sequence starting at `\` per CSS Syntax Level 3 §4.3.7. */
function consumeCssEscape(css: string, slashIndex: number): { readonly char: string; readonly next: number } {
  const n = css.length;
  let i = slashIndex + 1;
  if (i >= n) return { char: '\uFFFD', next: i };
  const first = css.charCodeAt(i);
  if (isHexDigit(first)) {
    let hex = '';
    const limit = Math.min(n, i + 6);
    while (i < limit && isHexDigit(css.charCodeAt(i))) {
      hex += css[i]!;
      i += 1;
    }
    if (i < n) {
      const ws = css.charCodeAt(i);
      if (ws === 0x0d && i + 1 < n && css.charCodeAt(i + 1) === 0x0a) i += 2;
      else if (isCssWhitespace(ws)) i += 1;
    }
    const cp = Number.parseInt(hex, 16);
    if (cp === 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) {
      return { char: '\uFFFD', next: i };
    }
    return { char: String.fromCodePoint(cp), next: i };
  }
  const cp = css.codePointAt(i)!;
  return { char: String.fromCodePoint(cp), next: i + (cp > 0xffff ? 2 : 1) };
}

/** Consume a CSS string literal starting at `"` or `'` in O(N), decoding CSS escapes and escaped newlines. */
function consumeCssString(css: string, quoteIndex: number): { readonly value: string; readonly next: number } {
  const quote = css.charCodeAt(quoteIndex);
  const n = css.length;
  let i = quoteIndex + 1;
  let out = '';
  while (i < n) {
    const ch = css.charCodeAt(i);
    if (ch === quote) return { value: out, next: i + 1 };
    if (isNewlineCode(ch)) return { value: out, next: i };
    if (ch === 0x5c) {
      if (i + 1 >= n) return { value: out, next: n };
      const nextCh = css.charCodeAt(i + 1);
      if (nextCh === 0x0d && i + 2 < n && css.charCodeAt(i + 2) === 0x0a) {
        i += 3;
        continue;
      }
      if (isNewlineCode(nextCh)) {
        i += 2;
        continue;
      }
      const esc = consumeCssEscape(css, i);
      out += esc.char;
      i = esc.next;
      continue;
    }
    out += css[i]!;
    i += 1;
  }
  return { value: out, next: i };
}

/** Consume a CSS identifier starting at `start`, decoding CSS backslash escapes per §4.3.7. */
function consumeCssIdent(css: string, start: number): { readonly value: string; readonly next: number } {
  const n = css.length;
  let i = start;
  let out = '';
  while (i < n) {
    const ch = css.charCodeAt(i);
    if (isCssIdentChar(ch)) {
      out += css[i]!;
      i += 1;
      continue;
    }
    if (ch === 0x5c && i + 1 < n && !isNewlineCode(css.charCodeAt(i + 1))) {
      const esc = consumeCssEscape(css, i);
      out += esc.char;
      i = esc.next;
      continue;
    }
    break;
  }
  return { value: out, next: i };
}

/** Consume arguments of `url(...)` or `src(...)` starting at `(` in strictly O(N) time. */
function consumeCssUrlArgs(css: string, openParenIndex: number): { readonly raw: string; readonly next: number } {
  const n = css.length;
  let i = skipCssWhitespaceAndComments(css, openParenIndex + 1);
  if (i >= n) return { raw: '', next: n };
  const ch = css.charCodeAt(i);
  if (ch === 0x22 || ch === 0x27) {
    const str = consumeCssString(css, i);
    let j = skipCssWhitespaceAndComments(css, str.next);
    if (j < n && css.charCodeAt(j) === 0x29) j += 1;
    return { raw: str.value, next: j };
  }
  let raw = '';
  while (i < n) {
    const c = css.charCodeAt(i);
    if (c === 0x29) return { raw: raw.trim(), next: i + 1 };
    if (isCssWhitespace(c)) {
      let j = skipCssWhitespaceAndComments(css, i);
      if (j < n && css.charCodeAt(j) === 0x29) j += 1;
      return { raw: raw.trim(), next: j };
    }
    if (c === 0x5c && i + 1 < n && !isNewlineCode(css.charCodeAt(i + 1))) {
      const esc = consumeCssEscape(css, i);
      raw += esc.char;
      i = esc.next;
      continue;
    }
    raw += css[i]!;
    i += 1;
  }
  return { raw: raw.trim(), next: n };
}

/** Consume arguments of `image-set(...)` or `-webkit-image-set(...)` starting at `(` in strictly O(N) time,
 * extracting top-level `<string>` candidates as well as nested `url(...)` / `src(...)` calls. */
function consumeImageSetArgs(css: string, openParenIndex: number, attr: string, out: HtmlLinkReference[]): number {
  const n = css.length;
  let i = openParenIndex + 1;
  let depth = 1;
  while (i < n && depth > 0) {
    i = skipCssWhitespaceAndComments(css, i);
    if (i >= n) break;
    const ch = css.charCodeAt(i);
    if (ch === 0x29) {
      depth -= 1;
      i += 1;
      continue;
    }
    if (ch === 0x28) {
      depth += 1;
      i += 1;
      continue;
    }
    if (ch === 0x22 || ch === 0x27) {
      const str = consumeCssString(css, i);
      if (depth === 1) out.push({ attr: `${attr}:image-set`, raw: str.value });
      i = str.next;
      continue;
    }
    if (isCssIdentChar(ch) || (ch === 0x5c && i + 1 < n && !isNewlineCode(css.charCodeAt(i + 1)))) {
      const ident = consumeCssIdent(css, i);
      const lower = ident.value.toLowerCase();
      if (ident.next < n && css.charCodeAt(ident.next) === 0x28) {
        if (lower === 'url' || lower === 'src') {
          const res = consumeCssUrlArgs(css, ident.next);
          out.push({ attr: `${attr}:image-set`, raw: res.raw });
          i = res.next;
          continue;
        }
        depth += 1;
        i = ident.next + 1;
        continue;
      }
      i = ident.next;
      continue;
    }
    i += 1;
  }
  return i;
}

/** Single-pass O(N) CSS link extractor: handles comments, CSS string literals, §4.3.7 backslash escapes,
 * `@import` with zero or more intervening whitespace/comments, `url(...)`, `src(...)`, `image-set(...)`, and `-webkit-image-set(...)`. */
function extractCssLinkReferences(cssText: string, attr: string, out: HtmlLinkReference[]): void {
  const n = cssText.length;
  let i = 0;
  while (i < n) {
    i = skipCssWhitespaceAndComments(cssText, i);
    if (i >= n) break;
    const ch = cssText.charCodeAt(i);
    if (ch === 0x22 || ch === 0x27) {
      i = consumeCssString(cssText, i).next;
      continue;
    }
    if (ch === 0x40) {
      const ident = consumeCssIdent(cssText, i + 1);
      if (ident.value.toLowerCase() === 'import') {
        const after = skipCssWhitespaceAndComments(cssText, ident.next);
        if (after < n && (cssText.charCodeAt(after) === 0x22 || cssText.charCodeAt(after) === 0x27)) {
          const str = consumeCssString(cssText, after);
          out.push({ attr: `${attr}:@import`, raw: str.value });
          i = str.next;
          continue;
        }
        i = after;
        continue;
      }
      i = ident.next;
      continue;
    }
    if (isCssIdentChar(ch) || (ch === 0x5c && i + 1 < n && !isNewlineCode(cssText.charCodeAt(i + 1)))) {
      const ident = consumeCssIdent(cssText, i);
      const lower = ident.value.toLowerCase();
      if (ident.next < n && cssText.charCodeAt(ident.next) === 0x28) {
        if (lower === 'url' || lower === 'src') {
          const res = consumeCssUrlArgs(cssText, ident.next);
          out.push({ attr: lower === 'url' ? attr : `${attr}:${lower}`, raw: res.raw });
          i = res.next;
          continue;
        }
        if (lower === 'image-set' || lower === '-webkit-image-set') {
          i = consumeImageSetArgs(cssText, ident.next, attr, out);
          continue;
        }
      }
      i = ident.next;
      continue;
    }
    i += 1;
  }
}

/** Extract concatenated descendant text content of an element using an explicit stack (no recursion). */
function elementTextContent(root: Tree.Element): string {
  const parts: string[] = [];
  const stack: Tree.ChildNode[] = [];
  for (let i = root.childNodes.length - 1; i >= 0; i--) stack.push(root.childNodes[i]!);
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (node.nodeName === '#text') {
      parts.push((node as Tree.TextNode).value);
    } else if (isElement(node)) {
      for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i]!);
    }
  }
  return parts.join('');
}

function scanHtmlMode(html: string, scriptingEnabled: boolean): HtmlLinkScan {
  const document = parse(html, { scriptingEnabled });
  const ids = new Set<string>();
  const links: HtmlLinkReference[] = [];
  const forbiddenElements: string[] = [];
  const fastDraftBannerTexts: string[] = [];
  let hasFastModeElement = false;

  const stack: Array<{ readonly node: Tree.ChildNode; readonly inTemplate: boolean }> = [];
  for (let i = document.childNodes.length - 1; i >= 0; i--) {
    stack.push({ node: document.childNodes[i]!, inTemplate: false });
  }
  while (stack.length > 0) {
    const { node, inTemplate } = stack.pop()!;
    if (!isElement(node)) continue;
    const element = node;
    for (let i = element.childNodes.length - 1; i >= 0; i--) {
      stack.push({ node: element.childNodes[i]!, inTemplate });
    }
    if (element.tagName === 'template' && 'content' in element) {
      const tplChildren = (element as Tree.Template).content.childNodes;
      for (let i = tplChildren.length - 1; i >= 0; i--) {
        stack.push({ node: tplChildren[i]!, inTemplate: true });
      }
    }
    const tag = element.tagName.toLowerCase();
    if (tag === 'base') {
      forbiddenElements.push('base element (<base>) is forbidden in portable bundle');
    }
    let hasFastBannerClass = false;
    let hasFastModeAttr = false;
    for (const attr of element.attrs) {
      const fullName = (attr.prefix ? `${attr.prefix}:${attr.name}` : attr.name).toLowerCase();
      const val = attr.value;
      if (fullName === 'class' && val.split(ASCII_WHITESPACE).includes('fast-draft-banner')) {
        hasFastBannerClass = true;
        hasFastModeElement = true;
      }
      if (fullName === 'data-fast-mode' && val === 'true') {
        hasFastModeAttr = true;
        hasFastModeElement = true;
      }
      if (fullName === 'id' && val !== '') {
        if (!inTemplate) ids.add(val);
        continue;
      }
      if (tag === 'meta' && fullName === 'http-equiv' && val.trim().toLowerCase() === 'refresh') {
        forbiddenElements.push('meta refresh (<meta http-equiv="refresh">) is forbidden in portable bundle');
        continue;
      }
      if (tag === 'iframe' && fullName === 'srcdoc') {
        forbiddenElements.push('iframe srcdoc attribute is forbidden in portable bundle');
        continue;
      }
      if (LINK_URL_ATTRS.has(fullName)) {
        links.push({ attr: fullName, raw: val });
        continue;
      }
      if (fullName === 'srcset' || fullName === 'imagesrcset') {
        const candidates = val.split(',');
        if (candidates.length === 0 || val.trim() === '') {
          links.push({ attr: fullName, raw: '' });
        } else {
          for (const candidate of candidates) {
            const token = candidate.trim().split(/[\t\n\f\r ]+/u)[0] ?? '';
            links.push({ attr: fullName, raw: token });
          }
        }
        continue;
      }
      if (fullName === 'ping') {
        const tokens = val.trim() === '' ? [''] : val.trim().split(/[\t\n\f\r ]+/u);
        for (const token of tokens) links.push({ attr: 'ping', raw: token });
        continue;
      }
      if (fullName === 'style' || val.includes('(')) {
        extractCssLinkReferences(val, fullName, links);
      }
    }
    if (!inTemplate && tag === 'div' && hasFastBannerClass && hasFastModeAttr) {
      fastDraftBannerTexts.push(elementTextContent(element));
    }
    if (tag === 'style') {
      let cssText = '';
      for (const child of element.childNodes) {
        if (child.nodeName === '#text') cssText += (child as Tree.TextNode).value;
      }
      if (cssText !== '') extractCssLinkReferences(cssText, 'style', links);
    }
  }

  return { ids, links, forbiddenElements, fastDraftBannerTexts, hasFastModeElement };
}

/** Parse an HTML document with WHATWG HTML5 parsing (`parse5`) under BOTH `scriptingEnabled: false` and `scriptingEnabled: true`,
 * returning live `ids` present in both modes, the union of all URL/resource references (including `<template>` contents, O(N) CSS
 * `url(...)`/`src(...)`/`image-set(...)`/`@import`, `srcset`/`imagesrcset`, `ping`, and URL attributes), any forbidden elements
 * (`<base>`, `<iframe srcdoc>`, `<meta http-equiv="refresh">`), and parsed fast-draft banner element metadata. */
export function scanHtmlLinkStructure(html: string): HtmlLinkScan {
  const noScript = scanHtmlMode(html, false);
  const withScript = scanHtmlMode(html, true);

  const ids = new Set<string>();
  for (const id of noScript.ids) {
    if (withScript.ids.has(id)) ids.add(id);
  }

  const links: HtmlLinkReference[] = [...noScript.links];
  const counts = new Map<string, number>();
  for (const link of noScript.links) {
    const key = `${link.attr}\u0000${link.raw}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const seenScript = new Map<string, number>();
  for (const link of withScript.links) {
    const key = `${link.attr}\u0000${link.raw}`;
    const nextCount = (seenScript.get(key) ?? 0) + 1;
    seenScript.set(key, nextCount);
    if (nextCount > (counts.get(key) ?? 0)) {
      links.push(link);
    }
  }

  const forbiddenElements = [...new Set([...noScript.forbiddenElements, ...withScript.forbiddenElements])];
  const scriptBannerSet = new Set(withScript.fastDraftBannerTexts);
  const fastDraftBannerTexts = [...new Set(noScript.fastDraftBannerTexts.filter((t) => scriptBannerSet.has(t)))];
  const hasFastModeElement = noScript.hasFastModeElement || withScript.hasFastModeElement;
  return { ids, links, forbiddenElements, fastDraftBannerTexts, hasFastModeElement };
}
