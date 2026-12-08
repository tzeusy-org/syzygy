// Content classification (PEX-REQ-003; RFC5-14): the class of one admitted file of the subject, decided by its path alone under
// the rules of the declared classification policy. The rules are an input: the command reads them from the policy file named
// in `screening.ts` (its `publicSourceScope.contentClassification`), so the file, not this module, is what a run's
// classification-policy identity names. A path no rule places, or one two rules place, is indeterminate and Unknown: the
// capability withholds it as `unclassifiable-excluded` and never sends it (RFC5-15 fails closed).
//
// Three body classes are decided here, as the policy gives them: `governance-text` (a root file named as a project's own policy
// or doctrine text), `code-content` (by source extension) and `project-documentation` (four path rules, of which this capability
// applies three: the fourth, an owner placement, names a repository identity and its commits, and a run of this capability
// carries no repository identity, so it places nothing). `code-structure` is tree metadata with no body, `derived-composites` is
// computed from what a composite embeds, and the policy classifies nothing as `work-history` or `evidence-content`.
import { unknownBecause, type ContentClass, type Unknown } from './vocabulary.js';
import { at } from './keyed.js';

/** The policy's path rules, as `publicSourceScope.contentClassification` of the declared policy file holds them. */
export interface ClassificationRules {
  readonly governanceTextPaths: readonly string[];
  readonly sourceExtensions: readonly string[];
  readonly rootStems: readonly string[];
  /** `rootStemNumericPrefix`: so many ASCII digits from `digits`, then the separator, removed when present. */
  readonly rootStemNumericPrefix: { readonly digitCount: number; readonly digits: string; readonly separator: string };
  readonly documentSuffixes: readonly string[];
  readonly docTreeRoots: readonly string[];
  readonly docTreeExtensions: readonly string[];
  readonly docExcludedTokens: readonly string[];
  readonly docTokenSeparators: string;
  readonly docTxtExcludedNames: readonly string[];
  readonly docTxtExcludedPrefixes: readonly string[];
  readonly licenseTreeRoots: readonly string[];
  readonly licenseTreeSuffixes: readonly string[];
}

/** ASCII A-Z to a-z, and nothing else folded, normalized or decoded. */
const fold = (text: string): string => text.replace(/[A-Z]/gu, (letter) => letter.toLowerCase());

/** A path with an empty, `.` or `..` segment, a backslash, or a leading or trailing `/` matches no rule. */
const wellFormed = (path: string): boolean =>
  path.length > 0 && !path.includes('\\') && path.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..');

function words(name: string, separators: string): string[] {
  const out: string[] = [];
  let current = '';
  for (const character of name) {
    if (separators.includes(character)) {
      out.push(current);
      current = '';
    } else current += character;
  }
  out.push(current);
  return out.filter((word) => word !== '');
}

const holdsExcludedWord = (name: string, rules: ClassificationRules): boolean =>
  words(fold(name), rules.docTokenSeparators).some((word) => rules.docExcludedTokens.includes(word));

function stripNumericPrefix(name: string, rules: ClassificationRules): string {
  const { digitCount, digits, separator } = rules.rootStemNumericPrefix;
  if (name.length <= digitCount + separator.length - 1) return name;
  for (let index = 0; index < digitCount; index += 1) if (!digits.includes(at(name, index)!)) return name;
  return name.slice(digitCount, digitCount + separator.length) === separator ? name.slice(digitCount + separator.length) : name;
}

function rootDocument(segments: readonly string[], rules: ClassificationRules): boolean {
  if (segments.length !== 1) return false;
  const name = stripNumericPrefix(fold(segments[0]!), rules);
  return rules.documentSuffixes.some((suffix) => name.endsWith(suffix) && rules.rootStems.includes(name.slice(0, name.length - suffix.length)));
}

function docsTree(segments: readonly string[], rules: ClassificationRules): boolean {
  if (segments.length < 2 || !rules.docTreeRoots.includes(fold(segments[0]!))) return false;
  const name = fold(segments.at(-1)!);
  const extension = rules.docTreeExtensions.find((candidate) => name.endsWith(candidate) && name.length > candidate.length);
  if (extension === undefined) return false;
  if (segments.slice(1, -1).some((directory) => holdsExcludedWord(directory, rules))) return false;
  if (holdsExcludedWord(name.slice(0, name.length - extension.length), rules)) return false;
  if (name.endsWith('.txt') && (rules.docTxtExcludedNames.includes(name) || rules.docTxtExcludedPrefixes.some((prefix) => name.startsWith(prefix)))) return false;
  return true;
}

function licensesTree(segments: readonly string[], rules: ClassificationRules): boolean {
  if (segments.length !== 2 || !rules.licenseTreeRoots.includes(fold(segments[0]!))) return false;
  const name = fold(segments[1]!);
  const suffix = rules.licenseTreeSuffixes.find((candidate) => name.endsWith(candidate) && name.length > candidate.length);
  return suffix !== undefined && !holdsExcludedWord(name.slice(0, name.length - suffix.length), rules);
}

/** The one content class the rules give `path`, or Unknown when none does or more than one does. */
export function classifyPath(path: string, rules: ClassificationRules): ContentClass | Unknown {
  if (!wellFormed(path)) return unknownBecause('the path is not a well-formed repository-relative path');
  const segments = path.split('/');
  const last = segments.at(-1)!;
  const classes: ContentClass[] = [];
  if (segments.length === 1 && rules.governanceTextPaths.includes(fold(last))) classes.push('governance-text');
  if (rules.sourceExtensions.some((extension) => last.endsWith(extension))) classes.push('code-content');
  const documentation = [rootDocument(segments, rules), docsTree(segments, rules), licensesTree(segments, rules)].filter(Boolean).length;
  if (documentation === 1) classes.push('project-documentation');
  if (documentation > 1) return unknownBecause('more than one project-documentation rule places the path');
  if (classes.length === 0) return unknownBecause('no rule of the classification policy places the path');
  if (classes.length > 1) return unknownBecause(`the classification policy places the path in two classes (${classes.join(', ')})`);
  return classes[0]!;
}
