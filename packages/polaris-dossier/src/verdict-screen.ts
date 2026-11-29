import { decodeUtf8 } from '@syzygy/support';
import type { WithheldReason } from './identity-screen.js';
import type { ReviewProblem } from './review-model.js';
import type { DossierScreen } from './screen.js';

/** Secret-shaped values in a review verdict (syzygy-3efd.96, after the .95 identity screen of check; review R96 findings 1 to 4). A verdict
 * is the review session's own text, and review-check freezes it under `reviews/`, copies its strings into problems, the check record and
 * its report, and a later step types its inventory reasons into another session. So review-check screens every string of the verdict, at
 * any member, prose (`reason`, `message`) and enum members included, and every member name, known to the schema or not, with the secret
 * detectors alone. A match, or a case the detectors cannot decide, is a `schema` problem at that path with a fixed detail that names no
 * value, so the verdict never counts. The problems are written with fixed words in each such value's place; the record's own identifiers
 * of the verdict (`session.sessionId`, `verdict.packetSha256Named`) are `null` where withheld; and the frozen verdict is a fixed document
 * (`WITHHELD_VERDICT_BYTES`) carrying none of the verdict's bytes, which the record's `verdict.sha256` names. A verdict with nothing
 * withheld is frozen byte for byte as written.
 *
 * A verdict that is not one bounded JSON object has no strings to read, so its text is screened whole (`withheldVerdictText`, review
 * R-VERDICTSCR-SPEC-1 finding 1): a match, a case the detectors cannot decide, or bytes that are not UTF-8 freeze the fixed document too.
 * The same two screens guard the file Syzygy writes for a waiting session on `await --submit --stdin` (finding 2,
 * `withheldVerdictSubmission`). */

/** The detail of the problem: fixed words, never the value. */
export const VERDICT_WITHHELD_DETAIL = 'is withheld under source screening: a secret detector matches it, so the verdict cannot name it';

/** The detail of the problem at an object one of whose member names is withheld. */
export const VERDICT_WITHHELD_MEMBER_DETAIL = 'carries a member name a secret detector matches; the name is withheld under source screening';

/** The secret detectors alone, as an admission: a path rule is not asked, since a verdict's names are not repository paths it reads.
 * `undecided` where the detectors throw. */
export function detectorsOnly(screen: Pick<DossierScreen, 'screenBody'>): (value: string) => 'admitted' | WithheldReason {
  return (value) => {
    try { return screen.screenBody(value) === 'secret-detector-match' ? 'matched' : 'admitted'; } catch { return 'undecided'; }
  };
}

/** The `schema` problems of every string of `verdict` and every member name in it that `admits` does not admit, in depth-first document
 * order, and each of those values with its reason. A withheld member name is one problem at the object holding it, and its value is not
 * read further, so no path of this reading spells it. Each distinct string is screened once; the reading keeps its own stack. */
export function withheldVerdictValues(verdict: unknown, admits: (value: string) => 'admitted' | WithheldReason): { readonly problems: ReviewProblem[]; readonly values: ReadonlyMap<string, WithheldReason> } {
  const seen = new Map<string, 'admitted' | WithheldReason>();
  const values = new Map<string, WithheldReason>();
  const clear = (value: string): boolean => {
    let answer = seen.get(value);
    if (answer === undefined) { answer = admits(value); seen.set(value, answer); }
    if (answer !== 'admitted') values.set(value, answer);
    return answer === 'admitted';
  };
  const problems: ReviewProblem[] = [];
  const stack: { readonly value: unknown; readonly at: string }[] = [{ value: verdict, at: '$' }];
  while (stack.length > 0) {
    const { value, at } = stack.pop()!;
    if (typeof value === 'string') {
      if (!clear(value)) problems.push({ kind: 'schema', at, detail: VERDICT_WITHHELD_DETAIL });
    } else if (Array.isArray(value)) {
      for (let i = value.length - 1; i >= 0; i--) stack.push({ value: value[i], at: `${at}[${i}]` });
    } else if (typeof value === 'object' && value !== null) {
      const kept: string[] = [];
      for (const key of Object.keys(value)) {
        if (clear(key)) kept.push(key);
        else problems.push({ kind: 'schema', at, detail: VERDICT_WITHHELD_MEMBER_DETAIL });
      }
      for (let k = kept.length - 1; k >= 0; k--) stack.push({ value: (value as Record<string, unknown>)[kept[k]!], at: `${at}.${kept[k]}` });
    }
  }
  return { problems, values };
}

/** The frozen verdict where anything in it is withheld: a fixed document in Syzygy's words, carrying none of the verdict's bytes. */
export const WITHHELD_VERDICT_BYTES: Uint8Array = new TextEncoder().encode(`${JSON.stringify({ withheldVerdict:
  'the verdict carries a string or member name a secret detector matches, or that screening cannot decide; Syzygy keeps none of its bytes' }, null, 2)}\n`);

/** The detail of the problem at `$` of a verdict that is not one bounded JSON object and whose text is withheld: fixed words. */
export const VERDICT_WITHHELD_TEXT_DETAIL = 'the verdict is not one bounded JSON object, and its text is withheld under source screening: a secret detector matches it, or screening cannot decide';

/** The screen of a verdict read as text, for one that is not one bounded JSON object: `[]` where its UTF-8 text is admitted whole, else
 * one `schema` problem at `$` naming no value. Bytes that are not UTF-8 cannot be screened, so they are withheld as undecided. */
export function withheldVerdictText(bytes: Uint8Array, admits: (value: string) => 'admitted' | WithheldReason): ReviewProblem[] {
  const text = decodeUtf8(bytes);
  return text !== undefined && admits(text) === 'admitted' ? [] : [{ kind: 'schema', at: '$', detail: VERDICT_WITHHELD_TEXT_DETAIL }];
}

/** Whether a verdict a waiting session passes on standard input is withheld: its text whole, then, where it parsed, every string and member
 * name of `value`. Syzygy then writes `WITHHELD_VERDICT_BYTES` in its place, never these bytes. */
export function withheldVerdictSubmission(bytes: Uint8Array, value: unknown, admits: (value: string) => 'admitted' | WithheldReason): boolean {
  return withheldVerdictText(bytes, admits).length > 0 || withheldVerdictValues(value, admits).values.size > 0;
}
