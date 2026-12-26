# Design — Polaris Folio CLI (`polaris-folio`)

## Package placement and dependency boundaries

`packages/polaris-folio` (`@syzygy/polaris-folio`) sits in the npm workspace with two cleanly separated layers:

- **`src/core/` (pure deterministic engine):** imports `@syzygy/support` and sibling core modules only. No filesystem, child process, clock, or network access. Tested in the hermetic `unit` tier.
  - `edition.ts` — `PolarisFolioEditionInput` / `PolarisFolioEdition` v1 types, `AtlasEntry`, `ValidationDiagnostic`, `SourceScreener`.
  - `layout.ts` — deterministic automatic layered layout (`flow`, `tree`, `state`, `map`) using feedback-arc cycle reversal, longest-path ranking, barycenter crossing reduction, label-derived box sizing, and collision-free column/row spacing.
  - `validate.ts` — fail-closed schema, graph-reference, anchor-bounds, quotation, redacted-line, and SEC-5 authored-string validator.
  - `highlight.ts` — offline multi-language tokenizer (TS/JS, Go, Python, Rust, C/C++, Java, Ruby, Shell, SQL, JSON, YAML).
  - `reader.ts` & `bundle.ts` — Editorial Folio Reader asset generator, `bundleFolio()`, and `bundleAtlas()`.
- **`src/cli/` (Node I/O & one-shot CLI):** imports `src/core/`, Node built-ins, and `@syzygy/three-surface-poc-core/screening` for the maintained SEC-5 detector policy. Tested in `integration` and `e2e` tiers.
  - `git-pin.ts` — reads pinned tracked files via `git ls-tree -z` and `git cat-file` (or bounded shallow clone for URLs into temp dir), never modifying or executing the target repo (`SEC-3`, `SEC-4`).
  - `screen.ts` — compiles `.syzygy/governance/policies/POLARIS-EXPLANATION-SECRET-CLASSIFICATION-POLICY-v1.json` via `@syzygy/three-surface-poc-core/screening`, applying span-level line redaction (`redacted-span`) on eligible source files, whole-file withholding otherwise, and whole-edition refusal on secret matches in authored text (`SEC-5`).
  - `branch-verify.ts` — checks branch/scenario/self-check predicate discipline and hosts the synthetic two-decision fixture suite (`syzygy-3c97`: true, false-comment-trap, and unknown variants).
  - `author.ts` — builds the concise author prompt (zero pixel-coordinate instructions, strict branch-tracing rules), invokes either `--stand-in` or `claude` CLI in a read-only working dir with bounded turns/timeout, runs fail-closed validation, and performs at most **1** mechanical repair turn on structured diagnostics.
  - `serve.ts` — offline static HTTP server enforcing `SEC-1`: accepts `127.0.0.1`, `::1`, `localhost`, or explicit Tailscale CGNAT `100.64.0.0/10`; refuses `0.0.0.0`, `::`, and all other hosts fail-closed.
  - `benchmark.ts` — deterministic multi-repo structural, mutation, and headless-Chromium geometry benchmark runner.
  - `cli.ts` — executable CLI (`polaris <repo-or-url>`, `polaris build`, `polaris validate`, `polaris verify-branches`, `polaris benchmark`).

## Auto-layout contract

Authors omit `x`, `y`, `w`, `h`, and `viewBox` on `flow`, `tree`, `state`, and `map` diagrams. `layoutDiagram()` computes deterministic coordinates:

1. Reverse back-edges (DFS cycle detection) so cyclic state machines layer cleanly; record `backEdge: true` for curved return paths.
2. Assign rank `0..R` by longest path from sources (honoring optional `node.rank` hints when valid).
3. Order nodes within each rank via barycenter passes to minimize crossings.
4. Size each node box from its `label` and `sub` character counts plus padding (`minWidth: 120`, `height: sub ? 54 : 42`), ensuring text fits inside the box without clipping.
5. Compute per-column widths and inter-column gaps widened by incident edge-label widths, guaranteeing `>= 26px` vertical separation and zero box overlaps.

If every node in a diagram already carries explicit finite `x, y, w, h`, `layoutDiagram()` preserves those coordinates verbatim.

## Two-decision branch verification (`syzygy-3c97`)

To prevent comment-driven conflation (such as confusing a timer predicate with an admission gate):

- Every `scenario` may carry an optional `predicateTrace` (`{ decision, guardAnchor, actionAnchor, negated? }`) and is checked for:
  1. Valid resolving anchors distinct from redacted lines.
  2. Non-trivial decision coverage when multiple scenarios share a scene (scenarios that claim distinct outcomes must not all cite identical lines with identical state).
  3. Explicit contradiction checks against misleading comments when a `commentTrap` or negated guard is present in the cited window, plus explicit `unknown` preservation when evidence is absent (`VIS-2`).
- The synthetic two-decision fixture (`dispatch-gate`) models a rate-limited dispatcher with separate `isWindowActive()` (comment warns "wait") and `hasSpareCapacity()` (actual start gate), providing matched true, false-comment-trap, and unknown editions to falsify the verifier.

## Benchmark design

`polaris benchmark` evaluates a corpus of pinned subjects and reports structured JSON + Markdown:

1. **Structural & anchor integrity:** resolved anchors / total anchors, auto-layout zero-overlap check, bundle size, build latency.
2. **Mutation kill rate:** injects 5 controlled per-subject defects (out-of-bounds line, dangling node/edge ref, quotation mismatch, planted secret in prose without diagnostic echoing, and redacted-line citation) plus the separate 3-way synthetic two-decision branch check (`true` / `false-comment-trap` / `unknown`), and confirms every mutant fails closed.
3. **Browser geometry oracle (Chromium headless, offline network):** 0 external requests, 0 console/page errors, 0 SVG node overlaps, 0 SVG text-overflowing boxes, 0 horizontal overflow at `1440×900` and `390×844`, live vermilion thread coordinates, scenario-pill DOM + Code Desk sync, and keyboard navigation.
4. **Quantitative baseline comparison:** compares Folio output against Polaris v17 (`go-chi/chi` M5 C1) on opening clicks, inline shell-chrome overhead, citation jump round-trips, and interactive scenario coverage.
