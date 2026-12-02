import { handle, checkShape } from '@syzygy/polaris-generation-core/live';
import { isRecord } from '@syzygy/support';
import type { CheckFinding } from './check-model.js';
import { ANALOGY_KIND, EXAMPLE_FIELD, hasExampleForm } from './draft-schema.js';
import { isPremisePath } from './derive.js';
import { sectionPlacement } from './reading-ledger.js';

/** The running example and the analogy (REQ-polaris-generation-034 version 2.66, schema v22, syzygy-3efd.54). A v22 draft may name one
 * running example, `example`: a title and 2 to 12 steps, each the identity of a cited Inferred paragraph that a section's or subsection's
 * `paragraphs` holds directly, told forward through the pages, every page that holds a section carrying a step or declared passed by in
 * `passesBy`. The example is presentation: it carries no claim, enters no count, and renders as a ribbon of links (dossier-site.ts). An
 * analogy is a presentation element whose likeness is non-normative framing and whose limit is a cited Inferred claim saying where the
 * comparison stops holding. Both sets of findings read no blob, follow every finding of version 2.80, and precede 2.57's identity
 * screening, analogies first. */

type Doc = Readonly<Record<string, unknown>>;
const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);
/** A draft identity as version 2.56 lets a detail name it: the value where it is a handle, else the path that holds it. */
const named = (value: unknown, at: string): string => (typeof value === 'string' && checkShape({ root: handle, defs: {} }, value).length === 0 ? value : `\`${at}\``);
/** Whether a schema finding stands at `at` or below it. */
const schemaAtOrBelow = (schemaPaths: ReadonlySet<string>, at: string): boolean => {
  for (const path of schemaPaths) if (path === at || path.startsWith(`${at}.`) || path.startsWith(`${at}[`)) return true;
  return false;
};
/** Whether a block is labelled Inferred, rests on sources and cites at least one. */
const citedInferred = (block: unknown): boolean => isRecord(block) && block['label'] === 'inferred' && block['basis'] === 'source' && list(block['citations']).length > 0;

export const ANALOGY_DETAIL = Object.freeze({
  likeness: (id: string): string => `${id}: an analogy's likeness is non-normative framing`,
  limit: (id: string): string => `${id}: an analogy's limit is an Inferred claim that cites where the comparison stops holding`,
});
export const EXAMPLE_DETAIL = Object.freeze({
  unresolvedStep: (k: number): string => `\`example.steps[${k}]\` names no paragraph of a section`,
  repeated: (block: string): string => `${block}: a second step for this paragraph`,
  uncited: (block: string): string => `${block}: a step of the running example is an Inferred claim that cites its sources`,
  undrawn: (block: string): string => `${block}: a step's paragraph is drawn on a page`,
  order: (k: number): string => `\`example.steps[${k}]\`: the steps follow the pages' reading order`,
  unresolvedSection: (p: number): string => `\`example.passesBy[${p}].sectionId\` names no section`,
  passedUndrawn: (section: string): string => `${section}: a section passed by is on a page`,
  passedStepped: (section: string): string => `${section}: a page the example passes by holds none of its steps`,
  passedTwice: (section: string): string => `${section}: one entry for each page passed by`,
  coverage: (page: string): string => `${page}: every page that holds a section carries a step of the running example or is declared passed by`,
  premise: (block: string): string => `${block}: the premise, the running example's first step, cites a test, an example or a documentation file of the project`,
});

/** Each analogy of a draft and its path, in draft order: the sections' before the deep dives', each place's own `paragraphs` in order, a
 * section's subsections after its own paragraphs, and an analogy inside a collapsible section in its place among that section's `elements`. */
export function analogiesOf(doc: Doc): { readonly at: string; readonly analogy: Doc }[] {
  const out: { at: string; analogy: Doc }[] = [];
  const place = (paragraphs: unknown, at: string): void => list(paragraphs).forEach((entry, j) => {
    if (!isRecord(entry)) return;
    const entryAt = `${at}[${j}]`;
    if (entry['kind'] === ANALOGY_KIND) out.push({ at: entryAt, analogy: entry });
    else if (entry['kind'] === 'details') list(entry['elements']).forEach((inner, k) => { if (isRecord(inner) && inner['kind'] === ANALOGY_KIND) out.push({ at: `${entryAt}.elements[${k}]`, analogy: inner }); });
  });
  list(doc['sections']).forEach((section, i) => {
    if (!isRecord(section)) return;
    place(section['paragraphs'], `$.sections[${i}].paragraphs`);
    list(section['subsections']).forEach((subsection, s) => { if (isRecord(subsection)) place(subsection['paragraphs'], `$.sections[${i}].subsections[${s}].paragraphs`); });
  });
  list(doc['deepDives']).forEach((dive, i) => { if (isRecord(dive)) place(dive['paragraphs'], `$.deepDives[${i}].paragraphs`); });
  return out;
}

