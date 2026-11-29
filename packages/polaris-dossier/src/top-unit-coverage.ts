import { isRecord } from '@syzygy/support';
import type { LocalPage, LocalPageGroup } from '@syzygy/polaris-generation-core/live';
import { collectCitations } from './check-derive.js';
import { list, text } from './check-model.js';
import { SALIENCE_RANK } from './derive-rules.js';
import type { Salience, SalienceTermState } from './salience.js';

/**
 * Top-unit coverage (REQ-polaris-generation-034 version 2.84, syzygy-5dhm.78, pursuit move R19 slice 2): which of the units the salience
 * ranking puts first the dossier's reading content cites. Rule `top-unit-coverage` version 1, pure: it reads the draft and a salience
 * ranking, never a blob, a model or the network.
 *
 * The top units are the first `TOP_UNIT_LIMIT` units of the ranking, in rank order (all of them where it ranks fewer). Each is in exactly
 * one state, decided in this order:
 * - `unknown`: the ranking measured none of its three terms (inbound, files and tests are all null), so it cannot say where the unit
 *   stands, and it is never counted covered (VIS-2);
 * - `covered`: some citation in the draft's reading content (`introduction`, `sections`, `diagrams`, `deepDives` and `taskRoutes`, a Pole
 *   citing through the sections it names) names a path under the unit;
 * - `declined`: the draft's `discovery` lists the unit's path among its `excluded` or `deferred` paths, with the author's reason;
 * - `uncovered`: none of these.
 *
 * Check tells the author each `uncovered` unit as advice (never a finding, the outcome, the exit code or the stored check record), so a
 * declined unit is not advised again; the render states the counts on the review page. Where the ranking is Unknown, so is the coverage,
 * with the reason, never a count of zero.
 */

export const TOP_UNIT_COVERAGE = Object.freeze({ id: 'top-unit-coverage', version: 1 } as const);

/** How many of the ranking's first units are the top units. */
export const TOP_UNIT_LIMIT = 10;

/** The parts of a draft whose citations cover a unit: what a reader is shown. The understanding record, the discovery account, the
 * clarifications, the open questions and the omission record are the author's ledger or questions, not coverage. */
