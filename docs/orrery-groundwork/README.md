# Orrery Groundwork Research Base

> **Status:** Decision-ready groundwork research and POC study (not adopted governance authority; [vision.md](../../.syzygy/governance/doctrine/vision.md) `D15`/`D16` and [RFC-0009](../../.syzygy/governance/contracts/rfcs/RFC-0009-orrery-spatial-and-visual-contract.md) govern).  
> **Empirical Proving Target (`[Observed]`):** `/home/orca/orca/projects/ontological/ontological` at `HEAD` `cc3ff462ac90` (`1,098` git-tracked entries, `102` core Rust source modules across `8` crates, `191–192` integration test files, `25` `openspec/specs/` capabilities, `8` domain `.ttl` ontologies, `431` W3C conformance fixtures).

## Executive Summary

Nine independent vertical explorations (`V1`–`V9`) evaluated technical feasibility, empirical challenges on a real multi-crate Rust+OpenSpec repository (`ontological`), creative breakthroughs, and stack options for Orrery's *Cities: Skylines* multi-topology 3D codebase city and `file:line_number` LLM story backend:

- **Ingestion (`V1`):** Zero-execution, working-tree-free Git batch reads take **137 ms** (blobs) + **557 ms** (`--no-renames` history) on `ontological` `[Observed]`. Collapsing bulk fixture corpora (`×431`) into expandable **Vault Parcels** while promoting `openspec/specs/` and domain `.ttl` ontologies to **Civic Annexes** keeps cities legible without hiding truth.
- **3D Rendering (`V2`):** Ship **V0 POC** on a zero-dependency custom 3D projection over High-DPI Canvas 2D (`~20 KB`, offline `<2 MiB`, 100% deterministic in headless Chrome `--disable-gpu`); graduate **V1 Production** to Vanilla TypeScript **Three.js WebGL2 (`InstancedMesh`)** for `10,000+` buildings (`butlers`) with automatic Canvas 2D fallback and OKLCH constant-chroma freshness rules (`RFC9-25`).
- **Multi-Topology Layout (`V3`):** Replace uniform super-grid pitch (50–93% dead space, append-shift bugs) and naive BFS clustering (collapses 98/102 `ontological` Rust files into 1 cluster) with **baseline-pinned variable-footprint packing + outer-frontier annex overflow**, **rectangular-contact adjacency + dry-run backlog oracle**, **Deterministic Louvain** (`10` clean clusters, `Q = 0.354` `[Observed]`), and distinct urban morphologies per analytical plane.
- **LLM Story Backend (`V4`):** One loopback HTTP + **SSE** core accepting zero-friction `text/plain` `file:line_number` shorthand and minimal JSON (fronted by CLI + MCP in V1), with 4-tier edge verification (`observed-call` / split `observed-file-import` / `same-file-jump` / `inferred` / `unresolved-endpoint`), DAG support, and server-side salted secret checks.
- **Epistemic Integrity (`V5`):** Reserve green strictly for `gate-backed` verification (non-green cobalt→ochre Structural Maturity ramp), use canonical `RFC2-24` `UnknownReason` codes, enforce `asOfInstant` determinism, and integrate cleanly with [@syzygy/cap1-core](../../packages/cap1-core/src/drawer.ts), Polaris, and Trajectory.
- **UX & Flows (`V6`):** Low-chrome workspace with persistent analytical-plane banner (`RFC9-11`), single-key accelerators (`1–5`, `H`, `T`, `/`, `P`, `F`, `[`/`]`), co-equal accessible Tabular view (`RFC9-46`), and **5 concrete end-to-end UX flows** grounded in real `ontological` files and commits.
- **Smart Coverage Heuristics (`V7`):** Replaces misleading line-coverage percentages (Rust `?` alone is **25.6%** of all `ontological` decision points, hitting **81.0%** in `arguments.rs`; `76/314` `v1-mandatory` `REQ-*` lack test citations `[Observed]`) with a policy-declared **Structural Risk Exposure** ($E(m)$) × **Suite-Aware Assertion & Test-Diversity** model, paired with a strict non-green zero-exec proxy → `gate-backed` executed branch/MC/DC provenance ladder.
- **Deterministic Code Quality Signals (`V8`):** Replaces opaque letter grades ("A/B/C") with four zero-LLM, `file:line_number`-anchored signal families — **Hygiene/Safety Escapes** (`39` `// SAFETY:` comments, `4` `.unwrap()`, `21` `#[allow]`), **Structural Bloat**, **Static SCCs + Hidden Temporal Co-Change** (`parts.rs` ↔ `run.rs` co-change `13×` with zero static import), and **Opt-In SARIF 2.1.0 Receipts** — keeping LLMs strictly in `Inferred` on-demand `RFC9-54` Story Overlays.
- **Branch & Cognitive Complexity (`V9`):** Empirically proves McCabe `SumCyc` collapses into LOC (`ρ = +0.944`), whereas **Max-Function Cognitive Complexity** (`MaxCog`) produces a radically different city (`core/mapper` overtakes `core/engine` despite `36%` fewer lines; 287-LOC `composition.rs` towers `4.2×` over 923-LOC `sqlitestore/src/records.rs` `[Observed]`), extracted zero-exec in `14–55 ms` (Tier 0) or `web-tree-sitter` WASM (Tier 1) with explicit `include!` and `macro_rules!` visibility disclosures.

