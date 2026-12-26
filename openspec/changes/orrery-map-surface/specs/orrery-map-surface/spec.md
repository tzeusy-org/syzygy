## Purpose

Orrery (`map/`) is Syzygy's deterministic, plain-labeled, grid-like 3D/2D spatial map surface projecting a codebase and optional non-code resources across capability-anchored home geography, multi-topology analytical planes, source-grounded `file:line_number` LLM stories, deterministic capability-mapping rule packages, speculative work estimation overlays, full-resolution commit history with deterministic milestone chapters and two-timepoint comparison (`A → B`), per-codebase generated live-service bundles (`orrery init/refresh/serve` for `orrery-<slug>`), and an offline-bundled interactive 3D low-poly city diorama with Strict Data-Backed Delight cues and one-click Pure Data / Schematic Mode, backed by co-equal non-3D/machine parity and `SEC-1..5` boundaries. `REQ-orrery-map-surface-001` through `014`, `016`, and `017` bind V0 (`v1-mandatory`); `REQ-orrery-map-surface-015` records V1 expanded deterministic analytical lenses and the later Factory profile (`post-v1`).

**Falsifiability and independent oracle protocol (`CC-SPEC-4`):** Every requirement declares its primary form (`state projection/query`, `invariant`, `prohibition`, `event-response`, or `lifecycle transition`) and its sweep denominator or mutation check. To verify any scenario, supply the named governed records, repository snapshots, registries, and API payloads to an isolated evaluation; compute expected identities, coordinates, epistemic tuples, counts, legends, encodings, and disclosures independently from those fixture inputs before querying Orrery's 3D view, 2D/tabular view, keyboard path, and machine/MCP endpoints. For every `invariant` or `prohibition`, enumerate the complete rendered or returned population as the sweep denominator and reject any extra, missing, altered, unscreened, or conflicting element; for read-only or refused operations, compare governed and observed records before and after — any unintended mutation falsifies the requirement.

## ADDED Requirements

### Requirement: Capability-anchored home geography and identity continuity
As a **state projection/query** (with anchoring invariants over all placed entities), Orrery SHALL project observed, intended, proposed, and historical system state using literal API/schema names and capability-anchored home geography (`project → capability district → component block → plot/building`, with sub-evidence detail as evidence listings rather than modelled geometry), anchoring placement solely to adopted declarations and adopted deterministic mapping rules while preserving identity continuity across renames, splits, merges, retirements, and portfolio layouts.

ID: REQ-orrery-map-surface-001
Source: RFC9-4 and the warrants below
Scope: v1-mandatory

#### Scenario: Only adopted declarations and deterministic rules anchor home geography
- **WHEN** an evaluation contains an adopted capability with an adopted deterministic mapping rule, a `declared-only` mapping, sub-evidence line citations, a drafted unadopted capability, an inferred mapping hint, an unmapped file path, a proposal, and personal camera state
- **THEN** API/schema responses use literal non-codename identifiers (`RFC9-1`), sub-evidence detail renders as evidence listings rather than modelled geometry (`RFC9-4`), and only the adopted capability, deterministic rule target, and `declared-only` address anchor home districts or plots (with unverified `declared-only` satisfaction marked Unknown)
- **AND** the drafted capability renders proposed with an `"unadopted"` plate anchoring nothing, the inferred hint annotates hatched with provenance without placing the building, the unmapped file stays in the unmapped district, and neither proposals nor personal state anchor placement

#### Scenario: Identity events preserve coordinates or resolve stably without silent redirect
- **WHEN** an adopted capability is renamed, a second splits into successors with `succeeds` edges, two capabilities merge into a successor with `succeeds` edges, and a fourth is retired while pinned selections and URLs target the retired ID
- **THEN** the renamed capability updates its label at the exact same home coordinates and both split and merge events render predecessors and successors connected by explicit `succeeds` edges
- **AND** the retired district ghosts as a rendered event and pinned selections or URLs resolve per `RFC6-11` without 404 or automatic redirect

#### Scenario: Portfolio arrangement fails closed on unregistered profile relations and missing governance store
- **WHEN** a workspace displays three projects grouped by the workspace manifest with one registered declared cross-project `depends-on` edge, one one-sided undeclared cross-project relation, one unregistered profile relation, one inferred cross-project edge, and a portfolio re-lay request before any adopted workspace governance store exists
- **THEN** projects place deterministically and append-stably by project identity with registered profile relations legended separately from observed `depends_on`, the one-sided relation rendered `unconfirmed/asymmetric`, the unregistered profile relation failing closed without rendering (`RFC9-9`, `RFC9-26`), inferred edges non-anchoring, and no declared-relatedness reading of portfolio proximity
- **AND** the portfolio re-lay request fails closed with no coordinate change, refusing to read or write layout registries in the workspace manifest or `.syzygy/local/`

```yaml
warrants:
  doctrine: [VIS-1, VIS-2, VIS-4, VIS-6, VIS-7]
  contracts: [RFC1-5, RFC1-7, RFC1-10, RFC1-11, RFC1-13, RFC1-14, RFC1-16, RFC1-22, RFC1-25, RFC2-24, RFC2-25, RFC3-10, RFC3-11, RFC3-14, RFC3-21, RFC3-31, RFC6-11, RFC9-1, RFC9-4, RFC9-5, RFC9-6, RFC9-7, RFC9-8, RFC9-8(a), RFC9-9, RFC9-26]
  policies: [CC-VIZ-5]
  decisions: [SDR-3, SDR-4, SDR-21, SDR-29, SDR-30]
  topology: []
  parent_requirements: [POC-REQ-001, POC-REQ-004, POC-REQ-050, POC-REQ-052, POC-REQ-053]
```

### Requirement: Deterministic home layout, append-stability, governed relocation, and stamped camera state
As an **invariant** (over all declared home entities, edges, and coordinate-bearing bookmarks), Orrery SHALL compute declared-identity home coordinates as an order-independent pure function of `(declaration set, layout baseline, layout version)` under `.syzygy/map/**`, enforce append-stability, reader-decidable residual adjacency, partitioned backlog counts, closed relocation triggers, active-filter hidden counts, droppable `cache/` geometry, and version-stamped personal coordinate restoration.

ID: REQ-orrery-map-surface-002
Source: RFC9-14 and the warrants below
Scope: v1-mandatory

#### Scenario: Two-run determinism, order independence, append-stability, relation separation, and extent growth
- **WHEN** Orrery lays out a declared project twice from identical inputs, permutes declaration order, appends a capability and competing `declared-dependency` edge alongside observed `depends_on` / `structurally_related` and execution `depends_on` edges, grows a district's membership past its initial reserved extent, and applies a mapping-preserving refactor, metric update, re-evaluation at a new as-of instant, lens switch, and footprint-band change
- **THEN** containment beats competing declared relatedness, observed and execution edges render strictly on the edge channel without influencing home coordinates, and zero existing declared entities change coordinates across every run, permutation, append, extent growth, or forbidden-churn event
- **AND** `honored` edges resolve dual evidence paths (governing declaration and layout version/baseline), unhonorable edges render `not-honored`, unplaced endpoints report `unknown` (`missing-declaration`, excluded from backlog), and the backlog renders strictly partitioned into `refresh-clearable` and `structurally-unhonorable` counts

#### Scenario: Residual adjacency legend and edge-channel preservation under narrowing versus explicit suppression
- **WHEN** free-space appends place two unrelated districts adjacent and the viewer applies a default filter, LOD step, lens switch, profile switch, and `RFC9-49` narrowing, followed by an explicit lawful non-narrowing suppression of the `declared-dependency` edge channel for that region
- **THEN** none of the default filter, LOD step, lens, profile, or `RFC9-49` narrowing drops the `declared-dependency` edge channel or its `RFC9-9(b)` state wherever nearness renders, and the proximity legend emits all three generated lines (*declared containment*, *declared relatedness, best-effort*, and *residual adjacency — carries no meaning*) with no shared enclosure or plinth counterfeiting containment
- **AND** only under the explicit lawful suppression of the `declared-dependency` edge channel for that region does the third legend line switch to `"undecidable at this fidelity"`

#### Scenario: Personal state isolation, cache rebuildability, governed relocation, and stale-layout camera refusal
- **WHEN** a user activates a filter hiding four entities in `.syzygy/local/`, deletes `.syzygy/cache/`, applies a declared placement change with governing link (`RFC9-16(c)`), attempts a partial-zone refresh and an unadopted version upgrade (with asserted equivalence lacking a recorded check), applies a version change backed by a recorded layout-equivalence check, and finally applies an adopted full layout version upgrade while a saved bookmark carries the prior layout version and entity identity
- **THEN** the filter displays a persistent hidden count of `4` without altering truth encodings (`RFC9-13`), deleting `cache/` rebuilds identical geometry (`RFC9-18`), the declared placement change relocates lawfully with its governing link, the partial refresh and unadopted/unchecked upgrades fail closed (unadopted registry entries render Unknown), and the recorded equivalence check qualifies cleanly without full reorganisation
- **AND** the adopted full upgrade regenerates every district as an announced reorganisation event naming old/new versions, before/after views, and rationale, while restoring the saved bookmark resolves by entity identity and refuses silent raw-coordinate restore, marking `stale-layout`, naming versions, linking the event, and restoring raw coordinates only on explicit user confirmation

```yaml
warrants:
  doctrine: [VIS-1, VIS-2, VIS-4, VIS-6, VIS-7]
  contracts: [RFC1-22, RFC1-25, RFC2-1, RFC2-3, RFC2-6, RFC3-18, RFC3-20, RFC3-21, RFC6-9, RFC9-9, RFC9-9(a), RFC9-9(b), RFC9-13, RFC9-13(a), RFC9-14, RFC9-14(a), RFC9-15, RFC9-15(b), RFC9-16, RFC9-16(d), RFC9-17, RFC9-18]
  policies: [CC-PERF-2, CC-TEST-3, CC-VIZ-5]
  decisions: [SDR-21]
  topology: []
  parent_requirements: [POC-REQ-004, POC-REQ-050, POC-REQ-052]
```

### Requirement: Shared components, identity-based counting, and repository/authority overlays
As a **state projection/query** (with identity-counting invariants across all aggregates), Orrery SHALL project multi-capability components via all three `RFC9-19` mechanisms without heuristic tie-breaking or double-counting and render toggleable repository-membership and trust-authority overlays without partitioning home geography by repository.

