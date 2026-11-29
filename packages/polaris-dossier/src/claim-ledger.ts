import { encodeCanonicalJson, leadInQuotations } from '@syzygy/polaris-generation-core/live';
import { isRecord } from '@syzygy/support';
import { collectBlocks } from './check-derive.js';
import { list, text } from './check-model.js';
import { TASK_ROUTE_FIELD } from './draft-schema.js';

/** The claim ledger of a draft revision and the comparison of two (REQ-polaris-generation-034 version 2.83, syzygy-5dhm.35).
 *
 * A separate editor session may change how a draft's claims read: their wording, their order inside a container, and whether two
 * blocks merge or one splits. It may not change what they claim. The ledger is what check can see of the second, per container: the
 * introduction, the hero, each section and deep dive by id, each task route by id, each understanding item, and the draft's other
 * top-level members by name.
 *
 * - A claim atom is one citation of one claim block with the block's marking: its label, its basis and execution identifiers, its
 *   judgement mark and its Unknown reason. A block that cites nothing gives one atom with no citation; an uncited Unknown or judgement
 *   is also counted, so deleting one of two alike is seen. A citation is its record without its `id`, a handle the editor may rename.
 * - A quotation atom is one quotation of a block, paired with `quotations` as check pairs it: its text, or the place of one never
 *   closed, and the citation it names.
 * - The other evidence is counted whole, each in the container it stands in, with every citation's `id` left out: every record
 *   carrying `epistemic` and every diagram (figure), the hero's `figure` (figure), every element of kind `code` without its `id` and
 *   `language` (excerpt), each section's and deep dive's `disposition` (disposition), each `unresolved` entry without its `id` and
 *   `question` (unresolved), and each clarification without its `id` (clarification).
 * - An analogy's `likeness` and `limit` (schema v22, version 2.66) are claim blocks of the container the analogy stands in, read here
 *   wherever an analogy stands even before check's own block walk reads them, and never twice.
 * - The running example (`example`, schema v22) is counted whole in its own container: each step, in order, as the claim atoms of
 *   the block it names (its marking and its citations without their `id`), and the sections `passesBy` names, sorted. Its title and
 *   each reason are prose and are left out, and so is a step's block identity, a handle the editor may rename.
 *
 * A rewording, a reordering inside a container, a merge of two blocks and a split of one compare equal wherever each citation keeps its
 * marking and each quotation its text and citation. The ledger cannot see a rewording that changes a claim's meaning while keeping its
 * evidence, nor the deletion of a cited block whose every atom another block of the same container carries: that is the fidelity
 * review's question. The comparison is pure: it reads only the two parsed drafts. */

export type ClaimLedgerField =
  | 'citation' | 'label' | 'basis' | 'judgement' | 'unknown' | 'marking' | 'quotation'
  | 'figure' | 'excerpt' | 'disposition' | 'unresolved' | 'clarification' | 'example';

export interface ClaimLedgerDifference {
  /** The container the difference is in. */
  readonly container: string;
  readonly field: ClaimLedgerField;
  readonly change: 'added' | 'removed' | 'changed';
  /** The canonical citation (its record without `id`) a claim-atom difference concerns, or null for an uncited claim or any other field. */
  readonly citation: string | null;
  /** The values on each side, canonical and sorted; a side that lacks the subject is empty. */
  readonly before: readonly string[];
  readonly after: readonly string[];
}

/** The fields counted whole, in the order the comparison reports them within a container. */
const COUNTED_FIELDS = ['figure', 'excerpt', 'disposition', 'unresolved', 'clarification', 'example'] as const;
type CountedField = (typeof COUNTED_FIELDS)[number];

export interface ClaimLedger {
  /** Container → canonical citation (or `uncited`) → the set of canonical markings the container's blocks give it. */
  readonly claims: ReadonlyMap<string, ReadonlyMap<string, ReadonlySet<string>>>;
  /** Container → canonical marking of an uncited Unknown or judgement → how many blocks carry it. */
  readonly uncited: ReadonlyMap<string, ReadonlyMap<string, number>>;
  /** Container → the set of canonical `[quoted text, citation]` pairs. */
  readonly quotations: ReadonlyMap<string, ReadonlySet<string>>;
  /** Container → field → canonical value → count. */
  readonly counted: ReadonlyMap<string, ReadonlyMap<CountedField, ReadonlyMap<string, number>>>;
}

const UNCITED = 'uncited';
const LIMITS = Object.freeze({ maxBytes: 4 * 1024 * 1024, maxNodes: 500_000, maxDepth: 64 });
const canonical = (value: unknown): string => encodeCanonicalJson(value, LIMITS);

