import { isRecord } from '@syzygy/support';
import type { LocalPage, LocalPageGroup } from '@syzygy/polaris-generation-core/live';
import { collectCitations } from './check-derive.js';
import { list, text } from './check-model.js';
import type { TreeFacts } from './derive.js';
import { PAGE_TYPE_FIELD, QUESTION_KINDS, hasPageViewForm, type QuestionKind } from './draft-schema.js';
import { PILLARS_FIELD } from './pillars.js';
import { MAJOR_UNIT_LIMIT, MAJOR_UNIT_RULE, MAJOR_UNIT_SHARE, WHOLE_REPOSITORY, majorUnits } from './question-kinds.js';

/**
 * The structural floor per question kind (REQ-polaris-generation-034 version 2.110, syzygy-5dhm.132 part 2, pursuit 2026-11-21b move R29).
 *
 * The comprehension pilot's newest dossier answered 4 percent of the "where do I change this" questions and 29 percent of the structure
 * ones. This rule says, for each major unit of the repository (rule `major-unit` version 1: the whole repository, and each top-level
 * directory holding at least one twentieth of the listed files, at most eight), which of the six kinds of newcomer question some place of
 * the dossier's reading content answers, and names each kind no place answers as a coverage gap.
 *
 * Rule `question-kind-coverage` version 1 is structural and deterministic: it decides what a place answers from the schema's own kinds,
 * never from the place's words, and calls no model. A place is the introduction, a section, a claim block's presentation element, a deep
 * dive, a diagram or a task route; `PLACE_KINDS` below says, in one table, which kinds each kind of place answers. A place answers its
 * kinds for the whole repository, and for each major directory that one of the citations inside it names a path under. Unlike the
 * author-declared advice of version 2.32 (`question-kinds.ts`), it reads no `questionKinds` row, so the author's own report cannot fill
 * a gap.
 *
 * Report only: check states it on its report as `questionKindCoverageAdvice`, never as a finding, the outcome, the exit code or the stored
 * check record; the render states it on the review page. Where it cannot be decided (the pinned tree could not be listed, or the draft's
 * schema has no page types, so its sections carry no kind) it is Unknown with the reason, never six gaps and never zero. A kind a place
 * answers is Inferred: the place's kind says what the author set out to answer there, not that a reader learns it.
 */

export const QUESTION_KIND_COVERAGE = Object.freeze({ id: 'question-kind-coverage', version: 1 } as const);

/** Which kinds each kind of place answers. Each list is in `QUESTION_KINDS` order. */
export const PLACE_KINDS = Object.freeze({
  /** The overview's introduction, and the section the draft's `whySection` names. */
  introduction: Object.freeze(['purpose'] as const),
  whySection: Object.freeze(['purpose'] as const),
  /** A section by the pillar it covers (`pillars[].covered`), the operator-agent brief's thirteen. */
  pillar: Object.freeze({
    purpose: ['purpose', 'limits'], 'system-map': ['structure'], 'domain-model': ['structure'], 'lifecycles-and-flows': ['mechanism'],
    'feature-verticals': ['mechanism'], data: ['structure'], interfaces: ['structure'], 'runtime-and-operations': ['mechanism', 'limits'],
    'security-and-trust': ['limits'], 'performance-and-cost': ['limits'], 'engineering-quality': ['rationale'],
    'history-and-decisions': ['rationale'], 'how-to-change-it': ['change'],
  } as Readonly<Record<string, readonly QuestionKind[]>>),
  /** A section or deep dive by its `pageType`, the page-view table's types. */
  pageType: Object.freeze({
    'building-blocks': ['structure'], runtime: ['mechanism'], deployment: ['structure'], workflow: ['change'], alternatives: ['rationale'],
    narrative: [], 'performance-and-cost': ['limits'],
  } as Readonly<Record<string, readonly QuestionKind[]>>),
  /** A diagram by its `kind`; a diagram also answers what the section or deep dive it is homed on answers. */
  diagram: Object.freeze({
    containment: ['structure'], boundary: ['structure'], dependency: ['structure'], placement: ['structure'], record: ['structure'],
    stack: ['structure'], flow: ['mechanism'], sequence: ['mechanism'], swimlane: ['mechanism'], state: ['mechanism'],
    lifecycle: ['mechanism'], 'state-machine': ['mechanism'], matrix: ['rationale'], timeline: ['rationale'],
  } as Readonly<Record<string, readonly QuestionKind[]>>),
  /** A presentation element in a section's or deep dive's paragraphs by its `kind` (a callout by its tone); its page counts once, apart. */
  element: Object.freeze({ steps: ['mechanism'], code: ['mechanism'], 'callout:caution': ['limits'] } as Readonly<Record<string, readonly QuestionKind[]>>),
  /** A task route. */
  taskRoute: Object.freeze(['change'] as const),
});