ID: REQ-orrery-map-surface-003
Source: RFC9-19 and the warrants below
Scope: v1-mandatory

#### Scenario: Shared-component placement declarations, component analytical plane, missing placement, and competing placements
- **WHEN** a project contains a shared component declared in a shared-infrastructure district, a second declared in a primary capability with presence links to two other districts, a third mapped to two capabilities with no placement declaration, and a fourth carrying two competing `placed_in` declarations, and the viewer opens both Home Geography and the component/architecture analytical plane (`RFC9-19(a)`)
- **THEN** in Home Geography the first renders in shared-infrastructure, the second sits at its declared primary home with non-clone link markers preserving one kernel selection identity across the other two districts, the third aggregates in `placement-undeclared` (`missing-declaration`, no heuristic tie-break), and the fourth renders as a `Contradiction` (`Unknown-placed`) with conflict marker and adjudication route counted in neither candidate district
- **AND** the component/architecture analytical plane renders full multi-capability edges for all four components with its persistent not-home analytical-plane marker

#### Scenario: Identity-based counting discloses shared contributions without summing districts
- **WHEN** two rendered capability districts each include three unique files plus two shared components mapped to both districts
- **THEN** each district aggregate reports five members with an explicit disclosure (`"2 shared, counted once at project scope"`)
- **AND** the project total counts eight distinct identities rather than summing the two district counts to ten

#### Scenario: Repository and trust-authority overlays keep unavailable repos and sealed secrets explicit
- **WHEN** a capability spans two repositories where the second repository is unavailable or unconsented, and the viewer toggles repository and authority overlays
- **THEN** repository membership renders strictly as an overlay without splitting the capability district, and the unavailable or unconsented repository renders as an explicit walled Unknown-filled policy zone (`RFC6-26`) rather than empty ground or an unhandled error
- **AND** the authority overlay renders the governance root as the sole direct project-content write root (`VIS-5`), adapter authorization states, declared `SEC-2` egress providers, `SEC-3` execution-profile boundaries, and `SEC-5` sealed secret zones at declared minimum aggregation

```yaml
warrants:
  doctrine: [VIS-1, VIS-2, VIS-5, SEC-2, SEC-3, SEC-5]
  contracts: [RFC1-3, RFC1-17, RFC1-25, RFC2-15, RFC2-24, RFC5-20, RFC6-1, RFC6-26, RFC9-10, RFC9-19, RFC9-20, RFC9-21, RFC9-22, RFC9-23]
  policies: [CC-VIZ-3, CC-VIZ-5]
  decisions: [SDR-22, SDR-23]
  topology: []
  parent_requirements: [POC-REQ-055]
```

### Requirement: Grid-like multi-topology analytical planes and optional non-code resources
As a **state projection/query** (with home-mode prohibition over unlabelled coordinate changes), Orrery SHALL implement the V0 **City** scene profile as a navigable, plain-labeled, grid-like 3D city opening by default on Home Geography where home lens switches re-skin without relocating entities, explicitly selected analytical planes independently bind Height, Color, and Proximity with persistent not-home markers and return-to-home affordances, and optional non-code resources render legended and distinct from executable code.

ID: REQ-orrery-map-surface-004
Source: RFC9-11(a) and the warrants below
Scope: v1-mandatory

#### Scenario: Default home opening, non-moving home lens switch, and multi-topology analytical plane switches
- **WHEN** a viewer opens Orrery on an evaluation, switches lenses within Home Geography, and then explicitly enters the *Lines of Code* analytical plane followed by *Code Maturity*
- **THEN** Orrery opens on Home Geography by default, home lens switching swaps the generated legend visibly while preserving exact coordinates, camera, and selection (`RFC9-12`), and any entity-moving view change is explicitly labelled as an analytical-plane or scenario switch
- **AND** each analytical plane deterministically binds Height, Color, and Proximity from the fail-closed channel registry with plain literal legends, renders missing measures as Unknown (never zero or cold/green), displays a persistent non-dismissible not-home marker naming plane, evaluation, and explicit no-append-stability disclaimer (`RFC9-10`) plus discoverable return to Home, and restricts saved spatial-memory camera homes to Home Geography (`RFC9-11`)

#### Scenario: Optional non-code resources render legended and separated from code
- **WHEN** an evaluation includes declared OpenSpec specifications, markdown documentation, domain ontologies, and unmapped non-code documents alongside executable source files
- **THEN** admitted non-code resources render as city parcels under the same snapshot, link-resolution, and `SEC-5` secret-exclusion rules with a legended resource-kind distinction so non-code resources never masquerade as executable code
- **AND** unmapped non-code resources remain visibly disclosed rather than silently dropped

```yaml
warrants:
  doctrine: [VIS-1, VIS-2, VIS-3, VIS-7, SEC-5]
  contracts: [RFC9-10, RFC9-11, RFC9-11(a), RFC9-12, RFC9-26, RFC9-27, RFC9-28, RFC9-29, RFC9-36, RFC9-44]
  policies: [CC-VIZ-1, CC-VIZ-5]
  decisions: [SDR-21, SDR-24]
  topology: []
  parent_requirements: [POC-REQ-050, POC-REQ-051]
```

### Requirement: Reserved state palette, fail-closed channel registry, Unknown visibility, and explainable encodings
As an **invariant** (checked against the adopted channel registry and checked-in pairwise role-encoding table over all rendered marks), Orrery SHALL reserve epistemic labels, sibling states, freshness saturation, and visual-role distinctions, generate every legend exclusively from an adopted machine-readable channel registry (failing closed on unregistered, unadopted, or window-missing channels), keep Unknown non-green and multi-carrier at every scale, require executed mapping coverage for earned emptiness, and expose surface-local encoding provenance without altering the shared drawer fact set.

ID: REQ-orrery-map-surface-005
Source: RFC9-26 and the warrants below
Scope: v1-mandatory

#### Scenario: Fail-closed channel registry, missing-window refusal, inert declaration, and surface-local encoding explanation
- **WHEN** a view attempts to render one adopted registered channel (with Height units and freshness rules), one declared inert channel, one unregistered or unadopted channel, and one windowed channel omitting its measurement window, and the user selects an entity to inspect `"Why this answer?"` and `"explain this encoding"`
- **THEN** the adopted channel renders strictly from its registry-generated legend (Height carrying one meaning per active lens), the inert channel declares inert, and both the unregistered/unadopted channel and the window-missing channel fail closed without rendering or inventing fallback legend text (`RFC9-26`)
- **AND** `"explain this encoding"` resolves the artifact in `.syzygy/map/**` and underlying drawer metrics as a surface-local affordance without adding lens-specific fields to the shared `RFC6-18` evidence drawer fact set

#### Scenario: Unknown visibility, earned emptiness, challenges, and provider unavailability
- **WHEN** an evaluation contains an entity with missing measurements, a plot lacking an `RFC4-27` executed mapping coverage record, a second plot with an executed negative coverage record, an Inferred annotation under an open admitted challenge, and an Inferred view whose required provider is unconfigured
- **THEN** missing measurements render Unknown (marked stub height, unmeasured heat, never green or zero) using verbatim `RFC2-24` reason, resolution route, and at least two visual carriers plus textual label; the uncovered plot renders Unknown (`mapping-coverage-absent`) while only the covered empty plot renders earned empty
- **AND** the challenged claim suspends to Unknown (`challenge-suspended`, `suspended` tier) with its deterministic basis visible, and the unconfigured provider degrades cleanly to Unknown (`unconsented-source-or-provider`) rather than throwing or inventing heuristics

#### Scenario: Pairwise-distinct reserved sibling, freshness, and anti-conflation encodings
- **WHEN** a checker audits the checked-in role-encoding table and rendered scene across `Contradicted`, `Dismissed by decision` (with reason and expiry), `Unadopted draft`, `Editorial draft`, `stale`, `broken` (observer failed with last-good record available), `Superseded` historical framing, `A → B` diff shrunk/deleted ghosts, `Proposed/speculative` hollow wireframes, and `work/construction` Execution scaffolding
- **THEN** every role maps to a pairwise-distinct encoding tuple (surface/geometry, border/wireframe, badge/plate, textual label) at every zoom level: `Dismissed` never renders green or resolved, `Editorial draft` stays non-citable and distinct from `Unadopted draft`, `stale` desaturates with an age plate, and `broken` renders the last-good observation visibly marked `broken`
- **AND** no lens ramp varies saturation/chroma (`RFC9-25`) or repurposes any reserved epistemic, sibling, or freshness treatment

```yaml
warrants:
  doctrine: [VIS-1, VIS-2, VIS-4, VIS-6, VIS-7, SEC-2]
  contracts: [RFC2-8, RFC2-10, RFC2-13, RFC2-14, RFC2-24, RFC2-25, RFC4-27, RFC6-18, RFC7-20, RFC9-3, RFC9-24, RFC9-25, RFC9-26, RFC9-27, RFC9-28, RFC9-30]
  policies: [CC-BAR-4, CC-BAR-5, CC-VIZ-1, CC-VIZ-2, CC-VIZ-3]
  decisions: [SDR-6, SDR-19, SDR-24, SDR-33]
  topology: []
  parent_requirements: [POC-REQ-020, POC-REQ-051, POC-REQ-052, POC-REQ-060]
```

### Requirement: Plain literal text channel and SEC-5 minimum-aggregation secret exclusion
As a **prohibition** (sweeping 100% of DOM/canvas-accessible text, legends, tooltips, tabular exports, and HTTP/SSE/MCP payloads), Orrery SHALL render all text using plain literal engineering labels traceable to identified artifacts, closed vocabularies, or adopted registry templates with marked truncation, and SHALL exclude all secret-matched or unclassifiable content across every text and content path, rendering exclusions solely as sealed markers at declared minimum aggregation.

ID: REQ-orrery-map-surface-006
Source: RFC9-29 and the warrants below
Scope: v1-mandatory

