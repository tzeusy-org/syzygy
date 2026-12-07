import { ASSERTION_CALL, ENTRY_POINT, FAILURE_STRING, LANGUAGE_BY_EXTENSION } from './derive-rules.js';
import { lineStarts } from './rough-edges-recognize.js';
import { scanCLike, scanPython, type Scanned, type StringToken } from './test-names-lexer.js';

/** The assertion-call and failure-string recognizers (syzygy-5dhm.117, R23 S2), version 1:
 *  - `assertion-call` v1: lexical matching of assertion calls and statements from closed, versioned per-language call-name lists
 *    (plus the explicit `*assert*` project-macro rule on C/C++).
 *  - `failure-string` v1: lexical matching of plain string literals passed directly to closed, versioned per-language error-returning,
 *    panic and error/warn log calls, plus error-code enum members.
 *
 * Every body goes through its language's offset-preserving lexical scanner first so comments and string interiors are blanked in
 * `scanned.code`: nothing inside a comment or string literal is ever matched as a call or enum, and a call name outside the closed
 * list yields nothing. Pure. */

export type EnvelopeLanguage = keyof typeof ASSERTION_CALL.languages;
export type AssertionMatchRule = (typeof ASSERTION_CALL.matchRules)[number];
export type FailureKind = (typeof FAILURE_STRING.kinds)[number];

export interface RawAssertion {
  readonly call: string;
  readonly matchRule: AssertionMatchRule;
  readonly line: number;
  /** The line's text with its terminator, its leading and trailing spaces and tabs, and on line 1 a leading byte-order mark removed. */
  readonly quote: string;
}

export interface RawFailureString {
  readonly kind: FailureKind;
  readonly call: string;
  readonly message: string;
  readonly line: number;
  /** The line's text with its terminator, its leading and trailing spaces and tabs, and on line 1 a leading byte-order mark removed. */
  readonly quote: string;
}

export type RecognizedAssertions =
  | { readonly ok: true; readonly assertions: readonly RawAssertion[] }
  | { readonly ok: false; readonly parseFault: 'unterminated' };

export type RecognizedFailureStrings =
  | { readonly ok: true; readonly failures: readonly RawFailureString[] }
  | { readonly ok: false; readonly parseFault: 'unterminated' };

/** Every pattern the recognizers run, published for auditing and specification parity. */
export const ENVELOPE_PATTERNS = {
  /** C/C++ project-macro `*assert*` call-name rule (case-insensitive substring `assert`). */
  assertName: /assert/i,
  /** Python formatted-string prefix (`f` / `F`), whose runtime value is not a literal. */
  pythonFormatted: /^[A-Za-z]*[fF]/u,
  /** Error-code enum type name: ends with Error/Err/Errno/Fault/Failure (optionally + Code/Kind/Type/Status and plural s) or holds word ERR/ERROR/ERRNO. */
  errorEnumName: /(?:Error|Err|Errno|Fault|Failure)(?:Code|Kind|Type|Status)?s?$|(?:^|_)ERR(?:OR|NO)?(?:_|$)/,
  /** C preprocessor macro definition line, excluded from call recognition. */
  cMacroDefine: /^[ \t]*#[ \t]*define\b/u,
  /** Python Enum base-class check. */
  pythonEnumBase: /\b(?:Enum|IntEnum|StrEnum|Flag|IntFlag)\b/u,
} as const;

const NOT_CODE_LANGUAGES: ReadonlySet<string> = new Set(ENTRY_POINT.notCode);
const CHAR_LITERAL_LANGUAGES: ReadonlySet<EnvelopeLanguage> = new Set(['c', 'go', 'java']);
const C_CALL_PRECEDING_WORDS: ReadonlySet<string> = new Set([
  'return', 'else', 'do', 'throw', 'case', 'sizeof', 'co_return', 'co_yield', 'co_await',
]);
const DECLARATION_WORDS: ReadonlySet<string> = new Set([
  'def', 'function', 'func', 'fn', 'fun', 'class', 'struct', 'enum', 'interface', 'type', 'trait', 'protocol',
  'void', 'int', 'bool', 'char', 'long', 'short', 'double', 'float', 'size_t', 'ssize_t', 'unsigned', 'signed',
  'const', 'static', 'inline', 'extern', 'virtual', 'override', 'public', 'private', 'protected', 'internal', 'typedef',
]);
const CALL_ARG_SCAN_LIMIT = 4_096;

/** The supported language for a path by its basename's extension (case-insensitive), or undefined where it is none. A basename equal to its extension is none. */
export function envelopeLanguageOf(path: string): EnvelopeLanguage | undefined {
  const base = path.slice(path.lastIndexOf('/') + 1);
  const lower = base.toLowerCase();
  for (const [language, spec] of Object.entries(ASSERTION_CALL.languages) as [EnvelopeLanguage, { readonly extensions: readonly string[] }][]) {
    if (spec.extensions.some((ext) => lower.endsWith(ext) && lower.length > ext.length)) return language;
  }
  return undefined;
}

/** Where a path is a recognized programming language (per `language-by-extension`, excluding non-code data/doc formats) with no call-name
 * list in version 1, returns that language's display name; otherwise undefined. */
export function unsupportedCodeLanguageOf(path: string): string | undefined {
  if (envelopeLanguageOf(path) !== undefined) return undefined;
  const base = path.slice(path.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  if (dot <= 0) return undefined;
  const ext = base.slice(dot).toLowerCase();
  const language = LANGUAGE_BY_EXTENSION.table[ext];
  if (language === undefined || NOT_CODE_LANGUAGES.has(language)) return undefined;
  return language;
}

// ---- Offset-preserving lexical scanners for Rust, Kotlin, Swift and C# ----

const blank = (text: string): string => text.replace(/[^\r\n]/g, ' ');

function plainValue(inner: string, forbidDollar = false): string | null {
  if (/[\r\n]/u.test(inner)) return null;
  if (forbidDollar && /(?<!\\)\$(?:[A-Za-z_\{])/u.test(inner)) return null;
  let out = '';
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i]!;
    if (c !== '\\') { out += c; continue; }
    const next = inner[i + 1];
    if (next === '\\' || next === '\'' || next === '"' || next === '`') { out += next; i++; continue; }
    return null;
  }
  return out;
}

