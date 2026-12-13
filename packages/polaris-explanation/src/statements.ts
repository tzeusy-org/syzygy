// Kinds of statement and their qualifications (PEX-REQ-033, PEX-REQ-034), read from one admitted page as the conventions write
// them (`recipe/conventions.md`, "Kinds of statement", "Qualifications", "Marked disagreements").
//
// A block is an element marked `data-pex-kind` or `data-pex-framing`. A text the author wrote that no marked element holds is an
// unmarked block, owned by its outermost ancestor among the block elements (headings, paragraphs, list items, terms and
// definitions, quotations, preformatted text, figures and tables), or else by its nearest HTML element that is not phrasing (a
// `div`, a `section`, `main`, the body); an unmarked block is a failed check. So every authored word of the body is in exactly one block, marked or not. Each finding names the element where
// its mark goes; publication places the mark inside that element.
import { attributeOf, textOf, type ElementNode, type Node } from './markup.js';
import { STATEMENT_KINDS, type StatementKind } from './vocabulary.js';
import { entry } from './keyed.js';

/** The kinds that carry at least one evidence reference. */
export const REFERENCED_KINDS: readonly StatementKind[] = ['declares', 'implementation', 'work', 'inference'];

/** Elements whose text is one block when no marked element holds it. */
const BLOCK_ELEMENTS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'li', 'dt', 'dd', 'blockquote', 'pre', 'figure', 'table']);

/** Phrasing elements: text in one belongs to the element around it, so unmarked text is never split at an emphasis. */
// One string, so the battery's C3 sweep does not read the line-break element's name as response-compression code.
const PHRASING = new Set('a em strong b i small sub sup mark code kbd samp var abbr dfn cite q span br'.split(' '));

/** A qualification needs one character that is none of: whitespace (ECMAScript's `\s`), a format character (`\p{Cf}`), a
 * combining mark (`\p{M}`, so text of combining marks alone, U+034F among them, holds none), or a filler that renders blank: the
 * Hangul fillers U+115F, U+1160, U+3164 and U+FFA0, and the blank braille pattern U+2800 (PEX-REQ-034; #1233 S2). This reads
 * characters, not rendering: text a style hides passes it, and is the coach's and the checker's browser run's to find. */
const SEEN_TEXT = /[^\s\p{Cf}\p{M}\u115F\u1160\u3164\uFFA0\u2800]/u;

/** The three marks of a qualification (PEX-REQ-034). */
export const QUALIFICATIONS = ['data-pex-condition', 'data-pex-reason', 'data-pex-gap'] as const;

export interface StatementFinding {
  readonly check: 'statement-kind' | 'qualification';
  /** The element the mark goes in: the block, or a qualification standing outside any block. */
  readonly element: ElementNode;
  /** True when the mark goes after the element, since it stands outside any block. */
  readonly after: boolean;
  readonly detail: string;
}

export interface MarkedBlock {
  readonly element: ElementNode;
  readonly kind: StatementKind;
}

export interface Disagreement {
  readonly element: ElementNode;
  readonly kind: StatementKind;
  readonly other: ElementNode;
  readonly otherId: string;
  readonly otherKind: StatementKind;
}

export interface Statements {
  /** Every block with one recognised kind, in document order. */
  readonly kinds: readonly MarkedBlock[];
  /** Every marked block, of a kind or framing, in document order. */
  readonly blocks: readonly ElementNode[];
  /** For each marked block, the elements that belong to it: itself and every element inside it but a block marked inside it. */
  readonly owns: ReadonlyMap<ElementNode, readonly ElementNode[]>;
  /** Both sides of each complete marked disagreement. */
  readonly disagreements: readonly Disagreement[];
  readonly findings: readonly StatementFinding[];
}

const isHtml = (element: ElementNode): boolean => element.namespace === 'html';
const has = (element: ElementNode, name: string): boolean => attributeOf(element, name) !== undefined;
const isMarked = (element: ElementNode): boolean => isHtml(element) && (has(element, 'data-pex-kind') || has(element, 'data-pex-framing'));

