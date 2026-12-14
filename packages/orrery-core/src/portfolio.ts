import { sha256Hex } from './hash.js';
import {
  MAP_PORTFOLIO_SCHEMA,
  MAP_SURFACE_API_NAME,
  type CityEdge,
  type LayoutBaseline,
  type OrrerySnapshot,
} from './types.js';

export type RegisteredProfileRelationKind = 'depends-on' | 'subproject-of' | 'contains-project';

export interface ProfileRelationRegistryEntry {
  readonly relation: RegisteredProfileRelationKind;
  readonly profile: 'portfolio';
  readonly semanticClass: 'profile-declared';
  readonly authority: string;
  readonly legendLabel: string;
  readonly adoptionRef: string;
}

export const PORTFOLIO_PROFILE_RELATION_REGISTRY: Readonly<
  Record<RegisteredProfileRelationKind, ProfileRelationRegistryEntry>
> = {
  'depends-on': {
    relation: 'depends-on',
    profile: 'portfolio',
    semanticClass: 'profile-declared',
    authority: 'RFC1-7 / RFC3-14 / RFC9-8',
    legendLabel: 'Portfolio declared depends-on (profile relation — never counted or rendered as observed depends_on)',
    adoptionRef: 'RFC-0009/A-521',
  },
  'subproject-of': {
    relation: 'subproject-of',
    profile: 'portfolio',
    semanticClass: 'profile-declared',
    authority: 'RFC1-7 / RFC3-14 / RFC9-8',
    legendLabel: 'Portfolio subproject-of (profile relation)',
    adoptionRef: 'RFC-0009/A-521',
  },
  'contains-project': {
    relation: 'contains-project',
    profile: 'portfolio',
    semanticClass: 'profile-declared',
    authority: 'RFC1-7 / RFC3-14 / RFC9-8',
    legendLabel: 'Portfolio contains-project (profile relation)',
    adoptionRef: 'RFC-0009/A-521',
  },
};

export interface PortfolioProjectEntry {
  readonly projectId: string;
  readonly name: string;
  readonly group?: string;
  readonly order?: number;
}

export interface PortfolioCrossProjectRelation {
  readonly fromProjectId: string;
  readonly toProjectId: string;
  readonly relation: string;
  readonly origin: 'declared-mutual' | 'declared-one-sided' | 'inferred';
  readonly provenance?: string;
}

export interface PortfolioBaselineEntry {
  readonly projectId: string;
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
}

export interface PortfolioWorkspaceInput {
  readonly workspaceId: string;
  readonly manifestGroups: readonly string[];
  readonly projects: readonly PortfolioProjectEntry[];
  readonly relations: readonly PortfolioCrossProjectRelation[];
  readonly baseline?: readonly PortfolioBaselineEntry[];
  readonly workspaceGovernanceStore?: {
    readonly adopted: boolean;
    readonly adoptionRef?: string;
    readonly storeLocation: 'workspace-governance-store' | 'workspace-manifest' | 'local';
  } | null;
}

export interface PlacedPortfolioProject {
  readonly projectId: string;
  readonly name: string;
  readonly group: string;
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
}

export interface RejectedProfileRelation {
  readonly fromProjectId: string;
  readonly toProjectId: string;
  readonly relation: string;
  readonly reason: string;
}

export interface PortfolioProjection {
  readonly schemaVersion: typeof MAP_PORTFOLIO_SCHEMA;
  readonly surfaceName: typeof MAP_SURFACE_API_NAME;
  readonly derivedArrangement: true;
  readonly workspaceId: string;
  readonly proximityDisclaimer: string;
  readonly projects: readonly PlacedPortfolioProject[];
  readonly edges: readonly CityEdge[];
  readonly rejectedProfileRelations: readonly RejectedProfileRelation[];
  readonly nonAnchoringInferredRelations: readonly PortfolioCrossProjectRelation[];
  readonly legendEntries: readonly ProfileRelationRegistryEntry[];
  readonly portfolioDigest: string;
}

export interface PortfolioRelayResult {
  readonly ok: boolean;
  readonly status: 'refused-fail-closed' | 'admitted';
  readonly reason: string;
  readonly coordinatesChanged: boolean;
}

