---
id: RFC-0008
title: Trajectory (Work Surface) — the normalized work-state vocabulary, liveness, and cost
status_source: owner-act-record
module: state-vocabulary-and-cost
clauses: RFC8-12..RFC8-20 (no gaps, no retirements, no merges)
governs: [work-states, normalized-state-vocabulary, state-derivations, liveness, blocked-causes, cost-measures, telemetry]
applies_to: [trajectory]
depends_on: [RFC-0001, RFC-0002, RFC-0003, RFC-0004, RFC-0006]
tags: [closed-vocabulary, state-machine, honest-absence, unknown-never-zero, no-effort-score, staleness-bound, sdr-5, sdr-6, sdr-11]
---

# RFC 0008 — Trajectory (Work Surface): state vocabulary, liveness, cost

**Status:** Accepted under the foundational Wave B act. The founding
act and its exact digest are historical evidence. Current amendments
take effect under VIS-4 and RFC3-16 through the adoption recorded on the
default branch. The applicable provenance is shown under RFC3-16(c).

**Package:** module 2 of 3 of the RFC 0008 contract package. Index, clause map,
lookup rule, package-level integration and deferrals: `README.md`. Rationale,
amendment history, rejected alternatives, and answered §8 questions:
`.syzygy/governance/contracts/candidates/history/RFC-0008-history.md`.

**Serves:** VIS-1, VIS-2, VIS-5; SEC-2, SEC-3; architecture.md (typed
authority; the Genome-complete note); trust-and-evidence.md (the reservation of
`Inferred` for declared inference processes). Implements **owner rulings**
SDR-4, SDR-5, SDR-6, SDR-9, and resolves the work-ontology portion of SDR §5
q10.

---

## 0. Module scope and reader map (non-normative)

*If this section and a clause ever disagree, the clause wins.*

This module decides what a work item's state may be called, what that word
derives from, and what must be said when it cannot be determined. The weight
sits in RFC8-12 (the closed thirteen-value vocabulary, one of two separate
fields), RFC8-16 (`active` needs a declared staleness bound) and RFC8-18 (no
synthetic "effort" number).

- **What it owns:** the vocabulary every Trajectory rendering speaks.
  - The closed thirteen-value normalized work state and its partitions
    (RFC8-12).
  - A derivation and an honest-absence behavior for every one of those values
    (RFC8-13).
  - The rule that raw provider status stays visible behind the lens
    (RFC8-14).
  - The prohibition on any normalized "done" (RFC8-15).
  - Liveness and the declared staleness bound (RFC8-16).
  - The closed blocked-cause taxonomy (RFC8-17).
  - Cost as independent measures with no composite score (RFC8-18/8-19).
  - The V0/V1 telemetry staging (RFC8-20).
- **The question it answers:** *what may this item's state be called, what
  does that word derive from, and what must be said when it cannot be
  determined?*
- **The four weight-bearing rules:**
  - The vocabulary is **closed at thirteen values in three partitions** —
    eight live, one terminal, four state-local absence values — and **no
    implementation may mint, spell, or force-fit a value outside it**
    (RFC8-12; owner decision A8).
  - The normalized state is **one of two separate fields**, travelling always
    beside the RFC2-18 chain state defined in module 3 (RFC8-28), never
    folded into it and never substituted for it — separate, not orthogonal,
    because normalized `reconciled` is a projection of the chain value
    `reconciled@E` (RFC8-12).
  - `active` is **unrenderable until a staleness bound is declared**
    (RFC8-16).
  - **No synthetic "effort" number may ever be computed, rendered, or
    served** (RFC8-18).
- **Security-bearing clause.** RFC8-12's substrate-to-normalized derivation
  mapping is an **authorization-bearing governance artifact honored only
  under RFC3-16(a)**.
  - `.syzygy/governance/**` is writable by untrusted fleet workers.
  - A mapping row projecting a custom substrate status into `ready` or
    `active` would make the board and the endpoints report dispatch-eligible
    and live work on the strength of an unadopted file.
  - RFC3-16(a)'s own example list cites RFC8-12.

---

## 3. The contract

Clauses are numbered `RFC8-n` for stable citation. Amend in place; retire
rather than renumber.

### 3.5 The normalized state vocabulary

