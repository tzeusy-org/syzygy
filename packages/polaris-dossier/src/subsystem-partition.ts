import { manifestUnits } from './atlas.js';
import { secretOrUnder } from './derive.js';
import { BLOB_MODES } from './git-object-reader.js';
import { MANIFEST_RECOGNIZERS } from './manifest-facts.js';

/**
 * Subsystem exploration (REQ-polaris-generation-034 version 2.100, syzygy-fnry.10 with syzygy-3efd.49): rule `subsystem-partition`
 * version 1 divides the pinned tree into subsystems, and rule `subsystem-centrality` version 1 ranks them by how many other subsystems
 * import them. Pure: the caller lists the tree and reads the import edges; nothing here reads a blob, a size or a file body, calls a model
 * or fetches anything, and the same inputs give the same bytes.
 *
 * Check derives the partition into its check record (`subsystemPartition`) and prints it; the brief never carries it (design D2). The
 * render derives its own from its own listing.
 */

export const SUBSYSTEM_PARTITION_FORMAT = 'polaris-dossier-subsystem-partition/1';
export const SUBSYSTEM_PARTITION = { id: 'subsystem-partition', version: 1, minimum: 2, maximum: 500, blobs: 2000 } as const;
export const SUBSYSTEM_CENTRALITY = { id: 'subsystem-centrality', version: 1 } as const;
/** The partition's words, which the check report and the subsystems page print. */
export const SUBSYSTEM_PARTITION_WORDS = 'manifest: 2 to 500 outer unit directories; top-level: otherwise, more than 2000 blobs and 2 to 500 top-level directories; whole: otherwise';
export const ROOT_SUBSYSTEM = '.';

export type SubsystemBasis = 'manifest' | 'top-level' | 'whole';
export interface Subsystem {
  readonly id: string;
  readonly path: string;
  readonly rules: readonly string[];
  readonly centrality: number | null;
  readonly rank: number | null;
}
type Rules = readonly { readonly rule: string; readonly ruleVersion: number }[];
export type DerivedSubsystemPartition = {
  readonly format: typeof SUBSYSTEM_PARTITION_FORMAT;
  readonly state: 'derived';
  readonly rules: Rules;
  readonly label: 'inferred';
  readonly basis: SubsystemBasis;
  readonly words: typeof SUBSYSTEM_PARTITION_WORDS;
  readonly leftOut: number;
  readonly ranking: 'derived' | 'unknown';
  readonly subsystems: readonly Subsystem[];
};
export type SubsystemPartition =
  | DerivedSubsystemPartition
  | { readonly format: typeof SUBSYSTEM_PARTITION_FORMAT; readonly state: 'unknown'; readonly rules: Rules; readonly why: string };

/** The import edges as the ranking reads them: the listed `edges` of the check record's `importFacts` member and its `scanned`. */
export type SubsystemImports = { readonly state: 'derived'; readonly edges: readonly { readonly from: string; readonly to: string }[]; readonly scanned: number } | { readonly state: 'unknown' };

export interface PartitionEntry { readonly path: string; readonly mode: string }

/** The run's screen as the partition reads it: `isSecretPath` reads a path as a path and as text (`secretPathOf`), and `screenPath` is
 * the screen's path decision, `undefined` where it admits the path (no denied path, no detector match, a content class admits it). */
export interface PartitionScreen { readonly isSecretPath: (path: string) => boolean; readonly screenPath: (path: string) => unknown }

/** The regular blob modes: a file that can let a directory be named. */
const REGULAR_MODES: ReadonlySet<string> = new Set(['100644', '100755']);

/** The directories the screen admits as names (review R-SUBSYS-SPEC-1 finding 2, R10-CODE notes 1 and 5): those no detector matches, as
 * a path or as text, in their path or a leading directory; that no denied-path rule denies, nor any leading directory, read as a file
 * path; whose path holds no control character; and that hold at least one admitted file, a regular blob the screen admits by its path and
 * whose path and leading directories no detector matches. Stricter than rule `size-partition` version 1's candidate test, which it leaves
 * unchanged. */
