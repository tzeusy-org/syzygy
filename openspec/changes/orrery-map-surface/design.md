# Orrery Map Surface — Technical & UX Design

> **Design sketch** for [`orrery-map-surface`](proposal.md) at baseline `b096bf57d` (`D17` + `D18/D19` + `A-523`). Binds architectural seams, wire contracts, and UX ergonomics without locking graphics engines, layout algorithms, or concrete hues (`RFC9-2`, `CC-SPEC-7`).

## 1. Architecture & Kernel Integration Seam

Orrery consumes one shared semantic kernel (`packages/cap1-core/`, `packages/support/`) rather than computing independent truth (`architecture.md`, `RFC6-18`):

```mermaid
flowchart LR
    Git["Observed VCS & Governed Artifacts<br/>(read-only, zero-exec SEC-3)"] --> Core["@syzygy/orrery-core<br/>deterministic layout, channel registry,<br/>classifier rules, file:line resolver,<br/>story compiler, A→B diff"]
    Kernel["Shared Kernel & Evidence Drawer<br/>(RFC6-18 one fact set per<br/>selection, evaluation, context)"] --> Core
    Core --> UI3D["City 3D/2D Surface<br/>(non-binding e.g. WebGL2 / Canvas 2D)"]
    Core --> UITab["Co-Equal Tabular & Keyboard Surface<br/>(RFC9-46, RFC9-48)"]
    Core --> API["Loopback / Tailnet HTTP + SSE + MCP<br/>(SEC-1 auth/origin, SEC-5 screened)"]
```

- **Pure isomorphic core (`packages/orrery-core/`):** Zero DOM/browser dependency; exports pure deterministic functions for (a) declared-identity home layout & append-stable baseline packing (`RFC9-14..18`), (b) range-scoped historical layout baselines (`RFC9-14(a)`, `RFC9-57`), (c) fail-closed `RFC9-26` channel registry & generated legends, (d) `RFC9-53` snapshot-bound `file:line_number` resolver, (e) `RFC9-54` story compiler, (f) `RFC9-55` deterministic classifier-rule evaluator & coverage validator, (g) `RFC9-56` speculative estimate validator/exclusivity checker, and (h) `RFC9-57` sparse-delta commit-tree replay & `A → B` diff classifier.
- **Shared drawer boundary (`RFC9-3`, `RFC6-18`):** Selecting any city anchor opens the shared evidence drawer fact set (`"Why this answer?"`) for `(selection, evaluation, scenario context)`. Surface-local encoding provenance (`"explain this encoding"`) layers beside the drawer without mutating the shared fact set.
- **Storage boundary (`RFC9-18`, `VIS-5`, `VIS-6`, `SEC-4`):**
  - `.syzygy/map/**` (governed, `VIS-4` adopted): layout version registry, home layout baselines, reorganisation records, channel registry, adopted deterministic classifier-rule packages, committed speculative proposals (writes to unowned repos require owner consent per `SEC-4`).
  - `.syzygy/cache/` (rebuildable, `VIS-6`): computed scene geometry and historical delta caches — droppable without truth loss (`CC-PERF-2`).
  - `.syzygy/local/` (personal presentation state, `VIS-6(a)`): camera bookmarks (stamped with `(layoutVersion, baselineDigest, entityId)` per `RFC9-13(a)`), active filters, playback speed/cadence, ephemeral session story overlays, and ephemeral session speculative estimates.

## 2. UX Walkthrough & Interaction Contract (`th-design` `design-bar`)

Project design language (`POC-REQ-060`, `POC-REQ-061`, `RFC-0009`, `CC-VIZ-1..5`) sets the cross-surface epistemic palette, contrast, and token baseline; `th-design` `design-bar` binds the seven UX walkthrough criteria:

