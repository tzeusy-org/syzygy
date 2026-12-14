---
id: RFC-0009
title: Orrery (Map Surface) — semantic geography, anchoring, and layout determinism
status_source: owner-act-record
module: semantic-geography
clauses: RFC9-1..RFC9-23 (sub-clauses RFC9-8(a), RFC9-9(a), RFC9-9(b), RFC9-11(a), RFC9-13(a), RFC9-14(a), RFC9-15(b), RFC9-16(d); no gaps, no retirements)
governs: [map-surface-identity, home-geography, analytical-plane, multi-topology-grid, optional-resources, anchoring, deterministic-mapping-rules, layout-version, layout-baseline, historical-layout-baseline, append-stability, relocation-trigger, placement, shared-component, identity-counting, repository-overlay, authority-overlay, portfolio-layout-governance]
applies_to: [orrery, machine-clients]
depends_on: [RFC-0001, RFC-0002, RFC-0003, RFC-0004, RFC-0005, RFC-0006]
tags: [surface, spatial, determinism, sdr-21, sdr-22, sdr-23, vis-5, vis-7, sec-2, sec-3, sec-4, sec-5]
---

# RFC 0009 — Orrery: semantic geography, anchoring, and layout determinism

**Status:** Accepted foundational contract (module 1 of 3; package index:
[`README.md`](README.md)). Governed under VIS-4; extended for D15/D16 by A-518
and D17 by A-521.

**Serves:** VIS-1, VIS-2, VIS-3, VIS-4, VIS-5, VIS-7; SEC-2, SEC-3, SEC-4,
SEC-5; `vision.md` (D15, D17), `architecture.md` (D1, D16), `v1.md` (D16, D17);
SDR-3, SDR-21..23, SDR-29..30.

This module governs **where things sit on the map and why**: home position is
anchored to declared capability identity, analytical planes project legended
multi-topology views, and layout is a pure, order-independent, append-stable
function of its closed input tuple.

## 1. Surface identity and scope

**RFC9-1.** `map/` is the semantic/spatial projection of observed, intended,
proposed, **and historical** system state (`architecture.md`, D1; historical
scenes and two-timepoint comparison follow RFC9-41 and RFC9-57). Orrery is a UI
codename; API and schema names stay literal. Orrery never becomes independently
authoritative: epistemic vocabulary comes verbatim from RFC 0002
(`RFC2-24/25`), and selection, drawer, and query semantics come from RFC 0006.

**RFC9-2.** This contract binds semantics and determinism obligations only.
Rendering engines, layout algorithms, and visual tuning are post-contract
material; no implementation choice may weaken any clause here.

**RFC9-3.** Every rendered encoding must be explainable at the point of
selection from identified artifacts (channel registry under `.syzygy/map/**`,
RFC9-26/18, plus underlying drawer metric facts). **Encoding provenance is a
surface-local "explain this encoding" affordance layered over the shared
drawer, never a member of the shared drawer fact set**, because RFC6-18 fixes
one fact set per `(selection, evaluation, scenario context)` with no lens
dimension (VIS-6(a)). An encoding untraceable to an identified artifact must
not render.

## 2. Semantic geography and anchoring

**RFC9-4.** **The anchoring rule.** Home position binds to declared identity;
measurement never moves a building. Coarse hierarchy (`v1.md`): project →
**capability district** (anchor level, RFC1-13/14) → **component block**
(declared topology entry) → **plot/building** (code element placed by declared
implementation mapping, SDR-4/RFC1-16 class (i)). Interior detail below
source/test evidence renders as evidence listings, not modelled geometry;
line-level source coordinates (`file:line_number`) are accepted at the
interaction and story interface (RFC9-53, RFC9-54) and resolve deterministically
onto these buildings and evidence listings without turning paths or line
numbers into home-geography anchors.

**RFC9-5.** **What may anchor geography:** adopted capability identities,
adopted topology entries and placements, and declared implementation mappings
— including reusable deterministic path/module mapping rules adopted under
RFC9-55 that assign files onto declared capability identities (including
`declared-only` tier mappings: declaration assigns the address while unverified
satisfaction renders Unknown). **What may never anchor geography:**
drafted/unadopted declarations (rendered proposed + "unadopted"), inferred
mappings or candidate rule suggestions (may draft candidate rules or annotate
visibly Inferred with provenance, never anchor placement), raw file paths
(unmapped paths stay confined to the unmapped district, RFC9-44), metrics of
any kind, proposals or speculative work estimates (RFC1-22, RFC9-56), and
personal presentation state (VIS-6(a)).

