import { screenTextFailClosed } from './sec5-screen.js';
import type { CityProjection, OrrerySnapshot } from './types.js';

/**
 * REQ-orrery-map-surface-006 S1: Mechanical literal-label traceability,
 * marked truncation, explicit "Unknown" labels, and zero figurative/anthropomorphized
 * or SEC-5-leaked strings across 100% of rendered labels and table/machine text.
 */

export const FORBIDDEN_FIGURATIVE_PATTERNS: readonly RegExp[] = [
  /\bdowntown\b/iu,
  /\bmidtown\b/iu,
  /\bhighrise\b/iu,
  /\bmidrise\b/iu,
  /\bcbd\b/iu,
  /\bskyscraper\b/iu,
  /\bstepped towers?\b/iu,
  /\bdaylight maquette\b/iu,
  /\bsuburb\b/iu,
  /\blandmarks?\b/iu,
];

export interface TruncatedLabel {
  readonly display: string;
  readonly full: string;
  readonly truncated: boolean;
  readonly marker: '…' | null;
}

/**
 * Truncates long literal identifiers with an explicit `…` marker while keeping
 * the full untruncated literal text inspectable in detail and tabular views.
 */
export function truncateLabelMarked(literal: string, maxChars: number): TruncatedLabel {
  const safeMax = Math.max(4, Math.floor(maxChars));
  if (literal.length <= safeMax) {
    return { display: literal, full: literal, truncated: false, marker: null };
  }
  return {
    display: `${literal.slice(0, safeMax - 1)}…`,
    full: literal,
    truncated: true,
    marker: '…',
  };
}

export interface LabelAuditFinding {
  readonly location: string;
  readonly value: string;
  readonly reason: 'figurative-label' | 'sec5-leak' | 'missing-unknown-label' | 'untraceable-label';
}

export interface LabelAuditReport {
  readonly ok: boolean;
  readonly checkedStringCount: number;
  readonly findings: readonly LabelAuditFinding[];
}

/**
 * Sweeps 100% of districts, buildings, legend entries, analytical markers, and
 * tabular rows in a CityProjection against:
 * 1) zero figurative/anthropomorphized tokens (REQ-006 S1),
 * 2) zero SEC-5 secret/unclassifiable substrings (REQ-006 S2),
 * 3) explicit `"Unknown"` label on every Unknown entity,
 * 4) mechanical traceability of district/building/legend strings to artifact IDs,
 *    closed vocabularies, or adopted RFC9-26 registry templates.
 */
export function auditProjectionLabels(
  projection: CityProjection,
  snapshot: OrrerySnapshot,
): LabelAuditReport {
  const findings: LabelAuditFinding[] = [];
  let checkedStringCount = 0;

  const capNames = new Set(snapshot.capabilities.map((c) => c.name));
  const filePaths = new Set(snapshot.files.map((f) => f.path));

  const checkSurfaceString = (location: string, value: string): void => {
    checkedStringCount += 1;
    for (const pat of FORBIDDEN_FIGURATIVE_PATTERNS) {
      if (pat.test(value)) {
        findings.push({ location, value, reason: 'figurative-label' });
        break;
      }
    }
    const screened = screenTextFailClosed(value);
    if (!screened.ok) {
      findings.push({ location, value: '[SEC-5 withheld]', reason: 'sec5-leak' });
    }
  };

  checkSurfaceString('projection.viewTitle', projection.viewTitle);
  if (projection.analyticalMarker) {
    checkSurfaceString('projection.analyticalMarker', projection.analyticalMarker);
  }
  checkSurfaceString('projection.secretDisclosure.label', projection.secretDisclosure.label);
  if (projection.hiddenItems.persistentBanner) {
    checkSurfaceString('projection.hiddenItems.persistentBanner', projection.hiddenItems.persistentBanner);
  }

  for (const entry of projection.legend.entries) {
    checkSurfaceString(`legend:${entry.id}:title`, entry.title);
    checkSurfaceString(`legend:${entry.id}:legendSummary`, entry.legendSummary);
    checkSurfaceString(`legend:${entry.id}:unknownBehavior`, entry.unknownBehavior);
    checkSurfaceString(`legend:${entry.id}:freshnessBehavior`, entry.freshnessBehavior);
    for (const stop of entry.paletteStops ?? []) {
      checkSurfaceString(`legend:${entry.id}:stop`, stop.label);
    }
  }

  for (const d of projection.districts) {
    checkSurfaceString(`district:${d.id}:id`, d.id);
    checkSurfaceString(`district:${d.id}:label`, d.label);
    checkSurfaceString(`district:${d.id}:placementNote`, d.placementNote);
    if (d.sharedDisclosure) {
      checkSurfaceString(`district:${d.id}:sharedDisclosure`, d.sharedDisclosure);
    }
    if (d.kind === 'capability' && d.capabilityId !== null && d.annexOf === null) {
      if (!capNames.has(d.label)) {
        findings.push({ location: `district:${d.id}:label`, value: d.label, reason: 'untraceable-label' });
      }
    }
  }

  for (const b of projection.buildings) {
    checkSurfaceString(`building:${b.id}:label`, b.label);
    checkSurfaceString(`building:${b.id}:path`, b.path);
    checkSurfaceString(`building:${b.id}:districtLabel`, b.districtLabel);
    checkSurfaceString(`building:${b.id}:colorBand`, b.colorBand);
    checkSurfaceString(`building:${b.id}:heightReason`, b.explanation.heightReason);
    checkSurfaceString(`building:${b.id}:colorReason`, b.explanation.colorReason);
    checkSurfaceString(`building:${b.id}:proximityReason`, b.explanation.proximityReason);
    checkSurfaceString(`building:${b.id}:resourceKindReason`, b.explanation.resourceKindReason);
    if (!filePaths.has(b.path)) {
      findings.push({ location: `building:${b.id}:path`, value: b.path, reason: 'untraceable-label' });
    }
    if (b.epistemicLabel === 'unknown') {
      const hasExplicitUnknownText =
        b.unknownLabel === 'Unknown' ||
        /unknown/iu.test(b.colorBand) ||
        /unknown/iu.test(b.explanation.heightReason);
      if (!hasExplicitUnknownText) {
        findings.push({ location: `building:${b.id}:unknownLabel`, value: b.label, reason: 'missing-unknown-label' });
      }
    }
  }

  for (const row of projection.tableRows) {
    checkSurfaceString(`table:${row.buildingId}:path`, row.path);
    checkSurfaceString(`table:${row.buildingId}:districtLabel`, row.districtLabel);
    checkSurfaceString(`table:${row.buildingId}:colorBand`, row.colorBand);
    checkSurfaceString(`table:${row.buildingId}:heightMetric`, row.heightMetric);
  }

  return {
    ok: findings.length === 0,
    checkedStringCount,
    findings,
  };
}
