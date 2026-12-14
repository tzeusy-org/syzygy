import { sha256Hex } from './hash.js';
import type { CityProjection, LayoutBaseline } from './types.js';

export interface LayoutVersionRegistryEntry {
  readonly layoutVersion: string;
  readonly baselineDigest: string;
  readonly adoptionRef?: string | null;
  readonly storageNamespace: '.syzygy/map/**' | '.syzygy/cache/' | '.syzygy/local/';
}

export interface LayoutRegistryValidationResult {
  readonly valid: boolean;
  readonly epistemicLabel: 'observed' | 'unknown';
  readonly reason: string;
}

export interface RecordedEquivalenceCheck {
  readonly checkId: string;
  readonly oldVersion: string;
  readonly newVersion: string;
  readonly inputSpaceSummary: string;
  readonly identicalCoordinatesVerified: boolean;
  readonly recordedAt: string;
}

export interface LayoutRegenerationRequest {
  readonly scope: 'full' | 'partial-zone';
  readonly trigger: 'layout-version-change' | 'declared-placement-change';
  readonly oldVersion: string;
  readonly newVersion: string;
  readonly governingLink?: string;
  readonly adoptionRef?: string | null;
  readonly rationale?: string;
  readonly equivalenceCheck?: RecordedEquivalenceCheck | null;
  readonly assertedEquivalenceWithoutCheck?: boolean;
  readonly beforeProjectionDigest: string;
  readonly afterProjectionDigest: string;
}

export interface ReorganisationEvent {
  readonly eventId: string;
  readonly oldVersion: string;
  readonly newVersion: string;
  readonly adoptionRef: string | null;
  readonly rationale: string;
  readonly beforeViewDigest: string;
  readonly afterViewDigest: string;
  readonly scope: 'full';
}

export interface LayoutRegenerationResult {
  readonly ok: boolean;
  readonly status: 'refused-fail-closed' | 'relocated-by-declaration' | 'carve-out-equivalent' | 'reorganised-full';
  readonly reason: string;
  readonly event: ReorganisationEvent | null;
}

export interface CameraCoordinates {
  readonly x: number;
  readonly z: number;
  readonly zoom: number;
  readonly yaw?: number;
  readonly pitch?: number;
}

export interface StampedCameraBookmark {
  readonly bookmarkId: string;
  readonly storageNamespace: '.syzygy/local/';
  readonly layoutVersion: string;
  readonly baselineDigest: string;
  readonly entityId: string | null;
  readonly coordinates: CameraCoordinates;
  readonly savedAt: string;
}

export interface CameraRestoreResult {
  readonly status: 'restored-exact' | 'stale-layout-refused' | 'stale-layout-raw-override';
  readonly savedVersion: string;
  readonly currentVersion: string;
  readonly savedBaselineDigest: string;
  readonly currentBaselineDigest: string;
  readonly reorganisationEventRef: string | null;
  readonly resolvedEntityAnchor: { readonly entityId: string; readonly x: number; readonly z: number; readonly retired?: boolean } | null;
  readonly appliedCoordinates: CameraCoordinates | null;
  readonly rawCoordinatesApplied: boolean;
  readonly reason: string;
}

/**
 * RFC9-18: Layout version registries live under `.syzygy/map/**` and fail closed
 * as Unknown unless backed by a recorded VIS-4 adoption.
 */
export function validateLayoutRegistryEntry(entry: LayoutVersionRegistryEntry): LayoutRegistryValidationResult {
  if (!entry.layoutVersion.trim() || !entry.baselineDigest.trim()) {
    return {
      valid: false,
      epistemicLabel: 'unknown',
      reason: 'RFC9-18 fail-closed: layout registry entry requires non-empty layoutVersion and baselineDigest.',
    };
  }
  if (entry.storageNamespace !== '.syzygy/map/**') {
    return {
      valid: false,
      epistemicLabel: 'unknown',
      reason: `RFC9-18 fail-closed: layout registry must live in .syzygy/map/**, not ${entry.storageNamespace}.`,
    };
  }
  if (!entry.adoptionRef || !entry.adoptionRef.trim()) {
    return {
      valid: false,
      epistemicLabel: 'unknown',
      reason: `RFC9-18 fail-closed: layout version "${entry.layoutVersion}" lacks a VIS-4 adoptionRef; scenes render Unknown.`,
    };
  }
  return {
    valid: true,
    epistemicLabel: 'observed',
    reason: `Layout version "${entry.layoutVersion}" backed by adoption ${entry.adoptionRef}.`,
  };
}

/**
 * RFC9-15(b), RFC9-16(c), RFC9-16(d): Enforce full-only regeneration, fail-closed
 * unadopted/unchecked upgrades, recorded equivalence-check carve-out, and announced
 * reorganisation events.
 */
