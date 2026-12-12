// Secret screening (PEX-REQ-002): content that matches the secret-detection policy, or that the policy cannot classify, is not
// sent, kept or rendered. The policy is the one declared under SEC-5 in `.syzygy/governance/`; the command reads that file,
// compiles its detectors through `@syzygy/three-surface-poc-core/screening` (the maintained set, A-445) and hands them here as
// an input. Nothing in the subject, and no setting, recipe or session output, reaches this module as policy.
//
// Two screens are built from one declared policy:
//   - the source screen, for each file of the pinned commit: a denied path, a detector match on the path, a NUL byte, a body
//     that is not strict UTF-8, a symbolic link or a path no classification rule places withholds the whole file. When a body
//     matches one or more detectors and its content class is listed in `secretRedaction.redactedClasses` (under
//     `OWNER-RULING-POLARIS-SPAN-REDACTION-2026-12-11`, `project-documentation` and `code-content`), the screen applies the
//     declared `secretRedaction` rules: replacing every 1-based line touched by any match (overlapping matches included) plus
//     `guardLines` lines before and after with a fixed line-preserving marker, failing closed to whole-file `excluded-artifact`
//     on any match from `wholeArtifactDetectors`, any line matching `wholeArtifactLinePattern`, any substring in
//     `wholeArtifactFragments`, any unplaceable match, or any detector match or fault when re-screening both the empty-line
//     and marked retained texts;
//   - the generated-text screen, for what a session hands back and what the capability builds to hand over (a file's body, a
//     file name): any detector match ALWAYS withholds the whole item; no span is redacted and no digest of a matched part is
//     made. The caller puts the marker where the item stood and records the item by location, the whole item's digest and the
//     ids of the detectors that matched it.
// Every path fails closed: a policy with no detector, a detector that throws and a text that does not decode withhold.
import { decodeUtf8, sha256 } from '@syzygy/support';
import { classifyPath, type ClassificationRules } from './classification.js';
import { at } from './keyed.js';
import type { RedactedSource, SourceDecision, SourceScreen } from './source-preparation.js';
import { isUnknown, type ContentClass, type WithholdingClass } from './vocabulary.js';

/** One character-offset match `[start, end)` in a decoded text. */
export interface SpanMatch {
  readonly start: number;
  readonly end: number;
}

/** One detector of the declared policy, compiled by the command from the policy file's own strings. `matches` answers whether
 * it matches anywhere in a text; `findSpans` returns every match offset range (overlapping matches included) for source-file
 * span redaction, failing closed to whole-artifact withholding when absent or unplaceable. */
export interface SecretDetector {
  readonly id: string;
  readonly matches: (text: string) => boolean;
  readonly findSpans?: (text: string) => readonly SpanMatch[];
}

/** The declared `publicSourceScope.secretRedaction` rules, validated and compiled by the command from the policy file. */
export interface SecretRedactionPolicy {
  readonly redactedClasses: readonly ContentClass[];
  readonly wholeArtifactDetectors: readonly string[];
  readonly wholeArtifactLineMatches: (line: string) => boolean;
  readonly wholeArtifactFragments: readonly string[];
  readonly guardLines: number;
}

/** The declared policy, as the command read it: its identity is the SHA-256 of the file's bytes. */
export interface DeclaredPolicy {
  readonly identity: string;
  readonly detectors: readonly SecretDetector[];
  readonly deniedPath: (path: string) => string | undefined;
  readonly classification: ClassificationRules;
  readonly secretRedaction?: SecretRedactionPolicy;
}

/** The marker that stands where withheld generated content stood. It holds no character that markup reads. */
export const WITHHELD_MARKER = '[withheld: this content matched the secret-detection policy]';

/** The single-line marker replacing each withheld line in a `redacted-span` source file, preserving 1-to-1 line numbering.
 * It matches no declared detector and holds no character that markup reads. */
export const WITHHELD_LINE_MARKER = '[withheld: line redacted by screening policy]';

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

interface LineSegment {
  readonly start: number;
  readonly content: string;
  readonly terminator: string;
}

/** Splits `text` at CRLF, LF or CR while keeping each line's start offset, content without terminator, and exact terminator. */
function splitLinesWithTerminators(text: string): LineSegment[] {
  const lines: LineSegment[] = [];
  let start = 0;
  let index = 0;
  while (index < text.length) {
    const ch = at(text, index);
    if (ch === '\r') {
      const termEnd = at(text, index + 1) === '\n' ? index + 2 : index + 1;
      lines.push({ start, content: text.slice(start, index), terminator: text.slice(index, termEnd) });
      index = termEnd;
      start = termEnd;
    } else if (ch === '\n') {
      lines.push({ start, content: text.slice(start, index), terminator: '\n' });
      index += 1;
      start = index;
    } else {
      index += 1;
    }
  }
  if (start < text.length) {
    lines.push({ start, content: text.slice(start), terminator: '' });
  }
  return lines;
}

