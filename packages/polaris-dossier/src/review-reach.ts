import { spanTouchesWithheld } from '@syzygy/polaris-generation-core/live';
import { isRecord } from '@syzygy/support';
import { unconsentedClass } from './class-gate.js';
import type { Derived } from './check-derive.js';
import { collectBlocks } from './check-derive.js';
import { CONTAINMENT_KIND, hasContainmentForm, hasFigureKindForm, hasHtmlFigureForm, hasModelForm, isHtmlFigureKind } from './draft-schema.js';
import { htmlElementsOf } from './html-figures.js';
import { stateDiagrams, stateElementsOf } from './state-figures.js';
import { groupsOf } from './containment.js';
import { modelIndex } from './system-model.js';
import type { CitedBlob } from './check-model.js';
import { secretPathOf, type DossierScreen } from './screen.js';
import { citationIdsOf, isWithheldItem, type SpanStanding } from './withheld-items.js';

/** Which claim blocks the fidelity review can never confirm, told to the author at check time (syzygy-pdja.20), and which understanding
 * items and diagram nodes and edges will render with none of their text (syzygy-pdja.24). `reviewVisibility` names
 * the cited files the review will not see; this names the blocks every cited span of which it will not see, so the author does not spend
 * a repair cycle on a block no verdict can call supported. Advice, like `readerAdvice`: it is on `check`'s report only, never a finding,
 * the outcome, the exit code or the stored check record, and it changes nothing a gate or a verdict's validation accepts. Pure.
 *
 * A block falls in one of two classes, read as the fidelity packet reads its spans (`review-packet.ts`) and the verdict's validation
 * reads withheld items (`withheld-items.ts`, REQ-polaris-generation-034 and 035):
 * - `withheld-item`: every cited span is withheld by screening (or the block quotes a withheld span). Its verdict entry is `withheld`,
 *   never `supported`; it renders Unknown with `excluded-content` in Syzygy's words, and none of its text renders.
 * - `unconfirmable`: an `inferred` block that is not a withheld item, every cited span of which the review cannot see, at least one
 *   because the class gate keeps its file from the review. `withheld` does not fit it, so its entry is unresolved and blocks readiness.
 *
 * REQ-polaris-generation-034 also makes an understanding item, a diagram node and a diagram edge a withheld item, read by the same rule
 * (`render.ts` applies it to each, from the item's own citations). No fidelity verdict carries an entry for one, so none costs a repair
 * cycle or blocks readiness, but each renders Unknown with none of its text: `elements` lists them. One the class gate alone keeps from
 * the review is not withheld and renders as written, so it is not listed. */

/** How one cited span reaches the review: `withheld` by screening as the withheld-item rule reads it, `class-gated` (screening admits
 * its file but the run's consent does not cover the file's class), or `reaches-review`. A span no check would pass (an absent path, even
 * one the path screen would exclude, or a range past the file's end) counts as `reaches-review` here: `check` reports it as a finding already. */
export type CitationReach = 'reaches-review' | 'withheld' | 'class-gated';

export interface ReachInputs {
  readonly citedBlobs: readonly CitedBlob[];
  readonly admitted: Derived['admitted'];
  readonly screen: Pick<DossierScreen, 'screenPath' | 'screenBody' | 'contentClass'>;
  /** The classes the run's per-project statement lists, or null where it relies on none (`class-gate.ts`). */
  readonly consented: readonly string[] | null;
}

export function citationReach(citation: Readonly<Record<string, unknown>>, inputs: ReachInputs): CitationReach {
  const cited = typeof citation['path'] === 'string' ? citation['path'] : undefined;
  if (cited === undefined) return 'reaches-review';
  const blob = inputs.admitted.get(cited);
  if (blob === undefined) {
    // Excluded whole by path or body screening, or not UTF-8: every such outcome withholds the span. A secret-matching path is in
    // `citedBlobs` without its path (`path: null`), so the path screen answers for it, and only for it: any other path missing from
    // `citedBlobs` names no file at the pinned revision, a span the packet gives outcome `absent`, never withheld (R-PDJA-20-REVIEW-REACH-1
    // finding 1).
    const recorded = inputs.citedBlobs.find((entry) => entry.path === cited)?.outcome;
    const outcome = recorded ?? (inputs.citedBlobs.some((entry) => entry.path === null) && secretPathOf(inputs.screen)(cited) ? 'secret-detector-match' : undefined);
    return outcome === undefined || outcome === 'admitted' ? 'reaches-review' : 'withheld';
  }
  // The packet applies the class gate to a body screening admitted, before any redaction.
  if (unconsentedClass(inputs.screen.contentClass(cited), inputs.consented) !== undefined) return 'class-gated';
  if (blob.withheld === undefined || blob.retainedLines === undefined) return 'reaches-review';
  const startLine = citation['startLine'], endLine = citation['endLine'];
  if (typeof startLine !== 'number' || typeof endLine !== 'number') return 'reaches-review';
  if (spanTouchesWithheld(blob.withheld, startLine, endLine)) return 'withheld';
  return inputs.screen.screenBody(blob.retainedLines.slice(startLine - 1, endLine).join(''), cited) === 'secret-detector-match' ? 'withheld' : 'reaches-review';
}

