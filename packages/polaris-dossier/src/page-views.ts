import { isRecord } from '@syzygy/support';
import { type CheckFinding, list } from './check-model.js';
import { LOCAL_DRAFT_SCHEMA_VERSION_V24, LOCAL_DRAFT_SCHEMA_VERSION_V30, hasChartForm, LOCAL_DRAFT_SCHEMA_VERSIONS, PAGE_TYPE_FIELD, QUESTION_FIELD, VIEW_OMITTED_FIELD, hasDeploymentViewForm, hasPageViewForm, hasIntroductionForm, INTRODUCED_IN_FIELD } from './draft-schema.js';
import { CHART_KINDS, isChartKind } from './chart-draft.js';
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
export const PERFORMANCE_AND_COST_VIEW = 'performance-and-cost';
export const PAGE_VIEW_TABLE_V3_ID = 'polaris-dossier-page-views-v3';
export const PAGE_VIEW_TABLE_V3: Readonly<Record<string, readonly string[]>> = Object.freeze({
  ...PAGE_VIEW_TABLE, [PERFORMANCE_AND_COST_VIEW]: CHART_KINDS,
});
const pageViewsOf = (version: unknown): Readonly<Record<string, readonly string[]>> => hasChartForm(version) ? PAGE_VIEW_TABLE_V3 : PAGE_VIEW_TABLE;
/** Page-view table v2 (version 2.77, syzygy-3efd.42): table v1, every row unchanged, with one entry more, the derived view on the
 * `deployment` row. Table v1 stays the table a v24 or v25 draft is read against; v2 is the table a v26 or v27 draft is read against. */
export const PAGE_VIEW_TABLE_V2_ID = 'polaris-dossier-page-views-v2';
/** The derived views of table v2, by page type: a view Syzygy draws itself, which is the row's view on a page that draws no figure of the
 * row's kinds wherever its state is `drawn`. Only the `deployment` row names one. */
export const PAGE_VIEW_DERIVED_V2: Readonly<Record<string, readonly string[]>> = Object.freeze({ deployment: Object.freeze(['deployment-view']) });
/** The table a draft of `version` is read against: v2 for v26 and v27, v1 for v24 and v25, none for any other version. */
export const pageViewTableOf = (version: unknown): string | null => (hasChartForm(version) ? PAGE_VIEW_TABLE_V3_ID : hasDeploymentViewForm(version) ? PAGE_VIEW_TABLE_V2_ID : hasPageViewForm(version) ? PAGE_VIEW_TABLE_ID : null);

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
  pageType: (place: string, chart = false) => `${place}: \`pageType\` is one of building-blocks, runtime, deployment, workflow, alternatives and narrative`,
  viewOmitted: (place: string) => `${place}: \`viewOmitted\` says, in 1 to 300 code points and not white space alone, why the page has no figure of its view`,
  missing: (place: string, type: string) => `${place}: page type ${type} owes a figure of kind ${kindsWords(PAGE_VIEW_TABLE_V3[type]!)}, produced and homed on it; draw one, or say why it has none in \`viewOmitted\``,
  drawn: (place: string) => `${place}: the page draws the view its type owes; remove \`viewOmitted\``,
  owesNone: (place: string) => `${place}: the page owes no view; remove \`viewOmitted\``,
  derived: (place: string) => `${place}: Syzygy draws the deployment view the repository declares on this page; remove \`viewOmitted\``,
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

/** The pages of a v24, v25, v26 or v27 draft that owe a view of `type`'s kinds and home no produced figure of them: each produced section a Pole lists
 * (or every produced section where the draft carries no `poles`) and each produced deep dive whose `pageType` is `type`, in draft order.
 * The pages that show the derived deployment view (version 2.77) are those of `deployment`; read before the scaffolding is removed. */
export function pagesOwingView(doc: Doc, type: string): { readonly kind: 'section' | 'deep-dive'; readonly id: string }[] {
  if (!hasPageViewForm(doc['schemaVersion'])) return [];
  const kinds = pageViewsOf(doc['schemaVersion'])[type] ?? [];
  const poles = doc['poles'];
  const listed = Array.isArray(poles) ? new Set(poles.flatMap((pole) => (isRecord(pole) ? list(pole['sections']) : []))) : undefined;
  const diagrams = list(doc['diagrams']).filter(isRecord);
  return pagesOf(doc).flatMap(({ page, home }) => {
    const id = page['id'];
    if (page[PAGE_TYPE_FIELD] !== type || typeof id !== 'string' || !produced(page) || (home === 'section' && listed !== undefined && !listed.has(id))) return [];
    const has = diagrams.some((diagram) => isRecord(diagram['home']) && diagram['home']['kind'] === home && diagram['home']['target'] === id
      && typeof diagram['kind'] === 'string' && kinds.includes(diagram['kind']) && produced(diagram));
    return has ? [] : [{ kind: home, id }];
  });
}

/** The pages of a v26 or v27 draft that show the deployment view (version 2.77, R42-CODE N7): its `deployment` pages that owe the view and carry no
 * `viewOmitted`. Check passes such a page only where its view is `drawn`, so each holds the figure, or, where the render's view is not
 * `drawn`, the sentence that says the render did not derive it; never nothing. A page with `viewOmitted` keeps its 2.74 notice alone. */
