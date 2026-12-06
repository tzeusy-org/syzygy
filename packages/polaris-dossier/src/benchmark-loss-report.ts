import { digestCanonicalJson, isDossierPagePath } from '@syzygy/polaris-generation-core/live';
import { isRecord } from '@syzygy/support';
import type { scoreBenchmark, BenchmarkRecord, BenchmarkVerdict, Dimension, Share, Term } from './benchmark-win-rule.js';
import type { BenchmarkRecordV3, BenchmarkVerdictV3, RUNS_PER_SUBJECT, scoreBenchmarkV3, subjectVerdict } from './benchmark-win-rule-v3.js';
import { isNormalisedLocator } from './launch-identity.js';

export const LOSS_INPUT_FORMAT = 'polaris-benchmark-loss-input/1';
const LOSS_WITNESSES_FORMAT = 'polaris-benchmark-loss-witnesses/1';
export const LOSS_JSON_LIMITS = { maxBytes: 2_097_152, maxNodes: 100_000, maxDepth: 16 };
export const REPAIR_CAP = 5;
const CAUSES = ['coverage', 'depth', 'prose', 'figure', 'navigation'] as const;
type Cause = typeof CAUSES[number];
type Comparison = 'benchmark' | 'maintainer-docs';
type Subject = BenchmarkRecord['subject'];

/** The caller has checked these exact protocol bytes against a pre-score freeze.
 * A margin is optional because protocols 1 and 3 do not fix one. A pass cannot supply it. */
export type FrozenLossProtocol = {
  readonly sha256: string;
  readonly maintainerDepthMargin?: number;
} & (
  | { readonly version: 1; readonly score: typeof scoreBenchmark }
  | {
    readonly version: 3;
    readonly score: typeof scoreBenchmarkV3;
    readonly subject: typeof subjectVerdict;
    readonly runsPerSubject: typeof RUNS_PER_SUBJECT;
  }
);
type LossRecord = BenchmarkRecord | BenchmarkRecordV3;
type ComparedVerdict = BenchmarkVerdict | BenchmarkVerdictV3;
interface GradedItem {
  readonly id: string;
  readonly polaris: number;
  readonly comparator: number;
  readonly possible: number;
}
interface MissedItem extends GradedItem {
  readonly basis: readonly string[];
}
type Attribution =
  | { readonly state: 'attributed'; readonly cause: Cause; readonly items: readonly MissedItem[]; readonly missedPoints: number }
  | { readonly state: 'Unknown'; readonly why: string };

interface RunSelection {
  readonly run: string;
  readonly countsForSubject: boolean;
  readonly subjectVerdict: ComparedVerdict['verdict'];
  readonly why?: string;
}

interface Loss {
  readonly runSelection?: RunSelection;
  readonly subject: Subject;
  readonly recordSha256: string;
  readonly opponent: BenchmarkRecord['opponent'];
  readonly dimension: Dimension;
  readonly comparison: Comparison;
  readonly against: Term['against'] | 'maintainer-docs';
  readonly why: string;
  readonly attribution: Attribution;
}
type Candidate = Loss & { readonly attribution: Extract<Attribution, { state: 'attributed' }> };
export interface RepairPacket {
  readonly comparison: Comparison;
  readonly cause: Cause;
  readonly largestLoss: number;
  readonly candidates: readonly Candidate[];
}

type Ceiling =
  | { readonly state: 'Unknown'; readonly why: string }
  | { readonly state: 'within-margin' | 'loss'; readonly polaris: Share; readonly maintainer: Share; readonly gap: number; readonly margin: number };
interface Assessment {
  readonly runSelection?: RunSelection;
  readonly subject: Subject;
  readonly recordSha256: string;
  readonly opponent: BenchmarkRecord['opponent'];
  readonly verdict: 'win' | 'loss' | 'unresolved';
  readonly open: readonly { readonly dimension: Dimension; readonly term: Term }[];
  readonly maintainerDepth: Ceiling;
}
export interface LossReport {
  readonly losses: readonly Loss[];
  readonly format: 'polaris-benchmark-loss-report/1';
  readonly pass: number;
  readonly protocolSha256: string;
  readonly label: 'Inferred';
  readonly assessments: readonly Assessment[];
  readonly selected: readonly RepairPacket[];
  readonly overflow: readonly RepairPacket[];
}

const compare = (left: string, right: string): number => left < right ? -1 : left > right ? 1 : 0;
const hexDigest = /^[a-f0-9]{64}$/u;
const safePage = (value: unknown): value is string => isDossierPagePath(value) && /^[a-zA-Z0-9_/.-]+\.html$/u.test(value);
const itemId = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,99}$/u;
const unknown = (why: string): { readonly state: 'Unknown'; readonly why: string } => ({ state: 'Unknown', why });

