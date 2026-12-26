// `syzygy site polaris record`: deterministic Polaris goal extractor with stable ID
// preservation across heading rewrites, disagreement detection, and honest Unknowns.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { isRecord } from '@syzygy/support';
import { resolvePathIntent } from '../path-intent.js';
import {
  SITE_CONTRACT_VERSION,
  unwrapFact,
  validateCaptureRecord,
  validateSurfaceRecord,
  writeJsonAtomic,
  type CaptureRecord,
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
}

const STATIC_DOCTRINE_LAYOUTS: readonly StaticLayoutSpec[] = [
  { id: 'doctrine-vision', path: '.syzygy/governance/doctrine/vision.md', tier: 'doctrine', authorityRank: 10, defaultStanding: 'adopted' },
  { id: 'doctrine-v1', path: '.syzygy/governance/doctrine/v1.md', tier: 'doctrine', authorityRank: 11, defaultStanding: 'adopted' },
  { id: 'doctrine-security', path: '.syzygy/governance/doctrine/security.md', tier: 'doctrine', authorityRank: 12, defaultStanding: 'adopted' },
  { id: 'doctrine-secrets', path: '.syzygy/governance/doctrine/secrets.md', tier: 'doctrine', authorityRank: 13, defaultStanding: 'adopted' },
  { id: 'vision', path: 'VISION.md', tier: 'doctrine', authorityRank: 14, defaultStanding: 'unstated' },
  { id: 'docs-vision', path: 'docs/vision.md', tier: 'doctrine', authorityRank: 15, defaultStanding: 'unstated' },
  { id: 'charter', path: 'CHARTER.md', tier: 'doctrine', authorityRank: 16, defaultStanding: 'unstated' },
  { id: 'manifesto', path: 'MANIFESTO.md', tier: 'doctrine', authorityRank: 17, defaultStanding: 'unstated' },
  { id: 'docs-manifesto', path: 'docs/MANIFESTO.md', tier: 'doctrine', authorityRank: 18, defaultStanding: 'unstated' },
  { id: 'north-star', path: 'NORTH-STAR.md', tier: 'doctrine', authorityRank: 19, defaultStanding: 'unstated' },
  { id: 'intent-overview', path: '.syzygy/intent/OVERVIEW.md', tier: 'doctrine', authorityRank: 20, defaultStanding: 'unstated', secondary: true },
];

const STATIC_ROADMAP_README_LAYOUTS: readonly StaticLayoutSpec[] = [
  { id: 'roadmap', path: 'ROADMAP.md', tier: 'roadmap', authorityRank: 50, defaultStanding: 'unstated' },
  { id: 'docs-roadmap', path: 'docs/ROADMAP.md', tier: 'roadmap', authorityRank: 51, defaultStanding: 'unstated' },
  { id: 'readme', path: 'README.md', tier: 'readme', authorityRank: 52, defaultStanding: 'unstated' },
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

const PROBLEM_HEADING_RE = /\b(?:problem|why\s+this|motivation|pain\s+points?|the\s+human\s+problem|failures?\s+.+\s+exists?\s+to)\b|^why\b/iu;
const PURPOSE_HEADING_RE = /^(?:purpose|thesis|mission|vision|overview|summary|about|what\s+.+\s+is)$/iu;
const LIMIT_HEADING_RE = /\b(?:non-?goals?|out[- ]of[- ]scope|limits?|prohibitions?|refusals?|won'?t\s+do|will\s+not|what\s+.+\s+is\s+not|explicit\s+exclusions?|anti-?goals?|hard\s+constraints?|boundaries)\b/iu;
const LIMIT_TEXT_RE = /^(?:no\s+|never\s+|not\s+|do\s+not\s+|refuses?\s+|must\s+not\s+|will\s+not\s+|cannot\s+|forbid|prohibit)/iu;
const LIMIT_BODY_CUE_RE = /\b(?:non-?goal|out\s+of\s+scope|prohibited|forbidden|never\s+(?:writes?|executes?|runs?|calls?|sends?|exposes?)|stays?\s+out|refuses?\s+to|will\s+not\s+(?:support|do|build|run|allow|host|store|send)|is\s+not\s+a\b)\b/iu;
const CONTAINER_GOAL_HEADING_RE = /\b(?:goals?|outcomes?|promises?|objectives?|principles?|capabilities?|pillars?|requirements?|non-?negotiable\s+rules?|rules?|what\s+.+\s+(?:does|promises|delivers|guarantees)|features?|core\s+capabilities?|design\s+goals?)\b/iu;
const MILESTONE_HEADING_RE = /^(?:phase\s*\d+|milestone\s*[\dA-Za-z.-]*|sprint\s*\d+|q[1-4](?:\s*20\d{2})?|20\d{2}\s*[-–/]?\s*q[1-4]|release\s+v?\d|v\d+(?:\.\d+)*\b|week\s*\d+|iteration\s*\d+|stage\s*\d+|timeline|schedule|delivery\s+(?:plan|stages?|schedule|roadmap)|upcoming\s+milestones?|completed\s+milestones?|short[- ]term|medium[- ]term|long[- ]term|next\s+quarter|deferred(?:,\s+with\s+rationale)?)\b|\b(?:milestone\s*\d+|phase\s*\d+|sprint\s*\d+|q[1-4]\s*20\d{2}|20\d{2}\s*q[1-4])\b/iu;
const BOILERPLATE_HEADING_RE = /^(?:installation|install|usage|getting\s+started|quick\s*start|setup|configuration|config|development|developing|testing|tests|contributing|contribute|license|licence|changelog|changes|api|cli|commands?|reference|references|acknowledgements?|acknowledgments?|authors?|faq|table\s+of\s+contents|toc|maturity\s+tier|reading\s+guide|performance|platform\s+and\s+audience|support|troubleshooting|prerequisites|requirements?\s+to\s+run|building|build|deployment|deploy|what\s+changes\s+for\s+the\s+owner|success(?:\s+[—–-]\s+.*)?|eventual\s+mandate.*|the\s+north\s+star.*)$/iu;

const DECLARED_CLAUSE_HEADING_RE = /^([A-Z]{2,8}-\d+[A-Za-z0-9.-]*)\s*(?:[—–:-]\s*)?(.+)$/u;
const DECLARED_CLAUSE_BOLD_RE = /^\*\*([A-Z]{2,8}-\d+[A-Za-z0-9.-]*)\s*(?:[—–:-]\s*)?(.+?)\*\*(?:\s*[—–:-]?\s*(.*))?$/u;
const BOLD_PREFIX_RE = /^\*\*(.+?)\*\*(?:\s*[—–:.-]?\s*(.*))?$/u;

const RETIRED_CUE_RE = /\b(?:retired|deprecated|withdrawn|superseded|obsolete|archived|removed\s+from\s+scope)\b/iu;
const PROPOSED_CUE_RE = /\b(?:proposed|draft|candidate|planned|tentative|rfc\s+candidate|north\s+star,\s+not\s+present\s+doctrine)\b/iu;
const ADOPTED_CUE_RE = /\b(?:adopted|accepted|in\s+force|binding|normative|non-?negotiable|constitutional)\b/iu;

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'do', 'does', 'for', 'from', 'has', 'have',
  'in', 'into', 'is', 'it', 'its', 'no', 'not', 'never', 'of', 'on', 'or', 'that', 'the',
  'their', 'this', 'to', 'we', 'will', 'with', 'without', 'all', 'any', 'can', 'must', 'shall',
  'should', 'may', 'only', 'every', 'each', 'project', 'system', 'goal', 'goals',
]);

