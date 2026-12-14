# Orrery Proposed UX Flows (Grounded in `ontological`)

> **Status:** Groundwork UX specification (not adopted authority; input for stack & UX review).  
> **Empirical proving repo (`[Observed]`):** `/home/orca/orca/projects/ontological/ontological` at `HEAD` `cc3ff462ac90` (`25` `openspec/specs/` capabilities, `14` entries in `openspec/unbuilt`, `102` core `.rs` modules across `8` crates, `191–192` integration test files, `frontend/` holding only `README.md`).  
> **Governing context:** [vision.md](../../.syzygy/governance/doctrine/vision.md) (`D15`, `D16`), [RFC-0009](../../.syzygy/governance/contracts/rfcs/RFC-0009-orrery-spatial-and-visual-contract.md) (`RFC9-9..13`, `RFC9-26..33`, `RFC9-44..54`).

---

## Navigation & Viewport Ergonomics Summary (`[Inferred]`)

- **Desktop (`1440×900`):** 44px top command bar (`Project`, `1–5` View switcher, `/` Quick Jump, `Overlays`, `T: 3D | Table`) → 32px persistent non-dismissible context strip (`snapshotRevision`, `as-of`, active analytical-plane banner + `H Return to Home`, hidden-by-filter count) → primary stage (3D canvas or co-equal Table + compact registry-generated legend + story step transport) + collapsible 380px right drawer (`Inspect` / `Story` / `Legend`).
- **Mobile (`390–412px`):** 2-row compact bar + sticky context strip; defaults to **Tabular / District List** on `≤480px` with one-tap `3D` switch; drawer becomes a snap bottom sheet (`35%` peek / `80%` full).
- **Single-key accelerators:** `1–5` switch view · `H` Home Geography · `T` 3D ↔ Table · `/` Quick Jump (`file:line_number`) · `P`/`F` Pin/Focus · `[`/`]` Story step · `W A S D` / `Q E` / `0` 3D camera · `L`/`I`/`S` drawer tabs · `Esc` layered clear.

---

## Flow 1 — First-Contact Orientation ("What is this repo & where is truth Unknown?")

**Actor & Trigger:** New reader or owner opening `ontological@cc3ff46` cold in Orrery to orient within 60 seconds without reading ten READMEs (`v1.md` V0 Comprehension bar `[Observed]`).

```mermaid
flowchart LR
  Open["Open ontological@cc3ff46 (Home Geography)"] --> Scan["Spot 25 capability districts + dashed Unmapped District"]
  Scan --> Vacant["Inspect C25 frontend-browser: hatched Unknown stub (mapping-coverage-absent)"]
  Scan --> Unmapped["Expand Unmapped District: path-derived crate lots + missing-declaration"]
  Unmapped --> Draft["Action: Draft capability mapping (proposed + unadopted)"]
```

### Step-by-Step Experience
1. **Default Home Geography (`1`, Architecture Lens):** `[Observed]` `ontological` currently has no `.syzygy/` directory, `25` `openspec/specs/` capability folders (`C01–C29`), `14` entries in `openspec/unbuilt`, `102` core Rust source modules across `8` crates, and `frontend/` holding only `README.md` (`C25` specified, held).
2. **Immediate visual truth (`RFC9-44`, `RFC9-45`):** Orrery renders an honest, predominantly hatched/amber city where `60/102` source files citing `openspec/specs/` populate capability districts (`command-admission`, `graph-commit`, `read-projection`), optional docs/specs/ontologies sit on distinct low-plinth **Civic Annexes** (`RFC9-11(a)`), bulk conformance fixtures collapse into labelled **Vault Parcels** (`×431`), and remaining unmapped Rust modules sit in a prominent dashed-curb **Unmapped District** (`? Unknown · path-derived placement (may move on refactor)`).
3. **Inspecting an unbuilt capability (`C25 frontend-browser`):** Renders as a compact `1×1` hatched stub labelled `? Unknown (mapping-coverage-absent)` (`RFC9-27`, `RFC9-39`) — never bare green grass pretending the district is clean.
4. **Expanding the Unmapped District:** Shows crate-grouped lots (`core/teststore`, unmapped `core/engine` helpers) carrying verbatim `RFC2-24` `missing-declaration` reasons and one primary action: **`Draft capability mapping`** (produces proposed + unadopted declarations, `RFC9-5`, `RFC9-44`).

