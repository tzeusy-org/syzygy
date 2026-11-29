import { CENSUS_PATH_LIMIT } from './census.js';
import { generatedPath, secretOrUnder, vendoredPath } from './derive.js';
import { FIRST_PARTY_BYTES, SIZE_PARTITION, SIZE_TIER } from './derive-rules.js';
import type { SalienceStructure } from './salience.js';

/**
 * Size and coverage (REQ-polaris-generation-034 version 2.70, syzygy-3efd.47, pursuit Q10 slice 1): the pinned tree measured in first-party
 * bytes by rule `first-party-bytes` version 1, a size tier picked by rule `size-tier` version 1 and the first-party files divided into parts
 * by rule `size-partition` version 1. Pure: the caller lists the tree and reads the sizes this module asks for (`sizedPaths`), from the
 * object store's headers, no body read; nothing here reads a blob, calls a model or fetches anything.
 *
 * A blob's size is not secret-bearing (it is code structure and holds no body byte), but a private repository fails closed: only a
 * deep-read file, one the screen admits by path and the authoring session reports reading, is sized. `sizedPaths` leaves every other file
 * out, so its size is never read, and the member holds no figure from which one could be subtracted out (the total is the sum of the
 * bands, never a store-wide figure).
 */

export const SIZE_MAP_FORMAT = 'polaris-dossier-size-map/1';

export type SizeState = 'complete' | 'partial' | 'unknown';
export type SizeBand = 'deep-read' | 'derived-only' | 'withheld';
export type SizeTier = 'whole' | 'partitioned' | 'ranked' | 'atlas';

export interface BandFigure { readonly files: number | null; readonly bytes: number | null; readonly state: SizeState }
export interface SizePart { readonly part: string; readonly files: number; readonly bytes: number | null; readonly state: SizeState; readonly over: boolean }

export type SizeMap =
  | {
    readonly format: typeof SIZE_MAP_FORMAT;
    readonly state: 'derived';
    readonly rules: readonly { readonly rule: string; readonly ruleVersion: number }[];
    readonly label: 'inferred';
    readonly visibility: 'public' | 'private';
    readonly tierBounds: string;
    readonly files: number;
    readonly setApart: { readonly vendored: number; readonly generated: number; readonly links: number; readonly submodules: number };
    readonly total: { readonly bytes: number | null; readonly state: SizeState };
    readonly bands: { readonly 'deep-read': BandFigure; readonly 'derived-only': BandFigure; readonly withheld: BandFigure };
    readonly tier: { readonly tier: SizeTier | null; readonly floor: boolean; readonly units: number };
    readonly partBound: number;
    readonly parts: readonly SizePart[];
    readonly partsNotListed: number;
  }
  | { readonly format: typeof SIZE_MAP_FORMAT; readonly state: 'unknown'; readonly why: string };

/** A tree entry as the rules read it: its path, its mode and its object identifier. */
export interface SizeEntry { readonly path: string; readonly mode: string; readonly id: string }

/** The run's screen as the rules read it: the path decision, the path secret predicate the derived structure uses, and the visibility. */
export interface SizeScreen {
  readonly screenPath: (path: string) => unknown;
  readonly isSecretPath: (path: string) => boolean;
  readonly visibility: 'public' | 'private';
}

export interface SizeMapInputs {
  readonly structure: SalienceStructure;
  /** The pinned tree's non-tree entries, or null where they could not be listed. */
  readonly entries: readonly SizeEntry[] | null;
  /** Each sized path's size as the store's header records it; a path absent or null is Unknown. */
  readonly sizes: ReadonlyMap<string, number | null>;
  readonly screen: SizeScreen;
  /** The draft's discovery account's `inspected` paths, or null where the draft holds none that can be read. */
  readonly inspected: readonly string[] | null;
}

const REGULAR_MODES: ReadonlySet<string> = new Set(['100644', '100755']);
const LINK_MODE = '120000', SUBMODULE_MODE = '160000';
const ROOT_PART = '(root files)';

export const sizeMapUnknown = (why: string): SizeMap => ({ format: SIZE_MAP_FORMAT, state: 'unknown', why });

/** Whether an entry is a first-party file: a regular blob neither rule `vendored-path` nor rule `generated-path` sets apart. */
const firstParty = (entry: Pick<SizeEntry, 'path' | 'mode'>): boolean =>
  REGULAR_MODES.has(entry.mode) && !vendoredPath(entry.path) && !generatedPath(entry.path);

