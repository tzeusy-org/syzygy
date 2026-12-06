import { isRecord } from '@syzygy/support';
import { MANIFEST_RECOGNIZERS } from './manifest-facts.js';
import {
  admittedDirectories, ROOT_SUBSYSTEM, SUBSYSTEM_CENTRALITY, SUBSYSTEM_PARTITION, SUBSYSTEM_PARTITION_FORMAT, SUBSYSTEM_PARTITION_WORDS,
  subsystemPartitionUnknown, type PartitionEntry, type PartitionScreen, type Subsystem, type SubsystemBasis, type SubsystemPartition,
} from './subsystem-partition.js';

/**
 * The render's subsystem partition (REQ-polaris-generation-034 version 2.100, review R-SUBSYS-SPEC-1 note 5): check's `subsystemPartition`
 * member, read back from the rendered revision's check record under its closed form, never derived again. The record lies within the
 * agent sessions' write reach, so every member is checked against its form, every path against the render's own listing and the run's
 * screen under rule `subsystem-partition` version 1's admission test, and the draft's entries against the rows. Any failure makes the
 * partition Unknown with a fixed why: no text from the record is ever shown. Pure.
 */

export const SUBSYSTEM_RECORD_WHY = {
  unlisted: 'the pinned tree could not be listed at this render',
  absent: 'the check record holds no subsystem partition',
  unknown: 'the check record holds the subsystem partition in its Unknown form',
  malformed: 'the check record\'s subsystem partition does not hold its closed form',
  withheld: 'the check record\'s subsystem partition names a path the run\'s screen does not admit',
  mismatch: 'the draft\'s subsystems entries do not match the check record\'s subsystem partition',
} as const;

const DERIVED_KEYS = 'basis,format,label,leftOut,ranking,rules,state,subsystems,words';
const UNKNOWN_KEYS = 'format,rules,state,why';
const ROW_KEYS = 'centrality,id,path,rank,rules';
const BASES: readonly SubsystemBasis[] = ['manifest', 'top-level', 'whole'];
const RULE_IDS: readonly string[] = MANIFEST_RECOGNIZERS.slice(0, 4).map((r) => r.rule.id);
const RULES_JSON = JSON.stringify([SUBSYSTEM_PARTITION, SUBSYSTEM_CENTRALITY].map(({ id, version }) => ({ rule: id, ruleVersion: version })));
const count = (value: unknown, least: number): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= least;
const keysOf = (value: Readonly<Record<string, unknown>>): string => Object.keys(value).sort().join(',');

/** The identities a v31 draft's `subsystems` entries name, each once, in the coverage rule's reading order: `cards`, then `deferred`. */
export function namedSubsystems(member: unknown): string[] {
  const named: string[] = [];
  if (!isRecord(member)) return named;
  for (const key of ['cards', 'deferred'] as const) {
    const list = member[key];
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      const id = isRecord(entry) ? entry['subsystem'] : undefined;
      if (typeof id === 'string' && !named.includes(id)) named.push(id);
    }
  }
  return named;
}

/** Check's partition as `member` holds it, or Unknown with a fixed why. `entries` is the render's listing (null where it could not be
 * listed), `drafted` the draft's `subsystems` member. */
export function subsystemPartitionOfRecord(member: unknown, entries: readonly PartitionEntry[] | null, screen: PartitionScreen, drafted: unknown): SubsystemPartition {
  const unknown = (why: string) => subsystemPartitionUnknown(why);
  if (member === undefined) return unknown(SUBSYSTEM_RECORD_WHY.absent);
  if (!isRecord(member)) return unknown(SUBSYSTEM_RECORD_WHY.malformed);
  if (member['state'] === 'unknown' && keysOf(member) === UNKNOWN_KEYS && member['format'] === SUBSYSTEM_PARTITION_FORMAT) return unknown(SUBSYSTEM_RECORD_WHY.unknown);
  if (keysOf(member) !== DERIVED_KEYS || member['state'] !== 'derived' || member['format'] !== SUBSYSTEM_PARTITION_FORMAT || member['label'] !== 'inferred'
    || member['words'] !== SUBSYSTEM_PARTITION_WORDS || JSON.stringify(member['rules']) !== RULES_JSON
    || !BASES.includes(member['basis'] as SubsystemBasis) || (member['ranking'] !== 'derived' && member['ranking'] !== 'unknown') || !count(member['leftOut'], 0)) {
    return unknown(SUBSYSTEM_RECORD_WHY.malformed);
  }
  const rows = member['subsystems'];
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > SUBSYSTEM_PARTITION.maximum + 1) return unknown(SUBSYSTEM_RECORD_WHY.malformed);
  const ranked = member['ranking'] === 'derived';
  const subsystems: Subsystem[] = [];
  const paths = new Set<string>();
  for (const [k, row] of rows.entries()) {
    if (!isRecord(row) || keysOf(row) !== ROW_KEYS || row['id'] !== `subsystem-${k + 1}` || typeof row['path'] !== 'string' || paths.has(row['path'])) return unknown(SUBSYSTEM_RECORD_WHY.malformed);
    if (row['path'] === ROOT_SUBSYSTEM && k !== 0) return unknown(SUBSYSTEM_RECORD_WHY.malformed);
    const rules = row['rules'];
    if (!Array.isArray(rules) || rules.some((rule) => typeof rule !== 'string' || !RULE_IDS.includes(rule)) || new Set(rules).size !== rules.length) return unknown(SUBSYSTEM_RECORD_WHY.malformed);
    const [centrality, rank] = [row['centrality'], row['rank']];
    if (ranked ? !count(centrality, 0) || !count(rank, 1) || (rank as number) > rows.length : centrality !== null || rank !== null) return unknown(SUBSYSTEM_RECORD_WHY.malformed);
    paths.add(row['path']);
    subsystems.push({ id: row['id'], path: row['path'], rules: rules as string[], centrality: centrality as number | null, rank: rank as number | null });
  }
  if (ranked && new Set(subsystems.map((s) => s.rank)).size !== subsystems.length) return unknown(SUBSYSTEM_RECORD_WHY.malformed);
  // Every path is re-screened against this render's own listing and the run's screen.
  if (entries === null) return unknown(SUBSYSTEM_RECORD_WHY.unlisted);
  const admitted = admittedDirectories(entries, screen);
  if (subsystems.some((s) => s.path !== ROOT_SUBSYSTEM && !admitted(s.path))) return unknown(SUBSYSTEM_RECORD_WHY.withheld);
  // The draft's entries name exactly the rows' identities, as the coverage rule that check passed reads them.
  const named = namedSubsystems(drafted);
  const ids = new Set(subsystems.map((s) => s.id));
  if (named.length !== ids.size || named.some((id) => !ids.has(id))) return unknown(SUBSYSTEM_RECORD_WHY.mismatch);
  return {
    format: SUBSYSTEM_PARTITION_FORMAT, state: 'derived', rules: JSON.parse(RULES_JSON) as SubsystemPartition['rules'], label: 'inferred',
    basis: member['basis'] as SubsystemBasis, words: SUBSYSTEM_PARTITION_WORDS, leftOut: member['leftOut'] as number,
    ranking: ranked ? 'derived' : 'unknown', subsystems,
  };
}
