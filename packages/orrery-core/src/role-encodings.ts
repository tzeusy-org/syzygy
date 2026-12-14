import type { ChannelRegistryEntry } from './types.js';

/**
 * Checked-in pairwise-distinct 10-role reserved visual encoding table
 * (RFC9-24, RFC9-25, RFC9-27, RFC9-40, RFC9-56, RFC9-57; REQ-orrery-map-surface-005 S3).
 *
 * Every role carries a pairwise-distinct 4-tuple `(surfaceGeometry, borderWireframe,
 * badgePlate, textLabel)` that holds across all zoom levels. No lens ramp may vary
 * chroma/saturation (RFC9-25) or repurpose any reserved epistemic, sibling, or
 * freshness treatment.
 */

export type ReservedVisualRoleId =
  | 'contradicted'
  | 'dismissed-by-decision'
  | 'unadopted-draft'
  | 'editorial-draft'
  | 'stale'
  | 'broken'
  | 'superseded'
  | 'diff-shrunk-or-deleted-ghost'
  | 'proposed-speculative'
  | 'work-construction';

export interface RoleEncodingTuple {
  readonly role: ReservedVisualRoleId;
  readonly surfaceGeometry: string;
  readonly borderWireframe: string;
  readonly badgePlate: string;
  readonly textLabel: string;
  readonly allowedGreen: false;
  readonly allowedSolid: boolean;
  readonly nonCitable?: boolean;
  readonly requiresReasonAndExpiry?: boolean;
  readonly requiresAgePlate?: boolean;
  readonly preservesLastGood?: boolean;
  readonly consumesMeasuredChannel: false;
  readonly authority: string;
}

export const RESERVED_ROLE_ENCODINGS: readonly RoleEncodingTuple[] = [
  {
    role: 'contradicted',
    surfaceGeometry: 'split-hatched-achromatic-slate',
    borderWireframe: 'crimson-double-dash-8-3',
    badgePlate: 'conflict-exclamation-plate',
    textLabel: 'Contradicted (Unknown)',
    allowedGreen: false,
    allowedSolid: false,
    consumesMeasuredChannel: false,
    authority: 'RFC2-24 / RFC9-20 / RFC9-24',
  },
  {
    role: 'dismissed-by-decision',
    surfaceGeometry: 'muted-neutral-struck-plinth',
    borderWireframe: 'slate-dotted-2-3',
    badgePlate: 'dismissed-reason-expiry-plate',
    textLabel: 'Dismissed by decision',
    allowedGreen: false,
    allowedSolid: true,
    requiresReasonAndExpiry: true,
    consumesMeasuredChannel: false,
    authority: 'RFC9-24 / RFC9-27',
  },
  {
    role: 'unadopted-draft',
    surfaceGeometry: 'transparent-proposed-outline',
    borderWireframe: 'indigo-dashed-4-4',
    badgePlate: 'unadopted-draft-plate',
    textLabel: 'Unadopted draft',
    allowedGreen: false,
    allowedSolid: false,
    consumesMeasuredChannel: false,
    authority: 'VIS-4 / RFC9-5 / RFC9-24',
  },
  {
    role: 'editorial-draft',
    surfaceGeometry: 'paper-tint-noncitable-card',
    borderWireframe: 'amber-hairline-dotted-1-3',
    badgePlate: 'editorial-noncitable-plate',
    textLabel: 'Editorial draft (non-citable)',
    allowedGreen: false,
    allowedSolid: false,
    nonCitable: true,
    consumesMeasuredChannel: false,
    authority: 'RFC9-24',
  },
  {
    role: 'stale',
    surfaceGeometry: 'chroma-0.20x-desaturated-fill',
    borderWireframe: 'desaturated-solid-1px',
    badgePlate: 'stale-age-timestamp-plate',
    textLabel: 'Stale (age disclosed)',
    allowedGreen: false,
    allowedSolid: true,
    requiresAgePlate: true,
    consumesMeasuredChannel: false,
    authority: 'RFC2-10 / RFC9-25',
  },
  {
    role: 'broken',
    surfaceGeometry: 'last-good-preserved-with-diagonal-fracture',
    borderWireframe: 'ochre-broken-hazard-6-2-2-2',
    badgePlate: 'broken-observer-last-good-plate',
    textLabel: 'Broken (last-good preserved)',
    allowedGreen: false,
    allowedSolid: true,
    preservesLastGood: true,
    consumesMeasuredChannel: false,
    authority: 'RFC2-10 / RFC9-24',
  },
  {
    role: 'superseded',
    surfaceGeometry: 'translucent-historical-veil-frame',
    borderWireframe: 'violet-historical-frame-10-4',
    badgePlate: 'superseded-by-head-plate',
    textLabel: 'Superseded (historical)',
    allowedGreen: false,
    allowedSolid: false,
    consumesMeasuredChannel: false,
    authority: 'RFC9-41 / RFC9-57',
  },
  {
    role: 'diff-shrunk-or-deleted-ghost',
    surfaceGeometry: 'ghosted-delta-volume-footprint',
    borderWireframe: 'rose-delta-ghost-3-3',
    badgePlate: 'delta-a-to-b-shrink-del-plate',
    textLabel: 'A -> B diff ghost (shrunk/deleted)',
    allowedGreen: false,
    allowedSolid: false,
    consumesMeasuredChannel: false,
    authority: 'RFC9-57',
  },
  {
    role: 'proposed-speculative',
    surfaceGeometry: 'hollow-wireframe-prism',
    borderWireframe: 'cyan-speculative-wireframe-5-3',
    badgePlate: 'proposed-inferred-estimate-plate',
    textLabel: 'Proposed / speculative (Inferred)',
    allowedGreen: false,
    allowedSolid: false,
    consumesMeasuredChannel: false,
    authority: 'RFC9-40 / RFC9-42 / RFC9-56',
  },
  {
    role: 'work-construction',
    surfaceGeometry: 'external-execution-scaffolding-cage',
    borderWireframe: 'steel-truss-scaffolding-4-2',
    badgePlate: 'execution-work-chain-plate',
    textLabel: 'Work / construction (Execution)',
    allowedGreen: false,
    allowedSolid: false,
    consumesMeasuredChannel: false,
    authority: 'RFC2-18 / RFC8-12 / RFC9-32',
  },
];

