// PWB-REQ-002 — the nine item classes' literal extraction grammar.
//
// One function per class, each implementing the spec's "Reader definitions"
// exactly over a classified source body. The parsers are small, inert and
// line-based: ATX headings, top-level list items, pipe tables, a leading
// bold or code span, a Markdown link, and one `[butler].name` TOML key.
// They never produce HTML, never resolve links, never follow anything.
//
// Identity is `(item class, declared key)`; the repository-relative path and
// line are anchor state. Keys and statements are NFC-normalized; line-wrapped
// label whitespace is collapsed to one semantic space. There is no case
// folding, stemming or punctuation rewriting.
//
// Each class a source is assigned is read on its own (PWB-REQ-002 as amended
// by `pwb-class-granular-extraction-amendment-v1.0`). A grammar failure — a
// missing heading, a malformed row/list/TOML, a duplicate key within the
// source, an ambiguous leading label — fails that one class in that source:
// its item denominator there is Unknown and it yields none of its items, never
// a partial set. Every other class the source is assigned keeps its items. A
// list or table row that declares two or more headings at one level encloses
// that level; a heading at that level the grammar does not declare is an
// unenumerated heading: surfaced and counted, never skipped, and it mints
// nothing and fails nothing.
//
// The root index (PWB-REQ-004 as amended by the 2026-09-05
// truth-and-readiness amendment; registry `observationGrammar.rootSummary`
// and `observationGrammar.precedence`) mints no item. Its own grammar, at
// the end of this file, emits exactly two stated count declarations and the
// seven-row layer precedence table, or nothing.

import { isRecord } from '@syzygy/support';

import { normalizeRepositoryPath, posixBasename, posixDirname } from './git-tree.js';
import { isFencedAt, recognizeCodeContexts } from './markdown-code-context.js';
import {
  EXTRACTION_CLASSES,
  PILLAR_KEYS,
  PRECEDENCE_COLUMNS,
  PRECEDENCE_HEADING,
  ROOT_SUMMARY_HEADING,
  STATED_COUNT_FACTS,
} from './project-shape-profile-vocabulary.js';
import type { ExtractionClass, ManifestSource, SourceRule } from './project-shape-manifest.js';
import { grammarRowsFor, type ProjectShapeGrammarRow } from './project-shape-grammar-rows.js';
import type { ProjectShapeProfile } from './project-shape-profile.js';
import type { ResourceLimitBreach } from './pwb-types.js';
import type { ParsePassCharge, ParsePassIdentity } from './resource-ledger.js';

// ---------------------------------------------------------------------
// Vocabulary.

export const EXTRACTION_FAILURES = [
  'unsupported-source',
  'missing-heading',
  'malformed-list',
  'malformed-row',
  'malformed-toml',
  'duplicate-key',
  'ambiguous-leading-label',
] as const;
export type ExtractionFailure = (typeof EXTRACTION_FAILURES)[number];

// The six aggregate keys `project-account-section` mints, and the file that
// mints each.
export const PROJECT_ACCOUNT_KEYS = ['purpose', 'promises', 'refusals', 'architecture', 'v1-scope', 'v1-success'] as const;
export type ProjectAccountKey = (typeof PROJECT_ACCOUNT_KEYS)[number];

export const VISION_HEADINGS = {
  purpose: 'What Butlers Is',
  promises: 'What Success Looks Like',
  refusals: 'What Butlers Is Not',
  principles: 'Non-Negotiable Rules',
} as const;
export const V1_HEADINGS = { ships: 'What v1 Ships', defers: 'What v1 Defers', success: 'Success Criteria' } as const;
export const CATALOG_HEADINGS = [
  'Core Infrastructure',
  'Staffers',
  'Butlers',
  'Modules',
  'Connectors',
  'Dashboard',
  'Identity System',
  'Situational Awareness',
  'Observability',
] as const;
export const DESIGN_CONTRACT_HEADING = 'Index';
export const CRAFT_POLICY_HEADING = 'Reading Order';
export const CRAFT_POLICY_FILE_COLUMN = 'File';

export interface ExtractedItem {
  readonly class: ExtractionClass;
  readonly key: string;
  // Anchor state, never identity.
  readonly path: string;
  readonly line: number;
  // The declared statement (a section's body, a list item's own text), NFC.
  readonly statement?: string;
  // Literal context the grammar names: the catalog H3, the topology H2
  // ordinal, the roster `[butler].name`.
  readonly context?: string;
}

export interface ExtractionFailureRecord {
  readonly reason: ExtractionFailure;
  readonly class: ExtractionClass;
  readonly line?: number;
  // A heading or key the grammar expected or found twice — grammar words,
  // never body prose beyond the key itself.
  readonly detail?: string;
}

// One literal V1 catalog heading and the line it sits on: the anchor of the
// derived `catalog-count:<catalog-key>` declaration.
interface CatalogHeading {
  readonly key: string;
  readonly line: number;
}

// A heading inside an enclosing section that no row of the source's grammar
// declares: text, level and the exact (1-based) source line. It mints no item.
export interface UnenumeratedHeading {
  readonly class: ExtractionClass;
  readonly level: number;
  readonly text: string;
  readonly line: number;
}

export type ClassExtraction =
  | {
      readonly kind: 'items';
      readonly class: ExtractionClass;
      readonly items: readonly ExtractedItem[];
      readonly catalogHeadings?: readonly CatalogHeading[];
      readonly unenumeratedHeadings?: readonly UnenumeratedHeading[];
    }
  | {
      readonly kind: 'failed';
      readonly failure: ExtractionFailureRecord;
      // Headings the row encloses that no row declares, surfaced even when the
      // class fails on an entry: present only once the row's own headings
      // were all found.
      readonly unenumeratedHeadings?: readonly UnenumeratedHeading[];
    };

export type SourceExtraction =
  | {
      readonly kind: 'extracted';
      readonly path: string;
      readonly classes: readonly ExtractionClass[];
      readonly items: readonly ExtractedItem[];
      // Per class, the number of items this source declares (D).
      readonly denominators: Readonly<Partial<Record<ExtractionClass, number>>>;
      // Present only when `catalog-entry` was extracted: the nine literal
      // catalog headings, each the anchor of one derived catalog count.
      readonly catalogHeadings?: readonly CatalogHeading[];
      // Present only when a class read but left a heading undeclared: the
      // class's item denominator in this source is Unknown, and so is the
      // source's own.
      readonly unenumeratedHeadings?: readonly UnenumeratedHeading[];
      // Present only for the root index: its stated counts and precedence
      // table under the registry grammar.
      readonly rootIndex?: RootIndexExtraction;
    }
  | {
      // Some classes failed and others read. `items` and `denominators` hold
      // only the classes that read; `failures` has one record per failed
      // class, in class order.
      readonly kind: 'partial';
      readonly path: string;
      readonly classes: readonly ExtractionClass[];
      readonly items: readonly ExtractedItem[];
      readonly denominators: Readonly<Partial<Record<ExtractionClass, number>>>;
      readonly failures: readonly ExtractionFailureRecord[];
      readonly catalogHeadings?: readonly CatalogHeading[];
      readonly unenumeratedHeadings?: readonly UnenumeratedHeading[];
    }
  | {
      // No class the source is assigned reads: `failure` is the first failed
      // class's, `failures` has one record per assigned class.
      readonly kind: 'unknown';
      readonly path: string;
      readonly classes: readonly ExtractionClass[];
      readonly failure: ExtractionFailureRecord;
      readonly failures: readonly ExtractionFailureRecord[];
      readonly unenumeratedHeadings?: readonly UnenumeratedHeading[];
    }
  | {
      // The source's parse-pass budget ran out before `pass` ran: not a
      // grammar failure, a registry resource breach. `class` names the
      // extraction class that never ran; the root-index pass has none.
      readonly kind: 'over-limit';
      readonly path: string;
      readonly classes: readonly ExtractionClass[];
      readonly pass: ParsePassIdentity;
      readonly class?: ExtractionClass;
      readonly breach: ResourceLimitBreach;
    };