**RFC9-6.** Capability identity continuity follows RFC 0001: rename changes a
label and no coordinate (RFC1-10); split/merge mints successors with `succeeds`
edges rendered as an explicit identity event with old and new visible (RFC1-11);
retirement ghosts the district as a rendered event and pinned selections/URLs
resolve per RFC6-11 (never 404, never auto-redirect).

**RFC9-7.** Code mapping to no declared capability renders Unknown — never
silently inferred into a capability (`v1.md`) — and lives in the unmapped
district (RFC9-44).

**RFC9-8.** The portfolio level is a **derived arrangement, not an entity**:
projects are placed deterministically and append-stably (per RFC9-15) by
project identity; grouping and ordering live in the workspace manifest
(SDR-29); cross-project relations render only where declared (otherwise
unconfirmed/asymmetric, SDR-30) and inferred cross-project relations never
anchor placement. Portfolio-profile relations (`depends-on`, `subproject-of`,
`contains-project`; RFC1-7, RFC3-14, RFC3-31) legend as themselves under RFC9-9
and never count or render as observed `depends_on`.

**RFC9-8(a) — The portfolio carries the machinery its obligation requires.**
Portfolio arrangement sits at workspace scope outside any single project's
`.syzygy/map/**`, so portfolio re-lay requires workspace-scope governed
machinery: a portfolio layout version registry, reorganisation events with
recorded rationale, and the RFC9-16(d) adoption gate. Because layout version
and baseline are snapshot inputs (RFC2-1 item 7), this registry MUST live in a
typed governance store adopted under VIS-4 — **never in the workspace manifest
or `local/`** (which are personal presentation state under VIS-6(a) and never
snapshot inputs, RFC3-10/11/21). Until a typed workspace governance store
exists, portfolio re-lay fails closed and no re-lay occurs; RFC9-15(b) and
RFC9-13(a) apply unchanged once it does. Portfolio scope has no
declared-relatedness reading of proximity.

## 3. Home geography and analytical planes (SDR-21)

**RFC9-9.** Every project has **exactly one home geography**: stable,
capability-anchored, reproducible (§4), and append-stable. In home geography,
**position and proximity never encode a measurement** and carry exactly two
declared readings (containment wins over relatedness where they compete):

1. **Declared containment** (RFC9-4) — intra-district adjacency is capability
   membership expressed positionally.
2. **Declared relatedness** (best-effort) — `declared-dependency` edges
   (RFC1-25) may be expressed positionally; any edge that cannot be honored
   without moving an existing district stays unhonored and renders `not-honored`
   on its explicit edge channel (never hidden, never Unknown, never a defect).

Observed (`depends_on` code→code, `structurally_related`) and execution-class
(`depends_on` work→work) edges render on the edge channel alone and never
influence home position. Profile relations (such as portfolio `depends-on`,
`subproject-of`, `contains-project`) legend by relation name, profile, semantic
class, and authority, fail closed without a registry entry (RFC9-26), and obey
RFC1-25(b)'s anti-conflation rule (never sharing marks, treatments, legends, or
counts across classes; one-sided declarations render unconfirmed/asymmetric).

**RFC9-9(a) — Residual adjacency: the legend has three lines, not two.**
Because free-space appends produce baseline-delta adjacency that is neither
containment nor honored relatedness:

1. The position/proximity registry entry declares three generated legend lines:
   *declared containment*; *declared relatedness, best-effort*; and **residual
   adjacency — carries no meaning**.
2. **Reader-decidability:** nearness carries meaning only if intra-district
   (district boundary, RFC9-25) or accompanied by a rendered
   `declared-dependency` edge in `honored` state (RFC9-9(b)); everything else
   is residual. No default filter, LOD step, lens, profile, or RFC9-49
   narrowing may drop the `declared-dependency` edge channel or its RFC9-9(b)
   state wherever nearness is rendered — if lawfully suppressed for a region,
   the third legend line reads **"undecidable at this fidelity"**.
3. Residual placement must not counterfeit containment (no shared enclosure,
   boundary treatment, plinth, or ground plane for baseline-delta neighbours).
4. Enforcement is on inputs: RFC9-14's input tuple is closed and admits no
   observed, authored, or measured signal.

