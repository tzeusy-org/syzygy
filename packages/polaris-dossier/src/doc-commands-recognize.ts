import { isFencedAt, recognizeCodeContexts, spanRangesWithin } from '@syzygy/three-surface-poc-core/screening';
import { DOC_COMMAND_FLAG, ENTRY_POINT, LANGUAGE_BY_EXTENSION } from './derive-rules.js';
import { classifyDocValue } from './doc-config-recognize.js';
import { LIMIT_PATTERNS, type ValueType } from './limits-recognize.js';
import { MANIFEST_VALUE_LIMIT } from './manifest-facts.js';
import { scanCLike, scanPython, type Scanned, type StringToken } from './test-names-lexer.js';

/** The CLI command and flag recognizer (syzygy-5dhm.121, pursuit move R24 slice 3), version 1:
 *  - Document side (`recognizeDocCommandsAndFlags`): reads documented CLI commands/subcommands and `--flag` / `-f` options lexically
 *    from Markdown pipe tables, inline default/command cues, and inline code spans outside fenced code, using the PWB-REQ-006
 *    `recognizeCodeContexts` recognizer (never the mask).
 *  - Code side (`recognizeCodeCommandsAndFlags`): harvests observed CLI command and flag definitions lexically from admitted source
 *    files of closed languages (`javascript`, `python`, `go`, `rust`) after blanking comments and string interiors via offset-preserving
 *    scanners.
 * Pure, deterministic, linear-time patterns. Every pattern is exported in `DOC_COMMAND_PATTERNS`. */

export type CliKind = (typeof DOC_COMMAND_FLAG.kinds)[number];
export type CliWritten = (typeof DOC_COMMAND_FLAG.written)[number];
export type CliLanguage = keyof typeof DOC_COMMAND_FLAG.languages;

export interface DocCliCandidate {
  readonly kind: CliKind;
  /** Canonical name: `--flag`, `-f`, or `subcommand`. */
  readonly name: string;
  readonly rawValue: string | null;
  readonly valueType: ValueType | null;
  readonly written: CliWritten;
  readonly line: number;
  readonly quote: string;
  readonly quoteExcerpt: boolean;
  readonly offset: number;
}

export type RecognizedDocCli =
  | {
      readonly ok: true;
      readonly candidates: readonly DocCliCandidate[];
      /** Every flag and command-shaped token mentioned outside fenced code in this document, for bidirectional `code-only` detection. */
      readonly mentionedNames: readonly string[];
      readonly tableRowsNotChecked: number;
      readonly inlineCuesNotChecked: number;
    }
  | { readonly ok: false; readonly parseFault: string };

export interface RawCodeCli {
  readonly kind: CliKind;
  readonly name: string;
  readonly language: CliLanguage;
  readonly value: string | null;
  readonly valueType: ValueType | null;
  readonly hasNonLiteralDefault: boolean;
  readonly line: number;
  readonly quote: string;
}

export type RecognizedCodeCli =
  | { readonly ok: true; readonly items: readonly RawCodeCli[] }
  | { readonly ok: false; readonly parseFault: 'unterminated' };

const LONG_FLAG_FORM = /^--[A-Za-z][A-Za-z0-9_-]*$/;
const SHORT_FLAG_FORM = /^-[A-Za-z]$/;
const COMMAND_NAME_FORM = /^[a-z][a-z0-9_-]{1,63}$/;
const TOOL_NAME_FORM = /^[a-z][a-z0-9_.-]{0,63}$/;
const TABLE_DELIMITER = /^:?-{3,}:?$/;
const TABLE_FLAG_HEADER = /^(?:flag|flags|option|options|switch|switches|argument|arguments|cli[ \t]+flags?|cli[ \t]+options?)$/i;
const TABLE_COMMAND_HEADER = /^(?:command|commands|subcommand|subcommands)$/i;
const TABLE_DEFAULT_HEADER = /^default(?:[ \t]+value)?s?$/i;
const EMPTY_DEFAULT = /^(?:|-|\u2013|\u2014)$/;
const INLINE_DEFAULT_CUE = /(?:\([ \t]*(?:defaults[ \t]+to|default(?:[ \t]+value)?(?:[ \t]*[:=]|[ \t]+is)?)|(?<![A-Za-z0-9_])(?:defaults[ \t]+to|default(?:[ \t]+value)?(?:[ \t]*[:=]|[ \t]+is)))[ \t]+/gi;
const EXPLICIT_CUE_SEP = /(?:[:=]|\b(?:to|is))[ \t]+$/i;
const SENTENCE_BREAK = /[.!?](?:[ \t]|$)|;[ \t]/;
const INLINE_COMMAND_BEFORE = /\b(?:sub)?command[ \t]+$/i;
const INLINE_COMMAND_AFTER = /^[ \t]+(?:sub)?command\b/i;
const LONG_FLAG_TOKEN = /(?<![A-Za-z0-9_-])--[A-Za-z][A-Za-z0-9_-]*(?![A-Za-z0-9_-])/g;
const SHORT_FLAG_TOKEN = /(?<![A-Za-z0-9_-])-[A-Za-z](?![A-Za-z0-9_-])/g;
const COMMAND_WORD_TOKEN = /(?<![A-Za-z0-9_-])[a-z][a-z0-9_-]{1,63}(?![A-Za-z0-9_-])/g;
const CODE_BOOLEAN = /^(?:true|false|True|False)$/;
const CODE_NULL = /^(?:null|nil|None)$/;
const PYTHON_FORMATTED = /^[A-Za-z]*[fF]/;

/** Every expression this recognizer runs, exported for verbatim publication in the specification. */
export const DOC_COMMAND_PATTERNS = {
  LONG_FLAG_FORM,
  SHORT_FLAG_FORM,
  COMMAND_NAME_FORM,
  TOOL_NAME_FORM,
  TABLE_DELIMITER,
  TABLE_FLAG_HEADER,
  TABLE_COMMAND_HEADER,
  TABLE_DEFAULT_HEADER,
  EMPTY_DEFAULT,
  INLINE_DEFAULT_CUE,
  EXPLICIT_CUE_SEP,
  SENTENCE_BREAK,
  INLINE_COMMAND_BEFORE,
  INLINE_COMMAND_AFTER,
  LONG_FLAG_TOKEN,
  SHORT_FLAG_TOKEN,
  COMMAND_WORD_TOKEN,
  CODE_BOOLEAN,
  CODE_NULL,
  PYTHON_FORMATTED,
} as const;

const NOT_CODE_LANGUAGES: ReadonlySet<string> = new Set(ENTRY_POINT.notCode);
const QUOTE_LIMIT = MANIFEST_VALUE_LIMIT;
const EXCERPT_BEFORE = 64;
const CALL_SCAN_LIMIT = 4_096;

/** Supported CLI harvest language for a path by basename extension (case-insensitive), or undefined. */
export function cliLanguageOf(path: string): CliLanguage | undefined {
  const base = path.slice(path.lastIndexOf('/') + 1).toLowerCase();
  for (const [language, extensions] of Object.entries(DOC_COMMAND_FLAG.languages) as [CliLanguage, readonly string[]][]) {
    if (extensions.some((ext) => base.endsWith(ext) && base.length > ext.length)) return language;
  }
  return undefined;
}

/** Whether a path is a programming-language file (per `language-by-extension`, excluding data/doc formats) not supported by `doc-command-flag` v1. */
export function unsupportedCliLanguageOf(path: string): string | undefined {
  if (cliLanguageOf(path) !== undefined) return undefined;
  const base = path.slice(path.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  if (dot <= 0) return undefined;
  const ext = base.slice(dot).toLowerCase();
  const language = LANGUAGE_BY_EXTENSION.table[ext];
  if (language === undefined || NOT_CODE_LANGUAGES.has(language)) return undefined;
  return language;
}

/** The offset each line starts at, ending lines at CRLF, CR or LF. */
function lineStarts(text: string): number[] {
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c === 0x0d && text.charCodeAt(i + 1) === 0x0a) { i++; starts.push(i + 1); } else if (c === 0x0d || c === 0x0a) starts.push(i + 1);
  }
  return starts;
}

