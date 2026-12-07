import { isFencedAt, recognizeCodeContexts, spanRangesWithin } from '@syzygy/three-surface-poc-core/screening';
import { LIMIT_PATTERNS, type ValueType } from './limits-recognize.js';
import { MANIFEST_VALUE_LIMIT } from './manifest-facts.js';

/** The documented configuration-key and default recognizer (syzygy-5dhm.120, pursuit move R24 slice 2), version 1: which configuration keys
 * and stated defaults one Markdown body writes, read lexically, plus canonical literal comparison against values harvested by rule
 * `limit-default` v1. Pure.
 *
 * Code contexts are read by the PWB-REQ-006 profile's recognizer (`recognizeCodeContexts`), never by the mask: a body it reports malformed
 * is not read. Two places outside fenced code are read: Markdown pipe tables whose header has one key column and one default column, and
 * inline default cues paired on the same line with a preceding inline code span naming a key. Nothing inside a fence is read, and no
 * expression is evaluated: an expression matches only when both sides write the same expression tokens, and stays Unknown otherwise. Every
 * expression the recognizer runs is exported in `DOC_CONFIG_PATTERNS`. */

export type DocConfigWritten = 'table' | 'inline';

export interface DocConfigCandidate {
  readonly key: string;
  readonly rawValue: string;
  readonly valueType: ValueType | null;
  readonly written: DocConfigWritten;
  readonly line: number;
  readonly quote: string;
  readonly quoteExcerpt: boolean;
  readonly offset: number;
}

export type RecognizedDocConfig =
  | {
      readonly ok: true;
      readonly candidates: readonly DocConfigCandidate[];
      /** Every key-shaped token mentioned outside fenced code in this document, for bidirectional `code-only` detection. */
      readonly mentionedKeys: readonly string[];
      readonly tableRowsNotChecked: number;
      readonly inlineCuesNotChecked: number;
    }
  | { readonly ok: false; readonly parseFault: string };

export type CompareUnknownReason =
  | 'doc-value-not-literal'
  | 'code-value-not-literal'
  | 'expression-not-evaluated'
  | 'incompatible-value-types'
  | 'value-not-comparable';

export type CompareResult =
  | { readonly outcome: 'agrees' }
  | { readonly outcome: 'disagrees' }
  | { readonly outcome: 'unknown'; readonly reason: CompareUnknownReason };

/** A configuration key or constant name: segments joined by `.`, never starting or ending with a bare dot. */
const CONFIG_KEY_FORM = /^[A-Za-z_][A-Za-z0-9_/-]*(?:\.[A-Za-z0-9_/-]+)*$/;
/** A key-shaped token occurring outside fenced code in a Markdown body. */
const CONFIG_KEY_TOKEN = /(?<![A-Za-z0-9_/-])[A-Za-z_][A-Za-z0-9_/-]*(?:\.[A-Za-z0-9_/-]+)*(?![A-Za-z0-9_/-])/g;
/** A Markdown table delimiter cell (`---`, `:---`, `---:`, `:---:`). */
const TABLE_DELIMITER = /^:?-{3,}:?$/;
/** A table header naming the configuration key column. */
const TABLE_KEY_HEADER = /^(?:key|config(?:uration)?(?:\s+key)?|parameter|option|setting|property|name|constant|directive|variable)$/i;
/** A table header naming the default value column. */
const TABLE_DEFAULT_HEADER = /^default(?:\s+value)?s?$/i;
/** A table cell value that states no default (empty or a bare dash). */
const EMPTY_DEFAULT = /^(?:|-|\u2013|\u2014)$/;
/** An explicit inline default cue on a non-table line: outside parentheses it requires `defaults to`, `:`, `=` or `is`; inside
 * parentheses `(default ...)` also accepts a bare value token when that token is a code span or typed literal. */
