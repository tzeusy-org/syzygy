import { encodeCanonicalJson, leadInQuotations } from '@syzygy/polaris-generation-core/live';
import { isRecord } from '@syzygy/support';
import { collectBlocks } from './check-derive.js';
import { list, text } from './check-model.js';
import { TASK_ROUTE_FIELD } from './draft-schema.js';

/** The claim ledger of a draft revision and the comparison of two (REQ-polaris-generation-034 version 2.83, syzygy-5dhm.35).
 *
 * A separate editor session may change how a draft's claims read: their wording, their order inside a section, and whether two
 * blocks merge or one splits. It may not change what they claim. The ledger is what check can see of the second: for each container
 * (the introduction, the hero omission, each section and deep dive by id, each task route by id and each understanding item), the set
 * of claim atoms its blocks carry, and, for the whole draft, its figure elements and code excerpts.
 *
 * A claim atom is one citation of one block with the block's marking: its label, its basis and execution identifiers, its judgement
 * mark and its Unknown reason. A block that cites nothing gives one atom with no citation. A quotation atom is one terminated
 * lead-in quotation of a block, its quoted text and the citation it names. A citation is its record without its `id`, a handle the
 * editor may rename; a quotation naming no citation of its block is its own value.
 *
 * Atoms are compared as sets inside each container. So a pure rewording, a reordering inside a container, a merge of two blocks and a
 * split of one compare equal wherever each citation keeps its marking and each quotation its text and citation; a claim moved to
 * another container, a citation added or dropped, a marking changed, a quotation altered or renamed to another citation, and any
 * figure element or code excerpt changed are each reported. The ledger cannot see a rewording that changes a claim's meaning while
 * keeping its evidence, nor the deletion of a block whose every atom another block of the same container also carries: that is the
 * fidelity review's question. The comparison is pure: it reads only the two parsed drafts, never the repository or a network. */

export type ClaimLedgerField = 'citation' | 'label' | 'basis' | 'judgement' | 'unknown' | 'marking' | 'quotation' | 'figure' | 'excerpt';

export interface ClaimLedgerDifference {
  /** The container the difference is in, or `draft` for figure elements and code excerpts. */
  readonly container: string;
  readonly field: ClaimLedgerField;
  readonly change: 'added' | 'removed' | 'changed';
  /** The canonical citation (its record without `id`) the difference concerns, or null for an uncited claim or a figure element. */
  readonly citation: string | null;
  /** The values on each side, canonical and sorted; a side that lacks the subject is empty. */
  readonly before: readonly string[];
  readonly after: readonly string[];
}

export interface ClaimLedger {
  /** Container key → canonical citation (or `UNCITED`) → the set of canonical markings the container's blocks give it. */
  readonly claims: ReadonlyMap<string, ReadonlyMap<string, ReadonlySet<string>>>;
  /** Container key → the set of canonical `[quoted text, citation]` pairs. */
  readonly quotations: ReadonlyMap<string, ReadonlySet<string>>;
  /** Canonical figure elements, each with its count. */
  readonly figures: ReadonlyMap<string, number>;
  /** Canonical code excerpts, each with its count. */
  readonly excerpts: ReadonlyMap<string, number>;
}

const UNCITED = 'uncited';
const LIMITS = Object.freeze({ maxBytes: 4 * 1024 * 1024, maxNodes: 500_000, maxDepth: 32 });
const canonical = (value: unknown): string => encodeCanonicalJson(value, LIMITS);

/** The marking members of a claim atom, in the order the comparison names them. */
const MARKING_FIELDS = ['label', 'basis', 'judgement', 'unknown'] as const;
type Marking = Readonly<Record<(typeof MARKING_FIELDS)[number], unknown>>;

/** The container of a claim block, from its JSON path: a section, deep dive or task route by its `id`, and the other homes by name. */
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
  if (at.startsWith('$.hero.')) return 'hero';
  return 'introduction';
}

/** A citation without its `id`: the evidence it names. */
const withoutId = (citation: Readonly<Record<string, unknown>>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(citation).filter(([key]) => key !== 'id'));
const evidenceOf = (citation: Readonly<Record<string, unknown>>): string => canonical(withoutId(citation));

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

/** Every figure element (a record carrying `epistemic`, wherever it stands), each figure of `diagrams` and the hero figure whole, and
 * every code excerpt (a record of kind `code`) without its `id` and `language`, which are presentation. */
function elementsOf(doc: Readonly<Record<string, unknown>>): { figures: Map<string, number>; excerpts: Map<string, number> } {
  const figures = new Map<string, number>();
  const excerpts = new Map<string, number>();
  for (const diagram of list(doc['diagrams'])) bump(figures, canonical(['diagram', diagram]));
  // A hero figure names its diagram by identity; which figure is the hero is the figure's claim, not prose.
  if (isRecord(doc['hero']) && Object.hasOwn(doc['hero'], 'figure')) bump(figures, canonical(['hero', doc['hero']['figure']]));
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) { value.forEach(walk); return; }
    if (!isRecord(value)) return;
    if (Object.hasOwn(value, 'epistemic')) bump(figures, canonical(['element', value]));
    if (value['kind'] === 'code') bump(excerpts, canonical(Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'id' && key !== 'language'))));
    for (const child of Object.values(value)) walk(child);
  };
  walk(doc);
  return { figures, excerpts };
}

