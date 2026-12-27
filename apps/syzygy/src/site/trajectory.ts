// `syzygy site trajectory record` & `syzygy site trajectory link`:
// Deterministic Trajectory tracker importers (Beads, GitHub Issues/PRs, Git history fallback)
// and cross-surface linker (`serves` -> active Polaris goals, `touches` -> Orrery parts).
// Enforces async child processes only, zero working-tree code reads in Git mode,
// recorded-only `requires` edges, fail-closed SEC-5 screening, and zero inferred links on closed work items.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { isRecord, sha256 } from '@syzygy/support';
import { resolvePathIntent } from '../path-intent.js';
import {
  INCOMPLETE_TRACKER_STATUSES,
  NON_TRACKER_SOURCE_IDS,
  SITE_CONTRACT_VERSION,
  asNonEmptyString,
  compareLinks,
  encodeContractSegment,
  escapeRegExp,
  isActiveGoal,
  isWithinPath,
  loadValidatedSiteCapture,
  parseGitHubRepo,
  parseIsoInstant,
  readBoundedJsonFile,
  readValidatedSurfaceRecord,
  toWellFormedString,
  unwrapFact,
  validateSurfaceRecord,
  writeSiteJsonAtomic,
  type SurfaceEntity,
  type SurfaceLink,
  type SurfaceRecord,
  type SurfaceSource,
} from './contract.js';
import { readSiblingSurface } from './page-shared.js';
import { isCredentialPath, runAsyncCommand, runGit } from './project-read.js';
import {
  containsSecret,
  screenDiagnostic,
  screenPublishedId,
  screenPublishedText,
  screenSurfaceRecord,
} from './screen.js';

export interface RecordTrajectoryOptions {
  readonly beadsFile?: string;
  readonly ghIssuesFile?: string;
  readonly ghPrsFile?: string;
  readonly noLiveTrackers?: boolean;
  readonly closedDays?: number;
  readonly now?: () => string;
}

export type RecordTrajectoryResult =
  | {
      readonly ok: true;
      readonly outDir: string;
      readonly dataPath: string;
      readonly record: SurfaceRecord;
    }
  | {
      readonly ok: false;
      readonly exitCode: 1 | 2;
      readonly error: string;
    };

export type LinkTrajectoryResult =
  | {
      readonly ok: true;
      readonly outDir: string;
      readonly dataPath: string;
      readonly record: SurfaceRecord;
      readonly linkedServes: number;
      readonly linkedTouches: number;
      readonly preservedRequires: number;
    }
  | {
      readonly ok: false;
      readonly exitCode: 1 | 2;
      readonly error: string;
    };

export interface OpenDependencyMetrics {
  readonly openIds: readonly string[];
  readonly clearsCount: ReadonlyMap<string, number>;
  readonly directDependents: ReadonlyMap<string, readonly string[]>;
  readonly openPrereqs: ReadonlyMap<string, readonly string[]>;
  readonly topBottleneckId: string | null;
}

type WorkState =
  | 'proposed'
  | 'planned'
  | 'ready'
  | 'active'
  | 'blocked'
  | 'review'
  | 'deferred'
  | 'closed'
  | 'unknown';

type InRevisionState = 'yes' | 'no' | 'none yet' | 'unknown';

interface GitLogCommit {
  readonly sha: string;
  readonly shortSha: string;
  readonly date: string;
  readonly subject: string;
}

interface ParsedTrackerItem {
  readonly id: string;
  readonly tracker: 'beads' | 'gh-issues' | 'gh-prs';
  readonly nativeId: string;
  readonly lookupNativeId: string;
  readonly idWithheld: boolean;
  readonly title: string;
  readonly titleWithheld: boolean;
  readonly sourceRef: string;
  readonly rawStatus: string;
  readonly issueType?: string;
  readonly isDraft?: boolean;
  readonly isMerged?: boolean;
  readonly reason: string;
  readonly waitsOn: string;
  readonly opened: string;
  readonly changed: string;
  readonly closed: string;
  readonly mergeCommit: string;
  readonly closeReason: string;
  readonly body: string;
  readonly labels: readonly string[];
  readonly authoritativeShas: readonly string[];
  readonly rawRequiresRefs: readonly { readonly kind: 'beads' | 'gh'; readonly target: string }[];
  readonly canonicalLabelsKey: string;
  readonly canonicalDepsKey: string;
  readonly canonicalShasKey: string;
  readonly withheldCount: number;
  state: WorkState;
}

interface ParsedRowsResult {
  readonly items: readonly ParsedTrackerItem[];
  readonly malformedCount: number;
  readonly exactDuplicateCount: number;
  readonly conflictCount: number;
  readonly disagreements: readonly { readonly text: string; readonly sources: readonly string[] }[];
}