function makeLineHelpers(text: string) {
  const starts = lineStarts(text);
  const lineStartOf = (lineIdx: number): number => (lineIdx === 0 && text.startsWith('\uFEFF') ? 1 : starts[lineIdx]!);
  const lineEndOf = (lineIdx: number): number => {
    const rawEnd = lineIdx + 1 < starts.length ? starts[lineIdx + 1]! : text.length;
    if (rawEnd >= 2 && text.charCodeAt(rawEnd - 2) === 0x0d && text.charCodeAt(rawEnd - 1) === 0x0a) return rawEnd - 2;
    if (rawEnd >= 1 && (text.charCodeAt(rawEnd - 1) === 0x0d || text.charCodeAt(rawEnd - 1) === 0x0a)) return rawEnd - 1;
    return rawEnd;
  };
  const lineIndexOf = (offset: number): number => {
    let lo = 0, hi = starts.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid]! <= offset) lo = mid; else hi = mid - 1; }
    return lo;
  };
  const lineCache = new Map<number, { readonly from: number; readonly lead: number; readonly quote: string }>();
  const lineOf = (offset: number): { readonly line: number; readonly quote: string; readonly quoteExcerpt: boolean } => {
    const lo = lineIndexOf(offset);
    let cached = lineCache.get(lo);
    if (cached === undefined) {
      const from = lineStartOf(lo);
      const raw = text.slice(from, lineEndOf(lo));
      const lead = raw.length - raw.replace(/^[ \t]+/u, '').length;
      const quote = raw.replace(/^[ \t]+|[ \t]+$/gu, '');
      cached = { from, lead, quote };
      lineCache.set(lo, cached);
    }
    const { from, lead, quote } = cached;
    if (quote.length <= QUOTE_LIMIT) return { line: lo + 1, quote, quoteExcerpt: false };
    const column = offset - from - lead;
    let start = Math.max(0, Math.min(column - EXCERPT_BEFORE, quote.length - QUOTE_LIMIT));
    let end = start + QUOTE_LIMIT;
    if (start > 0 && (quote.charCodeAt(start) & 0xfc00) === 0xdc00) start++;
    if (end < quote.length && (quote.charCodeAt(end - 1) & 0xfc00) === 0xd800) end--;
    return { line: lo + 1, quote: quote.slice(start, end), quoteExcerpt: true };
  };
  return { starts, lineStartOf, lineEndOf, lineIndexOf, lineOf };
}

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

/** Unwrap every matched Markdown inline code span within a table cell or spec string in linear time. */
function unwrapCodeSpans(raw: string): string {
  const t = raw.trim();
  if (!t.includes('`')) return t;
  const unmatchedRuns = new Set<number>();
  let out = '';
  let i = 0;
  while (i < t.length) {
    if (t[i] !== '`') { out += t[i]!; i++; continue; }
    let run = 0;
    while (i + run < t.length && t[i + run] === '`') run++;
    const delim = '`'.repeat(run);
    if (unmatchedRuns.has(run)) { out += delim; i += run; continue; }
    let close = i + run;
    let found = -1;
    while (close < t.length) {
      if (t[close] === '`') {
        let cRun = 0;
        while (close + cRun < t.length && t[close + cRun] === '`') cRun++;
        if (cRun === run) { found = close; break; }
        close += cRun;
      } else {
        close++;
      }
    }
    if (found < 0) { unmatchedRuns.add(run); out += delim; i += run; continue; }
    let inner = t.slice(i + run, found);
    if (inner.length >= 2 && inner.startsWith(' ') && inner.endsWith(' ') && inner.trim() !== '') inner = inner.slice(1, -1);
    out += inner;
    i = found + run;
  }
  return out.trim();
}

/** Split a Markdown pipe-table row respecting inline code spans and escaped pipes. */
function splitTableRow(line: string): string[] | null {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return null;
  const cells: string[] = [];
  let cur = '';
  let inCode = 0;
  let foundPipe = false;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i]!;
    if (ch === '\\' && inCode === 0 && trimmed[i + 1] === '|') { cur += '|'; i++; continue; }
    if (ch === '`') {
      let run = 0;
      while (i + run < trimmed.length && trimmed[i + run] === '`') run++;
      if (inCode === 0) inCode = run;
      else if (inCode === run) inCode = 0;
      cur += '`'.repeat(run);
      i += run - 1;
      continue;
    }
    if (ch === '|' && inCode === 0) { foundPipe = true; cells.push(cur); cur = ''; continue; }
    cur += ch;
  }
  if (!foundPipe) return null;
  cells.push(cur);
  if (trimmed.startsWith('|')) cells.shift();
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) cells.pop();
  return cells.length >= 2 ? cells : null;
}

/** Extract canonical `--flag` / `-f` names from a flag specification string (e.g. `-p, --port <n>`, `--port=8080`, `--foo/--no-foo`, or `` `-p`, `--port` ``). */
export function parseFlagSpec(raw: string): string[] {
  const cleaned = unwrapCodeSpans(raw);
  if (cleaned === '') return [];
  const out: string[] = [];
  const seen = new Set<string>();
  // Split on commas or slashes or whitespace; strip trailing `=...` or `<...>` / `[...]` placeholders on each piece.
  for (const part of cleaned.split(/[\s,/]+/)) {
    if (!part.startsWith('-')) continue;
    const eq = part.indexOf('=');
    const bare = eq >= 0 ? part.slice(0, eq) : part;
    if ((LONG_FLAG_FORM.test(bare) || SHORT_FLAG_FORM.test(bare)) && !seen.has(bare)) {
      seen.add(bare);
      out.push(bare);
    }
  }
  return out;
}

