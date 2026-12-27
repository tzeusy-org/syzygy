// Fail-closed SEC-5 secret screening for pinned source files and authored Folio strings.
// Strictly validates every required section of the adopted policy JSON (never falls back silently)
// and enforces exact redactedClasses eligibility (code-content + project-documentation only).
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256 } from '@syzygy/support';
import {
  compileDetectors,
  deniedPathReason,
  type DeniedPathRules,
  type SecretDetector,
} from '@syzygy/three-surface-poc-core/screening';
import type { PinnedSourceFile, TextScreener } from '../core/edition.js';

export const DEFAULT_POLICY_RELATIVE_PATH =
  '.syzygy/governance/policies/POLARIS-EXPLANATION-SECRET-CLASSIFICATION-POLICY-v1.json';

export const REDACTED_LINE_MARKER = '[REDACTED:SEC-5]';

export type ContentClass = 'code-content' | 'project-documentation' | 'governance-text' | 'indeterminate';

interface DetectorMatcher {
  readonly id: string;
  readonly raw: SecretDetector;
  readonly matches: (text: string) => boolean;
  readonly findMatchOffsets: (text: string) => readonly { readonly start: number; readonly end: number }[];
}

interface PathClassificationRules {
  readonly sourceExtensions: readonly string[];
  readonly governanceTextPaths: ReadonlySet<string>;
  readonly rootStems: ReadonlySet<string>;
  readonly documentSuffixes: readonly string[];
  readonly docTreeRoots: ReadonlySet<string>;
  readonly docTreeExtensions: readonly string[];
  readonly docExcludedTokens: ReadonlySet<string>;
  readonly docTokenSeparators: string;
  readonly docTxtExcludedNames: ReadonlySet<string>;
  readonly docTxtExcludedPrefixes: readonly string[];
  readonly licenseTreeRoots: ReadonlySet<string>;
  readonly licenseTreeSuffixes: readonly string[];
}

export interface LoadedScreeningPolicy {
  readonly policyPath: string;
  readonly policyId: string;
  readonly policyVersion: string;
  readonly policySha256: string;
  readonly detectors: readonly DetectorMatcher[];
  readonly deniedPathRules: DeniedPathRules;
  readonly redactedClasses: ReadonlySet<string>;
  readonly wholeArtifactDetectors: ReadonlySet<string>;
  readonly wholeArtifactLinePattern: RegExp;
  readonly wholeArtifactFragments: readonly string[];
  readonly guardLines: number;
  readonly classification: PathClassificationRules;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function requireString(obj: Record<string, unknown>, key: string, ctx: string): string {
  const val = obj[key];
  if (typeof val !== 'string' || val.trim().length === 0) {
    throw new Error(`SEC-5 fail-closed: ${ctx}.${key} must be a non-empty string`);
  }
  return val;
}

function requireStringArray(obj: Record<string, unknown>, key: string, ctx: string, allowEmpty = false): readonly string[] {
  const val = obj[key];
  if (!Array.isArray(val) || (!allowEmpty && val.length === 0) || val.some((x) => typeof x !== 'string')) {
    throw new Error(`SEC-5 fail-closed: ${ctx}.${key} must be a ${allowEmpty ? '' : 'non-empty '}string array`);
  }
  return val as readonly string[];
}

function requireRecord(obj: Record<string, unknown>, key: string, ctx: string): Record<string, unknown> {
  const val = obj[key];
  if (!isRecord(val)) {
    throw new Error(`SEC-5 fail-closed: ${ctx}.${key} must be an object`);
  }
  return val;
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
      re.lastIndex = m.index + 1;
    }
    return spans;
  };
}

