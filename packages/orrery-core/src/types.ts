import type {
  ChainState as Cap1ChainState,
  ExplanationFactSet as Cap1ExplanationFactSet,
  RenderingTier as Cap1RenderingTier,
  UnknownReason as Cap1UnknownReason,
} from '@syzygy/cap1-core';

export type { Cap1ChainState, Cap1ExplanationFactSet, Cap1RenderingTier };

/** Literal non-codename API/schema identifiers (RFC9-1, REQ-orrery-map-surface-001). */
export const MAP_SURFACE_API_NAME = 'map' as const;
export const MAP_SNAPSHOT_SCHEMA = 'map-snapshot/1.0' as const;
export const MAP_CLASSIFIER_SCHEMA = 'map-classifier-rules/1.0' as const;
export const MAP_TIMELAPSE_SCHEMA = 'map-timelapse/2.0' as const;
export const MAP_PORTFOLIO_SCHEMA = 'map-portfolio/1.0' as const;

export const RESOURCE_KINDS = ['code', 'doc', 'spec', 'ontology', 'config', 'test', 'vault'] as const;

export type ResourceKind = (typeof RESOURCE_KINDS)[number];

export type EpistemicLabel = 'observed' | 'inferred' | 'unknown';

export type FreshnessState = 'fresh' | 'stale' | 'broken' | 'superseded';

/**
 * Canonical twelve Unknown reasons from RFC2-24 (closed at twelve; compile-time
 * locked to @syzygy/cap1-core's UnknownReason).
 */
export type UnknownReason = Cap1UnknownReason;

export type ViewId =
  | 'home-capability'
  | 'lines-of-code'
  | 'code-maturity'
  | 'dependency-cluster'
  | 'directory-anatomy'
  | 'component-architecture';

export type HomeLensId = 'architecture' | 'loc' | 'maturity' | 'verification' | 'coupling';

export type NormalizedWorkState = 'in-progress' | 'merged' | 'closed-unmerged' | 'state-undetermined';

export type SiblingSurfaceState = 'dismissed-by-decision' | 'unadopted-draft' | 'editorial-draft';

export interface MappingCoverageRecord {
  readonly executed: boolean;
  readonly emptyConfirmed: boolean;
  readonly recordRef: string;
}

export interface VerificationEvidenceRecord {
  readonly executed: boolean;
  readonly status: 'passed' | 'failed' | 'unknown';
  readonly evidenceRef: string;
}

export interface ChallengeRecord {
  readonly challengeId: string;
  readonly lifecycle: 'submitted' | 'admitted';
  readonly deterministicBasis: string;
}

export interface FileWorkStateRecord {
  readonly workId: string;
  readonly normalizedWorkState: NormalizedWorkState;
  readonly reconciliationChainState: Cap1ChainState;
}

export type PlacementKind =
  | 'capability-home'
  | 'shared-infrastructure'
  | 'placement-undeclared'
  | 'unknown-placed-contradiction'
  | 'unmapped-path-derived'
  | 'resource-civic'
  | 'vault-corpus'
  | 'vacant-capability-lot'
  | 'analytical-cluster'
  | 'unadopted-draft'
  | 'retired-ghost';

export type MappingSourceKind =
  | 'declared-map'
  | 'declared-only'
  | 'deterministic-classifier'
  | 'header-citation'
  | 'llm-draft'
  | 'unmapped';

export type TestLinkageKind = 'inline' | 'direct-import' | 'stem-paired' | 'crate-tested' | 'none' | 'unknown';

export const GIT_HISTORY_FIDELITIES = [
  'full',
  'first-parent-no-renames',
  'shallow',
  'absent',
  'unknown',
] as const;

export type GitHistoryFidelity = (typeof GIT_HISTORY_FIDELITIES)[number];

export interface OrreryEvaluation {
  readonly snapshotRevision: string;
  readonly capturedAt: string;
  readonly asOfInstant: string;
  readonly sourceLabel: string;
  readonly freshness: FreshnessState;
  readonly gitHistoryFidelity?: GitHistoryFidelity;
  /** Authoritative full Git commit SHA (40 or 64 hex chars) when observed from Git (`Codex R2-1 M1`). */
  readonly snapshotFullSha?: string;
}

export interface ComponentBlockDeclaration {
  readonly id: string;
  readonly name: string;
}

export interface InferredCapabilityHint {
  readonly capabilityId: string;
  readonly provenance: string;
}

export interface OrreryCapability {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly declaredBy: string;
  readonly dependsOn?: readonly string[];
  readonly unbuilt?: boolean;
  /** VIS-4 adoption status: unadopted drafts render proposed + "unadopted" plate and anchor nothing (RFC9-5). */
  readonly adoptionState?: 'adopted' | 'unadopted-draft';
  readonly adoptionRef?: string;
  /** RFC9-6 identity lifecycle: retired capabilities ghost while preserving RFC6-11 resolution. */
  readonly lifecycle?: 'active' | 'retired';
  /** RFC9-6 split/merge predecessor IDs emitting explicit `succeeds` edges. */
  readonly succeeds?: readonly string[];
  /** Semantic component blocks between capability district and plot/building (RFC9-4). */
  readonly componentBlocks?: readonly ComponentBlockDeclaration[];
  /** Executed RFC4-27 mapping coverage record required for earned emptiness (RFC9-27 / REQ-005 S2). */
  readonly mappingCoverageRecord?: MappingCoverageRecord;
}

