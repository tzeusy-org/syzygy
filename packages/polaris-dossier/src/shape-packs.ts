import { isRecord, sha256 } from '@syzygy/support';

/** Shape packs (REQ-polaris-generation-034 version 2.4, syzygy-3efd.43): versioned data that supplies the technology dimensions the
 * reader standards' RS-11 asks a dossier to cover, selected by the pinned tree's traits, so a repository that is not a server is not asked
 * about networking, state and concurrency. Implementation data, never authority: the reader standards are working guidance
 * (REQ-polaris-generation-014).
 *
 * Each pack is a JSON document under `shape-packs/` (`default.json`, `server.json`). The packs this module ships are the same documents
 * held here as data, so the `syzygy` binary reads no file to compose a brief; a test holds each file byte-identical to its pack's encoding
 * (two-space JSON, one trailing newline), which is also the text its digest is taken over. A version moves whenever any other byte of
 * its pack changes.
 *
 * Version 2.69 (syzygy-3efd.44) adds a second format, whose one more member `pagePlan` lists the pages or sections a pack suggests for a
 * repository of its shape, and two packs of it, `cli@1` and `library@1`. The default and server packs keep format 1 and every byte.
 *
 * Version 2.72 (syzygy-3efd.45) adds a third format, format 2 plus one more member `recognizers`: declarative recognizers, data that
 * names a path pattern, a format and the field whose entries are a reference table's rows (`reference-tables.ts` interprets them). No
 * shipped pack is of format 3.
 *
 * Version 2.75 (syzygy-3efd.46) adds a fourth format, format 3 whose `recognizers` may hold zero to eight entries, plus one more member
 * `harvesters`: one to four harvesters, data that names a decision-record folder or a documentation site's navigation file
 * (`harvests.ts` interprets them). No shipped pack is of format 4. */

export const SHAPE_PACK_FORMAT = 'polaris-dossier-shape-pack/1';
export const SHAPE_PACK_FORMAT_V2 = 'polaris-dossier-shape-pack/2';
export const SHAPE_PACK_FORMAT_V3 = 'polaris-dossier-shape-pack/3';
export const SHAPE_PACK_FORMAT_V4 = 'polaris-dossier-shape-pack/4';

/** A declarative recognizer (version 2.72): data, never code. */
export interface ShapePackRecognizer {
  readonly id: string;
  /** Segments joined by `/`, each literal or holding one `*` that stands for at least one character other than `/`. */
  readonly path: string;
  readonly format: 'json' | 'toml' | 'yaml';
  /** The member names from the document's root to the mapping whose entries are the rows; empty for the root. */
  readonly rows: readonly string[];
  readonly key: string;
  readonly columns: readonly string[];
}

/** A harvester (version 2.75): data, never code. A `decision-records` harvester names Markdown decision records by a path pattern; a
 * `docs-navigation` harvester names a navigation file, its format and the member names from its root to the list of its top-level entries. */
export type ShapePackHarvester =
  | { readonly id: string; readonly kind: 'decision-records'; readonly path: string }
  | { readonly id: string; readonly kind: 'docs-navigation'; readonly path: string; readonly format: 'json' | 'toml' | 'yaml'; readonly rows: readonly string[] };

/** A dimension, or a page-plan entry (version 2.69), which takes the same shape: an identity, an order and one bullet's lines. */
export interface ShapePackDimension { readonly id: string; readonly order: number; readonly lines: readonly string[] }
export interface ShapePack {
  readonly format: typeof SHAPE_PACK_FORMAT | typeof SHAPE_PACK_FORMAT_V2 | typeof SHAPE_PACK_FORMAT_V3 | typeof SHAPE_PACK_FORMAT_V4;
  readonly id: string;
  readonly version: number;
  readonly selectedBy: null | { readonly trait: string };
  readonly dimensions: readonly ShapePackDimension[];
  /** Format 2 only: the pages or sections the pack suggests, advice the authoring session reads and check never tests. */
  readonly pagePlan?: readonly ShapePackDimension[];
  /** Format 3 only (version 2.72): the declarative recognizers, which reach check's report alone, never the brief. */
  readonly recognizers?: readonly ShapePackRecognizer[];
  /** Format 4 only (version 2.75): the harvesters, which reach check's report alone, never the brief. */
  readonly harvesters?: readonly ShapePackHarvester[];
}

