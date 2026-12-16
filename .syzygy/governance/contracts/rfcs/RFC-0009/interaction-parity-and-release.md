---
id: RFC-0009
title: Orrery (Map Surface) — non-3D equivalence, release gates, performance, motion, interaction, phase boundary
status_source: owner-act-record
module: interaction-parity-and-release
clauses: RFC9-46..RFC9-57 (sub-clause RFC9-47(a); no gaps, no retirements)
governs: [non-3d-equivalence, accessibility-parity, release-gate, gate-registry-maintenance, performance-budget, declared-scope-narrowing, motion, illumination, openspec-phase-boundary, source-coordinate-interaction, llm-story-backend, deterministic-mapping-rules, classifier-rule-packages, speculative-estimation-surface, historical-timeline-and-diff]
applies_to: [orrery, machine-clients]
depends_on: [RFC-0001, RFC-0002, RFC-0003, RFC-0006, RFC-0007, RFC-0008]
tags: [surface, equivalence, accessibility, release-gate, sdr-26, sdr-27, vis-1, vis-5, vis-6, vis-7, sec-1, sec-2, sec-3, sec-4, sec-5]
---

# RFC 0009 — Orrery: interaction parity, LLM stories, release gates, and phase boundary

**Status:** Accepted foundational contract (module 3 of 3; package index:
[`README.md`](README.md)). Governed under VIS-4; extended for D15/D16 by A-518
and D17 by A-521.

**Serves:** VIS-1, VIS-2, VIS-4, VIS-5, VIS-6, VIS-7; SEC-1, SEC-2, SEC-3,
SEC-4, SEC-5; `vision.md` (Performance, D15, D17), `architecture.md` (exact
2D/tabular equivalents, D16), `v1.md` (keyboard navigation, comprehension test,
D16, D17); SDR-26, SDR-27.

This module governs **how Orrery is verified, navigated, driven by LLMs, and
bounded at the OpenSpec seam**: non-3D views are co-equal, `file:line_number`
source coordinates drive interaction and LLM stories, deterministic classifier
packages, speculative work estimates, and commit-history diffs carry explicit
machine/UI contracts (`RFC9-55..57`), `RFC9-47` maintains the release-gate
registry, and `RFC9-52` stops RFC prose from scheduling code work without a
spec.

## 1. Non-3D equivalence, release gates, and accessibility (SDR-27)

**RFC9-46.** Non-3D views (2D, tabular) are **co-equal product surfaces** (the
precision, debugging, and screen-reader paths), never derived exports. For one
`(evaluation [or declared (evaluation A, evaluation B) diff pair], scenario
context, lens, declared filter/commit scope)`, 3D and non-3D views are
equivalent per RFC6-22/23: same entity set, edges, epistemic states (label +
tier + reason + freshness + sibling surface states), counts,
`challenge-pending` disclosure, evidence links, scenario context (closed to
RFC6-24's `base`, `proposed`, and `historical` — neither `A → B` comparison nor
RFC9-56 speculative overlays mints a fourth context), both work-state fields
when the work overlay is active (normalized + RFC2-18 chain state, RFC9-32),
every rendered `declared-dependency` edge's RFC9-9(b) positional-expression
state, both RFC9-15(b) backlog partition counts (read from the recorded base
layout RFC2-6, never fabricated as `0` by a table), active story steps with
resolution state and `SEC-5`-screened source context/annotations (RFC9-53/54),
classifier-package coverage status and unmapped-code diagnostics (RFC9-55),
active speculative work estimates with exclusivity group and `VIS-6` provenance
(RFC9-56), and historical evaluation provenance, declared commit scope, and
`A → B` diff classifications (RFC9-57). Non-3D views may expose finer detail
than an aggregated scene (disclosed, never contradicting). *(Note: this tuple
is hand-maintained alongside RFC6-22; new actionable surface-local fields must
be added here explicitly.)*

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
  proposed-scene exclusivity refusal, proposed-never-solid check per zoom/
  profile, and mutual visual/textual separation among superseded historical
  scenes, `A → B` diff ghosts, speculative wireframe outlines, and Execution
  scaffolding (RFC9-24, RFC9-32, RFC9-40, RFC9-56, RFC9-57), and two-field
  work-state separation across every chain outcome producible by the release
  (RFC9-32, RFC2-17);
