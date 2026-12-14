# Vertical 3 (V3): Multi-Topology Layout Engine & Capability-Anchored Spatial Stability

> **Status:** Groundwork research synthesis (not adopted authority; agent-facing decision input).  
> **Empirical proving repo (`[Observed]`):** `/home/orca/orca/projects/ontological/ontological` (`25` `openspec/specs/` capabilities — `17` referenced in `ontological`'s `core` README, `8` unbuilt/held; `102` `core/*/src/**/*.rs` modules across `8` crates: `engine` 32, `mapper` 19, `projection` 14, `teststore` 12, `runfile` 11, `sqlitestore` 7, `valuefunctions` 6, `stage` 1; `525` directed static `use` edges).  
> **Governing context:** [vision.md](../../../.syzygy/governance/doctrine/vision.md) (`D15`, `D16`), [architecture.md](../../../.syzygy/governance/doctrine/architecture.md), [RFC-0009 Module 1](../../../.syzygy/governance/contracts/rfcs/RFC-0009-orrery-spatial-and-visual-contract.md) (`RFC9-1..23`).

## 1. Critique of Initial `orrery-core` Layout Prototype

Auditing the first prototype of [layout.ts](../../../packages/orrery-core/src/layout.ts) against `ontological` and `RFC-0009` uncovered **six concrete defects `[Observed]`**:

1. **Global pitch recomputation violates `RFC9-15` & `RFC9-17`:** Computing `cellPitchW = maxWidth + AVENUE_GAP` across all districts causes *every* baseline district at `col > 0` or `row > 0` to shift whenever an appended or growing district exceeds baseline `maxWidth`.
2. **Severe dead-space explosion on skewed districts:** Uniform super-grid pitch wastes **50.7%** area across `ontological`'s 8 crates (`1–32` files), **78.5%** across a 25-capability skew, and **93.5%** when a large `district:unmapped` inflates all 26 cells.
3. **Intra-district building reflow violates `RFC9-15`:** Placing buildings via alphabetical `index % pd.cols` shifts existing buildings whenever a new file sorts earlier or crosses a `gridColsFor` threshold (`4→5`, `16→17`).
4. **Second-append instability & retirement gap collapse:** `targetCols = ceil(sqrt(N))` relocates earlier post-baseline appends, and `captureLayoutBaseline` re-indexes `uniqueXs.indexOf(d.x)`, collapsing columns left by retired ghosted districts (`RFC9-6`).
5. **Relatedness ignored & backlog hardcoded:** `cap.dependsOn` is ignored, and `structurallyUnhonorable` is hardcoded to `0`, violating `RFC9-15(b)(4)`.
6. **Shared-component count under-reports (`RFC9-21`):** `sharedContributionCount` omits shared files mapped to a capability whose physical home is `district:shared-infrastructure`.

## 2. Home Geography Algorithm (Append-Stable & Compact)

**Theoretical constraint (`[Inferred]`):** Any pure stateless function of an unordered declaration set plus a *static* baseline cannot pack multiple independent post-baseline additions without collisions unless either coordinates are sparse hash-addressed (unusable voids) or the baseline acts as a **monotonic governed placement ledger** (`RFC9-14(a)`), canonically sorting simultaneous additions within one commit (`RFC9-15(b)(3)`) while freezing every prior district box and parcel slot.

| Home Layout Family | Compactness (Skewed Sizes) | `RFC9-15` Append-Stability | `RFC9-17` Unbounded Growth | `RFC9-9` Relatedness Support | Verdict |
|---|---|---|---|---|---|
| **(a) Uniform Spiral / Morton Super-Grid** | Poor (`78–93%` waste on skew) | High if ledger-pinned | Interior cells trapped without annex | Weak (`4`-grid is bipartite; no $K_3$ triangles) | Useful for local slots & outer frontier only |
| **(b) Virtual Infinite Quadtree Quadrants** | Sparse; severe camera sprawl | High (reserved voids) | Subdivision shifts or reserves huge voids | Poor (quadrant fences block adjacency) | Poor *Cities: Skylines* visual rhythm |
| **(c) Baseline-Pinned Variable-Footprint Packing + Local Slot-Append + Outer Frontier Annex** | **High (`<15–25%` headroom)** | **Exact** (pins `(x,z,reservedW,reservedD,cols,parcelOrder)`) | **Exact** (grows into headroom, then spawns `cap:X#annex-k` on outer frontier) | **Strong** (rectangular contact supports triangles & `6–10` neighbor hubs) | **Recommended for Home Geography** |

**Exact `RFC9-9(b)` & `RFC9-15(b)(4)` Adjacency and Backlog Partitioning `[Inferred]`:**
- Upgrade adjacency from 4-grid `manhattan === 1` (bipartite, caps hub degree at `4` — fails `ontological`, where `23/25` specs have cross-reference degree `> 4` `[Observed]`) to **rectangular contact across one arterial avenue**.
- At regeneration, sort capabilities canonically and apply deterministic greedy contact-weight ordering + strip packing + bounded local swap hill-climbing maximizing honored `declared-dependency` weight.
- Partition `'not-honored'` edges accurately using an **in-memory dry-run regeneration oracle** (`<5ms` for 25–100 capabilities): containment-barred edges and edges still unhonorable in the dry-run are provably **`structurallyUnhonorable`**; edges honored in the dry-run are provably **`refreshClearable`**; unplaced endpoints stay `'unknown'`.

## 3. Distinct Urban Morphologies for Analytical Planes (`RFC9-11(a)`)

Every analytical view snaps strictly to orthogonal 2×2 city blocks (zero force-directed hairballs), carries the persistent non-dismissible `RFC9-11` banner, and uses a **distinct urban morphology** so it never visually masquerades as Home Geography `[Inferred]`:

1. **`lines-of-code` — Concentric CBD-to-Suburb Skyline Grid:** On `ontological`, `24/102` core `.rs` files are `900+` LOC, `26` are `400–899`, `38` are `120–399`, and `14` are `<120` (median `396`, max `2,394`) `[Observed]`. Place **Landmark CBD (`900+`)** at grid center `(0, 0)` on an outward parcel spiral, stepping down across concentric arterial beltways through High-rise (`400–899`) → Mid-rise (`120–399`) → Compact (`<120`) suburbs, with Civic Docs on the east parkway and hatched Unmeasured Lot on the west perimeter.
2. **`code-maturity` — Parallel Area-Proportional Zoning Corridors:** Four parallel north-to-south horizontal corridors of shared width (*Established / Direct-Test-Linked* → *Active Churn* → *Verification Absent [Unknown]* → *Civic Docs & Specs*) separated by wide avenues so each corridor's **depth/area visually communicates its codebase share**, sorted by `(commitCount desc, path asc)` inside 2×2 blocks.
3. **`dependency-cluster` — Deterministic Louvain + Orthogonal Courtyards:**
   - **Empirical proof (`[Observed]`):** Naive BFS connected components collapsed **98/102** `ontological` core Rust files (`525` directed static `use` edges) into **1 mega-cluster**. Running **Deterministic Louvain phase-1** (canonical node iteration, min-member-path tie-break, `≤20` passes) cleanly splits them into **10 functional neighborhoods** (`Q = 0.354`, `278/525` = `53.0%` intra-cluster edges: `mapper`+seams `19`, `projection`+seams `17`, `engine` core `16`, `runfile`+`stage` `14`, `valuefunctions` `7`, `sqlitestore` `5`, `teststore` `4`, etc.).
   - Place clusters on a tight rectangular courtyard grid ordered by quotient coupling, with intra-cluster buildings ordered via Reverse Cuthill-McKee (RCM) snake layout so directly importing files sit across the collector street; isolated files form an outer perimeter belt.
4. **`directory-anatomy` (Optional Analytical Plane) — Crate / Package Block Grid:** Deterministic directory/crate grouping (`8` crates on `ontological`) stamped *"Physical directory anatomy — moves on refactor, not Home Geography"* so users can directly contrast physical crates against capability districts.

## 4. Cross-View Identity Continuity & Edge Cases

- **Don't Lose My Building (`RFC9-13(a)`, `RFC9-38`, `RFC9-51`):** Key selection by `fileId`/`path`, never `(x, z)`. When switching views, keep the selected building pinned with a focus beacon, draw a dashed ghost origin trail during the labelled morph (`0ms` + `"Moved from …"` badge under reduced motion), surface a **Cohort Dispersion Summary** (how many home-district siblings landed in each target zone), and automatically re-anchor active LLM stories (`RFC9-54`) onto the new topology.
- **Zero-File Capabilities & Unmapped Terrace (`RFC9-27`, `RFC9-39`, `RFC9-44`):** Zero-file specs (`8` held/unbuilt capabilities in `ontological` `[Observed]`) render as compact `1×1` marked Unknown lots (`mapping-coverage-absent`), never bare empty grass. `district:unmapped` sits on the outer frontier so migrating files into capabilities never shifts declared districts.
- **Multi-Capability Accounting (`RFC9-19/20/21`):** Zero heuristic tie-breaks; report every mapped district's full contribution including shared files (`"N shared, counted once at project scope"`) while counting each `fileId` once in `projectTotal`.
- **Scale to 5,000+ Files:** Home packing is $O(D \log D + N)$ (`<10ms`), sparse Louvain is $O(k(N+E))$ (`~15–40ms` for 5k files), and spectral quotient ordering runs only on $K \le 50$ clusters (`<2ms`).

## 5. Implementation Upgrades & Open Decisions

- **Immediate V0 Upgrades to [packages/orrery-core](../../../packages/orrery-core/src/layout.ts):** (1) Pin `(x, z, reservedW, reservedD, cols, parcelOrder)` in `LayoutBaseline` + variable-footprint packing + outer-frontier annex overflow; (2) Rectangular-contact adjacency + dry-run backlog oracle; (3) Deterministic Louvain + RCM snake for `dependency-cluster`; (4) Distinct concentric / corridor / courtyard / `directory-anatomy` morphologies; (5) Fixed `RFC9-21` shared-contribution counts and cohort dispersion transition diffs.
- **Decisions for Review:** (1) Monotonic baseline append ledger under `.syzygy/map/` (`RFC9-14(a)`); (2) Adopting rectangular-contact-across-arterial as `orrery-grid-v2` adjacency predicate + planar/contact overflow in `structurallyUnhonorable`; (3) Fixed registered LOC bands (`900+`, `400–899`, `120–399`, `<120`) vs. dataset deciles; (4) Confirming open RFC item `q2` (`placement-undeclared` aggregation over minted sticky homes).
