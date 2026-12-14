export type ResourceKind = 'code' | 'doc' | 'spec' | 'ontology' | 'config' | 'test' | 'vault';

export type EpistemicLabel = 'observed' | 'inferred' | 'unknown';

export type FreshnessState = 'fresh' | 'stale' | 'broken' | 'superseded';

/**
 * Canonical twelve Unknown reasons from RFC2-24 (closed at twelve; mirrored
 * verbatim from packages/cap1-core/src/vocabulary.ts).
 */
export type UnknownReason =
  | 'missing-declaration'
  | 'missing-evidence'
  | 'no-currency-bound-declared'
  | 'stale-beyond-currency-bound'
  | 'mapping-coverage-absent'
  | 'unconsented-source-or-provider'
  | 'excluded-content'
  | 'contradicted-pending-adjudication'
  | 'challenge-suspended'
  | 'source-uncaptured-or-unreachable'
  | 'reference-unresolvable'
  | 'execution-blocked';

export type ViewId =
  | 'home-capability'
  | 'lines-of-code'
  | 'code-maturity'
  | 'dependency-cluster'
  | 'directory-anatomy';

export type HomeLensId = 'architecture' | 'maturity';

export type PlacementKind =
  | 'capability-home'
  | 'shared-infrastructure'
  | 'placement-undeclared'
  | 'unknown-placed-contradiction'
  | 'unmapped-path-derived'
  | 'resource-civic'
  | 'vault-corpus'
  | 'vacant-capability-lot'
  | 'analytical-cluster';

export type MappingSourceKind = 'declared-map' | 'deterministic-classifier' | 'header-citation' | 'llm-draft' | 'unmapped';

export type TestLinkageKind = 'inline' | 'direct-import' | 'stem-paired' | 'crate-tested' | 'none' | 'unknown';

export interface OrreryEvaluation {
  readonly snapshotRevision: string;
  readonly capturedAt: string;
  readonly asOfInstant: string;
  readonly sourceLabel: string;
  readonly freshness: FreshnessState;
  readonly gitHistoryFidelity?: 'full' | 'first-parent-no-renames' | 'shallow' | 'absent';
}

export interface OrreryCapability {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly declaredBy: string;
  readonly dependsOn?: readonly string[];
  readonly unbuilt?: boolean;
}

export interface OrrerySnapshotFile {
  readonly id: string;
  readonly path: string;
  readonly resourceKind: ResourceKind;
  readonly language: string;
  readonly lineCount: number | null;
  readonly sizeBytes: number;
  readonly commitCount: number | null;
  /** Days between last commit and evaluation.asOfInstant (never wall-clock Date.now()). */
  readonly lastCommitDaysAgo: number | null;
  readonly hasPairedTest: boolean | null;
  readonly testFileCount: number | null;
  readonly testLinkage?: TestLinkageKind;
  readonly imports: readonly string[];
  readonly capabilityIds: readonly string[];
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
  readonly schemaVersion: 'orrery-snapshot/1.0';
  readonly projectId: string;
  readonly projectName: string;
  /** True when observing Syzygy itself — never certifies Syzygy's own alignment (trust-and-evidence.md). */
  readonly selfObservation: boolean;
  readonly evaluation: OrreryEvaluation;
  readonly capabilities: readonly OrreryCapability[];
  readonly files: readonly OrrerySnapshotFile[];
  readonly secretExclusions: SecretExclusionSummary;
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

export interface ProjectionOptions {
  readonly viewId: ViewId;
  readonly lensId?: HomeLensId;
  readonly includeDocs?: boolean;
  readonly includeTests?: boolean;
  readonly includeVaults?: boolean;
  readonly layoutBaseline?: LayoutBaseline;
  readonly fixedGrid?: FixedGridLock;
  readonly layoutVersion?: string;
}

export interface ChannelRegistryEntry {
  readonly id: string;
  readonly channel: 'height' | 'color' | 'proximity' | 'resource-kind' | 'freshness' | 'unknown';
  readonly title: string;
  readonly sourceMetric: string;
  readonly unit: string;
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

export interface CityDistrict {
  readonly id: string;
  readonly label: string;
  readonly kind: 'capability' | 'shared' | 'unmapped' | 'docs' | 'vault' | 'analytical-zone';
  readonly capabilityId: string | null;
  readonly annexOf: string | null;
  readonly vacantSpec: boolean;
  /** True during fixed-grid historical timelapse for districts that do not yet exist at this frame's revision. */
  readonly reservedFuture?: boolean;
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
  readonly cols: number;
  readonly buildingCount: number;
  readonly observedCount: number;
  readonly unknownCount: number;
  readonly docCount: number;
  readonly vaultCount: number;
  /** RFC9-21: full count of multi-capability files contributing to this capability (even if homed in shared-infrastructure). */
  readonly sharedContributionCount: number;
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

export interface CityBuilding {
  readonly id: string;
  readonly fileId: string;
  readonly path: string;
  readonly label: string;
  readonly districtId: string;
  readonly districtLabel: string;
  readonly resourceKind: ResourceKind;
  readonly language: string;
  readonly placementKind: PlacementKind;
  readonly mappingSource: MappingSourceKind;
  readonly capabilityIds: readonly string[];
  readonly specCitations: readonly string[];
  readonly crateOrGroup: string;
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
  readonly freshness: FreshnessState;
  readonly lineCount: number | null;
  readonly sizeBytes: number;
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
  readonly relation: 'declared-dependency' | 'observed-import';
  readonly epistemicLabel: EpistemicLabel;
  readonly positionalState?: 'honored' | 'not-honored' | 'unknown';
  readonly backlogCategory?: 'refresh-clearable' | 'structurally-unhonorable' | null;
}

export interface CityTableRow {
  readonly buildingId: string;
  readonly path: string;
  readonly districtLabel: string;
  readonly resourceKind: ResourceKind;
  readonly placementKind: PlacementKind;
  readonly epistemicLabel: EpistemicLabel;
  readonly unknownReason: UnknownReason | null;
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

export interface CityProjection {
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
  readonly legendNote: string;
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
  readonly viewId: ViewId;
  readonly snapshotRevision: string;
  readonly revisionSkewWarning: string | null;
  readonly steps: readonly RenderedStoryStep[];
  readonly edges: readonly RenderedStoryEdge[];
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

export interface RenderedProposal {
  readonly id: string;
  readonly title: string;
  readonly summary: string | null;
  readonly workState: ProposalWorkState;
  readonly exclusivityGroup: string | null;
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
  readonly summaryStats: {
    readonly totalItems: number;
    readonly placedHollowBuildings: number;
    readonly newFiles: number;
    readonly modifiedFiles: number;
    readonly newCapabilities: number;
    readonly totalEstimatedAddedLines: number;
    readonly secretExcludedCount: number;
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
  readonly schemaVersion: 'orrery-domain-classifier/1.0';
  readonly id: string;
  readonly name: string;
  readonly kind: 'deterministic-rules' | 'ad-hoc-per-commit';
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