// ---------------------------------------------------------------------
// Inert line parsing.

const nfc = (s: string): string => s.normalize('NFC');

interface Doc {
  readonly lines: readonly string[];
  // true for lines inside a fenced code block (fence lines included).
  readonly fenced: readonly boolean[];
  readonly headings: readonly Heading[];
}

interface Heading {
  readonly level: number;
  readonly text: string;
  // 0-based index into `lines`.
  readonly index: number;
}

const ATX = /^(#{1,6})[ \t]+(.*?)[ \t]*(?:[ \t]#+[ \t]*)?$/;
// Which lines sit inside a fence is the PWB-REQ-006 profile's rule (`recognizeCodeContexts`), not a rule of this module (syzygy-bpyt.55).
// The line model stays this module's: the text splits at LF and one trailing CR is dropped, and a line is fenced when the profile
// marks its first character fenced. In a text with bare CRs a fence that opens inside an LF line therefore reaches the lines after it.
function parseDoc(text: string): Doc {
  const recognition = recognizeCodeContexts(text);
  const lines: string[] = [];
  const fenced: boolean[] = [];
  const headings: Heading[] = [];
  let offset = 0;
  for (const raw of text.split('\n')) {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    const index = lines.length;
    lines.push(line);
    const inside = isFencedAt(recognition, offset);
    offset += raw.length + 1;
    fenced.push(inside);
    if (inside) continue;
    const h = ATX.exec(line);
    if (h) headings.push({ level: (h[1] as string).length, text: nfc((h[2] as string).trim()), index });
  }
  return { lines, fenced, headings };
}

interface Range {
  readonly start: number; // first body line (0-based), exclusive of the heading
  readonly end: number; // exclusive
}

// The body of a heading: the lines after it up to the next heading whose
// level is at or above it.
function sectionOf(doc: Doc, heading: Heading): Range {
  const next = doc.headings.find((h) => h.index > heading.index && h.level <= heading.level);
  return { start: heading.index + 1, end: next === undefined ? doc.lines.length : next.index };
}

function headingsOf(doc: Doc, level: number | undefined, text: string): readonly Heading[] {
  return doc.headings.filter((h) => (level === undefined || h.level === level) && h.text === nfc(text));
}

function bodyText(doc: Doc, range: Range): string {
  return nfc(
    doc.lines
      .slice(range.start, range.end)
      .join('\n')
      .trim(),
  );
}

interface ListItem {
  readonly ordered: boolean;
  readonly text: string; // NFC, the complete inert item including continuations
  readonly line: number; // 1-based
}

const ORDERED_ITEM = /^(\d+)[.)][ \t]+(.*)$/;
const UNORDERED_ITEM = /^[-*+][ \t]+(.*)$/;

// Top-level list items in a range. The item patterns are anchored at column
// 0, so indented continuations and nested lists mint nothing of their own.
// Indented continuation lines remain part of the declaration instead of
// truncating a wrapped project statement to its marker line.
function topLevelListItems(doc: Doc, range: Range): readonly ListItem[] {
  const items: ListItem[] = [];
  for (let i = range.start; i < range.end; i += 1) {
    if (doc.fenced[i]) continue;
    const line = doc.lines[i] as string;
    const ordered = ORDERED_ITEM.exec(line);
    if (ordered) {
      const continuation: string[] = [];
      let cursor = i + 1;
      while (cursor < range.end && !doc.fenced[cursor]) {
        const next = doc.lines[cursor] as string;
        if (ORDERED_ITEM.test(next) || UNORDERED_ITEM.test(next)) break;
        if (next.trim() === '' || /^[ \t]+\S/.test(next)) {
          continuation.push(next.trim());
          cursor += 1;
          continue;
        }
        break;
      }
      items.push({ ordered: true, text: nfc([(ordered[2] as string).trim(), ...continuation].join('\n').trim()), line: i + 1 });
      i = cursor - 1;
      continue;
    }
    const unordered = UNORDERED_ITEM.exec(line);
    if (unordered) {
      const continuation: string[] = [];
      let cursor = i + 1;
      while (cursor < range.end && !doc.fenced[cursor]) {
        const next = doc.lines[cursor] as string;
        if (ORDERED_ITEM.test(next) || UNORDERED_ITEM.test(next)) break;
        if (next.trim() === '' || /^[ \t]+\S/.test(next)) {
          continuation.push(next.trim());
          cursor += 1;
          continue;
        }
        break;
      }
      items.push({ ordered: false, text: nfc([(unordered[1] as string).trim(), ...continuation].join('\n').trim()), line: i + 1 });
      i = cursor - 1;
    }
  }
  return items;
}

interface Table {
  readonly header: readonly string[];
  readonly rows: readonly { readonly cells: readonly string[]; readonly line: number }[];
  readonly line: number; // 1-based header line
  readonly malformedRowLine?: number;
}

const DELIMITER_ROW = /^\|?[ \t]*:?-+:?[ \t]*(\|[ \t]*:?-+:?[ \t]*)*\|?$/;

function splitCells(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i] as string;
    if (ch === '\\' && line[i + 1] === '|') {
      current += '|';
      i += 1;
    } else if (ch === '|') {
      cells.push(current);
      current = '';
    } else current += ch;
  }
  cells.push(current);
  if (line.trimStart().startsWith('|')) cells.shift();
  if (line.trimEnd().endsWith('|') && !line.trimEnd().endsWith('\\|')) cells.pop();
  return cells.map((c) => nfc(c.trim()));
}

// Pipe tables in a range: a header row, a delimiter row, then body rows
// until the first non-table line. A body row whose cell count differs from
// the header's marks the table malformed.
function tablesOf(doc: Doc, range: Range): readonly Table[] {
  const tables: Table[] = [];
  let i = range.start;
  while (i < range.end) {
    const line = doc.lines[i] as string;
    const next = doc.lines[i + 1];
    if (!doc.fenced[i] && line.trimStart().startsWith('|') && i + 1 < range.end && next !== undefined && DELIMITER_ROW.test(next.trim())) {
      const header = splitCells(line);
      const rows: { cells: string[]; line: number }[] = [];
      let malformedRowLine: number | undefined;
      let j = i + 2;
      while (j < range.end && !doc.fenced[j] && (doc.lines[j] as string).trimStart().startsWith('|')) {
        const cells = splitCells(doc.lines[j] as string);
        if (cells.length !== header.length && malformedRowLine === undefined) malformedRowLine = j + 1;
        rows.push({ cells, line: j + 1 });
        j += 1;
      }
      tables.push(malformedRowLine === undefined ? { header, rows, line: i + 1 } : { header, rows, line: i + 1, malformedRowLine });
      i = j;
      continue;
    }
    i += 1;
  }
  return tables;
}

