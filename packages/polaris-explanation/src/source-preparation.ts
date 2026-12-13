// Source preparation (PEX-REQ-001): from the files of one pinned commit and one screening decision per file, the admitted set
// and the exclusions, each by path and content digest. The decision itself is the screening policy's (PEX-REQ-002, task 1.2,
// syzygy-x0j4.4.2): this module defines the seam a policy fills and decides nothing about secrets. It fails closed around the
// seam: a decision it cannot read, a decision that throws, a file whose path is not UTF-8 and a submodule entry, whose content
// is not in the clone, are each withheld as `unclassifiable-excluded`. An excluded file's bytes are digested and dropped; no
// value this module returns holds them.
import { decodeUtf8, sha256 } from '@syzygy/support';
import { CONTENT_CLASSES, EXCLUSION_CLASSES, type ContentClass, type ExclusionClass, type WithholdingClass } from './vocabulary.js';
import { at, entry, put } from './keyed.js';

/** One entry of the pinned commit's tree, as the command read it from the clone's objects. */
export interface SourceFile {
  /** The path in the tree. When `pathIsUtf8` is false, the path's bytes did not decode and this is an escaped spelling. */
  readonly path: string;
  readonly pathIsUtf8: boolean;
  /** `file` and `symlink` carry their blob's bytes (a link's bytes are its target); a `submodule` carries its commit id. */
  readonly kind: 'file' | 'symlink' | 'submodule';
  readonly bytes: Uint8Array;
}

/** A source file admitted via `redacted-span` (RFC5-17, PEX-REQ-001, PEX-REQ-002): its line-preserving redacted UTF-8 bytes,
 * the policy detector ids that matched the unredacted body, and the 1-based line numbers withheld. */
export interface RedactedSource {
  readonly bytes: Uint8Array;
  readonly detectors: readonly string[];
  readonly withheldLines: readonly number[];
}

/** What a screening policy answers for one file of the subject. An admitted file carries the content class the classification
 * policy places it in (PEX-REQ-003); one admitted with none is kept, and the egress check never sends it. When `redacted` is
 * present, the file is admitted with `redacted.bytes` (never the raw bytes) and also recorded in `excluded` under `redacted-span`
 * with its complete raw-body digest, detector ids and withheld line numbers. */
export type SourceDecision =
  | { readonly admit: true; readonly class?: ContentClass; readonly redacted?: RedactedSource }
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
  /** Present when admitted via `redacted-span`: the count of 1-based lines withheld. */
  readonly redactedLines?: number;
}

export interface ExcludedFile {
  readonly path: string;
  readonly sha256: string;
  readonly policy: string;
  readonly class: ExclusionClass;
  /** Present for `redacted-span` entries (RFC5-17): the detector ids that matched, never the matched text. */
  readonly detectors?: readonly string[];
  /** Present for `redacted-span` entries (RFC5-17): the withheld 1-based line numbers, never their content or digest. */
  readonly withheldLines?: readonly number[];
}

export interface PreparedSource {
  readonly admitted: readonly AdmittedFile[];
  readonly excluded: readonly ExcludedFile[];
  /** The admitted files' bytes, by path: redacted bytes for `redacted-span` files, raw bytes for unredacted admitted files,
   * and never any excluded file's bytes or withheld lines. */
  readonly admittedBytes: ReadonlyMap<string, Uint8Array>;
  /** For each `redacted-span` admitted file, its withheld 1-based line numbers, keyed by the admitted path. */
  readonly withheldLines: ReadonlyMap<string, readonly number[]>;
}

const WITHHOLDING = ['excluded-artifact', 'unclassifiable-excluded'] as const satisfies readonly WithholdingClass[];

/** Whether a value is one of a list's literals: a narrowing the checker follows, where a cast would assert one (the placement
 * guard refuses a cast to a literal type, which can make an unbounded key look bounded). */
const oneOf = <T extends string>(list: readonly T[], value: unknown): value is T => (list as readonly unknown[]).includes(value);