// V1 grades each fact in half points. V3 averages facts by question and
// records aggregate share points to six decimal places (benchmark_v3_tally.py).
// Rank in integer units so a packet's order is independent of addition order.
const pointScale = (protocol: FrozenLossProtocol): number => protocol.version === 3 ? 1_000_000 : 2;
const unitsOf = (amount: number, scale: number): number => Math.round(amount * scale);

function readShare(value: unknown, scale: number): Share | undefined {
  if (!isRecord(value) || typeof value.awarded !== 'number' || typeof value.possible !== 'number'
    || !Number.isSafeInteger(value.possible) || value.possible <= 0 || value.awarded < 0 || value.awarded > value.possible) return undefined;
  const units = unitsOf(value.awarded, scale);
  if (!Number.isSafeInteger(units) || units / scale !== value.awarded) return undefined;
  return { awarded: value.awarded, possible: value.possible };
}

function readGrade(value: unknown, scale: number): GradedItem | undefined {
  if (!isRecord(value) || typeof value.id !== 'string' || !itemId.test(value.id)) return undefined;
  const polaris = readShare({ awarded: value.polaris, possible: value.possible }, scale);
  const comparator = readShare({ awarded: value.comparator, possible: value.possible }, scale);
  if (polaris === undefined || comparator === undefined || (scale === 1_000_000 && polaris.possible !== 1)) return undefined;
  return { id: value.id, polaris: polaris.awarded, comparator: comparator.awarded, possible: polaris.possible };
}

function pageBasis(value: unknown): readonly string[] | undefined {
  if (!Array.isArray(value) || value.length === 0 || !value.every(safePage)) return undefined;
  const pages = new Set(value);
  return pages.size === value.length ? [...pages].sort(compare) : undefined;
}

function boundWitnesses(value: unknown): ReadonlyMap<string, Readonly<Record<string, unknown>> | undefined> {
  const runs = new Map<string, Readonly<Record<string, unknown>> | undefined>();
  if (!isRecord(value) || value.format !== LOSS_WITNESSES_FORMAT || !Array.isArray(value.runs)) return runs;
  for (const run of value.runs) {
    if (!isRecord(run) || typeof run.recordSha256 !== 'string' || !hexDigest.test(run.recordSha256)) continue;
    runs.set(run.recordSha256, runs.has(run.recordSha256) ? undefined : run);
  }
  return runs;
}

function bindsRecord(witness: unknown, record: LossRecord, recordSha256: string): witness is Readonly<Record<string, unknown>> {
  return isRecord(witness) && witness.recordSha256 === recordSha256 && witness.protocolSha256 === record.protocolSha256
    && witness.pass === record.pass && witness.opponent === record.opponent
    && witness.run === ('run' in record ? record.run : null)
    && isRecord(witness.subject) && witness.subject.repository === record.subject.repository && witness.subject.commit === record.subject.commit;
}

function inventoriesPages(value: unknown): value is { readonly pages: number; readonly perPageWords: Readonly<Record<string, number>> } {
  return isRecord(value) && isRecord(value.perPageWords) && value.pages === Object.keys(value.perPageWords).length
    && Object.entries(value.perPageWords).every(([page, words]) => safePage(page) && typeof words === 'number' && Number.isSafeInteger(words) && words >= 0);
}

function indexedGrades(rows: unknown, shares: readonly [Share | null, Share | null], scale: number): ReadonlyMap<string, GradedItem> | undefined {
  if (!Array.isArray(rows) || rows.length === 0) return undefined;
  const grades = new Map<string, GradedItem>();
  let possible = 0;
  let polaris = 0;
  let comparator = 0;
  for (const row of rows) {
    const grade = readGrade(row, scale);
    if (grade === undefined || grades.has(grade.id)) return undefined;
    grades.set(grade.id, grade);
    possible += grade.possible;
    polaris += unitsOf(grade.polaris, scale);
    comparator += unitsOf(grade.comparator, scale);
  }
  if (![possible * scale, polaris, comparator].every(Number.isSafeInteger)) return undefined;
  // V3 rounds each question projection while the frozen tally rounds the sum once.
  const rounding = scale === 2 ? 0 : Math.floor((grades.size + 1) / 2);
  const matches = (share: Share | null, scored: number): boolean => share !== null && share.possible === possible
    && Math.abs(unitsOf(share.awarded, scale) - scored) <= rounding;
  return matches(shares[0], polaris) && matches(shares[1], comparator) ? grades : undefined;
}

