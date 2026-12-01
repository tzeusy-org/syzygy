import { isRecord } from '@syzygy/support';
import { type CheckFinding, list } from './check-model.js';
import { ALIASES_FIELD, INTRODUCED_IN_FIELD, LOCAL_DRAFT_SCHEMA_VERSION_V27, LOCAL_DRAFT_SCHEMA_VERSIONS, TERM_FIELD, hasIntroductionForm } from './draft-schema.js';
import { ownPieces } from './glossary-terms.js';
import { deepDivePage, sectionBlockDepths, sectionPlacement } from './reading-ledger.js';

/**
 * Term order (REQ-polaris-generation-034 version 2.78, syzygy-3efd.52). A v27 terminology item may name, in `introducedIn`, the block that
 * introduces its term. This module holds what check reads of it: the `field-version` findings of an earlier draft, and rule `term-order`
 * version 1, the report's `termOrderAdvice`, which lists each block that uses a term before the block that introduces it, in the reading
 * ledger's order or at a shallower reading depth. Advice only: it adds no finding and changes no outcome. Pure: it reads the draft and a
 * screen's answer for a term, never a blob, a model or the network.
 */

type Doc = Readonly<Record<string, unknown>>;

export const TERM_ORDER = Object.freeze({ id: 'term-order', version: 1 } as const);
/** How many items each of `unresolved`, `unused` and `early` lists; the rest are counted. */
export const TERM_ORDER_LIMIT = 50;

export interface EarlyUse {
  readonly entry: string;
  readonly introducedIn: string;
  readonly block: string;
  readonly page: string;
  readonly depth: 1 | 2 | 3;
  readonly reason: 'before' | 'shallower';
}

export type TermOrderAdvice =
  | { readonly rule: typeof TERM_ORDER; readonly state: 'undeclared' }
  | {
    readonly rule: typeof TERM_ORDER;
    readonly state: 'derived';
    readonly entries: number;
    readonly declared: number;
    readonly withheld: number;
    readonly notLinked: number;
    readonly unresolved: readonly string[];
    readonly unresolvedNotListed: number;
    readonly unused: readonly string[];
    readonly unusedNotListed: number;
    readonly early: readonly EarlyUse[];
    readonly earlyNotListed: number;
  }
  | { readonly rule: typeof TERM_ORDER; readonly state: 'unknown'; readonly reason: 'computation-failed' };

const terminologyOf = (doc: Doc): readonly unknown[] => (isRecord(doc['understanding']) ? list(doc['understanding']['terminology']) : []);
const text = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);
const produced = (value: unknown): value is Doc => isRecord(value) && isRecord(value['disposition']) && value['disposition']['kind'] === 'produced';

/** The `field-version` findings of a draft of a known schema before v27 (version 2.78): at each terminology item's `introducedIn` where it
 * carries the member, in item order, each in place of the schema finding at that path. None in a v27 draft or one of an unknown version.
 * They come immediately after version 2.76's for `term` and `aliases`. */
export function introductionFieldVersionFindings(doc: Doc): CheckFinding[] {
  const version = doc['schemaVersion'];
  if (hasIntroductionForm(version) || !LOCAL_DRAFT_SCHEMA_VERSIONS.some((known) => known === version)) return [];
  return terminologyOf(doc).flatMap((item, i): CheckFinding[] => (isRecord(item) && Object.hasOwn(item, INTRODUCED_IN_FIELD)
    ? [{ kind: 'field-version', at: `$.understanding.terminology[${i}].${INTRODUCED_IN_FIELD}`, detail: `\`${INTRODUCED_IN_FIELD}\` needs draft schema ${LOCAL_DRAFT_SCHEMA_VERSION_V27}` }]
    : []));
}

/** The paths of those findings, for the schema check to read as reported. */
export const introductionFieldVersionPaths = (doc: Doc): string[] => introductionFieldVersionFindings(doc).map((finding) => finding.at);