export function admittedDirectories(entries: readonly PartitionEntry[], screen: PartitionScreen): (dir: string) => boolean {
  const holding = new Set<string>();
  for (const entry of entries) {
    if (!REGULAR_MODES.has(entry.mode) || screen.screenPath(entry.path) !== undefined) continue;
    const segments = entry.path.split('/');
    if (secretOrUnder(segments, screen.isSecretPath)) continue;
    for (let i = 1; i < segments.length; i++) holding.add(segments.slice(0, i).join('/'));
  }
  return (dir) => holding.has(dir) && !CONTROL.test(dir) && !secretOrUnder(dir.split('/'), screen.isSecretPath) && !deniedOrUnder(dir, screen);
}

/** A C0 or C1 control character or DEL (review R10-CODE note 5): a directory name holding one is left out, fail closed. */
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/u;

/** Whether the screen's denied-path rules deny the directory or a leading directory, each read as a file path (review R10-CODE note 1):
 * a directory named like a denied file (`secrets.json`, `x.pem`) is left out even where it holds admitted files. */
function deniedOrUnder(dir: string, screen: PartitionScreen): boolean {
  const segments = dir.split('/');
  return segments.some((_, i) => screen.screenPath(segments.slice(0, i + 1).join('/')) === 'denied-path');
}

const RULES: Rules = [SUBSYSTEM_PARTITION, SUBSYSTEM_CENTRALITY].map(({ id, version }) => ({ rule: id, ruleVersion: version }));
const RULE_ORDER: readonly string[] = MANIFEST_RECOGNIZERS.slice(0, 4).map((r) => r.rule.id);
const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const dirOf = (path: string): string => { const at = path.lastIndexOf('/'); return at < 0 ? ROOT_SUBSYSTEM : path.slice(0, at); };
/** Whether `dir` holds `path`: `.` holds every path, and any other directory the paths under it. */
const holds = (dir: string, path: string): boolean => dir === ROOT_SUBSYSTEM || path.startsWith(dir + '/');

export const subsystemPartitionUnknown = (why: string): SubsystemPartition => ({ format: SUBSYSTEM_PARTITION_FORMAT, state: 'unknown', rules: RULES, why });

/** The subsystem a path belongs to: the one whose path is the longest directory holding it, `.` holding every path. Null where none does
 * (only under a partition with no root subsystem, for a path outside every subsystem). */
export function subsystemOf(partition: Pick<DerivedSubsystemPartition, 'subsystems'>, path: string): Subsystem | null {
  let best: Subsystem | null = null;
  for (const subsystem of partition.subsystems) {
    if (!holds(subsystem.path, path)) continue;
    if (best === null || best.path === ROOT_SUBSYSTEM || (subsystem.path !== ROOT_SUBSYSTEM && subsystem.path.length > best.path.length)) best = subsystem;
  }
  return best;
}

/** Rule `subsystem-partition` version 1 over `entries` (null where the tree could not be listed, with `why`), then rule
 * `subsystem-centrality` version 1 over `imports`. */
