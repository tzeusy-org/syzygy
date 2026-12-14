---
id: RFC-0009
title: Orrery (Map Surface) — visual grammar, lenses, scenes, and aggregation
status_source: owner-act-record
module: visual-grammar-and-lenses
clauses: RFC9-24..RFC9-45 (no lettered sub-clauses; no gaps, no retirements)
governs: [reserved-palette, reserved-channel, channel-registry, unknown-rendering, height, text-channel, lens, overlay, scene-profile, scenario, evaluation-scene, aggregation, semantic-zoom, unmapped-district, comprehension-walkthrough]
applies_to: [orrery, machine-clients]
depends_on: [RFC-0001, RFC-0002, RFC-0003, RFC-0004, RFC-0005, RFC-0006, RFC-0007, RFC-0008]
tags: [surface, legend-fidelity, unknown, sdr-19, sdr-20, sdr-24, sdr-25, sdr-26, vis-1, vis-7, sec-2, sec-3, sec-5]
---

# RFC 0009 — Orrery: visual grammar, lenses, scenes, and aggregation

**Status:** Accepted foundational contract (module 2 of 3; package index:
[`README.md`](README.md)). Governed under VIS-4; extended for D15/D16 by A-518.

**Serves:** VIS-1, VIS-2, VIS-3, VIS-4, VIS-7; SEC-2, SEC-3, SEC-5;
`vision.md` (D15), `architecture.md` (D1, D16), `v1.md` (D16); SDR-6,
SDR-19..20, SDR-24..26, SDR-33.

This module governs **what visual channels may mean**: every channel is
registered and fail-closed, **Unknown is first-class at every scale**, lenses
and overlays never collide on measured channels, and a predominantly-grey map
on an undeclared project is truthful output.

## 1. Visual grammar: reserved palette and channel contract

**RFC9-24.** **The reserved state palette.** Only **Observed / Inferred /
Unknown** are epistemic labels (`trust-and-evidence.md`). Sibling states render
alongside a label with mutually distinct, reserved treatments no lens may
repurpose (RFC2-25):

- **Contradicted:** Unknown base + conflict marker + adjudication route;
- **Dismissed by decision:** struck plate with reason + expiry (never green or
  resolved);
- **Proposed/speculative:** wireframe + translucency (never solid);
- **Unadopted draft:** proposed treatment + "unadopted" plate (anchors nothing);
- **Editorial draft** (RFC7-20): distinct from unadopted draft (non-citable
  presentation prose awaiting human editorial adoption).

Freshness (`fresh / stale / broken / superseded`, RFC2-10) layers on any state:
stale desaturates with age plate; broken shows last-good marked broken;
superseded ghosts. Concrete hues/materials are design material; role
reservations bind here.

**RFC9-25.** **Reserved channels.** Position, district boundary, epistemic
rim/plate carrier, and saturation/chroma (freshness carrier) are lens-invariant.
**Freshness owns saturation exclusively** — no lens ramp may vary saturation,
so desaturated always means stale. Body color, height, heat, and other measured
channels are lens-bound (RFC9-28).

**RFC9-26.** **The channel declaration contract.** Every meaning-carrying
channel declares in a machine-readable registry under `.syzygy/map/**` (from
which all legend text is generated, never hand-authored): source metric,
unit/category domain (including measurement window where windowed), update
cadence, freshness behavior, Unknown rendering, resolvable evidence path
(VIS-7), and legend semantics. Inert channels declare inert. One channel, one
meaning at a time. **Fail-closed:** a channel without a registry entry backed by
a recorded VIS-4 adoption does not render (no fallback legend or default
meaning).

