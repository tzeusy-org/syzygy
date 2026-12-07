import { isRecord } from '@syzygy/support';
import { list, text } from './check-model.js';
import { pillarCitationAdmitted, pillarRows, pillarTextAdmitted } from './pillar-check.js';
import { PILLARS, PILLARS_FIELD } from './pillars.js';
import type { PacketSpan } from './review-model.js';
import type { DossierScreen } from './screen.js';

type Draft = Readonly<Record<string, unknown>>;
const safeIds = new Set<string>(PILLARS.map(({ id }) => id));
export const APPLICABILITY_UNRESOLVED = 'Applicability evidence is unresolved';
export const PILLAR_REASON_WITHHELD = 'Reason withheld';

function withheldReason(id: string): Draft {
  return { id, label: 'inferred', basis: 'source', text: APPLICABILITY_UNRESOLVED, citations: [], quotations: [] };
}

/** Copy only screened pillar inputs into the packet view, before it selects cited spans. */
export function screenedPillarDraft(doc: Draft, screen: DossierScreen):
    { readonly doc: Draft; readonly withheld: Set<string> } | null {
  const rows = pillarRows(doc);
  const withheld = new Set<string>();
  if (rows.length === 0) return { doc, withheld };
  const screened: Draft[] = [];
  for (const { value } of rows) {
    const id = value['id'];
    if (!pillarTextAdmitted(id, screen) || !safeIds.has(id)) return null;
    const reason = value['notApplicable'];
    if (isRecord(reason)) {
      const claimId = reason['id'];
      if (!pillarTextAdmitted(claimId, screen)) return null;
      const citations = list(reason['citations']).filter(isRecord).filter(citation => pillarCitationAdmitted(citation, screen));
      const quotations = list(reason['quotations']);
      const citationIds = new Set(citations.map(citation => citation['id']));
      if (!pillarTextAdmitted(reason['text'], screen) || citations.length === 0 || quotations.some(quote => !citationIds.has(quote))) {
        withheld.add(claimId);
        screened.push({ id, notApplicable: withheldReason(claimId) });
      } else {
        screened.push({ id, notApplicable: { ...reason, citations } });
      }
    } else if (Array.isArray(value['covered'])) {
      screened.push({ id, covered: value['covered'].filter(target => pillarTextAdmitted(target, screen)) });
    } else {
      screened.push({ id, unknown: pillarTextAdmitted(value['unknown'], screen) ? value['unknown'] : PILLAR_REASON_WITHHELD });
    }
  }
  return { doc: { ...doc, [PILLARS_FIELD]: screened }, withheld };
}

type AdmittedSpan = Extract<PacketSpan, { readonly outcome: 'admitted' }>;

function spanCitations(spans: readonly PacketSpan[]): Map<string, AdmittedSpan> {
  const byCitation = new Map<string, AdmittedSpan>();
  for (const span of spans) {
    if (span.outcome !== 'admitted') continue;
    for (const cited of span.citedBy) if (cited.subject === 'draft') byCitation.set(cited.citationId, span);
  }
  return byCitation;
}

/** Keep the ordinary block denominator even when this reason or its supporting spans cannot leave. */
export function admittedPillarDraft(doc: Draft, spans: readonly PacketSpan[], withheld: Set<string>): Draft {
  const rows = pillarRows(doc);
  if (rows.length === 0) return doc;
  const byCitation = spanCitations(spans);
  return { ...doc, [PILLARS_FIELD]: rows.map(({ value }) => {
    const reason = value['notApplicable'];
    if (!isRecord(reason)) return value;
    const id = text(reason['id'])!;
    const citations = list(reason['citations']).filter(isRecord).filter(citation => byCitation.has(text(citation['id'])!));
    if (citations.length === 0 || list(reason['quotations']).some(quoted => typeof quoted !== 'string' || !byCitation.has(quoted))) {
      withheld.add(id);
      return { id: value['id'], notApplicable: withheldReason(id) };
    }
    return { id: value['id'], notApplicable: { ...reason, citations } };
  }) };
}

export interface ReviewedPillarCitation {
  readonly citationId: string;
  readonly spanId: string;
  readonly path: string;
  readonly startLine: number;
  readonly endLine: number;
  readonly objectId: string;
}

export interface PillarSupport {
  readonly pinned: string;
  readonly blocks: ReadonlyMap<string, readonly ReviewedPillarCitation[]>;
}

/** Find supporting spans the counted review names and the same claim itself cites.
 * For changed-blocks verdicts, freshly reviewed rows are matched against the packet's actual `spans` (whose `span-N` ids the
 * reviewer named), while validly carried rows consume `carriedSupport` verified back to their originating freshly reviewed verdict. */
export function pillarSupportOf(
  doc: Draft,
  spans: readonly PacketSpan[],
  verdict: Draft,
  pinned: string,
  carriedSupport?: ReadonlyMap<string, readonly ReviewedPillarCitation[]>,
): PillarSupport {
  const byCitation = spanCitations(spans);
  const supportedRows = new Map(
    list(verdict['blockSupport'])
      .filter(isRecord)
      .filter(row => row['verdict'] === 'supported')
      .map(row => [row['blockId'], row] as const),
  );
  const blocks = new Map<string, ReviewedPillarCitation[]>();
  for (const { value } of pillarRows(doc)) {
    const reason = value['notApplicable'];
    const id = isRecord(reason) ? text(reason['id']) : undefined;
    if (!isRecord(reason) || id === undefined) continue;
    const row = supportedRows.get(id);
    if (row === undefined) continue;
    if (Object.hasOwn(row, 'carried')) {
      const carried = carriedSupport?.get(id);
      if (carried === undefined || carried.length === 0) continue;
      const own = list(reason['citations']).filter(isRecord).flatMap(citation => {
        const citationId = text(citation['id']);
        if (citationId === undefined) return [];
        const matched = carried.find(c => c.citationId === citationId
          && c.path === citation['path'] && c.startLine === citation['startLine'] && c.endLine === citation['endLine']);
        return matched === undefined ? [] : [matched];
      });
      if (own.length > 0) blocks.set(id, own);
      continue;
    }
    const named = new Set(list(row['spanIds']));
    const own = list(reason['citations']).filter(isRecord).flatMap(citation => {
      const citationId = text(citation['id']);
      const span = citationId === undefined ? undefined : byCitation.get(citationId);
      if (citationId === undefined || span === undefined || !named.has(span.id)
          || span.path !== citation['path'] || span.startLine !== citation['startLine'] || span.endLine !== citation['endLine']) return [];
      const { id: spanId, path, startLine, endLine, objectId } = span;
      return [{ citationId, spanId, path, startLine, endLine, objectId }];
    });
    if (own.length > 0) blocks.set(id, own);
  }
  return { pinned, blocks };
}