const COVERING_PARTS = /^\$\.(?:introduction|sections|diagrams|deepDives|taskRoutes)(?:$|[.[])/u;

/** The discovery lists whose entry declines a unit, in the order they are read. */
const DECLINING_LISTS = ['excluded', 'deferred'] as const;

export type TopUnitState = 'covered' | 'declined' | 'uncovered' | 'unknown';

export interface TopUnit {
  readonly rank: number;
  readonly unit: string;
  readonly score: number;
  readonly state: TopUnitState;
  /** For a declined unit, the discovery list that declines it; null otherwise. */
  readonly declinedIn: (typeof DECLINING_LISTS)[number] | null;
}

export type TopUnitCoverage =
  | {
    readonly state: 'derived';
    readonly rule: typeof TOP_UNIT_COVERAGE;
    readonly ranking: { readonly rule: string; readonly ruleVersion: number };
    readonly limit: number;
    readonly units: readonly TopUnit[];
    readonly counts: { readonly top: number; readonly covered: number; readonly declined: number; readonly uncovered: number; readonly unknown: number };
    /** Top-level directories the structure did not list, so the ranking could not place them. */
    readonly unitsNotListed: number;
    /** The state of each of the ranking's three terms. */
    readonly terms: { readonly inbound: SalienceTermState; readonly files: SalienceTermState; readonly tests: SalienceTermState };
    /** Whether any of the ranking's terms is partial or Unknown, so a unit's place may be lower than its measure would give it. */
    readonly termsIncomplete: boolean;
  }
  | { readonly state: 'unknown'; readonly why: string };

/** The top-level unit a cited repository path lies under: its first segment, or null for a path at the root. */
const unitOf = (path: string): string | null => { const slash = path.indexOf('/'); return slash <= 0 ? null : path.slice(0, slash); };

/** Never throws: any failure to compute is the Unknown form with the error's name, so the coverage can fail no check and no render. */
export function topUnitCoverage(draft: unknown, salience: Salience): TopUnitCoverage {
  try { return decide(draft, salience); } catch (cause) {
    return { state: 'unknown', why: `the top-unit coverage could not be computed (${cause instanceof Error ? cause.name : 'unknown-error'})` };
  }
}

function decide(draft: unknown, salience: Salience): TopUnitCoverage {
  if (salience.state !== 'derived') return { state: 'unknown', why: `the salience ranking is Unknown (${salience.why})` };
  const doc: Readonly<Record<string, unknown>> = isRecord(draft) ? draft : {};
  const cited = new Set<string>();
  for (const citation of collectCitations(doc)) {
    if (!COVERING_PARTS.test(citation.at)) continue;
    const path = text(citation.value['path']);
    const unit = path === undefined ? null : unitOf(path);
    if (unit !== null) cited.add(unit);
  }
  const discovery = isRecord(doc['discovery']) ? doc['discovery'] : {};
  const declined = new Map<string, (typeof DECLINING_LISTS)[number]>();
  for (const name of DECLINING_LISTS) {
    for (const entry of list(discovery[name])) {
      const path = isRecord(entry) ? text(entry['path']) : undefined;
      const reason = isRecord(entry) ? text(entry['reason']) : undefined;
      // A decline names the unit itself, `name` or `name/`, and gives a reason.
      if (path === undefined || reason === undefined || reason.trim() === '') continue;
      const unit = path.endsWith('/') ? path.slice(0, -1) : path;
      if (!declined.has(unit)) declined.set(unit, name);
    }
  }
  const units: TopUnit[] = salience.units.slice(0, TOP_UNIT_LIMIT).map((row) => {
    const measured = row.inbound !== null || row.files !== null || row.tests !== null;
    const state: TopUnitState = !measured ? 'unknown' : cited.has(row.unit) ? 'covered' : declined.has(row.unit) ? 'declined' : 'uncovered';
    return { rank: row.rank, unit: row.unit, score: row.score, state, declinedIn: state === 'declined' ? declined.get(row.unit)! : null };
  });
  const count = (state: TopUnitState): number => units.filter((unit) => unit.state === state).length;
  const { terms } = salience;
  return {
    state: 'derived', rule: TOP_UNIT_COVERAGE, ranking: { rule: SALIENCE_RANK.id, ruleVersion: SALIENCE_RANK.version }, limit: TOP_UNIT_LIMIT, units,
    counts: { top: units.length, covered: count('covered'), declined: count('declined'), uncovered: count('uncovered'), unknown: count('unknown') },
    unitsNotListed: salience.unitsNotListed,
    terms: { inbound: terms.inbound.state, files: terms.files.state, tests: terms.tests.state },
    termsIncomplete: [terms.inbound.state, terms.files.state, terms.tests.state].some((state) => state !== 'complete'),
  };
}

/** Check's advice (version 2.84): each uncovered top unit, told to the author. */
export type TopUnitAdvice =
  | {
    readonly state: 'derived';
    readonly rule: typeof TOP_UNIT_COVERAGE;
    readonly note: string;
    readonly counts: Extract<TopUnitCoverage, { state: 'derived' }>['counts'];
    /** The state of each of the ranking's three terms, as check derived them, so the author sees which counts are floors or Unknown. */
    readonly terms: Extract<TopUnitCoverage, { state: 'derived' }>['terms'];
    readonly advisories: readonly { readonly unit: string; readonly rank: number; readonly detail: string }[];
    /** Top units the ranking measured no term of: neither covered nor advised. */
    readonly unknownUnits: readonly string[];
  }
  | { readonly state: 'unknown'; readonly why: string; readonly note: string };

const NOTE = `Advice: it sets no outcome and is not stored in the check record. The top units are the first ${TOP_UNIT_LIMIT} units of rule \`${SALIENCE_RANK.id}\` version ${SALIENCE_RANK.version}, ranked from what this check derived from the pinned tree; each listed is cited by no citation in the draft's introduction, sections, diagrams, deep dives or task routes, and its path is not among discovery's excluded or deferred paths with a reason that is not blank. The ranking is Inferred: a rank never says a unit matters, only where the formula puts it.`;
const UNKNOWN_NOTE = 'Advice: it sets no outcome and is not stored in the check record. Which top units the draft cites is Unknown at this check, never none.';

export function topUnitAdvice(draft: unknown, salience: Salience): TopUnitAdvice {
  const coverage = topUnitCoverage(draft, salience);
  if (coverage.state !== 'derived') return { state: 'unknown', why: coverage.why, note: UNKNOWN_NOTE };
  return {
    state: 'derived', rule: TOP_UNIT_COVERAGE, note: NOTE, counts: coverage.counts,
    terms: coverage.terms,
    advisories: coverage.units.filter((unit) => unit.state === 'uncovered').map((unit) => ({
      unit: unit.unit, rank: unit.rank,
      detail: `the unit \`${unit.unit}\`, rank ${unit.rank} of the salience ranking (score ${unit.score}), is cited nowhere in the dossier's reading content: where the dossier should explain it, cite a file under it; where it should not, list \`${unit.unit}\` among discovery's excluded paths with the reason`,
    })),
    unknownUnits: coverage.units.filter((unit) => unit.state === 'unknown').map((unit) => unit.unit),
  };
}

const STATE_WORDS: Readonly<Record<TopUnitState, string>> = {
  covered: 'cited by the reading content',
  declined: 'declined by the author',
  uncovered: 'cited nowhere in the reading content',
  unknown: 'Unknown: the ranking measured none of its terms',
};

/** The review page's group (version 2.84): the top-unit coverage as a count, one detail per top unit. Inferred, since the ranking is; an
 * Unknown ranking is an Unknown item with its reason, never a count of zero. */
export function topUnitCoverageGroup(coverage: TopUnitCoverage): LocalPageGroup {
  const heading = 'Coverage of the top-ranked units';
  const note = `By rule \`${TOP_UNIT_COVERAGE.id}\` version ${TOP_UNIT_COVERAGE.version}, over the first ${TOP_UNIT_LIMIT} units of the salience ranking on the salience reference page; Inferred, as the ranking is.`;
  if (coverage.state !== 'derived') {
    return { id: 'review-top-units', heading, note, empty: 'None.', items: [{ id: 'review/top-units/unknown', marking: 'unknown', unknownReason: 'missing-evidence', title: 'Top-unit coverage',
      text: `Which top-ranked units this dossier cites is Unknown at this render: ${coverage.why}.`, details: [], sourceIds: [] }] };
  }
  const { counts } = coverage;
  const of = counts.top === coverage.limit ? `the ${counts.top} top-ranked units` : `the ${counts.top} ranked ${counts.top === 1 ? 'unit' : 'units'}, fewer than ${coverage.limit},`;
  const text = `${counts.covered} of ${of} ${counts.covered === 1 ? 'is' : 'are'} cited by the dossier's reading content; ${counts.declined} declined by the author, ${counts.uncovered} cited nowhere, ${counts.unknown} Unknown.`;
  const details = [
    ...coverage.units.map((unit) => `${unit.rank}. ${unit.unit}: ${STATE_WORDS[unit.state]}${unit.declinedIn === null ? '' : `, among discovery's ${unit.declinedIn} paths`}`),
    ...(coverage.unitsNotListed > 0 ? [`${coverage.unitsNotListed} top-level ${coverage.unitsNotListed === 1 ? 'directory was' : 'directories were'} not listed, so the ranking could not place ${coverage.unitsNotListed === 1 ? 'it' : 'them'}`] : []),
    ...(coverage.termsIncomplete ? ['A term of the ranking is partial or Unknown here, so a unit may rank lower than its full measure would put it'] : []),
  ];
  return { id: 'review-top-units', heading, note, empty: 'None.', items: [{ id: 'review/top-units/count', marking: 'inferred', unknownReason: null, title: 'Top-unit coverage', text, details, sourceIds: [] }] };
}

/** The pages with the coverage group on the review page, after its fidelity group (version 2.84). */
export function withTopUnitCoverage(pages: readonly LocalPage[], coverage: TopUnitCoverage): readonly LocalPage[] {
  return pages.map((page) => (page.path !== 'review.html' ? page : {
    ...page, groups: page.groups.flatMap((group) => (group.id === 'review-fidelity' ? [group, topUnitCoverageGroup(coverage)] : [group])),
  }));
}