**RFC9-27.** **Unknown is never invisible.** Every channel defines a mandatory
Unknown value distinct from both ends of its scale and from any "good" reading
(never green, never zero/absent-looking: Unknown height is a marked stub;
unmeasured heat is marked unmeasured, never cold; missing quantity renders
Unknown, never 0, SDR-6). Every Unknown renders its RFC2-24 reason verbatim
with resolution route, using at least two of `{surface treatment, plate/badge,
label}` (never color alone). **At scale:** aggregated measured channels must
carry Unknown contributions (RFC9-43). **Earned emptiness:** a plot, block, or
district renders *empty* only with an executed mapping coverage record
(RFC4-27) covering its scope; absent that record it renders Unknown
(`mapping-coverage-absent`, RFC2-24 #5) across every hierarchy level and
scenario scene.

**RFC9-28.** **Height (SDR-24).** Height has exactly **one declared meaning per
active lens**, always visible in the generated legend (RFC9-26); no universal
height meaning is frozen. Unknown height treatment (RFC9-27) is lens-invariant.
"Height = LOC as the whole product" is the named anti-thesis, excluded by the
multi-view lens contract rather than by freezing the channel.

**RFC9-29.** **Text is a channel.** Labels, plates, counts, breadcrumbs, and
tooltips state only what identified artifacts state; truncation is marked,
never silent; Unknown entities carry an explicit "Unknown" label. No text may
derive from secret-matched or unclassifiable content (`SEC-5`); excluded
material renders only as sealed markers at a **declared minimum aggregation**,
never a per-element or per-file match count (preventing spatial leakage of
secret distribution, RFC6-27 case 10, RFC9-23).

**RFC9-30.** Inferred contributions render hatched with provenance and never
raise a status-bearing encoding; an open admitted challenge suspends the
displayed claim to Unknown (`challenge-suspended`, `suspended` tier) with the
deterministic basis visible (RFC2-8/13/14). Where a required inference provider
is unavailable or unconfigured, inference-dependent renderings degrade to
Unknown (`unconsented-source-or-provider`) — never erroring out or substituting
an undeclared heuristic.

## 2. Lens contract and the V0 set (SDR-20)

**RFC9-31.** A **lens** binds measured channels over home geography (`body
color`, `height`, `heat`, banded footprint within reserved extent, `edge
weight` — each under RFC9-26). Exactly one lens is active at a time; a lens may
never repurpose reserved channels/states (RFC9-24/25), move entities (RFC9-12),
suppress overlays, or render without its generated legend. **Overlays are
lens-independent and may never bind measured-magnitude channels** — they render
categorical/state marks only (under RFC9-26) so lens and overlay encodings
never collide.

**RFC9-32.** **V0 ships:** primary lenses **Architecture** and **Verification**
(no evidence renders Unknown, never pass/fail), plus overlays
**work/construction** (categorical scaffolding state only — completed work
removes scaffolding and never turns anything green, `vision.md`) and
**freshness/staleness** (SDR-20). Work/construction consumes **both RFC 0008
work-state fields verbatim** (RFC8-12/28):

- **Normalized work state** (live, terminal, and state-local absence values —
  absence renders as itself, never folded into Unknown and never rendered as
  scaffolding absent); and
- **RFC2-18 chain state** (`merged`, `reconciliation-pending`, `reconciled@E`,
  `unsatisfied`, `contradiction-raised`, `Unknown(reason)`) — respecting
  RFC2-17's word reservation (never sharing marks, colors, counts, or legends
  across the four reconciliation answers; never dropping chain state beside
  `merged`, RFC8-30). At V0 the chain carries `merged`,
  `reconciliation-pending`, and `Unknown(reason)` (RFC8-29), while binding all
  values so V1 verdicts render distinctly when introduced.

**RFC9-33.** **Staging:** **Change/churn** follows V0 (VCS-sourced, window
rendered, reduced fidelity labelled per RFC4-11/24). **Risk** (requiring a
policy-declared composite — an undeclared risk heatmap violates VIS-7) and
**Runtime** (hard-gated by SEC-3 execution profiles and captured-trace evidence
classes — until then flow paths render explicitly unmeasured) come later.

**RFC9-34.** No lens may synthesize data to look complete: missing inputs for a
region render Unknown with reason; a lens never narrows the entity set (only a
disclosed filter does, RFC6-16).

**RFC9-35.** Adding a lens ships its channel declarations (RFC9-26), Unknown
behavior, generated legend, and tabular equivalent (RFC9-46) in the same
increment — never as a 3D-only skin. **Promotion predicate:** personal
definition/use of lenses, analytical planes, and profile relations is free
(VIS-6(a)); promotion to a named, governed, selectable artifact requires a
recorded VIS-4 adoption (`AGENT-ADOPTIONS.md`, fail-closed if unrecorded).

## 3. Scene profiles, scenarios, and time

**RFC9-36.** **City is the required V0 scene profile.** Under doctrine
amendments D15 and D16, the City profile projects codebases — and optional
non-code resources such as docs — onto a navigable, grid-like 3D city (*Cities:
Skylines* style) supporting capability-anchored home geography, view-dependent
multi-topology analytical planes (RFC9-11(a)), and LLM story overlays addressed
by `file:line_number` coordinates (RFC9-53, RFC9-54). **Factory** is a named
later profile over the same graph and addresses, keeping all invariants intact.

**RFC9-37.** Factory's honesty invariants (bound now): capture window always
visible; motion stops and marks on staleness; unmeasured factories render
visibly unmeasured; **no flow is ever synthesized for illustration**; live
views never contribute to status claims (`vision.md`).

**RFC9-38.** Every scene displays its evaluation `(source snapshot, as-of
instant)` on-surface (`architecture.md`). Non-default snapshots carry a
persistent marker (RFC6-24). Between-evaluation motion is a labelled transition
(no interpolated frame is a claim); time alone only degrades claims (RFC2-4),
never visibly decaying by wall clock. Motion across *superseded* evaluations
waits for RFC9-41's historical interaction design.

**RFC9-39.** **Base and intended.** The base scene renders the base graph at
the selected evaluation. The **approved-intent scene** compares adopted
declarations against observed state within scenario context **`base`** (never
minting a fourth RFC6-24 context; moves no entity) showing present-and-intended,
present-and-unintended, and intended-and-absent — the last rendered at V0 as a
**marked, labelled, expandable vacancy** with RFC2-24 reason and resolution route
(never negative space or empty ground, RFC9-27; V1 adds gap objects).
Contradicted intent renders Unknown with its adjudication route.

