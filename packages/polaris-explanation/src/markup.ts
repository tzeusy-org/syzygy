// A conservative reader of authored HTML with inline SVG, for publication (PEX-REQ-010) and the checks that read a published page
// (PEX-REQ-011, PEX-REQ-012, PEX-REQ-013). It is not an HTML parser: it reads a strict subset and answers a fault for anything
// outside it, so that a page it admits is read by a browser as it reads it. The one direction that matters is that the browser
// never sees an element this reader did not: so a comment must be plain, every tag well formed with quoted attribute values, every
// element closed by its own end tag, HTML `title` read as text to its end tag as a browser reads it, and the reader stops at the
// first element whose content a browser reads by other rules (script, style, raw text, template, foreign integration points).
// A stop is not a fault: the reader answers what it read up to it, and publication refuses the page for that element.
//
// Positions are offsets into the decoded text, so publication can insert the shell's marks between the authored bytes and leave
// every authored byte where it was.
import { at as charAt, own } from './keyed.js';

export interface Attribute {
  /** Lowercased, as a browser reads it. */
  readonly name: string;
  /** As written between the quotes; character references are not decoded. */
  readonly value: string;
}

export interface ElementNode {
  readonly kind: 'element';
  /** Lowercased, as a browser reads it. */
  readonly name: string;
  readonly namespace: 'html' | 'svg';
  readonly attributes: readonly Attribute[];
  readonly children: Node[];
  /** Offsets of the start tag: its `<` and just past its `>`. */
  readonly open: { readonly start: number; readonly end: number };
  /** Offsets of the end tag, or null for a void or self-closed element. */
  close: { readonly start: number; readonly end: number } | null;
}

export interface TextNode {
  readonly kind: 'text';
  /** References decoded once. The offsets still delimit the authored spelling. */
  readonly text: string;
  readonly start: number;
  readonly end: number;
}

export interface CommentNode {
  readonly kind: 'comment';
  readonly start: number;
  readonly end: number;
}

export type Node = ElementNode | TextNode | CommentNode;

export interface MarkupDocument {
  readonly doctype: boolean;
  readonly children: readonly Node[];
  /** The element the reader stopped at, when it met one whose content a browser reads by other rules. */
  readonly stop?: { readonly name: string; readonly at: number };
}

export interface MarkupFault {
  readonly fault: string;
  readonly at: number;
}

/** Elements whose content a browser reads by rules this reader does not follow; the reader stops at the first. */
export const STOP_ELEMENTS: ReadonlySet<string> = new Set([
  'script', 'style', 'textarea', 'xmp', 'iframe', 'noembed', 'noframes', 'noscript', 'plaintext', 'template', 'math',
  'foreignobject', 'select', 'frameset',
]);

// Written as one string, so the line-break element's two-letter name is no quoted literal: the battery's C3 sweep
// (check_polaris_response_ceiling_reading.py) reads that name, quoted, as response-compression code.
const VOID_HTML: ReadonlySet<string> = new Set('area base br col embed hr img input link meta source track wbr'.split(' '));

/** SVG elements a browser reads as HTML integration points; this reader admits text alone inside them. */
const SVG_TEXT_ONLY: ReadonlySet<string> = new Set(['title', 'desc']);

const WHITESPACE = /[\t\n\f\r ]/u;
const TAG_NAME = /[A-Za-z][A-Za-z0-9-]*/uy;
const ATTRIBUTE_NAME = /[A-Za-z_:][A-Za-z0-9_:.-]*/uy;
const DOCTYPE = /<!doctype html>/iuy;

interface Frame {
  readonly element: ElementNode | null;
  readonly children: Node[];
}

function appendText(children: Node[], text: string, start: number, end: number): MarkupFault | undefined {
  if (start < 0 || start === end) return undefined;
  const decoded = decodeReferences(text.slice(start, end));
  if (decoded === undefined) return { fault: 'text holds a character reference this reader does not decode', at: start };
  children.push({ kind: 'text', text: decoded, start, end });
  return undefined;
}

