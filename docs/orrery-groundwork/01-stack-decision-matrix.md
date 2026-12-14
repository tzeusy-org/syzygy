# Orrery Technology Stack Decision Matrix

> **Status:** Groundwork decision synthesis (not adopted authority). Consolidates findings across [V1–V6](./README.md) calibrated against `/home/orca/orca/projects/ontological/ontological` (`1,098` files), `syzygy` (`2,094` files), and `butlers` (`10,188` files) `[Observed]`.

## 1. Recommended Phased Stack Summary

| Layer | V0 POC (Shipped in `apps/orrery-study/`) | V1 Production (Integrated Syzygy Surface) | Rejected Options & Why |
|---|---|---|---|
| **Ingestion & VCS (`V1`)** | `isolatedGit` (`ls-tree -r -z -l`, `cat-file --batch`, `git log -m --first-parent --no-renames -z --numstat`), manifest + regex extractors (`Rust`/`TS`/`Python`/`MD`/`RDF`), `SEC-5` fail-closed screening (`<1.5s` on `ontological`) `[Observed]`/`[Inferred]` | Tier 0 + **Tier 1 `web-tree-sitter` (WASM)** pinned grammars (`Observed` symbol spans + syntactic calls, `~1.5s`) + opt-in **Tier 2 sandboxed SCIP** (`Inferred` type-resolved calls) `[Inferred]` | Running `cargo` / `rust-analyzer` build scripts unsandboxed (`SEC-3` violation — `ontological` has host-spawning `build.rs` `[Observed]`); omitting `--no-renames` (falsely zeroes 132/1,098 `ontological` files `[Observed]`). |
| **3D Renderer (`V2`)** | **Zero-Dependency Custom 3D Projection on High-DPI Canvas 2D** (`~20 KB` JS, zero npm deps, offline `file://` `<2 MiB`, 100% deterministic in Chrome 120 `--headless=new --disable-gpu`, crisp HiDPI 45° Unknown hatching) `[Inferred]` | **Vanilla TypeScript Three.js (WebGL2 `InstancedMesh`)** served as cached static ES module for 10,000+ buildings (`butlers`) + **on-demand rendering (`RFC9-50`)** + automatic V0 Canvas 2D fallback `[Inferred]` | **WebGPU** (broken on Linux `--disable-gpu`); **deck.gl / MapLibre** (1.5–3 MB geo mismatch); **SVG / CSS 3D** (DOM collapse >500 nodes); **React Three Fiber** (adds React + reconciler to a zero-runtime-dep vanilla TS repo). |
| **Layout Engine (`V3`)** | Pure isomorphic [@syzygy/orrery-core](../../packages/orrery-core/src/index.ts): baseline-pinned variable-footprint Home packing + outer-frontier annex overflow + rectangular-contact adjacency + dry-run backlog oracle + **Deterministic Louvain** (`dependency-cluster`) + distinct concentric/corridor/crate morphologies `[Inferred]` | Same engine upgraded with a governed layout-baseline JSON schema under `.syzygy/map/`, spectral quotient macro-placer, `RFC9-42/43` district-aggregate LOD blocks, and automated `RFC9-16(d)` layout-equivalence harness `[Inferred]` | Uniform super-grid pitch (wastes 50.7–93.5% area and violates `RFC9-15` on growth `[Observed]`); BFS connected components (collapses 98/102 `ontological` Rust files into 1 cluster `[Observed]`); force-directed hairballs (violates grid vision). |
| **LLM Story Backend (`V4`)** | Loopback-only (`127.0.0.1`) Node HTTP + **SSE (`GET /api/events`)** + `POST /api/stories` (JSON) + `POST /api/stories/shorthand` (`text/plain`) + `GET /api/resolve?ref=file:line` + standalone offline HTML bundle `[Inferred]` | Extend [@syzygy/http-host](../../packages/http-host/src/server.ts) with SSE + bounded `POST` + `RFC5-4` anti-CSRF + `RFC5-5/6` scoped Bearer auth + `syzygy orrery story` CLI + thin `@syzygy/orrery-mcp` stdio/HTTP adapter `[Inferred]` | **WebSockets** (CSWSH risk + extra `ws` dep for 1-way push); **File-drop polling** (no synchronous LLM resolution feedback, breaks `RFC5-5` attribution); anonymous unauthenticated loopback POST in daemon mode. |
| **Epistemic & Cross-Surface Kernel (`V5`)** | Canonical `RFC2-24` `UnknownReason` codes, non-green Structural Maturity ramp (cobalt/slate → ochre; green reserved strictly for `gate-backed` verification), `asOfInstant` determinism, co-equal Tabular view (`RFC9-46`), Vault Parcel collapse (`RFC9-42/43`) `[Inferred]` | Import `ExplanationFactSet` (`WHY_THIS_ANSWER`) & vocabularies directly from [@syzygy/cap1-core](../../packages/cap1-core/src/drawer.ts); bidirectional `RFC6-8/12` deep links to Polaris (`#L` citations) & Trajectory (`RFC9-32` two-field scaffolding overlay); `RFC9-39..41` scenario planes `[Inferred]` | Painting static test-pairing green (`VIS-2`/`selfObservation` violation `[Observed]`); embedding unsalted `excludedPathDigests` in browser JSON (`RFC9-29` dictionary probe leak `[Observed]`); shipping un-adopted in-code headers as silent Home anchors on observed-only repos (`VIS-6`). |

---

## 2. Side-by-Side Option Trade-Offs (Key Forks for Review)