- **Trust floor, labels, motion & walkthrough:** link resolution for every map
  entity (VIS-7), plain literal engineering labels across all views and `SEC-5`
  secret exclusion including minimum-aggregation granularity across labels,
  source excerpts, diagnostics, estimates, and commit provenance (RFC9-29,
  RFC9-54..57), no-masquerade analytical-plane marker check (RFC9-11),
  data-backed motion discipline (zero unbacked motion anywhere, zero
  traffic/greenery/ambient motion on Unknown/unmeasured districts, pairwise
  separation of Execution scaffolding vs churn cranes vs speculative wireframes,
  static-edge vs unmeasured-runtime disclosure, `prefers-reduced-motion` stop,
  Pure Data / Schematic Mode zero-motion parity, and explicitly selected
  historical playback, RFC9-50, RFC9-57), and fail-closed walkthrough
  execution/judgment/policy checks (RFC9-45);
- **Multi-topology grid views & optional resources (RFC9-11(a)):** switching
  quantitative views (*Code Maturity* vs *Lines of code*) preserves per-view
  determinism, plain literal engineering labels, generated
  Height/Color/Proximity legends, Unknown rendering, legended separation of
  optional non-code resources (e.g. specs, docs) from code, and the
  analytical-plane marker;
- **Source-coordinate interaction parity (RFC9-53):** `file:line_number` inputs
  resolve deterministically against the selected evaluation's snapshot
  (including historical evaluations, never silently `HEAD`) to the exact city
  anchor (capability plot, shared component, unmapped district, or optional
  resource) identically across 3D, non-3D, and machine views; out-of-snapshot
  coordinates disclose as unresolved; secret-excluded paths obey SEC-5/RFC9-29;
- **LLM story-overlay honesty, source context & parity (RFC9-54):** rendered
  stories never mutate status, counts, or home coordinates; resolved steps
  ground in `SEC-5`-screened source context and optional annotations;
  LLM-supplied commentary and unbacked inferred hops render visibly and
  textually marked **Inferred** with provenance (never conflated with Observed
  edges or runtime traces); unresolved steps stay visible; non-3D views expose
  an equivalent keyboard-navigable step sequence with reduced-motion support;
- **Deterministic classifier-rule packages & quality bar (RFC9-55):**
  authoritative mapping runs deterministically with zero per-commit LLM
  placement; submitted classifier-rule packages fail closed below the
  configured coverage bar (default `>= 90%`) with `SEC-5`-screened unmapped
  diagnostics while never blocking observation of undeclared or partially
  declared projects (`RFC9-45`) or hiding remaining unmapped files (`RFC9-44`);
- **Speculative work estimation surface (RFC9-56):** typed MCP/API estimate
  endpoints enforce `SEC-1` auth/origin and `SEC-5` screening; estimates render
  as non-solid `Inferred` wireframes (and co-equal non-3D rows) honoring
  `RFC9-40` exclusivity groups and `VIS-6` storage bounds, never solid or
  green, never altering observed counts, home geography, or Execution state;
- **Deterministic history, grid continuity & `A → B` visual diff (RFC9-57):**
  full declared commit range renders with zero silent downsampling (declared
  narrowing only per `RFC9-49`), verified tree-identical to VCS without
  executing observed code (`SEC-3`); range-scoped baselines lock existing lots
  without mutating single-snapshot observation records (`RFC9-14(a)`); frames
  render visibly superseded; `A → B` diff distinguishes added/grown/shrunk/
  deleted geometry with non-3D parity; commit scrubber provenance is
  `SEC-5`-screened and external forge links are classified as external URLs.