/** The marking members of a claim atom, in the order the comparison names them. */
const MARKING_FIELDS = ['label', 'basis', 'judgement', 'unknown'] as const;
type Marking = Readonly<Record<(typeof MARKING_FIELDS)[number], unknown>>;

/** The container of a JSON path into the draft: a section, deep dive or task route by its `id` (`#<index>` where it has none; check
 * refuses a draft without one), an understanding item by name, and any other member by its top-level name. */
function containerOf(doc: Readonly<Record<string, unknown>>, at: string): string {
  const indexed = /^\$\.(sections|deepDives|taskRoutes)\[(\d+)\]/u.exec(at);
  if (indexed !== null) {
    const [, member, index] = indexed as unknown as [string, string, string];
    const field = member === 'taskRoutes' ? TASK_ROUTE_FIELD : member;
    const holder = list(doc[field])[Number(index)];
    const id = isRecord(holder) ? text(holder['id']) : undefined;
    return `${member}/${id ?? `#${index}`}`;
  }
  const understanding = /^\$\.understanding\.([A-Za-z]+)\[/u.exec(at);
  if (understanding !== null) return `understanding/${understanding[1]}`;
  const top = /^\$\.([A-Za-z]+)/u.exec(at);
  return top?.[1] ?? 'draft';
}

/** A citation without its `id`: the evidence it names. */
const withoutId = (citation: Readonly<Record<string, unknown>>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(citation).filter(([key]) => key !== 'id'));
const evidenceOf = (citation: Readonly<Record<string, unknown>>): string => canonical(withoutId(citation));

/** A value with every citation's `id` left out: a record under `citation`, and each record of `citations` or `evidence`, sorted. */
function withoutCitationIds(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutCitationIds);
  if (!isRecord(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([key, member]) => {
    if (key === 'citation' && isRecord(member)) return [key, withoutId(member)];
    if ((key === 'citations' || key === 'evidence') && Array.isArray(member)) {
      return [key, member.map((entry) => (isRecord(entry) ? evidenceOf(entry) : canonical(entry))).sort()];
    }
    return [key, withoutCitationIds(member)];
  }));
}
const omit = (value: Readonly<Record<string, unknown>>, keys: readonly string[]): Record<string, unknown> =>
  Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key)));

function markingOf(value: Readonly<Record<string, unknown>>): Marking {
  const executionIds = list(value['executionIds']).map((id) => (typeof id === 'string' ? id : canonical(id))).sort();
  return {
    label: value['label'] ?? null,
    basis: value['basis'] === undefined && executionIds.length === 0 ? null : { basis: value['basis'] ?? null, executionIds },
    judgement: value['judgement'] === true,
    unknown: value['reason'] ?? null,
  };
}

function bump(counts: Map<string, number>, key: string): void { counts.set(key, (counts.get(key) ?? 0) + 1); }
function slot<K, V>(map: Map<K, V>, key: K, make: () => V): V {
  const held = map.get(key);
  if (held !== undefined) return held;
  const made = make();
  map.set(key, made);
  return made;
}

/** A claim block as the ledger reads it: its JSON path, its record and the member holding its prose. */
interface LedgerBlock { readonly at: string; readonly value: Readonly<Record<string, unknown>>; readonly textKey: string }

/** The blocks check reads, then each analogy's `likeness` and `limit` that check's walk has not already given, in document order. */
function ledgerBlocks(doc: Readonly<Record<string, unknown>>): LedgerBlock[] {
  const out: LedgerBlock[] = [...collectBlocks(doc)];
  const seen = new Set(out.map((block) => block.at));
  const walk = (value: unknown, at: string): void => {
    if (Array.isArray(value)) { value.forEach((child, index) => walk(child, `${at}[${index}]`)); return; }
    if (!isRecord(value)) return;
    if (value['kind'] === 'analogy') {
      for (const member of ['likeness', 'limit'] as const) {
        const inner = value[member];
        if (isRecord(inner) && !seen.has(`${at}.${member}`)) out.push({ at: `${at}.${member}`, value: inner, textKey: 'text' });
      }
    }
    for (const [key, child] of Object.entries(value)) walk(child, `${at}.${key}`);
  };
  walk(doc, '$');
  return out;
}

/** The claim atoms of one block: its marking and its citations without their `id`, sorted (as `cited`, so the count's own
 * stripping of citation identities leaves them as they are). */
const atomsOf = (value: Readonly<Record<string, unknown>>): Record<string, unknown> =>
  ({ marking: markingOf(value), cited: list(value['citations']).filter(isRecord).map(evidenceOf).sort() });

