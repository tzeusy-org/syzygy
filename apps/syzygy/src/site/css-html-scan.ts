// Shared linear-time CSS and HTML scanning primitives for Syzygy site verifiers
// (`check.ts`, `contract.ts`, `polaris-page.ts`).

export const HTML_VOID_TAGS: ReadonlySet<string> = new Set(
  'area base br col embed hr img input link meta param source track wbr'.split(' '),
);

export interface HtmlElementSnapshot {
  readonly tag: string;
  readonly id: string | undefined;
  readonly classes: readonly string[];
  readonly attrs: ReadonlyMap<string, string>;
}

export interface VisibleTextSegment {
  readonly text: string;
  readonly directlyHidden: boolean;
  readonly ancestors: readonly HtmlElementSnapshot[];
}

interface AttrMatcher {
  readonly name: string;
  readonly op: '=' | '~=' | '^=' | '$=' | '*=' | null;
  readonly value: string | undefined;
  readonly caseInsensitive: boolean;
}

interface ParsedSimpleSelector {
  readonly tag: string | null;
  readonly ids: readonly string[];
  readonly classes: readonly string[];
  readonly attrs: readonly AttrMatcher[];
  readonly negations: readonly (readonly ParsedSimpleSelector[])[];
}

interface SelectorPart {
  readonly combinator: ' ' | '>' | null;
  readonly simple: ParsedSimpleSelector;
}

export interface CompiledHidingRule {
  readonly sourceLabel: string;
  readonly rawSelector: string;
  readonly parts: readonly SelectorPart[];
}

const MAX_SELECTOR_NEGATION_DEPTH = 4;
const UNCONDITIONAL_FALSE_AT_LOAD_PSEUDOS: ReadonlySet<string> = new Set([
  'hover',
  'focus',
  'focus-visible',
  'focus-within',
  'active',
  'target',
  'checked',
]);

/** Decode standard named and numeric HTML entities safely (ignoring out-of-range code points). */
export function decodeHtmlEntities(input: string): string {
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

/** Strictly linear O(N) CSS comment stripper respecting single/double quoted strings and backslash escapes. */
export function stripCssCommentsLinear(css: string): string {
  if (!css.includes('/*')) return css;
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

/**
 * Test seam: Detect CSS declarations that hide content visually or collapse it out of sight:
 * `display: none`, `visibility: hidden|collapse`, `opacity: 0`, `clip-path: inset(100%...)`,
 * `font-size: 0`, `transform: scale(0...)`, transparent `color`, zero-box collapse with
 * `overflow: hidden|clip` or `clip: rect(0...)`, and off-screen negative shifts (`left`/`top`/`text-indent`).
 */
export function hasCssHideDeclaration(body: string): boolean {
  const clean = stripCssCommentsLinear(body);
  if (/(?:^|;)\s*display\s*:\s*none(?:\s*!important)?\s*(?:;|$)/iu.test(clean)) return true;
  if (/(?:^|;)\s*visibility\s*:\s*(?:hidden|collapse)(?:\s*!important)?\s*(?:;|$)/iu.test(clean)) return true;
  if (/(?:^|;)\s*opacity\s*:\s*(?:0+(?:\.0+)?%?|\.0+%?)(?:\s*!important)?\s*(?:;|$)/iu.test(clean)) return true;
  if (/(?:^|;)\s*clip-path\s*:\s*inset\(\s*100%[^)]*\)(?:\s*!important)?\s*(?:;|$)/iu.test(clean)) return true;
  if (/(?:^|;)\s*font-size\s*:\s*(?:0+(?:\.0+)?|\.0+)(?:px|em|rem|%|pt|ch|ex|vw|vh)?(?:\s*!important)?\s*(?:;|$)/iu.test(clean)) return true;
  if (
    /(?:^|;)\s*transform\s*:[^;]*\bscale(?:3d|x|y)?\s*\(\s*(?:(?:0+(?:\.0+)?|\.0+)(?:\s*[,)])|[^,)]+,\s*(?:0+(?:\.0+)?|\.0+)(?:\s*[,)]))/iu.test(
      clean,
    )
  ) {
    return true;
  }
  if (
    /(?:^|;)\s*color\s*:\s*(?:transparent|(?:rgba|hsla)\(\s*[^,)]+,\s*[^,)]+,\s*[^,)]+,\s*(?:0+(?:\.0+)?%?|\.0+%?)\s*\)|(?:rgb|hsl)\(\s*[^/)]+\/\s*(?:0+(?:\.0+)?%?|\.0+%?)\s*\)|#[0-9a-f]{3}0\b|#[0-9a-f]{6}00\b)(?:\s*!important)?\s*(?:;|$)/iu.test(
      clean,
    )
  ) {
    return true;
  }
  if (/(?:^|;)\s*clip\s*:\s*rect\(\s*0/iu.test(clean)) return true;
  const hasZeroBox =
    /(?:^|;)\s*(?:height|max-height|width|max-width)\s*:\s*(?:0+(?:\.0+)?|\.0+)(?:px|em|rem|%|pt|ch|ex|vw|vh)?(?:\s*!important)?\s*(?:;|$)/iu.test(
      clean,
    );
  const hasOverflowClip = /(?:^|;)\s*overflow(?:-[xy])?\s*:\s*(?:hidden|clip)(?:\s*!important)?\s*(?:;|$)/iu.test(clean);
  if (hasZeroBox && hasOverflowClip) return true;
  if (/(?:^|;)\s*(?:left|top|text-indent)\s*:\s*-\d{3,}(?:\.\d+)?(?:px|em|rem|vw|vh|%)(?:\s*!important)?\s*(?:;|$)/iu.test(clean)) {
    return true;
  }
  return false;
}

