import { isRecord } from '@syzygy/support';
import { line, list, text, type CheckFinding } from './check-model.js';
import { hasPillarForm, LOCAL_DRAFT_SCHEMA_VERSION_V28 } from './draft-schema.js';
import { PILLARS, PILLARS_FIELD, type PillarId } from './pillars.js';
import { sectionPlacement } from './reading-ledger.js';
import { secretPathOf, type DossierScreen, type ScreenLoad } from './screen.js';

type Draft = Readonly<Record<string, unknown>>;
type PillarRow = { readonly at: string; readonly value: Draft };
export const PILLAR_ROW_PATH = /^\$\.pillars\[\d+\]$/u;
export const PILLAR_REASON_PATH = /^\$\.pillars\[\d+\]\.notApplicable$/u;
const ids = new Set<string>(PILLARS.map(({ id }) => id));
const dispositions = ['covered', 'notApplicable', 'unknown'] as const;

export function pillarRows(doc: Draft): readonly PillarRow[] {
  if (!hasPillarForm(doc['schemaVersion'])) return [];
  return list(doc[PILLARS_FIELD]).flatMap((value, index) => isRecord(value) ? [{ at: `$.${PILLARS_FIELD}[${index}]`, value }] : []);
}

/** Assemble exactly the section routes the ordinary dossier can produce. */
export function pillarSections(doc: Draft): ReadonlyMap<string, { readonly index: number; readonly page: string | null }> {
  const { sectionPage } = sectionPlacement(doc);
  const sections = new Map<string, { index: number; page: string | null }>();
  list(doc['sections']).forEach((section, index) => {
    if (isRecord(section) && typeof section['id'] === 'string') sections.set(section['id'], { index, page: sectionPage(index) });
  });
  return sections;
}

export function pillarStructure(doc: Draft, add: (finding: CheckFinding) => void): void {
  if (!hasPillarForm(doc['schemaVersion'])) {
    if (Object.hasOwn(doc, PILLARS_FIELD)) add({ kind: 'field-version', at: `$.${PILLARS_FIELD}`, detail: `pillars needs draft schema ${LOCAL_DRAFT_SCHEMA_VERSION_V28}` });
    return;
  }
  const seen = new Set<string>();
  const sections = pillarSections(doc);
  for (const { at, value } of pillarRows(doc)) {
    const id = text(value['id']);
    if (id === undefined || !ids.has(id)) add({ kind: 'pillar-id', at: `${at}.id`, detail: 'name a registered pillar identity' });
    else {
      if (seen.has(id)) add({ kind: 'pillar-duplicate', at: `${at}.id`, detail: `account for ${id} once` });
      seen.add(id);
    }
    if (dispositions.filter(key => Object.hasOwn(value, key)).length !== 1) {
      add({ kind: 'pillar-disposition', at, detail: 'choose exactly one of covered, notApplicable and unknown' });
    }
    const named = new Set<string>();
    list(value['covered']).forEach((target, index) => {
      if (typeof target !== 'string') return;
      const atTarget = `${at}.covered[${index}]`;
      if (named.has(target)) add({ kind: 'pillar-section-duplicate', at: atTarget, detail: 'name each covered section once' });
      named.add(target);
      const section = sections.get(target);
      if (section === undefined) add({ kind: 'pillar-section', at: atTarget, detail: 'name a section in this draft' });
      else if (section.page === null) add({ kind: 'pillar-section-route', at: atTarget, detail: 'name a section that has a reading target' });
    });
  }
  for (const { id } of PILLARS) {
    if (!seen.has(id)) add({ kind: 'pillar-missing', at: `$.${PILLARS_FIELD}`, detail: `account for ${id}` });
  }
}

export interface PillarDepthAdvice {
  readonly id: PillarId;
  readonly sections: number;
  readonly paths: number;
}

export function pillarTextAdmitted(value: unknown, screen: DossierScreen): value is string {
  if (typeof value !== 'string') return false;
  try { return screen.screenBody(value) === undefined; } catch { return false; }
}

