import { isRecord } from '@syzygy/support';
import { type CheckFinding, list } from './check-model.js';
import { LOCAL_DRAFT_SCHEMA_VERSION_V24, LOCAL_DRAFT_SCHEMA_VERSIONS, PAGE_TYPE_FIELD, QUESTION_FIELD, VIEW_OMITTED_FIELD, hasPageViewForm, hasIntroductionForm, INTRODUCED_IN_FIELD } from './draft-schema.js';
import { handleOr, isHandle } from './finding-names.js';

/** A figure's question and a page's view (REQ-polaris-generation-034 version 2.74, schema v24, syzygy-3efd.41).
 *
 * Each diagram of a v24 draft carries `question`, the one question the figure answers, which the renderer prints in its caption. Each
 * section and deep dive carries `pageType`, one of the six types of page-view table `polaris-dossier-page-views-v1`, and may carry
 * `viewOmitted`, the author's reason that the page draws no figure of the view its type owes. Check reports their findings here, after
 * every earlier finding but the identity screening; `pageType` and `viewOmitted` are the author's scaffolding, and every other reader is
 * handed the draft without them (`withoutPageScaffolding`). Pure; reads the draft alone. */

type Doc = Readonly<Record<string, unknown>>;

/** The page-view table's identity. A change to its types, their kinds or its words is a new table version and a new requirement version. */
export const PAGE_VIEW_TABLE_ID = 'polaris-dossier-page-views-v1';
/** Each page type, in the table's order, with the figure kinds a figure of the view it owes may take; `narrative` owes none. */
export const PAGE_VIEW_TABLE: Readonly<Record<string, readonly string[]>> = Object.freeze({
  'building-blocks': Object.freeze(['containment', 'boundary', 'dependency']),
  runtime: Object.freeze(['flow', 'sequence', 'swimlane', 'state', 'lifecycle', 'state-machine']),
  deployment: Object.freeze(['placement']),
  workflow: Object.freeze(['sequence', 'swimlane']),
  alternatives: Object.freeze(['matrix']),
  narrative: Object.freeze([]),
});
const PAGE_TYPES: readonly string[] = Object.freeze(Object.keys(PAGE_VIEW_TABLE));

/** The bound a `question` and a `viewOmitted` take, a figure plan entry's `question` bound (version 2.33). */
const TEXT_LIMIT = 300;
/** White space as the requirement defines it: U+0009 to U+000D and U+0020, and no other code point. */
const isSpace = (ch: string): boolean => ch === ' ' || (ch >= '\t' && ch <= '\r');
/** A string of 1 to 300 code points, at least one of which is not white space. */
export const isBoundedText = (value: string): boolean => {
  const points = [...value];
  return points.length >= 1 && points.length <= TEXT_LIMIT && points.some((ch) => !isSpace(ch));
};

/** A list's kinds as the missing-view detail writes them: joined by `, `, with ` or ` before the last. */
const kindsWords = (kinds: readonly string[]): string => (kinds.length === 1 ? kinds[0]! : `${kinds.slice(0, -1).join(', ')} or ${kinds[kinds.length - 1]}`);

export const PAGE_VIEW_DETAIL = Object.freeze({
  question: (diagram: string) => `${diagram}: \`question\` is the one question the figure answers, 1 to 300 code points and not white space alone`,
  pageType: (place: string) => `${place}: \`pageType\` is one of building-blocks, runtime, deployment, workflow, alternatives and narrative`,
  viewOmitted: (place: string) => `${place}: \`viewOmitted\` says, in 1 to 300 code points and not white space alone, why the page has no figure of its view`,
  missing: (place: string, type: string) => `${place}: page type ${type} owes a figure of kind ${kindsWords(PAGE_VIEW_TABLE[type]!)}, produced and homed on it; draw one, or say why it has none in \`viewOmitted\``,
  drawn: (place: string) => `${place}: the page draws the view its type owes; remove \`viewOmitted\``,
  owesNone: (place: string) => `${place}: the page owes no view; remove \`viewOmitted\``,
});

/** A diagram as a finding names it (version 2.5): by its identity, or by its path where it has no well-formed one. */
const diagramName = (diagram: Doc, i: number): string => (isHandle(diagram['id']) ? `the diagram ${JSON.stringify(diagram['id'])}` : `the diagram $.diagrams[${i}]`);

