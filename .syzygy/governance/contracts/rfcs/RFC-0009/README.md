---
id: RFC-0009
title: Orrery (Map Surface) — contract package index
status_source: owner-act-record
package: RFC-0009
modules: [semantic-geography, visual-grammar-and-lenses, interaction-parity-and-release]
clauses: RFC9-1..RFC9-57 (sub-clauses RFC9-8(a), RFC9-9(a), RFC9-9(b), RFC9-11(a), RFC9-13(a), RFC9-14(a), RFC9-15(b), RFC9-16(d), RFC9-47(a); no gaps, no retired numbers, no merges)
implementation_boundary:
  kind: requires-openspec
  clause: RFC9-52
governs: [map-surface, home-geography, analytical-planes, multi-topology-grid, optional-resources, layout-determinism, placement, portfolio-layout-governance, identity-counting, reserved-palette, channel-registry, lenses, scene-profiles, scenarios, aggregation, unmapped-code, non-3d-equivalence, release-gates, motion, source-coordinate-interaction, llm-story-backend, deterministic-mapping-rules, classifier-rule-packages, speculative-estimation-surface, historical-timeline-and-diff]
applies_to: [orrery, machine-clients]
depends_on: [RFC-0001, RFC-0002, RFC-0003, RFC-0004, RFC-0005, RFC-0006, RFC-0007, RFC-0008]
tags: [surface, spatial, legend-fidelity, unknown, determinism, sdr-19, sdr-20, sdr-21, sdr-22, sdr-23, sdr-24, sdr-25, sdr-26, sdr-27, vis-1, vis-5, vis-6, vis-7, sec-1, sec-2, sec-3, sec-4, sec-5]
---

# RFC 0009 — Orrery (Map Surface)

**Status:** Accepted foundational contract (Wave B, 2026-08-17; governed under
post-D10 VIS-4 — agent adoptions in `decisions/AGENT-ADOPTIONS.md`, owner
decisions in the four owner classes). Extended for D15/D16 by A-518 and D17 by
A-521. Full pre-compaction history lives at tag `compact-archive/2026-12-governance`.

**Serves:** VIS-1, VIS-2, VIS-3, VIS-4, VIS-5, VIS-6, VIS-7; SEC-1, SEC-2,
SEC-3, SEC-4, SEC-5; `vision.md` (D15, D16, D17), `architecture.md` (D1, D16),
`v1.md` (D16, D17); SDR-3, SDR-19..27, SDR-29..30, SDR-33.

Orrery is the **map surface**: a navigable, grid-like 3D/2D spatial city
projection of a project's codebase (and optional non-code resources such as
specs and docs) across space, commit history, and speculative futures, legended
with plain literal engineering labels for truthful spatial comprehension. Its
named enemy is **spectacle displacing truth**. This package binds semantics and
determinism obligations only — never a graphics engine, layout algorithm, or
visual style (RFC9-2).

## Clause lookup

Every clause identity lives in exactly one module; ranges are contiguous and
disjoint over `RFC9-1..RFC9-57` (lettered sub-clauses live with their parent
integer; new clauses take integers from `58` onward; amend in place, never
renumber).

| Module | File | Clauses |
|---|---|---|
| 1 — semantic geography | [`semantic-geography.md`](semantic-geography.md) | `RFC9-1..RFC9-23` (incl. `8(a)`, `9(a)`, `9(b)`, `11(a)`, `13(a)`, `14(a)`, `15(b)`, `16(d)`) |
| 2 — visual grammar and lenses | [`visual-grammar-and-lenses.md`](visual-grammar-and-lenses.md) | `RFC9-24..RFC9-45` |
| 3 — interaction parity and release | [`interaction-parity-and-release.md`](interaction-parity-and-release.md) | `RFC9-46..RFC9-57` (incl. `47(a)`) |

## Load-bearing invariants (non-normative; clauses govern)

- **Capability-anchored home geography & deterministic mapping rules** — home
  position binds to declared capability identity, never file paths or metrics;
  mapping code onto declared capabilities uses reusable deterministic declared
  rules (`RFC9-5`, `RFC9-55`); layout is a pure, order-independent function of
  `(declaration set, layout baseline, layout version)` and append-stable within
  a version, with range-scoped historical baselines passed as explicit
  projection inputs (`RFC9-4..18`).