#### Scenario: Mechanical literal-label traceability and marked truncation across all views
- **WHEN** a checker enumerates every rendered district, block, parcel, channel, edge, legend, breadcrumb, and tooltip string across DOM/canvas accessibility text, tabular export, and machine payloads (including an identifier exceeding display width)
- **THEN** 100% of strings trace mechanically to an identified project artifact identifier, a closed contract vocabulary term, or an adopted `RFC9-26` registry legend template — rejecting any unbacked figurative or anthropomorphized label — and every Unknown entity carries an explicit `"Unknown"` text label
- **AND** every truncated string displays an explicit truncation marker with its full untruncated literal text inspectable in detail and tabular views

#### Scenario: SEC-5 fail-closed screening and minimum aggregation across every content surface
- **WHEN** secret-matched or unclassifiable bytes appear inside a source file referenced by a story step, a commit message or author header in history, an unmapped file path in classifier diagnostics, or a submitted speculative estimate payload
- **THEN** zero secret-matched or unclassifiable substrings appear anywhere in labels, tooltips, story source excerpts, annotations, classifier diagnostics, starter-rule suggestions, estimate responses, or tabular/machine payloads (`RFC5-16/17` hash-not-body provenance)
- **AND** excluded material renders exclusively as sealed markers at the declared minimum aggregation granularity, never exposing per-file or per-element secret match counts (`RFC6-27`)

```yaml
warrants:
  doctrine: [VIS-2, VIS-3, VIS-7, SEC-5]
  contracts: [RFC5-16, RFC5-17, RFC6-27, RFC9-11(a), RFC9-23, RFC9-29, RFC9-53, RFC9-54, RFC9-55, RFC9-56, RFC9-57]
  policies: [CC-BAR-5, CC-SEC-5, CC-VIZ-1]
  decisions: [SDR-19, SDR-25]
  topology: []
  parent_requirements: [POC-REQ-002, POC-REQ-060]
```

### Requirement: V0 lenses, categorical overlays, two-field work scaffolding, and lens promotion
As a **state projection/query** (with overlay anti-conflation and synthesis prohibitions), Orrery SHALL ship V0 **Architecture** and **Verification** lenses (one active at a time, never suppressing overlays, synthesizing inputs, or narrowing entity sets) plus **freshness/staleness** and **work/construction** categorical overlays consuming both `RFC 0008` work-state fields verbatim across all six `RFC2-18` chain values without conflation with speculative estimates, and SHALL require `VIS-4` adoption to promote governed lenses.

ID: REQ-orrery-map-surface-007
Source: RFC9-32 and the warrants below
Scope: v1-mandatory

#### Scenario: V0 Architecture and Verification lenses and freshness/staleness overlay obey exclusivity and no-synthesis
- **WHEN** a viewer activates the V0 **Architecture** lens with the **freshness/staleness** overlay enabled, switches to the V0 **Verification** lens over a district lacking verification evidence, and attempts to activate two lenses simultaneously
- **THEN** exactly one lens is active at a time, switching from Architecture to Verification never suppresses the freshness/staleness overlay or alters the served entity count (`RFC9-31`, `RFC9-34`), and the freshness/staleness overlay renders categorically without binding measured lens channels
- **AND** missing verification evidence renders Unknown with its `RFC2-24` reason rather than pass/fail (`RFC9-32`)

#### Scenario: Work/construction overlay removes scaffolding on completion and separates all six RFC2-18 chain values
- **WHEN** the work/construction overlay renders live work (`in-progress`), completed work (`merged` + `reconciliation-pending`), `closed-unmerged` + `Unknown(reason)`, state-local absence (`state-undetermined`), a test fixture exercising all six `RFC2-18` chain values (`merged`, `reconciliation-pending`, `reconciled@E`, `unsatisfied`, `contradiction-raised`, `Unknown(reason)`), and an active `RFC9-56` speculative estimate targeting the same district
- **THEN** live work displays categorical scaffolding without binding measured lens channels, completed work removes scaffolding without turning any building green, state-local absence stays distinct from Unknown and from absent scaffolding, and all six `RFC2-18` chain values carry pairwise-distinct marks, colors, counts, legends, and tabular columns (`RFC2-17`)
- **AND** the speculative work estimate remains visually and queryably separate from Execution scaffolding and never mutates either `RFC 0008` work-state field

#### Scenario: Personal lens freedom and governed lens promotion fail-closed parity
- **WHEN** a user defines a personal lens in `.syzygy/local/` versus attempting to promote a governed project lens without a `VIS-4` adoption or without a tabular equivalent
- **THEN** the personal lens runs locally under `VIS-6(a)` without governance promotion
- **AND** promoting a governed lens fails closed unless backed by a `VIS-4` adoption shipping its `RFC9-26` channel declarations, Unknown behavior, generated legend, and `RFC9-46` tabular equivalent in the same increment (`RFC9-35`)

```yaml
warrants:
  doctrine: [VIS-1, VIS-2, VIS-4, VIS-6, VIS-7]
  contracts: [RFC2-17, RFC2-18, RFC6-16, RFC8-12, RFC8-28, RFC8-29, RFC8-30, RFC9-26, RFC9-31, RFC9-32, RFC9-34, RFC9-35, RFC9-46, RFC9-56]
  policies: [CC-VIZ-1, CC-VIZ-2, CC-VIZ-4]
  decisions: [SDR-20]
  topology: []
  parent_requirements: [POC-REQ-060]
```

### Requirement: Base, approved-intent, and proposed candidate-future scenes
As a **state projection/query** (with proposal-exclusivity and non-solid prohibitions), Orrery SHALL stamp every scene with `(source snapshot, as-of instant)` and non-default markers, preserve `RFC2-4` temporal monotonicity and labelled between-evaluation transitions, project all four approved-intent states within closed context `base` using marked vacancies for intended-and-absent capabilities, and isolate incompatible proposals as non-solid candidate futures.

ID: REQ-orrery-map-surface-008
Source: RFC9-40 and the warrants below
Scope: v1-mandatory

#### Scenario: Evaluation stamp, temporal monotonicity, labelled transitions, and four approved-intent states
- **WHEN** a viewer opens an approved-intent scene on a non-default branch evaluation containing `present-and-intended`, `present-and-unintended`, `intended-and-absent`, and `contradicted` items, wall-clock time advances without a new evaluation, and then the viewer transitions to a new identified evaluation at a later as-of instant over the same unchanged snapshot
- **THEN** the surface displays `(source snapshot, as-of instant)` plus a persistent non-default branch marker inside `RFC6-24` context `base` without moving home entities or decaying freshness by wall clock; advancing to the new later evaluation renders a labelled between-evaluation transition (no interpolated frame as a truth claim) and only degrades claims monotonically (`RFC2-4`)
- **AND** all four approved-intent states render distinctly: `present-and-intended` and `present-and-unintended` stay distinguishable, `intended-and-absent` renders as a marked, labelled, expandable vacancy with `RFC2-24` reason and resolution route (never empty ground), and `contradicted` intent renders Unknown with its adjudication route (`RFC9-39`)

#### Scenario: Proposed scenes refuse incompatible unions and stay non-solid at every zoom
- **WHEN** a request selects two proposals in the same exclusivity group (or with undeclared compatibility), and then selects one compatible proposal and inspects a deterministically computed merge and a side-by-side comparison across zoom levels
- **THEN** the incompatible pair returns `incompatible-scenario` and offers *N candidate futures* selectable one at a time without unioning them
- **AND** the selected proposal and its computed merge name their base evaluation on-surface, render non-solid wireframe treatment at every zoom and profile (never solid or green), and compare structurally divergent proposals side-by-side anchored on shared districts

```yaml
warrants:
  doctrine: [VIS-1, VIS-2, VIS-7]
  contracts: [RFC1-27, RFC2-4, RFC2-24, RFC6-24, RFC9-24, RFC9-27, RFC9-38, RFC9-39, RFC9-40]
  policies: [CC-BAR-4, CC-VIZ-2, CC-VIZ-3]
  decisions: [SDR-19, SDR-20]
  topology: []
  parent_requirements: [POC-REQ-001, POC-REQ-020]
```

### Requirement: Semantic zoom, aggregate composition, unmapped district, and comprehension walkthrough gate
As an **invariant** (over all zoomed aggregates, unmapped entities, and walkthrough artifacts), Orrery SHALL preserve epistemic invariance across semantic zoom/LOD, expose full `RFC6-22` aggregate composition tuples and mixed-member Unknown fractions, keep the unmapped district permanently visible with path-derived placement disclaimers, and enforce fail-closed comprehension walkthrough artifacts on 90%-Unknown repositories.

ID: REQ-orrery-map-surface-009
Source: RFC9-43 and the warrants below
Scope: v1-mandatory

#### Scenario: Semantic zoom preserves Unknown/proposed states and complete RFC6-22 aggregate tuple
- **WHEN** a viewer zooms out over a mixed district containing Observed, Unknown (`primary` reason plus secondary annotation), all six `RFC2-25` tiers, `stale`, `reduced-fidelity`, all three sibling surface states (`dismissed-by-decision`, `unadopted-draft`, `editorial-draft`), `challenge-pending`, member normalized/chain work states, and proposed entities
- **THEN** Unknown and proposed regions collapse only into labelled aggregates in the same reserved vocabulary (`"Unknown ×N"`, wireframe aggregate), never solid mass and never fabricating uncaptured interiors (`RFC9-42`)
- **AND** the aggregate discloses total count, expansion to members, the complete `RFC6-22`/`RFC9-43` composition tuple (primary-only Unknown reasons separated from secondary annotations, all 6 tiers, all 3 sibling states, freshness, `challenge-pending`, and member normalized/chain work counts — keeping `RFC9-46` scene/table edge and layout fields at scene scope) plus its per-zoom legended Unknown fraction on measured channels

#### Scenario: Unmapped district never disappears and distinguishes path-derived placement from stable identity
- **WHEN** a repository has unmapped code files and a viewer applies default filters, switches lenses, changes profiles, zooms out, and later refactors an unmapped file path
- **THEN** unmapped code aggregates by default with count, verbatim `RFC2-24` reasons, expandable detail, and a route to V0 declaration drafting and `RFC9-55` mapping rules — never hidden by any default filter, LOD, lens, or profile (`RFC9-7`, `RFC9-44`)
- **AND** entities carry the `"path-derived placement (may move on refactor)"` marker (explicitly disclaiming cross-snapshot layout stability per `RFC9-14`) while preserving stable adapter-minted identity across the refactor