const INLINE_DEFAULT_CUE = /(?:\([ \t]*(?:defaults[ \t]+to|default(?:[ \t]+value)?(?:[ \t]*[:=]|[ \t]+is)?)|(?<![A-Za-z0-9_])(?:defaults[ \t]+to|default(?:[ \t]+value)?(?:[ \t]*[:=]|[ \t]+is)))[ \t]+/gi;
/** Whether a parenthetical cue carried an explicit separator (`:`, `=`, `to` or `is`) rather than bare `(default ...)`. */
const EXPLICIT_CUE_SEP = /(?:[:=]|\b(?:to|is))[ \t]+$/i;
/** A sentence break between a candidate key span and an inline default cue. */
const SENTENCE_BREAK = /[.!?](?:[ \t]|$)|;[ \t]/;
/** A path-shaped span (relative prefix, or slashed path with a source/doc extension) that is not paired as a prose config key. */
const FILE_PATH_LIKE = /^(?:\.\.?\/|[^/]*\/.*\.(?:c|h|cc|cpp|cxx|hpp|hh|go|java|js|jsx|mjs|cjs|ts|tsx|mts|cts|py|pyi|rb|rs|md|markdown|txt|rst|html|css|scss|sh|bash|sql|json|yaml|yml|toml|ini|cfg|conf))$/i;
/** Documented boolean literals (matching Python, JS/TS, Go, Java, YAML and INI boolean words). */
const DOC_BOOLEAN = /^(?:true|false|yes|no|on|off)$/i;
/** Documented null literals. */
const DOC_NULL = /^(?:null|nil|none|~)$/i;
/** A quoted string literal (double, single or backtick). */
const DOC_QUOTED_STRING = /^(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.|'')*'|`[^`]*`)$/;
/** A single unquoted non-whitespace scalar token (e.g. `2gb`, `512Mi`, `localhost`, `0.0.0.0`). */
const PLAIN_SCALAR = /^[^\s,;)<>]+$/;

/** Every expression this recognizer runs, exported for verbatim publication in the specification. */
export const DOC_CONFIG_PATTERNS = {
  CONFIG_KEY_FORM,
  CONFIG_KEY_TOKEN,
  TABLE_DELIMITER,
  TABLE_KEY_HEADER,
  TABLE_DEFAULT_HEADER,
  EMPTY_DEFAULT,
  INLINE_DEFAULT_CUE,
  EXPLICIT_CUE_SEP,
  SENTENCE_BREAK,
  FILE_PATH_LIKE,
  DOC_BOOLEAN,
  DOC_NULL,
  DOC_QUOTED_STRING,
  PLAIN_SCALAR,
} as const;

const QUOTE_LIMIT = MANIFEST_VALUE_LIMIT;
const EXCERPT_BEFORE = 64;

/** The offset each line starts at, under the line rule that ends a line at CRLF, CR or LF. */
function lineStarts(text: string): number[] {
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c === 0x0d && text.charCodeAt(i + 1) === 0x0a) { i++; starts.push(i + 1); } else if (c === 0x0d || c === 0x0a) starts.push(i + 1);
  }
  return starts;
}

/** Unwrap one surrounding inline code span (`...`) per CommonMark, if the trimmed text is a single span. */
function unwrapCodeSpan(raw: string): string {
  const t = raw.trim();
  if (!t.startsWith('`')) return t;
  let run = 0;
  while (run < t.length && t[run] === '`') run++;
  if (t.length < run * 2 || !t.endsWith('`'.repeat(run))) return t;
  const inner = t.slice(run, t.length - run);
  if (inner.includes('`'.repeat(run))) return t;
  if (inner.length >= 2 && inner.startsWith(' ') && inner.endsWith(' ') && inner.trim() !== '') return inner.slice(1, -1);
  return inner;
}

/** Strip every pair of parentheses that encloses all of `text`. */
function withoutEnclosingParentheses(text: string): string {
  let t = text.trim();
  while (t.startsWith('(') && t.endsWith(')')) {
    let depth = 0, closesEarly = false;
    for (let i = 0; i < t.length - 1; i++) {
      if (t[i] === '(') depth++;
      else if (t[i] === ')' && --depth === 0) { closesEarly = true; break; }
    }
    if (closesEarly) break;
    t = t.slice(1, -1).trim();
  }
  return t;
}

/** Whether `text` is numbers joined by binary operators, using `LIMIT_PATTERNS.expressionToken`. */
function isExpression(text: string): boolean {
  const token = new RegExp(LIMIT_PATTERNS.expressionToken.source, 'y');
  let expectOperand = true, depth = 0, operators = 0, at = 0;
  while (at < text.length) {
    token.lastIndex = at;
    const m = token.exec(text);
    if (m === null) return false;
    at = token.lastIndex;
    const g = m.groups!;
    if (expectOperand) {
      if (g['open'] !== undefined) depth++;
      else if (g['number'] !== undefined) expectOperand = false;
      else if (g['operator'] !== '-' && g['operator'] !== '+') return false;
    } else if (g['close'] !== undefined) {
      if (--depth < 0) return false;
    } else if (g['operator'] !== undefined) { operators++; expectOperand = true; } else return false;
    if (at < text.length && /^[ \t]*$/u.test(text.slice(at))) at = text.length;
  }
  return !expectOperand && depth === 0 && operators > 0;
}

