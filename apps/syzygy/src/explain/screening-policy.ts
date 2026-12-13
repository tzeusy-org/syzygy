// The declared screening policy, read for one run (PEX-REQ-002, PEX-REQ-003; task 1.2, 1.21; design A-445, A-481).
//
// Which file: `.syzygy/governance/policies/POLARIS-EXPLANATION-SECRET-CLASSIFICATION-POLICY-v1.json` of this Syzygy
// checkout, the secret-detection and classification policy declared under SEC-5 and OWNER-RULING-POLARIS-SPAN-REDACTION-2026-12-11
// (syzygy-08i9, option (c)) for `polaris-explanation` 0.2.13 (replacing A-447's U-8 pointer without disturbing PWB's pre-D10
// act-bound candidate policy). It is both the policy that screens and the policy that classifies content into the seven classes
// of RFC5-14: its `publicSourceScope` supplies the classification rules, scope detectors, and `secretRedaction` rules. The
// file is found beside the command's own module, never in the subject or the working directory, so a policy file a subject
// carries is data and never policy. Its identity in every run record is the SHA-256 of its bytes.
//
// What is applied, and nothing is weakened:
//   - every detector of the policy (`detectors`) and of its public-source scope (`publicSourceScope.scopeDetectors`), compiled
//     by `compileDetectors` of `@syzygy/three-surface-poc-core/screening`, the maintained set; no detector is recovered from the
//     tag `polaris-v1-final`. A detector the compiler refuses refuses the whole policy;
//   - the denied paths of `sourceAdmission`, by `deniedPathReason` of the same entry;
//   - span-level redaction (`redacted-span`, RFC5-17) for source files in `publicSourceScope.secretRedaction.redactedClasses`
//     (`project-documentation` and `code-content`), applying `wholeArtifactDetectors`, `wholeArtifactLinePattern`,
//     `wholeArtifactFragments`, `guardLines`, overlapping span matching, and fail-closed re-screening of retained text;
//   - whole-artifact withholding for every source file outside `redactedClasses` or hitting any whole-artifact guard, and for
//     every generated text item (a body or a file name a session hands back or the run builds to hand over);
//   - the classification rules of `publicSourceScope.contentClassification`.
// A file that is missing, unreadable, not JSON, or lacking any field above (including malformed `secretRedaction`) is no policy:
// the run stops before reading source.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { compileDetectors, deniedPathReason, type SecretDetector as PolicyDetector } from '@syzygy/three-surface-poc-core/screening';
import {
  CONTENT_CLASSES,
  sourceScreen,
  type ClassificationRules,
  type ContentClass,
  type DeclaredPolicy,
  type SecretDetector,
  type SecretRedactionPolicy,
  type SpanMatch,
} from '@syzygy/polaris-explanation';
import type { PolicyLoad } from './command.js';

/** The declared policy file of this checkout. */
export const DECLARED_POLICY_FILE = fileURLToPath(
  new URL('../../../../.syzygy/governance/policies/POLARIS-EXPLANATION-SECRET-CLASSIFICATION-POLICY-v1.json', import.meta.url),
);

type Json = Readonly<Record<string, unknown>>;

class PolicyFault extends Error {}

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);

function field(object: unknown, key: string, where: string): unknown {
  if (!isObject(object) || !(key in object)) throw new PolicyFault(`${where}.${key} is missing`);
  return object[key];
}

function objectAt(object: unknown, key: string, where: string): Json {
  const value = field(object, key, where);
  if (!isObject(value)) throw new PolicyFault(`${where}.${key} is not an object`);
  return value;
}

function strings(object: unknown, key: string, where: string, allowEmpty = false): readonly string[] {
  const value = field(object, key, where);
  if (!Array.isArray(value) || (!allowEmpty && value.length === 0) || value.some((item) => typeof item !== 'string')) {
    throw new PolicyFault(`${where}.${key} is not a list of strings`);
  }
  return value as string[];
}

function text(object: unknown, key: string, where: string): string {
  const value = field(object, key, where);
  if (typeof value !== 'string' || value.length === 0) throw new PolicyFault(`${where}.${key} is not a non-empty string`);
  return value;
}

