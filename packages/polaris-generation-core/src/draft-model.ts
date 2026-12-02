import { check, handle, list, object, refs, text, type Schema } from './closed-schema.js';

// The dossier draft model: the draft both the provider pipeline and an operator-agent run render, the fidelity
// review of it, and the requested assets it answers. Intermediate records only: they neither mint identities nor
// implement the authored asset bundle, source admission or semantic review. Coverage lists record what the reviewer
// claims to have checked; they cannot prove entailment or inventory completeness beyond the source denominator.
// Plain strings remain inert, including markup-looking text; renderers must escape them. This schema provides no
// executable markup or external link role.

const requestedAssetsSchema = list(object({ id: handle, kind: { ...text, enum: ['section', 'diagram', 'deep-dive'] }, required: { type: 'boolean' } }), 0, 100);
const paragraph = object({ id: handle, text, sourceIds: refs() });
// A tree block: the parent summarizes its leaf children, so truncating at either
// depth leaves a coarser account. Nesting is exactly one level; the Schema type
// has no recursion. The first block of a section is its answer (prompt-stated).
const block = object({ id: handle, text, sourceIds: refs(), children: list(paragraph, 0, 12) });
const epistemic: Schema = { ...text, enum: ['observed', 'inferred', 'unknown'] };
export const DIAGRAM_KINDS = ['flow', 'lifecycle', 'state-machine', 'boundary', 'dependency', 'placement'] as const;
/** Package-internal (with `draft` and `fidelity`): the provider stage schemas in provider-draft.ts embed it. */
export const disposition: Schema = { oneOf: [
  object({ kind: { ...text, enum: ['produced'] }, assetIds: refs() }),
  object({ kind: { ...text, enum: ['omitted'] }, reason: text, references: refs() }),
  object({ kind: { ...text, enum: ['unresolved'] }, reason: text, references: refs() }),
] };
export const draft = object({
  title: text, introduction: paragraph,
  sections: list(object({ id: handle, title: text, paragraphs: list(block, 1, 30), disposition }), 1, 30),
  diagrams: list(object({ id: handle, title: text, sectionId: handle,
    kind: { ...text, enum: [...DIAGRAM_KINDS] }, relationship: text,
    nodes: list(object({ id: handle, label: text, sourceIds: refs(), epistemic }), 1, 40),
    edges: list(object({ id: handle, from: handle, to: handle, label: text, sourceIds: refs(), epistemic }), 1, 80),
    disposition,
  }), 0, 20),
  deepDives: list(object({ id: handle, title: text, sectionId: handle, paragraphs: list(block, 1, 30), disposition }), 0, 30),
  unresolved: list(object({ question: text, reason: text, references: refs() }), 0, 100),
});
const inventoryCoverage = list(object({ entryId: handle, disposition: { ...text, enum: ['represented', 'justified-omission', 'unsupported', 'unresolved'] }, blockIds: list(handle, 0, 5000), reason: text }), 1, 5000);
const blockSupport = list(object({ blockId: handle, verdict: { ...text, enum: ['supported', 'anchor-does-not-support', 'unresolved'] }, sourceIds: list(handle, 0, 200), reason: text }), 1, 5000);
export const fidelity = object({ inventoryCoverage, blockSupport,
  findings: list(object({ severity: { ...text, enum: ['blocking', 'advisory'] }, message: text, target: handle }), 0, 1000),
});

import type { LocalSegment } from './local-render.js';

export interface DraftParagraph { id: string; text: string; sourceIds: string[] }
/** A section or deep-dive block: a parent paragraph and its 0–12 leaf children. An operator-agent draft's entry may instead be a v1.3
 * rich element (`element`, syzygy-mea.10.5), whose own id the entry carries with empty text, no sources and no children; the provider
 * pipeline never sets it. */