**RFC8-12.** Trajectory renders work through a **closed normalized state
vocabulary**, partitioned so the distinction between being in flight, being
finished with, and not being determinable stays legible:

- **eight live states** — `future`, `planned`, `ready`, `active`, `blocked`,
  `review`, `merged`, `reconciled`;
- **one terminal state** — `closed-unmerged`: the scheduler closed the item
  and the answering evaluation has no admitted merge for it. RFC8-15
  governs the separate disclosure of merge evidence. The terminal state is
  **never** `done`,
  `complete`, `finished`, or `resolved`, because "done" is exactly the word
  the closure fallacy needs (README §6, Alternatives considered; RFC8-30);
- **four absence values** — `state-undetermined`, `eligibility-undetermined`,
  `activity-undetermined`, `stale-or-dead`.

**Thirteen values, closed** *(partitioned closure ratified at acceptance —
owner decision A8, answering §8 q1)*, each with its derivation and
honest-absence behavior in RFC8-13.

- **The field renders no value outside this list**, and no implementation may
  mint, spell, or force-fit one — a value the contract never names can be
  neither carried verbatim on a machine answer (RFC6-14) nor checked for
  parity, and RFC6-22/23 make the resulting disagreement release-blocking
  under the trust floor.
- `unadopted draft` and `dismissed by decision` are sibling *surface* states
  (RFC2-25; RFC8-8), never members of it.
- Every value is a **per-evaluation derived projection**, never a stored or
  editable field.

**The normalized state is a separate field from the chain state, and the two
are never substituted for one another.** The closure above binds *this* field
and closes nothing else. The **RFC2-18 chain state** (`merged`,
`reconciliation-pending`, `reconciled@E`, `unsatisfied`,
`contradiction-raised`, `Unknown(reason)`) is a **separate field with its own
closed vocabulary** (RFC8-28), carried beside the normalized state on every
rendering, filter, count, and machine answer, and **never folded into it**: an
item whose normalized state is `merged` may carry any of three chain states,
and rendering all three as normalized `merged` alone is exactly the merge
RFC2-17's word reservation forbids. Every consumer, RFC9-32's
work/construction overlay included, **conforms by consuming both fields and
rendering every value each field currently carries** — an addition to either
vocabulary crosses the seam without amending any consumer's contract, and a
value the consumer cannot render is a defect in the consumer, never a licence
to fold it into a neighbour. This clause is the conformance rule's single
home; README §5 restates it for orientation. [Inferred]

**Separate is not independent, and the difference bites at one value.**

- The two fields are **not orthogonal**, and this clause does not claim they
  are: the normalized value `reconciled` is **defined as** the chain value
  `reconciled@E` (RFC8-13), so for that one value the normalized field is a
  **projection of the chain field** and carries no information the chain
  field lacks.
- **Normalized `reconciled` never substitutes for the chain state.** The
  argument RFC8-28 gives for carrying both fields — that normalized `merged`
  is compatible with three chain states — is true of `merged` and false of
  `reconciled`, and an implementer reasoning from that argument alone would
  drop the chain state exactly where the verdict lives.
- Both fields are carried on every element regardless of value; no value of
  either field licenses dropping the other.

**Field qualification is mandatory on every machine answer.** Two values —
`merged` and `reconciled` — are spelled identically in the two vocabularies
while RFC6-14 requires both be carried verbatim beside each other.

- Every machine answer, filter, count, and export therefore **names the field
  each value belongs to**; a bare `merged` or `reconciled` with no field
  qualification is not a conforming answer.
- It is the same collision hazard RFC1-25(b) closes with its twelve-pair
  invariant for `depends_on`/`depends-on`/`declared-dependency`, arising here
  in the one place this package reproduces it.

**The normalized state is not a Claim** (RFC1-24; RFC2-5) *(ruled at
acceptance by owner decision B14, answering §8 q5)*: a derived rendering of
scheduler and repository facts, not a status claim about a capability, so it
carries no RFC2-5 two-level claim identity, no RFC2-25 tier, and no membership
in the observation record (RFC2-6).

- Its four absence values are therefore **state-local** — never stamped with,
  counted among, or absorbed by an aggregate of RFC2-24 Unknown reasons
  (RFC6-6); a board's "`state-undetermined` ×12" must never contaminate the
  project's Unknown-reason counts.
