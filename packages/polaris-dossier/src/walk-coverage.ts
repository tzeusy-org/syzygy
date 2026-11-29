import { isRecord } from '@syzygy/support';
import type { CheckFinding } from './check-model.js';
import { type BaseMaps, baseOf, shownOf } from './derived-base.js';
import { hasWalkForm } from './draft-schema.js';
import { GRAPH_KINDS, drawnIdentities, walksOf, wellFormed } from './walk.js';

/** Walk coverage (REQ-polaris-generation-034 version 2.58, syzygy-3efd.34).
 *
 * For each walk with no finding at or below its path, how many steps it has and how many elements a step of it may name in its figure, by
 * version 2.40: a diagram's nodes, or for a view the elements of the model it selects and, for a view with a base, the base elements the
 * figure shows as well. It is report-only advice: check carries it on its report as `walkCoverage` and writes it nowhere else, and it gates
 * nothing. Where the view's base map is not established at check, the count is Unknown, written `null`, never zero. */

type Doc = Readonly<Record<string, unknown>>;
const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);

export interface WalkCoverageEntry {
  /** The walk's path, `$.sections[<i>].walk` or `$.deepDives[<i>].walk`. */
  readonly at: string;
  /** The walk's `figure`, a diagram identity. */
  readonly figure: string;
  readonly steps: number;
  /** The elements a step may name in the figure, or null where a base map is not established at check. */
  readonly elements: number | null;
}
export interface WalkCoverage { readonly figures: readonly WalkCoverageEntry[] }

/** Whether a finding lies at or below a walk's path. */
const under = (at: string, walkAt: string): boolean => at === walkAt || at.startsWith(`${walkAt}.`) || at.startsWith(`${walkAt}[`);

/** The walk coverage of a draft at check (version 2.58), or undefined where it carries none: a draft not of a walk schema, or one with a
 * `schema` finding. `findings` are every finding check reports for the draft, and `maps` the base maps as check derived them, each absent
 * where not established. A walk with any finding at or below its path is not read; called directly, a walk that is malformed or whose
 * figure is missing or of no graph kind is skipped, as check's own findings would name it. */
export function walkCoverage(doc: Doc, findings: readonly CheckFinding[], maps: BaseMaps): WalkCoverage | undefined {
  if (!hasWalkForm(doc['schemaVersion']) || findings.some((finding) => finding.kind === 'schema')) return undefined;
  const diagrams = list(doc['diagrams']);
  const figures: WalkCoverageEntry[] = [];
  for (const { at, walk } of walksOf(doc)) {
    if (findings.some((finding) => under(finding.at, at))) continue;
    const read = wellFormed(walk);
    const diagram = read === undefined ? undefined : diagrams.find((entry): entry is Doc => isRecord(entry) && entry['id'] === read.figure);
    if (read === undefined || diagram === undefined || !GRAPH_KINDS.has(diagram['kind'])) continue;
    const drawn = drawnIdentities(doc, diagram).size;
    const base = baseOf(doc, diagram);
    const map = base === undefined ? undefined : maps[base.map];
    const elements = base === undefined ? drawn : map === undefined ? null : drawn + shownOf(base, map).length;
    figures.push({ at, figure: read.figure, steps: read.steps.length, elements });
  }
  return { figures };
}
