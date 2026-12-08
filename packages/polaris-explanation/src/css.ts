// A conservative reader of authored stylesheets, for publication (PEX-REQ-010). Like the markup reader, it reads a strict subset
// and answers a fault for anything outside it: rules of a selector list and a block of declarations, comments, and values built
// from identifiers, numbers, colours, strings and named functions. It answers the constructs a stylesheet uses, by kind, so that
// publication compares each with the recipe's closed list; it judges nothing itself.
import { at as charAt } from './keyed.js';

export interface CssUse {
  /** Each declaration: its property, lowercased; the identifiers, numbers, hex colours and function calls of its value; and
   * whether it is `!important`. */
  readonly declarations: readonly Declaration[];
  readonly pseudoClasses: readonly string[];
  readonly pseudoElements: readonly string[];
  readonly functions: readonly string[];
  readonly atRules: readonly string[];
  /** Every address the stylesheet names to load (a `url(` or an `@import`), as written. */
  readonly addresses: readonly string[];
  /** Every attribute a selector names (`[name]` or `[name="value"]`), its name lowercased and its value as written. */
  readonly selectorAttributes: readonly { readonly name: string; readonly value?: string }[];
  /** Every id a selector names (`#id`), as written. */
  readonly selectorIds: readonly string[];
}

export interface Declaration {
  readonly property: string;
  /** Identifiers, lowercased. */
  readonly identifiers: readonly string[];
  /** Numbers as written, sign and unit included (`-2px`, `0`, `1.5`). */
  readonly numbers: readonly string[];
  /** Hex colours as written, `#` included. */
  readonly hexColours: readonly string[];
  /** Each function call: its name, lowercased, and its arguments' text as written. */
  readonly calls: readonly { readonly name: string; readonly arguments: string }[];
  readonly important: boolean;
  /** The value as written, `!important` removed. */
  readonly value: string;
  /** The index of the rule the declaration stands in, counted from 0; -1 for a value read alone. */
  readonly rule: number;
}

export interface CssFault {
  readonly fault: string;
}