function retainedMisses(
  witness: Readonly<Record<string, unknown>>, dimension: Dimension, comparison: Comparison, cause: Cause,
  shares: readonly [Share | null, Share | null], scale: number,
): ReadonlyMap<string, MissedItem> | undefined {
  if (!Array.isArray(witness.comparisons) || !witness.comparisons.every(isRecord) || !inventoriesPages(witness.pageInventory)) return undefined;
  const matches = witness.comparisons.filter((entry) => entry.dimension === dimension && entry.comparison === comparison);
  if (matches.length !== 1) return undefined;
  const entry = matches[0]!;
  const grades = indexedGrades(entry.grades, shares, scale);
  if (grades === undefined || !isRecord(entry.assessor) || entry.assessor.cause !== cause
    || !Array.isArray(entry.assessor.links) || entry.assessor.links.length === 0) return undefined;
  const pages = witness.pageInventory.perPageWords;
  const misses = new Map<string, MissedItem>();
  for (const link of entry.assessor.links) {
    if (!isRecord(link) || typeof link.id !== 'string' || misses.has(link.id)) return undefined;
    const grade = grades.get(link.id);
    const basis = pageBasis(link.basis);
    if (grade === undefined || grade.polaris >= grade.comparator || basis === undefined
      || basis.some((page) => !Object.hasOwn(pages, page))) return undefined;
    misses.set(grade.id, { ...grade, basis });
  }
  return misses;
}

function attributionFor(
  value: unknown, dimension: Dimension, comparison: Comparison, recordSha256: string, scale: number,
  witness: Readonly<Record<string, unknown>> | undefined, shares?: readonly [Share | null, Share | null],
): Attribution {
  if (value === undefined || value === null) return unknown('no item attribution was recorded');
  if (!Array.isArray(value) || !value.every(isRecord)) return unknown('the item attribution list is malformed');
  const matches = value.filter((claim) => claim.dimension === dimension && claim.comparison === comparison);
  if (matches.length === 0) return unknown('no item attribution was recorded for this comparison and dimension');
  if (matches.length !== 1) return unknown('more than one attribution was supplied for this record and dimension');
  const match = matches[0]!;
  const cause = CAUSES.find((one) => one === match.cause);
  if (match.recordSha256 !== recordSha256 || cause === undefined || !Array.isArray(match.items) || match.items.length === 0) {
    return unknown('the attribution lacks a record binding, fixed cause or missed items');
  }
  if (shares === undefined) return unknown('there is no independently supported item-grade comparison for this loss');
  if (witness === undefined) return unknown('no independently retained witness binds this exact benchmark record and run');
  const retained = retainedMisses(witness, dimension, comparison, cause, shares, scale);
  if (retained === undefined || retained.size !== match.items.length) {
    return unknown('the retained grades and assessor page links do not support this attribution');
  }
  const items: MissedItem[] = [];
  const ids = new Set<string>();
  for (const raw of match.items) {
    const item = readGrade(raw, scale);
    const basis = isRecord(raw) ? pageBasis(raw.basis) : undefined;
    const exact = item === undefined ? undefined : retained.get(item.id);
    if (exact === undefined || item === undefined || ids.has(item.id) || basis === undefined
      || exact.polaris !== item.polaris || exact.comparator !== item.comparator || exact.possible !== item.possible
      || exact.basis.length !== basis.length || exact.basis.some((page, index) => page !== basis[index])) {
      return unknown('a claimed item, grade or page link differs from the retained run evidence');
    }
    ids.add(item.id);
    items.push(exact);
  }
  const missed = items.reduce((total, item) => total + unitsOf(item.comparator, scale) - unitsOf(item.polaris, scale), 0);
  return { state: 'attributed', cause, items: items.sort((a, b) => compare(a.id, b.id)), missedPoints: missed / scale };
}

function maintainerDepth(value: unknown, record: LossRecord, recordSha256: string, protocol: FrozenLossProtocol): Ceiling {
  const margin = protocol.maintainerDepthMargin;
  if (margin === undefined) return unknown('the frozen protocol does not define a maintainer-depth margin');
  if (!isRecord(value)) return unknown('no maintainer-depth measurement was recorded');
  if (value.protocolSha256 !== protocol.sha256 || value.recordSha256 !== recordSha256) {
    return unknown('the maintainer measurement does not bind the same protocol and benchmark record');
  }
  const polaris = readShare(record.artifactAlone.polaris.depth, pointScale(protocol));
  const maintainer = readShare(value.depth, pointScale(protocol));
  if (polaris === undefined || maintainer === undefined || polaris.possible !== maintainer.possible) {
    return unknown('same-key depth scores are unavailable for the dossier and maintainer documents');
  }
  const gap = (maintainer.awarded - polaris.awarded) / polaris.possible;
  return { state: gap > margin ? 'loss' : 'within-margin', polaris, maintainer, gap, margin };
}