- For RFC6-14 label parity every machine answer carries the state value
  **verbatim**, the raw substrate status it derives from (RFC8-14), and the
  evaluation identity (RFC6-15).
- Epistemic label, rendering tier, and Unknown reason belong to the *claims*
  rendered beside the state, never to the state itself.

**One carve-out, stated rather than left to collide: `reconciled`.**

- Seven live values derive from scheduler and repository facts; `reconciled`
  derives from a **reconciliation verdict claim** — RFC2-18's "positive
  status claim requiring gate-backed Observed evidence" — and it is the one
  value in the enum that is green-capable.
- Carried in the normalized field with the non-Claim rule applied
  unqualified, it would arrive stripped of the RFC2-25 tier that is the sole
  licence for a positive claim and outside the immutable observation record.
- So: **normalized `reconciled` renders only together with the underlying
  verdict claim's RFC2-25 tier and its evaluation identity, read from the
  chain field's `reconciled@E`, and never on its own.**
- It remains a projection, not a second claim: it mints no RFC2-5 two-level
  claim identity and no observation-record membership of its own, and the
  verdict claim the tier belongs to is the chain field's.
- Where the tier or the evaluation identity is unavailable, RFC8-13's
  admitted-merge branch renders `merged` with the chain state beside it.
  V0 uses that branch for merged work with covered status (RFC8-29).

The substrate-to-normalized mapping is a **declared, versioned derivation
artifact** in the governance plane and a snapshot input (**RFC2-1 item 7** —
the observer/adapter/parser/policy version list; not item 8, which is
deterministic parsing configuration).

- It is an **authorization-bearing governance artifact and is honored only
  under RFC3-16(a)** (policy-declaration class): `.syzygy/governance/**` is
  writable by untrusted fleet workers (SEC-3's actor class, extended to
  committed artifacts by the premise RFC3-16(a) states), and a mapping row
  projecting a custom substrate status into `ready` or `active` would make
  the board and the endpoints report dispatch-eligible and live work on the
  strength of an unadopted file.
- Substrate statuses are read from the tool, verbatim, per RFC4-15.

**RFC8-13.** Support a single normalized value for the work item from the
answering evaluation's snapshot (RFC2-2). Apply these rules before considering
the remaining derivations in the tables:

1. An uncovered raw substrate status yields `state-undetermined` under
   RFC8-14, including when a merge fact joins to that item. Keep the raw
   status and mapping route, and render the joined VCS evidence and the
   separate chain state under their own rules (RFC8-28).
2. For a work item whose raw status is covered by the effective mapping, a
   VCS merge fact captured by RFC4-11 and joined under RFC4-22 to the same
   durable work-item identity (RFC4-15) selects `merged` ahead of any
   scheduler-derived state. Where the chain supports normalized
   `reconciled` with its required tier and evaluation identity, apply the
   RFC8-12 projection. This choice applies to a mapped claim with current
   progress, no effective bound, no admissible timed signal, or an expired
   signal. It also applies when the same item meets the review or blocked
   predicate. Chain state continues to derive under RFC2-18 on that durable
   identity.
3. Without a captured merge fact with an admitted join to the item, apply
   the remaining derivations on their own evidence. A PR without a merge
   fact, a fact outside the answering snapshot, a merge joined to a
   different item, and a broken join cannot select `merged` for this item.
   Carry each admitted join's basis and fidelity, including
   `naming-convention`. A broken join or a join with an unsupported basis
   renders Unknown (RFC4-22).

Keep the raw status queryable under RFC8-14 and disclose the captured claim
and applicable activity evidence or absence under RFC8-16 alongside the
normalized selection. A merge fact supplies no worker liveness or verdict.

A scheduler reopening on the same identity leaves an admitted merge for that
item in effect at evaluations that capture it. A separately captured run
remains a run of the same item under RFC4-19/20. A distinct work-item identity
is evaluated on its own facts and joins. A reopen or later progress on an
existing item supplies no new work-item identity or reconciliation verdict.

Every value RFC8-12 enumerates has a row here, and every row states its
honest-absence behavior. **Live states:**