const IDENT = /-?[A-Za-z_][A-Za-z0-9_-]*/uy;
const STRING_TEXT = /^[A-Za-z0-9 ,._-]*$/u;
/** `url(` as CSS reads it: the whole identifier `url`, not the tail of a longer one (`xurl(` is a function of its own). */
const URL_OPEN = /(?<![A-Za-z0-9_-])url\(\s*/iuy;

/** Reads a stylesheet's text. */
export function readCss(source: string): CssUse | CssFault {
  if (source.includes('\\')) return { fault: 'an escape ("\\"), which this reader does not read' };
  if (/[<\u0000]/u.test(source)) return { fault: 'a "<" or a NUL character, which this reader does not read' };
  // One pass over comments, strings and addresses together, as CSS Syntax tokenizes them: a "/*" inside a string or an unquoted
  // url( opens no comment, and a quote inside a comment opens no string. A string that is not an address may hold only letters,
  // digits, spaces and ",._-", so it can hide no comment, rule, block, declaration end or function from the passes after this one.
  // Every address (a url( argument, quoted or not, or an @import string) is collected here, and a stylesheet naming one is read
  // no further.
  const addresses: string[] = [];
  let text = '';
  let i = 0;
  while (i < source.length) {
    const c = charAt(source, i)!;
    URL_OPEN.lastIndex = i;
    const url = URL_OPEN.exec(source);
    if (c === '/' && charAt(source, i + 1) === '*') {
      const close = source.indexOf('*/', i + 2);
      if (close < 0) return { fault: 'a comment is not closed' };
      text += ' ';
      i = close + 2;
    } else if (url !== null && charAt(source, i + url[0].length) !== '"' && charAt(source, i + url[0].length) !== "'") {
      const close = source.indexOf(')', i);
      addresses.push(source.slice(i + url[0].length, close < 0 ? source.length : close).trim());
      text += 'url()';
      i = close < 0 ? source.length : close + 1;
    } else if (c === '"' || c === "'") {
      const close = source.indexOf(c, i + 1);
      if (close < 0) return { fault: 'a string is not closed' };
      const inner = source.slice(i + 1, close);
      if (/(?:(?<![A-Za-z0-9_-])url\(\s*|@import\s*)$/iu.test(text)) addresses.push(inner);
      else if (!STRING_TEXT.test(inner)) return { fault: `a string holding a character other than letters, digits, spaces and ",._-": ${JSON.stringify(inner.slice(0, 24))}` };
      text += STRING_TEXT.test(inner) ? source.slice(i, close + 1) : '""';
      i = close + 1;
    } else {
      text += c;
      i += 1;
    }
  }

  const atRules = [...text.matchAll(/@(-?[A-Za-z_][A-Za-z0-9_-]*)/gu)].map((match) => match[1]!.toLowerCase());
  if (atRules.length > 0 || addresses.length > 0) {
    // Read no further: an at-rule or a load is refused whatever the rest says, and its own grammar is not this reader's.
    return { declarations: [], pseudoClasses: [], pseudoElements: [], functions: [], atRules, addresses, selectorAttributes: [], selectorIds: [] };
  }

  const declarations: Declaration[] = [];
  const pseudoClasses: string[] = [];
  const pseudoElements: string[] = [];
  const functions: string[] = [];
  const selectorAttributes: { name: string; value?: string }[] = [];
  const selectorIds: string[] = [];
  let rule = 0;
  let at = 0;
  for (;;) {
    while (at < text.length && /\s/u.test(charAt(text, at)!)) at += 1;
    if (at >= text.length) break;
    const open = text.indexOf('{', at);
    if (open < 0) return { fault: 'text after the last rule that is not a rule' };
    const selectors = text.slice(at, open);
    if (/[};]/u.test(selectors)) return { fault: `a selector list that holds "}" or ";": ${selectors.trim()}` };
    const close = text.indexOf('}', open + 1);
    if (close < 0) return { fault: 'a rule whose block is not closed' };
    const block = text.slice(open + 1, close);
    if (block.includes('{')) return { fault: 'a nested block' };
    const selectorFault = readSelectors(selectors, pseudoClasses, pseudoElements, selectorAttributes, selectorIds);
    if (selectorFault !== undefined) return { fault: selectorFault };
    for (const part of block.split(';')) {
      if (part.trim() === '') continue;
      const colon = part.indexOf(':');
      if (colon < 0) return { fault: `a declaration with no ":": ${part.trim()}` };
      const property = part.slice(0, colon).trim().toLowerCase();
      if (!/^-{0,2}[a-z][a-z0-9-]*$/u.test(property)) return { fault: `a property name this reader does not read: ${property}` };
      let value = part.slice(colon + 1).trim();
      let important = false;
      const bang = /!\s*important$/iu.exec(value);
      if (bang !== null) {
        important = true;
        value = value.slice(0, bang.index).trim();
      }
      const parts: ValueParts = { identifiers: [], numbers: [], hexColours: [], calls: [] };
      const valueFault = readValue(value, parts);
      if (valueFault !== undefined) return { fault: `the value of ${property}: ${valueFault}` };
      for (const call of parts.calls) functions.push(call.name);
      declarations.push({ property, ...parts, important, value, rule });
    }
    at = close + 1;
    rule += 1;
  }
  return { declarations, pseudoClasses, pseudoElements, functions, atRules: [], addresses: [], selectorAttributes, selectorIds };
}

/** One declaration's value read as this reader reads a stylesheet's: for an SVG presentation attribute, which a browser reads as
 * CSS, so that the same value rules judge it. */
export function readDeclaration(property: string, value: string): Declaration | CssFault {
  const parts: ValueParts = { identifiers: [], numbers: [], hexColours: [], calls: [] };
  const fault = readValue(value.trim(), parts);
  return fault === undefined ? { property, ...parts, important: false, value: value.trim(), rule: -1 } : { fault: `the value of ${property}: ${fault}` };
}

function readSelectors(text: string, pseudoClasses: string[], pseudoElements: string[], attributes: { name: string; value?: string }[], ids: string[]): string | undefined {
  const selector = text.trim();
  if (selector === '') return 'an empty selector';
  let i = 0;
  const ident = (): string | undefined => {
    IDENT.lastIndex = i;
    const match = IDENT.exec(selector);
    if (match === null) return undefined;
    i = IDENT.lastIndex;
    return match[0];
  };
  while (i < selector.length) {
    const c = charAt(selector, i)!;
    if (/[\s>+~,*]/u.test(c)) {
      i += 1;
    } else if (c === '.' || c === '#') {
      i += 1;
      const name = ident();
      if (name === undefined) return `a selector this reader does not read: ${selector}`;
      if (c === '#') ids.push(name);
    } else if (c === '[') {
      const close = selector.indexOf(']', i);
      const attribute = close < 0 ? null : /^\[([A-Za-z_][A-Za-z0-9_-]*)(?:="([^"\]]*)"|='([^'\]]*)')?\]$/u.exec(selector.slice(i, close + 1));
      if (attribute === null) return `an attribute selector this reader does not read: ${selector}`;
      const value = attribute[2] ?? attribute[3];
      attributes.push(value === undefined ? { name: attribute[1]!.toLowerCase() } : { name: attribute[1]!.toLowerCase(), value });
      i = close + 1;
    } else if (c === ':') {
      if (charAt(selector, i + 1) === ':') {
        i += 2;
        const name = ident();
        if (name === undefined) return `a selector this reader does not read: ${selector}`;
        pseudoElements.push(name.toLowerCase());
        continue;
      }
      i += 1;
      const name = ident();
      if (name === undefined) return `a selector this reader does not read: ${selector}`;
      pseudoClasses.push(name.toLowerCase());
      if (charAt(selector, i) === '(') {
        const close = selector.indexOf(')', i);
        if (close < 0 || !/^\((?:[0-9n+\s-]+|odd|even)\)$/u.test(selector.slice(i, close + 1))) {
          return `a pseudo-class argument this reader does not read: ${selector}`;
        }
        i = close + 1;
      }
    } else if (ident() === undefined) {
      return `a selector this reader does not read: ${selector}`;
    }
  }
  return undefined;
}