#### Scenario: Grey map legibility predicates and fail-closed comprehension walkthrough artifacts
- **WHEN** a 90%-Unknown repository is evaluated and a release gate inspects (a) a walkthrough recording a false reader belief supported by the map, (b) a judgment missing an attributed judge, rationale, or execution record, and (c) a lawful owner-judged pass backed by all three `RFC9-45` artifacts (absent an owner-decided `VIS-4` Owner-Class 4 release policy)
- **THEN** the 90%-Unknown city satisfies concrete legibility predicates (verbatim `RFC2-24` reasons and resolution routes, `>= 2` visual carriers plus text labels, WCAG AA contrast, complete inspectable tabular rows, never blocked by `RFC9-55`), and any false reader belief supported by the map fails the release-blocking trust floor
- **AND** `RFC9-45` enforces three distinct artifact homes (`kernel-recorded` execution records in `records/`, attributed `pass`/`fail`/`insufficient-to-judge` judgments with supersession in `decisions/` never rendered as project Observed evidence, and owner release policies in `policies/`), failing closed as `verdict-unlawful` on any unattributed/unreasoned/unrecorded judgment while clearing the gate never itself authorizes release

```yaml
warrants:
  doctrine: [VIS-1, VIS-2, VIS-4, VIS-7]
  contracts: [RFC1-5, RFC2-24, RFC2-25, RFC4-12, RFC6-9, RFC6-17, RFC6-22, RFC9-7, RFC9-14, RFC9-27, RFC9-42, RFC9-43, RFC9-44, RFC9-45]
  policies: [CC-VIZ-3]
  decisions: [SDR-25]
  topology: []
  parent_requirements: [POC-REQ-003, POC-REQ-051]
```

### Requirement: Source-coordinate (`file:line_number`) interaction, LLM stories, and SEC-1/SEC-2 endpoint boundaries
As an **event-response** (with `SEC-1`/`SEC-2`/`SEC-5` refusal invariants), Orrery SHALL accept `file:line_number`, bare file paths, and `file:start-end` line ranges directly across human and machine interfaces, resolve coordinates deterministically against the selected evaluation's snapshot without requiring capability IDs, render LLM propagation stories grounded in `SEC-5`-screened source context with explicit `Inferred` provenance, and enforce `SEC-1` browser/machine/tailnet auth and `SEC-2` declared-provider egress boundaries.

ID: REQ-orrery-map-surface-010
Source: RFC9-53 and the warrants below
Scope: v1-mandatory

#### Scenario: Snapshot-bound resolution of `file:line_number`, paths, and line ranges on current and historical evaluations
- **WHEN** an authenticated caller submits a `file:line_number` referencing a capability-mapped file, a bare file path for a shared component, a `file:start-end` line range in an unmapped file, a non-code spec/doc path, a line exceeding the selected historical snapshot's observed line count (even though valid on `HEAD`), and a `SEC-5`-excluded path
- **THEN** the four valid inputs resolve deterministically against the selected evaluation's exact snapshot to their matching city anchors identically across 3D, tabular, and machine views without requiring capability IDs or turning paths/lines into home anchors (`RFC9-4`, `RFC9-53`)
- **AND** the out-of-snapshot line discloses explicitly as unresolved (naming observed line count and snapshot, never snapping to `HEAD` or a neighbour), and the excluded path returns only the sealed `SEC-5` exclusion disclosure

#### Scenario: LLM story overlay grounds resolved steps in screened source and separates Observed, Inferred, and unmeasured runtime hops
- **WHEN** an authenticated machine/MCP caller submits a `file:line_number` propagation chain containing one statically verified import/call hop, one unbacked LLM-supplied hop, one unresolved line, and LLM-authored step annotations
- **THEN** the active story renders using `RFC9-50` selected-flow and `RFC9-51` personal highlight treatments (legended non-truth-bearing), grounds each resolved step in a `SEC-5`-screened enclosing-function source snippet with annotations (resizable in UI), keeps the unresolved step visible in sequence, renders the statically verified hop distinctly as an Observed dependency edge (`RFC9-9`), and marks LLM commentary and the unbacked hop visually and textually **Inferred** with provenance (distinct from both Observed edges and unmeasured runtime flows)
- **AND** the story never alters home coordinates, observed counts, capability status, or convergence state, and exposes an identical keyboard-navigable step sequence with source context and reduced-motion support in tabular/non-3D views

#### Scenario: SEC-1 loopback origin/CSRF, machine auth, tailnet-only TLS, and SEC-2 declared-provider refusals
- **WHEN** a browser request arrives on loopback with a cross-origin/DNS-rebinding `Origin` or missing `Origin`, an unauthenticated machine/MCP client calls a story/resolve endpoint, a deployment attempts unauthenticated exposure beyond localhost/tailnet, or an LLM-backed flow attempts egress to an undeclared provider (or when no provider is declared)
- **THEN** loopback browser endpoints reject cross-origin/DNS-rebinding requests and refuse to treat missing `Origin` as trusted browser consent (`RFC5-4`), machine/MCP endpoints refuse unauthenticated callers (`RFC5-5`), and network exposure defaults to loopback-only with authenticated tailnet-only TLS beyond localhost (`RFC5-8..10`)
- **AND** egress to any undeclared provider refuses at the single egress choke point (`RFC5-14/15`), declared providers display on-surface, and absent a declared provider inference degrades to Unknown (`unconsented-source-or-provider`)

```yaml
warrants:
  doctrine: [VIS-1, VIS-2, VIS-6, VIS-7, SEC-1, SEC-2, SEC-5]
  contracts: [RFC1-25, RFC5-1, RFC5-3, RFC5-4, RFC5-5, RFC5-8, RFC5-9, RFC5-10, RFC5-14, RFC5-15, RFC5-16, RFC5-17, RFC5-25, RFC9-4, RFC9-9, RFC9-11(a), RFC9-19, RFC9-29, RFC9-30, RFC9-44, RFC9-46, RFC9-48, RFC9-50, RFC9-51, RFC9-53, RFC9-54]
  policies: [CC-SEC-1, CC-SEC-2, CC-SEC-5, CC-VIZ-2, CC-VIZ-4, CC-VIZ-5]
  decisions: [SDR-26, SDR-27]
  topology: []
  parent_requirements: [POC-REQ-053, POC-REQ-061]
```

### Requirement: Deterministic capability-mapping rule packages and configurable coverage bar
As an **event-response** (with fail-closed submission, `SEC-3`/`SEC-4`, and `VIS-4` invariants), Orrery SHALL execute authoritative code-to-capability mapping solely through reusable deterministic rule packages with zero per-commit LLM placement, enforce a configurable coverage bar (default `>= 90%` of in-scope code files) on submitted classifier packages with `SEC-5`-screened diagnostics across 3D/tabular/machine views, and never block observation of undeclared or partially declared projects.

ID: REQ-orrery-map-surface-011
Source: RFC9-55 and the warrants below
Scope: v1-mandatory

#### Scenario: Below-bar classifier rule package fails closed with screened diagnostics and tabular parity
- **WHEN** an authenticated machine/MCP client submits a deterministic classifier-rule package covering 82% of in-scope code files under the default `>= 90%` bar (including one secret-matched unmapped file)
- **THEN** submission fails closed without activating the rule package, returns the exact classified/unmapped denominator (`82% < 90%`), deterministic starter-rule suggestions, and MCP guidance to extend reusable deterministic rules rather than classifying commits ad hoc, identically across 3D, tabular, and machine views (`RFC9-46`)
- **AND** all returned diagnostics obey `SEC-5`/`RFC9-29` minimum aggregation (exposing no secret-matched content or per-file secret counts) and execute zero observed repository code (`SEC-3`, `RFC5-18/19`)

#### Scenario: Passing classifier package adopts deterministically while partial repos remain observable
- **WHEN** a deterministic rule package covering `>= 90%` (e.g. `98.0%`) is submitted for a declared owned repository, and separately an undeclared or 40%-mapped repository is opened for observation without submitting a classifier package
- **THEN** the passing package maps matched files deterministically at `0` LLM tokens/commit into adopted capability districts under `.syzygy/map/**` (`VIS-4`/`VIS-5`) while keeping remaining unmapped files visible in `RFC9-44`
- **AND** the undeclared or 40%-mapped repository still observes and renders cleanly with its honest unmapped district (`RFC9-45`), unaffected by the classifier submission bar

#### Scenario: SEC-1/SEC-4 write refusals and VIS-4 coverage-bar update gate
- **WHEN** an unauthenticated or cross-origin caller submits a classifier package, an agent attempts to write a classifier package into an unowned repository without owner consent (or silently overwrite a conflicting file), or an operator changes the configured coverage bar without a recorded `VIS-4` adoption
- **THEN** unauthenticated/cross-origin requests refuse per `SEC-1` (`RFC5-4/5`), unowned-repository writes without recorded owner consent and silent overwrites refuse atomically with attribution per `SEC-4` (`RFC5-12`, `RFC5-25`), leaving target files unchanged
- **AND** any unadopted coverage-bar change fails closed, retaining the last adopted bar

```yaml
warrants:
  doctrine: [VIS-2, VIS-4, VIS-5, VIS-7, SEC-1, SEC-3, SEC-4, SEC-5]
  contracts: [RFC5-1, RFC5-4, RFC5-5, RFC5-12, RFC5-16, RFC5-17, RFC5-18, RFC5-19, RFC5-25, RFC9-5, RFC9-14(a), RFC9-29, RFC9-44, RFC9-45, RFC9-46, RFC9-48, RFC9-55]
  policies: [CC-SEC-1, CC-SEC-3, CC-SEC-4, CC-SEC-5, CC-VIZ-3, CC-VIZ-5]
  decisions: [SDR-25]
  topology: []
  parent_requirements: [POC-REQ-051]
```

### Requirement: Typed speculative work estimation surface (hollow outlines)
As an **event-response** (with non-solid, non-anchoring, `VIS-6`, and `SEC-1/2/4/5` prohibitions), Orrery SHALL expose a `SEC-1`-authenticated, `SEC-5`-screened machine/MCP estimation surface accepting typed `new-file`, `modify-file`, and `new-capability` estimates with `proposed` or `in-progress` tags and exclusivity groups, rendering them strictly as non-solid `Inferred` hollow outlines with co-equal non-3D parity, `VIS-6` storage compliance, and zero mutation of observed truth, home geography, or Execution state.