| State | Meaning | Derivation | Honest absence |
|---|---|---|---|
| `future` | Approved execution intent, pre-commission | `.syzygy/work/**`: Proposal approved or queued-for-commission; no commission record | Sub-state (approved vs queued, queue order) always visible; drafted proposals are *unadopted draft*, not `future`. **Exclusivity binds here:** two proposals in one exclusivity group never render as parallel `future` work and never sum into one remaining-work total — the honest render is *N candidate futures*, selectable one at a time (RFC1-27; RFC6-24), and a scenario context naming both resolves `incompatible-scenario` (RFC6-5) |
| `planned` | Commissioned, open, not dispatch-eligible | Scheduler read: open with unmet dependency edges, or deliberately frozen (`deferred`/equivalent, with its reason) | Frozen-vs-dependency distinction rendered; an unreadable dependency set renders `eligibility-undetermined`, not `planned` |
| `ready` | Open, unblocked, dispatch-eligible | A derived query at the answering evaluation **over snapshot inputs only** — the work-state export captured in the snapshot (RFC2-1 item 3) plus RFC4-15's dependency feed — recomputed per evaluation, never cached as truth. **No implementation may invoke the substrate's live readiness computation at answer time**: a source not identified in the snapshot must not influence that evaluation's answers (RFC2-2), and calling a substrate whose state has moved defeats RFC2-3's identity test on re-run — the same rule RFC2-18 states for chain states | A ready-set without its evaluation identity is not a ready-set; where the work-state export or the dependency feed is uncaptured, the item renders `eligibility-undetermined`, never `ready` |
| `active` | Claimed, with current progress | Claimed (in-progress + assignee) **and** a progress signal — branch tip moved, new commit, PR state changed — within the declared staleness bound (RFC4-23) | See RFC8-16: no effective bound or no admissible progress signal with a last-signal instant ⇒ `activity-undetermined`; a known last signal older than the effective bound ⇒ `stale-or-dead` |
| `blocked` | Open, waiting on something nameable | Substrate blocked/waiting status, dependency edges, gates | Carries its blocked-cause **set** — every cause whose declared derivation resolves — or cause-Unknown where none does (RFC8-17) |
| `review` | An open review lane bound to an exact head SHA | Open PR facts (hosting sub-adapter) + review work item/labels + `external_ref` | Lane-open is derivable; **reviewer activity is never claimed** (a review lock label is a lock, not liveness); a merge-readiness verdict binds to its head SHA and expires when the head moves |
| `merged` | The change reached the integration branch | The admitted-merge branch above uses a captured VCS merge fact and its join to this item (RFC4-11/22) | Execution state, never green. A commissioned item's chain enters `reconciliation-pending` at the first evaluation that captures its merge fact under RFC2-18 |
| `reconciled` | `reconciled@E` per RFC2-18 | A reconciliation verdict claim, gate-backed Observed (RFC2-25), rendered with its evaluation identity | V0: never renders (`accounting-reconciliation-and-release.md` §3.14); merged-but-unreconciled renders "reconciliation evidence absent / Unknown" |

**Terminal state:**

| State | Meaning | Derivation | Honest absence |
|---|---|---|---|
| `closed-unmerged` | The scheduler recorded closure; the answering evaluation has no admitted merge for this item | Covered scheduler status showing closure (RFC4-15) and no captured VCS merge fact with an admitted join to this item (RFC4-11/RFC4-22) | RFC8-15 distinguishes a covered negative from Unknown merge evidence. The closure reason renders **verbatim** or as Unknown citing the substrate's silence. The closure event stays queryable execution history and never counts as satisfied, reconciled, or completed work (RFC8-30) |

**Absence values** (state-local per RFC8-12 — never RFC2-24 Unknown reasons):

