import type { CheckFinding } from './check-model.js';

/** Secret-shaped draft identities (syzygy-3efd.95). The identity form, a handle, admits a string a secret detector matches (a token is
 * letters, digits and an underscore), and an identity is rendered as an `id`, an anchor, a link and a `machine.json` member. So check
 * screens every string at an identity member of the submitted document, at any depth and whatever its form (a value the schema refuses
 * as no handle is still written into the check record and the report by the rules that read it), with the secret detectors that screen
 * finding details, and a match, or a case screening cannot decide, is a `schema` finding at that member's path with a fixed detail that
 * names no value: the document never passes check, and so never renders. Identities are screened by the detectors only, never by the
 * policy's denied paths: a denied-path word names a file, not a secret value, and an identity asserts no path. A string at any other
 * member (a label, a reason, a unit's name) is not an identity: the rules that read it screen it where they show it, as before. */

/** Every member name that any draft schema types as a handle or a list of handles (an identity, or a reference to one), and `sessionId`,
 * the draft's own session identifier (`SESSION_ID_PATTERN`), which the check record and the report carry. `steps` joined with a v22 running
 * example's list of handles (version 2.66): every other `steps` list holds objects, so it screens a string directly in such a list alone. A test derives the set from the
 * published schema document and its earlier forms and fails when it names a member this list does not, so a member a later schema adds
 * is screened here too. */
export const IDENTITY_MEMBERS: ReadonlySet<string> = new Set(['assetIds', 'block', 'blockId', 'claim', 'covered', 'element', 'elements', 'entryId', 'executionIds', 'figure',
  'from', 'id', 'lane', 'parent', 'quotations', 'relationships', 'repeatsDiagram', 'scope', 'sectionId', 'sections', 'selector', 'sessionId', 'steps', 'subsystem', 'target', 'to', 'whySection']);

/** The detail of the finding: fixed words, never the value. */
export const IDENTITY_WITHHELD_DETAIL = 'is withheld under source screening: a secret detector matches it, so it cannot be an identity; choose another';

/** Why a value is withheld: a detector matched it, or screening could not decide (it threw or answered `unavailable`). */
export type WithheldReason = 'matched' | 'undecided';

/** The `schema` findings of every string at an identity member of `doc` (the member's own value, or an item of a list there) that `admit`
 * does not admit, in the order a depth-first reading of the document meets them (list entries in index order, an object's members in the
 * order the document writes them), and each withheld value with its reason. A matched value that is not a handle (a token followed by a
 * space and a word, say) is also withheld by each of its handle-shaped parts that `admit` does not admit, so an output that carries the
 * part alone (a page name built from it) is scrubbed too. Each distinct value is screened once. The reading keeps its own stack, so a deep document cannot exhaust the call stack. */
export function withheldIdentityFindings(doc: unknown, admit: (value: string) => 'admitted' | 'withheld' | 'unavailable'): { readonly findings: CheckFinding[]; readonly values: ReadonlyMap<string, WithheldReason> } {
  const seen = new Map<string, WithheldReason | null>();
  const reasonOf = (value: string): WithheldReason | null => {
    let reason = seen.get(value);
    if (reason === undefined) {
      try {
        const answer = admit(value);
        reason = answer === 'admitted' ? null : answer === 'withheld' ? 'matched' : 'undecided';
      } catch { reason = 'undecided'; }
      seen.set(value, reason);
    }
    return reason;
  };
  const out: CheckFinding[] = [];
  const values = new Map<string, WithheldReason>();
  const withhold = (value: string, reason: WithheldReason): void => { if (values.get(value) !== 'matched') values.set(value, reason); };
  const stack: { readonly value: unknown; readonly at: string; readonly member: boolean }[] = [{ value: doc, at: '$', member: false }];
  while (stack.length > 0) {
    const { value, at, member } = stack.pop()!;
    if (typeof value === 'string') {
      const reason = member ? reasonOf(value) : null;
      if (reason !== null) {
        out.push({ kind: 'schema', at, detail: IDENTITY_WITHHELD_DETAIL });
        withhold(value, reason);
        if (reason === 'matched') for (const part of value.match(HANDLE_PARTS) ?? []) if (part !== value && reasonOf(part) === 'matched') withhold(part, 'matched');
      }
    } else if (Array.isArray(value)) {
      for (let i = value.length - 1; i >= 0; i--) stack.push({ value: value[i], at: `${at}[${i}]`, member });
    } else if (typeof value === 'object' && value !== null) {
      const keys = Object.keys(value);
      for (let k = keys.length - 1; k >= 0; k--) stack.push({ value: (value as Record<string, unknown>)[keys[k]!], at: `${at}.${keys[k]}`, member: IDENTITY_MEMBERS.has(keys[k]!) });
    }
  }
  return { findings: out, values };
}