function closeQuoted(text: string, from: number, quote: string, singleLine: boolean): number {
  for (let i = from; i < text.length; i++) {
    const c = text[i]!;
    if (c === '\\') { i++; continue; }
    if (singleLine && (c === '\n' || c === '\r')) return -1;
    if (text.startsWith(quote, i)) return i;
  }
  return -1;
}

function nestedBlockCommentEnd(text: string, from: number): number {
  let depth = 1;
  for (let i = from; i < text.length - 1; i++) {
    if (text[i] === '/' && text[i + 1] === '*') { depth++; i++; }
    else if (text[i] === '*' && text[i + 1] === '/') { if (--depth === 0) return i + 2; i++; }
  }
  return -1;
}

/** Rust char literal end (index of closing `'`), or -1 when `'` opens a lifetime/label rather than a character literal. */
function rustCharEnd(text: string, at: number): number {
  if (at + 1 >= text.length) return -1;
  const next = text[at + 1]!;
  if (next === '\n' || next === '\r' || next === '\'') return -1;
  if (next === '\\') {
    if (at + 2 >= text.length || text[at + 2] === '\n' || text[at + 2] === '\r') return -1;
    for (let i = at + 3; i < text.length && i <= at + 16; i++) {
      const c = text[i]!;
      if (c === '\n' || c === '\r') return -1;
      if (c === '\'') return i;
    }
    return -1;
  }
  return text[at + 2] === '\'' ? at + 2 : -1;
}

function scanRust(text: string): Scanned {
  const parts: string[] = [];
  const strings: StringToken[] = [];
  let codeStart = 0;
  const flush = (to: number): void => { if (to > codeStart) parts.push(text.slice(codeStart, to)); };
  let i = 0;
  while (i < text.length) {
    const c = text[i]!;
    const next = text[i + 1];
    if (c === '/' && next === '/') {
      flush(i);
      let end = i;
      while (end < text.length && text[end] !== '\n' && text[end] !== '\r') end++;
      parts.push(blank(text.slice(i, end)));
      i = codeStart = end;
      continue;
    }
    if (c === '/' && next === '*') {
      flush(i);
      const end = nestedBlockCommentEnd(text, i + 2);
      if (end < 0) return { ok: false, fault: 'unterminated' };
      parts.push(blank(text.slice(i, end)));
      i = codeStart = end;
      continue;
    }
    const prevWord = i > 0 && /[A-Za-z0-9_]/u.test(text[i - 1]!);
    if (!prevWord && (c === 'r' || ((c === 'b' || c === 'c') && next === 'r'))) {
      const rAt = c === 'r' ? i : i + 1;
      let hashes = 0;
      while (text[rAt + 1 + hashes] === '#') hashes++;
      if (text[rAt + 1 + hashes] === '"') {
        const openEnd = rAt + 2 + hashes;
        const closeSeq = `"${'#'.repeat(hashes)}`;
        const end = text.indexOf(closeSeq, openEnd);
        if (end < 0) return { ok: false, fault: 'unterminated' };
        flush(i);
        const open = text.slice(i, openEnd);
        const inner = text.slice(openEnd, end);
        parts.push(open + blank(inner) + closeSeq);
        strings.push({ start: i, end: end + closeSeq.length, value: /[\r\n]/u.test(inner) ? null : inner });
        i = codeStart = end + closeSeq.length;
        continue;
      }
    }
    if (!prevWord && (c === 'b' || c === 'c') && next === '"') {
      flush(i);
      const end = closeQuoted(text, i + 2, '"', false);
      if (end < 0) return { ok: false, fault: 'unterminated' };
      const inner = text.slice(i + 2, end);
      parts.push(`${c}"${blank(inner)}"`);
      strings.push({ start: i, end: end + 1, value: plainValue(inner) });
      i = codeStart = end + 1;
      continue;
    }
    if (c === '"') {
      flush(i);
      const end = closeQuoted(text, i + 1, '"', false);
      if (end < 0) return { ok: false, fault: 'unterminated' };
      const inner = text.slice(i + 1, end);
      parts.push(`"${blank(inner)}"`);
      strings.push({ start: i, end: end + 1, value: plainValue(inner) });
      i = codeStart = end + 1;
      continue;
    }
    if (c === '\'') {
      const end = rustCharEnd(text, i);
      if (end > 0) {
        flush(i);
        const inner = text.slice(i + 1, end);
        parts.push(`'${blank(inner)}'`);
        i = codeStart = end + 1;
        continue;
      }
    }
    i++;
  }
  flush(text.length);
  return { ok: true, code: parts.join(''), strings, comments: [] };
}

function kotlinInterpEnd(text: string, from: number): number {
  let depth = 1;
  for (let i = from; i < text.length; i++) {
    const c = text[i]!;
    const next = text[i + 1];
    if (c === '{') depth++;
    else if (c === '}') { if (--depth === 0) return i + 1; }
    else if (c === '/' && next === '/') { while (i < text.length && text[i] !== '\n' && text[i] !== '\r') i++; }
    else if (c === '/' && next === '*') { const end = nestedBlockCommentEnd(text, i + 2); if (end < 0) return -1; i = end - 1; }
    else if (text.startsWith('"""', i)) { const end = kotlinRawStringEnd(text, i + 3); if (end < 0) return -1; i = end + 2; }
    else if (c === '"') { const end = kotlinQuotedStringEnd(text, i + 1); if (end < 0) return -1; i = end; }
    else if (c === '\'') { const end = closeQuoted(text, i + 1, '\'', true); if (end < 0) return -1; i = end; }
  }
  return -1;
}