/** Classify a documented default value using the same literal value types as `limit-default` v1. */
export function classifyDocValue(raw: string): ValueType | null {
  const value = raw.trim();
  if (value === '') return null;
  if (DOC_QUOTED_STRING.test(value)) return 'string';
  if (DOC_NULL.test(value)) return 'null';
  if (DOC_BOOLEAN.test(value)) return 'boolean';
  const inner = withoutEnclosingParentheses(value);
  if (LIMIT_PATTERNS.number.test(inner)) return LIMIT_PATTERNS.decimal.test(inner) ? 'decimal' : 'integer';
  if (isExpression(inner)) return 'expression';
  if (PLAIN_SCALAR.test(value)) return 'text';
  return null;
}

/** Parse an integer literal (decimal, hex, binary or octal, with optional sign, `_` separators and type suffix) to exact BigInt. */
function parseInteger(raw: string): bigint | null {
  let body = withoutEnclosingParentheses(raw).replace(/_/g, '');
  let sign = 1n;
  if (body.startsWith('+')) body = body.slice(1);
  else if (body.startsWith('-')) { sign = -1n; body = body.slice(1); }
  body = /^0[xXbBoO]/.test(body)
    ? body.replace(/[uUlLnN]{1,3}$/, '')
    : body.replace(/[uUlLnNfFdD]{1,3}$/, '');
  if (body === '') return null;
  try {
    return sign * BigInt(body);
  } catch {
    return null;
  }
}

/** Parse a decimal literal (with optional `_` separators and float suffix) to a finite JS number. */
function parseDecimal(raw: string): number | null {
  const inner = withoutEnclosingParentheses(raw).replace(/_/g, '').replace(/[fFdD]{1,2}$/, '');
  const n = Number(inner);
  return Number.isFinite(n) ? n : null;
}

/** Parse a boolean literal to canonical true/false. */
function parseBoolean(raw: string): boolean | null {
  const low = raw.trim().toLowerCase();
  if (low === 'true' || low === 'yes' || low === 'on') return true;
  if (low === 'false' || low === 'no' || low === 'off') return false;
  return null;
}

/** Unwrap a plain quoted string literal, returning null if it carries an escape sequence this rule does not interpret. */
function unwrapStringLiteral(raw: string): string | null {
  const t = raw.trim();
  if (t.length < 2) return null;
  if (t.startsWith('"""') || (t.startsWith("'''") && t.endsWith("'''") && t.length >= 6)) return null;
  const q = t[0]!;
  if (q === '`') return t.endsWith('`') ? t.slice(1, -1) : null;
  if (q === '\'' && t.endsWith('\'')) {
    const body = t.slice(1, -1);
    if (body.includes('\\')) {
      let out = '';
      for (let i = 0; i < body.length; i++) {
        if (body[i] === '\\') {
          const next = body[i + 1];
          if (next === '\\' || next === '\'' || next === '"') { out += next; i++; continue; }
          return null;
        }
        out += body[i]!;
      }
      return out;
    }
    return body.replace(/''/g, '\'');
  }
  if (q === '"' && t.endsWith('"')) {
    const body = t.slice(1, -1);
    let out = '';
    for (let i = 0; i < body.length; i++) {
      if (body[i] === '\\') {
        const next = body[i + 1];
        if (next === '\\' || next === '"' || next === '\'') { out += next; i++; continue; }
        return null;
      }
      out += body[i]!;
    }
    return out;
  }
  return null;
}

/** Normalise an expression's token stream (no evaluation: whitespace and outer enclosing parens removed, tokens joined). */
function normalizeExpression(raw: string): string {
  const inner = withoutEnclosingParentheses(raw);
  return inner.replace(/[ \t]+/g, ' ').trim();
}