export interface DraftBlock extends DraftParagraph { children: DraftParagraph[]; element?: DraftElement }
/** A v1.3 rich element. Labels are presentation; every `DraftParagraph` inside is a claim, rendered as a block is. */
export type DraftElement =
  | { kind: 'table'; caption: string; columns: string[]; rowHeaders: boolean; rows: { id: string; cells: (DraftParagraph | null)[] }[] }
  | { kind: 'callout'; tone: 'note' | 'tip' | 'caution' | 'important'; title: string; children: DraftBlock[] }
  | { kind: 'steps'; items: DraftParagraph[]; repeatsDiagram?: string }
  | { kind: 'definitions'; entries: { term: string; definition: DraftParagraph }[]; repeatsDiagram?: string }
  | { kind: 'cards'; items: { label: string; body: DraftParagraph }[]; repeatsDiagram?: string }
  | { kind: 'details'; summary: string; elements: DraftBlock[] }
  // A v22 analogy (REQ-polaris-generation-034 version 2.66): its non-normative likeness and its Inferred limit, each one claim block.
  | { kind: 'analogy'; likeness: DraftParagraph; limit: DraftParagraph }
  /** Lines Syzygy read at the pinned revision, as quotation segments (one per source piece), or one withheld segment. */
  | { kind: 'code'; language: string; path: string; startLine: number; endLine: number; parts: LocalSegment[] };
export type DiagramKind = typeof DIAGRAM_KINDS[number];
export type EpistemicMarking = 'observed' | 'inferred' | 'unknown';
export interface DraftDiagramNode { id: string; label: string; sourceIds: string[]; epistemic: EpistemicMarking }
export interface DraftDiagramEdge { id: string; from: string; to: string; label: string; sourceIds: string[]; epistemic: EpistemicMarking }
export interface RequestedAsset { readonly id: string; readonly kind: 'section' | 'diagram' | 'deep-dive'; readonly required: boolean }
export type AssetDisposition =
  | { kind: 'produced'; assetIds: string[] }
  | { kind: 'omitted'; reason: string; references: string[] }
  | { kind: 'unresolved'; reason: string; references: string[] };
export interface DossierDraft {
  title: string;
  introduction: DraftParagraph;
  /** `subsections` only on an operator-agent schema-v8 section that carries them (REQ-polaris-generation-034 version 2.16); the provider
   * stages' closed `draft` schema has no such member, so a provider draft never carries one. */
  sections: { id: string; title: string; paragraphs: DraftBlock[]; subsections?: DraftSubsection[]; disposition: AssetDisposition }[];
  diagrams: DraftDiagram[];
  deepDives: { id: string; title: string; sectionId: string; paragraphs: DraftBlock[]; disposition: AssetDisposition }[];
  unresolved: { question: string; reason: string; references: string[] }[];
}
/** A subsection (version 2.16): its title, its one-sentence answer and its paragraphs, rendered after its section's own paragraphs. */
export interface DraftSubsection { id: string; title: string; answer: DraftParagraph; paragraphs: DraftBlock[] }
export interface DraftDiagram {
  id: string; title: string; sectionId: string; kind: DiagramKind | FigureKind | typeof CONTAINMENT_KIND | HtmlFigureKind | typeof STATE_KIND; relationship: string;
  nodes: DraftDiagramNode[]; edges: DraftDiagramEdge[]; disposition: AssetDisposition;
  /** An operator-agent v5 diagram on a page other than a section (syzygy-3efd.18): a deep dive, or the overview. Absent, the diagram's page
   * is the section `sectionId` names; present, `sectionId` names the section the deep dive belongs to, or is empty for the overview. */
  home?: DraftDiagramHome;
  /** An operator-agent v7 figure kind's own record (REQ-polaris-generation-034 version 2.5, syzygy-3efd.30): present exactly when `kind`
   * is `sequence` or `swimlane`, or (v11, version 2.23) `containment`, whose `nodes` and `edges` are then empty. The provider pipeline
   * never sets it. */
  figure?: DraftFigure;
  /** An operator-agent v24 diagram's question (REQ-polaris-generation-034 version 2.74, syzygy-3efd.41), screened as its title is: printed in
   * its figure's caption and nowhere else. The provider pipeline never sets it. */
  question?: string;
}
/** The figure kinds with records of their own (version 2.5), beside the six graph kinds; operator-agent drafts only. */
export const FIGURE_KINDS = ['sequence', 'swimlane'] as const;
export type FigureKind = typeof FIGURE_KINDS[number];
/** A participant, lane or step: a claim with its own identity, label, citations and marking, as a node is. */
export interface DraftFigureElement { id: string; label: string; sourceIds: string[]; epistemic: EpistemicMarking }
export interface DraftSequenceMessage extends DraftFigureElement { from: string; to: string }
export interface DraftSwimlaneStep extends DraftFigureElement { lane: string }
/** The containment kind (REQ-polaris-generation-034 version 2.23, schema v11): nested groups, boxes within boxes; operator-agent drafts only.
 * It is not one of `FIGURE_KINDS`, whose two members read a diagram naming no kind (version 2.5). */
