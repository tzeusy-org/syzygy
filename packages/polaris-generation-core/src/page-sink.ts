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
}

const LINK_URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'poster', 'xlink:href', 'data']);

function extractCssLinkReferences(cssText: string, attr: string, out: HtmlLinkReference[]): void {
  // Match every url(...) case-insensitively, handling quoted URLs (even containing ')') and empty/unquoted url().
  const urlRe = /url\s*\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/giu;
  let match: RegExpExecArray | null;
  while ((match = urlRe.exec(cssText)) !== null) {
    const inner = match[1] ?? match[2] ?? (match[3] ?? '').trim();
    out.push({ attr, raw: inner });
  }
  // Match string-form CSS @import "..." or @import '...' (including intervening CSS comments; url(...) form is caught above).
  const importRe = /@import(?:\s|\/\*[\s\S]*?\*\/)+(?:"([^"]*)"|'([^']*)')/giu;
  while ((match = importRe.exec(cssText)) !== null) {
    out.push({ attr: `${attr}:@import`, raw: match[1] ?? match[2] ?? '' });
  }
}

function scanHtmlMode(html: string, scriptingEnabled: boolean): HtmlLinkScan {
  const document = parse(html, { scriptingEnabled });
  const ids = new Set<string>();
  const links: HtmlLinkReference[] = [];
  const forbiddenElements: string[] = [];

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
    for (const attr of element.attrs) {
      const fullName = (attr.prefix ? `${attr.prefix}:${attr.name}` : attr.name).toLowerCase();
      const val = attr.value;
      if (fullName === 'id' && val !== '') {
        if (!inTemplate) ids.add(val);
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
      if (fullName === 'srcset') {
        const candidates = val.split(',');
        if (candidates.length === 0 || val.trim() === '') {
          links.push({ attr: 'srcset', raw: '' });
        } else {
          for (const candidate of candidates) {
            const token = candidate.trim().split(/[\t\n\f\r ]+/u)[0] ?? '';
            links.push({ attr: 'srcset', raw: token });
          }
        }
        continue;
      }
      if (fullName === 'ping') {
        const tokens = val.trim() === '' ? [''] : val.trim().split(/[\t\n\f\r ]+/u);
        for (const token of tokens) links.push({ attr: 'ping', raw: token });
        continue;
      }
      if (/url\s*\(/iu.test(val)) {
        extractCssLinkReferences(val, fullName, links);
      }
    }
    if (tag === 'style') {
      let cssText = '';
      for (const child of element.childNodes) {
        if (child.nodeName === '#text') cssText += (child as Tree.TextNode).value;
      }
      if (cssText !== '') extractCssLinkReferences(cssText, 'style', links);
    }
  }

  return { ids, links, forbiddenElements };
}

/** Parse an HTML document with WHATWG HTML5 parsing (`parse5`) under BOTH `scriptingEnabled: false` and `scriptingEnabled: true`,
 * returning `ids` present in both modes, the union of all URL/resource references (including `<template>` contents, `<style>` `url(...)`
 * and `@import`, `srcset`, `ping`, `<object data>`, and case-insensitive `url(...)` attributes), and any forbidden elements (`<base>`, `<iframe srcdoc>`). */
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
  return { ids, links, forbiddenElements };
}