const LEADING_BOLD = /^(?:\*\*([\s\S]+?)\*\*|__([\s\S]+?)__)/;
const LEADING_CODE = /^`([^`\n]+?)`/;
const LINK = /^\[([^\]]*)\]\(([^)\s]*)(?:[ \t]+"[^"]*")?\)$/;
const DASH_AFTER_LABEL = /^\s*[-–—]/;
const declarationKey = (value: string): string => nfc(value.trim().replace(/\s+/g, ' '));

// ---------------------------------------------------------------------
// Failure helpers.

function failed(reason: ExtractionFailure, cls: ExtractionClass, line?: number, detail?: string): ClassExtraction {
  return {
    kind: 'failed',
    failure: { reason, class: cls, ...(line === undefined ? {} : { line }), ...(detail === undefined ? {} : { detail }) },
  };
}

function items(cls: ExtractionClass, list: readonly ExtractedItem[]): ClassExtraction {
  const seen = new Set<string>();
  for (const item of list) {
    if (seen.has(item.key)) return failed('duplicate-key', cls, item.line, item.key);
    seen.add(item.key);
  }
  return { kind: 'items', class: cls, items: list };
}

function oneHeading(doc: Doc, level: number | undefined, text: string, cls: ExtractionClass): Heading | ClassExtraction {
  const found = headingsOf(doc, level, text);
  if (found.length === 0) return failed('missing-heading', cls, undefined, text);
  if (found.length > 1) return failed('duplicate-key', cls, (found[1] as Heading).index + 1, text);
  return found[0] as Heading;
}

const isFailure = (v: Heading | ClassExtraction): v is ClassExtraction => 'kind' in v;

type DeclaredHeading = ProjectShapeProfile['rootSummary']['heading'];

// ---------------------------------------------------------------------
// The nine classes.

function readAccountSection(path: string, doc: Doc, key: string, headings?: readonly DeclaredHeading[]): ClassExtraction {
  const normalizedKey = nfc(key);
  const cls: ExtractionClass = 'project-account-section';
  if (headings === undefined) {
    const h2s = doc.headings.filter(h => h.level === 2);
    if (h2s.length === 0) return failed('missing-heading', cls, undefined, 'any H2');
    const statement = h2s.map(h => `${h.text}\n\n${bodyText(doc, sectionOf(doc, h))}`.trim()).join('\n\n');
    return items(cls, [{ class: cls, key: normalizedKey, path, line: (h2s[0] as Heading).index + 1, statement }]);
  }
  const [first, second] = headings;
  if (first === undefined) return failed('unsupported-source', cls, undefined, 'invalid profile extraction row');
  const h = oneHeading(doc, first.level, first.text, cls);
  if (isFailure(h)) return h;
  let statement = bodyText(doc, sectionOf(doc, h));
  if (second !== undefined) {
    const next = oneHeading(doc, second.level, second.text, cls);
    if (isFailure(next)) return next;
    statement = `${h.text}\n\n${statement}\n\n${next.text}\n\n${bodyText(doc, sectionOf(doc, next))}`.trim();
  }
  return items(cls, [{ class: cls, key: normalizedKey, path, line: h.index + 1, statement }]);
}

export function extractProjectAccountSections(path: string, doc: Doc): ClassExtraction {
  const cls: ExtractionClass = 'project-account-section';
  const base = posixBasename(path);
  let rows: readonly (readonly [ProjectAccountKey, ...string[]])[];
  switch (base) {
    case 'vision.md':
      rows = [['purpose', VISION_HEADINGS.purpose], ['promises', VISION_HEADINGS.promises], ['refusals', VISION_HEADINGS.refusals]];
      break;
    case 'architecture.md':
      rows = [['architecture']];
      break;
    case 'v1.md':
      rows = [['v1-scope', V1_HEADINGS.ships, V1_HEADINGS.defers], ['v1-success', V1_HEADINGS.success]];
      break;
    default:
      return failed('unsupported-source', cls, undefined, base);
  }
  const out: ExtractedItem[] = [];
  for (const [key, ...texts] of rows) {
    const result = readAccountSection(path, doc, key, texts.length === 0 ? undefined : texts.map(text => ({ level: 2, text })));
    if (result.kind === 'failed') return result;
    for (const item of result.items) out.push(item);
  }
  return items(cls, out);
}

function readPrinciples(path: string, doc: Doc, headings: readonly DeclaredHeading[]): ClassExtraction {
  const cls: ExtractionClass = 'principle';
  const out: ExtractedItem[] = [];
  for (const heading of headings) {
    const h = oneHeading(doc, heading.level, heading.text, cls);
    if (isFailure(h)) return h;
    const list = topLevelListItems(doc, sectionOf(doc, h));
    if (list.length === 0) return failed('malformed-list', cls, h.index + 1, 'no top-level decimal list');
    for (const item of list) {
      if (!item.ordered) return failed('malformed-list', cls, item.line, 'not a decimal-list item');
      const bold = LEADING_BOLD.exec(item.text);
      const key = bold?.[1] ?? bold?.[2];
      if (key === undefined || key.trim().length === 0) return failed('ambiguous-leading-label', cls, item.line);
      out.push({ class: cls, key: declarationKey(key), path, line: item.line, statement: item.text });
    }
  }
  return items(cls, out);
}

export function extractPrinciples(path: string, doc: Doc): ClassExtraction {
  const base = posixBasename(path);
  return base === 'vision.md'
    ? readPrinciples(path, doc, [{ level: 2, text: VISION_HEADINGS.principles }])
    : failed('unsupported-source', 'principle', undefined, base);
}

function readSuccessCriteria(path: string, doc: Doc, headings: readonly DeclaredHeading[], prefix: string): ClassExtraction {
  const cls: ExtractionClass = 'success-criterion';
  const normalizedPrefix = nfc(prefix);
  const out: ExtractedItem[] = [];
  for (const heading of headings) {
    const h = oneHeading(doc, heading.level, heading.text, cls);
    if (isFailure(h)) return h;
    const list = topLevelListItems(doc, sectionOf(doc, h));
    if (list.length === 0) return failed('malformed-list', cls, h.index + 1, 'no top-level list');
    for (const item of list) {
      out.push({ class: cls, key: `${normalizedPrefix}:${out.length + 1}`, path, line: item.line, statement: item.text });
    }
  }
  return items(cls, out);
}

export function extractSuccessCriteria(path: string, doc: Doc): ClassExtraction {
  const base = posixBasename(path);
  if (base === 'vision.md') return readSuccessCriteria(path, doc, [{ level: 2, text: VISION_HEADINGS.promises }], 'vision');
  if (base === 'v1.md') return readSuccessCriteria(path, doc, [{ level: 2, text: V1_HEADINGS.success }], 'v1');
  return failed('unsupported-source', 'success-criterion', undefined, base);
}

// Every heading the Butlers grammar declares in v1.md, with its level: the
// three level-2 sections of `project-account-section` and
// `success-criterion`, and the nine level-3 catalog headings.
const V1_DECLARED_HEADINGS: readonly DeclaredHeading[] = [
  { level: 2, text: V1_HEADINGS.ships },
  { level: 2, text: V1_HEADINGS.defers },
  { level: 2, text: V1_HEADINGS.success },
  ...CATALOG_HEADINGS.map((text): DeclaredHeading => ({ level: 3, text })),
];

// The headings at `level` that a row declaring `rowHeadings` (two or more, at
// that level) encloses and that no row declares. The enclosed area is the
// section of each heading one level higher that holds one of the row's
// headings, or the whole file when the level is 1 or no such heading holds
// one. `declared` is every heading any row of the source's grammar declares.
function unenumeratedHeadingsOf(
  doc: Doc,
  cls: ExtractionClass,
  level: number,
  rowHeadings: readonly Heading[],
  declared: readonly DeclaredHeading[],
): readonly UnenumeratedHeading[] {
  const holders = new Map<number, Range>();
  if (level > 1) {
    for (const row of rowHeadings) {
      const parent = [...doc.headings].reverse().find((h) => h.index < row.index && h.level === level - 1);
      if (parent === undefined) continue;
      const range = sectionOf(doc, parent);
      if (range.end > row.index) holders.set(parent.index, range);
    }
  }
  const areas: readonly Range[] = holders.size === 0 ? [{ start: 0, end: doc.lines.length }] : [...holders.values()];
  const found: UnenumeratedHeading[] = [];
  for (const h of doc.headings) {
    if (h.level !== level) continue;
    if (!areas.some((area) => h.index >= area.start && h.index < area.end)) continue;
    if (declared.some((d) => (d.level === undefined || d.level === level) && nfc(d.text) === h.text)) continue;
    found.push({ class: cls, level, text: h.text, line: h.index + 1 });
  }
  return found;
}

function undeclaredRowHeadings(
  doc: Doc,
  cls: ExtractionClass,
  headings: readonly DeclaredHeading[],
  found: readonly Heading[],
  declared: readonly DeclaredHeading[],
): readonly UnenumeratedHeading[] {
  return [1, 2, 3, 4, 5, 6].flatMap(level =>
    headings.filter(heading => heading.level === level).length < 2
      ? []
      : unenumeratedHeadingsOf(doc, cls, level, found.filter(heading => heading.level === level), declared));
}

function readCatalogEntries(
  path: string,
  doc: Doc,
  headings: readonly DeclaredHeading[],
  declared: readonly DeclaredHeading[],
): ClassExtraction {
  const cls: ExtractionClass = 'catalog-entry';
  const out: ExtractedItem[] = [];
  const catalogHeadings: CatalogHeading[] = [];
  const found = headings.map(({ level, text }) => oneHeading(doc, level, text, cls));
  const rowHeadings = found.filter((h): h is Heading => !isFailure(h));
  // Two declared headings at one level close it, including when the
  // declared headings could not be read.
  const unenumeratedHeadings = undeclaredRowHeadings(doc, cls, headings, rowHeadings, declared);
  const surfaced = unenumeratedHeadings.length === 0 ? {} : { unenumeratedHeadings };
  const fail = (reason: ExtractionFailure, line: number, detail?: string): ClassExtraction => ({ ...(failed(reason, cls, line, detail) as { kind: 'failed'; failure: ExtractionFailureRecord }), ...surfaced });
  for (const [i, h] of found.entries()) {
    if (isFailure(h)) return { ...h, ...surfaced };
    const headingText = nfc((headings[i] as DeclaredHeading).text);
    catalogHeadings.push({ key: headingText, line: h.index + 1 });
    for (const item of topLevelListItems(doc, sectionOf(doc, h))) {
      if (item.ordered) return fail('malformed-list', item.line, 'not an unordered-list item');
      const bold = LEADING_BOLD.exec(item.text);
      const code = LEADING_CODE.exec(item.text);
      const match = bold ?? code;
      const label = bold ? (bold[1] ?? bold[2]) : code?.[1];
      if (match === null || match === undefined || label === undefined || label.trim().length === 0) return fail('ambiguous-leading-label', item.line);
      if (!DASH_AFTER_LABEL.test(item.text.slice(match[0].length))) return fail('ambiguous-leading-label', item.line);
      out.push({ class: cls, key: declarationKey(label), path, line: item.line, statement: item.text, context: headingText });
    }
  }
  const result = items(cls, out);
  if (result.kind !== 'items') return { ...result, ...surfaced };
  return { ...result, catalogHeadings, ...surfaced };
}

export function extractCatalogEntries(path: string, doc: Doc): ClassExtraction {
  if (posixBasename(path) !== 'v1.md') return failed('unsupported-source', 'catalog-entry', undefined, posixBasename(path));
  return readCatalogEntries(path, doc, CATALOG_HEADINGS.map(text => ({ level: 3, text })), V1_DECLARED_HEADINGS);
}

function headedTable(doc: Doc, { text: headingText, level }: DeclaredHeading, cls: ExtractionClass): Table | ClassExtraction {
  const found = headingsOf(doc, level, headingText);
  if (found.length === 0) return failed('missing-heading', cls, undefined, headingText);
  if (found.length > 1) return failed('duplicate-key', cls, (found[1] as Heading).index + 1, headingText);
  const heading = found[0] as Heading;
  const tables = tablesOf(doc, sectionOf(doc, heading));
  const table = tables[0];
  if (table === undefined) return failed('malformed-row', cls, heading.index + 1, 'no table');
  if (table.malformedRowLine !== undefined) return failed('malformed-row', cls, table.malformedRowLine, 'column count');
  return table;
}

const isTableFailure = (v: Table | ClassExtraction): v is ClassExtraction => 'kind' in v;

function readDesignContracts(path: string, doc: Doc, headings: readonly DeclaredHeading[]): ClassExtraction {
  const cls: ExtractionClass = 'design-contract';
  const out: ExtractedItem[] = [];
  for (const heading of headings) {
    const table = headedTable(doc, heading, cls);
    if (isTableFailure(table)) return table;
    for (const row of table.rows) {
      const link = LINK.exec(row.cells[0] ?? '');
      const text = link?.[1]?.trim();
      if (text === undefined || text.length === 0) return failed('malformed-row', cls, row.line, 'first column is not a link');
      out.push({ class: cls, key: nfc(text), path, line: row.line });
    }
  }
  return items(cls, out);
}

export function extractDesignContracts(path: string, doc: Doc): ClassExtraction {
  return posixBasename(path) === 'README.md'
    ? readDesignContracts(path, doc, [{ text: DESIGN_CONTRACT_HEADING }])
    : failed('unsupported-source', 'design-contract', undefined, posixBasename(path));
}

const BASELINE_SPEC = /^openspec\/specs\/([^/]+)\/spec\.md$/;

export function extractBaselineSpec(path: string, key = BASELINE_SPEC.exec(path)?.[1]): ClassExtraction {
  const cls: ExtractionClass = 'baseline-spec';
  if (key === undefined) return failed('unsupported-source', cls, undefined, path);
  return items(cls, [{ class: cls, key: nfc(key), path, line: 1 }]);
}

const ORDINAL_H2 = /^(\d+[a-z]?)(?![\w])/;

function readTopologyComponents(path: string, doc: Doc): ClassExtraction {
  const cls: ExtractionClass = 'topology-component';
  const ordinalH2s = doc.headings.filter((h) => h.level === 2 && ORDINAL_H2.test(h.text));
  if (ordinalH2s.length === 0) return failed('missing-heading', cls, undefined, 'H2 beginning with a decimal ordinal');
  const out: ExtractedItem[] = [];
  for (const h of ordinalH2s) {
    const ordinal = (ORDINAL_H2.exec(h.text) as RegExpExecArray)[1] as string;
    for (const table of tablesOf(doc, sectionOf(doc, h))) {
      if (table.malformedRowLine !== undefined) return failed('malformed-row', cls, table.malformedRowLine, 'column count');
      for (const row of table.rows) {
        const cell = row.cells[0] ?? '';
        const bold = LEADING_BOLD.exec(cell);
        const label = bold?.[1] ?? bold?.[2];
        if (bold === null || label === undefined || label.trim().length === 0 || bold[0].length !== cell.length) {
          return failed('malformed-row', cls, row.line, 'first column is not a bold label');
        }
        out.push({ class: cls, key: `${ordinal}:${nfc(label.trim())}`, path, line: row.line, context: ordinal });
      }
    }
  }
  return items(cls, out);
}

export function extractTopologyComponents(path: string, doc: Doc): ClassExtraction {
  return posixBasename(path) === 'components.md'
    ? readTopologyComponents(path, doc)
    : failed('unsupported-source', 'topology-component', undefined, posixBasename(path));
}

function readCraftPolicies(path: string, doc: Doc, headings: readonly DeclaredHeading[], fileColumn: string): ClassExtraction {
  const cls: ExtractionClass = 'craft-policy';
  const out: ExtractedItem[] = [];
  for (const heading of headings) {
    const table = headedTable(doc, heading, cls);
    if (isTableFailure(table)) return table;
    const column = table.header.indexOf(nfc(fileColumn));
    if (column < 0) return failed('malformed-row', cls, table.line, `no ${fileColumn} column`);
    for (const row of table.rows) {
      const link = LINK.exec(row.cells[column] ?? '');
      const target = link?.[2]?.split('#')[0] ?? '';
      const base = posixBasename(target);
      if (target.length === 0 || base.length === 0) return failed('malformed-row', cls, row.line, `${fileColumn} column is not a link`);
      out.push({ class: cls, key: nfc(base), path, line: row.line });
    }
  }
  return items(cls, out);
}

export function extractCraftPolicies(path: string, doc: Doc): ClassExtraction {
  return posixBasename(path) === 'README.md'
    ? readCraftPolicies(path, doc, [{ text: CRAFT_POLICY_HEADING }], CRAFT_POLICY_FILE_COLUMN)
    : failed('unsupported-source', 'craft-policy', undefined, posixBasename(path));
}

const ROSTER_TOML = /^roster\/([^/]+)\/butler\.toml$/;
const TOML_TABLE = /^\[([^\]]+)\][ \t]*(?:#.*)?$/;
const TOML_VALUE = /^(?:"((?:[^"\\]|\\.)*)"|'([^']*)')[ \t]*(?:#.*)?$/;

export function extractRosterIdentity(
  path: string,
  doc: Doc,
  key = ROSTER_TOML.exec(path)?.[1],
  tableName = 'butler',
  field = 'name',
): ClassExtraction {
  const cls: ExtractionClass = 'roster-identity';
  if (key === undefined) return failed('unsupported-source', cls, undefined, path);
  let inTable = false;
  let tableCount = 0;
  let name: string | undefined;
  let nameLine: number | undefined;
  for (let i = 0; i < doc.lines.length; i += 1) {
    const line = (doc.lines[i] as string).trim();
    if (line.length === 0 || line.startsWith('#')) continue;
    const table = TOML_TABLE.exec(line);
    if (table) {
      inTable = table[1]?.trim() === tableName;
      if (inTable) tableCount += 1;
      continue;
    }
    if (!inTable) continue;
    const equals = line.indexOf('=');
    if (equals < 0 || line.slice(0, equals).replace(/[ \t]*$/, '') !== field) continue;
    const n = TOML_VALUE.exec(line.slice(equals + 1).replace(/^[ \t]*/, ''));
    if (n) {
      if (name !== undefined) return failed('malformed-toml', cls, i + 1, `${field} repeated`);
      name = nfc((n[1] ?? n[2] ?? '').trim());
      nameLine = i + 1;
    }
  }
  if (tableCount === 0) return failed('malformed-toml', cls, undefined, `no [${tableName}] table`);
  if (tableCount > 1) return failed('malformed-toml', cls, undefined, `[${tableName}] table repeated`);
  if (name === undefined || name.length === 0) return failed('malformed-toml', cls, nameLine, `[${tableName}].${field} empty or missing`);
  return items(cls, [{ class: cls, key: nfc(key), path, line: nameLine ?? 1, context: name }]);
}

// ---------------------------------------------------------------------
// Dispatch.

export function extractClass(cls: ExtractionClass, path: string, text: string): ClassExtraction {
  if (!(EXTRACTION_CLASSES as readonly string[]).includes(cls)) return failed('unsupported-source', cls, undefined, String(cls));
  const doc = parseDoc(text);
  switch (cls) {
    case 'project-account-section':
      return extractProjectAccountSections(path, doc);
    case 'principle':
      return extractPrinciples(path, doc);
    case 'success-criterion':
      return extractSuccessCriteria(path, doc);
    case 'catalog-entry':
      return extractCatalogEntries(path, doc);
    case 'design-contract':
      return extractDesignContracts(path, doc);
    case 'baseline-spec':
      return extractBaselineSpec(path);
    case 'topology-component':
      return extractTopologyComponents(path, doc);
    case 'craft-policy':
      return extractCraftPolicies(path, doc);
    case 'roster-identity':
      return extractRosterIdentity(path, doc);
  }
}

// Extracts every class the manifest assigned to one classified source, each
// on its own: a failing class yields none of its items and leaves every other
// class's items in place. The source is `extracted` when every class reads,
// `partial` when some fail and some read, and `unknown` when none reads.
//
// With a ledger charge in force each class is one registry pass over the
// decoded source (its parse is the helper traversal charged to that named
// pass); a spent budget makes the whole source over-limit before the
// extractor that would have exceeded it runs: a breach leaves no class that
// reads.
export const EXTRACTION_PASSES: Readonly<Record<ExtractionClass, ParsePassIdentity>> = {
  'project-account-section': 'project-account-extraction',
  principle: 'declared-item-extraction',
  'success-criterion': 'declared-item-extraction',
  'catalog-entry': 'declared-item-extraction',
  'design-contract': 'declared-item-extraction',
  'baseline-spec': 'declared-item-extraction',
  'topology-component': 'declared-item-extraction',
  'craft-policy': 'declared-item-extraction',
  'roster-identity': 'declared-item-extraction',
};

export const ROOT_INDEX_PASS: ParsePassIdentity = 'fact-and-precedence-extraction';

type ExtractionSource = Pick<ManifestSource, 'path' | 'extractionClasses'>
  & Partial<Pick<ManifestSource, 'rule' | 'pillar' | 'declaredBy' | 'treePopulation'>>;

function rowsForSource(profile: Pick<ProjectShapeProfile, 'grammarRows'>, source: ExtractionSource): readonly ProjectShapeGrammarRow[] {
  const declaredRoot = source.declaredBy === undefined ? undefined : posixDirname(source.declaredBy);
  const relativePath = declaredRoot !== undefined && source.path.startsWith(`${declaredRoot}/`)
    ? source.path.slice(declaredRoot.length + 1)
    : undefined;
  return grammarRowsFor(profile, { rule: source.rule, pillar: source.pillar, relativePath });
}

const MARKDOWN_ROW_KINDS: Partial<Record<ExtractionClass, readonly [string, string]>> = {
  'project-account-section': ['heading-section', 'fixed'],
  principle: ['top-level-decimal-list', 'leading-bold'],
  'success-criterion': ['top-level-list', 'prefixed-ordinal'],
  'catalog-entry': ['top-level-bulleted-list', 'leading-bold-or-code'],
  'design-contract': ['first-table-rows', 'first-cell-link-text'],
  'topology-component': ['ordinal-section-table-rows', 'ordinal-and-label'],
  'craft-policy': ['first-table-rows', 'link-target-basename'],
};

const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

function validHeading(value: unknown): value is DeclaredHeading {
  return isRecord(value) && nonEmpty(value.text)
    && (value.level === undefined || (typeof value.level === 'number' && Number.isInteger(value.level) && value.level >= 1 && value.level <= 6));
}

function validProfileRow(row: ProjectShapeGrammarRow): boolean {
  const { class: cls, source, container, itemKey } = row;
  if (!isRecord(source) || !isRecord(container) || !isRecord(itemKey)) return false;
  if (cls === 'baseline-spec') {
    return source.rule === 'baseline-spec-tree' && container.kind === 'tree-path' && itemKey.kind === 'tree-key';
  }
  if (cls === 'roster-identity') {
    return source.rule === 'roster-tree' && container.kind === 'toml-table-field' && itemKey.kind === 'tree-key'
      && nonEmpty(container.table) && container.table.trim() === container.table && !/[\[\]\r\n]/.test(container.table)
      && typeof container.field === 'string' && /^[A-Za-z0-9_-]+$/.test(container.field);
  }
  if ((source.rule !== 'pillar-index' && source.rule !== 'pillar-named-file') || !PILLAR_KEYS.includes(source.pillar)) return false;
  if (source.rule === 'pillar-named-file' && (!nonEmpty(source.relativePath)
      || normalizeRepositoryPath(source.relativePath) !== source.relativePath)) return false;
  const pair = MARKDOWN_ROW_KINDS[cls];
  if (pair === undefined || itemKey.kind !== pair[1]) return false;
  if (itemKey.kind === 'fixed' && !nonEmpty(itemKey.key)) return false;
  if (itemKey.kind === 'prefixed-ordinal' && !nonEmpty(itemKey.prefix)) return false;
  if (itemKey.kind === 'link-target-basename' && !nonEmpty(itemKey.column)) return false;
  if (cls === 'project-account-section' && container.kind === 'every-level-2-section') return true;
  if (container.kind !== pair[0]) return false;
  if (container.kind === 'ordinal-section-table-rows') return true;
  return 'headings' in container && Array.isArray(container.headings)
    && container.headings.length > 0 && container.headings.every(validHeading)
    && (container.kind !== 'heading-section' || container.headings.length <= 2);
}

export function unreadableProfileClasses(profile: ProjectShapeProfile): readonly ExtractionClass[] {
  return EXTRACTION_CLASSES.filter(cls => {
    if (!profile.extractionClasses.includes(cls)) return true;
    const rows = profile.grammarRows.filter(row => row.class === cls);
    return rows.length === 0 || rows.some(row => !validProfileRow(row))
      || ((cls === 'baseline-spec' || cls === 'roster-identity') && rows.length !== 1);
  });
}

function readMarkdownRow(path: string, doc: Doc, row: ProjectShapeGrammarRow, declared: readonly DeclaredHeading[]): ClassExtraction {
  const { class: cls, container, itemKey } = row;
  switch (container.kind) {
    case 'heading-section':
      if (itemKey.kind === 'fixed') return readAccountSection(path, doc, itemKey.key, container.headings);
      break;
    case 'every-level-2-section':
      if (itemKey.kind === 'fixed') return readAccountSection(path, doc, itemKey.key);
      break;
    case 'top-level-decimal-list':
      return readPrinciples(path, doc, container.headings);
    case 'top-level-list':
      if (itemKey.kind === 'prefixed-ordinal') return readSuccessCriteria(path, doc, container.headings, itemKey.prefix);
      break;
    case 'top-level-bulleted-list':
      return readCatalogEntries(path, doc, container.headings, declared);
    case 'first-table-rows':
      if (itemKey.kind === 'link-target-basename') return readCraftPolicies(path, doc, container.headings, itemKey.column);
      return readDesignContracts(path, doc, container.headings);
    case 'ordinal-section-table-rows':
      return readTopologyComponents(path, doc);
  }
  return failed('unsupported-source', cls, undefined, 'invalid profile extraction row');
}

function rowHeadings(row: ProjectShapeGrammarRow): readonly DeclaredHeading[] {
  const { container } = row;
  return isRecord(container) && 'headings' in container && Array.isArray(container.headings)
    ? container.headings.filter(validHeading)
    : [];
}

function extractSelectedClass(
  cls: ExtractionClass,
  source: ExtractionSource,
  text: string,
  sourceRows: readonly ProjectShapeGrammarRow[],
): ClassExtraction {
  const { path, treePopulation } = source;
  const rows = sourceRows.filter(row => row.class === cls);
  const row = rows[0];
  if (row === undefined) return failed('unsupported-source', cls, undefined, 'missing profile extraction row');
  if (row.container.kind === 'tree-path') return extractBaselineSpec(path, treePopulation?.key);
  const doc = parseDoc(text);
  if (row.container.kind === 'toml-table-field') {
    return extractRosterIdentity(path, doc, treePopulation?.key, row.container.table, row.container.field);
  }
  const declared = sourceRows.flatMap(rowHeadings);
  const found: ExtractedItem[] = [];
  const unenumerated: UnenumeratedHeading[] = [];
  let catalogHeadings: readonly CatalogHeading[] | undefined;
  for (const selected of rows) {
    const result = readMarkdownRow(path, doc, selected, declared);
    if (selected.container.kind !== 'heading-section' && selected.container.kind !== 'top-level-bulleted-list') {
      const headings = rowHeadings(selected);
      if (headings.length > 1) {
        const found = headings.flatMap(({ level, text }) => {
          const matches = headingsOf(doc, level, text);
          return matches.length === 1 ? matches : [];
        });
        for (const heading of undeclaredRowHeadings(doc, cls, headings, found, declared)) unenumerated.push(heading);
      }
    }
    for (const heading of result.unenumeratedHeadings ?? []) unenumerated.push(heading);
    if (result.kind === 'failed') {
      return unenumerated.length === 0 ? result : { ...result, unenumeratedHeadings: unenumerated };
    }
    for (const item of result.items) found.push(item);
    if (result.catalogHeadings !== undefined) catalogHeadings = [...(catalogHeadings ?? []), ...result.catalogHeadings];
  }
  const result = items(cls, found);
  const surfaced = unenumerated.length === 0 ? {} : { unenumeratedHeadings: unenumerated };
  return result.kind === 'items' && catalogHeadings !== undefined
    ? { ...result, catalogHeadings, ...surfaced }
    : { ...result, ...surfaced };
}

export function extractSource(
  source: ExtractionSource,
  text: string,
  charge?: ParsePassCharge,
  profile?: ProjectShapeProfile,
  unreadableClasses: readonly ExtractionClass[] = profile === undefined ? [] : unreadableProfileClasses(profile),
): SourceExtraction {
  const { path } = source;
  const classes = source.extractionClasses;
  const all: ExtractedItem[] = [];
  const denominators: Partial<Record<ExtractionClass, number>> = {};
  let catalogHeadings: readonly CatalogHeading[] | undefined;
  const failures: ExtractionFailureRecord[] = [];
  const unenumerated: UnenumeratedHeading[] = [];
  const rows = profile === undefined ? undefined : rowsForSource(profile, source);
  for (const cls of classes) {
    const breach = charge?.(EXTRACTION_PASSES[cls]);
    if (breach !== undefined) return { kind: 'over-limit', path, classes, pass: EXTRACTION_PASSES[cls], class: cls, breach };
    const result = unreadableClasses.includes(cls)
      ? failed('unsupported-source', cls, undefined, 'invalid profile extraction row')
      : rows === undefined
        ? extractClass(cls, path, text)
        : extractSelectedClass(cls, source, text, rows);
    if (result.kind === 'failed') {
      failures.push(result.failure);
      for (const heading of result.unenumeratedHeadings ?? []) unenumerated.push(heading);
      continue;
    }
    // One item at a time: a spread argument list is bounded by the stack, and a class may hold any number of items.
    for (const item of result.items) all.push(item);
    denominators[cls] = result.items.length;
    if (result.catalogHeadings !== undefined) catalogHeadings = result.catalogHeadings;
    for (const heading of result.unenumeratedHeadings ?? []) unenumerated.push(heading);
  }
  const surfaced = unenumerated.length === 0 ? {} : { unenumeratedHeadings: unenumerated };
  if (failures.length > 0 && failures.length === classes.length) return { kind: 'unknown', path, classes, failure: failures[0] as ExtractionFailureRecord, failures, ...surfaced };
  if (failures.length > 0) {
    return { kind: 'partial', path, classes, items: all, denominators, failures, ...(catalogHeadings === undefined ? {} : { catalogHeadings }), ...surfaced };
  }
  const extracted: SourceExtraction = { kind: 'extracted', path, classes, items: all, denominators, ...(catalogHeadings === undefined ? {} : { catalogHeadings }), ...surfaced };
  if ((source.rule as SourceRule | undefined) !== 'root-index') return extracted;
  // The root index's own pass: one traversal for the stated counts and the
  // precedence table together, charged under the registry identity.
  const breach = charge?.(ROOT_INDEX_PASS);
  if (breach !== undefined) return { kind: 'over-limit', path, classes, pass: ROOT_INDEX_PASS, breach };
  return { ...extracted, rootIndex: extractRootIndex(text, profile) };
}

// ---------------------------------------------------------------------
// The root index (PWB-REQ-004 as amended; registry `observationGrammar`).
//
// Two grammars, both closed. The root summary emits exactly two stated
// counts: under the exact H2 `Key Architectural Facts`, the one unordered
// item whose leading bold label is `<decimal> daemons` and whose own text
// carries the exact cardinal form `<decimal> staffers ... + <decimal>
// domain butlers` declares `catalog-count:Staffers` and
// `catalog-count:Butlers`. The precedence table under the exact H3
// `Precedence Order When Layers Disagree` is admitted only as the exact
// seven-row registry vocabulary. Nothing else in the root mints anything.