const TOPIC_NEGATION_PREFIX_RE = /^(?:no|not|never|forbid|forbids|prohibit|prohibits|drop|remove|retire|deprecate|legacy|avoid|refuse|refuses|disallow)-/u;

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
}

const SAFE_ID_CHAR_RE = /^[A-Za-z0-9._~/:-]$/u;

function toWellFormedString(raw: string): string {
  const maybe = (raw as string & { toWellFormed?: () => string }).toWellFormed;
  if (typeof maybe === 'function') return maybe.call(raw);
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < raw.length ? raw.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += raw[i]! + raw[i + 1]!;
        i += 1;
      } else {
        out += '\uFFFD';
      }
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      out += '\uFFFD';
    } else {
      out += raw[i]!;
    }
  }
  return out;
}

/** Percent-encode characters outside `[A-Za-z0-9._~/:-]` per site-contract.md. */
function encodeIdSegment(raw: string): string {
  const wellFormed = toWellFormedString(raw);
  let out = '';
  for (const ch of wellFormed) {
    if (SAFE_ID_CHAR_RE.test(ch)) {
      out += ch;
    } else {
      out += encodeURIComponent(ch);
    }
  }
  return out;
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
  const encoded = encodeIdSegment(cleaned);
  return `goal:${encoded.length > 0 ? encoded : 'unnamed'}`;
}

function slugifyAscii(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '') || 'item';
}

function makeTopicKey(raw: string): string {
  let slug = formatGoalId(raw).slice('goal:'.length);
  // Strip trailing standing annotations like `-retired`, `-proposed`, `-adopted`.
  slug = slug.replace(/-(?:retired|deprecated|proposed|adopted|draft|out-of-scope)$/u, '');
  let prev = '';
  while (prev !== slug) {
    prev = slug;
    slug = slug.replace(TOPIC_NEGATION_PREFIX_RE, '');
  }
  return slug;
}

