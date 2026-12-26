// Fail-closed SEC-5 secret screening for pinned source files and authored Folio strings.
// Reads the adopted policy JSON (.syzygy/governance/policies/POLARIS-EXPLANATION-SECRET-CLASSIFICATION-POLICY-v1.json)
// and reuses @syzygy/three-surface-poc-core/screening primitives without weakening any check.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256 } from '@syzygy/support';
import {
  compileDetectors,
  deniedPathReason,
  PWB_DENIED_PATH_RULES,
  PWB_SECRET_POLICY,
  type SecretDetector,
} from '@syzygy/three-surface-poc-core/screening';
import type { PinnedSourceFile, TextScreener } from '../core/edition.js';

export const DEFAULT_POLICY_RELATIVE_PATH =
  '.syzygy/governance/policies/POLARIS-EXPLANATION-SECRET-CLASSIFICATION-POLICY-v1.json';

export const REDACTED_LINE_MARKER = '[REDACTED:SEC-5]';

interface DetectorMatcher {
  readonly id: string;
  readonly raw: SecretDetector;
  readonly matches: (text: string) => boolean;
  readonly findMatchOffsets: (text: string) => readonly { readonly start: number; readonly end: number }[];
}

export interface LoadedScreeningPolicy {
  readonly policyPath: string;
  readonly policyId: string;
  readonly policyVersion: string;
  readonly detectors: readonly DetectorMatcher[];
  readonly wholeArtifactDetectors: ReadonlySet<string>;
  readonly wholeArtifactLinePattern: RegExp;
  readonly wholeArtifactFragments: readonly string[];
  readonly guardLines: number;
}

function findPolicyPath(startDir: string): string | null {
  let cur = resolve(startDir);
  for (let depth = 0; depth < 10; depth++) {
    const candidate = join(cur, DEFAULT_POLICY_RELATIVE_PATH);
    if (existsSync(candidate)) return candidate;
    const parent = dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return null;
}

export function resolveDefaultPolicyPath(): string {
  const fromModule = findPolicyPath(dirname(fileURLToPath(import.meta.url)));
  if (fromModule !== null) return fromModule;
  const fromCwd = findPolicyPath(process.cwd());
  if (fromCwd !== null) return fromCwd;
  throw new Error(
    `SEC-5 fail-closed: unable to locate secret classification policy at ${DEFAULT_POLICY_RELATIVE_PATH}`,
  );
}

function buildOffsetFinder(detector: SecretDetector): (text: string) => readonly { readonly start: number; readonly end: number }[] {
  if (detector.kind === 'literal-fragment') {
    return (text) => {
      const spans: { readonly start: number; readonly end: number }[] = [];
      for (const val of detector.values) {
        let pos = 0;
        while (pos < text.length) {
          const idx = text.indexOf(val, pos);
          if (idx === -1) break;
          spans.push({ start: idx, end: idx + val.length });
          pos = idx + 1;
        }
      }
      return spans;
    };
  }
  const flags = detector.flags.includes('g') ? detector.flags : `${detector.flags}g`;
  const re = new RegExp(detector.pattern, flags);
  return (text) => {
    const spans: { readonly start: number; readonly end: number }[] = [];
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const len = Math.max(1, m[0].length);
      spans.push({ start: m.index, end: m.index + len });
      // Advance by 1 to capture overlapping matches per policy rule.
      re.lastIndex = m.index + 1;
    }
    return spans;
  };
}

