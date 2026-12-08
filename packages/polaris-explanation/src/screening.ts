// Secret screening (PEX-REQ-002): content that matches the secret-detection policy, or that the policy cannot classify, is not
// sent, kept or rendered. The policy is the one declared under SEC-5 in `.syzygy/governance/`; the command reads that file,
// compiles its detectors through `@syzygy/three-surface-poc-core/screening` (the maintained set, A-445) and hands them here as
// an input. Nothing in the subject, and no setting, recipe or session output, reaches this module as policy.
//
// Two screens are built from one declared policy:
//   - the source screen, for each file of the pinned commit: a denied path, a detector match on the path or the body, a NUL
//     byte, a body that is not strict UTF-8, a symbolic link or a path no classification rule places withholds the whole file;
//   - the generated-text screen, for what a session hands back and what the capability builds to hand over (prose, page titles,
//     labels, file names, link text): a match is redacted in place, its span replaced by a marker that says content was
//     withheld, and named by line, column and digest. A match the screen cannot place, a match of a whole-artifact detector
//     (a private key's header, whose body follows on lines no detector matches), a key-block line or fragment, and any match
//     left after redaction withhold the whole text instead.
// Every path fails closed: a policy with no detector, a detector that throws and a text that does not decode withhold.
import { decodeUtf8, sha256 } from '@syzygy/support';
import { classifyPath, type ClassificationRules } from './classification.js';
import type { SourceDecision, SourceScreen } from './source-preparation.js';
import { isUnknown, type WithholdingClass } from './vocabulary.js';

/** One detector of the declared policy, compiled by the command from the policy file's own strings. */
export interface SecretDetector {
  readonly id: string;
  readonly matches: (text: string) => boolean;
  /** Where in `text` it matches, as `[start, end)` offsets. An empty list for a text it matches means it cannot place the match. */
  readonly ranges: (text: string) => readonly (readonly [number, number])[];
}

/** The policy's rule for a match that a span redaction cannot hold (`publicSourceScope.secretRedaction`). */
export interface WholeArtifactRule {
  readonly detectorIds: readonly string[];
  readonly line: (line: string) => boolean;
  readonly fragments: readonly string[];
}

/** The declared policy, as the command read it: its identity is the SHA-256 of the file's bytes. */
export interface DeclaredPolicy {
  readonly identity: string;
  readonly detectors: readonly SecretDetector[];
  readonly wholeArtifact: WholeArtifactRule;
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

/** One span withheld from a generated text: where it stood (1-based line and column, in UTF-16 units) and its digest. */
export interface RedactedSpan {
  readonly line: number;
  readonly column: number;
  readonly sha256: string;
}

export type GeneratedScreening =
  | { readonly kind: 'clean'; readonly text: string }
  | { readonly kind: 'redacted'; readonly text: string; readonly spans: readonly RedactedSpan[] }
  | { readonly kind: 'withheld'; readonly class: WithholdingClass; readonly sha256: string };

/** Lines split at LF, CRLF or CR, each without its terminator. */
const linesOf = (text: string): string[] => text.split(/\r\n|\r|\n/u);

function position(text: string, offset: number): { readonly line: number; readonly column: number } {
  let line = 1;
  let start = 0;
  for (let index = 0; index < offset; index += 1) {
    const character = text[index];
    if (character === '\n' || (character === '\r' && text[index + 1] !== '\n')) {
      line += 1;
      start = index + 1;
    }
  }
  return { line, column: offset - start + 1 };
}

/** Screens one generated text: clean, redacted in place with a marker per span, or withheld whole. */
export function screenGenerated(policy: DeclaredPolicy, text: string): GeneratedScreening {
  const withheld = (withheldAs: WithholdingClass): GeneratedScreening => ({ kind: 'withheld', class: withheldAs, sha256: sha256(text) });
  const found = matching(policy, text);
  if (found === 'fault') return withheld('unclassifiable-excluded');
  if (found.length === 0) return { kind: 'clean', text };
  const rule = policy.wholeArtifact;
  if (found.some((id) => rule.detectorIds.includes(id))) return withheld('excluded-artifact');
  if (rule.fragments.some((fragment) => text.includes(fragment))) return withheld('excluded-artifact');
  try {
    if (linesOf(text).some((line) => rule.line(line))) return withheld('excluded-artifact');
  } catch {
    return withheld('unclassifiable-excluded');
  }
  const ranges: [number, number][] = [];
  try {
    for (const detector of policy.detectors) {
      if (!found.includes(detector.id)) continue;
      const placed = detector.ranges(text);
      if (placed.length === 0) return withheld('excluded-artifact');
      for (const [start, end] of placed) {
        if (!(Number.isInteger(start) && Number.isInteger(end) && start >= 0 && end > start && end <= text.length)) return withheld('excluded-artifact');
        ranges.push([start, end]);
      }
    }
  } catch {
    return withheld('unclassifiable-excluded');
  }
  ranges.sort((left, right) => left[0] - right[0] || left[1] - right[1]);
  const merged: [number, number][] = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last !== undefined && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([range[0], range[1]]);
  }
  let result = '';
  let cursor = 0;
  const spans: RedactedSpan[] = [];
  for (const [start, end] of merged) {
    result += text.slice(cursor, start) + WITHHELD_MARKER;
    cursor = end;
    spans.push({ ...position(text, start), sha256: sha256(text.slice(start, end)) });
  }
  result += text.slice(cursor);
  const after = matching(policy, result);
  if (after === 'fault') return withheld('unclassifiable-excluded');
  if (after.length > 0) return withheld('excluded-artifact');
  return { kind: 'redacted', text: result, spans };
}

/** Screens generated bytes: a body with a NUL byte or that is not strict UTF-8 cannot be classified and is withheld whole. */
export function screenGeneratedBytes(policy: DeclaredPolicy, bytes: Uint8Array): GeneratedScreening {
  const text = bytes.includes(0) ? undefined : decodeUtf8(bytes);
  if (text === undefined) return { kind: 'withheld', class: 'unclassifiable-excluded', sha256: sha256(bytes) };
  return screenGenerated(policy, text);
}
