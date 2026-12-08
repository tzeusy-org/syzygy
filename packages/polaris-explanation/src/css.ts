// A conservative reader of authored stylesheets, for publication (PEX-REQ-010). Like the markup reader, it reads a strict subset
// and answers a fault for anything outside it: rules of a selector list and a block of declarations, comments, and values built
// from identifiers, numbers, colours, strings and named functions. It answers the constructs a stylesheet uses, by kind, so that
// publication compares each with the recipe's closed list; it judges nothing itself.

export interface CssUse {
  /** Each declaration: its property, lowercased, the identifiers of its value, lowercased, and whether it is `!important`. */
  readonly declarations: readonly { readonly property: string; readonly identifiers: readonly string[]; readonly important: boolean }[];
  readonly pseudoClasses: readonly string[];
  readonly pseudoElements: readonly string[];
  readonly functions: readonly string[];
  readonly atRules: readonly string[];
  /** Every address the stylesheet names to load (a `url(` or an `@import`), as written. */
  readonly addresses: readonly string[];
}

export interface CssFault {
  readonly fault: string;
}

const IDENT = /-?[A-Za-z_][A-Za-z0-9_-]*/uy;

/** Reads a stylesheet's text. */
export function readCss(source: string): CssUse | CssFault {
  if (source.includes('\\')) return { fault: 'an escape ("\\"), which this reader does not read' };
  if (/[<\u0000]/u.test(source)) return { fault: 'a "<" or a NUL character, which this reader does not read' };
  let text = '';
  let i = 0;
  while (i < source.length) {
    const open = source.indexOf('/*', i);
    if (open < 0) {
      text += source.slice(i);
      break;
    }
    const close = source.indexOf('*/', open + 2);
    if (close < 0) return { fault: 'a comment is not closed' };
    text += `${source.slice(i, open)} `;
    i = close + 2;
  }

  const addresses: string[] = [];
  for (const match of text.matchAll(/url\(\s*(["']?)([^"')]*)\1\s*\)?/giu)) addresses.push(match[2] ?? '');
  const atRules = [...text.matchAll(/@(-?[A-Za-z_][A-Za-z0-9_-]*)/gu)].map((match) => match[1]!.toLowerCase());
  for (const match of text.matchAll(/@import\s+(["'])([^"']*)\1/giu)) addresses.push(match[2] ?? '');
  if (atRules.length > 0 || addresses.length > 0) {
    // Read no further: an at-rule or a load is refused whatever the rest says, and its own grammar is not this reader's.
    return { declarations: [], pseudoClasses: [], pseudoElements: [], functions: [], atRules, addresses };
  }

  const declarations: { property: string; identifiers: string[]; important: boolean }[] = [];
  const pseudoClasses: string[] = [];
  const pseudoElements: string[] = [];
  const functions: string[] = [];
  let at = 0;
  for (;;) {
    while (at < text.length && /\s/u.test(text[at]!)) at += 1;
    if (at >= text.length) break;
    const open = text.indexOf('{', at);
    if (open < 0) return { fault: 'text after the last rule that is not a rule' };
    const selectors = text.slice(at, open);
    if (/[};]/u.test(selectors)) return { fault: `a selector list that holds "}" or ";": ${selectors.trim()}` };
    const close = text.indexOf('}', open + 1);
    if (close < 0) return { fault: 'a rule whose block is not closed' };
    const block = text.slice(open + 1, close);
    if (block.includes('{')) return { fault: 'a nested block' };
    const selectorFault = readSelectors(selectors, pseudoClasses, pseudoElements);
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
      const identifiers: string[] = [];
      const valueFault = readValue(value, identifiers, functions);
      if (valueFault !== undefined) return { fault: `the value of ${property}: ${valueFault}` };
      declarations.push({ property, identifiers, important });
    }
    at = close + 1;
  }
  return { declarations, pseudoClasses, pseudoElements, functions, atRules: [], addresses: [] };
}

function readSelectors(text: string, pseudoClasses: string[], pseudoElements: string[]): string | undefined {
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
    const c = selector[i]!;
    if (/[\s>+~,*]/u.test(c)) {
      i += 1;
    } else if (c === '.' || c === '#') {
      i += 1;
      if (ident() === undefined) return `a selector this reader does not read: ${selector}`;
    } else if (c === '[') {
      const close = selector.indexOf(']', i);
      if (close < 0 || !/^\[[A-Za-z_][A-Za-z0-9_-]*(?:="[^"\]]*"|='[^'\]]*')?\]$/u.test(selector.slice(i, close + 1))) {
        return `an attribute selector this reader does not read: ${selector}`;
      }
      i = close + 1;
    } else if (c === ':') {
      if (selector[i + 1] === ':') {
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
      if (selector[i] === '(') {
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

function readValue(value: string, identifiers: string[], functions: string[]): string | undefined {
  if (value === '') return 'it is empty';
  let i = 0;
  let depth = 0;
  while (i < value.length) {
    const rest = value.slice(i);
    let match: RegExpExecArray | null;
    if ((match = /^\s+/u.exec(rest)) !== null || (match = /^[,/]/u.exec(rest)) !== null) {
      i += match[0].length;
    } else if ((match = /^#[0-9A-Fa-f]{3,8}(?![0-9A-Za-z])/u.exec(rest)) !== null) {
      i += match[0].length;
    } else if ((match = /^[+-]?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)(?:%|[A-Za-z]+)?/u.exec(rest)) !== null) {
      i += match[0].length;
    } else if ((match = /^"[^"]*"|^'[^']*'/u.exec(rest)) !== null) {
      i += match[0].length;
    } else if ((match = /^(-?[A-Za-z_][A-Za-z0-9_-]*)\(/u.exec(rest)) !== null) {
      functions.push(match[1]!.toLowerCase());
      depth += 1;
      i += match[0].length;
    } else if ((match = /^-?[A-Za-z_][A-Za-z0-9_-]*/u.exec(rest)) !== null) {
      identifiers.push(match[0].toLowerCase());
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
