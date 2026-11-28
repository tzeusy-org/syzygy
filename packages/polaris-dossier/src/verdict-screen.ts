import type { WithheldReason } from './identity-screen.js';
import type { ReviewProblem } from './review-model.js';
import type { DossierScreen } from './screen.js';

/** Secret-shaped values in a review verdict (syzygy-3efd.96, after the .95 identity screen of check). A verdict names draft blocks,
 * inventory entries, packet spans, a finding's target, a design page and its own session by string, and review-check copies those strings
 * into a problem's detail, the check record, its report and the frozen verdict. So review-check screens every string at an identity member
 * of the verdict, at any depth and whatever its form, with the secret detectors alone; a match, or a case the detectors cannot decide, is a
 * `schema` problem at that member's path with a fixed detail that names no value, so the verdict never counts, and every output carries
 * the fixed words in the value's place. A member name a detector matches is withheld the same way, since a path carries it. A `reason` or
 * `message` is the review session's prose: no output carries it, so it is not screened here. */

/** Every member name of the fidelity and design verdict schemas whose value names something by identity, or is a list of such names, and
 * `packetSha256`, which the check record copies as the verdict writes it. */
export const VERDICT_IDENTITY_MEMBERS: ReadonlySet<string> = new Set(['blockId', 'blockIds', 'entryId', 'packetSha256', 'page', 'quotations', 'sessionId', 'spanIds', 'target']);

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

/** The `schema` problems of every string at an identity member of `verdict` (the member's own value, or an item of a list there, at any
 * depth) that `admits` does not admit, in depth-first document order, and each of those values with its reason. Each distinct value is
 * screened once; the reading keeps its own stack. */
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
  const stack: { readonly value: unknown; readonly at: string; readonly member: boolean }[] = [{ value: verdict, at: '$', member: false }];
  while (stack.length > 0) {
    const { value, at, member } = stack.pop()!;
    if (typeof value === 'string') {
      if (member && !clear(value)) { problems.push({ kind: 'schema', at, detail: VERDICT_WITHHELD_DETAIL }); }
    } else if (Array.isArray(value)) {
      for (let i = value.length - 1; i >= 0; i--) stack.push({ value: value[i], at: `${at}[${i}]`, member });
    } else if (typeof value === 'object' && value !== null) {
      const keys = Object.keys(value);
      // A withheld member name is also withheld as a path spells it, after its dot, so a schema path through it is replaced too.
      for (const key of keys) if (!clear(key)) { problems.push({ kind: 'schema', at, detail: VERDICT_WITHHELD_MEMBER_DETAIL }); values.set(`.${key}`, 'matched'); }
      for (let k = keys.length - 1; k >= 0; k--) stack.push({ value: (value as Record<string, unknown>)[keys[k]!], at: `${at}.${keys[k]}`, member: VERDICT_IDENTITY_MEMBERS.has(keys[k]!) });
    }
  }
  return { problems, values };
}

/** The forms in which an output may spell each withheld value, for `withoutWithheldIdentities`: the value itself, under its own reason, and
 * the value as a problem's detail quotes it (`JSON.stringify`, quotes and escapes included), as matched, so the quoted name is replaced
 * within a sentence even where the detectors could not decide the value itself, which is otherwise replaced whole only. */
export function spelledForms(values: ReadonlyMap<string, WithheldReason>): ReadonlyMap<string, WithheldReason> {
  const out = new Map<string, WithheldReason>();
  for (const [value, reason] of values) { out.set(value, reason); out.set(JSON.stringify(value), 'matched'); }
  return out;
}