/** The running example as the ledger counts it: each step as the atoms of the one block it names, and the sections it passes by. */
function exampleOf(example: Readonly<Record<string, unknown>>, blocks: readonly LedgerBlock[]): Record<string, unknown> {
  const steps = list(example['steps']).map((step) => {
    const named = typeof step === 'string' ? blocks.filter((block) => block.value['id'] === step) : [];
    const [only] = named;
    return named.length === 1 && only !== undefined ? atomsOf(only.value) : { unresolved: step ?? null };
  });
  const passesBy = list(example['passesBy']).map((entry) => (isRecord(entry) ? entry['sectionId'] ?? null : entry))
    .map((sectionId) => (typeof sectionId === 'string' ? sectionId : canonical(sectionId))).sort();
  return { steps, passesBy };
}

/** Every value counted whole, each in the container it stands in. */
function countedOf(doc: Readonly<Record<string, unknown>>, blocks: readonly LedgerBlock[]): Map<string, Map<CountedField, Map<string, number>>> {
  const counted = new Map<string, Map<CountedField, Map<string, number>>>();
  const add = (container: string, field: CountedField, value: unknown): void =>
    bump(slot(slot(counted, container, () => new Map()), field, () => new Map()), canonical(withoutCitationIds(value)));
  list(doc['diagrams']).forEach((diagram) => add('diagrams', 'figure', diagram));
  // The hero figure names its diagram by identity: which figure is the hero is the figure's claim, not prose.
  if (isRecord(doc['hero']) && Object.hasOwn(doc['hero'], 'figure')) add('hero', 'figure', doc['hero']['figure']);
  for (const member of ['sections', 'deepDives'] as const) {
    list(doc[member]).forEach((holder, index) => {
      if (isRecord(holder) && Object.hasOwn(holder, 'disposition')) add(containerOf(doc, `$.${member}[${index}]`), 'disposition', holder['disposition']);
    });
  }
  list(doc['unresolved']).forEach((entry) => add('unresolved', 'unresolved', isRecord(entry) ? omit(entry, ['id', 'question']) : entry));
  list(doc['clarifications']).forEach((entry) => add('clarifications', 'clarification', isRecord(entry) ? omit(entry, ['id']) : entry));
  if (isRecord(doc['example'])) add('example', 'example', exampleOf(doc['example'], blocks));
  const walk = (value: unknown, at: string): void => {
    if (Array.isArray(value)) { value.forEach((child, index) => walk(child, `${at}[${index}]`)); return; }
    if (!isRecord(value)) return;
    if (Object.hasOwn(value, 'epistemic')) add(containerOf(doc, at), 'figure', value);
    if (value['kind'] === 'code') add(containerOf(doc, at), 'excerpt', omit(value, ['id', 'language']));
    for (const [key, child] of Object.entries(value)) walk(child, `${at}.${key}`);
  };
  walk(doc, '$');
  return counted;
}

/** The claim ledger of one draft revision. */
export function claimLedger(doc: Readonly<Record<string, unknown>>): ClaimLedger {
  const claims = new Map<string, Map<string, Set<string>>>();
  const uncited = new Map<string, Map<string, number>>();
  const quotations = new Map<string, Set<string>>();
  const blocks = ledgerBlocks(doc);
  for (const block of blocks) {
    const { value, at } = block;
    const container = containerOf(doc, at);
    const held = slot(claims, container, () => new Map<string, Set<string>>());
    const marking = markingOf(value);
    const key = canonical(marking);
    const citations = list(value['citations']).filter(isRecord);
    for (const evidence of citations.length === 0 ? [UNCITED] : citations.map(evidenceOf)) slot(held, evidence, () => new Set<string>()).add(key);
    if (citations.length === 0 && (marking.label === 'unknown' || marking.judgement === true)) bump(slot(uncited, container, () => new Map()), key);
    // The quotations check pairs with `quotations`: every lead-in but one with no quote after it, in order (check-derive.ts).
    const spans = leadInQuotations(text(value[block.textKey]) ?? '').filter((span) => span.terminated || span.kind !== 'lead-in-without-quote');
    if (spans.length === 0) continue;
    const quoted = slot(quotations, container, () => new Set<string>());
    const named = list(value['quotations']);
    spans.forEach((span, index) => {
      const name = named[index];
      const citation = citations.find((entry) => entry['id'] === name);
      const source = citation === undefined ? { unresolved: name ?? null } : withoutId(citation);
      quoted.add(canonical([span.terminated ? span.inner : { unterminated: index }, source]));
    });
  }
  return { claims, uncited, quotations, counted: countedOf(doc, blocks) };
}

const sorted = (values: Iterable<string>): string[] => [...values].sort();
const decode = (marking: string): Marking => JSON.parse(marking) as Marking;
const same = (a: readonly string[], b: readonly string[]): boolean => a.join('\n') === b.join('\n');
const changeOf = (gone: readonly string[], come: readonly string[]): ClaimLedgerDifference['change'] =>
  gone.length === 0 ? 'added' : come.length === 0 ? 'removed' : 'changed';

