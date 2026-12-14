---
id: RFC-0009
title: Orrery (Map Surface) — non-3D equivalence, release gates, performance, motion, interaction, phase boundary
status_source: owner-act-record
module: interaction-parity-and-release
clauses: RFC9-46..RFC9-54 (sub-clause RFC9-47(a); no gaps, no retirements)
governs: [non-3d-equivalence, accessibility-parity, release-gate, gate-registry-maintenance, performance-budget, declared-scope-narrowing, motion, illumination, openspec-phase-boundary, source-coordinate-interaction, llm-story-backend]
applies_to: [orrery, machine-clients]
depends_on: [RFC-0001, RFC-0002, RFC-0003, RFC-0006, RFC-0007, RFC-0008]
tags: [surface, equivalence, accessibility, release-gate, sdr-26, sdr-27, vis-1, vis-6, vis-7]
---

# RFC 0009 — Orrery: interaction parity, LLM stories, release gates, and phase boundary

**Status:** Accepted foundational contract (module 3 of 3; package index:
[`README.md`](README.md)). Governed under VIS-4; extended for D15/D16 by A-518.

**Serves:** VIS-1, VIS-2, VIS-4, VIS-6, VIS-7; `vision.md` (Performance, D15),
`architecture.md` (exact 2D/tabular equivalents, D16), `v1.md` (keyboard
navigation, comprehension test, D16); SDR-26, SDR-27.

This module governs **how Orrery is verified, navigated, driven by LLMs, and
bounded at the OpenSpec seam**: non-3D views are co-equal, `file:line_number`
source coordinates drive interaction and LLM stories, `RFC9-47` maintains the
release-gate registry, and `RFC9-52` stops RFC prose from scheduling code work
without a spec.

## 1. Non-3D equivalence, release gates, and accessibility (SDR-27)

**RFC9-46.** Non-3D views (2D, tabular) are **co-equal product surfaces** (the
precision, debugging, and screen-reader paths), never derived exports. For one
`(evaluation, scenario context, lens, declared filter scope)`, 3D and non-3D
views are equivalent per RFC6-22/23: same entity set, edges, epistemic states
(label + tier + reason + freshness + sibling surface states), counts,
`challenge-pending` disclosure, evidence links, scenario context, both
work-state fields when the work overlay is active (normalized + RFC2-18 chain
state, RFC9-32), every rendered `declared-dependency` edge's RFC9-9(b)
positional-expression state, and both RFC9-15(b) backlog partition counts
(read from the recorded base layout RFC2-6, never fabricated as `0` by a table).
Non-3D views may expose finer detail than an aggregated scene (disclosed, never
contradicting). *(Note: this tuple is hand-maintained alongside RFC6-22; new
actionable surface-local fields must be added here explicitly.)*

**RFC9-47.** **The equivalence gate is a release check** for Syzygy's own
releases, alongside:

- **Equivalence & non-visual parity:** 3D/non-3D agreement (RFC9-46) and full
  keyboard navigation, tabular screen-reader parity, textual epistemic labels,
  and reduced-motion honoring (RFC9-48);
- **Layout stability & determinism:** two-run determinism (RFC9-14),
  declaration-permutation order-independence (RFC9-15(b)), baseline recording &
  reproducibility (RFC9-14(a)), refactor stability (RFC9-17), append-stability
  (RFC9-15), full-not-scoped regeneration (RFC9-15(b)), recorded RFC9-16(d)
  equivalence-check proof when claiming the carve-out, and stale-layout saved
  camera refusal (RFC9-13(a));
- **Proximity, backlog & relation separation:** `not-honored` rendering +
  unplaced-endpoint Unknown check (RFC9-9(b)), partitioned backlog on both
  surfaces (RFC9-15(b), RFC9-46), three-line residual-adjacency legend and
  reader-decidability at full AND reduced/filtered/narrowed fidelity
  (RFC9-9(a)), and declared-vs-observed relation separation on a portfolio
  fixture (RFC9-9, RFC1-25);