function kotlinQuotedStringEnd(text: string, from: number): number {
  for (let i = from; i < text.length; i++) {
    const c = text[i]!;
    if (c === '\\') { i++; continue; }
    if (c === '\n' || c === '\r') return -1;
    if (c === '$' && text[i + 1] === '{') {
      const end = kotlinInterpEnd(text, i + 2);
      if (end < 0) return -1;
      i = end - 1;
      continue;
    }
    if (c === '"') return i;
  }
  return -1;
}

function kotlinRawStringEnd(text: string, from: number): number {
  for (let i = from; i < text.length; i++) {
    if (text[i] === '$' && text[i + 1] === '{') {
      const end = kotlinInterpEnd(text, i + 2);
      if (end < 0) return -1;
      i = end - 1;
      continue;
    }
    if (text.startsWith('"""', i)) return i;
  }
  return -1;
}

function scanKotlin(text: string): Scanned {
  const parts: string[] = [];
  const strings: StringToken[] = [];
  let codeStart = 0;
  const flush = (to: number): void => { if (to > codeStart) parts.push(text.slice(codeStart, to)); };
  let i = 0;
  while (i < text.length) {
    const c = text[i]!;
    const next = text[i + 1];
    if (c === '/' && next === '/') {
      flush(i);
      let end = i;
      while (end < text.length && text[end] !== '\n' && text[end] !== '\r') end++;
      parts.push(blank(text.slice(i, end)));
      i = codeStart = end;
      continue;
    }
    if (c === '/' && next === '*') {
      flush(i);
      const end = nestedBlockCommentEnd(text, i + 2);
      if (end < 0) return { ok: false, fault: 'unterminated' };
      parts.push(blank(text.slice(i, end)));
      i = codeStart = end;
      continue;
    }
    if (text.startsWith('"""', i)) {
      flush(i);
      const end = kotlinRawStringEnd(text, i + 3);
      if (end < 0) return { ok: false, fault: 'unterminated' };
      const inner = text.slice(i + 3, end);
      parts.push(`"""${blank(inner)}"""`);
      const hasInterp = /\$(?:[A-Za-z_\{])/u.test(inner);
      strings.push({ start: i, end: end + 3, value: /[\r\n]/u.test(inner) || hasInterp ? null : inner });
      i = codeStart = end + 3;
      continue;
    }
    if (c === '"' || c === '\'') {
      flush(i);
      const end = c === '"' ? kotlinQuotedStringEnd(text, i + 1) : closeQuoted(text, i + 1, c, true);
      if (end < 0) return { ok: false, fault: 'unterminated' };
      const inner = text.slice(i + 1, end);
      parts.push(c + blank(inner) + c);
      if (c === '"') strings.push({ start: i, end: end + 1, value: plainValue(inner, true) });
      i = codeStart = end + 1;
      continue;
    }
    i++;
  }
  flush(text.length);
  return { ok: true, code: parts.join(''), strings, comments: [] };
}

function swiftInterpEnd(text: string, from: number): number {
  let depth = 1;
  for (let i = from; i < text.length; i++) {
    const c = text[i]!;
    const next = text[i + 1];
    if (c === '(') depth++;
    else if (c === ')') { if (--depth === 0) return i + 1; }
    else if (c === '/' && next === '/') { while (i < text.length && text[i] !== '\n' && text[i] !== '\r') i++; }
    else if (c === '/' && next === '*') { const end = nestedBlockCommentEnd(text, i + 2); if (end < 0) return -1; i = end - 1; }
    else if (text.startsWith('"""', i)) { const end = swiftStringEnd(text, i + 3, '"""', false); if (end < 0) return -1; i = end + 2; }
    else if (c === '"') { const end = swiftStringEnd(text, i + 1, '"', true); if (end < 0) return -1; i = end; }
  }
  return -1;
}

function swiftStringEnd(text: string, from: number, quote: string, singleLine: boolean): number {
  for (let i = from; i < text.length; i++) {
    const c = text[i]!;
    if (c === '\\') {
      if (text[i + 1] === '(') {
        const end = swiftInterpEnd(text, i + 2);
        if (end < 0) return -1;
        i = end - 1;
        continue;
      }
      i++;
      continue;
    }
    if (singleLine && (c === '\n' || c === '\r')) return -1;
    if (text.startsWith(quote, i)) return i;
  }
  return -1;
}

function scanSwift(text: string): Scanned {
  const parts: string[] = [];
  const strings: StringToken[] = [];
  let codeStart = 0;
  const flush = (to: number): void => { if (to > codeStart) parts.push(text.slice(codeStart, to)); };
  let i = 0;
  while (i < text.length) {
    const c = text[i]!;
    const next = text[i + 1];
    if (c === '/' && next === '/') {
      flush(i);
      let end = i;
      while (end < text.length && text[end] !== '\n' && text[end] !== '\r') end++;
      parts.push(blank(text.slice(i, end)));
      i = codeStart = end;
      continue;
    }
    if (c === '/' && next === '*') {
      flush(i);
      const end = nestedBlockCommentEnd(text, i + 2);
      if (end < 0) return { ok: false, fault: 'unterminated' };
      parts.push(blank(text.slice(i, end)));
      i = codeStart = end;
      continue;
    }
    if (text.startsWith('"""', i)) {
      flush(i);
      const end = swiftStringEnd(text, i + 3, '"""', false);
      if (end < 0) return { ok: false, fault: 'unterminated' };
      const inner = text.slice(i + 3, end);
      parts.push(`"""${blank(inner)}"""`);
      strings.push({ start: i, end: end + 3, value: plainValue(inner) });
      i = codeStart = end + 3;
      continue;
    }
    if (c === '"') {
      flush(i);
      const end = swiftStringEnd(text, i + 1, '"', true);
      if (end < 0) return { ok: false, fault: 'unterminated' };
      const inner = text.slice(i + 1, end);
      parts.push(`"${blank(inner)}"`);
      strings.push({ start: i, end: end + 1, value: plainValue(inner) });
      i = codeStart = end + 1;
      continue;
    }
    i++;
  }
  flush(text.length);
  return { ok: true, code: parts.join(''), strings, comments: [] };
}

function csharpInterpEnd(text: string, from: number): number {
  let depth = 1;
  for (let i = from; i < text.length; i++) {
    const c = text[i]!;
    const next = text[i + 1];
    if (c === '{') depth++;
    else if (c === '}') { if (--depth === 0) return i + 1; }
    else if (c === '/' && next === '/') { while (i < text.length && text[i] !== '\n' && text[i] !== '\r') i++; }
    else if (c === '/' && next === '*') { const end = text.indexOf('*/', i + 2); if (end < 0) return -1; i = end + 1; }
    else if (text.startsWith('$@"', i) || text.startsWith('@$"', i)) {
      const end = csharpVerbatimEnd(text, i + 3, true);
      if (end < 0) return -1;
      i = end;
    } else if (text.startsWith('@"', i)) {
      const end = csharpVerbatimEnd(text, i + 2, false);
      if (end < 0) return -1;
      i = end;
    } else if (c === '$' && next === '"') {
      const end = csharpInterpStringEnd(text, i + 2);
      if (end < 0) return -1;
      i = end;
    } else if (c === '"' || c === '\'') {
      const end = closeQuoted(text, i + 1, c, true);
      if (end < 0) return -1;
      i = end;
    }
  }
  return -1;
}

function csharpInterpStringEnd(text: string, from: number): number {
  for (let i = from; i < text.length; i++) {
    const c = text[i]!;
    if (c === '\\') { i++; continue; }
    if (c === '\n' || c === '\r') return -1;
    if (c === '{') {
      if (text[i + 1] === '{') { i++; continue; }
      const end = csharpInterpEnd(text, i + 1);
      if (end < 0) return -1;
      i = end - 1;
      continue;
    }
    if (c === '"') return i;
  }
  return -1;
}

function csharpVerbatimEnd(text: string, openEnd: number, interpolated: boolean): number {
  for (let j = openEnd; j < text.length; j++) {
    if (interpolated && text[j] === '{') {
      if (text[j + 1] === '{') { j++; continue; }
      const end = csharpInterpEnd(text, j + 1);
      if (end < 0) return -1;
      j = end - 1;
      continue;
    }
    if (text[j] === '"') {
      if (text[j + 1] === '"') { j++; continue; }
      return j;
    }
  }
  return -1;
}

function scanCSharp(text: string): Scanned {
  const parts: string[] = [];
  const strings: StringToken[] = [];
  let codeStart = 0;
  const flush = (to: number): void => { if (to > codeStart) parts.push(text.slice(codeStart, to)); };
  let i = 0;
  while (i < text.length) {
    const c = text[i]!;
    const next = text[i + 1];
    if (c === '/' && next === '/') {
      flush(i);
      let end = i;
      while (end < text.length && text[end] !== '\n' && text[end] !== '\r') end++;
      parts.push(blank(text.slice(i, end)));
      i = codeStart = end;
      continue;
    }
    if (c === '/' && next === '*') {
      flush(i);
      const end = text.indexOf('*/', i + 2);
      if (end < 0) return { ok: false, fault: 'unterminated' };
      parts.push(blank(text.slice(i, end + 2)));
      i = codeStart = end + 2;
      continue;
    }
    const verbatim = text.startsWith('$@"', i) ? '$@' : text.startsWith('@$"', i) ? '@$' : text.startsWith('@"', i) ? '@' : undefined;
    if (verbatim !== undefined) {
      flush(i);
      const openEnd = i + verbatim.length + 1;
      const end = csharpVerbatimEnd(text, openEnd, verbatim.includes('$'));
      if (end < 0) return { ok: false, fault: 'unterminated' };
      const inner = text.slice(openEnd, end);
      parts.push(`${verbatim}"${blank(inner)}"`);
      const value = verbatim.includes('$') || /[\r\n]/u.test(inner) ? null : inner.replaceAll('""', '"');
      strings.push({ start: i, end: end + 1, value });
      i = codeStart = end + 1;
      continue;
    }
    if (c === '$' && next === '"') {
      flush(i);
      const end = csharpInterpStringEnd(text, i + 2);
      if (end < 0) return { ok: false, fault: 'unterminated' };
      const inner = text.slice(i + 2, end);
      parts.push(`$"${blank(inner)}"`);
      strings.push({ start: i, end: end + 1, value: null });
      i = codeStart = end + 1;
      continue;
    }
    if (c === '"' || c === '\'') {
      flush(i);
      const end = closeQuoted(text, i + 1, c, true);
      if (end < 0) return { ok: false, fault: 'unterminated' };
      const inner = text.slice(i + 1, end);
      parts.push(c + blank(inner) + c);
      if (c === '"') strings.push({ start: i, end: end + 1, value: plainValue(inner) });
      i = codeStart = end + 1;
      continue;
    }
    i++;
  }
  flush(text.length);
  return { ok: true, code: parts.join(''), strings, comments: [] };
}

function scanSource(text: string, language: EnvelopeLanguage): Scanned {
  switch (language) {
    case 'python': return scanPython(text);
    case 'javascript': return scanCLike(text, { javascript: true });
    case 'go': return scanCLike(text, { go: true });
    case 'java': return scanCLike(text, { java: true });
    case 'c': return scanCLike(text, {});
    case 'rust': return scanRust(text);
    case 'kotlin': return scanKotlin(text);
    case 'swift': return scanSwift(text);
    case 'csharp': return scanCSharp(text);
  }
}

// ---- Shared line & offset utilities ----

interface Lines { readonly starts: readonly number[]; readonly text: string }

function lineOf(starts: readonly number[], offset: number): number {
  let lo = 0, hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid]! <= offset) lo = mid; else hi = mid - 1;
  }
  return lo;
}

