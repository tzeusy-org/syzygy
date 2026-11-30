/** Reference tables (REQ-polaris-generation-034 version 2.72, syzygy-3efd.45): what the declarative recognizers of the selected shape
 * packs read, one table per recognizer, carried on check's report as `referenceTables` and in no check record, brief or page.
 *
 * The interpreter is generic. It holds no rule that names a repository, a project, a path or a field: every path pattern, format, member
 * and column comes from a pack (`shape-packs.ts`, format 3). Each candidate takes the dispositions of a manifest recognizer of version
 * 2.14 (`disposeCandidates`), with its set-apart rule and its limit of 100 files read and listed, and only a body the screen admits whole
 * (`readAdmittedText`) is parsed, by the readers the manifest recognizers use. A secret-matching path is counted before any other
 * disposition and is never named, read or parsed. A body that does not parse, or does not hold the rows its recognizer names, is a named
 * Unknown file (`unparsed`, with its fault) and makes its table incomplete: never an empty table.
 *
 * Every input is the tree listing, the blobs read, the screen and the run's content classes, never the draft. Pure but for `read`. */
import { BLOB_MODES } from './git-object-reader.js';
import { INFRA_READ_LIMIT, MANIFEST_VALUE_LIMIT, disposeCandidates, readAdmittedText, type ManifestFileEntry, type ManifestInputs } from './manifest-facts.js';
import { readJson } from './manifest-json.js';
import { FieldWalk, member, type Lines, type MNode, type ParseFault, type Parsed } from './manifest-model.js';
import { readToml } from './manifest-toml.js';
import { readYaml } from './manifest-yaml.js';
import { secretPathOf } from './screen.js';
import { SHAPE_PACK_FORMAT_V3, SHAPE_PACK_FORMAT_V4, shapePackIdentity, type ShapePack, type ShapePackRecognizer } from './shape-packs.js';

export const REFERENCE_TABLES_FORMAT = 'polaris-dossier-reference-tables/1';
/** How many rows the member lists in all, tables in their order; each table counts the rest of its rows in `rowsNotListed`. */
export const REFERENCE_ROWS_LISTED = 1_000;
/** How many tables the member derives; the selected packs' further recognizers are counted in `tablesNotListed` and never read. */
export const REFERENCE_TABLES_LISTED = 16;
/** How many files one check's recognizers read in all; a candidate past it is `over-read-limit`, as one past a recognizer's 100th. */
export const REFERENCE_READ_LIMIT = 400;
/** How deep below the root a value may lie, the root's own members at level 1; deeper is `beyond-reader`. */
export const REFERENCE_DEPTH_LIMIT = 64;

export interface ReferenceRow {
  readonly key: string;
  /** One cell per column, in `columns` order: the member's string, or null where the row's mapping has no such member. */
  readonly cells: readonly (string | null)[];
  readonly path: string;
  readonly lines: readonly [number, number];
}
export interface ReferenceTable {
  readonly pack: string;
  readonly recognizer: string;
  readonly path: string;
  readonly format: ShapePackRecognizer['format'];
  readonly label: 'inferred';
  readonly key: string;
  readonly columns: readonly string[];
  readonly candidates: number;
  readonly secretPathsLeftOut: number;
  readonly setApart: number;
  readonly inferred: number;
  readonly unknown: number;
  readonly valuesLeftOut: number;
  /** True exactly when no secret-matching candidate, no Unknown file and no refused row: every row a candidate declares is here. */
  readonly complete: boolean;
  /** Named files in the manifest recognizers' entry form; an Inferred file's `facts` counts the rows it yields, listed or not. */
  readonly files: readonly ManifestFileEntry[];
  readonly filesNotListed: number;
  readonly rows: readonly ReferenceRow[];
  readonly rowsNotListed: number;
}
export type ReferenceTables = {
  readonly format: typeof REFERENCE_TABLES_FORMAT;
  readonly state: 'derived';
  readonly screeningPolicy: { readonly policyId: string; readonly policyVersion: string; readonly sha256: string };
  readonly tables: readonly ReferenceTable[];
  readonly tablesNotListed: number;
} | { readonly format: typeof REFERENCE_TABLES_FORMAT; readonly state: 'unknown'; readonly why: string };

export type DerivedReferenceTables = Extract<ReferenceTables, { readonly state: 'derived' }>;

/** The member where the pinned tree could not be listed: no pack is selected, and the member is Unknown, never omitted or empty. */
export const referenceTablesUnknown = (reason: string): ReferenceTables =>
  ({ format: REFERENCE_TABLES_FORMAT, state: 'unknown', why: `the pinned tree could not be listed (${reason})` });

/** Whether a pack declares a recognizer: the packs whose pack set makes `referenceTables` Unknown where the tree cannot be listed. */
export const declaresRecognizer = (pack: ShapePack): boolean => (pack.format === SHAPE_PACK_FORMAT_V3 || pack.format === SHAPE_PACK_FORMAT_V4) && (pack.recognizers ?? []).length > 0;

