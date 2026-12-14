import type { ChannelRegistryEntry, GeneratedLegend, HomeLensId, ViewId } from './types.js';

/**
 * Fail-closed channel registry (RFC9-26). Every rendered visual channel and
 * every legend line is generated from an entry here; any unregistered channel
 * ID refuses to render.
 *
 * Palette design (V2 & V5):
 * - All fresh color stops are normalized to constant OKLCH chroma (C₀ ≈ 0.11)
 *   so saturation belongs exclusively to evaluation freshness (RFC9-25).
 * - Structural Maturity uses a non-green cobalt/slate -> ochre palette so green
 *   remains strictly reserved for gate-backed executed verification (VIS-2, V5).
 */
export const CHANNEL_REGISTRY: Readonly<Record<string, ChannelRegistryEntry>> = {
  'height:loc': {
    id: 'height:loc',
    channel: 'height',
    title: 'Block height — Lines of code',
    sourceMetric: 'observed.file.lineCount',
    unit: 'lines (log-scaled blocks)',
    legendSummary: 'Height encodes observed non-empty file lines. Missing line counts render as hatched Unknown stubs, never height 0.',
    unknownBehavior: 'Marked hatched stub (1.15 units, never zero; RFC9-27)',
    freshnessBehavior: 'Inherited from evaluation freshness; stale drops chroma to 0.20x (RFC9-25)',
    evidencePath: 'evaluation.snapshotRevision -> git-blob-line-count',
  },
  'height:maturity-depth': {
    id: 'height:maturity-depth',
    channel: 'height',
    title: 'Block height — Commit & test-linkage depth',
    sourceMetric: 'observed.file.commitCount + observed.file.testLinkage',
    unit: 'first-parent commits + static test linkage (reduced-fidelity)',
    legendSummary: 'Height encodes observed git commit depth (--no-renames) and static test linkage. Missing test linkage renders as a hatched Unknown stub, never height 0.',
    unknownBehavior: 'Marked hatched stub (1.15 units, missing-evidence; RFC9-27)',
    freshnessBehavior: 'Inherited from evaluation freshness; stale drops chroma to 0.20x',
    evidencePath: 'evaluation.snapshotRevision -> git-log-no-renames + static-test-linkage',
  },
  'height:coupling-degree': {
    id: 'height:coupling-degree',
    channel: 'height',
    title: 'Block height — Static import degree',
    sourceMetric: 'observed.file.imports.length + importedByCount',
    unit: 'static intra-snapshot import edges',
    legendSummary: 'Height encodes total observed static import + importer degree within the pinned snapshot.',
    unknownBehavior: 'Marked hatched stub when static import parsing is unavailable',
    freshnessBehavior: 'Inherited from evaluation freshness',
    evidencePath: 'evaluation.snapshotRevision -> static-import-graph',
  },
  'color:architecture-role': {
    id: 'color:architecture-role',
    channel: 'color',
    title: 'Color — Language & resource role',
    sourceMetric: 'observed.file.language / resourceKind',
    unit: 'constant-chroma OKLCH categorical role (RFC9-25)',
    legendSummary: 'Hue separates Rust, TypeScript, Python, Shell/Config, Civic Specs/Docs/Ontologies, and Vaults at constant chroma; Unknown stays hatched neutral slate.',
    unknownBehavior: 'Hatched achromatic slate (#6e747d) with RFC2-24 reason',
    freshnessBehavior: 'Chroma drops to 0.20x exclusively for stale evaluations (RFC9-25)',
    evidencePath: 'evaluation.snapshotRevision -> path-extension-classifier',
    paletteStops: [
      { label: 'Rust', color: '#b55d47' },
      { label: 'TypeScript / JS', color: '#34789c' },
      { label: 'Python', color: '#4b8568' },
      { label: 'Shell / Test / Config', color: '#7b6aa1' },
      { label: 'Civic Spec / Ontology / Doc', color: '#a88346' },
      { label: 'Collapsed Vault Corpus', color: '#697a86' },
      { label: 'Unknown / Unmapped', color: '#6e747d' },
    ],
  },
  'color:loc-heatmap': {
    id: 'color:loc-heatmap',
    channel: 'color',
    title: 'Color — Lines of code bands',
    sourceMetric: 'observed.file.lineCount',
    unit: 'fixed LOC tiers (CVD-safe constant chroma)',
    legendSummary: 'Fixed LOC bands step from Compact (<120) through Mid-rise (120–399) and High-rise (400–899) to Landmarks (900+). Unmeasured stays hatched Unknown slate, never cool.',
    unknownBehavior: 'Hatched achromatic slate (#6e747d), never cool blue',
    freshnessBehavior: 'Chroma drops exclusively for stale evaluations (RFC9-25)',
    evidencePath: 'evaluation.snapshotRevision -> git-blob-line-count',
    paletteStops: [
      { label: 'Compact (1–119 LOC)', color: '#387c94' },
      { label: 'Mid-rise (120–399 LOC)', color: '#4c8b78' },
      { label: 'High-rise (400–899 LOC)', color: '#c28d38' },
      { label: 'Landmark (900+ LOC)', color: '#bf5a46' },
      { label: 'Civic Spec / Doc / Vault', color: '#a2814c' },
      { label: 'Unmeasured (Unknown)', color: '#6e747d' },
    ],
  },
  'color:maturity-heatmap': {
    id: 'color:maturity-heatmap',
    channel: 'color',
    title: 'Color — Structural maturity (non-green; not executed verification)',
    sourceMetric: 'observed.file.testLinkage + commitCount + lastCommitDaysAgo',
    unit: 'structural maturity band (reduced-fidelity; VIS-2)',
    legendSummary: 'Cobalt/steel-blue marks static test-linked stable code; warm ochre marks active churn; missing test linkage or uncertified self-observation renders hatched Unknown slate — never green (VIS-2, RFC9-32).',
    unknownBehavior: 'Hatched achromatic slate (#6e747d) with missing-evidence reason',
    freshnessBehavior: 'Chroma drops exclusively for stale evaluations (RFC9-25)',
    evidencePath: 'evaluation.snapshotRevision -> git-log-no-renames + static-test-linkage',
    paletteStops: [
      { label: 'Direct test-linked & stable', color: '#3b73a3' },
      { label: 'Crate test-linked & stable', color: '#53829e' },
      { label: 'Active churn (>=6 commits, <=14d)', color: '#c48836' },
      { label: 'Verification / linkage absent (Unknown)', color: '#6e747d' },
      { label: 'Civic Spec / Doc / Vault', color: '#9c8055' },
    ],
  },
  'color:cluster-group': {
    id: 'color:cluster-group',
    channel: 'color',
    title: 'Color — Louvain import neighborhood',
    sourceMetric: 'observed.staticImportGraph.louvainCommunity',
    unit: 'deterministic Louvain community ID',
    legendSummary: 'Color distinguishes deterministic Louvain static-import communities; isolated modules sit along the outer perimeter in neutral pewter.',
    unknownBehavior: 'Hatched achromatic slate (#6e747d)',
    freshnessBehavior: 'Chroma drops exclusively for stale evaluations (RFC9-25)',
    evidencePath: 'evaluation.snapshotRevision -> static-import-graph + deterministic-louvain',
    paletteStops: [
      { label: 'Community 1 (largest)', color: '#34789c' },
      { label: 'Community 2', color: '#b55d47' },
      { label: 'Community 3', color: '#4b8568' },
      { label: 'Community 4', color: '#8366a8' },
      { label: 'Community 5+', color: '#ba8439' },
      { label: 'Isolated / Civic', color: '#78808a' },
    ],
  },
  'color:crate-group': {
    id: 'color:crate-group',
    channel: 'color',
    title: 'Color — Crate / top-level package',
    sourceMetric: 'observed.file.crateOrGroup',
    unit: 'physical directory/crate partition',
    legendSummary: 'Color separates physical crates and top-level directories (analytical plane — moves on refactor, never Home Geography).',
    unknownBehavior: 'Hatched achromatic slate (#6e747d)',
    freshnessBehavior: 'Chroma drops exclusively for stale evaluations (RFC9-25)',
    evidencePath: 'evaluation.snapshotRevision -> repo-directory-tree',
    paletteStops: [
      { label: 'Crate / Package A', color: '#34789c' },
      { label: 'Crate / Package B', color: '#b55d47' },
      { label: 'Crate / Package C', color: '#4b8568' },
      { label: 'Crate / Package D', color: '#8366a8' },
      { label: 'Crate / Package E+', color: '#ba8439' },
      { label: 'Civic / Vault', color: '#9c8055' },
    ],
  },
  'proximity:capability-home': {
    id: 'proximity:capability-home',
    channel: 'proximity',
    title: 'Proximity — Capability home geography (3-line legend)',
    sourceMetric: 'declared.capabilityMembership + declared.dependency',
    unit: 'append-stable urban district grid (RFC9-14/15)',
    legendSummary: '1) Declared containment (within district boundary). 2) Declared relatedness (rectangular arterial contact, rendered honored/not-honored). 3) Residual adjacency — carries no meaning (RFC9-9(a)).',
    unknownBehavior: 'Unmapped files sit in the dashed Unmapped District (path-derived placement, may move on refactor; RFC9-44)',
    freshnessBehavior: 'Fixed within a layout version (RFC9-15(b)); overflow spawns outer-frontier annex blocks (RFC9-17)',
    evidencePath: 'openspec/ + .syzygy/map/ layout baseline',
  },
  'proximity:loc-tiers': {
    id: 'proximity:loc-tiers',
    channel: 'proximity',
    title: 'Proximity — Concentric LOC skyline zones',
    sourceMetric: 'observed.file.lineCount fixed band',
    unit: 'concentric downtown-to-suburb grid (analytical plane)',
    legendSummary: 'Landmarks (900+ LOC) cluster at downtown center surrounded by High-rise (400–899), Mid-rise (120–399), and Compact (<120) rings; Civic Docs sit on the east parkway.',
    unknownBehavior: 'Unmeasured files group in an explicit west-perimeter Unknown Lot',
    freshnessBehavior: 'Recomputed per evaluation; no cross-evaluation stability promise (RFC9-10)',
    evidencePath: 'evaluation.snapshotRevision -> git-blob-line-count',
  },
  'proximity:maturity-bands': {
    id: 'proximity:maturity-bands',
    channel: 'proximity',
    title: 'Proximity — Area-proportional maturity corridors',
    sourceMetric: 'observed.structuralMaturityBand',
    unit: 'parallel horizontal zoning corridors (analytical plane)',
    legendSummary: 'Parallel north-to-south avenues of equal width make each maturity band depth proportional to its share of the codebase.',
    unknownBehavior: 'Modules lacking test linkage cluster in the explicit Verification Absent (Unknown) corridor',
    freshnessBehavior: 'Recomputed per evaluation; no cross-evaluation stability promise (RFC9-10)',
    evidencePath: 'evaluation.snapshotRevision -> git-log-no-renames + static-test-linkage',
  },
  'proximity:import-clusters': {
    id: 'proximity:import-clusters',
    channel: 'proximity',
    title: 'Proximity — Deterministic Louvain import courtyards',
    sourceMetric: 'observed.staticImportGraph.louvainCommunity + RCM ordering',
    unit: 'modular courtyard blocks (analytical plane)',
    legendSummary: 'Deterministic Louvain splits dense import graphs into functional neighborhoods; Reverse Cuthill-McKee places directly importing files across collector streets.',
    unknownBehavior: 'Isolated or unparsed files sit on the outer Standalone Perimeter belt',
    freshnessBehavior: 'Recomputed per evaluation; no cross-evaluation stability promise (RFC9-10)',
    evidencePath: 'evaluation.snapshotRevision -> static-import-graph + deterministic-louvain',
  },
  'proximity:directory-anatomy': {
    id: 'proximity:directory-anatomy',
    channel: 'proximity',
    title: 'Proximity — Physical crate / directory anatomy',
    sourceMetric: 'observed.file.crateOrGroup',
    unit: 'physical directory blocks (analytical plane — moves on refactor)',
    legendSummary: 'Groups modules by physical crate/package directory so you can directly contrast physical layout against capability Home Geography.',
    unknownBehavior: 'Root-level files sit in a dedicated root parcel block',
    freshnessBehavior: 'Recomputed per evaluation; moves on refactor (not Home Geography, RFC9-11)',
    evidencePath: 'evaluation.snapshotRevision -> repo-directory-tree',
  },
  'resource-kind:civic-docs': {
    id: 'resource-kind:civic-docs',
    channel: 'resource-kind',
    title: 'Resource kind — Code towers vs Civic annexes & Vaults',
    sourceMetric: 'observed.file.resourceKind',
    unit: 'architectural silhouette + roof marker',
    legendSummary: 'Executable code renders as stepped towers; specs, ontologies, and docs render as low wide-plinth Civic Annexes (SPEC/TTL/DOC); bulk fixture corpora collapse into labelled Vault Parcels (xN, RFC9-42/43).',
    unknownBehavior: 'Unclassified artifacts carry explicit Unknown badge',
    freshnessBehavior: 'Inherited from evaluation freshness',
    evidencePath: 'evaluation.snapshotRevision -> resource-role-classifier',
  },
  'unknown:first-class': {
    id: 'unknown:first-class',
    channel: 'unknown',
    title: 'Unknown — First-class state (VIS-2, RFC9-27)',
    sourceMetric: 'epistemic.label === unknown',
    unit: '45° hatched slate + ? roof plate + RFC2-24 reason',
    legendSummary: 'Missing declarations, unbuilt capabilities, or absent verification evidence render as 45° hatched neutral slate stubs with canonical RFC2-24 reasons — never green, never zero.',
    unknownBehavior: 'Self-defining reserved treatment across every zoom and table row',
    freshnessBehavior: 'Always preserved at every zoom and aggregate level (RFC9-42)',
    evidencePath: 'trust-and-evidence.md / RFC2-24',
  },
};