/** The fixed words that replace a withheld identity wherever an output would carry it. */
export const IDENTITY_WITHHELD_WORDS = 'withheld-identity';

/** The handle-shaped parts of a value: each run of the characters a handle may hold. */
const HANDLE_PARTS = /[A-Za-z0-9_.:-]+/gu;
/** A word run: letters and digits. A hex digest is one, so a digest is never rewritten inside. */
const WORD_RUNS = /[A-Za-z0-9]+/gu;
const isWordChar = (code: number): boolean => (code >= 48 && code <= 57) || (code >= 65 && code <= 90) || (code >= 97 && code <= 122);

/** `value` with each withheld identity replaced by the fixed words, in every string and member name at any depth; `value` itself where
 * `withheld` is empty, so a draft with no withheld identity writes the bytes it wrote before. A string or member name equal to a withheld
 * value is replaced whole. A value a detector matched is also replaced where it occurs within a string or member name between word
 * boundaries (it begins at the start or after a character that is not a letter or a digit, and ends at the end or before one, where its
 * own first or last character is a letter or a digit): it is secret-shaped, so a sentence or a composed name (`c-<id>`, `<id>_x.html`)
 * that carries it is scrubbed, while a word that only contains it (a digest, say) is left as written. A value screening could not decide is replaced whole only: it may be short (`a`, `id`), and
 * rewriting it within Syzygy's own words and member names would garble the record rather than protect anything. Each string is read once,
 * looking up the word run at each boundary in a map, so the cost grows with the output's length, not with the number of values. The
 * outputs a failed draft still writes (its check record, the run's advice file built from the records, and check's report) read the
 * draft for advice and counts, and each is passed through this before it is written or returned, whatever member names an identity. Every
 * withheld value is also replaced in its JSON-quoted spelling and its member path spelling (`.<value>`), wherever they occur. */