| Value | Meaning | Derivation | Honest absence |
|---|---|---|---|
| `state-undetermined` | The declared mapping has no row for this item's raw substrate status | The verbatim substrate status (RFC4-15) falls outside the declared substrate-to-normalized mapping (RFC8-12/8-14) | Raw status always rendered and queryable beside it; the item is never dropped and never force-fitted into a neighbouring state. Resolution: amend the declared mapping, honored only under RFC3-16(a) |
| `eligibility-undetermined` | Commissioned and open; dispatch-eligibility could not be computed | The dependency set or the work-state export needed to decide `planned` vs `ready` was not readable at the answering evaluation — adapter degraded (RFC4-15), uncaptured (RFC2-2), or lost past the retention horizon (RFC4-16) | The open fact is never suppressed and the item never renders `ready` or `planned` on a guess; the render cites *what* could not be read, and where the cause is a retention event it cites that event (RFC8-24) |
| `activity-undetermined` | Claimed, with insufficient basis to determine activity | A claim fact exists and either RFC4-23's staleness bound is ineffective or no admissible progress signal has an identified instant at the evaluation | RFC8-16 governs the reason and route. Preserve the claim and its recorded instant. Worker liveness is Unknown |
| `stale-or-dead` | Claimed; the last progress signal is older than the declared staleness bound | A claim fact plus a last-signal instant older than the declared bound (RFC4-23) | The last-signal instant is always shown; never `active`, never green. The coordinator heartbeat, lock labels, and worktree existence are never admissible as signal (RFC8-16) |

**RFC8-14.** **Raw provider status stays visible and queryable** behind every
normalized state, substrate-qualified (RFC4-6): the normalized state is a
lens, never a replacement.

- A substrate status the declared mapping does not cover (`pinned`,
  `hooked`, a custom status) renders its raw status with normalized state
  **`state-undetermined`** (resolution: amend the declared mapping, honored
  only under RFC3-16(a)) — never dropped, never force-fitted.
