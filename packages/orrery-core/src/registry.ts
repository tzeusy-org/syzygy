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
    adoptionRef: 'RFC-0009/A-544',
    legendSummary: 'Height encodes observed non-empty file lines. Missing line counts render as hatched Unknown stubs, never height 0.',
    unknownBehavior: 'Marked hatched stub (1.15 units, never zero; RFC9-27)',
    freshnessBehavior: 'Inherited from evaluation freshness; stale drops chroma to 0.20x (RFC9-25)',
    evidencePath: 'evaluation.snapshotRevision -> git-blob-line-count',
  },
  'height:verification-evidence': {
    id: 'height:verification-evidence',
    channel: 'height',
    title: 'Block height — Executed verification evidence depth',
    sourceMetric: 'observed.file.verificationRecord',
    unit: 'executed verification evidence tier (V0 Verification lens; RFC9-32)',
    adoptionRef: 'RFC-0009/A-544',
    legendSummary: 'Height reflects executed verification evidence when present; missing verification evidence renders as a hatched Unknown stub with RFC2-24 reason, never pass/fail or height 0.',
    unknownBehavior: 'Marked hatched stub (1.15 units, missing-evidence; RFC9-27)',
    freshnessBehavior: 'Inherited from evaluation freshness; stale drops chroma to 0.20x (RFC9-25)',
    evidencePath: 'evaluation.snapshotRevision -> executed-verification-records',
  },
  'height:maturity-depth': {
    id: 'height:maturity-depth',
    channel: 'height',
    title: 'Block height — Commit & test-linkage depth',
    sourceMetric: 'observed.file.commitCount + observed.file.testLinkage',
    unit: 'first-parent commits + static test linkage (reduced-fidelity)',
    adoptionRef: 'RFC-0009/A-544',
    windowRequired: true,
    window: 'first-parent-to-asOfInstant',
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
    adoptionRef: 'RFC-0009/A-544',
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
    adoptionRef: 'RFC-0009/A-544',
    legendSummary: 'Hue separates Rust, TypeScript, Python, Shell/Config, Docs/Specs/Ontologies, and Collapsed Vaults at constant chroma; Unknown stays hatched neutral slate.',
    unknownBehavior: 'Hatched achromatic slate (#6e747d) with RFC2-24 reason',
    freshnessBehavior: 'Chroma drops to 0.20x exclusively for stale evaluations (RFC9-25)',
    evidencePath: 'evaluation.snapshotRevision -> path-extension-classifier',
    paletteStops: [
      { label: 'Rust', color: '#b55d47' },
      { label: 'TypeScript / JS', color: '#34789c' },
      { label: 'Python', color: '#b06584' },
      { label: 'Shell / Test / Config', color: '#7b6aa1' },
      { label: 'Docs / Specs / Ontologies', color: '#a88346' },
      { label: 'Collapsed Vaults', color: '#697a86' },
      { label: 'Unknown / Unmapped', color: '#6e747d' },
    ],
  },
  'color:verification-status': {
    id: 'color:verification-status',
    channel: 'color',
    title: 'Color — Executed verification status (V0 Verification lens)',
    sourceMetric: 'observed.file.verificationRecord.status',
    unit: 'executed verification outcome (never synthesized; RFC9-32)',
    adoptionRef: 'RFC-0009/A-544',
    legendSummary: 'Encodes executed verification records only: passed (gate-backed), failed, or Unknown (missing-evidence) when no executed verification record exists — never infers pass/fail.',
    unknownBehavior: 'Hatched achromatic slate (#6e747d) with missing-evidence reason',
    freshnessBehavior: 'Chroma drops to 0.20x exclusively for stale evaluations (RFC9-25)',
    evidencePath: 'evaluation.snapshotRevision -> executed-verification-records',
    paletteStops: [
      { label: 'Executed verification passed', color: '#3a7d5c' },
      { label: 'Executed verification failed', color: '#bf5a46' },
      { label: 'Docs / Specs / Vaults', color: '#a2814c' },
      { label: 'Verification evidence absent (Unknown)', color: '#6e747d' },
    ],
  },
  'color:loc-heatmap': {
    id: 'color:loc-heatmap',
    channel: 'color',
    title: 'Color — Lines of code bands',
    sourceMetric: 'observed.file.lineCount',
    unit: 'fixed LOC tiers (CVD-safe constant chroma)',
    adoptionRef: 'RFC-0009/A-544',
    legendSummary: 'Fixed LOC bands step from Small (<120) through Medium (120–399) and Large (400–899) to Very Large (900+). Unmeasured stays hatched Unknown slate, never cool.',
    unknownBehavior: 'Hatched achromatic slate (#6e747d), never cool blue',
    freshnessBehavior: 'Chroma drops exclusively for stale evaluations (RFC9-25)',
    evidencePath: 'evaluation.snapshotRevision -> git-blob-line-count',
    paletteStops: [
      { label: 'Small (1–119 LOC)', color: '#387c94' },
      { label: 'Medium (120–399 LOC)', color: '#6973a6' },
      { label: 'Large (400–899 LOC)', color: '#c28d38' },
      { label: 'Very Large (900+ LOC)', color: '#bf5a46' },
      { label: 'Docs / Specs / Vaults', color: '#a2814c' },
      { label: 'Unmeasured (Unknown)', color: '#6e747d' },
    ],
  },
  'color:maturity-heatmap': {
    id: 'color:maturity-heatmap',
    channel: 'color',
    title: 'Color — Structural maturity (non-green; not executed verification)',
    sourceMetric: 'observed.file.testLinkage + commitCount + lastCommitDaysAgo',
    unit: 'structural maturity band (reduced-fidelity; VIS-2)',
    adoptionRef: 'RFC-0009/A-544',
    windowRequired: true,
    window: '14d-from-asOfInstant',
    legendSummary: 'Cobalt/steel-blue marks static test-linked stable code; warm ochre marks active churn (14d window from asOfInstant); missing test linkage or uncertified self-observation renders hatched Unknown slate — never green (VIS-2, RFC9-32).',
    unknownBehavior: 'Hatched achromatic slate (#6e747d) with missing-evidence reason',
    freshnessBehavior: 'Chroma drops exclusively for stale evaluations (RFC9-25)',
    evidencePath: 'evaluation.snapshotRevision -> git-log-no-renames + static-test-linkage',
    paletteStops: [
      { label: 'Direct test-linked & stable', color: '#3b73a3' },
      { label: 'Crate test-linked & stable', color: '#53829e' },
      { label: 'Active churn (>=6 commits, <=14d)', color: '#c48836' },
      { label: 'Verification / linkage absent (Unknown)', color: '#6e747d' },
      { label: 'Docs / Specs / Vaults', color: '#9c8055' },
    ],
  },
  'color:cluster-group': {
    id: 'color:cluster-group',
    channel: 'color',
    title: 'Color — Louvain import cluster',
    sourceMetric: 'observed.staticImportGraph.louvainCommunity',
    unit: 'deterministic Louvain community ID',
    adoptionRef: 'RFC-0009/A-544',
    legendSummary: 'Color distinguishes deterministic Louvain static-import clusters; isolated modules with 0 imports sit in neutral grey.',
    unknownBehavior: 'Hatched achromatic slate (#6e747d)',
    freshnessBehavior: 'Chroma drops exclusively for stale evaluations (RFC9-25)',
    evidencePath: 'evaluation.snapshotRevision -> static-import-graph + deterministic-louvain',
    paletteStops: [
      { label: 'Community 1 (largest)', color: '#34789c' },
      { label: 'Community 2', color: '#b55d47' },
      { label: 'Community 3', color: '#b06584' },
      { label: 'Community 4', color: '#8366a8' },
      { label: 'Community 5+', color: '#ba8439' },
      { label: 'Isolated / Docs', color: '#78808a' },
    ],
  },
  'color:crate-group': {
    id: 'color:crate-group',
    channel: 'color',
    title: 'Color — Crate / top-level package',
    sourceMetric: 'observed.file.crateOrGroup',
    unit: 'physical directory/crate partition',
    adoptionRef: 'RFC-0009/A-544',
    legendSummary: 'Color separates physical crates and top-level directories (analytical plane — moves on refactor, never Home Geography).',
    unknownBehavior: 'Hatched achromatic slate (#6e747d)',
    freshnessBehavior: 'Chroma drops exclusively for stale evaluations (RFC9-25)',
    evidencePath: 'evaluation.snapshotRevision -> repo-directory-tree',
    paletteStops: [
      { label: 'Crate / Package A', color: '#34789c' },
      { label: 'Crate / Package B', color: '#b55d47' },
      { label: 'Crate / Package C', color: '#b06584' },
      { label: 'Crate / Package D', color: '#8366a8' },
      { label: 'Crate / Package E+', color: '#ba8439' },
      { label: 'Docs / Vaults', color: '#9c8055' },
    ],
  },
  'color:churn-hotspot': {
    id: 'color:churn-hotspot',
    channel: 'color',
    title: 'Color — Churn / change-frequency hotspots',
    sourceMetric: 'observed.gitLog.commitCount + lastCommitDaysAgo',
    unit: '4-band churn intensity + civic/vault + Unknown',
    adoptionRef: 'RFC-0009/A-547',
    windowRequired: true,
    window: '14d-and-30d-from-asOfInstant',
    legendSummary: 'Paired with LOC height to surface refactoring hotspots in place (tall + crimson = large & frequently changing; tall + cool blue = stable monolith).',
    unknownBehavior: 'Modules with missing git commit history render neutral hatched slate (Unknown)',
    freshnessBehavior: 'Computed relative to evaluation.asOfInstant (never wall-clock Date.now())',
    evidencePath: 'evaluation.snapshotRevision -> git-log-no-renames',
    paletteStops: [
      { label: 'Dormant / Stable', color: '#387c94' },
      { label: 'Steady (3–9 commits)', color: '#6973a6' },
      { label: 'Active (<=30d / 10+)', color: '#c28d38' },
      { label: 'Hotspot (<=14d & 10+ / 20+)', color: '#bf5a46' },
      { label: 'Docs / Vaults', color: '#9c8055' },
      { label: 'Unmeasured (Unknown)', color: '#6e747d' },
    ],
  },
  'color:coupling-direction': {
    id: 'color:coupling-direction',
    channel: 'color',
    title: 'Color — Import coupling direction',
    sourceMetric: 'observed.staticImportGraph.inDegree vs outDegree',
    unit: '4 directional roles + civic/vault + Unknown',
    adoptionRef: 'RFC-0009/A-547',
    legendSummary: 'Paired with coupling-degree height to distinguish core dependencies (high fan-in), orchestrators (high fan-out), bidirectional hubs, and leaves.',
    unknownBehavior: 'Unparsed or missing-evidence modules render neutral hatched slate (Unknown)',
    freshnessBehavior: 'Bound to evaluation.snapshotRevision; static import graph only, never runtime calls',
    evidencePath: 'evaluation.snapshotRevision -> static-import-graph',
    paletteStops: [
      { label: 'Core (High Fan-In)', color: '#387c94' },
      { label: 'Leaf / Low (0–1)', color: '#6973a6' },
      { label: 'Orchestrator (High Fan-Out)', color: '#c28d38' },
      { label: 'Bidirectional Hub', color: '#bf5a46' },
      { label: 'Docs / Vaults', color: '#9c8055' },
      { label: 'Unknown', color: '#6e747d' },
    ],
  },
  'proximity:capability-home': {
    id: 'proximity:capability-home',
    channel: 'proximity',
    title: 'Proximity — Capability home geography (3-line legend)',
    sourceMetric: 'declared.capabilityMembership + declared.dependency',
    unit: 'append-stable urban district grid (RFC9-14/15)',
    adoptionRef: 'RFC-0009/A-544',
    legendSummary: '1) Declared containment (within district boundary). 2) Declared relatedness, best-effort (rectangular arterial contact, rendered honored/not-honored). 3) Residual adjacency — carries no meaning (RFC9-9(a)).',
    unknownBehavior: 'Unmapped files sit in the dashed Unmapped District (path-derived placement, may move on refactor; RFC9-44)',
    freshnessBehavior: 'Fixed within a layout version (RFC9-15(b)); overflow spawns outer-frontier annex blocks (RFC9-17)',
    evidencePath: 'openspec/ + .syzygy/map/ layout baseline',
  },
  'proximity:component-architecture': {
    id: 'proximity:component-architecture',
    channel: 'proximity',
    title: 'Proximity — Component / architecture multi-capability plane',
    sourceMetric: 'declared.capabilityMembership + multi-capability-presence',
    unit: 'component/architecture blocks with full multi-capability edges (analytical plane)',
    adoptionRef: 'RFC-0009/A-544',
    legendSummary: 'Renders every multi-capability component with explicit edges to all participating capabilities (RFC9-19(a)). Analytical plane — not Home Geography.',
    unknownBehavior: 'Unmapped, placement-undeclared, and contradicted components retain explicit Unknown badges',
    freshnessBehavior: 'Recomputed per evaluation; no cross-evaluation stability promise (RFC9-10)',
    evidencePath: 'openspec/ + .syzygy/map/ + observed-import-graph',
  },
  'proximity:loc-tiers': {
    id: 'proximity:loc-tiers',
    channel: 'proximity',
    title: 'Proximity — Lines of code size bands',
    sourceMetric: 'observed.file.lineCount fixed band',
    unit: 'concentric LOC tier blocks (analytical plane)',
    adoptionRef: 'RFC-0009/A-544',
    legendSummary: 'Very Large files (900+ LOC) group at center surrounded by Large (400–899), Medium (120–399), and Small (<120) tiers; Docs & Specifications and Collapsed Vaults sit separately.',
    unknownBehavior: 'Unmeasured files group in an explicit Unmeasured (Unknown) block',
    freshnessBehavior: 'Recomputed per evaluation; no cross-evaluation stability promise (RFC9-10)',
    evidencePath: 'evaluation.snapshotRevision -> git-blob-line-count',
  },
  'proximity:maturity-bands': {
    id: 'proximity:maturity-bands',
    channel: 'proximity',
    title: 'Proximity — Area-proportional maturity bands',
    sourceMetric: 'observed.structuralMaturityBand',
    unit: 'parallel horizontal maturity bands (analytical plane)',
    adoptionRef: 'RFC-0009/A-544',
    windowRequired: true,
    window: '14d-from-asOfInstant',
    legendSummary: 'Parallel horizontal bands of equal width make each maturity tier depth proportional to its share of the codebase.',
    unknownBehavior: 'Modules lacking test linkage cluster in the explicit Verification / Test Linkage Absent (Unknown) band',
    freshnessBehavior: 'Recomputed per evaluation; no cross-evaluation stability promise (RFC9-10)',
    evidencePath: 'evaluation.snapshotRevision -> git-log-no-renames + static-test-linkage',
  },
  'proximity:import-clusters': {
    id: 'proximity:import-clusters',
    channel: 'proximity',
    title: 'Proximity — Deterministic Louvain import clusters',
    sourceMetric: 'observed.staticImportGraph.louvainCommunity + RCM ordering',
    unit: 'modular import cluster blocks (analytical plane)',
    adoptionRef: 'RFC-0009/A-544',
    legendSummary: 'Deterministic Louvain splits dense import graphs into tightly coupled clusters; Reverse Cuthill-McKee orders directly importing files beside each other.',
    unknownBehavior: 'Isolated or unparsed files sit in the explicit Isolated Modules (0 Imports) block',
    freshnessBehavior: 'Recomputed per evaluation; no cross-evaluation stability promise (RFC9-10)',
    evidencePath: 'evaluation.snapshotRevision -> static-import-graph + deterministic-louvain',
  },
  'proximity:directory-anatomy': {
    id: 'proximity:directory-anatomy',
    channel: 'proximity',
    title: 'Proximity — Physical crate / directory anatomy',
    sourceMetric: 'observed.file.crateOrGroup',
    unit: 'physical directory blocks (analytical plane — moves on refactor)',
    adoptionRef: 'RFC-0009/A-544',
    legendSummary: 'Groups modules by physical crate/package directory so you can directly contrast physical layout against capability Home Geography.',
    unknownBehavior: 'Root-level files sit in a dedicated root block',
    freshnessBehavior: 'Recomputed per evaluation; moves on refactor (not Home Geography, RFC9-11)',
    evidencePath: 'evaluation.snapshotRevision -> repo-directory-tree',
  },
  'edge:declared-dependency-state': {
    id: 'edge:declared-dependency-state',
    channel: 'edge-positional-state',
    title: 'Edge positional state — Declared dependency (RFC9-9(b))',
    sourceMetric: 'declared.dependency.positionalState',
    unit: 'closed categorical domain {honored, not-honored, unknown}',
    adoptionRef: 'RFC-0009/A-544',
    legendSummary: 'Expresses whether each declared-dependency edge is honored by arterial adjacency, not-honored (partitioned into refresh-clearable vs structurally-unhonorable backlog), or unknown (missing-declaration; excluded from backlog).',
    unknownBehavior: 'Dotted neutral slate edge marked unknown (missing-declaration); excluded from backlog counts',
    freshnessBehavior: 'Evaluated deterministically from declared dependency and pinned layout version/baseline',
    evidencePath: 'openspec/ + .syzygy/map/ layout baseline',
    paletteStops: [
      { label: 'Honored (arterial contact)', color: '#2b6cb0' },
      { label: 'Not-honored (backlog)', color: '#b7791f' },
      { label: 'Unknown (missing-declaration)', color: '#6e747d' },
    ],
  },
  'resource-kind:civic-docs': {
    id: 'resource-kind:civic-docs',
    channel: 'resource-kind',
    title: 'Resource kind — Code modules vs Docs & Collapsed Vaults',
    sourceMetric: 'observed.file.resourceKind',
    unit: 'block silhouette + roof marker',
    adoptionRef: 'RFC-0009/A-544',
    legendSummary: 'Executable code renders as code blocks; specs, ontologies, and docs render as low wide-plinth blocks (SPEC/TTL/DOC); bulk fixture corpora collapse into labelled Vaults (xN, RFC9-42/43).',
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
    adoptionRef: 'RFC-0009/A-544',
    legendSummary: 'Missing declarations, unbuilt capabilities, or absent verification evidence render as 45° hatched neutral slate stubs with canonical RFC2-24 reasons — never green, never zero.',
    unknownBehavior: 'Self-defining reserved treatment across every zoom and table row',
    freshnessBehavior: 'Always preserved at every zoom and aggregate level (RFC9-42)',
    evidencePath: 'trust-and-evidence.md / RFC2-24',
  },
  'inert:unassigned-slot': {
    id: 'inert:unassigned-slot',
    channel: 'inert',
    title: 'Inert channel — Unassigned',
    sourceMetric: 'none (declared inert)',
    unit: 'inert',
    adoptionRef: 'RFC-0009/A-544',
    inert: true,
    legendSummary: 'Declared inert channel — carries no measurement and renders nothing (RFC9-26).',
    unknownBehavior: 'Inert — not applicable',
    freshnessBehavior: 'Inert — not applicable',
    evidencePath: '.syzygy/map/channel-registry.json',
  },
  'diorama-recent-churn-crane': {
    id: 'diorama-recent-churn-crane',
    channel: 'diorama',
    title: 'Activity Crane — Recent Commit Churn Window',
    sourceMetric: 'observed.file.lastCommitDaysAgo <= churnWindowDays | timelapse.delta',
    unit: 'low-poly tower crane (max top-16 hotspots)',
    windowRequired: true,
    window: '14d-from-asOfInstant',
    adoptionRef: 'RFC-0009/A-547',
    legendSummary: 'Observed buildings modified within the declared churn window (or active timelapse delta); pairwise distinct from Execution scaffolding (RFC9-32) and speculative hollow wireframes (RFC9-56). Stripped in Pure Data / Schematic Mode.',
    unknownBehavior: 'Zero cranes on Unknown, unmapped, or unmeasured districts (VIS-2 / RFC9-50)',
    freshnessBehavior: 'Computed relative to evaluation.asOfInstant; halted under prefers-reduced-motion',
    evidencePath: 'evaluation.snapshotRevision -> git log --first-parent',
  },
  'diorama-static-road-traffic': {
    id: 'diorama-static-road-traffic',
    channel: 'diorama',
    title: 'Road Traffic Pulse — Static Observed Import/Call Coupling',
    sourceMetric: 'observed.edges(observed-import | declared-dependency | structurally-related)',
    unit: 'road-lane vehicle pulse (static coupling, not runtime trace)',
    adoptionRef: 'RFC-0009/A-547',
    legendSummary: 'Animated commuter pulses along orthogonal roads proportional to static observed import/call coupling degree — explicitly NOT live runtime execution traces (RFC9-33 / RFC9-37). Stripped in Pure Data / Schematic Mode.',
    unknownBehavior: 'Zero traffic on Unknown, unmapped, or unmeasured districts (VIS-2 / RFC9-50)',
    freshnessBehavior: 'Halted under prefers-reduced-motion and Pure Data / Schematic Mode',
    evidencePath: 'evaluation.snapshotRevision -> static import graph',
  },
  'diorama-plaza-maturity-greenery': {
    id: 'diorama-plaza-maturity-greenery',
    channel: 'diorama',
    title: 'Plaza Trees & Parks — Non-Status-Bearing Maturity Signal',
    sourceMetric: 'observed.district(pairedTestRatio, settledRatio, docCount)',
    unit: 'plaza-margin greenery tier 0..3 (non-status-bearing)',
    windowRequired: true,
    window: '14d-settled-threshold',
    adoptionRef: 'RFC-0009/A-547',
    legendSummary: 'Non-status-bearing plaza-margin trees and pocket lawns monotonically earned by measured paired-test or doc backing and settled history (RFC9-33). Stripped in Pure Data / Schematic Mode.',
    unknownBehavior: 'Strictly zero greenery and zero green wash on Unknown, unmapped, untested+undocumented, or 0-code districts (VIS-2)',
    freshnessBehavior: 'Recomputed deterministically per evaluation; never conveys pass/fail status',
    evidencePath: 'evaluation.snapshotRevision -> test-linkage + docs + commit recency',
  },
  'diorama-runtime-trace-courier': {
    id: 'diorama-runtime-trace-courier',
    channel: 'diorama',
    title: 'Runtime Trace Courier — OpenTelemetry OTLP Span Replay',
    sourceMetric: 'observed.otlpTrace(spanId, parentSpanId, startTimeUnixNano, endTimeUnixNano)',
    unit: 'synchronized flamegraph playhead + road/arc runtime courier (distinct from static imports & LLM hops)',
    adoptionRef: 'RFC-0009/A-549',
    legendSummary: 'Active OpenTelemetry trace replay along mapped parent→child spans (Observed code.filepath:lineno vs Inferred symbol match; external/DB spans remain flamegraph-only). Stripped to static stepping in Schematic Mode and prefers-reduced-motion.',
    unknownBehavior: 'External or unmapped spans stay visible in the floating flamegraph without fabricating a repository building (REQ-orrery-map-surface-018)',
    freshnessBehavior: 'Bound to ingested traceId & active snapshot revision; never mutates observed status or home coordinates (VIS-6)',
    evidencePath: 'ingested OTLP traceId -> SEC-5-screened span hierarchy',
  },
  'color:pr-diff-status': {
    id: 'color:pr-diff-status',
    channel: 'color',
    title: 'Color — Pull Request diff status (non-green; target branch backdrop)',
    sourceMetric: 'observed.prDiff(status, additions, deletions)',
    unit: 'constant-chroma OKLCH PR diff classification (RFC9-25, REQ-019)',
    adoptionRef: 'RFC-0009/A-550',
    legendSummary: 'Shades PR-added, grown, shrunk, deleted-ghost, and test-file buildings over the muted target-branch city without altering home coordinates or target-branch truth (VIS-6).',
    unknownBehavior: 'Unclassified or secret-excluded paths render Unknown / sealed at minimum aggregation (SEC-5)',
    freshnessBehavior: 'Bound to (baseRef, headRef, mergeBaseSha); closed RFC6-24 context base',
    evidencePath: 'git merge-base..head -> SEC-5-screened PR diff',
    paletteStops: [
      { label: 'PR Added Module', color: '#36809e' },
      { label: 'PR Modified / Grown', color: '#c48a35' },
      { label: 'PR Shrunk', color: '#bd6548' },
      { label: 'PR Deleted (Ghost)', color: '#b84d5e' },
      { label: 'PR Test File', color: '#7b6aa1' },
      { label: 'Docs / Specs / Config', color: '#9c8055' },
      { label: 'Unknown / Unmapped', color: '#6e747d' },
    ],
  },
  'color:pr-test-delta': {
    id: 'color:pr-test-delta',
    channel: 'color',
    title: 'Color — Pull Request static test delta (non-green heuristic; RFC9-33)',
    sourceMetric: 'observed.prDiff.staticTestDelta(directImport, stemPaired, inlineTest, suiteDelta)',
    unit: 'static PR test-delta classification (zero-exec, non-green)',
    adoptionRef: 'RFC-0009/A-550',
    legendSummary: 'Shows which PR-changed code files gained new/updated linked tests in the PR (cobalt/steel), rely only on pre-existing tests without a test delta (ochre), or lack test linkage entirely (hatched Unknown slate) — never green (VIS-2, RFC9-33).',
    unknownBehavior: 'Untested changed code without static test linkage renders hatched Unknown slate (missing-evidence)',
    freshnessBehavior: 'Deterministic zero-exec static linkage over PR diff; executed line coverage lives on Verification lens',
    evidencePath: 'git merge-base..head -> static test-delta linkage',
    paletteStops: [
      { label: 'Tested in PR (Direct / Inline)', color: '#3b73a3' },
      { label: 'Tested in PR (Crate / Suite)', color: '#4f829c' },
      { label: 'Pre-existing Test Only (No PR Test Delta)', color: '#c48836' },
      { label: 'PR Test File Delta', color: '#7b6aa1' },
      { label: 'Docs / Specs / Config', color: '#9c8055' },
      { label: 'Untested / Linkage Absent (Unknown)', color: '#6e747d' },
    ],
  },
  'diorama-pr-diff-overlay': {
    id: 'diorama-pr-diff-overlay',
    channel: 'diorama',
    title: 'Pull Request Overlay — Shaded Diff Buildings, Test-Delta Arcs & Blast Radius',
    sourceMetric: 'observed.prDiff(files, staticTestDelta, executedCoverage, blastRadiusCallers)',
    unit: 'shaded diff buildings + test-delta linkage arcs + blast-radius caller collars',
    adoptionRef: 'RFC-0009/A-550',
    legendSummary: 'Renders PR diffs as shaded buildings over the muted target-branch city, adapting across Architecture, Hotspots, Maturity (static test delta), Verification (executed LCOV/JSON diff-line coverage), and Coupling (downstream blast radius).',
    unknownBehavior: 'Absent LCOV/JSON coverage renders Unknown (missing-evidence) on Verification rather than 0% or green (RFC9-27)',
    freshnessBehavior: 'Static overlay with zero ambient motion in Pure Data / Schematic Mode and prefers-reduced-motion (RFC9-50)',
    evidencePath: 'git merge-base..head + optional LCOV/JSON coverage artifact',
  },
};

