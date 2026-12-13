// Evidence references (PEX-REQ-020): whether a reference an authored page writes resolves in the source the run admitted at the
// pinned commit, and whether a quotation it claims matches the lines it names. The core reads the admitted bytes it is handed
// and the paths the run excluded; it never reads a working tree, and it reads nothing that was not admitted.
//
// A reference is written `<path>#L<start>` or `<path>#L<start>-L<end>` (the conventions). It resolves when the path is in the
// admitted set, its bytes are UTF-8 text, and lines start to end exist in it. A quotation, when one is claimed, must equal the
// text of those lines once each run of whitespace in both is reduced to one space and the ends trimmed; an elision is written
// `[…]`, and each part around it matches in order, the first at the start and the last at the end unless an elision stands
// there. A part meets an elision between words, never inside one, and an elision with nothing quoted around it matches nothing:
// a cut word or an empty quotation would be a difference the specification does not allow (#1205 review S2). A resolving reference shows only that the cited text exists at the pinned commit, never that a statement is right.
import { decodeUtf8 } from '@syzygy/support';
import type { ReferenceFailure } from './vocabulary.js';
import { at as charAt } from './keyed.js';

/** The source a run admitted at its pin: each admitted path's bytes (line-preserving redacted text for `redacted-span` files),
 * every path it excluded whole, the withheld 1-based line numbers of any `redacted-span` file, and an optional detector
 * re-screen over cited text. */
export interface AdmittedSource {
  readonly admitted: ReadonlyMap<string, Uint8Array>;
  readonly excluded: ReadonlySet<string>;
  readonly withheldLines?: ReadonlyMap<string, ReadonlySet<number>>;
  /** Returns `true` when `text` is clean under every declared detector, `false` on any match or screening fault. */
  readonly screenText?: (text: string) => boolean;
}

export interface ParsedReference {
  readonly path: string;
  readonly start: number;
  readonly end: number;
}

export type ReferenceOutcome =
  | { readonly result: 'resolves'; readonly path: string; readonly start: number; readonly end: number; readonly cited: string; readonly redactedLines?: number }
  | { readonly result: 'fails'; readonly reason: ReferenceFailure; readonly detail: string };

/** The elision mark of a quotation. */
export const ELISION = '[\u2026]';

