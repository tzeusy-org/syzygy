// The declared screening policy, read for one run (PEX-REQ-002, PEX-REQ-003; task 1.2; design A-445).
//
// Which file: `.syzygy/governance/policies/POLARIS-BUTLERS-SECRET-CLASSIFICATION-POLICY-CANDIDATE.json` of this Syzygy
// checkout, the one secret-detection policy declared under SEC-5 in `.syzygy/governance/`. It is both the policy that screens
// and the policy that classifies content into the seven classes of RFC5-14 (U-8 of the specification asked this task to name
// both): its `publicSourceScope`, written to admit arbitrary repositories to Polaris, supplies the classification rules. The
// file is found beside the command's own module, never in the subject or the working directory, so a policy file a subject
// carries is data and never policy. Its identity in every run record is the SHA-256 of its bytes.
//
// What is applied, and nothing is weakened:
//   - every detector of the policy (`detectors`) and of its public-source scope (`publicSourceScope.scopeDetectors`), compiled
//     by `compileDetectors` of `@syzygy/three-surface-poc-core/screening`, the maintained set; no detector is recovered from the
//     tag `polaris-v1-final`. A detector the compiler refuses refuses the whole policy;
//   - the denied paths of `sourceAdmission`, by `deniedPathReason` of the same entry;
//   - the whole-artifact rule of `publicSourceScope.secretRedaction` for generated text;
//   - the classification rules of `publicSourceScope.contentClassification`.
// The match positions a redaction needs are found from the same detector strings the compiler accepted; whatever a redaction
// leaves is screened again by the compiled detectors, so a position found wrongly withholds more, never less.
// A file that is missing, unreadable, not JSON, or lacking any field above is no policy: the run stops before reading source.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { compileDetectors, deniedPathReason, type SecretDetector as PolicyDetector } from '@syzygy/three-surface-poc-core/screening';
import { sourceScreen, type ClassificationRules, type DeclaredPolicy, type SecretDetector } from '@syzygy/polaris-explanation';
import type { PolicyLoad } from './command.js';

/** The declared policy file of this checkout. */
export const DECLARED_POLICY_FILE = fileURLToPath(
  new URL('../../../../.syzygy/governance/policies/POLARIS-BUTLERS-SECRET-CLASSIFICATION-POLICY-CANDIDATE.json', import.meta.url),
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

/** Where each declared detector matches, from the same strings the compiler accepted. */
function rangesOf(detector: PolicyDetector): (subject: string) => [number, number][] {
  if (detector.kind === 'literal-fragment') {
    return (subject) => {
      const found: [number, number][] = [];
      for (const value of detector.values) {
        for (let at = subject.indexOf(value); at !== -1; at = subject.indexOf(value, at + 1)) found.push([at, at + value.length]);
      }
      return found;
    };
  }
  const flags = detector.flags.includes('g') ? detector.flags : `${detector.flags}g`;
  return (subject) => {
    const found: [number, number][] = [];
    for (const match of subject.matchAll(new RegExp(detector.pattern, flags))) {
      if (match[0].length > 0) found.push([match.index, match.index + match[0].length]);
    }
    return found;
  };
}

function classificationRules(scope: Json): ClassificationRules {
  const where = 'publicSourceScope.contentClassification';
  const rules = objectAt(scope, 'contentClassification', 'publicSourceScope');
  const docs = (rules['rules'] as unknown[] | undefined)?.find((rule) => isObject(rule) && rule['class'] === 'project-documentation');
  const code = (rules['rules'] as unknown[] | undefined)?.find((rule) => isObject(rule) && rule['class'] === 'code-content');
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
    const detectors: SecretDetector[] = compiled.map((detector, index) => ({ id: detector.id, matches: detector.matches, ranges: rangesOf(declared[index]!) }));
    const redaction = objectAt(scope, 'secretRedaction', 'publicSourceScope');
    const linePattern = text(redaction, 'wholeArtifactLinePattern', 'publicSourceScope.secretRedaction');
    let line: RegExp;
    try {
      line = new RegExp(linePattern, 'u');
    } catch {
      throw new PolicyFault('publicSourceScope.secretRedaction.wholeArtifactLinePattern does not compile');
    }
    const admission = objectAt(document, 'sourceAdmission', 'policy');
    const denied = {
      basenames: strings(admission, 'deniedPathBasenames', 'sourceAdmission'),
      prefixes: strings(admission, 'deniedPathPrefixes', 'sourceAdmission'),
      suffixes: strings(admission, 'deniedPathSuffixes', 'sourceAdmission'),
    };
    return {
      identity: createHash('sha256').update(bytes).digest('hex'),
      detectors,
      wholeArtifact: {
        detectorIds: strings(redaction, 'wholeArtifactDetectors', 'publicSourceScope.secretRedaction'),
        line: (candidate) => line.test(candidate),
        fragments: strings(redaction, 'wholeArtifactFragments', 'publicSourceScope.secretRedaction'),
      },
      deniedPath: (path) => deniedPathReason(path, denied),
      classification: classificationRules(scope),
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
  if ('fault' in policy) return { unreadable: `the declared policy ${file} cannot be used: ${policy.fault}` };
  return { screen: sourceScreen(policy), policy };
}
