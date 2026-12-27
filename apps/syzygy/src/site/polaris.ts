// `syzygy site polaris record`: deterministic Polaris goal extractor with stable ID
// preservation across heading rewrites, disagreement detection, SEC-5 screening, and honest Unknowns.
import * as path from 'node:path';
import { isRecord } from '@syzygy/support';
import {
  SITE_CONTRACT_VERSION,
  asNonEmptyString,
  encodeContractSegment,
  loadValidatedSiteCapture,
  readBoundedJsonFile,
  unwrapFact,
  validateSurfaceRecord,
  writeSiteJsonAtomic,
  type EpistemicLabel,
  type SurfaceEntity,
  type SurfaceLink,
  type SurfaceRecord,
  type SurfaceSource,
} from './contract.js';
import {
  isCredentialPath,
  listFolderFiles,
  listTrackedFiles,
  readProjectFile,
} from './project-read.js';
import {
  containsSecret,
  screenPublishedId,
  screenPublishedText,
  screenSurfaceRecord,
} from './screen.js';

type GoalKind = 'purpose' | 'outcome' | 'capability' | 'limit';
type GoalStanding = 'adopted' | 'proposed' | 'retired' | 'unstated';

interface RecordPolarisOptions {
  /** Optional override for deterministic testing without changing capture behavior. */
  readonly maxWithheldSources?: number;
}

export type RecordPolarisResult =
  | {
      readonly ok: true;
      readonly outDir: string;
      readonly dataPath: string;
      readonly record: SurfaceRecord;
      readonly preservedIds: number;
    }
  | {
      readonly ok: false;
      readonly exitCode: 1 | 2;
      readonly error: string;
    };

interface StaticLayoutSpec {
  readonly id: string;
  readonly path: string;
  readonly tier: 'doctrine' | 'roadmap' | 'readme' | 'manifest';
  readonly authorityRank: number;
  readonly defaultStanding: GoalStanding;
  readonly secondary?: boolean;
  readonly purposeDoc?: boolean;
}

const STATIC_DOCTRINE_LAYOUTS: readonly StaticLayoutSpec[] = [
  { id: 'doctrine-vision', path: '.syzygy/governance/doctrine/vision.md', tier: 'doctrine', authorityRank: 10, defaultStanding: 'adopted', purposeDoc: true },
  { id: 'doctrine-v1', path: '.syzygy/governance/doctrine/v1.md', tier: 'doctrine', authorityRank: 11, defaultStanding: 'adopted', purposeDoc: false },
  { id: 'doctrine-security', path: '.syzygy/governance/doctrine/security.md', tier: 'doctrine', authorityRank: 12, defaultStanding: 'adopted', purposeDoc: false },
  { id: 'doctrine-secrets', path: '.syzygy/governance/doctrine/secrets.md', tier: 'doctrine', authorityRank: 13, defaultStanding: 'adopted', purposeDoc: false },
  { id: 'vision', path: 'VISION.md', tier: 'doctrine', authorityRank: 14, defaultStanding: 'unstated', purposeDoc: true },
  { id: 'docs-vision', path: 'docs/vision.md', tier: 'doctrine', authorityRank: 15, defaultStanding: 'unstated', purposeDoc: true },
  { id: 'charter', path: 'CHARTER.md', tier: 'doctrine', authorityRank: 16, defaultStanding: 'unstated', purposeDoc: true },
  { id: 'manifesto', path: 'MANIFESTO.md', tier: 'doctrine', authorityRank: 17, defaultStanding: 'unstated', purposeDoc: true },
  { id: 'docs-manifesto', path: 'docs/MANIFESTO.md', tier: 'doctrine', authorityRank: 18, defaultStanding: 'unstated', purposeDoc: true },
  { id: 'north-star', path: 'NORTH-STAR.md', tier: 'doctrine', authorityRank: 19, defaultStanding: 'unstated', purposeDoc: true },
  { id: 'intent-overview', path: '.syzygy/intent/OVERVIEW.md', tier: 'doctrine', authorityRank: 20, defaultStanding: 'unstated', secondary: true, purposeDoc: false },
];

const STATIC_ROADMAP_README_LAYOUTS: readonly StaticLayoutSpec[] = [
  { id: 'roadmap', path: 'ROADMAP.md', tier: 'roadmap', authorityRank: 50, defaultStanding: 'unstated', purposeDoc: false },
  { id: 'docs-roadmap', path: 'docs/ROADMAP.md', tier: 'roadmap', authorityRank: 51, defaultStanding: 'unstated', purposeDoc: false },
  { id: 'readme', path: 'README.md', tier: 'readme', authorityRank: 52, defaultStanding: 'unstated', purposeDoc: true },
];

const STATIC_MANIFEST_LAYOUTS: readonly StaticLayoutSpec[] = [
  { id: 'package-json', path: 'package.json', tier: 'manifest', authorityRank: 60, defaultStanding: 'unstated' },
  { id: 'pyproject-toml', path: 'pyproject.toml', tier: 'manifest', authorityRank: 61, defaultStanding: 'unstated' },
  { id: 'cargo-toml', path: 'Cargo.toml', tier: 'manifest', authorityRank: 62, defaultStanding: 'unstated' },
  { id: 'go-mod', path: 'go.mod', tier: 'manifest', authorityRank: 63, defaultStanding: 'unstated' },
];

const GENERIC_DOC_TITLES = new Set([
  'vision',
  'charter',
  'manifesto',
  'north star',
  'overview',
  'purpose',
  'readme',
  'roadmap',
  'scope',
  'security',
  'secrets',
  'security and blast radius',
]);

const MAX_HEADING_MATCH_LEN = 512;

function capHeadingForMatching(raw: string): string {
  return raw.length > MAX_HEADING_MATCH_LEN ? raw.slice(0, MAX_HEADING_MATCH_LEN) : raw;
}