const lineText = (lines: Lines, index: number, source: string = lines.text): string =>
  source.slice(index === 0 && lines.text.startsWith('\uFEFF') ? 1 : lines.starts[index]!, index + 1 < lines.starts.length ? lines.starts[index + 1]! : lines.text.length).replace(/(?:\r\n|\r|\n)$/u, '');
const quoteOf = (lines: Lines, index: number): string => lineText(lines, index).replace(/^[ \t]+|[ \t]+$/gu, '');

const escapeRegex = (literal: string): string => literal.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

/** Whether `matchStart` sits in a declaration or C `#define` (including backslash-continued lines) rather than a call site. */
function isDeclarationContext(code: string, starts: readonly number[], matchStart: number, language: EnvelopeLanguage): boolean {
  const idx = lineOf(starts, matchStart);
  const lineStart = starts[idx]!;
  const before = code.slice(lineStart, matchStart);
  if (language === 'c') {
    let cur = idx;
    while (cur > 0) {
      const prevEnd = starts[cur]!;
      const prevLine = code.slice(starts[cur - 1]!, prevEnd).replace(/(?:\r\n|\r|\n)$/u, '');
      if (!/\\[ \t]*$/u.test(prevLine)) break;
      cur--;
    }
    const headEnd = cur + 1 < starts.length ? starts[cur + 1]! : code.length;
    const headLine = cur === idx ? before : code.slice(starts[cur]!, headEnd);
    if (ENVELOPE_PATTERNS.cMacroDefine.test(headLine)) return true;
  }
  const trimmed = before.replace(/[ \t]+$/u, '');
  if (trimmed === '') return false;
  if (language === 'c' && (trimmed.endsWith('*') || /(?<!&)&$/u.test(trimmed))) return true;
  const prevWord = /([A-Za-z_][A-Za-z0-9_]*)$/u.exec(trimmed)?.[1];
  if (prevWord === undefined) return false;
  if (language === 'c') return !C_CALL_PRECEDING_WORDS.has(prevWord);
  return DECLARATION_WORDS.has(prevWord);
}