function readingShares(record: LossRecord, dimension: Dimension): readonly [Share | null, Share | null] | undefined {
  if ((dimension === 'comprehension' || dimension === 'depth') && record.withAsking !== null) {
    return [record.withAsking.polaris[dimension], record.withAsking.sourceReader[dimension]];
  }
  return undefined;
}

function inspectRecord(
  entry: unknown, pass: number, protocol: FrozenLossProtocol, index: number, witnesses: ReturnType<typeof boundWitnesses>,
) {
  if (!isRecord(entry)) throw new Error(`records[${index}]: expected a benchmark record entry`);
  const scored = protocol.score(entry.record, protocol.sha256);
  if (!scored.ok) {
    // V3 diagnostics can quote untrusted model IDs. Name the refused fields
    // without forwarding field values across the report's screening boundary.
    const details = protocol.version === 3
      ? `the frozen benchmark rule refused these fields: ${scored.refusals.map((message) => message.split(':', 1)[0]).join(', ')}`
      : scored.refusals.join(', ');
    throw new Error(`records[${index}]: ${details}`);
  }
  const record = entry.record as LossRecord;
  const scale = pointScale(protocol);
  if (protocol.version === 3 && !itemId.test((record as BenchmarkRecordV3).run)) {
    throw new Error(`records[${index}]: expected a stable run identifier`);
  }
  if (record.pass !== pass || !isNormalisedLocator(record.subject.repository) || !/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/u.test(record.subject.commit)) {
    throw new Error(`records[${index}]: expected this corpus pass, a normalized repository locator and an exact commit`);
  }
  const subject = { repository: record.subject.repository, commit: record.subject.commit };
  const recordSha256 = digestCanonicalJson(record, LOSS_JSON_LIMITS).digest;
  const retained = witnesses.get(recordSha256);
  const witness = bindsRecord(retained, record, recordSha256) ? retained : undefined;
  const { lost, open, terms, verdict } = scored.verdict;
  const common = { subject, recordSha256, opponent: record.opponent };
  const losses: Loss[] = lost.map((dimension) => ({
    ...common, dimension, comparison: 'benchmark', against: terms[dimension].against, why: terms[dimension].why,
    attribution: attributionFor(entry.attributions, dimension, 'benchmark', recordSha256, scale, witness, readingShares(record, dimension)),
  }));
  const ceiling = maintainerDepth(entry.maintainerDepth, record, recordSha256, protocol);
  if (ceiling.state === 'loss') {
    losses.push({
      ...common, dimension: 'depth', comparison: 'maintainer-docs', against: 'maintainer-docs',
      why: `depth gap ${ceiling.gap} exceeds frozen margin ${ceiling.margin}`,
      attribution: attributionFor(entry.attributions, 'depth', 'maintainer-docs', recordSha256, scale, witness, [ceiling.polaris, ceiling.maintainer]),
    });
  }
  const assessment: Assessment = {
    ...common, verdict, open: open.map((dimension) => ({ dimension, term: terms[dimension] })), maintainerDepth: ceiling,
  };
  return { losses, assessment, verdict: scored.verdict };
}

function rankedPackets(losses: readonly Loss[]): readonly RepairPacket[] {
  const candidates = new Map<string, Candidate>();
  // The input losses are sorted, so ties among opponents pick the same record on every replay.
  for (const loss of losses) {
    if (loss.attribution.state !== 'attributed') continue;
    const key = JSON.stringify([loss.subject.repository, loss.dimension, loss.comparison]);
    const incumbent = candidates.get(key);
    if (incumbent === undefined || loss.attribution.missedPoints > incumbent.attribution.missedPoints) {
      candidates.set(key, { ...loss, attribution: loss.attribution });
    }
  }

  const groups = new Map<string, Candidate[]>();
  for (const candidate of candidates.values()) {
    const key = JSON.stringify([candidate.comparison, candidate.attribution.cause]);
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [candidate]);
    else group.push(candidate);
  }
  const packets = [...groups.values()].map((group): RepairPacket => {
    group.sort((a, b) => b.attribution.missedPoints - a.attribution.missedPoints);
    const largest = group[0]!;
    return { comparison: largest.comparison, cause: largest.attribution.cause, largestLoss: largest.attribution.missedPoints, candidates: group };
  });
  return packets.sort((a, b) => b.largestLoss - a.largestLoss || compare(a.comparison, b.comparison) || compare(a.cause, b.cause));
}