export function requestLayoutRegeneration(req: LayoutRegenerationRequest): LayoutRegenerationResult {
  if (req.trigger === 'declared-placement-change') {
    if (req.oldVersion !== req.newVersion) {
      return {
        ok: false,
        status: 'refused-fail-closed',
        reason: 'RFC9-16(c)/RFC9-16(d) fail-closed: declared placement changes cannot alter layoutVersion without a governed version upgrade.',
        event: null,
      };
    }
    if (!req.governingLink || !req.governingLink.trim()) {
      return {
        ok: false,
        status: 'refused-fail-closed',
        reason: 'RFC9-16(c) fail-closed: declared placement change requires an explicit governingLink.',
        event: null,
      };
    }
    return {
      ok: true,
      status: 'relocated-by-declaration',
      reason: `Declared placement change admitted with governing link ${req.governingLink} (RFC9-16(c)).`,
      event: null,
    };
  }

  if (!req.oldVersion.trim() || !req.newVersion.trim() || req.oldVersion === req.newVersion) {
    return {
      ok: false,
      status: 'refused-fail-closed',
      reason: 'RFC9-15(b) fail-closed: layout-version-change requires distinct non-empty oldVersion and newVersion.',
      event: null,
    };
  }

  if (req.scope === 'partial-zone') {
    return {
      ok: false,
      status: 'refused-fail-closed',
      reason: 'RFC9-15(b) fail-closed: partial/scoped layout regeneration is barred; full regeneration only.',
      event: null,
    };
  }

  if (req.assertedEquivalenceWithoutCheck && !req.equivalenceCheck) {
    return {
      ok: false,
      status: 'refused-fail-closed',
      reason: 'RFC9-16(d) fail-closed: asserted layout equivalence without a recorded equivalence check does not qualify.',
      event: null,
    };
  }

  if (req.equivalenceCheck) {
    const chk = req.equivalenceCheck;
    if (
      chk.oldVersion === req.oldVersion &&
      chk.newVersion === req.newVersion &&
      chk.identicalCoordinatesVerified &&
      chk.checkId.trim().length > 0 &&
      chk.inputSpaceSummary.trim().length > 0
    ) {
      return {
        ok: true,
        status: 'carve-out-equivalent',
        reason: `RFC9-16(d) equivalence carve-out satisfied by recorded check ${chk.checkId} (${chk.inputSpaceSummary}).`,
        event: null,
      };
    }
    return {
      ok: false,
      status: 'refused-fail-closed',
      reason: 'RFC9-16(d) fail-closed: equivalence check did not verify identical coordinates for oldVersion -> newVersion.',
      event: null,
    };
  }

  if (!req.adoptionRef || !req.adoptionRef.trim() || !req.rationale || !req.rationale.trim()) {
    return {
      ok: false,
      status: 'refused-fail-closed',
      reason: 'RFC9-16(d) fail-closed: layout version change requires a VIS-4 adoptionRef and recorded rationale.',
      event: null,
    };
  }

  const eventId = `reorg:${req.oldVersion}->${req.newVersion}:${sha256Hex(`${req.adoptionRef}|${req.beforeProjectionDigest}|${req.afterProjectionDigest}`).slice(0, 12)}`;
  return {
    ok: true,
    status: 'reorganised-full',
    reason: `Full layout reorganisation ${req.oldVersion} -> ${req.newVersion} admitted under ${req.adoptionRef}.`,
    event: {
      eventId,
      oldVersion: req.oldVersion,
      newVersion: req.newVersion,
      adoptionRef: req.adoptionRef,
      rationale: req.rationale,
      beforeViewDigest: req.beforeProjectionDigest,
      afterViewDigest: req.afterProjectionDigest,
      scope: 'full',
    },
  };
}

function computeBaselineDigestFallback(projection: CityProjection, baseline?: LayoutBaseline): string {
  if (baseline?.baselineDigest && baseline.baselineDigest.trim()) {
    return baseline.baselineDigest;
  }
  if (baseline) {
    return sha256Hex(JSON.stringify({ layoutVersion: baseline.layoutVersion, districts: baseline.districts }));
  }
  return sha256Hex(JSON.stringify({ layoutVersion: projection.layoutVersion, districts: [] }));
}

/**
 * RFC9-13(a): Stamp coordinate-bearing personal state in `.syzygy/local/` with
 * layout version, baseline digest, and entity identity.
 */
export function stampCameraBookmark(input: {
  readonly bookmarkId: string;
  readonly projection: CityProjection;
  readonly baseline?: LayoutBaseline;
  readonly entityId?: string | null;
  readonly coordinates: CameraCoordinates;
  readonly savedAt: string;
}): StampedCameraBookmark {
  if (!input.projection.isHomeGeography) {
    throw new Error('RFC9-11 fail-closed: saved spatial-memory camera homes attach to Home Geography only.');
  }
  const baselineDigest = computeBaselineDigestFallback(input.projection, input.baseline);
  return {
    bookmarkId: input.bookmarkId,
    storageNamespace: '.syzygy/local/',
    layoutVersion: input.projection.layoutVersion,
    baselineDigest,
    entityId: input.entityId ?? null,
    coordinates: { ...input.coordinates },
    savedAt: input.savedAt,
  };
}