function stripMarkdownInline(input: string): string {
  return input
    .replace(/!\[([^\]]*)\]\([^)]*\)/gu, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/gu, '$1')
    .replace(/`([^`]+)`/gu, '$1')
    .replace(/\*\*([^*]+)\*\*/gu, '$1')
    .replace(/__([^_]+)__/gu, '$1')
    .replace(/\*([^*]+)\*/gu, '$1')
    .replace(/(?<![A-Za-z0-9])_([^_]+)_(?![A-Za-z0-9])/gu, '$1')
    .replace(/<[^>]+>/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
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

function splitSentences(text: string): string[] {
  const clean = text.replace(/\s+/gu, ' ').trim();
  if (clean.length === 0) return [];
  const matches = clean.match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/gu);
  if (matches === null) return [clean];
  return matches.map((m) => m.trim()).filter((m) => m.length > 0);
}

function firstDecisiveQuote(text: string): string | undefined {
  const clean = stripMarkdownInline(text);
  if (clean.length === 0) return undefined;
  const sentences = splitSentences(clean);
  const first = sentences[0] ?? clean;
  if (first.length <= 200) return first;
  return trimSentence(first, 200);
}

function normalizeStandingText(raw: string): GoalStanding | null {
  if (RETIRED_CUE_RE.test(raw)) return 'retired';
  if (PROPOSED_CUE_RE.test(raw)) return 'proposed';
  if (ADOPTED_CUE_RE.test(raw)) return 'adopted';
  return null;
}

function inferStanding(
  defaultStanding: GoalStanding,
  frontmatter: Readonly<Record<string, string>>,
  ...snippets: (string | undefined)[]
): { readonly standing: GoalStanding; readonly explicit: boolean } {
  for (const snippet of snippets) {
    if (!snippet) continue;
    const hit = normalizeStandingText(snippet);
    if (hit !== null) return { standing: hit, explicit: true };
  }
  const fmStatus = frontmatter['standing'] ?? frontmatter['status'];
  if (fmStatus) {
    const hit = normalizeStandingText(fmStatus);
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

    // Markdown ATX heading
    const headingMatch = /^(#{1,6})\s+(.+?)\s*#*$/u.exec(trimmed);
    if (headingMatch !== null) {
      flushParagraph();
      flushBullet();
      const level = headingMatch[1]!.length;
      const headingText = stripMarkdownInline(headingMatch[2]!);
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
      const anchor = slugifyAscii(headingText);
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
    if (DECLARED_CLAUSE_BOLD_RE.test(para.text.trim())) continue;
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
  readonly title: string;
  readonly body: string;
} {
  const trimmed = rawText.trim();
  const clauseMatch = DECLARED_CLAUSE_BOLD_RE.exec(trimmed);
  if (clauseMatch !== null) {
    const code = clauseMatch[1]!.trim();
    const phrase = stripMarkdownInline(clauseMatch[2]!).replace(/[.:\s]+$/u, '');
    const rest = stripMarkdownInline(clauseMatch[3] ?? '');
    if (!hasMeaningfulText(phrase) && !hasMeaningfulText(rest)) {
      return { title: '', body: '' };
    }
    return {
      declaredId: code,
      title: hasMeaningfulText(phrase) ? `${code} — ${phrase}` : code,
      body: hasMeaningfulText(rest) ? rest : phrase,
    };
  }
  const boldMatch = BOLD_PREFIX_RE.exec(trimmed);
  if (boldMatch !== null) {
    const phrase = stripMarkdownInline(boldMatch[1]!).replace(/[.:\s]+$/u, '');
    const rest = stripMarkdownInline(boldMatch[2] ?? '');
    if (!hasMeaningfulText(phrase)) {
      if (!hasMeaningfulText(rest)) return { title: '', body: '' };
      const firstRest = splitSentences(rest)[0] ?? rest;
      const fallbackTitle = firstRest.length <= 72 ? firstRest.replace(/\.$/u, '') : trimSentence(firstRest, 64);
      return { title: fallbackTitle, body: rest };
    }
    return {
      title: phrase,
      body: hasMeaningfulText(rest) ? rest : phrase,
    };
  }
  const colonMatch = /^([^:]{3,80}):\s+(.+)$/u.exec(stripMarkdownInline(trimmed));
  if (colonMatch !== null) {
    const t = colonMatch[1]!.trim();
    const b = colonMatch[2]!.trim();
    if (!hasMeaningfulText(t) || !hasMeaningfulText(b)) return { title: '', body: '' };
    return { title: t, body: b };
  }
  const clean = stripMarkdownInline(trimmed);
  if (!hasMeaningfulText(clean)) return { title: '', body: '' };
  const firstSentence = splitSentences(clean)[0] ?? clean;
  const shortTitle = firstSentence.length <= 72 ? firstSentence.replace(/\.$/u, '') : trimSentence(firstSentence, 64);
  return { title: shortTitle, body: clean };
}

function classifyNonPurposeKind(title: string, body: string, inLimitSection: boolean): GoalKind {
  if (inLimitSection) return 'limit';
  if (LIMIT_TEXT_RE.test(title)) return 'limit';
  if (LIMIT_BODY_CUE_RE.test(title) || LIMIT_BODY_CUE_RE.test(body)) return 'limit';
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
  const docStanding = inferStanding(params.defaultStanding, parsed.frontmatter, docBanner);

  const pushCandidate = (candidate: GoalCandidate): void => {
    if (!hasMeaningfulText(candidate.title) || !hasMeaningfulText(candidate.statement)) return;
    candidates.push(candidate);
  };

  let ordinalInFile = 0;
  const kindCounts = new Map<GoalKind, number>();
  const nextOrdinals = (kind: GoalKind): { readonly inFile: number; readonly inKind: number } => {
    const inFile = ordinalInFile;
    ordinalInFile += 1;
    const inKind = kindCounts.get(kind) ?? 0;
    kindCounts.set(kind, inKind + 1);
    return { inFile, inKind };
  };

  let problemFound: { readonly text: string; readonly ref: string } | undefined;

  // Locate explicit problem section anywhere in the document.
  for (const section of parsed.sections) {
    if (!PROBLEM_HEADING_RE.test(section.heading)) continue;
    const para = pickBestProseParagraph(section.paragraphs);
    const bullet = section.bullets[0];
    if (para !== undefined) {
      const problemText = trimSentence(para.text, 240);
      if (hasMeaningfulText(problemText)) {
        problemFound = {
          text: problemText,
          ref: formatLineRef(params.sourceId, para.startLine, para.endLine),
        };
        break;
      }
    }
    if (bullet !== undefined) {
      const problemText = trimSentence(bullet.text, 240);
      if (hasMeaningfulText(problemText)) {
        problemFound = {
          text: problemText,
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
        (s) => PURPOSE_HEADING_RE.test(s.heading) && !LIMIT_HEADING_RE.test(s.heading),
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
      const statement = trimSentence(purposePara.text, 300);
      const quote = firstDecisiveQuote(purposePara.text);
      const standing = inferStanding(docStanding.standing, parsed.frontmatter, parsed.title ?? undefined);
      const sources = [formatLineRef(params.sourceId, parsed.titleLine ?? purposePara.startLine, purposePara.endLine)];
      if (problemFound !== undefined && !sources.includes(problemFound.ref)) {
        sources.push(problemFound.ref);
      }
      if (hasMeaningfulText(titleClean) && hasMeaningfulText(statement)) {
        const ords = nextOrdinals('purpose');
        pushCandidate({
          proposedId: 'goal:purpose',
          declaredId: 'purpose',
          title: titleClean,
          kind: 'purpose',
          standing: standing.standing,
          standingExplicit: standing.explicit || docStanding.explicit,
          label: 'observed',
          statement,
          quote,
          problem: problemFound?.text ?? 'unknown',
          sources,
          primarySourceId: params.sourceId,
          primarySourceLocator: params.locator,
          primaryLine: parsed.titleLine ?? purposePara.startLine,
          sectionAnchor: 'purpose',
          authorityRank: params.authorityRank,
          candidateKey: `${params.sourceId}#purpose`,
          topicKey: 'purpose',
          ordinalInFile: ords.inFile,
          ordinalInFileAndKind: ords.inKind,
        });
      }
    }
  }

  // Scan sections for declared clauses, outcomes, limits, and excluded delivery stages.
  for (const section of parsed.sections) {
    if (PROBLEM_HEADING_RE.test(section.heading)) continue;
    if (PURPOSE_HEADING_RE.test(section.heading) && !LIMIT_HEADING_RE.test(section.heading) && section.bullets.length === 0) {
      continue;
    }

    // Exclude delivery stages / milestones / phases / sprints / quarters cleanly.
    if (MILESTONE_HEADING_RE.test(section.heading) || (section.parentHeading !== undefined && MILESTONE_HEADING_RE.test(section.parentHeading))) {
      params.leftOut.push({
        what: `${params.locator} section "${section.heading}"`,
        why: 'Delivery stages and milestones belong to Trajectory.',
      });
      continue;
    }

    const inLimitSection =
      LIMIT_HEADING_RE.test(section.heading) ||
      (section.parentHeading !== undefined && LIMIT_HEADING_RE.test(section.parentHeading));

    // Check for declared clauses in the section heading itself (e.g. `## VIS-1 — ...`).
    const headingClause = DECLARED_CLAUSE_HEADING_RE.exec(section.heading);
    if (headingClause !== null) {
      const code = headingClause[1]!.trim();
      const phrase = headingClause[2]!.trim().replace(/\.$/u, '');
      const para = pickBestProseParagraph(section.paragraphs);
      const statement = para !== undefined ? trimSentence(para.text, 280) : phrase;
      const quote = para !== undefined ? firstDecisiveQuote(para.text) : phrase;
      if (hasMeaningfulText(phrase) && hasMeaningfulText(statement)) {
        const kind = classifyNonPurposeKind(phrase, statement, inLimitSection);
        const standing = inferStanding(docStanding.standing, parsed.frontmatter, section.heading);
        const ords = nextOrdinals(kind);
        pushCandidate({
          proposedId: formatGoalId(code),
          declaredId: code,
          title: `${code} — ${phrase}`,
          kind,
          standing: standing.standing,
          standingExplicit: standing.explicit || docStanding.explicit,
          label: 'observed',
          statement,
          quote,
          sources: [formatLineRef(params.sourceId, section.startLine, para?.endLine ?? section.startLine)],
          primarySourceId: params.sourceId,
          primarySourceLocator: params.locator,
          primaryLine: section.startLine,
          sectionAnchor: section.anchor,
          authorityRank: params.authorityRank,
          candidateKey: `${params.sourceId}#${code.toLowerCase()}`,
          topicKey: makeTopicKey(code),
          ordinalInFile: ords.inFile,
          ordinalInFileAndKind: ords.inKind,
        });
      }
      continue;
    }

    // Extract bold-led declared clauses inside paragraphs (e.g. `**VIS-1 — ...** body`).
    let extractedClauses = 0;
    for (const para of section.paragraphs) {
      const m = DECLARED_CLAUSE_BOLD_RE.exec(para.text.trim());
      if (m === null) continue;
      extractedClauses += 1;
      const code = m[1]!.trim();
      const phrase = stripMarkdownInline(m[2]!).replace(/[.:\s]+$/u, '');
      const rest = stripMarkdownInline(m[3] ?? '');
      const statement = hasMeaningfulText(rest) ? trimSentence(rest, 280) : phrase;
      const quote = firstDecisiveQuote(hasMeaningfulText(rest) ? `${phrase}. ${rest}` : phrase);
      if (!hasMeaningfulText(phrase) || !hasMeaningfulText(statement)) continue;
      const kind = classifyNonPurposeKind(phrase, statement, inLimitSection);
      const standing = inferStanding(docStanding.standing, parsed.frontmatter, phrase, rest);
      const ords = nextOrdinals(kind);
      pushCandidate({
        proposedId: formatGoalId(code),
        declaredId: code,
        title: `${code} — ${phrase}`,
        kind,
        standing: standing.standing,
        standingExplicit: standing.explicit || docStanding.explicit,
        label: 'observed',
        statement,
        quote,
        sources: [formatLineRef(params.sourceId, para.startLine, para.endLine)],
        primarySourceId: params.sourceId,
        primarySourceLocator: params.locator,
        primaryLine: para.startLine,
        sectionAnchor: `${section.anchor}/${code.toLowerCase()}`,
        authorityRank: params.authorityRank,
        candidateKey: `${params.sourceId}#${code.toLowerCase()}`,
        topicKey: makeTopicKey(code),
        ordinalInFile: ords.inFile,
        ordinalInFileAndKind: ords.inKind,
      });
    }
    if (extractedClauses > 0) continue;

    // Skip boilerplate sections (Installation, Usage, License, etc.) unless they are limit sections.
    if (!inLimitSection && BOILERPLATE_HEADING_RE.test(section.heading)) {
      continue;
    }

    // Limit sections always extract their bullets (or fallback paragraph).
    if (inLimitSection) {
      if (section.bullets.length > 0) {
        for (const bullet of section.bullets) {
          const parts = parseBulletParts(bullet.text);
          const statement = trimSentence(parts.body, 280);
          if (!hasMeaningfulText(parts.title) || !hasMeaningfulText(statement)) continue;
          const standing = inferStanding(docStanding.standing, parsed.frontmatter, section.heading, parts.title);
          const ords = nextOrdinals('limit');
          const idSource = parts.declaredId ?? parts.title;
          pushCandidate({
            proposedId: formatGoalId(idSource),
            declaredId: parts.declaredId,
            title: parts.title,
            kind: 'limit',
            standing: standing.standing,
            standingExplicit: standing.explicit || docStanding.explicit,
            label: 'observed',
            statement,
            quote: firstDecisiveQuote(bullet.text),
            sources: [formatLineRef(params.sourceId, bullet.startLine, bullet.endLine)],
            primarySourceId: params.sourceId,
            primarySourceLocator: params.locator,
            primaryLine: bullet.startLine,
            sectionAnchor: `${section.anchor}#b${ords.inKind}`,
            authorityRank: params.authorityRank,
            candidateKey: `${params.sourceId}#limit-${ords.inFile}`,
            topicKey: makeTopicKey(parts.declaredId ?? parts.title),
            ordinalInFile: ords.inFile,
            ordinalInFileAndKind: ords.inKind,
          });
        }
      } else {
        const para = pickBestProseParagraph(section.paragraphs);
        if (para !== undefined) {
          const title = section.level === 2 && LIMIT_HEADING_RE.test(section.heading)
            ? trimSentence(para.text, 72).replace(/\.$/u, '')
            : section.heading;
          const statement = trimSentence(para.text, 280);
          if (hasMeaningfulText(title) && hasMeaningfulText(statement)) {
            const standing = inferStanding(docStanding.standing, parsed.frontmatter, section.heading);
            const ords = nextOrdinals('limit');
            pushCandidate({
              proposedId: formatGoalId(title),
              title,
              kind: 'limit',
              standing: standing.standing,
              standingExplicit: standing.explicit || docStanding.explicit,
              label: 'observed',
              statement,
              quote: firstDecisiveQuote(para.text),
              sources: [formatLineRef(params.sourceId, section.startLine, para.endLine)],
              primarySourceId: params.sourceId,
              primarySourceLocator: params.locator,
              primaryLine: section.startLine,
              sectionAnchor: section.anchor,
              authorityRank: params.authorityRank,
              candidateKey: `${params.sourceId}#limit-${ords.inFile}`,
              topicKey: makeTopicKey(title),
              ordinalInFile: ords.inFile,
              ordinalInFileAndKind: ords.inKind,
            });
          }
        }
      }
      continue;
    }

    if (!params.allowGeneralOutcomes) continue;

    // Bullet container sections (e.g., `## Goals`, `## Outcomes`, `## Principles`, `## Capabilities`, `## Thesis`)
    // Only take the bullet-container path when the section actually contains bullets; prose-only sections
    // whose headings mention words like "capability" or "goal" fall through to standalone extraction.
    const isContainer = CONTAINER_GOAL_HEADING_RE.test(section.heading) || PURPOSE_HEADING_RE.test(section.heading);
    if (isContainer && section.bullets.length > 0) {
      for (const bullet of section.bullets) {
        const parts = parseBulletParts(bullet.text);
        const statement = trimSentence(parts.body, 280);
        if (parts.title.length < 3 || !hasMeaningfulText(parts.title) || !hasMeaningfulText(statement)) continue;
        // Skip purely descriptive stage notes like "Stages."
        if (/^(?:stages?|three\s+kinds\s+of\s+state)$/iu.test(parts.title)) continue;
        const kind = classifyNonPurposeKind(parts.title, parts.body, false);
        const standing = inferStanding(docStanding.standing, parsed.frontmatter, section.heading, parts.title);
        const ords = nextOrdinals(kind);
        const idSource = parts.declaredId ?? parts.title;
        pushCandidate({
          proposedId: formatGoalId(idSource),
          declaredId: parts.declaredId,
          title: parts.title,
          kind,
          standing: standing.standing,
          standingExplicit: standing.explicit || docStanding.explicit,
          label: 'observed',
          statement,
          quote: firstDecisiveQuote(bullet.text),
          sources: [formatLineRef(params.sourceId, bullet.startLine, bullet.endLine)],
          primarySourceId: params.sourceId,
          primarySourceLocator: params.locator,
          primaryLine: bullet.startLine,
          sectionAnchor: `${section.anchor}#b${ords.inKind}`,
          authorityRank: params.authorityRank,
          candidateKey: `${params.sourceId}#item-${ords.inFile}`,
          topicKey: makeTopicKey(parts.declaredId ?? parts.title),
          ordinalInFile: ords.inFile,
          ordinalInFileAndKind: ords.inKind,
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
    const statement = trimSentence(bodyText, 280);
    if (!hasMeaningfulText(section.heading) || !hasMeaningfulText(statement)) continue;
    const kind = classifyNonPurposeKind(section.heading, bodyText, false);
    const standing = inferStanding(docStanding.standing, parsed.frontmatter, section.heading);
    const ords = nextOrdinals(kind);
    pushCandidate({
      proposedId: formatGoalId(section.heading),
      title: section.heading,
      kind,
      standing: standing.standing,
      standingExplicit: standing.explicit || docStanding.explicit,
      label: 'observed',
      statement,
      quote: firstDecisiveQuote(bodyText),
      sources: [formatLineRef(params.sourceId, section.startLine, endLine)],
      primarySourceId: params.sourceId,
      primarySourceLocator: params.locator,
      primaryLine: section.startLine,
      sectionAnchor: section.anchor,
      authorityRank: params.authorityRank,
      candidateKey: `${params.sourceId}#sec-${ords.inFile}`,
      topicKey: makeTopicKey(section.heading),
      ordinalInFile: ords.inFile,
      ordinalInFileAndKind: ords.inKind,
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
}): GoalCandidate {
  const parsed = parseMarkdown(params.content);
  const rawH1 = parsed.title;
  const cleanedH1 = rawH1 !== null
    ? rawH1.replace(/^(?:specification|spec|manifesto|capability)\s*(?:[—–:-]\s*)?/iu, '').trim()
    : '';
  const title = cleanedH1.length > 0 && !GENERIC_DOC_TITLES.has(cleanedH1.toLowerCase())
    ? cleanedH1
    : humanizeSlugName(params.declaredName);

  const purposeSection = parsed.sections.find(
    (s) => /^(?:purpose|mission|overview|summary|vision|goal)$/iu.test(s.heading),
  );
  const chosenPara =
    (purposeSection !== undefined ? pickBestProseParagraph(purposeSection.paragraphs) : undefined) ??
    pickBestProseParagraph(parsed.leadParagraphs) ??
    parsed.sections.map((s) => pickBestProseParagraph(s.paragraphs)).find((p) => p !== undefined);

  const statement = chosenPara !== undefined
    ? trimSentence(chosenPara.text, 300)
    : `Declared capability "${params.declaredName}" in ${params.locator}.`;
  const quote = chosenPara !== undefined ? firstDecisiveQuote(chosenPara.text) : undefined;
  const startLine = chosenPara?.startLine ?? parsed.titleLine ?? 1;
  const endLine = chosenPara?.endLine ?? startLine;

  const bannerSample = [
    rawH1 ?? '',
    ...parsed.leadParagraphs
      .slice(0, 3)
      .filter((p) => isStatusBanner(p.text))
      .map((p) => p.text),
  ].join(' ');
  const standing = inferStanding(params.defaultStanding, parsed.frontmatter, bannerSample);

  return {
    proposedId: formatGoalId(params.declaredName),
    declaredId: params.declaredName,
    title,
    kind: 'capability',
    standing: standing.standing,
    standingExplicit: standing.explicit,
    label: 'observed',
    statement,
    quote,
    sources: [formatLineRef(params.sourceId, startLine, endLine)],
    primarySourceId: params.sourceId,
    primarySourceLocator: params.locator,
    primaryLine: startLine,
    sectionAnchor: slugifyAscii(params.declaredName),
    authorityRank: params.authorityRank,
    candidateKey: `${params.sourceId}#cap`,
    topicKey: makeTopicKey(params.declaredName),
    ordinalInFile: 0,
    ordinalInFileAndKind: 0,
  };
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
    const name = typeof parsed['name'] === 'string' && parsed['name'].trim().length > 0
      ? parsed['name'].trim()
      : params.projectName;
    const description = typeof parsed['description'] === 'string' ? parsed['description'].trim() : '';
    let ordinal = 0;
    if (description.length > 0) {
      const line = findLineNumber(params.content, /"description"\s*:/u);
      candidates.push({
        proposedId: 'goal:purpose',
        declaredId: 'purpose',
        title: `${name} purpose`,
        kind: 'purpose',
        standing: 'unstated',
        standingExplicit: false,
        label: 'inferred',
        statement: `Inferred from package.json description: ${trimSentence(description, 260)}`,
        quote: firstDecisiveQuote(description),
        problem: 'unknown',
        sources: [formatLineRef(params.sourceId, line)],
        primarySourceId: params.sourceId,
        primarySourceLocator: params.locator,
        primaryLine: line,
        sectionAnchor: 'description',
        authorityRank: params.authorityRank,
        candidateKey: `${params.sourceId}#purpose`,
        topicKey: 'purpose',
        ordinalInFile: ordinal++,
        ordinalInFileAndKind: 0,
      });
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
      candidates.push({
        proposedId: formatGoalId(`cli-${cmd}`),
        declaredId: `bin:${cmd}`,
        title: `CLI command ${cmd}`,
        kind: 'capability',
        standing: 'unstated',
        standingExplicit: false,
        label: 'inferred',
        statement: `Inferred from package.json bin declaration: provides the "${cmd}" command-line interface.`,
        sources: [formatLineRef(params.sourceId, line)],
        primarySourceId: params.sourceId,
        primarySourceLocator: params.locator,
        primaryLine: line,
        sectionAnchor: `bin-${slugifyAscii(cmd)}`,
        authorityRank: params.authorityRank,
        candidateKey: `${params.sourceId}#bin-${cmd}`,
        topicKey: makeTopicKey(`cli-${cmd}`),
        ordinalInFile: ordinal++,
        ordinalInFileAndKind: capOrdinal++,
      });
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
      candidates.push({
        proposedId: 'goal:purpose',
        declaredId: 'purpose',
        title: `${pkgName} purpose`,
        kind: 'purpose',
        standing: 'unstated',
        standingExplicit: false,
        label: 'inferred',
        statement: `Inferred from ${params.locator} description: ${trimSentence(desc.value, 260)}`,
        quote: firstDecisiveQuote(desc.value),
        problem: 'unknown',
        sources: [formatLineRef(params.sourceId, desc.line)],
        primarySourceId: params.sourceId,
        primarySourceLocator: params.locator,
        primaryLine: desc.line,
        sectionAnchor: 'description',
        authorityRank: params.authorityRank,
        candidateKey: `${params.sourceId}#purpose`,
        topicKey: 'purpose',
        ordinalInFile: 0,
        ordinalInFileAndKind: 0,
      });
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

function reconcileCandidatesAndDisagreements(
  rawCandidates: readonly GoalCandidate[],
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
    // Only keep one primary purpose (from strongest authority); backfill problem if weaker doc had it.
    if (cand.kind === 'purpose') {
      const existingPurpose = kept.find((k) => k.kind === 'purpose');
      if (existingPurpose !== undefined) {
        if ((existingPurpose.problem === undefined || existingPurpose.problem === 'unknown') && cand.problem && cand.problem !== 'unknown') {
          existingPurpose.problem = cand.problem;
          for (const ref of cand.sources) {
            if (!existingPurpose.sources.includes(ref)) existingPurpose.sources.push(ref);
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
          disagreements.push({
            text: `Sources disagree on "${existing.title}": ${existing.primarySourceLocator} records it as ${existing.kind} (${existing.standing}), while ${cand.primarySourceLocator} records "${cand.title}" as ${cand.kind} (${cand.standing}).`,
            sources: [refA, refB],
          });
        }
      } else if (existing.primarySourceLocator !== cand.primarySourceLocator) {
        // Same topic from a lower-authority source without conflict: avoid duplicating entity.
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
  readonly primaryLine: number | null;
  readonly sectionAnchor: string;
  readonly normalizedQuote: string;
  readonly tokens: ReadonlySet<string>;
  readonly ordinalInFile: number;
  readonly ordinalInFileAndKind: number;
}

function parseLineFromSourceRef(ref: string): number | null {
  const hashIdx = ref.indexOf('#');
  if (hashIdx < 0) return null;
  const match = /^L(\d+)/u.exec(ref.slice(hashIdx + 1));
  return match !== null ? Number.parseInt(match[1]!, 10) : null;
}

function extractDeclaredIdFromPrior(entity: SurfaceEntity, primaryLocator: string): string | undefined {
  const titleClause = DECLARED_CLAUSE_HEADING_RE.exec(entity.title);
  if (titleClause !== null) return titleClause[1]!;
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
  const fileCounts = new Map<string, number>();
  const fileKindCounts = new Map<string, number>();
  const infos: PriorGoalInfo[] = [];

  for (const entity of priorRecord.entities) {
    if (!entity.id.startsWith('goal:')) continue;
    const refs = entity.sources ?? [];
    const firstRef = refs[0] ?? '';
    const baseId = firstRef.split('#')[0] ?? '';
    const primaryLocator = sourceLocators.get(baseId) ?? baseId;
    const locators = new Set<string>();
    for (const ref of refs) {
      const id = ref.split('#')[0] ?? '';
      if (id.length > 0) locators.add(sourceLocators.get(id) ?? id);
    }
    const kind = String(unwrapFact(entity.facts['kind']) ?? '');
    const statement = String(unwrapFact(entity.facts['statement']) ?? '');
    const quote = String(unwrapFact(entity.facts['quote']) ?? '');
    const normalizedQuote = stripMarkdownInline(quote).toLowerCase();
    const tokens = tokenize(`${statement} ${quote}`);

    const ordFile = fileCounts.get(primaryLocator) ?? 0;
    fileCounts.set(primaryLocator, ordFile + 1);
    const fkKey = `${primaryLocator}\0${kind}`;
    const ordKind = fileKindCounts.get(fkKey) ?? 0;
    fileKindCounts.set(fkKey, ordKind + 1);

    infos.push({
      id: entity.id,
      kind,
      declaredId: extractDeclaredIdFromPrior(entity, primaryLocator),
      primarySourceLocator: primaryLocator,
      sourceLocators: locators,
      primaryLine: parseLineFromSourceRef(firstRef),
      sectionAnchor: slugifyAscii(entity.title),
      normalizedQuote,
      tokens,
      ordinalInFile: ordFile,
      ordinalInFileAndKind: ordKind,
    });
  }

  return infos;
}

/**
 * Preserve stable `goal:<id>` identities 1-to-1 against a prior `polaris.json` record
 * so cross-surface links stay intact when headings are reworded.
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

    // (a) Exact ID match
    for (let ci = 0; ci < candidates.length; ci += 1) {
      const cand = candidates[ci]!;
      const pi = priors.findIndex(
        (p, idx) => !claimedPriorIdx.has(idx) && !claimedPriorIds.has(p.id) && p.id === cand.proposedId,
      );
      if (pi >= 0) {
        assigned[ci] = priors[pi]!.id;
        claimedPriorIdx.add(pi);
        claimedPriorIds.add(priors[pi]!.id);
        preservedCount += 1;
      }
    }

    // (b) Matching declared identifier (e.g. VIS-2, openspec/specs/<name>, purpose)
    for (let ci = 0; ci < candidates.length; ci += 1) {
      if (assigned[ci] !== undefined) continue;
      const cand = candidates[ci]!;
      if (!cand.declaredId) continue;
      const declLower = cand.declaredId.toLowerCase();
      const pi = priors.findIndex(
        (p, idx) =>
          !claimedPriorIdx.has(idx) &&
          !claimedPriorIds.has(p.id) &&
          p.declaredId !== undefined &&
          p.declaredId.toLowerCase() === declLower,
      );
      if (pi >= 0) {
        assigned[ci] = priors[pi]!.id;
        claimedPriorIdx.add(pi);
        claimedPriorIds.add(priors[pi]!.id);
        preservedCount += 1;
      }
    }

    // (d before pure-position fallback) Normalized quote match or Jaccard >= 0.5 on statement/quote
    // within the same source file and kind, so inserting a new heading above a reworded goal never steals its ID.
    const contentPairs: { readonly ci: number; readonly pi: number; readonly score: number; readonly ordDist: number }[] = [];
    for (let ci = 0; ci < candidates.length; ci += 1) {
      if (assigned[ci] !== undefined) continue;
      const cand = candidates[ci]!;
      const candQuote = stripMarkdownInline(cand.quote ?? '').toLowerCase();
      const candTokens = tokenize(`${cand.statement} ${cand.quote ?? ''}`);
      for (let pi = 0; pi < priors.length; pi += 1) {
        if (claimedPriorIdx.has(pi)) continue;
        const prior = priors[pi]!;
        if (claimedPriorIds.has(prior.id)) continue;
        if (prior.kind !== cand.kind) continue;
        if (prior.primarySourceLocator !== cand.primarySourceLocator && !prior.sourceLocators.has(cand.primarySourceLocator)) {
          continue;
        }
        let score = 0;
        if (candQuote.length >= 12 && prior.normalizedQuote.length >= 12 && candQuote === prior.normalizedQuote) {
          score = 2.0;
        } else {
          const sim = jaccardSimilarity(candTokens, prior.tokens);
          if (sim >= 0.5) score = sim;
        }
        if (score > 0) {
          contentPairs.push({
            ci,
            pi,
            score,
            ordDist: Math.abs(cand.ordinalInFileAndKind - prior.ordinalInFileAndKind),
          });
        }
      }
    }
    contentPairs.sort((a, b) =>
      b.score !== a.score ? b.score - a.score : a.ordDist !== b.ordDist ? a.ordDist - b.ordDist : a.ci - b.ci,
    );
    for (const pair of contentPairs) {
      const priorId = priors[pair.pi]!.id;
      if (assigned[pair.ci] !== undefined || claimedPriorIdx.has(pair.pi) || claimedPriorIds.has(priorId)) continue;
      assigned[pair.ci] = priorId;
      claimedPriorIdx.add(pair.pi);
      claimedPriorIds.add(priorId);
      preservedCount += 1;
    }

    // (c) Same primary source file & heading position/ordinal or matching kind + overlapping source + section anchor
    const posPairs: { readonly ci: number; readonly pi: number; readonly rank: number; readonly dist: number }[] = [];
    for (let ci = 0; ci < candidates.length; ci += 1) {
      if (assigned[ci] !== undefined) continue;
      const cand = candidates[ci]!;
      for (let pi = 0; pi < priors.length; pi += 1) {
        if (claimedPriorIdx.has(pi)) continue;
        const prior = priors[pi]!;
        if (claimedPriorIds.has(prior.id)) continue;
        if (prior.kind !== cand.kind) continue;
        const samePrimary = prior.primarySourceLocator === cand.primarySourceLocator;
        const overlappingSource = samePrimary || prior.sourceLocators.has(cand.primarySourceLocator);
        if (!overlappingSource) continue;

        if (cand.sectionAnchor.length > 0 && cand.sectionAnchor === prior.sectionAnchor) {
          posPairs.push({ ci, pi, rank: 0, dist: Math.abs(cand.ordinalInFileAndKind - prior.ordinalInFileAndKind) });
        } else if (samePrimary && cand.ordinalInFileAndKind === prior.ordinalInFileAndKind) {
          const lineDist = prior.primaryLine !== null ? Math.abs(cand.primaryLine - prior.primaryLine) : 0;
          posPairs.push({ ci, pi, rank: 1, dist: lineDist });
        } else if (samePrimary && cand.ordinalInFile === prior.ordinalInFile) {
          const lineDist = prior.primaryLine !== null ? Math.abs(cand.primaryLine - prior.primaryLine) : 0;
          posPairs.push({ ci, pi, rank: 2, dist: lineDist });
        }
      }
    }
    posPairs.sort((a, b) => (a.rank !== b.rank ? a.rank - b.rank : a.dist !== b.dist ? a.dist - b.dist : a.ci - b.ci));
    for (const pair of posPairs) {
      const priorId = priors[pair.pi]!.id;
      if (assigned[pair.ci] !== undefined || claimedPriorIdx.has(pair.pi) || claimedPriorIds.has(priorId)) continue;
      assigned[pair.ci] = priorId;
      claimedPriorIdx.add(pair.pi);
      claimedPriorIds.add(priorId);
      preservedCount += 1;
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

function readOptionalPriorPolaris(dataPath: string): SurfaceRecord | null {
  let rawText: string;
  try {
    rawText = fs.readFileSync(dataPath, 'utf8');
  } catch {
    return null;
  }
  try {
    const parsed = JSON.parse(rawText) as unknown;
    const validated = validateSurfaceRecord(parsed, 'polaris');
    return validated.ok ? validated.value : null;
  } catch {
    return null;
  }
}

interface DynamicSourceSpec {
  readonly id: string;
  readonly path: string;
  readonly declaredName: string;
  readonly authorityRank: number;
  readonly defaultStanding: GoalStanding;
}

function discoverDynamicSources(files: readonly string[], usedSourceIds: Set<string>): readonly DynamicSourceSpec[] {
  const specs: DynamicSourceSpec[] = [];
  const allocateId = (base: string): string => {
    let candidate = base;
    let n = 2;
    while (usedSourceIds.has(candidate)) {
      candidate = `${base}-${n}`;
      n += 1;
    }
    usedSourceIds.add(candidate);
    return candidate;
  };

  for (let i = 0; i < files.length; i += 1) {
    const rel = files[i]!;
    if (isCredentialPath(rel)) continue;

    let match = /^openspec\/specs\/([^/]+)\/spec\.md$/u.exec(rel);
    if (match !== null) {
      specs.push({
        id: allocateId(`spec-${slugifyAscii(match[1]!)}`),
        path: rel,
        declaredName: match[1]!,
        authorityRank: 30,
        defaultStanding: 'adopted',
      });
      continue;
    }

    match = /^docs\/specs\/([^/]+)\/spec\.md$/u.exec(rel);
    if (match !== null) {
      specs.push({
        id: allocateId(`docs-spec-${slugifyAscii(match[1]!)}`),
        path: rel,
        declaredName: match[1]!,
        authorityRank: 31,
        defaultStanding: 'unstated',
      });
      continue;
    }

    match = /^docs\/specs\/([^/]+)\.md$/u.exec(rel);
    if (match !== null && !/^(?:readme|index)$/iu.test(match[1]!)) {
      specs.push({
        id: allocateId(`docs-spec-${slugifyAscii(match[1]!)}`),
        path: rel,
        declaredName: match[1]!,
        authorityRank: 32,
        defaultStanding: 'unstated',
      });
      continue;
    }

    match = /^specs\/([^/]+)\/spec\.md$/u.exec(rel);
    if (match !== null) {
      specs.push({
        id: allocateId(`spec-${slugifyAscii(match[1]!)}`),
        path: rel,
        declaredName: match[1]!,
        authorityRank: 33,
        defaultStanding: 'unstated',
      });
      continue;
    }

    match = /^specs\/([^/]+)\.md$/u.exec(rel);
    if (match !== null && !/^(?:readme|index)$/iu.test(match[1]!)) {
      specs.push({
        id: allocateId(`spec-${slugifyAscii(match[1]!)}`),
        path: rel,
        declaredName: match[1]!,
        authorityRank: 34,
        defaultStanding: 'unstated',
      });
      continue;
    }

    match = /^([^/.][^/]*)\/spec\.md$/u.exec(rel);
    if (match !== null && match[1] !== 'openspec' && match[1] !== 'docs' && match[1] !== 'specs') {
      specs.push({
        id: allocateId(`spec-${slugifyAscii(match[1]!)}`),
        path: rel,
        declaredName: match[1]!,
        authorityRank: 35,
        defaultStanding: 'unstated',
      });
      continue;
    }

    match = /^(roster|services|packages)\/([^/]+)\/MANIFESTO\.md$/u.exec(rel);
    if (match !== null) {
      const group = match[1]!;
      const name = match[2]!;
      const rank = group === 'roster' ? 40 : group === 'services' ? 41 : 42;
      specs.push({
        id: allocateId(`manifesto-${group}-${slugifyAscii(name)}`),
        path: rel,
        declaredName: name,
        authorityRank: rank,
        defaultStanding: 'unstated',
      });
    }
  }

  specs.sort((a, b) => (a.authorityRank !== b.authorityRank ? a.authorityRank - b.authorityRank : a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return specs;
}

/**
 * Deterministically inspect a pinned project, extract Polaris goals, preserve stable IDs
 * from any prior `data/polaris.json`, validate against contract 1, and write atomically.
 */
export async function recordPolaris(
  projectPath: string,
  outDir: string,
  options: RecordPolarisOptions = {},
): Promise<RecordPolarisResult> {
  const resolvedOut = path.resolve(outDir);
  const capturePath = path.join(resolvedOut, 'data', 'capture.json');

  let rawCaptureText: string;
  try {
    rawCaptureText = fs.readFileSync(capturePath, 'utf8');
  } catch (cause) {
    return {
      ok: false,
      exitCode: 2,
      error: `cannot read ${capturePath} (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'}); run \`syzygy site launch\` first`,
    };
  }

  let parsedCapture: unknown;
  try {
    parsedCapture = JSON.parse(rawCaptureText);
  } catch (cause) {
    return {
      ok: false,
      exitCode: 2,
      error: `invalid JSON in ${capturePath}: ${cause instanceof Error ? cause.message : String(cause)}`,
    };
  }

  const captureValidated = validateCaptureRecord(parsedCapture);
  if (!captureValidated.ok) {
    return { ok: false, exitCode: 2, error: `capture.json invalid: ${captureValidated.errors.join('; ')}` };
  }
  const capture: CaptureRecord = captureValidated.value;

  // Verify supplied projectPath matches capture.project.path canonically.
  const projectIntent = resolvePathIntent(path.resolve(projectPath));
  if (!projectIntent.resolved) {
    return {
      ok: false,
      exitCode: 2,
      error: `project path cannot be resolved (${projectIntent.reason}): ${projectIntent.detail}`,
    };
  }
  const capturedIntent = resolvePathIntent(path.resolve(capture.project.path));
  const capturedReal = capturedIntent.resolved ? capturedIntent.realPath : path.resolve(capture.project.path);
  if (projectIntent.realPath !== capturedReal) {
    return {
      ok: false,
      exitCode: 2,
      error: `project path ${projectIntent.realPath} does not match capture.json project.path ${capturedReal}`,
    };
  }

  const dataPath = path.join(resolvedOut, 'data', 'polaris.json');
  const priorPolaris = readOptionalPriorPolaris(dataPath);

  // List project files at the pinned revision (Git) or folder tree.
  const listRes =
    capture.project.kind === 'git'
      ? capture.revision !== null
        ? await listTrackedFiles(capture.project.path, capture.revision)
        : { ok: false as const, error: 'git capture has null revision' }
      : listFolderFiles(capture.project.path);

  const listedFiles = listRes.ok ? listRes.files : [];
  const listedSet = listRes.ok ? new Set(listedFiles) : null;
  const folderWithheldFiles = listRes.ok ? (listRes.withheldFiles ?? []) : [];
  const unreadableDirs = listRes.ok ? (listRes.unreadableDirs ?? []) : [];
  let incompleteObservation = !listRes.ok || !listRes.complete;

  const sources: SurfaceSource[] = [];
  const usedSourceIds = new Set<string>();
  const leftOut: { readonly what: string; readonly why: string }[] = [];
  const rawCandidates: GoalCandidate[] = [];

  const staticLayoutPaths = new Set<string>();
  for (const layout of [...STATIC_DOCTRINE_LAYOUTS, ...STATIC_ROADMAP_README_LAYOUTS, ...STATIC_MANIFEST_LAYOUTS]) {
    usedSourceIds.add(layout.id);
    staticLayoutPaths.add(layout.path);
  }

  for (const dirEntry of unreadableDirs) {
    let sid = `unreadable-${slugifyAscii(dirEntry.path)}`;
    let n = 2;
    while (usedSourceIds.has(sid)) {
      sid = `unreadable-${slugifyAscii(dirEntry.path)}-${n}`;
      n += 1;
    }
    usedSourceIds.add(sid);
    sources.push({
      id: sid,
      locator: dirEntry.path,
      status: 'unreadable',
      reason: dirEntry.reason,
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
    if (result.status === 'unreadable') {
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
      let sid = `withheld-${slugifyAscii(rel)}`;
      let n = 2;
      while (usedSourceIds.has(sid)) {
        sid = `withheld-${slugifyAscii(rel)}-${n}`;
        n += 1;
      }
      usedSourceIds.add(sid);
      const withheldRes = await readProjectFile(capture, rel);
      sources.push({
        id: sid,
        locator: rel,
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
    const extracted = extractMarkdownGoals({
      content: readRes.content,
      sourceId: layout.id,
      locator: layout.path,
      projectName: capture.project.name,
      tier: 'doctrine',
      authorityRank: layout.authorityRank,
      defaultStanding: layout.defaultStanding,
      allowPurpose: !hasPurpose && (!isSecondaryOverview || !hasPrimaryDoctrineGoals),
      allowGeneralOutcomes,
      leftOut,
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
  const dynamicSpecs = discoverDynamicSources(listedFiles, usedSourceIds);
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
      }),
    );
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
      allowPurpose: !hasPurpose,
      allowGeneralOutcomes: true,
      leftOut,
    });
    for (const c of extracted.candidates) {
      if (c.kind === 'purpose') hasPurpose = true;
      rawCandidates.push(c);
    }
    if (pendingProblem === undefined && extracted.problemFound !== undefined) {
      pendingProblem = extracted.problemFound;
    }
  }

  // Priority 5: Package manifests (fallback only when no prose purpose or active goal exists).
  const hasProseGoal = rawCandidates.some((c) => c.kind === 'purpose' || c.kind === 'outcome' || c.kind === 'capability');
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
  const { kept, disagreements } = reconcileCandidatesAndDisagreements(rawCandidates);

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
    return {
      id: finalIds[idx]!,
      title: cand.title,
      label: cand.label,
      sources: cand.sources,
      facts,
    };
  });

  // Build internal `part-of` links from outcomes/capabilities to purpose.
  const purposeIdx = kept.findIndex((c) => c.kind === 'purpose');
  const purposeId = purposeIdx >= 0 ? finalIds[purposeIdx]! : null;
  const purposeSourceId = purposeIdx >= 0 ? kept[purposeIdx]!.primarySourceId : null;
  const links: SurfaceLink[] = [];

  if (purposeId !== null) {
    for (let i = 0; i < kept.length; i += 1) {
      const cand = kept[i]!;
      const id = finalIds[i]!;
      if (id === purposeId) continue;
      if (cand.kind !== 'outcome' && cand.kind !== 'capability') continue;
      if (cand.primarySourceId === purposeSourceId && cand.label === 'observed') {
        links.push({
          from: id,
          relation: 'part-of',
          to: purposeId,
          label: 'observed',
          sources: cand.sources,
        });
      } else {
        links.push({
          from: id,
          relation: 'part-of',
          to: purposeId,
          label: 'inferred',
          sources: cand.sources,
          why: `Declared ${cand.kind} "${cand.title}" in ${cand.primarySourceLocator} supports the project purpose.`,
        });
      }
    }
  }

  // Construct honest headline (never fabricates a purpose when none is declared).
  const purposeEntity = purposeIdx >= 0 ? entities[purposeIdx]! : null;
  const purposeCand = purposeIdx >= 0 ? kept[purposeIdx]! : null;
  const headline: SurfaceRecord['headline'] =
    purposeEntity !== null && purposeCand !== null
      ? {
          text: trimSentence(purposeCand.statement, 200),
          label: purposeCand.label,
          sources: purposeCand.sources,
        }
      : {
          text: 'Project purpose is unknown: no inspected source declares what this project is meant to become.',
          label: 'unknown',
          reason:
            entities.length > 0
              ? 'Inspected sources declared individual goals or limits without stating an overall project purpose.'
              : 'No vision, doctrine, charter, manifesto, specification, README, or package description stated a project purpose.',
        };

  // Explicit, honest unknowns (never claims any goal is met).
  const unknowns: { readonly question: string; readonly reason: string }[] = [];
  if (!listRes.ok) {
    unknowns.push({
      question: 'Are there additional declared capability specs or component manifestos in the project?',
      reason: `Project file listing failed: ${listRes.error}`,
    });
  } else if (unreadableDirs.length > 0) {
    unknowns.push({
      question: 'Are there additional declared capability specs or manifestos inside unreadable subdirectories?',
      reason: `${unreadableDirs.length} directory/entry path(s) could not be read during folder enumeration (${unreadableDirs.map((d) => d.path).join(', ')}).`,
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

  const record: SurfaceRecord = {
    contract: SITE_CONTRACT_VERSION,
    surface: 'polaris',
    revision: capture.revision,
    headline,
    sources,
    coverage: {
      shown: entities.length,
      total: incompleteObservation ? null : entities.length,
      rule: 'Deterministic extraction across doctrine/vision/charter/manifesto, declared capability specs, component manifestos, roadmap/README (excluding delivery milestones), and package-manifest fallback.',
      ...(leftOut.length > 0 ? { leftOut } : {}),
    },
    entities,
    links,
    disagreements,
    unknowns,
  };

  const validated = validateSurfaceRecord(record, 'polaris');
  if (!validated.ok) {
    return { ok: false, exitCode: 1, error: `generated polaris.json failed contract validation: ${validated.errors.join('; ')}` };
  }

  writeJsonAtomic(dataPath, validated.value);
  return {
    ok: true,
    outDir: resolvedOut,
    dataPath,
    record: validated.value,
    preservedIds: preservedCount,
  };
}