/** Parse a command cell from a Commands table (e.g. `serve`, `tool serve [options]`, or `` `tool` `serve` ``). Returns canonical subcommand name or null. */
function parseCommandCell(raw: string): string | null {
  const cleaned = unwrapCodeSpans(raw);
  if (cleaned === '') return null;
  const words = cleaned.split(/[ \t]+/).filter((w) => w.length > 0 && !w.startsWith('<') && !w.startsWith('[') && !w.startsWith('-'));
  if (words.length === 1 && COMMAND_NAME_FORM.test(words[0]!)) return words[0]!;
  if (words.length === 2 && TOOL_NAME_FORM.test(words[0]!) && COMMAND_NAME_FORM.test(words[1]!)) return words[1]!;
  return null;
}

/** Extract raw default value after an inline default cue within `[valStart, lineEnd)`. */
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
  const scanLimit = Math.min(lineEnd, pos + QUOTE_LIMIT + 64);

  if (inParen) {
    let i = pos;
    let parenDepth = 0;
    while (i < scanLimit) {
      const span = spanByStart.get(i);
      if (span !== undefined && span.end <= scanLimit) { i = span.end; continue; }
      const ch = text[i]!;
      if (ch === '"' || ch === '\'') {
        i++;
        while (i < scanLimit && text[i] !== ch) { if (text[i] === '\\') i++; i++; }
        if (i < scanLimit) i++;
        continue;
      }
      if (ch === '(') { parenDepth++; i++; continue; }
      if (ch === ')') {
        if (parenDepth > 0) { parenDepth--; i++; continue; }
        const inner = text.slice(pos, i).trim();
        if (inner === '') return null;
        const whole = spanByStart.get(pos);
        if (whole !== undefined && whole.end === pos + inner.length) return { rawValue: whole.content, endOffset: i + 1, fromCodeSpan: true };
        return { rawValue: inner, endOffset: i + 1, fromCodeSpan: false };
      }
      i++;
    }
    return null;
  }

  const span = spanByStart.get(pos);
  if (span !== undefined && span.end <= lineEnd) return { rawValue: span.content, endOffset: span.end, fromCodeSpan: true };

  const first = text[pos]!;
  if (first === '"' || first === '\'') {
    let i = pos + 1;
    while (i < scanLimit && text[i] !== first) { if (text[i] === '\\') i++; i++; }
    if (i < scanLimit) return { rawValue: text.slice(pos, i + 1), endOffset: i + 1, fromCodeSpan: false };
    return null;
  }

  let end = pos;
  while (end < scanLimit) {
    const ch = text[end]!;
    if (ch === ',' || ch === ';' || ch === ')') break;
    if (ch === '.' && (end + 1 >= lineEnd || text[end + 1] === ' ' || text[end + 1] === '\t')) break;
    end++;
  }
  if (end === scanLimit && scanLimit < lineEnd) return null;
  const raw = text.slice(pos, end).trim();
  return raw === '' ? null : { rawValue: raw, endOffset: end, fromCodeSpan: false };
}

