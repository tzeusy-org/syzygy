import { CHANGELOG_HEADING } from './derive-rules.js';

/** The changelog heading recognizer (REQ-polaris-generation-034 version 2.61, syzygy-5dhm.47), version 1: a path rule saying which blobs
 * are candidates and in which form, and a line-by-line reading of one body that returns every version heading it writes, each with its
 * line and that line's text. Pure.
 *
 * A form says which lines are headings: in Markdown an ATX heading or a setext heading outside a fenced code block; in reStructuredText a
 * section title, a line underlined by one repeated punctuation character; in plain text every line that is not indented. A heading is an
 * entry only when its whole text, trimmed, matches `VERSION_HEADING`: so an entry is classified by its heading alone, never by the lines
 * under it, and a heading that names no version (`Unreleased`, `Upgrading`) is no entry. */

export type ChangelogForm = keyof typeof CHANGELOG_HEADING.forms;
export interface RawEntry {
  /** The version as the heading writes it, without a leading `v`. */
  readonly version: string;
  /** The date the heading writes, exactly, or null where it writes none. */
  readonly writtenDate: string | null;
  /** That date as `YYYY-MM-DD`, or null where the heading writes none or writes no calendar date. */
  readonly date: string | null;
  readonly line: number;
  /** The heading's line with its terminator, its leading and trailing spaces and tabs, and on line 1 a leading byte-order mark removed. */
  readonly quote: string;
}

/** The form a path is read in, by its basename, or undefined where the path is no candidate. */
export function changelogFormOf(path: string): ChangelogForm | undefined {
  const base = path.slice(path.lastIndexOf('/') + 1).toUpperCase();
  for (const [form, extensions] of Object.entries(CHANGELOG_HEADING.forms) as [ChangelogForm, readonly string[]][]) {
    if (CHANGELOG_HEADING.names.some((name) => extensions.some((e) => base === `${name}${e.toUpperCase()}`))) return form;
  }
  return undefined;
}

const MONTH = 'January|February|March|April|May|June|July|August|September|October|November|December';
/** The three date forms a heading may write, published verbatim in the requirement. */
export const DATE_FORM = `[0-9]{4}-[0-9]{2}-[0-9]{2}|(?:${MONTH}) [0-9]{1,2}, [0-9]{4}|[0-9]{1,2} (?:${MONTH}) [0-9]{4}`;
/** A version heading's whole text, published verbatim in the requirement: an optional `[`, an optional single word and a space, an
 * optional `v`, the version, an optional `]`, an optional parenthesised link with no space, then an optional date with an optional
 * separator and optional parentheses, then an optional bracketed tag such as `[YANKED]`. */
export const VERSION_HEADING = new RegExp(
  '^\\[?(?:[A-Za-z][A-Za-z0-9_.-]* +)?v?([0-9]+(?:\\.[0-9]+){1,3}(?:(?:a|b|rc|\\.dev|\\.post)[0-9]+)?(?:-[0-9A-Za-z.]+)?(?:\\+[0-9A-Za-z.]+)?)\\]?(?:\\([^()\\s]*\\))?'
  + `(?:[ \\t]*(?:[-\\u2013\\u2014/:,][ \\t]*)?\\(?(${DATE_FORM})\\)?)?(?:[ \\t]+\\[[A-Za-z -]+\\])?$`, 'u');

const MONTHS = MONTH.split('|');
const pad = (n: number): string => String(n).padStart(2, '0');
/** A written date as `YYYY-MM-DD`, or null where it names no day of the Gregorian calendar. */
export function calendarDate(written: string): string | null {
  let y: number, m: number, d: number;
  const iso = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/u.exec(written);
  const mdy = /^([A-Za-z]+) ([0-9]{1,2}), ([0-9]{4})$/u.exec(written);
  const dmy = /^([0-9]{1,2}) ([A-Za-z]+) ([0-9]{4})$/u.exec(written);
  if (iso !== null) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (mdy !== null) [y, m, d] = [Number(mdy[3]), MONTHS.indexOf(mdy[1]!) + 1, Number(mdy[2])];
  else if (dmy !== null) [y, m, d] = [Number(dmy[3]), MONTHS.indexOf(dmy[2]!) + 1, Number(dmy[1])];
  else return null;
  if (m < 1 || m > 12 || d < 1) return null;
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]!;
  return d > days ? null : `${String(y).padStart(4, '0')}-${pad(m)}-${pad(d)}`;
}