export interface OrrerySnapshotFile {
  readonly id: string;
  readonly path: string;
  readonly resourceKind: ResourceKind;
  readonly language: string;
  readonly lineCount: number | null;
  readonly sizeBytes: number | null;
  readonly commitCount: number | null;
  /** Days between last commit and evaluation.asOfInstant (never wall-clock Date.now()). */
  readonly lastCommitDaysAgo: number | null;
  readonly hasPairedTest: boolean | null;
  readonly testFileCount: number | null;
  readonly testLinkage?: TestLinkageKind;
  readonly imports: readonly string[];
  /** Observed non-import structural relations (edge channel only; never influences home position, RFC9-9). */
  readonly structurallyRelatedTo?: readonly string[];
  /** Execution work->work dependencies (edge channel only; never influences home position, RFC9-9). */
  readonly executionDependsOn?: readonly string[];
  readonly capabilityIds: readonly string[];
  /** Semantic component block ID inside the capability district (RFC9-4). */
  readonly componentBlockId?: string;
  /** Repository identity for multi-repo toggleable overlay (RFC9-22). */
  readonly repositoryId?: string;
  /** Non-anchoring inferred mapping hints annotated hatched with provenance (RFC9-5). */
  readonly inferredCapabilityHints?: readonly InferredCapabilityHint[];
  /** Explicit placement declaration for multi-capability files (RFC9-20). */
  readonly declaredPlacements?: readonly string[];
  /** Provenance of capability membership (V5 4-tier ladder). */
  readonly mappingSource?: MappingSourceKind;
  /** Deterministic classifier rule ID that matched this file, if any (RFC9-3 explainability). */
  readonly matchedClassifierRuleId?: string;
  /** Observed openspec/specs/<slug> or REQ-* citations in source. */
  readonly specCitations?: readonly string[];
  /** Top-level crate/package/directory group for directory-anatomy & unmapped sub-grouping. */
  readonly crateOrGroup?: string;
  /** For collapsed vault parcels (RFC9-42/43): exact member file count inside this vault. */
  readonly vaultMemberCount?: number;
  readonly vaultCategory?: string;
  /** Optional executed verification evidence for the V0 Verification lens (RFC9-32). */
  readonly verificationRecord?: VerificationEvidenceRecord;
  /** Optional open challenges (admitted challenges suspend to challenge-suspended / suspended tier, RFC2-13). */
  readonly challenges?: readonly ChallengeRecord[];
  /** Optional secondary Unknown reasons (disclosed separately from primary reason, RFC6-17/22). */
  readonly secondaryUnknownReasons?: readonly UnknownReason[];
  /** True when static AST/regex source parsing threw an exception (imports/inline-tests degraded to Unknown; VIS-2). */
  readonly parseFailed?: boolean;
  /** Optional RFC 0008 / RFC2-18 Execution work state fields (verbatim, never conflated with estimates). */
  readonly workState?: FileWorkStateRecord;
}

export interface RepositoryBoundaryInput {
  readonly id: string;
  readonly label: string;
  readonly availability: 'available' | 'unavailable' | 'unconsented';
  readonly resolutionRoute?: string;
}

export interface AuthorityOverlayInput {
  readonly governanceRoot: string;
  readonly directWriteNamespaces?: readonly string[];
  readonly adapters: readonly {
    readonly id: string;
    readonly kind: string;
    readonly authorizationState: 'authorized' | 'unconsented' | 'revoked' | 'unknown';
  }[];
  readonly declaredEgressProviders: readonly {
    readonly id: string;
    readonly label: string;
    readonly declaredBy: string;
  }[];
  readonly executionProfiles: readonly {
    readonly id: string;
    readonly mode: 'daemon-never-executes' | 'sandboxed-agent' | 'attended-owner';
    readonly isolationClass: string;
  }[];
}

export interface SecretExclusionSummary {
  /** Aggregate sealed count only when >= minimumAggregationThreshold (SEC-5, RFC9-29). */
  readonly sealedZoneCount: number;
  readonly minimumAggregationThreshold: number;
  readonly suppressedBelowThreshold: boolean;
  /** Optional per-evaluation salt for non-dictionary-probeable digest checks (RFC9-29). */
  readonly excludedPathSalt?: string;
  /** Digests of normalized excluded paths (server-side or salted; never plain filenames). */
  readonly excludedPathDigests: readonly string[];
}

