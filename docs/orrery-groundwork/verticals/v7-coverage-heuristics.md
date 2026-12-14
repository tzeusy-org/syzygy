# Vertical 7 (V7): Smart Coverage Heuristics & Verification Depth

> **Status:** Groundwork research synthesis (not adopted authority; agent-facing decision input).  
> **Empirical proving repo (`[Observed]`):** `/home/orca/orca/projects/ontological/ontological` at `HEAD` `cc3ff462ac90` (`102` core Rust source modules = `90` production + `12` `core/teststore` test-double modules; `192` integration test files; `27` shell component tests; `25` specs; `0` tracked executed coverage reports; read-only per `SEC-4`).  
> **Governing context:** [vision.md](../../../.syzygy/governance/doctrine/vision.md) (`VIS-1`, `VIS-2`, `D15`, `D16`), [security.md](../../../.syzygy/governance/doctrine/security.md) (`SEC-3`), [RFC-0002](../../../.syzygy/governance/contracts/rfcs/RFC-0002/rendering-vocabularies.md) (`RFC2-24/25`), [RFC-0004](../../../.syzygy/governance/contracts/rfcs/RFC-0004-observation-and-evidence.md) (`RFC4-13/22/24`), [RFC-0009 Module 2](../../../.syzygy/governance/contracts/rfcs/RFC-0009-orrery-spatial-and-visual-contract-module-2-channels-and-evidence.md) (`RFC9-25..33`, `RFC9-43`).

## 1. Why Naive Line-Coverage Percentage Fails

`[Inferred]` A single `"84% line coverage"` scalar fails triage and breaks `VIS-2` / `RFC9-27` in five ways:
1. **Equal-weight illusion:** A 1-line getter gets the same weight as an `unsafe` C-FFI hook or a 600-branch transactional loader.
2. **Error-path blindness (`[Observed]`):** On `ontological`, Rust's `?` early-return operator represents **`2,812 / 10,975` (`25.6%`)** of all static decision points — hitting **`81.0%`** (`136/168`) in `core/runfile/src/file/arguments.rs` and **`89.8%`** (`44/49`) in `core/projection/src/provenance/request.rs`. Happy-path runs paint those lines "100%" while leaving error handling untested.
3. **Executed ≠ verified:** A zero-assertion smoke test can execute 70% of lines without asserting a single invariant.
4. **Requirement disconnect (`[Observed]`):** On `ontological`, **`76 / 314` (`24.2%`)** `v1-mandatory` `REQ-*` IDs have zero test citations (`42` in `7` unbuilt specs + `34` inside `7` active built specs); `ontological` even hand-built closed branch verifiers (`190` + `72` branches) because line percentage was insufficient.
5. **Missing data collapsed to `0%`:** Unrun or `SEC-3`-blocked suites must render **`Unknown`** (`RFC9-27`), never `0%` red or stale green (`RFC2-11`).

## 2. Smart Coverage Heuristics (Decomposed, Policy-Declared, Zero-LLM)

Per `RFC9-33`, Risk composites must be policy-declared (never undeclared heatmaps) and every raw component stays inspectable in the co-equal table/drawer (`RFC9-46`) `[Observed]`/`[Inferred]`:

- **Structural Risk Exposure $E(m) \in [0, 1]$ (`Observed` — *"what breaks if this fails?"*):**
  $$E(m) = 0.40\,\hat{B}(m) + 0.25\,\hat{C}(m) + 0.20\,\hat{H}(m) + 0.15\,S(m)$$
  combining log-normalized branch + `?` complexity $\hat{B}$ (separating error-branch ratio), direct + transitive fan-in centrality $\hat{C}$, `--no-renames` git churn anchored to `asOfInstant` $\hat{H}$, and `unsafe`/spec criticality $S$ (excluding test-double crates).