/** The always-selected pack: four dimensions that suit any shape, the architecture dimension without the server form. */
export const DEFAULT_PACK: ShapePack = {
  format: SHAPE_PACK_FORMAT,
  id: 'default',
  version: 1,
  selectedBy: null,
  dimensions: [
    { id: 'language-and-runtime', order: 10, lines: ['  - Language and runtime: languages, runtime or VM, and versions where they', '    matter.'] },
    { id: 'architecture', order: 20, lines: ['  - Architecture: how the product is divided into parts (modules,', '    packages, commands or processes), and which part holds what.'] },
    { id: 'interfaces', order: 60, lines: ['  - Interfaces: how people and programs reach it (CLI, API, SDK, protocol)', '    and which of these are stable.'] },
    { id: 'platforms-and-dependencies', order: 70, lines: ['  - Platforms and dependencies: supported systems and hardware, and the', '    dependencies the design rests on.'] },
  ],
};

/** The server pack, selected by the trait `server-entry`: the server-only dimensions and the server form of architecture, each byte for
 * byte the RS-11 bullet of `polaris-reader-standards-v1`. */
export const SERVER_PACK: ShapePack = {
  format: SHAPE_PACK_FORMAT,
  id: 'server',
  version: 1,
  selectedBy: { trait: 'server-entry' },
  dimensions: [
    { id: 'architecture', order: 20, lines: ['  - Architecture: how the product is deployed and divided (server and', '    clients, embedded library, single process or distributed cluster), and', '    which part holds what.'] },
    { id: 'networking', order: 30, lines: ['  - Networking: protocols and transports (TCP, UDP, HTTP, gRPC, a custom', '    wire protocol), the wire format, and how peers find each other.'] },
    { id: 'state-and-persistence', order: 40, lines: ['  - State and persistence: where state lives (memory, files, an embedded or', '    external database), how it is made durable, and what consistency it', '    promises.'] },
    { id: 'concurrency', order: 50, lines: ['  - Concurrency: threads, event loop, processes or actors, and what that', '    means for throughput and ordering.'] },
  ],
};

/** The command-line pack (version 2.69), selected by the trait `cli-entry`: it keeps the default `interfaces` and adds the command line
 * and configuration, and a page plan for a tool. It replaces no dimension, so beside `server@1` every server dimension stays. */
export const CLI_PACK: ShapePack = {
  format: SHAPE_PACK_FORMAT_V2,
  id: 'cli',
  version: 1,
  selectedBy: { trait: 'cli-entry' },
  dimensions: [
    { id: 'command-line', order: 61, lines: ['  - The command line: the commands and subcommands, their flags and', '    arguments, what each reads and writes (files, standard input and', '    output), its exit codes, and which of these are stable.'] },
    { id: 'configuration', order: 65, lines: ['  - Configuration: configuration files, environment variables and their', '    defaults, and which one overrides which.'] },
  ],
  pagePlan: [
    { id: 'first-run', order: 10, lines: ['  - A first run: installing the tool, then one command from start to', '    finish, with what it prints.'] },
    { id: 'commands', order: 20, lines: ['  - The commands, grouped by the task each serves, never one section per', '    flag.'] },
    { id: 'arguments-to-output', order: 30, lines: ['  - From arguments to output: how one command\'s arguments travel through', '    the code to what it writes.'] },
  ],
};

/** The library pack (version 2.69), selected by the trait `library-entry`: its public API and what embedding it asks, and a page plan
 * for a library. */
export const LIBRARY_PACK: ShapePack = {
  format: SHAPE_PACK_FORMAT_V2,
  id: 'library',
  version: 1,
  selectedBy: { trait: 'library-entry' },
  dimensions: [
    { id: 'public-api', order: 62, lines: ['  - Public API: the modules, types and functions it exports, which of them', '    are stable, and how its version number signals a breaking change.'] },
    { id: 'embedding', order: 66, lines: ['  - Embedding: what a program using it must set up or provide, and what it', '    does on its own (threads, input and output, global state).'] },
  ],
  pagePlan: [
    { id: 'first-use', order: 15, lines: ['  - A first use: installing the library, then one call from start to', '    finish, with what it returns.'] },
    { id: 'concepts', order: 25, lines: ['  - The core concepts: the types a caller works with and how they relate,', '    before any one function.'] },
    { id: 'extension-points', order: 35, lines: ['  - Extension points: where a caller plugs in its own code, and what each', '    one promises.'] },
  ],
};