/** Recognize documented CLI commands and flags (and stated flag defaults) in one Markdown body. */
export function recognizeDocCommandsAndFlags(text: string): RecognizedDocCli {
  const recognition = recognizeCodeContexts(text);
  if (recognition.malformed !== undefined) return { ok: false, parseFault: recognition.malformed.reason };

  const { starts, lineStartOf, lineEndOf, lineIndexOf, lineOf } = makeLineHelpers(text);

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
    for (const flag of parseFlagSpec(content)) mentioned.add(flag);
  }

  // Collect all flag and command-shaped tokens outside fenced code so prose mentions prevent false `code-only` rows.
  for (let li = 0; li < starts.length; li++) {
    const from = lineStartOf(li);
    if (isFencedAt(recognition, from)) continue;
    const lineStr = text.slice(from, lineEndOf(li));
    for (const m of lineStr.matchAll(LONG_FLAG_TOKEN)) mentioned.add(m[0]);
    for (const m of lineStr.matchAll(SHORT_FLAG_TOKEN)) mentioned.add(m[0]);
    for (const m of lineStr.matchAll(COMMAND_WORD_TOKEN)) mentioned.add(m[0]);
  }

  const candidates: DocCliCandidate[] = [];
  const tableLines = new Set<number>();
  const consumedSpanStarts = new Set<number>();
  let tableRowsNotChecked = 0;
  let inlineCuesNotChecked = 0;

  // Form 1: Markdown pipe tables with a Flag/Option column or a Command/Subcommand column (plus optional Default column).
  for (let li = 0; li + 1 < starts.length; li++) {
    const hStart = lineStartOf(li);
    const dStart = lineStartOf(li + 1);
    if (isFencedAt(recognition, hStart) || isFencedAt(recognition, dStart)) continue;
    const header = splitTableRow(text.slice(hStart, lineEndOf(li)));
    if (header === null) continue;
    const delim = splitTableRow(text.slice(dStart, lineEndOf(li + 1)));
    if (delim === null || delim.length !== header.length || !delim.every((c) => TABLE_DELIMITER.test(c.trim()))) continue;

    const flagCols = header.flatMap((c, idx) => (TABLE_FLAG_HEADER.test(c.trim()) ? [idx] : []));
    const cmdCols = header.flatMap((c, idx) => (TABLE_COMMAND_HEADER.test(c.trim()) ? [idx] : []));
    const defCols = header.flatMap((c, idx) => (TABLE_DEFAULT_HEADER.test(c.trim()) ? [idx] : []));
    const isFlagTable = flagCols.length === 1 && cmdCols.length === 0;
    const isCmdTable = cmdCols.length === 1 && flagCols.length === 0;
    if (!isFlagTable && !isCmdTable) continue;
    if (defCols.length > 1) continue;
    const keyCol = isFlagTable ? flagCols[0]! : cmdCols[0]!;
    const defCol = defCols.length === 1 && defCols[0] !== keyCol ? defCols[0]! : null;

    tableLines.add(li);
    tableLines.add(li + 1);

    let rowIdx = li + 2;
    for (; rowIdx < starts.length; rowIdx++) {
      const rStart = lineStartOf(rowIdx);
      if (isFencedAt(recognition, rStart)) break;
      const lineStr = text.slice(rStart, lineEndOf(rowIdx));
      if (lineStr.trim() === '') break;
      const cells = splitTableRow(lineStr);
      const needCol = defCol === null ? keyCol : Math.max(keyCol, defCol);
      if (cells === null || cells.length <= needCol) break;
      tableLines.add(rowIdx);

      const rawDef = defCol === null ? '' : unwrapCodeSpan(cells[defCol]!);
      const hasDef = defCol !== null && !EMPTY_DEFAULT.test(rawDef);
      const valueType = hasDef ? classifyDocValue(rawDef) : null;

      if (isFlagTable) {
        const keyCell = unwrapCodeSpan(cells[keyCol]!);
        const flags = parseFlagSpec(keyCell);
        if (flags.length === 0) {
          // A table titled `Option` may hold config keys rather than `--flags`; count unchecked and skip cleanly.
          tableRowsNotChecked++;
          continue;
        }
        for (const flag of flags) {
          const offset = rStart + Math.max(0, lineStr.indexOf(flag));
          const at = lineOf(offset);
          mentioned.add(flag);
          candidates.push({
            kind: 'flag',
            name: flag,
            rawValue: hasDef ? rawDef : null,
            valueType,
            written: 'table',
            offset,
            ...at,
          });
        }
      } else {
        const cmd = parseCommandCell(cells[keyCol]!);
        if (cmd === null) {
          tableRowsNotChecked++;
          continue;
        }
        const offset = rStart + Math.max(0, lineStr.indexOf(cmd));
        const at = lineOf(offset);
        mentioned.add(cmd);
        candidates.push({
          kind: 'command',
          name: cmd,
          rawValue: null,
          valueType: null,
          written: 'table',
          offset,
          ...at,
        });
      }
    }
    li = rowIdx - 1;
  }

  // Form 2: Inline default cues paired with a preceding flag code span, and explicit inline `command`/`subcommand` cues.
  for (let li = 0; li < starts.length; li++) {
    if (tableLines.has(li)) continue;
    const from = lineStartOf(li);
    if (isFencedAt(recognition, from)) continue;
    const to = lineEndOf(li);
    const lineStr = text.slice(from, to);
    const lineSpans = spansByLine.get(li);
    if (lineSpans === undefined || lineSpans.length === 0) continue;

    // 2a: Inline default cues for flags.
    let lastConsumedCueEnd = from;
    let spanCursor = 0;
    let lastFlagOwner: { readonly start: number; readonly end: number; readonly content: string; readonly flags: readonly string[] } | undefined;
    let breakCheckedTo = from;
    let ownerHasSentenceBreak = false;
    for (const m of lineStr.matchAll(INLINE_DEFAULT_CUE)) {
      const cueStart = from + m.index;
      const cueEnd = cueStart + m[0].length;
      if (cueStart < lastConsumedCueEnd) continue;
      if (spanRangesWithin(recognition, cueStart, cueEnd).length > 0) continue;

      while (spanCursor < lineSpans.length && lineSpans[spanCursor]!.end <= cueStart) {
        const s = lineSpans[spanCursor]!;
        spanCursor++;
        if (s.start >= lastConsumedCueEnd) {
          const flags = parseFlagSpec(s.content);
          if (flags.length > 0) {
            lastFlagOwner = { ...s, flags };
            breakCheckedTo = s.end;
            ownerHasSentenceBreak = false;
          }
        }
      }
      const owner = lastFlagOwner !== undefined && lastFlagOwner.start >= lastConsumedCueEnd ? lastFlagOwner : undefined;
      if (owner === undefined) continue;
      if (!ownerHasSentenceBreak && cueStart > breakCheckedTo) {
        const windowStart = Math.max(owner.end, breakCheckedTo - 1);
        if (SENTENCE_BREAK.test(text.slice(windowStart, cueStart))) ownerHasSentenceBreak = true;
        breakCheckedTo = cueStart;
      }
      if (ownerHasSentenceBreak) { inlineCuesNotChecked++; continue; }

      const inParen = m[0].startsWith('(');
      const extracted = extractInlineValue(text, cueEnd, to, inParen, spanByStart);
      if (extracted === null || EMPTY_DEFAULT.test(extracted.rawValue)) { inlineCuesNotChecked++; continue; }
      const valueType = classifyDocValue(extracted.rawValue);
      if (inParen && !EXPLICIT_CUE_SEP.test(m[0]) && !extracted.fromCodeSpan && (valueType === null || valueType === 'text')) {
        inlineCuesNotChecked++;
        continue;
      }

      consumedSpanStarts.add(owner.start);
      const at = lineOf(owner.start);
      for (const flag of owner.flags) {
        mentioned.add(flag);
        candidates.push({
          kind: 'flag',
          name: flag,
          rawValue: extracted.rawValue,
          valueType,
          written: 'inline',
          offset: owner.start,
          ...at,
        });
      }
      lastConsumedCueEnd = extracted.endOffset;
    }

    // 2b: Explicit prose command cues (`command \`foo\`` / `subcommand \`foo\`` / `\`foo\` subcommand`).
    for (const s of lineSpans) {
      if (consumedSpanStarts.has(s.start)) continue;
      if (!COMMAND_NAME_FORM.test(s.content)) continue;
      const before = text.slice(Math.max(from, s.start - 64), s.start);
      const after = text.slice(s.end, Math.min(to, s.end + 64));
      if (INLINE_COMMAND_BEFORE.test(before) || INLINE_COMMAND_AFTER.test(after)) {
        consumedSpanStarts.add(s.start);
        const at = lineOf(s.start);
        mentioned.add(s.content);
        candidates.push({
          kind: 'command',
          name: s.content,
          rawValue: null,
          valueType: null,
          written: 'inline',
          offset: s.start,
          ...at,
        });
      }
    }

    // Form 3: Remaining standalone inline code spans naming flags (`--flag`, `-f`, `--port <n>`, `--port=8080`) or `$ tool <cmd> [--flag]`.
    for (const s of lineSpans) {
      if (consumedSpanStarts.has(s.start)) continue;
      const trimmed = s.content.trim();
      if (trimmed.startsWith('$ ')) {
        const tokens = trimmed.slice(2).trim().split(/[ \t]+/).filter((t) => t.length > 0);
        const at = lineOf(s.start);
        if (tokens.length >= 2 && TOOL_NAME_FORM.test(tokens[0]!) && COMMAND_NAME_FORM.test(tokens[1]!)) {
          mentioned.add(tokens[1]!);
          candidates.push({ kind: 'command', name: tokens[1]!, rawValue: null, valueType: null, written: 'code-span', offset: s.start, ...at });
        }
        for (let ti = 1; ti < tokens.length; ti++) {
          for (const flag of parseFlagSpec(tokens[ti]!)) {
            mentioned.add(flag);
            candidates.push({ kind: 'flag', name: flag, rawValue: null, valueType: null, written: 'code-span', offset: s.start + ti, ...at });
          }
        }
        continue;
      }
      if (!trimmed.startsWith('-')) continue;
      const flags = parseFlagSpec(trimmed);
      if (flags.length === 0) continue;
      // Reject prose-like multi-word spans that happen to start with a dash unless every non-flag token is a placeholder or comma/slash list.
      const tokens = trimmed.split(/[\s,/]+/).filter((t) => t.length > 0);
      const validSpec = tokens.every((t) =>
        LONG_FLAG_FORM.test(t.split('=')[0]!)
        || SHORT_FLAG_FORM.test(t.split('=')[0]!)
        || /^<[^<>]+>$/.test(t)
        || /^\[[^\[\]]+\]$/.test(t));
      if (!validSpec) continue;
      const at = lineOf(s.start);
      for (const flag of flags) {
        mentioned.add(flag);
        candidates.push({ kind: 'flag', name: flag, rawValue: null, valueType: null, written: 'code-span', offset: s.start, ...at });
      }
    }
  }

  candidates.sort((a, b) => a.offset - b.offset || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return {
    ok: true,
    candidates,
    mentionedNames: [...mentioned].sort(),
    tableRowsNotChecked,
    inlineCuesNotChecked,
  };
}