---

## Catalog of Verticals (`V1`–`V9`)

| ID | Vertical | Scope | Report |
|---|---|---|---|
| **V1** | Ingestion, Static Analysis & Epistemic Metrics | Zero-exec Git batching, `--no-renames` history, Tier 0/1/2 analysis, Vault Parcels & Civic Annexes, `SEC-5` code-aware screening | [v1-ingestion-and-metrics.md](verticals/v1-ingestion-and-metrics.md) |
| **V2** | 3D Rendering Stack, Urban Grammar & Performance | Canvas 2D 3D vs Three.js WebGL2 vs WebGPU/deck.gl/SVG, OKLCH constant-chroma `RFC9-25`, architectural silhouettes, `RFC9-49` LOD | [v2-rendering-and-aesthetics.md](verticals/v2-rendering-and-aesthetics.md) |
| **V3** | Multi-Topology Layout Engine & Spatial Stability | Append-stable variable-footprint Home packing, outer-frontier annexes, rectangular-contact backlog oracle, Louvain clustering, cross-view pin continuity | [v3-multi-topology-layout.md](verticals/v3-multi-topology-layout.md) |
| **V4** | `file:line_number` Resolution & LLM Story Backend | Zero-capability-ID shorthand/JSON/CLI/MCP protocol, loopback SSE live push, 4-tier edge verification, verified `ontological` call chains | [v4-llm-story-backend.md](verticals/v4-llm-story-backend.md) |
| **V5** | Epistemic Honesty, Capability Bridging & Integration | 4-tier capability mapping ladder, non-green Structural Maturity, `RFC2-24` alignment, Polaris/Trajectory deep-links, `RFC9-39..41` scenarios | [v5-epistemic-and-integration.md](verticals/v5-epistemic-and-integration.md) |
| **V6** | UX Ergonomics & Concrete User Flows | Desktop & mobile layout, keyboard grammar, anti-slop discipline, 5 concrete `ontological`-grounded walkthroughs | [v6-ux-and-flows.md](verticals/v6-ux-and-flows.md) |
| **V7** | Smart Coverage Heuristics & Verification Depth | Risk-exposure × suite-aware assertion & `REQ-*` verification depth, `?` error-path trap, non-green Tier 0/1 vs `gate-backed` Tier 2 ladder, 4-quadrant Blind-Spot Citadel | [v7-coverage-heuristics.md](verticals/v7-coverage-heuristics.md) |
| **V8** | Deterministic Code Quality Signals (Zero-LLM) | Decomposed hygiene/bloat/SCC/hidden-cochange/fn-body-clone/SARIF signals, empirical false-positive traps, strict `Inferred` LLM overlay boundary | [v8-code-quality.md](verticals/v8-code-quality.md) |
| **V9** | Branch & Cognitive Complexity | McCabe vs Sonar Cognitive vs Nesting vs `?` Density, `ρ = +0.944` LOC-collapse proof, `include!`/macro fidelity disclosures, `MaxCog × Commits` hotspot quadrants | [v9-branch-complexity.md](verticals/v9-branch-complexity.md) |

## Decision & Design Artifacts

- **Stack Comparison & Owner Review Checklist:** [01-stack-decision-matrix.md](01-stack-decision-matrix.md)
- **5 Concrete Proposed UX Flows (with Mermaid diagrams & non-3D equivalents):** [02-ux-flows.md](02-ux-flows.md)

## Core Proof-of-Concept Demo Site (`ontological`)

- **Shared Isomorphic Core:** [packages/orrery-core/](../../packages/orrery-core/package.json) (`@syzygy/orrery-core` — deterministic multi-topology layout engine, fail-closed `RFC9-26` channel registry, `RFC9-53` `file:line_number` resolver, `RFC9-54` story compiler).
- **Interactive Demo & Loopback LLM Story Server:** [apps/orrery-study/README.md](../../apps/orrery-study/README.md)
  - Standalone offline single-file city viewer: `apps/orrery-study/index.html` (pre-loaded with a read-only screened snapshot of `ontological@cc3ff46`, 14-day zero-LLM timelapse, 3 verified `file:line_number` stories, and embedded syntax-highlighted source excerpts).
  - Live loopback LLM story backend (`127.0.0.1`, `SEC-1`): `node apps/orrery-study/server.mjs` (accepts `POST /api/stories/shorthand`, `POST /api/stories`, `GET /api/resolve?ref=...`, `GET /api/source?path=...&line=...` screened per `SEC-5`, `POST /api/annotations`, and pushes live 3D highlights & annotations to open browsers over SSE `GET /api/events`).