ID: REQ-orrery-map-surface-012
Source: RFC9-56 and the warrants below
Scope: v1-mandatory

#### Scenario: Typed modify-file, new-file, and new-capability estimates render non-solid without anchoring or mutating Execution
- **WHEN** an authenticated MCP/API caller submits a `modify-file` estimate (`statusTag: "in-progress"`, `+120 LOC`), a `new-file` estimate (`statusTag: "proposed"`), and a `new-capability` estimate (`statusTag: "proposed"`), all naming base evaluation `E` and inference provenance
- **THEN** all three render as translucent hollow wireframe outlines in 3D (visually distinct from superseded scenes, `A → B` diff ghosts, and `RFC9-32` Execution scaffolding) and as co-equal non-solid `Inferred` rows in tabular and machine views naming base `E` and provenance within closed `RFC6-24` contexts (never minting a fourth context)
- **AND** none renders solid or green, establishes any status claim, alters observed file/LOC counts, anchors a home capability district (`RFC9-5`), or mutates work-scheduler Execution state (`RFC9-32`)

#### Scenario: Exclusivity groups, VIS-6 storage boundaries, and SEC-1/2/4/5 gates fail closed
- **WHEN** a caller activates two estimates in the same exclusivity group together, sends an unauthenticated/cross-origin request, routes through an undeclared LLM provider, includes secret-matched text, or attempts to persist a governed proposal into an unowned repository without owner consent
- **THEN** incompatible exclusivity activation returns `incompatible-scenario` offering each estimate separately; unauthenticated/cross-origin requests refuse (`RFC5-4/5`); undeclared LLM providers refuse (`RFC5-14/15`); secret-matched fields are screened/rejected (`RFC5-16/17`); and unconsented writes to unowned repositories refuse (`RFC5-12`, `RFC5-25`)
- **AND** permitted estimates store strictly as ephemeral session state under `.syzygy/local/` (`VIS-6(a)`) or as committed governed proposals under `.syzygy/map/**` (`VIS-5`), never mutating observed repository trees

```yaml
warrants:
  doctrine: [VIS-1, VIS-2, VIS-4, VIS-5, VIS-6, SEC-1, SEC-2, SEC-4, SEC-5]
  contracts: [RFC1-27, RFC5-1, RFC5-4, RFC5-5, RFC5-8, RFC5-9, RFC5-12, RFC5-14, RFC5-15, RFC5-16, RFC5-17, RFC5-25, RFC6-24, RFC9-5, RFC9-24, RFC9-29, RFC9-30, RFC9-31, RFC9-32, RFC9-40, RFC9-46, RFC9-48, RFC9-56]
  policies: [CC-SEC-1, CC-SEC-2, CC-SEC-4, CC-SEC-5, CC-VIZ-2, CC-VIZ-4, CC-VIZ-5]
  decisions: [SDR-19, SDR-20]
  topology: []
  parent_requirements: [POC-REQ-052, POC-REQ-060]
```

### Requirement: Deterministic commit history, grid continuity, `A → B` visual diff, and commit provenance
As a **state projection/query** (with zero-execution, zero-silent-downsampling, and `SEC-1`/`SEC-5` invariants), Orrery SHALL project commit history deterministically from VCS without executing observed code (`SEC-3`) or silently downsampling commits, maintain range-scoped spatial continuity via an explicit declared historical layout baseline input without altering single-snapshot observation records or governed home baselines, enforce evidence retention and `VIS-6(b)` superseded drawer access, and support two-timepoint `A → B` visual diff and `SEC-5`-screened commit provenance with external forge URLs.

ID: REQ-orrery-map-surface-013
Source: RFC9-57 and the warrants below
Scope: v1-mandatory

#### Scenario: Full declared commit range, zero silent downsampling, grid-locked baseline continuity, and SEC-1 endpoints
- **WHEN** an authenticated caller requests historical playback over a declared 692-commit branch range using an explicit range-scoped historical layout baseline and steps across commits (or explicitly selects a declared stride narrowing such as every 5 commits), while an unauthenticated or cross-origin caller requests the same history endpoint
- **THEN** every commit in the declared scope reconstructs tree-identically to VCS with zero executed observed code (`RFC5-18/19`), zero silent downsampling, existing districts and lots stay spatially locked across the declared range without altering single-snapshot observation records, governed home baselines, or home layout versions (`RFC9-14(a)`, `RFC9-16(d)`), and unauthenticated/cross-origin requests refuse per `SEC-1` (`RFC5-4/5`, `RFC5-8/9`)
- **AND** any stride or commit-range narrowing is declared identically on-surface and in the `RFC6-16` answer envelope across 3D, tabular, and machine views

#### Scenario: Superseded framing, retention/drawer access, `A → B` diff, non-truth transitions, and external forge provenance
- **WHEN** a viewer pins historical commit `A` and scrubs to commit `B` (covering added, grown, shrunk, and deleted files plus an expired-log retention interval and an unreachable external forge URL), adjusts playback speed/cadence, and inspects the drawer on superseded evaluation `A`
- **THEN** historical frames render visibly Observed + **superseded** (naming the superseding evaluation within closed `RFC6-24` contexts), superseded drawer/query access succeeds under `VIS-6(b)` obeying evidence retention policy (`RFC9-41`), playback honors user speed/cadence and `prefers-reduced-motion` without flashing transient pills or claiming truth on interpolated transition frames (`RFC9-38`, `RFC9-50`), and `A → B` diff distinguishes added, grown, shrunk, and deleted geometry mutually distinct from superseded framing, `RFC9-56` wireframes, and `RFC9-32` scaffolding
- **AND** hovering or scrubbing a commit displays a persistent anchored provenance popover (`SEC-5`-screened commit hash, author, timestamp, message, and line/file deltas) with commit and `A..B` compare links typed explicitly as external forge URLs whose unreachability never falsifies the internal project graph (`trust-and-evidence.md`), mirrored identically in tabular and machine views

```yaml
warrants:
  doctrine: [VIS-1, VIS-2, VIS-6, VIS-7, SEC-1, SEC-3, SEC-5]
  contracts: [RFC2-10, RFC5-1, RFC5-4, RFC5-5, RFC5-8, RFC5-9, RFC5-16, RFC5-17, RFC5-18, RFC5-19, RFC6-16, RFC6-20, RFC6-24, RFC6-25, RFC9-1, RFC9-10, RFC9-14, RFC9-14(a), RFC9-16(d), RFC9-24, RFC9-29, RFC9-38, RFC9-41, RFC9-46, RFC9-48, RFC9-49, RFC9-50, RFC9-57]
  policies: [CC-PERF-1, CC-SEC-1, CC-SEC-3, CC-SEC-5, CC-TEST-3, CC-VIZ-2, CC-VIZ-4, CC-VIZ-5]
  decisions: [SDR-26, SDR-27]
  topology: []
  parent_requirements: [POC-REQ-001, POC-REQ-004, POC-REQ-060]
```

### Requirement: Co-equal non-3D/accessibility parity, declared scene-class narrowing, personal highlights, motion discipline, and release gates
As an **invariant** (over all served projections, interactive controls, and release checks), Orrery SHALL enforce 1:1 semantic equivalence across 3D, 2D/tabular, keyboard/screen-reader, and machine views over the complete `RFC9-46` tuple, treat selection/search/cross-surface highlights as non-truth-bearing personal state (`RFC9-51`, `RFC6-3`), degrade responsiveness solely via the closed declared narrowing-scope catalog (`Home Geography`: `capability-district-subset`, `hierarchy-depth-cap`; `Multi-Topology Analytical Plane`: `capability-district-subset`, `top-k-ranked-parcels-with-remainder-aggregate`, `resource-kind-filter`; `Portfolio`: `workspace-project-subset`, `project-aggregate-only`; `Historical Timeline / A → B Diff`: `declared-commit-range`, `declared-commit-stride`, `diff-changed-only-focus`; concrete hardware latency bounds tracked under `U-2`/`CC-PERF-3`), enforce `RFC9-50` data-backed motion discipline with `prefers-reduced-motion` and one-click Schematic Mode zero-motion parity, and enforce all `RFC9-47`/`47(a)` release gates.

ID: REQ-orrery-map-surface-014
Source: RFC9-46 and the warrants below
Scope: v1-mandatory

#### Scenario: Complete 3D, tabular, keyboard, and machine equivalence plus accessibility and input preservation
- **WHEN** a checker queries one `(evaluation [or (A, B) diff pair], scenario context, lens, declared filter/commit scope)` across 3D, tabular (showing disclosed finer detail over an aggregated 3D district), keyboard-only navigation, and machine endpoints while work scaffolding, `declared-dependency` backlog partitions, an active story, classifier diagnostics, a speculative estimate, and an `A → B` diff are active, then closes the code window/popover and changes evaluation while a governed write confirmation is pending
- **THEN** every surface agrees on exact entity identities, edges, epistemic tuples (label, tier, primary reason, freshness, sibling states), counts, `challenge-pending` disclosures, evidence links (`RFC6-20`), closed `RFC6-24`/`RFC6-25` scenario context, both work-state fields, `RFC9-9(b)` edge states, recorded `RFC9-15(b)` backlog partitions (never fabricated as `0`), story steps and screened source context, classifier coverage status and unmapped diagnostics, speculative estimates, and `A → B` diff classifications, with finer tabular detail disclosed without contradicting 3D (`RFC6-23`)
- **AND** keyboard traversal reaches every action with visible AA focus indicators, restores focus to its trigger when popovers/windows close, preserves selection/filters/queries across 3D↔tabular switches, cancels pending confirmations automatically when evaluation or layout version changes, renders textual epistemic labels for every state, and honors `prefers-reduced-motion` (`RFC9-48`)

