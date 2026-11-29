import { handle, checkShape } from '@syzygy/polaris-generation-core/live';
import { isRecord } from '@syzygy/support';
import type { CheckFinding } from './check-model.js';
import { HERO_REGIONS_FIELD, LOCAL_DRAFT_SCHEMA_VERSIONS, LOCAL_DRAFT_SCHEMA_VERSION_V19, hasHeroForm, hasHeroRegionForm } from './draft-schema.js';
import { GRAPH_KINDS, drawnIdentities } from './walk.js';

/** The hero regions of a schema-v19 draft (REQ-polaris-generation-034 version 2.59, syzygy-3efd.61).
 *
 * The figure form of `hero` may carry `regions`, each tying one node the hero draws, by its identity, to the Pole whose pages explain it, by
 * the Pole's label. A region is presentation, as a walk is: check reads it here alone, after every other finding, and hands every other
 * reader the draft without it (`withoutHeroRegions`), so no record, count, ledger, packet or machine view moves for it; the render reads it
 * once more (`heroRegionsAt`) to link the hero's boxes and list items to the Poles. */

type Doc = Readonly<Record<string, unknown>>;
const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);

/** A list of one to fifty regions. */
export const HERO_REGION_BOUNDS = Object.freeze([1, 50] as const);

export const HERO_REGION_DETAIL = Object.freeze({
  malformed: '`hero.regions` is a list of 1 to 50 {"element", "pole"}',
  element: (k: number, id: string): string => `\`hero.regions[${k}].element\` names no element drawn in ${id}`,
  repeated: (element: string): string => `${element}: a second region for this element`,
  pole: (k: number): string => `\`hero.regions[${k}].pole\` names no Pole of this draft`,
  poles: (k: number): string => `\`hero.regions[${k}].pole\` names more than one Pole`,
  fieldVersion: `\`hero.${HERO_REGIONS_FIELD}\` needs draft schema ${LOCAL_DRAFT_SCHEMA_VERSION_V19}`,
});

/** A record carrying exactly the members named. */
const exactly = (value: unknown, members: readonly string[]): value is Doc =>
  isRecord(value) && Object.keys(value).length === members.length && members.every((member) => Object.hasOwn(value, member));

/** The hero of the figure form carrying `regions`: one with `figure` and `regions` and no `omitted`, any further member left to the
 * `hero` finding of version 2.20. */
function regionHero(doc: Doc): Doc | undefined {
  const hero = doc['hero'];
  return isRecord(hero) && Object.hasOwn(hero, 'figure') && Object.hasOwn(hero, HERO_REGIONS_FIELD) && !Object.hasOwn(hero, 'omitted') ? hero : undefined;
}

const withoutMember = (doc: Doc, hero: Doc): Doc =>
  ({ ...doc, hero: Object.fromEntries(Object.entries(hero).filter(([key]) => key !== HERO_REGIONS_FIELD)) });

/** A v19 draft without its hero's `regions`, which every reader but this module's findings and the render's links is handed; any other
 * draft unchanged, so the member in it stays one the hero findings read (and report as field-version). */
export function withoutHeroRegions<T>(doc: T): T {
  if (!isRecord(doc) || !hasHeroRegionForm(doc['schemaVersion'])) return doc;
  const hero = regionHero(doc);
  return hero === undefined ? doc : withoutMember(doc, hero) as T;
}

/** A v10 to v18 draft whose hero's members are exactly `figure` and `regions`: the `field-version` finding at `$.hero.regions`, which
 * stands in place of the `hero` finding at `$.hero` for that member, and the draft without it, which the other hero findings read. A hero
 * of any other shape keeps the `hero` finding of version 2.20 and takes none (review R-HEROPOLES-SPEC-1 note 11); so do a v19 draft, a
 * draft before v10 and one of an unknown version. */
export function heroRegionFieldVersion(doc: Doc): { readonly findings: readonly CheckFinding[]; readonly doc: Doc } {
  const version = doc['schemaVersion'];
  const hero = regionHero(doc);
  if (hero === undefined || !exactly(hero, ['figure', HERO_REGIONS_FIELD]) || hasHeroRegionForm(version) || !hasHeroForm(version) || !LOCAL_DRAFT_SCHEMA_VERSIONS.some((known) => known === version)) {
    return { findings: [], doc };
  }
  return { findings: [{ kind: 'field-version', at: `$.hero.${HERO_REGIONS_FIELD}`, detail: HERO_REGION_DETAIL.fieldVersion }], doc: withoutMember(doc, hero) };
}

