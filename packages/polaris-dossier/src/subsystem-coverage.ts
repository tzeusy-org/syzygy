import { isRecord } from '@syzygy/support';
import type { CheckFinding } from './check-model.js';
import { identityWords } from './finding-names.js';
import { subsystemOf, type SubsystemPartition, type Subsystem } from './subsystem-partition.js';

/** The subsystem coverage rule of REQ-polaris-generation-034 version 2.101 (syzygy-fnry.10 with syzygy-3efd.49): every subsystem of the
 * partition takes a card or a `deferred-by-budget` entry in a v31 draft's `subsystems` member, the most central carded first, and a card
 * cites only inside its subsystem. Pure. */

export const SUBSYSTEMS_FIELD = 'subsystems';
export const DEFERRED_BY_BUDGET = 'deferred-by-budget';
/** The most cards and the most deferrals a draft can hold: the most subsystems a partition can hold, 500 outer unit directories and `.`. */
export const SUBSYSTEM_LIST_LIMIT = 501;
export const SUBSYSTEM_RESPONSIBILITIES = Object.freeze([1, 6] as const);

export interface SubsystemCoverage { readonly subsystems: number; readonly carded: number; readonly deferred: number; readonly uncovered: number }

const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
const named = (s: Subsystem): string => `${s.id} (${JSON.stringify(s.path)})`;

/** The citations a card holds, with their JSON paths: every object in a `citations` list of its summary and responsibilities. */
function cardCitations(card: Readonly<Record<string, unknown>>, at: string): { at: string; path: unknown }[] {
  const blocks: [string, unknown][] = [[`${at}.summary`, card['summary']], ...list(card['responsibilities']).map((b, i): [string, unknown] => [`${at}.responsibilities[${i}]`, b])];
  return blocks.flatMap(([where, block]) => (isRecord(block)
    ? list(block['citations']).flatMap((c, k) => (isRecord(c) ? [{ at: `${where}.citations[${k}]`, path: c['path'] }] : [])) : []));
}

/** The coverage receipt's Unknown form (review R10-CODE note 6): the text `Unknown (<why>)`, never null and never a count. */
export type SubsystemCoverageUnknown = `Unknown (${string})`;
export const subsystemCoverageUnknown = (why: string): SubsystemCoverageUnknown => `Unknown (${why})`;

/** The findings and the coverage receipt for `doc`'s `subsystems` member under `partition`. Where the partition is Unknown no finding is
 * decided and the receipt is its Unknown form, with the partition's why. */
export function subsystemCoverage(doc: Readonly<Record<string, unknown>>, partition: SubsystemPartition): { findings: CheckFinding[]; coverage: SubsystemCoverage | SubsystemCoverageUnknown } {
  if (partition.state !== 'derived') return { findings: [], coverage: subsystemCoverageUnknown(partition.why) };
  const findings: CheckFinding[] = [];
  const member = isRecord(doc[SUBSYSTEMS_FIELD]) ? doc[SUBSYSTEMS_FIELD] : {};
  const byId = new Map(partition.subsystems.map((s) => [s.id, s]));
  const seen = new Set<string>();
  const carded: Subsystem[] = [], deferred: Subsystem[] = [];
  const read = (key: 'cards' | 'deferred', into: Subsystem[]): void => list(member[key]).forEach((entry, i) => {
    const at = `$.${SUBSYSTEMS_FIELD}.${key}[${i}].subsystem`;
    const id = isRecord(entry) ? entry['subsystem'] : undefined;
    const subsystem = typeof id === 'string' ? byId.get(id) : undefined;
    if (subsystem === undefined) {
      findings.push({ kind: 'subsystem-unknown', at, detail: `${identityWords(id)} names no subsystem of the partition` });
      return;
    }
    if (seen.has(subsystem.id)) {
      findings.push({ kind: 'subsystem-duplicate', at, detail: `${named(subsystem)} is already named; give each subsystem one card or one deferral` });
      return;
    }
    seen.add(subsystem.id);
    into.push(subsystem);
    if (key === 'cards' && isRecord(entry)) {
      for (const citation of cardCitations(entry, `$.${SUBSYSTEMS_FIELD}.cards[${i}]`)) {
        if (typeof citation.path === 'string' && subsystemOf(partition, citation.path)?.id !== subsystem.id) {
          findings.push({ kind: 'subsystem-card-scope', at: citation.at, detail: `the card of ${named(subsystem)} cites a file outside that subsystem` });
        }
      }
    }
  });
  read('cards', carded);
  read('deferred', deferred);
  for (const subsystem of partition.subsystems) {
    if (!seen.has(subsystem.id)) findings.push({ kind: 'subsystem-uncovered', at: `$.${SUBSYSTEMS_FIELD}`, detail: `${named(subsystem)} has neither a card nor a deferral` });
  }
  if (partition.ranking === 'derived' && carded.length > 0) {
    // The carded subsystem of greatest rank number: the least central carded one.
    const last = carded.reduce((a, b) => (b.rank! > a.rank! ? b : a));
    const least = Math.min(...carded.map((s) => s.centrality!));
    deferred.forEach((subsystem) => {
      if (subsystem.centrality! > least) {
        findings.push({ kind: 'subsystem-deferral-order', at: `$.${SUBSYSTEMS_FIELD}.deferred`, detail: `${named(subsystem)} is deferred but more central than the carded ${named(last)}; card the more central subsystem first` });
      }
    });
  }
  return { findings, coverage: { subsystems: partition.subsystems.length, carded: carded.length, deferred: deferred.length, uncovered: partition.subsystems.length - seen.size } };
}