export function requireRegisteredChannel(
  channelId: string,
  options?: {
    readonly registry?: Readonly<Record<string, ChannelRegistryEntry>>;
    readonly windowOverride?: string | null;
  },
): ChannelRegistryEntry {
  const reg = options?.registry ?? CHANNEL_REGISTRY;
  const entry = Object.prototype.hasOwnProperty.call(reg, channelId) ? reg[channelId] : undefined;
  if (entry === undefined) {
    throw new Error(`RFC9-26 fail-closed: unregistered visual channel "${channelId}" cannot render`);
  }
  if (!entry.adoptionRef || !entry.adoptionRef.trim()) {
    throw new Error(`RFC9-26 fail-closed: visual channel "${channelId}" lacks VIS-4 adoptionRef and cannot render`);
  }
  if (entry.windowRequired === true) {
    const effectiveWindow = options?.windowOverride !== undefined ? options.windowOverride : entry.window;
    if (!effectiveWindow || !effectiveWindow.trim()) {
      throw new Error(`RFC9-26 fail-closed: windowed visual channel "${channelId}" omits its required measurement window`);
    }
    return { ...entry, window: effectiveWindow.trim() };
  }
  return entry;
}

export function isInertChannel(entry: ChannelRegistryEntry): boolean {
  return entry.inert === true || entry.channel === 'inert';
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

function resolveMetricLensChannels(lensId: HomeLensId): {
  readonly label: string;
  readonly heightChannelId: string;
  readonly colorChannelId: string;
} {
  if (lensId === 'loc') {
    return {
      label: 'Hotspots (LOC × Churn)',
      heightChannelId: 'height:loc',
      colorChannelId: 'color:churn-hotspot',
    };
  }
  if (lensId === 'verification') {
    return {
      label: 'Verification (LOC × Executed Status)',
      heightChannelId: 'height:loc',
      colorChannelId: 'color:verification-status',
    };
  }
  if (lensId === 'maturity') {
    return {
      label: 'Structural Maturity Lens',
      heightChannelId: 'height:maturity-depth',
      colorChannelId: 'color:maturity-heatmap',
    };
  }
  if (lensId === 'coupling') {
    return {
      label: 'Coupling (Degree × Direction)',
      heightChannelId: 'height:coupling-degree',
      colorChannelId: 'color:coupling-direction',
    };
  }
  return {
    label: 'Architecture Lens',
    heightChannelId: 'height:loc',
    colorChannelId: 'color:architecture-role',
  };
}

export function resolveViewChannels(
  viewId: ViewId,
  lensId?: HomeLensId | null,
  evalStamp?: { readonly snapshotRevision: string; readonly asOfInstant: string },
): ViewChannelSpec {
  const stampSuffix = evalStamp
    ? ` · eval ${evalStamp.snapshotRevision} @ ${evalStamp.asOfInstant}`
    : '';
  const noStability = 'no append-stability across evaluations (RFC9-10) — press H to return to Home.';

  if (viewId === 'home-capability') {
    const metric = resolveMetricLensChannels(lensId ?? 'architecture');
    return {
      viewId,
      viewTitle: `Home Geography (Capabilities · ${metric.label})`,
      isHomeGeography: true,
      analyticalMarker: null,
      heightChannelId: metric.heightChannelId,
      colorChannelId: metric.colorChannelId,
      proximityChannelId: 'proximity:capability-home',
    };
  }

  const metricOverride = lensId ? resolveMetricLensChannels(lensId) : null;
  if (viewId === 'lines-of-code') {
    return {
      viewId,
      viewTitle: metricOverride ? `Analytical View — Lines of Code · ${metricOverride.label}` : 'Analytical View — Lines of Code',
      isHomeGeography: false,
      analyticalMarker: `Analytical plane (not Home Geography): lines-of-code size bands${stampSuffix}; ${noStability}`,
      heightChannelId: metricOverride?.heightChannelId ?? 'height:loc',
      colorChannelId: metricOverride?.colorChannelId ?? 'color:loc-heatmap',
      proximityChannelId: 'proximity:loc-tiers',
    };
  }
  if (viewId === 'code-maturity') {
    return {
      viewId,
      viewTitle: metricOverride
        ? `Analytical View — Structural Code Maturity · ${metricOverride.label}`
        : 'Analytical View — Structural Code Maturity',
      isHomeGeography: false,
      analyticalMarker: `Analytical plane (not Home Geography): area-proportional maturity bands (static test linkage, not executed pass/fail)${stampSuffix}; ${noStability}`,
      heightChannelId: metricOverride?.heightChannelId ?? 'height:maturity-depth',
      colorChannelId: metricOverride?.colorChannelId ?? 'color:maturity-heatmap',
      proximityChannelId: 'proximity:maturity-bands',
    };
  }
  if (viewId === 'directory-anatomy') {
    return {
      viewId,
      viewTitle: metricOverride
        ? `Cluster: Crates / Directories · ${metricOverride.label}`
        : 'Analytical View — Physical Crate / Directory Anatomy',
      isHomeGeography: false,
      analyticalMarker: `Analytical plane (not Home Geography): physical directory/crate layout (moves on refactor)${stampSuffix}; ${noStability}`,
      heightChannelId: metricOverride?.heightChannelId ?? 'height:loc',
      colorChannelId: metricOverride?.colorChannelId ?? 'color:crate-group',
      proximityChannelId: 'proximity:directory-anatomy',
    };
  }
  if (viewId === 'component-architecture') {
    return {
      viewId,
      viewTitle: metricOverride
        ? `Cluster: Component Architecture · ${metricOverride.label}`
        : 'Analytical View — Component / Architecture Multi-Capability Plane',
      isHomeGeography: false,
      analyticalMarker: `Analytical plane (not Home Geography): component/architecture view with full multi-capability edges (RFC9-19(a))${stampSuffix}; ${noStability}`,
      heightChannelId: metricOverride?.heightChannelId ?? 'height:coupling-degree',
      colorChannelId: metricOverride?.colorChannelId ?? 'color:architecture-role',
      proximityChannelId: 'proximity:component-architecture',
    };
  }
  return {
    viewId: 'dependency-cluster',
    viewTitle: metricOverride
      ? `Cluster: Import Communities · ${metricOverride.label}`
      : 'Analytical View — Louvain Import Clusters',
    isHomeGeography: false,
    analyticalMarker: `Analytical plane (not Home Geography): deterministic Louvain import clusters${stampSuffix}; ${noStability}`,
    heightChannelId: metricOverride?.heightChannelId ?? 'height:coupling-degree',
    colorChannelId: metricOverride?.colorChannelId ?? 'color:cluster-group',
    proximityChannelId: 'proximity:import-clusters',
  };
}

export function generateLegend(
  viewId: ViewId,
  lensId: HomeLensId | null,
  includeDocs: boolean,
  options?: {
    readonly suppressDeclaredDependencyRegions?: readonly string[];
    readonly evalStamp?: { readonly snapshotRevision: string; readonly asOfInstant: string };
  },
): GeneratedLegend {
  const spec = resolveViewChannels(viewId, lensId, options?.evalStamp);
  const ids = [
    spec.heightChannelId,
    spec.colorChannelId,
    spec.proximityChannelId,
    ...(spec.isHomeGeography ? ['edge:declared-dependency-state'] : []),
    ...(includeDocs ? ['resource-kind:civic-docs'] : []),
    'unknown:first-class',
  ];
  const suppressedRegions = [...new Set(options?.suppressDeclaredDependencyRegions ?? [])].sort();
  const entries = ids.map((id) => {
    const entry = requireRegisteredChannel(id);
    if (id === 'proximity:capability-home' && suppressedRegions.length > 0) {
      return {
        ...entry,
        legendSummary:
          `1) Declared containment (within district boundary). 2) Declared relatedness, best-effort (edge channel suppressed for ${suppressedRegions.join(', ')}). 3) Residual adjacency — undecidable at this fidelity (RFC9-9(a)).`,
      };
    }
    return entry;
  });
  return {
    viewId: spec.viewId,
    lensId: spec.isHomeGeography ? (lensId ?? 'architecture') : (lensId ?? null),
    isHomeGeography: spec.isHomeGeography,
    analyticalMarker: spec.analyticalMarker,
    entries,
  };
}