export interface EntityReferenceResolution {
  readonly selectionId: string;
  readonly outcome: 'resolved' | 'retired' | 'unresolvable';
  readonly httpStatus: 200;
  readonly autoRedirected: false;
  readonly entityKind: 'capability' | 'file' | 'unknown';
  readonly label: string | null;
  readonly districtId: string | null;
  readonly ghosted: boolean;
  readonly successorIds: readonly string[];
  readonly detail: string;
}

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * RFC9-8 / RFC9-8(a): Project a multi-project workspace as a derived,
 * append-stable arrangement keyed strictly by project identity.
 * Unregistered profile relations fail closed and never render (RFC9-9, RFC9-26).
 */
export function projectPortfolio(
  workspace: PortfolioWorkspaceInput,
  customRegistry?: Readonly<Record<string, ProfileRelationRegistryEntry>>,
): PortfolioProjection {
  const registry: Readonly<Record<string, ProfileRelationRegistryEntry>> =
    customRegistry ?? PORTFOLIO_PROFILE_RELATION_REGISTRY;
  // RFC9-8(a): Refuse to read layout baselines from workspace-manifest, .syzygy/local/, or an unadopted/absent governance store.
  const store = workspace.workspaceGovernanceStore;
  const baselineAuthorized =
    store === undefined
      ? false
      : store !== null &&
        store.storeLocation === 'workspace-governance-store' &&
        store.adopted === true &&
        typeof store.adoptionRef === 'string' &&
        store.adoptionRef.trim().length > 0;
  const effectiveBaseline = baselineAuthorized ? (workspace.baseline ?? []) : [];
  const baselineById = new Map(effectiveBaseline.map((e) => [e.projectId, e]));
  const groupRank = new Map(workspace.manifestGroups.map((g, idx) => [g, idx]));

  const sortedProjects = [...workspace.projects].sort((a, b) => {
    const ga = groupRank.get(a.group ?? '') ?? Number.MAX_SAFE_INTEGER;
    const gb = groupRank.get(b.group ?? '') ?? Number.MAX_SAFE_INTEGER;
    if (ga !== gb) return ga - gb;
    if ((a.order ?? Number.MAX_SAFE_INTEGER) !== (b.order ?? Number.MAX_SAFE_INTEGER)) {
      return (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER);
    }
    return cmp(a.projectId, b.projectId);
  });

  const PROJECT_W = 18;
  const PROJECT_D = 14;
  const GAP = 6;
  const maxBaselineZ = effectiveBaseline.reduce((m, e) => Math.max(m, e.z + e.depth), 0);
  const placed: PlacedPortfolioProject[] = [];
  const appended: PortfolioProjectEntry[] = [];

  for (const proj of sortedProjects) {
    const pinned = baselineById.get(proj.projectId);
    if (pinned !== undefined) {
      placed.push({
        projectId: proj.projectId,
        name: proj.name,
        group: proj.group ?? 'default',
        x: pinned.x,
        z: pinned.z,
        width: pinned.width,
        depth: pinned.depth,
      });
    } else {
      appended.push(proj);
    }
  }

  // Deterministic append-stable placement for newly added projects; inferred edges never influence placement.
  const startZ = effectiveBaseline.length > 0 ? maxBaselineZ + GAP : 0;
  const cols = Math.max(1, Math.ceil(Math.sqrt(Math.max(1, appended.length))));
  appended.forEach((proj, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    placed.push({
      projectId: proj.projectId,
      name: proj.name,
      group: proj.group ?? 'default',
      x: col * (PROJECT_W + GAP),
      z: startZ + row * (PROJECT_D + GAP),
      width: PROJECT_W,
      depth: PROJECT_D,
    });
  });

  placed.sort((a, b) => cmp(a.projectId, b.projectId));

  const projectIds = new Set(placed.map((p) => p.projectId));
  const edges: CityEdge[] = [];
  const rejectedProfileRelations: RejectedProfileRelation[] = [];
  const nonAnchoringInferredRelations: PortfolioCrossProjectRelation[] = [];
  const usedLegendKeys = new Set<string>();

  const sortedRelations = [...workspace.relations].sort((a, b) =>
    cmp(`${a.fromProjectId}|${a.toProjectId}|${a.relation}|${a.origin}`, `${b.fromProjectId}|${b.toProjectId}|${b.relation}|${b.origin}`),
  );

  for (const rel of sortedRelations) {
    if (!projectIds.has(rel.fromProjectId) || !projectIds.has(rel.toProjectId)) continue;
    if (rel.origin === 'inferred') {
      nonAnchoringInferredRelations.push(rel);
      continue;
    }
    const entry = Object.prototype.hasOwnProperty.call(registry, rel.relation) ? registry[rel.relation] : undefined;
    const edgeRelation =
      rel.relation === 'depends-on'
        ? 'profile-depends-on'
        : rel.relation === 'subproject-of'
          ? 'profile-subproject-of'
          : rel.relation === 'contains-project'
            ? 'profile-contains-project'
            : null;
    if (entry === undefined || !entry.adoptionRef || !entry.adoptionRef.trim() || edgeRelation === null) {
      rejectedProfileRelations.push({
        fromProjectId: rel.fromProjectId,
        toProjectId: rel.toProjectId,
        relation: rel.relation,
        reason: `RFC9-9/RFC9-26 fail-closed: unregistered, unsupported, or unadopted profile relation "${rel.relation}" does not render`,
      });
      continue;
    }
    usedLegendKeys.add(rel.relation);
    edges.push({
      id: `edge:portfolio:${rel.relation}:${rel.fromProjectId}->${rel.toProjectId}`,
      fromId: `project:${rel.fromProjectId}`,
      toId: `project:${rel.toProjectId}`,
      relation: edgeRelation,
      epistemicLabel: rel.origin === 'declared-mutual' ? 'observed' : 'unknown',
      ...(rel.origin === 'declared-one-sided' ? { unknownReason: 'missing-declaration' as const } : {}),
      confirmationState: rel.origin === 'declared-mutual' ? 'declared' : 'unconfirmed-asymmetric',
      nonPositionalOnly: true,
      evidencePaths: [entry.authority],
    });
  }

  const legendEntries = [...usedLegendKeys]
    .sort(cmp)
    .map((k) => registry[k]!)
    .filter(Boolean);

  const core = {
    schemaVersion: MAP_PORTFOLIO_SCHEMA,
    surfaceName: MAP_SURFACE_API_NAME,
    derivedArrangement: true as const,
    workspaceId: workspace.workspaceId,
    proximityDisclaimer:
      'Portfolio scope has no declared-relatedness reading of proximity (RFC9-8(a)); adjacency carries no semantic meaning.',
    projects: placed,
    edges,
    rejectedProfileRelations,
    nonAnchoringInferredRelations,
    legendEntries,
  };

  return {
    ...core,
    portfolioDigest: sha256Hex(JSON.stringify(core)),
  };
}