### Fork A — 3D Rendering Engine (V0 vs V1)
| Option | Zero Runtime Deps | Headless Chrome `--disable-gpu` | 500 bldgs (`ontological`) | 10,000 bldgs (`butlers`) | Offline `<2 MiB` |
|---|---|---|---|---|---|
| **Canvas 2D Custom 3D (V0 Rec.)** | Yes (`~20 KB`) | **100% deterministic** | Smooth (`~3–6ms` on-demand) `[Inferred]` | Uses declared District LOD (`RFC9-49`) `[Inferred]` | **Yes** |
| **Vanilla Three.js WebGL2 (V1 Rec.)** | No (`~170 KB` gz) | SwiftShader (slower, occasional flakes) | 60 FPS `[Inferred]` | **60 FPS** (`InstancedMesh`) `[Inferred]` | Static ES module |
| **WebGPU / deck.gl / SVG** | Mixed | Poor / Broken (WebGPU) | Mixed | Poor (SVG) / Heavy (deck.gl) | No (deck.gl) |

### Fork B — Static Analysis Depth
| Option | `ontological` Time | `SEC-3` Zero-Exec | Enclosing Symbol & Call Verification | New Deps |
|---|---|---|---|---|
| **Tier 0: Git + Regex/Manifest (V0 Rec.)** | `<1.5s` `[Observed]`/`[Inferred]` | **100% `Observed`** | File-level imports only (call hops stay split `Observed import / Inferred call`) | Zero |
| **Tier 1: `web-tree-sitter` WASM (V1 Rec.)** | `~1.5s` `[Inferred]` | **100% `Observed`** (WASM) | Exact `fn`/`struct`/`class` spans + syntactic `observed-call` | WASM runtime + pinned grammars |
| **Tier 2: Sandboxed SCIP (V1 Opt-In)** | `5–30s+` `[Inferred]` | Sandboxed only (`Inferred`) | Full type/trait-resolved call graph | External indexers |

### Fork C — Aesthetic Polarity (V2 vs V6 — Taste Decision)
- **Daylight Architectural Maquette (V2 Rec.):** Warm drafting ground (`#f2efe9`), sunlit 3-face prisms, constant-chroma OKLCH blocks, razor-sharp 45° hatched slate Unknown stubs, effortless contrast for elevated story sky-bridges; avoids dark neon cyberpunk spectacle (`CC-VIZ-2`).
- **Dark Syzygy Shell Parity (V6 Rec.):** Aligns directly with [design-tokens.ts](../../apps/three-surface-poc/src/design-tokens.ts) (`--void #071012`, `--panel #0c181b`, `--focus #b98eff`) so Polaris, Trajectory, and Orrery share one unified dark chrome.
- **V0 POC Strategy:** Ship **Daylight Architectural Maquette** as the clean default *with* a one-click **Dark Blueprint** theme toggle (both enforcing OKLCH constant-chroma `RFC9-25` and ≥4.5:1 label contrast) so the owner can inspect both live on `ontological` before picking one default for V1.

---

## 3. Consolidated Decisions Ready for Review

### Owner-Class Decisions (Owner Alone Decides under `VIS-4` / D10)
1. **[Owner-Class 2 — Secrets (`SEC-5`)] Code-Aware Secret Policy (`V1`):** Refine `credential-assignment` regex for source code so idiomatic Rust/TS identifiers (`token = last_token`, `token: optional` — 9 false positives in `ontological` `[Observed]`) are not falsely sealed, and decide whether NUL-bearing W3C conformance fixtures may register as metadata-only `unparsed-fixture` vaults.
2. **[Owner-Class 2 — Secrets (`SEC-5` / `RFC9-29`)] Content-Classified Resolution Refusal (`V4`):** Should `resolveSourceCoordinate` return explicit `secret-excluded` (literal `RFC9-53`) or opaque `unavailable (absent or sealed)` for non-filename content secrets to close the online presence oracle?
3. **[Owner-Class 4 — Release (`RFC9-45`)] Comprehension Walkthrough Gate (`V5`):** Confirm exempting `apps/orrery-study` experiments from owner-judged walkthroughs while requiring one on integrated V0 using `ontological` + self-observed `syzygy`.
4. **[Owner-Class 4 — Exposure (`SEC-1`)] Network Boundary (`V4`):** Confirm keeping Orrery's story HTTP/SSE backend strictly loopback / `tailscale serve` only.

### Product & Craft Choices (Agent-Adoptable via `AGENT-ADOPTIONS.md`, Worth Owner Taste Check)
5. **Theme Default (`V2`/`V6`):** Daylight Architectural Maquette vs. Dark Syzygy Shell (`design-tokens.ts`) vs. paired toggle.
6. **Non-Green Structural Maturity Ramp (`V5`):** Reserve green strictly for `gate-backed` verification claims (suppressed under `selfObservation`); use cobalt/slate → ochre for static test linkage + churn.
7. **In-Code Spec Citations (`V5`):** Allow opt-in deterministic header extraction (`//! (openspec/specs/...)`) as supplemental Home anchors on onboarded repos, or keep strictly as annotation tethers until declared in `.syzygy/map/`.
8. **Baseline Append Ledger & Adjacency Predicate (`V3`):** Adopt a monotonic layout-baseline JSON ledger under `.syzygy/map/` + rectangular-contact-across-arterial (`orrery-grid-v2`) + fixed LOC tiers (`900+`, `400–899`, `120–399`, `<120`).
9. **Mobile Default & Topology Morph (`V6`):** Open `≤480px` viewports in Tabular/District List by default with 1-tap `3D`; use brief (`420ms`, `0ms` reduced motion) labelled morph vs. instant swap.