export function requireRegisteredChannel(channelId: string): ChannelRegistryEntry {
  const entry = CHANNEL_REGISTRY[channelId];
  if (entry === undefined) {
    throw new Error(`RFC9-26 fail-closed: unregistered visual channel "${channelId}" cannot render`);
  }
  return entry;
}

export interface ViewChannelSpec {
  readonly viewId: ViewId;
  readonly viewTitle: string;
  readonly isHomeGeography: boolean;
  readonly analyticalMarker: string | null;
  readonly heightChannelId: string;
  readonly colorChannelId: string;
  readonly proximityChannelId: string;
}

export function resolveViewChannels(viewId: ViewId, lensId: HomeLensId = 'architecture'): ViewChannelSpec {
  if (viewId === 'home-capability') {
    if (lensId === 'maturity') {
      return {
        viewId,
        viewTitle: 'Home Geography (Capabilities · Structural Maturity Lens)',
        isHomeGeography: true,
        analyticalMarker: null,
        heightChannelId: 'height:maturity-depth',
        colorChannelId: 'color:maturity-heatmap',
        proximityChannelId: 'proximity:capability-home',
      };
    }
    return {
      viewId,
      viewTitle: 'Home Geography (Capabilities · Architecture Lens)',
      isHomeGeography: true,
      analyticalMarker: null,
      heightChannelId: 'height:loc',
      colorChannelId: 'color:architecture-role',
      proximityChannelId: 'proximity:capability-home',
    };
  }
  if (viewId === 'lines-of-code') {
    return {
      viewId,
      viewTitle: 'Analytical View — Lines of Code Skyline',
      isHomeGeography: false,
      analyticalMarker: 'Analytical plane (not Home Geography): concentric LOC skyline — press H to return to capability Home.',
      heightChannelId: 'height:loc',
      colorChannelId: 'color:loc-heatmap',
      proximityChannelId: 'proximity:loc-tiers',
    };
  }
  if (viewId === 'code-maturity') {
    return {
      viewId,
      viewTitle: 'Analytical View — Structural Code Maturity',
      isHomeGeography: false,
      analyticalMarker: 'Analytical plane (not Home Geography): area-proportional maturity corridors (static test linkage, not executed pass/fail) — press H for Home.',
      heightChannelId: 'height:maturity-depth',
      colorChannelId: 'color:maturity-heatmap',
      proximityChannelId: 'proximity:maturity-bands',
    };
  }
  if (viewId === 'directory-anatomy') {
    return {
      viewId,
      viewTitle: 'Analytical View — Physical Crate / Directory Anatomy',
      isHomeGeography: false,
      analyticalMarker: 'Analytical plane (not Home Geography): physical directory/crate layout (moves on refactor) — press H for capability Home.',
      heightChannelId: 'height:loc',
      colorChannelId: 'color:crate-group',
      proximityChannelId: 'proximity:directory-anatomy',
    };
  }
  return {
    viewId: 'dependency-cluster',
    viewTitle: 'Analytical View — Louvain Import Clusters',
    isHomeGeography: false,
    analyticalMarker: 'Analytical plane (not Home Geography): deterministic Louvain import neighborhoods — press H for capability Home.',
    heightChannelId: 'height:coupling-degree',
    colorChannelId: 'color:cluster-group',
    proximityChannelId: 'proximity:import-clusters',
  };
}

export function generateLegend(
  viewId: ViewId,
  lensId: HomeLensId | null,
  includeDocs: boolean,
): GeneratedLegend {
  const spec = resolveViewChannels(viewId, lensId ?? 'architecture');
  const ids = [
    spec.heightChannelId,
    spec.colorChannelId,
    spec.proximityChannelId,
    ...(includeDocs ? ['resource-kind:civic-docs'] : []),
    'unknown:first-class',
  ];
  return {
    viewId: spec.viewId,
    lensId: spec.isHomeGeography ? (lensId ?? 'architecture') : null,
    isHomeGeography: spec.isHomeGeography,
    analyticalMarker: spec.analyticalMarker,
    entries: ids.map(requireRegisteredChannel),
  };
}