const PROBLEM_HEADING_SIMPLE_RE = /\b(?:problem|why\s+this|motivation|pain\s+points?|the\s+human\s+problem)\b|^why\b/iu;
const PURPOSE_HEADING_SIMPLE_RE = /^(?:purpose|thesis|mission|vision|overview|summary|about)$/iu;
const LIMIT_HEADING_SIMPLE_RE = /\b(?:non-?goals?|out[- ]of[- ]scope|limits?|prohibitions?|refusals?|won'?t\s+do|will\s+not|explicit\s+exclusions?|anti-?goals?|hard\s+constraints?|boundaries)\b/iu;
const LIMIT_TEXT_RE = /^(?:no\s+|never\s+|not\s+|do\s+not\s+|refuses?\s+|must\s+not\s+|will\s+not\s+|cannot\s+|forbid|prohibit)/iu;
const LIMIT_BODY_CUE_RE = /\b(?:non-?goal|out\s+of\s+scope|prohibited|forbidden|never\s+(?:writes?|executes?|runs?|calls?|sends?|exposes?)|stays?\s+out|refuses?\s+to|will\s+not\s+(?:support|do|build|run|allow|host|store|send)|is\s+not\s+a\b)\b/iu;
const CONTAINER_GOAL_HEADING_SIMPLE_RE = /\b(?:goals?|outcomes?|promises?|objectives?|principles?|capabilities?|pillars?|requirements?|non-?negotiable\s+rules?|rules?|features?|core\s+capabilities?|design\s+goals?)\b/iu;
const MILESTONE_HEADING_RE = /^(?:phase\s*\d+|milestone\s*[\dA-Za-z.-]*|sprint\s*\d+|q[1-4](?:\s*20\d{2})?|20\d{2}\s*(?:[-–/]\s*)?q[1-4]|release\s+v?\d|v\d+(?:\.\d+)*\b|week\s*\d+|iteration\s*\d+|stage\s*\d+|timeline|schedule|delivery\s+(?:plan|stages?|schedule|roadmap)|upcoming\s+milestones?|completed\s+milestones?|short[- ]term|medium[- ]term|long[- ]term|next\s+quarter|deferred(?:,\s+with\s+rationale)?)\b|\b(?:milestone\s*\d+|phase\s*\d+|sprint\s*\d+|q[1-4]\s*20\d{2}|20\d{2}\s*q[1-4])\b/iu;
const BOILERPLATE_HEADING_EXACT_RE = /^(?:installation|install|usage|getting\s+started|quick\s*start|setup|configuration|config|development|developing|testing|tests|contributing|contribute|license|licence|changelog|changes|api|cli|commands?|reference|references|acknowledgements?|acknowledgments?|authors?|faq|table\s+of\s+contents|toc|maturity\s+tier|reading\s+guide|performance|platform\s+and\s+audience|support|troubleshooting|prerequisites|requirements?\s+to\s+run|building|build|deployment|deploy|what\s+changes\s+for\s+the\s+owner|success)$/iu;
const BOILERPLATE_HEADING_PREFIX_RE = /^(?:success\s+[—–-]\s+|eventual\s+mandate|the\s+north\s+star)/iu;

const README_POSITIVE_GOAL_HEADING_RE =
  /\b(?:purpose|mission|vision|goals?|objectives?|outcomes?|capabilit(?:y|ies)|pillars?|features?(?!\s+(?:flags?|requests?)\b)|what\s+it\s+(?:does|solves)|what\s+this\s+project|why|problem|non-?goals?|limits?|boundar(?:y|ies)|constraints?|principles?|guarantees?|invariants?|promises?|non-?negotiable\s+rules?|scope|delivers?|provides?|roadmap|milestones?|planned|targets?|design\s+goals?)\b/iu;

const README_OPERATIONAL_CHILD_RE =
  /^(?:sponsors?|funding|docker|containers?|citation|citing|known\s+issues?|start\s+here|check\s+a\s+change|project\s+source\s+map|source\s+map|license|licence|security|code\s+of\s+conduct|credits?|screenshots?|examples?|star\s+history|community|architecture|how\s+it\s+works|running|tech\s+stack|environment\s+variables?|service\s+ports?|project\s+structure|directory\s+layout|status|warnings?|(?:the\s+)?core\s+loop|system\s+requirements?|build\s+requirements?|runtime\s+requirements?|feature\s+flags?|feature\s+requests?|browser\s+support|platform\s+support|core\s+team|benchmarks?)$/iu;

const README_OPERATIONAL_PHRASE_RE =
  /\b(?:system\s+requirements?|build\s+requirements?|runtime\s+requirements?|minimum\s+requirements?|feature\s+flags?|feature\s+requests?|browser\s+support|platform\s+support|core\s+team|benchmarks?)\b/iu;

const STANDING_RETIRED_WORDS = ['retired', 'deprecated', 'withdrawn', 'superseded', 'obsolete', 'archived'] as const;
const STANDING_PROPOSED_WORDS = ['proposed', 'draft', 'candidate', 'planned', 'tentative'] as const;
const STANDING_ADOPTED_WORDS = ['adopted', 'accepted', 'in force', 'normative'] as const;

const NEGATIVE_STANDING_PREFIX_RE = /(?:^|[\s([—–:,;/-])(?:non[\s-]+|not[\s-]+(?:yet[\s-]+)?|un-?)$/iu;
const RETIRED_BODY_WORD_RE = /\b(?:retired|deprecated|withdrawn|superseded|obsolete|archived|removed\s+from\s+scope)\b/giu;
const PROPOSED_BODY_CUE_RE = /\b(?:proposed|draft|candidate|planned|tentative|rfc\s+candidate|north\s+star,\s+not\s+present\s+doctrine)\b/giu;
const ADOPTED_BODY_CUE_RE = /\b(?:adopted|accepted|in\s+force|binding|normative|non-?negotiable|constitutional)\b/giu;

const NON_SPLITTING_ABBREVS = ['e.g.', 'i.e.', 'etc.', 'vs.'] as const;
const MAX_PRIOR_TOKEN_POSTING = 64;
const MAX_PRIOR_FUZZY_COMPARISONS = 20_000;

function isProblemHeading(heading: string): boolean {
  const capped = capHeadingForMatching(heading);
  if (PROBLEM_HEADING_SIMPLE_RE.test(capped)) return true;
  const failMatch = /\bfailures?\s+/iu.exec(capped);
  if (failMatch === null) return false;
  const afterFail = capped.slice(failMatch.index + failMatch[0].length);
  const existsMatch = /\s+exists?\s+to\b/iu.exec(afterFail);
  return existsMatch !== null && existsMatch.index > 0;
}

function isPurposeHeading(heading: string): boolean {
  const trimmed = capHeadingForMatching(heading).trim();
  if (PURPOSE_HEADING_SIMPLE_RE.test(trimmed)) return true;
  const whatMatch = /^what\s+/iu.exec(trimmed);
  if (whatMatch === null) return false;
  const afterWhat = trimmed.slice(whatMatch[0].length);
  const isMatch = /\s+is$/iu.exec(afterWhat);
  return isMatch !== null && isMatch.index > 0;
}

function isLimitHeading(heading: string): boolean {
  const capped = capHeadingForMatching(heading);
  if (LIMIT_HEADING_SIMPLE_RE.test(capped)) return true;
  const whatMatch = /\bwhat\s+/iu.exec(capped);
  if (whatMatch === null) return false;
  const afterWhat = capped.slice(whatMatch.index + whatMatch[0].length);
  const isNotMatch = /\s+is\s+not\b/iu.exec(afterWhat);
  return isNotMatch !== null && isNotMatch.index > 0;
}

function isContainerGoalHeading(heading: string): boolean {
  const capped = capHeadingForMatching(heading);
  if (CONTAINER_GOAL_HEADING_SIMPLE_RE.test(capped)) return true;
  const whatMatch = /\bwhat\s+/iu.exec(capped);
  if (whatMatch === null) return false;
  const afterWhat = capped.slice(whatMatch.index + whatMatch[0].length);
  const verbMatch = /\s+(?:does|promises|delivers|guarantees)\b/iu.exec(afterWhat);
  return verbMatch !== null && verbMatch.index > 0;
}

function isMilestoneHeading(heading: string): boolean {
  return MILESTONE_HEADING_RE.test(capHeadingForMatching(heading));
}

function isBoilerplateHeading(heading: string): boolean {
  const trimmed = capHeadingForMatching(heading).trim();
  return BOILERPLATE_HEADING_EXACT_RE.test(trimmed) || BOILERPLATE_HEADING_PREFIX_RE.test(trimmed);
}

function normalizeReadmeHeadingForCheck(heading: string): string {
  return capHeadingForMatching(heading)
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
}

function isOperationalReadmeChildHeading(heading: string): boolean {
  const normalized = normalizeReadmeHeadingForCheck(heading);
  return (
    normalized.length > 0 &&
    (isBoilerplateHeading(normalized) ||
      README_OPERATIONAL_CHILD_RE.test(normalized) ||
      README_OPERATIONAL_PHRASE_RE.test(normalized))
  );
}

function isPositiveReadmeGoalHeading(heading: string): boolean {
  const capped = capHeadingForMatching(heading);
  if (parseDeclaredClauseHeading(capped) !== null) return true;
  if (isOperationalReadmeChildHeading(capped)) return false;
  if (isPurposeHeading(capped) || isLimitHeading(capped) || README_POSITIVE_GOAL_HEADING_RE.test(capped)) {
    return true;
  }
  const whatMatch = /\bwhat\s+/iu.exec(capped);
  if (whatMatch !== null) {
    const afterWhat = capped.slice(whatMatch.index + whatMatch[0].length);
    const verbMatch = /\s+(?:does|promises|delivers|guarantees)\b/iu.exec(afterWhat);
    if (verbMatch !== null && verbMatch.index > 0) return true;
  }
  return false;
}

/** Strictly linear O(N) declared-clause heading parser (e.g. `VIS-1 — ...`, `SEC-5 — ...`, `CAP1-REQ-001 — ...`). */
function parseDeclaredClauseHeading(raw: string): { readonly code: string; readonly phrase: string } | null {
  const len = raw.length;
  let i = 0;
  let alphaPrefixLen = 0;
  while (i < len && alphaPrefixLen < 8) {
    const c = raw.charCodeAt(i);
    if (c >= 0x41 && c <= 0x5a) {
      i += 1;
      alphaPrefixLen += 1;
    } else {
      break;
    }
  }
  if (alphaPrefixLen < 2 || i >= len) return null;
  let prefixDigits = 0;
  while (i < len && prefixDigits < 4) {
    const c = raw.charCodeAt(i);
    if (c >= 0x30 && c <= 0x39) {
      i += 1;
      prefixDigits += 1;
    } else {
      break;
    }
  }
  if (i >= len || raw.charCodeAt(i) !== 0x2d) return null;
  i += 1; // consume '-'
  if (i >= len) return null;
  const firstAfterHyphen = raw.charCodeAt(i);
  const firstIsDigit = firstAfterHyphen >= 0x30 && firstAfterHyphen <= 0x39;
  const firstIsUpper = firstAfterHyphen >= 0x41 && firstAfterHyphen <= 0x5a;
  if (!firstIsDigit && !firstIsUpper) return null;
  let hasDigitAfterHyphen = firstIsDigit;
  i += 1;
  while (i < len) {
    const c = raw.charCodeAt(i);
    if (c >= 0x30 && c <= 0x39) {
      hasDigitAfterHyphen = true;
      i += 1;
    } else if (isAsciiAlnum(c) || c === 0x2e) {
      i += 1;
    } else if (c === 0x2d && i + 1 < len && isAsciiAlnum(raw.charCodeAt(i + 1))) {
      i += 1;
    } else {
      break;
    }
  }
  if (!hasDigitAfterHyphen) return null;
  const code = raw.slice(0, i);
  let p = i;
  while (p < len && (raw.charCodeAt(p) === 0x20 || raw.charCodeAt(p) === 0x09)) p += 1;
  if (p < len) {
    const sep = raw[p]!;
    if (sep === '—' || sep === '–' || sep === ':' || sep === '-') {
      p += 1;
      while (p < len && (raw.charCodeAt(p) === 0x20 || raw.charCodeAt(p) === 0x09)) p += 1;
    }
  }
  if (p >= len) return null;
  const phrase = raw.slice(p);
  return phrase.length > 0 ? { code, phrase } : null;
}

const WITHHELD_GOAL_TITLE = 'Withheld goal (SEC-5)';
const WITHHELD_TITLE_REASON = 'Title withheld by SEC-5 secret screening.';
const WITHHELD_STATEMENT_TEXT = 'Statement withheld under SEC-5 secret screening.';

interface Sec5Tracker {
  withheldCount: number;
}

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'do', 'does', 'for', 'from', 'has', 'have',
  'in', 'into', 'is', 'it', 'its', 'no', 'not', 'never', 'of', 'on', 'or', 'that', 'the',
  'their', 'this', 'to', 'we', 'will', 'with', 'without', 'all', 'any', 'can', 'must', 'shall',
  'should', 'may', 'only', 'every', 'each', 'project', 'system', 'goal', 'goals',
]);

const TOPIC_NEGATION_PREFIXES_RE = /^(?:(?:no|not|never|forbid|forbids|prohibit|prohibits|drop|remove|retire|deprecate|legacy|avoid|refuse|refuses|disallow)-)+/u;

interface ParsedBullet {
  readonly text: string;
  readonly startLine: number;
  readonly endLine: number;
}

interface ParsedParagraph {
  readonly text: string;
  readonly startLine: number;
  readonly endLine: number;
}

interface ParsedSection {
  readonly level: number;
  readonly heading: string;
  readonly anchor: string;
  readonly startLine: number;
  readonly endLine: number;
  readonly parentHeading?: string;
  readonly parentAnchor?: string;
  readonly paragraphs: readonly ParsedParagraph[];
  readonly bullets: readonly ParsedBullet[];
}

interface ParsedMarkdown {
  readonly frontmatter: Readonly<Record<string, string>>;
  readonly title: string | null;
  readonly titleLine: number | null;
  readonly leadParagraphs: readonly ParsedParagraph[];
  readonly sections: readonly ParsedSection[];
}

/** Test seam: exported so unit tests can exercise preserveStableGoalIds directly. */
export interface GoalCandidate {
  readonly proposedId: string;
  readonly declaredId?: string;
  readonly title: string;
  readonly kind: GoalKind;
  readonly standing: GoalStanding;
  readonly standingExplicit: boolean;
  readonly label: EpistemicLabel;
  readonly statement: string;
  readonly quote?: string;
  problem?: string;
  readonly sources: string[];
  readonly primarySourceId: string;
  readonly primarySourceLocator: string;
  readonly primaryLine: number;
  readonly sectionAnchor: string;
  readonly authorityRank: number;
  readonly candidateKey: string;
  readonly topicKey: string;
  readonly ordinalInFile: number;
  readonly ordinalInFileAndKind: number;
  readonly titleWithheld?: boolean;
  readonly reason?: string;
  readonly statementWithheld?: boolean;
}

/**
 * Format a Polaris goal identity (`goal:<slug>`) following site-contract.md:
 * lowercase words joined by hyphens, percent-encoding characters outside `[A-Za-z0-9._~/:-]`.
 */
/** Test seam: pinned directly by unit tests for percent-encoding and slug normalization. */
export function formatGoalId(raw: string): string {
  const cleaned = stripMarkdownInline(raw)
    .trim()
    .toLowerCase()
    .replace(/^goal:/u, '')
    .replace(/['"`’‘]/gu, '')
    .replace(/[\s—–_,;:!?()[\]{}]+/gu, '-')
    .replace(/-+/gu, '-')
    .replace(/^-+|-+$/gu, '');
  const encoded = encodeContractSegment(cleaned);
  return `goal:${encoded.length > 0 ? encoded : 'unnamed'}`;
}

function slugifyAscii(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '') || 'item';
}

function makeTopicKey(raw: string): string {
  let slug = formatGoalId(capHeadingForMatching(raw)).slice('goal:'.length);
  // Strip trailing standing annotations like `-retired`, `-proposed`, `-adopted`.
  slug = slug.replace(/-(?:retired|deprecated|proposed|adopted|draft|out-of-scope)$/u, '');
  slug = slug.replace(TOPIC_NEGATION_PREFIXES_RE, '');
  return slug;
}

function boundHeadingForDisplay(heading: string): string {
  return heading.length > MAX_HEADING_MATCH_LEN ? trimSentence(heading, 200) : heading;
}

function isHtmlTagStartChar(code: number): boolean {
  return (
    (code >= 0x41 && code <= 0x5a) || // A-Z
    (code >= 0x61 && code <= 0x7a) || // a-z
    code === 0x2f || // /
    code === 0x21 // !
  );
}

/** Strictly linear O(N) HTML-tag stripper preserving prose comparisons like `a < b && c > d`. */
function stripHtmlTagsLinear(input: string): string {
  if (!input.includes('<')) return input;
  const parts: string[] = [];
  let i = 0;
  const len = input.length;
  while (i < len) {
    const lt = input.indexOf('<', i);
    if (lt < 0) {
      parts.push(input.slice(i));
      break;
    }
    if (lt > i) parts.push(input.slice(i, lt));
    if (lt + 1 >= len || !isHtmlTagStartChar(input.charCodeAt(lt + 1))) {
      parts.push('<');
      i = lt + 1;
      continue;
    }
    const gt = input.indexOf('>', lt + 1);
    if (gt < 0) {
      parts.push(input.slice(lt));
      break;
    }
    i = gt + 1;
  }
  return parts.join('');
}

/** Strictly linear O(N) Markdown link/image stripper (`[text](url)` and `![alt](url)`). */
function stripMarkdownLinksPassLinear(input: string): string {
  if (!input.includes('[')) return input;
  const parts: string[] = [];
  let i = 0;
  const len = input.length;
  while (i < len) {
    const open = input.indexOf('[', i);
    if (open < 0) {
      parts.push(input.slice(i));
      break;
    }
    const isImage = open > i && input.charCodeAt(open - 1) === 0x21; // '!'
    const tokenStart = isImage ? open - 1 : open;
    const rb = input.indexOf(']', open + 1);
    if (rb < 0) {
      parts.push(input.slice(i));
      break;
    }
    if (rb + 1 >= len || input.charCodeAt(rb + 1) !== 0x28) { // '('
      parts.push(input.slice(i, rb + 1));
      i = rb + 1;
      continue;
    }
    const rp = input.indexOf(')', rb + 2);
    if (rp < 0) {
      parts.push(input.slice(i));
      break;
    }
    if (!isImage && rb === open + 1) {
      parts.push(input.slice(i, rb + 1));
      i = rb + 1;
      continue;
    }
    if (tokenStart > i) parts.push(input.slice(i, tokenStart));
    parts.push(input.slice(open + 1, rb));
    i = rp + 1;
  }
  return parts.join('');
}

function isAsciiAlnum(code: number): boolean {
  return (
    (code >= 0x30 && code <= 0x39) ||
    (code >= 0x41 && code <= 0x5a) ||
    (code >= 0x61 && code <= 0x7a)
  );
}

/** Strictly linear O(N) paired-delimiter stripper (for `` ` ``, `**`, `__`, `*`, `_`). */
function stripPairedDelimiterLinear(input: string, delim: string, wordBoundary = false): string {
  if (!input.includes(delim)) return input;
  const parts: string[] = [];
  const dlen = delim.length;
  const len = input.length;
  let i = 0;
  while (i < len) {
    const open = input.indexOf(delim, i);
    if (open < 0) {
      parts.push(input.slice(i));
      break;
    }
    if (wordBoundary && open > 0 && isAsciiAlnum(input.charCodeAt(open - 1))) {
      parts.push(input.slice(i, open + dlen));
      i = open + dlen;
      continue;
    }
    const close = input.indexOf(delim, open + dlen);
    if (close < 0) {
      parts.push(input.slice(i));
      break;
    }
    if (close === open + dlen) {
      parts.push(input.slice(i, close + dlen));
      i = close + dlen;
      continue;
    }
    if (wordBoundary && close + dlen < len && isAsciiAlnum(input.charCodeAt(close + dlen))) {
      parts.push(input.slice(i, close));
      i = close;
      continue;
    }
    if (open > i) parts.push(input.slice(i, open));
    parts.push(input.slice(open + dlen, close));
    i = close + dlen;
  }
  return parts.join('');
}

function stripMarkdownInline(input: string): string {
  let out = stripMarkdownLinksPassLinear(input);
  // Second pass handles nested badge links like `[![alt](img)](url)` in strictly O(N).
  if (out.includes('[')) out = stripMarkdownLinksPassLinear(out);
  out = stripPairedDelimiterLinear(out, '`');
  out = stripPairedDelimiterLinear(out, '**');
  out = stripPairedDelimiterLinear(out, '__');
  out = stripPairedDelimiterLinear(out, '*');
  out = stripPairedDelimiterLinear(out, '_', true);
  return stripHtmlTagsLinear(out).replace(/\s+/gu, ' ').trim();
}

/** Strictly linear O(N) leading `**...**` extractor (zero backtracking on trailing spaces). */
function parseBoldPrefixLinear(trimmed: string): { readonly bold: string; readonly rest: string } | null {
  if (!trimmed.startsWith('**')) return null;
  const close = trimmed.indexOf('**', 2);
  if (close <= 2) return null;
  const bold = trimmed.slice(2, close);
  let restStart = close + 2;
  while (restStart < trimmed.length && /\s/u.test(trimmed[restStart]!)) restStart += 1;
  if (restStart < trimmed.length && '—–:.-'.includes(trimmed[restStart]!)) {
    restStart += 1;
    while (restStart < trimmed.length && /\s/u.test(trimmed[restStart]!)) restStart += 1;
  }
  return { bold, rest: trimmed.slice(restStart) };
}

function parseBoldDeclaredClause(trimmed: string): {
  readonly code: string;
  readonly rawPhrase: string;
  readonly rawRest: string;
} | null {
  const bp = parseBoldPrefixLinear(trimmed);
  if (bp === null) return null;
  const clause = parseDeclaredClauseHeading(bp.bold.trim());
  if (clause === null) return null;
  return { code: clause.code, rawPhrase: clause.phrase, rawRest: bp.rest };
}

function screenGoalFields(params: {
  readonly rawTitle: string;
  readonly cleanTitle: string;
  readonly rawBody: string;
  readonly maxStatementLen: number;
  readonly rawQuoteSource?: string;
  readonly rawIdSource: string;
  readonly proposedId: string;
  readonly declaredId?: string;
  readonly sec5: Sec5Tracker;
}): {
  readonly proposedId: string;
  readonly declaredId?: string;
  readonly title: string;
  readonly titleWithheld: boolean;
  readonly statement: string;
  readonly quote?: string;
  readonly statementWithheld: boolean;
} {
  const { sec5 } = params;
  const titleCheck = screenPublishedText(params.rawTitle, WITHHELD_GOAL_TITLE);
  let title = params.cleanTitle;
  let titleWithheld = titleCheck.withheld;
  if (!titleWithheld && params.cleanTitle !== params.rawTitle && containsSecret(params.cleanTitle)) {
    titleWithheld = true;
  }
  if (titleWithheld) {
    sec5.withheldCount += 1;
    title = WITHHELD_GOAL_TITLE;
  }

  let statementWithheld = containsSecret(params.rawBody);
  let statement = statementWithheld ? WITHHELD_STATEMENT_TEXT : trimSentence(params.rawBody, params.maxStatementLen);
  if (!statementWithheld && statement !== params.rawBody && containsSecret(statement)) {
    statementWithheld = true;
    statement = WITHHELD_STATEMENT_TEXT;
  }
  if (statementWithheld) {
    sec5.withheldCount += 1;
  }

  let quote: string | undefined;
  const quoteSrc = params.rawQuoteSource;
  if (quoteSrc !== undefined && !statementWithheld) {
    if (containsSecret(quoteSrc)) {
      sec5.withheldCount += 1;
      quote = undefined;
    } else {
      const candidateQuote = firstDecisiveQuote(quoteSrc);
      if (candidateQuote !== undefined && containsSecret(candidateQuote)) {
        sec5.withheldCount += 1;
        quote = undefined;
      } else {
        quote = candidateQuote;
      }
    }
  }

  const rawIdCheck = screenPublishedId(params.rawIdSource, 'goal:');
  const propIdCheck = rawIdCheck.withheld
    ? rawIdCheck
    : screenPublishedId(params.proposedId, 'goal:');
  const idWithheld = rawIdCheck.withheld || propIdCheck.withheld;
  if (idWithheld && !titleWithheld) {
    sec5.withheldCount += 1;
  }
  const finalProposedId = idWithheld ? propIdCheck.id : params.proposedId;
  const declaredId =
    idWithheld || (params.declaredId !== undefined && containsSecret(params.declaredId))
      ? undefined
      : params.declaredId;

  return {
    proposedId: finalProposedId,
    ...(declaredId !== undefined ? { declaredId } : {}),
    title,
    titleWithheld,
    statement,
    ...(quote !== undefined ? { quote } : {}),
    statementWithheld,
  };
}

function buildScreenedGoalCandidate(params: {
  readonly rawTitle: string;
  readonly cleanTitle: string;
  readonly rawBody: string;
  readonly statementOverride?: string;
  readonly maxStatementLen: number;
  readonly rawQuoteSource?: string;
  readonly rawIdSource: string;
  readonly proposedId: string;
  readonly forceProposedId?: string;
  readonly declaredId?: string;
  readonly kind: GoalKind;
  readonly standing: GoalStanding;
  readonly standingExplicit: boolean;
  readonly baseLabel: EpistemicLabel;
  readonly problem?: string;
  readonly sources: string[];
  readonly primarySourceId: string;
  readonly primarySourceLocator: string;
  readonly primaryLine: number;
  readonly sectionAnchor: string;
  readonly authorityRank: number;
  readonly candidateKey: string;
  readonly topicKeyOverride?: string;
  readonly ordinalInFile: number;
  readonly ordinalInFileAndKind: number;
  readonly sec5: Sec5Tracker;
}): GoalCandidate | null {
  const screened = screenGoalFields({
    rawTitle: params.rawTitle,
    cleanTitle: params.cleanTitle,
    rawBody: params.rawBody,
    maxStatementLen: params.maxStatementLen,
    rawQuoteSource: params.rawQuoteSource,
    rawIdSource: params.rawIdSource,
    proposedId: params.proposedId,
    declaredId: params.declaredId,
    sec5: params.sec5,
  });
  const statement =
    screened.statementWithheld || params.statementOverride === undefined
      ? screened.statement
      : params.statementOverride;
  if (!hasMeaningfulText(screened.title) || !hasMeaningfulText(statement)) return null;
  return {
    proposedId: params.forceProposedId ?? screened.proposedId,
    declaredId: params.forceProposedId !== undefined ? params.declaredId : screened.declaredId,
    title: screened.title,
    kind: params.kind,
    standing: params.standing,
    standingExplicit: params.standingExplicit,
    label: screened.titleWithheld ? 'unknown' : params.baseLabel,
    ...(screened.titleWithheld ? { reason: WITHHELD_TITLE_REASON } : {}),
    statement,
    quote: screened.quote,
    ...(params.problem !== undefined ? { problem: params.problem } : {}),
    sources: params.sources,
    primarySourceId: params.primarySourceId,
    primarySourceLocator: params.primarySourceLocator,
    primaryLine: params.primaryLine,
    sectionAnchor: params.sectionAnchor,
    authorityRank: params.authorityRank,
    candidateKey: params.candidateKey,
    topicKey: params.topicKeyOverride ?? makeTopicKey(screened.declaredId ?? screened.title),
    ordinalInFile: params.ordinalInFile,
    ordinalInFileAndKind: params.ordinalInFileAndKind,
    titleWithheld: screened.titleWithheld,
    statementWithheld: screened.statementWithheld,
  };
}

function trimSentence(text: string, maxLen: number): string {
  const clean = stripMarkdownInline(text);
  if (clean.length <= maxLen) return clean;
  const sentences = splitSentences(clean);
  if (sentences.length > 0 && sentences[0]!.length <= maxLen) {
    if (sentences.length > 1 && sentences[0]!.length + 1 + sentences[1]!.length <= maxLen) {
      return `${sentences[0]!} ${sentences[1]!}`;
    }
    return sentences[0]!;
  }
  const cut = clean.slice(0, maxLen - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 40 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

function isNonSplittingAbbrevAt(clean: string, dotIndex: number): boolean {
  const end = dotIndex + 1;
  for (const abbr of NON_SPLITTING_ABBREVS) {
    const start = end - abbr.length;
    if (start < 0) continue;
    if (clean.slice(start, end).toLowerCase() !== abbr) continue;
    if (start === 0 || !isAsciiAlnum(clean.charCodeAt(start - 1))) {
      return true;
    }
  }
  return false;
}

/** Strictly linear O(N) sentence splitter splitting ONLY on `[.!?]` followed by whitespace or end-of-string (preserving Latin abbreviations like e.g./i.e./etc./vs.). */
function splitSentences(text: string): string[] {
  const clean = text.replace(/\s+/gu, ' ').trim();
  if (clean.length === 0) return [];
  const out: string[] = [];
  let start = 0;
  const len = clean.length;
  for (let i = 0; i < len; i += 1) {
    const ch = clean.charCodeAt(i);
    if (ch === 0x2e || ch === 0x21 || ch === 0x3f) { // . ! ?
      let j = i;
      while (j + 1 < len) {
        const next = clean.charCodeAt(j + 1);
        if (next === 0x2e || next === 0x21 || next === 0x3f) j += 1;
        else break;
      }
      if (j + 1 === len || clean.charCodeAt(j + 1) === 0x20) {
        if (ch === 0x2e && j === i && j + 1 < len && isNonSplittingAbbrevAt(clean, i)) {
          continue;
        }
        const sentence = clean.slice(start, j + 1).trim();
        if (sentence.length > 0) out.push(sentence);
        start = j + 2;
        i = j + 1;
      } else {
        i = j;
      }
    }
  }
  if (start < len) {
    const tail = clean.slice(start).trim();
    if (tail.length > 0) out.push(tail);
  }
  return out;
}

function firstDecisiveQuote(text: string): string | undefined {
  const clean = stripMarkdownInline(text);
  if (clean.length === 0) return undefined;
  const sentences = splitSentences(clean);
  const first = sentences[0] ?? clean;
  if (first.length <= 200) return first;
  return trimSentence(first, 200);
}

function isWordAscii(code: number): boolean {
  return isAsciiAlnum(code) || code === 0x5f;
}

function isNegatedStandingAt(lower: string, index: number): boolean {
  if (index <= 0) return false;
  const window = lower.slice(Math.max(0, index - 24), index);
  return NEGATIVE_STANDING_PREFIX_RE.test(window);
}

function startsWithStandaloneWord(text: string, offset: number, word: string): boolean {
  if (!text.startsWith(word, offset)) return false;
  const end = offset + word.length;
  return end === text.length || !isWordAscii(text.charCodeAt(end));
}

function matchStrictHeadingCueLinear(
  raw: string,
  words: readonly string[],
  extraPhrase: RegExp | null,
  rejectNegated: boolean,
): boolean {
  const lower = capHeadingForMatching(raw).replace(/\s+/gu, ' ').trim().toLowerCase();
  const len = lower.length;
  if (len === 0) return false;

  // 1. Exact whole-heading match (e.g. `## Retired`).
  for (const word of words) {
    if (lower === word) return true;
  }

  // 2. Leading standing prefix (`Retired: ...`, `Draft — ...`, `Deprecated - ...`).
  for (const word of words) {
    if (!lower.startsWith(word)) continue;
    let p = word.length;
    while (p < len && lower.charCodeAt(p) === 0x20) p += 1;
    if (p < len && (lower[p] === ':' || lower[p] === '—' || lower[p] === '–' || lower[p] === '-')) {
      p += 1;
      if (p < len && lower.charCodeAt(p) === 0x20) return true;
    }
  }

  // 3. Trailing standing suffix after explicit separator (`:`, `—`, `–`, or whitespace + `-`).
  // Never treats hyphenated words like `non-archived` or `non-retired` as a `-` separator.
  for (const word of words) {
    if (!lower.endsWith(word) || len === word.length) continue;
    const wordStart = len - word.length;
    if (rejectNegated && isNegatedStandingAt(lower, wordStart)) continue;
    let p = wordStart - 1;
    while (p >= 0 && lower.charCodeAt(p) === 0x20) p -= 1;
    if (p < 0) continue;
    const sep = lower[p]!;
    if (sep === ':' || sep === '—' || sep === '–') return true;
    if (sep === '-' && p > 0 && lower.charCodeAt(p - 1) === 0x20) return true;
  }

  // 4. Single-pass strictly linear O(N) bracket tag scan: `(<word>...)` or `[<word>...]`.
  if (lower.includes(')') || lower.includes(']')) {
    let openChar: '(' | '[' | null = null;
    let openIdx = -1;
    for (let i = 0; i < len; i += 1) {
      const ch = lower[i]!;
      if (ch === '(' || ch === '[') {
        openChar = ch;
        openIdx = i;
        continue;
      }
      if ((ch === ')' && openChar === '(') || (ch === ']' && openChar === '[')) {
        let innerStart = openIdx + 1;
        while (innerStart < i && lower.charCodeAt(innerStart) === 0x20) innerStart += 1;
        for (const word of words) {
          if (startsWithStandaloneWord(lower, innerStart, word)) return true;
        }
        openChar = null;
        openIdx = -1;
      }
    }
  }

  // 5. Explicit `status: <word>` / `standing: <word>` label anywhere in the capped heading.
  const labelRe = /\b(?:status|standing)\s*:\s*/gu;
  for (;;) {
    const m = labelRe.exec(lower);
    if (m === null) break;
    const valStart = m.index + m[0].length;
    for (const word of words) {
      if (startsWithStandaloneWord(lower, valStart, word)) return true;
    }
  }

  // 6. Optional explicit multi-word phrase (e.g. `removed from scope`, `rfc candidate`).
  if (extraPhrase !== null) {
    const flags = extraPhrase.flags.includes('g') ? extraPhrase.flags : `${extraPhrase.flags}g`;
    const scanRe = new RegExp(extraPhrase.source, flags);
    for (;;) {
      const m = scanRe.exec(lower);
      if (m === null) break;
      if (!rejectNegated || !isNegatedStandingAt(lower, m.index)) return true;
    }
  }

  return false;
}

function normalizeStandingText(raw: string, strictHeadingOnly = false): GoalStanding | null {
  const capped = capHeadingForMatching(raw);
  if (strictHeadingOnly) {
    if (matchStrictHeadingCueLinear(capped, STANDING_RETIRED_WORDS, /\bremoved\s+from\s+scope\b/u, true)) {
      return 'retired';
    }
    if (matchStrictHeadingCueLinear(capped, STANDING_PROPOSED_WORDS, /\brfc\s+candidate\b/u, false)) {
      return 'proposed';
    }
    if (matchStrictHeadingCueLinear(capped, STANDING_ADOPTED_WORDS, null, false)) {
      return 'adopted';
    }
    return null;
  }

  const lower = capped.replace(/\s+/gu, ' ').trim().toLowerCase();
  const hasUnnegatedMatch = (re: RegExp): boolean => {
    re.lastIndex = 0;
    for (;;) {
      const m = re.exec(lower);
      if (m === null) return false;
      if (!isNegatedStandingAt(lower, m.index)) return true;
    }
  };
  if (hasUnnegatedMatch(RETIRED_BODY_WORD_RE)) return 'retired';
  if (hasUnnegatedMatch(PROPOSED_BODY_CUE_RE)) return 'proposed';
  if (hasUnnegatedMatch(ADOPTED_BODY_CUE_RE)) return 'adopted';
  return null;
}

function inferStanding(
  defaultStanding: GoalStanding,
  frontmatter: Readonly<Record<string, string>>,
  strictHeadingOnly: boolean,
  ...snippets: (string | undefined)[]
): { readonly standing: GoalStanding; readonly explicit: boolean } {
  for (const snippet of snippets) {
    if (!snippet) continue;
    const hit = normalizeStandingText(snippet, strictHeadingOnly);
    if (hit !== null) return { standing: hit, explicit: true };
  }
  const fmStatus = frontmatter['standing'] ?? frontmatter['status'];
  if (fmStatus) {
    const hit = normalizeStandingText(fmStatus, false);
    if (hit !== null) return { standing: hit, explicit: true };
  }
  return { standing: defaultStanding, explicit: defaultStanding === 'adopted' };
}

function formatLineRef(sourceId: string, startLine: number, endLine?: number): string {
  if (endLine !== undefined && endLine > startLine) {
    return `${sourceId}#L${startLine}-L${endLine}`;
  }
  return `${sourceId}#L${startLine}`;
}

/** Strictly linear O(N) CommonMark ATX heading parser (zero backtracking on padded spaces). */
function parseAtxHeadingLinear(trimmed: string): { readonly level: number; readonly rawText: string } | null {
  let level = 0;
  while (level < trimmed.length && level < 7 && trimmed.charCodeAt(level) === 0x23) {
    level += 1;
  }
  if (level === 0 || level > 6 || level >= trimmed.length) return null;
  const sep = trimmed.charCodeAt(level);
  if (sep !== 0x20 && sep !== 0x09) return null;
  let start = level + 1;
  while (start < trimmed.length && (trimmed.charCodeAt(start) === 0x20 || trimmed.charCodeAt(start) === 0x09)) {
    start += 1;
  }
  let end = trimmed.length;
  while (end > start && (trimmed.charCodeAt(end - 1) === 0x20 || trimmed.charCodeAt(end - 1) === 0x09)) {
    end -= 1;
  }
  let hashEnd = end;
  while (hashEnd > start && trimmed.charCodeAt(hashEnd - 1) === 0x23) {
    hashEnd -= 1;
  }
  if (
    hashEnd < end &&
    (hashEnd === start || trimmed.charCodeAt(hashEnd - 1) === 0x20 || trimmed.charCodeAt(hashEnd - 1) === 0x09)
  ) {
    end = hashEnd;
    while (end > start && (trimmed.charCodeAt(end - 1) === 0x20 || trimmed.charCodeAt(end - 1) === 0x09)) {
      end -= 1;
    }
  }
  const rawText = trimmed.slice(start, end);
  return rawText.length > 0 ? { level, rawText } : null;
}

function parseMarkdown(content: string): ParsedMarkdown {
  const lines = content.split(/\r\n|\n|\r/u);
  const frontmatter: Record<string, string> = {};
  let index = 0;

  if (lines[0]?.trim() === '---') {
    let endFm = -1;
    for (let i = 1; i < lines.length && i < 60; i += 1) {
      if (lines[i]!.trim() === '---') {
        endFm = i;
        break;
      }
    }
    if (endFm > 0) {
      for (let i = 1; i < endFm; i += 1) {
        const m = /^([A-Za-z0-9_-]+)\s*:\s*(.+)$/u.exec(lines[i]!.trim());
        if (m !== null) {
          frontmatter[m[1]!.toLowerCase()] = m[2]!.trim().replace(/^["']|["']$/gu, '');
        }
      }
      index = endFm + 1;
    }
  }

  let title: string | null = null;
  let titleLine: number | null = null;
  const leadParagraphs: ParsedParagraph[] = [];
  const sections: {
    level: number;
    heading: string;
    anchor: string;
    startLine: number;
    endLine: number;
    parentHeading?: string;
    parentAnchor?: string;
    paragraphs: ParsedParagraph[];
    bullets: ParsedBullet[];
  }[] = [];

  let activeFenceChar: '`' | '~' | null = null;
  let activeFenceLen = 0;
  let currentH2: { readonly heading: string; readonly anchor: string } | undefined;
  let currentSection: (typeof sections)[number] | null = null;

  let paraLines: string[] = [];
  let paraStart = 0;
  let paraEnd = 0;

  let bulletLines: string[] = [];
  let bulletStart = 0;
  let bulletEnd = 0;

  const flushParagraph = (): void => {
    if (paraLines.length === 0) return;
    const text = paraLines.join(' ').trim();
    if (text.length > 0) {
      const target = currentSection === null ? leadParagraphs : currentSection.paragraphs;
      target.push({ text, startLine: paraStart, endLine: paraEnd });
    }
    paraLines = [];
  };

  const flushBullet = (): void => {
    if (bulletLines.length === 0) return;
    const text = bulletLines.join(' ').trim();
    if (text.length > 0 && currentSection !== null) {
      currentSection.bullets.push({ text, startLine: bulletStart, endLine: bulletEnd });
    }
    bulletLines = [];
  };

  for (; index < lines.length; index += 1) {
    const rawLine = lines[index]!;
    const lineNo = index + 1;
    const trimmed = rawLine.trim();

    // Handle fenced code blocks (backtick or tilde, up to 3 leading spaces).
    // Per CommonMark §4.5, a backtick code fence's info string cannot contain backtick characters.
    const fenceMatch = /^ {0,3}(`{3,}|~{3,})(.*)$/u.exec(rawLine);
    if (fenceMatch !== null) {
      const marker = fenceMatch[1]!;
      const char = marker[0] as '`' | '~';
      const info = fenceMatch[2]!;
      if (activeFenceChar === null) {
        if (!(char === '`' && info.includes('`'))) {
          flushParagraph();
          flushBullet();
          activeFenceChar = char;
          activeFenceLen = marker.length;
          continue;
        }
      } else if (char === activeFenceChar && marker.length >= activeFenceLen && info.trim() === '') {
        activeFenceChar = null;
        activeFenceLen = 0;
        continue;
      }
    }
    if (activeFenceChar !== null) continue;

    if (trimmed === '') {
      flushParagraph();
      flushBullet();
      continue;
    }

    // Markdown ATX heading (linear O(N) scan)
    const headingMatch = parseAtxHeadingLinear(trimmed);
    if (headingMatch !== null) {
      flushParagraph();
      flushBullet();
      const level = headingMatch.level;
      const headingText = stripMarkdownInline(headingMatch.rawText);
      if (headingText.length === 0) {
        continue;
      }
      if (level === 1 && title === null) {
        title = headingText;
        titleLine = lineNo;
        continue;
      }
      if (currentSection !== null) {
        currentSection.endLine = lineNo - 1;
      }
      const anchor = slugifyAscii(capHeadingForMatching(headingText));
      if (level === 2) {
        currentH2 = { heading: headingText, anchor };
      }
      currentSection = {
        level,
        heading: headingText,
        anchor,
        startLine: lineNo,
        endLine: lines.length,
        parentHeading: level > 2 ? currentH2?.heading : undefined,
        parentAnchor: level > 2 ? currentH2?.anchor : undefined,
        paragraphs: [],
        bullets: [],
      };
      sections.push(currentSection);
      continue;
    }

    // Ignore table separator/data rows or horizontal rules when accumulating prose.
    if (/^[-*_]{3,}$/u.test(trimmed) || /^\|.*\|$/u.test(trimmed)) {
      flushParagraph();
      flushBullet();
      continue;
    }

    // Top-level bullet item (indent 0-1 spaces)
    const topBulletMatch = /^ {0,1}[-*+]\s+(.+)$/u.exec(rawLine);
    if (topBulletMatch !== null && currentSection !== null) {
      flushParagraph();
      flushBullet();
      bulletLines = [topBulletMatch[1]!.trim()];
      bulletStart = lineNo;
      bulletEnd = lineNo;
      continue;
    }

    // Nested bullet item: leave top-level bullet intact, ignore deeper sub-bullets as separate goals.
    if (/^ {2,}[-*+]\s+/u.test(rawLine)) {
      flushBullet();
      continue;
    }

    // Continuation of an active top-level bullet
    if (bulletLines.length > 0 && /^ {2,}\S/u.test(rawLine)) {
      bulletLines.push(trimmed);
      bulletEnd = lineNo;
      continue;
    }

    flushBullet();
    const cleanedLine = trimmed.replace(/^>\s?/u, '');
    if (paraLines.length === 0) {
      paraStart = lineNo;
    }
    paraLines.push(cleanedLine);
    paraEnd = lineNo;
  }

  flushParagraph();
  flushBullet();
  if (currentSection !== null) {
    currentSection.endLine = lines.length;
  }

  return { frontmatter, title, titleLine, leadParagraphs, sections };
}

function isStatusBanner(text: string): boolean {
  const clean = stripMarkdownInline(text);
  return /^(?:status|standing|authority|owner|date|maturity tier|candidate\s+[—–-]|draft\s+[—–-]|superseded)/iu.test(clean) && clean.length < 180;
}

function hasMeaningfulText(text: string): boolean {
  return /[\p{L}\p{N}]/u.test(text);
}

function pickBestProseParagraph(paragraphs: readonly ParsedParagraph[]): ParsedParagraph | undefined {
  for (const para of paragraphs) {
    const clean = stripMarkdownInline(para.text);
    if (clean.length < 15 || !hasMeaningfulText(clean)) continue;
    if (isStatusBanner(clean)) continue;
    if (parseBoldDeclaredClause(para.text.trim()) !== null) continue;
    return para;
  }
  for (const para of paragraphs) {
    const clean = stripMarkdownInline(para.text);
    if (clean.length > 0 && hasMeaningfulText(clean) && !isStatusBanner(clean)) {
      return para;
    }
  }
  return undefined;
}

function parseBulletParts(rawText: string): {
  readonly declaredId?: string;
  readonly rawTitleSource: string;
  readonly title: string;
  readonly body: string;
} {
  const trimmed = rawText.trim();
  const clause = parseBoldDeclaredClause(trimmed);
  if (clause !== null) {
    const phrase = stripMarkdownInline(clause.rawPhrase).replace(/[.:\s]+$/u, '');
    const rest = stripMarkdownInline(clause.rawRest);
    if (!hasMeaningfulText(phrase) && !hasMeaningfulText(rest)) {
      return { rawTitleSource: trimmed, title: '', body: '' };
    }
    return {
      declaredId: clause.code,
      rawTitleSource: `${clause.code} — ${clause.rawPhrase}`,
      title: hasMeaningfulText(phrase) ? `${clause.code} — ${phrase}` : clause.code,
      body: hasMeaningfulText(rest) ? rest : phrase,
    };
  }
  const bold = parseBoldPrefixLinear(trimmed);
  if (bold !== null) {
    const phrase = stripMarkdownInline(bold.bold).replace(/[.:\s]+$/u, '');
    const rest = stripMarkdownInline(bold.rest);
    if (!hasMeaningfulText(phrase)) {
      if (!hasMeaningfulText(rest)) return { rawTitleSource: trimmed, title: '', body: '' };
      const firstRest = splitSentences(rest)[0] ?? rest;
      const fallbackTitle = firstRest.length <= 72 ? firstRest.replace(/\.$/u, '') : trimSentence(firstRest, 64);
      // Pass full untruncated bullet text into SEC-5 screening whenever fallback title truncates!
      return { rawTitleSource: trimmed, title: fallbackTitle, body: rest };
    }
    return {
      rawTitleSource: bold.bold,
      title: phrase,
      body: hasMeaningfulText(rest) ? rest : phrase,
    };
  }
  const colonMatch = /^([^:]{3,80}):\s+(.+)$/u.exec(stripMarkdownInline(trimmed));
  if (colonMatch !== null) {
    const t = colonMatch[1]!.trim();
    const b = colonMatch[2]!.trim();
    if (!hasMeaningfulText(t) || !hasMeaningfulText(b)) return { rawTitleSource: trimmed, title: '', body: '' };
    const rawColonIdx = trimmed.indexOf(':');
    return {
      rawTitleSource: rawColonIdx > 0 ? trimmed.slice(0, rawColonIdx) : t,
      title: t,
      body: b,
    };
  }
  const clean = stripMarkdownInline(trimmed);
  if (!hasMeaningfulText(clean)) return { rawTitleSource: trimmed, title: '', body: '' };
  const firstSentence = splitSentences(clean)[0] ?? clean;
  const shortTitle = firstSentence.length <= 72 ? firstSentence.replace(/\.$/u, '') : trimSentence(firstSentence, 64);
  // Screen FULL raw bullet text BEFORE slicing/truncating at char 64 (SEC-5).
  return { rawTitleSource: trimmed, title: shortTitle, body: clean };
}

function classifyNonPurposeKind(title: string, body: string, inLimitSection: boolean): GoalKind {
  if (inLimitSection) return 'limit';
  const cappedTitle = capHeadingForMatching(title);
  if (LIMIT_TEXT_RE.test(cappedTitle)) return 'limit';
  if (LIMIT_BODY_CUE_RE.test(cappedTitle) || LIMIT_BODY_CUE_RE.test(body)) return 'limit';
  return 'outcome';
}

function humanizeSlugName(slug: string): string {
  return slug
    .replace(/[-_]+/gu, ' ')
    .replace(/\b\w/gu, (ch) => ch.toUpperCase())
    .trim();
}

function extractMarkdownGoals(params: {
  readonly content: string;
  readonly sourceId: string;
  readonly locator: string;
  readonly projectName: string;
  readonly tier: 'doctrine' | 'roadmap' | 'readme';
  readonly authorityRank: number;
  readonly defaultStanding: GoalStanding;
  readonly allowPurpose: boolean;
  readonly allowGeneralOutcomes: boolean;
  readonly leftOut: { readonly what: string; readonly why: string }[];
  readonly sec5: Sec5Tracker;
}): {
  readonly candidates: GoalCandidate[];
  readonly problemFound?: { readonly text: string; readonly ref: string };
} {
  const parsed = parseMarkdown(params.content);
  const candidates: GoalCandidate[] = [];
  const docBanner = parsed.leadParagraphs
    .slice(0, 3)
    .filter((p) => isStatusBanner(p.text))
    .map((p) => p.text)
    .join(' ');
  const docStanding = inferStanding(params.defaultStanding, parsed.frontmatter, false, docBanner);

  let ordinalInFile = 0;
  const kindCounts = new Map<GoalKind, number>();

  const emitScreenedCandidate = (spec: {
    readonly rawTitle: string;
    readonly cleanTitle: string;
    readonly rawBody: string;
    readonly statementOverride?: string;
    readonly maxStatementLen: number;
    readonly rawQuoteSource?: string;
    readonly rawIdSource: string;
    readonly proposedId: string;
    readonly forceProposedId?: string;
    readonly declaredId?: string;
    readonly kind: GoalKind;
    readonly standing: { readonly standing: GoalStanding; readonly explicit: boolean };
    readonly problem?: string;
    readonly sources: string[];
    readonly primaryLine: number;
    readonly sectionAnchor: string | ((inKind: number) => string);
    readonly candidateKey: string | ((inFile: number) => string);
    readonly topicKeyOverride?: string;
  }): void => {
    const inFile = ordinalInFile;
    const inKind = kindCounts.get(spec.kind) ?? 0;
    const built = buildScreenedGoalCandidate({
      rawTitle: spec.rawTitle,
      cleanTitle: spec.cleanTitle,
      rawBody: spec.rawBody,
      statementOverride: spec.statementOverride,
      maxStatementLen: spec.maxStatementLen,
      rawQuoteSource: spec.rawQuoteSource,
      rawIdSource: spec.rawIdSource,
      proposedId: spec.proposedId,
      forceProposedId: spec.forceProposedId,
      declaredId: spec.declaredId,
      kind: spec.kind,
      standing: spec.standing.standing,
      standingExplicit: spec.standing.explicit || docStanding.explicit,
      baseLabel: 'observed',
      problem: spec.problem,
      sources: spec.sources,
      primarySourceId: params.sourceId,
      primarySourceLocator: params.locator,
      primaryLine: spec.primaryLine,
      sectionAnchor: typeof spec.sectionAnchor === 'function' ? spec.sectionAnchor(inKind) : spec.sectionAnchor,
      authorityRank: params.authorityRank,
      candidateKey: typeof spec.candidateKey === 'function' ? spec.candidateKey(inFile) : spec.candidateKey,
      topicKeyOverride: spec.topicKeyOverride,
      ordinalInFile: inFile,
      ordinalInFileAndKind: inKind,
      sec5: params.sec5,
    });
    if (built === null) return;
    ordinalInFile += 1;
    kindCounts.set(spec.kind, inKind + 1);
    candidates.push(built);
  };

  let problemFound: { readonly text: string; readonly ref: string } | undefined;

  // Locate explicit problem section anywhere in the document.
  for (const section of parsed.sections) {
    if (!isProblemHeading(section.heading)) continue;
    const para = pickBestProseParagraph(section.paragraphs);
    const bullet = section.bullets[0];
    if (para !== undefined) {
      if (containsSecret(para.text)) {
        params.sec5.withheldCount += 1;
        problemFound = {
          text: 'unknown',
          ref: formatLineRef(params.sourceId, para.startLine, para.endLine),
        };
        break;
      }
      const problemText = trimSentence(para.text, 240);
      if (hasMeaningfulText(problemText)) {
        const screenedProb = screenPublishedText(problemText, 'unknown');
        if (screenedProb.withheld) params.sec5.withheldCount += 1;
        problemFound = {
          text: screenedProb.text,
          ref: formatLineRef(params.sourceId, para.startLine, para.endLine),
        };
        break;
      }
    }
    if (bullet !== undefined) {
      if (containsSecret(bullet.text)) {
        params.sec5.withheldCount += 1;
        problemFound = {
          text: 'unknown',
          ref: formatLineRef(params.sourceId, bullet.startLine, bullet.endLine),
        };
        break;
      }
      const problemText = trimSentence(bullet.text, 240);
      if (hasMeaningfulText(problemText)) {
        const screenedProb = screenPublishedText(problemText, 'unknown');
        if (screenedProb.withheld) params.sec5.withheldCount += 1;
        problemFound = {
          text: screenedProb.text,
          ref: formatLineRef(params.sourceId, bullet.startLine, bullet.endLine),
        };
        break;
      }
    }
  }

  // Extract purpose if allowed and prose establishes one.
  if (params.allowPurpose) {
    let purposePara = pickBestProseParagraph(parsed.leadParagraphs);
    if (purposePara === undefined) {
      const purposeSection = parsed.sections.find(
        (s) => isPurposeHeading(s.heading) && !isLimitHeading(s.heading),
      );
      if (purposeSection !== undefined) {
        purposePara = pickBestProseParagraph(purposeSection.paragraphs);
      }
    }
    if (purposePara !== undefined) {
      const rawTitle = parsed.title ?? `${params.projectName} purpose`;
      const titleClean = GENERIC_DOC_TITLES.has(rawTitle.toLowerCase())
        ? `${params.projectName} purpose`
        : rawTitle;
      const sources = [formatLineRef(params.sourceId, parsed.titleLine ?? purposePara.startLine, purposePara.endLine)];
      if (problemFound !== undefined && !sources.includes(problemFound.ref)) {
        sources.push(problemFound.ref);
      }
      emitScreenedCandidate({
        rawTitle,
        cleanTitle: titleClean,
        rawBody: purposePara.text,
        maxStatementLen: 300,
        rawQuoteSource: purposePara.text,
        rawIdSource: 'purpose',
        proposedId: 'goal:purpose',
        forceProposedId: 'goal:purpose',
        declaredId: 'purpose',
        kind: 'purpose',
        standing: inferStanding(docStanding.standing, parsed.frontmatter, true, parsed.title ?? undefined),
        problem: problemFound?.text ?? 'unknown',
        sources,
        primaryLine: parsed.titleLine ?? purposePara.startLine,
        sectionAnchor: 'purpose',
        candidateKey: `${params.sourceId}#purpose`,
        topicKeyOverride: 'purpose',
      });
    }
  }

  // Scan sections for declared clauses, outcomes, limits, and excluded delivery stages.
  const readmeHeadingStack: { readonly level: number; readonly admitted: boolean }[] = [];
  let skippedReadmeSections = 0;
  for (const section of parsed.sections) {
    while (
      readmeHeadingStack.length > 0 &&
      readmeHeadingStack[readmeHeadingStack.length - 1]!.level >= section.level
    ) {
      readmeHeadingStack.pop();
    }

    if (isProblemHeading(section.heading)) {
      readmeHeadingStack.push({ level: section.level, admitted: false });
      continue;
    }
    if (isPurposeHeading(section.heading) && !isLimitHeading(section.heading) && section.bullets.length === 0) {
      const admitSubheadings = !/^(?:overview|summary|about)$/iu.test(capHeadingForMatching(section.heading).trim());
      readmeHeadingStack.push({ level: section.level, admitted: admitSubheadings });
      continue;
    }

    // Exclude delivery stages / milestones / phases / sprints / quarters cleanly.
    if (isMilestoneHeading(section.heading) || (section.parentHeading !== undefined && isMilestoneHeading(section.parentHeading))) {
      readmeHeadingStack.push({ level: section.level, admitted: false });
      const headingText = screenPublishedText(section.heading, 'withheld section (SEC-5)');
      if (headingText.withheld) params.sec5.withheldCount += 1;
      params.leftOut.push({
        what: `${params.locator} section "${headingText.text}"`,
        why: 'Delivery stages and milestones belong to Trajectory.',
      });
      continue;
    }

    const inLimitSection =
      isLimitHeading(section.heading) ||
      (section.parentHeading !== undefined && isLimitHeading(section.parentHeading));

    // Check for declared clauses in the section heading itself (e.g. `## VIS-1 — ...`, `## CAP1-REQ-001 — ...`).
    const headingClause = parseDeclaredClauseHeading(section.heading);
    if (headingClause !== null) {
      readmeHeadingStack.push({ level: section.level, admitted: true });
      const code = headingClause.code;
      const phrase = headingClause.phrase.trim().replace(/\.$/u, '');
      const para = pickBestProseParagraph(section.paragraphs);
      const rawBody = para !== undefined ? para.text : phrase;
      if (hasMeaningfulText(phrase) && hasMeaningfulText(rawBody)) {
        emitScreenedCandidate({
          rawTitle: section.heading,
          cleanTitle: `${code} — ${phrase}`,
          rawBody,
          maxStatementLen: 280,
          rawQuoteSource: rawBody,
          rawIdSource: code,
          proposedId: formatGoalId(code),
          declaredId: code,
          kind: classifyNonPurposeKind(phrase, trimSentence(rawBody, 280), inLimitSection),
          standing: inferStanding(docStanding.standing, parsed.frontmatter, true, section.heading, phrase),
          sources: [formatLineRef(params.sourceId, section.startLine, para?.endLine ?? section.startLine)],
          primaryLine: section.startLine,
          sectionAnchor: section.anchor,
          candidateKey: `${params.sourceId}#${code.toLowerCase()}`,
        });
      }
      continue;
    }

    // Extract bold-led declared clauses inside paragraphs (e.g. `**VIS-1 — ...** body`).
    let extractedClauses = 0;
    for (const para of section.paragraphs) {
      const clause = parseBoldDeclaredClause(para.text.trim());
      if (clause === null) continue;
      extractedClauses += 1;
      const phrase = stripMarkdownInline(clause.rawPhrase).replace(/[.:\s]+$/u, '');
      const rest = stripMarkdownInline(clause.rawRest);
      const rawBody = hasMeaningfulText(rest) ? clause.rawRest : clause.rawPhrase;
      const quoteSrc = hasMeaningfulText(rest) ? `${clause.rawPhrase}. ${clause.rawRest}` : clause.rawPhrase;
      if (!hasMeaningfulText(phrase) || !hasMeaningfulText(rawBody)) continue;
      emitScreenedCandidate({
        rawTitle: `${clause.code} — ${clause.rawPhrase}`,
        cleanTitle: `${clause.code} — ${phrase}`,
        rawBody,
        maxStatementLen: 280,
        rawQuoteSource: quoteSrc,
        rawIdSource: clause.code,
        proposedId: formatGoalId(clause.code),
        declaredId: clause.code,
        kind: classifyNonPurposeKind(phrase, hasMeaningfulText(rest) ? rest : phrase, inLimitSection),
        standing: inferStanding(docStanding.standing, parsed.frontmatter, true, phrase),
        sources: [formatLineRef(params.sourceId, para.startLine, para.endLine)],
        primaryLine: para.startLine,
        sectionAnchor: `${section.anchor}/${clause.code.toLowerCase()}`,
        candidateKey: `${params.sourceId}#${clause.code.toLowerCase()}`,
      });
    }
    if (extractedClauses > 0) {
      readmeHeadingStack.push({ level: section.level, admitted: true });
      continue;
    }

    // Generic README positive allow-rule: admit only declared clauses, positive goal/purpose/capability/feature/limit headings,
    // or non-operational child subheadings inside an already-admitted container. Authoritative docs (`tier !== 'readme'`) stay untouched.
    if (params.tier === 'readme') {
      const parentAdmitted =
        readmeHeadingStack.length > 0 && readmeHeadingStack[readmeHeadingStack.length - 1]!.admitted;
      const selfOperational = isOperationalReadmeChildHeading(section.heading);
      const selfPositive =
        !selfOperational && (isLimitHeading(section.heading) || isPositiveReadmeGoalHeading(section.heading));
      if (selfPositive) {
        readmeHeadingStack.push({ level: section.level, admitted: true });
      } else if (parentAdmitted && !selfOperational) {
        readmeHeadingStack.push({ level: section.level, admitted: true });
      } else {
        readmeHeadingStack.push({ level: section.level, admitted: false });
        skippedReadmeSections += 1;
        continue;
      }
    } else if (!inLimitSection && isBoilerplateHeading(section.heading)) {
      continue;
    }

    // Limit sections always extract their bullets (or fallback paragraph).
    if (inLimitSection) {
      if (section.bullets.length > 0) {
        for (const bullet of section.bullets) {
          const parts = parseBulletParts(bullet.text);
          if (!hasMeaningfulText(parts.title) || !hasMeaningfulText(parts.body)) continue;
          const idSource = parts.declaredId ?? parts.rawTitleSource;
          emitScreenedCandidate({
            rawTitle: parts.rawTitleSource,
            cleanTitle: parts.title,
            rawBody: bullet.text,
            statementOverride: trimSentence(parts.body, 280),
            maxStatementLen: 280,
            rawQuoteSource: bullet.text,
            rawIdSource: idSource,
            proposedId: formatGoalId(parts.declaredId ?? parts.title),
            declaredId: parts.declaredId,
            kind: 'limit',
            standing: inferStanding(docStanding.standing, parsed.frontmatter, true, section.heading, parts.title),
            sources: [formatLineRef(params.sourceId, bullet.startLine, bullet.endLine)],
            primaryLine: bullet.startLine,
            sectionAnchor: (inKind) => `${section.anchor}#b${inKind}`,
            candidateKey: (inFile) => `${params.sourceId}#limit-${inFile}`,
          });
        }
      } else {
        const para = pickBestProseParagraph(section.paragraphs);
        if (para !== undefined) {
          const useParaAsTitle = section.level === 2 && isLimitHeading(section.heading);
          const rawTitle = useParaAsTitle ? para.text : section.heading;
          const cleanTitle = useParaAsTitle
            ? trimSentence(para.text, 72).replace(/\.$/u, '')
            : boundHeadingForDisplay(section.heading);
          if (hasMeaningfulText(cleanTitle) && hasMeaningfulText(para.text)) {
            emitScreenedCandidate({
              rawTitle,
              cleanTitle,
              rawBody: para.text,
              maxStatementLen: 280,
              rawQuoteSource: para.text,
              rawIdSource: rawTitle,
              proposedId: formatGoalId(cleanTitle),
              kind: 'limit',
              standing: inferStanding(docStanding.standing, parsed.frontmatter, true, section.heading),
              sources: [formatLineRef(params.sourceId, section.startLine, para.endLine)],
              primaryLine: section.startLine,
              sectionAnchor: section.anchor,
              candidateKey: (inFile) => `${params.sourceId}#limit-${inFile}`,
            });
          }
        }
      }
      continue;
    }

    if (!params.allowGeneralOutcomes) continue;

    // Bullet container sections (e.g., `## Goals`, `## Outcomes`, `## Principles`, `## Capabilities`, `## Thesis`)
    const isContainer = isContainerGoalHeading(section.heading) || isPurposeHeading(section.heading);
    if (isContainer && section.bullets.length > 0) {
      for (const bullet of section.bullets) {
        const parts = parseBulletParts(bullet.text);
        if (parts.title.length < 3 || !hasMeaningfulText(parts.title) || !hasMeaningfulText(parts.body)) continue;
        if (/^(?:stages?|three\s+kinds\s+of\s+state)$/iu.test(parts.title)) continue;
        const idSource = parts.declaredId ?? parts.rawTitleSource;
        emitScreenedCandidate({
          rawTitle: parts.rawTitleSource,
          cleanTitle: parts.title,
          rawBody: bullet.text,
          statementOverride: trimSentence(parts.body, 280),
          maxStatementLen: 280,
          rawQuoteSource: bullet.text,
          rawIdSource: idSource,
          proposedId: formatGoalId(parts.declaredId ?? parts.title),
          declaredId: parts.declaredId,
          kind: classifyNonPurposeKind(parts.title, parts.body, false),
          standing: inferStanding(docStanding.standing, parsed.frontmatter, true, section.heading, parts.title),
          sources: [formatLineRef(params.sourceId, bullet.startLine, bullet.endLine)],
          primaryLine: bullet.startLine,
          sectionAnchor: (inKind) => `${section.anchor}#b${inKind}`,
          candidateKey: (inFile) => `${params.sourceId}#item-${inFile}`,
        });
      }
      continue;
    }

    // Substantive standalone H2/H3 goal section (e.g. `## Retry failed deliveries` or `### Offline verification`)
    const para = pickBestProseParagraph(section.paragraphs);
    const firstBullet = section.bullets[0];
    if (para === undefined && firstBullet === undefined) continue;
    const bodyText = para !== undefined ? para.text : firstBullet!.text;
    const endLine = para !== undefined ? para.endLine : firstBullet!.endLine;
    if (!hasMeaningfulText(section.heading) || !hasMeaningfulText(bodyText)) continue;
    const boundedTitle = boundHeadingForDisplay(section.heading);
    emitScreenedCandidate({
      rawTitle: section.heading,
      cleanTitle: boundedTitle,
      rawBody: bodyText,
      maxStatementLen: 280,
      rawQuoteSource: bodyText,
      rawIdSource: section.heading,
      proposedId: formatGoalId(boundedTitle),
      kind: classifyNonPurposeKind(section.heading, bodyText, false),
      standing: inferStanding(docStanding.standing, parsed.frontmatter, true, section.heading),
      sources: [formatLineRef(params.sourceId, section.startLine, endLine)],
      primaryLine: section.startLine,
      sectionAnchor: section.anchor,
      candidateKey: (inFile) => `${params.sourceId}#sec-${inFile}`,
    });
  }

  if (params.tier === 'readme' && skippedReadmeSections > 0) {
    params.leftOut.push({
      what: `${skippedReadmeSections} non-goal README section(s)`,
      why: 'Navigation, operational, or reference headings in README.md outside goal, outcome, capability, feature, or limit sections.',
    });
  }

  return { candidates, problemFound };
}

function extractDeclaredCapabilityGoal(params: {
  readonly content: string;
  readonly sourceId: string;
  readonly locator: string;
  readonly declaredName: string;
  readonly authorityRank: number;
  readonly defaultStanding: GoalStanding;
  readonly sec5: Sec5Tracker;
}): GoalCandidate {
  const parsed = parseMarkdown(params.content);
  const rawH1 = parsed.title;
  const cleanedH1 = rawH1 !== null
    ? rawH1.replace(/^(?:specification|spec|manifesto|capability)\s*(?:[—–:-]\s*)?/iu, '').trim()
    : '';
  const cleanTitle = cleanedH1.length > 0 && !GENERIC_DOC_TITLES.has(cleanedH1.toLowerCase())
    ? cleanedH1
    : humanizeSlugName(params.declaredName);

  const purposeSection = parsed.sections.find(
    (s) => /^(?:purpose|mission|overview|summary|vision|goal)$/iu.test(s.heading),
  );
  const chosenPara =
    (purposeSection !== undefined ? pickBestProseParagraph(purposeSection.paragraphs) : undefined) ??
    pickBestProseParagraph(parsed.leadParagraphs) ??
    parsed.sections.map((s) => pickBestProseParagraph(s.paragraphs)).find((p) => p !== undefined);

  const rawBody = chosenPara !== undefined
    ? chosenPara.text
    : `Declared capability "${params.declaredName}" in ${params.locator}.`;
  const startLine = chosenPara?.startLine ?? parsed.titleLine ?? 1;
  const endLine = chosenPara?.endLine ?? startLine;

  const bannerLines = parsed.leadParagraphs
    .slice(0, 3)
    .filter((p) => isStatusBanner(p.text))
    .map((p) => p.text)
    .join(' ');
  const headingStanding = inferStanding(params.defaultStanding, parsed.frontmatter, true, rawH1 ?? undefined);
  const standing = headingStanding.explicit
    ? headingStanding
    : inferStanding(params.defaultStanding, parsed.frontmatter, false, bannerLines);

  const anchorCheck = screenPublishedId(params.declaredName, 'cap-');
  const safeAnchor = anchorCheck.withheld ? anchorCheck.id : slugifyAscii(params.declaredName);
  const rawTitle = rawH1 !== null && cleanedH1.length > 0 && !GENERIC_DOC_TITLES.has(cleanedH1.toLowerCase())
    ? rawH1
    : params.declaredName;

  return buildScreenedGoalCandidate({
    rawTitle,
    cleanTitle,
    rawBody,
    maxStatementLen: 300,
    rawQuoteSource: chosenPara?.text,
    rawIdSource: params.declaredName,
    proposedId: formatGoalId(params.declaredName),
    declaredId: params.declaredName,
    kind: 'capability',
    standing: standing.standing,
    standingExplicit: standing.explicit,
    baseLabel: 'observed',
    sources: [formatLineRef(params.sourceId, startLine, endLine)],
    primarySourceId: params.sourceId,
    primarySourceLocator: params.locator,
    primaryLine: startLine,
    sectionAnchor: safeAnchor,
    authorityRank: params.authorityRank,
    candidateKey: `${params.sourceId}#cap`,
    ordinalInFile: 0,
    ordinalInFileAndKind: 0,
    sec5: params.sec5,
  })!;
}

function findLineNumber(content: string, needleRe: RegExp): number {
  const lines = content.split(/\r\n|\n|\r/u);
  for (let i = 0; i < lines.length; i += 1) {
    if (needleRe.test(lines[i]!)) return i + 1;
  }
  return 1;
}

function extractManifestFallback(params: {
  readonly locator: string;
  readonly sourceId: string;
  readonly content: string;
  readonly projectName: string;
  readonly authorityRank: number;
  readonly sec5: Sec5Tracker;
}): GoalCandidate[] {
  const candidates: GoalCandidate[] = [];

  if (params.locator === 'package.json') {
    let parsed: unknown;
    try {
      parsed = JSON.parse(params.content);
    } catch {
      return [];
    }
    if (!isRecord(parsed)) return [];
    const name = asNonEmptyString(parsed['name']) ?? params.projectName;
    const description = asNonEmptyString(parsed['description']) ?? '';
    let ordinal = 0;
    if (description.length > 0) {
      const line = findLineNumber(params.content, /"description"\s*:/u);
      const purposeCand = buildScreenedGoalCandidate({
        rawTitle: `${name} purpose`,
        cleanTitle: `${name} purpose`,
        rawBody: description,
        statementOverride: `Inferred from package.json description: ${trimSentence(description, 260)}`,
        maxStatementLen: 260,
        rawQuoteSource: description,
        rawIdSource: 'purpose',
        proposedId: 'goal:purpose',
        forceProposedId: 'goal:purpose',
        declaredId: 'purpose',
        kind: 'purpose',
        standing: 'unstated',
        standingExplicit: false,
        baseLabel: 'inferred',
        problem: 'unknown',
        sources: [formatLineRef(params.sourceId, line)],
        primarySourceId: params.sourceId,
        primarySourceLocator: params.locator,
        primaryLine: line,
        sectionAnchor: 'description',
        authorityRank: params.authorityRank,
        candidateKey: `${params.sourceId}#purpose`,
        topicKeyOverride: 'purpose',
        ordinalInFile: ordinal++,
        ordinalInFileAndKind: 0,
        sec5: params.sec5,
      });
      if (purposeCand !== null) candidates.push(purposeCand);
    }
    const bin = parsed['bin'];
    const binNames: string[] = [];
    if (typeof bin === 'string' && bin.trim().length > 0) {
      binNames.push(name);
    } else if (isRecord(bin)) {
      for (const key of Object.keys(bin).sort()) {
        if (key.trim().length > 0) binNames.push(key.trim());
      }
    }
    let capOrdinal = 0;
    for (const cmd of binNames) {
      const line = findLineNumber(params.content, /"bin"\s*:/u);
      const anchorCheck = screenPublishedId(cmd, 'bin-');
      const cand = buildScreenedGoalCandidate({
        rawTitle: `CLI command ${cmd}`,
        cleanTitle: `CLI command ${cmd}`,
        rawBody: `Inferred from package.json bin declaration: provides the "${cmd}" command-line interface.`,
        maxStatementLen: 260,
        rawIdSource: `cli-${cmd}`,
        proposedId: formatGoalId(`cli-${cmd}`),
        declaredId: `bin:${cmd}`,
        kind: 'capability',
        standing: 'unstated',
        standingExplicit: false,
        baseLabel: 'inferred',
        sources: [formatLineRef(params.sourceId, line)],
        primarySourceId: params.sourceId,
        primarySourceLocator: params.locator,
        primaryLine: line,
        sectionAnchor: anchorCheck.withheld ? anchorCheck.id : `bin-${slugifyAscii(cmd)}`,
        authorityRank: params.authorityRank,
        candidateKey: `${params.sourceId}#bin-${capOrdinal}`,
        ordinalInFile: ordinal++,
        ordinalInFileAndKind: capOrdinal++,
        sec5: params.sec5,
      });
      if (cand !== null) candidates.push(cand);
    }
    return candidates;
  }

  if (params.locator === 'pyproject.toml' || params.locator === 'Cargo.toml') {
    const lines = params.content.split(/\r\n|\n|\r/u);
    let inTargetSection = false;
    let pkgName = params.projectName;
    let desc: { readonly value: string; readonly line: number } | null = null;
    for (let i = 0; i < lines.length; i += 1) {
      const trimmed = lines[i]!.trim();
      if (trimmed.startsWith('[')) {
        inTargetSection =
          trimmed === '[project]' || trimmed === '[tool.poetry]' || trimmed === '[package]';
        continue;
      }
      if (!inTargetSection) continue;
      const nameMatch = /^name\s*=\s*(?:"((?:[^"\\]|\\.)*)"|'([^']*)')/u.exec(trimmed);
      if (nameMatch !== null) {
        const rawVal = nameMatch[1] !== undefined ? nameMatch[1].replace(/\\(["\\])/gu, '$1') : nameMatch[2]!;
        if (rawVal.trim().length > 0) pkgName = rawVal.trim();
      }
      const descMatch = /^description\s*=\s*(?:"((?:[^"\\]|\\.)*)"|'([^']*)')/u.exec(trimmed);
      if (descMatch !== null) {
        const rawVal = descMatch[1] !== undefined ? descMatch[1].replace(/\\(["\\])/gu, '$1') : descMatch[2]!;
        if (rawVal.trim().length > 0) {
          desc = { value: rawVal.trim(), line: i + 1 };
        }
      }
    }
    if (desc !== null) {
      const purposeCand = buildScreenedGoalCandidate({
        rawTitle: `${pkgName} purpose`,
        cleanTitle: `${pkgName} purpose`,
        rawBody: desc.value,
        statementOverride: `Inferred from ${params.locator} description: ${trimSentence(desc.value, 260)}`,
        maxStatementLen: 260,
        rawQuoteSource: desc.value,
        rawIdSource: 'purpose',
        proposedId: 'goal:purpose',
        forceProposedId: 'goal:purpose',
        declaredId: 'purpose',
        kind: 'purpose',
        standing: 'unstated',
        standingExplicit: false,
        baseLabel: 'inferred',
        problem: 'unknown',
        sources: [formatLineRef(params.sourceId, desc.line)],
        primarySourceId: params.sourceId,
        primarySourceLocator: params.locator,
        primaryLine: desc.line,
        sectionAnchor: 'description',
        authorityRank: params.authorityRank,
        candidateKey: `${params.sourceId}#purpose`,
        topicKeyOverride: 'purpose',
        ordinalInFile: 0,
        ordinalInFileAndKind: 0,
        sec5: params.sec5,
      });
      if (purposeCand !== null) candidates.push(purposeCand);
    }
    return candidates;
  }

  // `go.mod` only declares a module path — never fabricate a purpose from a module path alone.
  return [];
}

function tokenize(text: string): Set<string> {
  const tokens = new Set<string>();
  const words = stripMarkdownInline(text).toLowerCase().match(/[a-z0-9]+/gu);
  if (words === null) return tokens;
  for (const w of words) {
    if (w.length >= 2 && !STOP_WORDS.has(w)) {
      tokens.add(w);
    }
  }
  return tokens;
}

function jaccardSimilarity(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function candidatesConflict(a: GoalCandidate, b: GoalCandidate): boolean {
  if (a.primarySourceLocator === b.primarySourceLocator) return false;
  const aActive = (a.kind === 'outcome' || a.kind === 'capability') && a.standing !== 'retired';
  const bActive = (b.kind === 'outcome' || b.kind === 'capability') && b.standing !== 'retired';

  // Active promise vs explicit limit/out-of-scope
  if ((aActive && b.kind === 'limit') || (bActive && a.kind === 'limit')) return true;
  // Active promise vs retired declaration
  if ((aActive && b.standing === 'retired') || (bActive && a.standing === 'retired')) return true;
  // Conflicting explicit standings on the same declared goal
  if (a.standingExplicit && b.standingExplicit && a.standing !== b.standing && a.standing !== 'unstated' && b.standing !== 'unstated') {
    return true;
  }
  return false;
}

function sameTopicForConflict(a: GoalCandidate, b: GoalCandidate): boolean {
  if (a.kind === 'purpose' || b.kind === 'purpose') return false;
  if (a.declaredId !== undefined && b.declaredId !== undefined && a.declaredId.toLowerCase() === b.declaredId.toLowerCase()) {
    return true;
  }
  if (a.topicKey.length >= 3 && a.topicKey === b.topicKey) {
    return true;
  }
  const aTokens = tokenize(a.title);
  const bTokens = tokenize(b.title);
  if (aTokens.size === 0 || bTokens.size === 0) return false;
  let overlap = 0;
  for (const token of aTokens) {
    if (bTokens.has(token)) overlap += 1;
  }
  const sim = jaccardSimilarity(aTokens, bTokens);
  return sim >= 0.6 && (overlap >= 2 || (aTokens.size <= 2 && bTokens.size <= 2 && overlap >= 1));
}

function overlapCoefficient(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  const denom = Math.min(a.size, b.size);
  if (denom === 0) return 0;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection += 1;
  }
  return intersection / denom;
}

function reconcileCandidatesAndDisagreements(
  rawCandidates: readonly GoalCandidate[],
  sec5: Sec5Tracker,
): {
  readonly kept: GoalCandidate[];
  readonly disagreements: { readonly text: string; readonly sources: readonly string[] }[];
} {
  // Sort strongest authority first, preserving deterministic order within same authority.
  const ordered = [...rawCandidates].sort((a, b) =>
    a.authorityRank !== b.authorityRank ? a.authorityRank - b.authorityRank : a.primaryLine - b.primaryLine,
  );

  const kept: GoalCandidate[] = [];
  const disagreements: { readonly text: string; readonly sources: readonly string[] }[] = [];
  const seenDisagreementPairs = new Set<string>();

  for (const cand of ordered) {
    // Keep one primary purpose (from strongest authority); backfill problem if weaker doc had it,
    // and record a disagreement when two prose sources state genuinely distinct purposes.
    if (cand.kind === 'purpose') {
      const existingPurpose = kept.find((k) => k.kind === 'purpose');
      if (existingPurpose !== undefined) {
        if ((existingPurpose.problem === undefined || existingPurpose.problem === 'unknown') && cand.problem && cand.problem !== 'unknown') {
          existingPurpose.problem = cand.problem;
          for (const ref of cand.sources) {
            if (!existingPurpose.sources.includes(ref)) existingPurpose.sources.push(ref);
          }
        }
        if (
          existingPurpose.label === 'observed' &&
          cand.label === 'observed' &&
          existingPurpose.primarySourceLocator !== cand.primarySourceLocator &&
          existingPurpose.statementWithheld !== true &&
          cand.statementWithheld !== true
        ) {
          const aTokens = tokenize(existingPurpose.statement);
          const bTokens = tokenize(cand.statement);
          if (aTokens.size >= 3 && bTokens.size >= 3 && overlapCoefficient(aTokens, bTokens) < 0.25) {
            const pairKey = [existingPurpose.candidateKey, cand.candidateKey].sort().join('<>');
            if (!seenDisagreementPairs.has(pairKey)) {
              seenDisagreementPairs.add(pairKey);
              const refA = existingPurpose.sources[0] ?? existingPurpose.primarySourceId;
              const refB = cand.sources[0] ?? cand.primarySourceId;
              const rawText = `Sources state distinct project purposes: ${existingPurpose.primarySourceLocator} states "${existingPurpose.statement}", while ${cand.primarySourceLocator} states "${cand.statement}".`;
              const screened = screenPublishedText(rawText, 'Disagreement detail withheld under SEC-5 secret screening.');
              if (screened.withheld) sec5.withheldCount += 1;
              disagreements.push({
                text: screened.text,
                sources: [refA, refB],
              });
            }
          }
        }
        continue;
      }
      kept.push(cand);
      continue;
    }

    let duplicateOfStronger = false;
    let hasConflictWithExisting = false;

    for (const existing of kept) {
      if (existing.kind === 'purpose') continue;
      if (existing.primarySourceLocator === cand.primarySourceLocator && existing.proposedId === cand.proposedId) {
        duplicateOfStronger = true;
        break;
      }
      if (!sameTopicForConflict(existing, cand)) continue;

      if (candidatesConflict(existing, cand)) {
        hasConflictWithExisting = true;
        const pairKey = [existing.candidateKey, cand.candidateKey].sort().join('<>');
        if (!seenDisagreementPairs.has(pairKey)) {
          seenDisagreementPairs.add(pairKey);
          const refA = existing.sources[0] ?? existing.primarySourceId;
          const refB = cand.sources[0] ?? cand.primarySourceId;
          const rawText = `Sources disagree on "${existing.title}": ${existing.primarySourceLocator} records it as ${existing.kind} (${existing.standing}), while ${cand.primarySourceLocator} records "${cand.title}" as ${cand.kind} (${cand.standing}).`;
          const screened = screenPublishedText(rawText, 'Disagreement detail withheld under SEC-5 secret screening.');
          if (screened.withheld) sec5.withheldCount += 1;
          disagreements.push({
            text: screened.text,
            sources: [refA, refB],
          });
        }
      } else if (existing.primarySourceLocator !== cand.primarySourceLocator) {
        // Same topic from a lower-authority source without conflict: avoid duplicating entity,
        // while preserving corroborating source references (e.g. in-part MANIFESTO.md declarations).
        for (const ref of cand.sources) {
          if (!existing.sources.includes(ref)) existing.sources.push(ref);
        }
        duplicateOfStronger = true;
        break;
      }
    }

    if (duplicateOfStronger) continue;

    if (hasConflictWithExisting && kept.some((k) => k.proposedId === cand.proposedId)) {
      kept.push({
        ...cand,
        proposedId: `${cand.proposedId}--${slugifyAscii(cand.primarySourceId)}`,
      });
    } else {
      kept.push(cand);
    }
  }

  return { kept, disagreements };
}

interface PriorGoalInfo {
  readonly id: string;
  readonly kind: string;
  readonly declaredId?: string;
  readonly primarySourceLocator: string;
  readonly sourceLocators: ReadonlySet<string>;
  readonly normalizedTitle: string;
  readonly titleWithheld: boolean;
  readonly tokens: ReadonlySet<string>;
  readonly ordinalInFileAndKind: number;
}

function extractDeclaredIdFromPrior(entity: SurfaceEntity, primaryLocator: string): string | undefined {
  const titleClause = parseDeclaredClauseHeading(entity.title);
  if (titleClause !== null) return titleClause.code;
  if (unwrapFact(entity.facts['kind']) === 'purpose') return 'purpose';
  const specMatch = /^(?:openspec\/specs|docs\/specs|specs)\/([^/]+)(?:\/spec)?\.md$/u.exec(primaryLocator);
  if (specMatch !== null) return specMatch[1]!;
  const rootSpecMatch = /^([^/]+)\/spec\.md$/u.exec(primaryLocator);
  if (rootSpecMatch !== null) return rootSpecMatch[1]!;
  const manifestoMatch = /^(?:roster|services|packages)\/([^/]+)\/MANIFESTO\.md$/u.exec(primaryLocator);
  if (manifestoMatch !== null) return manifestoMatch[1]!;
  return undefined;
}

function buildPriorGoalInfos(priorRecord: SurfaceRecord): readonly PriorGoalInfo[] {
  const sourceLocators = new Map<string, string>();
  for (const source of priorRecord.sources) {
    sourceLocators.set(source.id, source.locator);
  }
  const fileKindCounts = new Map<string, number>();
  const infos: PriorGoalInfo[] = [];

  for (const entity of priorRecord.entities) {
    if (!entity.id.startsWith('goal:')) continue;
    const refs = entity.sources ?? [];
    const firstRef = refs[0] ?? '';
    const baseId = firstRef.split('#')[0] ?? '';
    const primaryLocator = sourceLocators.get(baseId) ?? baseId;
    const locators = new Set<string>();
    if (primaryLocator.length > 0) locators.add(primaryLocator);
    for (const ref of refs) {
      const id = ref.split('#')[0] ?? '';
      if (id.length > 0) locators.add(sourceLocators.get(id) ?? id);
    }
    const kind = String(unwrapFact(entity.facts['kind']) ?? '');
    const statement = String(unwrapFact(entity.facts['statement']) ?? '');
    const quote = String(unwrapFact(entity.facts['quote']) ?? '');
    const normalizedTitle = stripMarkdownInline(entity.title).toLowerCase();
    const titleWithheld = entity.title === WITHHELD_GOAL_TITLE || entity.id.startsWith('goal:withheld-');
    const stmtTokens = tokenize(statement);
    const tokens = stmtTokens.size > 0 ? stmtTokens : tokenize(quote);

    const fkKey = `${primaryLocator}\0${kind}`;
    const ordKind = fileKindCounts.get(fkKey) ?? 0;
    fileKindCounts.set(fkKey, ordKind + 1);

    infos.push({
      id: entity.id,
      kind,
      declaredId: extractDeclaredIdFromPrior(entity, primaryLocator),
      primarySourceLocator: primaryLocator,
      sourceLocators: locators,
      normalizedTitle,
      titleWithheld,
      tokens,
      ordinalInFileAndKind: ordKind,
    });
  }

  return infos;
}

function pushMapIndex(map: Map<string, number[]>, key: string, idx: number): void {
  const list = map.get(key);
  if (list === undefined) {
    map.set(key, [idx]);
  } else {
    list.push(idx);
  }
}

/**
 * Preserve stable `goal:<id>` identities 1-to-1 against a prior `polaris.json` record
 * using O(1) exact Map lookups (exact ID, declared ID, `(locator, kind, normalizedTitle)`)
 * followed by one concise capped rare-token Jaccard >= 0.5 pass within the same source file & kind.
 * Never falls back to positional slot hijacking.
 */
/** Test seam: exported for direct deterministic ID-preservation unit tests. */
export function preserveStableGoalIds(
  candidates: readonly GoalCandidate[],
  priorRecord: SurfaceRecord | null,
): { readonly ids: readonly string[]; readonly preservedCount: number } {
  const assigned = new Array<string | undefined>(candidates.length).fill(undefined);
  const claimedPriorIds = new Set<string>();
  let preservedCount = 0;

  if (priorRecord !== null && priorRecord.entities.length > 0) {
    const priors = buildPriorGoalInfos(priorRecord);
    const claimedPriorIdx = new Set<number>();

    const byId = new Map<string, number[]>();
    const byDeclaredId = new Map<string, number[]>();
    const byLocatorKindTitle = new Map<string, number[]>();

    for (let pi = 0; pi < priors.length; pi += 1) {
      const prior = priors[pi]!;
      pushMapIndex(byId, prior.id, pi);
      if (prior.declaredId !== undefined) {
        pushMapIndex(byDeclaredId, prior.declaredId.toLowerCase(), pi);
      }
      if (!prior.titleWithheld && prior.normalizedTitle.length > 0) {
        const locList = prior.sourceLocators.size > 0 ? prior.sourceLocators : [prior.primarySourceLocator];
        for (const loc of locList) {
          pushMapIndex(byLocatorKindTitle, `${loc}\0${prior.kind}\0${prior.normalizedTitle}`, pi);
        }
      }
    }

    const isAvailable = (pi: number): boolean => !claimedPriorIdx.has(pi) && !claimedPriorIds.has(priors[pi]!.id);
    const claim = (ci: number, pi: number): void => {
      const priorId = priors[pi]!.id;
      assigned[ci] = priorId;
      claimedPriorIdx.add(pi);
      claimedPriorIds.add(priorId);
      preservedCount += 1;
    };

    const runExactLookup = (
      index: ReadonlyMap<string, readonly number[]>,
      keyOf: (cand: GoalCandidate) => string | null,
      preferClosestOrdinal = false,
    ): void => {
      const cursors = new Map<string, number>();
      for (let ci = 0; ci < candidates.length; ci += 1) {
        if (assigned[ci] !== undefined) continue;
        const cand = candidates[ci]!;
        const key = keyOf(cand);
        if (key === null) continue;
        const bucket = index.get(key);
        if (bucket === undefined) continue;
        if (!preferClosestOrdinal || bucket.length === 1) {
          let cursor = cursors.get(key) ?? 0;
          while (cursor < bucket.length) {
            const pi = bucket[cursor++]!;
            if (isAvailable(pi)) {
              cursors.set(key, cursor);
              claim(ci, pi);
              break;
            }
          }
          if (assigned[ci] === undefined) cursors.set(key, cursor);
        } else {
          let bestPi = -1;
          let bestDist = Infinity;
          const limit = Math.min(bucket.length, MAX_PRIOR_TOKEN_POSTING);
          for (let bi = 0; bi < limit; bi += 1) {
            const pi = bucket[bi]!;
            if (!isAvailable(pi)) continue;
            const dist = Math.abs(cand.ordinalInFileAndKind - priors[pi]!.ordinalInFileAndKind);
            if (dist < bestDist) {
              bestDist = dist;
              bestPi = pi;
            }
          }
          if (bestPi >= 0) claim(ci, bestPi);
        }
      }
    };

    // Exact O(1) passes: exact ID -> declared ID -> (locator, kind, normalizedTitle).
    runExactLookup(byId, (c) => c.proposedId);
    runExactLookup(byDeclaredId, (c) => c.declaredId?.toLowerCase() ?? null);
    runExactLookup(
      byLocatorKindTitle,
      (c) => {
        if (c.titleWithheld) return null;
        const t = stripMarkdownInline(c.title).toLowerCase();
        return t.length > 0 ? `${c.primarySourceLocator}\0${c.kind}\0${t}` : null;
      },
      true,
    );

    // Single capped rare-token inverted-index Jaccard >= 0.5 pass within same source file & kind.
    if (claimedPriorIdx.size < priors.length) {
      const invertedByBucket = new Map<string, Map<string, number[]>>();
      for (let pi = 0; pi < priors.length; pi += 1) {
        if (!isAvailable(pi)) continue;
        const prior = priors[pi]!;
        if (prior.tokens.size === 0) continue;
        const locList = prior.sourceLocators.size > 0 ? prior.sourceLocators : [prior.primarySourceLocator];
        for (const loc of locList) {
          const bucketKey = `${loc}\0${prior.kind}`;
          let tokenMap = invertedByBucket.get(bucketKey);
          if (tokenMap === undefined) {
            tokenMap = new Map();
            invertedByBucket.set(bucketKey, tokenMap);
          }
          for (const tok of prior.tokens) pushMapIndex(tokenMap, tok, pi);
        }
      }

      const fuzzyPairs: { readonly ci: number; readonly pi: number; readonly score: number; readonly ordDist: number }[] = [];
      let comparisons = 0;

      for (let ci = 0; ci < candidates.length && comparisons < MAX_PRIOR_FUZZY_COMPARISONS; ci += 1) {
        if (assigned[ci] !== undefined) continue;
        const cand = candidates[ci]!;
        if (cand.statementWithheld) continue;
        const tokenMap = invertedByBucket.get(`${cand.primarySourceLocator}\0${cand.kind}`);
        if (tokenMap === undefined) continue;
        const stmtTokens = tokenize(cand.statement);
        const candTokens = stmtTokens.size > 0 ? stmtTokens : tokenize(cand.quote ?? '');
        if (candTokens.size === 0) continue;

        const rankedPostings: (readonly number[])[] = [];
        for (const tok of candTokens) {
          const postings = tokenMap.get(tok);
          if (postings !== undefined && postings.length <= MAX_PRIOR_TOKEN_POSTING) {
            rankedPostings.push(postings);
          }
        }
        if (rankedPostings.length === 0) continue;
        rankedPostings.sort((a, b) => a.length - b.length);
        const probeLimit = Math.min(rankedPostings.length, Math.floor(candTokens.size / 2) + 1);

        const seenPriors = new Set<number>();
        for (let ti = 0; ti < probeLimit && comparisons < MAX_PRIOR_FUZZY_COMPARISONS; ti += 1) {
          for (const pi of rankedPostings[ti]!) {
            if (comparisons >= MAX_PRIOR_FUZZY_COMPARISONS) break;
            if (seenPriors.has(pi) || !isAvailable(pi)) continue;
            seenPriors.add(pi);
            comparisons += 1;
            const sim = jaccardSimilarity(candTokens, priors[pi]!.tokens);
            if (sim >= 0.5) {
              fuzzyPairs.push({
                ci,
                pi,
                score: sim,
                ordDist: Math.abs(cand.ordinalInFileAndKind - priors[pi]!.ordinalInFileAndKind),
              });
            }
          }
        }
      }

      fuzzyPairs.sort((a, b) =>
        b.score !== a.score ? b.score - a.score : a.ordDist !== b.ordDist ? a.ordDist - b.ordDist : a.ci - b.ci,
      );
      for (const pair of fuzzyPairs) {
        if (assigned[pair.ci] === undefined && isAvailable(pair.pi)) {
          claim(pair.ci, pair.pi);
        }
      }
    }
  }

  // Assign fresh IDs to unmatched candidates while guaranteeing zero duplicate IDs.
  const usedIds = new Set<string>(claimedPriorIds);
  const finalIds: string[] = [];
  for (let ci = 0; ci < candidates.length; ci += 1) {
    const existing = assigned[ci];
    if (existing !== undefined) {
      finalIds.push(existing);
      continue;
    }
    const base = candidates[ci]!.proposedId;
    let id = base;
    let suffix = 2;
    while (usedIds.has(id)) {
      id = `${base}-${suffix}`;
      suffix += 1;
    }
    usedIds.add(id);
    finalIds.push(id);
  }

  return { ids: finalIds, preservedCount };
}

function readOptionalPriorPolaris(outReal: string, dataPath: string): SurfaceRecord | null {
  const loaded = readBoundedJsonFile(dataPath, undefined, outReal);
  if (!loaded.ok) return null;
  const validated = validateSurfaceRecord(loaded.data, 'polaris');
  return validated.ok ? validated.value : null;
}

interface DynamicSourceSpec {
  readonly id: string;
  readonly path: string;
  readonly declaredName: string;
  readonly authorityRank: number;
  readonly defaultStanding: GoalStanding;
}

interface DynamicSourceRule {
  readonly pattern: RegExp;
  readonly prefix: (match: RegExpExecArray) => string;
  readonly nameIndex: number;
  readonly rank: (match: RegExpExecArray) => number;
  readonly defaultStanding: GoalStanding;
  readonly accept?: (match: RegExpExecArray) => boolean;
}

const DYNAMIC_SOURCE_RULES: readonly DynamicSourceRule[] = [
  {
    pattern: /^openspec\/specs\/([^/]+)\/spec\.md$/u,
    prefix: () => 'spec-',
    nameIndex: 1,
    rank: () => 30,
    defaultStanding: 'adopted',
  },
  {
    pattern: /^docs\/specs\/([^/]+)\/spec\.md$/u,
    prefix: () => 'docs-spec-',
    nameIndex: 1,
    rank: () => 31,
    defaultStanding: 'unstated',
  },
  {
    pattern: /^docs\/specs\/([^/]+)\.md$/u,
    prefix: () => 'docs-spec-',
    nameIndex: 1,
    rank: () => 32,
    defaultStanding: 'unstated',
    accept: (m) => !/^(?:readme|index)$/iu.test(m[1]!),
  },
  {
    pattern: /^specs\/([^/]+)\/spec\.md$/u,
    prefix: () => 'spec-',
    nameIndex: 1,
    rank: () => 33,
    defaultStanding: 'unstated',
  },
  {
    pattern: /^specs\/([^/]+)\.md$/u,
    prefix: () => 'spec-',
    nameIndex: 1,
    rank: () => 34,
    defaultStanding: 'unstated',
    accept: (m) => !/^(?:readme|index)$/iu.test(m[1]!),
  },
  {
    pattern: /^([^/.][^/]*)\/spec\.md$/u,
    prefix: () => 'spec-',
    nameIndex: 1,
    rank: () => 35,
    defaultStanding: 'unstated',
    accept: (m) => m[1] !== 'openspec' && m[1] !== 'docs' && m[1] !== 'specs',
  },
  {
    pattern: /^(roster|services|packages)\/([^/]+)\/MANIFESTO\.md$/u,
    prefix: (m) => `manifesto-${m[1]!}-`,
    nameIndex: 2,
    rank: (m) => (m[1] === 'roster' ? 40 : m[1] === 'services' ? 41 : 42),
    defaultStanding: 'unstated',
  },
];

function allocateScreenedSlugId(
  rawForSecretCheck: string,
  rawForSlug: string,
  prefix: string,
  usedSourceIds: Set<string>,
  sec5?: Sec5Tracker,
): { readonly id: string; readonly withheld: boolean } {
  const pathCheck = screenPublishedId(rawForSecretCheck, prefix);
  const nameCheck = pathCheck.withheld ? pathCheck : screenPublishedId(rawForSlug, prefix);
  const withheld = pathCheck.withheld || nameCheck.withheld;
  if (withheld && sec5 !== undefined) sec5.withheldCount += 1;
  const base = withheld ? nameCheck.id : `${prefix}${slugifyAscii(rawForSlug)}`;
  let candidate = base;
  let n = 2;
  while (usedSourceIds.has(candidate)) {
    candidate = `${base}-${n}`;
    n += 1;
  }
  usedSourceIds.add(candidate);
  return { id: candidate, withheld };
}

function discoverDynamicSources(
  files: readonly string[],
  usedSourceIds: Set<string>,
  sec5: Sec5Tracker,
): readonly DynamicSourceSpec[] {
  const specs: DynamicSourceSpec[] = [];

  for (let i = 0; i < files.length; i += 1) {
    const rel = files[i]!;
    if (isCredentialPath(rel)) continue;

    for (const rule of DYNAMIC_SOURCE_RULES) {
      const match = rule.pattern.exec(rel);
      if (match === null) continue;
      if (rule.accept !== undefined && !rule.accept(match)) continue;
      const declaredName = match[rule.nameIndex]!;
      const prefix = rule.prefix(match);
      // Screen raw path and raw name BEFORE slugifyAscii() so case-sensitive SEC-5 detectors cannot be bypassed.
      const idRes = allocateScreenedSlugId(rel, declaredName, prefix, usedSourceIds, sec5);
      specs.push({
        id: idRes.id,
        path: rel,
        declaredName,
        authorityRank: rule.rank(match),
        defaultStanding: rule.defaultStanding,
      });
      break;
    }
  }

  specs.sort((a, b) => (a.authorityRank !== b.authorityRank ? a.authorityRank - b.authorityRank : a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return specs;
}

/**
 * Deterministically inspect a pinned project, extract Polaris goals, preserve stable IDs
 * from any prior `data/polaris.json`, apply SEC-5 publication screening, validate against
 * contract 1, and write atomically within `outDir`.
 */
export async function recordPolaris(
  projectPath: string,
  outDir: string,
  options: RecordPolarisOptions = {},
): Promise<RecordPolarisResult> {
  const loadedCapture = loadValidatedSiteCapture(outDir, projectPath);
  if (!loadedCapture.ok) {
    return { ok: false, exitCode: loadedCapture.exitCode, error: loadedCapture.error };
  }
  const { outReal, capture } = loadedCapture;
  const dataPath = path.join(outReal, 'data', 'polaris.json');
  const priorPolaris = readOptionalPriorPolaris(outReal, dataPath);

  // List project files at the pinned revision (Git) or folder tree.
  const listRes =
    capture.project.kind === 'git'
      ? capture.revision !== null
        ? await listTrackedFiles(capture.project.path, capture.revision)
        : { ok: false as const, error: 'git capture has null revision' }
      : listFolderFiles(capture.project.path);

  const listedFiles = listRes.ok ? listRes.files : [];
  const listedSet = listRes.ok ? new Set(listedFiles) : null;
  const listedSymlinks = listRes.ok ? (listRes.symlinks ?? []) : [];
  const listedSymlinkSet = new Set(listedSymlinks);
  const folderWithheldFiles = listRes.ok ? (listRes.withheldFiles ?? []) : [];
  const skippedDirs = listRes.ok ? (listRes.skippedDirs ?? []) : [];
  const unreadableDirs = listRes.ok ? (listRes.unreadableDirs ?? []) : [];
  let incompleteObservation = !listRes.ok || !listRes.complete;

  const sources: SurfaceSource[] = [];
  const usedSourceIds = new Set<string>();
  const leftOut: { readonly what: string; readonly why: string }[] = [];
  const rawCandidates: GoalCandidate[] = [];
  const sec5: Sec5Tracker = { withheldCount: 0 };

  const staticLayoutPaths = new Set<string>();
  for (const layout of [...STATIC_DOCTRINE_LAYOUTS, ...STATIC_ROADMAP_README_LAYOUTS, ...STATIC_MANIFEST_LAYOUTS]) {
    usedSourceIds.add(layout.id);
    staticLayoutPaths.add(layout.path);
  }

  if (skippedDirs.length > 0) {
    const preview = skippedDirs.slice(0, 8).join(', ');
    const more = skippedDirs.length > 8 ? `, and ${skippedDirs.length - 8} more` : '';
    leftOut.push({
      what: `${skippedDirs.length} skipped build/VCS/dependency director${skippedDirs.length === 1 ? 'y' : 'ies'} (${preview}${more})`,
      why: 'Plain-folder traversal skips .git, node_modules, and dist directories.',
    });
  }

  for (const dirEntry of unreadableDirs) {
    const idRes = allocateScreenedSlugId(dirEntry.path, dirEntry.path, 'unreadable-', usedSourceIds, sec5);
    const locRes = screenPublishedText(dirEntry.path, 'withheld locator (SEC-5)');
    if (locRes.withheld && !idRes.withheld) sec5.withheldCount += 1;
    const reasonRes = screenPublishedText(dirEntry.reason, 'Unreadable path detail withheld under SEC-5 secret screening.');
    if (reasonRes.withheld) sec5.withheldCount += 1;
    sources.push({
      id: idRes.id,
      locator: locRes.text,
      status: 'unreadable',
      reason: reasonRes.text,
    });
  }
  if (unreadableDirs.length > 0) {
    leftOut.push({
      what: `${unreadableDirs.length} unreadable directory/entry path(s)`,
      why: 'Folder enumeration could not read every subdirectory; coverage total is unknown.',
    });
  }

  const readCandidate = async (
    id: string,
    relPath: string,
  ): Promise<{ readonly read: true; readonly content: string } | { readonly read: false }> => {
    if (capture.project.kind === 'git' && listedSet !== null && !listedSet.has(relPath)) {
      if (listedSymlinkSet.has(relPath)) {
        incompleteObservation = true;
        sources.push({
          id,
          locator: relPath,
          status: 'unreadable',
          reason: `Git entry at ${relPath} is a symbolic link (mode 120000), not a regular blob.`,
        });
        return { read: false };
      }
      sources.push({ id, locator: relPath, status: 'absent', reason: 'No such file at the pinned revision.' });
      return { read: false };
    }
    const result = await readProjectFile(capture, relPath);
    if (result.status === 'read') {
      sources.push(
        capture.project.kind === 'folder' && result.sha256 !== undefined
          ? { id, locator: relPath, status: 'read', sha256: result.sha256 }
          : { id, locator: relPath, status: 'read' },
      );
      return { read: true, content: result.content };
    }
    if (result.status !== 'absent') {
      incompleteObservation = true;
    }
    sources.push({ id, locator: relPath, status: result.status, reason: result.reason });
    return { read: false };
  };

  // Record any credential-bearing paths present in the project (including folder symlinks targeting credentials)
  // as withheld without opening them. Static layout paths are handled by their own layout entry below.
  const maxWithheld = options.maxWithheldSources ?? 25;
  const withheldCandidates: string[] = [];
  const seenWithheld = new Set<string>();
  for (let i = 0; i < listedFiles.length; i += 1) {
    const rel = listedFiles[i]!;
    if (isCredentialPath(rel) && !seenWithheld.has(rel)) {
      seenWithheld.add(rel);
      withheldCandidates.push(rel);
    }
  }
  for (let i = 0; i < folderWithheldFiles.length; i += 1) {
    const rel = folderWithheldFiles[i]!;
    if (!seenWithheld.has(rel)) {
      seenWithheld.add(rel);
      withheldCandidates.push(rel);
    }
  }
  let withheldTotal = 0;
  for (let i = 0; i < withheldCandidates.length; i += 1) {
    const rel = withheldCandidates[i]!;
    withheldTotal += 1;
    if (staticLayoutPaths.has(rel)) continue;
    if (withheldTotal <= maxWithheld) {
      const idRes = allocateScreenedSlugId(rel, rel, 'withheld-', usedSourceIds, sec5);
      const locRes = screenPublishedText(rel, 'withheld locator (SEC-5)');
      if (locRes.withheld && !idRes.withheld) sec5.withheldCount += 1;
      const withheldRes = await readProjectFile(capture, rel);
      sources.push({
        id: idRes.id,
        locator: locRes.text,
        status: withheldRes.status,
        reason: withheldRes.status === 'read' ? 'Withheld.' : withheldRes.reason,
      });
    }
  }
  if (withheldTotal > 0) {
    leftOut.push({
      what: `${withheldTotal} credential-bearing file(s)`,
      why: 'Files that exist to hold credentials are withheld without opening under site-contract secret rules.',
    });
  }

  let hasPurpose = false;
  let hasPrimaryDoctrineGoals = false;
  let pendingProblem: { readonly text: string; readonly ref: string } | undefined;

  // Priority 1: Vision / Doctrine / Charter / Manifesto files.
  for (const layout of STATIC_DOCTRINE_LAYOUTS) {
    const readRes = await readCandidate(layout.id, layout.path);
    if (!readRes.read) continue;
    const isSecondaryOverview = layout.secondary === true;
    const allowGeneralOutcomes = !isSecondaryOverview || !hasPrimaryDoctrineGoals;
    const allowPurpose =
      layout.purposeDoc === true
        ? !isSecondaryOverview || !hasPrimaryDoctrineGoals
        : !hasPurpose && (!isSecondaryOverview || !hasPrimaryDoctrineGoals);
    const extracted = extractMarkdownGoals({
      content: readRes.content,
      sourceId: layout.id,
      locator: layout.path,
      projectName: capture.project.name,
      tier: 'doctrine',
      authorityRank: layout.authorityRank,
      defaultStanding: layout.defaultStanding,
      allowPurpose,
      allowGeneralOutcomes,
      leftOut,
      sec5,
    });
    for (const c of extracted.candidates) {
      if (c.kind === 'purpose') hasPurpose = true;
      if (!isSecondaryOverview) hasPrimaryDoctrineGoals = true;
      rawCandidates.push(c);
    }
    if (pendingProblem === undefined && extracted.problemFound !== undefined) {
      pendingProblem = extracted.problemFound;
    }
  }

  // Priority 2 & 3: Declared capability specs & component/roster manifestos.
  const dynamicSpecs = discoverDynamicSources(listedFiles, usedSourceIds, sec5);
  for (const spec of dynamicSpecs) {
    const readRes = await readCandidate(spec.id, spec.path);
    if (!readRes.read) continue;
    rawCandidates.push(
      extractDeclaredCapabilityGoal({
        content: readRes.content,
        sourceId: spec.id,
        locator: spec.path,
        declaredName: spec.declaredName,
        authorityRank: spec.authorityRank,
        defaultStanding: spec.defaultStanding,
        sec5,
      }),
    );
  }
  if (capture.project.kind === 'git' && listedSymlinks.length > 0) {
    const symlinkDynamicSpecs = discoverDynamicSources(listedSymlinks, usedSourceIds, sec5);
    for (const spec of symlinkDynamicSpecs) {
      incompleteObservation = true;
      const locRes = screenPublishedText(spec.path, 'withheld locator (SEC-5)');
      sources.push({
        id: spec.id,
        locator: locRes.text,
        status: 'unreadable',
        reason: `Git entry at ${locRes.text} is a symbolic link (mode 120000), not a regular blob.`,
      });
    }
  }

  // Priority 4: Roadmap & README.
  for (const layout of STATIC_ROADMAP_README_LAYOUTS) {
    const readRes = await readCandidate(layout.id, layout.path);
    if (!readRes.read) continue;
    const extracted = extractMarkdownGoals({
      content: readRes.content,
      sourceId: layout.id,
      locator: layout.path,
      projectName: capture.project.name,
      tier: layout.tier === 'roadmap' ? 'roadmap' : 'readme',
      authorityRank: layout.authorityRank,
      defaultStanding: layout.defaultStanding,
      allowPurpose: layout.purposeDoc === true ? true : !hasPurpose,
      allowGeneralOutcomes: true,
      leftOut,
      sec5,
    });
    for (const c of extracted.candidates) {
      if (c.kind === 'purpose') hasPurpose = true;
      rawCandidates.push(c);
    }
    if (pendingProblem === undefined && extracted.problemFound !== undefined) {
      pendingProblem = extracted.problemFound;
    }
  }

  // Priority 5: Package manifests (fallback only when no non-retired prose purpose or active goal exists).
  const hasProseGoal = rawCandidates.some(
    (c) => (c.kind === 'purpose' || c.kind === 'outcome' || c.kind === 'capability') && c.standing !== 'retired',
  );
  for (const layout of STATIC_MANIFEST_LAYOUTS) {
    if (hasProseGoal) {
      sources.push({
        id: layout.id,
        locator: layout.path,
        status: 'not-attempted',
        reason: 'Package-manifest fallback skipped because higher-authority prose declarations were extracted.',
      });
      continue;
    }
    const readRes = await readCandidate(layout.id, layout.path);
    if (!readRes.read) continue;
    const fallback = extractManifestFallback({
      locator: layout.path,
      sourceId: layout.id,
      content: readRes.content,
      projectName: capture.project.name,
      authorityRank: layout.authorityRank,
      sec5,
    });
    for (const c of fallback) {
      if (c.kind === 'purpose') hasPurpose = true;
      rawCandidates.push(c);
    }
  }

  // Backfill problem onto purpose if a later doc stated the problem.
  if (pendingProblem !== undefined) {
    const purposeCand = rawCandidates.find((c) => c.kind === 'purpose');
    if (purposeCand !== undefined && (purposeCand.problem === undefined || purposeCand.problem === 'unknown')) {
      purposeCand.problem = pendingProblem.text;
      if (!purposeCand.sources.includes(pendingProblem.ref)) {
        purposeCand.sources.push(pendingProblem.ref);
      }
    }
  }

  // Reconcile duplicates and detect cross-source disagreements (preserving both conflicting entries).
  const { kept, disagreements } = reconcileCandidatesAndDisagreements(rawCandidates, sec5);

  // Preserve stable IDs 1-to-1 from any prior data/polaris.json.
  const { ids: finalIds, preservedCount } = preserveStableGoalIds(kept, priorPolaris);

  // Build final entities.
  const entities: SurfaceEntity[] = kept.map((cand, idx) => {
    const facts: Record<string, unknown> = {
      kind: cand.kind,
      standing: cand.standing,
      statement: cand.statement,
    };
    if (cand.quote !== undefined && cand.quote.length > 0) {
      facts['quote'] = cand.quote;
    }
    if (cand.kind === 'purpose') {
      facts['problem'] = cand.problem ?? 'unknown';
    }
    const entityLabel: EpistemicLabel = cand.titleWithheld ? 'unknown' : cand.label;
    return {
      id: finalIds[idx]!,
      title: cand.title,
      label: entityLabel,
      ...(entityLabel === 'unknown' ? { reason: cand.reason ?? WITHHELD_TITLE_REASON } : {}),
      sources: cand.sources,
      facts,
    };
  });

  // Build internal `part-of` links from non-retired outcomes/capabilities to purpose.
  const purposeIdx = kept.findIndex((c) => c.kind === 'purpose');
  const purposeId = purposeIdx >= 0 ? finalIds[purposeIdx]! : null;
  const purposeSourceId = purposeIdx >= 0 ? kept[purposeIdx]!.primarySourceId : null;
  const links: SurfaceLink[] = [];

  if (purposeId !== null) {
    for (let i = 0; i < kept.length; i += 1) {
      const cand = kept[i]!;
      const id = finalIds[i]!;
      if (id === purposeId) continue;
      if ((cand.kind !== 'outcome' && cand.kind !== 'capability') || cand.standing === 'retired') continue;
      if (cand.primarySourceId === purposeSourceId && cand.label === 'observed') {
        links.push({
          from: id,
          relation: 'part-of',
          to: purposeId,
          label: 'observed',
          sources: cand.sources,
        });
      } else {
        const rawWhy = `Declared ${cand.kind} "${cand.title}" in ${cand.primarySourceLocator} supports the project purpose.`;
        const screenedWhy = screenPublishedText(rawWhy, 'Link rationale withheld under SEC-5 secret screening.');
        if (screenedWhy.withheld) sec5.withheldCount += 1;
        links.push({
          from: id,
          relation: 'part-of',
          to: purposeId,
          label: 'inferred',
          sources: cand.sources,
          why: screenedWhy.text,
        });
      }
    }
  }

  // Construct honest headline (never fabricates a purpose or leaks SEC-5 withheld content).
  const purposeEntity = purposeIdx >= 0 ? entities[purposeIdx]! : null;
  const purposeCand = purposeIdx >= 0 ? kept[purposeIdx]! : null;
  let headline: SurfaceRecord['headline'];
  if (purposeEntity !== null && purposeCand !== null) {
    if (purposeCand.statementWithheld || containsSecret(purposeCand.statement)) {
      if (!purposeCand.statementWithheld) sec5.withheldCount += 1;
      headline = {
        text: 'Headline withheld under SEC-5 secret screening.',
        label: 'unknown',
        reason: 'Purpose statement matched SEC-5 secret screening and was withheld.',
      };
    } else {
      const headlineCandidate = trimSentence(purposeCand.statement, 200);
      if (containsSecret(headlineCandidate)) {
        sec5.withheldCount += 1;
        headline = {
          text: 'Headline withheld under SEC-5 secret screening.',
          label: 'unknown',
          reason: 'Headline text matched SEC-5 secret screening and was withheld.',
        };
      } else if (purposeCand.titleWithheld || purposeCand.label === 'unknown') {
        headline = {
          text: headlineCandidate,
          label: 'unknown',
          reason: purposeCand.reason ?? WITHHELD_TITLE_REASON,
          sources: purposeCand.sources,
        };
      } else {
        headline = {
          text: headlineCandidate,
          label: purposeCand.label,
          sources: purposeCand.sources,
        };
      }
    }
  } else {
    headline = {
      text: 'Project purpose is unknown: no inspected source declares what this project is meant to become.',
      label: 'unknown',
      reason:
        entities.length > 0
          ? 'Inspected sources declared individual goals or limits without stating an overall project purpose.'
          : 'No vision, doctrine, charter, manifesto, specification, README, or package description stated a project purpose.',
    };
  }

  // Screen coverage.leftOut before assembling record.
  const screenedLeftOut = leftOut.map((item) => {
    const whatRes = screenPublishedText(item.what, 'Withheld item (SEC-5)');
    const whyRes = screenPublishedText(item.why, 'Reason withheld under SEC-5 secret screening.');
    if (whatRes.withheld) sec5.withheldCount += 1;
    if (whyRes.withheld) sec5.withheldCount += 1;
    return { what: whatRes.text, why: whyRes.text };
  });

  // Explicit, honest unknowns (never claims any goal is met).
  const unknowns: { readonly question: string; readonly reason: string }[] = [];
  if (!listRes.ok) {
    unknowns.push({
      question: 'Are there additional declared capability specs or component manifestos in the project?',
      reason: `Project file listing failed: ${listRes.error}`,
    });
  } else if (unreadableDirs.length > 0) {
    const safeDirs = unreadableDirs.map((d) => screenPublishedText(d.path, 'withheld-path').text);
    unknowns.push({
      question: 'Are there additional declared capability specs or manifestos inside unreadable subdirectories?',
      reason: `${unreadableDirs.length} directory/entry path(s) could not be read during folder enumeration (${safeDirs.join(', ')}).`,
    });
  }
  if (purposeEntity === null) {
    unknowns.push({
      question: 'What is the overall purpose of this project?',
      reason: 'No inspected vision, doctrine, charter, manifesto, README, or package description states a purpose.',
    });
  } else if (unwrapFact(purposeEntity.facts['problem']) === 'unknown') {
    unknowns.push({
      question: 'What problem does this project exist to solve?',
      reason: 'Inspected sources state a purpose without naming the motivating problem.',
    });
  }
  if (!kept.some((c) => c.kind === 'limit')) {
    unknowns.push({
      question: 'What does this project refuse to do or treat as out of scope?',
      reason: 'No inspected source declares explicit non-goals, prohibitions, or limits.',
    });
  }
  if (kept.some((c) => c.standing === 'unstated')) {
    unknowns.push({
      question: 'What is the adoption standing of goals marked unstated?',
      reason: 'The inspected sources state those goals without declaring whether they are adopted, proposed, or retired.',
    });
  }
  unknowns.push({
    question: 'Which declared goals are currently met by code or active work?',
    reason: 'Polaris records declared intent only; goal fulfillment requires Orrery code links and Trajectory work evidence.',
  });

  if (sec5.withheldCount > 0) {
    const screeningNote = `${sec5.withheldCount} field(s) matched SEC-5 secret screening and were withheld before publication.`;
    sources.push({
      id: 'sec5-screening',
      locator: 'SEC-5 publication screening',
      status: 'withheld',
      reason: screeningNote,
    });
    unknowns.push({
      question: 'Content withheld by SEC-5 publication screening',
      reason: screeningNote,
    });
  }

  const rawRecord: SurfaceRecord = {
    contract: SITE_CONTRACT_VERSION,
    surface: 'polaris',
    revision: capture.revision,
    captureId: capture.captureId,
    headline,
    sources,
    coverage: {
      shown: entities.length,
      total: incompleteObservation ? null : entities.length,
      rule: 'Deterministic extraction across doctrine/vision/charter/manifesto, declared capability specs, component manifestos, roadmap/README (excluding delivery milestones), and package-manifest fallback.',
      ...(screenedLeftOut.length > 0 ? { leftOut: screenedLeftOut } : {}),
    },
    entities,
    links,
    disagreements,
    unknowns,
  };

  // Final defense-in-depth SEC-5 sweep before contract validation and atomic write.
  const { record } = screenSurfaceRecord(rawRecord);

  const validated = validateSurfaceRecord(record, 'polaris');
  if (!validated.ok) {
    return { ok: false, exitCode: 1, error: `generated polaris.json failed contract validation: ${validated.errors.join('; ')}` };
  }

  writeSiteJsonAtomic(outReal, 'data/polaris.json', validated.value);
  return {
    ok: true,
    outDir: outReal,
    dataPath,
    record: validated.value,
    preservedIds: preservedCount,
  };
}