/** Whether the rules may use a first-party file's size: always in a public repository; in a private one only for a deep-read file. */
const sizable = (path: string, screen: SizeScreen, read: ReadonlySet<string> | null): boolean =>
  screen.visibility === 'public' || (read !== null && read.has(path) && screen.screenPath(path) === undefined);

/** The entries whose sizes the rules use: every first-party file in a public repository; in a private one, the deep-read files alone. */
export function sizedPaths(entries: readonly SizeEntry[], screen: SizeScreen, inspected: readonly string[] | null): readonly SizeEntry[] {
  const read = inspected === null ? null : new Set(inspected);
  return entries.filter((entry) => firstParty(entry) && sizable(entry.path, screen, read));
}

/** A count of files and the sum of their known sizes, with its state: no file is complete with 0 bytes; no known size is Unknown, never 0. */
function figure(sizes: readonly (number | null)[]): { readonly bytes: number | null; readonly state: SizeState } {
  const known = sizes.filter((size): size is number => size !== null);
  if (sizes.length === 0) return { bytes: 0, state: 'complete' };
  if (known.length === 0) return { bytes: null, state: 'unknown' };
  let bytes = 0;
  for (const size of known) bytes += size;
  return { bytes, state: known.length === sizes.length ? 'complete' : 'partial' };
}

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** A part's name, shortened as the census shortens a path. */
const shortened = (path: string): string =>
  path.length <= CENSUS_PATH_LIMIT ? path : `${path.slice(0, CENSUS_PATH_LIMIT)} (${path.length - CENSUS_PATH_LIMIT} more code units)`;

interface File { readonly segments: readonly string[]; readonly size: number | null; readonly secret: boolean }
interface Candidate { readonly name: string; readonly dir: readonly string[] | null; readonly files: readonly File[] }

const knownBytes = (files: readonly File[]): number => files.reduce((sum, file) => sum + (file.size ?? 0), 0);

/** Groups files by the directory at depth `depth` (its leading segments), keeping a group only where the derived structure would name
 * that directory: no secret detector matches it or a leading directory, and it holds a file whose own path no detector matches. Every other
 * file is returned in `rest`. */
function groupNamed(files: readonly File[], depth: number, isSecretPath: (path: string) => boolean): { groups: Map<string, File[]>; rest: File[] } {
  const groups = new Map<string, File[]>(), rest: File[] = [];
  for (const file of files) {
    if (file.segments.length <= depth + 1 || secretOrUnder(file.segments.slice(0, depth + 1), isSecretPath)) { rest.push(file); continue; }
    const key = file.segments.slice(0, depth + 1).join('/');
    groups.set(key, [...(groups.get(key) ?? []), file]);
  }
  for (const [key, held] of groups) if (held.every((file) => file.secret)) { rest.push(...held); groups.delete(key); }
  return { groups, rest };
}

/** Rule `size-partition` version 1: candidates per top-level unit and the root files, each over the bound replaced by its immediate
 * subdirectories and its own files, until none can be; a directory is a candidate only where `groupNamed` keeps it. */
function partition(files: readonly File[], isSecretPath: (path: string) => boolean): SizePart[] {
  const { groups: tops, rest: root } = groupNamed(files, 0, isSecretPath);
  const done: Candidate[] = root.length === 0 ? [] : [{ name: ROOT_PART, dir: null, files: root }];
  const queue: Candidate[] = [...tops].map(([top, held]) => ({ name: `${top}/`, dir: [top], files: held }));
  while (queue.length > 0) {
    const candidate = queue.pop()!;
    const dir = candidate.dir;
    if (dir === null || knownBytes(candidate.files) <= SIZE_PARTITION.bound) { done.push(candidate); continue; }
    const { groups: subs, rest: own } = groupNamed(candidate.files, dir.length, isSecretPath);
    if (subs.size === 0) { done.push(candidate); continue; }
    for (const [sub, held] of subs) queue.push({ name: `${sub}/`, dir: sub.split('/'), files: held });
    if (own.length > 0) done.push({ name: `${dir.join('/')}/ (own files)`, dir: null, files: own });
  }
  return done
    .map((candidate) => {
      const { bytes, state } = figure(candidate.files.map((file) => file.size));
      return { part: shortened(candidate.name), files: candidate.files.length, bytes, state, over: knownBytes(candidate.files) > SIZE_PARTITION.bound };
    })
    .sort((a, b) => byCodeUnit(a.part, b.part));
}