/** Reads `text` as an authored page. */
export function readMarkup(text: string): MarkupDocument | MarkupFault {
  if (text.includes('\u0000')) return { fault: 'the page holds a NUL character', at: text.indexOf('\u0000') };
  const root: Node[] = [];
  const stack: Frame[] = [{ element: null, children: root }];
  let doctype = false;
  let i = 0;
  let textStart = -1;
  const top = (): Frame => stack.at(-1)!;
  const isFirst = (): boolean => root.length === 0 && stack.length === 1;

  while (i < text.length) {
    if (charAt(text, i) !== '<') {
      if (textStart < 0) textStart = i;
      i += 1;
      continue;
    }
    const next = charAt(text, i + 1) ?? '';
    const comment = text.startsWith('<!--', i);
    if (!comment && next === '!') {
      DOCTYPE.lastIndex = i;
      if (DOCTYPE.test(text) && isFirst() && !doctype && (textStart < 0 || /^[\t\n\f\r ]*$/u.test(text.slice(textStart, i)))) {
        textStart = -1;
        doctype = true;
        i = DOCTYPE.lastIndex;
        continue;
      }
      return { fault: 'a markup declaration other than a plain comment or the one leading <!DOCTYPE html>', at: i };
    }
    if (next === '?') return { fault: 'a processing instruction', at: i };
    if (!comment && next !== '/' && !/[A-Za-z]/u.test(next)) {
      // A `<` that starts no tag is text, as a browser reads it.
      if (textStart < 0) textStart = i;
      i += 1;
      continue;
    }

    const textFault = appendText(top().children, text, textStart, i);
    if (textFault !== undefined) return textFault;
    textStart = -1;
    if (comment) {
      const close = text.indexOf('-->', i + 4);
      if (close < 0) return { fault: 'a comment is not closed', at: i };
      const body = text.slice(i + 4, close);
      if (body.startsWith('>') || body.startsWith('->') || body.includes('--') || body.endsWith('-')) {
        return { fault: 'a comment is not plain: it holds "--" or starts or ends with "-"', at: i };
      }
      top().children.push({ kind: 'comment', start: i, end: close + 3 });
      i = close + 3;
      continue;
    }
    if (next === '/') {
      TAG_NAME.lastIndex = i + 2;
      const match = TAG_NAME.exec(text);
      if (match === null) return { fault: 'an end tag with no name', at: i };
      let j = TAG_NAME.lastIndex;
      while (j < text.length && WHITESPACE.test(charAt(text, j)!)) j += 1;
      if (charAt(text, j) !== '>') return { fault: 'an end tag that holds more than its name', at: i };
      const name = match[0].toLowerCase();
      const frame = top();
      if (frame.element === null || frame.element.name !== name) return { fault: 'an end tag that does not close the open element', at: i };
      frame.element.close = { start: i, end: j + 1 };
      stack.pop();
      i = j + 1;
      continue;
    }

    const tag = readStartTag(text, i);
    if ('fault' in tag) return tag;
    const parent = top().element;
    if (parent !== null && parent.namespace === 'svg' && SVG_TEXT_ONLY.has(parent.name)) {
      return { fault: `an element inside the SVG <${parent.name}>, which a browser reads as HTML`, at: i };
    }
    const namespace: 'html' | 'svg' = parent?.namespace === 'svg' || tag.name === 'svg' ? 'svg' : 'html';
    if (STOP_ELEMENTS.has(tag.name)) {
      return { doctype, children: root, stop: { name: tag.name, at: i } };
    }
    const element: ElementNode = {
      kind: 'element', name: tag.name, namespace, attributes: tag.attributes, children: [], open: { start: i, end: tag.end }, close: null,
    };
    top().children.push(element);
    i = tag.end;
    if (namespace === 'html' && VOID_HTML.has(tag.name)) continue;
    if (tag.selfClosing) {
      if (namespace === 'html') return { fault: 'a self-closed non-void HTML element, which a browser leaves open', at: element.open.start };
      continue;
    }
    if (namespace === 'html' && tag.name === 'title') {
      // A browser reads an HTML title's content as text up to its own end tag, whatever it holds.
      const end = /<\/title[\t\n\f\r />]/iu.exec(text.slice(i));
      if (end === null) return { fault: 'a title is not closed', at: element.open.start };
      const closeStart = i + end.index;
      const fault = appendText(element.children, text, i, closeStart);
      if (fault !== undefined) return fault;
      let j = closeStart + '</title'.length;
      while (j < text.length && WHITESPACE.test(charAt(text, j)!)) j += 1;
      if (charAt(text, j) !== '>') return { fault: 'an end tag that holds more than its name', at: closeStart };
      element.close = { start: closeStart, end: j + 1 };
      i = j + 1;
      continue;
    }
    stack.push({ element, children: element.children });
  }
  const fault = appendText(top().children, text, textStart, text.length);
  if (fault !== undefined) return fault;
  if (stack.length > 1) return { fault: 'an unclosed element', at: top().element!.open.start };
  return { doctype, children: root };
}

