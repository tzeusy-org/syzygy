# First specification charter: Trajectory, the work surface

This charter states what Trajectory's first specification of record is
meant to cover. It is the `FIRST_SPEC_CANDIDATE` of the launch gate whose
parameters are in `PARAMETERS.md` beside it. It is a working charter, not
a specification and not an adoption. "Launch gate" below says what the
gate's three administrations settled and where the open findings go.

**Commission** is the effect on the approved Proposal and scheduler that
RFC1-29 defines, including the immutable Commission record. **Materialize**
means a worker acts on scheduled work and produces the change (VIS-5).
Recording a dispatch preserves evidence of the commission and its warrant.

## What the specification is

- **Name and home:** one OpenSpec change, `openspec/changes/trajectory-work-surface/`,
  with proposal, design, one capability spec and a contract coverage map.
  Later changes to Trajectory amend this one change in place, under new
  versions; they do not open new change directories per feature.
- **Binding:** an agent adoption row in
  `.syzygy/governance/decisions/AGENT-ADOPTIONS.md` and a version tag
  (VIS-4, CC-SPEC-10).
- **Stage:** V0. Every goal below is V0 behaviour; nothing in this
  specification computes a gap or a reconciliation verdict (v1.md).
- **Base, and its relation to the POC specification:** the new spec
  supersedes the Trajectory requirements of the Three-Surface POC
  specification: POC-REQ-013, 014, 040 to 045, 062, 063 and 065. They are
  restated in the new spec, and the POC spec is amended in the same change
  to retire them and point to their successors. It references, without
  restating, the POC requirements those rest on, which stay in the POC
  spec: POC-REQ-010 (work items read from the Dolt database,
  revision-stamped), 012 (the passive export is never a source), 020
  (client-rendered facts are the shared model's facts), 060 (one design
  language and epistemic encoding) and 064 (commit joins by exact
  identifier tokens).
- **Coverage:** each observable consequence in RFC-0008's coverage scope
  maps to an adopted requirement or scenario, or to a reviewed and adopted
  N/A judgment in `decisions/` (RFC8-32, VIS-4).
- **Starting point:** version 1 restates what the POC's Trajectory already
  does and tightens it. [Observed] The eleven superseded POC requirements
  carry 38 scenarios in the adopted POC specification. Version 1 designs
  no new architecture; it adds what G2 to G4 need and nothing else.
- **Size:** version 1 holds at most 60 scenarios: the 38 inherited and at
  most 22 new. A later version that passes 60 states, in its adoption row,
  the reader or agent observation that each added scenario answers. A
  scenario with no such observation is not added.
- **One writer:** one session at a time amends this specification. A
  second session that needs a change hands it to the session holding the
  specification's open bead; it does not open a parallel version.

## Prerequisites

[Observed] The installed contracts settle the first specification's shape
prerequisites. The schemas and the starting mapping remain deliverables of
the specification. Their adoption and implementation are later steps.

1. RFC3-24 and RFC-0008 §7 delegate the plan, queue, commission and
   compaction schemas to the adopted Trajectory specification (A-401).
   RFC4-18/19 govern the separate durable Execution Record envelope.
2. Approved intent awaiting commission enters through the recorded queue
   act (RFC1-28, RFC8-7, A-394).
3. RFC8-23 pins Unknown-provenance in a fleet-day account. Ordinary boards
   may filter it with a hidden count (A-395, A-404).
4. RFC-0008 §7 delegates the starting substrate-status mapping to the
   specification. RFC8-14 and RFC3-16(a) govern each project's effective
   mapping policy (A-396, A-402).
5. RFC1-29 governs commission and VIS-5 governs worker materialization
   (A-398, A-405).

RFC8-2(c) places the bounded fleet-day account in V0. RFC8-13/16 govern
normalized liveness and its absences. RFC8-20 governs V0 capture and
display, and the V1 telemetry boundary. The first specification
uses these contract choices and identifies their observable scenarios.

## Baseline and win rule

Trajectory is worth building only if it beats what the owner and the
agents already use. The baseline and the rule are fixed here, before any
run, and are not changed to suit a result.

- **Baseline.** The same five questions of G1, asked of Butlers at one
  named evaluation, answered with the tools in use today: `bd` for work
  items, `gh pr list` for hosted changes and `git log` for commits. For
  the agent consumer, the baseline is the beads coordinator ranking with
  its own `bd ready` query.