export function withoutWithheldIdentities<T>(value: T, withheld: ReadonlyMap<string, WithheldReason>): T {
  if (withheld.size === 0) return value;
  // Each matched value under the longest word run it holds (the first of equal length) and that run's offset in it, longest value first.
  // A token's longest run is its distinctive tail, so values sharing a prefix (`ghp_`) do not share a key.
  const byRun = new Map<string, { readonly value: string; readonly offset: number }[]>();
  for (const [text, reason] of withheld) {
    if (reason !== 'matched') continue;
    let anchor: { run: string; offset: number } | undefined;
    for (const m of text.matchAll(WORD_RUNS)) if (anchor === undefined || m[0].length > anchor.run.length) anchor = { run: m[0], offset: m.index };
    if (anchor === undefined) continue;
    const list = byRun.get(anchor.run) ?? [];
    list.push({ value: text, offset: anchor.offset });
    byRun.set(anchor.run, list);
  }
  for (const list of byRun.values()) list.sort((x, y) => y.value.length - x.value.length);
  // Every withheld value, matched or undecided, is also withheld in the two spellings Syzygy's own words quote it in (syzygy-3efd.95, spec86's
  // finding): its JSON-quoted spelling (`"<value>"`, as a detail built with `JSON.stringify` writes it inside a sentence) and its member
  // path spelling (`.<value>`, ending at the end or before `.`, `[`, `]` or a character that is neither a letter, a digit nor one of `_:-`).
  // Fail-closed, at the cost of rewriting a short undecided value there; a value holding a character outside a path run is matched longest first.
  // Each string is read once for both: a quoted span is looked up whole in a set, and a path run (a `.` and the letters, digits and `_:-`
  // after it) likewise; only a value holding another character is searched for by itself, and such values are few.
  const jsonSpellings = new Set([...withheld.keys()].map((v) => JSON.stringify(v)));
  const PATH_CHAR = /[A-Za-z0-9_:-]/u;
  const simplePaths = new Set([...withheld.keys()].filter((v) => /^[A-Za-z0-9_:-]+$/u.test(v)));
  const otherPaths = [...withheld.keys()].filter((v) => !simplePaths.has(v)).sort((x, y) => y.length - x.length).map((v) => `.${v}`);
  const QUOTED = JSON.stringify(IDENTITY_WITHHELD_WORDS), PATHED = `.${IDENTITY_WITHHELD_WORDS}`;
  const spellings = (text: string): string => {
    if (!text.includes('"') && !text.includes('.')) return text;
    let out = '', from = 0, i = 0;
    while (i < text.length) {
      const c = text[i];
      if (c === '"') {
        let j = i + 1;
        while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
        if (j < text.length && jsonSpellings.has(text.slice(i, j + 1))) { out += text.slice(from, i) + QUOTED; from = i = j + 1; continue; }
        i++; continue;
      }
      if (c === '.') {
        let j = i + 1;
        while (j < text.length && PATH_CHAR.test(text[j]!)) j++;
        if (j > i + 1 && simplePaths.has(text.slice(i + 1, j))) { out += text.slice(from, i) + PATHED; from = i = j; continue; }
      }
      i++;
    }
    let result = from === 0 ? text : out + text.slice(from);
    for (const path of otherPaths) {
      if (!result.includes(path)) continue;
      let built = '', start = 0, at = result.indexOf(path);
      while (at >= 0) {
        const end = at + path.length;
        if (end === result.length || !PATH_CHAR.test(result[end]!)) { built += `${result.slice(start, at)}${PATHED}`; start = end; at = result.indexOf(path, end); }
        else at = result.indexOf(path, at + 1);
      }
      result = built + result.slice(start);
    }
    return result;
  };
  const words = (whole: string): string => {
    if (withheld.has(whole)) return IDENTITY_WITHHELD_WORDS;
    const text = spellings(whole);
    if (byRun.size === 0) return text;
    let out = '', from = 0, i = 0;
    while (i < text.length) {
      if (!isWordChar(text.charCodeAt(i))) { i++; continue; }
      let j = i;
      while (j < text.length && isWordChar(text.charCodeAt(j))) j++;
      const candidates = byRun.get(text.slice(i, j));
      let replaced = false;
      if (candidates !== undefined) {
        for (const { value: v, offset } of candidates) {
          const start = i - offset;
          if (start < from || !text.startsWith(v, start)) continue;
          const end = start + v.length;
          if ((start > 0 && isWordChar(text.charCodeAt(start)) && isWordChar(text.charCodeAt(start - 1)))
            || (end < text.length && isWordChar(text.charCodeAt(end - 1)) && isWordChar(text.charCodeAt(end)))) continue;
          out += text.slice(from, start) + IDENTITY_WITHHELD_WORDS;
          from = end; i = end; replaced = true;
          break;
        }
      }
      if (!replaced) i = j;
    }
    return from === 0 ? text : out + text.slice(from);
  };
  const copy = (item: unknown): unknown => {
    if (typeof item === 'string') return words(item);
    if (Array.isArray(item)) { const out: unknown[] = []; for (const entry of item) out.push(copy(entry)); return out; }
    if (typeof item === 'object' && item !== null) {
      const out: Record<string, unknown> = {};
      for (const [key, entry] of Object.entries(item)) out[words(key)] = copy(entry);
      return out;
    }
    return item;
  };
  return copy(value) as T;
}