#### Scenario: Declared scene-class narrowing only, data-backed motion discipline, and RFC9-47 release-gate enforcement
- **WHEN** a fixture budget ceiling triggers responsiveness degradation on any of the four declared scene classes, an unmeasured/Unknown district idles or a user enables Pure Data / Schematic Mode or `prefers-reduced-motion`, or a release-readiness verification run executes
- **THEN** performance degrades solely by selecting a declared narrowing scope from the scene class's closed catalog — rendered identically in 3D, non-3D, and the `RFC6-16` answer envelope, never improvised from device capability at render time, and never silently decimating geometry, downsampling commits, or stripping epistemic carriers (`RFC9-49`) — and Unknown/unmeasured districts exhibit zero ambient motion while Schematic Mode and `prefers-reduced-motion` halt all diorama motion (`RFC9-50`)
- **AND** release verification executes every `RFC9-47` check (synced with craft-and-care per `RFC9-47(a)`) and records a registry-completeness check over `RFC9-1..RFC9-57`, failing closed on any disagreement or unmapped obligation

#### Scenario: Selection, search-hit, and cross-surface highlights remain non-truth-bearing personal state
- **WHEN** a user selects a capability, runs a search matching three files, and receives a cross-surface highlight from Polaris or Trajectory (`RFC6-3`)
- **THEN** illumination and highlights synchronize across surfaces, are legended explicitly as non-truth-bearing personal interaction state (`RFC9-51`), and alter zero epistemic labels, freshness states, or counts

```yaml
warrants:
  doctrine: [VIS-1, VIS-2, VIS-3, VIS-4, VIS-6, VIS-7, SEC-5]
  contracts: [RFC2-6, RFC6-3, RFC6-16, RFC6-20, RFC6-22, RFC6-23, RFC6-24, RFC6-25, RFC9-9(b), RFC9-15(b), RFC9-32, RFC9-46, RFC9-47, RFC9-47(a), RFC9-48, RFC9-49, RFC9-50, RFC9-51]
  policies: [CC-BAR-4, CC-PERF-1, CC-PERF-3, CC-VIZ-2, CC-VIZ-4, CC-VIZ-5]
  decisions: [SDR-26, SDR-27]
  topology: []
  parent_requirements: [POC-REQ-020, POC-REQ-053, POC-REQ-060, POC-REQ-061]
```

### Requirement: V1 expanded deterministic analytical lenses and later Factory scene profile
As a **state projection/query** (with zero-execution, non-green heuristic, and no-synthetic-flow prohibitions), at V1 and later profiles Orrery SHALL support policy-declared deterministic analytical lenses (Change/churn, risk-weighted coverage heuristics, decomposed deterministic code-quality signals, cognitive/branch complexity, and policy-declared Risk composites) under `SEC-3` zero-execution and explicit fidelity disclosures, and SHALL bind the later **Factory** profile to strict captured-trace, staleness-stop, and zero-synthetic-flow honesty invariants.

ID: REQ-orrery-map-surface-015
Source: RFC9-33 and the warrants below
Scope: post-v1

#### Scenario: V1 expanded deterministic analytical lenses preserve zero-exec honesty and non-green boundaries
- **WHEN** a V1 Orrery view activates Change/churn, risk-weighted coverage heuristics, decomposed deterministic code-quality signals, max-function cognitive/branch complexity, or a policy-declared Risk composite
- **THEN** every lens declares its channel registry entries, measurement windows, reduced-fidelity disclosures (`RFC4-11/24`), and tabular equivalent (`RFC9-35`), executes zero observed code/tests/linters (`SEC-3`), keeps non-`gate-backed` coverage heuristics non-green, avoids opaque letter grades (keeping any LLM quality commentary strictly `Inferred` via `RFC9-54`), and refuses to render any undeclared Risk composite
- **AND** runtime flow paths render explicitly unmeasured until `SEC-3` execution profiles and captured-trace evidence classes are admitted

#### Scenario: Later Factory profile forbids synthetic flow and stops motion on staleness
- **WHEN** a later Factory scene renders captured execution traces and the backing trace source becomes stale or an adjacent factory component has no captured trace
- **THEN** the scene displays its capture window on-surface, halts and marks motion on staleness, renders unmeasured factories visibly unmeasured, and never synthesizes illustrative flows
- **AND** live or Factory views never contribute to status claims (`vision.md`)

```yaml
warrants:
  doctrine: [VIS-1, VIS-2, VIS-7, SEC-3]
  contracts: [RFC4-11, RFC4-24, RFC5-18, RFC5-19, RFC5-20, RFC9-26, RFC9-33, RFC9-35, RFC9-36, RFC9-37, RFC9-46, RFC9-54]
  policies: [CC-SEC-3, CC-VIZ-1, CC-VIZ-2]
  decisions: [SDR-20, SDR-26]
  topology: []
  parent_requirements: []
```

### Requirement: Per-codebase generated live service, one-shot repository CLI, deterministic classifier bootstrap, bounded history, incremental refresh, and scoped MCP binding
As an **event-response** (with `SEC-1`/`SEC-3`/`SEC-4`/`SEC-5`, `VIS-2`, `CC-PERF-2`/`3`, and zero-hot-path-LLM invariants), Orrery SHALL operate as a globally invocable, parameterized CLI (`orrery <repoPath>` / `orrery open <repoPath>`, plus `orrery init`, `orrery refresh`, `orrery serve`, `orrery pr`, `orrery list`, and `orrery status`) that generates and serves a self-contained per-codebase live-service instance bundle (`orrery-<slug>`, e.g., `orrery-ontological`) in a collision-safe default state directory outside the target repository (`$ORRERY_HOME` / `$XDG_DATA_HOME/orrery/`), auto-bootstrapping an editable unadopted deterministic classifier scaffold with exact coverage reporting, observing multi-language source/import/test graphs read-only without fabricating untested status for unsupported languages (`VIS-2`), supporting explicit declared `--max-commits <N>` bounded history narrowing (`RFC9-49`, never silent downsampling), performing read-only incremental commit appends with divergence recovery and live SSE updates, and emitting instance-scoped hostname routing, dev/k3s Envoy+Authentik launch templates, and a credential-free `.mcp.json` configuration.

ID: REQ-orrery-map-surface-016
Source: RFC9-55 and the warrants below
Scope: v1-mandatory

#### Scenario: One-shot `orrery <repoPath>` / `orrery init <repoPath>` generates or refreshes an isolated `orrery-<slug>` bundle outside the target repo with honest multi-language observation
- **WHEN** an operator runs one-shot `orrery <repoPath>` (or `orrery open <repoPath>`, `orrery init <repoPath> [--out <instanceDir>] [--max-commits <N>] [--no-timelapse]`) from any working directory (including inside `<repoPath>`) against a local Git repository without a pre-authored classifier, runs it a second time against the same repository, runs it against a distinct repository sharing the same basename, and separately attempts `orrery init` where `<instanceDir>` resolves inside `<repoPath>` (directly or via symlink), targets a missing/non-git/unborn-`HEAD` path, supplies an invalid `--max-commits` value, or would overwrite an existing `classifier.json` without `--force`
- **THEN** valid one-shot `orrery <repoPath>` resolves a collision-safe instance directory strictly outside `<repoPath>` (defaulting to `$ORRERY_HOME` / `$XDG_DATA_HOME/orrery/<instanceName>` and deterministically hash-disambiguating if another repository already owns that slug), initializes on first sight or incrementally refreshes an existing matching instance without clobbering `classifier.json`, reads `<repoPath>` strictly read-only (`SEC-3`, zero code execution; `SEC-4`, zero writes inside `<repoPath>`), writes `orrery.instance.json`, an editable unadopted deterministic classifier scaffold (`RFC9-5`/`RFC9-14`), `SEC-5`-screened snapshot and timelapse artifacts (`RFC9-57`, explicitly declaring `declaredCommitRange` when `--max-commits <N>` narrows history per `RFC9-49` and never silently downsampling), a credential-free `.mcp.json` (`SEC-5`, `RFC5-6`), and a non-deployed k3s Envoy+Authentik template, then selects an available loopback port (or `--port <N>`) and serves immediately unless `--no-serve` is passed
- **AND** multi-language read-only observers extract static imports and test linkage honestly (reporting `testLinkage: "unknown"` and `hasPairedTest: null` rather than fabricating `"none"`/`false` for languages whose test conventions are not observed, per `VIS-2`), report exact deterministic coverage `%` and `SEC-5`-screened unmapped counts (emitting a strictly `SEC-5`-screened `classifier-refinement-prompt.md` when below the default `>= 90%` bar at `0` LLM tokens/commit without blocking partial/undeclared repos per `RFC9-44`/`RFC9-45`), and fail closed with zero partial writes on inside-repo `--out` targets, missing/non-git/unborn-`HEAD` paths, invalid `--max-commits`, or unforced `classifier.json` overwrites (`SEC-4`, `CC-SEC-4`)

#### Scenario: `orrery refresh` handles incremental appends, history divergence, and broken repos atomically while `orrery serve` enforces D19 `SEC-1` boundaries
- **WHEN** new commits land on `<repoPath>` and `orrery refresh <instanceDir>` runs (with `orrery serve` either online or offline), when `<repoPath>` undergoes a force-push/rebase/branch-switch making `lastObservedCommit` non-ancestral, when `<repoPath>` becomes unreadable, and when authenticated vs unauthenticated/cross-origin callers query reads, mutations, or `POST /api/instances/refresh-notify` on `orrery serve <instanceDir>`
- **THEN** normal `orrery refresh` inspects only commits after `lastObservedCommit` read-only (`SEC-3`), screens all new metadata/excerpts via `SEC-5`, appends exact new frames atomically to `timelapse.json` without silent downsampling (`RFC9-57`), updates `snapshot.json`, and notifies an online `orrery serve` via `SEC-1`-authenticated `POST /api/instances/refresh-notify` to broadcast SSE `snapshot-refreshed` (succeeding atomically with disclosed notify unavailability if `orrery serve` is offline); non-ancestral history divergence is detected via ancestry check and atomically rebuilds the full declared range with explicit disclosure (never silently appending corrupt deltas, `CC-PERF-2`); and an unreadable `<repoPath>` preserves last-good artifacts atomically while marking freshness `broken` (`RFC9-24`) with a recovery route
- **AND** fresh `orrery serve` (and one-shot `orrery <repoPath>`) defaults to strict authenticated loopback requiring auth for both data-bearing reads and mutations (closed unauthenticated set: `/api/liveness` and auth bootstrap only), refuses `0.0.0.0`/`::`/LAN/public binds fail-closed, enforces `Host` (DNS-rebinding) and `Origin`/cross-site checks even in explicit opt-in D19 dev mode (loopback or `100.64.0.0/10`), requires edge-delegated Envoy+Authentik listeners to be unreachable except through that boundary without emitting deployment/external-exposure authorization (`VIS-4` Owner-Class 4, `NG-6`), attributes every act (`RFC5-25`), and routes `.mcp.json` story (`RFC9-54`) and speculative estimate (`RFC9-56`) calls to that instance