/** Loads and compiles the SEC-5 secret classification policy fail-closed. */
export function loadScreeningPolicy(policyPath?: string): LoadedScreeningPolicy {
  const targetPath = policyPath ?? resolveDefaultPolicyPath();
  let parsed: Record<string, unknown>;
  try {
    const raw = readFileSync(targetPath, 'utf8');
    const obj: unknown = JSON.parse(raw);
    if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) {
      throw new Error('policy root is not a JSON object');
    }
    parsed = obj as Record<string, unknown>;
  } catch (err) {
    throw new Error(
      `SEC-5 fail-closed: cannot load secret classification policy ${targetPath}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  const policyId = typeof parsed['policyId'] === 'string' ? parsed['policyId'] : PWB_SECRET_POLICY.policyId;
  const policyVersion = typeof parsed['policyVersion'] === 'string' ? parsed['policyVersion'] : PWB_SECRET_POLICY.policyVersion;

  const baseDetectors = Array.isArray(parsed['detectors'])
    ? (parsed['detectors'] as readonly SecretDetector[])
    : PWB_SECRET_POLICY.detectors;

  const publicScope = parsed['publicSourceScope'] as Record<string, unknown> | undefined;
  const scopeDetectorsObj = publicScope?.['scopeDetectors'] as Record<string, unknown> | undefined;
  const scopeDetectors = Array.isArray(scopeDetectorsObj?.['detectors'])
    ? (scopeDetectorsObj['detectors'] as readonly SecretDetector[])
    : [];

  const combinedRaw: SecretDetector[] = [...baseDetectors, ...scopeDetectors];
  const compiled = compileDetectors({ detectors: combinedRaw });
  const detectors: DetectorMatcher[] = compiled.map((c, idx) => ({
    id: c.id,
    raw: combinedRaw[idx]!,
    matches: c.matches,
    findMatchOffsets: buildOffsetFinder(combinedRaw[idx]!),
  }));

  const redaction = publicScope?.['secretRedaction'] as Record<string, unknown> | undefined;
  const wholeArtifactDetectors = new Set<string>(
    Array.isArray(redaction?.['wholeArtifactDetectors'])
      ? (redaction['wholeArtifactDetectors'] as string[])
      : ['private-key-material', 'known-token-formats', 'private-key-header', 'known-token-formats-extended'],
  );
  const wholePatternStr =
    typeof redaction?.['wholeArtifactLinePattern'] === 'string'
      ? redaction['wholeArtifactLinePattern']
      : '^[ \\t]*-{4,}[ \\t]*BEGIN';
  const wholeArtifactLinePattern = new RegExp(wholePatternStr);
  const wholeArtifactFragments = Array.isArray(redaction?.['wholeArtifactFragments'])
    ? (redaction['wholeArtifactFragments'] as string[])
    : ['-----BEGIN ', '---- BEGIN ', 'LS0tLS1CRUdJT', 'LS0tLSBCRUdJT'];
  const guardLines =
    typeof redaction?.['guardLines'] === 'number' && Number.isInteger(redaction['guardLines']) && redaction['guardLines'] >= 0
      ? redaction['guardLines']
      : 1;

  return {
    policyPath: targetPath,
    policyId,
    policyVersion,
    detectors,
    wholeArtifactDetectors,
    wholeArtifactLinePattern,
    wholeArtifactFragments,
    guardLines,
  };
}

export type ScreenedFileOutcome =
  | { readonly outcome: 'clean'; readonly file: PinnedSourceFile }
  | { readonly outcome: 'redacted-span'; readonly detectors: readonly string[]; readonly file: PinnedSourceFile }
  | {
      readonly outcome: 'withheld';
      readonly reason: 'denied-path' | 'contains-nul' | 'not-utf-8' | 'secret-matched' | 'secret-matched-rescreen';
      readonly detail?: string;
      readonly detectors?: readonly string[];
      readonly sha256?: string;
    };

function splitLinesWithOffsets(text: string): { readonly lines: string[]; readonly starts: number[] } {
  const lines: string[] = [];
  const starts: number[] = [];
  let i = 0;
  while (i <= text.length) {
    starts.push(i);
    const lf = text.indexOf('\n', i);
    const cr = text.indexOf('\r', i);
    let end: number;
    let next: number;
    if (lf === -1 && cr === -1) {
      lines.push(text.slice(i));
      break;
    } else if (cr !== -1 && (lf === -1 || cr < lf)) {
      end = cr;
      next = text[cr + 1] === '\n' ? cr + 2 : cr + 1;
    } else {
      end = lf;
      next = lf + 1;
    }
    lines.push(text.slice(i, end));
    i = next;
    if (i === text.length) break;
  }
  return { lines, starts };
}

function lineForOffset(starts: readonly number[], offset: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid]! <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1; // 1-based line number
}

function detectAll(policy: LoadedScreeningPolicy, text: string): { readonly detectors: string[]; readonly forceWhole: boolean } {
  const matched: string[] = [];
  let forceWhole = false;

  for (const d of policy.detectors) {
    if (d.matches(text)) {
      matched.push(d.id);
      if (policy.wholeArtifactDetectors.has(d.id)) forceWhole = true;
    }
  }
  for (const frag of policy.wholeArtifactFragments) {
    if (text.includes(frag)) {
      if (!matched.includes('whole-artifact-fragment')) matched.push('whole-artifact-fragment');
      forceWhole = true;
      break;
    }
  }
  const { lines } = splitLinesWithOffsets(text);
  for (const line of lines) {
    if (policy.wholeArtifactLinePattern.test(line)) {
      if (!matched.includes('whole-artifact-line-pattern')) matched.push('whole-artifact-line-pattern');
      forceWhole = true;
      break;
    }
  }
  return { detectors: matched, forceWhole };
}

/** Screens a pinned file's exact Git blob bytes under SEC-5. */
export function screenPinnedFile(
  relPath: string,
  rawBytes: Uint8Array,
  policy: LoadedScreeningPolicy,
): ScreenedFileOutcome {
  const denied = deniedPathReason(relPath, PWB_DENIED_PATH_RULES);
  if (denied !== undefined) {
    return { outcome: 'withheld', reason: 'denied-path', detail: denied };
  }
  const digest = sha256(rawBytes);
  if (rawBytes.includes(0)) {
    return { outcome: 'withheld', reason: 'contains-nul', sha256: digest };
  }
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(rawBytes);
  } catch {
    return { outcome: 'withheld', reason: 'not-utf-8', sha256: digest };
  }

  // Screen the path itself first too.
  const pathHit = detectAll(policy, relPath);
  if (pathHit.detectors.length > 0) {
    return { outcome: 'withheld', reason: 'secret-matched', detectors: pathHit.detectors, sha256: digest };
  }

  const { lines, starts } = splitLinesWithOffsets(text);
  const bodyHit = detectAll(policy, text);
  if (bodyHit.detectors.length === 0) {
    return {
      outcome: 'clean',
      file: {
        sha256: digest,
        lineCount: lines.length,
        lines,
        redactedLines: [],
      },
    };
  }

  if (bodyHit.forceWhole) {
    return { outcome: 'withheld', reason: 'secret-matched', detectors: bodyHit.detectors, sha256: digest };
  }

  // Span-redaction eligible: locate every touched line + guardLines before/after.
  const withheldLineSet = new Set<number>();
  for (const d of policy.detectors) {
    if (!bodyHit.detectors.includes(d.id)) continue;
    const spans = d.findMatchOffsets(text);
    if (spans.length === 0) {
      // Fail closed if a match cannot be placed on lines.
      return { outcome: 'withheld', reason: 'secret-matched', detectors: bodyHit.detectors, sha256: digest };
    }
    for (const span of spans) {
      const firstLine = lineForOffset(starts, span.start);
      const lastLine = lineForOffset(starts, Math.max(span.start, span.end - 1));
      const lo = Math.max(1, firstLine - policy.guardLines);
      const hi = Math.min(lines.length, lastLine + policy.guardLines);
      for (let ln = lo; ln <= hi; ln++) withheldLineSet.add(ln);
    }
  }

  const redactedLines = [...withheldLineSet].sort((a, b) => a - b);
  // Re-screen retained text with redacted lines replaced by empty lines.
  const rescreenText = lines.map((line, i) => (withheldLineSet.has(i + 1) ? '' : line)).join('\n');
  const rescreenHit = detectAll(policy, rescreenText);
  if (rescreenHit.detectors.length > 0) {
    return {
      outcome: 'withheld',
      reason: 'secret-matched-rescreen',
      detectors: rescreenHit.detectors,
      sha256: digest,
    };
  }

  const retainedLines = lines.map((line, i) => (withheldLineSet.has(i + 1) ? REDACTED_LINE_MARKER : line));
  return {
    outcome: 'redacted-span',
    detectors: bodyHit.detectors,
    file: {
      sha256: digest,
      lineCount: retainedLines.length,
      lines: retainedLines,
      redactedLines,
      detectors: bodyHit.detectors,
    },
  };
}

/** Fail-closed SEC-5 screener for every authored string in edition.json. Never returns matched secret bytes. */
export function createEditionTextScreener(policy: LoadedScreeningPolicy): TextScreener {
  return (_fieldPath: string, text: string) => {
    const hit = detectAll(policy, text);
    return { matched: hit.detectors.length > 0, detectors: hit.detectors };
  };
}
