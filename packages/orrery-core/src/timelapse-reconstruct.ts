import type { OrrerySnapshot } from './types.js';

export type TimelapseHistoryFidelity = NonNullable<OrrerySnapshot['evaluation']['gitHistoryFidelity']>;

/**
 * Shared browser-pure timelapse frame finalization & reconstruction (`RFC9-57`, `RFC6-22`, `RFC6-27`, `RFC9-29`, `VIS-2`).
 * Used identically by BOTH the daemon (`apps/syzygy/src/orrery/surface.ts` via `reconstructTimelapseFrameSnapshot`)
 * AND the browser UI (`apps/orrery-study/ui/app.mjs` incremental cursor via `buildTimelapseSnapshotEnvelope`)
 * so `lastCommitDaysAgo`, `gitHistoryFidelity`, `sealedSecretCount`, and `sealedSecretSuppressed` never diverge
 * between server and browser renderings (`Codex D2`, `agy R3-3 / S-1`).
 */

export interface ReconstructableTimelapseFrame {
  readonly frameIndex?: number;
  readonly commitNumber?: number;
  readonly sha?: string;
  readonly shortSha?: string;
  readonly epoch?: number;
  readonly iso?: string;
  readonly day?: string;
  readonly isLatest?: boolean;
  readonly supersededBy?: string | null;
  readonly sealedSecretCount?: number | null;
  readonly secretCount?: number | null;
  readonly sealedSecretSuppressed?: boolean;
  readonly sealedSecretPresent?: boolean;
  readonly capsRemove?: readonly string[];
  readonly capsUpsert?: readonly Record<string, unknown>[];
  readonly removes?: readonly string[];
  readonly upserts?: readonly Record<string, unknown>[];
  readonly snapshot?: OrrerySnapshot;
}

export interface ReconstructableTimelapseDataset {
  readonly schemaVersion?: string;
  readonly projectId?: string;
  readonly projectName?: string;
  readonly headRevision?: string | null;
  readonly gitHistoryFidelity?: TimelapseHistoryFidelity;
  readonly frames: readonly ReconstructableTimelapseFrame[];
}

export function isDeltaTimelapseDataset(tl: ReconstructableTimelapseDataset | null | undefined): boolean {
  return Boolean(
    tl &&
      (tl.schemaVersion === 'map-timelapse/2.0' ||
        tl.schemaVersion === 'orrery-timelapse/2.0' ||
        (Array.isArray(tl.frames) && tl.frames.length > 0 && !tl.frames[0]?.snapshot)),
  );
}

function normalizeDeclaredFidelity(raw: unknown): TimelapseHistoryFidelity | undefined {
  return raw === 'shallow' || raw === 'first-parent-no-renames' || raw === 'full' || raw === 'absent'
    ? raw
    : undefined;
}

/**
 * Shared semantic finalizer for a reconstructed delta frame (`Codex D2`, `agy S-1`).
 * Derives `lastCommitDaysAgo` from `targetFrame.epoch` and each file's `lastEpoch`,
 * sorts capabilities and files deterministically, preserves declared `gitHistoryFidelity`
 * without fabricating a mode when absent, and preserves RFC6-27/RFC9-29 sealed-secret suppression.
 */