// ---- Code-side offset-preserving lexical harvesting (JS/TS, Python, Go, Rust) ----

const blank = (text: string): string => text.replace(/[^\r\n]/g, ' ');

function nestedBlockCommentEnd(text: string, from: number): number {
  let depth = 1;
  for (let i = from; i < text.length - 1; i++) {
    if (text[i] === '/' && text[i + 1] === '*') { depth++; i++; }
    else if (text[i] === '*' && text[i + 1] === '/') { if (--depth === 0) return i + 2; i++; }
  }
  return -1;
}

function closeQuoted(text: string, from: number, quote: string, singleLine: boolean): number {
  for (let i = from; i < text.length; i++) {
    const c = text[i]!;
    if (c === '\\') { i++; continue; }
    if (singleLine && (c === '\n' || c === '\r')) return -1;
    if (text[i] === quote) return i;
  }
  return -1;
}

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

function unescapePlain(inner: string): string | null {
  if (/[\r\n]/u.test(inner)) return null;
  let out = '';
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i]!;
    if (c !== '\\') { out += c; continue; }
    const next = inner[i + 1];
    if (next === '\\' || next === '\'' || next === '"') { out += next; i++; continue; }
    return null;
  }
  return out;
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
        const inner = text.slice(openEnd, end);
        parts.push(text.slice(i, openEnd) + blank(inner) + closeSeq);
        strings.push({ start: i, end: end + closeSeq.length, value: /[\r\n]/u.test(inner) ? null : inner });
        i = codeStart = end + closeSeq.length;
        continue;
      }
    }
    if (c === '"') {
      flush(i);
      const end = closeQuoted(text, i + 1, '"', false);
      if (end < 0) return { ok: false, fault: 'unterminated' };
      const inner = text.slice(i + 1, end);
      parts.push(`"${blank(inner)}"`);
      strings.push({ start: i, end: end + 1, value: unescapePlain(inner) });
      i = codeStart = end + 1;
      continue;
    }
    if (c === '\'') {
      const end = rustCharEnd(text, i);
      if (end > i) {
        flush(i);
        const inner = text.slice(i + 1, end);
        parts.push(`'${blank(inner)}'`);
        strings.push({ start: i, end: end + 1, value: unescapePlain(inner) });
        i = codeStart = end + 1;
        continue;
      }
    }
    i++;
  }
  flush(text.length);
  return { ok: true, code: parts.join(''), strings, comments: [] };
}

function scanCode(text: string, language: CliLanguage): Scanned {
  if (language === 'python') return scanPython(text);
  if (language === 'javascript') return scanCLike(text, { javascript: true });
  if (language === 'go') return scanCLike(text, { go: true });
  return scanRust(text);
}

interface Slice { readonly start: number; readonly end: number }

/** Find matching closing delimiter for `open` at `openIdx` in `code`, bounded by `CALL_SCAN_LIMIT`. */
function matchClose(code: string, openIdx: number, open: string, close: string): number {
  let depth = 0;
  const limit = Math.min(code.length, openIdx + CALL_SCAN_LIMIT);
  for (let i = openIdx; i < limit; i++) {
    const ch = code[i]!;
    if (ch === open) depth++;
    else if (ch === close) { if (--depth === 0) return i; }
  }
  return -1;
}

/** Split top-level comma-separated slices inside `[innerStart, innerEnd)` of `code` (respecting `()`, `[]`, `{}`). */
function splitTopLevel(code: string, innerStart: number, innerEnd: number): Slice[] {
  const out: Slice[] = [];
  let depthParen = 0, depthBracket = 0, depthBrace = 0;
  let segStart = innerStart;
  for (let i = innerStart; i < innerEnd; i++) {
    const ch = code[i]!;
    if (ch === '(') depthParen++;
    else if (ch === ')') depthParen = Math.max(0, depthParen - 1);
    else if (ch === '[') depthBracket++;
    else if (ch === ']') depthBracket = Math.max(0, depthBracket - 1);
    else if (ch === '{') depthBrace++;
    else if (ch === '}') depthBrace = Math.max(0, depthBrace - 1);
    else if (ch === ',' && depthParen === 0 && depthBracket === 0 && depthBrace === 0) {
      out.push({ start: segStart, end: i });
      segStart = i + 1;
    }
  }
  if (segStart < innerEnd) out.push({ start: segStart, end: innerEnd });
  return out;
}

function trimSlice(text: string, slice: Slice): Slice {
  let s = slice.start, e = slice.end;
  while (s < e && /\s/.test(text[s]!)) s++;
  while (e > s && /\s/.test(text[e - 1]!)) e--;
  return { start: s, end: e };
}

function stringLiteralOf(slice: Slice, text: string, stringAt: ReadonlyMap<number, StringToken>, isPython = false): { readonly raw: string; readonly value: string } | null {
  const t = trimSlice(text, slice);
  if (t.start >= t.end) return null;
  const raw = text.slice(t.start, t.end);
  if (isPython && PYTHON_FORMATTED.test(raw)) return null;
  const tok = stringAt.get(t.start);
  if (tok === undefined || tok.end !== t.end || tok.value === null) return null;
  return { raw, value: tok.value };
}

function literalValueOf(
  slice: Slice,
  text: string,
  stringAt: ReadonlyMap<number, StringToken>,
  isPython = false,
): { readonly value: string | null; readonly valueType: ValueType | null; readonly hasNonLiteralDefault: boolean } {
  const t = trimSlice(text, slice);
  if (t.start >= t.end) return { value: null, valueType: null, hasNonLiteralDefault: false };
  const raw = text.slice(t.start, t.end);
  const str = stringLiteralOf(t, text, stringAt, isPython);
  if (str !== null) return { value: str.raw, valueType: 'string', hasNonLiteralDefault: false };
  if (CODE_NULL.test(raw)) return { value: raw, valueType: 'null', hasNonLiteralDefault: false };
  if (CODE_BOOLEAN.test(raw)) return { value: raw, valueType: 'boolean', hasNonLiteralDefault: false };
  if (LIMIT_PATTERNS.number.test(raw)) {
    return { value: raw, valueType: LIMIT_PATTERNS.decimal.test(raw) ? 'decimal' : 'integer', hasNonLiteralDefault: false };
  }
  return { value: null, valueType: null, hasNonLiteralDefault: true };
}