/** Find matching closing delimiter for `(`, `[`, or `{` at `openPos` in `code`; -1 if unmatched within `limit`. */
function findClosingDelimiter(code: string, openPos: number, limit: number): number {
  const max = Math.min(code.length, openPos + limit);
  let depth = 0;
  for (let i = openPos; i < max; i++) {
    const c = code[i]!;
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') {
      if (--depth === 0) return i;
    }
  }
  return -1;
}

// ---- (1) Assertion-call recognizer (`assertion-call` v1) ----

interface AssertionHit { readonly start: number; readonly end: number; readonly call: string; readonly matchRule: AssertionMatchRule }

/** Every assertion call or statement one source body writes, in offset order. */
export function recognizeAssertions(text: string, language: EnvelopeLanguage): RecognizedAssertions {
  const scanned = scanSource(text, language);
  if (!scanned.ok) return { ok: false, parseFault: scanned.fault };
  const starts = lineStarts(text);
  const lines: Lines = { starts, text };
  const spec = ASSERTION_CALL.languages[language];
  const code = scanned.code;
  const hits: AssertionHit[] = [];
  const addHit = (start: number, end: number, call: string, matchRule: AssertionMatchRule): void => {
    if (hits.some((h) => start < h.end && h.start < end)) return;
    hits.push({ start, end, call, matchRule });
  };

  // 1. Qualified member calls (e.g. `console.assert(`, `Debug.Assert(`, `Objects.requireNonNull(`).
  if (spec.memberCalls.length > 0) {
    const alt = spec.memberCalls.map(escapeRegex).join('|');
    const re = new RegExp(`(?<![A-Za-z0-9_$])(?<call>${alt})[ \\t]*\\(`, 'gu');
    for (const m of code.matchAll(re)) {
      const start = m.index;
      if (isDeclarationContext(code, starts, start, language)) continue;
      addHit(start, start + m.groups!['call']!.length, m.groups!['call']!, 'closed-list');
    }
  }

  // 2. Rust assertion macros (e.g. `debug_assert!(`, `assert_eq![`).
  if (spec.macros.length > 0) {
    const alt = spec.macros.map(escapeRegex).join('|');
    const re = new RegExp(`(?<![A-Za-z0-9_.$])(?<call>${alt})[ \\t]*[\\(\\[\\{]`, 'gu');
    for (const m of code.matchAll(re)) {
      const start = m.index;
      if (isDeclarationContext(code, starts, start, language)) continue;
      addHit(start, start + m.groups!['call']!.length, m.groups!['call']!, 'closed-list');
    }
  }

  // 3. Bare closed-list function calls (e.g. `invariant(`, `precondition(`, `require(`, `assert(`).
  if (spec.calls.length > 0) {
    const alt = spec.calls.map(escapeRegex).join('|');
    const re = new RegExp(`(?<![A-Za-z0-9_.$:>])(?<call>${alt})[ \\t]*\\(`, 'gu');
    for (const m of code.matchAll(re)) {
      const start = m.index;
      if (isDeclarationContext(code, starts, start, language)) continue;
      addHit(start, start + m.groups!['call']!.length, m.groups!['call']!, 'closed-list');
    }
  }

  // 4. Keyword assertion statements (`assert` in Python and Java).
  if (spec.keywords.length > 0) {
    const alt = spec.keywords.map(escapeRegex).join('|');
    const re = new RegExp(`(?<![A-Za-z0-9_.$:>])(?<call>${alt})(?=[ \\t]*\\(|[ \\t]+[^\\s=:])`, 'gu');
    for (const m of code.matchAll(re)) {
      const start = m.index;
      if (isDeclarationContext(code, starts, start, language)) continue;
      addHit(start, start + m.groups!['call']!.length, m.groups!['call']!, 'closed-list');
    }
  }

  // 5. Explicit closed `*assert*` project-macro rule (C/C++ only in version 1).
  if (spec.allowAssertPattern) {
    const re = /(?<![A-Za-z0-9_.$:>])(?<call>[A-Za-z_][A-Za-z0-9_]*)[ \t]*\(/gu;
    for (const m of code.matchAll(re)) {
      const call = m.groups!['call']!;
      if (!ENVELOPE_PATTERNS.assertName.test(call)) continue;
      const start = m.index;
      if (isDeclarationContext(code, starts, start, language)) continue;
      addHit(start, start + call.length, call, 'assert-name-pattern');
    }
  }

  hits.sort((a, b) => a.start - b.start || a.end - b.end);
  const assertions: RawAssertion[] = hits.map((hit) => {
    const idx = lineOf(starts, hit.start);
    return { call: hit.call, matchRule: hit.matchRule, line: idx + 1, quote: quoteOf(lines, idx) };
  });
  return { ok: true, assertions };
}

// ---- (2) Failure-string recognizer (`failure-string` v1) ----

interface FailureHit { readonly offset: number; readonly kind: FailureKind; readonly call: string; readonly message: string; readonly line: number; readonly quote: string }

/** First plain non-empty top-level string literal inside a call's delimiter span `( ... )`. */
function firstTopLevelString(
  text: string, code: string, strings: readonly StringToken[], openPos: number, closePos: number, language: EnvelopeLanguage,
): StringToken | undefined {
  // Binary search first string token with start > openPos.
  let lo = 0, hi = strings.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (strings[mid]!.start <= openPos) lo = mid + 1; else hi = mid;
  }
  let scanAt = openPos + 1;
  let depth = 0;
  for (let idx = lo; idx < strings.length; idx++) {
    const token = strings[idx]!;
    if (token.end > closePos) break;
    for (; scanAt < token.start; scanAt++) {
      const c = code[scanAt]!;
      if (c === '(' || c === '[' || c === '{') depth++;
      else if (c === ')' || c === ']' || c === '}') depth--;
    }
    if (depth !== 0) continue;
    if (token.value === null || token.value.length === 0) continue;
    if (CHAR_LITERAL_LANGUAGES.has(language) && text[token.start] === '\'') continue;
    if (language === 'python' && ENVELOPE_PATTERNS.pythonFormatted.test(text.slice(token.start, token.end))) continue;
    return token;
  }
  return undefined;
}