- **Plain-labeled multi-topology views & optional resources** — analytical
  planes may independently bind **Height**, **Color**, and **Proximity** across
  views (*Code Maturity* vs *Lines of code*) and include legended non-code
  resources (e.g. specs, docs), using plain literal engineering labels with a
  persistent analytical-plane marker and return to home (`RFC9-10`, `RFC9-11`,
  `RFC9-11(a)`, `RFC9-29`).
- **Source-coordinate interaction & LLM stories** — while the spatial surface
  stays capability-anchored, the interaction and story backend accepts
  `file:line_number` coordinates directly, resolves them deterministically
  against the selected evaluation's snapshot with `SEC-5`-screened source
  context, and renders guided LLM propagation stories as non-authoritative
  overlays with Inferred provenance (`RFC9-53`, `RFC9-54`).
- **Classifier packages, speculative estimates, & deterministic history** —
  submitted classifier-rule packages meet a configurable coverage bar (default
  `>= 90%`) without blocking partially declared projects (`RFC9-45`, `RFC9-55`);
  LLM/tool speculative estimates render as non-solid `Inferred` wireframes
  compliant with `VIS-6` and separate from Execution state (`RFC9-24`, `RFC9-32`,
  `RFC9-40`, `RFC9-56`); deterministic commit history never silently downsamples
  and supports grid-locked `A → B` comparison with `SEC-5`-screened provenance
  and external forge links (`RFC9-41`, `RFC9-49`, `RFC9-57`).
- **Unknown is first-class; channels fail closed** — every channel is registered
  and legended from its registry; unregistered channels do not render; Unknown
  never renders green, zero, or absent at any scale, and the unmapped district
  never vanishes (`RFC9-24..35`, `RFC9-42..45`).
- **Non-3D parity, self-maintaining gates, and OpenSpec boundary** — 2D/tabular
  and machine views are co-equal (`RFC9-46`, `RFC9-48`); every release-blocking
  obligation routes to `RFC9-47` in the same logical change (`RFC9-47(a)`); no
  user-observable Orrery work is scheduled solely from this RFC (`RFC9-52`).

## Governance gates (VIS-4)

- **Agent-adopted (`AGENT-ADOPTIONS.md`, fail-closed if absent):** layout
  version registries (`RFC9-8(a)`, `RFC9-18`), layout version changes
  (`RFC9-16(d)`), channel registries (`RFC9-26`), promoted lenses/analytical
  planes/profile relations (`RFC9-35`), deterministic classifier-rule packages
  and configurable coverage-bar policy updates (`RFC9-55`), walkthrough
  judgments for non-release checks (`RFC9-45`), and reviewed N/A judgments
  (`RFC9-52`).
- **Owner-decided (`VIS-4` owner classes):** release policies, release
  walkthrough waivers, and exposing machine/MCP endpoints beyond the tailnet
  (`RFC9-45`, `RFC9-54..56`, `SEC-1`, Owner-Class 4); writes of mapping rules
  or proposals into unowned repos (`RFC9-55`, `RFC9-56`, `SEC-4`, Owner-Class
  3); any change weakening `SEC-5` secret exclusion across labels, source
  excerpts, diagnostics, estimates, or commit provenance (`RFC9-29`,
  `RFC9-54..57`, Owner-Class 2); and any doctrine change (Owner-Class 1).

## Violation cases and open items

- **Violation cases:** `1–5`, `3a`, `3b` → module 1 §7; `6–10` → module 2 §5;
  `11–15` → module 3 §5.
- **Open items (owned in module 1 §8):** `q2` (confirm `RFC9-20`
  placement-undeclared aggregation over minted sticky home) and the `RFC1-7` /
  `RFC1-26` profile-relation gate follow-on (safe meanwhile under `RFC9-26`
  fail-closed rendering).
- **Not this RFC's:** graphics engines, layout algorithms, concrete visual
  styles/hues, lens metric formulas, V1 gap objects, certificates (post-V1),
  and live fleet streaming (deferred mandate).