- **Entry & Discoverability (`design-bar` Biases 1, 7; `POC-REQ-060`):** Opens directly on capability-anchored **Home Geography** (`RFC9-11`) in a sunlit offline-bundled 3D orthographic low-poly city diorama with minimal floating glass HUD (`>= 85%` open city viewport), `(snapshot, as-of instant)`, registry-generated legend (including 1-to-1 data-backed living-city cues), and unmapped district visible at first glance — zero unbacked idle shimmer on Unknown/unmeasured lots (`RFC9-50`). Core actions are both visible on-surface and shortcut-reachable: `file:line_number` coordinate jump (`/`), Home return (`H`), analytical-plane switch (`1–5`), 3D↔2D↔Tabular surface switch (`T`), Pure Data / Schematic Mode (`S`), camera presets (`Top-Down` / `Isometric` / `Street-Angle`), `"explain this encoding"` (`E`), overlay/filter drawer with persistent hidden-item count (`F`, `RFC9-13`), and story stepping (`[`/`]`).
- **First Glance & Plain Literal Labels (`RFC9-11(a)`, `RFC9-29`):** Every view, district, block, legend, and edge uses plain literal engineering terms traced to artifact IDs or registry templates (e.g., *Very Large Files (900+ LOC)*, *Isolated Modules (0 Imports)*, *Unmapped (Unknown)*) — zero figurative urban metaphors.
- **Pace & No Dead Waits (`design-bar` Bias 8):** Orthogonal navigation (left-drag pan, middle/right-drag or modifier orbit, wheel/pinch zoom on desktop and mobile) uses brief smooth easing (~200ms) honoring `prefers-reduced-motion` (`RFC9-48`, `RFC9-50`). Any projection or history load exceeding `100 ms` acknowledges immediately with non-blocking progress feedback and remains cancellable/navigable without freezing input.
- **Repeat-Safety & Confirmation Split (`design-bar` Bias 1):** Reversible session actions (view/lens switch, filter toggle, story focus, ephemeral session estimates, pinning `A`) are idempotent and undoable without modal dialogs. Governed or state-changing actions (classifier rule adoption, governed proposal commit, full layout regeneration, explicit `RFC9-13(a)` raw-coordinate override on `stale-layout`) debounce/lock in-flight submissions to prevent double-fire and require explicit confirmation.
- **Input Preservation & Context-Change Cancellation (`design-bar` lines 112–120):** Selection, active filters, entered `file:line_number` queries, pinned `A` diff anchors, and non-sensitive draft classifier/estimate payloads survive 3D↔Tabular switches, lens switches, refresh, and recoverable errors; zero secret-matched values are persisted in drafts. Any pending queued governed write or confirmation cancels automatically and requires fresh confirmation when project, evaluation, permissions, or layout version changes — never replaying a confirmation silently.
- **Error & Refusal Recovery (`design-bar` Recovery):** Every refusal or degradation keeps prior context intact and offers an actionable next step: unresolved `file:line_number` names observed line count + snapshot and lets the user edit or switch snapshot; `incompatible-scenario` offers one-click single-proposal selection; `stale-layout` resolves by entity identity and links the reorganisation record; below-bar classifier rejection shows `SEC-5`-screened unmapped groups + starter-rule hints; `SEC-1`/`SEC-4` refusals explain the missing auth/consent route; unavailable repos and `broken` observers preserve last-good facts with an explicit recovery route.
- **Accessibility, Focus & Habit (`design-bar` Bias 4; `RFC9-46`, `RFC9-48`, `POC-REQ-061`):** Every view, filter, story step, resizable enclosing-function code window, classifier diagnostic, speculative estimate, and anchored Commit Scrubber Popover (commit hash, author, timestamp, `SEC-5`-screened message, `+/-` LOC, explicitly typed external forge commit & `Compare ↗` URLs — never flashing transient pills) is keyboard-navigable with visible AA focus rings, restores focus to its trigger when dialogs/popovers close, mirrors 1:1 in the Tabular screen-reader view with textual epistemic labels, and replaces continuous transitions with discrete steps under `prefers-reduced-motion`.
- **Visual Anti-Conflation (`RFC9-24`, `RFC9-31`, `RFC9-32`):** Four non-solid/special states carry checked-in pairwise-distinct visual and textual encodings at every zoom: (1) *Superseded historical scene* (ghosted framing + persistent banner naming superseding evaluation); (2) *`A → B` diff deltas* (added fill, two-tone growth cap, shrunk ghost cap, deleted ghost wireframe); (3) *Speculative / Proposed work (`RFC9-40`, `RFC9-56`)* (translucent hollow wireframe + `Inferred`/`Proposed` tag + base evaluation); (4) *Work/construction Execution scaffolding (`RFC9-32`)* (categorical scaffolding consuming RFC 0008 normalized + chain state verbatim).