/**
 * RFC9-8(a): Portfolio re-lay requires an adopted workspace governance store;
 * never reads or writes layout registries in the workspace manifest or `.syzygy/local/`.
 */
export function requestPortfolioRelay(
  workspace: PortfolioWorkspaceInput,
  adoptionRef?: string,
): PortfolioRelayResult {
  const store = workspace.workspaceGovernanceStore;
  if (!store) {
    return {
      ok: false,
      status: 'refused-fail-closed',
      reason: 'RFC9-8(a) fail-closed: no adopted workspace governance store exists for portfolio layout re-lay.',
      coordinatesChanged: false,
    };
  }
  if (store.storeLocation === 'workspace-manifest' || store.storeLocation === 'local') {
    return {
      ok: false,
      status: 'refused-fail-closed',
      reason: `RFC9-8(a) fail-closed: portfolio layout registries may never live in ${store.storeLocation} (personal presentation state under VIS-6(a)).`,
      coordinatesChanged: false,
    };
  }
  if (!store.adopted || !store.adoptionRef?.trim() || !adoptionRef?.trim()) {
    return {
      ok: false,
      status: 'refused-fail-closed',
      reason: 'RFC9-8(a)/RFC9-16(d) fail-closed: portfolio re-lay requires an adopted workspace governance store and non-empty VIS-4 adoptionRef.',
      coordinatesChanged: false,
    };
  }
  return {
    ok: true,
    status: 'admitted',
    reason: `Portfolio re-lay admitted under adopted workspace governance store (${store.adoptionRef.trim()}) and adoption ${adoptionRef.trim()}.`,
    coordinatesChanged: true,
  };
}