export interface OrrerySnapshot {
  /** Literal non-codename `map-snapshot/1.0` preferred (RFC9-1); `orrery-snapshot/1.0` accepted for study compatibility. */
  readonly schemaVersion: 'map-snapshot/1.0' | 'orrery-snapshot/1.0';
  readonly surfaceName?: 'map';
  readonly projectId: string;
  readonly projectName: string;
  /** True when observing Syzygy itself — never certifies Syzygy's own alignment (trust-and-evidence.md). */
  readonly selfObservation: boolean;
  readonly evaluation: OrreryEvaluation;
  readonly capabilities: readonly OrreryCapability[];
  readonly files: readonly OrrerySnapshotFile[];
  readonly secretExclusions: SecretExclusionSummary;
  readonly repositories?: readonly RepositoryBoundaryInput[];
  readonly authorityBoundaries?: AuthorityOverlayInput;
}

export interface LayoutBaselineEntry {
  readonly districtId: string;
  readonly x: number;
  readonly z: number;
  readonly reservedWidth: number;
  readonly reservedDepth: number;
  readonly cols: number;
  /** Frozen building fileId order inside this district so appends never reflow existing parcels (RFC9-15). */
  readonly parcelOrder: readonly string[];
}

export interface LayoutBaseline {
  readonly layoutVersion: string;
  readonly baselineDigest?: string;
  readonly declarationsDigest?: string;
  readonly adoptionRef?: string;
  readonly districts: readonly LayoutBaselineEntry[];
  readonly retiredDistrictIds?: readonly string[];
  readonly frontierNextX?: number;
  readonly frontierNextZ?: number;
}

export interface FixedGridDistrictSlot {
  readonly id: string;
  readonly label: string;
  readonly kind: CityDistrict['kind'];
  readonly capabilityId: string | null;
  readonly annexOf: string | null;
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
  readonly cols: number;
  readonly rows: number;
  readonly placementNote: string;
}

export interface FixedGridBuildingSlot {
  readonly fileId: string;
  readonly districtId: string;
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
}

export interface FixedGridLock {
  readonly viewId: ViewId;
  readonly bounds: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number };
  readonly districts: readonly FixedGridDistrictSlot[];
  readonly roads: readonly CityRoad[];
  readonly buildingSlots: readonly FixedGridBuildingSlot[];
  readonly lockBuildingSlots: boolean;
}

export interface ActiveFilterOptions {
  readonly excludeResourceKinds?: readonly ResourceKind[];
  readonly excludeDistrictIds?: readonly string[];
  /** Personal filter matching path prefixes (RFC9-13; never hides RFC9-44 unmapped district by default). */
  readonly excludePathPrefixes?: readonly string[];
}

export interface OverlayToggleOptions {
  readonly repositoryMembership?: boolean;
  readonly authorityBoundaries?: boolean;
}

export interface ProjectionOptions {
  readonly viewId: ViewId;
  readonly lensId?: HomeLensId;
  readonly includeDocs?: boolean;
  readonly includeTests?: boolean;
  readonly includeVaults?: boolean;
  readonly layoutBaseline?: LayoutBaseline;
  readonly fixedGrid?: FixedGridLock;
  readonly layoutVersion?: string;
  /** Explicit lawful non-narrowing suppression of declared-dependency edge channel for named regions (RFC9-9(a)). */
  readonly suppressDeclaredDependencyRegions?: readonly string[];
  /** Personal filters producing a persistent hidden-item count disclosure (RFC9-13). */
  readonly activeFilters?: ActiveFilterOptions;
  /** Toggleable repository-membership and trust-authority overlays (RFC9-22, RFC9-23). */
  readonly overlays?: OverlayToggleOptions;
}

export interface ChannelRegistryEntry {
  readonly id: string;
  readonly channel: 'height' | 'color' | 'proximity' | 'edge-positional-state' | 'resource-kind' | 'freshness' | 'unknown' | 'inert' | 'diorama';
  readonly title: string;
  readonly sourceMetric: string;
  readonly unit: string;
  readonly adoptionRef: string;
  readonly inert?: boolean;
  readonly windowRequired?: boolean;
  readonly window?: string;
  readonly legendSummary: string;
  readonly unknownBehavior: string;
  readonly freshnessBehavior: string;
  readonly evidencePath: string;
  readonly paletteStops?: readonly { readonly label: string; readonly color: string }[];
}

export interface GeneratedLegend {
  readonly viewId: ViewId;
  readonly lensId: HomeLensId | null;
  readonly isHomeGeography: boolean;
  readonly analyticalMarker: string | null;
  readonly entries: readonly ChannelRegistryEntry[];
}

export interface DistrictComponentBlock {
  readonly id: string;
  readonly name: string;
  readonly buildingIds: readonly string[];
}