/** Validates a `redacted` payload returned by a `SourceScreen`, failing closed (`undefined`) on any malformed field. */
function validRedacted(value: unknown): RedactedSource | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const { bytes, detectors, withheldLines } = value as { bytes?: unknown; detectors?: unknown; withheldLines?: unknown };
  if (typeof bytes !== 'object' || bytes === null || Array.isArray(bytes)) return undefined;
  const view = bytes as { BYTES_PER_ELEMENT?: unknown; byteLength?: unknown; byteOffset?: unknown; length?: unknown };
  if (
    view.BYTES_PER_ELEMENT !== 1
    || typeof view.byteLength !== 'number'
    || typeof view.byteOffset !== 'number'
    || typeof view.length !== 'number'
    || view.byteLength !== view.length
  ) {
    return undefined;
  }
  const copy = Uint8Array.from(bytes as Uint8Array);
  if (copy.byteLength !== view.byteLength || copy.includes(0) || decodeUtf8(copy) === undefined) return undefined;
  if (!Array.isArray(detectors) || detectors.length === 0 || detectors.some((id) => typeof id !== 'string' || id.length === 0)) return undefined;
  if (!Array.isArray(withheldLines) || withheldLines.length === 0) return undefined;
  let previous = 0;
  for (let index = 0; index < withheldLines.length; index += 1) {
    const line = at(withheldLines, index);
    if (typeof line !== 'number' || !Number.isInteger(line) || line <= previous) return undefined;
    previous = line;
  }
  return {
    bytes: copy,
    detectors: [...(detectors as readonly string[])],
    withheldLines: [...(withheldLines as readonly number[])],
  };
}

/** The policy's decision, or `unclassifiable-excluded` when there is none the capability can read. */
function decisionOf(screen: SourceScreen, file: SourceFile): SourceDecision {
  if (!file.pathIsUtf8 || file.kind === 'submodule') return { admit: false, class: 'unclassifiable-excluded' };
  let decision: unknown;
  try {
    decision = screen.decide(file.path, file.bytes, file.kind);
  } catch {
    return { admit: false, class: 'unclassifiable-excluded' };
  }
  try {
    if (typeof decision !== 'object' || decision === null) return { admit: false, class: 'unclassifiable-excluded' };
    const { admit, class: withheldAs, redacted } = decision as { admit?: unknown; class?: unknown; redacted?: unknown };
    if (admit === true && (withheldAs === undefined || oneOf(CONTENT_CLASSES, withheldAs))) {
      // A NUL body must stay excluded whole, even if a substitute screen would admit it or redact a span.
      if (file.bytes.includes(0)) return { admit: false, class: 'unclassifiable-excluded' };
      if (redacted === undefined) return withheldAs === undefined ? { admit: true } : { admit: true, class: withheldAs };
      const checked = validRedacted(redacted);
      if (checked === undefined) return { admit: false, class: 'unclassifiable-excluded' };
      return withheldAs === undefined ? { admit: true, redacted: checked } : { admit: true, class: withheldAs, redacted: checked };
    }
    if (admit === false && oneOf(WITHHOLDING, withheldAs)) return { admit: false, class: withheldAs };
    return { admit: false, class: 'unclassifiable-excluded' };
  } catch {
    return { admit: false, class: 'unclassifiable-excluded' };
  }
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
  const admittedBytes = new Map<string, Uint8Array>();
  const withheldLines = new Map<string, readonly number[]>();
  for (const file of files) {
    const digest = sha256(file.bytes);
    const decision = decisionOf(screen, file);
    if (decision.admit) {
      if (decision.redacted !== undefined) {
        const redactedDigest = sha256(decision.redacted.bytes);
        admitted.push({
          path: file.path,
          sha256: redactedDigest,
          ...(decision.class === undefined ? {} : { class: decision.class }),
          redactedLines: decision.redacted.withheldLines.length,
        });
        admittedBytes.set(file.path, decision.redacted.bytes);
        withheldLines.set(file.path, decision.redacted.withheldLines);
        excluded.push({
          path: recordablePath(screen, file.path),
          sha256: digest,
          policy: screen.policyIdentity,
          class: 'redacted-span',
          detectors: decision.redacted.detectors,
          withheldLines: decision.redacted.withheldLines,
        });
      } else {
        admitted.push(decision.class === undefined ? { path: file.path, sha256: digest } : { path: file.path, sha256: digest, class: decision.class });
        admittedBytes.set(file.path, file.bytes);
      }
    } else {
      excluded.push({ path: recordablePath(screen, file.path), sha256: digest, policy: screen.policyIdentity, class: decision.class });
    }
  }
  return { admitted: admitted.sort(byPath), excluded: excluded.sort(byPath), admittedBytes, withheldLines };
}

/** The count of excluded items in each of the three classes, every class present, in the clause's order. */
export function exclusionCounts(excluded: readonly { readonly class: ExclusionClass }[]): Readonly<Record<ExclusionClass, number>> {
  const counts: Record<ExclusionClass, number> = { 'excluded-artifact': 0, 'unclassifiable-excluded': 0, 'redacted-span': 0 };
  for (const item of excluded) put(counts, item.class, entry(counts, item.class) + 1);
  return Object.fromEntries(EXCLUSION_CLASSES.map((name) => [name, entry(counts, name)])) as Record<ExclusionClass, number>;
}