export type UnseenConsequence = 'withheld-item' | 'unconfirmable';

export interface UnseenBlock {
  /** A JSON path into the draft. */
  readonly at: string;
  readonly blockId: string | null;
  readonly consequence: UnseenConsequence;
  readonly detail: string;
}

export type WithheldElementKind = 'understanding-item' | 'diagram-node' | 'diagram-edge';

export interface WithheldElement {
  /** A JSON path into the draft. */
  readonly at: string;
  readonly kind: WithheldElementKind;
  readonly id: string | null;
  readonly detail: string;
}

export interface ReviewReachAdvice {
  readonly note: string;
  readonly counts: { readonly unconfirmable: number; readonly withheldItems: number; readonly withheldElements: number };
  readonly blocks: readonly UnseenBlock[];
  /** Understanding items and diagram nodes and edges that are withheld items (syzygy-pdja.24). */
  readonly elements: readonly WithheldElement[];
}

const NOTE = 'Advice: it sets no outcome and is not stored in the check record. Each block listed rests only on spans the fidelity review will not be given: every span it cites, or a span it quotes. A review cannot confirm an `unconfirmable` block, and its unresolved row blocks readiness: cite an admitted file that states the same fact, as well or instead, or state it as `unknown`. A `withheld-item` block is never judged supported; it blocks nothing, but it renders Unknown in Syzygy\'s words and none of its text renders. Resubmitting such a block unchanged spends a repair cycle and changes neither. Each element listed is an understanding item or a diagram node or edge every span of which it cites, or a span it quotes, is withheld by screening: no review judges it, so it costs no repair cycle, but it renders Unknown and none of its text renders.';

const DETAIL: Readonly<Record<UnseenConsequence, string>> = {
  unconfirmable: 'every span it cites is kept from the review, at least one by the class gate (the run\'s consent does not cover its file\'s class), so the review cannot confirm it and its row stays unresolved, blocking readiness',
  'withheld-item': 'every span it cites, or a span it quotes, is withheld by screening, so the review cannot confirm it: its entry is `withheld`, it renders Unknown and none of its text renders',
};

/** What else a withheld node or edge takes with it, as `render.ts` renders it (syzygy-pdja.25): `diagramHeld` holds a diagram whose
 * nodes and edges are all withheld, and its title and relationship render `WITHHELD_LABEL`; `containerTitle` renders that label for the
 * title of a section whose paragraphs and diagrams are all withheld. */
const DIAGRAM_TITLE_CONSEQUENCE = 'if every node and edge of its diagram is withheld, the diagram\'s title and relationship render as "Withheld item" too, and so does the title of a section whose paragraphs and diagrams are all withheld';

const ELEMENT_DETAIL: Readonly<Record<WithheldElementKind, string>> = {
  'understanding-item': 'every span it cites, or a span it quotes, is withheld by screening: it renders Unknown on the understanding page and none of its text renders (a terminology item is also left out of the glossary)',
  'diagram-node': `every span it cites, or a span it quotes, is withheld by screening: the node renders Unknown and its label does not render; ${DIAGRAM_TITLE_CONSEQUENCE}`,
  'diagram-edge': `every span it cites, or a span it quotes, is withheld by screening: the edge renders Unknown and its label does not render; ${DIAGRAM_TITLE_CONSEQUENCE}`,
};

const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);

/** How each of an item's own citations reaches the review, by citation id. */
function reachOf(value: Readonly<Record<string, unknown>>, inputs: ReachInputs): ReadonlyMap<unknown, CitationReach> {
  return new Map(list(value['citations']).filter(isRecord).flatMap((citation) =>
    (typeof citation['id'] === 'string' ? [[citation['id'], citationReach(citation, inputs)] as const] : [])));
}

/** A span's standing for the withheld-item rule: a class-gated span is neither withheld nor admitted. */
const standingIn = (reach: ReadonlyMap<unknown, CitationReach>) => (id: string): SpanStanding => {
  const value = reach.get(id);
  return value === 'withheld' ? 'withheld' : value === 'reaches-review' ? 'admitted' : 'other';
};

