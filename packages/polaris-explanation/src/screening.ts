// Secret screening (PEX-REQ-002): content that matches the secret-detection policy, or that the policy cannot classify, is not
// sent, kept or rendered. The policy is the one declared under SEC-5 in `.syzygy/governance/`; the command reads that file,
// compiles its detectors through `@syzygy/three-surface-poc-core/screening` (the maintained set, A-445) and hands them here as
// an input. Nothing in the subject, and no setting, recipe or session output, reaches this module as policy.
//
// Two screens are built from one declared policy:
//   - the source screen, for each file of the pinned commit: a denied path, a detector match on the path or the body, a NUL
//     byte, a body that is not strict UTF-8, a symbolic link or a path no classification rule places withholds the whole file;
//   - the generated-text screen, for what a session hands back and what the capability builds to hand over (a file's body, a
//     file name): any detector match withholds the whole item. The policy grants span redaction (`redacted-span`) only to a
//     public repository's project-documentation bodies, and says text an agent session writes "is screened as before", that
//     is excluded whole (`publicSourceScope.secretRedaction.appliesTo`); so no span is redacted and no digest of a matched part
//     is made. The caller puts the marker where the item stood and records the item by location, the whole item's digest and the
//     ids of the detectors that matched it: the fields the policy retains for an item excluded whole (`matchAction.retainedFields`:
//     contentDigest, repositoryRelativePath, detectorId), never the matched text or where in the item it stood.
// Every path fails closed: a policy with no detector, a detector that throws and a text that does not decode withhold.
import { decodeUtf8, sha256 } from '@syzygy/support';
import { classifyPath, type ClassificationRules } from './classification.js';
import type { SourceDecision, SourceScreen } from './source-preparation.js';
import { isUnknown, type WithholdingClass } from './vocabulary.js';

/** One detector of the declared policy, compiled by the command from the policy file's own strings. It answers whether it
 * matches anywhere in a text, at any offset; where it matches is never needed, because a match withholds the whole item. */
export interface SecretDetector {
  readonly id: string;
  readonly matches: (text: string) => boolean;
}

/** The declared policy, as the command read it: its identity is the SHA-256 of the file's bytes. */
export interface DeclaredPolicy {
  readonly identity: string;
  readonly detectors: readonly SecretDetector[];
  readonly deniedPath: (path: string) => string | undefined;
  readonly classification: ClassificationRules;
}

/** The marker that stands where withheld content stood. It holds no character that markup reads. */
export const WITHHELD_MARKER = '[withheld: this content matched the secret-detection policy]';

/** Every detector that matches `text`, in policy order; `fault` when a detector throws or the policy has none. */
function matching(policy: DeclaredPolicy, text: string): readonly string[] | 'fault' {
  if (policy.detectors.length === 0) return 'fault';
  const found: string[] = [];
  for (const detector of policy.detectors) {
    try {
      if (detector.matches(text)) found.push(detector.id);
    } catch {
      return 'fault';
    }
  }
  return found;
}

/** The source screen of a declared policy (PEX-REQ-001's seam). */
export function sourceScreen(policy: DeclaredPolicy): SourceScreen {
  return {
    policyIdentity: policy.identity,
    decide(path: string, bytes: Uint8Array, kind?: 'file' | 'symlink' | 'submodule'): SourceDecision {
      if (kind !== undefined && kind !== 'file') return { admit: false, class: 'unclassifiable-excluded' };
      if (policy.detectors.length === 0) return { admit: false, class: 'unclassifiable-excluded' };
      if (policy.deniedPath(path) !== undefined) return { admit: false, class: 'excluded-artifact' };
      const onPath = matching(policy, path);
      if (onPath === 'fault') return { admit: false, class: 'unclassifiable-excluded' };
      if (onPath.length > 0) return { admit: false, class: 'excluded-artifact' };
      if (bytes.includes(0)) return { admit: false, class: 'unclassifiable-excluded' };
      const text = decodeUtf8(bytes);
      if (text === undefined) return { admit: false, class: 'unclassifiable-excluded' };
      const onBody = matching(policy, text);
      if (onBody === 'fault') return { admit: false, class: 'unclassifiable-excluded' };
      if (onBody.length > 0) return { admit: false, class: 'excluded-artifact' };
      const contentClass = classifyPath(path, policy.classification);
      if (isUnknown(contentClass)) return { admit: false, class: 'unclassifiable-excluded' };
      return { admit: true, class: contentClass };
    },
    redactPath: (path: string): string => {
      const screened = screenGenerated(policy, path);
      return screened.kind === 'withheld' ? WITHHELD_MARKER : screened.text;
    },
  };
}

export type GeneratedScreening =
  | { readonly kind: 'clean'; readonly text: string }
  | {
    readonly kind: 'withheld';
    readonly class: WithholdingClass;
    readonly sha256: string;
    /** The ids of the policy's detectors that matched, in policy order; empty when the item could not be screened at all (a
     * detector threw, the policy has none, or the bytes are not strict UTF-8), which withholds it as unclassifiable. */
    readonly detectors: readonly string[];
  };

/** Screens one generated text item: clean, or withheld whole on any detector match, a fault or a policy with no detector. */
export function screenGenerated(policy: DeclaredPolicy, text: string): GeneratedScreening {
  const found = matching(policy, text);
  if (found === 'fault') return { kind: 'withheld', class: 'unclassifiable-excluded', sha256: sha256(text), detectors: [] };
  if (found.length > 0) return { kind: 'withheld', class: 'excluded-artifact', sha256: sha256(text), detectors: found };
  return { kind: 'clean', text };
}

/** Screens generated bytes: a body with a NUL byte or that is not strict UTF-8 cannot be classified and is withheld whole. */
export function screenGeneratedBytes(policy: DeclaredPolicy, bytes: Uint8Array): GeneratedScreening {
  const text = bytes.includes(0) ? undefined : decodeUtf8(bytes);
  if (text === undefined) return { kind: 'withheld', class: 'unclassifiable-excluded', sha256: sha256(bytes), detectors: [] };
  return screenGenerated(policy, text);
}