const LAYER_ORDINALS = [1, 2, 3, 4, 5, 6, 7] as const;
export type LayerOrdinal = (typeof LAYER_ORDINALS)[number];

export interface LayerRow {
  readonly ordinal: LayerOrdinal;
  readonly layer: string;
  readonly owns: string;
  readonly home: string;
}

// The registry's exact seven rows (`observationGrammar.precedence.rows`).
export const LAYER_ROWS: readonly LayerRow[] = [
  { ordinal: 1, layer: 'Heart and Soul', owns: 'Principles, scope boundaries, the 7 non-negotiable rules', home: 'about/heart-and-soul/' },
  { ordinal: 2, layer: 'Legends and Lore', owns: 'Wire contracts, state machines, data models, sanctioned rule exceptions', home: 'about/legends-and-lore/rfcs/' },
  { ordinal: 3, layer: 'Spec and Spine', owns: 'Feature behaviour, acceptance scenarios (WHEN/THEN), per-butler contracts', home: 'openspec/specs/' },
  { ordinal: 4, layer: 'Craft and Care', owns: 'Execution-quality standards, test scope, review gates, observability bar', home: 'about/craft-and-care/' },
  { ordinal: 5, layer: 'Lay and Land', owns: 'Topology snapshot \u2014 where components live, how they connect, stability levels', home: 'about/lay-and-land/' },
  { ordinal: 6, layer: 'Roster config', owns: 'Live butler identity: butler.toml, MANIFESTO.md, CLAUDE.md, skills, API routes', home: 'roster/{butler}/' },
  { ordinal: 7, layer: 'Code', owns: 'Runtime behaviour \u2014 executed source, migrations, tests', home: 'src/, alembic/, tests/' },
];
const BUILT_IN_PRECEDENCE: ProjectShapeProfile['precedence'] = {
  heading: { text: PRECEDENCE_HEADING, level: 3 },
  columns: PRECEDENCE_COLUMNS,
  rows: LAYER_ROWS,
};
export const ROSTER_HOME_TEMPLATE = 'roster/{butler}/';
export const INERT_HOME = 'src/, alembic/, tests/';