/** The claim ledger of one draft revision. */
export function claimLedger(doc: Readonly<Record<string, unknown>>): ClaimLedger {
  const claims = new Map<string, Map<string, Set<string>>>();
  const quotations = new Map<string, Set<string>>();
  for (const block of collectBlocks(doc)) {
    const { value, at } = block;
    const container = containerOf(doc, at);
    const held = claims.get(container) ?? new Map<string, Set<string>>();
    claims.set(container, held);
    const marking = canonical(markingOf(value));
    const citations = list(value['citations']).filter(isRecord);
    const keys = citations.length === 0 ? [UNCITED] : citations.map(evidenceOf);
    for (const key of keys) {
      const markings = held.get(key) ?? new Set<string>();
      markings.add(marking);
      held.set(key, markings);
    }
    // The quotations check pairs with `quotations`: every lead-in but one with no quote after it, in order (check-derive.ts).
    const spans = leadInQuotations(text(value[block.textKey]) ?? '').filter((span) => span.terminated || span.kind !== 'lead-in-without-quote');
    if (spans.length === 0) continue;
    const quoted = quotations.get(container) ?? new Set<string>();
    quotations.set(container, quoted);
    const named = list(value['quotations']);
    spans.forEach((span, index) => {
      const name = named[index];
      const citation = citations.find((entry) => entry['id'] === name);
      const source = citation === undefined ? { unresolved: name ?? null } : withoutId(citation);
      quoted.add(canonical([span.terminated ? span.inner : { unterminated: index }, source]));
    });
  }
  return { claims, quotations, ...elementsOf(doc) };
}

const sorted = (values: Iterable<string>): string[] => [...values].sort();
const decode = (marking: string): Marking => JSON.parse(marking) as Marking;

/** Every difference between two revisions' claim ledgers, in a stable order: by container, then citation, then field. Empty exactly
 * when the two compare equal. */
export function compareClaimLedgers(before: ClaimLedger, after: ClaimLedger): ClaimLedgerDifference[] {
  const out: ClaimLedgerDifference[] = [];
  const containers = sorted(new Set([...before.claims.keys(), ...after.claims.keys(), ...before.quotations.keys(), ...after.quotations.keys()]));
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
      if (sorted(a).join('\n') === sorted(b).join('\n')) continue;
      let named = false;
      for (const field of MARKING_FIELDS) {
        const values = (set: ReadonlySet<string>): string[] => sorted(new Set([...set].map((marking) => canonical(decode(marking)[field]))));
        const [x, y] = [values(a), values(b)];
        if (x.join('\n') === y.join('\n')) continue;
        named = true;
        out.push({ container, field, change: 'changed', citation, before: x, after: y });
      }
      // Two markings may trade a member between them, so that each member's values agree while the pairs differ.
      if (!named) out.push({ container, field: 'marking', change: 'changed', citation, before: sorted(a), after: sorted(b) });
    }
    const qa = before.quotations.get(container) ?? new Set<string>();
    const qb = after.quotations.get(container) ?? new Set<string>();
    const gone = sorted([...qa].filter((quote) => !qb.has(quote)));
    const come = sorted([...qb].filter((quote) => !qa.has(quote)));
    if (gone.length > 0 || come.length > 0) {
      out.push({ container, field: 'quotation', change: gone.length === 0 ? 'added' : come.length === 0 ? 'removed' : 'changed', citation: null, before: gone, after: come });
    }
  }
  for (const field of ['figure', 'excerpt'] as const) {
    const [a, b] = field === 'figure' ? [before.figures, after.figures] : [before.excerpts, after.excerpts];
    const gone: string[] = [];
    const come: string[] = [];
    for (const key of sorted(new Set([...a.keys(), ...b.keys()]))) {
      const delta = (b.get(key) ?? 0) - (a.get(key) ?? 0);
      for (let k = 0; k < -delta; k++) gone.push(key);
      for (let k = 0; k < delta; k++) come.push(key);
    }
    if (gone.length > 0 || come.length > 0) {
      out.push({ container: 'draft', field, change: gone.length === 0 ? 'added' : come.length === 0 ? 'removed' : 'changed', citation: null, before: gone, after: come });
    }
  }
  return out;
}

/** The differences between two draft revisions' claim ledgers: empty exactly when the second changes how claims read and not what they
 * claim. */
export function claimLedgerDifferences(before: Readonly<Record<string, unknown>>, after: Readonly<Record<string, unknown>>): ClaimLedgerDifference[] {
  return compareClaimLedgers(claimLedger(before), claimLedger(after));
}