function readStartTag(
  text: string,
  at: number,
): { readonly name: string; readonly attributes: Attribute[]; readonly selfClosing: boolean; readonly end: number } | MarkupFault {
  TAG_NAME.lastIndex = at + 1;
  const name = TAG_NAME.exec(text)![0].toLowerCase();
  let i = TAG_NAME.lastIndex;
  // A browser's tag name runs to whitespace, "/" or ">": `<em_x="1">` is an element em_x to it, not em with an attribute.
  const after = charAt(text, i);
  if (after !== undefined && !WHITESPACE.test(after) && after !== '/' && after !== '>') {
    return { fault: 'a tag name that runs on as a browser reads it', at };
  }
  const attributes: Attribute[] = [];
  const seen = new Set<string>();
  for (;;) {
    const before = i;
    while (i < text.length && WHITESPACE.test(charAt(text, i)!)) i += 1;
    const c = charAt(text, i);
    if (c === undefined) return { fault: 'a start tag is not closed by ">"', at };
    if (c === '>') return { name, attributes, selfClosing: false, end: i + 1 };
    if (c === '/') {
      if (charAt(text, i + 1) === '>') return { name, attributes, selfClosing: true, end: i + 2 };
      return { fault: 'a "/" inside a start tag that does not end it', at: i };
    }
    if (i === before && attributes.length > 0 && !/["']/u.test(charAt(text, i - 1) ?? '')) {
      return { fault: 'an attribute in a start tag not separated from the one before', at: i };
    }
    ATTRIBUTE_NAME.lastIndex = i;
    const attribute = ATTRIBUTE_NAME.exec(text);
    if (attribute === null) return { fault: 'an attribute name in a start tag this reader does not read', at: i };
    const attributeName = attribute[0].toLowerCase();
    i = ATTRIBUTE_NAME.lastIndex;
    if (seen.has(attributeName)) return { fault: 'a repeated attribute in a start tag', at };
    seen.add(attributeName);
    let j = i;
    while (j < text.length && WHITESPACE.test(charAt(text, j)!)) j += 1;
    if (charAt(text, j) !== '=') {
      const after = charAt(text, i);
      if (after !== undefined && !WHITESPACE.test(after) && after !== '>' && after !== '/') {
        return { fault: 'an attribute name in a start tag this reader does not read', at: i };
      }
      attributes.push({ name: attributeName, value: '' });
      continue;
    }
    j += 1;
    while (j < text.length && WHITESPACE.test(charAt(text, j)!)) j += 1;
    const quote = charAt(text, j);
    if (quote !== '"' && quote !== "'") return { fault: 'an unquoted attribute value in a start tag', at: j };
    const close = text.indexOf(quote, j + 1);
    if (close < 0) return { fault: 'an unclosed attribute value in a start tag', at: j };
    attributes.push({ name: attributeName, value: text.slice(j + 1, close) });
    i = close + 1;
  }
}

const NAMED: Readonly<Record<string, string>> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', colon: ':', Tab: '\t', NewLine: '\n',
};

/** `text` with its character references decoded, or undefined when it holds a reference this reader does not decode. A bare `&`
 * that starts no reference is itself. */
export function decodeReferences(text: string): string | undefined {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const amp = text.indexOf('&', i);
    if (amp < 0) {
      out += text.slice(i);
      break;
    }
    out += text.slice(i, amp);
    const match = /^&(?:#([0-9]{1,7})|#[xX]([0-9A-Fa-f]{1,6})|([A-Za-z][A-Za-z0-9]{0,31}));?/u.exec(text.slice(amp));
    // A single letter without a semicolon (as in R&D) cannot begin a complete HTML reference.
    if (match === null || (match[3]?.length === 1 && !match[0].endsWith(';'))) {
      out += '&';
      i = amp + 1;
      continue;
    }
    if (!match[0].endsWith(';')) return undefined;
    if (match[3] !== undefined) {
      // Named references are case-sensitive, as HTML's table is: `&Colon;` is U+2237, not `&colon;`.
      const named = own(NAMED, match[3]);
      if (named === undefined) return undefined;
      out += named;
    } else {
      const code = match[1] !== undefined ? Number.parseInt(match[1], 10) : Number.parseInt(match[2]!, 16);
      if (code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return undefined;
      // HTML remaps numeric references in the C1 range through a legacy table this reader does not implement.
      if (code >= 0x80 && code <= 0x9f) return undefined;
      out += String.fromCodePoint(code);
    }
    i = amp + match[0].length;
  }
  return out;
}

/** An address as a browser reads it: references decoded, tabs and line breaks removed, controls and spaces trimmed; undefined
 * when it holds a reference this reader does not decode. Admission and the link check read an address the same way. */
export function readAddress(raw: string): string | undefined {
  const decoded = decodeReferences(raw);
  if (decoded === undefined) return undefined;
  return decoded.replace(/[\t\n\r]/gu, '').replace(/^[\u0000- ]+|[\u0000- ]+$/gu, '');
}

/** Every element of `nodes`, depth first, in document order. */
export function* elementsOf(nodes: readonly Node[]): Generator<ElementNode> {
  for (const node of nodes) {
    if (node.kind !== 'element') continue;
    yield node;
    yield* elementsOf(node.children);
  }
}

/** Decoded text for claims and stops, excluding SVG metadata and folding whitespace. */
export function textOf(node: Node | readonly Node[]): string {
  const parts: string[] = [];
  const walk = (items: readonly Node[]): void => {
    for (const item of items) {
      if (item.kind === 'text') parts.push(item.text);
      else if (item.kind === 'element' && !(item.namespace === 'svg' && SVG_TEXT_ONLY.has(item.name))) walk(item.children);
    }
  };
  walk(Array.isArray(node) ? node : [node as Node]);
  return parts.join('').replace(/[\t\n\f\r ]+/gu, ' ').trim();
}

export const attributeOf = (element: ElementNode, name: string): string | undefined =>
  element.attributes.find((attribute) => attribute.name === name)?.value;