export interface QuestionKindCoverageUnit {
  /** `.` for the whole repository, else a top-level directory's name as rule `top-level-unit` gives it. */
  readonly unit: string;
  readonly files: number;
  /** For each kind, in `QUESTION_KINDS` order, how many places answer it for this unit. */
  readonly places: Readonly<Record<QuestionKind, number>>;
  /** The kinds no place answers for this unit, in `QUESTION_KINDS` order: its coverage gaps. */
  readonly gaps: readonly QuestionKind[];
}

export type QuestionKindCoverage =
  | {
    readonly state: 'derived';
    readonly rule: typeof QUESTION_KIND_COVERAGE;
    readonly majorUnits: { readonly rule: typeof MAJOR_UNIT_RULE; readonly share: string; readonly limit: number; readonly unitsNotListed: number };
    readonly kinds: readonly QuestionKind[];
    readonly units: readonly QuestionKindCoverageUnit[];
    readonly label: 'Inferred';
  }
  | { readonly state: 'unknown'; readonly why: string };

interface Place { readonly at: string; readonly kinds: ReadonlySet<QuestionKind> }

/** A table's own row for a kind the draft names, never an inherited member (`constructor`, `__proto__`), so no draft value throws. */
const kindsOf = (table: Readonly<Record<string, readonly QuestionKind[]>>, key: unknown): readonly QuestionKind[] =>
  (typeof key === 'string' && Object.hasOwn(table, key) ? table[key]! : []);

const unitOf = (path: string): string | null => { const slash = path.indexOf('/'); return slash <= 0 ? null : path.slice(0, slash); };

/** Never throws: any failure to compute is the Unknown form with the error's name, so the coverage can fail no check and no render. `doc`
 * is the draft as written, whose sections carry `pageType`; `reading` is the draft as its reading content is read (a v12 or later draft's
 * views in their expansion), whose citations place the units. */
export function questionKindCoverage(doc: unknown, reading: unknown, facts: TreeFacts | undefined): QuestionKindCoverage {
  try { return decide(doc, reading, facts); } catch (cause) {
    return { state: 'unknown', why: `the question-kind coverage could not be computed (${cause instanceof Error ? cause.name : 'unknown-error'})` };
  }
}