### Failure & Edge States
- **Secret-excluded paths (`SEC-5`, `RFC9-29`):** Appear only as a sealed aggregate marker above `minimumAggregationThreshold`; zero filenames or per-file hints leak.
- **Stale snapshot (`RFC9-24`, `RFC9-25`):** Surface chroma drops to `0.20×` and displays a `△ stale` plate with `asOfInstant`.
- **Non-3D / Keyboard Equivalent:** Press `T` → Tabular surface displays identical district rows with Unmapped pinned visibly, full textual `? Unknown (missing-declaration)` cells, and the same `Draft capability mapping` trigger (`RFC9-46`, `RFC9-48`).

---

## Flow 2 — Multi-Topology Comparison ("Code Maturity vs. Lines of Code")

**Actor & Trigger:** Engineer auditing where `ontological`'s largest files differ from its most mature or most coupled modules (`D15`, `RFC9-11(a)` `[Observed]`).

```mermaid
flowchart LR
  Pin["Home (1): / core/engine/src/commit.rs + P (Pin)"] --> Loc["Press 2: Lines of Code CBD Skyline"]
  Loc --> Mat["Press 3: Code Maturity Corridors + F (Focus)"]
  Mat --> Imp["Press 4: Louvain Import Clusters"]
  Imp --> Home["Press H: Return to Home Geography + camera"]
```

### Step-by-Step Experience
1. **Locate & Pin (`/` then `P`):** From Home Geography (`1`), press `/`, type `core/engine/src/commit.rs`, hit `Enter` (`RFC9-53` resolves directly to `graph-commit`), and press `P`. The **Pinned Anchor Beacon** locks `commit.rs` across view changes (`RFC9-51`).
2. **Switch to Lines of Code (`2`):** Context strip flips to the persistent non-dismissible analytical banner (`ANALYTICAL PLANE: Lines of Code · Temporary topology | H Home`, `RFC9-11`). Generated legend swaps (`RFC9-26`). In the concentric CBD skyline, `core/engine/src/load.rs` (`2,069` LOC), pinned `commit.rs` (`1,881` LOC), and `hold_ops.rs` (`1,144` LOC) rise as downtown skyscrapers while `composition.rs` (`287` LOC) sits in midtown (`[Observed]`).
3. **Switch to Code Maturity (`3`) + Focus (`F`):** The city morphs (`420ms` labelled glide; `0ms` under `prefers-reduced-motion`, `RFC9-38`/`50`) into parallel area-proportional zoning corridors, with a Cohort Dispersion Card showing where `graph-commit`'s siblings landed. Pinned `commit.rs` (`15` commits across key-release & hold work) lands in warm amber **Active Churn**; `hold_ops.rs` (`1,144` LOC, only `2` commits) drops from skyscraper to a low block; `composition.rs` (`1` commit `cc3ff46`) renders with a hatched **`? Unknown` stub** where long-window history or direct verification is absent — never `0` or calm green (`[Observed]`, `RFC9-27`).
4. **Switch to Import Clusters (`4`):** Deterministic Louvain communities cluster `commit.rs` right across the collector street from `engine.rs`, `journal.rs`, `hold_ops.rs`, and `graph.rs` (observed `use crate::*` edges), while `core/projection/src/projection.rs` sits in the adjacent projection cluster (`[Observed]`).
5. **Snap Home (`H`):** Instantly clears the analytical banner and restores Home Geography spatial memory and saved camera (`RFC9-10(c)`, `RFC9-11`).

### Failure & Edge States
- **Layout version bumped while away (`RFC9-13(a)`):** Refuses silent camera restore and discloses `stale-layout (v1 → v2)`.
- **Shallow clone / missing git history (`RFC9-33`):** Maturity view marks history `reduced-fidelity` or `? Unknown` with window disclosed.
- **Non-3D / Keyboard Equivalent:** In Table (`T`), pinning `commit.rs` freezes its row directly under the header; pressing `1 → 2 → 3 → 4 → H` re-groups and re-sorts rows to match the active view's declared columns without losing keyboard focus.

---

## Flow 3 — Live LLM-Driven Story Walkthrough ("Trace how a command commits & projects")

**Actor & Trigger:** Developer asks a coding agent: *"Show me how command submission reaches commit and read projection in ontological."* The agent emits a plain `file:line_number` chain via `POST /api/stories/shorthand` (`D16`, `RFC9-53`, `RFC9-54`) without needing to know Syzygy's capability IDs.