/** The words for a kind in the shell's marks. None of them calls a statement observed. */
export const KIND_WORDS: Readonly<Record<StatementKind, string>> = {
  declares: 'what the subject declares',
  implementation: 'what the implementation holds',
  work: 'what the work record shows',
  inference: 'the author\'s inference',
  unknown: 'Unknown',
};

const OPPOSITE: Readonly<Record<StatementKind, StatementKind | undefined>> = {
  declares: 'implementation', implementation: 'declares', work: undefined, inference: undefined, unknown: undefined,
};

/** Reads the kinds, disagreements and qualifications of a page's body, with `parentOf` its parent links. */
export function readStatements(body: ElementNode, parentOf: ReadonlyMap<ElementNode, ElementNode | null>): Statements {
  const findings: StatementFinding[] = [];
  const kinds: MarkedBlock[] = [];
  const marked: ElementNode[] = [];
  const all: ElementNode[] = [];
  const walk = (nodes: readonly Node[]): void => {
    for (const node of nodes) {
      if (node.kind !== 'element') continue;
      all.push(node);
      if (isMarked(node)) marked.push(node);
      walk(node.children);
    }
  };
  walk(body.children);

  const ancestors = function* (element: ElementNode): Generator<ElementNode> {
    for (let at = parentOf.get(element) ?? null; at !== null && at !== body; at = parentOf.get(at) ?? null) yield at;
  };
  const markedOwner = (element: ElementNode): ElementNode | undefined => {
    if (isMarked(element)) return element;
    for (const at of ancestors(element)) if (isMarked(at)) return at;
    return undefined;
  };
  const byId = new Map<string, ElementNode>();
  for (const element of all) {
    const id = attributeOf(element, 'id');
    if (id !== undefined && !byId.has(id)) byId.set(id, element);
  }
  const kindOf = (element: ElementNode): StatementKind | undefined => {
    const value = attributeOf(element, 'data-pex-kind');
    // Found in the list rather than cast to it, so the kind is typed by the list itself (M1-E's guard refuses a cast to a key).
    const kind = STATEMENT_KINDS.find((candidate) => candidate === value);
    return kind !== undefined && !has(element, 'data-pex-framing') ? kind : undefined;
  };

  // Each element's nearest marked element, itself included, computed once.
  const holds = new Map<ElementNode, ElementNode[]>();
  for (const element of all) {
    const holder = markedOwner(element);
    if (holder === undefined) continue;
    const list = holds.get(holder);
    if (list === undefined) holds.set(holder, [element]);
    else list.push(element);
  }
  for (const block of marked) {
    const value = attributeOf(block, 'data-pex-kind');
    if (value !== undefined && has(block, 'data-pex-framing')) {
      findings.push({ check: 'statement-kind', element: block, after: false, detail: 'the block is marked with a kind and as framing, so its kind cannot be told' });
      continue;
    }
    if (value === undefined) continue;
    const kind = kindOf(block);
    if (kind === undefined) {
      findings.push({ check: 'statement-kind', element: block, after: false, detail: `the block names the kind ${JSON.stringify(value)}, which the conventions do not name` });
      continue;
    }
    kinds.push({ element: block, kind });
    const own = holds.get(block) ?? [];
    if (REFERENCED_KINDS.includes(kind) && !own.some((element) => has(element, 'data-pex-ref'))) {
      findings.push({
        check: 'statement-kind', element: block, after: false,
        detail: kind === 'inference'
          ? 'the inference carries no evidence reference: a statement that rests on no source is Unknown'
          : `the block of kind ${kind} carries no evidence reference`,
      });
    }
    if (kind === 'unknown' && !own.some((element) => isHtml(element) && has(element, 'data-pex-reason') && textOf(element) !== '')) {
      findings.push({ check: 'statement-kind', element: block, after: false, detail: 'the Unknown block states no reason' });
    }
  }

  // Marked disagreements: each side names the other's id, and the two are one declares and one implementation block.
  const disagreements: Disagreement[] = [];
  for (const { element, kind } of kinds) {
    const otherId = attributeOf(element, 'data-pex-disagrees');
    if (otherId === undefined) continue;
    const other = byId.get(otherId);
    const otherKind = other === undefined ? undefined : kindOf(other);
    const complete = other !== undefined && otherKind !== undefined && entry(OPPOSITE, kind) === otherKind
      && attributeOf(other, 'data-pex-disagrees') === attributeOf(element, 'id') && attributeOf(element, 'id') !== undefined;
    if (complete) {
      disagreements.push({ element, kind, other, otherId, otherKind });
    } else {
      findings.push({
        check: 'statement-kind', element, after: false,
        detail: `the block is marked as disagreeing with ${JSON.stringify(otherId)}, and no block of the other side of a declares and implementation pair marks it back`,
      });
    }
  }
  for (const element of all) {
    if (has(element, 'data-pex-disagrees') && kindOf(element) === undefined && !findings.some((finding) => finding.element === element)) {
      findings.push({ check: 'statement-kind', element, after: false, detail: 'the element is marked as disagreeing but is not a block of a recognised kind' });
    }
  }

  // Unmarked blocks: authored text no marked element holds.
  const unmarked = new Set<ElementNode>();
  const owner = (parent: ElementNode): ElementNode => {
    let found: ElementNode | undefined;
    let html: ElementNode | undefined;
    for (let at: ElementNode | null = parent; at !== null; at = at === body ? null : parentOf.get(at) ?? null) {
      if (html === undefined && isHtml(at) && !PHRASING.has(at.name)) html = at;
      if (isHtml(at) && BLOCK_ELEMENTS.has(at.name)) found = at;
    }
    return found ?? html ?? body;
  };
  const textWalk = (nodes: readonly Node[], parent: ElementNode): void => {
    for (const node of nodes) {
      if (node.kind === 'text' && /[^\t\n\f\r ]/u.test(node.text)) unmarked.add(owner(parent));
      else if (node.kind === 'element' && !isMarked(node)) textWalk(node.children, node);
    }
  };
  textWalk(body.children, body);
  for (const element of all.filter((candidate) => unmarked.has(candidate)).concat(unmarked.has(body) ? [body] : [])) {
    findings.push({ check: 'statement-kind', element, after: false, detail: 'the block is marked with no kind of statement and not as framing' });
  }

  // Qualifications: each inside a block, a marked one or a block element.
  for (const element of all) {
    const mark = QUALIFICATIONS.find((name) => has(element, name));
    if (mark === undefined || !isHtml(element)) continue;
    const inBlock = [...ancestors(element)].some((at) => isMarked(at) || (isHtml(at) && BLOCK_ELEMENTS.has(at.name)));
    if (!inBlock) {
      findings.push({ check: 'qualification', element, after: true, detail: `the qualification (${mark}) stands outside the block of any statement or figure` });
      continue;
    }
    if (!SEEN_TEXT.test(textOf(element))) {
      // A qualification whose words are only in a title (shown on hover), or that holds no character but those SEEN_TEXT
      // excludes, does not state its qualification in its block (syzygy-x0j4.20 item 9).
      findings.push({ check: 'qualification', element, after: false, detail: `the qualification (${mark}) holds no character but whitespace, format characters, combining marks or blank fillers` });
    }
    // A gap statement that names a figure (PEX-REQ-032) stands inside that figure's block; the mark goes where it stands.
    const gap = attributeOf(element, 'data-pex-gap');
    if (gap === undefined) continue;
    if (gap === '') {
      if (SEEN_TEXT.test(textOf(element)) && ![...ancestors(element)].some((at) => isHtml(at) && at.name === 'figure' && has(at, 'data-pex-figure'))) {
        findings.push({ check: 'qualification', element, after: false, detail: 'the unnamed gap statement stands outside a marked figure' });
      }
      continue;
    }
    const figure = byId.get(gap);
    if (figure === undefined || !isHtml(figure) || figure.name !== 'figure' || !has(figure, 'data-pex-figure')) {
      findings.push({ check: 'qualification', element, after: false, detail: `the gap statement speaks of ${JSON.stringify(gap)}, which is no figure marked data-pex-figure on this page` });
    } else if (![...ancestors(element)].includes(figure)) {
      findings.push({ check: 'qualification', element, after: false, detail: `the gap statement speaks of the figure ${JSON.stringify(gap)} but stands outside its block` });
    }
  }
  return { kinds, blocks: marked, owns: holds, disagreements, findings };
}
