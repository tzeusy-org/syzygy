import { sha256 } from '@syzygy/support';
import { REPAIR_CAP, type LossReport } from './benchmark-loss-report.js';

export interface RepairIssue {
  readonly id: string;
  readonly planSha256: string;
  readonly packetSha256: string;
  readonly title: string;
  readonly body: string;
}
type IssueBinding = Pick<RepairIssue, 'id' | 'planSha256' | 'packetSha256'>;

export interface RepairTracker {
  /** Includes closed issues. Read failure must throw, never return an empty result. */
  readonly read: (ids: readonly string[]) => readonly IssueBinding[];
  /** The target must enforce uniqueness by explicit issue ID. An uncertain create is read back. */
  readonly create: (issue: RepairIssue) => void;
}

interface FilingReceipt {
  readonly state: 'complete' | 'incomplete';
  readonly confirmed: readonly string[];
  readonly why?: string;
}

export function repairIssues(report: LossReport): readonly RepairIssue[] {
  const planSha256 = sha256(JSON.stringify(report));
  return report.selected.map((packet, index) => {
    const id = `syzygy-r18p${report.pass}s${index + 1}`;
    const packetJson = JSON.stringify(packet, null, 2);
    return {
      id,
      planSha256,
      packetSha256: sha256(packetJson),
      title: `Repair Polaris benchmark loss in ${packet.cause} (pass ${report.pass})`,
      body: [
        '[Inferred] Benchmark loss and attributed missed items.',
        '',
        '```json',
        packetJson,
        '```',
        '',
        `Corpus pass ${report.pass}, frozen protocol ${report.protocolSha256}.`,
        `Loss report SHA-256 ${planSha256}.`,
      ].join('\n'),
    };
  });
}

function matches(actual: IssueBinding, expected: RepairIssue | undefined): boolean {
  return expected !== undefined && actual.id === expected.id
    && actual.planSha256 === expected.planSha256 && actual.packetSha256 === expected.packetSha256;
}

/** One fixed slot per rank per pass. The lowest slot pins the plan before any later write.
 * A retry confirms the same evidence, even when a previous invocation died after create.
 * Conflicting evidence for a used pass cannot reshuffle ranks into new issues. */
export function fileRepairIssues(pass: number, issues: readonly RepairIssue[], tracker: RepairTracker): FilingReceipt {
  const confirmed: string[] = [];
  const incomplete = (why: string): FilingReceipt => ({ state: 'incomplete', confirmed, why });
  if (issues.length === 0) return { state: 'complete', confirmed };
  const slots = Array.from({ length: REPAIR_CAP }, (_, rank) => `syzygy-r18p${pass}s${rank + 1}`);
  if (issues.length > REPAIR_CAP || issues.some((issue, index) => issue.id !== slots[index] || issue.planSha256 !== issues[0]!.planSha256)) {
    return incomplete('repair issues do not match the fixed pass slots');
  }
  let existing: readonly IssueBinding[];
  try { existing = tracker.read(slots); } catch { return incomplete('cannot read existing repair slots'); }
  if (existing.some((actual) => !matches(actual, issues.find((expected) => expected.id === actual.id)))) {
    return incomplete('an existing repair slot has a different pass plan or packet; resume from its original loss report');
  }
  for (const issue of issues) {
    if (existing.some((actual) => actual.id === issue.id)) {
      confirmed.push(issue.id);
      continue;
    }
    try { tracker.create(issue); } catch { /* A competing writer or lost response may still have created the exact slot. */ }
    let readback: readonly IssueBinding[];
    try { readback = tracker.read([issue.id]); } catch { return incomplete(`cannot confirm ${issue.id}; retry the same pass plan`); }
    if (readback.length !== 1 || !matches(readback[0]!, issue)) {
      return incomplete(`cannot confirm ${issue.id} with this plan and packet; retry from the original loss report`);
    }
    confirmed.push(issue.id);
  }
  return { state: 'complete', confirmed };
}