/** The body's lines under the line rule that ends a line at CRLF, CR or LF, without terminators; a byte-order mark opening the body is
 * no part of line 1. */
function linesOf(text: string): string[] {
  return (text.startsWith('\uFEFF') ? text.slice(1) : text).split(/\r\n|\r|\n/u);
}

const blank = (line: string): boolean => /^[ \t]*$/u.test(line);
export const ATX = /^ {0,3}#{1,6}(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/u;
export const SETEXT_UNDERLINE = /^ {0,3}(?:=+|-+)[ \t]*$/u;
const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})(.*)$/u;
const RST_UNDERLINE = /^([!-\/:-@\[-`{-~])\1*[ \t]*$/u;

/** Markdown: each ATX heading, and each setext heading, outside fenced code blocks; a fence runs to its closing fence or the end of the
 * body. A setext heading's text line may follow a paragraph or list line, as a changelog's version line often does, which CommonMark
 * would read as that paragraph's continuation; the heading grammar still has to match the whole line. */
function markdownHeadings(lines: readonly string[]): [number, string][] {
  const out: [number, string][] = [];
  let fence: { readonly char: string; readonly length: number } | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (fence !== null) {
      const close = /^ {0,3}(`+|~+)[ \t]*$/u.exec(line);
      if (close !== null && close[1]![0] === fence.char && close[1]!.length >= fence.length) fence = null;
      continue;
    }
    const open = FENCE_OPEN.exec(line);
    // A backtick fence's info string holds no backtick.
    if (open !== null && !(open[1]![0] === '`' && open[2]!.includes('`'))) { fence = { char: open[1]![0]!, length: open[1]!.length }; continue; }
    const atx = ATX.exec(line);
    if (atx !== null) { out.push([i, atx[1] ?? '']); continue; }
    const next = lines[i + 1];
    if (next !== undefined && SETEXT_UNDERLINE.test(next) && !blank(line) && /^ {0,3}[^ \t]/u.test(line)) {
      out.push([i, line]);
      i++;
    }
  }
  return out;
}

/** reStructuredText: each section title, a line not indented and not itself an underline, followed by a line of one repeated ASCII
 * punctuation character at least as long as the title's trimmed text. */
function rstHeadings(lines: readonly string[]): [number, string][] {
  const out: [number, string][] = [];
  for (let i = 0; i + 1 < lines.length; i++) {
    const line = lines[i]!, next = lines[i + 1]!;
    if (blank(line) || /^[ \t]/u.test(line) || RST_UNDERLINE.test(line) || !RST_UNDERLINE.test(next)) continue;
    if (next.trimEnd().length >= line.trim().length) { out.push([i, line]); i++; }
  }
  return out;
}

