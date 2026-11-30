import { isRecord } from '@syzygy/support';
import { type CheckFinding, list } from './check-model.js';
import { isHandle } from './finding-names.js';
import { LOCAL_DRAFT_SCHEMA_VERSION_V23, LOCAL_DRAFT_SCHEMA_VERSIONS, STATE_KIND, STATE_MEMBERS, hasStateForm } from './draft-schema.js';

/** The state kind (REQ-polaris-generation-034 version 2.67, schema v23): the states something can be in and the transitions between them.
 * This module holds what check and review read of it apart from the sequence checks it shares (check-derive.ts): its diagrams, its elements
 * with their paths, and the `field-version` findings of an earlier draft. Pure; reads the draft alone. */

type Doc = Readonly<Record<string, unknown>>;

/** Each diagram of a v23 draft whose kind is `state` (records only), in draft order, with its index. None in any other version. */
export function stateDiagrams(doc: Doc): { readonly diagram: Doc; readonly i: number }[] {
  if (!hasStateForm(doc['schemaVersion'])) return [];
  return list(doc['diagrams']).flatMap((diagram, i) => (isRecord(diagram) && diagram['kind'] === STATE_KIND ? [{ diagram, i }] : []));
}

/** A state figure's states, then its transitions (records only), in draft order, each with its path and whether it is a transition. */
export function stateElementsOf(diagram: Doc, i: number): { readonly element: Doc; readonly at: string; readonly transition: boolean }[] {
  return STATE_MEMBERS.flatMap((member) => list(diagram[member]).flatMap((element, j) => (isRecord(element)
    ? [{ element, at: `$.diagrams[${i}].${member}[${j}]`, transition: member === 'transitions' }] : [])));
}

/** The `field-version` findings of a draft of a known schema before v23 (version 2.67): at a diagram's `kind` where it is `state`, then at
 * each of `states` and `transitions` it carries, in that order, each in place of the schema finding at that path. None in a v23 draft or
 * one of an unknown version. */
export function stateFieldVersionFindings(doc: Doc): CheckFinding[] {
  const version = doc['schemaVersion'];
  if (hasStateForm(version) || !LOCAL_DRAFT_SCHEMA_VERSIONS.some((known) => known === version)) return [];
  return list(doc['diagrams']).flatMap((diagram, i): CheckFinding[] => {
    if (!isRecord(diagram)) return [];
    // Named as check names a figure kind's diagram (`the diagram "run"`), as the requirement's own scenario writes it.
    const name = isHandle(diagram['id']) ? `the diagram ${JSON.stringify(diagram['id'])}` : `the diagram $.diagrams[${i}]`;
    return [
      ...(diagram['kind'] === STATE_KIND ? [{ kind: 'field-version' as const, at: `$.diagrams[${i}].kind`, detail: `${name}: the kind \`${STATE_KIND}\` needs draft schema ${LOCAL_DRAFT_SCHEMA_VERSION_V23}` }] : []),
      ...STATE_MEMBERS.flatMap((member) => (Object.hasOwn(diagram, member)
        ? [{ kind: 'field-version' as const, at: `$.diagrams[${i}].${member}`, detail: `${name}: \`${member}\` needs draft schema ${LOCAL_DRAFT_SCHEMA_VERSION_V23}` }] : [])),
    ];
  });
}

/** The paths of those findings, for the schema check to read as reported. */
export const stateFieldVersionPaths = (doc: Doc): string[] => stateFieldVersionFindings(doc).map((finding) => finding.at);