export const CONTAINMENT_KIND = 'containment';
/** A containment's group: a claim as a node is, with the groups drawn inside it, top to bottom. */
export interface DraftContainmentGroup extends DraftFigureElement { children: DraftContainmentGroup[] }
/** The four HTML figure kinds (REQ-polaris-generation-034 version 2.64, schema v20): a record layout, a stack, a timeline and a comparison
 * matrix, rendered as page text rather than a drawing; operator-agent drafts only. None is a graph kind. */
export const HTML_FIGURE_KINDS = ['record', 'stack', 'timeline', 'matrix'] as const;
export type HtmlFigureKind = typeof HTML_FIGURE_KINDS[number];
/** A timeline's event: a claim as a node is, with `when`, the short label naming when it happens, read with its label. */
export interface DraftTimelineEvent extends DraftFigureElement { when: string }
/** A matrix's row: a criterion, a claim as a node is, with one cell for each column in column order, each a claim too. */
export interface DraftMatrixRow extends DraftFigureElement { cells: DraftFigureElement[] }
/** The state kind (REQ-polaris-generation-034 version 2.67, schema v23): the states something can be in and the transitions between them;
 * operator-agent drafts only. It is not one of `FIGURE_KINDS` and not a graph kind; `lifecycle` and `state-machine` stay graph kinds. */
export const STATE_KIND = 'state';
/** A transition: a claim as an edge is, leaving the state `from` names and entering the state `to` names, the same one for a self-loop. */
export interface DraftStateTransition extends DraftFigureElement { from: string; to: string }
export type DraftFigure =
  | { kind: 'sequence'; participants: DraftFigureElement[]; messages: DraftSequenceMessage[] }
  | { kind: typeof STATE_KIND; states: DraftFigureElement[]; transitions: DraftStateTransition[] }
  | { kind: 'swimlane'; lanes: DraftFigureElement[]; steps: DraftSwimlaneStep[] }
  | { kind: typeof CONTAINMENT_KIND; groups: DraftContainmentGroup[] }
  | { kind: 'record'; fields: DraftFigureElement[] }
  | { kind: 'stack'; layers: DraftFigureElement[] }
  | { kind: 'timeline'; events: DraftTimelineEvent[] }
  | { kind: 'matrix'; columns: DraftFigureElement[]; rows: DraftMatrixRow[] };
/** A figure drawn as an SVG: every kind but the four HTML kinds, which have no declarative source. */
export type DrawnFigure = Extract<DraftFigure, { kind: 'sequence' | 'swimlane' | typeof CONTAINMENT_KIND | typeof STATE_KIND }>;
/** A figure of the four HTML kinds. */
export type HtmlFigure = Exclude<DraftFigure, DrawnFigure>;
export const isHtmlFigure = (figure: DraftFigure): figure is HtmlFigure => (HTML_FIGURE_KINDS as readonly string[]).includes(figure.kind);
export type DraftDiagramHome = { readonly kind: 'deep-dive'; readonly id: string } | { readonly kind: 'overview' };
export interface FidelityInventoryCoverage { entryId: string; disposition: 'represented' | 'justified-omission' | 'unsupported' | 'unresolved'; blockIds: string[]; reason: string }
export interface FidelityBlockSupport { blockId: string; verdict: 'supported' | 'anchor-does-not-support' | 'unresolved'; sourceIds: string[]; reason: string }
export interface FidelityReview { inventoryCoverage: FidelityInventoryCoverage[]; blockSupport: FidelityBlockSupport[]; findings: { severity: 'blocking' | 'advisory'; message: string; target: string }[] }