- **Measures.** For the owner: the time to answer the five questions, and
  how many answers are correct against a key written from the sources
  before either arm is read. For the coordinator: whether its chosen next
  item is eligible and warranted, judged against the same key.
- **Win rule.** Trajectory wins a measure when it is no slower and no less
  correct than the baseline, and better on at least one of the two. An
  answer Trajectory renders as Unknown with its reason counts as correct
  when the key says the evidence is absent, and as wrong when the key
  holds the answer.
- **If Trajectory does not win.** The finding goes to the owner with both
  arms' records. The specification is re-scoped to the answers where it
  wins, or stopped. No requirement is added to recover a lost measure.
- **When.** Once on the POC's Trajectory before version 1 is written,
  which gives the figure version 1 must not fall below, and again at each
  goal's acceptance.

## Goals, in order

Each goal is accepted or rejected on its own; a later goal never decides an
earlier one.

A figure Trajectory computes is shown only when a reader can check it
against a named source at the named evaluation. A figure with no such
route renders as Unknown with its reason (VIS-2). No goal is met by an
aggregate nobody can verify.

- **G1 — Five answers for every observed project.** What remains, what is
  running, what changed, what it cost, and whether the result was verified
  against intent. Each answer is a counted fact or an Unknown with its reason
  and the route that would settle it (VIS-2), in the human page and the
  machine endpoint alike. At V0 the fifth answer says what verification
  evidence exists and that no verdict is computed. Depends on nothing new.
  G1 includes a bounded past-window fleet-day account for the selected
  Butlers tracker and its observed work (RFC8-2(c)). Use the 24 hours
  ending at the answering evaluation. Name that evaluation, the source
  revision bounds used and the covered population. Show what changed, at what
  cost and under whose authority through the retained change and warrant
  records the adapters can join. Unavailable and partial coverage stays
  visible with reason and route (RFC8-19/22/24). Every qualifying account
  view, human or machine, pins its Unknown-provenance work under RFC8-23.
  Ordinary boards may filter it and disclose the count hidden.
- **G2 — Dispatched work carries its intent.** When work is commissioned
  from an adopted spec delta, its Commission record under `.syzygy/work/`
  carries the work identity and the pinned warranted intent revision,
  including a route to the requirement (RFC1-29, RFC8-10). Work no record
  explains follows prerequisite 3 and the orphan distinction in RFC8-23.
  Depends on prerequisites 1, 2, 3 and 5. *If G2 is rejected,* G1 survives
  with Unknown warrants where no admissible link exists.
- **G3 — The V0 work-axis slice, end to end.** From one adopted spec delta,
  one work item is dispatched and recorded (G2), a worker materializes it,
  and Trajectory shows the item, its warrant, its commits and the
  verification evidence that exists, with no verdict. This is v1.md's
  V0 mandatory work-axis propagation proof. G2 is its acceptance dependency.
  *If G2 is rejected or its evidence is missing,* stop G3 and report that
  V0 work-axis criterion as unmet. G1 remains independently assessable.
  Resume G3 when G2 is accepted and a normal dispatch on Butlers creates
  or reuses the scheduled item with the matching canonical Commission
  record and resolvable adopted requirement revision. From that event,
  follow the worker's attributable change and the available verification
  artifacts through both channels. A scheduler item created by Syzygy with
  its Commission record missing routes to adjudication under RFC1-29 and
  RFC8-23. G3 stays stopped until the matching governed evidence resolves.
- **G4 — Capture and display derivable running and cost facts.** Depends on
  prerequisite 1 for the existing RFC4-18/19 envelope when an admissible
  durable run record is available. Each part has its own evidence:
  - **Capture:** retain the identified scheduler state and transition
    history available at capture, VCS and hosting observations, and any
    retained worker or reviewer report that joins to the observed work.
    Acceptance requires a reproducible named evaluation with source
    references and captured facts. Where a durable run record is admissible,
    its required envelope fields and fidelity are checkable using RFC4-19.
  - **Display:** at that evaluation, both channels agree on the scheduler
    claim and RFC8-16 activity result and on the independent cost measures
    evidence supports. Examples are work-item lead time from retained
    transitions and files touched from VCS. Recorded run boundary estimates
    keep their reduced fidelity. Acceptance pairs a supported field with a
    missing field and includes the no-signal and expired-signal cases in
    RFC8-16. Unsupported measures are Unknown with reason and route, with
    coverage disclosed for a partial aggregate.
  - *If G4 capture or display is rejected,* G1 still reports the available
    facts and discloses unsupported running and cost answers as Unknown
    with their routes. G2 and G3 keep their existing acceptance evidence.