export interface RoleEncodingAuditResult {
  readonly ok: boolean;
  readonly roleCount: number;
  readonly violations: readonly string[];
}

export function auditRoleEncodingTable(
  table: readonly RoleEncodingTuple[] = RESERVED_ROLE_ENCODINGS,
): RoleEncodingAuditResult {
  const violations: string[] = [];
  const requiredRoles: readonly ReservedVisualRoleId[] = [
    'contradicted',
    'dismissed-by-decision',
    'unadopted-draft',
    'editorial-draft',
    'stale',
    'broken',
    'superseded',
    'diff-shrunk-or-deleted-ghost',
    'proposed-speculative',
    'work-construction',
  ];

  const seenRoles = new Set<string>();
  const seenTuples = new Map<string, string>();
  const seenSurfaces = new Map<string, string>();
  const seenBorders = new Map<string, string>();
  const seenBadges = new Map<string, string>();
  const seenLabels = new Map<string, string>();

  for (const row of table) {
    if (seenRoles.has(row.role)) {
      violations.push(`Duplicate role entry "${row.role}" in role-encoding table.`);
    }
    seenRoles.add(row.role);
    if (row.allowedGreen !== false) {
      violations.push(`Role "${row.role}" must never allow green.`);
    }
    if (row.consumesMeasuredChannel !== false) {
      violations.push(`Role "${row.role}" must never consume a measured lens channel.`);
    }
    const tupleKey = `${row.surfaceGeometry}|${row.borderWireframe}|${row.badgePlate}|${row.textLabel}`;
    if (seenTuples.has(tupleKey)) {
      violations.push(`Duplicate encoding tuple shared by "${seenTuples.get(tupleKey)}" and "${row.role}".`);
    }
    seenTuples.set(tupleKey, row.role);

    for (const [field, map, val] of [
      ['surfaceGeometry', seenSurfaces, row.surfaceGeometry],
      ['borderWireframe', seenBorders, row.borderWireframe],
      ['badgePlate', seenBadges, row.badgePlate],
      ['textLabel', seenLabels, row.textLabel],
    ] as const) {
      if (!val.trim()) violations.push(`Role "${row.role}" has blank ${field}.`);
      if (map.has(val)) {
        violations.push(`Field ${field} value "${val}" collided between "${map.get(val)}" and "${row.role}".`);
      }
      map.set(val, row.role);
    }

    if (row.role === 'dismissed-by-decision') {
      if (!row.requiresReasonAndExpiry) violations.push('Dismissed role must require reason and expiry.');
      if (/green|resolved|pass/iu.test(row.textLabel)) violations.push('Dismissed role must never read green/resolved.');
    }
    if (row.role === 'editorial-draft' && !row.nonCitable) {
      violations.push('Editorial draft must remain non-citable.');
    }
    if (row.role === 'stale' && !row.requiresAgePlate) {
      violations.push('Stale role must require an age plate.');
    }
    if (row.role === 'broken' && !row.preservesLastGood) {
      violations.push('Broken role must preserve last-good observation.');
    }
    if (row.role === 'proposed-speculative' && row.allowedSolid) {
      violations.push('Proposed/speculative role must remain non-solid at every zoom.');
    }
  }

  for (const req of requiredRoles) {
    if (!seenRoles.has(req)) {
      violations.push(`Missing required reserved role "${req}".`);
    }
  }

  return { ok: violations.length === 0, roleCount: table.length, violations };
}