/** Package-internal, with `treeBlocks` and `draftHandles`: `validateStage` (provider-draft.ts) shares them. */
export function unique(values: string[]): Set<string> {
  const set = new Set(values);
  if (set.size !== values.length) throw new Error('duplicate-handle');
  return set;
}

export function validateRequestedAssets(value: unknown): RequestedAsset[] {
  check(requestedAssetsSchema, value);
  const assets = value as RequestedAsset[];
  unique(assets.map(asset => asset.id));
  return structuredClone(assets);
}

/** Every block of a tree, parent first: children are blocks everywhere. A provider draft never carries a rich element (its closed schema
 * refuses `element`); an operator-agent draft's claims are walked by the dossier package's `contentClaims` instead. */
export function treeBlocks(blocks: readonly DraftBlock[]): DraftParagraph[] {
  return blocks.flatMap(block => [block, ...block.children]);
}

export function draftHandles(value: DossierDraft): { all: Set<string>; blocks: Set<string> } {
  const blocks = [value.introduction, ...value.sections.flatMap(s => [...treeBlocks(s.paragraphs),
      ...(s.subsections ?? []).flatMap(sub => [sub.answer, ...treeBlocks(sub.paragraphs)])]),
    ...value.diagrams.flatMap(d => [...d.nodes, ...d.edges]),
    ...value.deepDives.flatMap(d => treeBlocks(d.paragraphs))].map(b => b.id);
  return { blocks: unique(blocks), all: unique([...blocks, ...value.sections.flatMap(s => [s.id, ...(s.subsections ?? []).map(sub => sub.id)]),
    ...value.diagrams.map(d => d.id), ...value.deepDives.map(d => d.id)]) };
}

/**
 * The draft's own shape and handle uniqueness, without the stage context
 * (sources, plan, inventory) `validateStage` needs. A consumer that holds only a
 * draft uses this; it never substitutes for the authoring-stage validation.
 */
export function validateDraftRecord(value: unknown): DossierDraft {
  check(draft, value);
  const data = value as DossierDraft;
  draftHandles(data);
  for (const diagram of data.diagrams) {
    const nodes = new Set(diagram.nodes.map(n => n.id));
    if (diagram.edges.some(e => !nodes.has(e.from) || !nodes.has(e.to))) throw new Error('unknown-node');
  }
  return structuredClone(data);
}

export function reviewVerdict(review: unknown): { blocking: boolean; findings: unknown[] } {
  check(fidelity, review);
  const findings = (review as FidelityReview).findings;
  const data = review as FidelityReview;
  if (data.inventoryCoverage.some(row => row.disposition === 'represented' && row.blockIds.length === 0)) throw new Error('missing-coverage-block');
  if (data.blockSupport.some(row => row.verdict === 'supported' && row.sourceIds.length === 0)) throw new Error('missing-support-source');
  const coverageBlocking = data.inventoryCoverage.some((row) => row.disposition !== 'represented' && row.disposition !== 'justified-omission');
  const supportBlocking = data.blockSupport.some((row) => row.verdict !== 'supported');
  return { blocking: coverageBlocking || supportBlocking || findings.some((finding) => finding.severity === 'blocking'), findings: structuredClone(findings) };
}

/** Mermaid string text safe inside `"…"`: every character Mermaid could read as
 * syntax becomes a numeric entity code, and any whitespace run (including a
 * newline, which would end the statement) becomes one space. */