/** Plain text: every line that does not open with a space or a tab, less an opening run of one to six `#` and the spaces after it. */
function textHeadings(lines: readonly string[]): [number, string][] {
  const out: [number, string][] = [];
  lines.forEach((line, i) => { if (!blank(line) && !/^[ \t]/u.test(line)) out.push([i, line.replace(/^#{1,6}[ \t]+/u, '')]); });
  return out;
}

export function recognizeChangelog(text: string, form: ChangelogForm): RawEntry[] {
  const lines = linesOf(text);
  const headings = form === 'markdown' ? markdownHeadings(lines) : form === 'rst' ? rstHeadings(lines) : textHeadings(lines);
  const entries: RawEntry[] = [];
  for (const [index, heading] of headings) {
    const m = VERSION_HEADING.exec(heading.trim());
    if (m === null) continue;
    const writtenDate = m[2] ?? null;
    entries.push({ version: m[1]!, writtenDate, date: writtenDate === null ? null : calendarDate(writtenDate), line: index + 1, quote: lines[index]!.replace(/^[ \t]+|[ \t]+$/gu, '') });
  }
  return entries;
}

/** Rule `changelog-rationale` v1 (REQ-polaris-generation-034 version 2.110, syzygy-5dhm.48): explicit reason prefix or causal cue on a
 * body line under a dated version heading. */
export const RATIONALE_PREFIX = /^(?:Why|Rationale|Reason|Motivation)\s*:\s*\S/iu;
export const RATIONALE_CUE = /\b(?:(?:because|so that|in order to|due to|to prevent|to avoid)\b|(?:rationale|reason):\s*\S)/iu;

export interface RawRationaleLine {
  /** 1-based line number of the parent dated version heading in the file. */
  readonly headingLine: number;
  readonly version: string;
  readonly date: string;
  /** 1-based line number of the rationale line in the file. */
  readonly line: number;
  readonly quote: string;
}

/** Extract dated rationale lines under dated version headings (rule `changelog-rationale` v1). Skips Markdown fenced code blocks,
 * setext/rST underline lines, and undated headings. Pure. */
export function recognizeChangelogRationales(text: string, form: ChangelogForm): RawRationaleLine[] {
  const lines = linesOf(text);
  const headings = form === 'markdown' ? markdownHeadings(lines) : form === 'rst' ? rstHeadings(lines) : textHeadings(lines);
  const versionHeadings: { readonly index: number; readonly version: string; readonly date: string | null; readonly underline: boolean }[] = [];
  for (const [index, heading] of headings) {
    const m = VERSION_HEADING.exec(heading.trim());
    if (m === null) continue;
    const writtenDate = m[2] ?? null;
    const date = writtenDate === null ? null : calendarDate(writtenDate);
    const next = lines[index + 1];
    const underline = (form === 'markdown' && next !== undefined && SETEXT_UNDERLINE.test(next) && !ATX.test(lines[index]!))
      || (form === 'rst' && next !== undefined && RST_UNDERLINE.test(next));
    versionHeadings.push({ index, version: m[1]!, date, underline });
  }
  const out: RawRationaleLine[] = [];
  for (let h = 0; h < versionHeadings.length; h++) {
    const current = versionHeadings[h]!;
    if (current.date === null) continue;
    const start = current.index + (current.underline ? 2 : 1);
    const end = h + 1 < versionHeadings.length ? versionHeadings[h + 1]!.index : lines.length;
    let fence: { readonly char: string; readonly length: number } | null = null;
    for (let i = start; i < end; i++) {
      const rawLine = lines[i]!;
      if (form === 'markdown') {
        if (fence !== null) {
          const close = /^ {0,3}(`+|~+)[ \t]*$/u.exec(rawLine);
          if (close !== null && close[1]![0] === fence.char && close[1]!.length >= fence.length) fence = null;
          continue;
        }
        const open = FENCE_OPEN.exec(rawLine);
        if (open !== null && !(open[1]![0] === '`' && open[2]!.includes('`'))) { fence = { char: open[1]![0]!, length: open[1]!.length }; continue; }
      }
      const trimmed = rawLine.replace(/^[ \t]+|[ \t]+$/gu, '').replace(/^[-*+][ \t]+/u, '').replace(/^[ \t]+/u, '');
      if (trimmed.length === 0) continue;
      if (RATIONALE_PREFIX.test(trimmed) || RATIONALE_CUE.test(trimmed)) {
        out.push({ headingLine: current.index + 1, version: current.version, date: current.date, line: i + 1, quote: trimmed });
      }
    }
  }
  return out;
}