/** Rule `size-tier` version 1 over a total and a unit count: the first tier both of whose bounds hold; null over a null total. */
function tierOf(bytes: number | null, units: number): SizeTier | null {
  if (bytes === null) return null;
  for (const { tier, bytes: maxBytes, units: maxUnits } of SIZE_TIER.tiers) if (bytes <= maxBytes && units <= maxUnits) return tier;
  return SIZE_TIER.otherwise;
}

export function deriveSizeMap({ structure, entries, sizes, screen, inspected }: SizeMapInputs): SizeMap {
  if (structure.state !== 'derived') return sizeMapUnknown(`the derived structure is ${structure.state} at this render`);
  if (entries === null) return sizeMapUnknown('the pinned tree\'s entries could not be listed at this render');
  const setApart = { vendored: 0, generated: 0, links: 0, submodules: 0 };
  const bands: Record<SizeBand, (number | null)[]> = { 'deep-read': [], 'derived-only': [], withheld: [] };
  const read = inspected === null ? null : new Set(inspected);
  const files: File[] = [];
  for (const entry of entries) {
    if (entry.mode === SUBMODULE_MODE) { setApart.submodules += 1; continue; }
    if (entry.mode === LINK_MODE) { setApart.links += 1; continue; }
    if (!REGULAR_MODES.has(entry.mode)) continue;
    if (vendoredPath(entry.path)) { setApart.vendored += 1; continue; }
    if (generatedPath(entry.path)) { setApart.generated += 1; continue; }
    const withheld = screen.screenPath(entry.path) !== undefined;
    // A private repository sizes a deep-read file alone: any other file's size is never looked up, whatever the map holds.
    const size = sizable(entry.path, screen, read) ? sizes.get(entry.path) ?? null : null;
    bands[withheld ? 'withheld' : read?.has(entry.path) ? 'deep-read' : 'derived-only'].push(size);
    const segments = entry.path.split('/');
    files.push({ segments, size, secret: secretOrUnder(segments, screen.isSecretPath) });
  }
  const band = (name: SizeBand): BandFigure => {
    if (name !== 'withheld' && read === null) return { files: null, bytes: null, state: 'unknown' };
    const sized = bands[name];
    if (name !== 'deep-read' && screen.visibility === 'private') return sized.length === 0 ? { files: 0, bytes: 0, state: 'complete' } : { files: sized.length, bytes: null, state: 'unknown' };
    return { files: sized.length, ...figure(sized) };
  };
  const figures = { 'deep-read': band('deep-read'), 'derived-only': band('derived-only'), withheld: band('withheld') };
  const all = Object.values(figures);
  // Unknown where no band holding a file has a known byte (a private tree with nothing deep-read): never a total of 0.
  const holding = all.filter((f) => f.files !== 0);
  const totalBytes = all.every((f) => f.bytes === null) || (holding.length > 0 && holding.every((f) => f.bytes === null)) ? null : all.reduce((sum, f) => sum + (f.bytes ?? 0), 0);
  const totalState: SizeState = all.every((f) => f.state === 'complete') ? 'complete' : totalBytes === null ? 'unknown' : 'partial';
  const units = structure.facts.filter((fact) => fact.fact === 'top-level-unit').length + structure.unitsNotListed;
  const parts = partition(files, screen.isSecretPath);
  return {
    format: SIZE_MAP_FORMAT,
    state: 'derived',
    rules: [FIRST_PARTY_BYTES, SIZE_TIER, SIZE_PARTITION].map(({ id, version }) => ({ rule: id, ruleVersion: version })),
    label: 'inferred',
    visibility: screen.visibility,
    tierBounds: SIZE_TIER.words,
    files: files.length,
    setApart,
    total: { bytes: totalBytes, state: totalState },
    bands: figures,
    tier: { tier: tierOf(totalBytes, units), floor: totalState === 'partial', units },
    partBound: SIZE_PARTITION.bound,
    parts: parts.slice(0, SIZE_PARTITION.listed),
    partsNotListed: Math.max(0, parts.length - SIZE_PARTITION.listed),
  };
}