function decide(draft: unknown, readingDraft: unknown, facts: TreeFacts | undefined): QuestionKindCoverage {
  const doc: Readonly<Record<string, unknown>> = isRecord(draft) ? draft : {};
  if (!hasPageViewForm(doc['schemaVersion'])) {
    return { state: 'unknown', why: 'this draft\'s schema has no page types, so its sections carry no kind to decide what they answer; page types are a member of draft schema polaris-dossier-local-draft-v24 and later' };
  }
  if (facts === undefined) return { state: 'unknown', why: 'the pinned tree could not be listed, so its major units are not known' };
  const reading: Readonly<Record<string, unknown>> = isRecord(readingDraft) ? readingDraft : doc;

  // A section's kinds: the pillars that name it as covered, its page type, and purpose where `whySection` names it.
  const byPillar = new Map<string, Set<QuestionKind>>();
  for (const pillar of list(doc[PILLARS_FIELD])) {
    if (!isRecord(pillar)) continue;
    const kinds = kindsOf(PLACE_KINDS.pillar, pillar['id']);
    for (const covered of list(pillar['covered'])) {
      const id = text(covered);
      if (id === undefined) continue;
      const set = byPillar.get(id) ?? new Set<QuestionKind>();
      for (const kind of kinds) set.add(kind);
      byPillar.set(id, set);
    }
  }
  const pageKinds = (page: unknown): readonly QuestionKind[] => (isRecord(page) ? kindsOf(PLACE_KINDS.pageType, page[PAGE_TYPE_FIELD]) : []);
  const why = text(doc['whySection']);
  const sectionKinds = new Map<string, Set<QuestionKind>>();
  const places: Place[] = [];
  const add = (at: string, kinds: Iterable<QuestionKind>): void => { const set = new Set(kinds); if (set.size > 0) places.push({ at, kinds: set }); };

  if (reading['introduction'] !== undefined) add('$.introduction', PLACE_KINDS.introduction);
  const pages = (field: 'sections' | 'deepDives'): void => list(doc[field]).forEach((page, i) => {
    if (!isRecord(page)) return;
    const id = text(page['id']);
    const kinds = new Set<QuestionKind>([...pageKinds(page)]);
    if (field === 'sections' && id !== undefined) {
      for (const kind of byPillar.get(id) ?? []) kinds.add(kind);
      if (id === why) for (const kind of PLACE_KINDS.whySection) kinds.add(kind);
      sectionKinds.set(id, kinds);
    }
    add(`$.${field}[${i}]`, kinds);
    const elements = (paragraphs: unknown, at: string): void => list(paragraphs).forEach((element, j) => {
      if (!isRecord(element)) return;
      const kind = text(element['kind']);
      const key = kind === 'callout' ? `callout:${text(element['tone']) ?? ''}` : kind ?? '';
      add(`${at}.paragraphs[${j}]`, kindsOf(PLACE_KINDS.element, key));
    });
    elements(page['paragraphs'], `$.${field}[${i}]`);
    list(page['subsections']).forEach((sub, k) => { if (isRecord(sub)) elements(sub['paragraphs'], `$.${field}[${i}].subsections[${k}]`); });
  });
  pages('sections');
  pages('deepDives');
  const deepDiveKinds = new Map(list(doc['deepDives']).flatMap((page) => (isRecord(page) && text(page['id']) !== undefined ? [[text(page['id'])!, pageKinds(page)] as const] : [])));
  list(reading['diagrams']).forEach((diagram, k) => {
    if (!isRecord(diagram)) return;
    const kinds = new Set<QuestionKind>(kindsOf(PLACE_KINDS.diagram, diagram['kind']));
    const home = isRecord(diagram['home']) ? diagram['home'] : {};
    const target = text(home['target']);
    if (target !== undefined) for (const kind of (home['kind'] === 'deep-dive' ? deepDiveKinds.get(target) : sectionKinds.get(target)) ?? []) kinds.add(kind);
    add(`$.diagrams[${k}]`, kinds);
  });
  list(reading['taskRoutes']).forEach((_route, k) => add(`$.taskRoutes[${k}]`, PLACE_KINDS.taskRoute));

  // Each place reaches the units its own citations name: a citation inside it, by the JSON path check gives every citation.
  const cited = collectCitations(reading).flatMap((citation) => {
    const path = text(citation.value['path']);
    const unit = path === undefined ? null : unitOf(path);
    return unit === null ? [] : [{ at: citation.at, unit }];
  });
  // Every place's path ends in `]` or is `$.introduction`, which no other member's name begins, so a plain prefix never reaches a sibling:
  // `$.sections[1]` is no prefix of `$.sections[10]`.
  const inside = (place: string, at: string): boolean => at.startsWith(place);
  const units = majorUnits(facts);
  const directories = new Set(units.slice(1).map((entry) => entry.unit));
  const tally = new Map(units.map((entry) => [entry.unit, new Map<QuestionKind, number>()]));
  for (const place of places) {
    const reached = new Set([WHOLE_REPOSITORY]);
    for (const citation of cited) if (directories.has(citation.unit) && inside(place.at, citation.at)) reached.add(citation.unit);
    for (const unit of reached) {
      const counts = tally.get(unit)!;
      for (const kind of place.kinds) counts.set(kind, (counts.get(kind) ?? 0) + 1);
    }
  }
  return {
    state: 'derived', rule: QUESTION_KIND_COVERAGE,
    majorUnits: { rule: MAJOR_UNIT_RULE, share: `1/${MAJOR_UNIT_SHARE}`, limit: MAJOR_UNIT_LIMIT, unitsNotListed: facts.unitsNotListed },
    kinds: QUESTION_KINDS,
    units: units.map(({ unit, files }) => {
      const counts = tally.get(unit)!;
      const placesOf = Object.fromEntries(QUESTION_KINDS.map((kind) => [kind, counts.get(kind) ?? 0])) as Record<QuestionKind, number>;
      return { unit, files, places: placesOf, gaps: QUESTION_KINDS.filter((kind) => placesOf[kind] === 0) };
    }),
    label: 'Inferred',
  };
}

/** Check's report member (version 2.110): the coverage with a note, never a finding. */
export type QuestionKindCoverageReport = QuestionKindCoverage & { readonly note: string };

