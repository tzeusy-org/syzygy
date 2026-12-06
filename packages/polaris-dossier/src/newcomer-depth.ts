/** Newcomer questions by reading depth (syzygy-3efd.53; REQ-polaris-generation-035 version 2.98).
 *
 * Each of the newcomer probe's seven questions belongs to one of the three reads of REQ-polaris-generation-034 version 2.65: 30 seconds,
 * 5 minutes or everything. The depths are this requirement's, frozen beside the whole questions it asks; the question file and its digest
 * are read, never changed. The packet carries each shorter read applied: a copy of each page that holds a part of a deeper read, each depth
 * wrapper of a deeper depth (`<div class="depth" data-depth="<d>">`, version 2.65) removed with everything inside it. Pure: it reads no
 * file. */

export type ReadingDepth = 1 | 2 | 3;
export type ShorterDepth = Exclude<ReadingDepth, 3>;

/** Each read by the words the page's own depth switch uses ("Read for: 30 seconds · 5 minutes · everything"). */
export const READ_NAMES: Readonly<Record<ReadingDepth, string>> = Object.freeze({ 1: '30 seconds', 2: '5 minutes', 3: 'everything' });
export const READING_DEPTHS: readonly ReadingDepth[] = Object.freeze([1, 2, 3]);
export const SHORTER_DEPTHS: readonly ShorterDepth[] = Object.freeze([1, 2]);

/** The depth of each evaluation question, keyed by its identifier. An uncertainty belongs to the 30-second read because version 2.65 shows
 * every part holding an Unknown there. */
export const NEWCOMER_QUESTION_DEPTH: Readonly<Record<string, ReadingDepth>> = Object.freeze({
  'purpose': 1,
  'beneficiary': 1,
  'central-thesis': 1,
  'uncertainty': 1,
  'important-capabilities': 2,
  'limit': 2,
  'architectural-choice': 3,
});

/** The elements whose content HTML reads as text, never as tags. A `</div` inside one is refused rather than guessed at. */
export const RAW_TEXT_ELEMENTS: ReadonlySet<string> = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'noscript', 'plaintext', 'iframe', 'noembed', 'noframes']);
const SPACE = /[\t\n\f\r ]/u;
const CLOSE_DIV = /<\/div/iu;

type Wrapper = ReadingDepth | null | { readonly invalid: string };
type DivTag =
  | { readonly kind: 'open'; readonly at: number; readonly wrapper: Wrapper }
  | { readonly kind: 'close'; readonly at: number; readonly end: number };

/** What a `div` start tag's attributes make it (version 2.98): no depth wrapper (null); a wrapper of depth 1, 2 or 3; or a wrapper whose
 * depth is absent, not 1, 2 or 3, or written with a character reference, with why. A depth wrapper is a `div` whose `class` holds the token
 * `depth` or that carries `data-depth`. Attribute names are already lower-cased, and the first of a repeated attribute counts. */
const wrapperOf = (attributes: ReadonlyMap<string, string | null>): Wrapper => {
  const classValue = attributes.get('class');
  const classed = typeof classValue === 'string' && classValue.split(/[\t\n\f\r ]+/u).includes('depth');
  if (!attributes.has('data-depth')) return classed ? { invalid: 'has no data-depth' } : null;
  const value = attributes.get('data-depth')!;
  if (value === null) return { invalid: 'has a data-depth with no value' };
  return value === '1' || value === '2' || value === '3' ? (Number(value) as ReadingDepth) : { invalid: `has data-depth ${JSON.stringify(value)}, not 1, 2 or 3` };
};

/** The `div` start and end tags of a page, read as HTML reads them: tag and attribute names without regard to ASCII case; attributes
 * separated by white space or `/`, each value quoted, unquoted or absent; comments, doctypes and the content of raw-text elements skipped.
 * Refused, never guessed: a start tag or quoted value that does not end, and a `</div` inside an attribute value or a raw-text element. */