- **Suite-Aware Effective Assertions & Diversity (`[Observed]`/`[Inferred]`):** On `ontological`, `6/168` test files with `#[test]` have `0` direct `assert*!` macros, yet `5` call suite assertion helpers (`check()`, `cases()`) and `1` is a dual-store `macro_rules!` template. Count $A_{\text{eff}}(t) = \text{assert*!} + \text{\#[should\_panic]} + \text{assertion-bearing suite helpers}$, and reward distinct test suites + `REQ-*` citations. When per-suite Tier 2 receipts exist, weight covered branch $b$ by $\alpha(b) = 1 - e^{-k_{\text{eff}}(b)}$ (discounting zero-assertion smoke hits to $\le 0.15$).
- **Residual Coverage Risk Gap:** $G(m) = E(m)\cdot(1 - V(m))$, evaluated strictly *within* one provenance tier — never blending static reachability with executed coverage into one blended percentage.

### Tiered Provenance Ladder (`VIS-2`, `SEC-3`, `RFC4-13`)

| Tier | Signal Source | Epistemic Label & Fidelity | Green-Eligible? |
|---|---|---|---|
| **Tier 0** (Zero-Exec) | Git + static `use`, `lib.rs` `pub use`, `CARGO_BIN_EXE_*` (`0.5×`), 2-hop reach (capped `0.30×`), suite-resolved assertions, `REQ-*` citations | `Observed` · `reduced-fidelity` (`derived-from-convention`, `RFC4-22/24`) | **Never** (`VIS-2`, `RFC9-32`) |
| **Tier 1** (Zero-Exec AST) | `web-tree-sitter` WASM symbol/branch spans & helper call resolution | `Observed` · `reduced-fidelity` (zero execution) | **Never** |
| **Tier 2a** (Ingested CI) | Read-only `llvm-cov` JSON (branch+MC/DC), V8/Istanbul JSON, LCOV `BRDA` pinned to exact commit SHA (`RFC2-11`) | **`Observed` · `gate-backed`** via `RFC4-13(a)` CI confirmation (Route 2) or scoped oracle policy (Route 3); unverified local file caps at `report-fact` | **Route 2/3 only** (suppressed on `selfObservation`) |
| **Tier 2b** (Sandboxed Run) | Sandboxed `cargo llvm-cov --branch` / `vitest --coverage` | **Agent session:** **`Inferred`** (hatched, `SEC-3`). **Profiled run:** see Open Decision #1. Blocked → **`Unknown` (`execution-blocked`, `RFC2-24 #12`)** | **Agent session: Never** |

## 3. Empirical Measurements on `ontological` (`HEAD` `cc3ff46`)

`[Observed]` Read-only sweep across `102` core Rust files (`90` prod + `12` `teststore`), `192` test files (`1,263` `#[test]`, `9,430` `assert*!`, median `6.0`/test), `27` shell tests, and `25` specs (`336` `REQ-*`, `314` `v1-mandatory`):

- **Zero inline tests (`0/102`):** Naive `use <crate>::<mod>` finds only `55/102` directly tested; resolving `134` `lib.rs` `pub use` re-exports + `CARGO_BIN_EXE_stage` lifts direct reach to **`83/102`** (`71/90` prod). Remaining `19/90` prod modules are private submodules with `0` direct imports, yet 2-hop reach covers `90/90` — proving naive transitive reachability masks private-module blind spots.
- **Private `unsafe` & test-double traps:** All `86/86` production `unsafe` items sit in private C-FFI modules (`sqlitestore/src/{vfs,sys,db}.rs`, `0` direct test imports on `db.rs`/`sys.rs`). Classifying `core/teststore` (`12` modules, imported by `106` external test files, `0` local tests) as test-support avoids `12` false "0%-tested" alerts.
- **`REQ-*` verification gaps:** `238/314` (`75.8%`) `v1-mandatory` REQs appear in Rust + shell tests; `76` untested REQs split into `42` across `7` unbuilt specs and `34` inside `7` active built specs (`bundle-activation` `8/19`, `graph-reads` `7/17`, `provenance` `6/19`, `rebuild-and-replay` `6/15`, `package-composition` `4/8`).

### Empirical Blind Spots vs. Well-Covered Core (`[Observed]` inputs, `[Inferred]` gap $G$)

| Role | Module (`core/...`) | LOC | Branches (`?`) | `unsafe` | Fan-in | Direct Tests (Suites) | Gap $G$ | Why Naive % Misses It |
|---|---|---:|---:|---:|---:|---:|---:|---|
| **Blind Spot** | `engine/src/load.rs` | 1,997 | 604 (`215`) | 0 | 1 | **0** (`0`) | **0.53** | Highest branch + `?` count; private lineage loader behind `engine.rs` |
| **Blind Spot** | `mapper/src/profile.rs` | 2,285 | 595 (`4`) | 0 | 4 | **1** (`1`) | **0.50** | Largest RML validator; 1 direct test, rest indirect via `check.rs` |
| **Blind Spot** | `engine/src/hold_ops.rs` | 1,093 | 199 (`77`) | 0 | 3 | **0** (`0`) | **0.49** | Atomic 11-table hold coordinator; private, 0 direct tests |
| **Blind Spot** | `stage/src/main.rs` | 654 | 151 (`38`) | 0 | 0 | **1** (`1` CLI) | **0.47** | High churn (`15c`); black-box `CARGO_BIN_EXE` only (`0` `use` links) |
| **Blind Spot** | `runfile/src/file/arguments.rs` | 499 | 168 (`136`) | 0 | 1 | **0** (`0`) | **0.44** | **81.0%** of branches are `?` error exits; `1` 2-hop test |
| **Blind Spot** | `sqlitestore/src/db.rs` | 381 | 49 (`12`) | **21** | 1 | **0** (`0`) | **0.38** | Private `unsafe` C-SQLite wrapper (`+vfs.rs` 38, `sys.rs` 27) |
| **Well-Covered** | `engine/src/json.rs` | 622 | 184 (`46`) | 0 | 51 | **129** (`35`) | **0.00** | `991` tests, `10,353` eff. assertions, `193` REQs |
| **Well-Covered** | `engine/src/store.rs` | 524 | 24 (`0`) | 0 | 36 | **96** (`24`) | **0.04** | `785` tests, `8,225` eff. assertions, dual Memory/SQLite contract |

## 4. 3D City Visual Encoding (`coverage-risk` Analytical Plane)

`[Inferred]` Register analytical plane **`coverage-risk`** (persistent `RFC9-11` banner naming active provenance tier + Return to Home `H`; 1:1 Tabular parity per `RFC9-46`):
- **Height (`height:coverage-exposure`):** Log-scaled **Structural Risk Exposure $E(m)$** so skyscrapers are always the modules where missing tests hurt most; unmeasured parcels render as `1.15u` hatched `Unknown` stubs (`RFC9-27`).
- **Color (`color:coverage-depth`, OKLCH constant chroma $C_0 \approx 0.11$, saturation reserved for freshness `RFC9-25`):**
  - **Tier 0/1 (Zero-Exec Proxy — strictly non-green):** Deep Cobalt (`#2f6f9e`, multi-suite + `REQ-*`) → Steel Blue (`#57829e`, moderate direct) → Warm Amber (`#c48836`, transitive/CLI-only) → Terracotta (`#bf5a46`, high-risk blind spot) → 45° Hatched Slate (`#6e747d`, `Unknown`).
  - **Tier 2 (`gate-backed` Executed Branch+MC/DC):** Unlocks **Verified Green** (`#3f8c63`) exclusively for high assertion-weighted `RFC4-13` Route 2/3 receipts; low-assertion smoke hits render Ochre with hatched collar; `SEC-3` agent runs stay diagonally hatched `Inferred` (`RFC9-30`).
- **Proximity (`proximity:coverage-quadrants`, orthogonal 2×2 arterial grid):** **NW Blind-Spot Citadel** (sorted by gap $G$ descending), **NE Verified Core**, **SW Peripheral Quarter**, **SE Unknown & Unbuilt Spec Terrace** (explicit vacant plinths for the `7` unbuilt specs + `34` partial-spec REQ gaps, `RFC9-39/43`), plus an East **Test-Infrastructure Yard** (`core/teststore/*`, `corpus.rs`/`er_corpus.rs`).

## 5. V0 vs. V1 Stack & Open Decisions

- **V0 (Zero-Exec, `<1s`):** Ship Tier 0 Structural Coverage-Risk analyzer + `coverage-risk` view in `@syzygy/orrery-core` (`registry.ts`, non-green Cobalt→Terracotta + hatched Unknown, 1:1 Tabular parity).
- **V1 (Executed Receipts + AST):** Add `web-tree-sitter` WASM branch-span indexing + read-only `llvm-cov` JSON / LCOV `BRDA` / V8 JSON receipt adapter (`RFC4-13` Routes 2/3) + opt-in sandboxed `RFC5-21` coverage/mutation runs (keeping nightly Rust MC/DC & mutation testing opt-in).
- **Open Decisions:**
  1. **`[Owner-Class 1/2 — SEC-3 vs RFC4-13 Route 1]`** Reconcile post-D9 `SEC-3` (*"every claim that rests on that execution is labelled Inferred"*) against `RFC4-13` Route 1 (`gate-backed` green for Syzygy-launched `RFC5-21` profiled runs).
  2. **`[Agent-Adoptable — RFC9-33]`** Adopt default $E(m)$ weights (`0.40/0.25/0.20/0.15`) and fixed quadrant cutoffs in the channel registry so the risk composite is policy-declared (`VIS-7`).
  3. **`[Agent-Adoptable — RFC4-24]`** Reuse `derived-from-convention` or add `static-reachability-only` to `RFC4-24`'s closed cause list.
  4. **`[Agent-Adoptable]`** Adopt manifest/convention tagging for test-support crates (`core/teststore`, branch-corpus verifiers).
