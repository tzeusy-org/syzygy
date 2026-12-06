import { secretOrUnder, setApartPath } from './derive.js';
import { ATLAS_CARDS, ATLAS_TRIGGER } from './derive-rules.js';
import { MANIFEST_RECOGNIZERS, type ManifestFacts } from './manifest-facts.js';
import type { SalienceStructure } from './salience.js';
import { deepReadPaths, type SizeEntry, type SizeMap } from './size-coverage.js';

/**
 * Atlas pages (REQ-polaris-generation-034 version 2.73, syzygy-3efd.48, pursuit Q10 slice 2): rule `atlas-trigger` version 1 decides
 * whether the tree takes atlas pages, and rule `atlas-cards` version 1 gives a card to each manifest unit no deep-read file belongs to.
 * Pure: the caller lists the tree, derives the size map and the manifest member and reads the stored import edges; nothing here reads a
 * blob, a size or a file body, calls a model or fetches anything.
 *
 * A manifest unit is a candidate of one of the four package recognizers, found by path alone in the tree listing, so neither the 250 files
 * a recognizer reads nor the 1,000 facts the member lists bounds the population (design D4). A unit a secret detector matches by path is
 * counted, in `leftOut` and in the trigger's count, and named nowhere (D6). A card holds no size, in either visibility.
 */

export const ATLAS_FORMAT = 'polaris-dossier-atlas/1';
export const ATLAS_INDEX_PATH = 'atlas/index.html';
export const ATLAS_ROOT_DOMAIN = 'Repository root';
export const ATLAS_UNLISTED_DOMAIN = 'Top-level directories not listed';

export type AtlasCondition = 'holds' | 'false' | 'undecided';
export interface AtlasTrigger { readonly words: string; readonly conditions: { readonly tier: AtlasCondition; readonly units: AtlasCondition; readonly manifest: AtlasCondition } }
export type AtlasNameState = 'declared' | 'unknown' | 'withheld';
export interface AtlasDomain { readonly domain: string; readonly cards: number; readonly cardsNotListed: number; readonly pages: readonly string[] }
export interface AtlasCard {
  readonly id: string; readonly domain: string; readonly page: string; readonly path: string; readonly rule: string;
  readonly name: string | null; readonly nameState: AtlasNameState; readonly dependents: number | null;
}
export interface AtlasReadInDepth { readonly path: string; readonly rule: string; readonly name: string | null; readonly nameState: AtlasNameState }
type Rules = readonly { readonly rule: string; readonly ruleVersion: number }[];

export type Atlas =
  | {
    readonly format: typeof ATLAS_FORMAT;
    readonly state: 'derived';
    readonly rules: Rules;
    readonly label: 'inferred';
    readonly trigger: AtlasTrigger;
    readonly split: 'derived' | 'unknown';
    readonly counts: { readonly units: number; readonly leftOut: number; readonly readInDepth: number | null; readonly cards: number; readonly namesUnknown: number; readonly namesWithheld: number };
    readonly domains: readonly AtlasDomain[];
    readonly cards: readonly AtlasCard[];
    readonly cardsNotListed: number;
    readonly readInDepth: readonly AtlasReadInDepth[];
    readonly readInDepthNotListed: number;
    readonly pages: readonly string[];
  }
  | { readonly format: typeof ATLAS_FORMAT; readonly state: 'not-triggered'; readonly rules: Rules; readonly trigger: AtlasTrigger }
  | { readonly format: typeof ATLAS_FORMAT; readonly state: 'unknown'; readonly rules: Rules; readonly trigger: AtlasTrigger | null; readonly why: string };

/** The stored import edges as the atlas reads them: the listed `edges` of the rendered revision's `importFacts` member and its `scanned`. */
export type AtlasImports = { readonly state: 'derived'; readonly edges: readonly { readonly from: string; readonly to: string }[]; readonly scanned: number } | { readonly state: 'unknown' };

export interface AtlasInputs {
  readonly sizeMap: SizeMap;
  readonly structure: SalienceStructure;
  /** The pinned tree's entries as the render lists them for its size map, or null where they could not be listed. */
  readonly entries: readonly SizeEntry[] | null;
  readonly screen: { readonly screenPath: (path: string) => unknown; readonly isSecretPath: (path: string) => boolean };
  /** The draft's discovery account's `inspected` paths, or null where the draft holds none that can be read. */
  readonly inspected: readonly string[] | null;
  readonly manifest: ManifestFacts;
  readonly imports: AtlasImports;
}

const RULES: Rules = [ATLAS_TRIGGER, ATLAS_CARDS].map(({ id, version }) => ({ rule: id, ruleVersion: version }));
const UNIT_RECOGNIZERS = MANIFEST_RECOGNIZERS.slice(0, 4);
const CANDIDATE_MODES: ReadonlySet<string> = new Set(['100644', '100755', '120000']);
const NPM_RULE = UNIT_RECOGNIZERS[0]!.rule.id;
const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export const atlasUnknown = (trigger: AtlasTrigger | null, why: string): Atlas => ({ format: ATLAS_FORMAT, state: 'unknown', rules: RULES, trigger, why });