/** Compare a documented default value against an observed code/config default value. Pure, never evaluates expressions. */
export function compareDefaultValues(
  doc: { readonly value: string; readonly valueType: ValueType | null },
  code: { readonly value: string | null; readonly valueType: ValueType | null },
): CompareResult {
  if (doc.valueType === null) return { outcome: 'unknown', reason: 'doc-value-not-literal' };
  if (code.value === null || code.valueType === null) return { outcome: 'unknown', reason: 'code-value-not-literal' };

  // Expressions are never evaluated: exact normalized spelling agrees, any difference stays Unknown (VIS-2).
  if (doc.valueType === 'expression' || code.valueType === 'expression') {
    if (doc.valueType === 'expression' && code.valueType === 'expression'
      && normalizeExpression(doc.value) === normalizeExpression(code.value)) {
      return { outcome: 'agrees' };
    }
    return { outcome: 'unknown', reason: 'expression-not-evaluated' };
  }

  // Null literals: two nulls agree; a null vs any concrete non-null literal disagrees.
  if (doc.valueType === 'null' && code.valueType === 'null') return { outcome: 'agrees' };
  if (doc.valueType === 'null' || code.valueType === 'null') return { outcome: 'disagrees' };

  // Booleans.
  if (doc.valueType === 'boolean' && code.valueType === 'boolean') {
    const db = parseBoolean(doc.value);
    const cb = parseBoolean(code.value);
    if (db === null || cb === null) return { outcome: 'unknown', reason: 'value-not-comparable' };
    return db === cb ? { outcome: 'agrees' } : { outcome: 'disagrees' };
  }

  // Numeric: integer and decimal.
  const isNum = (t: ValueType): boolean => t === 'integer' || t === 'decimal';
  if (isNum(doc.valueType) && isNum(code.valueType)) {
    if (doc.valueType === 'integer' && code.valueType === 'integer') {
      const di = parseInteger(doc.value), ci = parseInteger(code.value);
      if (di === null || ci === null) return { outcome: 'unknown', reason: 'value-not-comparable' };
      return di === ci ? { outcome: 'agrees' } : { outcome: 'disagrees' };
    }
    if (doc.valueType === 'decimal' && code.valueType === 'decimal') {
      const dd = parseDecimal(doc.value), cd = parseDecimal(code.value);
      if (dd === null || cd === null) return { outcome: 'unknown', reason: 'value-not-comparable' };
      return dd === cd ? { outcome: 'agrees' } : { outcome: 'disagrees' };
    }
    // One integer, one decimal: exact comparison via BigInt when decimal is integral, else disagrees.
    const intRaw = doc.valueType === 'integer' ? doc.value : code.value;
    const decRaw = doc.valueType === 'decimal' ? doc.value : code.value;
    const i = parseInteger(intRaw), d = parseDecimal(decRaw);
    if (i === null || d === null) return { outcome: 'unknown', reason: 'value-not-comparable' };
    if (!Number.isInteger(d)) return { outcome: 'disagrees' };
    if (!Number.isSafeInteger(d)) return { outcome: 'unknown', reason: 'value-not-comparable' };
    return BigInt(d) === i ? { outcome: 'agrees' } : { outcome: 'disagrees' };
  }

  // Strings and plain text tokens.
  const isStrOrText = (t: ValueType): boolean => t === 'string' || t === 'text';
  if (isStrOrText(doc.valueType) && isStrOrText(code.valueType)) {
    const ds = doc.valueType === 'string' ? unwrapStringLiteral(doc.value) : doc.value.trim();
    const cs = code.valueType === 'string' ? unwrapStringLiteral(code.value) : code.value.trim();
    if (ds === null || cs === null) return { outcome: 'unknown', reason: 'value-not-comparable' };
    return ds === cs ? { outcome: 'agrees' } : { outcome: 'disagrees' };
  }

  // A quoted string vs a non-string/non-text scalar (e.g. YAML `tag: "1.25"` vs doc `1.25`, or `"1000"` vs `1_000`):
  // unwrap the string, re-classify its interior, reject non-literal or nested string as incompatible, and delegate one level.
  if (doc.valueType === 'string' || code.valueType === 'string') {
    const strIsDoc = doc.valueType === 'string';
    const unwrapped = unwrapStringLiteral(strIsDoc ? doc.value : code.value);
    if (unwrapped === null) return { outcome: 'unknown', reason: 'value-not-comparable' };
    const reclassified = classifyDocValue(unwrapped);
    if (reclassified === null || reclassified === 'string') {
      return { outcome: 'unknown', reason: 'incompatible-value-types' };
    }
    return strIsDoc
      ? compareDefaultValues({ value: unwrapped, valueType: reclassified }, code)
      : compareDefaultValues(doc, { value: unwrapped, valueType: reclassified });
  }

  // Otherwise incompatible types (e.g. integer `30` vs text `30s`, or boolean `true` vs integer `1`): never guess.
  return { outcome: 'unknown', reason: 'incompatible-value-types' };
}