export interface CityDistrict {
  readonly id: string;
  readonly label: string;
  readonly kind:
    | 'capability'
    | 'shared'
    | 'placement-undeclared'
    | 'contradiction'
    | 'unadopted-draft'
    | 'retired-ghost'
    | 'unmapped'
    | 'docs'
    | 'vault'
    | 'analytical-zone';
  readonly capabilityId: string | null;
  readonly annexOf: string | null;
  readonly vacantSpec: boolean;
  /** True ONLY when backed by an executed negative RFC4-27 mapping coverage record (REQ-005 S2). */
  readonly earnedEmpty?: boolean;
  readonly mappingCoverageRef?: string | null;
  /** True during fixed-grid historical timelapse for districts that do not yet exist at this frame's revision. */
  readonly reservedFuture?: boolean;
  /** True when the capability is an unadopted draft rendering proposed + "unadopted" plate anchoring nothing (RFC9-5). */
  readonly unadopted?: boolean;
  /** True when the capability is retired and ghosted as a rendered event (RFC9-6). */
  readonly retired?: boolean;
  /** True when housing competing placement contradictions (RFC9-20). */
  readonly conflictMarker?: boolean;
  readonly adjudicationRoute?: string | null;
  readonly componentBlocks?: readonly DistrictComponentBlock[];
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
  readonly cols: number;
  /** Physically housed buildings inside this district rectangle. */
  readonly buildingCount: number;
  /** RFC9-21 total distinct member identities belonging to this capability (unique housed + shared contributors). */
  readonly memberCount: number;
  readonly observedCount: number;
  readonly unknownCount: number;
  readonly docCount: number;
  readonly vaultCount: number;
  /** RFC9-21: full count of valid multi-capability files contributing to this capability (excludes Contradictions). */
  readonly sharedContributionCount: number;
  /** RFC9-21 disclosure string when sharedContributionCount > 0 (e.g. "2 shared, counted once at project scope"). */
  readonly sharedDisclosure: string | null;
  readonly placementNote: string;
}

export interface CityRoad {
  readonly id: string;
  readonly kind: 'arterial' | 'collector';
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
}

export interface EncodingExplanation {
  readonly heightChannelId: string;
  readonly heightReason: string;
  readonly colorChannelId: string;
  readonly colorReason: string;
  readonly proximityChannelId: string;
  readonly proximityReason: string;
  readonly resourceKindReason: string;
}

export interface PresenceLinkMarker {
  readonly capabilityId: string;
  readonly districtId: string;
  readonly kernelSelectionId: string;
  readonly nonClone: true;
}

export interface CityBuilding {
  readonly id: string;
  readonly fileId: string;
  readonly path: string;
  readonly label: string;
  readonly districtId: string;
  readonly districtLabel: string;
  readonly componentBlockId?: string | null;
  readonly repositoryId?: string | null;
  readonly resourceKind: ResourceKind;
  readonly language: string;
  readonly placementKind: PlacementKind;
  readonly mappingSource: MappingSourceKind;
  readonly capabilityIds: readonly string[];
  readonly specCitations: readonly string[];
  readonly crateOrGroup: string;
  readonly inferredHints?: readonly (InferredCapabilityHint & { readonly hatched: true })[];
  readonly presenceLinks?: readonly PresenceLinkMarker[];
  readonly conflictMarker?: boolean;
  readonly adjudicationRoute?: string | null;
  readonly resolutionRoute?: string | null;
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  readonly heightUnknown: boolean;
  readonly color: string;
  readonly colorBand: string;
  readonly colorUnknown: boolean;
  readonly epistemicLabel: EpistemicLabel;
  readonly unknownReason: UnknownReason | null;
  /** Explicit `"Unknown"` text label required on every Unknown entity (REQ-006 S1, RFC9-27). */
  readonly unknownLabel?: 'Unknown' | null;
  /** Explicit rendering tier when suspended by admitted challenge or verified (RFC2-13/25). */
  readonly renderingTier?: Cap1RenderingTier;
  readonly deterministicBasis?: string | null;
  /** Disclosed when a non-code resource has no declared capability (REQ-004 S2). */
  readonly unmappedResource?: boolean;
  /** Explicit disclaimer on unmapped code parcels (RFC9-14, RFC9-44, REQ-009 S2). */
  readonly pathDerivedPlacementDisclaimer?: string | null;
  readonly declarationDraftingRoute?: string | null;
  readonly mappingRuleRoute?: string | null;
  readonly verificationRecord?: VerificationEvidenceRecord;
  /** RFC9-32 / RFC 0008 Execution work state propagated onto 3D & tabular surfaces identically (RFC9-46). */
  readonly workState?: FileWorkStateRecord;
  readonly freshness: FreshnessState;
  readonly lineCount: number | null;
  readonly sizeBytes: number | null;
  readonly commitCount: number | null;
  readonly lastCommitDaysAgo: number | null;
  readonly hasPairedTest: boolean | null;
  readonly testLinkage: TestLinkageKind;
  readonly vaultMemberCount: number | null;
  readonly importCount: number;
  readonly importedByCount: number;
  readonly explanation: EncodingExplanation;
}