```yaml
warrants:
  doctrine: [VIS-2, VIS-4, VIS-5, VIS-7, SEC-1, SEC-3, SEC-4, SEC-5]
  contracts: [RFC5-1, RFC5-3, RFC5-4, RFC5-5, RFC5-6, RFC5-8, RFC5-9, RFC5-10, RFC5-12, RFC5-14, RFC5-16, RFC5-17, RFC5-18, RFC5-19, RFC5-25, RFC9-5, RFC9-14, RFC9-24, RFC9-29, RFC9-44, RFC9-45, RFC9-49, RFC9-53, RFC9-54, RFC9-55, RFC9-56, RFC9-57]
  policies: [CC-PERF-2, CC-PERF-3, CC-SEC-1, CC-SEC-3, CC-SEC-4, CC-SEC-5, CC-VIZ-3]
  decisions: [SDR-25]
  topology: []
  parent_requirements: [POC-REQ-051]
```

### Requirement: Offline interactive 3D low-poly city diorama, Strict Data-Backed Delight cues, Civ-style orthographic navigation, and Pure Data / Schematic Mode
As a **state projection/query and interaction invariant** (engine- and palette-neutral per `NG-1`/`RFC9-2`, preserving `VIS-2` epistemic honesty, `RFC9-29` plain literal labels, `RFC9-46/48` non-3D/keyboard parity, and zero external CDN fetches), Orrery SHALL render its living city as an offline-bundled interactive 3D orthographic low-poly diorama with directional shadows and graceful 2D/tabular fallback, binding every living-city cue 1-to-1 to a declared `RFC9-26` measured channel pairwise-distinct from `RFC9-32` Execution scaffolding and `RFC9-56` speculative wireframes, enforcing zero greenery/traffic/ambient motion on Unknown/unmeasured districts, providing Civ-style orthographic navigation, deterministic milestone chapters, and finite-duration 3D morphing over V0 quantitative views, and exposing a one-click **Pure Data / Schematic Mode** toggle.

ID: REQ-orrery-map-surface-017
Source: RFC9-50 and the warrants below
Scope: v1-mandatory

#### Scenario: Data-backed living-city cues map 1-to-1 to `RFC9-26` channels without anti-conflation or Unknown green wash
- **WHEN** Orrery renders a live `orrery-<slug>` codebase in its offline-bundled 3D orthographic low-poly diorama containing settled documented/tested districts, recently changed files (within the declared `RFC9-26` churn window), an `RFC9-32` active Execution work item, an `RFC9-56` hollow speculative proposal, static observed import/call edges, an active `RFC9-54` story with both static `Observed` and unbacked `Inferred` hops, and an Unknown/unmapped district (`RFC9-44`)
- **THEN** all 3D renderer assets load strictly from local/offline bundles with zero external CDN requests (degrading cleanly to co-equal 2D/tabular parity if 3D hardware acceleration is unavailable); `RFC9-32` Execution scaffolding remains exclusively reserved for Execution work state, `RFC9-56` speculative work renders strictly as translucent hollow wireframes with distinct blueprint markers, and `RFC9-26`-registered recent-churn activity cranes render exclusively on buildings modified within the declared churn window — pairwise distinct at every zoom (`RFC9-24`, `RFC9-32`)
- **AND** road traffic pulses travel solely along static observed dependency edges (disclosed explicitly in the legend as static observed coupling, never live runtime traces per `RFC9-33`/`RFC9-37`) while active `RFC9-54` story hops visually separate `Observed` edges from `Inferred` unbacked hops; non-status-bearing plaza greenery/trees bind monotonically to a declared `RFC9-26` district maturity channel obeying `RFC9-33`'s non-green heuristic boundary; Unknown or unmeasured districts render explicitly grey/hatched `?` with zero trees, zero green wash, zero traffic, and zero ambient motion; and every cue is declared in plain literal engineering terms in the generated legend (`RFC9-26`, `RFC9-29`)

#### Scenario: Civ-style pointer and keyboard navigation, V0 view morphing, deterministic milestone timelapse, story road focus, and Pure Data / Schematic Mode
- **WHEN** a user navigates via pointer/touch (left-drag pan, middle/right-drag orbit/tilt within pitch limits, wheel/pinch zoom) OR via keyboard-only controls (`Top-Down` / `Isometric` / `Street-Angle` presets, view switches across V0 quantitative views `Lines of Code` and `Code Maturity` plus any adopted `RFC9-26` lens, clickable/keyboard milestone ticks and `Step: Milestones` / `M` & `Shift+M` era playback, active `RFC9-54` story stepping `[`/`]`, and the `Pure Data / Schematic Mode` toggle `S`), and separately activates `prefers-reduced-motion`
- **THEN** camera and view transitions interpolate over a bounded finite duration (`<= 400 ms`, collapsing to `0 ms` discrete stepping under `prefers-reduced-motion`) over a minimal floating glass HUD leaving `>= 85%` open city viewport on desktop with the default collapsed drawer and a dockable/resizable syntax-highlighted story/code card with theme-matched scrollbars; deterministic milestone markers compute reproducibly from `(first commit, all git tags, first commit introducing each new district, top-K peak LOC-delta commits broken deterministically by commit index/SHA per VIS-7, HEAD)` with clickable/keyboard milestone ticks and `Step: Milestones` era playback alongside the full `1..N` commit scrubber (zero silent downsampling, `RFC9-57`) and without claiming truth on interpolated transition frames (`RFC9-38`); active `RFC9-54` stories highlight road/arc call propagation while keeping `Observed` edges and `Inferred` hops visually distinct and dimming background traffic; and V1 lenses (`Churn`, `Coverage`, `Branch Complexity`) morph identically once promoted under `REQ-orrery-map-surface-015`/`RFC9-33`/`RFC9-35`
- **AND** activating **Pure Data / Schematic Mode** (by click or keyboard `S`) immediately strips all diorama greenery, churn cranes, and road traffic to zero ambient motion while keeping exact 3D heights, heat colors, anti-conflation marks (`RFC9-24`/`32`/`56`/`57`), Unknown indicators, and full `RFC9-46`/`RFC9-48` non-3D/keyboard parity intact

```yaml
warrants:
  doctrine: [VIS-1, VIS-2, VIS-7, SEC-5]
  contracts: [RFC9-11(a), RFC9-24, RFC9-26, RFC9-29, RFC9-32, RFC9-33, RFC9-37, RFC9-38, RFC9-46, RFC9-48, RFC9-50, RFC9-54, RFC9-56, RFC9-57]
  policies: [CC-PERF-1, CC-VIZ-1, CC-VIZ-2, CC-VIZ-3, CC-VIZ-4, CC-VIZ-5]
  decisions: [SDR-26, SDR-27]
  topology: []
  parent_requirements: [POC-REQ-050, POC-REQ-060, POC-REQ-061]
```

### Requirement: OpenTelemetry trace-to-story translation, 3-tier span mapping, floating flamegraph, and SEC-5-screened runtime trace replay
As an **event-response and projection invariant** (preserving `VIS-2` epistemic honesty, `VIS-6` non-authoritative overlay separation, `SEC-1`/`SEC-3`/`SEC-5` boundaries, and `RFC9-46`/`RFC9-48` non-3D/keyboard parity), Orrery SHALL ingest standard OpenTelemetry OTLP JSON traces (`resourceSpans`/`scopeSpans`/`spans`, including Tempo `batches` exports) via `SEC-1`-authenticated HTTP (`POST /api/traces/otlp`), MCP (`orrery_submit_otlp_trace`), UI paste/upload, and optional tailnet-confined read-only Tempo fetch by `traceId`, translate the span hierarchy deterministically into a synchronized **floating flamegraph** and chronological `RFC9-54` story sequence using a 3-tier honest building-mapping ladder (`code.filepath:lineno` = `Observed`, deterministic symbol/rule match = `Inferred`, external/third-party spans preserved in the flamegraph as `External / Unmapped`), screen every span name, attribute, event, and exception fail-closed under `SEC-5`, and replay runtime trace couriers visibly distinct from static dependency traffic and LLM-inferred hops.

ID: REQ-orrery-map-surface-018
Source: RFC9-54 and the warrants below
Scope: v1-mandatory

#### Scenario: OTLP trace ingest translates a nested span tree into a 3-tier mapped story and floating flamegraph with fail-closed SEC-5 screening
- **WHEN** an operator or MCP client submits a standard OTLP JSON trace (or triggers a read-only loopback/tailnet Tempo fetch by `traceId`, while non-loopback/non-tailnet Tempo URLs are rejected fail-closed under `SEC-1`) containing (a) spans with `code.filepath`/`code.file.path` and `code.lineno`/`code.line.number` attributes, (b) spans lacking file coordinates whose `code.function`/`code.namespace` or span name deterministically matches one repository file, (c) external DB/HTTP/third-party spans not belonging to the repository, (d) an `ERROR` span with exception events, and (e) secret-bearing span attribute or event values
- **THEN** the compiler deterministically builds the parent→child span tree, total/self durations, chronological step sequence, and `RFC9-54`-compatible story overlay without executing observed code (`SEC-3`) or mutating building coordinates/observed status (`VIS-6`): spans in (a) bind to exact `file:line_number` anchors as `Observed` (`code-location`), spans in (b) bind via deterministic symbol/rule match explicitly labeled `Inferred` (`symbol-match`), and spans in (c) remain visible in the flamegraph and tabular trace view as `External / Unmapped` without fabricating a building
- **AND** every span name, resource attribute, span attribute, event, and exception message passes fail-closed `SEC-5` screening before storage or rendering (secret-matched values are withheld without leaking raw tokens or substrings); any bundled demonstration trace carries an explicit `Synthetic sample trace` disclosure (`VIS-2`)