const entries = (list: readonly ShapePackDimension[]) => list.map((entry) => ({ id: entry.id, order: entry.order, lines: entry.lines }));
/** The pack's encoding: its members in the schema's order, two-space JSON, one trailing newline. */
export const encodeShapePack = (pack: ShapePack): string => `${JSON.stringify({
  format: pack.format, id: pack.id, version: pack.version, selectedBy: pack.selectedBy, dimensions: entries(pack.dimensions),
  ...(pack.format !== SHAPE_PACK_FORMAT ? { pagePlan: entries(pack.pagePlan ?? []) } : {}),
  ...(pack.format === SHAPE_PACK_FORMAT_V3 || pack.format === SHAPE_PACK_FORMAT_V4 ? { recognizers: (pack.recognizers ?? []).map((r) => ({ id: r.id, path: r.path, format: r.format, rows: r.rows, key: r.key, columns: r.columns })) } : {}),
  ...(pack.format === SHAPE_PACK_FORMAT_V4 ? { harvesters: (pack.harvesters ?? []).map((h) => (h.kind === 'docs-navigation'
    ? { id: h.id, kind: h.kind, path: h.path, format: h.format, rows: h.rows } : { id: h.id, kind: h.kind, path: h.path })) } : {}),
}, null, 2)}\n`;
export const shapePackIdentity = (pack: Pick<ShapePack, 'id' | 'version'>): string => `${pack.id}@${pack.version}`;
export const shapePackSha256 = (pack: ShapePack): string => sha256(encodeShapePack(pack));

const PACK_ID = /^[a-z][a-z0-9-]*$/u;
const PACK_KEYS = ['format', 'id', 'version', 'selectedBy', 'dimensions'];
const PACK_KEYS_V2 = [...PACK_KEYS, 'pagePlan'];
const PACK_KEYS_V3 = [...PACK_KEYS_V2, 'recognizers'];
const PACK_KEYS_V4 = [...PACK_KEYS_V3, 'harvesters'];
const HARVESTER_KEYS: Readonly<Record<ShapePackHarvester['kind'], readonly string[]>> = {
  'decision-records': ['id', 'kind', 'path'], 'docs-navigation': ['id', 'kind', 'path', 'format', 'rows'],
};
const HARVESTER_LIMIT = 4;
const RECOGNIZER_KEYS = ['id', 'path', 'format', 'rows', 'key', 'columns'];
const RECOGNIZER_FORMATS: readonly string[] = ['json', 'toml', 'yaml'];
const RECOGNIZER_LIMIT = 8;
const CONTROL = /[\u0000-\u001f\u007f]/u;
/** A member name a recognizer reads: 1 to 256 UTF-16 code units, no control character. */
/** A recognizer's `id` or `key` (version 2.72): lower-case letters, digits and hyphens starting with a letter, 1 to 64 code units. */
const recognizerName = (value: unknown): value is string => typeof value === 'string' && value.length <= 64 && PACK_ID.test(value);
const memberName = (value: unknown): value is string => typeof value === 'string' && value.length >= 1 && value.length <= 256 && !CONTROL.test(value);

/** Whether a string is a path pattern (version 2.72): 1 to 512 UTF-16 code units, no control character, segments joined by `/`, none
 * empty, `.` or `..`, none holding more than one `*`. */
export function isPathPattern(value: unknown): value is string {
  if (typeof value !== 'string' || value.length < 1 || value.length > 512 || CONTROL.test(value)) return false;
  return value.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..' && segment.split('*').length <= 2);
}

/** Why a list of recognizers is not one, or undefined: one to eight, each with exactly its members in order and each member in its
 * grammar, identities unique in the pack and columns unique in the recognizer. */
