# Vertical 9 (V9): Branch & Cognitive Complexity

> **Status:** Groundwork research synthesis (not adopted authority; agent-facing decision input).  
> **Empirical proving repo (`[Observed]`):** `/home/orca/orca/projects/ontological/ontological` at `HEAD` `cc3ff462ac90` (`102` core Rust source modules across `8` crates, `2,224` functions, `58,009` physical LOC / `47,985` SLOC, `0/102` inline `#[cfg(test)]`; read-only per `SEC-4`).  
> **Governing context:** [vision.md](../../../.syzygy/governance/doctrine/vision.md) (`VIS-1`, `VIS-2`, `VIS-4`, `VIS-7`, `D15`), [security.md](../../../.syzygy/governance/doctrine/security.md) (`SEC-3`, `SEC-5`), [RFC-0009 Module 2](../../../.syzygy/governance/contracts/rfcs/RFC-0009-orrery-spatial-and-visual-contract-module-2-channels-and-evidence.md) (`RFC9-25..35`), [RFC-0009 Module 3](../../../.syzygy/governance/contracts/rfcs/RFC-0009-orrery-spatial-and-visual-contract-module-3-operations-scale-and-governance.md) (`RFC9-46`, `RFC9-53..54`).

## 1. Metric Comparison: What Each Catches & Misses

`[Observed]` Empirical correlation across all `102` `ontological` Rust modules proves no single complexity scalar suffices:

| Metric | Definition (per function) | What It Catches | Empirical Distortion on `ontological` (`[Observed]`) |
|---|---|---|---|
| **McCabe Cyclomatic (no `?`)** | `1 + if + let_else + Σmax(arms−1,0) + loops + && + \|\|` | Minimum linearly independent control paths. | **Tracks LOC (`ρ = +0.944`) & false-alarms flat `match` tables:** `sqlitestore/src/lib.rs:102` (39-arm enum `match`) scores **Cyc 39** vs **Cog 1** (`39×`); `mapper/src/corpus.rs:1654` (99-arm string `match`) scores **Cyc 114** vs **Cog 16** (`7.1×`). |
| **Sonar Cognitive Complexity** | Structural (`if`/`match`/`for`/`while`/`loop`) = `1 + nesting`; hybrid (`else`/`else if`) = `+1`; bool-op switch = `+1`; closures add `+1` nesting only. | **Human comprehension load:** penalizes deep nesting while scoring flat dispatch tables `+1`. | Catches `load.rs:1250` `check_and_index_key_bindings` (**Cog 166** vs Cyc 50, `3.32×`) and `er_corpus.rs:499` `check_synthetic_iris` (**Cog 52** in 48 LOC, Nest 7). Ignores `?` (`0`). |
| **Max Control-Flow Nesting** | Peak active nesting depth (control-only & closure-inclusive). | "Arrow code" mental stack depth (`ρ = +0.727` vs LOC). | Blind to long sequences of shallow early returns (`verify_branch_case` has `44` returns at ctrl-nest 3). |
| **Error-Propagation (`?`) Density** | `?` operators (excluding `?Sized`) per `100 SLOC` (`2,808` total). | Hidden fallible early-exit surface (`ρ = +0.341` vs LOC — most orthogonal!). | Idiomatic codecs spike `?` without tangled logic: `runfile/src/file/arguments.rs` (539 LOC) has **136 `?`** (`27.3/100 SLOC`, Cyc `63→199`) yet **SumCog 29, Nest 2**. Keep orthogonal. |
| **Essential Complexity** | Multi-exit loops / labeled `break`/`continue` / scattered jumps. | Unstructured non-reducible flow. | Sparse in Rust (`7` labeled jumps across `5` functions); keep as inspector metadata, not a 3D axis `[Inferred]`. |

**Recommendation `[Inferred]`:** Anchor the vertical on **Max-Function Cognitive Complexity** (`MaxCog`) paired with **Cognitive Band / Nesting**, keeping **Cyclomatic** and **`?` Density** orthogonal in the inspector and co-equal Tabular columns (`RFC9-46`).

## 2. Empirical Findings on `ontological` (`HEAD` `cc3ff46`)

`[Observed]` Across `102` core Rust files (`2,224` functions): `SumCog = 8,570`, `SumCyc (no ?) = 8,210`, `? = 2,808` (`SumCyc(+?) = 11,018`), `matches! = 119` (`48` with `if` guards).