/** Split one Markdown pipe-table line into cells, respecting inline code spans and escaped pipes `\|`. Returns null if no unescaped `|`. */
function splitTableRow(line: string): string[] | null {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return null;
  const cells: string[] = [];
  let cur = '';
  let inCode = 0;
  let foundPipe = false;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i]!;
    if (ch === '\\' && inCode === 0 && trimmed[i + 1] === '|') {
      cur += '|';
      i++;
      continue;
    }
    if (ch === '`') {
      let run = 0;
      while (i + run < trimmed.length && trimmed[i + run] === '`') run++;
      if (inCode === 0) inCode = run;
      else if (inCode === run) inCode = 0;
      cur += '`'.repeat(run);
      i += run - 1;
      continue;
    }
    if (ch === '|' && inCode === 0) {
      foundPipe = true;
      cells.push(cur);
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (!foundPipe) return null;
  cells.push(cur);
  // Drop optional leading/trailing empty cells produced by outer `| ... |`.
  if (trimmed.startsWith('|')) cells.shift();
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) cells.pop();
  return cells.length >= 2 ? cells : null;
}

/** Extract the raw value immediately after an inline default cue, within `[valStart, lineEnd)`, with its end offset and whether it was
 * written as a single inline code span. */
function extractInlineValue(
  text: string,
  valStart: number,
  lineEnd: number,
  inParen: boolean,
  spanByStart: ReadonlyMap<number, { readonly end: number; readonly content: string }>,
): { readonly rawValue: string; readonly endOffset: number; readonly fromCodeSpan: boolean } | null {
  let pos = valStart;
  while (pos < lineEnd && (text[pos] === ' ' || text[pos] === '\t')) pos++;
  if (pos >= lineEnd) return null;

  if (inParen) {
    // Find the matching closing `)` on the same line, skipping over inline code spans, quoted strings and nested parentheses.
    let i = pos;
    let parenDepth = 0;
    while (i < lineEnd) {
      const span = spanByStart.get(i);
      if (span !== undefined && span.end <= lineEnd) { i = span.end; continue; }
      const ch = text[i]!;
      if (ch === '"' || ch === '\'') {
        i++;
        while (i < lineEnd && text[i] !== ch) { if (text[i] === '\\') i++; i++; }
        if (i < lineEnd) i++;
        continue;
      }
      if (ch === '(') { parenDepth++; i++; continue; }
      if (ch === ')') {
        if (parenDepth > 0) { parenDepth--; i++; continue; }
        const inner = text.slice(pos, i).trim();
        if (inner === '') return null;
        // If the whole inner text is one code span, unwrap it.
        const whole = spanByStart.get(pos);
        if (whole !== undefined && whole.end === pos + inner.length) return { rawValue: whole.content, endOffset: i + 1, fromCodeSpan: true };
        return { rawValue: inner, endOffset: i + 1, fromCodeSpan: false };
      }
      i++;
    }
    return null;
  }

  // Non-parenthetical cue: an immediate code span, an immediate quoted string, or text up to `,`, `;`, `)`, EOL, or sentence-ending `.`.
  const span = spanByStart.get(pos);
  if (span !== undefined && span.end <= lineEnd) return { rawValue: span.content, endOffset: span.end, fromCodeSpan: true };

  const first = text[pos]!;
  if (first === '"' || first === '\'') {
    let i = pos + 1;
    while (i < lineEnd && text[i] !== first) { if (text[i] === '\\') i++; i++; }
    if (i < lineEnd) return { rawValue: text.slice(pos, i + 1), endOffset: i + 1, fromCodeSpan: false };
    return null;
  }

  let end = pos;
  while (end < lineEnd) {
    const ch = text[end]!;
    if (ch === ',' || ch === ';' || ch === ')') break;
    if (ch === '.' && (end + 1 >= lineEnd || text[end + 1] === ' ' || text[end + 1] === '\t')) break;
    end++;
  }
  const raw = text.slice(pos, end).trim();
  return raw === '' ? null : { rawValue: raw, endOffset: end, fromCodeSpan: false };
}

