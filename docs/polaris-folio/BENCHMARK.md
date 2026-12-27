# Polaris Folio Benchmark Report (`polaris-folio` 1.0.0)

> Non-authoritative engineering evidence for `@syzygy/polaris-folio` (`openspec/changes/polaris-folio-cli/specs/polaris-folio/spec.md`, adopted under `VIS-4` in `.syzygy/governance/decisions/AGENT-ADOPTIONS.md` rows `A-552` and `A-554`).
> Substantive claims are labeled `[Observed]`, `[Inferred]`, or `[Unknown]` per `VIS-2`.

## 1. Benchmark Scope & Method

`[Observed]` The benchmark harness (`packages/polaris-folio/src/cli/benchmark.ts`) and headless Chromium CDP oracle (`packages/polaris-folio/src/cli/browser-oracle.ts`) evaluate `@syzygy/polaris-folio` with **zero hand-authored diagram pixel coordinates** (`layoutDiagram()` unconditionally computes fresh geometry via `packages/polaris-folio/src/core/layout.ts` and `stripEditionGeometry()` strips any legacy coordinate fields before bundling).

For every subject in a non-empty corpus (empty corpora fail closed; disabled `--browser` runs emit `null` rather than `0` for browser totals under `VIS-2`), `polaris benchmark --browser` checks:
- **Structural, commit, & anchor integrity (`PFOL-REQ-001`, `PFOL-REQ-002`):** `subject.commit` and `subject.tag` match the resolved Git pin on `git-resolved` subjects (distinct from `synthetic-fixture` inline subjects), `scene.group` matches the spine `groups[].start` partition, every `file:line` anchor resolves within `1..lineCount` and avoids SEC-5 redacted lines, and every explicit `quote` matches the whitespace-normalized pinned lines.
- **Automatic layered layout geometry (`PFOL-REQ-004`):** static pairwise intersection check (`findNodeOverlaps(nodes, 1) === []`) AND adaptive de Casteljau (`< 0.25px` / depth 12) + Liang-Barsky segment-vs-AABB rendered-path edge-to-node collision check (`findEdgeNodeCollisions(diagram, 0) === []`) across all laid-out graph diagrams and module maps (counted as node occurrences across all diagrams, and surfaced in Markdown via `Layout (Ov/Edge)`), backed by unit tests asserting single-source `edge.path` clearance (including guaranteed orthogonal-corridor fallback) across 8- and 9-node trees, 5-node cyclic trees, 10-node horizontal flows, wide parents with middle-child upward returns, 3 parallel shortcuts, 5-node fan-out state machines, adjacent return label column gaps, uncapped wide-glyph sequence message spacing, and horizontal/vertical viewBox label bounds.
- **5 injected validator defects (`PFOL-REQ-010`):** injects 5 controlled defects per subject (`out-of-bounds-anchor`, `dangling-node-ref` across graph/sequence/map diagrams with explicit `applicable` tracking, `quotation-mismatch`, `planted-secret-prose` asserting non-echo of matched secret text, and `redacted-line-citation`) and requires every applicable defect to be refused fail-closed.
- **Two-decision branch verification (`PFOL-REQ-009`):** verifies `predicateTrace` guard/action anchors against comment- and string-stripped executable code using a unified bracket-aware condition scanner (`scanConditionalHeader()`) and statement-boundary classifier (requiring a non-ternary enclosing executable conditional whose complete Boolean shape — across multiline headers, slice colons, and trailing operators/comparisons after `)` — and declared polarity — treating omitted `negated` as `false`, tracking `} else {` transitions, mid-line/leading `}` on action lines, cross-function scope exits, `switch`/`case` labels, `elif`/`else if` non-fallthrough, non-reopening `else:` ownership, `while { break }`, and unguarded top-level early exits excluding Ruby postfix `return if` — prove control over the action's final executable statement, rejecting uncalled helpers even on wide anchors, reporting bare mentions, partial coverage, ternaries, and unverifiable control/polarity as `unknown` with exit `3`), and runs the 3-way synthetic check on `synthetic/dispatch-gate`.
- **Offline Chromium geometry & interaction oracle (`PFOL-REQ-005`):** opens the bundled site from `file://` in headless Chromium under offline network emulation at `1440x900` (desktop) and `390x844` (mobile), checking:
  - 0 external HTTP(S) requests, 0 console errors, 0 page errors;
  - 0 rendered SVG node-box overlaps and 0 horizontal or vertical SVG text clips (measured cumulatively across every prelude beat, scene, scenario pill, `#sheet svg` map overlay, and every mobile view);
  - 0 element-level horizontal overflow or `#top` navigation button clipping at `1440x900` and `390x844`;
  - in-place Prelude beat-tab focus preservation across beats;
  - exact scenario pill count vs `edition.scenes[].scenarios`, exact file + contiguous line-range + exact active SVG node/participant and edge/message set equality, and `#stage.scrollTop` preservation on every scenario click;
  - exact-once rendering across scenes of every declared check in `edition.checks`, verifying both an incorrect choice (`"Incorrect"` badge) and the edition's `correct: true` choice (`"Correct"` badge) without resetting scroll;
  - non-empty vermilion thread path at `1440x900`;
  - order-independent Focused Lens folding, unfolding, and Explore round-trip preservation whenever an actually visited anchor in a scene falls inside a foldable source file (`> 240` lines with the `±14`-line snippet window hiding lines above or below);
  - keyboard navigation (`o`, `Escape`, `Alt+ArrowLeft` ignored, `ArrowLeft` to Prelude, `ArrowRight` back to Scene 1);
  - Map overlay (`#sheet svg` node measurements, `Escape` focus return to `#btn-map`, and `tabindex="0"`/`role="button"` + `Enter` navigation verified across every scene-linked map node against independent `edition.map.nodes` destinations and `.spine-seg.current`, while supporting static non-interactive maps cleanly) when present;
  - Provenance overlay (`aria-labelledby="sheet-title"`, pinned commit prefix, screening section);
  - Mobile (`390x844`) reachability of `#btn-provenance` and focus-managed source-citation drawer (`#focus-anchor` → `#btn-expand` focus transfer, `#btn-expand` → `#focus-anchor` focus restoration, and `Escape` closing the drawer while `#file-select` holds focus).

## 2. Reproducible In-Repo Offline Benchmark (2026-12-27)

`[Observed]` Reproduced offline directly from this repository on 2026-12-27 with Node `v24.6.0` and Chromium (`chromium-1260`) via `npm run build:polaris && node packages/polaris-folio/dist/cli/cli.js benchmark --browser`:

| Subject | Lang | Provenance | Origin | Scenes | Scenarios | Anchors | Quotes | Injected Defects Refused | Static Node Occurrences / Edge Collisions / Cumulative Browser Checks | Chromium Overlaps / Clips (H+V, Desktop+Mobile) | Console / Page / Ext Req | Desktop / Mobile Overflow & Nav Clip | Mobile Interactive | Branch Check | Bundle Bytes | Bundle Digest (`sha256`, prefix) |
|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---|---|---:|---|
| `synthetic/dispatch-gate` | py | `synthetic-fixture` (`aaaaaaa`) | Built-in fixture | 1 | 2 | 13/13 | 1/1 | 5/5 (`secretLeaked: false`) | 8 / 0 / 20 | 0 / 0 | 0 / 0 / 0 | No / No | Pass | `pass` (3/3 traces, 2/2 scenarios, 1/1 checks) | 99,327 | `c8477afd4406` |

Full `manifest.json` `bundleDigest` for `synthetic/dispatch-gate`:
- `c8477afd4406ba0550ad1989e5beefb51345a2c6978be76e297041e698866a17` (`99,327` bytes across `edition.js`, `index.html`, `polaris.css`, `polaris.js`).

### Built-In Synthetic Two-Decision 3-Way Check (`syzygy-3c97`)

`[Observed]` Running `node packages/polaris-folio/dist/cli/cli.js verify-branches --synthetic` on `synthetic/dispatch-gate` (`dispatch_gate.py`, where a stale comment on line 17 names `is_window_paused()` while line 18 actually gates on `can_admit_slot()`):

| Variant | Expected | Observed Status | Details |
|---|---|---|---|
| `true` (traces `can_admit_slot` on both scenarios + check) | `pass` | `pass` | 0 defects; 3/3 traces verified, 2/2 scenarios traced, 1/1 check verified |
| `false-comment-trap` (falls for stale comment naming `is_window_paused`) | `fail` (`comment-gate-conflation`) | `fail` | 2 `comment-gate-conflation` defects |
| `unknown` (marks external timer caller explicitly `unknown`) | `unknown` (`VIS-2` preserved) | `unknown` | 0 defects; `unknownCount: 2` |

`[Observed]` Separately, `packages/polaris-folio/src/cli/folio.browser.test.ts` exercises a second reproducible multi-diagram in-repo fixture (`e2e/multi-diagram`: 2 Prelude beats, `flow`, `tree`, cyclic `state`, `sequence` including a 160-character wide-glyph message variant, top-level `map`, 265-line Focused Lens file, and self-checks — including multi-`isCheckScene` and unreachable-long-anchor variants) offline in Chromium, passing all static, desktop, keyboard, Focused Lens, Map (`Escape` + independent `Enter`), Provenance, and mobile interactive invariants (`0` overlaps, `0` horizontal/vertical clips, `0` errors, `0` external requests).

## 3. Historical External Trial Observations (Pre-Hardening, Out-of-Repo Editions)

`[Observed on 2026-12-26 pre-hardening build]` During development prior to the Round 1 ASR hardening pass, three external real repositories were also run through the benchmark harness using local clones and out-of-repo `edition.json` files:

| Subject (Upstream Commit) | Lang | Trial Workflow | Scenes | Scenarios | Anchors | Injected Defects Refused | Static Node Occurrences / Browser Checks | Historical Notes |
|---|---|---|---|---:|---:|---:|---:|---|
| `go-chi/chi` (`3a33ba578e0d`) | Go | Pinned auto-layout (`--strip-coords`) | 7 | 18 | 56/56 | 5/5 | 43 / 119 | 0 overlaps/clips/errors; `unknown` branch status (0 declared traces, 3 explicit unknowns) |
| `sindresorhus/p-queue` (`7f272ab5ff22`) | TS | Pinned auto-layout (`--strip-coords`) | 7 | 22 | 62/62 | 5/5 | 34 / 122 | 0 overlaps/clips/errors; 1 declared trace on `#doesIntervalAllowAnother` (note: under the hardened partial-coverage rule, 1/22 traced scenarios reports `unknown` rather than unconditional `pass`) |
| `pallets/itsdangerous` (`672971d66a2e`) | Py | Live one-shot `polaris <repo>` (2 attempts, 272s) | 6 | 16 | 71/71 | 5/5 | 44 / 115 | 0 overlaps/clips/errors; 5 declared traces, 0 defects; authored live without manual coordinates |

`[Unknown]` **External trial reproducibility boundary:** The three external `edition.json` artifacts and upstream clones above are **not committed** to this repository; independently reproducing those three rows requires supplying both local clones of the upstream commits and authored `edition.json` files via `--corpus`. Additionally, those 2026-12-26 runs predate the Round 1 ASR hardening of the Reader, mobile nav/drawer, branch verifier partial-coverage gate, and element-level browser oracle checks.

## 4. Quantitative Comparison vs Historical Polaris v17 Records

`[Observed]` Context comparing `@syzygy/polaris-folio` 1.0.0 against historical Polaris v17 records in this repository (commit `33cbcddff` for `go-chi/chi` M5 C1 looped run and git tag `evidence/polaris-transfer-results-2fbe09d5b` for `sindresorhus/p-queue` Protocol 2 transfer trials):

| Metric | Polaris v17 (Historical Record) | `@syzygy/polaris-folio` 1.0.0 | Notes |
|---|---|---|---|
| End-to-end live wall-clock (one repo) | `1602.56s` (~26.7 min) on `chi` (historical commit `33cbcddff`, pair-1 looped run) | `272s` (~4.5 min) on unseen `pallets/itsdangerous` (2026-12-26 live trial, 2 attempts) | `[Observed]` Different subject repos (`chi` Go vs `itsdangerous` Python) and different workflows; not an identical-subject A/B timing comparison. |
| Authoring loop structure | Multi-stage author + 3 coach rounds + 2 repair rounds (`33cbcddff`) | 1-shot structured `edition.json` + max 1 targeted mechanical repair pass | `[Observed]` Mechanical defects return structured `ValidationDiagnostic[]` JSON (`code`, `path`, `message`). |
| Diagram coordinates authored by LLM | Inline SVG authored directly in HTML | **0 manual coordinates** (deterministic layered auto-layout) | `[Observed]` Reproducible in-repo benchmarks (`synthetic/dispatch-gate` + `e2e/multi-diagram`) pass 0 overlaps and 0 text clips in headless Chromium. |
| Interactive reading experience | 11 static HTML/CSS pages (`221–250 KB`, 0 JS, separate source/evidence views) | 5-file offline bundle (`~97.0 KB` on `dispatch-gate`), synchronized dark Code Desk, Focused Lens, Scenario Pills, Symbol Cards, Asides, Self-Checks | `[Observed]` 0 external requests under offline network emulation in Chromium. |
| Secret screening boundary (`SEC-2`/`SEC-5`) | Admitted-only harness (`polaris-explanation` 0.2.15) | Every file materialized for live authoring is screened fail-closed under the canonical `SEC-5` policy BEFORE provider egress (`indeterminate` excluded, eligible spans redacted); bundled outputs re-screened fail-closed | `[Observed]` Existing `packages/polaris-explanation/`, `apps/syzygy/src/explain/`, and `compatibility/v0.0.0/` remain untouched. |
| Two-decision comment-vs-gate discipline (`syzygy-3c97`) | Both assessed drafts disqualified on `p-queue` (`evidence/polaris-transfer-results-2fbe09d5b`, `37.16M` tokens) | Static `predicateTrace` verifier catches comment, docstring, string-literal, and uncalled-helper traps and preserves `unknown` on partial coverage | `[Inferred]` Static verifier catches comment-conflation traps without executing observed code (`SEC-3`); human blind-reader scoring remains `[Unknown]`. |

## 5. Residual Limitations (`[Unknown]` / Out of Scope)

- `[Unknown]` **Human blind-reader comprehension scores** on live-authored Polaris Folio sites have not yet been measured against a human reader panel; this benchmark verifies structural fidelity, commit binding, branch-predicate integrity, SEC-5 screening, injected-defect refusal, and Chromium rendering/interaction invariants.
- `[Unknown]` **Screen-reader live announcements & 200%+ browser zoom** have been designed via standard ARIA roles/states and focus trapping, but live screen-reader (NVDA/VoiceOver/Orca) sessions have not been recorded.
- `[Observed]` **Static branch verification scope:** `verifyBranches()` verifies declared `predicateTrace` guard/action anchors and comment-vs-gate conflation statically without executing target repository code (`SEC-3`), returning `unknown` whenever static enclosure, polarity, or full coverage cannot be proven.

## 6. How to Reproduce

Run the built-in offline benchmark (synthetic two-decision fixture + 5 injected validator defects + headless Chromium geometry & interaction oracle):

```bash
npm run build:polaris
node packages/polaris-folio/dist/cli/cli.js benchmark --browser
```

Run the synthetic two-decision 3-way check standalone:

```bash
node packages/polaris-folio/dist/cli/cli.js verify-branches --synthetic
```

Run a custom multi-repository corpus JSON (each entry specifying `{ id, label, repoPath, commit, editionPath }` or `inline`):

```bash
node packages/polaris-folio/dist/cli/cli.js benchmark --corpus <corpus.json> --browser --json report.json --md report.md
```

Run the automated unit, integration, and Chromium E2E test tiers:

```bash
npm test
npm run test:integration
npx vitest run --project e2e packages/polaris-folio/src/cli/folio.browser.test.ts
```