## 3. Scene Classes & Declared Narrowing Scopes (`RFC9-49`)

| Scene Class | Closed Lawful Narrowing Scopes (never improvised from device capability) |
|---|---|
| **Home Geography** | `capability-district-subset`, `hierarchy-depth-cap` (preserving `RFC9-9(a)` `declared-dependency` edges wherever nearness renders and keeping `RFC9-44` unmapped district visible) |
| **Multi-Topology Analytical Plane** | `capability-district-subset`, `top-k-ranked-parcels-with-remainder-aggregate`, `resource-kind-filter` (with persistent hidden count) |
| **Portfolio** | `workspace-project-subset`, `project-aggregate-only` |
| **Historical Timeline / `A → B` Diff** | `declared-commit-range(start, end)`, `declared-commit-stride(N)`, `diff-changed-only-focus` (never silent downsampling) |

Concrete per-class latency numbers remain `U-2` until measured with retained artifacts (`CC-PERF-3`).

## 4. Machine, HTTP/SSE, and MCP Interface Contracts (`RFC9-53..57`)

Browser endpoints enforce loopback origin/CSRF (`SEC-1`, `RFC5-4`; rejecting cross-origin/DNS-rebinding and refusing to treat missing `Origin` as trusted browser consent); machine/MCP endpoints enforce explicit client authentication (`SEC-1`, `RFC5-5`), loopback-only default / authenticated tailnet-only TLS beyond localhost (`RFC5-8..10`), `SEC-2` declared-provider egress choke points (`RFC5-14..15`), `SEC-3` zero execution (`RFC5-18..19`), `SEC-4` consent & attribution (`RFC5-12`, `RFC5-25`), and `SEC-5` fail-closed screening with `RFC9-29` minimum aggregation (`RFC5-16..17`):

| Surface / Endpoint Class | Input Shape | Deterministic Output & Fail-Closed Contract |
|---|---|---|
| **Coordinate resolution** (`RFC9-53`) | `file:line_number`, bare path, or `file:start-end` range + `(evaluationId, viewId)` | Exact city anchor bound to `evaluationId`'s snapshot (never silently `HEAD`); explicit `unresolved` reason if out-of-snapshot/out-of-range; sealed minimum-aggregation disclosure if `SEC-5`-excluded. |
| **Story submission & live SSE push** (`RFC9-54`) | Ordered steps (`file:line_number` shorthand or structured JSON with labels/annotations/edges) + `evaluationId` | Compiles against `evaluationId`'s snapshot; distinguishes `Observed` static/captured edges from `Inferred` unbacked LLM hops and unmeasured runtime flows; attaches `SEC-5`-screened enclosing-function excerpts; pushes identical overlay to 3D, tabular, and SSE subscribers without mutating status or home coordinates. |
| **Classifier-rule validation & submission** (`RFC9-55`) | Deterministic rule manifest (ordered path/glob/module matchers → adopted capability IDs + version) + optional adopted coverage bar (default `>= 90%`) | Evaluates at `0` LLM tokens/commit; rejects below-bar submissions with `SEC-5`-screened unmapped diagnostics and starter-rule hints; guides MCP callers to author reusable rules; requires `VIS-4` adoption for bar/package changes and `SEC-4` consent for unowned repos; never blocks partial/undeclared repos (`RFC9-45`). |
| **Speculative work estimation surface** (`RFC9-56`) | Typed estimate (`id`, `kind`: `new-file` \| `modify-file` \| `new-capability`, `statusTag`: `proposed` \| `in-progress`, `targetPath`/`capabilityId`, `estimatedDeltas`, `exclusivityGroup`, `baseEvaluationId`, `provenance`, `persistence`: `session` \| `governed-proposal`) | Rejects incompatible exclusivity unions (`incompatible-scenario`); screens all text via `SEC-5`; stores strictly per `VIS-6` (`local/` vs `.syzygy/map/**` with `SEC-4` consent check on unowned repos); renders non-solid `Inferred` hollow outlines in 3D and co-equal rows in tabular/machine views. |
| **Historical timeline & `A → B` diff** (`RFC9-57`) | Declared commit scope (branch/range/stride) + optional `(commitA, commitB)` + declared historical layout baseline | Zero-exec VCS replay matching Git trees verbatim; returns `declaredScope`, `supersededBy`, `SEC-5`-screened commit provenance, `externalUrl`-typed forge links (unreachable external URLs never falsify the internal graph), and deterministic diff classes (`added` \| `grown` \| `shrunk` \| `deleted` \| `unchanged`). |