interface ValueParts {
  identifiers: string[];
  numbers: string[];
  hexColours: string[];
  calls: { name: string; arguments: string }[];
}

function readValue(value: string, parts: ValueParts): string | undefined {
  if (value === '') return 'it is empty';
  let i = 0;
  let depth = 0;
  while (i < value.length) {
    const rest = value.slice(i);
    let match: RegExpExecArray | null;
    if ((match = /^\s+/u.exec(rest)) !== null || (match = /^[,/]/u.exec(rest)) !== null) {
      i += match[0].length;
    } else if ((match = /^#[0-9A-Fa-f]{3,8}(?![0-9A-Za-z])/u.exec(rest)) !== null) {
      parts.hexColours.push(match[0]);
      i += match[0].length;
    } else if ((match = /^[+-]?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?(?:%|[A-Za-z]+)?/u.exec(rest)) !== null) {
      parts.numbers.push(match[0]);
      i += match[0].length;
    } else if ((match = /^"[^"]*"|^'[^']*'/u.exec(rest)) !== null) {
      i += match[0].length;
    } else if ((match = /^(-?[A-Za-z_][A-Za-z0-9_-]*)\(/u.exec(rest)) !== null) {
      const start = i + match[0].length;
      let end = start;
      for (let open = 1; end < value.length; end += 1) {
        if (charAt(value, end) === '(') open += 1;
        else if (charAt(value, end) === ')' && --open === 0) break;
      }
      parts.calls.push({ name: match[1]!.toLowerCase(), arguments: value.slice(start, end) });
      depth += 1;
      i += match[0].length;
    } else if ((match = /^-?[A-Za-z_][A-Za-z0-9_-]*/u.exec(rest)) !== null) {
      parts.identifiers.push(match[0].toLowerCase());
      i += match[0].length;
    } else if (rest.startsWith(')') && depth > 0) {
      depth -= 1;
      i += 1;
    } else if (depth > 0 && /^[*+-]/u.test(rest)) {
      i += 1;
    } else {
      return `"${rest.slice(0, 16)}" is not read`;
    }
  }
  return depth === 0 ? undefined : 'a function is not closed';
}