/** Each section, then each deep dive (records only), with its path, the words naming it and the `home` kind a diagram on it names. */
function pagesOf(doc: Doc): { readonly page: Doc; readonly at: string; readonly place: string; readonly home: 'section' | 'deep-dive' }[] {
  const of = (member: 'sections' | 'deepDives', words: string, home: 'section' | 'deep-dive') => list(doc[member]).flatMap((page, i) => (isRecord(page)
    ? [{ page, at: `$.${member}[${i}]`, place: `${words} ${handleOr(page['id'], `$.${member}[${i}]`)}`, home }] : []));
  return [...of('sections', 'section', 'section'), ...of('deepDives', 'deep dive', 'deep-dive')];
}

const produced = (value: Doc): boolean => isRecord(value['disposition']) && value['disposition']['kind'] === 'produced';

/** Whether `at` is `path` or a path below it. */
const atOrBelow = (at: string, path: string): boolean => at === path || at.startsWith(`${path}.`) || at.startsWith(`${path}[`);

/** The findings of a v24 draft, in the requirement's order: the `figure-question` findings in diagram order, then the `page-view` findings,
 * the sections' and then the deep dives', a page's at its `pageType` before its at its `viewOmitted`. A member that is not a string is the
 * schema check's and draws none of them. `prior` is every finding check reported before them: a page draws no missing-view finding where
 * a diagram that may be meant for it is malformed (review R-VIEWS-SPEC-1 note 7). None in any other version. */
export function pageViewFindings(doc: Doc, prior: readonly CheckFinding[]): CheckFinding[] {
  if (!hasPageViewForm(doc['schemaVersion'])) return [];
  const diagrams = list(doc['diagrams']).flatMap((diagram, i) => (isRecord(diagram) ? [{ diagram, i }] : []));
  // Any diagram's `home` with a finding at or below it: the page it is meant for cannot be read, so no page is told to draw one.
  const homeUnread = diagrams.some(({ i }) => prior.some((finding) => atOrBelow(finding.at, `$.diagrams[${i}].home`)));
  // A diagram with a `schema` or `figure-kind` finding at or below it.
  const malformed = (i: number): boolean => prior.some((finding) => (finding.kind === 'schema' || finding.kind === 'figure-kind') && atOrBelow(finding.at, `$.diagrams[${i}]`));
  // In a draft carrying `poles`, a section no Pole lists renders on no page and owes no view (note 2).
  const poles = doc['poles'];
  const listed = Array.isArray(poles) ? new Set(poles.flatMap((pole) => (isRecord(pole) ? list(pole['sections']) : []))) : undefined;
  const out: CheckFinding[] = [];
  for (const { diagram, i } of diagrams) {
    const question = diagram[QUESTION_FIELD];
    if (!Object.hasOwn(diagram, QUESTION_FIELD) || (typeof question === 'string' && !isBoundedText(question))) {
      out.push({ kind: 'figure-question', at: `$.diagrams[${i}].${QUESTION_FIELD}`, detail: PAGE_VIEW_DETAIL.question(diagramName(diagram, i)) });
    }
  }
  for (const { page, at, place, home } of pagesOf(doc)) {
    const type = page[PAGE_TYPE_FIELD], omitted = page[VIEW_OMITTED_FIELD];
    const typed = typeof type === 'string' && PAGE_TYPES.includes(type);
    if (!Object.hasOwn(page, PAGE_TYPE_FIELD) || (typeof type === 'string' && !typed)) {
      out.push({ kind: 'page-view', at: `${at}.${PAGE_TYPE_FIELD}`, detail: PAGE_VIEW_DETAIL.pageType(place) });
    }
    const omits = Object.hasOwn(page, VIEW_OMITTED_FIELD);
    if (omits && typeof omitted === 'string' && !isBoundedText(omitted)) {
      out.push({ kind: 'page-view', at: `${at}.${VIEW_OMITTED_FIELD}`, detail: PAGE_VIEW_DETAIL.viewOmitted(place) });
      continue;
    }
    if (!typed || (omits && typeof omitted !== 'string')) continue;
    const kinds = PAGE_VIEW_TABLE[type as string]!;
    const owes = kinds.length > 0 && produced(page) && (home !== 'section' || listed === undefined || listed.has(page['id']));
    const homedHere = diagrams.filter(({ diagram }) => {
      const target = isRecord(diagram['home']) ? diagram['home'] : undefined;
      return target !== undefined && target['kind'] === home && typeof page['id'] === 'string' && target['target'] === page['id'];
    });
    const has = owes && homedHere.some(({ diagram }) => typeof diagram['kind'] === 'string' && kinds.includes(diagram['kind']) && produced(diagram));
    const unread = homeUnread || homedHere.some(({ i }) => malformed(i));
    if (owes && !has && !omits && !unread) out.push({ kind: 'page-view', at: `${at}.${PAGE_TYPE_FIELD}`, detail: PAGE_VIEW_DETAIL.missing(place, type as string) });
    else if (omits && has) out.push({ kind: 'page-view', at: `${at}.${VIEW_OMITTED_FIELD}`, detail: PAGE_VIEW_DETAIL.drawn(place) });
    else if (omits && !owes) out.push({ kind: 'page-view', at: `${at}.${VIEW_OMITTED_FIELD}`, detail: PAGE_VIEW_DETAIL.owesNone(place) });
  }
  return out;
}