export interface CityEdge {
  readonly id: string;
  readonly fromId: string;
  readonly toId: string;
  readonly relation:
    | 'declared-dependency'
    | 'observed-import'
    | 'structurally-related'
    | 'execution-depends-on'
    | 'succeeds'
    | 'multi-capability-presence'
    | 'profile-depends-on'
    | 'profile-subproject-of'
    | 'profile-contains-project';
  readonly epistemicLabel: EpistemicLabel;
  readonly positionalState?: 'honored' | 'not-honored' | 'unknown';
  readonly backlogCategory?: 'refresh-clearable' | 'structurally-unhonorable' | null;
  readonly unknownReason?: UnknownReason | null;
  readonly evidencePaths?: readonly string[];
  readonly confirmationState?: 'declared' | 'unconfirmed-asymmetric';
  readonly nonPositionalOnly?: boolean;
}

export interface CityTableRow {
  readonly buildingId: string;
  readonly path: string;
  readonly districtLabel: string;
  readonly resourceKind: ResourceKind;
  readonly placementKind: PlacementKind;
  readonly epistemicLabel: EpistemicLabel;
  readonly unknownReason: UnknownReason | null;
  /** Explicit `"Unknown"` text label required on every Unknown entity (REQ-006 S1, RFC9-27). */
  readonly unknownLabel?: 'Unknown' | null;
  /** Explicit rendering tier when suspended by admitted challenge or verified (RFC2-13/25). */
  readonly renderingTier?: Cap1RenderingTier;
  readonly deterministicBasis?: string | null;
  /** Disclosed when a non-code resource has no declared capability (REQ-004 S2). */
  readonly unmappedResource?: boolean;
  /** Explicit disclaimer on unmapped code parcels (RFC9-14, RFC9-44, REQ-009 S2). */
  readonly pathDerivedPlacementDisclaimer?: string | null;
  readonly declarationDraftingRoute?: string | null;
  readonly mappingRuleRoute?: string | null;
  readonly resolutionRoute?: string | null;
  readonly adjudicationRoute?: string | null;
  readonly verificationRecord?: VerificationEvidenceRecord;
  /** RFC9-32 / RFC 0008 Execution work state propagated onto 3D & tabular surfaces identically (RFC9-46). */
  readonly workState?: FileWorkStateRecord;
  readonly freshness: FreshnessState;
  readonly lineCount: number | null;
  readonly commitCount: number | null;
  readonly hasPairedTest: boolean | null;
  readonly testLinkage: TestLinkageKind;
  readonly vaultMemberCount: number | null;
  readonly heightMetric: string;
  readonly colorBand: string;
}

export interface CityAggregates {
  readonly totalBuildings: number;
  readonly observedBuildings: number;
  readonly unknownBuildings: number;
  readonly docBuildings: number;
  readonly vaultBuildings: number;
  readonly vaultCollapsedFiles: number;
  readonly unmappedBuildings: number;
  readonly unmappedNonCodeResources: number;
  readonly sharedBuildings: number;
  readonly contradictedBuildings: number;
  readonly vacantCapabilities: number;
  readonly unknownByPrimaryReason: Readonly<Record<string, number>>;
  readonly declaredDependencyBacklog: {
    readonly honored: number;
    readonly refreshClearable: number;
    readonly structurallyUnhonorable: number;
    readonly unknown: number;
  };
}

export interface HiddenItemsDisclosure {
  readonly hiddenCount: number;
  readonly byFilter: Readonly<Record<string, number>>;
  readonly persistentBanner: string | null;
}

export interface RepositoryOverlayZone {
  readonly repositoryId: string;
  readonly label: string;
  readonly availability: 'available' | 'unavailable' | 'unconsented';
  readonly walledUnknownZone: boolean;
  readonly epistemicLabel: EpistemicLabel;
  readonly unknownReason: UnknownReason | null;
  readonly policyState: 'policy-zone' | 'available';
  readonly resolutionRoute: string | null;
  readonly memberBuildingIds: readonly string[];
  readonly splitsCapabilities: false;
}

export interface AuthorityOverlayProjection {
  readonly governanceRoot: {
    readonly path: string;
    readonly directWriteNamespaces: readonly string[];
    readonly soleDirectProjectContentWriteRoot: true;
  };
  readonly adapters: readonly {
    readonly id: string;
    readonly kind: string;
    readonly authorizationState: 'authorized' | 'unconsented' | 'revoked' | 'unknown';
  }[];
  readonly declaredEgressProviders: readonly {
    readonly id: string;
    readonly label: string;
    readonly declaredBy: string;
  }[];
  readonly executionProfiles: readonly {
    readonly id: string;
    readonly mode: 'daemon-never-executes' | 'sandboxed-agent' | 'attended-owner';
    readonly isolationClass: string;
  }[];
  readonly secretZones: {
    readonly sealedMarker: boolean;
    readonly minimumAggregationThreshold: number;
    readonly disclosedCount: number | null;
    readonly disclosureLabel: string;
  };
}