/**
 * RFC9-6 / RFC6-11: Resolve pinned capability/entity selections or URLs stably.
 * Retired identities resolve with `outcome: 'retired'` and successor references —
 * never 404 and never auto-redirecting.
 */
export function resolveEntityReference(
  snapshot: OrrerySnapshot,
  selectionId: string,
  baseline?: LayoutBaseline,
): EntityReferenceResolution {
  const normalizedCapSelection = selectionId
    .replace(/^district:cap:/u, '')
    .replace(/^district:unadopted:/u, '')
    .replace(/#annex-\d+$/u, '');
  const cap = snapshot.capabilities.find((c) => c.id === normalizedCapSelection);
  const successors = snapshot.capabilities
    .filter((c) => (c.succeeds ?? []).includes(normalizedCapSelection))
    .map((c) => c.id)
    .sort(cmp);

  if (cap !== undefined) {
    if (cap.adoptionState === 'unadopted-draft') {
      return {
        selectionId,
        outcome: 'resolved',
        httpStatus: 200,
        autoRedirected: false,
        entityKind: 'capability',
        label: `${cap.name} (unadopted)`,
        districtId: `district:unadopted:${cap.id}`,
        ghosted: false,
        successorIds: successors,
        detail: `Unadopted capability draft "${cap.id}" (${cap.name}) — renders proposed with "unadopted" plate and anchors nothing until VIS-4 adoption (RFC9-5).`,
      };
    }
    if (cap.lifecycle === 'retired') {
      return {
        selectionId,
        outcome: 'retired',
        httpStatus: 200,
        autoRedirected: false,
        entityKind: 'capability',
        label: cap.name,
        districtId: `district:cap:${cap.id}`,
        ghosted: true,
        successorIds: successors,
        detail:
          successors.length > 0
            ? `Capability "${cap.id}" is retired (ghosted); explicit successors: ${successors.join(', ')} (RFC6-11 — no auto-redirect).`
            : `Capability "${cap.id}" is retired and ghosted (RFC6-11 — pinned selection preserved without 404).`,
      };
    }
    return {
      selectionId,
      outcome: 'resolved',
      httpStatus: 200,
      autoRedirected: false,
      entityKind: 'capability',
      label: cap.name,
      districtId: `district:cap:${cap.id}`,
      ghosted: false,
      successorIds: successors,
      detail: `Active capability "${cap.id}" (${cap.name}).`,
    };
  }

  const retiredDistrictId = `district:cap:${normalizedCapSelection}`;
  if (
    (baseline?.retiredDistrictIds ?? []).includes(retiredDistrictId) ||
    (baseline?.retiredDistrictIds ?? []).includes(normalizedCapSelection)
  ) {
    return {
      selectionId,
      outcome: 'retired',
      httpStatus: 200,
      autoRedirected: false,
      entityKind: 'capability',
      label: normalizedCapSelection,
      districtId: retiredDistrictId,
      ghosted: true,
      successorIds: successors,
      detail: `Capability "${normalizedCapSelection}" is recorded retired in baseline ${baseline?.layoutVersion ?? 'unknown'} (RFC6-11 — preserved without 404 or auto-redirect).`,
    };
  }

  const file = snapshot.files.find((f) => f.id === selectionId || `bldg:${f.id}` === selectionId);
  if (file !== undefined) {
    return {
      selectionId,
      outcome: 'resolved',
      httpStatus: 200,
      autoRedirected: false,
      entityKind: 'file',
      label: file.path,
      districtId: null,
      ghosted: false,
      successorIds: [],
      detail: `Active file entity "${file.id}" (${file.path}).`,
    };
  }

  return {
    selectionId,
    outcome: 'unresolvable',
    httpStatus: 200,
    autoRedirected: false,
    entityKind: 'unknown',
    label: null,
    districtId: null,
    ghosted: false,
    successorIds: successors,
    detail: `Selection "${selectionId}" could not be resolved in snapshot ${snapshot.evaluation.snapshotRevision}.`,
  };
}
