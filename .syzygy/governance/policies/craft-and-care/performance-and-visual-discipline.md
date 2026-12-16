> **Approved** — owner decision D2 (2026-08-01), aligned with VIS-4 (D10), D15, D16, and D17 (A-521). **This directory (`.syzygy/governance/policies/craft-and-care/`) is the canonical home of these policies.**

# Performance and visual discipline

Neither speed nor beauty is ever bought with truth: performance spends only
declared scope, and anything a viewer could plausibly read as data either is
data or is identifiable as decoration.

- **Performance policies:** `CC-PERF-n`.
- **Visual policies:** `CC-VIZ-n` (distinct from doctrine `VIS-n`).

## Performance

### CC-PERF-1 — The only legal currency for performance is declared scope

Performance is never purchased with truth, determinism, or completeness
(`vision.md`, Performance).

- **Permitted currency:** VIS-1 rank 4 (breadth of scope and presentation
  fidelity), never below comprehension.
- **Permitted degradation:** narrowing an explicitly declared scope (sampling,
  truncation, commit-range/stride narrowing under `RFC9-49`/`RFC9-57`, or lazy
  evaluation only when disclosed on-surface; silent historical downsampling is
  forbidden).
- *Violation:* timing out at 80% scan coverage and rendering the result as
  whole-repository status without disclosure.

### CC-PERF-2 — Derived conveniences are sacrificial; correctness of caches is not optional

Caches and incremental refresh are VIS-1 rank 5 conveniences — rebuildable
projections (`VIS-6`) that are droppable under pressure. When cached accuracy is
in doubt, recompute or render Unknown; never serve a doubtful cache as current.

- *Violation:* extending a cache TTL to mask an invalidation bug.

### CC-PERF-3 — Performance claims carry measurement evidence

Responsiveness targets belong to RFCs and specs, not doctrine. Any claim of a
performance improvement or regression must cite a retained measurement artifact
and its conditions, or carry `[Unknown]`.

- *Violation:* citing "faster map load" without a measurement artifact.

## Visual discipline

### CC-VIZ-1 — Every encoding declares source, units, legend, Unknown behavior, and freshness

Every visual encoding (color, height, size, position/proximity, motion) means
exactly what its generated legend says (`VIS-7`, `RFC9-26`) and declares its
data source, units/scale (with window where windowed), legend, Unknown
rendering, and evaluation freshness.

- **One meaning per view/lens (SDR-24, D15):** dimensions such as height, color,
  and proximity may vary across views (e.g. *Code Maturity* vs *Lines of code*),
  with one declared, legended meaning per active view and no universal height
  meaning frozen.
- **Plain literal engineering labels (D17, `RFC9-11(a)`, `RFC9-29`):** district,
  block, parcel, channel, edge, and legend text uses plain literal engineering
  terms across all views — never figurative or anthropomorphized metaphors.
- *Violation:* a heatmap legended "test coverage" whose shader mixes in churn
  "for visual interest," or stylized district names ("Downtown Landmarks") in
  one view beside literal names in others.

### CC-VIZ-2 — No decorative element may silently misstate project truth

Decoration is permitted; deception is not. Anything plausibly read as data must
either carry CC-VIZ-1's declarations or be clearly decorative.

- **Data-backed motion & Schematic Mode (`RFC9-50`, amending `SDR-26`'s V0
  ambient-motion limb under `VIS-4`):** unbacked decorative or idle motion is
  forbidden everywhere, and Unknown/unmeasured districts carry zero traffic,
  zero greenery, and zero ambient motion. Motion is reserved for labelled
  finite-duration transitions (3D growth/demolition, view morphing), explicitly
  selected flows (active `RFC9-54` story paths separating `Observed` static
  edges from `Inferred` hops), explicitly user-selected historical playback
  (`RFC9-57`, configurable speed, cadence, and deterministic milestone stepping;
  reduced-motion discrete stepping; no transition frame as truth), camera
  movement, and `RFC9-26`-registered data-backed diorama cues (static
  observed dependency-road traffic pulses never claiming runtime traces,
  measured-window churn cranes pairwise-distinct from `RFC9-32` Execution
  scaffolding and `RFC9-56` speculative wireframes, and non-status-bearing
  maturity greenery obeying `RFC9-33` — halted under `prefers-reduced-motion`
  and strippable via a one-click **Pure Data / Schematic Mode** toggle to zero
  ambient motion).
- **Visual anti-conflation (`RFC9-24`, `RFC9-31`, `RFC9-32`, `RFC9-56`, `RFC9-57`):**
  superseded historical-scene treatment, `A → B` diff shrunk/deleted ghosts,
  non-solid `Inferred` speculative wireframe outlines, and authoritative
  work/construction Execution scaffolding MUST stay visually and textually
  distinct at every zoom.
- *Violation:* idle "activity shimmer" on buildings in an unobserved district,
  or rendering speculative LLM work estimates with the same marks as Execution
  scaffolding or `A → B` diff deletions.