```mermaid
flowchart LR
  Agent["Coding Agent POSTs file:line chain"] --> SSE["Loopback Server pushes SSE story event"]
  SSE --> S1["1 engine.rs:567"]
  S1 -->|"Solid: Observed import"| S2["2 commit.rs:264"]
  S2 -->|"Solid: Observed import"| S3["3 journal.rs:238 / outbox.rs:348"]
  S3 -.->|"Dashed: Inferred (decoupled EventStream)"| S4["4 projection.rs:660"]
  S4 -.->|"Broken badge: Unresolved (912 > 838)"| S5["5 projection.rs:912"]
```

### Step-by-Step Experience
1. **Live Arrival (`RFC9-54`):** Browser receives the SSE event, opens the **Story** tab + bottom step transport (`[ / ]`), and enables **Story Spotlight** (non-story buildings dim to matte clay while preserving height silhouettes and Unknown hatching; zero truth/status/coordinates mutate).
2. **Steps `1 → 2 → 3` (Observed static import edges `[Observed]`):**
   - `1` `core/engine/src/engine.rs:567` (`Engine::submit`) → `2` `core/engine/src/commit.rs:264` (`Inner::commit`, calling `hold_ops.rs:984` and writing events/outbox) → `3` `core/engine/src/journal.rs:238` (`Event::write`) & `core/engine/src/outbox.rs:348` (`forward_events`).
   - Hops `1→2` and `2→3` draw as **solid elevated sky-bridges** (`● Observed static import`, never claimed as a runtime trace, `RFC9-33`).
3. **Hop `3 → 4` (Architectural decoupling caught honestly `[Observed]`):**
   - `4` `core/projection/src/projection.rs:660` (`Projection::project`). Because `core/engine` deliberately does **not** depend on `core/projection` (decoupled via `EventStream`/`Consumer`), Orrery renders hop `3→4` as a **dashed elevated arc** tagged **`Inferred (LLM-proposed · no static import edge)`** (`RFC9-30`, `RFC9-54`) and marks LLM step prose `Inferred`.
4. **Step `5` (Hallucinated out-of-range line `[Observed]`):**
   - Agent emits `core/projection/src/projection.rs:912`, but the file is **`838` lines** long in `cc3ff46`. Pressing `]` keeps Step 5 visibly pinned in the story rail with **`Unresolved (line 912 > 838 at cc3ff46)`** — never silently dropped or snapped to line `838` (`RFC9-53`, `RFC9-54`).

### Failure & Edge States
- **Snapshot mismatch (`VIS-7`):** If the agent edited uncommitted lines locally, the story header warns `Snapshot mismatch (agent revision vs cc3ff46)` and marks out-of-range/missing paths unresolved.
- **Secret-excluded coordinate (`SEC-5`, `RFC9-29`):** Step resolves to `Sealed (SEC-5 excluded)` with zero path/content preview.
- **Non-3D / Keyboard Equivalent:** In Table (`T`) + Story tab, `[`/`]` steps an ordered ARIA list reporting step number, `file:line_number`, resolved district, hop epistemic class (`Observed import` vs `Inferred`), and `Unresolved` reason.

---

## Flow 4 — End-of-Orchestration-Day Audit ("What did my agent fleet actually touch today?")

**Actor & Trigger:** Owner finishes the `2026-12-12` agent fleet run on `ontological` — where real commits `6a306aa` (`ont-49qm`: 50 files, `+3,913/-194`), `cc3ff46` (`ont-t1di`: 25 files, `+1,195/-61`), and `3cac93c` (`ont-daai.3`: 16 files, `+1,798/-1,090`) landed (`[Observed]`) — and wants an evidence-linked account without reading `>6,000` lines of raw diffs (`v1.md` V1 Fleet account).

```mermaid
flowchart LR
  Churn["Open Code Maturity / 24h Churn (3) + Work Overlay"] --> Hot["Spot hot pockets: C06/C07 projection & C23 composition"]
  Hot --> Inspect["Inspect ont-49qm: closed work state + merged / reconciliation-pending"]
  Inspect --> Verify["Toggle Home Verification lens: C07 & C23 remain Unknown (unbuilt)"]
  Verify --> Jump["Jump to diff anchors + linked openspec/specs/"]
```

