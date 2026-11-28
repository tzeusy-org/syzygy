import { isRecord } from '@syzygy/support';
import { containmentName } from './containment.js';
import { type CheckFinding, list } from './check-model.js';
import {
  HTML_FIGURE_MEMBERS, LOCAL_DRAFT_SCHEMA_VERSION_V20, LOCAL_DRAFT_SCHEMA_VERSIONS, hasHtmlFigureForm, isHtmlFigureKind,
} from './draft-schema.js';

/** The four HTML figure kinds (REQ-polaris-generation-034 version 2.62, schema v20): a record layout, a stack, a timeline and a comparison
 * matrix. This module holds what check and render both read of them: their elements in draft order with their paths, the `field-version`
 * findings of an earlier draft and the `figure-matrix` finding. Pure; reads the draft alone. */

type Doc = Readonly<Record<string, unknown>>;

/** Each diagram of a v20 draft whose kind is one of the four (records only), in draft order, with its index. None in any other version. */
export function htmlFigureDiagrams(doc: Doc): { readonly diagram: Doc; readonly i: number }[] {
  if (!hasHtmlFigureForm(doc['schemaVersion'])) return [];
  return list(doc['diagrams']).flatMap((diagram, i) => (isRecord(diagram) && isHtmlFigureKind(diagram['kind']) ? [{ diagram, i }] : []));
}

/** One element of an HTML figure, as check and render meet it: its record and its path. */
export interface HtmlElementVisit { readonly element: Doc; readonly at: string }

/** Every element of an HTML figure (records only), in draft order: a record's fields, a stack's layers, a timeline's events; a matrix's
 * columns, then its rows, then their cells row by row. Each is a claim as a node is. */
export function htmlElementsOf(diagram: Doc, i: number): HtmlElementVisit[] {
  const at = `$.diagrams[${i}]`;
  const of = (member: string): HtmlElementVisit[] => list(diagram[member]).flatMap((element, j) => (isRecord(element) ? [{ element, at: `${at}.${member}[${j}]` }] : []));
  if (diagram['kind'] !== 'matrix') return of(diagram['kind'] === 'record' ? 'fields' : diagram['kind'] === 'stack' ? 'layers' : 'events');
  const rows = of('rows');
  return [...of('columns'), ...rows, ...rows.flatMap(({ element, at: row }) => list(element['cells']).flatMap((cell, k) => (isRecord(cell) ? [{ element: cell, at: `${row}.cells[${k}]` }] : [])))];
}

/** Each timeline event's `when` of a v20 draft, a short label under every rule for an element's short label, with its path. */
export function timelineWhens(doc: Doc): { readonly at: string; readonly value: string }[] {
  return htmlFigureDiagrams(doc).flatMap(({ diagram, i }) => (diagram['kind'] !== 'timeline' ? []
    : list(diagram['events']).flatMap((event, j) => (isRecord(event) && typeof event['when'] === 'string' ? [{ at: `$.diagrams[${i}].events[${j}].when`, value: event['when'] }] : []))));
}

/** The `field-version` findings of a draft of a known schema before v20 (version 2.62): at a diagram's `kind` where it is one of the four,
 * then at each of `fields`, `layers`, `events`, `columns` and `rows` it carries, in that order, each in place of the schema finding at
 * that path. None in a v20 draft or one of an unknown version. */
export function htmlFigureFieldVersionFindings(doc: Doc): CheckFinding[] {
  const version = doc['schemaVersion'];
  if (hasHtmlFigureForm(version) || !LOCAL_DRAFT_SCHEMA_VERSIONS.some((known) => known === version)) return [];
  return list(doc['diagrams']).flatMap((diagram, i): CheckFinding[] => {
    if (!isRecord(diagram)) return [];
    const name = containmentName(diagram, i);
    return [
      ...(isHtmlFigureKind(diagram['kind']) ? [{ kind: 'field-version' as const, at: `$.diagrams[${i}].kind`, detail: `${name}: the kind \`${diagram['kind']}\` needs draft schema ${LOCAL_DRAFT_SCHEMA_VERSION_V20}` }] : []),
      ...HTML_FIGURE_MEMBERS.flatMap((member) => (Object.hasOwn(diagram, member)
        ? [{ kind: 'field-version' as const, at: `$.diagrams[${i}].${member}`, detail: `${name}: \`${member}\` needs draft schema ${LOCAL_DRAFT_SCHEMA_VERSION_V20}` }] : [])),
    ];
  });
}

/** The paths of those findings, for the schema check to read as reported. */
export const htmlFigureFieldVersionPaths = (doc: Doc): string[] => htmlFigureFieldVersionFindings(doc).map((finding) => finding.at);

/** The `figure-matrix` findings of a v20 draft (version 2.62), in diagram and row order: one at a row's `cells` where it holds a number of
 * cells other than the matrix's number of columns, computed only where neither the `columns` list nor that `cells` list has a schema
 * finding (`schemaPaths`). */
export function htmlFigureFindings(doc: Doc, schemaPaths: ReadonlySet<string>): CheckFinding[] {
  const out: CheckFinding[] = [];
  for (const { diagram, i } of htmlFigureDiagrams(doc)) {
    if (diagram['kind'] !== 'matrix' || !Array.isArray(diagram['columns']) || schemaPaths.has(`$.diagrams[${i}].columns`)) continue;
    const columns = diagram['columns'].length;
    const name = containmentName(diagram, i);
    list(diagram['rows']).forEach((row, j) => {
      const at = `$.diagrams[${i}].rows[${j}].cells`;
      if (!isRecord(row) || !Array.isArray(row['cells']) || schemaPaths.has(at) || row['cells'].length === columns) return;
      out.push({ kind: 'figure-matrix', at, detail: `${name}: a row holds one cell for each column; this row holds ${row['cells'].length} cells and the matrix ${columns} columns` });
    });
  }
  return out;
}