const REFERENCE = /^([^#\s]+)#L([1-9][0-9]*)(?:-L([1-9][0-9]*))?$/u;

/** A reference as written, or undefined when it is not in the conventions' form. */
export function parseReference(reference: string): ParsedReference | undefined {
  const match = REFERENCE.exec(reference);
  if (match === null) return undefined;
  const start = Number(match[2]);
  const end = match[3] === undefined ? start : Number(match[3]);
  if (end < start) return undefined;
  return { path: match[1]!, start, end };
}

const squeeze = (text: string): string => text.replace(/\s+/gu, ' ').trim();

const WORD_CHARACTER = /[\p{L}\p{N}_]/u;

/** Whether a quoted part may meet an elision at offset `at` of `source`: not between two word characters, so no word is cut. */
const between = (source: string, at: number): boolean =>
  at <= 0 || at >= source.length || !(WORD_CHARACTER.test(charAt(source, at - 1)!) && WORD_CHARACTER.test(charAt(source, at)!));

/** Whether `quotation` matches `cited` by the rule above. */
export function quotationMatches(quotation: string, cited: string): boolean {
  const source = squeeze(cited);
  const parts = quotation.split(ELISION).map(squeeze);
  if (parts.length === 1) return parts[0] === source;
  if (parts.every((part) => part === '')) return false;
  const first = parts[0]!;
  const last = parts.at(-1)!;
  if (!source.startsWith(first) || !between(source, first.length)) return false;
  let at = first.length;
  // The middle parts, each at its leftmost place after the one before that meets its elisions between words: leftmost leaves
  // the most room for those that follow.
  for (const part of parts.slice(1, -1)) {
    if (part === '') continue;
    let found = source.indexOf(part, at);
    while (found >= 0 && !(between(source, found) && between(source, found + part.length))) found = source.indexOf(part, found + 1);
    if (found < 0) return false;
    at = found + part.length;
  }
  const lastAt = source.length - last.length;
  return source.endsWith(last) && lastAt >= at && between(source, lastAt);
}

/** Maps 1-based CR/CRLF/LF withheld line numbers (as `screening.ts` records) onto the 1-based LF line numbers that
 * `resolveReference` indexes against `text`. When `text` contains no `\r`, the two numberings are identical. */
function withheldLfLines(text: string, withheld: ReadonlySet<number>): ReadonlySet<number> {
  if (!text.includes('\r')) return withheld;
  const mapped = new Set<number>();
  let policyLine = 1;
  let lfLine = 1;
  let index = 0;
  while (index < text.length) {
    if (withheld.has(policyLine)) mapped.add(lfLine);
    while (index < text.length) {
      const ch = charAt(text, index);
      if (ch === '\r') {
        if (charAt(text, index + 1) === '\n') {
          index += 2;
          lfLine += 1;
        } else {
          index += 1;
        }
        policyLine += 1;
        break;
      }
      if (ch === '\n') {
        index += 1;
        lfLine += 1;
        policyLine += 1;
        break;
      }
      index += 1;
    }
  }
  return mapped;
}

/** Resolves one reference, with the quotation it claims or null. */
export function resolveReference(reference: string, quotation: string | null, source: AdmittedSource): ReferenceOutcome {
  const parsed = parseReference(reference);
  if (parsed === undefined) {
    return { result: 'fails', reason: 'malformed-reference', detail: `the reference ${JSON.stringify(reference)} is not written as <path>#L<start> or <path>#L<start>-L<end>` };
  }
  const bytes = source.admitted.get(parsed.path);
  if (bytes === undefined) {
    return source.excluded.has(parsed.path)
      ? { result: 'fails', reason: 'excluded-content', detail: `${parsed.path} was excluded from the admitted source` }
      : { result: 'fails', reason: 'path-absent', detail: `${parsed.path} is not a path at the pinned commit` };
  }
  // A malformed admitted map cannot turn a NUL body into citable evidence, even outside the requested range.
  if (bytes.includes(0)) return { result: 'fails', reason: 'excluded-content', detail: `${parsed.path} contains NUL and must be excluded whole` };
  const text = decodeUtf8(bytes);
  if (text === undefined) return { result: 'fails', reason: 'not-text', detail: `${parsed.path} is not UTF-8 text, so it has no lines` };
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  if (parsed.end > lines.length) {
    return { result: 'fails', reason: 'range-absent', detail: `${parsed.path} has ${lines.length} lines, and the reference names line ${parsed.end}` };
  }
  const withheld = source.withheldLines?.get(parsed.path);
  if (withheld !== undefined && withheld.size > 0) {
    const withheldLf = withheldLfLines(text, withheld);
    for (let line = parsed.start; line <= parsed.end; line += 1) {
      if (withheldLf.has(line)) {
        return { result: 'fails', reason: 'excluded-content', detail: `${parsed.path} lines ${parsed.start}-${parsed.end} include a line withheld by secret screening` };
      }
    }
  }
  const cited = lines.slice(parsed.start - 1, parsed.end).map((line) => (line.endsWith('\r') ? line.slice(0, -1) : line)).join('\n');
  if (source.screenText !== undefined) {
    let clean = false;
    try {
      clean = source.screenText(cited) === true;
    } catch {
      clean = false;
    }
    if (!clean) {
      return { result: 'fails', reason: 'excluded-content', detail: `the cited text of ${parsed.path} matched the secret-detection policy` };
    }
  }
  if (quotation !== null && !quotationMatches(quotation, cited)) {
    return { result: 'fails', reason: 'quotation-mismatch', detail: 'the quotation differs from the cited lines by more than whitespace' };
  }
  return {
    result: 'resolves',
    path: parsed.path,
    start: parsed.start,
    end: parsed.end,
    cited,
    ...(withheld !== undefined && withheld.size > 0 ? { redactedLines: withheld.size } : {}),
  };
}
