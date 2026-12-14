# Vertical 8 (V8): Deterministic Code Quality Signals (Zero-LLM Hot Path)

> **Status:** Groundwork research synthesis (not adopted authority; agent-facing decision input).  
> **Empirical proving repo (`[Observed]`):** `/home/orca/orca/projects/ontological/ontological` at `HEAD` `cc3ff462ac90` (`102` core Rust source modules across `8` crates, `58,009` physical lines, `2,209` functions, `513` first-parent commits; read-only per `SEC-4`).  
> **Governing context:** [vision.md](../../../.syzygy/governance/doctrine/vision.md) (`VIS-1`, `VIS-2`, `VIS-6`, `VIS-7`, `D15`, `D16`), [security.md](../../../.syzygy/governance/doctrine/security.md) (`SEC-3`), [trust-and-evidence.md](../../../.syzygy/governance/doctrine/trust-and-evidence.md), [RFC-0009 Module 2](../../../.syzygy/governance/contracts/rfcs/RFC-0009-orrery-spatial-and-visual-contract-module-2-channels-and-evidence.md) (`RFC9-25..33`).

## 1. Why Opaque Quality Scores Fail — and the Decomposed Alternative

`[Observed]` Syzygy doctrine structurally rejects black-box letter grades ("A/B/C") or scalar scores ("78/100"): `VIS-1` ranks observation determinism above simplified fiction, `VIS-2` forbids collapsing missing evidence into green or zero, `RFC9-3` requires every rendered encoding to explain itself from identified artifacts at selection, `RFC9-26` enforces one channel / one legended meaning, and `RFC9-33` bars undeclared risk heatmaps.

