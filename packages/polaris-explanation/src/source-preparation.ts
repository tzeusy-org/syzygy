// Source preparation (PEX-REQ-001): from the files of one pinned commit and one screening decision per file, the admitted set
// and the exclusions, each by path and content digest. The decision itself is the screening policy's (PEX-REQ-002, task 1.2,
// syzygy-x0j4.4.2): this module defines the seam a policy fills and decides nothing about secrets. It fails closed around the
// seam: a decision it cannot read, a decision that throws, a file whose path is not UTF-8 and a submodule entry, whose content
// is not in the clone, are each withheld as `unclassifiable-excluded`. An excluded file's bytes are digested and dropped; no
// value this module returns holds them.
import { sha256 } from '@syzygy/support';
import { CONTENT_CLASSES, EXCLUSION_CLASSES, type ContentClass, type ExclusionClass, type WithholdingClass } from './vocabulary.js';
import { entry, put } from './keyed.js';

/** One entry of the pinned commit's tree, as the command read it from the clone's objects. */
export interface SourceFile {
  /** The path in the tree. When `pathIsUtf8` is false, the path's bytes did not decode and this is an escaped spelling. */
  readonly path: string;
  readonly pathIsUtf8: boolean;
  /** `file` and `symlink` carry their blob's bytes (a link's bytes are its target); a `submodule` carries its commit id. */
  readonly kind: 'file' | 'symlink' | 'submodule';
  readonly bytes: Uint8Array;
}

/** What a screening policy answers for one file of the subject. An admitted file carries the content class the classification
 * policy places it in (PEX-REQ-003); one admitted with none is kept, and the egress check never sends it. */
export type SourceDecision =
  | { readonly admit: true; readonly class?: ContentClass }
  | { readonly admit: false; readonly class: WithholdingClass };

/** The seam the screening policy fills (PEX-REQ-002). Its identity is recorded with every exclusion and in every run record. */
export interface SourceScreen {
  readonly policyIdentity: string;
  decide(path: string, bytes: Uint8Array, kind?: SourceFile['kind']): SourceDecision;
  /** The path as a record may hold it: a span of a path the policy matches is replaced by the withheld marker. */
  readonly redactPath?: (path: string) => string;
}

export interface AdmittedFile {
  readonly path: string;
  readonly sha256: string;
  /** The content class, when the screen placed the file in one (PEX-REQ-003). */
  readonly class?: ContentClass;
}

export interface ExcludedFile {
  readonly path: string;
  readonly sha256: string;
  readonly policy: string;
  readonly class: WithholdingClass;
}

export interface PreparedSource {
  readonly admitted: readonly AdmittedFile[];
  readonly excluded: readonly ExcludedFile[];
}

const WITHHOLDING = ['excluded-artifact', 'unclassifiable-excluded'] as const satisfies readonly WithholdingClass[];

/** Whether a value is one of a list's literals: a narrowing the checker follows, where a cast would assert one (the placement
 * guard refuses a cast to a literal type, which can make an unbounded key look bounded). */
const oneOf = <T extends string>(list: readonly T[], value: unknown): value is T => (list as readonly unknown[]).includes(value);

/** The policy's decision, or `unclassifiable-excluded` when there is none the capability can read. */
function decisionOf(screen: SourceScreen, file: SourceFile): SourceDecision {
  if (!file.pathIsUtf8 || file.kind === 'submodule') return { admit: false, class: 'unclassifiable-excluded' };
  let decision: unknown;
  try {
    decision = screen.decide(file.path, file.bytes, file.kind);
  } catch {
    return { admit: false, class: 'unclassifiable-excluded' };
  }
  if (typeof decision !== 'object' || decision === null) return { admit: false, class: 'unclassifiable-excluded' };
  const { admit, class: withheldAs } = decision as { admit?: unknown; class?: unknown };
  if (admit === true && withheldAs === undefined) return { admit: true };
  if (admit === true && oneOf(CONTENT_CLASSES, withheldAs)) return { admit: true, class: withheldAs };
  if (admit === false && oneOf(WITHHOLDING, withheldAs)) return { admit: false, class: withheldAs };
  return { admit: false, class: 'unclassifiable-excluded' };
}

/** An excluded file's path as the record holds it: redacted where the policy matches it, and withheld whole when the screen fails. */
function recordablePath(screen: SourceScreen, path: string): string {
  if (screen.redactPath === undefined) return path;
  try {
    return screen.redactPath(path);
  } catch {
    return '[withheld: the path could not be screened]';
  }
}

const byPath = (left: { readonly path: string }, right: { readonly path: string }): number =>
  left.path < right.path ? -1 : left.path > right.path ? 1 : 0;

/** The admitted set and the exclusions of one pinned commit's files, each sorted by path. */
export function prepareSource(files: readonly SourceFile[], screen: SourceScreen): PreparedSource {
  const admitted: AdmittedFile[] = [];
  const excluded: ExcludedFile[] = [];
  for (const file of files) {
    const digest = sha256(file.bytes);
    const decision = decisionOf(screen, file);
    if (decision.admit) admitted.push(decision.class === undefined ? { path: file.path, sha256: digest } : { path: file.path, sha256: digest, class: decision.class });
    else excluded.push({ path: recordablePath(screen, file.path), sha256: digest, policy: screen.policyIdentity, class: decision.class });
  }
  return { admitted: admitted.sort(byPath), excluded: excluded.sort(byPath) };
}

/** The count of excluded items in each of the three classes, every class present, in the clause's order. */
export function exclusionCounts(excluded: readonly { readonly class: ExclusionClass }[]): Readonly<Record<ExclusionClass, number>> {
  const counts: Record<ExclusionClass, number> = { 'excluded-artifact': 0, 'unclassifiable-excluded': 0, 'redacted-span': 0 };
  for (const item of excluded) put(counts, item.class, entry(counts, item.class) + 1);
  return Object.fromEntries(EXCLUSION_CLASSES.map((name) => [name, entry(counts, name)])) as Record<ExclusionClass, number>;
}