**RFC9-9(b) — The honored / not-honored state is a channel, and is registered as
one.** The positional-expression state of a `declared-dependency` edge obeys
RFC9-26 in full: categorical domain `{honored, not-honored, unknown}` against
the layout's declared adjacency predicate; updated only on layout or
declaration changes; Observed with respect to the layout (not the relation);
evidence path resolving to both the governing declaration and the layout
version/baseline (RFC9-18); `unknown` (with `missing-declaration` where an
endpoint is unplaced in RFC9-44) excluded from both RFC9-15(b) backlog
partitions; fail-closed without a registry entry.

**RFC9-10.** An **analytical plane** is an explicitly selected alternate
projection where position and/or proximity encode a **declared metric or
relation** (e.g. dependency-distance, component/architecture, churn-clustering).
Every analytical plane must: (a) declare position and proximity semantics in
generated legends; (b) carry a persistent, non-dismissible not-home marker;
(c) be visibly temporary with return to home always available and discoverable
(interaction cost is craft material, not bound here); (d) name the evaluation
projected. Layouts are deterministic per `(analytical-plane definition,
evaluation)` — or per `(analytical-plane definition, evaluation, declared
historical layout baseline)` inside an explicitly declared historical range
(RFC9-14(a), RFC9-57) — and otherwise declare that they carry no
append-stability or cross-evaluation coordinate promise.

**RFC9-11.** **The mode boundary is a contract: an analytical layout may never
masquerade as home.** Home geography is the default scene; entering an
analytical plane is explicit and labelled; spatial-memory affordances (saved
camera homes, continuity anchors) attach to home only. Binding position to a
metric without the analytical-plane marker is a VIS-7 violation identical to an
unlegended channel.

**RFC9-11(a) — Grid-like multi-topology views and optional non-code resources.**
Under doctrine amendments D15, D16, and D17, both home geography and analytical
planes project onto a navigable, **grid-like 3D city** of districts, blocks, and
parcels (in the spirit of *Cities: Skylines*; semantics only per RFC9-2) whose
district, block, parcel, channel, and edge labels use **plain literal
engineering labels** across every view (never figurative or anthropomorphized
metaphors, RFC9-29). Within an analytical plane (RFC9-10), a view may
independently bind all three primary quantitative channels to declared measures,
producing a distinct building topology for the same codebase and snapshot (for
example, *Code Maturity* vs *Lines of code*):

1. **Three quantitative channels per view:** **Height** (city block height,
   RFC9-28), **Color** (heatmaps and fills respecting reserved freshness
   saturation and state palette, RFC9-24/25), and **Proximity** (grid clustering
   of buildings grouped for similar purposes or declared quantitative
   similarity).
2. **Per-view determinism and honesty:** each view is deterministic per
   `(view definition, evaluation)` (VIS-7), generates legends for every bound
   Height/Color/Proximity channel from the fail-closed registry (RFC9-26),
   renders missing measures as Unknown rather than zero or green (RFC9-27),
   keeps RFC9-11's analytical-plane marker visible, and keeps RFC9-10(c)'s
   return to home available.
3. **Optional non-code resources (e.g. docs):** a project or view may project
   declared non-code resources as city parcels alongside code under the same
   snapshot, evidence, link-resolution (VIS-7), and secret-exclusion (SEC-5,
   RFC9-29) rules, with a legended resource-kind distinction so docs never
   masquerade as executable code and unmapped resources remain disclosed
   (RFC9-44).

**RFC9-12.** Lens switching within home geography re-skins and never moves
anything: same camera, same selection, same geography, visible legend swap. Any
view change that moves entities is an analytical-plane or scenario switch and
is labelled as one.

**RFC9-13.** Personal presentation state (camera, filters, bookmarks, view
preferences) lives in `.syzygy/local/` and never affects truth-bearing
encodings (VIS-6(a), RFC3-21). Any filter hiding entities displays a persistent
count of hidden items.

**RFC9-13(a) — Coordinate-bearing personal state is stamped with the layout
version, and never restores silently across one.** Every coordinate-bearing item
(saved camera homes, continuity anchors, position bookmarks) must: (1) record
the layout version and baseline under which it was saved; (2) record entity
identity alongside coordinates when saved against a selection and restore by
re-resolving identity (RFC6-9); and (3) never restore raw coordinates silently
on a version mismatch — mark `stale-layout`, name old and current versions,
link the reorganisation event (RFC9-16(d)), and restore raw coordinates only on
an explicit user act.

## 4. Layout determinism and stability