/** First plain non-empty string literal inside `[from, to)` at any depth (used for enum member values like `NOT_FOUND("not found")`). */
function firstPlainStringInSpan(
  text: string, strings: readonly StringToken[], from: number, to: number, language: EnvelopeLanguage,
): StringToken | undefined {
  let lo = 0, hi = strings.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (strings[mid]!.start < from) lo = mid + 1; else hi = mid;
  }
  for (let idx = lo; idx < strings.length; idx++) {
    const token = strings[idx]!;
    if (token.start >= to) break;
    if (token.end > to) continue;
    if (token.value === null || token.value.length === 0) continue;
    if (CHAR_LITERAL_LANGUAGES.has(language) && text[token.start] === '\'') continue;
    if (language === 'python' && ENVELOPE_PATTERNS.pythonFormatted.test(text.slice(token.start, token.end))) continue;
    return token;
  }
  return undefined;
}

/** Split `[from, to)` in `code` by top-level `,`, stopping at top-level `;` when `stopAtSemicolon` is true. */
function splitTopLevelMembers(code: string, from: number, to: number, stopAtSemicolon: boolean): { readonly start: number; readonly end: number }[] {
  const segments: { readonly start: number; readonly end: number }[] = [];
  let depth = 0;
  let segStart = from;
  for (let i = from; i < to; i++) {
    const c = code[i]!;
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') { if (depth > 0) depth--; }
    else if (depth === 0 && stopAtSemicolon && c === ';') {
      segments.push({ start: segStart, end: i });
      return segments;
    } else if (depth === 0 && c === ',') {
      segments.push({ start: segStart, end: i });
      segStart = i + 1;
    }
  }
  if (segStart < to) segments.push({ start: segStart, end: to });
  return segments;
}

/** Strip leading attributes/annotations (`#[...]`, `[...]`, `@Ident(...)`) before an enum member identifier. */
function memberIdentifierOffset(code: string, from: number, to: number): { readonly name: string; readonly offset: number } | undefined {
  let i = from;
  while (i < to) {
    while (i < to && /\s/u.test(code[i]!)) i++;
    if (i >= to) return undefined;
    if (code[i] === '#' && code[i + 1] === '[') {
      const close = findClosingDelimiter(code, i + 1, to - i);
      if (close < 0) return undefined;
      i = close + 1;
      continue;
    }
    if (code[i] === '[') {
      const close = findClosingDelimiter(code, i, to - i);
      if (close < 0) return undefined;
      i = close + 1;
      continue;
    }
    if (code[i] === '@') {
      i++;
      while (i < to && /[A-Za-z0-9_.]/u.test(code[i]!)) i++;
      while (i < to && (code[i] === ' ' || code[i] === '\t')) i++;
      if (code[i] === '(') {
        const close = findClosingDelimiter(code, i, to - i);
        if (close < 0) return undefined;
        i = close + 1;
      }
      continue;
    }
    break;
  }
  const m = /^[A-Za-z_][A-Za-z0-9_]*/u.exec(code.slice(i, to));
  return m === null ? undefined : { name: m[0], offset: i };
}