/** A v24 draft without its pages' `pageType` and `viewOmitted` where each is a string, which every reader but check's own findings is
 * handed; a member that is not a string stays, for the schema check to report. A v27 draft also without each terminology item's
 * `introducedIn` where it is a string (version 2.78), which rule `term-order` alone reads. Any other draft unchanged. */
export function withoutPageScaffolding<T>(doc: T): T {
  if (!isRecord(doc) || !hasPageViewForm(doc['schemaVersion'])) return doc;
  const strip = (pages: unknown): unknown => (!Array.isArray(pages) ? pages : pages.map((page) => {
    if (!isRecord(page)) return page;
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(page)) if (!((key === PAGE_TYPE_FIELD || key === VIEW_OMITTED_FIELD) && typeof value === 'string')) out[key] = value;
    return out;
  }));
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(doc)) out[key] = key === 'sections' || key === 'deepDives' ? strip(value) : value;
  if (hasIntroductionForm(doc['schemaVersion']) && isRecord(doc['understanding']) && Array.isArray(doc['understanding']['terminology'])) {
    const terminology = doc['understanding']['terminology'].map((item: unknown) => {
      if (!isRecord(item) || typeof item[INTRODUCED_IN_FIELD] !== 'string') return item;
      const { [INTRODUCED_IN_FIELD]: _scaffolding, ...rest } = item;
      return rest;
    });
    out['understanding'] = { ...doc['understanding'], terminology };
  }
  return out as T;
}

/** The `field-version` findings of a draft of a known schema before v24 (version 2.74): at each diagram's `question`, in diagram order, then
 * at each section's and then each deep dive's `pageType` and `viewOmitted`, `pageType` first, each in place of the schema finding at that
 * path. None in a v24 draft or one of an unknown version. */
export function pageViewFieldVersionFindings(doc: Doc): CheckFinding[] {
  const version = doc['schemaVersion'];
  if (hasPageViewForm(version) || !LOCAL_DRAFT_SCHEMA_VERSIONS.some((known) => known === version)) return [];
  const needs = (name: string, member: string): string => `${name}: \`${member}\` needs draft schema ${LOCAL_DRAFT_SCHEMA_VERSION_V24}`;
  return [
    ...list(doc['diagrams']).flatMap((diagram, i): CheckFinding[] => (isRecord(diagram) && Object.hasOwn(diagram, QUESTION_FIELD)
      ? [{ kind: 'field-version', at: `$.diagrams[${i}].${QUESTION_FIELD}`, detail: needs(diagramName(diagram, i), QUESTION_FIELD) }] : [])),
    ...pagesOf(doc).flatMap(({ page, at, place }) => [PAGE_TYPE_FIELD, VIEW_OMITTED_FIELD].flatMap((member): CheckFinding[] => (Object.hasOwn(page, member)
      ? [{ kind: 'field-version', at: `${at}.${member}`, detail: needs(place, member) }] : []))),
  ];
}

/** The paths of those findings, for the schema check to read as reported. */
export const pageViewFieldVersionPaths = (doc: Doc): string[] => pageViewFieldVersionFindings(doc).map((finding) => finding.at);
