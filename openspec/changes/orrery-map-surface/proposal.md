# Orrery Map Surface (`orrery-map-surface`)

> **Specification baseline:** Doctrine Amendments **D17** (`d9df99742`, 2026-12-15) and **D18/D19** (`a6aa4df82`, 2026-12-16), extended **RFC 0009** (`RFC9-1..RFC9-57`), **RFC 0005** (`A-523`), and **Craft & Care** (`CC-PERF-1..3`, `CC-VIZ-1..5`, `CC-SEC-1..5`, `CC-SPEC-1..11`, `CC-IMPACT-1..6`).
> **Granularity (`CC-SPEC-1`, `SDR-37`):** One coherent capability — Syzygy's spatial map surface (`map/`), turning a codebase and optional non-code resources into a deterministic, plain-labeled, grid-like 3D/2D city twin across space, commit history, and speculative futures with LLM-native `file:line_number` interaction and co-equal non-3D/machine parity.

## Why

The shipped Three-Surface POC (`POC-REQ-050..053`) proves only a static directory-plus-mapping sketch without multi-topology quantitative views, deterministic capability-mapping rule packages, `file:line_number` source-grounded LLM stories, speculative work overlays, or full-resolution historical diffing. Meanwhile, `RFC-0009` (`RFC9-52`) forbids scheduling production user-observable Orrery work solely from RFC prose until every observable consequence maps to testable OpenSpec requirements or reviewed N/A judgments.

`[Observed]` Interactive POC iterations on the proving-ground repository `ontological` (`cc3ff46` → `2c6711f`, `692` commits, `254` code files, `30` declared capabilities, `98.0%` deterministically classified at `0` LLM tokens/commit) validated the core model in `packages/orrery-core/` and `apps/orrery-study/` and drove owner-adopted Doctrine Amendment **D17**. This change translates `RFC9-1..RFC9-57` and D17 into falsifiable `WHEN/THEN` behavioral requirements ready to govern production V0/V1 implementation.

## Funnel Summary (Gates 0–6)

- **Size:** Large (new full-surface capability binding `RFC9-1..57`, human 3D/2D UI + machine/MCP endpoints, and cross-surface `RFC-0006` parity).
- **Baseline:** `b096bf57d0b0773d2a714b125f3c30d848888e41` (`D17` + `D18/D19` + `A-523`).
- **G0 Cost / Offset (`EXECUTABLE_SHAPE=OVERGROWN`):** `orrery-map-surface` **supersedes and replaces** `POC-REQ-050..053` for Orrery's V0/V1 surface once production implementation cuts over, and graduates the exploratory standalone study (`apps/orrery-study/`) into governed `@syzygy/orrery-core` + shared-kernel surface code (`@syzygy/http-host` parameterized per generated codebase instance via `orrery serve <instanceDir>` — zero parallel second Orrery daemon or duplicate truth store).
- **G1 Motif:** Humans and LLMs need one truthful, navigable spatial projection of a repository across architecture, history, and proposed changes — generated as a dedicated per-codebase live service (`orrery-<slug>`), rendered as an engaging data-backed 3D low-poly city diorama with one-click Pure Data / Schematic Mode, readable at a glance in plain literal engineering terms, addressable by `file:line_number` without knowing internal capability IDs, and backed 1:1 by non-3D/machine views.
- **G2 Doctrine:** Aligned — serves `VIS-1..7`, `SEC-1..5`, `vision.md` (D15–D17), `architecture.md` (D1, D16), `v1.md` (D16–D17, D19), `trust-and-evidence.md`, and `security.md` (D18–D19; D18's screened-PNG exception applies only to offline comprehension benchmarks in `apps/orrery-study/`, aligned with `REQ-017`'s zero-CDN offline bundling). No doctrine conflict; no VIS-4 owner-class boundary weakened.
- **G3 Topology:** Pure deterministic projection & validation core in `packages/orrery-core/` consuming shared kernel observations/drawer facts (`packages/cap1-core/`, `packages/support/`); human 3D/2D/tabular UI and loopback/tailnet HTTP+SSE+MCP surface adapters in Syzygy's app composition root (`apps/`); governed registries/baselines/rules under `.syzygy/map/**`, rebuildable geometry in `.syzygy/cache/`, personal view state in `.syzygy/local/`.
- **G4 Design:** [design.md](design.md) specifies the UX walkthrough (`th-design` `design-bar`), kernel/surface integration seam, HTTP/SSE/MCP contracts (`RFC9-53..57`), layout baseline & classifier-rule schemas, `VIS-6` storage split, and `POC-REQ-050..053` disposition.
- **G5 Spec:** [specs/orrery-map-surface/spec.md](specs/orrery-map-surface/spec.md) (`17` requirements `REQ-orrery-map-surface-001..017`: `16` `v1-mandatory` V0 requirements + `1` `post-v1` V1/Factory requirement), [CAPABILITY-COVERAGE.md](CAPABILITY-COVERAGE.md) (`CC-SPEC-11`), [CONTRACT-COVERAGE.md](CONTRACT-COVERAGE.md) (`RFC9-52` / `CC-SPEC-8`, all `66/66` `RFC-0009` clauses), and generated [GOVERNING-DEPENDENCIES.md](GOVERNING-DEPENDENCIES.md) (`CC-IMPACT-1`).
- **G6 Bar:** [tasks.md](tasks.md) imports `CC-PERF-1..3`, `CC-VIZ-1..5`, `CC-BAR-4..5`, `CC-SEC-1..5`, `CC-TEST-3`, and `RFC9-45`/`RFC9-47` release gates into acceptance criteria and verification milestones.