export function pagesShowingDeploymentView(doc: Doc): { readonly kind: 'section' | 'deep-dive'; readonly id: string }[] {
  const omitting = new Set(pagesOf(doc).filter(({ page }) => typeof page[VIEW_OMITTED_FIELD] === 'string').map(({ page, home }) => `${home} ${String(page['id'])}`));
  return pagesOwingView(doc, 'deployment').filter((page) => !omitting.has(`${page.kind} ${page.id}`));
}

/** The findings of a v24 draft, in the requirement's order: the `figure-question` findings in diagram order, then the `page-view` findings,
 * the sections' and then the deep dives', a page's at its `pageType` before its at its `viewOmitted`. A member that is not a string is the
 * schema check's and draws none of them. `prior` is every finding check reported before them: a page draws no missing-view finding where
 * a diagram that may be meant for it is malformed (review R-VIEWS-SPEC-1 note 7). A v26 or v27 draft's are read against table v2: `deploymentViewState`
 * is the state of the deployment view check derives from its own facts (version 2.77), read for a v26 or v27 draft alone. None in any other version. */
export function pageViewFindings(doc: Doc, prior: readonly CheckFinding[], deploymentViewState?: string): CheckFinding[] {
  if (!hasPageViewForm(doc['schemaVersion'])) return [];
  const views = pageViewsOf(doc['schemaVersion']);
  const diagrams = list(doc['diagrams']).flatMap((diagram, i) => (isRecord(diagram) ? [{ diagram, i }] : []));
  // Any diagram's `home` with a finding at or below it: the page it is meant for cannot be read, so no page is told to draw one.
  const homeUnread = diagrams.some(({ i }) => prior.some((finding) => atOrBelow(finding.at, `$.diagrams[${i}].home`)));
  // A diagram with a `schema` or `figure-kind` finding at or below it.
  const malformed = (i: number): boolean => prior.some((finding) => (finding.kind === 'schema' || finding.kind === 'figure-kind' || finding.kind === 'chart-structure') && atOrBelow(finding.at, `$.diagrams[${i}]`));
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
    if (type === PERFORMANCE_AND_COST_VIEW && !hasChartForm(doc['schemaVersion'])) continue;
    const typed = typeof type === 'string' && Object.hasOwn(views, type);
    if (!Object.hasOwn(page, PAGE_TYPE_FIELD) || (typeof type === 'string' && !typed)) {
      out.push({ kind: 'page-view', at: `${at}.${PAGE_TYPE_FIELD}`, detail: PAGE_VIEW_DETAIL.pageType(place, hasChartForm(doc['schemaVersion'])) });
    }
    const omits = Object.hasOwn(page, VIEW_OMITTED_FIELD);
    if (omits && typeof omitted === 'string' && !isBoundedText(omitted)) {
      out.push({ kind: 'page-view', at: `${at}.${VIEW_OMITTED_FIELD}`, detail: PAGE_VIEW_DETAIL.viewOmitted(place) });
      continue;
    }
    if (!typed || (omits && typeof omitted !== 'string')) continue;
    const kinds = views[type as string]!;
    const owes = kinds.length > 0 && produced(page) && (home !== 'section' || listed === undefined || listed.has(page['id']));
    const homedHere = diagrams.filter(({ diagram }) => {
      const target = isRecord(diagram['home']) ? diagram['home'] : undefined;
      return target !== undefined && target['kind'] === home && typeof page['id'] === 'string' && target['target'] === page['id'];
    });
    const has = owes && homedHere.some(({ diagram, i }) => typeof diagram['kind'] === 'string' && kinds.includes(diagram['kind'])
      && produced(diagram) && (!isChartKind(diagram['kind']) || !malformed(i)));
    const unread = homeUnread || homedHere.some(({ i }) => malformed(i));
    // A v26 or v27 draft (version 2.77): a page of a row naming a derived view, with no figure of its own, has its view where Syzygy draws it.
    const derived = owes && !has && hasDeploymentViewForm(doc['schemaVersion']) && (PAGE_VIEW_DERIVED_V2[type as string] ?? []).length > 0 && deploymentViewState === 'drawn';
    if (derived) { if (omits) out.push({ kind: 'page-view', at: `${at}.${VIEW_OMITTED_FIELD}`, detail: PAGE_VIEW_DETAIL.derived(place) }); }
    else if (owes && !has && !omits && !unread) out.push({ kind: 'page-view', at: `${at}.${PAGE_TYPE_FIELD}`, detail: PAGE_VIEW_DETAIL.missing(place, type as string) });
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
  if (!LOCAL_DRAFT_SCHEMA_VERSIONS.some((known) => known === version) || hasChartForm(version)) return [];
  if (hasPageViewForm(version)) {
    return pagesOf(doc).flatMap(({ page, at }): CheckFinding[] => page[PAGE_TYPE_FIELD] === PERFORMANCE_AND_COST_VIEW
      ? [{ kind: 'field-version', at: at + '.' + PAGE_TYPE_FIELD, detail: 'performance-and-cost needs draft schema ' + LOCAL_DRAFT_SCHEMA_VERSION_V30 }] : []);
  }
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