/** Find a named property value slice (`key: <val>`) at top level inside an object literal `{ ... }` in `code`. */
function objectPropSlice(
  code: string,
  braceOpen: number,
  braceClose: number,
  propName: string,
  stringAt: ReadonlyMap<number, StringToken>,
): Slice | null {
  const entries = splitTopLevel(code, braceOpen + 1, braceClose);
  const identPattern = new RegExp(`^${propName}[ \\t\\r\\n]*:`);
  for (const entry of entries) {
    const trimmed = trimSlice(code, entry);
    if (trimmed.start >= trimmed.end) continue;
    const sub = code.slice(trimmed.start, trimmed.end);
    const idMatch = identPattern.exec(sub);
    if (idMatch !== null) return { start: trimmed.start + idMatch[0].length, end: trimmed.end };
    const tok = stringAt.get(trimmed.start);
    if (tok !== undefined && tok.value === propName && tok.end <= trimmed.end) {
      const colonMatch = /^[ \t\r\n]*:/.exec(code.slice(tok.end, trimmed.end));
      if (colonMatch !== null) return { start: tok.end + colonMatch[0].length, end: trimmed.end };
    }
  }
  return null;
}

const normalizeFlagName = (name: string): string | null => {
  if (LONG_FLAG_FORM.test(name) || SHORT_FLAG_FORM.test(name)) return name;
  if (/^[A-Za-z]$/.test(name)) return `-${name}`;
  if (/^[A-Za-z][A-Za-z0-9_-]*$/.test(name)) return `--${name}`;
  return null;
};