export function deriveSubsystemPartition(entries: readonly PartitionEntry[] | null, screen: PartitionScreen,
  imports: SubsystemImports, why = 'the pinned tree could not be listed'): SubsystemPartition {
  if (entries === null) return subsystemPartitionUnknown(why);
  const admitted = admittedDirectories(entries, screen);
  const units = manifestUnits(entries, screen.isSecretPath);
  // Each candidate unit directory (the directory of a unit not set apart, other than `.`), with the rules of its units; a directory holding
  // a unit `atlas-cards` version 1 leaves out, or that the screen does not admit, is left out.
  const rulesByDir = new Map<string, Set<string>>();
  const unitLeftOut = new Set<string>();
  for (const unit of units) {
    const dir = dirOf(unit.path);
    if (dir === ROOT_SUBSYSTEM) continue;
    if (unit.leftOut) unitLeftOut.add(dir);
    const held = rulesByDir.get(dir);
    if (held === undefined) rulesByDir.set(dir, new Set([unit.rule])); else held.add(unit.rule);
  }
  const unitCandidates = [...rulesByDir.keys()];
  const unitDirs = unitCandidates.filter((dir) => !unitLeftOut.has(dir) && admitted(dir));
  const kept = new Set(unitDirs);
  const unitDirsLeftOut = unitCandidates.filter((dir) => !kept.has(dir));
  const outer = unitDirs.filter((dir) => !unitDirs.some((other) => other !== dir && holds(other, dir))).sort(byCodeUnit);
  // Every blob entry counts, screened or not: a count names nothing. A gitlink is no blob.
  const blobs = entries.filter((entry) => BLOB_MODES.has(entry.mode)).map((entry) => entry.path);
  let basis: SubsystemBasis;
  let dirs: { path: string; rules: readonly string[] }[];
  let leftOutDirs: readonly string[] = unitDirsLeftOut;
  const { minimum, maximum } = SUBSYSTEM_PARTITION;
  if (outer.length >= minimum && outer.length <= maximum) {
    basis = 'manifest';
    dirs = outer.map((path) => ({ path, rules: RULE_ORDER.filter((rule) => rulesByDir.get(path)!.has(rule)) }));
  } else {
    // Only admitted top-level directories count toward the bounds: a directory left out is no subsystem.
    const candidates = [...new Set(blobs.filter((path) => path.includes('/')).map((path) => path.slice(0, path.indexOf('/'))))].sort(byCodeUnit);
    const tops = candidates.filter((top) => admitted(top));
    if (blobs.length > SUBSYSTEM_PARTITION.blobs && tops.length >= minimum && tops.length <= maximum) {
      basis = 'top-level';
      dirs = tops.map((path) => ({ path, rules: [] }));
      leftOutDirs = candidates.filter((top) => !admitted(top));
    } else {
      basis = 'whole';
      dirs = [];
    }
  }
  const leftOut = leftOutDirs.length;
  const rooted = basis === 'whole' || blobs.some((path) => !dirs.some((dir) => holds(dir.path, path)));
  const ordered = [...(rooted ? [{ path: ROOT_SUBSYSTEM, rules: [] as readonly string[] }] : []), ...dirs];
  const shell = ordered.map((dir, i) => ({ id: `subsystem-${i + 1}`, path: dir.path, rules: dir.rules, centrality: null, rank: null }));
  const ranked = rank(shell, imports, leftOutDirs);
  return {
    format: SUBSYSTEM_PARTITION_FORMAT, state: 'derived', rules: RULES, label: 'inferred', basis, words: SUBSYSTEM_PARTITION_WORDS, leftOut,
    ranking: ranked === null ? 'unknown' : 'derived', subsystems: ranked ?? shell,
  };
}

/** Rule `subsystem-centrality` version 1: each subsystem's count of distinct other subsystems with an import edge into it, then ranks by
 * that count, greatest first, ties in partition order; null where no import was read. */
function rank(subsystems: readonly Subsystem[], imports: SubsystemImports, leftOutDirs: readonly string[]): Subsystem[] | null {
  if (imports.state !== 'derived' || imports.scanned === 0) return null;
  const partition = { subsystems };
  const into = new Map<string, Set<string>>(subsystems.map((s) => [s.id, new Set<string>()]));
  // An edge with an end under a directory the partition left out is not counted.
  const underLeftOut = (path: string): boolean => leftOutDirs.some((dir) => holds(dir, path));
  for (const edge of imports.edges) {
    if (underLeftOut(edge.from) || underLeftOut(edge.to)) continue;
    const from = subsystemOf(partition, edge.from), to = subsystemOf(partition, edge.to);
    if (from === null || to === null || from.id === to.id) continue;
    into.get(to.id)!.add(from.id);
  }
  const counted = subsystems.map((s, i) => ({ s, i, centrality: into.get(s.id)!.size }));
  const order = [...counted].sort((a, b) => b.centrality - a.centrality || a.i - b.i);
  const ranks = new Map(order.map((entry, k) => [entry.s.id, k + 1]));
  return counted.map(({ s, centrality }) => ({ ...s, centrality, rank: ranks.get(s.id)! }));
}

/** The subsystems in reading order: rank order where the ranking is derived, partition order otherwise. */
export const subsystemsInRankOrder = (partition: DerivedSubsystemPartition): readonly Subsystem[] =>
  partition.ranking === 'derived' ? [...partition.subsystems].sort((a, b) => a.rank! - b.rank!) : partition.subsystems;