/** Rule `atlas-trigger` version 1's three conditions, each with the reason it is undecided where it is. */
function weigh(sizeMap: SizeMap, manifestUnits: number | null): { trigger: AtlasTrigger; undecided: string[] } {
  const undecided: string[] = [];
  let tier: AtlasCondition, units: AtlasCondition;
  if (sizeMap.state !== 'derived') {
    tier = 'undecided'; units = 'undecided';
    undecided.push(`the tier condition is undecided (the size map is Unknown: ${sizeMap.why})`, 'the unit condition is undecided (the size map is Unknown)');
  } else {
    const { tier: t, floor } = sizeMap.tier;
    tier = t === 'atlas' ? 'holds' : t !== null && !floor ? 'false' : 'undecided';
    if (tier === 'undecided') undecided.push(t === null ? 'the tier condition is undecided (the size tier is Unknown)' : `the tier condition is undecided (the size tier is a floor, at least ${t})`);
    units = sizeMap.tier.units > ATLAS_TRIGGER.bound ? 'holds' : 'false';
  }
  const manifest: AtlasCondition = manifestUnits === null ? 'undecided' : manifestUnits > ATLAS_TRIGGER.bound ? 'holds' : 'false';
  if (manifest === 'undecided') undecided.push('the manifest condition is undecided (the pinned tree could not be listed)');
  return { trigger: { words: ATLAS_TRIGGER.words, conditions: { tier, units, manifest } }, undecided };
}

export interface ManifestUnit { readonly path: string; readonly rule: string; readonly leftOut: boolean; read: boolean }
type Unit = ManifestUnit;

/** The manifest units of the tree listing, in path order: every candidate of the four package recognizers that its rule does not set
 * apart, a candidate a secret detector matches by path or by a directory prefix among them (tested first, as the recognizer tests it). */
export function manifestUnits(entries: readonly Pick<SizeEntry, 'path' | 'mode'>[], isSecretPath: (path: string) => boolean): Unit[] {
  const units: Unit[] = [];
  for (const entry of entries) {
    if (!CANDIDATE_MODES.has(entry.mode)) continue;
    const recognizer = UNIT_RECOGNIZERS.find((r) => r.matches(entry.path));
    if (recognizer === undefined) continue;
    const leftOut = secretOrUnder(entry.path.split('/'), isSecretPath);
    if (!leftOut && recognizer.setsApart && setApartPath(entry.path)) continue;
    units.push({ path: entry.path, rule: recognizer.rule.id, leftOut, read: false });
  }
  return units.sort((a, b) => byCodeUnit(a.path, b.path));
}

const dirOf = (path: string): string => { const at = path.lastIndexOf('/'); return at < 0 ? '.' : path.slice(0, at); };

/** Marks each unit some deep-read file belongs to: the units whose directory is the longest that holds the file. */
function markRead(units: readonly Unit[], deepRead: readonly string[]): void {
  const byDir = new Map<string, Unit[]>();
  for (const unit of units) {
    const dir = dirOf(unit.path);
    const held = byDir.get(dir);
    if (held === undefined) byDir.set(dir, [unit]); else held.push(unit);
  }
  for (const file of deepRead) {
    const segments = file.split('/');
    for (let i = segments.length - 1; i >= 0; i--) {
      const held = byDir.get(i === 0 ? '.' : segments.slice(0, i).join('/'));
      if (held === undefined) continue;
      for (const unit of held) unit.read = true;
      break;
    }
  }
}

/** Each unit's name: the first listed `package` or `module` fact of its rule and path, in the member's fact order. */
function namesOf(manifest: ManifestFacts): Map<string, string> {
  const names = new Map<string, string>();
  if (manifest.state !== 'derived') return names;
  for (const fact of manifest.facts) {
    if (fact.fact !== 'package' && fact.fact !== 'module') continue;
    const key = `${fact.rule}\u0000${fact.path}`;
    const name = (fact as { readonly name?: unknown }).name;
    if (!names.has(key) && typeof name === 'string') names.set(key, name);
  }
  return names;
}

/** For each `package.json` path, the distinct other import units whose listed edges reach it; null where no import was read. */
function dependentsOf(imports: AtlasImports): Map<string, Set<string>> | null {
  if (imports.state !== 'derived' || imports.scanned === 0) return null;
  const into = new Map<string, Set<string>>();
  for (const edge of imports.edges) {
    if (edge.from === edge.to) continue;
    const from = into.get(edge.to);
    if (from === undefined) into.set(edge.to, new Set([edge.from])); else from.add(edge.from);
  }
  return into;
}

export function deriveAtlas(inputs: AtlasInputs): Atlas {
  try {
    return derive(inputs);
  } catch (cause) {
    return atlasUnknown(null, `the atlas could not be computed (${cause instanceof Error ? cause.name : 'unknown'})`);
  }
}

