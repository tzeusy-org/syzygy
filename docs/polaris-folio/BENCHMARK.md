# Polaris Folio Benchmark Report (`polaris-folio` 1.0.0)

> Non-authoritative engineering evidence for `@syzygy/polaris-folio` (`openspec/changes/polaris-folio-cli/specs/polaris-folio/spec.md`, adopted under `VIS-4` in `.syzygy/governance/decisions/AGENT-ADOPTIONS.md` row `A-535`).
> Substantive claims are labeled `[Observed]`, `[Inferred]`, or `[Unknown]` per `VIS-2`.

## 1. Benchmark Scope & Method

`[Observed]` The benchmark harness (`packages/polaris-folio/src/cli/benchmark.ts`) and headless Chromium CDP oracle (`packages/polaris-folio/src/cli/browser-oracle.ts`) evaluate `@syzygy/polaris-folio` across four subjects spanning Go, TypeScript, and Python with **zero hand-authored diagram pixel coordinates** (`--strip-coords` strips any `x`/`y`/`w`/`h`/`viewBox`/`curve` fields before bundling so every `flow`, `tree`, `state`, and `map` diagram is laid out purely by `packages/polaris-folio/src/core/layout.ts`):

1. **`go-chi/chi`** (Go, pinned upstream commit `3a33ba578e0dd93444e0ff386cc26e665d92e31e` / local snapshot `6066cd1`): multi-tier radix router with `sync.Pool` context reuse and middleware chain freeze.
2. **`sindresorhus/p-queue`** (TypeScript, pinned upstream commit `7f272ab5ff2254c0dc2537b7977e88ede1cd55e8` / local snapshot `6b7630e`): async priority + concurrency + fixed/sliding-window rate-limited queue, including the Protocol 2 idle-wake gate (`#doesIntervalAllowAnother` vs `#isIntervalPausedAt`).
3. **`pallets/itsdangerous`** (Python, unseen real repository at upstream commit `672971d66a2ef9f85151e53283113f33d642dabd`): authored **live end-to-end from cold start** via one-shot `polaris <repo>` (`claude` CLI with `--tools Read,Glob,Grep`, exercising the bounded 1-turn mechanical repair pass) with zero manual coordinates or hand-editing.
4. **`synthetic/dispatch-gate`** (Python, built-in synthetic two-decision fixture in `packages/polaris-folio/src/cli/branch-verify.ts`): models the `syzygy-3c97` comment-vs-gate conflation bug class with matched `true`, `false-comment-trap`, and `unknown` editions.

For every subject, `polaris benchmark --browser --strip-coords` checks:
- **Structural & anchor integrity (`PFOL-REQ-001`, `PFOL-REQ-002`):** every file:line anchor resolves within `1..lineCount`, avoids SEC-5 redacted lines, and every explicit `quote` matches the whitespace-normalized pinned lines.
- **Automatic layout geometry (`PFOL-REQ-004`):** static pairwise intersection check (`findNodeOverlaps(nodes, 1) === []`) across all laid-out graph diagrams and module maps.
- **5-mutant kill suite (`PFOL-REQ-010`):** injects 5 defects per subject (`out-of-bounds-anchor`, `dangling-node-ref`, `quotation-mismatch`, `planted-secret-prose` checking non-echo of matched secret text, and `redacted-line-citation`) and requires `5/5` kills.
- **Two-decision branch verification (`PFOL-REQ-009`):** verifies `predicateTrace` guard/action anchors against comment-stripped executable code and checks 3-way separation on `synthetic/dispatch-gate`.
- **Offline Chromium geometry & interaction oracle (`PFOL-REQ-005`):** opens the bundled site from `file://` in headless Chromium (`chromium-1260`) under offline network emulation at `1440x900` (desktop) and `390x844` (mobile), visiting every prelude beat, scene, scenario pill, map overlay, and provenance overlay while measuring rendered `getBoundingClientRect()` node overlaps, text clipping, horizontal overflow, Code Desk active-line sync, vermilion thread rendering, Focused Lens folding on `>240`-line files, and keyboard navigation (`ArrowRight`, `ArrowLeft`, `o`, `Escape`).

## 2. Observed Results (2026-12-26)

`[Observed]` Executed on 2026-12-26 with Node `v24.6.0` and headless Chromium `chromium-1260` on the hardened `@syzygy/polaris-folio` build across all 4 subjects (`21` scenes, `58` interactive scenarios, `202` verified source anchors, `129` distinct auto-laid-out graph nodes / `368` cumulative Chromium rendered SVG node checks across every prelude beat, scene, scenario pill, and map overlay, `20/20` injected mutants killed):