**RFC9-40.** **Proposed.** Proposed scenes obey RFC1-27 and RFC6-24: proposals
in one exclusivity group or of undeclared compatibility are never unioned (render
as *N candidate futures*, selectable one at a time); **proposed structure never
looks like existing structure** at any zoom or profile; every proposed scene
names its base on-surface; structurally divergent proposals compare side-by-side
anchored on shared districts; deterministically computed merges remain proposed
treatment, never solid.

**RFC9-41.** **Historical.** Historical rendering is constitutionally in scope
(`architecture.md`, D1): any rendered historical scene marks Observed +
superseded visibly on-surface (naming the superseding evaluation) and follows
evidence retention policy. The concrete historical interaction bundle (ghost
steps, milestone scenes, timeline scrubber) remains non-binding candidate
design until adopted; drawer/query access to superseded evaluations works under
VIS-6(b) meanwhile.

## 4. Aggregation, semantic zoom, and unmapped code

**RFC9-42.** **LOD epistemic invariance.** Zoom/LOD may simplify geometry and
labels but never change epistemic state: Unknown or proposed regions substitute
to labelled aggregates in the same reserved vocabulary ("Unknown ×40",
wireframe district), never solid mass, and zoom never fabricates unavailable
interiors.

**RFC9-43.** Every aggregate discloses membership count, supports expansion,
and carries the **full RFC6-22 equivalence tuple** (per-label, all six RFC2-25
tiers, primary-only RFC2-24 Unknown reasons with secondary annotations separate,
freshness states, all three RFC2-25 sibling surface states, `challenge-pending`,
and — where members carry them — normalized work state and RFC2-18 chain state
counts; RFC9-46's edge/layout fields stay at scene/table scope rather than per
aggregate). **Unknown at aggregate scale (RFC9-27):** an aggregate rendering a
measured channel over mixed members MUST carry its Unknown contribution as a
marked stub fraction, hatched band, or refusal to render magnitude, declared in
a per-zoom legend.

**RFC9-44.** **The unmapped district (SDR-25).** Unmapped code aggregates by
default with count, RFC2-24 reasons, and expandable detail, and **never
disappears** under any default filter, LOD, lens, or profile. Entities carry a
**"path-derived placement (may move on refactor)"** marker — placement is
path-derived while adapter-minted identity remains stable across refactors
(RFC1-5, RFC4-12, RFC6-9). Its primary affordance routes to V0 first-pass
declaration drafting (`v1.md`).

**RFC9-45.** **The grey map is diagnosis, not breakage.** At 90% Unknown the
map stays legible with verbatim RFC2-24 reasons and routes; acceptance rests on
`v1.md`'s recorded comprehension walkthrough (false reader belief supported by
the map is a release-blocking trust-floor failure; frame rate/polish are
non-criteria). Three distinct artifacts apply:

1. **Walkthrough execution record** (`kernel-recorded` in `records/`): project,
   surface, participants, capture/submission IDs, evaluation, layout version &
   baseline, scenario context, lens, and declared filter/narrowing scope.
2. **Walkthrough judgment** (in `decisions/`): attributed judge, outcome
   (`pass / fail / insufficient-to-judge`), rationale, judged execution
   record(s), scope, instant, and supersession — never rendered Observed and
   never project evidence.
3. **Release policy** (owner-decided under VIS-4 Owner-Class 4, in `policies/`):
   sets which release classes require a walkthrough, who may judge, freshness/
   scope rules, and explicit waivers. Absent a policy, every release milestone
   requires an owner-judged lawful pass.

**Fail-closed:** any unattributed, unreasoned, or unrecorded judgment is
`verdict-unlawful` (not an RFC2-24 reason) and leaves the walkthrough test
Unknown, never met; clearing the gate never itself authorizes release.

## 5. Violation cases (module-owned)

6. *(RFC9-24/27/39/43)* Unknown rendered green, zero-height, or absent; proposed
   structure solid; empty plot/block/district without coverage record; district
   aggregate hiding Unknown members; intended-and-absent rendered as vacant
   ground.
7. *(RFC9-26/28)* Unlegended channel; hand-authored legend drifting from
   registry; heat layer without window; height meaning changing without legend
   change.
8. *(RFC9-33/37)* Undeclared risk composite; runtime flow animating without
   captured trace (SEC-3); motion continuing from a stale source.
9. *(RFC9-38/40/41)* Scene missing evaluation identity; mutually exclusive
   proposals unioned; computed merge rendered solid; candidate historical bundle
   treated as binding without adoption.
10. *(RFC9-42/43/44)* Zoomed-out Unknown solidifying; aggregate dropping tier,
    freshness, or sibling states; unmapped district hidden by default filter or
    labelled with path-derived *identities*.

*(Cases 1–5, 3a, 3b → module 1 §7; cases 11–12 → module 3 §5.)*

*End of module 2 (`RFC9-24..RFC9-45`). Amend in place, never renumber.*