function derive({ sizeMap, structure, entries, screen, inspected, manifest, imports }: AtlasInputs): Atlas {
  const units = entries === null ? null : manifestUnits(entries, screen.isSecretPath);
  const { trigger, undecided } = weigh(sizeMap, units === null ? null : units.length);
  const { tier, units: unitCondition, manifest: manifestCondition } = trigger.conditions;
  const holds = tier === 'holds' || unitCondition === 'holds' || manifestCondition === 'holds';
  if (!holds && undecided.length === 0) return { format: ATLAS_FORMAT, state: 'not-triggered', rules: RULES, trigger };
  if (!holds) return atlasUnknown(trigger, undecided.join('; '));
  // A condition held with no listing (the size tier with the tree unlistable): no unit can be found, so the cards are not established.
  if (entries === null || units === null) return atlasUnknown(trigger, 'the pinned tree could not be listed, so no manifest unit can be found');

  const deepRead = deepReadPaths(entries, screen, inspected);
  if (deepRead !== null) markRead(units, deepRead);
  const names = namesOf(manifest);
  const dependents = dependentsOf(imports);
  const listedDirs = new Set(structure.state === 'derived' ? structure.facts.filter((f) => f.fact === 'top-level-unit').map((f) => f.path) : []);
  const domainOf = (path: string): string => {
    const at = path.indexOf('/');
    if (at < 0) return ATLAS_ROOT_DOMAIN;
    const top = path.slice(0, at);
    return listedDirs.has(top) ? `${top}/` : ATLAS_UNLISTED_DOMAIN;
  };
  const named = (unit: Unit): { name: string | null; nameState: AtlasNameState } => {
    const name = names.get(`${unit.rule}\u0000${unit.path}`);
    if (name === undefined) return { name: null, nameState: 'unknown' };
    return screen.isSecretPath(name) ? { name: null, nameState: 'withheld' } : { name, nameState: 'declared' };
  };

  let leftOut = 0, readCount = 0, namesUnknown = 0, namesWithheld = 0;
  const carded: { unit: Unit; domain: string }[] = [];
  const readUnits: Unit[] = [];
  for (const unit of units) {
    if (unit.leftOut) { leftOut++; continue; }
    if (deepRead !== null && unit.read) { readCount++; readUnits.push(unit); continue; }
    carded.push({ unit, domain: domainOf(unit.path) });
  }
  const rank = (domain: string): [number, string] => domain === ATLAS_ROOT_DOMAIN ? [0, ''] : domain === ATLAS_UNLISTED_DOMAIN ? [2, ''] : [1, domain];
  const domainOrder = [...new Set(carded.map((c) => c.domain))].sort((a, b) => {
    const [ra, sa] = rank(a), [rb, sb] = rank(b);
    return ra !== rb ? ra - rb : byCodeUnit(sa, sb);
  });
  const byDomain = new Map<string, Unit[]>(domainOrder.map((d) => [d, []]));
  for (const { unit, domain } of carded) byDomain.get(domain)!.push(unit);

  const cards: AtlasCard[] = [];
  const domains: AtlasDomain[] = [];
  const pages: string[] = [ATLAS_INDEX_PATH];
  domainOrder.forEach((domain, k) => {
    const held = byDomain.get(domain)!;
    const room = Math.max(0, ATLAS_CARDS.listed - cards.length);
    const listed = held.slice(0, room);
    const domainPages: string[] = [];
    listed.forEach((unit, i) => {
      const page = `atlas/${k + 1}-${Math.floor(i / ATLAS_CARDS.perPage) + 1}.html`;
      if (domainPages[domainPages.length - 1] !== page) { domainPages.push(page); pages.push(page); }
      const { name, nameState } = named(unit);
      const into = dependents?.get(unit.path);
      cards.push({
        id: `_atlas-${cards.length + 1}`, domain, page, path: unit.path, rule: unit.rule, name, nameState,
        dependents: unit.rule === NPM_RULE && dependents !== null ? (into === undefined ? 0 : into.size) : null,
      });
    });
    domains.push({ domain, cards: held.length, cardsNotListed: held.length - listed.length, pages: domainPages });
  });
  for (const { unit } of carded) {
    const { nameState } = named(unit);
    if (nameState === 'unknown') namesUnknown++;
    else if (nameState === 'withheld') namesWithheld++;
  }
  const readInDepth = readUnits.slice(0, ATLAS_CARDS.listed).map((unit) => ({ path: unit.path, rule: unit.rule, ...named(unit) }));
  return {
    format: ATLAS_FORMAT,
    state: 'derived',
    rules: RULES,
    label: 'inferred',
    trigger,
    split: deepRead === null ? 'unknown' : 'derived',
    counts: { units: units.length, leftOut, readInDepth: deepRead === null ? null : readCount, cards: carded.length, namesUnknown, namesWithheld },
    domains,
    cards,
    cardsNotListed: carded.length - cards.length,
    readInDepth,
    readInDepthNotListed: readUnits.length - readInDepth.length,
    pages,
  };
}