export interface ProjectionOverlays {
  readonly repositoryMembership?: readonly RepositoryOverlayZone[];
  readonly authorityBoundaries?: AuthorityOverlayProjection;
}

export interface CityProjection {
  readonly surfaceName: 'map';
  readonly viewId: ViewId;
  readonly viewTitle: string;
  readonly lensId: HomeLensId | null;
  readonly isHomeGeography: boolean;
  readonly analyticalMarker: string | null;
  readonly layoutVersion: string;
  readonly projectionDigest: string;
  readonly evaluation: OrreryEvaluation;
  readonly selfObservation: boolean;
  readonly bounds: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number };
  readonly districts: readonly CityDistrict[];
  readonly roads: readonly CityRoad[];
  readonly buildings: readonly CityBuilding[];
  readonly edges: readonly CityEdge[];
  readonly legend: GeneratedLegend;
  readonly aggregates: CityAggregates;
  readonly tableRows: readonly CityTableRow[];
  readonly hiddenItems: HiddenItemsDisclosure;
  readonly suppressedDeclaredDependencyRegions: readonly string[];
  readonly overlays?: ProjectionOverlays;
  readonly secretDisclosure: {
    readonly present: boolean;
    readonly label: string;
  };
}

export interface BuildingTransition {
  readonly fileId: string;
  readonly path: string;
  readonly fromX: number;
  readonly fromZ: number;
  readonly fromHeight: number;
  readonly toX: number;
  readonly toZ: number;
  readonly toHeight: number;
  readonly fromDistrictId: string;
  readonly fromDistrictLabel: string;
  readonly toDistrictId: string;
  readonly toDistrictLabel: string;
  readonly distanceMoved: number;
}

export interface CohortDispersionBucket {
  readonly districtId: string;
  readonly districtLabel: string;
  readonly count: number;
}

export interface ViewTransitionSummary {
  readonly fromViewId: ViewId;
  readonly toViewId: ViewId;
  readonly switchKind: 'home-lens-switch' | 'analytical-plane-switch' | 'scenario-switch';
  readonly transitionLabel: string;
  readonly transitions: readonly BuildingTransition[];
  readonly movedCount: number;
  readonly pinnedSummary: {
    readonly fileId: string;
    readonly path: string;
    readonly fromDistrictLabel: string;
    readonly toDistrictLabel: string;
    readonly distanceMoved: number;
    readonly siblingCount: number;
    readonly cohortDispersion: readonly CohortDispersionBucket[];
  } | null;
}

export interface ParsedSourceRef {
  readonly raw: string;
  readonly path: string;
  readonly line: number | null;
  readonly endLine: number | null;
}

export type CoordinateResolutionStatus =
  | 'resolved'
  | 'unresolved-path'
  | 'unresolved-line-out-of-range'
  | 'unresolved-line-unmeasured'
  | 'excluded-by-filter'
  | 'secret-excluded'
  | 'invalid-reference';

export interface CoordinateResolution {
  readonly status: CoordinateResolutionStatus;
  readonly snapshotRevision?: string;
  readonly asOfInstant?: string;
  readonly ref: ParsedSourceRef | null;
  readonly buildingId: string | null;
  readonly districtId: string | null;
  readonly districtLabel: string | null;
  readonly resourceKind: ResourceKind | null;
  readonly placementKind: PlacementKind | null;
  readonly capabilityIds: readonly string[];
  readonly coordinates: { readonly x: number; readonly z: number; readonly height: number } | null;
  readonly lineCount: number | null;
  readonly lineRatio: number | null;
  readonly suggestions?: readonly string[];
  readonly detail: string;
}

export interface StoryStepInput {
  readonly id?: string;
  readonly parent?: string;
  readonly ref: string;
  readonly symbol?: string;
  readonly label?: string;
  readonly note?: string;
}

export interface StoryEdgeInput {
  readonly from: string;
  readonly to: string;
}

export interface StoryInput {
  readonly id?: string;
  readonly title: string;
  readonly summary?: string;
  readonly author?: string;
  readonly model?: string;
  readonly baseRevision?: string;
  readonly steps: readonly (string | StoryStepInput)[];
  readonly edges?: readonly StoryEdgeInput[];
}

export interface RenderedStoryStep {
  readonly index: number;
  readonly stepId: string;
  readonly parentStepId: string | null;
  readonly rawRef: string;
  readonly symbol: string | null;
  readonly label: string;
  readonly note: string | null;
  readonly resolution: CoordinateResolution;
  readonly anchorEpistemic: EpistemicLabel;
  readonly commentaryEpistemic: 'inferred' | null;
}

export type StoryEdgeBasis =
  | 'observed-call'
  | 'observed-file-import'
  | 'observed-reverse-import'
  | 'same-file-jump'
  | 'inferred'
  | 'unresolved-endpoint';

