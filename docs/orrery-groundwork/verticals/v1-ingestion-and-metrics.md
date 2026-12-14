# Vertical 1 (V1): Ingestion, Static Analysis & Epistemic Metrics

> **Status:** Groundwork research synthesis (not adopted authority; agent-facing decision input).  
> **Empirical proving repo (`[Observed]`):** `/home/orca/orca/projects/ontological/ontological` at `HEAD` `cc3ff462ac90` (`1,098` tracked entries = `1,097` regular blobs + `1` symlink `.codex/skills`; `27.87 MB`; `513` commits across `2026-11-21..2026-12-12`; `8` live Cargo workspace crates under `core/`).  
> **Governing context:** [vision.md](../../../.syzygy/governance/doctrine/vision.md) (`VIS-1`, `VIS-2`, `VIS-7`, `D15`, `D16`), [security.md](../../../.syzygy/governance/doctrine/security.md) (`SEC-3`, `SEC-5`), [RFC-0004](../../../.syzygy/governance/contracts/rfcs/RFC-0004-observation-and-evidence.md), [RFC-0009 Module 2](../../../.syzygy/governance/contracts/rfcs/RFC-0009-orrery-spatial-and-visual-contract-module-2-channels-and-evidence.md) (`RFC9-25..33`).

## 1. Zero-Execution, Secret-Safe Ingestion Pipeline

Deterministic multi-language plus optional-resource observation at a pinned Git revision is feasible using Syzygy's existing read-guard primitives `[Observed]`:

1. **Isolated Git transport (`SEC-3`, `VIS-7`):** Reuse [isolated-git.ts](../../../apps/three-surface-poc/src/isolated-git.ts) (`-c core.fsmonitor=false -c core.hooksPath=/dev/null -c protocol.file.allow=never --no-optional-locks --no-replace-objects`, allowlisted environment) so observing an untrusted repo never runs hooks or repo-local config `[Observed]`.
2. **Working-tree-free inventory (`git ls-tree -r -z -l <rev>`):** Reuse strict UTF-8 path decoding (`code-structure.ts`), dropping gitlinks (`160000`) and refusing symlinks (`120000`, e.g., `ontological`'s `.codex/skills`) so working-tree state never leaks into snapshots `[Observed]`.
3. **Batched blob reads (`git cat-file --batch`):** Benchmarked on `ontological`'s `1,097` regular blobs (`27.93 MB`) in **137.3 ms** `[Observed]`.
4. **Pre-parse fail-closed screening (`SEC-5`, `RFC9-29`):** Screen raw bytes in a transient `consume` callback under the *observing* project's policy before any parser sees them: denied paths → size caps → NUL/UTF-8 checks → secret detectors → whole-artifact exclusion, emitting only sealed aggregate counts above `minimumAggregationThreshold` `[Observed]`.
5. **History pass (`git log -m --first-parent --no-renames -z --numstat <rev>`):** Benchmarked on `ontological` (`513` commits) in **557.1 ms** with **0/1,098** missed files `[Observed]`.
   - **Critical pitfall caught `[Observed]`:** Omitting `--no-renames` produces `{old => new}` paths and falsely reports **0 commits on 132/1,098** HEAD blobs (including 10/102 core Rust source files).

## 2. Honest Quantitative Measures by View

| View / Channel | Deterministic Observed Measures | Honesty Guardrails (`VIS-2`, `RFC9-26..33`) |
|---|---|---|
| **Lines of code** | Physical non-empty lines (`git-blob-line-count`); optional AST SLOC vs comment lines at Tier 1 `[Inferred]`. | Binary/unparsed/excluded → `null` → hatched Unknown stub, never `0` (`RFC9-27`). Non-code docs stay distinct (`RFC9-11(a)`). |
| **Import / call coupling** | **Tier 0:** static file/module fan-out, fan-in, cycle membership, cross-crate/capability edge count. **Tier 1:** syntactic symbol call degree and public export count `[Inferred]`. | Unparsed languages or dynamic imports (`include!`, dynamic `source`) render `Unknown`, never `0`. Static links are never runtime traces (`RFC9-33`). |
| **Structural maturity** | Decomposed orthogonal signals: (a) windowed VCS churn/depth (`--no-renames` git log), (b) multi-level static test linkage (inline, direct test import, stem pairing, crate-level integration suite), (c) `openspec/specs/` and `REQ-*` traceability, (d) executed `gate-backed` receipts (`RFC4-13`) only `[Inferred]`. | **Empirical `ontological` finding `[Observed]`:** Across `102` `core/*/src/**/*.rs` files, **0/102** use inline `#[cfg(test)]`, **27/102** match test filename stems, **50/102** are imported as `<crate>::<stem>` by integration tests, **90/102** live in crates with integration tests (`191–192` test files; remaining `12` are `core/teststore`, a test double), and **60/102** cite `openspec/specs/`. Static test linkage is `reduced-fidelity` structural maturity — **never** green executed verification (`VIS-2`, `RFC9-32`). |

## 3. Static Analysis & Call-Graph Stack Comparison

| Option | Speed (`ontological` est.) | Determinism | `SEC-3` Zero-Exec Safety | `file:line` Story Precision (`RFC9-53/54`) | Trade-offs |
|---|---|---|---|---|---|
| **(a) Regex / tokenizer extractors** | `<0.2s` `[Inferred]` | High | 100% Safe (`Observed`) | File-level only; misses comments, multi-line `use {}`, enclosing symbols | Fastest V0; brittle on complex Rust `use` trees and TS barrels. |
| **(b) `web-tree-sitter` (WASM)** | `~0.4–1.0s` (`~411` code files) `[Inferred]` | High (pinned WASM SHA) | 100% Safe (`Observed`, WASM sandbox) | **High:** exact symbol spans (`fn`/`impl`/`class`/`def`) + syntactic call sites | Uniform polyglot AST (Rust, TS/TSX, Python, Bash, MD), zero native addons; no trait/dynamic dispatch. |
| **(c) Language-native (`rust-analyzer`/SCIP, TS API, Python `ast`)** | TS AST `<0.3s`; Rust SCIP `5–30s+` `[Inferred]` | Medium | **Hazard for Rust build scripts:** `ontological` has `core/sqlitestore/build.rs` (spawns host linker) & `core/valuefunctions/build.rs` (Unicode codegen) `[Observed]`. Execution-backed outputs require sandboxing and stay `Inferred` (`SEC-3`). | **Highest** (type-resolved dispatch + macro expansion) | `ts.createSourceFile` (already installed) and Python `ast.parse` are safe static ASTs; full Rust SCIP needs sandboxed opt-in execution. |
| **(d) Hybrid Tiered (Tier 0 → Tier 1 → opt-in Tier 2)** | Tier 0 `<0.9s`; Tier 1 `~1.5s` `[Inferred]` | High per tier | Tier 0 & 1 = `Observed`; Tier 2 = sandboxed `Inferred` | Progressive: file-level → symbol + syntactic call graph → type-resolved | **Recommended:** instant truthful base city, deepens without fabricating missing edges. |

## 4. Hard Challenges Observed in `ontological`

1. **Multi-workspace roots `[Observed]`:** `ontological` contains a primary 8-crate workspace (`core/Cargo.toml`) plus 2 archived standalone Rust experiment crates (`about/legends-and-lore/archive/experiments/backend-reuse/*/Cargo.toml`) and an archived Vite app. Ingestion must parse manifests to keep archived prototypes separated from live crates.
2. **Fixture and corpus bloat `[Observed]`:** `317/325` `.ttl` (`97.5%`) and `114/114` `.nt` files are W3C Turtle conformance fixtures under `core/mapper/conformance/`, while only **8 `.ttl` files** (`ontology/notes/`) are real domain ontologies. Meanwhile `28` `.jsonl` (`7.77 MB`) and `39` `.txt` (`6.96 MB`, Unicode 17.0 tables) account for `52.9%` of bytes. Rendering 431 fixtures as individual buildings would drown the 102 core Rust modules by `4.2×`.
3. **Secret false positives & `RFC9-29` leak `[Observed]`:**
   - Syzygy's `PWB_SECRET_POLICY` `credential-assignment` regex triggers **9 false positives** on idiomatic `ontological` source (`token: optional`, `token = last_token`, `token: Token(next),`, `token: "rdf:type`) and strict NUL rejection drops 5 W3C Turtle boundary fixtures.
   - Unsalted SHA-256 `excludedPathDigests` shipped to browser payloads (`packages/orrery-core/src/resolver.ts`) can be dictionary-probed for common filenames (`.env`, `secrets.json`). Use per-evaluation salted HMAC or server-side lookup (`RFC9-29`).
4. **Cross-language import subtleties `[Observed]`:** Rust `mod` (`111` decls across flat + nested files), `363` `use crate::`, `pub use` re-exports (`core/engine/src/lib.rs`), `build.rs` `OUT_DIR` codegen (must mark `Unknown` statically); TS `.js`→`.ts` ESM specifiers; Shell `source "$(dirname "$0")/../lib.sh"`.

## 5. Creative Solutions & Recommended Stack

- **Civic Annexes vs. Collapsible Vault Parcels (`RFC9-11(a)`, `RFC9-42/43`):** Extend `ResourceKind` with `spec`, `ontology`, `doc`, and `vault`. Real `openspec/specs/` (`25`) and `ontology/notes/*.ttl` (`8`) render as distinct low-plinth **Civic Annexes** beside the capabilities they govern; bulk fixture corpora (`core/mapper/conformance/* ×431`), large `.jsonl`/Unicode tables, and archived experiments collapse by default into expandable **Vault Parcels** reporting exact counts.
- **Traceability Sightlines:** Deterministically extract `openspec/specs/<slug>` (`60/102` core `.rs`) and `REQ-*` citations (`168/192` test files) so stories can walk `spec.md:line → src/commit.rs:line → tests/*.rs:line → vocabulary.ttl:line`.
- **Tree-sitter Symbol Sidecar (V1):** Index `(symbol, kind, startLine..endLine, calls)` per file without modelling 3D interiors (`RFC9-4`), so `core/engine/src/commit.rs:152` resolves both the building and its enclosing symbol and upgrades statically backed story hops from `inferred` to `observed-call`.
- **Phased Stack:** **V0 POC** = `isolatedGit` + `ls-tree`/`cat-file --batch` + `--no-renames` log + manifest/regex Rust+TS+Python+MD+RDF extractors (`<1.5s`, zero new deps). **V1 Production** = Tier 0 + Tier 1 `web-tree-sitter` WASM (`Observed`) + opt-in sandboxed Tier 2 SCIP (`Inferred`).

## 6. Decisions for Review

1. **[Owner-Class 2 — Secrets (`VIS-4`/`SEC-5`)] Code-Aware Secret Policy:** Approve refining `credential-assignment` for source code (requiring quoted/high-entropy literals rather than Rust/TS identifiers like `token = last_token`) and admitting NUL-bearing conformance fixtures as metadata-only `unparsed-fixture` vaults without indexing their bytes.
2. **[Agent-Adoptable] Structural Maturity vs. Executed Verification:** Separate **Structural Maturity** (VCS stability + multi-level static test linkage + spec citations) from green **Verified** (`RFC4-13` `gate-backed` receipts only).
3. **[Agent-Adoptable] Default Vault Collapse & Salted Exclusion Checks:** Collapse bulk fixture/corpus directories into expandable Vault Parcels by default and salt/server-isolate `excludedPathDigests` (`RFC9-29`).