export const QUESTION_KIND_COVERAGE_NOTE = `Report only: it sets no outcome and is not stored in the check record. By rule \`${QUESTION_KIND_COVERAGE.id}\` version ${QUESTION_KIND_COVERAGE.version}, for each major unit (the whole repository, and each top-level directory holding at least 1 in ${MAJOR_UNIT_SHARE} of the pinned tree's listed files, at most ${MAJOR_UNIT_LIMIT}, largest first), \`gaps\` lists the kinds of newcomer question (purpose, structure, mechanism, rationale, change: where to change something, limits) that no place of the draft's reading content answers. What a place answers is decided from the schema's own kinds alone: the introduction, the section \`whySection\` names, the pillars a section covers, a section's or deep dive's page type, a diagram's kind and home, a presentation element's kind or a callout's tone, a task route; never from its words and never from \`questionKinds\`. A place answers for a directory when a citation inside it names a path under that directory. Inferred: a place's kind says what the author set out to answer there, not that a reader learns it.`;

export const questionKindCoverageReport = (coverage: QuestionKindCoverage): QuestionKindCoverageReport => ({ ...coverage, note: QUESTION_KIND_COVERAGE_NOTE });

const unitWords = (unit: string): string => (unit === WHOLE_REPOSITORY ? 'the whole repository' : `${unit}/`);
const kindList = (kinds: readonly string[]): string => (kinds.length <= 1 ? kinds.join('') : `${kinds.slice(0, -1).join(', ')} and ${kinds[kinds.length - 1]}`);

/** The review page group's id, which the rendered review page carries as the section's `id` (the design criteria read it, version 2.112). */
export const QUESTION_KIND_GROUP_ID = 'review-question-kinds';

/** The review page's group (version 2.110): one Inferred item counting the gaps, one detail per major unit; an Unknown coverage is one
 * Unknown item with its reason, never a count of zero. */
export function questionKindCoverageGroup(coverage: QuestionKindCoverage): LocalPageGroup {
  const heading = 'Question kinds per major unit';
  const note = `By rule \`${QUESTION_KIND_COVERAGE.id}\` version ${QUESTION_KIND_COVERAGE.version}, over the whole repository and each top-level directory holding at least 1 in ${MAJOR_UNIT_SHARE} of the listed files (at most ${MAJOR_UNIT_LIMIT}); what a place answers is decided from the schema's kinds of place alone, never its words. Inferred.`;
  if (coverage.state !== 'derived') {
    return { id: QUESTION_KIND_GROUP_ID, heading, note, empty: 'None.', items: [{ id: 'review/question-kinds/unknown', marking: 'unknown', unknownReason: 'missing-evidence', title: 'Question-kind coverage',
      text: `Which kinds of newcomer question this dossier answers per major unit is Unknown at this render: ${coverage.why}.`, details: [], sourceIds: [] }] };
  }
  const pairs = coverage.units.length * coverage.kinds.length;
  const gaps = coverage.units.reduce((sum, unit) => sum + unit.gaps.length, 0);
  const text = `${pairs - gaps} of ${pairs} pairs of a major unit and a question kind are answered by some place of the reading content; ${gaps} ${gaps === 1 ? 'is a coverage gap' : 'are coverage gaps'}.`;
  const details = [
    ...coverage.units.map((unit) => `${unitWords(unit.unit)}: ${unit.gaps.length === 0 ? 'every kind answered' : `gaps: ${kindList(unit.gaps)}`}`),
    ...(coverage.majorUnits.unitsNotListed > 0 ? [`${coverage.majorUnits.unitsNotListed} top-level ${coverage.majorUnits.unitsNotListed === 1 ? 'directory was' : 'directories were'} not listed, so the major units may leave ${coverage.majorUnits.unitsNotListed === 1 ? 'it' : 'them'} out`] : []),
  ];
  return { id: QUESTION_KIND_GROUP_ID, heading, note, empty: 'None.', items: [{ id: 'review/question-kinds/count', marking: 'inferred', unknownReason: null, title: 'Question-kind coverage', text, details, sourceIds: [] }] };
}

/** The pages with the group on the review page, after the top-unit coverage group (version 2.110). */
export function withQuestionKindCoverage(pages: readonly LocalPage[], coverage: QuestionKindCoverage): readonly LocalPage[] {
  return pages.map((page) => (page.path !== 'review.html' ? page : {
    ...page, groups: page.groups.flatMap((group) => (group.id === 'review-top-units' ? [group, questionKindCoverageGroup(coverage)] : [group])),
  }));
}