## 5. Per-Codebase Generated Service & Living-City Diorama Contracts (`REQ-016`, `REQ-017`)

- **Instance CLI & bundle layout (`orrery init <repo>` / `orrery refresh <dir>` / `orrery serve <dir>`):** Runs strictly read-only on `<repoPath>` (`SEC-3`/`SEC-4`), fails closed if `<instanceDir>` resolves inside `<repoPath>` (realpaths/symlinks), if `<repoPath>` is missing/non-git/unborn-`HEAD`, or if `classifier.json` already exists without `--force`. Each generated instance directory (e.g., `orrery-ontological/`) contains:
  - `orrery.instance.json`: `{ schema: "orrery-instance/1.0", slug, instanceName, targetRepoPath, port, hostname, lastObservedCommit, classifierPath, snapshotPath, timelapsePath, k3sManifestPath }`
  - `classifier.json`: auto-bootstrapped editable deterministic classifier rule package (marked unadopted/path-derived under `RFC9-5`/`14` until adopted via `RFC9-55`, `0` LLM tokens/commit) + strictly `SEC-5`-screened `classifier-refinement-prompt.md` when initial coverage `< 90%`
  - `snapshot.json` & `timelapse.json`: `SEC-5`-screened read-only VCS observations (`SEC-3`), updated atomically by `orrery refresh` (incremental append after `lastObservedCommit`, full-range atomic rebuild on non-ancestral force-push/rebase divergence per `CC-PERF-2`, last-good preservation + `broken` freshness on unreadable repo, and `SEC-1`-authenticated + `Host`/`Origin`-checked `POST /api/instances/refresh-notify` -> SSE `snapshot-refreshed` broadcast when online)
  - `.mcp.json`: ready-to-drop MCP server configuration bound to `http://<host>:<port>` for `orrery-<slug>`, referencing credential env/file paths with zero plaintext presentable credentials (`SEC-5`, `RFC5-6`)
  - `k3s-envoy-authentik.yaml`: declarative Envoy + Authentik virtual-host template for hostname `orrery-<slug>` (`D19` edge-delegated authn; emitting the template neither deploys nor authorizes external exposure per `VIS-4` Owner-Class 4 / `NG-6`)