- **Palette, legends, Unknowns & aggregates:** fail-closed registry-generated
  legends and encoding explainability (RFC9-3, RFC9-26), Unknown visibility at
  element and aggregate scale (RFC9-27, RFC9-43), earned empty-plot coverage
  records across every hierarchy level and scenario (RFC9-27), LOD epistemic
  invariance (RFC9-42), no double-counting (RFC9-21), primary-only Unknown
  reason attribution with secondary annotations separate (RFC9-43, RFC6-17),
  proposed-scene exclusivity refusal and proposed-never-solid check per zoom/
  profile (RFC9-40), and two-field work-state separation across every chain
  outcome producible by the release (RFC9-32, RFC2-17);
- **Trust floor, motion & walkthrough:** link resolution for every map entity
  (VIS-7), secret exclusion including minimum-aggregation granularity (RFC9-29),
  no-masquerade analytical-plane marker check (RFC9-11), no ambient motion at
  V0 (RFC9-50), and fail-closed walkthrough execution/judgment/policy checks
  (RFC9-45);
- **Multi-topology grid views & optional resources (RFC9-11(a)):** switching
  quantitative views (*Code Maturity* vs *Lines of code*) preserves per-view
  determinism, generated Height/Color/Proximity legends, Unknown rendering,
  legended separation of optional non-code resources (e.g. docs) from code, and
  the analytical-plane marker;
- **Source-coordinate interaction parity (RFC9-53):** `file:line_number` inputs
  resolve deterministically to the exact city anchor (capability plot, shared
  component, unmapped district, or optional resource) identically across 3D,
  non-3D, and machine views; out-of-snapshot coordinates disclose as unresolved;
  secret-excluded paths obey SEC-5/RFC9-29;
- **LLM story-overlay honesty & parity (RFC9-54):** rendered stories never
  mutate status, counts, or home coordinates; LLM-supplied hops/commentary
  render visibly and textually marked **Inferred** (never conflated with
  Observed edges or runtime traces); unresolved steps stay visible; non-3D
  views expose an equivalent keyboard-navigable step sequence with
  reduced-motion support.