/** Recognize documented configuration keys and stated defaults in one Markdown body. */
export function recognizeDocConfigDefaults(text: string): RecognizedDocConfig {
  const recognition = recognizeCodeContexts(text);
  if (recognition.malformed !== undefined) return { ok: false, parseFault: recognition.malformed.reason };

  const starts = lineStarts(text);
  const lineEndOf = (lineIdx: number): number => {
    const rawEnd = lineIdx + 1 < starts.length ? starts[lineIdx + 1]! : text.length;
    if (rawEnd >= 2 && text.charCodeAt(rawEnd - 2) === 0x0d && text.charCodeAt(rawEnd - 1) === 0x0a) return rawEnd - 2;
    if (rawEnd >= 1 && (text.charCodeAt(rawEnd - 1) === 0x0d || text.charCodeAt(rawEnd - 1) === 0x0a)) return rawEnd - 1;
    return rawEnd;
  };
  const lineStartOf = (lineIdx: number): number => (lineIdx === 0 && text.startsWith('\uFEFF') ? 1 : starts[lineIdx]!);
  const lineIndexOf = (offset: number): number => {
    let lo = 0, hi = starts.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid]! <= offset) lo = mid; else hi = mid - 1; }
    return lo;
  };
  const lineOf = (offset: number): { readonly line: number; readonly quote: string; readonly quoteExcerpt: boolean } => {
    const lo = lineIndexOf(offset);
    const from = lineStartOf(lo);
    const raw = text.slice(from, lineEndOf(lo));
    const lead = raw.length - raw.replace(/^[ \t]+/u, '').length;
    const quote = raw.replace(/^[ \t]+|[ \t]+$/gu, '');
    if (quote.length <= QUOTE_LIMIT) return { line: lo + 1, quote, quoteExcerpt: false };
    const column = offset - from - lead;
    let start = Math.max(0, Math.min(column - EXCERPT_BEFORE, quote.length - QUOTE_LIMIT));
    let end = start + QUOTE_LIMIT;
    if (start > 0 && (quote.charCodeAt(start) & 0xfc00) === 0xdc00) start++;
    if (end < quote.length && (quote.charCodeAt(end - 1) & 0xfc00) === 0xd800) end--;
    return { line: lo + 1, quote: quote.slice(start, end), quoteExcerpt: true };
  };

  // Index inline code spans (outside fences) and collect mentioned key-shaped names.
  const mentioned = new Set<string>();
  const spanByStart = new Map<number, { readonly end: number; readonly content: string }>();
  const spansByLine = new Map<number, { readonly start: number; readonly end: number; readonly content: string }[]>();
  for (const [start, end] of recognition.spanRanges) {
    let run = 0;
    while (text[start + run] === '`') run++;
    let content = text.slice(start + run, end - run);
    if (content.length >= 2 && content.startsWith(' ') && content.endsWith(' ') && content.trim() !== '') content = content.slice(1, -1);
    spanByStart.set(start, { end, content });
    const li = lineIndexOf(start);
    const list = spansByLine.get(li);
    if (list === undefined) spansByLine.set(li, [{ start, end, content }]);
    else list.push({ start, end, content });
    if (CONFIG_KEY_FORM.test(content)) mentioned.add(content);
  }
  // Also collect key-shaped tokens from non-fenced lines so keys mentioned in plain prose or tables count as documented.
  for (let li = 0; li < starts.length; li++) {
    const from = lineStartOf(li);
    if (isFencedAt(recognition, from)) continue;
    const lineStr = text.slice(from, lineEndOf(li));
    for (const m of lineStr.matchAll(CONFIG_KEY_TOKEN)) mentioned.add(m[0]);
  }

  const candidates: DocConfigCandidate[] = [];
  const tableLines = new Set<number>();
  let tableRowsNotChecked = 0;
  let inlineCuesNotChecked = 0;

  // Form 1: Markdown pipe tables with one key column and one default column, outside fenced code.
  for (let li = 0; li + 1 < starts.length; li++) {
    const hStart = lineStartOf(li);
    const dStart = lineStartOf(li + 1);
    if (isFencedAt(recognition, hStart) || isFencedAt(recognition, dStart)) continue;
    const header = splitTableRow(text.slice(hStart, lineEndOf(li)));
    if (header === null) continue;
    const delim = splitTableRow(text.slice(dStart, lineEndOf(li + 1)));
    if (delim === null || delim.length !== header.length || !delim.every((c) => TABLE_DELIMITER.test(c.trim()))) continue;

    const keyCols = header.flatMap((c, idx) => (TABLE_KEY_HEADER.test(c.trim()) ? [idx] : []));
    const defCols = header.flatMap((c, idx) => (TABLE_DEFAULT_HEADER.test(c.trim()) ? [idx] : []));
    if (keyCols.length !== 1 || defCols.length !== 1 || keyCols[0] === defCols[0]) continue;
    const keyCol = keyCols[0]!, defCol = defCols[0]!;
    tableLines.add(li);
    tableLines.add(li + 1);

    let rowIdx = li + 2;
    for (; rowIdx < starts.length; rowIdx++) {
      const rStart = lineStartOf(rowIdx);
      if (isFencedAt(recognition, rStart)) break;
      const lineStr = text.slice(rStart, lineEndOf(rowIdx));
      if (lineStr.trim() === '') break;
      const cells = splitTableRow(lineStr);
      if (cells === null || cells.length <= Math.max(keyCol, defCol)) break;
      tableLines.add(rowIdx);
      const key = unwrapCodeSpan(cells[keyCol]!);
      const rawValue = unwrapCodeSpan(cells[defCol]!);
      if (!CONFIG_KEY_FORM.test(key) || FILE_PATH_LIKE.test(key) || EMPTY_DEFAULT.test(rawValue)) {
        tableRowsNotChecked++;
        continue;
      }
      const keyOffset = rStart + Math.max(0, lineStr.indexOf(key));
      const at = lineOf(keyOffset);
      candidates.push({
        key,
        rawValue,
        valueType: classifyDocValue(rawValue),
        written: 'table',
        offset: keyOffset,
        ...at,
      });
    }
    li = rowIdx - 1;
  }

  // Form 2: Inline default cues on non-fenced, non-table lines paired with the nearest preceding key code span on the same line.
  for (let li = 0; li < starts.length; li++) {
    if (tableLines.has(li)) continue;
    const from = lineStartOf(li);
    if (isFencedAt(recognition, from)) continue;
    const to = lineEndOf(li);
    const lineStr = text.slice(from, to);
    const lineSpans = spansByLine.get(li);
    if (lineSpans === undefined || lineSpans.length === 0) continue;

    let lastConsumedCueEnd = from;
    for (const m of lineStr.matchAll(INLINE_DEFAULT_CUE)) {
      const cueStart = from + m.index;
      const cueEnd = cueStart + m[0].length;
      if (cueStart < lastConsumedCueEnd) continue;
      if (spanRangesWithin(recognition, cueStart, cueEnd).length > 0) continue;
      // Find the closest preceding key-shaped code span on this line after the last consumed cue.
      let owner: { readonly start: number; readonly end: number; readonly content: string } | undefined;
      for (const s of lineSpans) {
        if (s.end <= cueStart && s.start >= lastConsumedCueEnd && CONFIG_KEY_FORM.test(s.content) && !FILE_PATH_LIKE.test(s.content)) {
          owner = s;
        }
      }
      if (owner === undefined) { inlineCuesNotChecked++; continue; }
      const between = text.slice(owner.end, cueStart);
      if (SENTENCE_BREAK.test(between)) { inlineCuesNotChecked++; continue; }

      const inParen = m[0].startsWith('(');
      const extracted = extractInlineValue(text, cueEnd, to, inParen, spanByStart);
      if (extracted === null || EMPTY_DEFAULT.test(extracted.rawValue)) { inlineCuesNotChecked++; continue; }
      const valueType = classifyDocValue(extracted.rawValue);
      // Bare `(default word)` without `:`, `=`, `to` or `is` only reads a code span or typed scalar (never prose like `(default configuration)`).
      if (inParen && !EXPLICIT_CUE_SEP.test(m[0]) && !extracted.fromCodeSpan && (valueType === null || valueType === 'text')) {
        inlineCuesNotChecked++;
        continue;
      }

      const at = lineOf(owner.start);
      candidates.push({
        key: owner.content,
        rawValue: extracted.rawValue,
        valueType,
        written: 'inline',
        offset: owner.start,
        ...at,
      });
      lastConsumedCueEnd = extracted.endOffset;
    }
  }

  candidates.sort((a, b) => a.offset - b.offset);
  return {
    ok: true,
    candidates,
    mentionedKeys: [...mentioned].sort(),
    tableRowsNotChecked,
    inlineCuesNotChecked,
  };
}