/** Test seam: Whether an inline `style="..."` attribute hides an element. */
export function isInlineHiddenStyle(style: string): boolean {
  return hasCssHideDeclaration(style);
}

/**
 * Inspect direct HTML/SVG hiding attributes on an element (`hidden`, `aria-hidden="true"`,
 * SVG `display="none"` / `visibility="hidden"|"collapse"` / `opacity="0"`, or inline hiding `style`).
 * Returns a human-readable reason string if hidden, else `null`.
 */
export function hasElementDirectHiding(
  _tagName: string,
  attrs: ReadonlyMap<string, string>,
): string | null {
  if (attrs.has('hidden')) return 'hidden attribute';
  if (attrs.get('aria-hidden')?.trim().toLowerCase() === 'true') return 'aria-hidden="true"';
  const display = attrs.get('display')?.trim().toLowerCase();
  if (display === 'none') return 'display="none"';
  const visibility = attrs.get('visibility')?.trim().toLowerCase();
  if (visibility === 'hidden' || visibility === 'collapse') return `visibility="${visibility}"`;
  const opacity = attrs.get('opacity')?.trim();
  if (opacity !== undefined && /^(?:0+(?:\.0+)?%?|\.0+%?)$/u.test(opacity)) return `opacity="${opacity}"`;
  const style = attrs.get('style');
  if (style !== undefined && isInlineHiddenStyle(style)) return 'inline hiding style';
  return null;
}

/** Parse HTML/SVG tag attributes preserving HTML5 first-wins semantics and detect trailing `/` self-closing syntax. */
export function parseTagAttributes(rawAttrs: string): {
  readonly attrs: Map<string, string>;
  readonly hasTrailingSlash: boolean;
  readonly duplicateAttrNames: ReadonlySet<string>;
} {
  const attrs = new Map<string, string>();
  const duplicateAttrNames = new Set<string>();
  const recordAttr = (name: string, val: string): void => {
    if (attrs.has(name)) {
      duplicateAttrNames.add(name);
    } else {
      attrs.set(name, val);
    }
  };
  let hasTrailingSlash = false;
  let i = 0;
  const len = rawAttrs.length;
  while (i < len) {
    while (i < len && /\s/u.test(rawAttrs[i]!)) i += 1;
    if (i >= len) break;
    if (rawAttrs[i] === '/') {
      const rest = rawAttrs.slice(i + 1).trim();
      if (rest === '') {
        hasTrailingSlash = true;
        break;
      }
      i += 1;
      continue;
    }
    const nameStart = i;
    while (i < len && !/[\s=/>]/u.test(rawAttrs[i]!)) i += 1;
    const name = rawAttrs.slice(nameStart, i).toLowerCase();
    if (name === '') {
      i += 1;
      continue;
    }
    while (i < len && /\s/u.test(rawAttrs[i]!)) i += 1;
    if (rawAttrs[i] !== '=') {
      recordAttr(name, '');
      continue;
    }
    i += 1;
    while (i < len && /\s/u.test(rawAttrs[i]!)) i += 1;
    if (i >= len) {
      recordAttr(name, '');
      break;
    }
    let value = '';
    const quote = rawAttrs[i];
    if (quote === '"' || quote === "'") {
      i += 1;
      const valStart = i;
      while (i < len && rawAttrs[i] !== quote) i += 1;
      value = rawAttrs.slice(valStart, i);
      if (i < len) i += 1;
    } else {
      const valStart = i;
      while (i < len && !/[\s>]/u.test(rawAttrs[i]!)) {
        if (rawAttrs[i] === '/' && rawAttrs.slice(i + 1).trim() === '') {
          hasTrailingSlash = true;
          break;
        }
        i += 1;
      }
      value = rawAttrs.slice(valStart, i);
      if (hasTrailingSlash) {
        recordAttr(name, decodeHtmlEntities(value));
        break;
      }
    }
    recordAttr(name, decodeHtmlEntities(value));
  }
  return { attrs, hasTrailingSlash, duplicateAttrNames };
}