**RFC9-47(a) — The registry maintains itself or it is wrong.** (1) Any
amendment creating, removing, or changing a release-blocking obligation on
Orrery MUST update RFC9-47 (and craft-and-care's release checklist) **in the
same logical change** — spanning all three modules. (2) Every release runs and
records a **registry-completeness check** walking every release-blocking or
fixture-tested obligation in RFC 0009 (and consumed cross-RFC gates) to confirm
it is in RFC9-47 or explicitly recorded out-of-scope with reason.

**RFC9-48.** **Non-visual parity.** Every rendered distinction has a non-visual
path: full keyboard navigation of every action without pointer/camera, tabular
equivalent as the screen-reader surface, **textual epistemic labels for every
state** (beyond RFC9-27's two-carrier rule), reduced-motion with no loss of
meaning, and maintained text contrast. Accessibility is a truth requirement.

## 2. Performance and motion (SDR-26)

**RFC9-49.** Responsiveness budgets and available narrowing scopes are declared
per scene class in the surface spec before V0 ships. When a budget cannot be
met, Orrery degrades **only by selecting a declared narrowing scope**, rendered
narrowed identically in 3D and non-3D views and carried in the answer envelope
as a declared RFC6-16 filter — never improvised from device capability at
render time. Silent decimation, silent entity dropping, and stripping epistemic
carriers for speed are forbidden (VIS-1 rank 4 only, never rank 1). **Truth is
never purchased with frame rate.**

**RFC9-50.** **No ambient motion at V0.** Motion is reserved for labelled
transitions, explicitly selected flows (including active story paths), and
camera movement (SDR-26). Any later motion obeys RFC9-37 (capture window,
stops-and-marks on staleness, never synthesized, never sole carrier,
reduced-motion honored).

**RFC9-51.** Illumination and highlight are personal interaction state
(selection, search hits, cross-surface highlight RFC6-3, active story focus) —
never truth-bearing, and legended as such.

## 3. Authority boundary at the OpenSpec seam

**RFC9-52 — This contract schedules nothing.** No implementation work for
user-observable Orrery behavior may be scheduled solely from this RFC: every
observable consequence of **every clause of this contract other than this one**
(spanning all three modules, without a fixed numeric range) must map either to
an adopted OpenSpec requirement/scenario under `openspec/**` or to an explicit
**reviewed N/A judgment** recorded under `decisions/` and adopted under VIS-4
(absent adoption, the consequence stays unmapped and Unknown). The surface spec
delivers a per-consequence clause-to-requirement coverage matrix (review
material, never authority).

## 4. Source-coordinate interaction and LLM story backend (D15, D16)

**RFC9-53 — Source-coordinate interaction interface (`file:line_number`).**
Although home geography stays anchored to declared capability identities
(RFC9-4), Orrery's human and machine interaction interfaces MUST accept source
coordinates directly as **`file:line_number`** (plus file paths and line ranges
for code and optional non-code resources such as docs) — never requiring an
agent or LLM to know or guess Syzygy's capability IDs or inferred capabilities
(`architecture.md` D16, `v1.md` D16).

- **Deterministic resolution (VIS-7):** for an identified `(evaluation, view)`,
  each `file:line_number` resolves deterministically against the captured
  source snapshot to its rendered city anchor (capability-mapped plot/building
  RFC9-4, shared component RFC9-19, unmapped-district building RFC9-44, or
  optional non-code resource parcel RFC9-11(a)).
- **Fail-honest on unresolved or excluded inputs:** out-of-snapshot paths/lines
  disclose explicitly as unresolved (never dropped or snapped to a neighbour);
  secret-excluded paths (SEC-5, RFC9-29) return only the sealed exclusion
  disclosure without content or per-file match counts.
- **Cross-surface parity (RFC9-46, RFC9-48):** 3D, 2D, tabular, and machine
  views return identical target anchors and resolution outcomes.

**RFC9-54 — LLM-friendly story-rendering backend.** Orrery exposes a machine-
and LLM-addressable story backend accepting an ordered story specification —
for example, a chain of `file:line_number` references showing how a function
call propagates across functions in imported modules, with optional step labels
or commentary — and renders it as a guided **story overlay** inside the active
city view (`vision.md` D15, D16).

- **Presentation overlay, never status (VIS-6; `trust-and-evidence.md`):**
  stories are non-authoritative presentation state using RFC9-50 selected-flow
  and RFC9-51 highlight rules; they NEVER alter home coordinates, capability
  anchoring, status claims, counts, or convergence state.
- **Epistemic separation (VIS-1, VIS-2, RFC9-30):** every step resolves via
  RFC9-53 with unresolved steps kept visibly marked in the sequence;
  LLM-authored commentary and any transition edge supplied solely by an LLM
  (without deterministic snapshot/static-analysis or captured-trace backing)
  MUST render visually and textually marked **Inferred** with inference
  provenance — never indistinguishable from Observed dependency edges (RFC9-9,
  RFC1-25) or captured runtime flows (RFC9-33, RFC9-37).
- **Non-3D & accessibility parity (RFC9-46, RFC9-48):** every active story
  renders as an equivalent ordered, keyboard-navigable step sequence in
  2D/tabular views with full textual epistemic labels, step resolution state,
  and reduced-motion support.

## 5. Violation cases (module-owned)

11. *(RFC9-46/49)* Scene and table disagree on freshness or counts; 3D silently
    narrows scope while table stays full-scope.
12. *(RFC9-53/54)* Interaction/story backend requires capability IDs instead of
    accepting `file:line_number`; out-of-snapshot lines drop or snap silently;
    LLM-supplied call chains render as Observed edges without Inferred
    provenance; or a story overlay alters district status or coordinates.

*(Cases 1–5, 3a, 3b → module 1 §7; cases 6–10 → module 2 §5.)*

*End of module 3 (`RFC9-46..RFC9-54` + `RFC9-47(a)`). Highest clause in use:
`RFC9-54`; next free integer: `55`. Amend in place, never renumber.*