function divTags(html: string): { readonly ok: true; readonly tags: readonly DivTag[] } | { readonly ok: false; readonly reason: string } {
  const tags: DivTag[] = [];
  const n = html.length;
  let i = 0;
  while (i < n) {
    const lt = html.indexOf('<', i);
    if (lt === -1) break;
    if (html.startsWith('<!--', lt)) { const end = html.indexOf('-->', lt + 4); i = end === -1 ? n : end + 3; continue; }
    const next = html[lt + 1] ?? '';
    if (next === '!' || next === '?') { const end = html.indexOf('>', lt + 2); i = end === -1 ? n : end + 1; continue; }
    if (next === '/' && /[A-Za-z]/u.test(html[lt + 2] ?? '')) {
      let j = lt + 2;
      while (j < n && !SPACE.test(html[j]!) && html[j] !== '/' && html[j] !== '>') j += 1;
      const name = html.slice(lt + 2, j).toLowerCase();
      const end = html.indexOf('>', j);
      i = end === -1 ? n : end + 1;
      if (name === 'div') tags.push({ kind: 'close', at: lt, end: i });
      continue;
    }
    if (!/[A-Za-z]/u.test(next)) { i = lt + 1; continue; }
    let k = lt + 1;
    while (k < n && !SPACE.test(html[k]!) && html[k] !== '/' && html[k] !== '>') k += 1;
    const name = html.slice(lt + 1, k).toLowerCase();
    const attributes = new Map<string, string | null>();
    for (;;) {
      while (k < n && (SPACE.test(html[k]!) || html[k] === '/')) k += 1;
      if (k >= n) return { ok: false, reason: `the <${name}> start tag at offset ${lt} does not end` };
      if (html[k] === '>') { k += 1; break; }
      const start = k;
      k += 1;
      while (k < n && !SPACE.test(html[k]!) && html[k] !== '/' && html[k] !== '>' && html[k] !== '=') k += 1;
      const attribute = html.slice(start, k).toLowerCase();
      let p = k;
      while (p < n && SPACE.test(html[p]!)) p += 1;
      let value: string | null = null;
      if (html[p] === '=') {
        p += 1;
        while (p < n && SPACE.test(html[p]!)) p += 1;
        const quote = html[p];
        if (quote === '"' || quote === "'") {
          const close = html.indexOf(quote, p + 1);
          if (close === -1) return { ok: false, reason: `a quoted value in the <${name}> start tag at offset ${lt} does not end` };
          value = html.slice(p + 1, close);
          k = close + 1;
        } else {
          let end = p;
          while (end < n && !SPACE.test(html[end]!) && html[end] !== '>') end += 1;
          value = html.slice(p, end);
          k = end;
        }
        if (CLOSE_DIV.test(value)) return { ok: false, reason: `an attribute value of the <${name}> start tag at offset ${lt} holds </div` };
      }
      if (!attributes.has(attribute)) attributes.set(attribute, value);
    }
    if (RAW_TEXT_ELEMENTS.has(name)) {
      const closer = name === 'plaintext' ? null : new RegExp(`</${name}(?=[\\t\\n\\f\\r />]|$)`, 'iu');
      const rest = html.slice(k);
      const found = closer === null ? null : closer.exec(rest);
      const content = found === null ? rest : rest.slice(0, found.index);
      if (CLOSE_DIV.test(content)) return { ok: false, reason: `the <${name}> element at offset ${lt} holds </div` };
      if (found === null) { i = n; continue; }
      const end = html.indexOf('>', k + found.index);
      i = end === -1 ? n : end + 1;
      continue;
    }
    if (name === 'div') tags.push({ kind: 'open', at: lt, wrapper: wrapperOf(attributes) });
    i = k;
  }
  return { ok: true, tags };
}