### Top-8 Files by Max-Function Cognitive Complexity (`[Observed]`)

| # | File | LOC | MaxCog | SumCog | SumCyc (+?) | Nest (all/ctrl) | `?` | Peak Function (`file:line`) |
|---|---|---:|---:|---:|---:|---|---:|---|
| 1 | `core/engine/src/commit.rs` | 1,881 | **302** | 435 | 288 (354) | 5 / 5 | 66 | `Inner::decide:678` (843L, 43 `return`) |
| 2 | `core/mapper/src/preparer.rs` | 1,358 | **244** | 284 | 181 (205) | 6 / 6 | 24 | `prepare_mapped_record_parts:525` (834L) |
| 3 | `core/mapper/src/er_corpus.rs` | 1,771 | **181** | 452 | 382 (399) | 8 / 7 | 17 | `verify_case:686` (826L, 50 arms) |
| 4 | `core/engine/src/load.rs` | 2,069 | **166** | 526 | 305 (520) | 6 / 5 | 215 | `check_and_index_key_bindings:1250` (242L) |
| 5 | `core/mapper/src/corpus.rs` | 2,278 | **141** | 653 | 461 (480) | 6 / 6 | 19 | `verify_branch_case:861` (490L, 44 `return`) |
| 6 | `core/mapper/src/resolve.rs` | 1,018 | **125** | 266 | 160 (181) | 6 / 5 | 21 | `resolve_identity:664` (355L) |
| 7 | `core/mapper/src/map.rs` | 1,177 | **108** | 243 | 177 (181) | 6 / 6 | 4 | `Run::term:810` (162L) |
| 8 | `core/engine/src/work.rs` | 1,263 | **93** | 178 | 130 (184) | 6 / 6 | 54 | `Inner::settle_step:743` (389L) |

*(Highest file-sum Cognitive is `core/mapper/src/profile.rs` at `761` across `83` functions, `MaxCog 81` at `views_of_document:1391` `[Observed]`.)*

### Why Complexity Produces a Genuinely Different City Than LOC (`[Observed]`)

- **Skyline power law:** **55.9%** (`57/102` files) stay below Sonar's Clean threshold (`MaxCog < 15`), `20` are Moderate (`15–29`), `15` High (`30–74`), and **exactly `10` (`9.8%`)** are Critical (`75+`) — contrasting LOC view's `24` undifferentiated `900+ LOC` landmarks.
- **Crate inversion:** By LOC, `core/engine` (`23,448 LOC`) dwarfs `core/mapper` (`14,905 LOC`) by `1.57×`; by Cognitive Complexity, **`core/mapper` (`3,526`) overtakes `core/engine` (`3,199`)** with `36%` fewer lines, while `core/engine` holds `59.6%` of all `?` operators.
- **Skyscraper ↔ Cottage inversions:**
  - *Tall LOC → Flat blocks:* `sqlitestore/src/records.rs` (`923 LOC` → `MaxCog 12`), `engine/src/snapshot.rs` (`991 LOC` → `MaxCog 16`), `engine/src/store.rs` (`566 LOC` → `MaxCog 4`), `engine/src/parts.rs` (`332 LOC` → `MaxCog 0`).
  - *Compact LOC → Sharp spires:* `engine/src/composition.rs` (`287 LOC` → **`MaxCog 50`**, `31.3 Cog/100 SLOC` — `4.2×` `records.rs` in `<1/3` the lines!), `mapper/src/iri.rs` (`165 LOC` → **`37.2 Cog/100 SLOC`**, `#1` density), `engine/src/normalize.rs` (`159 LOC` → `34.5 Cog/100 SLOC`).

## 3. Zero-Execution Extraction Stack (`SEC-3`)

`[Observed]` Benchmarked on `ontological`'s `102` `.rs` blobs (`2.16 MB`): `git cat-file --batch` = **28.9 ms**; Node.js Tier-0 lexical/brace scanner = **54.9 ms cold / 13.7 ms warm**; Python function-scoped exact Cognitive/Cyclomatic/`?` extractor (`365,851` tokens) = **445 ms**.