#### Scenario: Interactive floating flamegraph synchronizes with 3D runtime trace replay, source context, and keyboard/tabular parity
- **WHEN** a user opens an active OTLP trace in the resizable/minimizable floating flamegraph, clicks any span bar (mapped or `External / Unmapped`), steps chronologically (`[`/`]` or flamegraph scrubber) or starts `Play Trace`, inspects a moving runtime trace courier on the road, or toggles Pure Data / Schematic Mode (`S`) or `prefers-reduced-motion`
- **THEN** the flamegraph renders nested span depth, duration-proportional bar widths, error status highlights, and a synchronized vertical playhead; selecting a mapped span smoothly pans to its building, highlights the parent→child call chain, opens `SEC-5`-screened source context at `code.lineno` when available, and displays duration, self-time, status, epistemic mapping tier, screened attributes, and span events (selecting an `External / Unmapped` span updates the span inspector without fabricating a building highlight)
- **AND** runtime trace couriers and elevated runtime call arcs carry an explicit `Observed · Runtime Trace` visual and textual carrier pairwise-distinct from static dependency traffic (`RFC9-33`/`RFC9-37`) and LLM-inferred story hops (`RFC9-54`), collapse to zero ambient motion in Pure Data / Schematic Mode or discrete stepping under `prefers-reduced-motion`, and expose full keyboard and co-equal tabular parity (`RFC9-46`/`RFC9-48`)

```yaml
warrants:
  doctrine: [VIS-2, VIS-6, VIS-7, SEC-1, SEC-3, SEC-5]
  contracts: [RFC5-1, RFC5-4, RFC5-5, RFC5-16, RFC5-17, RFC5-18, RFC9-26, RFC9-29, RFC9-33, RFC9-37, RFC9-46, RFC9-48, RFC9-50, RFC9-53, RFC9-54]
  policies: [CC-PERF-1, CC-SEC-1, CC-SEC-3, CC-SEC-5, CC-VIZ-2, CC-VIZ-5]
  decisions: []
  topology: []
  parent_requirements: [POC-REQ-052, POC-REQ-053]
```

### Requirement: Pull request diff rendering, layered test-delta analysis, optional LCOV diff-line coverage, and lens-aware PR review parity
As a **state projection/query and event-response invariant** (preserving `VIS-2` epistemic honesty, `VIS-6` non-mutating overlay separation, `SEC-1`/`SEC-3`/`SEC-5` boundaries, closed `RFC6-24` contexts, and `RFC9-46`/`RFC9-48` non-3D/keyboard parity), Orrery SHALL render any pull request against its target branch (`git merge-base <base> <head>..<head>` read-only from local Git refs/fetched PR refs, or submitted via `SEC-1`-authenticated HTTP/MCP/CLI with optional external forge metadata) as a deterministic set of shaded diff buildings (added, modified/grown, shrunk, deleted ghost) over the unchanged target-branch city without altering home coordinates, observed target-branch counts, or minting a fourth `RFC6-24` context; SHALL compute automatic zero-execution static test-delta classifications across changed code files (non-green per `RFC9-33`) while optionally intersecting externally supplied LCOV or JSON line-coverage artifacts over PR-added line ranges for exact executed diff-line coverage (`Unknown` with `missing-evidence` when absent, never coerced to `0%` or green); and SHALL adapt all five metric lenses (`Architecture`, `Hotspots/LOC`, `Maturity`, `Verification`, `Coupling`) over the PR delta with 1:1 3D, tabular, keyboard, and machine parity.

ID: REQ-orrery-map-surface-019
Source: RFC9-57 and the warrants below
Scope: v1-mandatory

#### Scenario: Read-only local Git ref and API/MCP pull request ingest shades diff buildings against the target-branch city under SEC-1/SEC-3/SEC-5
- **WHEN** an authenticated operator, CLI, or MCP client loads a pull request comparing local Git refs (`baseRef..headRef` or fetched `refs/pull/<n>/head`, or structured PR diff payload with optional `externalUrl` forge metadata) containing added, grown, shrunk, and deleted files plus a `SEC-5`-excluded path and secret-bearing patch/metadata text, while an unauthenticated/cross-origin caller or malformed Git ref attempts the same endpoint
- **THEN** Orrery computes the merge-base diff strictly read-only with zero execution of observed code/hooks/tests (`SEC-3`, `RFC5-18/19`), rejects unauthenticated/cross-origin requests (`SEC-1`, `RFC5-4/5`) and malformed Git ref names fail-closed, screens PR metadata/excerpts under `SEC-5` (`RFC5-16/17`, excluding secret-matched paths at minimum aggregation without leaking per-file secret counts), keeps all target-branch buildings anchored at their exact Home Geography coordinates as a dimmed/toggleable backdrop inside closed `RFC6-24` context `base`, and shades PR-added, grown, shrunk, and deleted buildings pairwise-distinctly from `RFC9-32` Execution scaffolding and `RFC9-56` speculative wireframes (`RFC9-24`)
- **AND** external forge URLs are typed explicitly as external provenance links whose unreachability never falsifies the internal diff graph (`trust-and-evidence.md`), and newly added PR files place deterministically via active classifier rules or path-derived Unmapped slots without mutating target-branch observed truth (`VIS-6`)

#### Scenario: Layered static test-delta and optional LCOV diff-line coverage adapt all five metric lenses with 3D/tabular/keyboard parity
- **WHEN** a reviewer activates a pull request containing (a) a changed code file with a new/updated directly linked test in the PR, (b) a changed code file with only pre-existing test linkage and no test delta in the PR, (c) a changed code file with zero test linkage, and (d) an unchanged target-branch caller importing a PR-modified module, then switches across `Architecture`, `Hotspots/LOC`, `Maturity`, `Verification` (first without coverage artifact, then after attaching an LCOV/JSON line-coverage report), and `Coupling`, and toggles `3D ↔ Tabular` (`T`) and `Pure Data / Schematic Mode` (`S`)
- **THEN** the `Maturity` lens renders the automatic zero-exec static PR test delta (`tested-in-pr-direct`, `tested-in-pr-suite`, `existing-test-only`, `untested-in-pr`, `test-file-delta`) using a strictly non-green `RFC9-26`/`RFC9-33` palette with exact file/LOC test-delta denominators and visible test-to-code linkage edges; the `Verification` lens renders PR code as `Unknown` (`missing-evidence`, `diffCoveragePct: null`, never `0%` or green) until an executed LCOV/JSON coverage artifact is attached, after which it intersects PR-added lines against executed line hits and reserves verification green exclusively for gate-backed executed diff coverage; the `Coupling` lens highlights unchanged target-branch blast-radius callers importing PR-modified files; and `Hotspots/LOC` highlights PR delta magnitude against churn/size hotspots
- **AND** 3D, tabular (`T`), keyboard-only navigation, and machine/MCP payloads agree 1:1 on every PR file status, `+additions/-deletions`, static test-delta class, linked PR test files, executed diff-line coverage denominator, blast-radius callers, and epistemic label/reason (`RFC9-46`, `RFC9-48`), while Pure Data / Schematic Mode and `prefers-reduced-motion` collapse ambient motion to zero without stripping any PR semantic encoding (`RFC9-50`)

```yaml
warrants:
  doctrine: [VIS-1, VIS-2, VIS-6, VIS-7, SEC-1, SEC-3, SEC-5]
  contracts: [RFC5-1, RFC5-4, RFC5-5, RFC5-16, RFC5-17, RFC5-18, RFC5-19, RFC6-24, RFC9-24, RFC9-26, RFC9-27, RFC9-29, RFC9-32, RFC9-33, RFC9-46, RFC9-48, RFC9-50, RFC9-57]
  policies: [CC-PERF-1, CC-SEC-1, CC-SEC-3, CC-SEC-5, CC-VIZ-2, CC-VIZ-4, CC-VIZ-5]
  decisions: []
  topology: []
  parent_requirements: [POC-REQ-052, POC-REQ-060]
```

## Source References

- [Doctrine vision](../../../../../.syzygy/governance/doctrine/vision.md) (`VIS-1..7`, D15–D17) and [V0/V1 scope](../../../../../.syzygy/governance/doctrine/v1.md) (D16–D17) define Orrery's constitutional 3D city vision, deterministic mapping rules, speculative overlays, commit history, and V1 analytical lenses.
- [Architecture](../../../../../.syzygy/governance/doctrine/architecture.md) (D1, D16), [Trust and evidence](../../../../../.syzygy/governance/doctrine/trust-and-evidence.md), and [Security](../../../../../.syzygy/governance/doctrine/security.md) (`SEC-1..5`) govern single-kernel truth, epistemic labels, external URL classification, and security floors.
- [RFC 0009 package](../../../../../.syzygy/governance/contracts/rfcs/RFC-0009/README.md) (`RFC9-1..RFC9-57`, Modules 1–3) is the primary spatial, visual, story, classifier, estimation, historical, and parity contract.
- [RFC 0005](../../../../../.syzygy/governance/contracts/rfcs/RFC-0005/README.md) (`RFC5-1..27`), [RFC 0006](../../../../../.syzygy/governance/contracts/rfcs/RFC-0006-cross-surface-selection-query-drawer.md) (`RFC6-1..28`), [RFC 0001](../../../../../.syzygy/governance/contracts/rfcs/RFC-0001-project-graph-identity-state-planes.md), [RFC 0002](../../../../../.syzygy/governance/contracts/rfcs/RFC-0002/README.md), and [RFC 0008](../../../../../.syzygy/governance/contracts/rfcs/RFC-0008/README.md) govern auth/egress/secrets, shared selection, cross-surface highlights, closed scenario contexts, epistemic/freshness vocabularies, and work-state fields.
- [Performance and visual discipline](../../../../../.syzygy/governance/policies/craft-and-care/performance-and-visual-discipline.md) (`CC-PERF-1..3`, `CC-VIZ-1..5`) and [Security and secrets](../../../../../.syzygy/governance/policies/craft-and-care/security-and-secrets.md) (`CC-SEC-1..5`) bind engineering and release-gate policy.
- [Proposal](../../proposal.md), [Design](../../design.md), [Capability coverage](../../CAPABILITY-COVERAGE.md), [Contract coverage](../../CONTRACT-COVERAGE.md), and [Fresh-reader review](../../REVIEW-RAW.md) record scope, non-goals, wire contracts, per-consequence coverage, and independent review findings.