/**
 * RFC9-13(a): Restore stamped personal camera bookmark by re-resolving entity identity;
 * on layout version/baseline mismatch (or non-Home plane), refuse silent raw-coordinate
 * restoration, mark `stale-layout`, name old/current versions, link the reorganisation
 * event, and apply raw coordinates ONLY on explicit user confirmation in Home Geography.
 */
export function restoreCameraBookmark(
  bookmark: StampedCameraBookmark,
  currentProjection: CityProjection,
  options: {
    readonly currentBaseline?: LayoutBaseline;
    readonly reorganisationEventRef?: string | null;
    readonly explicitUserConfirmation?: boolean;
  } = {},
): CameraRestoreResult {
  const currentBaselineDigest = computeBaselineDigestFallback(currentProjection, options.currentBaseline);

  if (!currentProjection.isHomeGeography) {
    return {
      status: 'stale-layout-refused',
      savedVersion: bookmark.layoutVersion,
      currentVersion: currentProjection.layoutVersion,
      savedBaselineDigest: bookmark.baselineDigest,
      currentBaselineDigest,
      reorganisationEventRef: options.reorganisationEventRef ?? null,
      resolvedEntityAnchor: null,
      appliedCoordinates: null,
      rawCoordinatesApplied: false,
      reason: `RFC9-11 fail-closed: saved spatial-memory camera bookmarks attach to Home Geography only (active view "${currentProjection.viewId}" is an analytical plane).`,
    };
  }

  let resolvedEntityAnchor: { readonly entityId: string; readonly x: number; readonly z: number; readonly retired?: boolean } | null = null;
  if (bookmark.entityId) {
    const dist = currentProjection.districts.find(
      (d) => d.id === bookmark.entityId || (d.capabilityId === bookmark.entityId && d.annexOf === null),
    );
    if (dist) {
      resolvedEntityAnchor = {
        entityId: bookmark.entityId,
        x: dist.x + dist.width / 2,
        z: dist.z + dist.depth / 2,
        ...(dist.retired === true ? { retired: true } : {}),
      };
    } else {
      const b = currentProjection.buildings.find((item) => item.id === bookmark.entityId || item.fileId === bookmark.entityId);
      if (b) {
        resolvedEntityAnchor = { entityId: bookmark.entityId, x: b.x, z: b.z };
      }
    }
  }

  const versionMatches =
    bookmark.layoutVersion === currentProjection.layoutVersion &&
    bookmark.baselineDigest === currentBaselineDigest;

  if (versionMatches) {
    const applied = resolvedEntityAnchor
      ? { ...bookmark.coordinates, x: resolvedEntityAnchor.x, z: resolvedEntityAnchor.z }
      : { ...bookmark.coordinates };
    return {
      status: 'restored-exact',
      savedVersion: bookmark.layoutVersion,
      currentVersion: currentProjection.layoutVersion,
      savedBaselineDigest: bookmark.baselineDigest,
      currentBaselineDigest,
      reorganisationEventRef: null,
      resolvedEntityAnchor,
      appliedCoordinates: applied,
      rawCoordinatesApplied: resolvedEntityAnchor === null,
      reason: 'Bookmark layout version and baseline match current Home Geography.',
    };
  }

  if (options.explicitUserConfirmation === true) {
    return {
      status: 'stale-layout-raw-override',
      savedVersion: bookmark.layoutVersion,
      currentVersion: currentProjection.layoutVersion,
      savedBaselineDigest: bookmark.baselineDigest,
      currentBaselineDigest,
      reorganisationEventRef: options.reorganisationEventRef ?? null,
      resolvedEntityAnchor,
      appliedCoordinates: { ...bookmark.coordinates },
      rawCoordinatesApplied: true,
      reason: `stale-layout override confirmed explicitly by user (${bookmark.layoutVersion} -> ${currentProjection.layoutVersion}).`,
    };
  }

  return {
    status: 'stale-layout-refused',
    savedVersion: bookmark.layoutVersion,
    currentVersion: currentProjection.layoutVersion,
    savedBaselineDigest: bookmark.baselineDigest,
    currentBaselineDigest,
    reorganisationEventRef: options.reorganisationEventRef ?? null,
    resolvedEntityAnchor,
    appliedCoordinates: resolvedEntityAnchor
      ? { ...bookmark.coordinates, x: resolvedEntityAnchor.x, z: resolvedEntityAnchor.z }
      : null,
    rawCoordinatesApplied: false,
    reason: `stale-layout: bookmark saved under ${bookmark.layoutVersion}, current layout is ${currentProjection.layoutVersion}; raw coordinates refused without explicit user confirmation (RFC9-13(a)).`,
  };
}