function classificationRules(scope: Json): ClassificationRules {
  const where = 'publicSourceScope.contentClassification';
  const rules = objectAt(scope, 'contentClassification', 'publicSourceScope');
  const entries = field(rules, 'rules', where);
  if (!Array.isArray(entries) || !entries.every(isObject)) throw new PolicyFault(`${where}.rules is not a list of rules`);
  const docs = entries.find((rule) => rule['class'] === 'project-documentation');
  const code = entries.find((rule) => rule['class'] === 'code-content');
  if (!isObject(docs) || !isObject(code)) throw new PolicyFault(`${where}.rules lacks the code-content or project-documentation rule`);
  const prefix = objectAt(docs, 'rootStemNumericPrefix', `${where}.project-documentation`);
  const digitCount = field(prefix, 'digitCount', 'rootStemNumericPrefix');
  if (typeof digitCount !== 'number' || !Number.isInteger(digitCount) || digitCount < 1) throw new PolicyFault('rootStemNumericPrefix.digitCount is not a positive integer');
  const separators = field(docs, 'docTokenSeparators', `${where}.project-documentation`);
  if (typeof separators !== 'string') throw new PolicyFault('docTokenSeparators is not a string');
  const d = `${where}.project-documentation`;
  return {
    governanceTextPaths: strings(rules, 'governanceTextPaths', where),
    sourceExtensions: strings(code, 'sourceExtensions', `${where}.code-content`),
    rootStems: strings(docs, 'rootStems', d),
    rootStemNumericPrefix: { digitCount, digits: text(prefix, 'digits', 'rootStemNumericPrefix'), separator: text(prefix, 'separator', 'rootStemNumericPrefix') },
    documentSuffixes: strings(docs, 'documentSuffixes', d),
    docTreeRoots: strings(docs, 'docTreeRoots', d),
    docTreeExtensions: strings(docs, 'docTreeExtensions', d),
    docExcludedTokens: strings(docs, 'docExcludedTokens', d),
    docTokenSeparators: separators,
    docTxtExcludedNames: strings(docs, 'docTxtExcludedNames', d, true),
    docTxtExcludedPrefixes: strings(docs, 'docTxtExcludedPrefixes', d, true),
    licenseTreeRoots: strings(docs, 'licenseTreeRoots', d),
    licenseTreeSuffixes: strings(docs, 'licenseTreeSuffixes', d),
  };
}

function spanFinder(detector: PolicyDetector): (body: string) => readonly SpanMatch[] {
  if (detector.kind === 'literal-fragment') {
    const values = [...detector.values];
    return (body: string): readonly SpanMatch[] => {
      const spans: SpanMatch[] = [];
      for (const value of values) {
        let from = 0;
        while (from <= body.length - value.length) {
          const index = body.indexOf(value, from);
          if (index < 0) break;
          spans.push({ start: index, end: index + value.length });
          from = index + 1;
        }
      }
      return spans;
    };
  }
  if (detector.flags.includes('y')) {
    throw new PolicyFault(`detector ${detector.id} uses sticky flag 'y', which cannot scan all offsets`);
  }
  const flags = detector.flags.includes('g') ? detector.flags : `${detector.flags}g`;
  const hasUnicode = flags.includes('u') || flags.includes('v');
  let expression: RegExp;
  try {
    expression = new RegExp(detector.pattern, flags);
  } catch (cause) {
    throw new PolicyFault(`detector ${detector.id} span expression does not compile: ${cause instanceof Error ? cause.message : String(cause)}`);
  }
  return (body: string): readonly SpanMatch[] => {
    const spans: SpanMatch[] = [];
    expression.lastIndex = 0;
    while (expression.lastIndex <= body.length) {
      const match = expression.exec(body);
      if (match === null) break;
      const start = match.index;
      const end = start + match[0].length;
      if (end > start) spans.push({ start, end });
      const step = hasUnicode && (body.codePointAt(start) ?? 0) > 0xffff ? 2 : 1;
      const next = start + step;
      if (next > body.length) break;
      expression.lastIndex = next;
    }
    return spans;
  };
}