- `state-undetermined` is a **state-local absence value**: it is not the
  RFC2-24 Unknown reason `missing-declaration`, is never stamped with one,
  and is never counted among a project's Unknown-reason totals (RFC8-12;
  RFC6-6). *(Confirmed at acceptance — owner decisions A5 / B15, answering
  §8 q7: no new RFC2-24 reason is minted; where a **claim** depends on the
  missing mapping, its reason stays #1 `missing-declaration`.)*

**RFC8-15.** **Closure is not a normalized "done."**

- A mapped scheduler closure without an admitted merge at the answering
  evaluation renders as the terminal state **`closed-unmerged`** (RFC8-12/8-13).
  Show the substrate's closure reason verbatim or as Unknown if absent.
  The closure remains an execution fact (RFC2-20), never green and never
  under a label meaning done, complete, finished, or resolved.
- With that state, say no merge was found only within the scope of executed
  coverage sufficient to settle the item's merge status (RFC4-27). When
  capture or coverage is missing or insufficient, or a necessary join is
  broken or has an unsupported basis, show the item's merge status as
  Unknown and include the actual limitation and the route to recover the
  evidence (RFC4-11/22/27). The closure remains visible in either case.
- For closure with an admitted merge, RFC8-13 governs the normalized field
  and RFC2-18 governs the chain. The closure event stays queryable execution
  history.

### 3.6 Activity and liveness

**RFC8-16.** `active` requires an admissible progress signal with an
identified instant at or before the answering evaluation and within the
effective staleness bound. RFC4-23(2) governs the bound's declaration and adoption
(RFC3-16(a), VIS-4). Its value belongs in quality policy.

For a claimed item, the following activity cases supply the normalized
value when the activity derivation applies under RFC8-13. When an admitted
merge selects a different normalized state, both channels still disclose
the captured claim, the effective bound and last-signal instant when
available, and the applicable activity limitation and its resolution route.

- With an absent or ineffective bound, a claimed item renders
  **`activity-undetermined`**. The state-local reason says there is no
  effective staleness bound, and the route is to adopt the bound.
- With an effective bound and no admissible progress signal with an
  identified last-signal instant at or before that evaluation, a claimed
  item renders **`activity-undetermined`**. The state-local reason says no admissible
  progress signal with an identified instant was observed. Worker liveness
  is Unknown. The route is to observe a qualifying signal and its instant.
  The scheduler claim and its recorded instant remain visible; it supplies
  neither a progress signal nor a last-signal instant.
- With an effective bound and an admissible last signal strictly older than
  that bound, a claimed item renders **`stale-or-dead`** with the last-signal
  instant and bound shown. It remains non-green. This is evidence of an
  expired signal; worker liveness between signals remains Unknown.
- The page and machine answer carry the same state value, applicable
  state-local reason, claim, evaluation identity and last-signal instant
  when observed (RFC8-12, RFC6-13/14). A state-local reason remains outside
  RFC2-24 claim reasons and their totals (RFC6-6).
- Coordinator heartbeats establish coordinator-claim liveness. Lock labels
  and worktree existence establish neither worker activity nor a worker
  progress instant (RFC4-23).

*Diagram (non-normative; the clauses govern):* the activity branch for a
claimed item under RFC8-13, after checking its mapping and whether a merge
joins to it. Worker liveness between signals remains Unknown.

```mermaid
flowchart TD
  A["Claimed item"] --> B{"Effective staleness bound<br/>(RFC4-23)?"}
  B -- "no" --> U["activity-undetermined<br/>no effective bound"]
  B -- "yes" --> S{"Admissible progress signal<br/>with identified instant?"}
  S -- "no" --> N["activity-undetermined<br/>no admissible timed signal"]
  S -- "yes" --> C{"Within bound?"}
  C -- "yes" --> ACT["active"]
  C -- "no: older than the bound" --> D["stale-or-dead<br/>last-signal instant shown"]
  H["Coordinator heartbeat · lock labels ·<br/>worktree existence"] -. "inadmissible as worker signal" .-> S
```

### 3.7 Blocked causes

**RFC8-17.** `blocked` carries **a cause set** drawn from the **closed
taxonomy** {`dependency`, `pr-wait`, `external`, `decision`}, each a
**declared derivation**:

- `dependency` from unmet work-item dependency edges;
- `pr-wait` from an open PR awaiting review or corrections (`external_ref` +
  PR/review state);
- `external` from a declared external event (CI in flight, timer or
  substrate gate);
- `decision` from a pending human gate, owner decision, or adjudication (an
  unresolved contradiction renders here, the conclusion Unknown per
  RFC2-15).

**The set is every cause whose declared derivation resolves, not one of
them.**

- A work item genuinely blocks on several things at once — an unmet
  dependency edge *and* an open PR awaiting review satisfy two declared
  derivations — and a single-valued cause forces an implementation to pick,
  which sends the owner to clear a blocker that was never the whole blockage.
- Every resolving cause renders, and every rendering, filter, count, and
  machine answer carries the set (RFC6-14), never a chosen member of it.
- Where the substrate conflates causes and **no** declared derivation
  resolves — the empty set — the item renders **blocked with cause Unknown**;
  cause-Unknown is reserved for that case and is never mixed into a
  non-empty set.
- The blocked fact is never suppressed and a cause is never guessed.

### 3.8 Cost without an effort score

**RFC8-18.** Cost renders as **independent measures, never a composite**. The
V1 measure set (each with declared source and evidence class; the list is
amendable here, **the independence rule is not**):

- estimated effort and declared complexity tier (**`declared-only`**,
  RFC2-25 — the declaration is Observed, its accuracy Unknown, and **never
  `Inferred`**, which doctrine reserves for a declared inference process
  carrying inference provenance [Observed: trust-and-evidence.md] and which
  RFC2-7 requires to record model, version, parameters, and exact inputs,
  none of which a human judgment has; filing owner estimates in the inference
  plane would also render them Unknown on any project without model-provider
  consent — the common proving-ground case, RFC2-7/SEC-2 — and leave them
  with RFC2-8/RFC1-22 challenge authority only, in place of a
  governance-plane declaration's standing);
- lead time;
- active compute time;
- blocked time (split by RFC8-17 cause where history supports it — and where
  an interval carries more than one resolving cause the split discloses that,
  never attributing the interval to one member of the set);
- input tokens;
- output tokens;
- billed or derived API cost (derived-from-rates is Inferred, labeled —
  RFC4-21);
- attempts (countable only from Execution Records, RFC4-20);
- review rounds;
- CI time;
- rework;
- touched files/components/interfaces (from VCS; component granularity
  resolves through the **declared implementation mapping** — a
  governance-plane artifact, RFC1-16 class (i), declared at RFC4-26/SDR-4;
  RFC 0009 consumes it and does not own it).

**No synthetic "effort" number may be computed, rendered, or served** —
collapsing independent measures is the error doctrine rejects for maturity
[Observed: architecture.md, Genome-complete note].

**RFC8-19.** **Absent means Unknown, never zero** (SDR-6; RFC2-23).

- Every aggregate over partially-known measures discloses coverage ("cost
  known for n of m runs") and never renders as a complete total (RFC4-21).
- A predominantly-Unknown cost pane on the initial substrate is the correct
  output, not a defect (VIS-1, VIS-2) [Observed: substrate audit — six of
  thirteen measures are recorded nowhere today].

### 3.9 Telemetry staging (SDR-5)

**RFC8-20.** **V1** renders structured, **post-hoc** execution telemetry
exclusively from captured Execution Records (the RFC4-19 run envelope):
per-run model/runtime, timing, tokens/cost, attempts, gate outcomes at their
RFC2-25 tiers, parent/child run structure — absent fields Unknown. **Deferred
entirely**: terminal-grade streaming, live intervention, and control
[Observed: SDR-5; vision.md eventual mandate — live views never contribute to
status claims]. **V0** captures and renders derivation-first evidence.
The inputs are identified scheduler state and retained transition history,
VCS and hosting observations (branch, commit, PR and merge facts), and
retained worker or reviewer reports where available (RFC4-15/16,
RFC4-22/23/28). A durable run record, where admissible, uses the RFC4-18/19
Execution Record envelope with its source references, required fields,
fidelity and Unknown disclosures.

- **Running** can show a scheduler claim and worker activity only at the
  fidelity allowed by RFC8-16 and RFC4-23.
- **Cost** can show independent supported measures: work-item lead time from
  recorded transitions, touched files from VCS, and run boundary estimates
  as labeled reduced-fidelity boundaries where the recorded joins support
  them (RFC4-19/28, RFC8-18/19). Run boundary estimates do not establish
  active compute time. Unsupported measures render Unknown with reason and
  route, and partial measures disclose coverage.
- Capture proves durable identified inputs. Display proves that the page
  and machine answer derive the same facts and absences at the named
  evaluation. Toolchain instrumentation and structured post-hoc telemetry
  belong to the later path in this clause and RFC4-29. V0 never simulates
  telemetry.

---

## 4. Violation cases

*Package numbering; cases are distributed to the module owning their clauses
and are never renumbered. Cases 4 and 12 span modules and are held in
`README.md` §4.*

5. *(RFC8-13/16)* A dead worker renders `active` because the coordinator
   heartbeat is fresh and the worktree exists; `active` with no declared bound.
6. *(RFC8-13/15)* `merged` derived from scheduler closure; a `pinned` item
   dropped because the mapping had no row for it.
7. *(RFC8-17/18/19)* A blocked cause guessed from a title; a single
   "effort: 7.2" score; a cost total silently treating Unknown runs as zero.
13. *(RFC8-12/13/15)* A closure-without-merge rendered as `done`, `complete`,
    or a value the contract never names; a stale-or-dead item force-fitted
    into `blocked` because the board had no column for it.

---

## 5. Integration — this module

- **Relies on RFC 0001:**
  - the declared implementation mapping as a governance-plane artifact,
    class (i) (RFC1-16), through which RFC8-18's touched-components measure
    resolves;
  - the non-Claim reading's grounding (RFC1-24);
  - challenge authority in the inference plane (RFC1-22).
- **RFC 0002:**
  - the label+tier+reason vocabulary rendered verbatim (RFC2-24/25,
    including `declared-only`);
  - snapshot closure, the uncaptured-source rule, and the identity test
    (RFC2-1/2/3), with the derivation mapping and every declared policy value
    entering as **RFC2-1 item 7** and the work-state export as item 3;
  - lawful tier degradation (RFC2-4);
  - two-level claim identity and observation-record membership, which the
    normalized state deliberately does **not** take on (RFC2-5/2-6);
  - currency mechanics applied to liveness (RFC2-9);
  - the Unknown rendering of a conclusion suspended pending adjudication
    (RFC2-15);
  - the word reservation (RFC2-17) and the chain states (RFC2-18/2-19);
  - closure never rendering as done (RFC2-20);
  - degradation states (RFC2-23);
  - the inference-overlay requirements and consent boundary that keep
    declared estimates out of the inference plane (RFC2-7, RFC2-8).
- **RFC 0003:**
  - quality-policy material (RFC3-15);
  - **the adoption predicate governing the
    substrate-to-normalized derivation mapping (RFC3-16(a))**.
- **RFC 0004:**
  - substrate-qualified raw status (RFC4-6);
  - VCS merge facts, never scheduler closure (RFC4-11);
  - the `gate-backed` provenance predicate (RFC4-13);
  - the faithful scheduler feed read verbatim (RFC4-15);
  - capture-before-horizon (RFC4-16);
  - the run envelope and its class-O prose fields (RFC4-19);
  - attempts countable only from Execution Records (RFC4-20);
  - derived-rate cost labeling (RFC4-21);
  - join bases (RFC4-22);
  - liveness honesty and the staleness bound, honored only under RFC3-16(a)
    (RFC4-23, incl. RFC4-23(2));
  - the capability mapping's declaration site (RFC4-26);
  - the derivation-first adapter posture (RFC4-28).
- **RFC 0006:**
  - the closed navigation-outcome set incl. `incompatible-scenario`
    (RFC6-5);
  - outcomes are not Unknown reasons, the rule this module applies to its
    four absence values (RFC6-6);
  - label parity and verbatim state carriage on every machine answer
    (RFC6-14);
  - evaluation stamping (RFC6-15);
  - trust-floor parity between two renderings over one declared scope
    (RFC6-22/23);
  - scenario context (RFC6-24).

- **Provides to RFC 0009:** the **normalized work state** half of the
  two-field handoff RFC9-32 consumes — RFC8-12/8-13's closed vocabulary, at
  present thirteen values in three partitions, not eight.
  - The other half is the RFC2-18 chain state (RFC8-28, module 3); the
    **conformance rule binding both halves** is stated once, at **RFC8-12**
    (README §5 restates it), and a consumer conforms only by consuming both
    fields.
- **To RFC 0010:** the work-state vocabulary and liveness rules a Mission
  lifecycle must interoperate with, and the cost measures a Mission budget is
  accounted in.

---

## 7. Deliberately deferred — this module

- Staleness bound, retention bound, and measure **values** → quality/evidence
  policy. Only the *values* defer: the obligation to declare each is binding
  here, and until a staleness bound is declared `active` is unrenderable
  (RFC8-16).
- Live streaming, intervention, and control → deferred with telemetry as
  their entry criterion (SDR-5); nothing at V0 may simulate telemetry
  (RFC8-20).
- Board and queue presentation → craft, subject to the non-deferring layout
  obligation in `README.md` §7.

---

## 8. Owner questions

*Package numbering; question numbers never shift. Answered items keep their
number here and their full text and reasoning live in
`.syzygy/governance/contracts/candidates/history/RFC-0008-history.md` §8. Full package index: `README.md` §8.*

1. **Vocabulary closure (RFC8-12/13).** **ANSWERED — owner decision A8:** the
   partitioned closure is accepted — thirteen values in three partitions
   (eight live, one terminal `closed-unmerged`, four state-local absence
   values), each with a derivation row. See
   `.syzygy/governance/contracts/candidates/history/RFC-0008-history.md` §8 q1.
3. **Blocked-time cause split (RFC8-18) — OPEN.** The split needs transition
   history the substrate GCs away (RFC4-16); until capture cadence is settled
   it renders Unknown for most items. Worth its capture obligation at V1, or an
   enrichment-roadmap item (RFC4-29)?
5. **Epistemic class of the normalized state (RFC8-12).** **ANSWERED — owner
   decision B14:** a derived rendering, not a Claim; it carries its own
   separately-counted absence values rather than RFC2-24 Unknown reasons. See
   `.syzygy/governance/contracts/candidates/history/RFC-0008-history.md` §8 q5.
7. **The unmapped-substrate-value rendering (RFC8-14).** **ANSWERED — owner
   decisions A5 / B15, read with A8 / B14:** no new RFC2-24 reason is minted;
   the board field renders `state-undetermined`, and where a *claim* depends on
   the missing mapping its reason stays #1 `missing-declaration`. See
   `.syzygy/governance/contracts/candidates/history/RFC-0008-history.md` §8 q7.

---

*End of RFC 0008 module 2. Clauses RFC8-12 … RFC8-20, contiguous — no gaps,
nothing merged, nothing retired.*