### CC-VIZ-3 — Unknowns are visible, aggregated honestly, never disappeared

Unknown and unmapped regions render visibly with RFC2-24 reasons and resolution
routes (`VIS-1`, `SDR-25`).

- **Unmapped code** aggregates by default with count, reason, and expandable
  detail and never disappears (`RFC9-44`).
- **Deterministic classifier-package quality policy (`D17`, `RFC9-55`):**
  authoritative code-to-capability mapping targets `0` LLM tokens per commit
  through reusable deterministic rules. Submitted classifier-rule packages meet
  a configurable coverage bar (default `>= 90%` of in-scope code files, failing
  closed with `SEC-5`-screened unmapped diagnostics and starter-rule hints),
  without ever blocking observation of undeclared/partially declared projects
  (`RFC9-45`) or hiding remaining unmapped files.
- **Every aggregate** discloses membership count, expansion to members, and the
  full composition tuple bound by `RFC6-17` and `RFC9-43` (cited here rather
  than restated to prevent drift).
- *Violation:* a default filter hiding Unknown regions, an aggregate showing
  "Observed ×30, Unknown ×10" while dropping `reduced-fidelity` or `stale`
  counts, or admitting ad-hoc per-commit LLM guessing to clear the classifier
  bar.

### CC-VIZ-4 — Non-3D paths are co-equal and semantically equivalent

Non-3D views (2D, tabular, keyboard-navigable) are co-equal surfaces answering
the same evaluation (or declared `(A, B)` diff pair), filters, graph, epistemic
states, story steps + screened source context, classifier diagnostics,
speculative estimates, and historical commit provenance as 3D (`SDR-27`,
`v1.md`, `RFC9-46`, `RFC9-48`, `RFC9-54..57`). They may show finer detail than
an aggregated scene, never a different truth.

- *Violation:* a filter, story source card, speculative estimate, or `A → B`
  diff implemented only in 3D so the table shows different rows or omits
  provenance.

### CC-VIZ-5 — Layout is reproducible; geography is stable; analytical planes are labelled

- **Home geography** (`architecture.md`, `SDR-21`, `RFC9-4..18`): anchored to
  capability identities via declared mappings and reusable deterministic rules
  (`RFC9-5`, `RFC9-55`, never raw file paths); refactoring never relocates home
  buildings; repository structure is an overlay (`SDR-23`).
- **Pure layout function:** home coordinates are an order-independent pure
  function of `(declaration set, layout baseline, layout version)` (`RFC9-14`,
  `RFC9-15(b)`). Within a version positions stay fixed; regeneration is full,
  manual, and governed by a VIS-4 adoption (`RFC9-16(d)`). Range-scoped
  historical baselines (`RFC9-14(a)`, `RFC9-57`) are explicit projection inputs
  that never mutate single-snapshot observation records.
- **Analytical planes & multi-topology views** (`D15`, `RFC9-10`, `RFC9-11(a)`):
  grid-like views where position/proximity, height, and color encode declared
  quantitative measures are explicitly selected, deterministic per `(view,
  evaluation)` (or declared historical baseline), plain-labeled, legended, and
  visibly temporary with discoverable return to home (`RFC9-10(c)`).
- **Source-coordinate stories, speculative estimates & history** (`D16`, `D17`,
  `RFC9-53..57`): agents address the city by `file:line_number` resolved against
  the selected evaluation's snapshot with `SEC-5`-screened source context;
  speculative estimates render non-solid `Inferred` under `VIS-6`; commit
  history renders full declared scope with visibly superseded frames, `A → B`
  diff, and `SEC-5`-screened provenance + external forge links.
- **Release-checklist sync (`RFC9-47(a)`):** every Orrery release verifies
  `RFC9-47`'s gates across `RFC9-1..57`, explicitly including `RFC9-29`
  (plain literal labels + `SEC-5` screening across excerpts, diagnostics,
  estimates, and commit provenance), `RFC9-50` (zero unbacked motion anywhere,
  zero traffic/greenery on Unknown/unmeasured districts, pairwise separation of
  Execution scaffolding vs churn cranes vs speculative wireframes, static-edge
  vs unmeasured-runtime disclosure, `prefers-reduced-motion` halt, and Pure
  Data / Schematic Mode zero-motion parity), `RFC9-53..54` (snapshot-bound
  `file:line_number` stories), `RFC9-55` (deterministic classifier bar &
  `RFC9-45` partial-repo legibility), `RFC9-56` (non-solid speculative
  estimation surface & `VIS-6`/`SEC-1`), and `RFC9-57` (zero silent historical
  downsampling, range-scoped grid lock, `A → B` diff parity, external URL
  classification).
- *Violation:* insertion-order-seeded layout churn, adding a capability moving
  an existing one, partial-zone refresh, mutating single-snapshot observation
  records for timelapse stability, or a metric-clustered view lacking its
  analytical-plane marker.