function secretRedactionPolicy(scope: Json, detectorIds: ReadonlySet<string>): SecretRedactionPolicy {
  const where = 'publicSourceScope.secretRedaction';
  const redaction = objectAt(scope, 'secretRedaction', 'publicSourceScope');
  if (text(redaction, 'redactionClass', where) !== 'redacted-span') {
    throw new PolicyFault(`${where}.redactionClass must be 'redacted-span'`);
  }
  const knownClasses = new Set<string>(CONTENT_CLASSES);
  const redactedClasses: ContentClass[] = [];
  for (const item of strings(redaction, 'redactedClasses', where, true)) {
    if (!knownClasses.has(item)) throw new PolicyFault(`${where}.redactedClasses names unknown content class ${JSON.stringify(item)}`);
    redactedClasses.push(item as ContentClass);
  }
  const wholeArtifactDetectors = strings(redaction, 'wholeArtifactDetectors', where);
  for (const id of wholeArtifactDetectors) {
    if (!detectorIds.has(id)) throw new PolicyFault(`${where}.wholeArtifactDetectors names undeclared detector ${JSON.stringify(id)}`);
  }
  const linePatternText = text(redaction, 'wholeArtifactLinePattern', where);
  let linePattern: RegExp;
  try {
    linePattern = new RegExp(linePatternText);
  } catch (cause) {
    throw new PolicyFault(`${where}.wholeArtifactLinePattern does not compile: ${cause instanceof Error ? cause.message : String(cause)}`);
  }
  const wholeArtifactFragments = strings(redaction, 'wholeArtifactFragments', where, true);
  if (wholeArtifactFragments.some((fragment) => fragment.length === 0)) {
    throw new PolicyFault(`${where}.wholeArtifactFragments holds an empty string`);
  }
  const guardLines = field(redaction, 'guardLines', where);
  if (typeof guardLines !== 'number' || !Number.isInteger(guardLines) || guardLines < 0) {
    throw new PolicyFault(`${where}.guardLines is not a non-negative integer`);
  }
  return {
    redactedClasses,
    wholeArtifactDetectors,
    wholeArtifactLineMatches: (line: string) => linePattern.test(line),
    wholeArtifactFragments,
    guardLines,
  };
}

/** The policy the file holds, as the core takes it, or why the file holds none. */
export function readDeclaredPolicy(bytes: Uint8Array): DeclaredPolicy | { readonly fault: string } {
  let document: unknown;
  try {
    document = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return { fault: 'the policy file is not UTF-8 JSON' };
  }
  try {
    const scope = objectAt(document, 'publicSourceScope', 'policy');
    const base = field(document, 'detectors', 'policy');
    const added = field(objectAt(scope, 'scopeDetectors', 'publicSourceScope'), 'detectors', 'publicSourceScope.scopeDetectors');
    if (!Array.isArray(base) || !Array.isArray(added)) throw new PolicyFault('the policy detectors are not lists');
    const declared = [...base, ...added] as PolicyDetector[];
    let compiled: ReturnType<typeof compileDetectors>;
    try {
      compiled = compileDetectors({ detectors: declared });
    } catch (cause) {
      throw new PolicyFault(`the policy detectors do not compile: ${cause instanceof Error ? cause.message : String(cause)}`);
    }
    const detectors: SecretDetector[] = compiled.map((detector, index) => ({
      id: detector.id,
      matches: detector.matches,
      findSpans: spanFinder(declared[index]!),
    }));
    const detectorIds = new Set(detectors.map((detector) => detector.id));
    const admission = objectAt(document, 'sourceAdmission', 'policy');
    const denied = {
      basenames: strings(admission, 'deniedPathBasenames', 'sourceAdmission'),
      prefixes: strings(admission, 'deniedPathPrefixes', 'sourceAdmission'),
      suffixes: strings(admission, 'deniedPathSuffixes', 'sourceAdmission'),
    };
    return {
      identity: createHash('sha256').update(bytes).digest('hex'),
      detectors,
      deniedPath: (path) => deniedPathReason(path, denied),
      classification: classificationRules(scope),
      secretRedaction: secretRedactionPolicy(scope, detectorIds),
    };
  } catch (cause) {
    if (cause instanceof PolicyFault) return { fault: cause.message };
    throw cause;
  }
}

/** Reads the declared policy file for a run: the screen and the policy, or why there is none. */
export async function loadDeclaredPolicy(file: string = DECLARED_POLICY_FILE): Promise<PolicyLoad> {
  let bytes: Uint8Array;
  try {
    bytes = await readFile(file);
  } catch (cause) {
    return { unreadable: `the declared policy ${file} cannot be read (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'})` };
  }
  const policy = readDeclaredPolicy(bytes);
  // A compiler diagnostic can quote the policy's own pattern. Only its identity and failure cross into the run.
  if ('fault' in policy) return { unreadable: `the declared policy ${file} cannot be used`, identity: createHash('sha256').update(bytes).digest('hex') };
  return { screen: sourceScreen(policy), policy };
}