| Subject | Lang | Origin | Manual Coords | Scenes | Scenarios | Anchors | Quotes | Mutants Killed | Distinct / Cumulative SVG Node Checks | Chromium Overlaps / Clips | Console / Page / Ext Req | Desktop / Mobile Overflow (All Scenes) | Branch Check | Bundle KB | Bundle Digest (`sha256`, prefix) |
|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---|---:|---|
| `go-chi/chi` (`3a33ba57`) | Go | Pinned auto-layout | No | 7 | 18 | 56/56 | 0 | 5/5 | 43 / 119 | 0 / 0 | 0 / 0 / 0 | No / No | `unknown` (0 traces, 3 unknowns) | 200.0 | `03d3a652fa17` |
| `sindresorhus/p-queue` (`7f272ab5`) | TS | Pinned auto-layout | No | 7 | 22 | 62/62 | 0 | 5/5 | 34 / 122 | 0 / 0 | 0 / 0 / 0 | No / No | `pass` (1 trace, 0 defects) | 202.2 | `c8b06d29c0a0` |
| `pallets/itsdangerous` (`672971d6`) | Py | **Live one-shot CLI** (2 attempts, 272s) | No | 6 | 16 | 71/71 | 6/6 | 5/5 | 44 / 115 | 0 / 0 | 0 / 0 / 0 | No / No | `pass` (5 traces, 0 defects) | 163.2 | `4c14703976c7` |
| `synthetic/dispatch-gate` | Py | Built-in fixture | No | 1 | 2 | 13/13 | 1/1 | 5/5 | 8 / 12 | 0 / 0 | 0 / 0 / 0 | No / No | `pass` (3 traces, 0 defects) | 84.5 | `dfeda901475e` |
| **Total (4/4 PASS)** | 3 langs | — | **0/4** | **21** | **58** | **202/202** | **7/7** | **20/20** | **129 / 368** | **0 / 0** | **0 / 0 / 0** | **0 / 0** | **3 pass, 1 unknown, 0 fail** | — | — |

Full bundle SHA-256 digests (`manifest.json` `bundleDigest`):
- `go-chi/chi`: `03d3a652fa171b5820331161cce1ed6c3835b92a8813c09588f38192f4d4e85c` (204,751 bytes)
- `sindresorhus/p-queue`: `c8b06d29c0a0ae9bba30db3d1a1f810916c8d2e6c5fba5a4fcd79fae24757417` (207,094 bytes)
- `pallets/itsdangerous`: `4c14703976c7a68ca56e8586fc5b794ef40158e3f3d664dec2e18c6089dc6e0d` (167,136 bytes)
- `synthetic/dispatch-gate`: `dfeda901475eb4648b38ae01384591b0c7930f4871841bb464ad68d4f3913412` (86,510 bytes)

Additional `[Observed]` browser oracle invariants across the 4 subjects:
- **Vermilion thread attachment:** `4/4` rendered non-empty Bezier path connecting active Code Desk line to active scene heading at `1440x900`.
- **Scenario-pill Code Desk synchronization:** `58/58` scenario clicks updated active Code Desk lines to the exact scenario anchor `[start, end]`.
- **Focused Lens (`>240` line files):** `3/3` eligible subjects (`chi`, `p-queue`, `itsdangerous`) verified folding distant lines and interactively clicking `.code-fold` to unfold the full file (`dispatch-gate` has 22 lines, below the 240-line threshold).
- **Mobile viewport (`390x844`) all-scene sweep:** `0` horizontal overflow across Prelude and every scene (`25/25` total views across the 4 subjects).
- **Keyboard navigation (`ArrowRight`, `ArrowLeft`, `o`, `Escape`) & Provenance disclosure:** `4/4` verified.
- **SEC-5 non-echo mutation proof:** `4/4` planted-secret mutants were refused with `secret-detected` and `secretLeaked: false`.

Note on reproducibility: `synthetic/dispatch-gate` is embedded directly in `packages/polaris-folio/src/cli/branch-verify.ts` and reproduces offline from this repository with `node packages/polaris-folio/dist/cli/cli.js benchmark --browser`; the three external real-repo runs require passing local clones of the three pinned upstream commits listed above via `--corpus`.

### Synthetic Two-Decision 3-Way Check (`syzygy-3c97`)

`[Observed]` Running `polaris verify-branches --synthetic` on `synthetic/dispatch-gate` (where a stale comment on line 17 names `is_window_paused()` while line 18 actually gates on `can_admit_slot()`):

| Variant | Expected | Observed Status | Defects |
|---|---|---|---|
| `true` (names `can_admit_slot` at lines 13–14 / 18–22) | `pass` | `pass` | 0 |
| `false-comment-trap` (falls for comment naming `is_window_paused`) | `fail` (`comment-gate-conflation`) | `fail` | 2 (`comment-gate-conflation`) |
| `unknown` (marks external timer caller explicitly `unknown`) | `unknown` (`VIS-2` preserved) | `unknown` | 0 (`unknownCount: 2`) |