function groupRecords(entries: readonly ReturnType<typeof inspectRecord>[]): readonly ReturnType<typeof inspectRecord>[][] {
  const groups = new Map<string, ReturnType<typeof inspectRecord>[]>();
  const subjectCommits = new Map<string, string>();
  for (const entry of entries) {
    const { subject: { repository, commit }, opponent } = entry.assessment;
    const firstCommit = subjectCommits.get(repository);
    if (firstCommit !== undefined && firstCommit !== commit) throw new Error('each repository needs one pinned subject commit');
    subjectCommits.set(repository, commit);
    const key = JSON.stringify([repository, opponent]);
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [entry]);
    else group.push(entry);
  }
  return [...groups.entries()].sort(([left], [right]) => compare(left, right))
    .map(([, group]) => group.sort((a, b) => compare(runOf(a.verdict), runOf(b.verdict))));
}

const runOf = (verdict: ComparedVerdict): string => 'run' in verdict ? verdict.run : '';

function v3Verdict(verdict: ComparedVerdict): BenchmarkVerdictV3 {
  if (!('run' in verdict)) throw new Error('the frozen v3 rule did not return a run verdict');
  return verdict;
}

/** Report only measured losses. Each frozen scorer adjudicates its terms.
 * V3 selects the weaker run with the frozen subject rule. The CLI supplies
 * retained evidence from its fixed trusted Git artifact, separate from the pass. */
export function reportBenchmarkLosses(value: unknown, protocol: FrozenLossProtocol, retainedEvidence?: unknown): LossReport {
  if (!hexDigest.test(protocol.sha256) || typeof protocol.score !== 'function' || (protocol.maintainerDepthMargin !== undefined
    && (!Number.isFinite(protocol.maintainerDepthMargin) || protocol.maintainerDepthMargin < 0 || protocol.maintainerDepthMargin > 1))) {
    throw new Error('invalid frozen protocol binding');
  }
  if (!isRecord(value) || value.format !== LOSS_INPUT_FORMAT || typeof value.pass !== 'number' || !Number.isSafeInteger(value.pass)
    || value.pass < 1 || !Array.isArray(value.records) || value.protocolSha256 !== protocol.sha256) {
    throw new Error('expected a positive corpus pass and benchmark records under the frozen protocol digest');
  }
  const pass = value.pass;
  const witnesses = boundWitnesses(retainedEvidence);
  const entries = value.records.map((record, index) => inspectRecord(record, pass, protocol, index, witnesses));
  const groups = groupRecords(entries);
  const losses: Loss[] = [];
  const assessments: Assessment[] = [];
  const attributableLosses: Loss[] = [];
  for (const group of groups) {
    if (protocol.version === 3) {
      const scored = group.map(({ verdict }) => v3Verdict(verdict));
      const subject = protocol.subject(scored);
      if (!subject.ok && group.length >= protocol.runsPerSubject) {
        throw new Error(`the frozen rule refused this subject: ${subject.refusals.join(', ')}`);
      }
      for (const { assessment, losses: runLosses, verdict } of group) {
        const run = v3Verdict(verdict).run;
        const runSelection: RunSelection = subject.ok
          ? { run, countsForSubject: run === subject.weaker, subjectVerdict: subject.verdict.verdict }
          : { run, countsForSubject: false, subjectVerdict: 'unresolved', why: subject.refusals.join(', ') };
        const labeled = runLosses.map((loss) => ({ ...loss, runSelection }));
        assessments.push({ ...assessment, runSelection });
        losses.push(...labeled);
        if (runSelection.countsForSubject) attributableLosses.push(...labeled);
      }
    } else {
      if (group.length !== 1) throw new Error('each repository needs one selected benchmark record per named opponent');
      const only = group[0]!;
      assessments.push(only.assessment);
      losses.push(...only.losses);
      attributableLosses.push(...only.losses);
    }
  }
  const packets = rankedPackets(attributableLosses);
  return {
    losses, format: 'polaris-benchmark-loss-report/1', pass, protocolSha256: protocol.sha256, label: 'Inferred',
    assessments,
    selected: packets.slice(0, REPAIR_CAP),
    overflow: packets.slice(REPAIR_CAP),
  };
}