## Sequenced after this specification

- **V1 reconciliation** computes a verdict for the slice's requirement
  under the V1 contract RFC2-19 calls for.
- **V1 fleet account** applies v1.md's fleet-account acceptance test across
  the fleet. It needs preserved, attributable work, change, cost and warrant
  records across the accountable fleet window, with the fleet population
  and uncovered evidence disclosed. Acceptance is the account itself,
  linked to the day's work items and sufficient for the owner to explain
  what changed and why without reading raw diffs. The bounded V0 account is
  its proving-ground predecessor and keeps RFC8-23 pinning.
- **V1 structured post-hoc telemetry** uses captured Execution Records
  under RFC8-20. It supplies the observed evidence that deferred live fleet
  observability would annotate. Under Vision's eventual mandate, that
  telemetry is the entry criterion for later live streaming, intervention
  and control (RFC-0008 state and cost §7; SDR-5). Live views contribute
  nothing to status claims. Output can contribute evidence once captured as
  a durable, identified artifact under the applicable evidence rules.

## Riskiest assumption, tested first

The thesis this surface serves fails if real fleet work cannot carry a
recorded warrant without daily effort from the owner. A spike tests that
assumption on the proving ground before version 1 is written:

1. One Commission record is written by hand into Butlers' `.syzygy/work/`
   for one real, adopted Butlers requirement.
2. One real work item is dispatched the normal way, by an agent session
   that is given no instruction beyond its usual ones.
3. The record of the spike says whether the warrant survived to the
   merged change, what the owner had to do, and what the POC's Trajectory
   showed of it.

The spike's record shapes G2's schema; no schema is designed before it.
G2 and G3 then test the same assumption at specification strength, before
G4 and before any further presentation work. If dispatches made by agent
sessions do not record their warrant in normal use, that finding goes to
the owner as evidence against the approach, not as a defect to patch
around.

## Projects observed, and where acceptance rests

- **Butlers, the proving ground**, already observed by the Three-Surface
  POC and on the owner's owned-repository list. G1 to G4 are accepted on
  Butlers. G2 and G3 write their dispatch records into Butlers' own
  `.syzygy/work/` (VIS-5: Syzygy writes only within `openspec/**` and
  `.syzygy/**`).
- **Syzygy's own repository**, as a second demonstration only. No goal's
  acceptance rests on Syzygy observing itself (v1.md "Proving ground";
  trust-and-evidence.md, self-observation).

## Consumers

- **The owner**, through the Trajectory page.
- **Agents, in real use:** the beads coordinator's ranking step reads
  Trajectory's "what remains" answer and its eligibility per item from the
  machine endpoint, instead of its own `bd ready` query, when it chooses the
  next work on a project Syzygy observes. The specification names that
  endpoint and its parity with the page (v1.md "Agent consumption").

## Non-goals

- Computing gaps between intent and observed state, and computing a
  reconciliation verdict (V1, v1.md, RFC2-19).
- Live streaming, intervention and control (deferred in the sequence above).
- Editing or dispatching work from the Trajectory page itself.
- Mission Control and the deferred waves C1, C2, D1 and D2.
- Multi-user use.

## Launch gate

[Observed] The gate was administered three times, on `60754c05`,
`022ba094` and `95c09387`, and returned NOT READY each time, with 18, 9
and 8 questions Not met (`TREND.md`). The full instrument is not
administered a fourth time. A review gates nothing (VIS-4); the findings
of administration 3 are routed as follows.

- **The normalized-state overlap (E2, E3)** is a Trajectory shape
  question: a tracker can report an item claimed while a joined VCS record
  proves its merge, and RFC8-13 lets both hold. It is settled, with the
  assessor's fixture, before version 1's state scenarios are written.
- **The reading-route and attribution findings (C1, C3, C4, D3, D4, F4)**
  concern the Overview, the README, the task router, RFC7-25 and
  RFC3-16(a). None is about Trajectory. They are repaired as ordinary
  hygiene and do not hold the specification.
- **The Unknowns (A6, F1, F2, F3)** ask for evidence this charter now
  supplies in part: "Size" bounds the specification, and the spike and the
  baseline run produce the first observed records. The rest stay Unknown.

Version 1 gets one fresh review when it is written, is repaired once and
is adopted (CC-REV-2). The spike and the baseline run come first.