**RFC9-14.** **Two-tier layout contract.** The **declared-identity base layout**
is a deterministic function of `(declaration set, layout baseline, layout
version)` and nothing else; it sits inside the deterministic observation record
and the VIS-7 identity test (`architecture.md`, RFC2-1 item 7). For an
explicitly declared historical range or comparison (RFC9-41, RFC9-57), spatial
continuity across commits is governed by an explicitly declared **historical
layout baseline** passed as a projection input alongside the snapshot
evaluation — never altering any single-snapshot observation record and
preserving single-snapshot determinism (`vision.md` D17). The **path-derived
arrangement** inside the unmapped district is deterministic per working-tree
snapshot (or per declared historical layout baseline when projected over a
declared commit range) and otherwise disclaims cross-snapshot stability.

**RFC9-14(a) — The three inputs, defined.** (1) **Declaration set:** declared
identities, topology entries with `placed_in` edges, adopted deterministic
implementation-mapping rules (RFC9-5, RFC9-55), and adopted
`declared-dependency` edges (unadopted declarations excluded, RFC1-22).
(2) **Layout baseline:** immutable governed artifact under `.syzygy/map/**`
recording the declaration set at the most recent full regeneration (snapshot
input); for an explicitly selected historical range/comparison (RFC9-57), a
declared range-scoped historical layout baseline (for example, anchored to the
declared range's union/head set) acts as an explicit projection input without
replacing the governed home baseline. (3) **Layout version:** governed
placement version (RFC9-18).

**RFC9-15.** **Append-stability.** Adding a capability, component, building, or
(at portfolio scale, RFC9-8) project must not perturb any existing declared
entity's coordinates. Append-stability is fixture-tested and release-gated
(RFC9-47).

**RFC9-16.** **The closed relocation-trigger set.** A declared entity's home
coordinates change only on rendered, announced events: (a) capability/topology
creation (append to free space) or retirement (ghost then remove); (b)
split/merge identity event (RFC9-6); (c) declared placement change with
governing link; or (d) a **layout version change** announced as a
reorganisation event naming old and new versions, before/after views, and a
recorded rationale under `.syzygy/map/**` (RFC9-18). Exhausting a district's
reserved extent is **never** a lawful trigger (fix reservation policy instead,
RFC9-17).

**RFC9-16(d) — Layout version changes are governed adoptions, with one
equivalence carve-out.** Under VIS-4, a layout version change requires a
recorded adoption (`AGENT-ADOPTIONS.md`) carrying RFC9-16(d)'s rationale —
except where both versions are demonstrated by a recorded **layout-equivalence
check** (exercising both versions over a declared input space, distinct from
RFC2-3's intra-evaluation test) to compute identical coordinates for **all**
layout input tuples, in which case a recorded note with the check result
suffices. Asserted equivalence without a recorded check does not qualify.
Passing an explicit range-scoped historical layout baseline for historical
comparison (RFC9-14(a), RFC9-57) is a declared projection input, distinct from
a governed home layout version change.

**RFC9-15(b) — Fixed locations, manually refreshed.** Home coordinates stay
fixed within a layout version and regenerate only on an explicit manual
adoption between versions (RFC9-16(d)):

1. **Within a version, nothing moves:** new declarations append into free space;
   unhonorable relatedness edges render `not-honored`.
2. **Full regeneration only:** refresh repositions every district; partial/scoped
   regeneration is barred.
3. **Order-independence:** placement is a pure function of the RFC9-14 tuple;
   insertion order never affects coordinates (checked by permuting declarations,
   RFC9-47).
4. **Partitioned backlog:** not-honored `declared-dependency` edges render
   partitioned into **refresh-clearable** (a refresh could honor them) and
   **structurally unhonorable** (containment bars adjacency at any version);
   an unpartitioned total must not render.

**RFC9-17.** **Forbidden churn.** None of the following may move a declared
entity's home coordinates: mapping-preserving refactors/renames, metric changes,
re-evaluation of an unchanged snapshot at a new as-of instant, lens/filter/
camera/personal-state changes, or footprint band changes (which vary strictly
within reserved extent). Reservation policy must accommodate unbounded lawful
membership growth without displacing neighbours.

**RFC9-18.** Layout version registries and reorganisation records are governed
artifacts under `.syzygy/map/**` (RFC3-18); computed geometry is rebuildable
`cache/` (RFC3-20); camera/view state is `local/` (RFC3-21). Registry entries
fix what scene positions mean and fail closed unless backed by a recorded VIS-4
adoption (absent adoption, scenes resolving against that entry render Unknown).

## 5. Shared components and identity counting (SDR-22)

**RFC9-19.** Multi-capability components (RFC1-17) are never forced into one
arbitrary district. Orrery supports all three mechanisms: (a) the
**component/architecture analytical plane** showing full multi-capability edges;
(b) a **shared-infrastructure district** in home geography by declaration; and
(c) **multi-capability presence** — one entity at its determinate declared home
with non-clone link markers in other mapped districts (preserving selection
identity RFC6-1 and counting RFC9-21).

**RFC9-20.** Shared-component home placement comes only from declaration
(declared primary topology placement or shared-infrastructure membership).
Absent declaration, it renders in the shared-infrastructure district's
**placement-undeclared** aggregation (`missing-declaration`, RFC2-24 #1) — never
placed by heuristic or tie-break. Competing co-unsatisfiable declarations
(including multiple `placed_in` edges, since `placed_in` is non-functional per
RFC1-25(c)) are a **Contradiction**: rendered **Unknown-placed** with conflict
marker and adjudication route (RFC2-15, RFC9-24), counted once in the
Unknown-placed aggregation and in neither candidate district.

**RFC9-21.** **Identity-based counting, never double-counting.** Aggregates
count each identity once per query subject (RFC1-17): once in each mapped
district and once at project scope. Wherever a shared component is counted in
more than one rendered aggregate on the scene, every including aggregate
discloses the shared-contribution count ("N shared, counted once at project
scope"). Project totals never sum districts.

## 6. Repository and authority overlays (SDR-23)

**RFC9-22.** Repository membership is a toggleable **overlay, never primary
geography** (a capability district may span repositories). An unavailable or
unconsented repository renders as an explicit walled, Unknown-filled zone —
never empty ground (RFC1-3).

**RFC9-23.** Authority and trust boundaries render as a first-class overlay:
governance root as civic marker (sole direct project-content write root, VIS-5),
adapter-mediated authorities with authorization state, declared egress/provider
boundaries (SEC-2), execution-profile boundaries (SEC-3, RFC5-20), and
secret-exclusion zones as sealed markers at declared minimum aggregation
(SEC-5, RFC9-29).

## 7. Violation cases (module-owned)

1. *(RFC9-4/17)* Mapping-preserving refactor reshuffles a district; metric or
   lens change moves a building.
2. *(RFC9-5/7)* Inferred mapping places a building; drafted capability anchors
   a district; unmapped code renders inside a "probable" capability.
3. *(RFC9-11/16)* Observed-coupling layout renders without analytical-plane
   marker; layout upgrade lacks reorganisation event, rationale, or equivalence
   check; district extent exhaustion triggers relocation.
3a. *(RFC9-15(b))* New relatedness edge moves an existing district; partial
   refresh runs; declaration order changes coordinates; unhonorable edge renders
   honored/Unknown/absent; backlog renders unpartitioned.
3b. *(RFC9-11(a))* Multi-topology view (*Code Maturity* / *Lines of code*)
   omits generated legends or analytical-plane marker, uses figurative or
   anthropomorphized labels instead of plain literal engineering labels, renders
   unmeasured values as zero/cold, or projects optional docs indistinguishable
   from code.
4. *(RFC9-20/21)* Renderer tie-breaks undeclared or conflicting placement;
   shared component double-counts without disclosure or project total sums
   districts.
5. *(RFC9-22)* Geography partitioned by repository; unavailable repository
   rendered as empty ground.

*(Cases 6–10 → module 2 §5; cases 11–15 → module 3 §5.)*

## 8. Open items (module-owned)

- **q2 (OPEN — RFC9-20):** confirm placement-undeclared aggregation over minted
  sticky homes (binding position unless changed: RFC9-20 as written).
- **Profile-relation gate follow-on (`RFC1-7` / `RFC1-26`):** whether RFC9-9's
  edge taxonomy needs adjustment alongside kernel `declared-dependency` and who
  adds profile relations (safe meanwhile under RFC9-26 fail-closed rendering).
- **Deferred (module-scoped):** layout algorithms (RFC9-2), return-to-home form
  and cost (craft), additional analytical planes beyond the catalog, and
  modelled interiors below source/test evidence.

*End of module 1 (`RFC9-1..RFC9-23` + sub-clauses `8(a)`, `9(a)`, `9(b)`,
`11(a)`, `13(a)`, `14(a)`, `15(b)`, `16(d)`). Amend in place, never renumber.*