/** Whether a value lies more than `REFERENCE_DEPTH_LIMIT` levels below the root. */
export function tooDeep(node: MNode, level: number): boolean {
  const children = node.kind === 'map' ? node.entries.map((entry) => entry.value) : node.kind === 'array' ? node.items : [];
  return children.some((child) => level + 1 > REFERENCE_DEPTH_LIMIT || tooDeep(child, level + 1));
}

/** Whether `path` matches a path pattern: as many segments, each equal to a literal pattern segment, or, for a segment with a `*`,
 * beginning with the text before it, ending with the text after it and longer than both together (`*` is at least one character, never
 * a `/`, as no segment holds one). */
export function matchesPathPattern(pattern: string, path: string): boolean {
  const want = pattern.split('/'), have = path.split('/');
  if (want.length !== have.length) return false;
  return want.every((segment, i) => {
    const actual = have[i]!;
    const star = segment.indexOf('*');
    if (star < 0) return actual === segment;
    const before = segment.slice(0, star), after = segment.slice(star + 1);
    return actual.length > before.length + after.length && actual.startsWith(before) && actual.endsWith(after);
  });
}

interface RawRow { readonly key: string; readonly cells: readonly (string | null)[]; readonly lines: Lines }
type Recognized = { readonly ok: true; readonly rows: readonly RawRow[] } | { readonly ok: false; readonly parseFault: ParseFault };

export const READERS: Readonly<Record<ShapePackRecognizer['format'], (text: string) => Parsed>> = { json: readJson, toml: readToml, yaml: (text) => readYaml(text) };
/** Whether a name repeated anywhere makes the text invalid in its format: in TOML and YAML it does, in JSON it does not. */
export const DUPLICATES_INVALID: Readonly<Record<ShapePackRecognizer['format'], boolean>> = { json: false, toml: true, yaml: true };

/** The rows one admitted body declares under the recognizer's field, or its fault, in the order `duplicate-key`, `syntax`,
 * `field-type`, `beyond-reader`. The mappings read are every mapping from the root to the rows mapping, the rows mapping, and each row's
 * mapping; no member a recognizer does not name is read. */
export function recognizeRows(text: string, recognizer: Pick<ShapePackRecognizer, 'format' | 'rows' | 'columns'>): Recognized {
  const parsed = READERS[recognizer.format](text);
  const { rows: route, columns } = recognizer;
  const isRead = (path: readonly string[]): boolean =>
    path.length <= route.length + 1 && path.every((name, i) => i === route.length || name === route[i]);
  if (parsed.duplicates.some(isRead)) return { ok: false, parseFault: 'duplicate-key' };
  if (parsed.syntax || (DUPLICATES_INVALID[recognizer.format] && parsed.duplicates.length > 0)) return { ok: false, parseFault: 'syntax' };
  if (parsed.root === null) return { ok: false, parseFault: parsed.beyond ? 'beyond-reader' : 'field-type' };
  const deep = tooDeep(parsed.root, 0);
  const walk = new FieldWalk();
  const rows: RawRow[] = [];
  let node: MNode | undefined = parsed.root;
  for (const name of route) {
    if (!walk.is(node, 'map')) { node = undefined; break; }
    const found = member(node, name);
    if (found === undefined) { walk.fieldType = true; node = undefined; break; }
    node = found.value;
  }
  if (node !== undefined && walk.is(node, 'map')) {
    for (const entry of node.entries) {
      const key = walk.keyOf(entry.key);
      if (!walk.is(entry.value, 'map')) continue;
      const row = entry.value;
      const cells = columns.map((column) => {
        const found = member(row, column);
        return found === undefined || !walk.is(found.value, 'string') ? null : found.value.value;
      });
      if (key !== undefined) rows.push({ key, cells, lines: entry.lines });
    }
  }
  if (walk.fieldType) return { ok: false, parseFault: 'field-type' };
  if (parsed.beyond || walk.beyond || deep) return { ok: false, parseFault: 'beyond-reader' };
  return { ok: true, rows };
}

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const CONTROL = /[\u0000-\u001f\u007f]/u;
/** A lone surrogate: under the `u` flag a well-formed pair is one code point, so this matches only a code unit U+D800 to U+DFFF that UTF-16
 * does not pair. Such a value is not Unicode text, and JSON would re-escape it in six bytes. */
const LONE_SURROGATE = /[\ud800-\udfff]/u;

/** The value checks of version 2.72, which the harvests of version 2.75 apply too: a value is refused where it holds more than 256 UTF-16
 * code units, a control character or a lone surrogate, or the bound policy's detectors match it as text. */
export const valueRefusedBy = (screen: ManifestInputs['screen']) => (value: string): boolean =>
  value.length > MANIFEST_VALUE_LIMIT || CONTROL.test(value) || LONE_SURROGATE.test(value) || screen.screenBody(value) === 'secret-detector-match';

interface Outcome { readonly entry: ManifestFileEntry; readonly read: boolean; readonly rows: readonly ReferenceRow[] }

