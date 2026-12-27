import { sha256Hex } from './hash.js';
import { SECRET_PATH_PATTERNS, detectUnclassifiableContent, screenTextFailClosed } from './sec5-screen.js';
import type { CityProjection, CoordinateResolution, OrrerySnapshot, ParsedSourceRef } from './types.js';

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Normalizes a POSIX-style repository-relative path without relying on Node's
 * path module so @syzygy/orrery-core stays pure and browser-portable.
 */
export function normalizeRepoPath(rawPath: string): string | null {
  let cleaned = rawPath.trim().replaceAll('\\', '/');
  if (cleaned === '') return null;
  while (cleaned.startsWith('./')) cleaned = cleaned.slice(2);
  while (cleaned.startsWith('/')) cleaned = cleaned.slice(1);
  if (cleaned === '') return null;
  const parts: string[] = [];
  for (const part of cleaned.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') return null; // Never allow parent traversal outside snapshot root.
    parts.push(part);
  }
  return parts.length === 0 ? null : parts.join('/');
}

/**
 * Preserves exact Git POSIX pathname characters (including leading/trailing spaces and literal
 * backslashes in valid UTF-8 repo paths; `Codex R2-2 E6`), rejecting NUL bytes, absolute roots,
 * and `..` traversal segments.
 */
export function normalizeGitRepoPath(rawPath: string): string | null {
  if (!rawPath || rawPath.includes('\0')) return null;
  let cleaned = rawPath;
  while (cleaned.startsWith('./')) cleaned = cleaned.slice(2);
  if (cleaned === '' || cleaned.startsWith('/')) return null;
  const parts: string[] = [];
  for (const part of cleaned.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') return null;
    parts.push(part);
  }
  return parts.length === 0 ? null : parts.join('/');
}

/**
 * Computes the secret-exclusion path digest using an optional per-evaluation
 * salt (preventing offline dictionary probing of browser payloads per V1/V4).
 */
export function computeExcludedPathDigest(normalizedPath: string, salt?: string): string {
  return salt !== undefined && salt !== ''
    ? sha256Hex(`${salt}:${normalizedPath}`)
    : sha256Hex(normalizedPath);
}

/**
 * Parses `file:line`, `file:line-endLine`, `file:line:col`, `file#Lline[-Lend]`,
 * or bare `file` coordinates emitted by LLMs or humans (D16, RFC9-53).
 */
export function parseSourceRef(raw: string): ParsedSourceRef | null {
  const trimmed = raw.trim().replace(/^`|`$/gu, '').trim();
  if (trimmed === '') return null;

  // Support optional `#L12-L34` or `#L12` GitHub/markdown anchor form.
  const hashMatch = /^(.+?)#L(\d+)(?:-L?(\d+))?$/u.exec(trimmed);
  if (hashMatch !== null) {
    const path = normalizeRepoPath(hashMatch[1]!);
    if (path === null) return null;
    const line = Number.parseInt(hashMatch[2]!, 10);
    const endLine = hashMatch[3] !== undefined ? Number.parseInt(hashMatch[3], 10) : null;
    if (line < 1 || (endLine !== null && endLine < line)) return null;
    return { raw: trimmed, path, line, endLine };
  }

  // Standard `path/to/file.ts:42`, `path/to/file.ts:42-68`, or `:42:10` col form.
  const colonMatch = /^(.+?):(\d+)(?:(?:-(\d+))|(?::\d+))?$/u.exec(trimmed);
  if (colonMatch !== null) {
    const path = normalizeRepoPath(colonMatch[1]!);
    if (path === null) return null;
    const line = Number.parseInt(colonMatch[2]!, 10);
    const endLine = colonMatch[3] !== undefined ? Number.parseInt(colonMatch[3], 10) : null;
    if (line < 1 || (endLine !== null && endLine < line)) return null;
    return { raw: trimmed, path, line, endLine };
  }

  if (trimmed.includes(':')) return null;
  const path = normalizeRepoPath(trimmed);
  if (path === null) return null;
  return { raw: trimmed, path, line: null, endLine: null };
}

export function isSecretExcludedPath(path: string, snapshot?: OrrerySnapshot): boolean {
  const normalized = normalizeRepoPath(path);
  const gitNorm = normalizeGitRepoPath(path);
  const candidates = new Set<string>();
  if (normalized !== null) candidates.add(normalized);
  if (gitNorm !== null) candidates.add(gitNorm);
  if (candidates.size === 0) return false;
  for (const cand of candidates) {
    if (SECRET_PATH_PATTERNS.some((pattern) => pattern.test(cand))) {
      return true;
    }
  }
  if (snapshot !== undefined && snapshot.secretExclusions.excludedPathDigests.length > 0) {
    // Full scan with constant-time compare avoids early-exit timing signals (V4).
    let matched = false;
    for (const cand of candidates) {
      const digest = computeExcludedPathDigest(cand, snapshot.secretExclusions.excludedPathSalt);
      for (const candidate of snapshot.secretExclusions.excludedPathDigests) {
        if (constantTimeEquals(candidate, digest)) matched = true;
      }
    }
    return matched;
  }
  return false;
}