/** The 1-based line number holding character offset `offset`, or undefined when `lines` is empty or `offset` is invalid. */
function lineOf(lines: readonly LineSegment[], offset: number): number | undefined {
  if (lines.length === 0 || !Number.isInteger(offset) || offset < 0) return undefined;
  let lo = 0;
  let hi = lines.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (at(lines, mid)!.start <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

/** UTF-8 bytes of a string, by code point, so the core needs no encoder global. */
function encodeUtf8(text: string): Uint8Array {
  const out: number[] = [];
  for (const char of text) {
    const code = char.codePointAt(0)!;
    if (code < 0x80) out.push(code);
    else if (code < 0x800) out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else if (code < 0x10000) out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    else out.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 0x3f), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
  }
  return Uint8Array.from(out);
}

/** Attempts fail-closed line-preserving `redacted-span` redaction on a matched source body. Returns `undefined` whenever any
 * whole-artifact guard triggers, any match cannot be placed on lines, or re-screening either the empty-line or marked retained
 * text matches any detector or faults. */
function redactSourceBody(
  policy: DeclaredPolicy,
  redaction: SecretRedactionPolicy,
  text: string,
  matchedDetectors: readonly string[],
): RedactedSource | undefined {
  if (!Number.isInteger(redaction.guardLines) || redaction.guardLines < 0) return undefined;
  for (const id of matchedDetectors) {
    if (redaction.wholeArtifactDetectors.includes(id)) return undefined;
  }
  for (const fragment of redaction.wholeArtifactFragments) {
    if (fragment.length > 0 && text.includes(fragment)) return undefined;
  }
  const lines = splitLinesWithTerminators(text);
  if (lines.length === 0) return undefined;
  for (const line of lines) {
    try {
      if (redaction.wholeArtifactLineMatches(line.content)) return undefined;
    } catch {
      return undefined;
    }
  }
  const matchedSet = new Set(matchedDetectors);
  const held = new Set<number>();
  for (const detector of policy.detectors) {
    const didMatch = matchedSet.has(detector.id);
    if (detector.findSpans === undefined) {
      if (didMatch) return undefined;
      continue;
    }
    let spans: readonly SpanMatch[];
    try {
      spans = detector.findSpans(text);
    } catch {
      return undefined;
    }
    if (didMatch && spans.length === 0) return undefined;
    if (!didMatch && spans.length > 0) return undefined;
    for (const span of spans) {
      if (!Number.isInteger(span.start) || !Number.isInteger(span.end) || span.start < 0 || span.end > text.length || span.end <= span.start) {
        return undefined;
      }
      const firstLine = lineOf(lines, span.start);
      const lastLine = lineOf(lines, span.end - 1);
      if (firstLine === undefined || lastLine === undefined) return undefined;
      for (let lineNo = firstLine; lineNo <= lastLine; lineNo += 1) {
        const from = lineNo - redaction.guardLines > 1 ? lineNo - redaction.guardLines : 1;
        const to = lineNo + redaction.guardLines < lines.length ? lineNo + redaction.guardLines : lines.length;
        for (let k = from; k <= to; k += 1) held.add(k);
      }
    }
  }
  if (held.size === 0) return undefined;

  const emptyParts: string[] = [];
  const markedParts: string[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = at(lines, index)!;
    if (held.has(index + 1)) {
      emptyParts.push(line.terminator);
      markedParts.push(`${WITHHELD_LINE_MARKER}${line.terminator}`);
    } else {
      emptyParts.push(`${line.content}${line.terminator}`);
      markedParts.push(`${line.content}${line.terminator}`);
    }
  }
  const emptyRetained = emptyParts.join('');
  const markedRetained = markedParts.join('');

  const rescreenEmpty = matching(policy, emptyRetained);
  if (rescreenEmpty === 'fault' || rescreenEmpty.length > 0) return undefined;
  const rescreenMarked = matching(policy, markedRetained);
  if (rescreenMarked === 'fault' || rescreenMarked.length > 0) return undefined;

  const withheldLines = [...held].sort((left, right) => left - right);
  return {
    bytes: encodeUtf8(markedRetained),
    detectors: matchedDetectors,
    withheldLines,
  };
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
      const contentClass = classifyPath(path, policy.classification);
      if (onBody.length === 0) {
        if (isUnknown(contentClass)) return { admit: false, class: 'unclassifiable-excluded' };
        return { admit: true, class: contentClass };
      }
      if (isUnknown(contentClass)) return { admit: false, class: 'excluded-artifact' };
      const redaction = policy.secretRedaction;
      if (redaction === undefined || !redaction.redactedClasses.includes(contentClass)) {
        return { admit: false, class: 'excluded-artifact' };
      }
      const redacted = redactSourceBody(policy, redaction, text, onBody);
      if (redacted === undefined) return { admit: false, class: 'excluded-artifact' };
      return { admit: true, class: contentClass, redacted };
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