## What Changes

### New Capabilities

- `orrery-map-surface`: deterministic, plain-labeled, grid-like 3D/2D spatial map surface (`map/`) with capability-anchored home geography, multi-topology analytical planes, fail-closed channel registry, source-grounded `file:line_number` LLM story backend, deterministic capability-mapping rule packages (`>= 90%` configurable default bar), typed speculative work estimation overlays (hollow wireframes), full-resolution commit history with deterministic milestone chapters, grid continuity, and `A → B` visual diff, per-codebase generated live-service bundles (`orrery init/refresh/serve` for `orrery-<slug>`), offline-bundled interactive 3D low-poly city diorama with Strict Data-Backed Delight living cues and one-click Pure Data / Schematic Mode, and co-equal non-3D/machine parity.

### Modified Capabilities

None in this change. `POC-REQ-050..053` in [`three-surface-poc-experience`](../../specs/three-surface-poc-experience/spec.md) stay intact for the shipped non-release POC until production Orrery cuts over (see [design.md](design.md#predecessor-disposition-poc-req-050053)).

## Explicit Non-Goals (`CC-SPEC-5`)

- **NG-1 — No rendering engine or layout algorithm lock-in (`RFC9-2`, `CC-SPEC-7`):** This specification binds observable semantics, visual-role distinctions, and determinism — never WebGL2 vs Canvas 2D, concrete hex hues, or specific packing algorithms.
- **NG-2 — No estimator heuristics (`RFC9-56`):** Orrery binds the typed estimation interface and hollow-outline rendering contract, not how an LLM or tool computes effort or file-size estimates.
- **NG-3 — No ad-hoc per-commit LLM capability classification (`RFC9-5`, `RFC9-55`):** Authoritative code-to-capability mapping runs deterministically; LLMs may draft candidate rules or emit `Inferred` annotations, never anchor home placement.
- **NG-4 — No execution of observed code, tests, or linters by the daemon (`SEC-3`, `RFC9-33`, `RFC9-57`):** All V0 and V1 Orrery observations read VCS/artifacts deterministically without executing observed repositories.
- **NG-5 — No code writes or autonomous work dispatch (`VIS-5`, `RFC9-32`):** Orrery never writes implementation code, mutates work-scheduler Execution state, or dispatches workers.
- **NG-6 — No network exposure beyond localhost/tailnet or multi-user sharing (`SEC-1`, `VIS-4` Owner-Class 4):** Access stays local-first with owner-tailnet TLS/auth only.
- **NG-7 — No V1 gap objects or post-V1 convergence certificates (`v1.md`, `RFC9-39`):** V0 renders intended-and-absent as marked expandable vacancies; navigable gap objects and certificates belong to V1/post-V1.
- **NG-8 — No live agent-fleet telemetry streaming (`vision.md`, `RFC9-37`):** Live fleet streaming waits on its own sequenced roadmap mandate and `SEC-3` captured-trace profiles.
- **NG-9 — No fourth `RFC6-24` scenario context:** Neither `A → B` timepoint comparison nor `RFC9-56` speculative overlays mint a fourth context beyond `base`, `proposed`, and `historical`.
- **NG-10 — No release authorization (`RFC9-45`, `VIS-4` Owner-Class 4):** Passing specification checks or walkthrough gates never by itself authorizes a Syzygy release.

## Explicit Unknowns (`CC-SPEC-5`) & Open Shape Decisions (`CC-SPEC-6`)

- **U-1 — Proving-ground comprehension walkthrough outcome (`RFC9-45`):** `[Unknown]` Whether a real owner walkthrough on `ontological` (and an undeclared/90%-Unknown repository) yields zero false beliefs; settled by executing the recorded walkthrough in [tasks.md](tasks.md).
- **U-2 — Portfolio-scale (`10,000+` files) concrete responsiveness budgets (`RFC9-49`):** `[Unknown]` Measured frame/layout latency bounds across target hardware (e.g. `butlers` scale); settled by retained measurement artifacts (`CC-PERF-3`) before V0 release declaration.
- **U-3 — Workspace-scope governance store path (`RFC9-8(a)`):** `[Unknown]` Concrete repository/directory home for workspace-level portfolio layout registries; per `RFC9-8(a)`, portfolio re-lay fails closed until that store is adopted.
- **U-4 — Open shape item `q2` (`RFC9-20`):** Not silently selected (`CC-SPEC-6`). `REQ-orrery-map-surface-003` implements `RFC9-20`'s current binding position (`placement-undeclared` aggregation in the shared-infrastructure district rather than minted sticky homes), revisable if `q2` is ruled otherwise.
- **U-5 — Open shape item `RFC1-7` / `RFC1-26` profile-relation gate:** Not silently selected (`CC-SPEC-6`). `REQ-orrery-map-surface-001` and `REQ-orrery-map-surface-005` fail closed on unregistered profile relations per `RFC9-9` and `RFC9-26`.
- **U-6 — Owner release policy for comprehension walkthroughs (`RFC9-45`, `VIS-4` Owner-Class 4):** Not selected by this spec (`CC-SPEC-6`). Per `RFC9-45`, absent an owner-decided release policy, every release milestone requires an owner-judged lawful pass.