type StatedCountFact = (typeof STATED_COUNT_FACTS)[number];

export interface StatedCount {
  readonly fact: StatedCountFact;
  readonly value: string;
  // The list item's line.
  readonly line: number;
}

type RootSummaryExtraction =
  | { readonly kind: 'emitted'; readonly line: number; readonly declarations: readonly StatedCount[] }
  | { readonly kind: 'absent'; readonly reason: ExtractionFailure; readonly line?: number; readonly detail?: string };

interface AdmittedLayerRule extends LayerRow {
  // The table row's line.
  readonly line: number;
}

type PrecedenceExtraction =
  | { readonly kind: 'admitted'; readonly line: number; readonly rules: readonly AdmittedLayerRule[] }
  | { readonly kind: 'absent'; readonly reason: ExtractionFailure; readonly line?: number; readonly detail?: string };

export interface RootIndexExtraction {
  readonly summary: RootSummaryExtraction;
  readonly precedence: PrecedenceExtraction;
}

const DAEMONS_LABEL = /^(\d+) daemons$/;
// `<decimal> staffers ... + <decimal> domain butlers`: the ellipsis is the
// item's own intervening text; the form must occur exactly once.
const CARDINAL_FORM = /(\d+) staffers\b[^+]*\+ (\d+) domain butlers\b/g;

