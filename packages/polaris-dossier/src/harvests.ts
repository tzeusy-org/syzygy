/** Harvests (REQ-polaris-generation-034 version 2.75, syzygy-3efd.46): what the harvesters of the selected shape packs read, one harvest
 * per harvester, carried on check's report as `harvests` and in no check record, brief or page.
 *
 * Two kinds. A `decision-records` harvester reads Markdown decision records the bound screening policy places in `governance-text` and
 * yields one card per record: its first level-1 ATX heading and the first line under its first `Status` heading, each a span of one line
 * of the blob. A `docs-navigation` harvester reads a JSON, TOML or YAML navigation file by the recognizers' readers and yields the names of
 * its top-level entries as Pole name seeds.
 *
 * The interpreter is generic: every path pattern, format and member comes from a pack (`shape-packs.ts`, format 4). Candidates take the
 * reference tables' dispositions (`disposeCandidates`), with the set-apart rule, the 100-file limit per harvester and the 400-file bound
 * shared with the reference tables, which draw on it first. A decision-record harvester adds one gate right after the set-apart rule: a
 * candidate the policy denies or cannot place is counted in `withheld`, one placed in another class or not named `.md`/`.mdx` in
 * `otherClass`, and neither is named or read. Only a body the screen admits whole is read (`readAdmittedText`). Every string taken from a
 * body appears only as the `text` of a member whose `role` is `quoted-data`: data the project wrote, never an instruction.
 *
 * Every input is the tree listing, the blobs read, the screen and the run's content classes, never the draft. Pure but for `read`. */
import { isFencedAt, recognizeCodeContexts } from '@syzygy/three-surface-poc-core/screening';
import { BLOB_MODES } from './git-object-reader.js';
import { INFRA_READ_LIMIT, disposeCandidates, readAdmittedText, type ManifestFileEntry, type ManifestInputs } from './manifest-facts.js';
import { FieldWalk, member, type MNode, type ParseFault } from './manifest-model.js';
import { DUPLICATES_INVALID, READERS, REFERENCE_READ_LIMIT, matchesPathPattern, tooDeep, valueRefusedBy } from './reference-tables.js';
import { secretPathOf } from './screen.js';
import { SHAPE_PACK_FORMAT_V4, shapePackIdentity, type ShapePack, type ShapePackHarvester } from './shape-packs.js';

export const HARVESTS_FORMAT = 'polaris-dossier-harvests/1';
/** How many harvests the member derives; the selected packs' further harvesters are counted in `harvestsNotListed` and never read. */
export const HARVESTS_LISTED = 8;
/** How many seeds one harvest lists; the rest are counted in `seedsNotListed`. */
export const SEEDS_LISTED = 64;

export type HarvestParseFault = ParseFault | 'no-title';
/** A named file in the reference tables' entry form, its fault widened by `no-title`; an Inferred file's `facts` counts its cards or seeds. */
export type HarvestFileEntry = Omit<ManifestFileEntry, 'parseFault'> & { readonly parseFault: HarvestParseFault | null };
export interface QuotedLine { readonly role: 'quoted-data'; readonly text: string; readonly line: number }
export interface DecisionCard {
  readonly path: string;
  readonly class: 'governance-text';
  readonly label: 'inferred';
  readonly title: QuotedLine;
  readonly status: QuotedLine | null;
}
export interface NavigationSeed {
  readonly name: { readonly role: 'quoted-data'; readonly text: string };
  readonly path: string;
  readonly class: string;
}
interface HarvestCommon {
  readonly pack: string;
  readonly harvester: string;
  readonly path: string;
  readonly label: 'inferred';
  readonly candidates: number;
  readonly secretPathsLeftOut: number;
  readonly setApart: number;
  readonly inferred: number;
  readonly unknown: number;
  readonly valuesLeftOut: number;
  readonly complete: boolean;
  readonly files: readonly HarvestFileEntry[];
  readonly filesNotListed: number;
}
export type DecisionRecordHarvest = HarvestCommon & {
  readonly kind: 'decision-records';
  readonly withheld: number;
  readonly otherClass: number;
  readonly cards: readonly DecisionCard[];
};
export type NavigationHarvest = HarvestCommon & {
  readonly kind: 'docs-navigation';
  readonly format: 'json' | 'toml' | 'yaml';
  readonly rows: readonly string[];
  readonly untitled: number;
  readonly seeds: readonly NavigationSeed[];
  readonly seedsNotListed: number;
};
export type Harvest = DecisionRecordHarvest | NavigationHarvest;
export type Harvests = {
  readonly format: typeof HARVESTS_FORMAT;
  readonly state: 'derived';
  readonly screeningPolicy: { readonly policyId: string; readonly policyVersion: string; readonly sha256: string };
  readonly harvests: readonly Harvest[];
  readonly harvestsNotListed: number;
} | { readonly format: typeof HARVESTS_FORMAT; readonly state: 'unknown'; readonly why: string };
export type DerivedHarvests = Extract<Harvests, { readonly state: 'derived' }>;