- **Tier 0 (V0 Fast Path):** Zero-dependency function-scoped JS tokenizer (`<100 ms`), explicitly disclosed as **`reduced-fidelity`** (`RFC9-26`). *Empirical pitfall caught `[Observed]`:* naive lexical scanning over-counted `+135` `for` tokens from `impl Trait for Type` and `+73` `=>` tokens from `macro_rules!`.
- **Tier 1 (V1 Recommended Core):** **`web-tree-sitter` WASM** (`~0.4–0.6s`, pinned grammar SHAs, zero host exec = `Observed` per `SEC-3`). Emits exact per-function `(symbol, startLine..endLine, cognitive, cyclomatic, nesting, tryQ)` shared with `V4`'s `file:line_number` Story Overlay so every story step shows its enclosing function's live complexity badge (e.g., `preparer.rs:525` `Cog 244, Nest 6` vs `commit.rs:328` `Cog 63, Nest 4`).
- **Tier 2 (Opt-In Sandboxed):** Sandboxed `cargo expand` / MIR dump (`Inferred` per `SEC-3`) only when inspecting macro-expanded control flow.

## 4. 3D City Visual Encoding (`Height` / `Color` / `Proximity`)

`[Inferred]` Register analytical plane **`branch-complexity`** (plus optional Home-Geography `complexity` lens, `RFC9-35`) with fail-closed `RFC9-26` registry entries and 1:1 Tabular parity (`RFC9-46`):

- **Height (`height:max-fn-cognitive`):** Log-scaled `maxFunctionCognitive` (avoiding `SumCyc`'s `ρ = +0.944` LOC collapse). Non-code/unparsed/excluded parcels render as `1.15u` hatched `Unknown` stubs, never `0` (`RFC9-27`).
- **Color (`color:cognitive-nesting-band`, constant OKLCH chroma `C₀ ≈ 0.11`, non-green per `VIS-2`/`RFC9-25`):** `0` Data/Trait slate-blue → `1–14` Clean (`#387c94`) → `15–29` Moderate (`#5a8299`) → `30–74` High (`#c28d38`) → `75+` Critical (`#bf5a46`); unparsed/unsupported languages render `45°` hatched slate (`#6e747d`) with `RFC2-24` `missing-evidence`.
- **Proximity:** **V0** uses concentric complexity tiers (**Critical Core `75+`**, High, Moderate, Clean/Data, east Civic Annexes, west Unknown Lot). **V1** adds an explicit 2×2 arterial grid crossing **`MaxCog (≥30)` × `Windowed Commits (≥10)`** (two declared axes, never an undeclared "Risk" scalar per `RFC9-33`) — isolating `ontological`'s **9 active refactoring hotspots** (`commit.rs`, `load.rs`, `work.rs`, `replay.rs`, `prepare.rs`, `run.rs`, `journal.rs`, `file.rs`, `engine.rs`) from stable complex files (`er_corpus.rs`, `profile.rs`, `view.rs`).

## 5. Challenges & Open Decisions

- **Build-Generated & Macro-Hidden Flow (`[Observed]`):** `core/valuefunctions/src/tables.rs:6` runs `include!(OUT_DIR/tables.rs)` (cannot read `OUT_DIR` under `SEC-3` → tag **`partial-visibility (build-generated include)`**); `core/sqlitestore/src/vfs.rs:311` invokes `pass!` **17 times**, hiding `34` nested `match`es (`68` arms) behind a static `SumCog = 12` (→ report `macroInvocations` and flag `reduced-fidelity (unexpanded macros)`).
- **Polyglot Parity (`[Inferred]`):** Normalize Sonar Cognitive across Rust, TS/JS, Python, and Shell via `web-tree-sitter` AST classes; keep propagation operators (`?`, `?.`, `??`) orthogonal and disclose grammar-parity bounds in the legend.
- **Open Decisions (`VIS-4`):** (1) `[Agent-Adoptable]` Default Height as `maxFnCognitive` vs `cog/100 SLOC`; (2) `[Agent-Adoptable]` adopting the 2×2 declared-axis `complexity-churn-quadrants` layout in V1 (`RFC9-33`); (3) `[Agent-Adoptable]` strict Sonar closure-inclusive nesting + `matches!` counting rule; (4) `[Owner-Class 2, SEC-3]` Tier 2 macro expansion stays sandboxed unless owner-authorized.