/** Whether a diagram node or edge, or any other item citing its own spans, is a withheld item, read as `render.ts` reads it: rule
 * `relation-witness` (version 2.19) never upgrades or challenges an edge rendered as one. */
export const isWithheldElement = (value: Readonly<Record<string, unknown>>, inputs: ReachInputs): boolean => isWithheldItem(value, standingIn(reachOf(value, inputs)));

/** The claim blocks of a parsed draft that no fidelity verdict can confirm, and the understanding items and diagram nodes and edges that
 * are withheld items; a draft that is not an object yields none. */
export function reviewReachAdvice(doc: unknown, inputs: ReachInputs): ReviewReachAdvice {
  const blocks: UnseenBlock[] = [];
  const elements: WithheldElement[] = [];
  const element = (at: string, kind: WithheldElementKind, value: Readonly<Record<string, unknown>>): void => {
    if (!isWithheldItem(value, standingIn(reachOf(value, inputs)))) return;
    const id = value['id'];
    elements.push({ at, kind, id: typeof id === 'string' ? id : null, detail: ELEMENT_DETAIL[kind] });
  };
  if (isRecord(doc)) {
    for (const block of collectBlocks(doc)) {
      // The fidelity verdict carries an entry for each claim block (`textKey` text), not for the understanding record's items.
      if (block.textKey !== 'text') {
        element(block.at, 'understanding-item', block.value);
        continue;
      }
      const reach = reachOf(block.value, inputs);
      const standing = standingIn(reach);
      const { cited } = citationIdsOf(block.value);
      const consequence: UnseenConsequence | undefined = isWithheldItem(block.value, standing) ? 'withheld-item'
        : block.value['label'] === 'inferred' && cited.length > 0 && cited.every((id) => reach.get(id) === 'withheld' || reach.get(id) === 'class-gated') ? 'unconfirmable'
          : undefined;
      if (consequence === undefined) continue;
      const id = block.value['id'];
      blocks.push({ at: block.at, blockId: typeof id === 'string' ? id : null, consequence, detail: DETAIL[consequence] });
    }
    list(doc['diagrams']).forEach((diagram, i) => {
      if (!isRecord(diagram)) return;
      // A v7 figure kind's participants, lanes and steps take a node's rule, and its messages an edge's (version 2.5).
      const parts = [['nodes', 'diagram-node'], ['edges', 'diagram-edge'], ...(hasFigureKindForm(doc['schemaVersion'])
        ? [['participants', 'diagram-node'], ['messages', 'diagram-edge'], ['lanes', 'diagram-node'], ['steps', 'diagram-node']] as const : [])] as const;
      for (const [part, kind] of parts) {
        list(diagram[part]).forEach((value, j) => { if (isRecord(value)) element(`$.diagrams[${i}].${part}[${j}]`, kind, value); });
      }
      // A v11 containment's groups, at every level in preorder, take a node's rule (version 2.23).
      if (hasContainmentForm(doc['schemaVersion']) && diagram['kind'] === CONTAINMENT_KIND) for (const { group, at } of groupsOf(diagram, i)) element(at, 'diagram-node', group);
      // A v20 record's fields, stack's layers, timeline's events and matrix's columns, rows and cells take a node's rule (version 2.64).
      if (hasHtmlFigureForm(doc['schemaVersion']) && isHtmlFigureKind(diagram['kind'])) for (const { element: value, at } of htmlElementsOf(diagram, i)) element(at, 'diagram-node', value);
    });
    // A v23 state figure's states take a node's rule and its transitions an edge's (version 2.67).
    for (const { diagram, i } of stateDiagrams(doc)) {
      for (const { element: value, at, transition } of stateElementsOf(diagram, i)) element(at, transition ? 'diagram-edge' : 'diagram-node', value);
    }
    // A v12 model's elements take a node's rule and its cited relationships an edge's, each once at its model path (version 2.24); a
    // derived relationship cites nothing and is no claim of the draft.
    if (hasModelForm(doc['schemaVersion'])) {
      const { elements: modelElements, relationships } = modelIndex(doc);
      for (const { element: value, at } of modelElements) element(at, 'diagram-node', value);
      for (const { relationship, at, derived } of relationships) if (!derived) element(at, 'diagram-edge', relationship);
    }
  }
  return {
    note: NOTE,
    counts: {
      unconfirmable: blocks.filter((b) => b.consequence === 'unconfirmable').length, withheldItems: blocks.filter((b) => b.consequence === 'withheld-item').length,
      withheldElements: elements.length,
    },
    blocks,
    elements,
  };
}