## 3. Quantitative Comparison vs Polaris v17 Baselines

`[Observed]` Direct measurements comparing `@syzygy/polaris-folio` 1.0.0 against historical Polaris v17 records in this repository (commit `33cbcddff` for `go-chi/chi` M5 C1 looped run and git tag `evidence/polaris-transfer-results-2fbe09d5b` for `sindresorhus/p-queue` Protocol 2 transfer trials):

| Metric | Polaris v17 (Historical Baseline) | `@syzygy/polaris-folio` 1.0.0 | Notes |
|---|---|---|---|
| End-to-end live wall-clock (one repo) | `1602.56s` (~26.7 min) on `chi` (historical commit `33cbcddff`, pair-1 looped run metadata) | `272s` (~4.5 min) on unseen `pallets/itsdangerous` (2 attempts, 1 repair turn) | `[Observed]` Different subject repos (`chi` Go vs `itsdangerous` Python); both are compact single-library repositories (~1–3k LOC). |
| LLM loop structure | Multi-stage author + 3 coach rounds + 2 repair rounds (`33cbcddff`) | 1-shot structured `edition.json` + max 1 targeted mechanical repair pass | `[Observed]` Mechanical defects return structured `ValidationDiagnostic[]` JSON (`code`, `path`, `message`). |
| Diagram coordinates authored by LLM | Inline SVG authored directly in HTML | **0 manual coordinates** (Sugiyama/layered auto-layout) | `[Observed]` 368 rendered SVG nodes across 4 subjects measured 0 overlaps and 0 text clips in Chromium. |
| Interactive reading experience | 11 static HTML/CSS pages (`221–250 KB`, 0 JS, separate source/evidence views) | 5-file offline bundle (`84–202 KB`), synchronized dark Code Desk, Focused Lens, Scenario Pills, Symbol Cards, Asides, Self-Checks | `[Observed]` 0 external requests under offline network emulation in Chromium. |
| `p-queue` two-decision idle-wake trap (`syzygy-3c97`) | Both assessed drafts disqualified on `p-queue` (`evidence/polaris-transfer-results-2fbe09d5b`, `37.16M` tokens) | `predicateTrace` + `verifyBranches` passes `p-queue` (`#doesIntervalAllowAnother` vs `#isIntervalPausedAt`) and catches comment-gate conflation on synthetic fixture | `[Inferred]` Structured `predicateTrace` + comment-stripped verification catches comment-conflation defects statically; human blind-reader scoring on live Folio outputs remains `[Unknown]`. |
| Unscreened tracked-file reads by authoring tool | Governed by admitted-only harness (`polaris-explanation` 0.2.15) | Directly disclosed in `manifest.json` and Provenance overlay (`D11` / `OWNER-RULING-SYZYGY-SKILL-TRACKED-READS-2026-12-25`); outputs & pinned bundles screened fail-closed under `SEC-5` | `[Observed]` Existing `packages/polaris-explanation/` and `compatibility/` baselines remain untouched. |

## 4. Residual Limitations (`[Unknown]` / Out of Scope)

- `[Unknown]` **Human blind-reader comprehension scores** on live-authored Polaris Folio sites have not yet been measured against a human reader panel; this benchmark verifies structural fidelity, branch-predicate integrity, SEC-5 screening, mutation kills, and Chromium rendering geometry.
- `[Unknown]` **Large monorepo scaling (>100k LOC)** has not yet been benchmarked end-to-end; `buildAuthorPrompt()` caps the file inventory listing at 80 tracked paths and Focused Lens handles long individual files (`>240` lines), while multi-journey repo slicing remains follow-up work.
- `[Observed]` **Static branch verification scope:** `verifyBranches()` verifies declared `predicateTrace` guard/action anchors and comment-vs-gate conflation statically; it does not execute target repository code (`SEC-3`).

## 5. How to Reproduce

Run the built-in offline benchmark (synthetic two-decision fixture + 5-mutant kill suite + headless Chromium geometry oracle):

```bash
npm run build
node packages/polaris-folio/dist/cli/cli.js benchmark --browser
```

Run the synthetic two-decision 3-way check standalone:

```bash
node packages/polaris-folio/dist/cli/cli.js verify-branches --synthetic
```

Run a custom multi-repository corpus JSON with automatic coordinate stripping:

```bash
node packages/polaris-folio/dist/cli/cli.js benchmark --corpus <corpus.json> --strip-coords --browser --json report.json --md report.md
```

Run the automated unit, integration, and Chromium E2E test tiers:

```bash
npm test
npm run test:integration
npx vitest run --project e2e packages/polaris-folio/src/cli/folio.browser.test.ts
```