function recognizersRefusal(list: unknown, format: string, seen: Set<string>): string | undefined {
  const least = format === SHAPE_PACK_FORMAT_V4 ? 0 : 1;
  if (!Array.isArray(list) || list.length < least || list.length > RECOGNIZER_LIMIT) return `a shape pack of format ${format} declares ${least === 0 ? 'zero' : 'one'} to ${RECOGNIZER_LIMIT} recognizers`;
  for (const [i, recognizer] of list.entries()) {
    if (!isRecord(recognizer) || Object.keys(recognizer).join(',') !== RECOGNIZER_KEYS.join(',')) return `recognizer ${i} has exactly the members ${RECOGNIZER_KEYS.join(', ')}, in that order`;
    if (!recognizerName(recognizer['id']) || seen.has(recognizer['id'])) return `recognizer ${i}'s id is a unique identity of 1 to 64 lower-case letters, digits and hyphens`;
    seen.add(recognizer['id']);
    if (!isPathPattern(recognizer['path'])) return `recognizer ${i}'s path is a path pattern: segments joined by "/", none empty, "." or "..", each holding at most one "*"`;
    if (typeof recognizer['format'] !== 'string' || !RECOGNIZER_FORMATS.includes(recognizer['format'])) return `recognizer ${i}'s format is one of ${RECOGNIZER_FORMATS.join(', ')}`;
    const rows = recognizer['rows'];
    if (!Array.isArray(rows) || rows.length > RECOGNIZER_LIMIT || !rows.every(memberName)) return `recognizer ${i}'s rows is a list of at most ${RECOGNIZER_LIMIT} member names`;
    if (!recognizerName(recognizer['key'])) return `recognizer ${i}'s key is 1 to 64 lower-case letters, digits and hyphens, starting with a letter`;
    const columns = recognizer['columns'];
    if (!Array.isArray(columns) || columns.length > RECOGNIZER_LIMIT || !columns.every(memberName) || new Set(columns).size !== columns.length) {
      return `recognizer ${i}'s columns is a list of at most ${RECOGNIZER_LIMIT} distinct member names`;
    }
  }
  return undefined;
}

/** Why a list of harvesters is not one, or undefined (version 2.75): one to four, each with exactly its kind's members in order and each
 * member in its grammar, identities unique among the pack's recognizers (`seen`) and harvesters, and no `rows` naming `#`. */
function harvestersRefusal(list: unknown, seen: Set<string>): string | undefined {
  if (!Array.isArray(list) || list.length === 0 || list.length > HARVESTER_LIMIT) return `a shape pack of format ${SHAPE_PACK_FORMAT_V4} declares one to ${HARVESTER_LIMIT} harvesters`;
  for (const [i, harvester] of list.entries()) {
    if (!isRecord(harvester) || typeof harvester['kind'] !== 'string' || !Object.hasOwn(HARVESTER_KEYS, harvester['kind'])) {
      return `harvester ${i}'s kind is one of ${Object.keys(HARVESTER_KEYS).join(', ')}`;
    }
    const keys = HARVESTER_KEYS[harvester['kind'] as ShapePackHarvester['kind']];
    if (Object.keys(harvester).join(',') !== keys.join(',')) return `harvester ${i} of kind ${harvester['kind']} has exactly the members ${keys.join(', ')}, in that order`;
    if (!recognizerName(harvester['id']) || seen.has(harvester['id'])) return `harvester ${i}'s id is an identity of 1 to 64 lower-case letters, digits and hyphens, unique among the pack's recognizers and harvesters`;
    seen.add(harvester['id']);
    if (!isPathPattern(harvester['path'])) return `harvester ${i}'s path is a path pattern: segments joined by "/", none empty, "." or "..", each holding at most one "*"`;
    if (harvester['kind'] === 'docs-navigation') {
      if (typeof harvester['format'] !== 'string' || !RECOGNIZER_FORMATS.includes(harvester['format'])) return `harvester ${i}'s format is one of ${RECOGNIZER_FORMATS.join(', ')}`;
      const rows = harvester['rows'];
      if (!Array.isArray(rows) || rows.length > RECOGNIZER_LIMIT || !rows.every((name) => memberName(name) && name !== '#')) {
        return `harvester ${i}'s rows is a list of at most ${RECOGNIZER_LIMIT} member names, none of them "#"`;
      }
    }
  }
  return undefined;
}
const DIMENSION_KEYS = ['id', 'order', 'lines'];
/** A dimension bullet: its first line opens an RS-11 bullet, every other line continues it. */
const FIRST_LINE = /^ {2}- [A-Z][^\n]*$/u;
const NEXT_LINE = /^ {4}\S[^\n]*$/u;

/** Why a list of dimensions or page-plan entries is not one, or undefined: at least one, each with exactly its members in order, a
 * unique identity, a positive integer order and one bullet's lines. */