const DEFAULT_CLOSED_DAYS = 30;
const GH_LIST_LIMIT = 5000;
const GIT_LOG_LIMIT = 100;
const GIT_FALLBACK_WINDOW_CAP = 25;
const GIT_FALLBACK_LATEST_CAP = 20;
const MAX_ENTITY_TITLE_LEN = 512;
const MAX_TRACKER_NATIVE_ID_LEN = 128;
const MAX_COMMIT_SUBJECT_LEN = 512;
const MAX_DIRECT_ID_GAP = 24;
const CLOSE_REASON_PREFIX_WINDOW = 80;
const CLOSE_REASON_SUFFIX_WINDOW = 60;
const REQUIRES_PREFIX_WINDOW = 48;
const REQUIRES_SUFFIX_WINDOW = 40;
const CLOSING_KW_SUFFIX_WINDOW = 48;
const SERVES_PREFIX_WINDOW = 80;
const SERVES_SUFFIX_WINDOW = 64;
const HEX_SHA_RE = /^[0-9a-f]{7,64}$/iu;
const FULL_COMMIT_SHA_RE = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/iu;
const CLOSE_REASON_LANDING_SHA_RE =
  /(?:^|[.;,(\s])(?:landed|fixed|merged|implemented|resolved|closed|completed)\s+(?:in|by|via)\s+(?:commit\s+)?([0-9a-f]{7,64})\b/giu;
const CLOSE_REASON_DISQUALIFIER_RE =
  /\b(?:to\s+be|would\s+be|could\s+be|will\s+be|should\s+be|might\s+be|may\s+be|partially|partial|not|never|attempt(?:ed|ing)?|reverted|superseded|caused|introduced|verified|root\s+cause|cannot|can't|could\s+not|unable|obsolete|duplicate)\b|\?/iu;
const CLOSE_REASON_SUFFIX_DISQUALIFIER_RE =
  /\b(?:but\s+reverted|reverted|as\s+wontfix|wontfix|won't\s+fix|once\s+merged|when\s+merged|if\s+merged|partially|did\s+not\s+work|didn't\s+work|failed|not\s+merged)\b|\?/iu;
const GH_DEP_KEYWORD_RE = /\b(?:blocked\s+by|depends?\s+on|requires?|waiting\s+on)\b/giu;
const REQUIRES_PREFIX_DISQUALIFIER_RE =
  /\b(?:might(?:\s+be)?|may(?:\s+be)?|could(?:\s+be)?|no\s+evidence|not|never|doesn't|don't|won't|isn't|aren't|was|were|used\s+to(?:\s+be)?|previously|formerly|no\s+longer|if|whether|suppose|unless|unblocked|example|for\s+instance|such\s+as|sample|without\s+being)\b|\be\.g\./iu;
const REQUIRES_TARGET_EXCLUSION_RE =
  /^\s*(?:,\s*(?:and\s+)?not\b|\band\s+not\b|\bnot\b|\(\s*(?:not|previously|formerly)\b|\b(?:previously|formerly)\b|\binstead\s+of\b|\brather\s+than\b)/iu;
const REQUIRES_TARGET_CONDITION_STOP_RE = /^\s*(?:,\s*)?(?:until|unless|once|when)\b/iu;
const REQUIRES_TARGET_SEP_NEXT_RE = /^\s*(?:,\s*(?:and\s+)?|\band\s+)#(\d+)\b/iu;
const REQUIRES_TARGET_RESOLVED_SUFFIX_RE =
  /^\s*(?:[—–:-]\s*(?:resolved|cleared|fixed|closed|done|unblocked)\b|\(\s*(?:resolved|cleared|fixed|closed|done|unblocked)\s*\)|(?:which|that)\s+(?:is|was|has\s+been)\s+(?:resolved|cleared|fixed|closed|unblocked)\b|(?:is|was|has\s+been)\s+(?:already\s+)?(?:resolved|cleared|fixed|closed|unblocked)\b)/iu;
const WAITS_ON_TEXT_RE = /\b(?:waits?\s+on|waiting\s+on|blocked\s+on)\s*:\s*([^\n.;!?]{2,140})/iu;
const DECLARED_ID_PREFIX_RE = /^([A-Z][A-Z0-9]{1,7}(?:-[A-Z0-9]{1,6})?-\d+[A-Za-z0-9.-]*)(?:\s*[—–:-]|\s+|$)/u;
const DECLARED_ID_EXACT_RE = /^[A-Z][A-Z0-9]{1,7}(?:-[A-Z0-9]{1,6})?-\d+[A-Za-z0-9.-]*$/u;
const TECHNICAL_STANDARD_PREFIX_RE =
  /^(?:UTF|SHA|MD|HTTP|HTTPS|TLS|SSL|ISO|IEC|IEEE|WCAG|HTML|CSS|ES|ECMA|AES|RSA|HMAC|PKCS|CVE|CWE|CVSS|GHSA|BASE|OAUTH|SAML|POSIX|ANSI|ASCII|GPT|COVID|NODE|PYTHON|GO|RUST|X)-\d/iu;
const IETF_RFC_RE = /^RFC-[1-9]\d{2,4}(?:[.-].*)?$/iu;
const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/u;
const CLOSING_KW_FORBIDDEN_PREFIX_RE =
  /\b(?:next\s+up|scaffold(?:s|ed|ing)?|rollback|roll(?:s|ed|ing)?\s+back|not\s+a\s+fix|plan(?:s|ned|ning)?(?:\s+to)?|unable\s+to|todo|should|could|would|might|if|whether|do\s+not|don't|does\s+not|doesn't|did\s+not|didn't|not|never|cannot|can't|won't|would\s+not|partially|partial|attempt(?:s|ed|ing)?|trying\s+to|try\s+to|wip|draft(?!\s+saving)|revert(?:s|ed|ing)?|back(?:s|ed|ing)?\s+out|start(?:s|ed|ing)?\s+(?:work(?:ing)?|implementing|on)|test\s+for|failing\s+test|add\s+(?:a\s+)?(?:failing\s+)?(?:test|repro|reproduction)|discuss(?:es|ed|ing)?|document(?:s|ed|ing)?|notes?|investigat(?:e|es|ed|ing)|follow[- ]?up|followup|see|refs?|references?|relates?\s+to|related\s+to)\b/iu;
const CLOSING_KW_PROSPECTIVE_SUFFIX_RE =
  /\b(?:did\s+not\s+work|didn't\s+work|does\s+not\s+work|doesn't\s+work|partially|partial|in\s+a\s+future|future\s+release|tomorrow|later|soon|next|eventually|if|when|before)\b|\?|\(\s*(?:wip|todo|draft|partial|partially)\s*\)/iu;
const TRAILING_DISALLOWED_START_RE =
  /^(?:start(?:s|ed|ing)?\s+(?:work(?:ing)?|implementing|on)\b|scaffold(?:s|ed|ing)?\b|rollback\b|roll(?:s|ed|ing)?\s+back\b|next\s+up\b|not\s+a\s+fix\b|plan(?:s|ned|ning)?(?:\s+to)?\b|todo\b|wip\b|draft\b(?!\s+saving)|back(?:s|ed|ing)?\s+out\b|revert(?:s|ed|ing)?\b|discuss(?:es|ed|ing)?\b|document(?:s|ed|ing)?\b|notes?\b|investigat(?:e|es|ed|ing)\b|unable(?:\s+to)?\b|should\b|can\b|could\b|would\b|might\b|do\s+we\b|does\s+it\b|is\s+it\b|add\s+(?:a\s+)?(?:failing\s+)?(?:test|repro|reproduction)\b|failing\s+test\b|test(?:s|ing)?\b|partially\b|partial\b|attempt(?:s|ed|ing)?\b|try(?:ing)?\s+to\b|follow[- ]?up\b|followup\b|repro(?:duce[ds]?|ducing|duction)?\b)/iu;
const TRAILING_NEGATED_LANDING_VERB_RE =
  /\b(?:do\s+not|don't|does\s+not|doesn't|did\s+not|didn't|not|never|cannot|can't|won't|would\s+not|unable\s+to)\s+(?:fix(?:es|ed)?|close[sd]?|resolve[sd]?|implement(?:s|ed)?|land(?:s|ed)?|complete[sd]?|finish(?:es|ed)?|merge[sd]?|address(?:es|ed)?)\b/iu;
const TRAILING_NON_LANDING_CUE_RE =
  /\[(?:wip|draft|todo)\]|\((?:wip|draft|todo)\)|\b(?:wip|todo|revert(?:s|ed|ing)?|rollback|roll(?:s|ed|ing)?\s+back|back(?:s|ed|ing)?\s+out|not\s+a\s+fix|partially|partial|attempt(?:ed|ing)?|try\s+to|trying\s+to|follow[- ]?up|followup|still\s+open|failing\s+test|add\s+(?:a\s+)?(?:failing\s+)?(?:test|repro|reproduction)|test\s+for|repro(?:duce[ds]?|ducing|duction)?)\b/iu;
const TRAILING_REGRESSION_CUE_RE = /\b(?:regression|caused\s+by|introduced\s+by)\b/iu;
const CONVENTIONAL_LANDING_PREFIX_RE = /^(?:fix|feat|chore|refactor|perf|ci|build|style|docs)(?:\([^)]*\))?!?\s*:\s*/iu;
const AFFIRMATIVE_REPAIR_START_RE =
  /^(?:fix(?:es|ed)?|resolve[sd]?|close[sd]?|repair(?:s|ed)?|prevent(?:s|ed)?|address(?:es|ed)?|handle[sd]?)\b/iu;
const LANDING_CLOSING_KEYWORD_RE =
  /\b(?:fix(?:es|ed)?|close[sd]?|resolve[sd]?|implement(?:s|ed)?|land(?:s|ed)?|complete[sd]?|finish(?:es|ed)?)\b/giu;
const GH_ID_TOKEN_RE = /^(?:#|gh-)(\d+)$/iu;
const BEADS_ID_TOKEN_RE = /^[A-Za-z][A-Za-z0-9_]*-[A-Za-z0-9]+(?:\.[A-Za-z0-9]+)*$/u;
const SERVES_DIRECTIVE_LINE_RE = /^\s*(?:serves|implements|advances|satisfies|goal)\s*:\s*(.+)$/iu;
const SERVES_DIRECTIVE_LEADING_NEGATION_RE = /^(?:none|nothing|n\/a|not|no)\b/iu;
const SERVES_DIRECTIVE_PRE_TOKEN_NEGATION_RE = /(?:^|[\s,;(])(?:not|no|none|never|without|instead\s+of|rather\s+than)\s*$/iu;
const SERVES_DECLARED_PREFIX_OPPOSITION_RE =
  /^\s*[:—–-]\s*(?:repeal(?:s|ed|ing)?|remove[sd]?|removing|drop(?:s|ped|ping)?|abandon(?:s|ed|ing)?|weaken(?:s|ed|ing)?|bypass(?:es|ed|ing)?|violat(?:e|es|ed|ing)|reject(?:s|ed|ing)?|defer(?:s|red|ring)?|stop(?:s|ped|ping)?\s+enforcing|disable[sd]?|disabling|skip(?:s|ped|ping)?|delete[sd]?|deleting|is\s+not\s+a\s+goal|not\s+a\s+goal|out\s+of\s+scope|non-?goal)\b/iu;
const SERVES_ILLUSTRATIVE_RE = /\b(?:example|for\s+instance|such\s+as|sample)\b|\be\.g\./iu;
const SERVES_UNCERTAIN_OR_PROSPECTIVE_RE =
  /\b(?:no\s+evidence|may\s+(?:implement|serve|satisfy|advance|deliver|enforce|address|support)|might\s+(?:implement|serve|satisfy|advance|deliver|enforce|address|support|be)|could\s+(?:implement|serve|satisfy|advance|deliver|enforce|address|support)|may\s+be|might\s+be|later|eventually|maybe|perhaps|possibly)\b/iu;
const SERVES_CONTRARY_RE =
  /\b(?:stop(?:s|ped|ping)?\s+enforcing|defer(?:s|red|ring)?(?:\s+implementing)?|weaken(?:s|ed|ing)?|repeal(?:s|ed|ing)?|remove[sd]?|removing|bypass(?:es|ed|ing)?|skip(?:s|ped|ping)?|disable[sd]?|disabling|drop(?:s|ped|ping)?|delete[sd]?|deleting|conflicts?\s+with|contradict(?:s|ed|ing)?|abandon(?:s|ed|ing)?|reject(?:s|ed|ing)?|is\s+not\s+a\s+goal|not\s+a\s+goal|out\s+of\s+scope|blocked\s+by|unrelated\s+to|non-?goal|instead\s+of|replace[sd]?|replacing|revert(?:s|ed|ing)?|ignore[sd]?|ignoring|exclud(?:e|es|ed|ing)|breaks?|breaking)\b/iu;
const SERVES_NEGATED_VERB_RE =
  /\b(?:does\s+not|doesn't|do\s+not|don't|did\s+not|didn't|cannot|can't|won't|will\s+not|would\s+not|unable\s+to|never|no\s+longer)\s+(?:implement|serve|satisfy|meet|advance|deliver|enforce|cover|address|support)\b/iu;
const SERVES_VIOLATE_RE = /\bviolat(?:es?|ing)\b/iu;
const SERVES_REPAIR_BEFORE_VIOLATE_RE =
  /\b(?:fix(?:es|ed)?|resolve[sd]?|prevent(?:s|ed)?|stop(?:s|ped)?|repair(?:s|ed)?)\b[^.;|?\n]*\bviolat(?:es?|ing)\b/iu;
const SERVES_AFFIRMATIVE_VERB_RE =
  /\b(?:implement(?:s|ed|ing)?|serve[sd]?|serving|satisf(?:y|ies|ied|ying)|advance[sd]?|advancing|deliver(?:s|ed|ing)?|enforce[sd]?|enforcing|restore[sd]?|restoring)\b/iu;
const SERVES_DECLARED_COLON_AFTER_RE = /^\s*[:—–-]/u;
const NEGATIVE_SERVES_SUFFIX_RE =
  /^\s*(?:(?:is|was|are|were|has\s+been|have\s+been)\s+)?(?:not\s+a\s+goal|rejected|abandoned|repealed|out\s+of\s+scope|deferred|dropped|not\s+applicable|excluded|violated|contradicted|not\s+implemented|not\s+served|unserved|superseded|deprecated)\b|^\s*\(\s*(?:rejected|abandoned|repealed|out\s+of\s+scope|deferred|dropped|not\s+applicable|excluded|superseded|deprecated)\s*\)/iu;
const GENERIC_SINGLE_SEGMENT_PARTS: ReadonlySet<string> = new Set([
  'docs',
  'src',
  'app',
  'apps',
  'test',
  'tests',
  'lib',
  'pkg',
  'bin',
  'cmd',
  'scripts',
  'config',
  'utils',
  'core',
  'web',
  'api',
  'ui',
  'site',
]);

function appendAll<T>(dest: T[], src: readonly T[]): void {
  for (let i = 0; i < src.length; i += 1) {
    dest.push(src[i]!);
  }
}

function sanitizeJsonParseError(cause: unknown, prefix: string): string {
  const rawMsg = cause instanceof Error ? cause.message : String(cause);
  const stripped = rawMsg.replace(/,\s*"[\s\S]*"\s+is not valid JSON/u, ' (invalid JSON syntax)');
  const safe = screenDiagnostic(stripped, 'invalid JSON syntax');
  return `${prefix}: ${safe}`;
}

function isTechnicalStandardToken(token: string): boolean {
  return TECHNICAL_STANDARD_PREFIX_RE.test(token) || IETF_RFC_RE.test(token);
}

function stripLeadingNonJsonPreamble(raw: string): string {
  const trimmed = raw.trimStart();
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) return trimmed;
  const lines = raw.split(/\r?\n/u);
  for (let i = 0; i < lines.length; i += 1) {
    const t = lines[i]!.trimStart();
    if (t.startsWith('[') || t.startsWith('{')) {
      return lines.slice(i).join('\n');
    }
  }
  return trimmed;
}

function defaultNow(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/u, 'Z');
}

function isValidIsoDateOrInstant(value: string): boolean {
  if (value.includes('T')) return parseIsoInstant(value) !== null;
  const match = DATE_ONLY_RE.exec(value);
  if (match === null) return false;
  const year = Number.parseInt(match[1]!, 10);
  const month = Number.parseInt(match[2]!, 10);
  const day = Number.parseInt(match[3]!, 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

/** Screen full raw title BEFORE bounding to `<= 512` chars (SEC-5 + HTML page-size guard). */
function boundScreenedTitle(
  rawTitle: string,
  sourceRef: string,
  onWithheld: () => void,
): { readonly title: string; readonly titleWithheld: boolean } {
  const wf = toWellFormedString(rawTitle);
  if (containsSecret(wf)) {
    onWithheld();
    return { title: `[Withheld: secret detected in ${sourceRef}]`, titleWithheld: true };
  }
  const normalized = wf.replace(/\s+/gu, ' ').trim();
  if (containsSecret(normalized)) {
    onWithheld();
    return { title: `[Withheld: secret detected in ${sourceRef}]`, titleWithheld: true };
  }
  let bounded = normalized;
  if (bounded.length > MAX_ENTITY_TITLE_LEN) {
    let end = MAX_ENTITY_TITLE_LEN - 1;
    const last = bounded.charCodeAt(end - 1);
    if (last >= 0xd800 && last <= 0xdbff) end -= 1;
    bounded = `${bounded.slice(0, end).trimEnd()}…`;
  }
  if (containsSecret(bounded)) {
    onWithheld();
    return { title: `[Withheld: secret detected in ${sourceRef}]`, titleWithheld: true };
  }
  return { title: bounded, titleWithheld: false };
}

function sanitizeTrackerTimestamp(raw: unknown, onWithheld: () => void): string {
  const str = asNonEmptyString(raw);
  if (str === undefined || str === 'unknown') return 'unknown';
  if (containsSecret(str)) {
    onWithheld();
    return 'unknown';
  }
  return isValidIsoDateOrInstant(str) ? str : 'unknown';
}

/**
 * Cap a contract-encoded tracker native ID segment to `<= 128` chars (preserving up to 119 safe
 * prefix chars without splitting a `%XX` escape, plus `-` and an 8-hex SHA-256 digest of `rawId`).
 */
function boundTrackerIdSegment(encodedSegment: string, rawId: string): string {
  if (encodedSegment.length <= MAX_TRACKER_NATIVE_ID_LEN) return encodedSegment;
  let end = 119;
  if (encodedSegment[end - 1] === '%') end -= 1;
  else if (end >= 2 && encodedSegment[end - 2] === '%') end -= 2;
  const prefix = encodedSegment.slice(0, end);
  return `${prefix}-${sha256(rawId).slice(0, 8)}`;
}

/** Strictly linear O(N) Markdown fenced-code-block stripper (supports backtick and tilde fences). */
function stripMarkdownFences(input: string): string {
  const lines = input.split(/\r?\n/u);
  const out: string[] = [];
  let fenceChar: '`' | '~' | null = null;
  let fenceLen = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    let p = 0;
    while (p < line.length && p < 3 && line[p] === ' ') p += 1;
    const ch = line[p];
    if (fenceChar === null) {
      if (ch === '`' || ch === '~') {
        let q = p;
        while (q < line.length && line[q] === ch) q += 1;
        const runLen = q - p;
        const info = line.slice(q);
        if (runLen >= 3 && (ch === '~' || !info.includes('`'))) {
          fenceChar = ch;
          fenceLen = runLen;
          out.push(' ');
          continue;
        }
      }
      out.push(line);
    } else {
      out.push(' ');
      if (ch === fenceChar) {
        let q = p;
        while (q < line.length && line[q] === fenceChar) q += 1;
        if (q - p >= fenceLen && line.slice(q).trim().length === 0) {
          fenceChar = null;
          fenceLen = 0;
        }
      }
    }
  }
  return out.join('\n');
}

/** Strictly linear O(N) inline backtick code-span stripper for a single line. */
function stripInlineBacktickSpans(line: string): string {
  if (!line.includes('`')) return line;
  const runs: { readonly start: number; readonly len: number }[] = [];
  const runsByLen = new Map<number, number[]>();
  let i = 0;
  while (i < line.length) {
    if (line[i] === '`') {
      const start = i;
      while (i < line.length && line[i] === '`') i += 1;
      const len = i - start;
      const runIdx = runs.length;
      runs.push({ start, len });
      let list = runsByLen.get(len);
      if (list === undefined) {
        list = [];
        runsByLen.set(len, list);
      }
      list.push(runIdx);
    } else {
      i += 1;
    }
  }
  if (runs.length < 2) return line;

  const cursorByLen = new Map<number, number>();
  let out = '';
  let textPos = 0;
  let runIdx = 0;
  while (runIdx < runs.length) {
    const run = runs[runIdx]!;
    const list = runsByLen.get(run.len)!;
    let listCursor = cursorByLen.get(run.len) ?? 0;
    while (listCursor < list.length && list[listCursor]! <= runIdx) {
      listCursor += 1;
    }
    cursorByLen.set(run.len, listCursor);
    if (listCursor < list.length) {
      const closeRunIdx = list[listCursor]!;
      const closeRun = runs[closeRunIdx]!;
      cursorByLen.set(run.len, listCursor + 1);
      if (run.start > textPos) out += line.slice(textPos, run.start);
      out += ' ';
      textPos = closeRun.start + closeRun.len;
      runIdx = closeRunIdx + 1;
    } else {
      runIdx += 1;
    }
  }
  if (textPos < line.length) out += line.slice(textPos);
  return out;
}

/** Strictly linear O(N) stripper for Markdown fenced code blocks, blockquote lines (`>`), and inline backtick code spans. */
function stripMarkdownCodeAndQuotes(input: string): string {
  const withoutFences = stripMarkdownFences(input);
  const lines = withoutFences.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    if (/^\s*>/u.test(line)) {
      lines[i] = ' ';
    } else if (line.includes('`')) {
      lines[i] = stripInlineBacktickSpans(line);
    }
  }
  return lines.join('\n');
}

function isAsciiSpaceCode(code: number): boolean {
  return code === 32 || code === 9 || code === 10 || code === 13 || code === 12 || code === 11;
}

function isAbbreviationDot(text: string, dotIdx: number): boolean {
  // Preserve `e.g.` and `i.e.` without splitting mid-clause.
  if (dotIdx >= 3) {
    const seg = text.slice(dotIdx - 3, dotIdx + 1).toLowerCase();
    if (seg === 'e.g.' || seg === 'i.e.') {
      const before = dotIdx === 3 ? '' : text[dotIdx - 4]!;
      if (before === '' || !/[A-Za-z0-9_]/u.test(before)) return true;
    }
  }
  return false;
}

/** Split text into clauses on `\n`, `;`, `|`, or sentence-end period `\.(?:\s+|$)` (preserving `e.g.` / `i.e.` and dotted IDs). */
function splitProseClauses(text: string, splitOnComma = false): string[] {
  const clauses: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    const isBreak =
      ch === '\n' ||
      ch === '\r' ||
      ch === ';' ||
      ch === '|' ||
      (splitOnComma && ch === ',') ||
      (ch === '.' &&
        (i + 1 === text.length || isAsciiSpaceCode(text.charCodeAt(i + 1))) &&
        !isAbbreviationDot(text, i));
    if (isBreak) {
      const slice = text.slice(start, i);
      if (slice.trim().length > 0) clauses.push(slice);
      start = i + 1;
    }
  }
  if (start < text.length) {
    const tail = text.slice(start);
    if (tail.trim().length > 0) clauses.push(tail);
  }
  return clauses;
}

function extractScreenedConciseSentence(
  candidates: readonly (string | undefined)[],
  onWithheld: () => void,
): string {
  for (const raw of candidates) {
    if (raw === undefined) continue;
    // Screen FULL untruncated candidate BEFORE slicing/extracting a sentence (SEC-5).
    if (containsSecret(raw)) {
      onWithheld();
      return 'unknown';
    }
    const cleaned = stripMarkdownFences(raw)
      .split('\n')
      .map((line) => line.replace(/^\s*(?:#{1,6}\s+|[-*+]\s+|>\s*)/u, '').trim())
      .find((line) => line.length > 0);
    if (cleaned === undefined) continue;
    const normalized = cleaned.replace(/\s+/gu, ' ').trim();
    if (normalized.length === 0) continue;
    const sentenceMatch = /^(.+?[.!?])(?:\s|$)/u.exec(normalized);
    const sentence = sentenceMatch !== null ? sentenceMatch[1]! : normalized;
    const finalText = sentence.length <= 240 ? sentence : `${sentence.slice(0, 237).trimEnd()}...`;
    if (containsSecret(finalText)) {
      onWithheld();
      return 'unknown';
    }
    return finalText;
  }
  return 'unknown';
}

function extractScreenedLabels(raw: unknown, onWithheld: () => void): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const entry of raw) {
    let val: string | undefined;
    if (typeof entry === 'string') {
      const trimmed = entry.trim();
      if (trimmed.length > 0) val = trimmed;
    } else if (isRecord(entry)) {
      val = asNonEmptyString(entry['name']);
    }
    if (val === undefined) continue;
    if (containsSecret(val)) {
      onWithheld();
    } else if (!out.includes(val)) {
      out.push(val);
    }
  }
  out.sort();
  return out;
}

function extractScreenedWaitsOn(
  rawLabels: unknown,
  texts: readonly (string | undefined)[],
  onWithheld: () => void,
): string {
  if (Array.isArray(rawLabels)) {
    for (const entry of rawLabels) {
      const label = typeof entry === 'string' ? entry.trim() : isRecord(entry) ? asNonEmptyString(entry['name']) : undefined;
      if (label === undefined || label.length === 0) continue;
      const lower = label.toLowerCase();
      if (lower === 'owner-decision' || lower === 'needs-owner' || lower === 'no-dispatch') {
        return label;
      }
      if (lower.startsWith('blocked-on:') || lower.startsWith('waits-on:') || lower.startsWith('waiting-on:')) {
        if (containsSecret(label)) {
          onWithheld();
          return 'unknown';
        }
        const val = label.slice(label.indexOf(':') + 1).trim();
        return val.length > 0 ? val : label;
      }
      if (lower === 'blocked-on') return label;
    }
  }
  for (const text of texts) {
    if (text === undefined) continue;
    const match = WAITS_ON_TEXT_RE.exec(text);
    if (match !== null) {
      // Screen full line/source text BEFORE using the truncated regex capture.
      if (containsSecret(text) || containsSecret(match[1]!)) {
        onWithheld();
        return 'unknown';
      }
      const target = match[1]!.replace(/\s+/gu, ' ').trim();
      if (target.length > 0) return target;
    }
  }
  return 'unknown';
}

/**
 * Test seam: extract affirmative landing-commit SHAs from Beads close_reason text only.
 * Accepts ONLY explicit unqualified landing phrases (`landed|fixed|merged|implemented|resolved|closed|completed in|by|via [commit] <sha>`)
 * and inspects ONLY a fixed 80-char clause prefix window per match so scanning stays strictly O(N).
 */
export function extractCueShas(texts: readonly (string | undefined)[]): string[] {
  const shas = new Set<string>();
  for (let t = 0; t < texts.length; t += 1) {
    const text = texts[t];
    if (text === undefined || text.length === 0) continue;
    const stripped = stripMarkdownCodeAndQuotes(text);
    const clauses = splitProseClauses(stripped, false);
    for (let c = 0; c < clauses.length; c += 1) {
      const clause = clauses[c]!;
      CLOSE_REASON_LANDING_SHA_RE.lastIndex = 0;
      let match = CLOSE_REASON_LANDING_SHA_RE.exec(clause);
      while (match !== null) {
        const candidate = match[1]!.toLowerCase();
        // Skip 7-8 digit pure dates like 20261226 unless at least 9 chars or contains a-f.
        if (!/^\d{7,8}$/u.test(candidate)) {
          const prefixStart = Math.max(0, match.index - CLOSE_REASON_PREFIX_WINDOW);
          const prefixWindow = clause.slice(prefixStart, match.index);
          const matchEnd = match.index + match[0].length;
          const suffixWindow = clause.slice(matchEnd, Math.min(clause.length, matchEnd + CLOSE_REASON_SUFFIX_WINDOW));
          if (
            !CLOSE_REASON_DISQUALIFIER_RE.test(prefixWindow) &&
            !CLOSE_REASON_SUFFIX_DISQUALIFIER_RE.test(suffixWindow)
          ) {
            shas.add(candidate);
          }
        }
        match = CLOSE_REASON_LANDING_SHA_RE.exec(clause);
      }
    }
  }
  return [...shas];
}

/**
 * Test seam: extract explicit blocking GitHub issue references from declarative prose only.
 * Strips fenced code blocks, inline backtick spans, and Markdown blockquote lines (`>`),
 * performs target-scoped O(N) scanning with bounded 48-char prefix checks per keyword match,
 * stops before contrast/exclusion/temporal tails (`, not #3`, `(previously #3)`, `until ...`),
 * and rejects interrogative/uncertainty/historical/conditional/negated/already-resolved phrases.
 */
export function extractGhRequires(
  body: string | undefined,
): readonly { readonly kind: 'gh'; readonly target: string }[] {
  if (body === undefined || body.trim().length === 0) return [];
  const targets = new Set<string>();
  const stripped = stripMarkdownCodeAndQuotes(body);
  const clauses = splitProseClauses(stripped);
  for (let c = 0; c < clauses.length; c += 1) {
    const clause = clauses[c]!;
    GH_DEP_KEYWORD_RE.lastIndex = 0;
    let kwMatch = GH_DEP_KEYWORD_RE.exec(clause);
    while (kwMatch !== null) {
      const kwStart = kwMatch.index;
      const kwEnd = kwStart + kwMatch[0].length;
      const prefixWindow = clause.slice(Math.max(0, kwStart - REQUIRES_PREFIX_WINDOW), kwStart);
      if (REQUIRES_PREFIX_DISQUALIFIER_RE.test(prefixWindow)) {
        kwMatch = GH_DEP_KEYWORD_RE.exec(clause);
        continue;
      }

      // Skip optional `:` and ASCII whitespace right after the dependency keyword.
      let pos = kwEnd;
      if (pos < clause.length && clause[pos] === ':') pos += 1;
      const wsStart = pos;
      while (pos < clause.length && isAsciiSpaceCode(clause.charCodeAt(pos)) && pos - wsStart < 16) {
        pos += 1;
      }

      // Require an immediate `#<digits>` target after the keyword.
      if (pos >= clause.length || clause[pos] !== '#') {
        kwMatch = GH_DEP_KEYWORD_RE.exec(clause);
        continue;
      }
      const firstDigitsStart = pos + 1;
      let dEnd = firstDigitsStart;
      while (dEnd < clause.length && clause.charCodeAt(dEnd) >= 48 && clause.charCodeAt(dEnd) <= 57) {
        dEnd += 1;
      }
      if (dEnd === firstDigitsStart || (dEnd < clause.length && /[A-Za-z0-9_]/u.test(clause[dEnd]!))) {
        kwMatch = GH_DEP_KEYWORD_RE.exec(clause);
        continue;
      }

      const collected: string[] = [clause.slice(firstDigitsStart, dEnd)];
      pos = dEnd;
      let stoppedAtCondition = false;

      // Scan additional comma/`and`-separated `#<digits>` targets while stopping before contrast/temporal tails.
      while (pos < clause.length) {
        const tail = clause.slice(pos, Math.min(clause.length, pos + 48));
        if (REQUIRES_TARGET_EXCLUSION_RE.test(tail)) {
          break;
        }
        if (REQUIRES_TARGET_CONDITION_STOP_RE.test(tail)) {
          stoppedAtCondition = true;
          break;
        }
        const nextMatch = REQUIRES_TARGET_SEP_NEXT_RE.exec(tail);
        if (nextMatch === null) break;
        collected.push(nextMatch[1]!);
        pos += nextMatch[0].length;
      }

      const suffixWindow = clause.slice(pos, Math.min(clause.length, pos + REQUIRES_SUFFIX_WINDOW));
      const interrogative = suffixWindow.includes('?');
      const alreadyResolved = !stoppedAtCondition && REQUIRES_TARGET_RESOLVED_SUFFIX_RE.test(suffixWindow);
      if (!interrogative && !alreadyResolved) {
        for (let k = 0; k < collected.length; k += 1) {
          targets.add(collected[k]!);
        }
      }

      if (pos > GH_DEP_KEYWORD_RE.lastIndex) {
        GH_DEP_KEYWORD_RE.lastIndex = pos;
      }
      kwMatch = GH_DEP_KEYWORD_RE.exec(clause);
    }
  }
  return [...targets].sort().map((target) => ({ kind: 'gh' as const, target }));
}

function extractItemsArray(parsed: unknown, keys: readonly string[]): readonly unknown[] | null {
  if (Array.isArray(parsed)) return parsed;
  if (isRecord(parsed)) {
    for (const key of keys) {
      if (Array.isArray(parsed[key])) return parsed[key] as readonly unknown[];
    }
  }
  return null;
}

function readFixtureArray(
  filePath: string,
  sourceId: string,
  containerKeys: readonly string[],
  readAt: string,
): { readonly source: SurfaceSource; readonly rows: readonly unknown[] | null } {
  if (isCredentialPath(filePath)) {
    return {
      source: {
        id: sourceId,
        locator: filePath,
        status: 'withheld',
        reason: 'Credential-bearing path is withheld without opening under site-contract secret rules.',
      },
      rows: null,
    };
  }
  const intent = resolvePathIntent(path.resolve(filePath));
  if (!intent.resolved) {
    return {
      source: {
        id: sourceId,
        locator: filePath,
        status: 'unreadable',
        reason: `Fixture path cannot be resolved (${intent.reason}): ${intent.detail}`,
      },
      rows: null,
    };
  }
  if (isCredentialPath(intent.realPath)) {
    return {
      source: {
        id: sourceId,
        locator: filePath,
        status: 'withheld',
        reason: 'Credential-bearing target path is withheld without opening under site-contract secret rules.',
      },
      rows: null,
    };
  }
  const read = readBoundedJsonFile(intent.realPath);
  if (!read.ok) {
    return {
      source: { id: sourceId, locator: filePath, status: 'unreadable', reason: read.error },
      rows: null,
    };
  }
  const rows = extractItemsArray(read.data, containerKeys);
  if (rows === null) {
    return {
      source: {
        id: sourceId,
        locator: filePath,
        status: 'unreadable',
        reason: `Expected JSON array or object containing one of [${containerKeys.join(', ')}].`,
      },
      rows: null,
    };
  }
  return {
    source: { id: sourceId, locator: filePath, status: 'read', readAt },
    rows,
  };
}

function newestTimestampMs(item: ParsedTrackerItem): number {
  let best = Number.NEGATIVE_INFINITY;
  for (const ts of [item.changed, item.closed, item.opened]) {
    if (ts === 'unknown') continue;
    const ms = Date.parse(ts);
    if (Number.isFinite(ms) && ms > best) best = ms;
  }
  return best;
}

function duplicateStatePriority(state: WorkState): number {
  if (state === 'closed') return 2;
  if (state === 'deferred') return 1;
  return 0;
}

function normalizeObservationText(parts: readonly (string | undefined)[]): string {
  return parts
    .filter((p): p is string => p !== undefined && p.length > 0)
    .map((p) => p.replace(/\r\n/gu, '\n').trim())
    .filter((p) => p.length > 0)
    .join('\n\n');
}

function buildCanonicalDepsKey(refs: readonly { readonly kind: 'beads' | 'gh'; readonly target: string }[]): string {
  return [...new Set(refs.map((r) => `${r.kind}:${r.target}`))].sort().join('\0');
}

function buildCanonicalShasKey(shas: readonly string[]): string {
  return [...new Set(shas)].sort().join('\0');
}

function compareLex(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Strict order-independent total comparator over ALL normalized fields (never computes `-Infinity - -Infinity`). */
function compareDuplicateCandidates(a: ParsedTrackerItem, b: ParsedTrackerItem): number {
  const stateDiff = duplicateStatePriority(a.state) - duplicateStatePriority(b.state);
  if (stateDiff !== 0) return stateDiff;

  const aMs = newestTimestampMs(a);
  const bMs = newestTimestampMs(b);
  const aFinite = Number.isFinite(aMs);
  const bFinite = Number.isFinite(bMs);
  if (aFinite !== bFinite) return aFinite ? -1 : 1;
  if (aFinite && bFinite && aMs !== bMs) return bMs - aMs;

  const checks: readonly [string, string][] = [
    [a.title, b.title],
    [a.state, b.state],
    [a.rawStatus, b.rawStatus],
    [a.reason, b.reason],
    [a.waitsOn, b.waitsOn],
    [a.changed, b.changed],
    [a.closed, b.closed],
    [a.opened, b.opened],
    [a.mergeCommit, b.mergeCommit],
    [a.canonicalShasKey, b.canonicalShasKey],
    [a.closeReason, b.closeReason],
    [a.canonicalDepsKey, b.canonicalDepsKey],
    [a.canonicalLabelsKey, b.canonicalLabelsKey],
    [a.body, b.body],
    [a.issueType ?? '', b.issueType ?? ''],
    [a.isDraft ? '1' : '0', b.isDraft ? '1' : '0'],
    [a.isMerged ? '1' : '0', b.isMerged ? '1' : '0'],
    [a.titleWithheld ? '1' : '0', b.titleWithheld ? '1' : '0'],
    [a.idWithheld ? '1' : '0', b.idWithheld ? '1' : '0'],
  ];
  for (let i = 0; i < checks.length; i += 1) {
    const cmp = compareLex(checks[i]![0], checks[i]![1]);
    if (cmp !== 0) return cmp;
  }
  return a.withheldCount - b.withheldCount;
}

/**
 * Deduplicate parsed tracker rows deterministically (independent of input array order).
 * Two rows are exact duplicates ONLY when their complete normalized observation matches;
 * any differing field marks the tracker partial, emits an explicit disagreement naming the
 * conflicting fields, and picks the identical deterministic winner regardless of input order.
 */
function deduplicateParsedItems(
  rawItems: readonly ParsedTrackerItem[],
  malformedCount: number,
  trackerSourceId: string,
): ParsedRowsResult {
  const groups = new Map<string, ParsedTrackerItem[]>();
  for (let i = 0; i < rawItems.length; i += 1) {
    const item = rawItems[i]!;
    item.state = initialWorkState(item);
    const list = groups.get(item.id) ?? [];
    list.push(item);
    groups.set(item.id, list);
  }

  const items: ParsedTrackerItem[] = [];
  const disagreements: { readonly text: string; readonly sources: readonly string[] }[] = [];
  let exactDuplicateCount = 0;
  let conflictCount = 0;

  for (const entityId of [...groups.keys()].sort()) {
    const group = groups.get(entityId)!;
    if (group.length === 1) {
      items.push(group[0]!);
      continue;
    }
    const sorted = [...group].sort(compareDuplicateCandidates);
    const winner = sorted[0]!;

    const conflictParts: string[] = [];
    const uniqueStates = [...new Set(sorted.map((g) => g.state))].sort();
    if (uniqueStates.length > 1) conflictParts.push(`states (${uniqueStates.join(', ')})`);
    const uniqueTitles = [...new Set(sorted.map((g) => g.title))].sort();
    if (uniqueTitles.length > 1) conflictParts.push(`titles (${uniqueTitles.length} variants)`);
    if (new Set(sorted.map((g) => g.rawStatus)).size > 1 && uniqueStates.length <= 1) {
      conflictParts.push('rawStatus');
    }
    if (new Set(sorted.map((g) => g.reason)).size > 1) conflictParts.push('reason');
    if (new Set(sorted.map((g) => g.waitsOn)).size > 1) conflictParts.push('waitsOn');
    if (
      new Set(sorted.map((g) => g.changed)).size > 1 ||
      new Set(sorted.map((g) => g.closed)).size > 1 ||
      new Set(sorted.map((g) => g.opened)).size > 1
    ) {
      conflictParts.push('timestamps');
    }
    const mergeDiffers = new Set(sorted.map((g) => g.mergeCommit)).size > 1;
    if (mergeDiffers) conflictParts.push('mergeCommit');
    if (!mergeDiffers && new Set(sorted.map((g) => g.canonicalShasKey)).size > 1) {
      conflictParts.push('commits');
    }
    if (new Set(sorted.map((g) => g.closeReason)).size > 1) conflictParts.push('closeReason');
    if (new Set(sorted.map((g) => g.canonicalDepsKey)).size > 1) conflictParts.push('dependencies');
    if (new Set(sorted.map((g) => g.canonicalLabelsKey)).size > 1) conflictParts.push('labels');
    if (new Set(sorted.map((g) => g.body)).size > 1) conflictParts.push('body');
    if (
      new Set(sorted.map((g) => g.issueType ?? '')).size > 1 ||
      new Set(sorted.map((g) => (g.isDraft ? '1' : '0'))).size > 1 ||
      new Set(sorted.map((g) => (g.isMerged ? '1' : '0'))).size > 1
    ) {
      conflictParts.push('metadata');
    }

    if (conflictParts.length > 0) {
      conflictCount += 1;
      disagreements.push({
        text: `Tracker ${trackerSourceId} contained ${group.length} conflicting rows for ${entityId} with conflicting ${conflictParts.join(', ')}; resolved deterministically to state "${winner.state}".`,
        sources: [winner.sourceRef],
      });
    } else {
      exactDuplicateCount += group.length - 1;
    }
    items.push(winner);
  }

  return { items, malformedCount, exactDuplicateCount, conflictCount, disagreements };
}

function parseBeadsItems(rows: readonly unknown[]): ParsedRowsResult {
  const rawItems: ParsedTrackerItem[] = [];
  let malformedCount = 0;
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (!isRecord(row)) {
      malformedCount += 1;
      continue;
    }
    const rawId = asNonEmptyString(row['id']);
    if (rawId === undefined) {
      malformedCount += 1;
      continue;
    }

    let itemWithheld = 0;
    const bumpWithheld = (): void => {
      itemWithheld += 1;
    };

    const rawIdCheck = screenPublishedId(rawId, 'withheld-');
    const encodedId = encodeContractSegment(rawId);
    const boundedEncodedId = boundTrackerIdSegment(encodedId, rawId);
    const idWithheld = rawIdCheck.withheld || containsSecret(encodedId) || containsSecret(boundedEncodedId);
    const wasBounded = boundedEncodedId !== encodedId || rawId.length > MAX_TRACKER_NATIVE_ID_LEN;
    let safeNativeId = wasBounded ? boundedEncodedId : rawId;
    let entityId = `work:bd/${boundedEncodedId}`;
    let sourceRef = `beads#${wasBounded ? boundedEncodedId : rawId}`;
    if (idWithheld) {
      bumpWithheld();
      const digestSuffix = sha256(rawId).slice(0, 8);
      safeNativeId = `withheld-${digestSuffix}`;
      entityId = `work:bd/withheld-${digestSuffix}`;
      sourceRef = `beads#withheld-${digestSuffix}`;
    }

    const rawTitle = asNonEmptyString(row['title']) ?? safeNativeId;
    const { title, titleWithheld } = boundScreenedTitle(rawTitle, sourceRef, bumpWithheld);

    const rawStatusRaw = asNonEmptyString(row['status']) ?? 'unknown';
    const statusCheck = screenPublishedText(rawStatusRaw, 'unknown');
    if (statusCheck.withheld) bumpWithheld();
    const rawStatus = statusCheck.text;

    const issueType = asNonEmptyString(row['issue_type']);
    const description = asNonEmptyString(row['description']);
    const notes = asNonEmptyString(row['notes']);
    const closeReason = asNonEmptyString(row['close_reason']);

    const labels = extractScreenedLabels(row['labels'], bumpWithheld);
    const reason = extractScreenedConciseSentence([description, notes, closeReason], bumpWithheld);
    const waitsOn = extractScreenedWaitsOn(row['labels'], [description, notes, rawTitle], bumpWithheld);
    const opened = sanitizeTrackerTimestamp(row['created_at'], bumpWithheld);
    const changed = sanitizeTrackerTimestamp(row['updated_at'], bumpWithheld);
    const closed = sanitizeTrackerTimestamp(row['closed_at'], bumpWithheld);
    const isClosedRow = rawStatusRaw.toLowerCase() === 'closed' || rawStatusRaw.toLowerCase() === 'tombstone';
    const authoritativeShas = isClosedRow ? extractCueShas([closeReason]) : [];

    const rawRequiresRefs: { readonly kind: 'beads'; readonly target: string }[] = [];
    const seenDeps = new Set<string>();
    const deps = row['dependencies'];
    if (Array.isArray(deps)) {
      for (const dep of deps) {
        if (!isRecord(dep)) continue;
        const depType = asNonEmptyString(dep['type']) ?? asNonEmptyString(dep['dependency_type']);
        if (depType !== 'blocks') continue;
        const depIssueId = asNonEmptyString(dep['issue_id']);
        if (depIssueId !== undefined && depIssueId !== rawId) continue;
        const target = asNonEmptyString(dep['depends_on_id']) ?? asNonEmptyString(dep['id']);
        if (target === undefined || target === rawId || seenDeps.has(target)) continue;
        seenDeps.add(target);
        rawRequiresRefs.push({ kind: 'beads', target });
      }
    }

    const normalizedCloseReason = normalizeObservationText([closeReason]);
    const normalizedBody = normalizeObservationText([description, notes]);

    rawItems.push({
      id: entityId,
      tracker: 'beads',
      nativeId: safeNativeId,
      lookupNativeId: rawId,
      idWithheld,
      title,
      titleWithheld,
      sourceRef,
      rawStatus,
      issueType,
      reason,
      waitsOn,
      opened,
      changed,
      closed,
      mergeCommit: '',
      closeReason: normalizedCloseReason,
      body: normalizedBody,
      labels,
      authoritativeShas,
      rawRequiresRefs,
      canonicalLabelsKey: labels.join('\0'),
      canonicalDepsKey: buildCanonicalDepsKey(rawRequiresRefs),
      canonicalShasKey: buildCanonicalShasKey(authoritativeShas),
      withheldCount: itemWithheld,
      state: 'unknown',
    });
  }
  return deduplicateParsedItems(rawItems, malformedCount, 'beads');
}

function parseGhIssuesItems(rows: readonly unknown[]): ParsedRowsResult {
  const rawItems: ParsedTrackerItem[] = [];
  let malformedCount = 0;
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (!isRecord(row)) {
      malformedCount += 1;
      continue;
    }
    const numRaw = row['number'];
    const num = typeof numRaw === 'number' && Number.isSafeInteger(numRaw) && numRaw > 0
      ? String(numRaw)
      : typeof numRaw === 'string' && /^\d+$/u.test(numRaw.trim())
        ? numRaw.trim()
        : undefined;
    if (num === undefined) {
      malformedCount += 1;
      continue;
    }
    const boundedNum = boundTrackerIdSegment(num, num);
    const entityId = `work:gh/${boundedNum}`;

    let itemWithheld = 0;
    const bumpWithheld = (): void => {
      itemWithheld += 1;
    };

    const sourceRef = `gh-issues#${boundedNum}`;
    const rawTitle = asNonEmptyString(row['title']) ?? `#${boundedNum}`;
    const { title, titleWithheld } = boundScreenedTitle(rawTitle, sourceRef, bumpWithheld);

    const stateRaw = asNonEmptyString(row['state']) ?? 'unknown';
    const stateReason = asNonEmptyString(row['stateReason']);
    const trackerStateRaw = stateReason !== undefined && stateRaw.toUpperCase() === 'CLOSED'
      ? `${stateRaw} (${stateReason})`
      : stateRaw;
    const stateCheck = screenPublishedText(trackerStateRaw, 'unknown');
    if (stateCheck.withheld) bumpWithheld();
    const trackerState = stateCheck.text;

    const body = asNonEmptyString(row['body']);
    const labels = extractScreenedLabels(row['labels'], bumpWithheld);
    const reason = extractScreenedConciseSentence([body], bumpWithheld);
    const waitsOn = extractScreenedWaitsOn(row['labels'], [body, rawTitle], bumpWithheld);
    const opened = sanitizeTrackerTimestamp(row['createdAt'], bumpWithheld);
    const changed = sanitizeTrackerTimestamp(row['updatedAt'], bumpWithheld);
    const closed = sanitizeTrackerTimestamp(row['closedAt'], bumpWithheld);
    const authoritativeShas: readonly string[] = [];
    const rawRequiresRefs = extractGhRequires(body);
    const normalizedBody = normalizeObservationText([body]);
    const normalizedCloseReason = normalizeObservationText([stateReason]);

    rawItems.push({
      id: entityId,
      tracker: 'gh-issues',
      nativeId: boundedNum,
      lookupNativeId: num,
      idWithheld: false,
      title,
      titleWithheld,
      sourceRef,
      rawStatus: trackerState,
      reason,
      waitsOn,
      opened,
      changed,
      closed,
      mergeCommit: '',
      closeReason: normalizedCloseReason,
      body: normalizedBody,
      labels,
      authoritativeShas,
      rawRequiresRefs,
      canonicalLabelsKey: labels.join('\0'),
      canonicalDepsKey: buildCanonicalDepsKey(rawRequiresRefs),
      canonicalShasKey: '',
      withheldCount: itemWithheld,
      state: 'unknown',
    });
  }
  return deduplicateParsedItems(rawItems, malformedCount, 'gh-issues');
}

function parseGhPrsItems(rows: readonly unknown[]): ParsedRowsResult {
  const rawItems: ParsedTrackerItem[] = [];
  let malformedCount = 0;
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (!isRecord(row)) {
      malformedCount += 1;
      continue;
    }
    const numRaw = row['number'];
    const num = typeof numRaw === 'number' && Number.isSafeInteger(numRaw) && numRaw > 0
      ? String(numRaw)
      : typeof numRaw === 'string' && /^\d+$/u.test(numRaw.trim())
        ? numRaw.trim()
        : undefined;
    if (num === undefined) {
      malformedCount += 1;
      continue;
    }
    const rawSeg = `pr-${num}`;
    const boundedSeg = boundTrackerIdSegment(rawSeg, rawSeg);
    const boundedNum = boundTrackerIdSegment(num, num);
    const entityId = `work:gh/${boundedSeg}`;

    let itemWithheld = 0;
    const bumpWithheld = (): void => {
      itemWithheld += 1;
    };

    const sourceRef = `gh-prs#${boundedNum}`;
    const rawTitle = asNonEmptyString(row['title']) ?? `PR #${boundedNum}`;
    const { title, titleWithheld } = boundScreenedTitle(rawTitle, sourceRef, bumpWithheld);

    const stateRaw = asNonEmptyString(row['state']) ?? 'unknown';
    const isDraft = row['isDraft'] === true;
    const mergedAt = sanitizeTrackerTimestamp(row['mergedAt'], bumpWithheld);
    const isMerged = mergedAt !== 'unknown' || stateRaw.toUpperCase() === 'MERGED';
    const trackerStateRaw = stateRaw.toUpperCase() === 'OPEN' && isDraft ? `${stateRaw} (draft)` : stateRaw;
    const stateCheck = screenPublishedText(trackerStateRaw, 'unknown');
    if (stateCheck.withheld) bumpWithheld();
    const trackerState = stateCheck.text;

    const body = asNonEmptyString(row['body']);
    const labels = extractScreenedLabels(row['labels'], bumpWithheld);
    const reason = extractScreenedConciseSentence([body], bumpWithheld);
    const waitsOn = extractScreenedWaitsOn(row['labels'], [body, rawTitle], bumpWithheld);
    const opened = sanitizeTrackerTimestamp(row['createdAt'], bumpWithheld);
    const changed = sanitizeTrackerTimestamp(row['updatedAt'], bumpWithheld);
    const closedAt = sanitizeTrackerTimestamp(row['closedAt'], bumpWithheld);
    const closed = mergedAt !== 'unknown' ? mergedAt : closedAt;

    const authoritativeShas: string[] = [];
    let mergeCommitOid = '';
    const mergeCommit = row['mergeCommit'];
    if (isRecord(mergeCommit)) {
      const oid = asNonEmptyString(mergeCommit['oid']);
      if (oid !== undefined && HEX_SHA_RE.test(oid)) {
        mergeCommitOid = oid.toLowerCase();
        authoritativeShas.push(mergeCommitOid);
      }
    } else if (typeof mergeCommit === 'string' && HEX_SHA_RE.test(mergeCommit.trim())) {
      mergeCommitOid = mergeCommit.trim().toLowerCase();
      authoritativeShas.push(mergeCommitOid);
    }

    const rawRequiresRefs = extractGhRequires(body);
    const normalizedBody = normalizeObservationText([body]);

    rawItems.push({
      id: entityId,
      tracker: 'gh-prs',
      nativeId: boundedNum,
      lookupNativeId: num,
      idWithheld: false,
      title,
      titleWithheld,
      sourceRef,
      rawStatus: trackerState,
      isDraft,
      isMerged,
      reason,
      waitsOn,
      opened,
      changed,
      closed,
      mergeCommit: mergeCommitOid,
      closeReason: '',
      body: normalizedBody,
      labels,
      authoritativeShas,
      rawRequiresRefs,
      canonicalLabelsKey: labels.join('\0'),
      canonicalDepsKey: buildCanonicalDepsKey(rawRequiresRefs),
      canonicalShasKey: buildCanonicalShasKey(authoritativeShas),
      withheldCount: itemWithheld,
      state: 'unknown',
    });
  }
  return deduplicateParsedItems(rawItems, malformedCount, 'gh-prs');
}

function initialWorkState(item: ParsedTrackerItem): WorkState {
  const lower = item.rawStatus.toLowerCase();
  if (item.tracker === 'gh-prs') {
    if (item.isMerged || lower.startsWith('merged') || lower.startsWith('closed')) return 'closed';
    if (lower.startsWith('open')) return item.isDraft ? 'active' : 'review';
    return 'unknown';
  }
  if (item.tracker === 'gh-issues') {
    if (lower.startsWith('closed')) return 'closed';
    const labelSet = new Set(item.labels.map((l) => l.toLowerCase()));
    if (labelSet.has('deferred') || labelSet.has('postponed') || labelSet.has('wontfix')) return 'deferred';
    if (labelSet.has('blocked')) return 'blocked';
    if (labelSet.has('in-progress') || labelSet.has('in progress') || labelSet.has('active') || labelSet.has('wip')) {
      return 'active';
    }
    if (labelSet.has('review') || labelSet.has('in-review') || labelSet.has('needs-review')) return 'review';
    if (labelSet.has('proposed') || labelSet.has('proposal') || labelSet.has('rfc')) return 'proposed';
    if (lower.startsWith('open')) {
      return item.waitsOn !== 'unknown' ? 'planned' : 'ready';
    }
    return 'unknown';
  }
  // Beads status mapping
  if (lower === 'closed' || lower === 'tombstone') return 'closed';
  if (lower === 'deferred') return 'deferred';
  if (lower === 'blocked') return 'blocked';
  if (lower === 'in_progress' || lower === 'in-progress' || lower === 'active') return 'active';
  if (lower === 'review' || lower === 'in_review' || lower === 'in-review') return 'review';
  if (lower === 'proposed') return 'proposed';
  if (lower === 'planned') return 'planned';
  if (lower === 'open' || lower === 'ready' || lower === 'todo' || lower === 'new') {
    if (item.issueType?.toLowerCase() === 'epic' || item.waitsOn !== 'unknown') return 'planned';
    return 'ready';
  }
  return 'unknown';
}

function isOpenWorkState(state: string): boolean {
  return state !== 'closed' && state !== 'deferred';
}

function popcount32(v: number): number {
  let x = v >>> 0;
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return ((((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24);
}

/**
 * Cycle-safe open dependency reach (`clearsCount`) and top bottleneck computation.
 * Uses iterative Tarjan SCC condensation + chunked bitset propagation on the condensation DAG
 * so dense graphs and long chains stay fast, exact on arbitrary cycles, and stack-safe.
 */
export function computeOpenDependencyMetrics(
  entities: readonly SurfaceEntity[],
  links: readonly SurfaceLink[],
): OpenDependencyMetrics {
  const openEntities = entities.filter((e) => {
    const state = unwrapFact(e.facts['state']);
    return typeof state !== 'string' || isOpenWorkState(state);
  });
  const openIds = openEntities.map((e) => e.id).sort();
  const openSet = new Set(openIds);

  const prereqSets = new Map<string, Set<string>>();
  const depSets = new Map<string, Set<string>>();
  for (const id of openIds) {
    prereqSets.set(id, new Set());
    depSets.set(id, new Set());
  }

  for (const link of links) {
    if (link.relation !== 'requires') continue;
    if (link.from === link.to) continue;
    if (!openSet.has(link.from) || !openSet.has(link.to)) continue;
    prereqSets.get(link.from)!.add(link.to);
    depSets.get(link.to)!.add(link.from);
  }

  const clearsCount = new Map<string, number>();
  const directDependents = new Map<string, readonly string[]>();
  const openPrereqs = new Map<string, readonly string[]>();
  const activeIds: string[] = [];

  for (const id of openIds) {
    const prereqs = prereqSets.get(id)!;
    const deps = depSets.get(id)!;
    openPrereqs.set(id, [...prereqs].sort());
    directDependents.set(id, [...deps].sort());
    if (prereqs.size > 0 || deps.size > 0) {
      activeIds.push(id);
    } else {
      clearsCount.set(id, 0);
    }
  }

  if (activeIds.length > 0) {
    const n = activeIds.length;
    const indexOfId = new Map<string, number>();
    for (let i = 0; i < n; i += 1) indexOfId.set(activeIds[i]!, i);

    const adj: number[][] = new Array(n);
    for (let i = 0; i < n; i += 1) {
      const deps = directDependents.get(activeIds[i]!)!;
      const targets: number[] = [];
      for (let j = 0; j < deps.length; j += 1) {
        const idx = indexOfId.get(deps[j]!);
        if (idx !== undefined) targets.push(idx);
      }
      adj[i] = targets;
    }

    // Iterative Tarjan SCC: emits SCCs in reverse topological order (sink SCCs first).
    const disc = new Int32Array(n).fill(-1);
    const low = new Int32Array(n);
    const onStack = new Uint8Array(n);
    const sccOf = new Int32Array(n).fill(-1);
    const tarjanStack: number[] = [];
    const sccSizes: number[] = [];
    let timer = 0;

    interface Frame {
      readonly node: number;
      nextEdge: number;
    }

    for (let start = 0; start < n; start += 1) {
      if (disc[start] !== -1) continue;
      const callStack: Frame[] = [{ node: start, nextEdge: 0 }];
      disc[start] = low[start] = timer;
      timer += 1;
      tarjanStack.push(start);
      onStack[start] = 1;

      while (callStack.length > 0) {
        const frame = callStack[callStack.length - 1]!;
        const u = frame.node;
        const neighbors = adj[u]!;
        if (frame.nextEdge < neighbors.length) {
          const v = neighbors[frame.nextEdge]!;
          frame.nextEdge += 1;
          if (disc[v] === -1) {
            disc[v] = low[v] = timer;
            timer += 1;
            tarjanStack.push(v);
            onStack[v] = 1;
            callStack.push({ node: v, nextEdge: 0 });
          } else if (onStack[v] === 1 && disc[v]! < low[u]!) {
            low[u] = disc[v]!;
          }
        } else {
          if (low[u] === disc[u]) {
            const sccId = sccSizes.length;
            let count = 0;
            for (;;) {
              const w = tarjanStack.pop()!;
              onStack[w] = 0;
              sccOf[w] = sccId;
              count += 1;
              if (w === u) break;
            }
            sccSizes.push(count);
          }
          callStack.pop();
          if (callStack.length > 0) {
            const parent = callStack[callStack.length - 1]!.node;
            if (low[u]! < low[parent]!) low[parent] = low[u]!;
          }
        }
      }
    }

    const sccCount = sccSizes.length;
    const dagAdj: number[][] = Array.from({ length: sccCount }, () => []);
    const dagSeen = new Int32Array(sccCount).fill(-1);
    for (let u = 0; u < n; u += 1) {
      const cu = sccOf[u]!;
      const neighbors = adj[u]!;
      for (let j = 0; j < neighbors.length; j += 1) {
        const cv = sccOf[neighbors[j]!]!;
        if (cv !== cu && dagSeen[cv] !== cu) {
          dagSeen[cv] = cu;
          dagAdj[cu]!.push(cv);
        }
      }
    }

    // Chunked bitset propagation over the condensation DAG (4096 target SCCs per pass = 512 bytes/SCC).
    const CHUNK_SCCS = 4096;
    const sccReachNodes = new Int32Array(sccCount);
    for (let chunkStart = 0; chunkStart < sccCount; chunkStart += CHUNK_SCCS) {
      const chunkLen = Math.min(CHUNK_SCCS, sccCount - chunkStart);
      const words = Math.ceil(chunkLen / 32);
      const bits = new Uint32Array(sccCount * words);

      let chunkHasMultiNodeScc = false;
      for (let i = 0; i < chunkLen; i += 1) {
        if (sccSizes[chunkStart + i]! > 1) {
          chunkHasMultiNodeScc = true;
          break;
        }
      }

      // Tarjan order guarantees every child cv < cu.
      for (let c = 0; c < sccCount; c += 1) {
        const base = c * words;
        if (c >= chunkStart && c < chunkStart + chunkLen) {
          const local = c - chunkStart;
          bits[base + (local >>> 5)]! |= 1 << (local & 31);
        }
        const children = dagAdj[c]!;
        for (let j = 0; j < children.length; j += 1) {
          const childBase = children[j]! * words;
          for (let w = 0; w < words; w += 1) {
            bits[base + w]! |= bits[childBase + w]!;
          }
        }
        let reach = 0;
        if (!chunkHasMultiNodeScc) {
          for (let w = 0; w < words; w += 1) {
            const word = bits[base + w]!;
            if (word !== 0) reach += popcount32(word);
          }
        } else {
          for (let w = 0; w < words; w += 1) {
            let word = bits[base + w]!;
            while (word !== 0) {
              const lsb = word & -word;
              const bitIdx = 31 - Math.clz32(lsb);
              reach += sccSizes[chunkStart + (w << 5) + bitIdx]!;
              word ^= lsb;
            }
          }
        }
        sccReachNodes[c]! += reach;
      }
    }

    for (let i = 0; i < n; i += 1) {
      const totalReach = sccReachNodes[sccOf[i]!]!;
      clearsCount.set(activeIds[i]!, Math.max(0, totalReach - 1));
    }
  }

  let topBottleneckId: string | null = null;
  let topScore = 0;
  for (const id of openIds) {
    const score = clearsCount.get(id) ?? 0;
    if (score <= 0) continue;
    if (topBottleneckId === null || score > topScore) {
      topBottleneckId = id;
      topScore = score;
      continue;
    }
    if (score === topScore) {
      const aDirect = directDependents.get(id)!.length;
      const bDirect = directDependents.get(topBottleneckId)!.length;
      if (aDirect > bDirect) {
        topBottleneckId = id;
        continue;
      }
      if (aDirect === bDirect) {
        const aUnblocked = openPrereqs.get(id)!.length === 0 ? 1 : 0;
        const bUnblocked = openPrereqs.get(topBottleneckId)!.length === 0 ? 1 : 0;
        if (aUnblocked > bUnblocked || (aUnblocked === bUnblocked && id < topBottleneckId)) {
          topBottleneckId = id;
        }
      }
    }
  }

  return { openIds, clearsCount, directDependents, openPrereqs, topBottleneckId };
}

async function readGitLog(projectPath: string, revision: string): Promise<{
  readonly source: SurfaceSource;
  readonly commits: readonly GitLogCommit[];
}> {
  const res = await runGit(
    projectPath,
    ['log', '-n', String(GIT_LOG_LIMIT), '--date=iso-strict', '--format=%H%x1f%aI%x1f%s%x1e', revision],
    20_000,
  );
  if (res.code !== 0) {
    return {
      source: {
        id: 'git-log',
        locator: `git log (${revision.slice(0, 12)})`,
        status: 'unreadable',
        reason: screenDiagnostic(res.stderr, `git log exited with code ${String(res.code)}.`),
      },
      commits: [],
    };
  }
  const commits: GitLogCommit[] = [];
  for (const rawRecord of res.stdout.split('\x1e')) {
    const trimmed = rawRecord.trim();
    if (trimmed.length === 0) continue;
    const parts = trimmed.split('\x1f');
    const sha = parts[0]?.trim().toLowerCase() ?? '';
    const rawDate = parts[1]?.trim() ?? 'unknown';
    const date = isValidIsoDateOrInstant(rawDate) ? rawDate : 'unknown';
    const subject = parts[2]?.trim() ?? '';
    if (!HEX_SHA_RE.test(sha)) continue;
    commits.push({ sha, shortSha: sha.slice(0, 12), date, subject });
  }
  return {
    source: {
      id: 'git-log',
      locator: `git log (${revision.slice(0, 12)})`,
      status: 'read',
    },
    commits,
  };
}

interface GitLandingIndex {
  readonly beads: ReadonlyMap<string, readonly string[]>;
  readonly gh: ReadonlyMap<string, readonly string[]>;
}

interface ParsedNativeIdRef {
  readonly kind: 'gh' | 'beads';
  readonly id: string;
}

function isNativeIdCharCode(code: number): boolean {
  return (
    (code >= 48 && code <= 57) || // 0-9
    (code >= 65 && code <= 90) || // A-Z
    (code >= 97 && code <= 122) || // a-z
    code === 35 || // #
    code === 45 || // -
    code === 46 || // .
    code === 95 // _
  );
}

function classifyNativeIdToken(token: string): ParsedNativeIdRef | null {
  const ghMatch = GH_ID_TOKEN_RE.exec(token);
  if (ghMatch !== null) return { kind: 'gh', id: ghMatch[1]! };
  if (BEADS_ID_TOKEN_RE.test(token) && !isTechnicalStandardToken(token)) {
    return { kind: 'beads', id: token.toLowerCase() };
  }
  return null;
}

/**
 * Strictly linear O(N) extraction of contiguous trailing `(...)` / `[...]` groups from the end of
 * a bounded commit subject (zero backtracking even on 40,000-char pathological inputs).
 */
function extractTrailingBracketGroupsLinear(subject: string): {
  readonly groups: readonly string[];
  readonly stemEnd: number;
} {
  const groups: string[] = [];
  let end = subject.length;
  while (end > 0 && isAsciiSpaceCode(subject.charCodeAt(end - 1))) end -= 1;

  while (end > 0) {
    const closeCh = subject[end - 1]!;
    if (closeCh !== ')' && closeCh !== ']') break;
    const openCh = closeCh === ')' ? '(' : '[';
    let openIdx = -1;
    for (let j = end - 2; j >= 0; j -= 1) {
      const ch = subject[j]!;
      if (ch === openCh) {
        openIdx = j;
        break;
      }
      if (ch === '(' || ch === ')' || ch === '[' || ch === ']') {
        return { groups, stemEnd: end };
      }
    }
    if (openIdx < 0) break;
    groups.push(subject.slice(openIdx + 1, end - 1));
    end = openIdx;
    while (end > 0 && isAsciiSpaceCode(subject.charCodeAt(end - 1))) end -= 1;
  }
  return { groups, stemEnd: end };
}

/**
 * Shared linear O(N) parser for one or more native IDs (`#42`, `gh-42`, `syzygy-123.1`)
 * separated ONLY by commas, whitespace, `&`, or `and`.
 * - `strict: true`: requires the entire substring to consist exclusively of IDs and separators
 *   (used for trailing `(<id>)` / `[<id>]` groups, rejecting `(see #42)` or dangling conjunctions).
 * - `strict: false`: allows an optional leading `:` + bounded whitespace gap before the first ID
 *   and stops cleanly after the last valid ID token (used directly after affirmative closing keywords).
 */
function scanNativeIdList(
  text: string,
  startIdx: number,
  options: { readonly strict: boolean },
): { readonly refs: readonly ParsedNativeIdRef[]; readonly endPos: number } | null {
  const len = text.length;
  let i = startIdx;

  if (!options.strict && i < len && text[i] === ':') i += 1;
  while (i < len && isAsciiSpaceCode(text.charCodeAt(i))) i += 1;
  if (!options.strict && i - startIdx > MAX_DIRECT_ID_GAP) return null;
  if (i >= len) return null;

  const firstStart = i;
  while (i < len && isNativeIdCharCode(text.charCodeAt(i))) i += 1;
  if (i === firstStart) return null;
  const first = classifyNativeIdToken(text.slice(firstStart, i));
  if (first === null) return null;

  const refs: ParsedNativeIdRef[] = [first];
  let committedPos = i;

  while (committedPos < len) {
    let p = committedPos;
    let sawSep = false;
    let sawConj = false;
    while (p < len) {
      const ch = text[p]!;
      if (isAsciiSpaceCode(text.charCodeAt(p))) {
        sawSep = true;
        p += 1;
      } else if (ch === ',') {
        sawSep = true;
        p += 1;
      } else if (ch === '&' && !sawConj) {
        sawSep = true;
        sawConj = true;
        p += 1;
      } else if (
        !sawConj &&
        text.slice(p, p + 3).toLowerCase() === 'and' &&
        (p === committedPos || !isNativeIdCharCode(text.charCodeAt(p - 1))) &&
        (p + 3 >= len || !isNativeIdCharCode(text.charCodeAt(p + 3)))
      ) {
        sawSep = true;
        sawConj = true;
        p += 3;
      } else {
        break;
      }
    }
    if (p >= len) {
      if (options.strict && sawConj) return null;
      if (options.strict) committedPos = p;
      break;
    }
    if (!sawSep) {
      return options.strict ? null : { refs, endPos: committedPos };
    }
    const tokStart = p;
    while (p < len && isNativeIdCharCode(text.charCodeAt(p))) p += 1;
    if (p === tokStart) {
      return options.strict ? null : { refs, endPos: committedPos };
    }
    const nextRef = classifyNativeIdToken(text.slice(tokStart, p));
    if (nextRef === null) {
      return options.strict ? null : { refs, endPos: committedPos };
    }
    refs.push(nextRef);
    committedPos = p;
  }

  return { refs, endPos: committedPos };
}

function isAffirmativeTrailingStem(stem: string): boolean {
  const trimmed = stem.trim();
  if (trimmed.length === 0) return false;
  if (TRAILING_DISALLOWED_START_RE.test(trimmed)) return false;
  if (TRAILING_NEGATED_LANDING_VERB_RE.test(trimmed)) return false;
  if (TRAILING_NON_LANDING_CUE_RE.test(trimmed)) return false;

  const withoutPrefix = trimmed.replace(CONVENTIONAL_LANDING_PREFIX_RE, '').trim();
  if (withoutPrefix.length === 0) return false;
  if (TRAILING_DISALLOWED_START_RE.test(withoutPrefix)) return false;

  if (TRAILING_REGRESSION_CUE_RE.test(trimmed)) {
    if (!AFFIRMATIVE_REPAIR_START_RE.test(trimmed) && !AFFIRMATIVE_REPAIR_START_RE.test(withoutPrefix)) {
      return false;
    }
  }
  return true;
}

/**
 * Test seam: pre-index authoritative landing commits from git-log subjects in strictly linear time.
 * Uses `Map<string, Set<string>>` during indexing, caps subjects to 512 chars, rejects interrogative (`?`),
 * prospective/planned/conditional/partial/abort subjects, requires unqualified closing keywords, and allows
 * affirmative trailing `(<id>)`/`[<id>]` subjects (including behavior negations like `"Do not render ... (#42)"`
 * and repair subjects like `"Fix regression in parser (#42)"`).
 */
export function indexLandingCommitsByNativeId(commits: readonly GitLogCommit[]): GitLandingIndex {
  const beadsSetMap = new Map<string, Set<string>>();
  const ghSetMap = new Map<string, Set<string>>();

  const recordRef = (ref: ParsedNativeIdRef, sha: string): void => {
    const map = ref.kind === 'gh' ? ghSetMap : beadsSetMap;
    let set = map.get(ref.id);
    if (set === undefined) {
      set = new Set<string>();
      map.set(ref.id, set);
    }
    set.add(sha);
  };

  for (let i = 0; i < commits.length; i += 1) {
    const commit = commits[i]!;
    const bounded = commit.subject.slice(0, MAX_COMMIT_SUBJECT_LEN).trim();
    if (bounded.length === 0 || bounded.includes('?')) continue;

    // 1. Trailing `(<id>)` / `[<id>]` at end of an affirmative landing subject,
    // whose inner text consists STRICTLY of native ID(s) separated only by commas/spaces/`&`/`and`.
    const { groups: trailingGroups, stemEnd } = extractTrailingBracketGroupsLinear(bounded);
    if (trailingGroups.length > 0 && isAffirmativeTrailingStem(bounded.slice(0, stemEnd))) {
      for (let g = 0; g < trailingGroups.length; g += 1) {
        const parsed = scanNativeIdList(trailingGroups[g]!, 0, { strict: true });
        if (parsed === null) continue;
        for (let r = 0; r < parsed.refs.length; r += 1) {
          recordRef(parsed.refs[r]!, commit.sha);
        }
      }
    }

    // 2. Unqualified affirmative closing keyword at clause start or after `:` / `,` / `;`,
    // followed directly by native ID(s) and NOT followed by prospective/conditional qualifiers.
    const clauses = splitProseClauses(bounded);
    for (let c = 0; c < clauses.length; c += 1) {
      const clause = clauses[c]!;
      LANDING_CLOSING_KEYWORD_RE.lastIndex = 0;
      let kwMatch = LANDING_CLOSING_KEYWORD_RE.exec(clause);
      while (kwMatch !== null) {
        const prefix = clause.slice(0, kwMatch.index).trim();
        const atClauseStartOrDelim = prefix.length === 0 || prefix.endsWith(':') || prefix.endsWith(',');
        if (atClauseStartOrDelim && !CLOSING_KW_FORBIDDEN_PREFIX_RE.test(prefix)) {
          const afterKw = kwMatch.index + kwMatch[0].length;
          const scanned = scanNativeIdList(clause, afterKw, { strict: false });
          if (scanned !== null && scanned.refs.length > 0) {
            const afterIds = clause.slice(
              scanned.endPos,
              Math.min(clause.length, scanned.endPos + CLOSING_KW_SUFFIX_WINDOW),
            );
            if (!CLOSING_KW_PROSPECTIVE_SUFFIX_RE.test(afterIds)) {
              for (let r = 0; r < scanned.refs.length; r += 1) {
                recordRef(scanned.refs[r]!, commit.sha);
              }
            }
            if (scanned.endPos > LANDING_CLOSING_KEYWORD_RE.lastIndex) {
              LANDING_CLOSING_KEYWORD_RE.lastIndex = scanned.endPos;
            }
          }
        }
        kwMatch = LANDING_CLOSING_KEYWORD_RE.exec(clause);
      }
    }
  }

  const beadsMap = new Map<string, readonly string[]>();
  for (const [id, set] of beadsSetMap) beadsMap.set(id, [...set]);
  const ghMap = new Map<string, readonly string[]>();
  for (const [id, set] of ghSetMap) ghMap.set(id, [...set]);
  return { beads: beadsMap, gh: ghMap };
}

function lookupLandingShas(
  index: GitLandingIndex,
  tracker: 'beads' | 'gh-issues' | 'gh-prs',
  nativeId: string,
): readonly string[] {
  if (tracker === 'beads') return index.beads.get(nativeId.toLowerCase()) ?? [];
  return index.gh.get(nativeId) ?? [];
}

type GitHubOriginDetection =
  | { readonly status: 'found'; readonly repo: string }
  | { readonly status: 'absent' }
  | { readonly status: 'error'; readonly reason: string };

/**
 * Test seam: distinguish a GitHub `origin` remote (`found`), confirmed non-GitHub or unconfigured
 * `origin` (`absent`), and Git execution/config errors (`error`) so tracker discovery errors are
 * never mislabeled `'absent'`.
 */
export async function detectGitHubOrigin(projectPath: string): Promise<GitHubOriginDetection> {
  const res = await runGit(projectPath, ['remote', 'get-url', 'origin'], 10_000);
  if (res.code === 0) {
    const parsed = parseGitHubRepo(res.stdout.trim());
    if (parsed !== null) {
      return { status: 'found', repo: `${parsed.owner}/${parsed.repo}` };
    }
    return { status: 'absent' };
  }
  if (res.code === 2) {
    if (/no\s+such\s+remote\b/iu.test(res.stderr)) {
      return { status: 'absent' };
    }
    const remotesRes = await runGit(projectPath, ['remote'], 10_000);
    if (remotesRes.code === 0) {
      const remotes = remotesRes.stdout
        .split(/\r?\n/u)
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
      if (!remotes.includes('origin')) {
        return { status: 'absent' };
      }
    }
  }
  return {
    status: 'error',
    reason: screenDiagnostic(
      res.stderr,
      `git remote get-url origin failed with exit code ${String(res.code)}.`,
    ),
  };
}

interface TrackerSourceSpec {
  readonly id: 'beads' | 'gh-issues' | 'gh-prs';
  readonly locator: string;
  readonly fixtureFile?: string;
  readonly containerKeys: readonly string[];
  readonly rowLimit?: number;
  readonly limitNoun?: string;
  readonly parseRows: (rows: readonly unknown[]) => ParsedRowsResult;
  readonly precheck: () => Promise<SurfaceSource | null>;
  readonly command: string;
  readonly args: readonly string[];
  readonly stripPreamble?: boolean;
  readonly parseErrorPrefix: string;
  readonly badShapeReason: string;
}

/**
 * Import work items from Beads, GitHub Issues/PRs, and Git commit history into `<out>/data/trajectory.json`.
 */
export async function recordTrajectory(
  projectPath: string,
  outDir: string,
  options: RecordTrajectoryOptions = {},
): Promise<RecordTrajectoryResult> {
  const loaded = loadValidatedSiteCapture(outDir, projectPath);
  if (!loaded.ok) return loaded;
  const { outReal, capture } = loaded;

  const closedDays = options.closedDays ?? DEFAULT_CLOSED_DAYS;
  if (!Number.isFinite(closedDays) || closedDays < 0) {
    return { ok: false, exitCode: 2, error: `closedDays must be a non-negative finite number, got ${String(closedDays)}` };
  }
  const nowFn = options.now ?? defaultNow;
  const sources: SurfaceSource[] = [];
  const allItems: ParsedTrackerItem[] = [];
  const leftOut: { readonly what: string; readonly why: string }[] = [];
  const disagreements: { readonly text: string; readonly sources: readonly string[] }[] = [];

  const ingestParsedTrackerRows = (
    baseSource: SurfaceSource,
    rawRowCount: number,
    parsed: ParsedRowsResult,
    limitReason?: string,
  ): void => {
    if (rawRowCount > 0 && parsed.items.length === 0 && parsed.malformedCount > 0) {
      const reason = `All ${parsed.malformedCount} row(s) were malformed (not valid objects or missing valid IDs).`;
      sources.push({
        ...baseSource,
        status: 'unreadable',
        reason,
      });
      leftOut.push({
        what: `${parsed.malformedCount} malformed ${baseSource.id} row(s)`,
        why: 'Every row lacked a valid tracker object or identifier.',
      });
      return;
    }
    const reasons: string[] = [];
    if (limitReason !== undefined) reasons.push(limitReason);
    if (parsed.malformedCount > 0) {
      reasons.push(`${parsed.malformedCount} malformed row(s) skipped.`);
      leftOut.push({
        what: `${parsed.malformedCount} malformed ${baseSource.id} row(s)`,
        why: 'Rows were not valid tracker objects or lacked a valid identifier.',
      });
    }
    if (parsed.exactDuplicateCount > 0) {
      leftOut.push({
        what: `${parsed.exactDuplicateCount} exact duplicate ${baseSource.id} row(s)`,
        why: 'Exact duplicate tracker rows with identical normalized observations were deduplicated.',
      });
    }
    if (parsed.conflictCount > 0) {
      reasons.push(`${parsed.conflictCount} duplicate ID(s) had conflicting fields.`);
      appendAll(disagreements, parsed.disagreements);
    }
    if (reasons.length > 0) {
      sources.push({
        ...baseSource,
        status: 'partial',
        reason: reasons.join(' '),
      });
    } else {
      sources.push(baseSource);
    }
    appendAll(allItems, parsed.items);
  };

  // Determine GitHub origin once (3-way: found / absent / error) for live gh queries.
  let ghOriginChecked: GitHubOriginDetection | null = null;
  const checkGhOrigin = async (): Promise<GitHubOriginDetection> => {
    if (ghOriginChecked !== null) return ghOriginChecked;
    if (capture.project.kind !== 'git') {
      ghOriginChecked = { status: 'absent' };
      return ghOriginChecked;
    }
    ghOriginChecked = await detectGitHubOrigin(capture.project.path);
    return ghOriginChecked;
  };

  const ingestTrackerSource = async (spec: TrackerSourceSpec): Promise<void> => {
    const computeLimitReason = (rowCount: number): string | undefined =>
      spec.rowLimit !== undefined && rowCount >= spec.rowLimit
        ? `Reached the ${spec.rowLimit}-item ${spec.limitNoun ?? spec.id} limit; additional items may exist.`
        : undefined;

    if (spec.fixtureFile !== undefined) {
      const res = readFixtureArray(spec.fixtureFile, spec.id, spec.containerKeys, nowFn());
      if (res.rows === null) {
        sources.push(res.source);
      } else {
        ingestParsedTrackerRows(
          res.source,
          res.rows.length,
          spec.parseRows(res.rows),
          computeLimitReason(res.rows.length),
        );
      }
      return;
    }
    const unavailable = await spec.precheck();
    if (unavailable !== null) {
      sources.push(unavailable);
      return;
    }
    if (options.noLiveTrackers === true) {
      sources.push({
        id: spec.id,
        locator: spec.locator,
        status: 'not-attempted',
        reason: 'Live tracker reads disabled (--no-live-trackers).',
      });
      return;
    }
    const cmd = await runAsyncCommand(spec.command, spec.args, capture.project.path, 30_000);
    if (cmd.code !== 0) {
      sources.push({
        id: spec.id,
        locator: spec.locator,
        status: 'unreadable',
        reason: screenDiagnostic(cmd.stderr, `${spec.command} exited with code ${String(cmd.code)}.`),
      });
      return;
    }
    try {
      const text = spec.stripPreamble ? stripLeadingNonJsonPreamble(cmd.stdout) : cmd.stdout;
      const parsed = JSON.parse(text) as unknown;
      const rows = extractItemsArray(parsed, spec.containerKeys);
      if (rows === null) {
        sources.push({
          id: spec.id,
          locator: spec.locator,
          status: 'unreadable',
          reason: spec.badShapeReason,
        });
        return;
      }
      ingestParsedTrackerRows(
        { id: spec.id, locator: spec.locator, status: 'read', readAt: nowFn() },
        rows.length,
        spec.parseRows(rows),
        computeLimitReason(rows.length),
      );
    } catch (cause) {
      sources.push({
        id: spec.id,
        locator: spec.locator,
        status: 'unreadable',
        reason: sanitizeJsonParseError(cause, spec.parseErrorPrefix),
      });
    }
  };

  // 1-3. Unified Beads, GitHub Issues, and GitHub PRs ingestion
  const trackerSpecs: readonly TrackerSourceSpec[] = [
    {
      id: 'beads',
      locator: 'Beads tracker (bd)',
      fixtureFile: options.beadsFile,
      containerKeys: ['issues', 'items'],
      parseRows: parseBeadsItems,
      precheck: async () => {
        const projectIntent = resolvePathIntent(path.resolve(capture.project.path));
        if (!projectIntent.resolved) {
          return {
            id: 'beads',
            locator: 'Beads tracker (bd)',
            status: 'unreadable',
            reason: screenDiagnostic(
              `Project path cannot be resolved (${projectIntent.reason}): ${projectIntent.detail}`,
              'Project path cannot be inspected for .beads.',
            ),
          };
        }
        const beadsPath = path.join(projectIntent.realPath, '.beads');
        let lstat: fs.Stats;
        try {
          lstat = fs.lstatSync(beadsPath);
        } catch (cause) {
          const code = (cause as NodeJS.ErrnoException).code ?? 'unknown-error';
          if (code === 'ENOENT' || code === 'ENOTDIR') {
            return {
              id: 'beads',
              locator: 'Beads tracker (bd)',
              status: 'absent',
              reason: 'No .beads directory exists in the project.',
            };
          }
          return {
            id: 'beads',
            locator: 'Beads tracker (bd)',
            status: 'unreadable',
            reason: screenDiagnostic(
              `Cannot inspect .beads (${code}): ${cause instanceof Error ? cause.message : String(cause)}`,
              `Cannot inspect .beads (${code}).`,
            ),
          };
        }
        const beadsIntent = resolvePathIntent(beadsPath);
        if (!beadsIntent.resolved) {
          return {
            id: 'beads',
            locator: 'Beads tracker (bd)',
            status: 'unreadable',
            reason: screenDiagnostic(
              `.beads cannot be resolved (${beadsIntent.reason}): ${beadsIntent.detail}`,
              '.beads path could not be resolved.',
            ),
          };
        }
        if (!isWithinPath(projectIntent.realPath, beadsIntent.realPath)) {
          return {
            id: 'beads',
            locator: 'Beads tracker (bd)',
            status: 'unreadable',
            reason: '.beads resolves outside the pinned project directory and was not read.',
          };
        }
        let stat: fs.Stats;
        try {
          stat = fs.statSync(beadsIntent.realPath);
        } catch (cause) {
          const code = (cause as NodeJS.ErrnoException).code ?? 'unknown-error';
          if (lstat.isSymbolicLink() && code === 'ENOENT') {
            return {
              id: 'beads',
              locator: 'Beads tracker (bd)',
              status: 'unreadable',
              reason: '.beads is a broken symbolic link whose target does not exist.',
            };
          }
          return {
            id: 'beads',
            locator: 'Beads tracker (bd)',
            status: 'unreadable',
            reason: screenDiagnostic(
              `Cannot stat .beads (${code}): ${cause instanceof Error ? cause.message : String(cause)}`,
              `Cannot stat .beads (${code}).`,
            ),
          };
        }
        if (!stat.isDirectory()) {
          return {
            id: 'beads',
            locator: 'Beads tracker (bd)',
            status: 'unreadable',
            reason: '.beads exists but is not a directory.',
          };
        }
        try {
          fs.accessSync(beadsIntent.realPath, fs.constants.R_OK | fs.constants.X_OK);
        } catch (cause) {
          const code = (cause as NodeJS.ErrnoException).code ?? 'unknown-error';
          return {
            id: 'beads',
            locator: 'Beads tracker (bd)',
            status: 'unreadable',
            reason: screenDiagnostic(
              `.beads directory is not readable (${code}).`,
              `.beads directory is not readable (${code}).`,
            ),
          };
        }
        return null;
      },
      command: 'bd',
      args: ['--readonly', '--sandbox', 'list', '--all', '-n', '0', '--flat', '--long', '--json'],
      stripPreamble: true,
      parseErrorPrefix: 'Failed to parse bd JSON output',
      badShapeReason: 'bd --json output was neither an array nor { issues: [...] }.',
    },
    {
      id: 'gh-issues',
      locator: 'GitHub issues (gh)',
      fixtureFile: options.ghIssuesFile,
      containerKeys: ['issues', 'items'],
      rowLimit: GH_LIST_LIMIT,
      limitNoun: 'GitHub issues',
      parseRows: parseGhIssuesItems,
      precheck: async () => {
        const origin = await checkGhOrigin();
        if (origin.status === 'found') return null;
        if (origin.status === 'error') {
          return {
            id: 'gh-issues',
            locator: 'GitHub issues (gh)',
            status: 'unreadable',
            reason: `Could not inspect Git origin remote: ${origin.reason}`,
          };
        }
        return {
          id: 'gh-issues',
          locator: 'GitHub issues (gh)',
          status: 'absent',
          reason: 'Project has no GitHub origin remote.',
        };
      },
      command: 'gh',
      args: [
        'issue',
        'list',
        '--state',
        'all',
        '--limit',
        String(GH_LIST_LIMIT),
        '--json',
        'number,title,state,stateReason,labels,createdAt,updatedAt,closedAt,body',
      ],
      parseErrorPrefix: 'Failed to parse gh issue list JSON',
      badShapeReason: 'gh issue list output was not a JSON array.',
    },
    {
      id: 'gh-prs',
      locator: 'GitHub pull requests (gh)',
      fixtureFile: options.ghPrsFile,
      containerKeys: ['pullRequests', 'prs', 'items'],
      rowLimit: GH_LIST_LIMIT,
      limitNoun: 'GitHub pull requests',
      parseRows: parseGhPrsItems,
      precheck: async () => {
        const origin = await checkGhOrigin();
        if (origin.status === 'found') return null;
        if (origin.status === 'error') {
          return {
            id: 'gh-prs',
            locator: 'GitHub pull requests (gh)',
            status: 'unreadable',
            reason: `Could not inspect Git origin remote: ${origin.reason}`,
          };
        }
        return {
          id: 'gh-prs',
          locator: 'GitHub pull requests (gh)',
          status: 'absent',
          reason: 'Project has no GitHub origin remote.',
        };
      },
      command: 'gh',
      args: [
        'pr',
        'list',
        '--state',
        'all',
        '--limit',
        String(GH_LIST_LIMIT),
        '--json',
        'number,title,state,isDraft,mergedAt,mergeCommit,createdAt,updatedAt,closedAt,labels,body',
      ],
      parseErrorPrefix: 'Failed to parse gh pr list JSON',
      badShapeReason: 'gh pr list output was not a JSON array.',
    },
  ];

  for (const spec of trackerSpecs) {
    await ingestTrackerSource(spec);
  }

  // 4. Git commit history
  let gitCommits: readonly GitLogCommit[] = [];
  if (capture.project.kind === 'git' && capture.revision !== null) {
    const gitLogRes = await readGitLog(capture.project.path, capture.revision);
    sources.push(gitLogRes.source);
    gitCommits = gitLogRes.commits;
  } else {
    sources.push({
      id: 'git-log',
      locator: 'git log',
      status: 'absent',
      reason: 'Plain folder capture has no Git commit history.',
    });
  }

  const trackerSources = sources.filter((s) => !NON_TRACKER_SOURCE_IDS.has(s.id));
  const readTrackerSources = trackerSources.filter((s) => s.status === 'read' || s.status === 'partial');
  const anyTrackerIncomplete = trackerSources.some((s) => INCOMPLETE_TRACKER_STATUSES.has(s.status));

  const captureMs = Date.parse(capture.capturedAt);
  const windowStartMs = Number.isFinite(captureMs) ? captureMs - closedDays * 86_400_000 : Number.NaN;

  const entities: SurfaceEntity[] = [];
  const links: SurfaceLink[] = [];
  const unknowns: { readonly question: string; readonly reason: string }[] = [];
  let withheldFieldsCount = 0;
  const withheldLocations: string[] = [];

  const noteWithheld = (location: string, count = 1): void => {
    withheldFieldsCount += count;
    const safeLoc = containsSecret(location) ? 'withheld-ref' : location;
    if (!withheldLocations.includes(safeLoc)) withheldLocations.push(safeLoc);
  };

  let headline: SurfaceRecord['headline'];
  let coverageTotal: number | null;
  let coverageRule: string;

  if (readTrackerSources.length === 0) {
    // Fallback: emit recent Git commits only when no tracker was read.
    if (gitCommits.length > 0) {
      const withinWindow = Number.isFinite(windowStartMs) && Number.isFinite(captureMs)
        ? gitCommits.filter((c) => {
            const ms = Date.parse(c.date);
            return Number.isFinite(ms) && ms >= windowStartMs && ms <= captureMs;
          })
        : [];
      const selected = withinWindow.length > 0
        ? withinWindow.slice(0, GIT_FALLBACK_WINDOW_CAP)
        : gitCommits.slice(0, GIT_FALLBACK_LATEST_CAP);

      const usedIds = new Set<string>();
      for (const commit of selected) {
        let shortId = commit.shortSha;
        if (usedIds.has(`work:git/${shortId}`)) shortId = commit.sha;
        const id = `work:git/${shortId}`;
        usedIds.add(id);
        const sourceRef = `git-log#${commit.shortSha}`;
        const rawTitle = commit.subject || commit.shortSha;
        const { title: safeTitle, titleWithheld } = boundScreenedTitle(rawTitle, sourceRef, () => {
          noteWithheld(sourceRef);
        });
        const safeReason = titleWithheld ? 'unknown' : (commit.subject ? boundScreenedTitle(commit.subject, sourceRef, () => {}).title : 'unknown');
        entities.push({
          id,
          title: safeTitle,
          label: titleWithheld ? 'unknown' : 'observed',
          ...(titleWithheld ? { reason: 'Title withheld by SEC-5 secret screening.' } : {}),
          sources: [sourceRef],
          facts: {
            state: 'closed',
            trackerState: 'git-commit',
            reason: safeReason,
            waitsOn: 'unknown',
            opened: commit.date,
            changed: commit.date,
            closed: commit.date,
            inRevision: 'yes',
            cost: 'unknown',
            verified: 'unknown',
            commits: [commit.sha],
          },
        });
      }

      if (gitCommits.length > selected.length) {
        leftOut.push({
          what: `${gitCommits.length - selected.length} earlier commits in recent log`,
          why: `Outside the ${closedDays}-day commit fallback cap (up to ${GIT_FALLBACK_WINDOW_CAP} recent commits).`,
        });
      }
      coverageRule = `Git-commit fallback (up to ${GIT_FALLBACK_WINDOW_CAP} commits within ${closedDays} days or latest ${GIT_FALLBACK_LATEST_CAP}) because no issue tracker was read.`;
      coverageTotal = null;
      headline = {
        text: `No issue tracker was read; showing ${entities.length} recent Git commit(s) only. Open work and blockers are unknown.`,
        label: 'unknown',
        reason: 'Beads, GitHub issues, and GitHub pull requests were all absent, unreadable, withheld, or not attempted.',
      };
    } else {
      coverageRule = 'No issue tracker or Git history was read.';
      coverageTotal = null;
      headline = {
        text: 'Work in progress is unknown because no issue tracker or Git commit history was read.',
        label: 'unknown',
        reason: 'All configured tracker sources and Git commit history were absent, unreadable, withheld, or not attempted.',
      };
    }

    unknowns.push({
      question: 'What open work, blockers, or planned items exist outside Git commit history?',
      reason: 'No issue tracker (Beads, GitHub issues, or GitHub pull requests) was read in this run.',
    });
  } else {
    // Resolve initial states across all parsed tracker items.
    for (let i = 0; i < allItems.length; i += 1) {
      allItems[i]!.state = initialWorkState(allItems[i]!);
    }

    const byEntityId = new Map<string, ParsedTrackerItem>();
    const beadsByNative = new Map<string, ParsedTrackerItem>();
    const ghIssueByNative = new Map<string, ParsedTrackerItem>();
    const ghPrByNative = new Map<string, ParsedTrackerItem>();
    for (let i = 0; i < allItems.length; i += 1) {
      const item = allItems[i]!;
      byEntityId.set(item.id, item);
      if (item.tracker === 'beads') beadsByNative.set(item.lookupNativeId, item);
      else if (item.tracker === 'gh-issues') ghIssueByNative.set(item.lookupNativeId, item);
      else if (item.tracker === 'gh-prs') ghPrByNative.set(item.lookupNativeId, item);
    }

    // Resolve explicit recorded `requires` edges across all parsed items, and track missing targets per item.
    const resolvedRequires = new Map<string, string[]>();
    const unresolvedMissingByItem = new Map<string, number>();
    for (let i = 0; i < allItems.length; i += 1) {
      const item = allItems[i]!;
      const targets: string[] = [];
      const seen = new Set<string>();
      let missingCount = 0;
      for (const req of item.rawRequiresRefs) {
        let targetItem: ParsedTrackerItem | undefined;
        if (req.kind === 'beads') {
          targetItem = beadsByNative.get(req.target);
        } else {
          targetItem = ghIssueByNative.get(req.target) ?? ghPrByNative.get(req.target);
        }
        if (targetItem === undefined) {
          if (!(req.target === item.lookupNativeId && ((req.kind === 'beads') === (item.tracker === 'beads')))) {
            missingCount += 1;
          }
          continue;
        }
        if (targetItem.id === item.id || seen.has(targetItem.id)) continue;
        seen.add(targetItem.id);
        targets.push(targetItem.id);
      }
      targets.sort();
      resolvedRequires.set(item.id, targets);
      if (missingCount > 0) {
        unresolvedMissingByItem.set(item.id, missingCount);
      }
    }

    // Unify blocked & unknown readiness state:
    // - Promote ANY open item (including active / in_progress / review / open PRs) with a known-open
    //   `requires` prerequisite to `'blocked'` while preserving raw `trackerState` faithfully.
    // - Otherwise, if an open item has one or more unresolved `requires` targets (missing from captured
    //   tracker data so open vs closed status is unknown) and is not already blocked, set state to `'unknown'`.
    for (let i = 0; i < allItems.length; i += 1) {
      const item = allItems[i]!;
      if (!isOpenWorkState(item.state)) continue;
      const reqs = resolvedRequires.get(item.id) ?? [];
      const hasOpenPrereq = reqs.some((targetId) => {
        const target = byEntityId.get(targetId);
        return target !== undefined && isOpenWorkState(target.state);
      });
      if (hasOpenPrereq) {
        item.state = 'blocked';
      } else if (item.state !== 'blocked' && unresolvedMissingByItem.has(item.id)) {
        item.state = 'unknown';
      }
    }

    // Filter to all non-closed items + closed items strictly within `[captureMs - closedDays, captureMs]`
    // using `item.closed` ONLY (never substituting `updated_at` when closure date is missing).
    const includedItems: ParsedTrackerItem[] = [];
    let earlierClosedCount = 0;
    let futureClosedCount = 0;
    let undatedClosedCount = 0;
    for (let i = 0; i < allItems.length; i += 1) {
      const item = allItems[i]!;
      if (item.state !== 'closed') {
        includedItems.push(item);
        continue;
      }
      if (item.closed === 'unknown') {
        undatedClosedCount += 1;
        continue;
      }
      const ms = Date.parse(item.closed);
      if (!Number.isFinite(ms)) {
        undatedClosedCount += 1;
        continue;
      }
      if (Number.isFinite(windowStartMs) && ms < windowStartMs) {
        earlierClosedCount += 1;
        continue;
      }
      if (Number.isFinite(captureMs) && ms > captureMs) {
        futureClosedCount += 1;
        continue;
      }
      includedItems.push(item);
    }

    if (earlierClosedCount > 0) {
      leftOut.push({
        what: `${earlierClosedCount} closed items`,
        why: `Closed more than ${closedDays} days before capture.`,
      });
    }
    if (futureClosedCount > 0) {
      leftOut.push({
        what: `${futureClosedCount} closed item(s) dated after capture`,
        why: `Closed timestamp is after capture.capturedAt (outside the ${closedDays}-day window before capture).`,
      });
    }
    if (undatedClosedCount > 0) {
      leftOut.push({
        what: `${undatedClosedCount} undated closed item(s)`,
        why: `Closed with no recorded closure date; membership in the ${closedDays}-day window before capture could not be verified.`,
      });
    }

    // Stable deterministic ordering: open before deferred before closed, then by id.
    const stateBucket = (s: WorkState): number => (s === 'closed' ? 2 : s === 'deferred' ? 1 : 0);
    includedItems.sort((a, b) => {
      const bucketDiff = stateBucket(a.state) - stateBucket(b.state);
      if (bucketDiff !== 0) return bucketDiff;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });

    // Check shallow status once + memoized Git commit existence & ancestry checks.
    let isShallow: boolean | null = null;
    if (capture.project.kind === 'git' && capture.revision !== null) {
      const shallowRes = await runGit(capture.project.path, ['rev-parse', '--is-shallow-repository'], 10_000);
      if (shallowRes.code === 0) {
        const out = shallowRes.stdout.trim().toLowerCase();
        if (out === 'true') isShallow = true;
        else if (out === 'false') isShallow = false;
      }
    }

    const existsCache = new Map<string, 'exists' | 'missing' | 'error'>();
    const ancestorCache = new Map<string, 'yes' | 'no' | 'error'>();
    const gitLogShaSet = new Set(gitCommits.map((c) => c.sha));

    const checkCommitExists = async (sha: string): Promise<'exists' | 'missing' | 'error'> => {
      const cached = existsCache.get(sha);
      if (cached !== undefined) return cached;
      if (gitLogShaSet.has(sha)) {
        existsCache.set(sha, 'exists');
        return 'exists';
      }
      const res = await runGit(capture.project.path, ['cat-file', '-e', `${sha}^{commit}`], 10_000);
      const outcome: 'exists' | 'missing' | 'error' =
        res.code === 0 ? 'exists' : res.code === 1 || res.code === 128 ? 'missing' : 'error';
      existsCache.set(sha, outcome);
      return outcome;
    };

    const checkIsAncestor = async (sha: string): Promise<'yes' | 'no' | 'error'> => {
      const cached = ancestorCache.get(sha);
      if (cached !== undefined) return cached;
      if (gitLogShaSet.has(sha)) {
        ancestorCache.set(sha, 'yes');
        return 'yes';
      }
      if (capture.revision === null) return 'error';
      const res = await runGit(capture.project.path, ['merge-base', '--is-ancestor', sha, capture.revision], 10_000);
      const outcome: 'yes' | 'no' | 'error' = res.code === 0 ? 'yes' : res.code === 1 ? 'no' : 'error';
      ancestorCache.set(sha, outcome);
      return outcome;
    };

    // Pre-index git-log landing commits ONCE in O(commits) instead of scanning per item.
    const gitLandingIndex = indexLandingCommitsByNativeId(gitCommits);

    for (let i = 0; i < includedItems.length; i += 1) {
      const item = includedItems[i]!;
      if (item.withheldCount > 0) {
        noteWithheld(item.sourceRef, item.withheldCount);
      }

      // Collect authoritative landing commits only:
      // 1. PR mergeCommit.oid / closed-item close_reason cue SHAs
      // 2. Explicit closing/landing git-log subjects from the pre-indexed map
      const authoritativeShas: string[] = [...item.authoritativeShas];
      if (!item.idWithheld) {
        const lookupId =
          item.lookupNativeId.length <= MAX_COMMIT_SUBJECT_LEN ? item.lookupNativeId : item.nativeId;
        for (const sha of lookupLandingShas(gitLandingIndex, item.tracker, lookupId)) {
          if (!authoritativeShas.includes(sha)) authoritativeShas.push(sha);
        }
      }

      let inRevision: InRevisionState;
      const resolvedShas: string[] = [];
      if (capture.project.kind !== 'git' || capture.revision === null) {
        inRevision = 'unknown';
      } else if (authoritativeShas.length === 0) {
        inRevision = item.state !== 'closed' ? 'none yet' : 'unknown';
      } else {
        let anyNonAncestor = false;
        let anyUnknown = false;
        for (const sha of authoritativeShas) {
          const exists = await checkCommitExists(sha);
          if (exists === 'exists') {
            resolvedShas.push(sha);
            const anc = await checkIsAncestor(sha);
            if (anc === 'no') {
              // Shallow repositories cannot confirm negative ancestry even when both objects exist.
              if (isShallow === false) anyNonAncestor = true;
              else anyUnknown = true;
            } else if (anc === 'error') {
              anyUnknown = true;
            }
          } else if (exists === 'missing') {
            if (FULL_COMMIT_SHA_RE.test(sha) && isShallow === false) {
              anyNonAncestor = true;
            } else {
              anyUnknown = true;
            }
          } else {
            anyUnknown = true;
          }
        }
        if (anyNonAncestor) inRevision = 'no';
        else if (anyUnknown) inRevision = 'unknown';
        else if (resolvedShas.length > 0) inRevision = 'yes';
        else inRevision = item.state !== 'closed' ? 'none yet' : 'unknown';
      }

      const facts: Record<string, unknown> = {
        state: item.state,
        trackerState: item.rawStatus,
        reason: item.reason,
        waitsOn: item.waitsOn,
        opened: item.opened,
        changed: item.changed,
        closed: item.closed,
        inRevision,
        cost: 'unknown',
        verified: 'unknown',
      };
      if (item.labels.length > 0) facts['labels'] = item.labels;
      if (resolvedShas.length > 0) facts['commits'] = resolvedShas;

      entities.push({
        id: item.id,
        title: item.title,
        label: item.titleWithheld ? 'unknown' : 'observed',
        ...(item.titleWithheld ? { reason: 'Title withheld by SEC-5 secret screening.' } : {}),
        sources: [item.sourceRef],
        facts,
      });
    }

    // Emit recorded `requires` links where both ends are included in entities, and disclose unresolved targets.
    const includedSet = new Set(entities.map((e) => e.id));
    const unresolvedMissingTargets = new Set<string>();
    const unresolvedOpenRequiresTargets = new Set<string>();
    const unresolvedExcludedTargets = new Set<string>();
    const formatUnresolvedTarget = (req: { readonly kind: 'beads' | 'gh'; readonly target: string }): string => {
      if (req.kind === 'gh') {
        const bounded = boundTrackerIdSegment(req.target, req.target);
        return containsSecret(bounded) ? '#withheld' : `#${bounded}`;
      }
      const check = screenPublishedId(req.target, 'withheld-');
      if (check.withheld) return check.id;
      return boundTrackerIdSegment(encodeContractSegment(req.target), req.target);
    };
    for (let i = 0; i < includedItems.length; i += 1) {
      const item = includedItems[i]!;
      for (const req of item.rawRequiresRefs) {
        const targetItem =
          req.kind === 'beads'
            ? beadsByNative.get(req.target)
            : (ghIssueByNative.get(req.target) ?? ghPrByNative.get(req.target));
        if (targetItem === undefined) {
          if (req.target === item.lookupNativeId && ((req.kind === 'beads') === (item.tracker === 'beads'))) continue;
          const formatted = formatUnresolvedTarget(req);
          unresolvedMissingTargets.add(formatted);
          if (isOpenWorkState(item.state)) {
            unresolvedOpenRequiresTargets.add(formatted);
          }
        } else if (targetItem.id !== item.id && !includedSet.has(targetItem.id)) {
          unresolvedExcludedTargets.add(formatUnresolvedTarget(req));
        }
      }
      for (const targetId of resolvedRequires.get(item.id) ?? []) {
        if (!includedSet.has(targetId)) continue;
        links.push({
          from: item.id,
          relation: 'requires',
          to: targetId,
          label: 'observed',
          sources: [item.sourceRef],
        });
      }
    }
    links.sort(compareLinks);

    const allUnresolved = [...new Set([...unresolvedMissingTargets, ...unresolvedExcludedTargets])].sort();
    if (allUnresolved.length > 0) {
      const sample = allUnresolved.slice(0, 10).join(', ');
      const more = allUnresolved.length > 10 ? `, and ${allUnresolved.length - 10} more` : '';
      const detailParts: string[] = [];
      if (unresolvedMissingTargets.size > 0) {
        detailParts.push(`${unresolvedMissingTargets.size} not found in captured tracker data`);
      }
      if (unresolvedExcludedTargets.size > 0) {
        detailParts.push(`${unresolvedExcludedTargets.size} outside the captured entity window`);
      }
      unknowns.push({
        question: 'What is the status of recorded blocking dependencies targeting uncaptured items?',
        reason: `${allUnresolved.length} recorded requires target(s) were not present among the captured entities (${detailParts.join('; ')}: ${sample}${more}), so those dependency edges were not linked.`,
      });
    }

    if (
      gitCommits.length >= GIT_LOG_LIMIT &&
      entities.some((e) => unwrapFact(e.facts['inRevision']) === 'none yet')
    ) {
      unknowns.push({
        question: 'Were any older landing commits missed beyond the Git log scan window?',
        reason: `Git landing-commit lookup searched the ${GIT_LOG_LIMIT} most recent commits on HEAD; older landing commits may appear as 'none yet'.`,
      });
    }

    coverageTotal = anyTrackerIncomplete ? null : allItems.length;
    coverageRule = `all non-closed items, and closed items closed within ${closedDays} days before capture`;

    const metrics = computeOpenDependencyMetrics(entities, links);
    const openCount = metrics.openIds.length;
    const blockedCount = entities.filter((e) => unwrapFact(e.facts['state']) === 'blocked').length;
    const deferredCount = entities.filter((e) => unwrapFact(e.facts['state']) === 'deferred').length;
    const closedShownCount = entities.filter((e) => unwrapFact(e.facts['state']) === 'closed').length;
    const readIds = readTrackerSources.map((s) => s.id);

    const completeOpenWorkEvidence =
      !anyTrackerIncomplete && trackerSources.some((s) => s.status === 'read');
    const incompleteDesc = trackerSources
      .filter((s) => INCOMPLETE_TRACKER_STATUSES.has(s.status))
      .map((s) => `${s.id} (${s.status})`)
      .join(', ');

    if (!completeOpenWorkEvidence) {
      const incompleteDetail = incompleteDesc.length > 0 ? incompleteDesc : 'incomplete tracker coverage';
      headline = {
        text:
          openCount > 0
            ? `Open-work total is unknown (${openCount} open item(s) read so far; ${incompleteDetail}).`
            : `Open-work total is unknown (no open items in read sources; ${incompleteDetail}).`,
        label: 'unknown',
        reason:
          incompleteDesc.length > 0
            ? `Incomplete tracker coverage (${incompleteDesc}); additional open work items may exist.`
            : 'Incomplete tracker coverage; no complete open-work tracker source was read in full.',
      };
    } else if (openCount > 0) {
      if (unresolvedOpenRequiresTargets.size > 0) {
        headline = {
          text: `Open-work readiness is unknown (${openCount} open item(s); ${unresolvedOpenRequiresTargets.size} unresolved blocking dependency target(s)).`,
          label: 'unknown',
          reason: 'Unresolved blocking dependency targets prevent determining blocked vs ready counts.',
        };
      } else if (metrics.topBottleneckId !== null) {
        const topEntity = entities.find((e) => e.id === metrics.topBottleneckId)!;
        const clears = metrics.clearsCount.get(metrics.topBottleneckId) ?? 0;
        headline = {
          text: `${openCount} open item(s) (${blockedCount} blocked); top bottleneck is ${topEntity.id} ("${topEntity.title}"), clearing ${clears} open dependent(s).`,
          label: 'observed',
          sources: readIds,
        };
      } else {
        headline = {
          text: `${openCount} open item(s) (${blockedCount} blocked); no recorded open blocking dependencies.`,
          label: 'observed',
          sources: readIds,
        };
      }
    } else {
      headline = {
        text: `0 open items (${deferredCount} deferred, ${closedShownCount} recently closed).`,
        label: 'observed',
        sources: readIds,
      };
    }

    for (const src of trackerSources) {
      if (INCOMPLETE_TRACKER_STATUSES.has(src.status)) {
        unknowns.push({
          question: `What work items in ${src.id} were not read completely?`,
          reason: src.reason ?? `Tracker source ${src.id} had status ${src.status}.`,
        });
      }
    }
  }

  // Final SEC-5 check on headline text and withholding disclosure.
  if (containsSecret(headline.text)) {
    noteWithheld('headline');
    headline = {
      text: 'Work summary withheld by SEC-5 secret screening.',
      label: 'unknown',
      reason: 'A secret pattern was detected in headline source text.',
    };
  }
  if (withheldFieldsCount > 0) {
    const sample = withheldLocations.slice(0, 5).join(', ');
    const more = withheldLocations.length > 5 ? `, and ${withheldLocations.length - 5} more` : '';
    sources.push({
      id: 'sec5-screening',
      locator: 'SEC-5 secret screening',
      status: 'withheld',
      reason: `Withheld ${withheldFieldsCount} field(s) matching SEC-5 secret detectors (${sample}${more}).`,
    });
    unknowns.push({
      question: 'What content was withheld from tracker or commit text?',
      reason: `${withheldFieldsCount} tracker or commit field(s) matched SEC-5 secret detectors and were withheld without emitting secret values.`,
    });
  }

  // Always disclose unknown cost and verification evidence.
  unknowns.push({
    question: 'What did this work cost?',
    reason: 'No usage, token, or time-tracking records were read by the Trajectory adapter.',
  });
  unknowns.push({
    question: 'Which closed or merged work items met their declared goals?',
    reason: 'Closed and merged tracker states describe activity, not verified goal achievement.',
  });

  const rawRecord: SurfaceRecord = {
    contract: SITE_CONTRACT_VERSION,
    surface: 'trajectory',
    revision: capture.revision,
    captureId: capture.captureId,
    headline,
    sources,
    coverage: {
      shown: entities.length,
      total: coverageTotal,
      rule: coverageRule,
      ...(leftOut.length > 0 ? { leftOut } : {}),
    },
    entities,
    links,
    disagreements,
    unknowns,
  };

  // Final defense-in-depth SEC-5 sweep before validation and atomic write.
  const { record } = screenSurfaceRecord(rawRecord);

  const validated = validateSurfaceRecord(record, 'trajectory');
  if (!validated.ok) {
    return {
      ok: false,
      exitCode: 1,
      error: `generated trajectory.json failed contract validation: ${validated.errors.join('; ')}`,
    };
  }

  const dataPath = path.join(outReal, 'data', 'trajectory.json');
  writeSiteJsonAtomic(outReal, 'data/trajectory.json', validated.value);
  return {
    ok: true,
    outDir: outReal,
    dataPath,
    record: validated.value,
  };
}

function workLabelsFromEntity(entity: SurfaceEntity): readonly string[] {
  const raw = entity.facts['labels'];
  if (!Array.isArray(raw)) return [];
  return raw.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0);
}

/** Return ONLY authoritative recorded commits (never body-cited SHAs from `facts.reason`). */
function workCommitsFromEntity(entity: SurfaceEntity): readonly string[] {
  const shas: string[] = [];
  if (entity.id.startsWith('work:git/')) {
    const idSha = entity.id.slice('work:git/'.length);
    if (HEX_SHA_RE.test(idSha)) shas.push(idSha.toLowerCase());
  }
  const raw = entity.facts['commits'];
  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (typeof entry === 'string' && HEX_SHA_RE.test(entry.trim())) {
        const lower = entry.trim().toLowerCase();
        if (!shas.includes(lower)) shas.push(lower);
      }
    }
  }
  return shas;
}

function parseNativeIdFromWorkId(workId: string): { readonly tracker: 'beads' | 'gh-issues' | 'gh-prs'; readonly nativeId: string } | null {
  if (workId.startsWith('work:bd/')) {
    const raw = workId.slice('work:bd/'.length);
    if (raw.startsWith('withheld-')) return null;
    try {
      return { tracker: 'beads', nativeId: decodeURIComponent(raw) };
    } catch {
      return { tracker: 'beads', nativeId: raw };
    }
  }
  if (workId.startsWith('work:gh/pr-')) {
    const num = workId.slice('work:gh/pr-'.length);
    if (/^\d+$/u.test(num)) return { tracker: 'gh-prs', nativeId: num };
  } else if (workId.startsWith('work:gh/')) {
    const num = workId.slice('work:gh/'.length);
    if (/^\d+$/u.test(num)) return { tracker: 'gh-issues', nativeId: num };
  }
  return null;
}

function buildGoalExplicitTokens(
  goal: SurfaceEntity,
  goalSourceLocators: ReadonlyMap<string, string>,
): {
  readonly fullId: string;
  readonly slug: string;
  readonly isCapability: boolean;
  readonly declaredIds: readonly string[];
  readonly specPaths: readonly string[];
} {
  const fullId = goal.id;
  const slug = goal.id.startsWith('goal:') ? goal.id.slice('goal:'.length) : goal.id;
  const isCapability = unwrapFact(goal.facts['kind']) === 'capability';
  const declaredSet = new Set<string>();
  // Extract declared IDs strictly from `facts.declaredId`, explicit start-of-title identifier prefix, or `goal.id` slug.
  const factDeclared = unwrapFact(goal.facts['declaredId']);
  if (typeof factDeclared === 'string') {
    const trimmed = factDeclared.trim();
    if (DECLARED_ID_EXACT_RE.test(trimmed) && !isTechnicalStandardToken(trimmed)) {
      declaredSet.add(trimmed);
    }
  }
  const titlePrefixMatch = DECLARED_ID_PREFIX_RE.exec(goal.title.trim());
  if (titlePrefixMatch !== null) {
    const token = titlePrefixMatch[1]!;
    if (!isTechnicalStandardToken(token)) declaredSet.add(token);
  }
  if (/^[a-z][a-z0-9]{1,7}(?:-[a-z0-9]{1,6})?-\d+[a-z0-9.-]*$/u.test(slug)) {
    const upper = slug.toUpperCase();
    if (!isTechnicalStandardToken(upper)) declaredSet.add(upper);
  }
  const specSet = new Set<string>();
  for (const ref of goal.sources ?? []) {
    const base = ref.split('#')[0] ?? '';
    const locator = goalSourceLocators.get(base);
    if (locator !== undefined) {
      const m = /(openspec\/specs\/[A-Za-z0-9._-]+)/u.exec(locator);
      if (m !== null) specSet.add(m[1]!);
    }
  }
  return {
    fullId,
    slug,
    isCapability,
    declaredIds: [...declaredSet],
    specPaths: [...specSet],
  };
}

interface CompiledGoalMatchers {
  readonly fullId: string;
  readonly fullIdLower: string;
  readonly declaredIds: readonly string[];
  readonly fullRe: RegExp;
  readonly declaredRes: readonly { readonly id: string; readonly re: RegExp }[];
  readonly specRes: readonly RegExp[];
  readonly slugRe: RegExp | null;
}

function compileGoalMatchers(
  tokens: ReturnType<typeof buildGoalExplicitTokens>,
): CompiledGoalMatchers {
  return {
    fullId: tokens.fullId,
    fullIdLower: tokens.fullId.toLowerCase(),
    declaredIds: tokens.declaredIds,
    fullRe: new RegExp(`(?<![A-Za-z0-9_:/-])${escapeRegExp(tokens.fullId)}(?![A-Za-z0-9_-]|\\.[A-Za-z0-9_-])`, 'giu'),
    declaredRes: tokens.declaredIds.map((declared) => ({
      id: declared,
      re: new RegExp(`(?<![A-Za-z0-9_-])${escapeRegExp(declared)}(?![A-Za-z0-9_-])`, 'gu'),
    })),
    specRes: tokens.specPaths.map(
      (specPath) => new RegExp(`(?<![A-Za-z0-9_/-])${escapeRegExp(specPath)}(?![A-Za-z0-9_-]|\\.[A-Za-z0-9_-])`, 'giu'),
    ),
    slugRe:
      tokens.slug.length >= 3
        ? new RegExp(`(?<![A-Za-z0-9_-])${escapeRegExp(tokens.slug)}(?![A-Za-z0-9_-])`, 'giu')
        : null,
  };
}

/** O(clause.length) single-pass classifier rejecting interrogative, illustrative, uncertain/prospective, contrary, negated-verb, or un-repaired violation clauses (Rule 3). */
function isClauseRejectedForServes(clause: string): boolean {
  if (clause.includes('?')) return true;
  if (SERVES_ILLUSTRATIVE_RE.test(clause)) return true;
  if (SERVES_UNCERTAIN_OR_PROSPECTIVE_RE.test(clause)) return true;
  if (SERVES_CONTRARY_RE.test(clause)) return true;
  if (SERVES_NEGATED_VERB_RE.test(clause)) return true;
  if (SERVES_VIOLATE_RE.test(clause) && !SERVES_REPAIR_BEFORE_VIOLATE_RE.test(clause)) return true;
  return false;
}

function hasPositiveMatchInDirectiveClause(clause: string, re: RegExp): boolean {
  re.lastIndex = 0;
  let match = re.exec(clause);
  while (match !== null) {
    const prefixBefore = clause.slice(Math.max(0, match.index - 48), match.index);
    const endIdx = match.index + match[0].length;
    const suffixWindow = clause.slice(endIdx, Math.min(clause.length, endIdx + SERVES_SUFFIX_WINDOW));
    if (
      !SERVES_DIRECTIVE_PRE_TOKEN_NEGATION_RE.test(prefixBefore) &&
      !NEGATIVE_SERVES_SUFFIX_RE.test(suffixWindow) &&
      !SERVES_DECLARED_PREFIX_OPPOSITION_RE.test(suffixWindow)
    ) {
      return true;
    }
    match = re.exec(clause);
  }
  return false;
}

function hasPositiveDirectiveMatch(clauses: readonly string[], re: RegExp): boolean {
  for (let i = 0; i < clauses.length; i += 1) {
    if (hasPositiveMatchInDirectiveClause(clauses[i]!, re)) return true;
  }
  return false;
}

function hasPositiveMatchInSurvivingClause(clause: string, re: RegExp): boolean {
  re.lastIndex = 0;
  let match = re.exec(clause);
  while (match !== null) {
    const prefixBefore = clause.slice(Math.max(0, match.index - 24), match.index);
    const endIdx = match.index + match[0].length;
    const suffixWindow = clause.slice(endIdx, Math.min(clause.length, endIdx + SERVES_SUFFIX_WINDOW));
    if (!SERVES_DIRECTIVE_PRE_TOKEN_NEGATION_RE.test(prefixBefore) && !NEGATIVE_SERVES_SUFFIX_RE.test(suffixWindow)) {
      return true;
    }
    match = re.exec(clause);
  }
  return false;
}

function hasPositiveMatch(clauses: readonly string[], re: RegExp): boolean {
  for (let i = 0; i < clauses.length; i += 1) {
    if (hasPositiveMatchInSurvivingClause(clauses[i]!, re)) return true;
  }
  return false;
}

function isExplicitDeclaredIdCitationInClause(clause: string, matchIdx: number, endIdx: number): boolean {
  const beforeFull = clause.slice(0, matchIdx);
  const beforeTrimmed = beforeFull.trim();
  const afterWindow = clause.slice(endIdx, Math.min(clause.length, endIdx + SERVES_SUFFIX_WINDOW));
  // 1. `<DECLARED_ID>: ...` or `<DECLARED_ID> — ...` at clause start (excluding direct opposition).
  if (
    beforeTrimmed.length === 0 &&
    SERVES_DECLARED_COLON_AFTER_RE.test(afterWindow) &&
    !SERVES_DECLARED_PREFIX_OPPOSITION_RE.test(afterWindow)
  ) {
    return true;
  }
  // 2. Parenthetical or bracketed tag: `(<DECLARED_ID>)` or `[<DECLARED_ID>]`.
  const afterTrimStart = afterWindow.trimStart();
  if (
    (beforeTrimmed.endsWith('(') && afterTrimStart.startsWith(')')) ||
    (beforeTrimmed.endsWith('[') && afterTrimStart.startsWith(']'))
  ) {
    return true;
  }
  // 3. Preceded in a fixed 80-char window by an explicit affirmative goal verb or repair-of-violation phrase.
  const prefixWindow = clause.slice(Math.max(0, matchIdx - SERVES_PREFIX_WINDOW), matchIdx);
  if (SERVES_AFFIRMATIVE_VERB_RE.test(prefixWindow)) return true;
  if (SERVES_REPAIR_BEFORE_VIOLATE_RE.test(prefixWindow)) return true;
  return false;
}

type GoalCitationClassification =
  | { readonly label: 'observed' }
  | { readonly label: 'inferred'; readonly declaredId: string }
  | null;

function classifyWorkGoalCitation(
  directiveClauses: readonly string[],
  rawProseClauses: readonly string[],
  survivingProseClauses: readonly string[],
  labels: readonly string[],
  matchers: CompiledGoalMatchers,
): GoalCitationClassification {
  // Rule 1a — Observed: structured label (`goal:<slug>` or exact declared goal ID).
  for (let i = 0; i < labels.length; i += 1) {
    const lbl = labels[i]!;
    if (lbl.toLowerCase() === matchers.fullIdLower) return { label: 'observed' };
    if (matchers.declaredIds.includes(lbl)) return { label: 'observed' };
  }

  // Rule 1b — Observed: explicit directive line (`^(?:serves|implements|advances|satisfies|goal): ...`),
  // WITHOUT running the contrary-word filter over rationale text after the goal token.
  if (directiveClauses.length > 0) {
    if (hasPositiveDirectiveMatch(directiveClauses, matchers.fullRe)) return { label: 'observed' };
    for (let i = 0; i < matchers.declaredRes.length; i += 1) {
      if (hasPositiveDirectiveMatch(directiveClauses, matchers.declaredRes[i]!.re)) return { label: 'observed' };
    }
    for (let i = 0; i < matchers.specRes.length; i += 1) {
      if (hasPositiveDirectiveMatch(directiveClauses, matchers.specRes[i]!)) return { label: 'observed' };
    }
    if (matchers.slugRe !== null && hasPositiveDirectiveMatch(directiveClauses, matchers.slugRe)) {
      return { label: 'observed' };
    }
  }

  // Rule 2 — Observed: explicit `"<DECLARED_ID>: ..."` / `"<DECLARED_ID> - ..."` title/clause prefix
  // (does NOT reject implementation actions like "replace zero placeholder" or "do not render unknown";
  // rejects only interrogative, illustrative, or direct opposition immediately after the separator).
  for (let d = 0; d < matchers.declaredRes.length; d += 1) {
    const { re } = matchers.declaredRes[d]!;
    for (let c = 0; c < rawProseClauses.length; c += 1) {
      const clause = rawProseClauses[c]!;
      if (clause.includes('?') || SERVES_ILLUSTRATIVE_RE.test(clause)) continue;
      re.lastIndex = 0;
      const match = re.exec(clause);
      if (match === null) continue;
      if (clause.slice(0, match.index).trim().length !== 0) continue;
      const endIdx = match.index + match[0].length;
      const afterWindow = clause.slice(endIdx, Math.min(clause.length, endIdx + SERVES_SUFFIX_WINDOW));
      if (
        SERVES_DECLARED_COLON_AFTER_RE.test(afterWindow) &&
        !SERVES_DECLARED_PREFIX_OPPOSITION_RE.test(afterWindow) &&
        !NEGATIVE_SERVES_SUFFIX_RE.test(afterWindow)
      ) {
        return { label: 'observed' };
      }
    }
  }

  // Rule 3 — Other titles & prose (must survive interrogative, uncertainty/prospective, contrary, and violation filters).
  // 3a. Observed: explicit `goal:<slug>` or `openspec/specs/<name>` in a surviving clause.
  if (hasPositiveMatch(survivingProseClauses, matchers.fullRe)) return { label: 'observed' };
  for (let i = 0; i < matchers.specRes.length; i += 1) {
    if (hasPositiveMatch(survivingProseClauses, matchers.specRes[i]!)) return { label: 'observed' };
  }

  // 3b. Declared ID in a surviving clause:
  //    - `observed` when tagged `(<ID>)`/`[<ID>]` or preceded by an affirmative goal verb / repair-of-violation;
  //    - `inferred` when purely a bare positive prose mention (caller restricts inferred links to non-closed work items).
  let bareDeclaredMention: string | null = null;
  for (let d = 0; d < matchers.declaredRes.length; d += 1) {
    const { id: declaredId, re } = matchers.declaredRes[d]!;
    for (let c = 0; c < survivingProseClauses.length; c += 1) {
      const clause = survivingProseClauses[c]!;
      re.lastIndex = 0;
      let match = re.exec(clause);
      while (match !== null) {
        const prefixBefore = clause.slice(Math.max(0, match.index - 24), match.index);
        const endIdx = match.index + match[0].length;
        const suffixWindow = clause.slice(endIdx, Math.min(clause.length, endIdx + SERVES_SUFFIX_WINDOW));
        if (!SERVES_DIRECTIVE_PRE_TOKEN_NEGATION_RE.test(prefixBefore) && !NEGATIVE_SERVES_SUFFIX_RE.test(suffixWindow)) {
          if (isExplicitDeclaredIdCitationInClause(clause, match.index, endIdx)) {
            return { label: 'observed' };
          }
          if (bareDeclaredMention === null) {
            bareDeclaredMention = declaredId;
          }
        }
        match = re.exec(clause);
      }
    }
  }

  if (bareDeclaredMention !== null) {
    return { label: 'inferred', declaredId: bareDeclaredMention };
  }
  return null;
}

function textMentionsPartPath(text: string, partPath: string): boolean {
  if (partPath === '.' || partPath.length < 2) return false;
  const escaped = escapeRegExp(partPath);
  if (partPath.includes('/')) {
    const re = new RegExp(`(?<![A-Za-z0-9_/-])${escaped}(?![A-Za-z0-9_-]|\\.[A-Za-z0-9_-])`, 'u');
    return re.test(text);
  }
  // For single-segment paths, require at least 3 chars; generic names (`docs`, `src`, `api`, ...)
  // require a trailing path separator (`docs/...`, `src/...`) so casual prose never creates false touches.
  if (partPath.length < 3) return false;
  if (GENERIC_SINGLE_SEGMENT_PARTS.has(partPath.toLowerCase())) {
    const re = new RegExp(`(?<![A-Za-z0-9_/-])${escaped}/`, 'u');
    return re.test(text);
  }
  const re = new RegExp(`(?<![A-Za-z0-9_/-])${escaped}(?:/|(?![A-Za-z0-9_-]|\\.[A-Za-z0-9_-]))`, 'u');
  return re.test(text);
}

/**
 * Link Trajectory work items to active Polaris goals (`serves`) and Orrery parts (`touches`).
 * Preserves existing internal `requires` links and replaces any prior `serves`/`touches` links idempotently.
 * Parallel order-independent with `orrery link`: never bridges through `orrery.json` `realizes` links.
 */
export async function linkTrajectory(projectPath: string, outDir: string): Promise<LinkTrajectoryResult> {
  const loaded = loadValidatedSiteCapture(outDir, projectPath);
  if (!loaded.ok) return loaded;
  const { outReal, capture } = loaded;

  const dataPath = path.join(outReal, 'data', 'trajectory.json');
  const loadedTraj = readValidatedSurfaceRecord(outReal, 'trajectory', capture);
  if (loadedTraj.status !== 'ok') {
    return { ok: false, exitCode: 2, error: loadedTraj.reason };
  }
  const trajectory = loadedTraj.record;

  const goalsState = readSiblingSurface(outReal, 'polaris', capture);
  const partsState = readSiblingSurface(outReal, 'orrery', capture);
  const goalsSurface = goalsState.record;
  const partsSurface = partsState.record;

  const entityIds = new Set(trajectory.entities.map((e) => e.id));
  const preservedRequiresLinks = trajectory.links.filter(
    (link) => link.relation === 'requires' && entityIds.has(link.from) && entityIds.has(link.to),
  );

  const sources: SurfaceSource[] = [...trajectory.sources];
  const fallbackSources = sources
    .filter((s) => s.status === 'read' || s.status === 'partial')
    .map((s) => s.id);
  const sourcesForEntity = (entity: SurfaceEntity): readonly string[] => {
    if (entity.sources !== undefined && entity.sources.length > 0) return entity.sources;
    return fallbackSources.length > 0 ? [fallbackSources[0]!] : [];
  };

  // --- 1. `touches` (work -> part) ---
  const touchesLinks: SurfaceLink[] = [];
  const touchesKeySet = new Set<string>();
  let linkWithheldCount = 0;

  if (partsSurface !== null && partsSurface.entities.length > 0) {
    const partById = new Map<string, SurfaceEntity>(partsSurface.entities.map((part) => [part.id, part]));
    const partEntries = partsSurface.entities
      .filter((part) => part.id.startsWith('part:') && !part.id.startsWith('part:withheld-'))
      .map((part) => {
        const rawRel = part.id.slice('part:'.length);
        let decodedRel = rawRel;
        try {
          decodedRel = decodeURIComponent(rawRel);
        } catch {
          decodedRel = rawRel;
        }
        return {
          id: part.id,
          title: part.title,
          rawRel,
          relPath: decodedRel,
          label: part.label,
          reason: part.reason,
        };
      });
    const nonRootParts = partEntries
      .filter((p) => p.relPath !== '.')
      .sort((a, b) => b.relPath.length - a.relPath.length || (a.relPath < b.relPath ? -1 : 1));
    const hasRootPart = partEntries.some((p) => p.relPath === '.');

    const matchPartForChangedPath = (changedFile: string): string | null => {
      const clean = changedFile.replace(/^\.\//u, '');
      for (const part of nonRootParts) {
        if (
          clean === part.relPath ||
          clean.startsWith(`${part.relPath}/`) ||
          clean === part.rawRel ||
          clean.startsWith(`${part.rawRel}/`)
        ) {
          return part.id;
        }
      }
      // Strictly root-level files only; unmatched nested paths stay unmatched.
      return hasRootPart && !clean.includes('/') ? 'part:.' : null;
    };

    // In Git mode, discover observed touches via `git diff-tree --no-commit-id --name-only -r -z --root -m --first-parent <sha>`.
    let gitLandingIndex: GitLandingIndex = { beads: new Map(), gh: new Map() };
    if (capture.project.kind === 'git' && capture.revision !== null) {
      const logRes = await readGitLog(capture.project.path, capture.revision);
      gitLandingIndex = indexLandingCommitsByNativeId(logRes.commits);
    }

    const existingGitLog = sources.find((s) => s.id === 'git-log');
    const gitLogUnwritableStatus =
      existingGitLog !== undefined &&
      (existingGitLog.status === 'unreadable' || existingGitLog.status === 'partial' || existingGitLog.status === 'withheld');
    const observedTouchSourceId = gitLogUnwritableStatus ? 'git-diff-tree' : 'git-log';

    const diffFilesCache = new Map<string, readonly string[] | null>();
    const changedFilesForCommit = async (sha: string): Promise<readonly string[] | null> => {
      if (diffFilesCache.has(sha)) return diffFilesCache.get(sha)!;
      const exists = await runGit(capture.project.path, ['cat-file', '-e', `${sha}^{commit}`], 10_000);
      if (exists.code !== 0) {
        diffFilesCache.set(sha, null);
        return null;
      }
      const diff = await runGit(
        capture.project.path,
        ['diff-tree', '--no-commit-id', '--name-only', '-r', '-z', '--root', '-m', '--first-parent', sha],
        15_000,
      );
      if (diff.code !== 0) {
        diffFilesCache.set(sha, null);
        return null;
      }
      const files = diff.stdout.split('\0').filter((entry) => entry.length > 0);
      diffFilesCache.set(sha, files);
      return files;
    };

    let emittedGitObservedTouch = false;

    for (const work of trajectory.entities) {
      const state = unwrapFact(work.facts['state']);
      const isClosed = state === 'closed';

      // Observed touches from authoritative commits in Git mode (allowed for open, deferred, and closed work).
      if (capture.project.kind === 'git' && capture.revision !== null) {
        const shas = [...workCommitsFromEntity(work)];
        const parsedNative = parseNativeIdFromWorkId(work.id);
        if (parsedNative !== null) {
          for (const sha of lookupLandingShas(gitLandingIndex, parsedNative.tracker, parsedNative.nativeId)) {
            if (!shas.includes(sha)) shas.push(sha);
          }
        }
        for (const sha of shas) {
          const files = await changedFilesForCommit(sha);
          if (files === null) continue;
          for (const file of files) {
            const matchedPartId = matchPartForChangedPath(file);
            if (matchedPartId === null) continue;
            const targetPart = partById.get(matchedPartId);
            const targetPartUnknown = targetPart?.label === 'unknown';
            if (isClosed && targetPartUnknown) continue;
            const key = `${work.id}\0${matchedPartId}`;
            if (touchesKeySet.has(key)) continue;
            touchesKeySet.add(key);
            emittedGitObservedTouch = true;
            if (targetPartUnknown) {
              touchesLinks.push({
                from: work.id,
                relation: 'touches',
                to: matchedPartId,
                label: 'unknown',
                reason:
                  asNonEmptyString(targetPart?.reason) ??
                  'Target Orrery part alignment with the pinned revision is unknown.',
                sources: [observedTouchSourceId],
              });
            } else {
              touchesLinks.push({
                from: work.id,
                relation: 'touches',
                to: matchedPartId,
                label: 'observed',
                sources: [observedTouchSourceId],
              });
            }
          }
        }
      }

      // Inferred touches ONLY for non-closed items whose title or reason names a recorded part path.
      if (!isClosed) {
        const reasonStr = unwrapFact(work.facts['reason']);
        const searchText = typeof reasonStr === 'string' && reasonStr !== 'unknown'
          ? `${work.title}\n${reasonStr}`
          : work.title;
        const entitySources = sourcesForEntity(work);
        if (entitySources.length > 0) {
          for (const part of nonRootParts) {
            const key = `${work.id}\0${part.id}`;
            if (touchesKeySet.has(key)) continue;
            if (!textMentionsPartPath(searchText, part.relPath) && !textMentionsPartPath(searchText, part.rawRel)) continue;
            if (part.label === 'unknown') {
              touchesKeySet.add(key);
              touchesLinks.push({
                from: work.id,
                relation: 'touches',
                to: part.id,
                label: 'unknown',
                reason:
                  asNonEmptyString(part.reason) ??
                  'Target Orrery part alignment with the pinned revision is unknown.',
                sources: entitySources,
              });
              continue;
            }
            const why = `Item "${work.title}" names part path "${part.relPath}".`;
            if (containsSecret(why)) {
              linkWithheldCount += 1;
              continue;
            }
            touchesKeySet.add(key);
            touchesLinks.push({
              from: work.id,
              relation: 'touches',
              to: part.id,
              label: 'inferred',
              sources: entitySources,
              why,
            });
          }
        }
      }
    }

    if (emittedGitObservedTouch) {
      const revShort = capture.revision !== null ? capture.revision.slice(0, 12) : 'HEAD';
      if (observedTouchSourceId === 'git-diff-tree') {
        // Preserve any existing unreadable/partial/withheld git-log status; declare git-diff-tree separately.
        if (!sources.some((s) => s.id === 'git-diff-tree')) {
          sources.push({ id: 'git-diff-tree', locator: `git diff-tree (${revShort})`, status: 'read' });
        }
      } else {
        const existingIdx = sources.findIndex((s) => s.id === 'git-log');
        if (existingIdx < 0) {
          sources.push({ id: 'git-log', locator: `git log (${revShort})`, status: 'read' });
        } else if (sources[existingIdx]!.status === 'absent' || sources[existingIdx]!.status === 'not-attempted') {
          sources[existingIdx] = { id: 'git-log', locator: `git log (${revShort})`, status: 'read' };
        }
      }
    }
  }

  // --- 2. `serves` (work -> active goal, strict affirmative grammar with observed/inferred separation) ---
  const servesLinks: SurfaceLink[] = [];
  const servesKeySet = new Set<string>();

  if (goalsSurface !== null) {
    const activeGoals = goalsSurface.entities.filter(isActiveGoal);
    const goalSourceLocators = new Map<string, string>(goalsSurface.sources.map((s) => [s.id, s.locator]));
    const compiledGoals = activeGoals.map((goal) => ({
      goal,
      matchers: compileGoalMatchers(buildGoalExplicitTokens(goal, goalSourceLocators)),
    }));

    for (const work of trajectory.entities) {
      const entitySources = sourcesForEntity(work);
      if (entitySources.length === 0) continue;

      const isClosed = unwrapFact(work.facts['state']) === 'closed';
      const reasonStr = unwrapFact(work.facts['reason']);
      const labels = workLabelsFromEntity(work);
      const rawProseParts = [
        work.title,
        typeof reasonStr === 'string' && reasonStr !== 'unknown' ? reasonStr : '',
      ].filter((part) => part.length > 0);
      const proseText = stripMarkdownCodeAndQuotes(rawProseParts.join('\n'));
      const directiveClauses: string[] = [];
      const nonDirectiveLines: string[] = [];
      const lines = proseText.split('\n');
      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i]!;
        const directive = SERVES_DIRECTIVE_LINE_RE.exec(line);
        if (directive !== null) {
          if (line.includes('?')) continue;
          const dClauses = splitProseClauses(directive[1]!);
          const firstClause = dClauses[0]?.trim() ?? '';
          if (firstClause.length > 0 && !SERVES_DIRECTIVE_LEADING_NEGATION_RE.test(firstClause)) {
            directiveClauses.push(firstClause);
          }
          for (let d = 1; d < dClauses.length; d += 1) {
            nonDirectiveLines.push(dClauses[d]!);
          }
        } else {
          nonDirectiveLines.push(line);
        }
      }
      const rawProseClauses = splitProseClauses(nonDirectiveLines.join('\n'));
      const survivingProseClauses = rawProseClauses.filter((c) => !isClauseRejectedForServes(c));

      for (let g = 0; g < compiledGoals.length; g += 1) {
        const { goal, matchers } = compiledGoals[g]!;
        const classified = classifyWorkGoalCitation(
          directiveClauses,
          rawProseClauses,
          survivingProseClauses,
          labels,
          matchers,
        );
        if (classified === null) continue;
        if (classified.label === 'inferred' && isClosed) continue;

        const key = `${work.id}\0${goal.id}`;
        if (servesKeySet.has(key)) continue;

        if (classified.label === 'observed') {
          servesKeySet.add(key);
          servesLinks.push({
            from: work.id,
            relation: 'serves',
            to: goal.id,
            label: 'observed',
            sources: entitySources,
          });
        } else {
          const why = `Item "${work.title}" mentions declared goal identifier "${classified.declaredId}" without an explicit serves directive or structured label.`;
          if (containsSecret(why)) {
            linkWithheldCount += 1;
            continue;
          }
          servesKeySet.add(key);
          servesLinks.push({
            from: work.id,
            relation: 'serves',
            to: goal.id,
            label: 'inferred',
            sources: entitySources,
            why,
          });
        }
      }
    }
  }

  // Final defensive check: never allow non-observed links on any closed work item.
  const closedEntityIds = new Set(
    trajectory.entities
      .filter((entity) => unwrapFact(entity.facts['state']) === 'closed')
      .map((entity) => entity.id),
  );
  const allLinks = [...preservedRequiresLinks, ...servesLinks, ...touchesLinks].filter(
    (link) => !(closedEntityIds.has(link.from) && link.label !== 'observed'),
  );
  allLinks.sort(compareLinks);

  const unknowns = [...trajectory.unknowns];
  if (linkWithheldCount > 0) {
    if (!sources.some((s) => s.id === 'sec5-screening')) {
      sources.push({
        id: 'sec5-screening',
        locator: 'SEC-5 secret screening',
        status: 'withheld',
        reason: `Withheld ${linkWithheldCount} inferred link rationale(s) matching SEC-5 secret detectors.`,
      });
    }
    const alreadyDisclosed = unknowns.some((u) => u.question === 'What link rationales were withheld during cross-surface linking?');
    if (!alreadyDisclosed) {
      unknowns.push({
        question: 'What link rationales were withheld during cross-surface linking?',
        reason: `${linkWithheldCount} inferred link rationale(s) matched SEC-5 secret detectors and were withheld without emitting secret values.`,
      });
    }
  }

  const rawUpdated: SurfaceRecord = {
    ...trajectory,
    captureId: capture.captureId,
    sources,
    links: allLinks,
    unknowns,
  };

  // Final defense-in-depth SEC-5 sweep before validation and atomic write.
  const { record: updated } = screenSurfaceRecord(rawUpdated);

  const validated = validateSurfaceRecord(updated, 'trajectory');
  if (!validated.ok) {
    return {
      ok: false,
      exitCode: 1,
      error: `linked trajectory.json failed contract validation: ${validated.errors.join('; ')}`,
    };
  }

  writeSiteJsonAtomic(outReal, 'data/trajectory.json', validated.value);
  return {
    ok: true,
    outDir: outReal,
    dataPath,
    record: validated.value,
    linkedServes: servesLinks.length,
    linkedTouches: touchesLinks.length,
    preservedRequires: preservedRequiresLinks.length,
  };
}