**RFC9-47(a) — The registry maintains itself or it is wrong.** (1) Any
amendment creating, removing, or changing a release-blocking obligation on
Orrery MUST update RFC9-47 (and craft-and-care's release checklist) **in the
same logical change** — spanning all three modules. (2) Every release runs and
records a **registry-completeness check** walking every release-blocking or
fixture-tested obligation in RFC 0009 (and consumed cross-RFC gates) to confirm
it is in RFC9-47 or explicitly recorded out-of-scope with reason.

**RFC9-48.** **Non-visual parity.** Every rendered distinction — including
story source-context windows (RFC9-54), classifier-package diagnostics
(RFC9-55), speculative work estimate rows (RFC9-56), and historical scrubber
provenance and `A → B` diff listings (RFC9-57) — has a non-visual path: full
keyboard navigation of every action without pointer/camera, tabular equivalent
as the screen-reader surface, **textual epistemic labels for every state**
(beyond RFC9-27's two-carrier rule), reduced-motion with no loss of meaning,
and maintained text contrast. Accessibility is a truth requirement.

## 2. Performance and motion (SDR-26)

**RFC9-49.** Responsiveness budgets and available narrowing scopes (including
explicit commit-range or stride narrowing for history, RFC9-57) are declared
per scene class in the surface spec before V0 ships. When a budget cannot be
met, Orrery degrades **only by selecting a declared narrowing scope**, rendered
narrowed identically in 3D and non-3D views and carried in the answer envelope
as a declared RFC6-16 filter — never improvised from device capability at
render time. Silent decimation, silent commit-history downsampling, silent
entity dropping, and stripping epistemic carriers for speed are forbidden
(VIS-1 rank 4 only, never rank 1). **Truth is never purchased with frame rate.**

**RFC9-50.** **Data-backed motion discipline and Schematic Mode** *(amends the
pre-D10 V0 ambient-motion limb of `SDR-26` under VIS-4)*. Unbacked decorative
or idle motion is forbidden everywhere, and Unknown/unmeasured districts MUST
exhibit zero traffic, zero greenery, and zero ambient motion. Motion is
permitted only for: (a) labelled finite-duration transitions (including 3D
growth, demolition, and metric-view morphing), (b) explicitly selected flows
(including active `RFC9-54` story paths, keeping `Inferred` unbacked hops
visually distinct from `Observed` static edges), (c) explicitly user-selected
historical timeline playback (with configurable speed, cadence, and
deterministic milestone stepping, RFC9-57; no transition frame is a truth
claim), (d) camera movement (SDR-26), and (e) `RFC9-26`-registered data-backed
living-city diorama cues — static dependency-road traffic pulses (disclosed as
static observed import/call coupling, never live runtime traces), recent-churn
activity cranes (with declared commit/time window, visually distinct from both
`RFC9-32` Execution scaffolding and `RFC9-56` speculative wireframes), and
non-status-bearing maturity greenery obeying `RFC9-33` — strictly gated on a
declared measured signal, full `prefers-reduced-motion` halt, never serving as
sole carrier of any epistemic/quantitative fact, and strippable via a
one-click **Pure Data / Schematic Mode** toggle to zero ambient motion on
demand. Any later Factory captured-trace motion obeys RFC9-37 (capture window,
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

## 4. Source coordinates, stories, classifier packages, speculative estimates, and history (D15, D16, D17)

**RFC9-53 — Source-coordinate interaction interface (`file:line_number`).**
Although home geography stays anchored to declared capability identities
(RFC9-4), Orrery's human and machine interaction interfaces MUST accept source
coordinates directly as **`file:line_number`** (plus file paths and line ranges
for code and optional non-code resources such as specs and docs) — never
requiring an agent or LLM to know or guess Syzygy's capability IDs or inferred
capabilities (`architecture.md` D16, `v1.md` D16).

- **Deterministic snapshot-bound resolution (VIS-7):** for an identified
  `(evaluation, view)` — including any selected historical evaluation
  (RFC9-57), never silently defaulting to `HEAD` — each `file:line_number`
  resolves deterministically against that evaluation's captured source snapshot
  to its rendered city anchor (capability-mapped plot/building RFC9-4, shared
  component RFC9-19, unmapped-district building RFC9-44, or optional non-code
  resource parcel RFC9-11(a)).
- **Fail-honest on unresolved or excluded inputs:** out-of-snapshot paths/lines
  disclose explicitly as unresolved (never dropped or snapped to a neighbour);
  secret-excluded paths (SEC-5, RFC9-29) return only the sealed exclusion
  disclosure without content or per-file match counts.
- **Cross-surface parity (RFC9-46, RFC9-48):** 3D, 2D, tabular, and machine
  views return identical target anchors and resolution outcomes.

**RFC9-54 — LLM-friendly story-rendering backend.** Orrery exposes a machine-
and LLM-addressable story backend (enforcing SEC-1 auth/origin/CSRF on browser
and machine endpoints and SEC-2 declared-provider rules for any LLM caller)
accepting an ordered story specification — for example, a chain of
`file:line_number` references showing how a function call propagates across
functions in imported modules, with optional step labels or annotations — and
renders it as a guided **story overlay** inside the active city view
(`vision.md` D15, D16, D17).

- **Presentation overlay, never status (VIS-6; `trust-and-evidence.md`):**
  stories are non-authoritative presentation state using RFC9-50 selected-flow
  and RFC9-51 highlight rules; they NEVER alter home coordinates, capability
  anchoring, status claims, counts, or convergence state.
- **Source grounding & epistemic separation (VIS-1, VIS-2, SEC-5, RFC9-29/30):**
  every step resolves via RFC9-53 against the selected evaluation's snapshot
  and grounds resolved steps in `SEC-5`-screened source context (such as an
  enclosing-function snippet with optional annotations); unresolved steps stay
  visibly marked in the sequence; LLM-authored commentary and any unbacked
  LLM-supplied (inferred) transition hop (without deterministic snapshot/static
  or captured-trace backing) MUST render visually and textually marked
  **Inferred** with provenance — never indistinguishable from Observed
  dependency edges (RFC9-9, RFC1-25) or captured runtime flows (RFC9-33,
  RFC9-37).
- **Non-3D & accessibility parity (RFC9-46, RFC9-48):** every active story
  renders as an equivalent ordered, keyboard-navigable step sequence with its
  screened source context and annotations in 2D/tabular views, full textual
  epistemic labels, step resolution state, and reduced-motion support.

**RFC9-55 — Deterministic capability-mapping rules and classifier-package quality bar (D17).**
For projects declaring capabilities, authoritative mapping of code (and optional
resources) onto declared capability IDs belongs strictly to the deterministic
observation layer via reusable declared rule packages (`RFC9-5`, `VIS-7`; never
ad-hoc per-commit LLM inference).

- **Submission interface & configurable coverage bar:** Orrery exposes a
  machine/MCP classifier-rule validation and submission interface (whose tool
  guidance directs agents to author reusable deterministic rules rather than
  classifying commits ad hoc) enforcing a **configurable minimum classified-code
  coverage bar (default `>= 90%` of in-scope code files)** on submitted rule
  packages. Submissions below the configured bar fail closed with
  `SEC-5`-screened unmapped-code diagnostics (`RFC9-29`, respecting minimum
  aggregation where secret-matched) and deterministic starter-rule suggestions,
  never silently passing or hiding unmapped files.
- **Partial and undeclared projects stay legible (`RFC9-44`, `RFC9-45`):** the
  submission bar governs classifier rule packages submitted for declared
  projects; it NEVER blocks observation of undeclared or partially declared
  projects, and remaining unmapped code always renders visibly Unknown in the
  unmapped district.
- **Authority & security (`VIS-4`, `VIS-5`, `SEC-1`, `SEC-3`, `SEC-4`, `SEC-5`):**
  adopted rule packages live under `.syzygy/**` (recorded via
  `AGENT-ADOPTIONS.md`; writes into unowned repos require owner consent per
  `SEC-4`); rule evaluation executes zero observed project code (`SEC-3`);
  machine endpoints enforce `SEC-1` auth/origin/CSRF and `SEC-5` screening.

**RFC9-56 — Speculative work estimation surface (hollow outlines, D17).**
Orrery exposes a typed machine/MCP estimation interface allowing LLMs and tools
to project proposed or estimated in-progress work (`new-file`, `modify-file`,
`new-capability`, carrying `proposed` or `in-progress` tags, estimated channel
deltas, and optional exclusivity groups) as unmistakably **non-solid
(`Inferred`) wireframe overlays** alongside or atop observed structures. Orrery
binds the estimation interface and rendering contract, never an estimator's
internal heuristics.

- **Epistemic & state-plane invariants (`VIS-1`, `VIS-2`, `RFC9-24`, `RFC9-31`, `RFC9-32`, `RFC9-40`):**
  every estimate carries explicit inference provenance and names its base
  evaluation on-surface; estimates never render solid or green, never establish
  status claims, never alter observed metrics or counts, never anchor home
  geography, honor `RFC9-40` exclusivity groups (never unioning mutually
  exclusive or incompatible proposals), and remain visually and queryably
  separate from authoritative work-scheduler Execution state (`RFC9-32`,
  `RFC 0008`).
- **Storage & security (`VIS-5`, `VIS-6`, `SEC-1`, `SEC-2`, `SEC-4`, `SEC-5`):**
  estimates obey `VIS-6` strictly — existing either as ephemeral session
  presentation state (`VIS-6(a)`) or as committed governed proposals under
  `.syzygy/**` (`VIS-5`; owner consent required before writing to unowned repos
  per `SEC-4`). Endpoints enforce `SEC-1` browser origin/CSRF and machine-client
  auth, `SEC-2` declared-provider boundaries for LLM callers, and `SEC-5`/
  `RFC9-29` secret screening on all estimate labels and payloads.
- **Non-3D parity (`RFC9-46`, `RFC9-48`):** tabular and machine views expose
  every active estimate as a visibly non-solid `Inferred` row/record with
  identical base evaluation, exclusivity group, deltas, and provenance.

**RFC9-57 — Deterministic commit history, spatial continuity, and two-timepoint diff (`A → B`, D17).**
Historical projection and comparison run deterministically over VCS history
without executing observed code (`VIS-7`, `SEC-3`, graduating `RFC9-41`).

- **Declared commit scope, no silent downsampling (`RFC9-49`, `vision.md` Performance):**
  historical timelines cover every commit in an explicitly declared commit
  range/branch; silent downsampling or decimation is forbidden. Any range,
  stride, or cadence narrowing is explicitly declared on-surface and in the
  answer envelope identically across 3D and non-3D views.
- **Range-scoped spatial continuity (`RFC9-14`, `RFC9-14(a)`):** across a
  declared historical range, Orrery accepts an explicit declared historical
  layout baseline as a projection input so existing districts and lots stay
  spatially locked as commits evolve, without altering any single-snapshot
  observation record or violating single-snapshot determinism.
- **Superseded marking & `A → B` visual diff (`VIS-2`, `RFC9-24`, `RFC9-41`):**
  every historical frame renders visibly non-current and **superseded** naming
  the superseding evaluation. Viewers may inspect consecutive deltas or pin any
  two timepoints (`A → B`, within closed `RFC6-24` contexts) to visually
  distinguish added, grown, shrunk, and deleted structures using treatments
  mutually distinct from superseded scenes, `RFC9-56` speculative wireframes,
  and `RFC9-32` Execution scaffolding.
- **Playback controls & screened commit provenance (`RFC9-29`, `RFC9-50`, `SEC-5`, `trust-and-evidence.md`):**
  playback is explicitly user-selected with configurable speed and step cadence
  (honoring reduced motion with discrete stepping; no transient flashing pill
  replacing persistent inspection). Scrubbing or selecting a commit surfaces
  `SEC-5`-screened provenance (commit identifier, author, timestamp, message,
  line/file deltas) and optional **external forge URLs** (commit and `A..B`
  compare links) explicitly classified as external URLs per
  `trust-and-evidence.md` (never internal project-entity links).
- **Non-3D parity (`RFC9-46`, `RFC9-48`):** 2D, tabular, and machine views
  expose identical declared commit scope, commit provenance, and `A → B` diff
  classifications with full keyboard navigation.

## 5. Violation cases (module-owned)

11. *(RFC9-46/49)* Scene and table disagree on freshness or counts; 3D silently
    narrows scope while table stays full-scope.
12. *(RFC9-53/54)* Interaction/story backend requires capability IDs instead of
    accepting `file:line_number`; historical `file:line_number` resolves
    against `HEAD` instead of the selected snapshot; out-of-snapshot lines drop
    or snap silently; unscreened secret source content surfaces; LLM-supplied
    call chains render as Observed edges without Inferred provenance; or a story
    overlay alters district status or coordinates.
13. *(RFC9-55)* Ad-hoc per-commit LLM classification places files into home
    districts; a below-bar submitted classifier-rule package passes silently or
    hides unmapped files; or the classifier bar blocks observation of an
    undeclared or partially declared repository.
14. *(RFC9-56)* Speculative work estimate renders solid or green, mutates
    observed counts or Execution scaffolding (`RFC9-32`), unions mutually
    exclusive estimates, anchors home geography, bypasses `SEC-1`/`SEC-5`, or
    writes outside `VIS-6` / `VIS-5` / `SEC-4` bounds.
15. *(RFC9-57)* Commit history silently downsamples commits without declared
    narrowing, omits superseded marking, mutates single-snapshot observation
    records for grid continuity, conflates `A → B` diff ghosts with speculative
    wireframes, surfaces unscreened commit text, or presents external forge
    URLs as internal project-entity links.

*(Cases 1–5, 3a, 3b → module 1 §7; cases 6–10 → module 2 §5.)*

*End of module 3 (`RFC9-46..RFC9-57` + `RFC9-47(a)`). Highest clause in use:
`RFC9-57`; next free integer: `58`. Amend in place, never renumber.*
