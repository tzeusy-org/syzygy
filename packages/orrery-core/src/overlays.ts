import type {
  AuthorityOverlayProjection,
  CityBuilding,
  OrrerySnapshot,
  RepositoryOverlayZone,
} from './types.js';

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * RFC9-22 / RFC6-26: Repository membership renders strictly as a toggleable
 * overlay without splitting capability districts. Unavailable or unconsented
 * repositories render as explicit walled Unknown-filled policy zones, never
 * empty ground or unhandled errors.
 */
export function buildRepositoryOverlay(
  snapshot: OrrerySnapshot,
  buildings: readonly CityBuilding[],
): readonly RepositoryOverlayZone[] {
  const byRepo = new Map<string, string[]>();
  for (const b of buildings) {
    const repoId = b.repositoryId ?? snapshot.projectId;
    const list = byRepo.get(repoId) ?? [];
    list.push(b.id);
    byRepo.set(repoId, list);
  }

  const declaredRepos = snapshot.repositories ?? [
    { id: snapshot.projectId, label: snapshot.projectName, availability: 'available' as const },
  ];
  // Deduplicate duplicate repo IDs deterministically, preserving strictest fail-closed policy state.
  const policyRank = (a: 'available' | 'unavailable' | 'unconsented'): number =>
    a === 'unconsented' ? 2 : a === 'unavailable' ? 1 : 0;
  const dedupedRepos = new Map<string, (typeof declaredRepos)[number]>();
  for (const repo of declaredRepos) {
    const prev = dedupedRepos.get(repo.id);
    if (!prev || policyRank(repo.availability) > policyRank(prev.availability)) {
      dedupedRepos.set(repo.id, repo);
    }
  }
  const seen = new Set<string>();
  const zones: RepositoryOverlayZone[] = [];

  for (const repo of [...dedupedRepos.values()].sort((a, b) => cmp(a.id, b.id))) {
    seen.add(repo.id);
    const members = (byRepo.get(repo.id) ?? []).sort(cmp);
    if (repo.availability === 'available') {
      zones.push({
        repositoryId: repo.id,
        label: repo.label,
        availability: 'available',
        walledUnknownZone: false,
        epistemicLabel: 'observed',
        unknownReason: null,
        policyState: 'available',
        resolutionRoute: null,
        memberBuildingIds: members,
        splitsCapabilities: false,
      });
    } else {
      const unknownReason =
        repo.availability === 'unconsented' ? 'unconsented-source-or-provider' : 'source-uncaptured-or-unreachable';
      zones.push({
        repositoryId: repo.id,
        label: repo.label,
        availability: repo.availability,
        walledUnknownZone: true,
        epistemicLabel: 'unknown',
        unknownReason,
        policyState: 'policy-zone',
        resolutionRoute:
          repo.resolutionRoute ??
          (repo.availability === 'unconsented'
            ? `consent:${repo.id}:record-owner-consent`
            : `source:${repo.id}:restore-repository-access`),
        memberBuildingIds: members,
        splitsCapabilities: false,
      });
    }
  }

  for (const [repoId, members] of [...byRepo.entries()].sort((a, b) => cmp(a[0], b[0]))) {
    if (seen.has(repoId)) continue;
    zones.push({
      repositoryId: repoId,
      label: repoId,
      availability: 'available',
      walledUnknownZone: false,
      epistemicLabel: 'observed',
      unknownReason: null,
      policyState: 'available',
      resolutionRoute: null,
      memberBuildingIds: members.sort(cmp),
      splitsCapabilities: false,
    });
  }

  return zones;
}

/**
 * RFC9-23: Trust and authority boundaries render as a first-class overlay:
 * governance root civic marker (sole direct project-content write root, VIS-5),
 * adapter authorization states, declared SEC-2 egress providers, SEC-3
 * execution-profile boundaries, and SEC-5 sealed secret zones strictly at
 * declared minimum aggregation.
 */
/** Closed VIS-5 direct project-content write namespace set (never widenable by config). */
const VIS5_CLOSED_DIRECT_WRITE_NAMESPACES = ['.syzygy/**', 'openspec/**'] as const;

export function buildAuthorityOverlay(snapshot: OrrerySnapshot): AuthorityOverlayProjection {
  const input = snapshot.authorityBoundaries;
  const sec = snapshot.secretExclusions;
  const minThreshold = Math.max(
    2,
    Number.isFinite(sec.minimumAggregationThreshold) ? Math.floor(sec.minimumAggregationThreshold) : 3,
  );
  const belowThreshold = sec.suppressedBelowThreshold || (sec.sealedZoneCount > 0 && sec.sealedZoneCount < minThreshold);
  const sealedMarker = sec.sealedZoneCount > 0 || belowThreshold;
  const disclosedCount = belowThreshold ? null : sec.sealedZoneCount;
  const disclosureLabel = belowThreshold
    ? `Sealed secret zone present (count withheld below minimum aggregation threshold ${minThreshold}; SEC-5 / RFC9-29).`
    : sec.sealedZoneCount > 0
      ? `${sec.sealedZoneCount} sealed secret-excluded zone(s) at minimum aggregation >= ${minThreshold} (SEC-5 / RFC9-29).`
      : 'No sealed secret-excluded zones recorded in this evaluation.';

  return {
    governanceRoot: {
      path: input?.governanceRoot ?? '.syzygy/',
      directWriteNamespaces: [...VIS5_CLOSED_DIRECT_WRITE_NAMESPACES],
      soleDirectProjectContentWriteRoot: true,
    },
    adapters: [...(input?.adapters ?? [])].sort((a, b) => cmp(a.id, b.id)),
    declaredEgressProviders: [...(input?.declaredEgressProviders ?? [])].sort((a, b) => cmp(a.id, b.id)),
    executionProfiles:
      input?.executionProfiles && input.executionProfiles.length > 0
        ? [...input.executionProfiles].sort((a, b) => cmp(a.id, b.id))
        : [
            {
              id: 'profile:daemon-read-only',
              mode: 'daemon-never-executes',
              isolationClass: 'zero-execution-observation',
            },
          ],
    secretZones: {
      sealedMarker,
      minimumAggregationThreshold: minThreshold,
      disclosedCount,
      disclosureLabel,
    },
  };
}