- **Strict Data-Backed Delight (`REQ-017`, `RFC9-50`):** Offline-bundled interactive 3D orthographic diorama (non-binding implementation choice: Three.js WebGL with zero external CDN requests and automatic 2D/tabular fallback if 3D acceleration is unavailable) where every living-city visual element maps 1-to-1 to a declared `RFC9-26` channel in the legend:
  - *Recent-churn activity cranes:* measured recently-changed buildings within the declared `RFC9-26` commit/time window — pairwise-distinct from `RFC9-32` Execution scaffolding (reserved exclusively for Execution state) and `RFC9-56` translucent hollow wireframe proposals + blueprint markers
  - *Road traffic pulses:* static observed import/call dependency edges proportional to coupling weight (explicitly legended as static coupling, never live runtime traces per `RFC9-33`/`RFC9-37`), plus active `RFC9-54` story hops visually separating `Observed` solid cyan paths from `Inferred` dashed gold hops (dimming background road traffic so the active call trace leads the eye)
  - *Deterministic milestone chapters (`Step: Milestones`, `M` / `Shift+M`):* renders clickable, keyboard-focusable milestone pins above the full `1..N` commit scrubber (`first-commit`, `git-tag`, `new-district`, `peak-growth`, `head`), jumping directly to each era with persistent `SEC-5`-screened commit provenance and `A → B` diff without ever downsampling the underlying commit history
  - *Parks, trees & warm lit windows:* non-status-bearing `RFC9-26` maturity greenery strictly in plaza margins obeying `RFC9-33` — strictly absent on Unknown/untested districts (which render grey/hatched `?` with zero green wash, zero traffic, and zero ambient motion)
  - *Pure Data / Schematic Mode toggle (`S` / click):* immediately strips greenery, churn cranes, and traffic to zero ambient motion while preserving exact 3D height, color, anti-conflation marks, Unknown visibility, and full `RFC9-46`/`RFC9-48` non-3D/keyboard parity.

## 6. Governed Record Shapes (`.syzygy/map/**`)

- **Home layout baseline:** `{ schema, project, layoutVersion, adoptionRef, baselineDigest, declarationsDigest, placements: Record<entityId, { x, y, width, depth, reservedExtent }> }` — pure function of `(declaration set, layout baseline, layout version)` (`RFC9-14(a)`).
- **Deterministic classifier-rule package:** `{ schema, project, packageId, version, adoptionRef, minCoverageBar, rules: [{ ruleId, match: { glob | prefix | module }, capabilityId, resourceKind }] }` — maps paths onto adopted capability IDs only (`RFC9-5`, `RFC9-55`).
- **Channel registry entry:** `{ channelId, sourceMetric, domainOrUnits, window, updateCadence, freshnessBehavior, unknownRendering, evidencePathTemplate, legendText, adoptionRef }` — fail-closed if `adoptionRef` absent (`RFC9-26`).

## 7. Predecessor Disposition (`POC-REQ-050..053`)

`[Inferred]` Proposed disposition on production cutover (POC specs remain untouched until a versioned retirement/amendment lands):

| Predecessor Requirement | Disposition in `orrery-map-surface` |
|---|---|
| `POC-REQ-001..004` (revision-bound deterministic code observation) | Retained as kernel input foundation (`REQ-orrery-map-surface-001`, `002`, `013`). |
| `POC-REQ-020` (shared model facts) | Retained; Orrery consumes shared kernel & drawer facts (`REQ-orrery-map-surface-005`, `014`). |
| `POC-REQ-050` (deterministic spatial projection) | Superseded & expanded into capability-anchored home layout + multi-topology analytical planes (`REQ-001`, `002`, `004`). |
| `POC-REQ-051` (unmapped Unknown region + denominator) | Superseded & expanded with `RFC9-44`/`45`/`55` unmapped district, deterministic classifier packages, and partial-repo legibility (`REQ-005`, `009`, `011`). |
| `POC-REQ-052` (no inferred relationships) | Superseded & refined: observed edges stay strict (`REQ-001`, `002`), while `Inferred` story hops and speculative estimates carry explicit visual/textual `Inferred` provenance (`REQ-005`, `010`, `012`). |
| `POC-REQ-053` (exact route resolution) | Superseded & expanded with `RFC6-11` retirement stability, `file:line_number` resolution, and 3D/non-3D/machine parity (`REQ-001`, `010`, `014`). |
| `POC-REQ-055`, `060`, `061` (relation vocabulary, design language, accessibility) | Retained & extended to stories, classifier diagnostics, speculative estimates, and historical `A → B` diff (`REQ-003`, `005`, `006`, `014`). |