export function buildTimelapseSnapshotEnvelope(
  timelapse: ReconstructableTimelapseDataset,
  targetFrame: ReconstructableTimelapseFrame,
  targetIndex: number,
  capsValues: Iterable<Record<string, unknown>>,
  fileValues: Iterable<Record<string, unknown>>,
  fallback?: { readonly projectId?: string; readonly projectName?: string },
): OrrerySnapshot {
  const fidelity = normalizeDeclaredFidelity(timelapse.gitHistoryFidelity);
  const frameEpoch = typeof targetFrame.epoch === 'number' && Number.isFinite(targetFrame.epoch) ? targetFrame.epoch : null;

  const files = [...fileValues]
    .map((f): Record<string, unknown> => {
      const lastEpoch = typeof f['lastEpoch'] === 'number' && Number.isFinite(f['lastEpoch']) ? f['lastEpoch'] : null;
      const derivedDaysAgo =
        frameEpoch !== null && lastEpoch !== null
          ? Math.max(0, Math.round((frameEpoch - lastEpoch) / 86400))
          : typeof f['lastCommitDaysAgo'] === 'number' && Number.isFinite(f['lastCommitDaysAgo'])
            ? f['lastCommitDaysAgo']
            : null;
      return {
        ...f,
        lastCommitDaysAgo: derivedDaysAgo,
      };
    })
    .sort((a, b) => {
      const pa = String(a['path'] ?? '');
      const pb = String(b['path'] ?? '');
      return pa < pb ? -1 : pa > pb ? 1 : 0;
    });

  const capabilities = [...capsValues].sort((a, b) => {
    const ia = String(a['id'] ?? '');
    const ib = String(b['id'] ?? '');
    return ia < ib ? -1 : ia > ib ? 1 : 0;
  });

  const shortSha = targetFrame.shortSha || (targetFrame.sha ? targetFrame.sha.slice(0, 12) : 'unknown');
  const legacySecretCount =
    typeof targetFrame.secretCount === 'number' && Number.isFinite(targetFrame.secretCount)
      ? Math.floor(targetFrame.secretCount)
      : 0;
  const rawCount =
    typeof targetFrame.sealedSecretCount === 'number' && Number.isFinite(targetFrame.sealedSecretCount)
      ? Math.floor(targetFrame.sealedSecretCount)
      : legacySecretCount;
  const suppressedBelowThreshold =
    targetFrame.sealedSecretSuppressed === true ||
    targetFrame.sealedSecretPresent === true ||
    (legacySecretCount > 0 && legacySecretCount < 3) ||
    (rawCount > 0 && rawCount < 3);

  const isLatestFrame = targetFrame.isLatest === true || targetIndex === timelapse.frames.length - 1;
  const fidelityLabel = fidelity ?? 'unspecified-history';
  const sourceLabel =
    typeof targetFrame.commitNumber === 'number' && targetFrame.day
      ? `historical commit #${targetFrame.commitNumber} (${targetFrame.day} · ${fidelityLabel}${!isLatestFrame && timelapse.headRevision ? ` · Superseded by ${timelapse.headRevision}` : ''})`
      : `git-${fidelityLabel}@${shortSha}`;

  return {
    schemaVersion: 'map-snapshot/1.0',
    projectId: timelapse.projectId || fallback?.projectId || 'unknown',
    projectName: timelapse.projectName || fallback?.projectName || 'Unknown',
    selfObservation: false,
    evaluation: {
      snapshotRevision: shortSha,
      ...(targetFrame.sha ? { snapshotFullSha: targetFrame.sha } : {}),
      capturedAt: targetFrame.iso || '',
      asOfInstant: targetFrame.iso || '',
      sourceLabel,
      freshness: isLatestFrame ? 'fresh' : 'superseded',
      ...(fidelity ? { gitHistoryFidelity: fidelity } : {}),
    },
    capabilities: capabilities as unknown as OrrerySnapshot['capabilities'],
    files: files as unknown as OrrerySnapshot['files'],
    secretExclusions: {
      sealedZoneCount: rawCount >= 3 ? rawCount : 0,
      minimumAggregationThreshold: 3,
      suppressedBelowThreshold,
      excludedPathDigests: [],
    },
  };
}

/**
 * Single canonical frame-delta application helper (`Codex R2-2 S-frame`):
 * strictly applies removals BEFORE upserts and strips `declaredPlacements: null` markers.
 * Shared identically by core reconstruction, `observe-timelapse.mjs` replay, and browser cursor replay.
 */
export function applyTimelapseFrameDelta(
  caps: Map<string, Record<string, unknown>>,
  files: Map<string, Record<string, unknown>>,
  frame: ReconstructableTimelapseFrame,
): void {
  for (const cid of frame.capsRemove ?? []) caps.delete(cid);
  for (const c of frame.capsUpsert ?? []) caps.set(String(c['id']), c);
  for (const fid of frame.removes ?? []) files.delete(fid);
  for (const patch of frame.upserts ?? []) {
    const pid = String(patch['id']);
    const prev = files.get(pid);
    const merged: Record<string, unknown> = prev ? { ...prev, ...patch } : { ...patch };
    if (merged['declaredPlacements'] === null) delete merged['declaredPlacements'];
    if (merged['specCitations'] === null) delete merged['specCitations'];
    if (merged['parseFailed'] === null || merged['parseFailed'] === false) delete merged['parseFailed'];
    files.set(pid, merged);
  }
}

/**
 * Reconstructs a full `OrrerySnapshot` at `targetIndex` (0-indexed) from either a v1 full-frame
 * or v2 delta timelapse dataset via `buildTimelapseSnapshotEnvelope()`.
 */
export function reconstructTimelapseFrameSnapshot(
  timelapse: ReconstructableTimelapseDataset | null | undefined,
  targetIndex: number,
  fallback?: { readonly projectId?: string; readonly projectName?: string },
): OrrerySnapshot | null {
  if (!timelapse || !Array.isArray(timelapse.frames) || targetIndex < 0 || targetIndex >= timelapse.frames.length) {
    return null;
  }
  const targetFrame = timelapse.frames[targetIndex]!;
  if (!isDeltaTimelapseDataset(timelapse)) {
    return targetFrame.snapshot ?? null;
  }

  const caps = new Map<string, Record<string, unknown>>();
  const files = new Map<string, Record<string, unknown>>();
  for (let i = 0; i <= targetIndex; i += 1) {
    applyTimelapseFrameDelta(caps, files, timelapse.frames[i]!);
  }

  return buildTimelapseSnapshotEnvelope(timelapse, targetFrame, targetIndex, caps.values(), files.values(), fallback);
}