/** The values one count holds more of than the other, each repeated by the difference. */
function countDelta(a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>): { gone: string[]; come: string[] } {
  const gone: string[] = [];
  const come: string[] = [];
  for (const key of sorted(new Set([...a.keys(), ...b.keys()]))) {
    const delta = (b.get(key) ?? 0) - (a.get(key) ?? 0);
    for (let k = 0; k < -delta; k++) gone.push(key);
    for (let k = 0; k < delta; k++) come.push(key);
  }
  return { gone, come };
}

/** Every difference between two revisions' claim ledgers. Containers come in code-unit order of their names; within one, the claim
 * atoms by citation (the uncited first), then the uncited Unknown and judgement counts, the quotations, and the counted fields in the
 * order of `COUNTED_FIELDS`. Empty exactly when the two compare equal. */
export function compareClaimLedgers(before: ClaimLedger, after: ClaimLedger): ClaimLedgerDifference[] {
  const out: ClaimLedgerDifference[] = [];
  const containers = sorted(new Set([before, after].flatMap((ledger) =>
    [...ledger.claims.keys(), ...ledger.uncited.keys(), ...ledger.quotations.keys(), ...ledger.counted.keys()])));
  for (const container of containers) {
    const was = before.claims.get(container) ?? new Map<string, ReadonlySet<string>>();
    const now = after.claims.get(container) ?? new Map<string, ReadonlySet<string>>();
    for (const key of sorted(new Set([...was.keys(), ...now.keys()]))) {
      const citation = key === UNCITED ? null : key;
      const a = was.get(key);
      const b = now.get(key);
      if (a === undefined || b === undefined) {
        out.push({ container, field: 'citation', change: a === undefined ? 'added' : 'removed', citation, before: sorted(a ?? []), after: sorted(b ?? []) });
        continue;
      }
      if (same(sorted(a), sorted(b))) continue;
      let named = false;
      for (const field of MARKING_FIELDS) {
        const values = (set: ReadonlySet<string>): string[] => sorted(new Set([...set].map((marking) => canonical(decode(marking)[field]))));
        const [x, y] = [values(a), values(b)];
        if (same(x, y)) continue;
        named = true;
        out.push({ container, field, change: 'changed', citation, before: x, after: y });
      }
      // Two markings may trade a member between them, so that each member's values agree while the pairs differ.
      if (!named) out.push({ container, field: 'marking', change: 'changed', citation, before: sorted(a), after: sorted(b) });
    }
    // A marking only one side carries is already a claim-atom difference above; here only how many blocks carry one both sides carry.
    const [ua, ub] = [before.uncited.get(container) ?? new Map<string, number>(), after.uncited.get(container) ?? new Map<string, number>()];
    const both = (counts: ReadonlyMap<string, number>, other: ReadonlyMap<string, number>): Map<string, number> =>
      new Map([...counts].filter(([marking]) => other.has(marking)));
    const { gone: lost, come: gained } = countDelta(both(ua, ub), both(ub, ua));
    for (const field of ['unknown', 'judgement'] as const) {
      const pick = (markings: readonly string[]): string[] => markings.filter((marking) => (field === 'unknown' ? decode(marking).label === 'unknown' : decode(marking).label !== 'unknown'));
      const [gone, come] = [pick(lost), pick(gained)];
      if (gone.length > 0 || come.length > 0) out.push({ container, field, change: changeOf(gone, come), citation: null, before: gone, after: come });
    }
    const qa = before.quotations.get(container) ?? new Set<string>();
    const qb = after.quotations.get(container) ?? new Set<string>();
    const gone = sorted([...qa].filter((quote) => !qb.has(quote)));
    const come = sorted([...qb].filter((quote) => !qa.has(quote)));
    if (gone.length > 0 || come.length > 0) out.push({ container, field: 'quotation', change: changeOf(gone, come), citation: null, before: gone, after: come });
    for (const field of COUNTED_FIELDS) {
      const delta = countDelta(before.counted.get(container)?.get(field) ?? new Map(), after.counted.get(container)?.get(field) ?? new Map());
      if (delta.gone.length > 0 || delta.come.length > 0) {
        out.push({ container, field, change: changeOf(delta.gone, delta.come), citation: null, before: delta.gone, after: delta.come });
      }
    }
  }
  return out;
}

/** The differences between two draft revisions' claim ledgers: empty exactly when the second changes how claims read and not what they
 * claim, as far as the ledger sees. */
export function claimLedgerDifferences(before: Readonly<Record<string, unknown>>, after: Readonly<Record<string, unknown>>): ClaimLedgerDifference[] {
  return compareClaimLedgers(claimLedger(before), claimLedger(after));
}