/** Loads, strictly validates, and compiles the SEC-5 secret classification policy fail-closed. */
export function loadScreeningPolicy(policyPath?: string): LoadedScreeningPolicy {
  const targetPath = policyPath ?? resolveDefaultPolicyPath();
  let parsed: Record<string, unknown>;
  let policySha256: string;
  try {
    const rawBytes = readFileSync(targetPath);
    policySha256 = sha256(rawBytes);
    const raw = rawBytes.toString('utf8');
    const obj: unknown = JSON.parse(raw);
    if (!isRecord(obj)) {
      throw new Error('policy root is not a JSON object');
    }
    parsed = obj;
  } catch (err) {
    const detail = err instanceof SyntaxError ? 'invalid JSON syntax' : err instanceof Error ? err.message : String(err);
    throw new Error(`SEC-5 fail-closed: cannot load secret classification policy ${targetPath}: ${detail}`);
  }

  const policyId = requireString(parsed, 'policyId', 'policy');
  const policyVersion = requireString(parsed, 'policyVersion', 'policy');

  if (!Array.isArray(parsed['detectors']) || parsed['detectors'].length === 0) {
    throw new Error('SEC-5 fail-closed: policy.detectors must be a non-empty array');
  }
  const baseDetectors = parsed['detectors'] as readonly SecretDetector[];

  const sourceAdmission = requireRecord(parsed, 'sourceAdmission', 'policy');
  const deniedPathRules: DeniedPathRules = {
    basenames: requireStringArray(sourceAdmission, 'deniedPathBasenames', 'policy.sourceAdmission'),
    prefixes: requireStringArray(sourceAdmission, 'deniedPathPrefixes', 'policy.sourceAdmission'),
    suffixes: requireStringArray(sourceAdmission, 'deniedPathSuffixes', 'policy.sourceAdmission'),
  };

  const publicScope = requireRecord(parsed, 'publicSourceScope', 'policy');
  const scopeDetectorsObj = requireRecord(publicScope, 'scopeDetectors', 'policy.publicSourceScope');
  if (!Array.isArray(scopeDetectorsObj['detectors']) || scopeDetectorsObj['detectors'].length === 0) {
    throw new Error('SEC-5 fail-closed: policy.publicSourceScope.scopeDetectors.detectors must be a non-empty array');
  }
  const scopeDetectors = scopeDetectorsObj['detectors'] as readonly SecretDetector[];

  const combinedRaw: SecretDetector[] = [...baseDetectors, ...scopeDetectors];
  const compiled = compileDetectors({ detectors: combinedRaw });
  const detectors: DetectorMatcher[] = compiled.map((c, idx) => ({
    id: c.id,
    raw: combinedRaw[idx]!,
    matches: c.matches,
    findMatchOffsets: buildOffsetFinder(combinedRaw[idx]!),
  }));

  const redaction = requireRecord(publicScope, 'secretRedaction', 'policy.publicSourceScope');
  const redactedClasses = new Set<string>(
    requireStringArray(redaction, 'redactedClasses', 'policy.publicSourceScope.secretRedaction'),
  );
  const wholeArtifactDetectors = new Set<string>(
    requireStringArray(redaction, 'wholeArtifactDetectors', 'policy.publicSourceScope.secretRedaction'),
  );
  const wholePatternStr = requireString(redaction, 'wholeArtifactLinePattern', 'policy.publicSourceScope.secretRedaction');
  let wholeArtifactLinePattern: RegExp;
  try {
    wholeArtifactLinePattern = new RegExp(wholePatternStr);
  } catch (err) {
    throw new Error(
      `SEC-5 fail-closed: wholeArtifactLinePattern failed to compile: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  const wholeArtifactFragments = requireStringArray(
    redaction,
    'wholeArtifactFragments',
    'policy.publicSourceScope.secretRedaction',
  );
  const guardLinesRaw = redaction['guardLines'];
  if (typeof guardLinesRaw !== 'number' || !Number.isInteger(guardLinesRaw) || guardLinesRaw < 0) {
    throw new Error('SEC-5 fail-closed: policy.publicSourceScope.secretRedaction.guardLines must be a non-negative integer');
  }

  const contentClassification = requireRecord(publicScope, 'contentClassification', 'policy.publicSourceScope');
  const rulesRaw = contentClassification['rules'];
  if (!Array.isArray(rulesRaw)) {
    throw new Error('SEC-5 fail-closed: policy.publicSourceScope.contentClassification.rules must be an array');
  }
  const codeRule = rulesRaw.find((r) => isRecord(r) && r['class'] === 'code-content') as Record<string, unknown> | undefined;
  const docRule = rulesRaw.find((r) => isRecord(r) && r['class'] === 'project-documentation') as Record<string, unknown> | undefined;
  if (!codeRule || !docRule) {
    throw new Error('SEC-5 fail-closed: policy contentClassification must declare code-content and project-documentation rules');
  }

  const classification: PathClassificationRules = {
    sourceExtensions: requireStringArray(codeRule, 'sourceExtensions', 'contentClassification.code-content'),
    governanceTextPaths: new Set(
      requireStringArray(contentClassification, 'governanceTextPaths', 'contentClassification', true),
    ),
    rootStems: new Set(requireStringArray(docRule, 'rootStems', 'contentClassification.project-documentation')),
    documentSuffixes: requireStringArray(docRule, 'documentSuffixes', 'contentClassification.project-documentation'),
    docTreeRoots: new Set(requireStringArray(docRule, 'docTreeRoots', 'contentClassification.project-documentation')),
    docTreeExtensions: requireStringArray(docRule, 'docTreeExtensions', 'contentClassification.project-documentation'),
    docExcludedTokens: new Set(requireStringArray(docRule, 'docExcludedTokens', 'contentClassification.project-documentation')),
    docTokenSeparators: requireString(docRule, 'docTokenSeparators', 'contentClassification.project-documentation'),
    docTxtExcludedNames: new Set(requireStringArray(docRule, 'docTxtExcludedNames', 'contentClassification.project-documentation', true)),
    docTxtExcludedPrefixes: requireStringArray(docRule, 'docTxtExcludedPrefixes', 'contentClassification.project-documentation', true),
    licenseTreeRoots: new Set(requireStringArray(docRule, 'licenseTreeRoots', 'contentClassification.project-documentation')),
    licenseTreeSuffixes: requireStringArray(docRule, 'licenseTreeSuffixes', 'contentClassification.project-documentation'),
  };

  return {
    policyPath: targetPath,
    policyId,
    policyVersion,
    policySha256,
    detectors,
    deniedPathRules,
    redactedClasses,
    wholeArtifactDetectors,
    wholeArtifactLinePattern,
    wholeArtifactFragments,
    guardLines: guardLinesRaw,
    classification,
  };
}

function foldAsciiLower(s: string): string {
  return s.replace(/[A-Z]/gu, (c) => String.fromCharCode(c.charCodeAt(0) + 32));
}

function splitTokens(name: string, seps: string): string[] {
  const sepSet = new Set(seps.split(''));
  const words: string[] = [];
  let cur = '';
  for (const ch of name) {
    if (sepSet.has(ch)) {
      if (cur.length > 0) words.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.length > 0) words.push(cur);
  return words;
}

/** Classifies a repository-relative path into the policy's closed RFC5-14 content classes. */
export function classifyPathForRedaction(relPath: string, policy: LoadedScreeningPolicy): ContentClass {
  if (relPath.length === 0 || relPath.startsWith('/') || relPath.endsWith('/') || relPath.includes('\\')) {
    return 'indeterminate';
  }
  const segs = relPath.split('/');
  if (segs.some((s) => s.length === 0 || s === '.' || s === '..')) {
    return 'indeterminate';
  }
  const rules = policy.classification;
  const finalSeg = segs[segs.length - 1]!;
  const foldedSegs = segs.map(foldAsciiLower);
  const foldedFinal = foldedSegs[foldedSegs.length - 1]!;

  const isCode = rules.sourceExtensions.some((ext) => finalSeg.endsWith(ext) && finalSeg.length > ext.length);
  const isGov = segs.length === 1 && rules.governanceTextPaths.has(foldedFinal);

  let isDoc = false;
  if (segs.length === 1) {
    let stem = foldedFinal;
    if (/^[0-9]{2}-/u.test(stem)) stem = stem.slice(3);
    for (const suf of rules.documentSuffixes) {
      if (suf === '' ? rules.rootStems.has(stem) : stem.endsWith(suf) && rules.rootStems.has(stem.slice(0, -suf.length))) {
        isDoc = true;
        break;
      }
    }
  } else if (rules.docTreeRoots.has(foldedSegs[0]!)) {
    const ext = rules.docTreeExtensions.find((e) => foldedFinal.endsWith(e) && foldedFinal.length > e.length);
    if (ext !== undefined) {
      const txtExcluded =
        ext === '.txt'
        && (rules.docTxtExcludedNames.has(foldedFinal)
          || rules.docTxtExcludedPrefixes.some((p) => foldedFinal.startsWith(p)));
      if (!txtExcluded) {
        const stem = foldedFinal.slice(0, -ext.length);
        const dirsAfterRoot = foldedSegs.slice(1, -1);
        const hasExcluded =
          dirsAfterRoot.some((d) => splitTokens(d, rules.docTokenSeparators).some((w) => rules.docExcludedTokens.has(w)))
          || splitTokens(stem, rules.docTokenSeparators).some((w) => rules.docExcludedTokens.has(w));
        if (!hasExcluded) isDoc = true;
      }
    }
  } else if (segs.length === 2 && rules.licenseTreeRoots.has(foldedSegs[0]!)) {
    const ext = rules.licenseTreeSuffixes.find((e) => foldedFinal.endsWith(e) && foldedFinal.length > e.length);
    if (ext !== undefined) {
      const stem = foldedFinal.slice(0, -ext.length);
      const hasExcluded = splitTokens(stem, rules.docTokenSeparators).some((w) => rules.docExcludedTokens.has(w));
      if (!hasExcluded) isDoc = true;
    }
  }

  const matches = [
    ...(isCode ? (['code-content'] as const) : []),
    ...(isDoc ? (['project-documentation'] as const) : []),
    ...(isGov ? (['governance-text'] as const) : []),
  ];
  if (matches.length !== 1) return 'indeterminate';
  return matches[0]!;
}

export type ScreenedFileOutcome =
  | { readonly outcome: 'clean'; readonly contentClass: ContentClass; readonly file: PinnedSourceFile }
  | { readonly outcome: 'redacted-span'; readonly contentClass: ContentClass; readonly detectors: readonly string[]; readonly file: PinnedSourceFile }
  | {
      readonly outcome: 'withheld';
      readonly contentClass?: ContentClass;
      readonly reason:
        | 'denied-path'
        | 'unclassifiable-excluded'
        | 'contains-nul'
        | 'not-utf-8'
        | 'secret-matched'
        | 'secret-matched-rescreen';
      readonly detail?: string;
      readonly detectors?: readonly string[];
      readonly sha256?: string;
    };

function splitLinesWithOffsets(text: string): { readonly lines: string[]; readonly starts: number[] } {
  if (text.length === 0) {
    return { lines: [], starts: [] };
  }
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
  return lo + 1;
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

/** Screens a pinned file's exact Git blob bytes under SEC-5 (span redaction on eligible classes only). */
export function screenPinnedFile(
  relPath: string,
  rawBytes: Uint8Array,
  policy: LoadedScreeningPolicy,
): ScreenedFileOutcome {
  const denied = deniedPathReason(relPath, policy.deniedPathRules);
  if (denied !== undefined) {
    return { outcome: 'withheld', reason: 'denied-path', detail: denied };
  }
  const contentClass = classifyPathForRedaction(relPath, policy);
  const digest = sha256(rawBytes);
  // SEC-5 fail-closed classification: unclassifiable (indeterminate) files are always excluded whole.
  if (contentClass === 'indeterminate') {
    return { outcome: 'withheld', contentClass, reason: 'unclassifiable-excluded', sha256: digest };
  }
  if (rawBytes.includes(0)) {
    return { outcome: 'withheld', contentClass, reason: 'contains-nul', sha256: digest };
  }
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(rawBytes);
  } catch {
    return { outcome: 'withheld', contentClass, reason: 'not-utf-8', sha256: digest };
  }

  const pathHit = detectAll(policy, relPath);
  if (pathHit.detectors.length > 0) {
    return { outcome: 'withheld', contentClass, reason: 'secret-matched', detectors: pathHit.detectors, sha256: digest };
  }

  const { lines, starts } = splitLinesWithOffsets(text);
  const bodyHit = detectAll(policy, text);
  if (bodyHit.detectors.length === 0) {
    return {
      outcome: 'clean',
      contentClass,
      file: {
        sha256: digest,
        lineCount: lines.length,
        lines,
        redactedLines: [],
      },
    };
  }

  // Span redaction applies ONLY to policy.redactedClasses (code-content and project-documentation).
  // governance-text, indeterminate files, and whole-artifact detectors are withheld whole (fail closed).
  if (bodyHit.forceWhole || !policy.redactedClasses.has(contentClass)) {
    return { outcome: 'withheld', contentClass, reason: 'secret-matched', detectors: bodyHit.detectors, sha256: digest };
  }

  const withheldLineSet = new Set<number>();
  for (const d of policy.detectors) {
    if (!bodyHit.detectors.includes(d.id)) continue;
    const spans = d.findMatchOffsets(text);
    if (spans.length === 0) {
      return { outcome: 'withheld', contentClass, reason: 'secret-matched', detectors: bodyHit.detectors, sha256: digest };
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
  const emptyRetained = lines.map((line, i) => (withheldLineSet.has(i + 1) ? '' : line)).join('\n');
  const emptyRescreenHit = detectAll(policy, emptyRetained);
  if (emptyRescreenHit.detectors.length > 0) {
    return {
      outcome: 'withheld',
      contentClass,
      reason: 'secret-matched-rescreen',
      detectors: emptyRescreenHit.detectors,
      sha256: digest,
    };
  }

  const retainedLines = lines.map((line, i) => (withheldLineSet.has(i + 1) ? REDACTED_LINE_MARKER : line));
  const markedRescreenHit = detectAll(policy, retainedLines.join('\n'));
  if (markedRescreenHit.detectors.length > 0) {
    return {
      outcome: 'withheld',
      contentClass,
      reason: 'secret-matched-rescreen',
      detectors: markedRescreenHit.detectors,
      sha256: digest,
    };
  }
  return {
    outcome: 'redacted-span',
    contentClass,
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
