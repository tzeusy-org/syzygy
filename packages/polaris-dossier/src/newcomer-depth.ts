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

// One token: a comment, a raw-text element whole, a `div` close tag, or a `div` open tag with its attributes (quoted values may hold `>`).
const TOKEN = /<!--[\s\S]*?-->|<(script|style|textarea|title)\b(?:"[^"]*"|'[^']*'|[^'">])*>[\s\S]*?<\/\1\s*>|<\/div\s*>|<div(?=[\s/>])((?:"[^"]*"|'[^']*'|[^'">])*)>/giu;
const attribute = (name: string): RegExp => new RegExp(`(?:^|\\s)${name}(?:\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>\`]+)))?(?=[\\s/]|$)`, 'u');
const CLASS_ATTRIBUTE = attribute('class');
const DEPTH_ATTRIBUTE = attribute('data-depth');
const valueOf = (match: RegExpExecArray): string | undefined => match[1] ?? match[2] ?? match[3];

/** What a `div` open tag's attributes make it: no depth wrapper (null); a wrapper of depth 1, 2 or 3; or a wrapper whose depth is absent or
 * not 1, 2 or 3, with why. A depth wrapper is a `div` whose `class` holds the token `depth` or that carries `data-depth` (version 2.98). */
const wrapperOf = (attributes: string): ReadingDepth | null | { readonly invalid: string } => {
  const depth = DEPTH_ATTRIBUTE.exec(attributes);
  const classMatch = CLASS_ATTRIBUTE.exec(attributes);
  const classed = classMatch !== null && (valueOf(classMatch) ?? '').split(/[\t\n\f\r ]+/u).includes('depth');
  if (depth === null) return classed ? { invalid: 'has no data-depth' } : null;
  const value = valueOf(depth);
  return value === '1' || value === '2' || value === '3' ? (Number(value) as ReadingDepth)
    : { invalid: value === undefined ? 'has a data-depth with no value' : `has data-depth ${JSON.stringify(value)}, not 1, 2 or 3` };
};

/** Whether a page holds any depth wrapper. */
export function marksDepth(html: string): boolean {
  for (const match of html.matchAll(TOKEN)) if (match[2] !== undefined && wrapperOf(match[2]) !== null) return true;
  return false;
}

export type DepthView =
  | { readonly ok: true; readonly content: string; readonly removed: number }
  | { readonly ok: false; readonly reason: string };

/** The page as the read at `depth` shows it: each depth wrapper of a deeper depth removed, the wrapper and everything inside it, a wrapper
 * nested in a removed one going with it. `removed` counts the outermost wrappers removed; 0 means the page reads at this depth as it is.
 * Refused, so the read is never guessed: a depth wrapper whose depth is absent or not 1, 2 or 3, a depth wrapper of any depth that does
 * not close, and a `div` close tag with no open `div`. No other element's tags are read. */
export function depthView(html: string, depth: ShorterDepth): DepthView {
  const parts: string[] = [];
  let cursor = 0;
  const open: { readonly at: number; readonly wrapper: ReadingDepth | null }[] = [];
  let cut: { readonly at: number; readonly level: number } | null = null;
  let removed = 0;
  for (const match of html.matchAll(TOKEN)) {
    const at = match.index;
    if (match[0].startsWith('</')) {
      if (open.length === 0) return { ok: false, reason: `a </div> at offset ${at} closes no open div` };
      open.pop();
      if (cut !== null && open.length === cut.level) {
        parts.push(html.slice(cursor, cut.at));
        cursor = at + match[0].length;
        cut = null;
        removed += 1;
      }
    } else if (match[2] !== undefined) {
      const wrapper = wrapperOf(match[2]);
      if (wrapper !== null && typeof wrapper === 'object') return { ok: false, reason: `the depth wrapper at offset ${at} ${wrapper.invalid}` };
      if (cut === null && wrapper !== null && wrapper > depth) cut = { at, level: open.length };
      open.push({ at, wrapper });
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