interface Region { readonly element: string; readonly pole: string }

/** The regions read in their one well-formed shape, or undefined. */
function wellFormed(regions: unknown): readonly Region[] | undefined {
  if (!Array.isArray(regions) || regions.length < HERO_REGION_BOUNDS[0] || regions.length > HERO_REGION_BOUNDS[1]) return undefined;
  const read: Region[] = [];
  for (const region of regions as readonly unknown[]) {
    if (!exactly(region, ['element', 'pole']) || typeof region['element'] !== 'string' || typeof region['pole'] !== 'string') return undefined;
    read.push({ element: region['element'], pole: region['pole'] });
  }
  return read;
}

/** How many of the draft's Poles carry each label. */
function poleCounts(doc: Doc): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const pole of list(doc['poles'])) {
    if (isRecord(pole) && typeof pole['label'] === 'string') counts.set(pole['label'], (counts.get(pole['label']) ?? 0) + 1);
  }
  return counts;
}

/** The hero's diagram where `figure` names a diagram of the draft of one of the six graph kinds; otherwise undefined. */
function graphHero(doc: Doc, hero: Doc): Doc | undefined {
  const figure = hero['figure'];
  if (typeof figure !== 'string') return undefined;
  const diagram = list(doc['diagrams']).find((entry): entry is Doc => isRecord(entry) && entry['id'] === figure);
  return diagram !== undefined && GRAPH_KINDS.has(diagram['kind']) ? diagram : undefined;
}

/** A draft identity in a detail (version 2.56): the value where it is a handle, else the path of the member holding it. */
const named = (value: string, at: string): string => (checkShape({ root: handle, defs: {} }, value).length === 0 ? value : `\`${at}\``);

/** The region findings of a v19 draft (version 2.59), reported after every finding version 2.58 reports: a malformed list once, at
 * `$.hero.regions`; otherwise each region in order, its element findings (where the hero is a graph diagram of the draft), then its Pole
 * findings. No detail quotes a Pole label. */
export function heroRegionFindings(doc: Doc): CheckFinding[] {
  if (!hasHeroRegionForm(doc['schemaVersion'])) return [];
  const hero = regionHero(doc);
  if (hero === undefined) return [];
  const at = `$.hero.${HERO_REGIONS_FIELD}`;
  const regions = wellFormed(hero[HERO_REGIONS_FIELD]);
  if (regions === undefined) return [{ kind: 'hero', at, detail: HERO_REGION_DETAIL.malformed }];
  const diagram = graphHero(doc, hero);
  const drawn = diagram === undefined ? undefined : drawnIdentities(doc, diagram);
  const counts = poleCounts(doc);
  const seen = new Set<string>();
  const out: CheckFinding[] = [];
  regions.forEach((region, k) => {
    const elementAt = `${at}[${k}].element`;
    if (drawn !== undefined) {
      if (!drawn.has(region.element)) out.push({ kind: 'unresolved-reference', at: elementAt, detail: HERO_REGION_DETAIL.element(k, diagram!['id'] as string) });
      else if (seen.has(region.element)) out.push({ kind: 'hero', at: elementAt, detail: HERO_REGION_DETAIL.repeated(named(region.element, `hero.regions[${k}].element`)) });
      seen.add(region.element);
    }
    const count = counts.get(region.pole) ?? 0;
    if (count === 0) out.push({ kind: 'unresolved-reference', at: `${at}[${k}].pole`, detail: HERO_REGION_DETAIL.pole(k) });
    else if (count > 1) out.push({ kind: 'hero', at: `${at}[${k}].pole`, detail: HERO_REGION_DETAIL.poles(k) });
  });
  return out;
}

/** A v19 draft's hero regions at a render (version 2.59): each region's element and the index, in the draft's list of Poles, of the one
 * Pole it names. The draft passed check, so every region resolves; a region that does not is left out, so it renders nowhere. Empty for
 * any other draft. */
export function heroRegionsAt(doc: Doc): ReadonlyMap<string, number> {
  const out = new Map<string, number>();
  if (!hasHeroRegionForm(doc['schemaVersion'])) return out;
  const hero = regionHero(doc);
  const regions = hero === undefined ? undefined : wellFormed(hero[HERO_REGIONS_FIELD]);
  if (regions === undefined) return out;
  const poles = list(doc['poles']);
  for (const region of regions) {
    const indices = poles.flatMap((pole, index) => (isRecord(pole) && pole['label'] === region.pole ? [index] : []));
    if (indices.length === 1 && !out.has(region.element)) out.set(region.element, indices[0]!);
  }
  return out;
}