// The backstop (version 2.98): an independent, cruder reading of every `div` start tag, ignoring case. Where it sees a class token `depth`
// or an attribute named `data-depth` on a tag the reader above did not take as a depth wrapper, the page is refused.
const LOOSE_DIV = /<div(?=[\t\n\f\r />])([^>]*)>/giu;
const LOOSE_DEPTH_NAME = /(?:^|[\t\n\f\r /"'])data-depth(?=[\t\n\f\r /="'>]|$)/iu;
const LOOSE_CLASS = /(?:^|[\t\n\f\r /"'])class[\t\n\f\r ]*=[\t\n\f\r ]*(?:"([^"]*)"|'([^']*)'|([^\t\n\f\r >]*))/iu;
const looksLikeWrapper = (attributes: string): boolean => {
  if (LOOSE_DEPTH_NAME.test(attributes)) return true;
  const match = LOOSE_CLASS.exec(attributes);
  return match !== null && (match[1] ?? match[2] ?? match[3] ?? '').split(/[\t\n\f\r ]+/u).some((token) => token.toLowerCase() === 'depth');
};

type Read = { readonly ok: true; readonly tags: readonly DivTag[] } | { readonly ok: false; readonly reason: string };

/** The page's `div` tags, with every refusal of version 2.98 applied: a wrapper whose depth is absent or not 1, 2 or 3, and a `div` start
 * tag the backstop takes for a wrapper that the reader did not. */
function readDivs(html: string): Read {
  const read = divTags(html);
  if (!read.ok) return read;
  const wrappers = new Set<number>();
  for (const tag of read.tags) {
    if (tag.kind !== 'open' || tag.wrapper === null) continue;
    if (typeof tag.wrapper === 'object') return { ok: false, reason: `the depth wrapper at offset ${tag.at} ${tag.wrapper.invalid}` };
    wrappers.add(tag.at);
  }
  for (const match of html.matchAll(LOOSE_DIV)) {
    if (looksLikeWrapper(match[1]!) && !wrappers.has(match.index)) {
      return { ok: false, reason: `the div start tag at offset ${match.index} looks like a depth wrapper but is not read as one` };
    }
  }
  return read;
}

/** Whether a page holds any depth wrapper; false for a page whose `div` tags are refused (its packet is refused anyway). */
export function marksDepth(html: string): boolean {
  const read = readDivs(html);
  return read.ok && read.tags.some((tag) => tag.kind === 'open' && tag.wrapper !== null);
}

export type DepthView =
  | { readonly ok: true; readonly content: string; readonly removed: number }
  | { readonly ok: false; readonly reason: string };

/** The page as the read at `depth` shows it: each depth wrapper of a deeper depth removed, the wrapper and everything inside it, a wrapper
 * nested in a removed one going with it. `removed` counts the outermost wrappers removed; 0 means the page reads at this depth as it is.
 * Refused, so the read is never guessed: every refusal of `readDivs`, a depth wrapper of any depth that does not close, and a `div` end tag
 * with no open `div`. */
export function depthView(html: string, depth: ShorterDepth): DepthView {
  const read = readDivs(html);
  if (!read.ok) return read;
  const parts: string[] = [];
  let cursor = 0;
  const open: { readonly at: number; readonly wrapper: ReadingDepth | null }[] = [];
  let cut: { readonly at: number; readonly level: number } | null = null;
  let removed = 0;
  for (const tag of read.tags) {
    if (tag.kind === 'close') {
      if (open.length === 0) return { ok: false, reason: `a </div> at offset ${tag.at} closes no open div` };
      open.pop();
      if (cut !== null && open.length === cut.level) {
        parts.push(html.slice(cursor, cut.at));
        cursor = tag.end;
        cut = null;
        removed += 1;
      }
    } else {
      const wrapper = tag.wrapper as ReadingDepth | null;
      if (cut === null && wrapper !== null && wrapper > depth) cut = { at: tag.at, level: open.length };
      open.push({ at: tag.at, wrapper });
    }
  }
  const unclosed = open.find((entry) => entry.wrapper !== null);
  if (unclosed !== undefined) return { ok: false, reason: `a depth ${unclosed.wrapper} wrapper at offset ${unclosed.at} does not close` };
  parts.push(html.slice(cursor));
  return { ok: true, content: parts.join(''), removed };
}

/** What the probe reports for one read: of the questions set at it, how many the reader answered. A count of the reader's own answers,
 * never a grade. */
export interface NewcomerReadResult { readonly depth: ReadingDepth; readonly read: string; readonly questions: number; readonly answered: number }

export function newcomerReadResults(answers: readonly { readonly depth: ReadingDepth; readonly answered: boolean }[]): readonly NewcomerReadResult[] {
  return READING_DEPTHS.map((depth) => {
    const set = answers.filter((answer) => answer.depth === depth);
    return { depth, read: READ_NAMES[depth], questions: set.length, answered: set.filter((answer) => answer.answered).length };
  });
}

/** The figures by read in words, in the order 30 seconds, 5 minutes, everything. */
export function readResultWords(results: readonly NewcomerReadResult[]): string {
  return results.map((result) => `${result.read} ${result.answered} of ${result.questions}`).join(', ');
}