export interface RenderedStoryEdge {
  readonly fromStep: number;
  readonly toStep: number;
  readonly fromStepId: string;
  readonly toStepId: string;
  readonly fromBuildingId: string | null;
  readonly toBuildingId: string | null;
  readonly basis: StoryEdgeBasis;
  /** Strict epistemic label for the hop claim (file-import does not fabricate a verified runtime/symbol call). */
  readonly epistemicLabel: EpistemicLabel;
  readonly fileImportObserved: boolean;
  /** Explicitly separates static/inferred story hops from unmeasured runtime execution traces (REQ-010 S2). */
  readonly runtimeFlowStatus: 'unmeasured-runtime-flow';
  readonly legendNote: string;
}

export interface StoryTabularRow {
  readonly stepIndex: number;
  readonly stepId: string;
  readonly ref: string;
  readonly label: string;
  readonly resolutionStatus: CoordinateResolutionStatus;
  readonly buildingId: string | null;
  readonly districtLabel: string | null;
  readonly anchorEpistemic: EpistemicLabel;
  readonly incomingEdgeBasis: StoryEdgeBasis | null;
  readonly incomingEdgeEpistemic: EpistemicLabel | null;
  readonly incomingEdges: readonly {
    readonly fromStepId: string;
    readonly basis: StoryEdgeBasis;
    readonly epistemicLabel: EpistemicLabel;
    readonly runtimeFlowStatus: 'unmeasured-runtime-flow';
  }[];
  readonly runtimeFlowStatus: 'unmeasured-runtime-flow' | null;
  readonly note: string | null;
  readonly commentaryEpistemic: 'inferred' | null;
}

export interface RenderedStory {
  readonly id: string;
  readonly title: string;
  readonly summary: string | null;
  readonly provenance: {
    readonly author: string;
    readonly model: string | null;
    readonly overlayClass: 'non-authoritative-story-overlay';
    readonly epistemicNote: string;
  };
  readonly personalHighlightLegend: string;
  readonly altersObservedTruth: false;
  readonly viewId: ViewId;
  readonly snapshotRevision: string;
  readonly baseEvaluationId: string;
  readonly revisionSkewWarning: string | null;
  readonly steps: readonly RenderedStoryStep[];
  readonly edges: readonly RenderedStoryEdge[];
  readonly tabularRows: readonly StoryTabularRow[];
  readonly resolvedStepCount: number;
  readonly unresolvedStepCount: number;
  readonly observedEdgeCount: number;
  readonly inferredEdgeCount: number;
  readonly unresolvedEdgeCount: number;
}

export type ProposalWorkState = 'proposed' | 'in-progress';
export type ProposalItemKind = 'new-file' | 'modify-file' | 'new-capability';
export type ProposalConfidence = 'low' | 'medium' | 'high';

export interface ProposedWorkItemInput {
  readonly id?: string;
  readonly kind: ProposalItemKind;
  readonly path?: string;
  readonly capabilityId?: string;
  readonly label?: string;
  readonly nearPath?: string;
  readonly workState?: ProposalWorkState;
  /** Alias for workState (`"proposed" | "in-progress"`, REQ-orrery-map-surface-012 S1). */
  readonly statusTag?: ProposalWorkState;
  readonly estimatedLines?: number;
  readonly estimatedDeltaLines?: number;
  readonly estimatedFiles?: number;
  readonly language?: string;
  readonly confidence?: ProposalConfidence;
  readonly rationale?: string;
  readonly estimatedImports?: readonly string[];
}

export interface ProposedWorkInput {
  readonly id?: string;
  readonly title: string;
  readonly summary?: string;
  readonly workState?: ProposalWorkState;
  /** Alias for workState (`"proposed" | "in-progress"`, REQ-orrery-map-surface-012 S1). */
  readonly statusTag?: ProposalWorkState;
  readonly exclusivityGroup?: string;
  readonly author?: string;
  readonly model?: string;
  readonly baseRevision?: string;
  readonly items: readonly ProposedWorkItemInput[];
}

export interface ProposedWireframeDistrict {
  readonly id: string;
  readonly label: string;
  readonly capabilityId: string | null;
  readonly workState: ProposalWorkState;
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
  readonly isExistingVacant: boolean;
  readonly epistemicLabel: 'inferred';
}

export interface ProposedHollowBuilding {
  readonly id: string;
  readonly itemId: string;
  readonly kind: ProposalItemKind;
  readonly workState: ProposalWorkState;
  readonly status: 'placed' | 'secret-excluded' | 'unresolved-target';
  readonly detail: string;
  readonly path: string;
  readonly label: string;
  readonly districtId: string | null;
  readonly districtLabel: string | null;
  readonly capabilityId: string | null;
  readonly targetBuildingId: string | null;
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
  readonly baseY: number;
  readonly topY: number;
  readonly observedLines: number | null;
  readonly estimatedLines: number | null;
  readonly estimatedDeltaLines: number | null;
  readonly direction: 'new' | 'expand' | 'shrink';
  readonly language: string;
  readonly confidence: ProposalConfidence;
  readonly rationale: string | null;
  readonly epistemicLabel: 'inferred';
}