function mermaidText(value: string): string {
  return value.replace(/\s+/gu, ' ').trim().replace(/["#|<>&[\]{}()`;:%\\]/gu, c => `#${c.codePointAt(0)!};`);
}

/**
 * The reviewable text form of a diagram. The structured record (nodes, edges and
 * their markings) is the declarative source; this export is derived from it
 * deterministically: `flowchart LR`, nodes by position (`n0`, `n1`, …, never the
 * provider handle), observed edges `-->`, inferred `-.->`, unknown `-.->` with an
 * "(unknown)" label suffix, and a class line per non-observed node marking.
 */
export function diagramToMermaid(diagram: Pick<DraftDiagram, 'nodes' | 'edges'>): string {
  const index = new Map(diagram.nodes.map((node, i) => [node.id, `n${i}`]));
  const lines = ['flowchart LR'];
  diagram.nodes.forEach((node, i) => {
    lines.push(`  n${i}["${mermaidText(node.epistemic === 'unknown' ? `${node.label} (unknown)` : node.label)}"]`);
  });
  for (const edge of diagram.edges) {
    const from = index.get(edge.from), to = index.get(edge.to);
    if (from === undefined || to === undefined) throw new Error('unknown-node');
    const label = mermaidText(edge.epistemic === 'unknown' ? `${edge.label} (unknown)` : edge.label);
    lines.push(`  ${from} ${edge.epistemic === 'observed' ? '-->' : '-.->'}|"${label}"| ${to}`);
  }
  for (const marking of ['inferred', 'unknown'] as const) {
    const members = diagram.nodes.flatMap((node, i) => node.epistemic === marking ? [`n${i}`] : []);
    if (members.length > 0) lines.push(`  class ${members.join(',')} ${marking}`);
  }
  lines.push('  classDef inferred stroke-dasharray:6 4', '  classDef unknown stroke-dasharray:2 4');
  return `${lines.join('\n')}\n`;
}

const figureLabel = (element: DraftFigureElement): string => mermaidText(element.epistemic === 'unknown' ? `${element.label} (unknown)` : element.label);

/**
 * The declarative source of a v7 figure kind (REQ-polaris-generation-034 version 2.5), from its record alone, by position and never by the
 * draft's identities, one statement to a line, two spaces of indentation a level, ending in a newline. A sequence is a `sequenceDiagram`
 * (`participant p<i> as <label>`, then `p<i>-->>p<j>: <label>` per message) with no class line; a swimlane is a `flowchart TB` with one
 * `subgraph l<i>` per lane holding its steps `s<k>` in draft order, then `s<k> --> s<k+1>`, a class line per mark that has steps
 * (inferred, then unknown) and the graph source's two `classDef` lines. Throws where a reference names nothing.
 */
export function figureToMermaid(figure: DrawnFigure): string {
  if (figure.kind === CONTAINMENT_KIND) return containmentToMermaid(figure.groups);
  if (figure.kind === STATE_KIND) return stateToMermaid(figure.states, figure.transitions);
  if (figure.kind === 'sequence') {
    const index = new Map(figure.participants.map((participant, i) => [participant.id, `p${i}`]));
    const lines = ['sequenceDiagram', ...figure.participants.map((participant, i) => `  participant p${i} as ${figureLabel(participant)}`)];
    for (const message of figure.messages) {
      const from = index.get(message.from), to = index.get(message.to);
      if (from === undefined || to === undefined) throw new Error('unknown-participant');
      lines.push(`  ${from}-->>${to}: ${figureLabel(message)}`);
    }
    return `${lines.join('\n')}\n`;
  }
  const lanes = new Map(figure.lanes.map((lane, i) => [lane.id, i]));
  if (figure.steps.some(step => !lanes.has(step.lane))) throw new Error('unknown-lane');
  const lines = ['flowchart TB'];
  figure.lanes.forEach((lane, i) => {
    lines.push(`  subgraph l${i}["${figureLabel(lane)}"]`);
    figure.steps.forEach((step, k) => { if (step.lane === lane.id) lines.push(`    s${k}["${figureLabel(step)}"]`); });
    lines.push('  end');
  });
  for (let k = 0; k + 1 < figure.steps.length; k++) lines.push(`  s${k} --> s${k + 1}`);
  for (const marking of ['inferred', 'unknown'] as const) {
    const members = figure.steps.flatMap((step, k) => step.epistemic === marking ? [`s${k}`] : []);
    if (members.length > 0) lines.push(`  class ${members.join(',')} ${marking}`);
  }
  lines.push('  classDef inferred stroke-dasharray:6 4', '  classDef unknown stroke-dasharray:2 4');
  return `${lines.join('\n')}\n`;
}

/**
 * The declarative source of a state figure (REQ-polaris-generation-034 version 2.67), from its record alone, by position and never by the
 * draft's identities, one statement to a line, each indented two spaces for each level it is nested, ending in a newline: `stateDiagram-v2`
 * at level 0, then at level 1 `state "<label>" as s<i>` per state, `s<i> --> s<j>: <label>` per transition, one `class` line per mark that
 * has states (inferred, then unknown) and the graph source's two `classDef` lines. Throws where a reference names nothing.
 */
function stateToMermaid(states: readonly DraftFigureElement[], transitions: readonly DraftStateTransition[]): string {
  const index = new Map(states.map((state, i) => [state.id, `s${i}`]));
  const lines = ['stateDiagram-v2', ...states.map((state, i) => `  state "${figureLabel(state)}" as s${i}`)];
  for (const transition of transitions) {
    const from = index.get(transition.from), to = index.get(transition.to);
    if (from === undefined || to === undefined) throw new Error('unknown-state');
    lines.push(`  ${from} --> ${to}: ${figureLabel(transition)}`);
  }
  for (const marking of ['inferred', 'unknown'] as const) {
    const members = states.flatMap((state, i) => state.epistemic === marking ? [`s${i}`] : []);
    if (members.length > 0) lines.push(`  class ${members.join(',')} ${marking}`);
  }
  lines.push('  classDef inferred stroke-dasharray:6 4', '  classDef unknown stroke-dasharray:2 4');
  return `${lines.join('\n')}\n`;
}

/**
 * The declarative source of a containment (REQ-polaris-generation-034 version 2.23), from its record alone, by position and never by the
 * draft's identities, one statement to a line, each indented two spaces for each level it is nested, ending in a newline: `flowchart TB`,
 * then for each group in preorder `subgraph g<k>["<label>"]` and, after its children, `end` where it has children, or `g<k>["<label>"]`
 * where it has none; then one `class` line per mark that has groups (inferred, then unknown) and the graph source's two `classDef` lines.
 * `<k>` counts from 0 in preorder.
 */
function containmentToMermaid(groups: readonly DraftContainmentGroup[]): string {
  const lines = ['flowchart TB'];
  const marks: Record<'inferred' | 'unknown', string[]> = { inferred: [], unknown: [] };
  let k = 0;
  const visit = (group: DraftContainmentGroup, level: number): void => {
    const name = `g${k++}`, pad = '  '.repeat(level);
    if (group.epistemic === 'inferred' || group.epistemic === 'unknown') marks[group.epistemic].push(name);
    if (group.children.length === 0) {
      lines.push(`${pad}${name}["${figureLabel(group)}"]`);
      return;
    }
    lines.push(`${pad}subgraph ${name}["${figureLabel(group)}"]`);
    for (const child of group.children) visit(child, level + 1);
    lines.push(`${pad}end`);
  };
  for (const group of groups) visit(group, 1);
  for (const marking of ['inferred', 'unknown'] as const) if (marks[marking].length > 0) lines.push(`  class ${marks[marking].join(',')} ${marking}`);
  lines.push('  classDef inferred stroke-dasharray:6 4', '  classDef unknown stroke-dasharray:2 4');
  return `${lines.join('\n')}\n`;
}