/** The render's escape of agent text (the renderer's `escapeHtml`): the five characters HTML gives meaning, each as its entity. */
const escape = (value: string): string => value.replace(/[&<>"']/gu, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
/** The render's reading of an escaped match back to the form it names. */
const unescape = (value: string): string => value.replace(/&amp;/gu, '&').replace(/&lt;/gu, '<').replace(/&gt;/gu, '>').replace(/&quot;/gu, '"').replace(/&#39;/gu, "'");
/** One complete single-line backtick pair: an inline code span, which the render draws as code and never links in. */
const CODE_SPAN = /`[^`\n]+`/u;

/** The forms of the matched entries, as version 2.76 links them: for each entry in draft order, its term then each alias (each name once),
 * and for each name the name, the name plus `s`, the name with its first code point upper-cased, that plus `s`, and the name upper-cased;
 * a form names the first entry that gives it. Returns the form map and the one pattern over every form, the longest form first (in UTF-16
 * code units, before escaping) and among forms of equal length the one given first, under the render's boundaries. */
export function termForms(entries: readonly { readonly index: number; readonly names: readonly string[] }[]): { readonly byForm: ReadonlyMap<string, number>; readonly pattern: RegExp | null } {
  const byForm = new Map<string, number>();
  for (const { index, names } of entries) {
    for (const base of new Set(names)) {
      const [first = '', ...rest] = [...base];
      const capitalised = `${first.toUpperCase()}${rest.join('')}`;
      for (const form of [base, `${base}s`, capitalised, `${capitalised}s`, base.toUpperCase()]) if (form !== '' && !byForm.has(form)) byForm.set(form, index);
    }
  }
  const pattern = byForm.size === 0 ? null : new RegExp(`(?<![\\p{L}\\p{N}_&;/.-])(${[...byForm.keys()].sort((a, b) => b.length - a.length)
    .map((form) => escape(form).replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')).join('|')})(?![\\p{L}\\p{N}_/-]|\\.[\\p{L}\\p{N}])`, 'gu');
  return { byForm, pattern };
}

/** The entries one string uses, in order, one per match: the string with each quotation taken out (rule `glossary-coverage` version 1's
 * reading), each piece split again at each inline code span, each part escaped as the render escapes text, and matched left to right
 * without overlap. */
export function usesIn(value: string, forms: { readonly byForm: ReadonlyMap<string, number>; readonly pattern: RegExp | null }): number[] {
  const out: number[] = [];
  if (forms.pattern === null) return out;
  for (const piece of ownPieces(value)) {
    for (const part of piece.split(CODE_SPAN)) {
      for (const match of escape(part).matchAll(forms.pattern)) {
        const index = forms.byForm.get(unescape(match[0]));
        if (index !== undefined) out.push(index);
      }
    }
  }
  return out;
}

/** Whether the render links no term anywhere inside a record: an element of kind `table`, whose cells may scroll sideways. */
const silent = (value: Doc): boolean => value['kind'] === 'table';
/** Whether the render links no term in a block's own text: a block labelled non-normative. A block nested in it is linked by its own label
 * (R52-CODE note 2: the schema's non-normative form admits `children`, each a claim form of its own). */
const ownTextSilent = (value: Doc): boolean => value['label'] === 'non-normative';

/** Every string at a member named `text`, at any depth of `block`, outside any table and but the own text of a non-normative block, in
 * document order. Its own stack, so a deep draft cannot exhaust the call stack. */
function wordsOf(block: unknown): string[] {
  const out: string[] = [];
  const stack: ({ readonly value: unknown } | { readonly text: string })[] = [{ value: block }];
  while (stack.length > 0) {
    const next = stack.pop()!;
    if ('text' in next) { out.push(next.text); continue; }
    const current = next.value;
    if (Array.isArray(current)) { for (let k = current.length - 1; k >= 0; k--) stack.push({ value: current[k] }); continue; }
    if (!isRecord(current) || silent(current)) continue;
    const quiet = ownTextSilent(current);
    const entries = Object.entries(current);
    for (let k = entries.length - 1; k >= 0; k--) {
      const [key, member] = entries[k]!;
      if (key === 'text' && typeof member === 'string') { if (!quiet) stack.push({ text: member }); continue; }
      stack.push({ value: member });
    }
  }
  return out;
}

/** The blocks nested in a top-level block, in document order: each record below it with a string `id` and a `label` (a claim form: a
 * child, or a paragraph of a rich element), with whether it sits in a silent record, where its words are never read. */
function nestedBlocks(block: unknown): { readonly id: string; readonly record: Doc; readonly silenced: boolean }[] {
  const out: { id: string; record: Doc; silenced: boolean }[] = [];
  const stack: { readonly value: unknown; readonly silenced: boolean; readonly top: boolean }[] = [{ value: block, silenced: false, top: true }];
  while (stack.length > 0) {
    const { value, silenced, top } = stack.pop()!;
    if (Array.isArray(value)) { for (let k = value.length - 1; k >= 0; k--) stack.push({ value: value[k], silenced, top: false }); continue; }
    if (!isRecord(value)) continue;
    const here = silenced || silent(value);
    if (!top && typeof value['id'] === 'string' && Object.hasOwn(value, 'label')) out.push({ id: value['id'], record: value, silenced: here });
    const members = Object.values(value);
    for (let k = members.length - 1; k >= 0; k--) stack.push({ value: members[k], silenced: here, top: false });
  }
  return out;
}

/** Rule `term-order` version 1 over a draft that parses: `undeclared` for any draft but a v27 one, `derived` for a v27 draft, and
 * `unknown` where the computation throws. `held` is the run's screen's answer for a term or alias: true where a secret detector matches it
 * or screening cannot decide; one that throws holds the value (fail closed). `withheldItem` says whether a terminology item is a withheld
 * item (version 1.5: every span it cites withheld, or a quotation from a withheld span), which the render leaves out of the glossary; one
 * that throws withholds the item. `doc` is the draft as check parsed it, its `introducedIn` members kept. */
export function termOrderAdvice(doc: unknown, held: (value: string) => boolean, withheldItem: (item: Doc) => boolean): TermOrderAdvice {
  try {
    return computeTermOrder(doc, held, withheldItem);
  } catch {
    return { rule: TERM_ORDER, state: 'unknown', reason: 'computation-failed' };
  }
}

interface TopBlock { readonly id: string | undefined; readonly page: string; readonly depth: 1 | 2 | 3; readonly block: unknown }

/** The top-level blocks the rule reads, in reading order: the reading ledger's pages in its order, each page's units in its order (the
 * introduction, then the produced sections and deep dives in draft order), and each unit's blocks in order. */
function readingOrder(doc: Doc): TopBlock[] {
  const pages: string[] = ['index.html'];
  const page = (name: string): void => { if (!pages.includes(name)) pages.push(name); };
  const sections = list(doc['sections']);
  const dives = list(doc['deepDives']);
  const { polePages, sectionPage } = sectionPlacement(doc);
  for (const name of polePages) if (name !== null) page(name);
  const divePages = dives.map((dive) => (produced(dive) ? deepDivePage(text(dive['id']) ?? '') : null));
  for (const name of divePages) if (name !== null) page(name);
  const units: { readonly page: string; readonly blocks: readonly { readonly block: unknown; readonly depth: 1 | 2 | 3 }[] }[] = [];
  if (isRecord(doc['introduction'])) units.push({ page: 'index.html', blocks: [{ block: doc['introduction'], depth: 1 }] });
  sections.forEach((section, i) => {
    if (!produced(section)) return;
    const at = sectionPage(i);
    if (at === null) return;
    units.push({ page: at, blocks: sectionBlockDepths(doc, section) });
  });
  dives.forEach((dive, i) => {
    if (!produced(dive)) return;
    // A deep dive's page carries no depth, so every block of it is at depth 1 (version 2.65).
    units.push({ page: divePages[i]!, blocks: list(dive['paragraphs']).map((block) => ({ block, depth: 1 as const })) });
  });
  const ordered = pages.flatMap((name) => units.filter((unit) => unit.page === name));
  return ordered.flatMap((unit) => unit.blocks.map(({ block, depth }) => ({ id: isRecord(block) ? text(block['id']) : undefined, page: unit.page, depth, block })));
}

function computeTermOrder(doc: unknown, held: (value: string) => boolean, isWithheldItem: (item: Doc) => boolean): TermOrderAdvice {
  if (!isRecord(doc) || !hasIntroductionForm(doc['schemaVersion'])) return { rule: TERM_ORDER, state: 'undeclared' };
  const items = terminologyOf(doc);
  const isHeld = (value: string): boolean => { try { return held(value); } catch { return true; } };
  const namesOf = (item: Doc): string[] => [item[TERM_FIELD], ...list(item[ALIASES_FIELD])].filter((value): value is string => typeof value === 'string');
  const withheldItem = items.map((item) => isRecord(item) && (item['label'] === 'inferred' || typeof item[INTRODUCED_IN_FIELD] === 'string') && namesOf(item).some(isHeld));
  // An item the render leaves out of the glossary because its citations are withheld links nothing (R52-CODE note 1).
  const uncited = items.map((item) => { if (!isRecord(item)) return false; try { return isWithheldItem(item); } catch { return true; } });
  // The entries the render links (version 2.76): each Inferred item that is not withheld and none of whose names is held, linked by its
  // term and its aliases.
  const linked = items.flatMap((item, index) => (isRecord(item) && item['label'] === 'inferred' && !uncited[index] && !withheldItem[index] && typeof item[TERM_FIELD] === 'string'
    ? [{ index, names: namesOf(item) }] : []));
  const forms = termForms(linked);
  const top = readingOrder(doc);
  const usesOf = (block: unknown): Set<number> => new Set(wordsOf(block).flatMap((value) => usesIn(value, forms)));
  const topUses = top.map((entry) => usesOf(entry.block));
  // Every block read, top-level or nested, by its id: the first in reading order holds an id.
  const byId = new Map<string, { readonly top: number; readonly record: unknown; readonly silenced: boolean }>();
  top.forEach((entry, position) => {
    if (entry.id !== undefined && !byId.has(entry.id)) byId.set(entry.id, { top: position, record: entry.block, silenced: false });
    for (const nested of nestedBlocks(entry.block)) if (!byId.has(nested.id)) byId.set(nested.id, { top: position, record: nested.record, silenced: nested.silenced });
  });
  let declared = 0, withheld = 0, notLinked = 0;
  const unresolved: string[] = [], unused: string[] = [];
  const early: (EarlyUse & { readonly position: number; readonly index: number })[] = [];
  items.forEach((item, index) => {
    if (!isRecord(item) || typeof item[INTRODUCED_IN_FIELD] !== 'string') return;
    declared += 1;
    if (withheldItem[index]) { withheld += 1; return; }
    if (item['label'] !== 'inferred' || uncited[index]) { notLinked += 1; return; }
    const id = text(item['id']) ?? '';
    const introducedIn = item[INTRODUCED_IN_FIELD];
    const introduction = byId.get(introducedIn);
    if (introduction === undefined) { unresolved.push(id); return; }
    if (introduction.silenced || !usesOf(introduction.record).has(index)) unused.push(id);
    const at = top[introduction.top]!;
    top.forEach((entry, position) => {
      // The block that is or holds the introducing block is at its place and depth, so it is neither before it nor shallower.
      if (entry.id === undefined || !topUses[position]!.has(index)) return;
      const reason = position < introduction.top ? 'before' : entry.depth < at.depth ? 'shallower' : null;
      if (reason !== null) early.push({ entry: id, introducedIn, block: entry.id, page: entry.page, depth: entry.depth, reason, position, index });
    });
  });
  early.sort((a, b) => a.position - b.position || a.index - b.index);
  return {
    rule: TERM_ORDER, state: 'derived', entries: items.length, declared, withheld, notLinked,
    unresolved: unresolved.slice(0, TERM_ORDER_LIMIT), unresolvedNotListed: Math.max(0, unresolved.length - TERM_ORDER_LIMIT),
    unused: unused.slice(0, TERM_ORDER_LIMIT), unusedNotListed: Math.max(0, unused.length - TERM_ORDER_LIMIT),
    early: early.slice(0, TERM_ORDER_LIMIT).map(({ entry, introducedIn, block, page, depth, reason }) => ({ entry, introducedIn, block, page, depth, reason })),
    earlyNotListed: Math.max(0, early.length - TERM_ORDER_LIMIT),
  };
}