/**
 * Returns up to 3 non-secret path suggestions strictly from snapshot.files so
 * LLMs can self-correct path prefixes in one turn without guessing (V4).
 */
function suggestNonSecretPaths(snapshot: OrrerySnapshot, missingPath: string): readonly string[] {
  const lower = missingPath.toLowerCase();
  const base = lower.split('/').pop() ?? lower;
  const scored: { path: string; score: number }[] = [];
  for (const file of snapshot.files) {
    if (file.resourceKind === 'vault') continue;
    // SEC-5 / RFC9-29: NEVER suggest secret-excluded or unclassifiable paths!
    if (isSecretExcludedPath(file.path, snapshot) || !screenTextFailClosed(file.path).ok) continue;
    const cand = file.path.toLowerCase();
    const candBase = cand.split('/').pop() ?? cand;
    let score = 0;
    if (cand.endsWith('/' + lower) || cand === lower) score = 100;
    else if (candBase === base) score = 80;
    else if (cand.includes(base) && base.length >= 3) score = 50;
    else {
      const segs = lower.split('/').filter((s) => s.length >= 3);
      const hits = segs.filter((s) => cand.includes(s)).length;
      if (hits > 0) score = hits * 15;
    }
    if (score > 0) scored.push({ path: file.path, score });
  }
  scored.sort((a, b) => b.score - a.score || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return scored.slice(0, 3).map((s) => s.path);
}

/**
 * Resolves `file:line_number` directly onto the active city projection without
 * requiring the caller to know Syzygy capability IDs (D16, RFC9-53).
 */
export function resolveSourceCoordinate(
  snapshot: OrrerySnapshot,
  projection: CityProjection,
  rawRef: string,
): CoordinateResolution {
  const evalMeta = {
    snapshotRevision: snapshot.evaluation.snapshotRevision,
    asOfInstant: snapshot.evaluation.asOfInstant,
  };
  // SEC-5 fail-closed check on unclassifiable bytes or secret content before parsing/echoing rawRef.
  const unclass = detectUnclassifiableContent(rawRef);
  if (unclass.unclassifiable) {
    return {
      status: 'secret-excluded',
      ...evalMeta,
      ref: null,
      buildingId: null,
      districtId: null,
      districtLabel: null,
      resourceKind: null,
      placementKind: null,
      capabilityIds: [],
      coordinates: null,
      lineCount: null,
      lineRatio: null,
      detail: 'Sealed secret-excluded or unclassifiable reference (SEC-5 / RFC9-29): content withheld.',
    };
  }
  const parsed = parseSourceRef(rawRef);
  if (parsed === null) {
    const trimmedRef = rawRef.trim().replace(/^`|`$/gu, '').trim();
    const candidateBase = trimmedRef.split(/[:#]/u)[0] ?? '';
    const isDigestSecret = candidateBase !== '' && isSecretExcludedPath(candidateBase, snapshot);
    const screened = screenTextFailClosed(trimmedRef);
    const withheld = isDigestSecret || !screened.ok;
    return {
      status: withheld ? 'secret-excluded' : 'invalid-reference',
      ...evalMeta,
      ref: null,
      buildingId: null,
      districtId: null,
      districtLabel: null,
      resourceKind: null,
      placementKind: null,
      capabilityIds: [],
      coordinates: null,
      lineCount: null,
      lineRatio: null,
      detail: withheld
        ? 'Sealed secret-excluded reference (SEC-5 / RFC9-29): content withheld.'
        : `Malformed source reference "${screened.text}". Expected path/to/file.ext:line_number.`,
    };
  }

  // SEC-5 / RFC9-29 fail-closed check before looking up snapshot contents — NEVER echo secret path in `ref`!
  if (isSecretExcludedPath(parsed.path, snapshot) || !screenTextFailClosed(parsed.path).ok) {
    return {
      status: 'secret-excluded',
      ...evalMeta,
      ref: null,
      buildingId: null,
      districtId: null,
      districtLabel: null,
      resourceKind: null,
      placementKind: null,
      capabilityIds: [],
      coordinates: null,
      lineCount: null,
      lineRatio: null,
      detail: 'Sealed secret-excluded path (SEC-5 / RFC9-29): content and match details withheld.',
    };
  }

  const file = snapshot.files.find((entry) => entry.path === parsed.path);
  if (file === undefined) {
    const suggestions = suggestNonSecretPaths(snapshot, parsed.path);
    return {
      status: 'unresolved-path',
      ...evalMeta,
      ref: parsed,
      buildingId: null,
      districtId: null,
      districtLabel: null,
      resourceKind: null,
      placementKind: null,
      capabilityIds: [],
      coordinates: null,
      lineCount: null,
      lineRatio: null,
      ...(suggestions.length > 0 ? { suggestions } : {}),
      detail:
        suggestions.length > 0
          ? `Path "${parsed.path}" is absent from snapshot ${snapshot.evaluation.snapshotRevision}. Closest observed paths: ${suggestions.join(', ')}.`
          : `Path "${parsed.path}" is absent from snapshot ${snapshot.evaluation.snapshotRevision}.`,
    };
  }

  if (parsed.line !== null) {
    if (file.lineCount === null) {
      // V4 fix: never let unmeasured lineCount pass line-range validation silently (VIS-2).
      return {
        status: 'unresolved-line-unmeasured',
        ...evalMeta,
        ref: parsed,
        buildingId: null,
        districtId: null,
        districtLabel: null,
        resourceKind: file.resourceKind,
        placementKind: null,
        capabilityIds: [...file.capabilityIds],
        coordinates: null,
        lineCount: null,
        lineRatio: null,
        detail: `Line ${parsed.line} cannot be verified because lineCount is unmeasured (Unknown) for ${parsed.path} at ${snapshot.evaluation.snapshotRevision}.`,
      };
    }
    const maxLine = parsed.endLine ?? parsed.line;
    if (maxLine > file.lineCount) {
      return {
        status: 'unresolved-line-out-of-range',
        ...evalMeta,
        ref: parsed,
        buildingId: null,
        districtId: null,
        districtLabel: null,
        resourceKind: file.resourceKind,
        placementKind: null,
        capabilityIds: [...file.capabilityIds],
        coordinates: null,
        lineCount: file.lineCount,
        lineRatio: null,
        detail: `Line ${maxLine} exceeds observed line count (${file.lineCount}) for ${parsed.path} at ${snapshot.evaluation.snapshotRevision}.`,
      };
    }
  }

  const building = projection.buildings.find((entry) => entry.path === parsed.path);
  if (building === undefined) {
    const toggleHint =
      file.resourceKind === 'test'
        ? 'includeTests'
        : file.resourceKind === 'vault'
          ? 'includeVaults'
          : 'includeDocs';
    return {
      status: 'excluded-by-filter',
      ...evalMeta,
      ref: parsed,
      buildingId: null,
      districtId: null,
      districtLabel: null,
      resourceKind: file.resourceKind,
      placementKind: null,
      capabilityIds: [...file.capabilityIds],
      coordinates: null,
      lineCount: file.lineCount,
      lineRatio: null,
      detail: `${parsed.path} exists in snapshot (${file.resourceKind}) but is hidden by the active view filter (enable ${toggleHint}).`,
    };
  }

  const lineRatio =
    parsed.line !== null && file.lineCount !== null && file.lineCount > 0
      ? Math.round(Math.min(1, Math.max(0, parsed.line / file.lineCount)) * 1000) / 1000
      : null;

  return {
    status: 'resolved',
    ...evalMeta,
    ref: parsed,
    buildingId: building.id,
    districtId: building.districtId,
    districtLabel: building.districtLabel,
    resourceKind: building.resourceKind,
    placementKind: building.placementKind,
    capabilityIds: building.capabilityIds,
    coordinates: { x: building.x, z: building.z, height: building.height },
    lineCount: file.lineCount,
    lineRatio,
    detail: `Resolved ${parsed.path}${parsed.line !== null ? `:${parsed.line}${parsed.endLine !== null ? `-${parsed.endLine}` : ''}` : ''} -> ${building.districtLabel} (${building.placementKind}) at ${snapshot.evaluation.snapshotRevision}.`,
  };
}

/**
 * Snapshot-bound historical evaluation lookup (REQ-orrery-map-surface-010 S1):
 * resolves coordinates strictly against the explicitly selected evaluation's
 * snapshot and NEVER silently snaps to HEAD or a neighboring revision.
 */
export function resolveSourceCoordinateAtEvaluation(
  snapshotsByRevision: ReadonlyMap<string, OrrerySnapshot>,
  targetRevision: string,
  projectForSnapshot: (snap: OrrerySnapshot) => CityProjection,
  rawRef: string,
): CoordinateResolution {
  const snap = snapshotsByRevision.get(targetRevision);
  if (!snap) {
    const safeRev = screenTextFailClosed(targetRevision).ok ? targetRevision : '[SEC-5 withheld]';
    return {
      status: 'unresolved-path',
      snapshotRevision: safeRev,
      ref: null,
      buildingId: null,
      districtId: null,
      districtLabel: null,
      resourceKind: null,
      placementKind: null,
      capabilityIds: [],
      coordinates: null,
      lineCount: null,
      lineRatio: null,
      detail: `Selected evaluation snapshot "${safeRev}" not found; refusing silent fallback to HEAD (RFC9-53).`,
    };
  }
  const proj = projectForSnapshot(snap);
  return resolveSourceCoordinate(snap, proj, rawRef);
}