function entriesRefusal(list: unknown, what: string): string | undefined {
  if (!Array.isArray(list) || list.length === 0) return `a shape pack holds at least one ${what}`;
  const seen = new Set<string>();
  for (const [i, dimension] of list.entries()) {
    if (!isRecord(dimension) || Object.keys(dimension).join(',') !== DIMENSION_KEYS.join(',')) return `${what} ${i} has exactly the members ${DIMENSION_KEYS.join(', ')}, in that order`;
    if (typeof dimension['id'] !== 'string' || !PACK_ID.test(dimension['id']) || seen.has(dimension['id'])) return `${what} ${i}'s id is a unique identity of lower-case letters, digits and hyphens`;
    seen.add(dimension['id']);
    if (typeof dimension['order'] !== 'number' || !Number.isSafeInteger(dimension['order']) || dimension['order'] < 1) return `${what} ${i}'s order is a positive integer`;
    const lines = dimension['lines'];
    if (!Array.isArray(lines) || lines.length === 0 || !lines.every((line, k) => typeof line === 'string' && (k === 0 ? FIRST_LINE : NEXT_LINE).test(line))) {
      return `${what} ${i}'s lines are one RS-11 bullet: a first line opening "  - " and continuation lines indented four spaces`;
    }
  }
  return undefined;
}

/** Why a parsed document is not a shape pack of any format, or undefined when it is one. Checked: the members and their order (a
 * format-2 pack has `pagePlan` last, a format-3 pack `pagePlan` then `recognizers`, a format-4 pack then `harvesters`), the format, the identity, a positive integer
 * version, `selectedBy`, each dimension's and page-plan entry's identity (unique in its list), positive integer order and bullet lines,
 * and each recognizer's members in their grammar (version 2.72) and each harvester's (version 2.75). */
export function shapePackRefusal(value: unknown): string | undefined {
  if (!isRecord(value)) return 'a shape pack is a JSON object';
  const format = value['format'];
  if (format !== SHAPE_PACK_FORMAT && format !== SHAPE_PACK_FORMAT_V2 && format !== SHAPE_PACK_FORMAT_V3 && format !== SHAPE_PACK_FORMAT_V4) {
    return `a shape pack's format is ${SHAPE_PACK_FORMAT}, ${SHAPE_PACK_FORMAT_V2}, ${SHAPE_PACK_FORMAT_V3} or ${SHAPE_PACK_FORMAT_V4}`;
  }
  const keys = format === SHAPE_PACK_FORMAT ? PACK_KEYS : format === SHAPE_PACK_FORMAT_V2 ? PACK_KEYS_V2 : format === SHAPE_PACK_FORMAT_V3 ? PACK_KEYS_V3 : PACK_KEYS_V4;
  if (Object.keys(value).join(',') !== keys.join(',')) {
    return `a shape pack${keys === PACK_KEYS ? '' : ` of format ${value['format']}`} has exactly the members ${keys.join(', ')}, in that order`;
  }
  if (typeof value['id'] !== 'string' || !PACK_ID.test(value['id'])) return 'a shape pack\'s id is lower-case letters, digits and hyphens, starting with a letter';
  if (typeof value['version'] !== 'number' || !Number.isSafeInteger(value['version']) || value['version'] < 1) return 'a shape pack\'s version is a positive integer';
  const selectedBy = value['selectedBy'];
  if (selectedBy !== null && !(isRecord(selectedBy) && Object.keys(selectedBy).join(',') === 'trait' && typeof selectedBy['trait'] === 'string' && PACK_ID.test(selectedBy['trait']))) {
    return 'a shape pack\'s selectedBy is null or {"trait": <trait id>}';
  }
  const ids = new Set<string>();
  return entriesRefusal(value['dimensions'], 'dimension') ?? (keys === PACK_KEYS ? undefined : entriesRefusal(value['pagePlan'], 'page-plan entry'))
    ?? (keys === PACK_KEYS_V3 || keys === PACK_KEYS_V4 ? recognizersRefusal(value['recognizers'], format, ids) : undefined)
    ?? (keys === PACK_KEYS_V4 ? harvestersRefusal(value['harvesters'], ids) : undefined);
}