export function pillarCitationAdmitted(citation: Draft, screen: DossierScreen): boolean {
  const path = citation['path'];
  if (!pillarTextAdmitted(path, screen) || !pillarTextAdmitted(citation['id'], screen)) return false;
  try { return screen.screenPath(path) === undefined && !secretPathOf(screen)(path); } catch { return false; }
}

/** A citation path is also author-supplied text. A detector match at that boundary withholds the path across the draft's outputs. */
export function screenPillarCitationMetadata(doc: Draft, screen: DossierScreen): ScreenLoad {
  const withheld = new Set<string>();
  for (const { value } of pillarRows(doc)) {
    const reason = value['notApplicable'];
    if (!isRecord(reason)) continue;
    for (const citation of list(reason['citations'])) {
      const path = isRecord(citation) ? citation['path'] : undefined;
      if (typeof path !== 'string' || withheld.has(path)) continue;
      let outcome;
      try { outcome = screen.screenBody(path); }
      catch { return { ok: false, why: 'screening could not decide a pillar citation path' }; }
      if (outcome === 'secret-detector-match') withheld.add(path);
      else if (outcome !== undefined) return { ok: false, why: 'screening withheld a pillar citation path before intake' };
    }
  }
  if (withheld.size === 0) return { ok: true, screen };
  return { ok: true, screen: {
    ...screen,
    screenPath: (file) => {
      const outcome = screen.screenPath(file);
      return withheld.has(file) && outcome !== 'denied-path' ? 'secret-detector-match' : outcome;
    },
    screenBody: (body, file) => body === file && withheld.has(body) ? 'secret-detector-match' : screen.screenBody(body, file),
    screenTargetBody: (body, file) => withheld.has(file) ? { kind: 'excluded', outcome: 'secret-detector-match' } : screen.screenTargetBody(body, file),
    contentClass: (file) => withheld.has(file) ? undefined : screen.contentClass(file),
    stageOf: (file) => withheld.has(file) ? undefined : screen.stageOf(file),
  } };
}

type LocatedCitation = { readonly at: string; readonly value: Draft };

/** Group ordinary section citation paths after the caller establishes their own admission predicate. */
export function admittedSectionPaths(citations: readonly LocatedCitation[],
    admits: (citation: LocatedCitation, path: string, end: number) => boolean): ReadonlyMap<number, ReadonlySet<string>> {
  const supported = new Map<number, Set<string>>();
  for (const citation of citations) {
    const { at, value } = citation;
    const match = /^\$\.sections\[(\d+)\]\.(?:paragraphs|subsections)\[/u.exec(at);
    if (match === null) continue;
    const path = text(value['path']), start = line(value['startLine']), end = line(value['endLine']);
    if (path === undefined || start === undefined || end === undefined || end < start || !admits(citation, path, end)) continue;
    const section = Number(match[1]);
    let paths = supported.get(section);
    if (paths === undefined) { paths = new Set(); supported.set(section, paths); }
    paths.add(path);
  }
  return supported;
}

export function pillarDepthAdvice(doc: Draft, supported: ReadonlyMap<number, ReadonlySet<string>>): PillarDepthAdvice[] {
  const sections = pillarSections(doc);
  const targets = new Map(pillarRows(doc).map(({ value }) => [value['id'], new Set(list(value['covered']))]));
  const advice: PillarDepthAdvice[] = [];
  for (const { id } of PILLARS) {
    const paths = new Set<string>();
    let count = 0;
    for (const target of targets.get(id) ?? []) {
      const section = typeof target === 'string' ? sections.get(target) : undefined;
      if (section === undefined || section.page === null) continue;
      const admitted = supported.get(section.index);
      if (admitted === undefined) continue;
      count++;
      for (const path of admitted) paths.add(path);
    }
    if (count > 0 && (count < 2 || paths.size < 3)) advice.push({ id, sections: count, paths: paths.size });
  }
  return advice;
}
