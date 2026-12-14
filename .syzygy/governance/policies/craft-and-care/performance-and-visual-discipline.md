> **Approved** — owner decision D2 (2026-08-01), aligned with VIS-4 (D10), D15, and D16. **This directory (`.syzygy/governance/policies/craft-and-care/`) is the canonical home of these policies.**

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
  truncation, or lazy evaluation only when disclosed on-surface).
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
- *Violation:* a heatmap legended "test coverage" whose shader mixes in churn
  "for visual interest."

### CC-VIZ-2 — No decorative element may silently misstate project truth

Decoration is permitted; deception is not. Anything plausibly read as data must
either carry CC-VIZ-1's declarations or be clearly decorative.

- **Motion reads as change:** motion is reserved for labelled transitions,
  explicitly selected flows (including active LLM story paths, `RFC9-50`), and
  camera movement; no ambient motion at V0 (`SDR-26`).
- *Violation:* idle "activity shimmer" on buildings in an unobserved district.

### CC-VIZ-3 — Unknowns are visible, aggregated honestly, never disappeared

Unknown and unmapped regions render visibly with RFC2-24 reasons and resolution
routes (`VIS-1`, `SDR-25`).

- **Unmapped code** aggregates by default with count, reason, and expandable
  detail and never disappears (`RFC9-44`).
- **Every aggregate** discloses membership count, expansion to members, and the
  full composition tuple bound by `RFC6-17` and `RFC9-43` (cited here rather
  than restated to prevent drift).
- *Violation:* a default filter hiding Unknown regions, or an aggregate showing
  "Observed ×30, Unknown ×10" while dropping `reduced-fidelity` or `stale`
  counts.

### CC-VIZ-4 — Non-3D paths are co-equal and semantically equivalent

Non-3D views (2D, tabular, keyboard-navigable) are co-equal surfaces answering
the same evaluation, filters, graph, epistemic states, and story sequences as
3D (`SDR-27`, `v1.md`, `RFC9-46`, `RFC9-48`, `RFC9-54`). They may show finer
detail than an aggregated scene, never a different truth.

- *Violation:* a filter or story step view implemented only in 3D so the table
  shows different rows or omits story provenance.

### CC-VIZ-5 — Layout is reproducible; geography is stable; analytical planes are labelled

- **Home geography** (`architecture.md`, `SDR-21`, `RFC9-4..18`): anchored to
  capability identities (never file paths); refactoring never relocates home
  buildings; repository structure is an overlay (`SDR-23`).
- **Pure layout function:** home coordinates are an order-independent pure
  function of `(declaration set, layout baseline, layout version)` (`RFC9-14`,
  `RFC9-15(b)`). Within a version positions stay fixed; regeneration is full,
  manual, and governed by a VIS-4 adoption (`RFC9-16(d)`).
- **Analytical planes & multi-topology views** (`D15`, `RFC9-10`, `RFC9-11(a)`):
  grid-like views where position/proximity, height, and color encode declared
  quantitative measures are explicitly selected, deterministic per `(view,
  evaluation)`, legended, and visibly temporary with discoverable return to
  home (`RFC9-10(c)`).
- **Source-coordinate interaction & stories** (`D16`, `RFC9-53`, `RFC9-54`):
  agents address the city by `file:line_number` without needing capability IDs;
  rendered LLM stories stay non-authoritative overlays with Inferred provenance.
- *Violation:* insertion-order-seeded layout churn, adding a capability moving
  an existing one, partial-zone refresh, or a metric-clustered view lacking its
  analytical-plane marker.