`[Inferred]` A composite score conflates incomparable units (`unsafe` vs LOC vs churn) and mixes **legitimate architectural surface** (e.g., `core/sqlitestore/src/db.rs` wrapping SQLite's C FFI with `21/21` `// SAFETY:` comments) with **accidental maintenance pressure** (an 843-line, 185-branch function in `core/engine/src/commit.rs`). Instead, decompose "code quality" into **four inspectable, deterministic signal families**, each anchored to exact `file:line_number` coordinates (`RFC9-53`):

1. **Hygiene & Safety Escapes:** Documented vs undocumented `unsafe`, `.unwrap()` / `.expect()` / `panic!`, `#[allow(...)]` lint suppressions, `TODO`/`FIXME`/`HACK` comments, and non-`mod` `pub` doc ratio.
2. **Structural Bloat:** Max production function LOC, control-flow nesting depth, non-`self` parameter count, branch complexity (cross-linked to `V9`), and function-body Type-2 near-clone overlap.
3. **Architectural & Temporal Coupling:** Static import cycles (Tarjan SCCs over deep-resolved `use` + `pub use`), fan-in × fan-out instability, and **hidden temporal co-change pairs** (files edited together repeatedly without a static import — shotgun surgery).
4. **Opt-In Linter SARIF Receipts:** Read-only ingestion of external CI/sandbox **SARIF 2.1.0** outputs (Clippy, ESLint, Ruff, Semgrep) bound to `snapshotRevision` — strictly outside daemon execution (`SEC-3`).

## 2. Zero-LLM Pipeline (Tier 0 → Tier 1 → Tier 2) & LLM Boundary

| Tier | Mechanism | Concrete Deterministic Signals | Honesty Guardrails (`VIS-2`, `SEC-3`, `RFC9-27`) |
|---|---|---|---|
| **Tier 0** (Zero-AST, Git + Bytes) | Token scan + `git log -m --first-parent --no-renames --numstat` (≤15 files/commit cap) | LOC, debt comments, churn, **hidden temporal co-change pairs**, Type-1 token shingles | Language-agnostic; caps bulk refactors (>15 files); stamps `first-parent-no-renames`; absent history → `Unknown`. |
| **Tier 1** (Read-Only AST / Lexer) | In-process Tree-sitter WASM or lexical scanner (`0` code exec) | Max fn LOC, nesting depth, params, branches, `#[cfg(test)]` split, `unsafe` + `// SAFETY:`, `.unwrap()`/`.expect()`, `#[allow(...)]`, `pub` doc ratio, import SCCs, **fn-body-only** Type-2 clones | Deterministic per `(snapshotRevision, parserVersion)`. Unparsed languages render `Unknown`, never `0`. |
| **Tier 2** (Opt-In SARIF) | Read-only **SARIF 2.1.0** receipt ingestion | External compiler/linter diagnostics mapped directly to `file:line_number` | Daemon never invokes `cargo clippy` or build tools (`SEC-3`). Absent/stale SARIF → `Unknown` (never "0 warnings"). |

**LLM Overlay Boundary (`[Observed]`):** Per `trust-and-evidence.md` and `RFC9-54`, LLMs NEVER compute quality metrics, heights, or colors. On demand, an LLM explains *why* a deterministic hotspot matters (e.g., walking `commit.rs:678 fn decide` or diagnosing why `parts.rs` ↔ `run.rs` co-change `13×`) by emitting a non-authoritative `file:line_number` Story Overlay visibly stamped **`Inferred`**.

## 3. Empirical Findings on `ontological` (`HEAD` `cc3ff46`)

`[Observed]` Measured across all `102` `core/*/src/**/*.rs` modules (`58,009` lines, `2,209` functions) with a brace-verified lexer (`0` balance errors, `960.5 ms` in Python), `513` first-parent commits (`562 ms`), and token-shingle near-clone scan (`879 ms` end-to-end), double-checked by a second independent regex sweep:

- **`unsafe` audit surface:** Workspace forbids `unsafe_code` (`core/Cargo.toml:11`); only **4** files opt in (`sqlitestore/src/{db,vfs,sys}.rs`, `teststore/src/counting.rs`), totaling `34` blocks, `34` `unsafe fn` defs, `5` `unsafe impl`s, `27` FFI fn-ptr types, and **`39` `// SAFETY:` comments** (`21/21` on `db.rs`).
- **Panic / lint / debt escapes:** **`4` `.unwrap()`** (all 4 in `core/projection/src/incoming.rs:39,40,61,62`), `246` `.expect()`, `8` `panic!` (7 in `teststore`, 1 in `sqlitestore`), `34` `unreachable!`, `0` `todo!`/`unimplemented!`, `0` `TODO`/`FIXME`/`HACK`/`XXX`, and **`21` `#[allow(...)]`** (`10` `clippy::too_many_arguments`, `8` `unsafe_code`, `2` `new_without_default`, `1` `type_complexity`).
- **Doc coverage:** `102/102` files carry `//!` module docs; `1,057/1,416` (`74.6%`) non-`mod` `pub` items are documented.
- **Static cycles (`616` deep-resolved `use` edges):** `0` crate-level cycles; **`7` file-level SCCs** led by a **13-file SCC** inside `core/engine/src/` and a **4-file SCC** (`activation, commit, engine, hold_ops`).
- **Hidden temporal co-change (zero static `use`/`mod` edge either way, ≤15 files/commit):** Top pairs are `engine/src/parts.rs` ↔ `runfile/src/run.rs` (**13×**, $J=0.39$, cross-crate), `engine/src/journal.rs` ↔ `engine/src/snapshot.rs` (**10×**), `engine/src/engine.rs` ↔ `runfile/src/file.rs` (**7×**, cross-crate), and `sqlitestore/src/lib.rs` ↔ `teststore/src/lib.rs` (**6×**, parallel `Store` impls).
- **Real near-clones surfaced (`879 ms`):** Duplicated 35-line `Table::*` array (`engine/src/load.rs:32-67` ⇔ `sqlitestore/src/lib.rs:61-96`, 142 exact tokens), duplicated `fs::read_dir` error loop (`mapper/src/corpus.rs:312-345` ⇔ `mapper/src/er_corpus.rs:182-213`, 164 normalized tokens), and `Publication::read` logic (`hold_api.rs:824-839` ⇔ `hold_ops.rs:936-950`).

### Empirical Top-5 Quality-Pressure Modules (Decomposed — No Scalar Grade)

| Module | LOC | Structural Bloat | Hygiene / Escapes | Coupling / Churn / Clones | Primary Inspectable Reason |
|---|---:|---|---|---|---|
| `core/engine/src/commit.rs` | 1,881 | **843 LOC**, 185 branches (`decide`), 7 params (`attempt_inner`) | 2 `#[allow(too_many_arguments)]`, 12 `.expect()` | 4-file SCC, FO=18, 15 commits, 6× hidden co-change w/ `snapshot.rs` | Monolithic decision engine + high fan-out cycle |
| `core/mapper/src/preparer.rs` | 1,358 | **834 LOC**, 145 branches, **depth 6** (`prepare_mapped_record_parts`) | 9 `.expect()`, 2 `unreachable!` | 2-file SCC w/ `revise.rs`, FO=14 | Deeply nested monolith + mutual cycle |
| `core/mapper/src/er_corpus.rs` | 1,771 | **826 LOC**, **204 branches** (`verify_case`), **depth 7** | 0 escapes | **25.4%** fn-body Type-2 clone overlap w/ `corpus.rs` | Highest branch count + clone divergence risk |
| `core/runfile/src/run.rs` | 1,431 | 191 LOC max fn | 7 `.expect()`, 3 `unreachable!` | **34 commits** (tied max, 3,655 churn lines), 3-file SCC, **5** hidden co-change partners (incl. `parts.rs` 13×) | Highest churn + cross-crate shotgun-surgery hub |
| `core/mapper/src/corpus.rs` | 2,278 | 490 LOC (`verify_branch_case`), **9 params** (`verify_work_decline`) | 1 `#[allow(too_many_arguments)]`, 1 `.expect()` | Largest file, FO=13, 11.6% fn-body clones w/ `er_corpus.rs` | Largest module + max params + clone twin |

## 4. 3D City Visual Encoding (`Height` / `Color` / `Proximity`)

`[Inferred]` Register an analytical **`code-quality`** plane (persistent non-dismissible banner per `RFC9-11`, 1:1 tabular parity per `RFC9-46`) plus an optional Home-Geography `maintenance-pressure` lens (`RFC9-12`):

- **Height (`height:max-fn-loc`, swappable 1-at-a-time per `RFC9-28`):** Log-scaled max production function LOC (with explicit view-bar switcher to `height:escape-count` or `height:hidden-cochange-degree`). Unparsed/non-code parcels render as 1.15u hatched `Unknown` stubs (`RFC9-27`).
- **Color (`color:pressure-class`, constant OKLCH chroma `C₀ ≈ 0.11`, non-green per `VIS-2` & `RFC9-25`):** Steel-Cobalt (`#3b73a3`, *Within declared Tier-0/1 bounds* — explicitly non-green), Amber (`#c28d38`, *Structural bloat*), Terracotta (`#bf5a46`, *Hygiene/safety escape*; audited `// SAFETY:` FFI gets a distinct *Audited FFI* plate), Plum (`#7b6aa1`, *SCC or hidden co-change pressure*), Ochre (`#a88346`, *Near-clone overlap*), and 45° Hatched Slate (`#6e747d`, *Unknown*).
- **Proximity (`proximity:pressure-and-cochange-grid`):** Orthogonal quarters separate Structural Bloat, Coupling & Cycle Core, Hygiene Escape Strip, Baseline Grid, Civic Docs/Tests, and Unknown Lot. Inside the Coupling Core, Reverse Cuthill-McKee ordering on `(SCC + hidden co-change weights)` places shotgun-surgery twins (`parts.rs` and `run.rs`) across the same collector street with selectable dashed temporal-coupling arcs.

## 5. Challenges, False-Positive Traps & V0/V1 Stack

- **Four Empirical False-Positive Traps Caught on `ontological` `[Observed]`:** (1) Counting `pub mod foo;` in `lib.rs` falsely drops `engine/src/lib.rs` doc coverage to `0/29` (exclude `pub mod` declarations when submodule files carry `//!`); (2) whole-file Type-2 shingling flags `lib.rs` at 80% duplication due to repeated `pub mod $ID;` lines (shingle **function bodies only**); (3) skipping `lib.rs` `pub use` resolution mislabels real imports as "hidden" co-changes; (4) uncapped git co-change lets 10 bulk commits (>15 files) pollute shotgun-surgery pairs.
- **Anti-Gaming & Carve-Outs `[Inferred]`:** Decomposed multi-channel views + temporal co-change expose Goodhart "function-splitting" refactors immediately; legitimate FFI modules support governed `dismissed-by-decision` annotations with expiry (`VIS-6`, `RFC9-24`) — never green and never silently erased.
- **V0 → V1 Stack `[Inferred]`:** **V0** ships Tier 0/1 fields on `OrrerySnapshotFile` + `git log --no-renames` (≤15-file cap) + `code-quality` view in `CHANNEL_REGISTRY` (`0` LLM, `0` code exec). **V1** adds multi-language Tree-sitter grammars, fn-body Rabin-Karp near-clones, opt-in read-only **SARIF 2.1.0** receipt ingestion, and on-demand `RFC9-54` LLM Story Overlays (`Inferred`).
- **Open Decisions `[Unknown]`:** (1) Threshold ownership (adopted `.syzygy` defaults vs un-thresholded continuous scales to preserve outward non-enforcement); (2) single raw Height channel in V0 vs declared composite in V1; (3) confirming CI-produced commit-bound SARIF as `Observed` while sandboxed agent-run SARIF remains `Inferred` (`SEC-3`); (4) placing test files in a dedicated Civic/Test district so test `.unwrap()` does not dilute production baselines.