/** A v22 draft's `analogy` findings: for each analogy with no schema finding at or below it, one at its likeness where the likeness is not
 * non-normative, then one at its limit where the limit is not a cited Inferred claim resting on sources. */
export function analogyFindings(doc: Doc, schemaPaths: ReadonlySet<string>): CheckFinding[] {
  if (!hasExampleForm(doc['schemaVersion'])) return [];
  const out: CheckFinding[] = [];
  for (const { at, analogy } of analogiesOf(doc)) {
    if (schemaAtOrBelow(schemaPaths, at)) continue;
    const id = named(analogy['id'], `${at}.id`);
    if (!isRecord(analogy['likeness']) || analogy['likeness']['label'] !== 'non-normative') out.push({ kind: 'analogy', at: `${at}.likeness`, detail: ANALOGY_DETAIL.likeness(id) });
    if (!citedInferred(analogy['limit'])) out.push({ kind: 'analogy', at: `${at}.limit`, detail: ANALOGY_DETAIL.limit(id) });
  }
  return out;
}

/** The paragraphs a step may name: each claim block a section's own `paragraphs`, or one of its subsections' `paragraphs`, holds directly,
 * by identity, with the index of its section. Never a presentation element or a block inside one, an answer, a child, the introduction, a
 * deep dive's block, a route step or a hero's omission. The first holder of an identity is kept; a second is already a duplicate-id finding. */
function stepParagraphs(doc: Doc): ReadonlyMap<string, { readonly section: number; readonly block: Doc }> {
  const out = new Map<string, { section: number; block: Doc }>();
  const take = (paragraphs: unknown, section: number): void => {
    for (const entry of list(paragraphs)) {
      if (!isRecord(entry) || entry['kind'] !== undefined) continue;
      const id = text(entry['id']);
      if (id !== undefined && !out.has(id)) out.set(id, { section, block: entry });
    }
  };
  list(doc['sections']).forEach((section, i) => {
    if (!isRecord(section)) return;
    take(section['paragraphs'], i);
    for (const subsection of list(section['subsections'])) if (isRecord(subsection)) take(subsection['paragraphs'], i);
  });
  return out;
}

/** A page's place in the pages' reading order: the landing page, then each Pole's page by its number. */
const pageRank = (page: string): number => (page === 'index.html' ? 0 : Number(/^poles\/(\d+)\.html$/u.exec(page)?.[1] ?? Number.MAX_SAFE_INTEGER));

/** Where a v22 running example's steps and pass-by entries lie, from the draft alone: each step's page (none for a step that names no
 * step's paragraph or whose section is on no page), and each entry's page. The render reads it to draw the ribbon. */
export function examplePlacement(doc: Doc): { readonly steps: readonly { readonly block: string; readonly page: string | null }[]; readonly passedBy: readonly (string | null)[] } {
  const example = isRecord(doc[EXAMPLE_FIELD]) ? doc[EXAMPLE_FIELD] : {};
  const { sectionPage } = sectionPlacement(doc);
  const paragraphs = stepParagraphs(doc);
  const sectionIndex = (id: unknown): number => list(doc['sections']).findIndex((section) => isRecord(section) && typeof id === 'string' && section['id'] === id);
  return {
    steps: list(example['steps']).map((step) => {
      const found = typeof step === 'string' ? paragraphs.get(step) : undefined;
      return { block: text(step) ?? '', page: found === undefined ? null : sectionPage(found.section) };
    }),
    passedBy: list(example['passesBy']).map((entry) => {
      const i = isRecord(entry) ? sectionIndex(entry['sectionId']) : -1;
      return i < 0 ? null : sectionPage(i);
    }),
  };
}

/** A v22 draft's `example` findings, where it carries `example` and no schema finding stands at or below `$.example`: per step, in order,
 * an unresolved reference, or a repeated step, an uncited step and a step on no page; then each step, among those that drew none, whose page
 * comes before the page of the one before it; then per pass-by entry an unresolved section, or a section on no page, a page that holds a
 * step and a second entry for one page; last, where none of those was reported, each page that holds a produced section and neither a step
 * nor a section an entry names. */
