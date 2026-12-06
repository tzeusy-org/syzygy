import { manifestUnits } from './atlas.js';
import { BLOB_MODES } from './git-object-reader.js';
import { MANIFEST_RECOGNIZERS } from './manifest-facts.js';

/**
 * Subsystem exploration (REQ-polaris-generation-034 version 2.99, syzygy-fnry.10 with syzygy-3efd.49): rule `subsystem-partition`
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
export function deriveSubsystemPartition(entries: readonly PartitionEntry[] | null, isSecretPath: (path: string) => boolean,
  imports: SubsystemImports, why = 'the pinned tree could not be listed'): SubsystemPartition {
  if (entries === null) return subsystemPartitionUnknown(why);
  const units = manifestUnits(entries, isSecretPath);
  const leftOut = units.filter((unit) => unit.leftOut).length;
  // Each unit directory but `.`, with the rules of its units in the recognizers' order.
  const rulesByDir = new Map<string, Set<string>>();
  for (const unit of units) {
    if (unit.leftOut) continue;
    const dir = dirOf(unit.path);
    if (dir === ROOT_SUBSYSTEM) continue;
    const held = rulesByDir.get(dir);
    if (held === undefined) rulesByDir.set(dir, new Set([unit.rule])); else held.add(unit.rule);
  }
  const unitDirs = [...rulesByDir.keys()];
  const outer = unitDirs.filter((dir) => !unitDirs.some((other) => other !== dir && holds(other, dir))).sort(byCodeUnit);
  const blobs = entries.filter((entry) => BLOB_MODES.has(entry.mode)).map((entry) => entry.path);
  let basis: SubsystemBasis;
  let dirs: { path: string; rules: readonly string[] }[];
  const { minimum, maximum } = SUBSYSTEM_PARTITION;
  if (outer.length >= minimum && outer.length <= maximum) {
    basis = 'manifest';
    dirs = outer.map((path) => ({ path, rules: RULE_ORDER.filter((rule) => rulesByDir.get(path)!.has(rule)) }));
  } else {
    const tops = [...new Set(blobs.filter((path) => path.includes('/')).map((path) => path.slice(0, path.indexOf('/'))))]
      .filter((top) => !isSecretPath(top)).sort(byCodeUnit);
    if (blobs.length > SUBSYSTEM_PARTITION.blobs && tops.length >= minimum && tops.length <= maximum) {
      basis = 'top-level';
      dirs = tops.map((path) => ({ path, rules: [] }));
    } else {
      basis = 'whole';
      dirs = [];
    }
  }
  const rooted = basis === 'whole' || blobs.some((path) => !dirs.some((dir) => holds(dir.path, path)));
  const ordered = [...(rooted ? [{ path: ROOT_SUBSYSTEM, rules: [] as readonly string[] }] : []), ...dirs];
  const shell = ordered.map((dir, i) => ({ id: `subsystem-${i + 1}`, path: dir.path, rules: dir.rules, centrality: null, rank: null }));
  const ranked = rank(shell, imports);
  return {
    format: SUBSYSTEM_PARTITION_FORMAT, state: 'derived', rules: RULES, label: 'inferred', basis, words: SUBSYSTEM_PARTITION_WORDS, leftOut,
    ranking: ranked === null ? 'unknown' : 'derived', subsystems: ranked ?? shell,
  };
}

/** Rule `subsystem-centrality` version 1: each subsystem's count of distinct other subsystems with an import edge into it, then ranks by
 * that count, greatest first, ties in partition order; null where no import was read. */
function rank(subsystems: readonly Subsystem[], imports: SubsystemImports): Subsystem[] | null {
  if (imports.state !== 'derived' || imports.scanned === 0) return null;
  const partition = { subsystems };
  const into = new Map<string, Set<string>>(subsystems.map((s) => [s.id, new Set<string>()]));
  for (const edge of imports.edges) {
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