/** The packs this Syzygy ships, by identity. Each is checked against the schema when the module loads. */
export const SHIPPED_PACKS: ReadonlyMap<string, ShapePack> = new Map([DEFAULT_PACK, SERVER_PACK, CLI_PACK, LIBRARY_PACK].map((pack) => {
  const refusal = shapePackRefusal(JSON.parse(encodeShapePack(pack)));
  if (refusal !== undefined) throw new Error(`shape pack ${shapePackIdentity(pack)}: ${refusal}`);
  return [shapePackIdentity(pack), pack] as const;
}));

/** The trait profile packs are selected by: the traits the packs name, `server-entry` (version 2.4), `cli-entry` and `library-entry`
 * (version 2.69). */
export interface PackTraits { readonly serverEntry: boolean; readonly cliEntry: boolean; readonly libraryEntry: boolean }
/** The PackTraits key of each trait a pack names: the one map from trait id to the structure record's key, which the corpus survey
 * also reads. */
export const TRAIT_OF: Readonly<Record<string, keyof PackTraits>> = { 'server-entry': 'serverEntry', 'cli-entry': 'cliEntry', 'library-entry': 'libraryEntry' };

/** A pack set to select from in place of the shipped packs, under test only (version 2.72): each pack refused as a shipped pack is where
 * it breaks a rule. No command, flag, environment variable or file read supplies one. */
export function injectedPackSet(packs: readonly ShapePack[]): readonly ShapePack[] {
  const refusal = injectedPacksRefusal(packs);
  if (refusal !== undefined) throw new Error(refusal);
  return packs;
}

/** Why an injected pack set is not one, or undefined: a list of packs, each passing `shapePackRefusal` over its own encoding. Check runs
 * it on whatever its dependencies carry, so a malformed injected pack is a stated refusal, never a TypeError. */
export function injectedPacksRefusal(packs: unknown): string | undefined {
  if (!Array.isArray(packs)) return 'an injected pack set is a list of shape packs';
  for (const [i, pack] of packs.entries()) {
    let encoded: unknown;
    try { encoded = JSON.parse(encodeShapePack(pack as ShapePack)); } catch { return `injected shape pack ${i} is not a shape pack`; }
    const refusal = shapePackRefusal(encoded);
    if (refusal !== undefined) return `injected shape pack ${i}: ${refusal}`;
  }
  return undefined;
}

/** The selection: the default pack, then every pack of the pack set (the shipped packs, or a set injected under test) whose trait holds,
 * in identity code-unit order. Deterministic: the same traits give the same packs. A trait profile that could not be derived (null)
 * selects the default pack alone. */
export function selectShapePacks(traits: PackTraits | null, packSet: readonly ShapePack[] = [...SHIPPED_PACKS.values()]): readonly ShapePack[] {
  const holds = (trait: string): boolean => { const key = TRAIT_OF[trait]; return traits !== null && key !== undefined && traits[key]; };
  const chosen = packSet.filter((pack) => pack.selectedBy !== null && holds(pack.selectedBy.trait))
    .sort((a, b) => { const x = shapePackIdentity(a), y = shapePackIdentity(b); return x < y ? -1 : x > y ? 1 : 0; });
  return [DEFAULT_PACK, ...chosen];
}

/** The composed dimensions: the first pack's, each later pack replacing a dimension of the same id and adding any other, ordered by
 * `order`, then by `id`. */
export function composeDimensions(packs: readonly ShapePack[]): readonly ShapePackDimension[] {
  return composeEntries(packs.map((pack) => pack.dimensions));
}

/** The composed page plan (version 2.69), as the dimensions compose: from no entry, each pack's in selection order, a later entry
 * replacing one of the same `id`, ordered by `order`, then by `id`. A topic two packs suggest under one identity appears once. A
 * pack of format 1 contributes no entry, whatever it carries: its encoding has no page plan, so its digest would not cover one. A pack of
 * format 3 (version 2.72) or 4 (version 2.75) contributes its page plan as format 2 does. */
export function composePagePlan(packs: readonly ShapePack[]): readonly ShapePackDimension[] {
  return composeEntries(packs.map((pack) => (pack.format !== SHAPE_PACK_FORMAT ? pack.pagePlan ?? [] : [])));
}

function composeEntries(lists: readonly (readonly ShapePackDimension[])[]): readonly ShapePackDimension[] {
  const byId = new Map<string, ShapePackDimension>();
  for (const list of lists) for (const entry of list) byId.set(entry.id, entry);
  return [...byId.values()].sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