/** Find the closing `>` of an HTML/SVG tag starting after `<`, respecting single/double quotes. */
export function findTagEnd(html: string, start: number, limit = html.length): number {
  let quote: '"' | "'" | null = null;
  for (let i = start; i < limit; i += 1) {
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

function unescapeCssIdentifier(raw: string): string {
  return raw.replace(/\\([0-9a-f]{1,6})\s?|\\(.)/giu, (_whole, hex?: string, escaped?: string) => {
    if (hex !== undefined) {
      const code = Number.parseInt(hex, 16);
      return Number.isSafeInteger(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    }
    return escaped ?? '';
  });
}

function splitCssSelectorList(selectorList: string): string[] {
  const out: string[] = [];
  let buf = '';
  let quote: '"' | "'" | null = null;
  let bracketDepth = 0;
  let parenDepth = 0;
  for (let i = 0; i < selectorList.length; i += 1) {
    const ch = selectorList[i]!;
    if (quote !== null) {
      buf += ch;
      if (ch === '\\' && i + 1 < selectorList.length) {
        buf += selectorList[i + 1]!;
        i += 1;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '\\' && i + 1 < selectorList.length) {
      buf += ch + selectorList[i + 1]!;
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      buf += ch;
      continue;
    }
    if (ch === '[') bracketDepth += 1;
    else if (ch === ']' && bracketDepth > 0) bracketDepth -= 1;
    else if (ch === '(') parenDepth += 1;
    else if (ch === ')' && parenDepth > 0) parenDepth -= 1;
    else if (ch === ',' && bracketDepth === 0 && parenDepth === 0) {
      const trimmed = buf.trim();
      if (trimmed.length > 0) out.push(trimmed);
      buf = '';
      continue;
    }
    buf += ch;
  }
  const trimmed = buf.trim();
  if (trimmed.length > 0) out.push(trimmed);
  return out;
}

function findMatchingParen(raw: string, openIdx: number): number {
  let depth = 0;
  let quote: '"' | "'" | null = null;
  let bracketDepth = 0;
  for (let i = openIdx; i < raw.length; i += 1) {
    const ch = raw[i]!;
    if (quote !== null) {
      if (ch === '\\' && i + 1 < raw.length) {
        i += 1;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '\\' && i + 1 < raw.length) {
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '[') bracketDepth += 1;
    else if (ch === ']' && bracketDepth > 0) bracketDepth -= 1;
    else if (bracketDepth === 0) {
      if (ch === '(') depth += 1;
      else if (ch === ')') {
        depth -= 1;
        if (depth === 0) return i;
      }
    }
  }
  return -1;
}

function parseSimpleSelector(raw: string, depth = 0): ParsedSimpleSelector | null {
  if (depth > MAX_SELECTOR_NEGATION_DEPTH) return null;
  let i = 0;
  const len = raw.length;
  let tag: string | null = null;
  const ids: string[] = [];
  const classes: string[] = [];
  const attrs: AttrMatcher[] = [];
  const negations: ParsedSimpleSelector[][] = [];

  const readIdent = (): string => {
    let out = '';
    while (i < len) {
      const ch = raw[i]!;
      if (ch === '\\' && i + 1 < len) {
        const rest = raw.slice(i);
        const hexMatch = /^\\([0-9a-f]{1,6})\s?/iu.exec(rest);
        if (hexMatch !== null) {
          out += unescapeCssIdentifier(hexMatch[0]);
          i += hexMatch[0].length;
        } else {
          out += raw[i + 1]!;
          i += 2;
        }
        continue;
      }
      if (/[A-Za-z0-9_-]/u.test(ch)) {
        out += ch;
        i += 1;
        continue;
      }
      break;
    }
    return out;
  };

  if (i < len && raw[i] === '*') {
    tag = '*';
    i += 1;
  } else if (i < len && /[A-Za-z]/u.test(raw[i]!)) {
    const t = readIdent().toLowerCase();
    if (t.length === 0) return null;
    tag = t;
  }

  while (i < len) {
    const ch = raw[i]!;
    if (ch === '#') {
      i += 1;
      let idVal = '';
      while (i < len) {
        const c = raw[i]!;
        if (c === '\\' && i + 1 < len) {
          const rest = raw.slice(i);
          const hexMatch = /^\\([0-9a-f]{1,6})\s?/iu.exec(rest);
          if (hexMatch !== null) {
            idVal += unescapeCssIdentifier(hexMatch[0]);
            i += hexMatch[0].length;
          } else {
            idVal += raw[i + 1]!;
            i += 2;
          }
          continue;
        }
        if (/[A-Za-z0-9_-]/u.test(c)) {
          idVal += c;
          i += 1;
          continue;
        }
        break;
      }
      if (idVal.length === 0) return null;
      ids.push(idVal);
    } else if (ch === '.') {
      i += 1;
      const cls = readIdent();
      if (cls.length === 0) return null;
      classes.push(cls);
    } else if (ch === '[') {
      i += 1;
      while (i < len && /\s/u.test(raw[i]!)) i += 1;
      const attrName = readIdent().toLowerCase();
      if (attrName.length === 0) return null;
      while (i < len && /\s/u.test(raw[i]!)) i += 1;
      let op: AttrMatcher['op'] = null;
      let value: string | undefined;
      let caseInsensitive = false;
      if (i < len && raw[i] !== ']') {
        if (raw[i] === '=') {
          op = '=';
          i += 1;
        } else if (
          i + 1 < len &&
          raw[i + 1] === '=' &&
          (raw[i] === '~' || raw[i] === '^' || raw[i] === '$' || raw[i] === '*')
        ) {
          op = `${raw[i]}=` as AttrMatcher['op'];
          i += 2;
        } else {
          return null;
        }
        while (i < len && /\s/u.test(raw[i]!)) i += 1;
        const q = raw[i];
        if (q === '"' || q === "'") {
          i += 1;
          let buf = '';
          while (i < len && raw[i] !== q) {
            if (raw[i] === '\\' && i + 1 < len) {
              buf += raw[i + 1]!;
              i += 2;
            } else {
              buf += raw[i]!;
              i += 1;
            }
          }
          if (i >= len) return null;
          i += 1;
          value = buf;
        } else {
          let buf = '';
          while (i < len && !/[\s\]]/u.test(raw[i]!)) {
            if (raw[i] === '\\' && i + 1 < len) {
              buf += raw[i + 1]!;
              i += 2;
            } else {
              buf += raw[i]!;
              i += 1;
            }
          }
          value = buf;
        }
        while (i < len && /\s/u.test(raw[i]!)) i += 1;
        if (i < len && (raw[i] === 'i' || raw[i] === 'I')) {
          caseInsensitive = true;
          i += 1;
          while (i < len && /\s/u.test(raw[i]!)) i += 1;
        }
      }
      if (i >= len || raw[i] !== ']') return null;
      i += 1;
      attrs.push({ name: attrName, op, value, caseInsensitive });
    } else if (ch === ':') {
      // Pseudo-elements (`::before`, `::after`) and state pseudo-classes (`:hover`, `:focus`, etc.)
      // do not unconditionally hide the base element at initial load; ONLY `:not(...)` is evaluated here.
      if (raw[i + 1] === ':') return null;
      const rest = raw.slice(i);
      const notMatch = /^:not\(/iu.exec(rest);
      if (notMatch === null) return null;
      const openParen = i + notMatch[0].length - 1;
      const closeParen = findMatchingParen(raw, openParen);
      if (closeParen < 0) return null;
      const inner = raw.slice(openParen + 1, closeParen).trim();
      if (inner.length === 0) return null;
      const negGroup: ParsedSimpleSelector[] = [];
      for (const arg of splitCssSelectorList(inner)) {
        const argTrimmed = arg.trim();
        const pseudoOnly = /^:([a-z-]+)$/iu.exec(argTrimmed);
        if (pseudoOnly !== null && UNCONDITIONAL_FALSE_AT_LOAD_PSEUDOS.has(pseudoOnly[1]!.toLowerCase())) {
          // e.g. `:not(:hover)` is satisfied at initial load, so skip adding a failing negation constraint.
          continue;
        }
        const parsedArg = parseSimpleSelector(argTrimmed, depth + 1);
        if (parsedArg === null) return null;
        negGroup.push(parsedArg);
      }
      negations.push(negGroup);
      i = closeParen + 1;
    } else {
      return null;
    }
  }

  if (tag === null && ids.length === 0 && classes.length === 0 && attrs.length === 0 && negations.length === 0) {
    return null;
  }
  return { tag, ids, classes, attrs, negations };
}

function compileHidingSelector(rawSelector: string, sourceLabel: string): CompiledHidingRule | null {
  const trimmed = rawSelector.trim();
  if (trimmed.length === 0) return null;

  const parts: SelectorPart[] = [];
  let i = 0;
  const len = trimmed.length;
  let pendingCombinator: ' ' | '>' | null = null;

  while (i < len) {
    while (i < len && /\s/u.test(trimmed[i]!)) {
      if (parts.length > 0 && pendingCombinator === null) pendingCombinator = ' ';
      i += 1;
    }
    if (i >= len) break;
    if (trimmed[i] === '>') {
      if (parts.length === 0) return null;
      pendingCombinator = '>';
      i += 1;
      while (i < len && /\s/u.test(trimmed[i]!)) i += 1;
      continue;
    }
    if (trimmed[i] === '+' || trimmed[i] === '~') {
      return null;
    }
    const start = i;
    let quote: '"' | "'" | null = null;
    let bracketDepth = 0;
    let parenDepth = 0;
    while (i < len) {
      const ch = trimmed[i]!;
      if (quote !== null) {
        if (ch === '\\' && i + 1 < len) {
          i += 2;
        } else {
          if (ch === quote) quote = null;
          i += 1;
        }
        continue;
      }
      if (ch === '\\' && i + 1 < len) {
        i += 2;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        i += 1;
        continue;
      }
      if (ch === '[') {
        bracketDepth += 1;
        i += 1;
        continue;
      }
      if (ch === ']' && bracketDepth > 0) {
        bracketDepth -= 1;
        i += 1;
        continue;
      }
      if (bracketDepth === 0 && ch === '(') {
        parenDepth += 1;
        i += 1;
        continue;
      }
      if (bracketDepth === 0 && ch === ')' && parenDepth > 0) {
        parenDepth -= 1;
        i += 1;
        continue;
      }
      if (bracketDepth === 0 && parenDepth === 0 && (/\s/u.test(ch) || ch === '>' || ch === '+' || ch === '~')) {
        break;
      }
      i += 1;
    }
    const token = trimmed.slice(start, i);
    const simple = parseSimpleSelector(token);
    if (simple === null) return null;
    parts.push({ combinator: parts.length === 0 ? null : pendingCombinator ?? ' ', simple });
    pendingCombinator = null;
  }

  if (parts.length === 0) return null;
  return { sourceLabel, rawSelector: trimmed, parts };
}

type CssWalkFrame =
  | { readonly kind: 'skip' }
  | { readonly kind: 'layer' }
  | { readonly kind: 'style'; readonly selectorList: string; declarations: string };

/**
 * Strictly linear O(N) brace-depth CSS rule parser.
 * - Skips balanced conditional/animation at-rule blocks (`@media`, `@supports`, `@container`,
 *   `@keyframes`, `@-webkit-keyframes`, `@font-face`, `@page`, etc.) without false positives.
 * - Unwraps `@layer { ... }` top-level rules.
 * - Compiles every top-level style selector whose declaration body triggers `hasCssHideDeclaration`.
 */
export function extractUnconditionalCssHidingRules(css: string, sourceLabel: string): CompiledHidingRule[] {
  const stripped = stripCssCommentsLinear(css);
  const rules: CompiledHidingRule[] = [];
  const stack: CssWalkFrame[] = [];
  let buf = '';
  let quote: '"' | "'" | null = null;
  let parenDepth = 0;
  let bracketDepth = 0;

  const len = stripped.length;
  for (let i = 0; i < len; i += 1) {
    const ch = stripped[i]!;
    const top = stack[stack.length - 1];

    if (quote !== null) {
      if (top?.kind !== 'skip') buf += ch;
      if (ch === '\\' && i + 1 < len) {
        if (top?.kind !== 'skip') buf += stripped[i + 1]!;
        i += 1;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }

    if (ch === '\\' && i + 1 < len) {
      if (top?.kind !== 'skip') buf += ch + stripped[i + 1]!;
      i += 1;
      continue;
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
      if (top?.kind !== 'skip') buf += ch;
      continue;
    }

    if (top?.kind === 'skip') {
      if (ch === '{') {
        stack.push({ kind: 'skip' });
      } else if (ch === '}') {
        stack.pop();
      }
      continue;
    }

    if (ch === '(') {
      parenDepth += 1;
      buf += ch;
      continue;
    }
    if (ch === ')' && parenDepth > 0) {
      parenDepth -= 1;
      buf += ch;
      continue;
    }
    if (ch === '[') {
      bracketDepth += 1;
      buf += ch;
      continue;
    }
    if (ch === ']' && bracketDepth > 0) {
      bracketDepth -= 1;
      buf += ch;
      continue;
    }

    if (parenDepth === 0 && bracketDepth === 0 && ch === ';') {
      if (top?.kind === 'style') {
        top.declarations += `${buf};`;
      }
      buf = '';
      continue;
    }

    if (parenDepth === 0 && bracketDepth === 0 && ch === '{') {
      const prelude = buf.trim();
      buf = '';
      if (top?.kind === 'style') {
        // Nested block inside a style rule (e.g. nested @media): skip balanced block without tainting outer declarations.
        stack.push({ kind: 'skip' });
      } else if (prelude.startsWith('@')) {
        const atName = /^@([a-zA-Z0-9_-]+)/u.exec(prelude)?.[1]?.toLowerCase();
        if (atName === 'layer') {
          stack.push({ kind: 'layer' });
        } else {
          stack.push({ kind: 'skip' });
        }
      } else {
        stack.push({ kind: 'style', selectorList: prelude, declarations: '' });
      }
      continue;
    }

    if (parenDepth === 0 && bracketDepth === 0 && ch === '}') {
      if (top?.kind === 'style') {
        top.declarations += buf;
        buf = '';
        stack.pop();
        if (top.selectorList.length > 0 && hasCssHideDeclaration(top.declarations)) {
          for (const rawSel of splitCssSelectorList(top.selectorList)) {
            const compiled = compileHidingSelector(rawSel, sourceLabel);
            if (compiled !== null) rules.push(compiled);
          }
        }
      } else if (top?.kind === 'layer') {
        buf = '';
        stack.pop();
      } else {
        buf = '';
      }
      continue;
    }

    buf += ch;
  }

  return rules;
}

function matchesSimpleSelector(el: HtmlElementSnapshot, simple: ParsedSimpleSelector): boolean {
  if (simple.tag !== null && simple.tag !== '*' && el.tag !== simple.tag) return false;
  for (const id of simple.ids) {
    if (el.id !== id) return false;
  }
  for (const cls of simple.classes) {
    if (!el.classes.includes(cls)) return false;
  }
  for (const attr of simple.attrs) {
    const actualRaw = el.attrs.get(attr.name);
    if (actualRaw === undefined) return false;
    if (attr.op === null) continue;
    const expectedRaw = attr.value ?? '';
    const actual = attr.caseInsensitive ? actualRaw.toLowerCase() : actualRaw;
    const expected = attr.caseInsensitive ? expectedRaw.toLowerCase() : expectedRaw;
    if (attr.op === '=' && actual !== expected) return false;
    if (attr.op === '~=' && !actual.trim().split(/\s+/u).includes(expected)) return false;
    if (attr.op === '^=' && (expected.length === 0 || !actual.startsWith(expected))) return false;
    if (attr.op === '$=' && (expected.length === 0 || !actual.endsWith(expected))) return false;
    if (attr.op === '*=' && (expected.length === 0 || !actual.includes(expected))) return false;
  }
  for (const negGroup of simple.negations) {
    for (const negSel of negGroup) {
      if (matchesSimpleSelector(el, negSel)) return false;
    }
  }
  return true;
}

function matchesSelectorAt(
  chain: readonly HtmlElementSnapshot[],
  chainIdx: number,
  parts: readonly SelectorPart[],
  partIdx: number,
): boolean {
  const part = parts[partIdx]!;
  if (!matchesSimpleSelector(chain[chainIdx]!, part.simple)) return false;
  if (partIdx === 0) return true;
  if (part.combinator === '>') {
    return chainIdx > 0 && matchesSelectorAt(chain, chainIdx - 1, parts, partIdx - 1);
  }
  for (let prevIdx = chainIdx - 1; prevIdx >= 0; prevIdx -= 1) {
    if (matchesSelectorAt(chain, prevIdx, parts, partIdx - 1)) return true;
  }
  return false;
}

/** Return the first compiled hiding rule matching `ancestors` itself OR any of its ancestors, else `null`. */
export function findMatchingHidingRule(
  ancestors: readonly HtmlElementSnapshot[],
  rules: readonly CompiledHidingRule[],
): CompiledHidingRule | null {
  if (rules.length === 0 || ancestors.length === 0) return null;
  for (const rule of rules) {
    for (let idx = ancestors.length - 1; idx >= 0; idx -= 1) {
      if (matchesSelectorAt(ancestors, idx, rule.parts, rule.parts.length - 1)) {
        return rule;
      }
    }
  }
  return null;
}

/**
 * Accumulate normalized visible text from captured `VisibleTextSegment` chunks, excluding any
 * chunk whose element or ancestor was directly hidden (`hidden`, `aria-hidden`, `<template>`,
 * closed `<details>`, inline hiding style) OR matched any inline/linked CSS hiding rule.
 */
export function computeVisibleText(
  segments: readonly VisibleTextSegment[],
  hidingRules: readonly CompiledHidingRule[],
): string {
  let out = '';
  for (const seg of segments) {
    if (seg.directlyHidden) continue;
    if (hidingRules.length > 0 && findMatchingHidingRule(seg.ancestors, hidingRules) !== null) continue;
    out += seg.text;
  }
  return decodeHtmlEntities(out).replace(/\s+/gu, ' ').trim();
}

interface ScannedHeaderMeta {
  readonly hasHeaderMeta: boolean;
  readonly hasMetaBar: boolean;
  readonly metaBarSegmentGroups: readonly (readonly VisibleTextSegment[])[];
  readonly inlineRules: readonly CompiledHidingRule[];
  readonly stylesheetHrefs: readonly string[];
}

/**
 * Scan an HTML page in a single linear pass to extract:
 * - text segments strictly inside `.meta-bar` descendants of `<header class="site-header-meta">`,
 * - unconditional inline `<style>` hiding rules (outside `<template>`), and
 * - linked local/external stylesheet `href`s (`<link rel="stylesheet" href="...">` outside `<template>`).
 */
export function scanHeaderMeta(html: string): ScannedHeaderMeta {
  const inlineRules: CompiledHidingRule[] = [];
  const stylesheetHrefs: string[] = [];
  const metaBarSegmentGroups: VisibleTextSegment[][] = [];
  const elementStack: HtmlElementSnapshot[] = [];
  const detailsStack: { readonly closed: boolean; inSummary: boolean }[] = [];
  const hiddenContainers: { readonly tag: string; nested: number }[] = [];
  const foreignStack: ('svg' | 'math')[] = [];
  const headerMetaStack: { nested: number }[] = [];
  const activeMetaBars: {
    readonly tag: string;
    readonly headerDepth: number;
    nested: number;
    readonly segments: VisibleTextSegment[];
  }[] = [];
  let templateDepth = 0;
  let hasHeaderMeta = false;
  let hasMetaBar = false;

  const isDirectlyHiddenNow = (): boolean =>
    hiddenContainers.length > 0 ||
    templateDepth > 0 ||
    detailsStack.some((d) => d.closed && !d.inSummary);

  const flushMetaBarsAtOrAboveHeaderDepth = (depth: number): void => {
    for (let idx = activeMetaBars.length - 1; idx >= 0; idx -= 1) {
      if (activeMetaBars[idx]!.headerDepth >= depth) {
        const [closed] = activeMetaBars.splice(idx, 1);
        metaBarSegmentGroups.push(closed!.segments);
      }
    }
  };

  let pos = 0;
  const len = html.length;
  while (pos < len) {
    const lt = html.indexOf('<', pos);
    if (lt < 0) {
      if (activeMetaBars.length > 0) {
        const seg: VisibleTextSegment = {
          text: html.slice(pos),
          directlyHidden: isDirectlyHiddenNow(),
          ancestors: [...elementStack],
        };
        for (const active of activeMetaBars) active.segments.push(seg);
      }
      break;
    }
    if (lt > pos && activeMetaBars.length > 0) {
      const seg: VisibleTextSegment = {
        text: html.slice(pos, lt),
        directlyHidden: isDirectlyHiddenNow(),
        ancestors: [...elementStack],
      };
      for (const active of activeMetaBars) active.segments.push(seg);
    }

    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4);
      pos = end < 0 ? len : end + 3;
      continue;
    }
    if (html[lt + 1] === '!' || html[lt + 1] === '?') {
      const end = html.indexOf('>', lt + 2);
      pos = end < 0 ? len : end + 1;
      continue;
    }

    const gt = findTagEnd(html, lt + 1);
    if (gt < 0) break;
    const trimmed = html.slice(lt + 1, gt).trim();
    pos = gt + 1;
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
      for (let idx = activeMetaBars.length - 1; idx >= 0; idx -= 1) {
        const active = activeMetaBars[idx]!;
        if (active.tag === closeName) {
          if (active.nested > 0) {
            active.nested -= 1;
          } else {
            activeMetaBars.splice(idx, 1);
            metaBarSegmentGroups.push(active.segments);
          }
          break;
        }
      }
      if (closeName === 'header') {
        for (let idx = headerMetaStack.length - 1; idx >= 0; idx -= 1) {
          const activeHeader = headerMetaStack[idx]!;
          if (activeHeader.nested > 0) {
            activeHeader.nested -= 1;
          } else {
            const closingDepth = headerMetaStack.length;
            headerMetaStack.splice(idx, 1);
            flushMetaBarsAtOrAboveHeaderDepth(closingDepth);
          }
          break;
        }
      }
      for (let idx = hiddenContainers.length - 1; idx >= 0; idx -= 1) {
        const c = hiddenContainers[idx]!;
        if (c.tag === closeName) {
          if (c.nested > 0) c.nested -= 1;
          else hiddenContainers.splice(idx, 1);
          break;
        }
      }
      continue;
    }

    const nameMatch = /^([a-zA-Z][a-zA-Z0-9:-]*)/u.exec(trimmed);
    if (nameMatch === null) continue;
    const tag = nameMatch[1]!.toLowerCase();
    const { attrs, hasTrailingSlash } = parseTagAttributes(trimmed.slice(tag.length));
    const inForeign = foreignStack.length > 0 || tag === 'svg' || tag === 'math';
    const isSelfClosing = inForeign ? hasTrailingSlash || HTML_VOID_TAGS.has(tag) : HTML_VOID_TAGS.has(tag);

    const classAttr = attrs.get('class');
    const classes = classAttr === undefined ? [] : classAttr.trim().split(/\s+/u).filter((c) => c.length > 0);
    const idVal = attrs.get('id');
    const snapshot: HtmlElementSnapshot = {
      tag,
      id: idVal !== undefined && idVal !== '' ? idVal : undefined,
      classes,
      attrs,
    };

    if (tag === 'link' && templateDepth === 0) {
      const hrefVal = attrs.get('href')?.trim();
      const relTokens = (attrs.get('rel') ?? '').toLowerCase().trim().split(/\s+/u);
      if (hrefVal !== undefined && hrefVal.length > 0 && relTokens.includes('stylesheet')) {
        stylesheetHrefs.push(hrefVal);
      }
    }

    if (!isSelfClosing && tag !== 'script' && tag !== 'style') {
      elementStack.push(snapshot);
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

    const selfHidden = hasElementDirectHiding(tag, attrs) !== null;
    if (!isSelfClosing && tag !== 'script' && tag !== 'style') {
      if (selfHidden) {
        hiddenContainers.push({ tag, nested: 0 });
      } else {
        for (const c of hiddenContainers) {
          if (c.tag === tag) c.nested += 1;
        }
      }
    }

    if (!isSelfClosing && tag !== 'script' && tag !== 'style') {
      if (headerMetaStack.length > 0 && classes.includes('meta-bar')) {
        hasMetaBar = true;
        activeMetaBars.push({
          tag,
          headerDepth: headerMetaStack.length,
          nested: 0,
          segments: [],
        });
      } else {
        for (const active of activeMetaBars) {
          if (active.tag === tag) active.nested += 1;
        }
      }
    }

    if (tag === 'header' && !isSelfClosing) {
      if (classes.includes('site-header-meta')) {
        hasHeaderMeta = true;
        headerMetaStack.push({ nested: 0 });
      } else {
        for (const activeHeader of headerMetaStack) activeHeader.nested += 1;
      }
    }

    if (!isSelfClosing && (tag === 'script' || tag === 'style')) {
      const closeRe = new RegExp(`<\\/${tag}\\s*>`, 'giu');
      closeRe.lastIndex = pos;
      const closeMatch = closeRe.exec(html);
      const rawEnd = closeMatch === null ? len : closeMatch.index;
      if (tag === 'style' && templateDepth === 0) {
        const rawBody = html.slice(pos, rawEnd);
        for (const rule of extractUnconditionalCssHidingRules(rawBody, '<style>')) {
          inlineRules.push(rule);
        }
      }
      pos = closeMatch === null ? len : closeMatch.index + closeMatch[0].length;
    }
  }

  for (const active of activeMetaBars) {
    metaBarSegmentGroups.push(active.segments);
  }

  return {
    hasHeaderMeta,
    hasMetaBar,
    metaBarSegmentGroups,
    inlineRules,
    stylesheetHrefs,
  };
}