export interface ProposedEstimatedLink {
  readonly id: string;
  readonly fromId: string;
  readonly toId: string;
  readonly fromPath: string;
  readonly toPath: string;
  readonly epistemicLabel: 'inferred';
}

export interface ProposalTabularRow {
  readonly rowKind: 'hollow-building' | 'wireframe-district';
  readonly id: string;
  readonly itemKind: ProposalItemKind | 'wireframe-district';
  readonly pathOrCapability: string;
  readonly label: string;
  readonly statusTag: ProposalWorkState;
  readonly exclusivityGroup: string | null;
  readonly storageScope: 'session-local' | 'governed-map';
  readonly placementStatus: 'placed' | 'unresolved-target' | 'wireframe-district';
  readonly epistemicLabel: 'inferred';
  readonly rendersSolid: false;
  readonly baseEvaluationId: string;
  readonly author: string;
  readonly model: string | null;
  readonly estimatedLines: number | null;
  readonly estimatedDeltaLines: number | null;
  readonly detail: string;
}

export interface RenderedProposal {
  readonly id: string;
  readonly title: string;
  readonly summary: string | null;
  readonly scenarioContext: 'proposed';
  readonly baseEvaluationId: string;
  readonly workState: ProposalWorkState;
  readonly exclusivityGroup: string | null;
  readonly altersObservedTruth: false;
  readonly anchorsHomeGeography: false;
  readonly mutatesExecutionState: false;
  readonly rendersSolid: false;
  readonly allowedGreen: false;
  readonly provenance: {
    readonly author: string;
    readonly model: string | null;
    readonly epistemicLabel: 'inferred';
    readonly overlayClass: 'non-authoritative-proposed-work-overlay';
    readonly baseRevision: string;
    readonly snapshotRevision: string;
    readonly revisionSkewWarning: string | null;
    readonly epistemicNote: string;
  };
  readonly viewId: ViewId;
  readonly wireframeDistricts: readonly ProposedWireframeDistrict[];
  readonly hollowBuildings: readonly ProposedHollowBuilding[];
  readonly estimatedLinks: readonly ProposedEstimatedLink[];
  readonly tabularRows: readonly ProposalTabularRow[];
  readonly summaryStats: {
    readonly totalItems: number;
    readonly placedHollowBuildings: number;
    readonly newFiles: number;
    readonly modifiedFiles: number;
    readonly newCapabilities: number;
    readonly totalEstimatedAddedLines: number;
    /** SEC-5 / RFC6-27: disclosed strictly at >= minimum aggregation threshold; null when suppressed below threshold. */
    readonly secretExcludedCount: number | null;
    readonly secretExcludedSealed: boolean;
    readonly sealedSecretDisclosure: string;
    readonly unresolvedCount: number;
  };
}

export interface DomainClassifierRule {
  readonly id: string;
  readonly description?: string;
  readonly pathGlob?: string;
  readonly pathPrefix?: string;
  readonly pathRegex?: string;
  readonly crateOrGroup?: string;
  readonly language?: string;
  readonly capabilityIds: readonly string[];
  readonly placement?: string;
  readonly overrideExisting?: boolean;
}

export interface DomainClassifierSpec {
  readonly schemaVersion: 'orrery-domain-classifier/1.0' | 'map-classifier-rules/1.0';
  readonly id: string;
  readonly name: string;
  readonly kind: 'deterministic-rules' | 'ad-hoc-per-commit';
  readonly version?: string;
  readonly adoptionRef?: string;
  readonly author?: string;
  readonly sourceFile?: string;
  readonly minClassificationBar?: number;
  readonly rules: readonly DomainClassifierRule[];
}

export interface UnclassifiedGroupGap {
  readonly group: string;
  readonly count: number;
  readonly samplePaths: readonly string[];
}

export interface ClassificationCoverageReport {
  readonly totalCodeFiles: number;
  readonly classifiedCodeFiles: number;
  readonly unclassifiedCodeFiles: number;
  readonly coverageRatio: number;
  readonly minBar: number;
  readonly meetsBar: boolean;
  /** False when totalCodeFiles === 0 so empty repos never masquerade as passing 100% (VIS-2). */
  readonly applicable?: boolean;
  readonly unclassifiedByGroup: readonly UnclassifiedGroupGap[];
  readonly classifierId: string | null;
  readonly classifierKind: 'deterministic-rules' | 'header-citation-only' | 'ad-hoc-per-commit' | 'none';
  readonly classifierDigest: string | null;
}

export interface ClassifierApplicationResult {
  readonly ok: boolean;
  readonly snapshot: OrrerySnapshot;
  readonly coverage: ClassificationCoverageReport;
  readonly warnings: readonly string[];
  readonly error?: string;
  readonly guidance?: string;
  readonly starterRuleSuggestions?: readonly DomainClassifierRule[];
}