function absentSummary(reason: ExtractionFailure, line?: number, detail?: string): RootSummaryExtraction {
  return { kind: 'absent', reason, ...(line === undefined ? {} : { line }), ...(detail === undefined ? {} : { detail }) };
}

const BUILT_IN_SUMMARY: ProjectShapeProfile['rootSummary'] = {
  heading: { text: ROOT_SUMMARY_HEADING, level: 2 },
  statedCountFacts: STATED_COUNT_FACTS,
};

function extractRootSummary(doc: Doc, grammar: unknown): RootSummaryExtraction {
  if (!isRecord(grammar) || !isRecord(grammar.heading) || typeof grammar.heading.text !== 'string'
      || grammar.heading.text.trim() === '' || !Array.isArray(grammar.statedCountFacts)
      || grammar.statedCountFacts.length !== STATED_COUNT_FACTS.length) {
    return absentSummary('malformed-row', undefined, 'invalid profile summary');
  }
  const facts: readonly unknown[] = grammar.statedCountFacts;
  if (STATED_COUNT_FACTS.some(fact => !facts.includes(fact))) {
    return absentSummary('malformed-row', undefined, 'invalid profile summary');
  }
  const { level, text } = grammar.heading;
  if (level !== undefined && (typeof level !== 'number' || !Number.isInteger(level) || level < 1 || level > 6)) {
    return absentSummary('malformed-row', undefined, 'invalid profile summary');
  }
  const found = headingsOf(doc, level, text);
  if (found.length === 0) return absentSummary('missing-heading', undefined, text);
  if (found.length > 1) return absentSummary('duplicate-key', (found[1] as Heading).index + 1, text);
  const heading = found[0] as Heading;
  const labelled = topLevelListItems(doc, sectionOf(doc, heading)).filter((item) => {
    const bold = LEADING_BOLD.exec(item.text);
    const label = bold?.[1] ?? bold?.[2];
    return label !== undefined && DAEMONS_LABEL.test(declarationKey(label));
  });
  if (labelled.length === 0) return absentSummary('malformed-list', heading.index + 1, 'no item labelled <decimal> daemons');
  if (labelled.length > 1) return absentSummary('duplicate-key', (labelled[1] as ListItem).line, '<decimal> daemons');
  const item = labelled[0] as ListItem;
  if (item.ordered) return absentSummary('malformed-list', item.line, 'not an unordered-list item');
  // Wrapped label continuation lines are one semantic space apart.
  const own = item.text.replace(/\s+/g, ' ');
  const forms = [...own.matchAll(CARDINAL_FORM)];
  if (forms.length !== 1) return absentSummary('malformed-list', item.line, forms.length === 0 ? 'no cardinal form' : 'cardinal form repeated');
  const form = forms[0] as RegExpMatchArray;
  return {
    kind: 'emitted',
    line: item.line,
    declarations: [
      { fact: 'catalog-count:Staffers', value: form[1] as string, line: item.line },
      { fact: 'catalog-count:Butlers', value: form[2] as string, line: item.line },
    ],
  };
}

