// The egress check (PEX-REQ-003; RFC5-14, RFC5-15): the one decision every send passes. A session receives repository content
// only as a working directory the command builds, and giving an attempt its directory is one send, to the provider that session
// runs on. The send is permitted only when the provider is declared for the run as the declaration reads now and has not been
// withdrawn, every entry of the directory is a regular file the run either admitted (equal by path under `source/` and by
// digest) or built itself, every one of them has a determinable content class, and the provider is declared for each class the
// directory holds. Anything else refuses the send, and a refused send starts nothing. The decision names classes and reasons,
// never content.
import type { Declaration } from './declaration.js';
import type { AdmittedFile } from './source-preparation.js';
import { CONTENT_CLASSES, isUnknown, type ContentClass, type Unknown } from './vocabulary.js';

/** One entry of a working directory as the command listed it: its path under the directory, and for a file its digest. */
export interface WorkingEntry {
  readonly path: string;
  readonly kind: 'file' | 'other';
  readonly sha256: string;
}

/** A file the capability built for an attempt (an instruction, a brief), after screening, with the class of what it holds. */
export interface BuiltFile {
  readonly path: string;
  readonly sha256: string;
  readonly class: ContentClass;
}

/** Where the admitted set sits in a working directory. */
export const SOURCE_DIRECTORY = 'source/';

/** Where an author attempt given PEX-REQ-003's author's view finds it in its working directory: the pinned commit's tracked files,
 * bound read-only by the session's namespace and never written into the directory by the run (polaris-explanation 0.2.10). */
export const VIEW_DIRECTORY = 'subject';

export type SendDecision =
  | { readonly permit: true; readonly classes: readonly ContentClass[] }
  | { readonly permit: false; readonly reason: string; readonly classes: readonly ContentClass[] };

export interface SendQuestion {
  /** The declaration as read again just before this send. */
  readonly declaration: Declaration | Unknown;
  /** Providers withdrawn earlier in the run: they receive nothing from then on, even if declared again. */
  readonly withdrawn: readonly string[];
  readonly provider: string;
  readonly entries: readonly WorkingEntry[];
  readonly admitted: readonly AdmittedFile[] | Unknown;
  readonly built: readonly BuiltFile[];
}

const inClauseOrder = (classes: Iterable<ContentClass>): ContentClass[] => {
  const present = new Set(classes);
  return CONTENT_CLASSES.filter((name) => present.has(name));
};

/** The class of one working-directory entry, or why it has none the check accepts. */
function classOf(entry: WorkingEntry, admitted: readonly AdmittedFile[], built: readonly BuiltFile[]): ContentClass | Unknown {
  if (entry.kind !== 'file') return { unknown: 'an entry that is not a regular file' };
  if (entry.path.startsWith(SOURCE_DIRECTORY)) {
    const file = admitted.find((candidate) => `${SOURCE_DIRECTORY}${candidate.path}` === entry.path);
    if (file === undefined || file.sha256 !== entry.sha256) return { unknown: 'a file under source/ that is not a file of the admitted set' };
    return file.class ?? { unknown: 'an admitted file with no content class' };
  }
  const made = built.find((candidate) => candidate.path === entry.path);
  if (made === undefined || made.sha256 !== entry.sha256) return { unknown: 'a file the run neither admitted nor built' };
  return made.class;
}

/** The egress check: whether this send may go, and the classes of what it would carry. */
export function decideSend(question: SendQuestion): SendDecision {
  const refuse = (reason: string, classes: readonly ContentClass[] = []): SendDecision => ({ permit: false, reason, classes });
  if (isUnknown(question.declaration)) return refuse(`the declaration cannot be read, so no provider is declared (${question.declaration.unknown})`);
  if (question.withdrawn.includes(question.provider)) return refuse(`the provider ${question.provider} was withdrawn from the declaration earlier in the run`);
  const provider = question.declaration.providers.find((candidate) => candidate.name === question.provider);
  if (provider === undefined) return refuse(`the provider ${question.provider} is not declared for the run`);
  if (isUnknown(question.admitted)) return refuse(`the admitted set is Unknown (${question.admitted.unknown})`);
  const classes: ContentClass[] = [];
  const faults = new Map<string, number>();
  for (const entry of question.entries) {
    const found = classOf(entry, question.admitted, question.built);
    if (isUnknown(found)) faults.set(found.unknown, (faults.get(found.unknown) ?? 0) + 1);
    else classes.push(found);
  }
  const carried = inClauseOrder(classes);
  if (faults.size > 0) {
    const said = [...faults].sort(([left], [right]) => (left < right ? -1 : 1)).map(([why, count]) => `${why} (${count})`);
    return refuse(`the working directory holds content that did not pass the check: ${said.join('; ')}`, carried);
  }
  const undeclared = carried.filter((name) => !provider.classes.includes(name));
  if (undeclared.length > 0) return refuse(`the provider ${question.provider} is not declared for ${undeclared.join(', ')}`, carried);
  return { permit: true, classes: carried };
}

/** The providers `before` declared that `after` no longer does; every one of them when `after` cannot be read. */
export function withdrawnBetween(before: Declaration | Unknown, after: Declaration | Unknown): string[] {
  if (isUnknown(before)) return [];
  const still = isUnknown(after) ? new Set<string>() : new Set(after.providers.map((provider) => provider.name));
  return before.providers.map((provider) => provider.name).filter((name) => !still.has(name));
}

/** Whether any provider is left to send to: declared now and not withdrawn. */
export function providersLeft(declaration: Declaration | Unknown, withdrawn: readonly string[]): readonly string[] {
  if (isUnknown(declaration)) return [];
  return declaration.providers.map((provider) => provider.name).filter((name) => !withdrawn.includes(name));
}

/** What became of a send: transmitted to its provider; refused by the check; or passed by the check and started with a recorded
 * stand-in result in place of a session, so nothing was transmitted (stand-in mode, x0j4.15). */
export type SendOutcomeKind = 'sent' | 'refused' | 'not-sent';

/** Why a stand-in mode send is recorded `not-sent`. */
export const STAND_IN_NOT_SENT = 'stand-in mode: a recorded result stood in for the session, so nothing was transmitted';

/** One send as the run record keeps it: never its content. */
export interface SendRecord {
  readonly attempt: string;
  readonly provider: string;
  readonly classes: readonly ContentClass[];
  readonly instant: string;
  readonly outcome: SendOutcomeKind;
  readonly reason?: string;
  /** Whether the attempt also carries PEX-REQ-003's author's view, the pinned commit's tracked files bound read-only in its working
   * directory, whose content classes are not determined (D11); `classes` are those of the rest of the directory. */
  readonly authorView: boolean;
}

/** A provider the operator withdrew from the declaration, and the instant the command saw it. */
export interface Withdrawal {
  readonly provider: string;
  readonly instant: string;
}