### Step-by-Step Experience
1. **Open Maturity / 24h Churn (`3`) + Work Overlay (`RFC9-32`):** Two hot pockets stand out immediately instead of a flat diff: `C06/C07` (`core/projection/src/{history,incoming,provenance,projection}.rs`) and `C23` (`core/engine/src/composition.rs`).
2. **Honest work-vs-verification separation (`vision.md`, `RFC9-32`):** Selecting `ont-49qm` renders **both** mandatory work-state fields distinctly:
   - *Normalized work state:* `closed` (scaffolding absent — **never turns the district green**).
   - *`RFC2-18` chain state:* `merged` + **`reconciliation-pending`** (distinct from `reconciled@E` and `unsatisfied`).
3. **Check Verification Lens on Home (`1`):** `C07 provenance` and `C23 package-composition` still carry `? Unknown` / `openspec/unbuilt` markers (`[Observed]`), surfacing unverified targets without diff-diving.
4. **Evidence jump (`/`):** Owner jumps straight to `core/projection/src/provenance.rs:1` and `core/engine/src/composition.rs:1` to inspect linked `ontological` OpenSpec capabilities (`provenance`, `package-composition`) and test linkage (`VIS-7`).

### Failure & Edge States
- **Work-tracker adapter unavailable (`RFC9-32`):** Renders explicit state-local absence value rather than folding into `Unknown` or `"scaffolding absent"`.
- **Active filter hides untouched districts (`RFC9-13`):** Persistent context strip states `Hidden by filter: N districts`; Unmapped District never hides (`RFC9-44`).
- **Non-3D / Keyboard Equivalent:** Table (`T`) filtered to `Changed in 24h` exposes dedicated columns for `Normalized Work State`, `Chain State (RFC2-18)`, `Verification Epistemic Tuple`, and `Spec/Evidence Links` with 1:1 count parity (`RFC9-46`).

---

## Flow 5 — Keyboard-Only / Screen-Reader / Precision Tabular Audit (`RFC9-46`, `RFC9-48`)

**Actor & Trigger:** Keyboard-only power user or screen-reader auditor performing Flows 2 and 3 end-to-end with **zero pointer input and zero 3D viewport dependency** (`[Inferred]`; live screen-reader timings `[Unknown]` until manually tested).

```mermaid
flowchart LR
  Skip["Tab: Skip to main content -> T (Tabular Surface)"] --> Jump["/ core/engine/src/commit.rs:264 -> Focus row + Inspector"]
  Jump --> Pin["P (Pin row 1) -> 2, 3, 4, H (Swap view columns & legend)"]
  Pin --> Story["S (Story tab) -> ] step 1..5 (Observed / Inferred / Unresolved)"]
```

### Step-by-Step Experience
1. **Enter Tabular Surface (`Tab` → `T`):** `aria-live="polite"` announces `"Tabular view active. Home Geography, snapshot cc3ff46, 25 declared capabilities, 1 unmapped district."`
2. **Coordinate jump (`/`):** Typing `core/engine/src/commit.rs:264` + `Enter` focuses the row (`--focus #b98eff` 3px outline) and opens the Inspector with the full textual epistemic tuple, `RFC9-21` shared-component disclosure, and `Explain encoding` (`RFC9-3`).
3. **Topology audit (`P`, `2 → 3 → 4 → H`):** Pinning freezes `commit.rs` directly under the sticky header. Each view key announces the active analytical plane, swaps metric columns to match the registry-generated legend, and surfaces identical `RFC9-46` aggregates and partitioned `RFC9-15(b)(4)` backlog (`refresh-clearable` vs `structurally unhonorable`).
4. **Story audit (`S`, `[`/`]`):** Steps cleanly through all 5 steps of Flow 3, reading exact coordinates, hop types (`Observed import` vs `Inferred`), and the `Unresolved (line 912 > 838)` error. Under `prefers-reduced-motion: reduce`, every transition snaps in `0ms` (`RFC9-48`, `RFC9-50`).

### Failure & Edge States
- **Focus trap guard:** `Tab` skips hidden 3D canvas internals while Tabular mode is active; `Esc` returns focus to the triggering table row.
- **3D/Table parity gate (`RFC9-46`, `RFC9-47`):** Both surfaces consume the exact same `CityProjection` and `RenderedStory` structures from `@syzygy/orrery-core` — drift is structurally prevented and release-gated.