export function exampleFindings(doc: Doc, schemaPaths: ReadonlySet<string>): CheckFinding[] {
  const example = doc[EXAMPLE_FIELD];
  if (!hasExampleForm(doc['schemaVersion']) || !isRecord(example) || schemaAtOrBelow(schemaPaths, `$.${EXAMPLE_FIELD}`)) return [];
  const out: CheckFinding[] = [];
  const { sectionPage } = sectionPlacement(doc);
  const sections = list(doc['sections']);
  const paragraphs = stepParagraphs(doc);
  const steps = list(example['steps']);
  const clean: { readonly k: number; readonly page: string }[] = [];
  const steppedPages = new Set<string>();
  steps.forEach((step, k) => {
    const at = `$.${EXAMPLE_FIELD}.steps[${k}]`;
    const found = typeof step === 'string' ? paragraphs.get(step) : undefined;
    if (found === undefined) { out.push({ kind: 'unresolved-reference', at, detail: EXAMPLE_DETAIL.unresolvedStep(k) }); return; }
    const block = named(step, at);
    const page = sectionPage(found.section);
    if (page !== null) steppedPages.add(page);
    const before = out.length;
    if (steps.slice(0, k).includes(step)) out.push({ kind: 'example', at, detail: EXAMPLE_DETAIL.repeated(block) });
    if (!citedInferred(found.block)) out.push({ kind: 'example', at, detail: EXAMPLE_DETAIL.uncited(block) });
    if (page === null) out.push({ kind: 'example', at, detail: EXAMPLE_DETAIL.undrawn(block) });
    if (out.length === before) clean.push({ k, page: page! });
  });
  for (let n = 1; n < clean.length; n++) {
    if (pageRank(clean[n]!.page) < pageRank(clean[n - 1]!.page)) out.push({ kind: 'example', at: `$.${EXAMPLE_FIELD}.steps[${clean[n]!.k}]`, detail: EXAMPLE_DETAIL.order(clean[n]!.k) });
  }
  const passedPages = new Set<string>();
  list(example['passesBy']).forEach((entry, p) => {
    const at = `$.${EXAMPLE_FIELD}.passesBy[${p}].sectionId`;
    const id = isRecord(entry) ? entry['sectionId'] : undefined;
    const i = sections.findIndex((section) => isRecord(section) && typeof id === 'string' && section['id'] === id);
    if (i < 0) { out.push({ kind: 'unresolved-reference', at, detail: EXAMPLE_DETAIL.unresolvedSection(p) }); return; }
    const section = named(id, at);
    const page = sectionPage(i);
    if (page === null) out.push({ kind: 'example', at, detail: EXAMPLE_DETAIL.passedUndrawn(section) });
    else {
      if (steppedPages.has(page)) out.push({ kind: 'example', at, detail: EXAMPLE_DETAIL.passedStepped(section) });
      if (passedPages.has(page)) out.push({ kind: 'example', at, detail: EXAMPLE_DETAIL.passedTwice(section) });
      passedPages.add(page);
    }
  });
  if (out.length > 0) return out;
  const holding = [...new Set(sections.map((_, i) => sectionPage(i)).filter((page): page is string => page !== null))].sort((a, b) => pageRank(a) - pageRank(b));
  for (const page of holding) if (!steppedPages.has(page) && !passedPages.has(page)) out.push({ kind: 'example', at: `$.${EXAMPLE_FIELD}.steps`, detail: EXAMPLE_DETAIL.coverage(page) });
  return out;
}

/** A v22 draft's premise finding (version 2.71, syzygy-3efd.55), check's alone: where it carries `example`, no schema finding stands at or
 * below `$.example`, and `steps[0]` names a step's paragraph that draws none of version 2.66's step findings (so it is a cited Inferred
 * paragraph resting on sources, on a page), one finding at `$.example.steps[0]` where none of that paragraph's citations names a premise
 * file (`isPremisePath`): one the structure record holds (`held`, from `premiseHeldPaths`) and classes a test, an example or a
 * documentation file. A citation with no string path, or a path the record leaves out, names none. The render's re-check never reports
 * it, so a stored draft that passed check still renders. */
export function premiseFindings(doc: Doc, schemaPaths: ReadonlySet<string>, held: ReadonlySet<string>): CheckFinding[] {
  const example = doc[EXAMPLE_FIELD];
  if (!hasExampleForm(doc['schemaVersion']) || !isRecord(example) || schemaAtOrBelow(schemaPaths, `$.${EXAMPLE_FIELD}`)) return [];
  const first = list(example['steps'])[0];
  const found = typeof first === 'string' ? stepParagraphs(doc).get(first) : undefined;
  if (found === undefined || !citedInferred(found.block) || sectionPlacement(doc).sectionPage(found.section) === null) return [];
  const paths = list(found.block['citations']).map((citation) => (isRecord(citation) ? citation['path'] : undefined));
  if (paths.some((cited) => typeof cited === 'string' && isPremisePath(cited, held))) return [];
  const at = `$.${EXAMPLE_FIELD}.steps[0]`;
  return [{ kind: 'example', at, detail: EXAMPLE_DETAIL.premise(named(first, at)) }];
}