function collectErrorEnums(text: string, code: string, strings: readonly StringToken[], lines: Lines, language: EnvelopeLanguage, out: FailureHit[]): void {
  const starts = lines.starts;
  if (language === 'python') {
    const classRe = /^(?:\uFEFF)?(?<indent>[ \t]*)class[ \t]+(?<name>[A-Za-z_][A-Za-z0-9_]*)[ \t]*\((?<bases>[^)\r\n]*)\)[ \t]*:/gmu;
    for (const m of code.matchAll(classRe)) {
      const enumName = m.groups!['name']!;
      if (!ENVELOPE_PATTERNS.errorEnumName.test(enumName) || !ENVELOPE_PATTERNS.pythonEnumBase.test(m.groups!['bases']!)) continue;
      const baseIndent = m.groups!['indent']!.length;
      const headerLine = lineOf(starts, m.index);
      let memberIndent: number | null = null;
      for (let idx = headerLine + 1; idx < starts.length; idx++) {
        const rawCodeLine = lineText(lines, idx, code);
        if (/^[ \t]*$/u.test(rawCodeLine)) continue;
        const indent = /^[ \t]*/u.exec(rawCodeLine)![0].length;
        if (indent <= baseIndent) break;
        if (memberIndent === null) memberIndent = indent;
        if (indent !== memberIndent) continue;
        const assign = /^[ \t]*(?<member>[A-Za-z_][A-Za-z0-9_]*)[ \t]*=(?!=)[ \t]*(?<rhs>.*)$/u.exec(rawCodeLine);
        if (assign === null) continue;
        const member = assign.groups!['member']!;
        if (member.startsWith('__') && member.endsWith('__')) continue;
        const lineStart = idx === 0 && text.startsWith('\uFEFF') ? 1 : starts[idx]!;
        const lineEnd = idx + 1 < starts.length ? starts[idx + 1]! : text.length;
        const str = firstPlainStringInSpan(text, strings, lineStart, lineEnd, language);
        const message = str === undefined ? member : `${member}: ${str.value}`;
        out.push({ offset: lineStart + indent, kind: 'error-enum', call: enumName, message, line: idx + 1, quote: quoteOf(lines, idx) });
      }
    }
    return;
  }

  if (language === 'go') {
    const constRe = /(?<![A-Za-z0-9_])const[ \t]*\(/gu;
    for (const m of code.matchAll(constRe)) {
      const openPos = m.index + m[0].length - 1;
      const closePos = findClosingDelimiter(code, openPos, code.length - openPos);
      if (closePos < 0) continue;
      const startLine = lineOf(starts, openPos);
      const endLine = lineOf(starts, closePos);
      let activeType: string | null = null;
      for (let idx = startLine + 1; idx < endLine; idx++) {
        const rawCodeLine = lineText(lines, idx, code);
        if (/^[ \t]*$/u.test(rawCodeLine)) continue;
        const typed = /^[ \t]*(?<member>[A-Za-z_][A-Za-z0-9_]*)[ \t]+(?<type>[A-Za-z_][A-Za-z0-9_]*)[ \t]*=/u.exec(rawCodeLine);
        if (typed !== null) {
          activeType = typed.groups!['type']!;
          const member = typed.groups!['member']!;
          if (member === '_' || !ENVELOPE_PATTERNS.errorEnumName.test(activeType)) continue;
          const lineStart = starts[idx]!;
          const lineEnd = idx + 1 < starts.length ? starts[idx + 1]! : text.length;
          const str = firstPlainStringInSpan(text, strings, lineStart, lineEnd, language);
          out.push({ offset: lineStart, kind: 'error-enum', call: activeType, message: str === undefined ? member : `${member}: ${str.value}`, line: idx + 1, quote: quoteOf(lines, idx) });
          continue;
        }
        if (rawCodeLine.includes('=')) { activeType = null; continue; }
        const bare = /^[ \t]*(?<member>[A-Za-z_][A-Za-z0-9_]*)[ \t]*$/u.exec(rawCodeLine);
        if (bare !== null && activeType !== null && ENVELOPE_PATTERNS.errorEnumName.test(activeType)) {
          const member = bare.groups!['member']!;
          if (member === '_') continue;
          out.push({ offset: starts[idx]!, kind: 'error-enum', call: activeType, message: member, line: idx + 1, quote: quoteOf(lines, idx) });
        }
      }
    }
    return;
  }

  // Brace-delimited enums: TS/JS, Java, C/C++, Rust, Kotlin, Swift, C#.
  const enumHeaders: { readonly name: string; readonly openPos: number; readonly closePos: number }[] = [];
  const addBraceEnum = (name: string, openPos: number): void => {
    if (!ENVELOPE_PATTERNS.errorEnumName.test(name)) return;
    const closePos = findClosingDelimiter(code, openPos, code.length - openPos);
    if (closePos < 0) return;
    if (enumHeaders.some((e) => e.openPos === openPos)) return;
    enumHeaders.push({ name, openPos, closePos });
  };

  if (language === 'c') {
    const typedefRe = /(?<![A-Za-z0-9_])typedef[ \t]+enum(?:[ \t]+(?<tag>[A-Za-z_][A-Za-z0-9_]*))?[ \t\r\n]*\{/gu;
    for (const m of code.matchAll(typedefRe)) {
      const openPos = m.index + m[0].length - 1;
      const closePos = findClosingDelimiter(code, openPos, code.length - openPos);
      if (closePos < 0) continue;
      const after = /^[ \t]*(?<alias>[A-Za-z_][A-Za-z0-9_]*)[ \t]*;/u.exec(code.slice(closePos + 1, closePos + 128));
      const enumName = after?.groups?.['alias'] ?? m.groups!['tag'];
      if (enumName !== undefined) addBraceEnum(enumName, openPos);
    }
    const namedRe = /(?<![A-Za-z0-9_])enum[ \t]+(?:(?:class|struct)[ \t]+)?(?<name>[A-Za-z_][A-Za-z0-9_]*)(?:[ \t]*:[ \t]*[A-Za-z_][A-Za-z0-9_:\s]*)?[ \t\r\n]*\{/gu;
    for (const m of code.matchAll(namedRe)) addBraceEnum(m.groups!['name']!, m.index + m[0].length - 1);
  } else if (language === 'kotlin') {
    const re = /(?<![A-Za-z0-9_])enum[ \t]+class[ \t]+(?<name>[A-Za-z_][A-Za-z0-9_]*)[^{;]*\{/gu;
    for (const m of code.matchAll(re)) addBraceEnum(m.groups!['name']!, m.index + m[0].length - 1);
  } else {
    const re = /(?<![A-Za-z0-9_])enum[ \t]+(?<name>[A-Za-z_][A-Za-z0-9_]*)[^{;]*\{/gu;
    for (const m of code.matchAll(re)) addBraceEnum(m.groups!['name']!, m.index + m[0].length - 1);
  }

  for (const { name: enumName, openPos, closePos } of enumHeaders) {
    if (language === 'swift') {
      const startLine = lineOf(starts, openPos);
      const endLine = lineOf(starts, closePos);
      let depth = 0;
      for (let idx = startLine; idx <= endLine; idx++) {
        const lineStart = idx === startLine ? openPos + 1 : starts[idx]!;
        const lineEnd = idx === endLine ? closePos : (idx + 1 < starts.length ? starts[idx + 1]! : text.length);
        const slice = code.slice(lineStart, lineEnd);
        if (depth === 0) {
          const caseMatch = /^[ \t]*(?:indirect[ \t]+)?case[ \t]+(?<rest>.+)$/u.exec(slice.replace(/(?:\r\n|\r|\n)$/u, ''));
          if (caseMatch !== null) {
            const restStart = lineStart + caseMatch[0].length - caseMatch.groups!['rest']!.length;
            for (const seg of splitTopLevelMembers(code, restStart, lineEnd, false)) {
              const ident = memberIdentifierOffset(code, seg.start, seg.end);
              if (ident === undefined) continue;
              const str = firstPlainStringInSpan(text, strings, ident.offset + ident.name.length, seg.end, language);
              out.push({ offset: ident.offset, kind: 'error-enum', call: enumName, message: str === undefined ? ident.name : `${ident.name}: ${str.value}`, line: idx + 1, quote: quoteOf(lines, idx) });
            }
          }
        }
        for (let k = lineStart; k < lineEnd; k++) {
          if (code[k] === '{') depth++;
          else if (code[k] === '}' && depth > 0) depth--;
        }
      }
      continue;
    }

    const stopAtSemicolon = language === 'java' || language === 'kotlin';
    for (const seg of splitTopLevelMembers(code, openPos + 1, closePos, stopAtSemicolon)) {
      const ident = memberIdentifierOffset(code, seg.start, seg.end);
      if (ident === undefined) continue;
      const idx = lineOf(starts, ident.offset);
      const str = firstPlainStringInSpan(text, strings, ident.offset + ident.name.length, seg.end, language);
      const message = str === undefined ? ident.name : `${ident.name}: ${str.value}`;
      out.push({ offset: ident.offset, kind: 'error-enum', call: enumName, message, line: idx + 1, quote: quoteOf(lines, idx) });
    }
  }
}

/** Every failure-string literal and error-code enum member one source body writes, in offset order. */
export function recognizeFailureStrings(text: string, language: EnvelopeLanguage): RecognizedFailureStrings {
  const scanned = scanSource(text, language);
  if (!scanned.ok) return { ok: false, parseFault: scanned.fault };
  const starts = lineStarts(text);
  const lines: Lines = { starts, text };
  const spec = FAILURE_STRING.languages[language];
  const code = scanned.code;
  const hits: FailureHit[] = [];
  const callKinds: readonly ('error' | 'panic' | 'log')[] = ['error', 'panic', 'log'];
  const matchedCallStarts = new Set<number>();

  for (const kind of callKinds) {
    const names: readonly string[] = spec[kind];
    if (names.length === 0) continue;
    const qualified = names.filter((n) => n.includes('.') || n.includes('::'));
    const bare = names.filter((n) => !n.includes('.') && !n.includes('::'));
    const patterns: RegExp[] = [];
    if (qualified.length > 0) {
      const alt = qualified.map(escapeRegex).join('|');
      patterns.push(new RegExp(`(?<![A-Za-z0-9_$])(?<call>${alt})[ \\t]*(?<open>[\\(\\[\\{])`, 'gu'));
    }
    if (bare.length > 0) {
      const alt = bare.map(escapeRegex).join('|');
      patterns.push(new RegExp(`(?<![A-Za-z0-9_.$:>])(?<call>${alt})[ \\t]*(?<open>[\\(\\[\\{])`, 'gu'));
    }
    for (const re of patterns) {
      for (const m of code.matchAll(re)) {
        const call = m.groups!['call']!;
        const open = m.groups!['open']!;
        // Only Rust macros ending in `!` accept `[` or `{` as call delimiters; ordinary calls require `(`.
        if (open !== '(' && !call.endsWith('!')) continue;
        const start = m.index;
        if (matchedCallStarts.has(start) || isDeclarationContext(code, starts, start, language)) continue;
        const openPos = start + m[0].length - 1;
        const closePos = findClosingDelimiter(code, openPos, CALL_ARG_SCAN_LIMIT);
        if (closePos < 0) continue;
        const str = firstTopLevelString(text, code, scanned.strings, openPos, closePos, language);
        if (str === undefined || str.value === null) continue;
        matchedCallStarts.add(start);
        const idx = lineOf(starts, str.start);
        hits.push({ offset: start, kind, call, message: str.value, line: idx + 1, quote: quoteOf(lines, idx) });
      }
    }
  }

  collectErrorEnums(text, code, scanned.strings, lines, language, hits);

  hits.sort((a, b) => a.line - b.line || a.offset - b.offset);
  return {
    ok: true,
    failures: hits.map(({ kind, call, message, line, quote }) => ({ kind, call, message, line, quote })),
  };
}