/**
 * Computes approximate sRGB HSV saturation / chroma proxy to enforce RFC9-25:
 * fresh lens palette stops must stay within a bounded constant-chroma band and
 * never vary saturation across a ramp (saturation belongs exclusively to stale).
 */
function hexToRgb(hex: string): { readonly r: number; readonly g: number; readonly b: number } | null {
  const m = /^#([0-9a-f]{6})$/iu.exec(hex.trim());
  if (!m) return null;
  const n = Number.parseInt(m[1]!, 16);
  return { r: ((n >> 16) & 0xff) / 255, g: ((n >> 8) & 0xff) / 255, b: (n & 0xff) / 255 };
}

export function hexChromaRange(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  return Math.max(rgb.r, rgb.g, rgb.b) - Math.min(rgb.r, rgb.g, rgb.b);
}

export interface LensChromaAuditResult {
  readonly ok: boolean;
  readonly violations: readonly string[];
}

const RESERVED_UNKNOWN_HEX = '#6e747d';

/**
 * Verifies RFC9-25 palette discipline across registered color channels:
 * - No measured non-Unknown stop uses the reserved Unknown slate (#6e747d)
 * - No non-verification lens uses green (#2f8a6e / bright green pass colors) for structural signals
 * - Within any measured color ramp, measured stops stay in a consistent chroma band
 *   (no saturation ramp stealing the stale freshness channel).
 */
export function auditLensChromaInvariance(
  registry: Readonly<Record<string, ChannelRegistryEntry>>,
): LensChromaAuditResult {
  const violations: string[] = [];

  for (const entry of Object.values(registry)) {
    if (entry.channel !== 'color' || !entry.paletteStops || entry.paletteStops.length === 0) continue;
    const measuredChromas: number[] = [];

    for (const stop of entry.paletteStops) {
      const rgb = hexToRgb(stop.color);
      if (!rgb) {
        violations.push(`Channel "${entry.id}" stop "${stop.label}" has malformed hex color "${stop.color}".`);
        continue;
      }
      const isNeutralStop = /unknown|unmapped|isolated|docs|vaults|unmeasured|absent/iu.test(stop.label);
      const lowerHex = stop.color.toLowerCase();
      if (!isNeutralStop && lowerHex === RESERVED_UNKNOWN_HEX) {
        violations.push(`Channel "${entry.id}" stop "${stop.label}" reuses reserved Unknown color ${RESERVED_UNKNOWN_HEX}.`);
      }
      if (!isNeutralStop) {
        measuredChromas.push(hexChromaRange(lowerHex));
        // VIS-2 / RFC9-24 / RFC9-25: Verification green is reserved EXCLUSIVELY for `color:verification-status`!
        if (entry.id !== 'color:verification-status' && rgb.g > rgb.r + 0.08 && rgb.g > rgb.b + 0.05) {
          violations.push(
            `Non-verification channel "${entry.id}" stop "${stop.label}" uses reserved verification-green hue (${lowerHex}).`,
          );
        }
      }
    }

    if (measuredChromas.length >= 2) {
      const spread = Math.max(...measuredChromas) - Math.min(...measuredChromas);
      // Bounded chroma band prevents saturation ramps (0.0 -> 0.9) from mimicking stale desaturation.
      if (spread > 0.35) {
        violations.push(
          `Channel "${entry.id}" varies chroma by ${spread.toFixed(3)} across measured stops (RFC9-25 reserves saturation for freshness).`,
        );
      }
    }
  }

  return { ok: violations.length === 0, violations };
}