/** The reference tables of every recognizer the selected packs declare, in selection order and each pack's `recognizers` order, the
 * first `REFERENCE_TABLES_LISTED` derived; or undefined where none declares one, so check's report carries no member. Two recognizers
 * may match one path: each reads it on its own, and every read counts toward `REFERENCE_READ_LIMIT`. */
export async function deriveReferenceTables(packs: readonly ShapePack[], inputs: ManifestInputs): Promise<DerivedReferenceTables | undefined> {
  return (await deriveReferenceTablesCounted(packs, inputs)).tables;
}

/** The reference tables, and how many files their recognizers read toward `REFERENCE_READ_LIMIT`: the harvests of version 2.75 draw on
 * the same bound after them. */
export async function deriveReferenceTablesCounted(packs: readonly ShapePack[], inputs: ManifestInputs): Promise<{ readonly tables: DerivedReferenceTables | undefined; readonly reads: number }> {
  const declared = packs.flatMap((pack) => (declaresRecognizer(pack) ? pack.recognizers!.map((recognizer) => ({ pack, recognizer })) : []));
  if (declared.length === 0) return { tables: undefined, reads: 0 };
  const { screen } = inputs;
  const isSecretPath = secretPathOf(screen);
  const refusedValue = valueRefusedBy(screen);
  const blobs = [...inputs.entries].filter((entry) => BLOB_MODES.has(entry.mode)).sort((a, b) => byCodeUnit(a.path, b.path));
  const tables: ReferenceTable[] = [];
  let reads = 0, listed = 0;
  for (const { pack, recognizer } of declared.slice(0, REFERENCE_TABLES_LISTED)) {
    const candidates = blobs.filter((entry) => matchesPathPattern(recognizer.path, entry.path));
    const disposed = disposeCandidates(candidates, { setsApart: true, readLimit: Math.min(INFRA_READ_LIMIT, REFERENCE_READ_LIMIT - reads) }, inputs, isSecretPath);
    reads += disposed.toRead.length;
    const outcomes: Outcome[] = disposed.unread.map((entry) => ({ entry, read: false, rows: [] }));
    // One read per file, in path order, one after another: a refused read makes that file Unknown and no other.
    for (const entry of disposed.toRead) {
      const admitted = await readAdmittedText(entry, inputs);
      if (!admitted.ok) { outcomes.push({ entry: admitted.entry, read: true, rows: [] }); continue; }
      const recognized = recognizeRows(admitted.text, recognizer);
      if (!recognized.ok) {
        outcomes.push({ entry: { path: entry.path, epistemic: 'unknown', unknownReason: 'unparsed', parseFault: recognized.parseFault, facts: null, valuesLeftOut: null }, read: true, rows: [] });
        continue;
      }
      const kept = recognized.rows.filter((row) => ![row.key, ...row.cells].some((value) => value !== null && refusedValue(value)));
      const rows = kept.map((row) => ({ key: row.key, cells: row.cells, path: entry.path, lines: [row.lines.first, row.lines.last] as const }));
      outcomes.push({ entry: { path: entry.path, epistemic: 'inferred', unknownReason: null, parseFault: null, facts: rows.length, valuesLeftOut: recognized.rows.length - rows.length }, read: true, rows });
    }
    const files = [...outcomes.filter((o) => o.read), ...outcomes.filter((o) => !o.read)].map((o) => o.entry);
    const inferred = files.filter((file) => file.epistemic === 'inferred').length;
    const unknown = files.length - inferred;
    const valuesLeftOut = files.reduce((total, file) => total + (file.valuesLeftOut ?? 0), 0);
    const rows = outcomes.flatMap((o) => o.rows)
      .sort((a, b) => byCodeUnit(a.key, b.key) || byCodeUnit(a.path, b.path) || a.lines[0] - b.lines[0]);
    const shown = Math.min(rows.length, REFERENCE_ROWS_LISTED - listed);
    listed += shown;
    tables.push({
      pack: shapePackIdentity(pack), recognizer: recognizer.id, path: recognizer.path, format: recognizer.format, label: 'inferred',
      key: recognizer.key, columns: recognizer.columns,
      candidates: candidates.length, secretPathsLeftOut: disposed.secretPathsLeftOut, setApart: disposed.setApart, inferred, unknown, valuesLeftOut,
      complete: disposed.secretPathsLeftOut === 0 && unknown === 0 && valuesLeftOut === 0,
      files: files.slice(0, INFRA_READ_LIMIT), filesNotListed: Math.max(0, files.length - INFRA_READ_LIMIT),
      rows: rows.slice(0, shown), rowsNotListed: rows.length - shown,
    });
  }
  return { reads, tables: {
    format: REFERENCE_TABLES_FORMAT, state: 'derived',
    screeningPolicy: { policyId: screen.policyId, policyVersion: screen.policyVersion, sha256: screen.policySha256 },
    tables, tablesNotListed: declared.length - tables.length,
  } };
}