/** Harvest observed CLI commands and flags from one admitted source file. */
export function recognizeCodeCommandsAndFlags(text: string, language: CliLanguage): RecognizedCodeCli {
  const scanned = scanCode(text, language);
  if (!scanned.ok) return { ok: false, parseFault: scanned.fault };

  const { code } = scanned;
  const { lineOf } = makeLineHelpers(text);
  const stringAt = new Map(scanned.strings.map((s) => [s.start, s]));
  const items: RawCodeCli[] = [];

  const emit = (kind: CliKind, name: string, offset: number, val: { readonly value: string | null; readonly valueType: ValueType | null; readonly hasNonLiteralDefault: boolean } = { value: null, valueType: null, hasNonLiteralDefault: false }): void => {
    const at = lineOf(offset);
    items.push({ kind, name, language, value: val.value, valueType: val.valueType, hasNonLiteralDefault: val.hasNonLiteralDefault, line: at.line, quote: at.quote });
  };

  if (language === 'javascript') {
    // 1. `.command('serve ...')`
    for (const m of code.matchAll(/\.command[ \t]*\(/g)) {
      const open = m.index + m[0].length - 1;
      const close = matchClose(code, open, '(', ')');
      if (close < 0) continue;
      const args = splitTopLevel(code, open + 1, close);
      if (args.length === 0) continue;
      const lit = stringLiteralOf(args[0]!, text, stringAt);
      if (lit === null) continue;
      const cmd = lit.value.trim().split(/[ \t]+/)[0] ?? '';
      if (COMMAND_NAME_FORM.test(cmd)) emit('command', cmd, m.index);
    }

    // 2. `.option(...)` / `.requiredOption(...)` (Commander & Yargs)
    for (const m of code.matchAll(/\.(?:requiredOption|option)[ \t]*\(/g)) {
      const open = m.index + m[0].length - 1;
      const close = matchClose(code, open, '(', ')');
      if (close < 0) continue;
      const args = splitTopLevel(code, open + 1, close);
      if (args.length === 0) continue;
      const lit = stringLiteralOf(args[0]!, text, stringAt);
      if (lit === null) continue;
      const arg1 = args[1] !== undefined ? trimSlice(code, args[1]) : null;
      const isYargsObj = arg1 !== null && code[arg1.start] === '{' && code[arg1.end - 1] === '}';
      if (isYargsObj) {
        const flags = parseFlagSpec(lit.value);
        const primary = flags.length > 0 ? flags : (() => { const n = normalizeFlagName(lit.value.trim()); return n === null ? [] : [n]; })();
        const defSlice = objectPropSlice(code, arg1.start, arg1.end - 1, 'default', stringAt);
        const val = defSlice === null ? { value: null, valueType: null, hasNonLiteralDefault: false } : literalValueOf(defSlice, text, stringAt);
        const aliasSlice = objectPropSlice(code, arg1.start, arg1.end - 1, 'alias', stringAt);
        const aliasLit = aliasSlice === null ? null : stringLiteralOf(aliasSlice, text, stringAt);
        const allFlags = [...primary];
        if (aliasLit !== null) {
          const af = normalizeFlagName(aliasLit.value.trim());
          if (af !== null && !allFlags.includes(af)) allFlags.push(af);
        }
        for (const f of allFlags) emit('flag', f, m.index, val);
      } else {
        const flags = parseFlagSpec(lit.value);
        if (flags.length === 0) continue;
        const val = args.length >= 3 ? literalValueOf(args[2]!, text, stringAt) : { value: null, valueType: null, hasNonLiteralDefault: false };
        for (const f of flags) emit('flag', f, m.index, val);
      }
    }

    // 3. `parseArgs({ options: { port: { type: 'string', short: 'p', default: '8080' } } })`
    for (const m of code.matchAll(/\bparseArgs[ \t]*\(/g)) {
      const open = m.index + m[0].length - 1;
      const close = matchClose(code, open, '(', ')');
      if (close < 0) continue;
      const args = splitTopLevel(code, open + 1, close);
      if (args.length === 0) continue;
      const obj = trimSlice(code, args[0]!);
      if (code[obj.start] !== '{' || code[obj.end - 1] !== '}') continue;
      const optsSlice = objectPropSlice(code, obj.start, obj.end - 1, 'options', stringAt);
      if (optsSlice === null) continue;
      const optsObj = trimSlice(code, optsSlice);
      if (code[optsObj.start] !== '{' || code[optsObj.end - 1] !== '}') continue;
      for (const entry of splitTopLevel(code, optsObj.start + 1, optsObj.end - 1)) {
        const trimmed = trimSlice(code, entry);
        if (trimmed.start >= trimmed.end) continue;
        let rawKey: string | null = null;
        let valStart = -1;
        const idMatch = /^(?<ident>[A-Za-z_][A-Za-z0-9_-]*)[ \t\r\n]*:/.exec(code.slice(trimmed.start, trimmed.end));
        if (idMatch !== null) {
          rawKey = idMatch.groups!['ident']!;
          valStart = trimmed.start + idMatch[0].length;
        } else {
          const tok = stringAt.get(trimmed.start);
          if (tok !== undefined && tok.value !== null && /^[A-Za-z][A-Za-z0-9_-]*$/.test(tok.value) && tok.end <= trimmed.end) {
            const colonMatch = /^[ \t\r\n]*:/.exec(code.slice(tok.end, trimmed.end));
            if (colonMatch !== null) {
              rawKey = tok.value;
              valStart = tok.end + colonMatch[0].length;
            }
          }
        }
        if (rawKey === null || valStart < 0) continue;
        const valSlice = trimSlice(code, { start: valStart, end: trimmed.end });
        if (code[valSlice.start] !== '{' || code[valSlice.end - 1] !== '}') continue;
        const flagName = normalizeFlagName(rawKey);
        if (flagName === null) continue;
        const defSlice = objectPropSlice(code, valSlice.start, valSlice.end - 1, 'default', stringAt);
        const val = defSlice === null ? { value: null, valueType: null, hasNonLiteralDefault: false } : literalValueOf(defSlice, text, stringAt);
        emit('flag', flagName, trimmed.start, val);
        const shortSlice = objectPropSlice(code, valSlice.start, valSlice.end - 1, 'short', stringAt);
        const shortLit = shortSlice === null ? null : stringLiteralOf(shortSlice, text, stringAt);
        if (shortLit !== null && /^[A-Za-z]$/.test(shortLit.value)) emit('flag', `-${shortLit.value}`, trimmed.start, val);
      }
    }

    // 4. `case '--flag':` switch-based argv parsing
    for (const m of code.matchAll(/\bcase[ \t]+(?=['"])/g)) {
      const strStart = m.index + m[0].length;
      const tok = stringAt.get(strStart);
      if (tok === undefined || tok.value === null) continue;
      const after = code.slice(tok.end, Math.min(code.length, tok.end + 16));
      if (!/^[ \t]*:/.test(after)) continue;
      if (LONG_FLAG_FORM.test(tok.value) && tok.value.length >= 4) emit('flag', tok.value, m.index);
    }
  } else if (language === 'python') {
    // 1. `.add_argument(...)` / `.option(...)` (argparse & click)
    for (const m of code.matchAll(/\.(?:add_argument|option)[ \t]*\(/g)) {
      const open = m.index + m[0].length - 1;
      const close = matchClose(code, open, '(', ')');
      if (close < 0) continue;
      const args = splitTopLevel(code, open + 1, close);
      const flags: string[] = [];
      let val: { readonly value: string | null; readonly valueType: ValueType | null; readonly hasNonLiteralDefault: boolean } = { value: null, valueType: null, hasNonLiteralDefault: false };
      for (const arg of args) {
        const sub = code.slice(arg.start, arg.end);
        const kw = /^[ \t\r\n]*default[ \t]*=(?!=)/.exec(sub);
        if (kw !== null) {
          val = literalValueOf({ start: arg.start + kw[0].length, end: arg.end }, text, stringAt, true);
          continue;
        }
        const lit = stringLiteralOf(arg, text, stringAt, true);
        if (lit !== null) {
          for (const f of parseFlagSpec(lit.value)) {
            if (!flags.includes(f)) flags.push(f);
          }
        }
      }
      for (const f of flags) emit('flag', f, m.index, val);
    }

    // 2. `.add_parser('serve', ...)` (argparse subparsers)
    for (const m of code.matchAll(/\.add_parser[ \t]*\(/g)) {
      const open = m.index + m[0].length - 1;
      const close = matchClose(code, open, '(', ')');
      if (close < 0) continue;
      const args = splitTopLevel(code, open + 1, close);
      if (args.length === 0) continue;
      const lit = stringLiteralOf(args[0]!, text, stringAt, true);
      if (lit !== null && COMMAND_NAME_FORM.test(lit.value)) emit('command', lit.value, m.index);
    }

    // 3. `@cli.command('serve')` or `@cli.command()\ndef serve():` (click)
    for (const m of code.matchAll(/@[A-Za-z_][A-Za-z0-9_.]*\.command[ \t]*\(/g)) {
      const open = m.index + m[0].length - 1;
      const close = matchClose(code, open, '(', ')');
      if (close < 0) continue;
      const args = splitTopLevel(code, open + 1, close);
      let cmd: string | null = null;
      for (const arg of args) {
        const sub = code.slice(arg.start, arg.end);
        const kw = /^[ \t\r\n]*name[ \t]*=(?!=)/.exec(sub);
        const target = kw !== null ? { start: arg.start + kw[0].length, end: arg.end } : arg;
        const lit = stringLiteralOf(target, text, stringAt, true);
        if (lit !== null && COMMAND_NAME_FORM.test(lit.value)) { cmd = lit.value; break; }
      }
      if (cmd === null) {
        const tail = code.slice(close + 1, Math.min(code.length, close + 512));
        const defMatch = /^[ \t]*(?:\r?\n[ \t]*(?:@[^\r\n]*)?)*\r?\n[ \t]*def[ \t]+(?<fn>[a-z][a-z0-9_-]*)[ \t]*\(/.exec(tail);
        if (defMatch !== null && COMMAND_NAME_FORM.test(defMatch.groups!['fn']!)) cmd = defMatch.groups!['fn']!;
      }
      if (cmd !== null) emit('command', cmd, m.index);
    }
  } else if (language === 'go') {
    // 1. `flag.String(...)`, `flag.IntVar(...)`, `Flags().StringP(...)`, `PersistentFlags().BoolVarP(...)`
    const goFlagCall = /\b(?:flag|Flags\(\)|PersistentFlags\(\))\.(?:String|Int|Int64|Uint|Uint64|Bool|Float64|Duration)(?<isVar>Var)?(?<isP>P)?[ \t]*\(/g;
    for (const m of code.matchAll(goFlagCall)) {
      const open = m.index + m[0].length - 1;
      const close = matchClose(code, open, '(', ')');
      if (close < 0) continue;
      const args = splitTopLevel(code, open + 1, close);
      const isVar = m.groups!['isVar'] !== undefined;
      const isP = m.groups!['isP'] !== undefined;
      const nameIdx = isVar ? 1 : 0;
      const shortIdx = isP ? nameIdx + 1 : -1;
      const defIdx = isP ? nameIdx + 2 : nameIdx + 1;
      if (args.length <= defIdx) continue;
      const nameLit = stringLiteralOf(args[nameIdx]!, text, stringAt);
      if (nameLit === null) continue;
      const primary = normalizeFlagName(nameLit.value.trim());
      if (primary === null) continue;
      const val = literalValueOf(args[defIdx]!, text, stringAt);
      emit('flag', primary, m.index, val);
      if (shortIdx >= 0) {
        const shortLit = stringLiteralOf(args[shortIdx]!, text, stringAt);
        if (shortLit !== null && /^[A-Za-z]$/.test(shortLit.value)) emit('flag', `-${shortLit.value}`, m.index, val);
      }
    }

    // 2. `cobra.Command{ Use: "serve ..." }`
    for (const m of code.matchAll(/\bcobra\.Command[ \t]*\{/g)) {
      const open = m.index + m[0].length - 1;
      const close = matchClose(code, open, '{', '}');
      if (close < 0) continue;
      const useSlice = objectPropSlice(code, open, close, 'Use', stringAt);
      if (useSlice === null) continue;
      const useLit = stringLiteralOf(useSlice, text, stringAt);
      if (useLit === null) continue;
      const cmd = useLit.value.trim().split(/[ \t]+/)[0] ?? '';
      if (COMMAND_NAME_FORM.test(cmd)) emit('command', cmd, m.index);
    }
  } else if (language === 'rust') {
    // 1. `Command::new("serve")`
    for (const m of code.matchAll(/\bCommand::new[ \t]*\(/g)) {
      const open = m.index + m[0].length - 1;
      const close = matchClose(code, open, '(', ')');
      if (close < 0) continue;
      const args = splitTopLevel(code, open + 1, close);
      if (args.length === 0) continue;
      const lit = stringLiteralOf(args[0]!, text, stringAt);
      if (lit !== null && COMMAND_NAME_FORM.test(lit.value)) emit('command', lit.value, m.index);
    }

    // 2. `Arg::new(...)` with chained `.long("port")`, `.short('p')`, `.default_value("8080")`
    for (const m of code.matchAll(/\bArg::new[ \t]*\(/g)) {
      const open = m.index + m[0].length - 1;
      const close = matchClose(code, open, '(', ')');
      if (close < 0) continue;
      // Scan forward at depth 0 until `;` or `,` or closing `)`/`]`/`}` (bounded by CALL_SCAN_LIMIT), recording chained methods only at depth 0.
      const flags: string[] = [];
      let val: { readonly value: string | null; readonly valueType: ValueType | null; readonly hasNonLiteralDefault: boolean } = { value: null, valueType: null, hasNonLiteralDefault: false };
      let depthP = 0, depthB = 0, depthC = 0;
      const limit = Math.min(code.length, close + CALL_SCAN_LIMIT);
      for (let pos = close + 1; pos < limit; pos++) {
        const ch = code[pos]!;
        if (ch === '(') depthP++;
        else if (ch === ')') { if (depthP === 0) break; depthP--; }
        else if (ch === '[') depthB++;
        else if (ch === ']') { if (depthB === 0) break; depthB--; }
        else if (ch === '{') depthC++;
        else if (ch === '}') { if (depthC === 0) break; depthC--; }
        else if ((ch === ';' || ch === ',') && depthP === 0 && depthB === 0 && depthC === 0) break;
        else if (ch === '.' && depthP === 0 && depthB === 0 && depthC === 0) {
          const cm = /^\.(?<method>long|short|default_value)[ \t]*\(/.exec(code.slice(pos, Math.min(limit, pos + 32)));
          if (cm === null) continue;
          const cOpen = pos + cm[0].length - 1;
          const cClose = matchClose(code, cOpen, '(', ')');
          if (cClose < 0) continue;
          const cArgs = splitTopLevel(code, cOpen + 1, cClose);
          if (cArgs.length === 0) continue;
          const method = cm.groups!['method']!;
          if (method === 'long') {
            const lit = stringLiteralOf(cArgs[0]!, text, stringAt);
            if (lit !== null) { const f = normalizeFlagName(lit.value.trim()); if (f !== null && !flags.includes(f)) flags.push(f); }
          } else if (method === 'short') {
            const lit = stringLiteralOf(cArgs[0]!, text, stringAt);
            if (lit !== null && /^[A-Za-z]$/.test(lit.value)) { const f = `-${lit.value}`; if (!flags.includes(f)) flags.push(f); }
          } else if (method === 'default_value') {
            val = literalValueOf(cArgs[0]!, text, stringAt);
          }
          pos = cClose;
        }
      }
      for (const f of flags) emit('flag', f, m.index, val);
    }

    // 3. `#[arg(...)]` / `#[clap(...)]` derive attributes
    for (const m of code.matchAll(/#\[[ \t]*(?:arg|clap)[ \t]*\(/g)) {
      const open = m.index + m[0].length - 1;
      const close = matchClose(code, open, '(', ')');
      if (close < 0) continue;
      const parts = splitTopLevel(code, open + 1, close);
      const flags: string[] = [];
      let bareLong = false;
      let bareShort = false;
      let val: { readonly value: string | null; readonly valueType: ValueType | null; readonly hasNonLiteralDefault: boolean } = { value: null, valueType: null, hasNonLiteralDefault: false };
      for (const part of parts) {
        const sub = code.slice(part.start, part.end).trim();
        if (sub === 'long') { bareLong = true; continue; }
        if (sub === 'short') { bareShort = true; continue; }
        const longEq = /^long[ \t]*=/.exec(sub);
        if (longEq !== null) {
          const offset = code.indexOf('=', part.start) + 1;
          const lit = stringLiteralOf({ start: offset, end: part.end }, text, stringAt);
          if (lit !== null) { const f = normalizeFlagName(lit.value.trim()); if (f !== null && !flags.includes(f)) flags.push(f); }
          continue;
        }
        const shortEq = /^short[ \t]*=/.exec(sub);
        if (shortEq !== null) {
          const offset = code.indexOf('=', part.start) + 1;
          const lit = stringLiteralOf({ start: offset, end: part.end }, text, stringAt);
          if (lit !== null && /^[A-Za-z]$/.test(lit.value)) { const f = `-${lit.value}`; if (!flags.includes(f)) flags.push(f); }
          continue;
        }
        const defEq = /^default_value(?:_t)?[ \t]*=/.exec(sub);
        if (defEq !== null) {
          const offset = code.indexOf('=', part.start) + 1;
          val = literalValueOf({ start: offset, end: part.end }, text, stringAt);
        }
      }
      if (bareLong || bareShort) {
        const afterBracket = code.indexOf(']', close);
        if (afterBracket >= 0) {
          const tail = code.slice(afterBracket + 1, Math.min(code.length, afterBracket + 256));
          const fieldMatch = /^(?:[ \t\r\n]*#\[[^\]]*\])*[ \t\r\n]*(?:pub(?:\([^)]*\))?[ \t]+)?(?<field>[a-z_][a-z0-9_]*)[ \t]*:/.exec(tail);
          if (fieldMatch !== null) {
            const field = fieldMatch.groups!['field']!;
            if (bareLong) {
              const f = normalizeFlagName(field.replace(/_/g, '-'));
              if (f !== null && !flags.includes(f)) flags.push(f);
            }
            if (bareShort && /^[a-z]/.test(field)) {
              const f = `-${field[0]!}`;
              if (!flags.includes(f)) flags.push(f);
            }
          }
        }
      }
      for (const f of flags) emit('flag', f, m.index, val);
    }
  }

  return { ok: true, items };
}