const ONE_BOLD_SPAN = /^\*\*([^*\n]+)\*\*$/;
const COMPLETE_CODE_SPAN = /`([^`\n]*)`/g;

// `cellSyntax`: trim outer ASCII whitespace and unwrap only complete inline
// code spans; keep case, punctuation and internal whitespace.
export function semanticCellText(raw: string): string {
  return raw.replace(/^[ \t]+|[ \t]+$/g, '').replace(COMPLETE_CODE_SPAN, '$1');
}

function absentPrecedence(reason: ExtractionFailure, line?: number, detail?: string): PrecedenceExtraction {
  return { kind: 'absent', reason, ...(line === undefined ? {} : { line }), ...(detail === undefined ? {} : { detail }) };
}

function isPrecedenceHome(ordinal: LayerOrdinal, home: string): boolean {
  if (ordinal === 6) return home === ROSTER_HOME_TEMPLATE;
  if (ordinal === 7) return home === INERT_HOME;
  const path = home.slice(0, -1);
  return home.endsWith('/') && normalizeRepositoryPath(path) === path;
}

function extractPrecedenceTable(doc: Doc, grammar: unknown): PrecedenceExtraction {
  if (!isRecord(grammar) || !isRecord(grammar.heading) || typeof grammar.heading.text !== 'string'
      || grammar.heading.text.trim() === ''
      || !Array.isArray(grammar.columns) || !Array.isArray(grammar.rows)) {
    return absentPrecedence('malformed-row', undefined, 'invalid profile precedence');
  }
  const { level, text } = grammar.heading;
  if (level !== undefined && (typeof level !== 'number' || !Number.isInteger(level) || level < 1 || level > 6)) {
    return absentPrecedence('malformed-row', undefined, 'invalid profile precedence');
  }
  const columns: readonly unknown[] = grammar.columns;
  const rows: readonly unknown[] = grammar.rows;
  const found = headingsOf(doc, level, text);
  if (found.length === 0) return absentPrecedence('missing-heading', undefined, text);
  if (found.length > 1) return absentPrecedence('duplicate-key', (found[1] as Heading).index + 1, text);
  const heading = found[0] as Heading;
  const tables = tablesOf(doc, sectionOf(doc, heading));
  if (tables.length !== 1) return absentPrecedence('malformed-row', heading.index + 1, tables.length === 0 ? 'no table' : 'more than one table');
  const table = tables[0] as Table;
  if (table.malformedRowLine !== undefined) return absentPrecedence('malformed-row', table.malformedRowLine, 'column count');
  const header = table.header.map(semanticCellText);
  if (header.length !== PRECEDENCE_COLUMNS.length || columns.length !== header.length
      || header.some((cell, i) => cell.trim() === '' || cell !== columns[i])) {
    return absentPrecedence('malformed-row', table.line, 'columns');
  }
  if (table.rows.length !== LAYER_ROWS.length || rows.length !== table.rows.length) {
    return absentPrecedence('malformed-row', table.line, 'row count');
  }
  const rules: AdmittedLayerRule[] = [];
  const seenOrdinals = new Set<number>();
  const seenLayers = new Set<string>();
  const seenHomes = new Set<string>();
  for (const row of table.rows) {
    const [ordinalCell, layerCell, ownsCell, homeCell] = row.cells as [string, string, string, string];
    if (!/^[1-7]$/.test(semanticCellText(ordinalCell))) return absentPrecedence('malformed-row', row.line, '#');
    const ordinal = Number(semanticCellText(ordinalCell)) as LayerOrdinal;
    if (seenOrdinals.has(ordinal)) return absentPrecedence('duplicate-key', row.line, String(ordinal));
    const bold = ONE_BOLD_SPAN.exec(layerCell.replace(/^[ \t]+|[ \t]+$/g, ''));
    if (bold === null) return absentPrecedence('malformed-row', row.line, 'Layer');
    const literal = rows.find((candidate) => isRecord(candidate) && candidate.ordinal === ordinal);
    if (!isRecord(literal)) return absentPrecedence('malformed-row', row.line, '#');
    const layer = semanticCellText(bold[1] as string);
    const owns = semanticCellText(ownsCell);
    const home = semanticCellText(homeCell);
    if (layer.trim() === '' || layer !== literal.layer) return absentPrecedence('malformed-row', row.line, 'Layer');
    if (owns.trim() === '' || owns !== literal.owns) return absentPrecedence('malformed-row', row.line, 'Owns');
    if (home !== literal.home || !isPrecedenceHome(ordinal, home)) return absentPrecedence('malformed-row', row.line, 'Home');
    if (seenLayers.has(layer)) return absentPrecedence('duplicate-key', row.line, 'layer');
    if (seenHomes.has(home)) return absentPrecedence('duplicate-key', row.line, 'home');
    seenOrdinals.add(ordinal);
    seenLayers.add(layer);
    seenHomes.add(home);
    rules.push({ ordinal, layer, owns, home, line: row.line });
  }
  rules.sort((a, b) => a.ordinal - b.ordinal);
  return { kind: 'admitted', line: table.line, rules };
}

export function extractRootIndex(text: string, profile?: Pick<ProjectShapeProfile, 'precedence' | 'rootSummary'>): RootIndexExtraction {
  const doc = parseDoc(text);
  const grammar = profile === undefined ? BUILT_IN_PRECEDENCE : profile.precedence;
  const precedence = grammar === undefined
    ? absentPrecedence('malformed-row', undefined, 'missing profile precedence')
    : extractPrecedenceTable(doc, grammar);
  return { summary: extractRootSummary(doc, profile === undefined ? BUILT_IN_SUMMARY : profile.rootSummary), precedence };
}