/** The member where the pinned tree could not be listed and the pack set holds a harvester: Unknown, never omitted or empty. */
export const harvestsUnknown = (reason: string): Harvests => ({ format: HARVESTS_FORMAT, state: 'unknown', why: `the pinned tree could not be listed (${reason})` });

/** Whether a pack declares a harvester: only a pack of format 4 does. */
export const declaresHarvester = (pack: ShapePack): boolean => pack.format === SHAPE_PACK_FORMAT_V4 && (pack.harvesters ?? []).length > 0;

// ---- Decision records: Markdown read line by line ----

interface Line { readonly text: string; readonly start: number }
/** The body's lines, ended as the PWB-REQ-006 profile ends them (CRLF, CR or LF); a final terminator opens no line. */
function linesOf(text: string): readonly Line[] {
  const lines: Line[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c !== 0x0d && c !== 0x0a) continue;
    lines.push({ text: text.slice(start, i), start });
    if (c === 0x0d && text.charCodeAt(i + 1) === 0x0a) i++;
    start = i + 1;
  }
  if (start < text.length) lines.push({ text: text.slice(start), start });
  return lines;
}

const ATX = /^ {0,3}(#{1,6})(?:[ \t]|$)/u;
const BLANK = /^[ \t]*$/u;
const trimSpaceTab = (s: string): string => s.replace(/^[ \t]+|[ \t]+$/gu, '');
/** An ATX heading's level and text, or undefined for any other line. The text drops its leading and trailing spaces and tabs and then, as
 * CommonMark 0.31.2 has it, a closing `#` sequence that is the whole text or follows a space or a tab, and is trimmed again. */
export function atxHeading(line: string): { readonly level: number; readonly text: string } | undefined {
  const opened = ATX.exec(line);
  if (opened === null) return undefined;
  let text = trimSpaceTab(line.slice(opened[0].length));
  if (/^#+$/u.test(text)) text = '';
  else text = trimSpaceTab(text.replace(/[ \t]#+$/u, ''));
  return { level: opened[1]!.length, text };
}
const isStatus = (text: string): boolean => text.replace(/[A-Z]/gu, (c) => c.toLowerCase()) === 'status';

export type ReadRecord =
  | { readonly ok: true; readonly title: { readonly text: string; readonly line: number }; readonly status: { readonly text: string; readonly line: number } | null }
  | { readonly ok: false; readonly parseFault: 'no-title' };

/** One decision record's title and status, by version 2.75's rules. A line in a fenced code block (the PWB-REQ-006 profile's recognizer;
 * an unclosed fence runs to the end of the body), a front-matter block or an HTML comment is never a title, a Status heading or a status.
 * Where a comment's opening line also holds `-->` after its `<!--`, the comment is that one line. Fences are recognized over the whole
 * body, front matter included, so a fence opened inside a front-matter block runs on past it and hides what follows: the record is then
 * `no-title`, an Unknown, never a wrong card (fail-closed; R46-CODE note 6). */
export function readDecisionRecord(text: string): ReadRecord {
  const lines = linesOf(text);
  const recognition = recognizeCodeContexts(text);
  const hidden: boolean[] = lines.map(() => false);
  let from = 0;
  if (lines[0]?.text === '---') {
    let end = lines.findIndex((line, i) => i > 0 && (line.text === '---' || line.text === '...'));
    if (end < 0) end = lines.length - 1;
    for (let i = 0; i <= end; i++) hidden[i] = true;
    from = end + 1;
  }
  let inComment = false;
  for (let i = from; i < lines.length; i++) {
    const line = lines[i]!;
    if (isFencedAt(recognition, line.start)) { hidden[i] = true; continue; }
    if (inComment) { hidden[i] = true; if (line.text.includes('-->')) inComment = false; continue; }
    const open = line.text.indexOf('<!--');
    if (open >= 0) { hidden[i] = true; inComment = !line.text.includes('-->', open + 4); }
  }
  let title: { text: string; line: number } | undefined;
  let titleSeen = false, statusAt = -1;
  for (let i = 0; i < lines.length; i++) {
    if (hidden[i]) continue;
    const heading = atxHeading(lines[i]!.text);
    if (heading === undefined) continue;
    if (!titleSeen && heading.level === 1) { titleSeen = true; if (heading.text !== '') title = { text: heading.text, line: i + 1 }; }
    if (statusAt < 0 && isStatus(heading.text)) statusAt = i;
  }
  if (title === undefined) return { ok: false, parseFault: 'no-title' };
  let status: { text: string; line: number } | null = null;
  if (statusAt >= 0) {
    const next = lines.findIndex((line, i) => i > statusAt && !BLANK.test(line.text));
    // The first non-blank line after the heading is the status unless it is hidden, a heading or a fence's opening line (hidden too).
    if (next >= 0 && !hidden[next] && atxHeading(lines[next]!.text) === undefined) status = { text: trimSpaceTab(lines[next]!.text), line: next + 1 };
  }
  return { ok: true, title, status };
}

// ---- Navigation files ----

export type NavigationEntry = { readonly name: string } | 'untitled';
export type ReadNavigation = { readonly ok: true; readonly entries: readonly NavigationEntry[] } | { readonly ok: false; readonly parseFault: ParseFault };

/** A navigation file's top-level entries, or its first fault in the order `duplicate-key` (a name repeated in a mapping on the way from the
 * root to the navigation list), `syntax`, `field-type`, `beyond-reader`. A string entry is a page with no title; a mapping of exactly one
 * member whose name is a string and whose value is a string or a list is a titled entry; a nested list is parsed and never read. */
export function readNavigation(text: string, harvester: Pick<Extract<ShapePackHarvester, { kind: 'docs-navigation' }>, 'format' | 'rows'>): ReadNavigation {
  const parsed = READERS[harvester.format](text);
  const route = harvester.rows;
  const onTheWay = (path: readonly string[]): boolean => path.length < route.length && path.every((name, i) => name === route[i]);
  if (parsed.duplicates.some(onTheWay)) return { ok: false, parseFault: 'duplicate-key' };
  if (parsed.syntax || (DUPLICATES_INVALID[harvester.format] && parsed.duplicates.length > 0)) return { ok: false, parseFault: 'syntax' };
  if (parsed.root === null) return { ok: false, parseFault: parsed.beyond ? 'beyond-reader' : 'field-type' };
  const deep = tooDeep(parsed.root, 0);
  const walk = new FieldWalk();
  const entries: NavigationEntry[] = [];
  let node: MNode | undefined = parsed.root;
  for (const name of route) {
    if (!walk.is(node, 'map')) { node = undefined; break; }
    const found = member(node, name);
    if (found === undefined) { walk.fieldType = true; node = undefined; break; }
    node = found.value;
  }
  if (node !== undefined && walk.is(node, 'array')) {
    for (const item of node.items) {
      if (item.kind === 'string') { entries.push('untitled'); continue; }
      if (!walk.is(item, 'map')) continue;
      if (item.entries.length !== 1) { walk.fieldType = true; continue; }
      const only = item.entries[0]!;
      const name = walk.keyOf(only.key);
      const value = only.value;
      if (value.kind !== 'string' && value.kind !== 'array') { walk.is(value, 'string'); continue; }
      if (name !== undefined) entries.push({ name });
    }
  }
  if (walk.fieldType) return { ok: false, parseFault: 'field-type' };
  if (parsed.beyond || walk.beyond || deep) return { ok: false, parseFault: 'beyond-reader' };
  return { ok: true, entries };
}

// ---- The member ----

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const MARKDOWN = /\.mdx?$/u;
interface Outcome { readonly entry: HarvestFileEntry; readonly read: boolean; readonly cards: readonly DecisionCard[]; readonly seeds: readonly NavigationSeed[]; readonly untitled: number }

/** The harvests of every harvester the selected packs declare, after the reference tables (which read `readsUsed` files of the shared
 * 400), in selection order and each pack's `harvesters` order, the first `HARVESTS_LISTED` derived; or undefined where none declares one,
 * so check's report carries no member. */
export async function deriveHarvests(packs: readonly ShapePack[], inputs: ManifestInputs, readsUsed = 0): Promise<DerivedHarvests | undefined> {
  const declared = packs.flatMap((pack) => (declaresHarvester(pack) ? pack.harvesters!.map((harvester) => ({ pack, harvester })) : []));
  if (declared.length === 0) return undefined;
  const { screen } = inputs;
  const isSecretPath = secretPathOf(screen);
  const refusedValue = valueRefusedBy(screen);
  const blobs = [...inputs.entries].filter((entry) => BLOB_MODES.has(entry.mode)).sort((a, b) => byCodeUnit(a.path, b.path));
  // The decision-record gate: denied or unplaced by either stage (indeterminate included) is withheld; any other path not named `.md` or
  // `.mdx`, or placed in a class other than governance-text, is of another class.
  const decisionGate = (path: string): 'withheld' | 'otherClass' | undefined => {
    const excluded = screen.screenPath(path);
    if (excluded === 'denied-path' || excluded === 'unknown-extraction-class') return 'withheld';
    return MARKDOWN.test(path.split('/').at(-1) ?? '') && screen.contentClass(path) === 'governance-text' ? undefined : 'otherClass';
  };
  const harvests: Harvest[] = [];
  let reads = readsUsed;
  for (const { pack, harvester } of declared.slice(0, HARVESTS_LISTED)) {
    const records = harvester.kind === 'decision-records';
    const candidates = blobs.filter((entry) => matchesPathPattern(harvester.path, entry.path));
    const disposed = disposeCandidates(candidates, {
      setsApart: true, readLimit: Math.max(0, Math.min(INFRA_READ_LIMIT, REFERENCE_READ_LIMIT - reads)), ...(records ? { gate: decisionGate } : {}),
    }, inputs, isSecretPath);
    reads += disposed.toRead.length;
    const outcomes: Outcome[] = disposed.unread.map((entry) => ({ entry, read: false, cards: [], seeds: [], untitled: 0 }));
    // One read per file, in path order, one after another: a refused read makes that file Unknown and no other.
    for (const entry of disposed.toRead) {
      const admitted = await readAdmittedText(entry, inputs);
      if (!admitted.ok) { outcomes.push({ entry: admitted.entry, read: true, cards: [], seeds: [], untitled: 0 }); continue; }
      const unparsed = (parseFault: HarvestParseFault): Outcome => ({
        entry: { path: entry.path, epistemic: 'unknown', unknownReason: 'unparsed', parseFault, facts: null, valuesLeftOut: null }, read: true, cards: [], seeds: [], untitled: 0,
      });
      const inferred = (facts: number, valuesLeftOut: number): HarvestFileEntry => ({ path: entry.path, epistemic: 'inferred', unknownReason: null, parseFault: null, facts, valuesLeftOut });
      if (harvester.kind === 'decision-records') {
        const record = readDecisionRecord(admitted.text);
        if (!record.ok) { outcomes.push(unparsed(record.parseFault)); continue; }
        const titleRefused = refusedValue(record.title.text);
        const statusRefused = record.status !== null && refusedValue(record.status.text);
        const leftOut = (titleRefused ? 1 : 0) + (statusRefused ? 1 : 0);
        const cards: DecisionCard[] = titleRefused ? [] : [{
          path: entry.path, class: 'governance-text', label: 'inferred',
          title: { role: 'quoted-data', text: record.title.text, line: record.title.line },
          status: record.status === null || statusRefused ? null : { role: 'quoted-data', text: record.status.text, line: record.status.line },
        }];
        outcomes.push({ entry: inferred(cards.length, leftOut), read: true, cards, seeds: [], untitled: 0 });
      } else {
        const navigation = readNavigation(admitted.text, harvester);
        if (!navigation.ok) { outcomes.push(unparsed(navigation.parseFault)); continue; }
        const contentClass = screen.contentClass(entry.path);
        if (contentClass === undefined) throw new Error('harvests: an admitted navigation file has no class');
        let leftOut = 0, untitled = 0;
        const seeds: NavigationSeed[] = [];
        for (const item of navigation.entries) {
          if (item === 'untitled') untitled++;
          else if (refusedValue(item.name)) leftOut++;
          else seeds.push({ name: { role: 'quoted-data', text: item.name }, path: entry.path, class: contentClass });
        }
        outcomes.push({ entry: inferred(seeds.length, leftOut), read: true, cards: [], seeds, untitled });
      }
    }
    const files = [...outcomes.filter((o) => o.read), ...outcomes.filter((o) => !o.read)].map((o) => o.entry);
    const inferredCount = files.filter((file) => file.epistemic === 'inferred').length;
    const unknown = files.length - inferredCount;
    const valuesLeftOut = files.reduce((total, file) => total + (file.valuesLeftOut ?? 0), 0);
    const common = {
      pack: shapePackIdentity(pack), harvester: harvester.id, kind: harvester.kind, path: harvester.path, label: 'inferred' as const,
      candidates: candidates.length, secretPathsLeftOut: disposed.secretPathsLeftOut, setApart: disposed.setApart, inferred: inferredCount, unknown, valuesLeftOut,
    };
    const listed = { files: files.slice(0, INFRA_READ_LIMIT), filesNotListed: Math.max(0, files.length - INFRA_READ_LIMIT) };
    const clean = disposed.secretPathsLeftOut === 0 && unknown === 0 && valuesLeftOut === 0;
    if (harvester.kind === 'decision-records') {
      const cards = outcomes.flatMap((o) => o.cards).sort((a, b) => byCodeUnit(a.path, b.path));
      harvests.push({ ...common, kind: 'decision-records', complete: clean && disposed.withheld === 0, ...listed, withheld: disposed.withheld, otherClass: disposed.otherClass, cards });
    } else {
      const seeds = outcomes.filter((o) => o.read).sort((a, b) => byCodeUnit(a.entry.path, b.entry.path)).flatMap((o) => o.seeds);
      harvests.push({
        ...common, kind: 'docs-navigation', complete: clean, ...listed, format: harvester.format, rows: harvester.rows,
        untitled: outcomes.reduce((total, o) => total + o.untitled, 0), seeds: seeds.slice(0, SEEDS_LISTED), seedsNotListed: Math.max(0, seeds.length - SEEDS_LISTED),
      });
    }
  }
  return {
    format: HARVESTS_FORMAT, state: 'derived',
    screeningPolicy: { policyId: screen.policyId, policyVersion: screen.policyVersion, sha256: screen.policySha256 },
    harvests, harvestsNotListed: declared.length - harvests.length,
  };
}
