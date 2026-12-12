# First specification charter: Trajectory, the work surface

> **Historical scope, 2026-12-12.** The [direction decision](../../../.syzygy/governance/decisions/TRAJECTORY-DIRECTION.md)
> supersedes this authoring brief for new exploration. The recorded
> comparisons and stop decision below still describe this approach.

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
6. RFC8-13 selects a single normalized value when an admitted merge joins
   to the same item as a covered scheduler status. RFC8-14 preserves the
   unmapped case, RFC8-16 preserves the activity evidence, and RFC8-28
   carries the separate chain state. The specification exercises these
   outcomes at one identified evaluation in both channels.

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
- **G2 — Work shows the intent it names.** Trajectory joins a work item
  to a requirement from what normal dispatch already leaves behind: an
  exact requirement identifier, or the tracker's own specification field,
  in the work item's record, resolved against the specifications at the
  observed revision. Each join renders as a citation the item makes,
  [Observed], with a route to the requirement. It is never rendered as a
  Commission or as a verdict. An item with no resolving citation keeps its
  governing intent Unknown, with the reason, and the page states how many
  items are covered. Reading a tracker field follows the existing secret
  screening unchanged (SEC-5); the specification names the fields read.
  The Commission record (RFC1-29, RFC8-10) stays the only record that
  commission occurred. G3 exercises one; version 1 does not require one
  of every dispatch. Work no record explains follows prerequisite 3 and
  the orphan distinction in RFC8-23. Depends on prerequisite 3. *If G2 is
  rejected,* G1 survives with Unknown warrants where no admissible link
  exists.
- **G3 — The V0 work-axis slice, end to end.** From one adopted spec delta,
  one work item is dispatched and recorded by its Commission record
  (RFC1-29, RFC8-10; prerequisites 1, 2 and 5), a worker materializes it,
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
recorded warrant without daily effort from the owner. That assumption was
measured on the proving ground before version 1 was written, and it does
not hold today.

[Observed] Of 176 Butlers work items closed in the 14 days to 2026-12-07,
29 cite a requirement identifier, 18 cite one that exists in Butlers'
specifications, 78 have a merged commit naming them and 7 have both. None
of Butlers' 2,241 requirement headings carries an identifier
(`docs/evidence/syzygy-oj20-9/`). [Inferred] On the same day the POC's
Trajectory answered 2 of 10 baseline questions against 7 for `bd`, `gh`
and `git`, and showed governing intent as Unknown for every work item
(`docs/evidence/syzygy-oj20-10/`).

What follows from it:

- G2 is narrowed to what dispatch already leaves behind. Version 1 shows
  the citations that exist and counts the rest as Unknown. It asks no
  agent session to write a new record.
- The covered share is the measure. The 18 of 176 is the starting figure;
  the baseline protocol is re-run at each goal's acceptance.
- Requirement identities in Butlers are Butlers' to add. Whether and when
  is decided there, apart from this specification.
- G3 still proves the Commission route once, end to end, before G4 and
  before any further presentation work.

If the covered share does not rise in normal use, that finding goes to the
owner as evidence against the approach, not as a defect to patch around.

## Projects observed, and where acceptance rests

- **Butlers, the proving ground**, already observed by the Three-Surface
  POC and on the owner's owned-repository list. G1 to G4 are accepted on
  Butlers. G3 writes its Commission record into Butlers' own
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

- **The normalized-state overlap (E2, E3)** is settled by prerequisite 6.
  A covered claim with recent progress and an admitted same-item merge
  projects as `merged` in V0. Both channels retain the claim, signal and
  distinct chain evidence. The [semantic delta](E2-E3-NORMALIZED-STATE-DELTA.md)
  records the assessor's case and the limits of the model evidence.
- **The reading-route and attribution findings (C1, C3, C4, D3, D4, F4)**
  concern the Overview, the README, the task router, RFC7-25 and
  RFC3-16(a). None is about Trajectory. They are repaired as ordinary
  hygiene and do not hold the specification.
- **The Unknowns (A6, F1, F2, F3)** ask for evidence this charter now
  supplies in part: "Size" bounds the specification, and the spike and the
  baseline run produce the first observed records. The rest stay Unknown.

Version 1 gets one fresh review when it is written, is repaired once and
is adopted (CC-REV-2). The spike and the baseline run come first.

## Version 1 disposition

[Observed] The [third baseline record](https://github.com/tzeusy-org/syzygy/tree/evidence/trajectory-2026-12-12)
is the JSON message of annotated tag `evidence/trajectory-2026-12-12`.
Read it with `git cat-file tag evidence/trajectory-2026-12-12`. At the
December 12 evaluation, 16 items remained, each deferred. Three closed
inside the day. The two arms agreed on those items and a median elapsed
time of 58,095 seconds.

[Inferred] The baseline scored 9/10 in 37 seconds and Trajectory scored
7/10 in 19 seconds. Both missed the count of closures named in reachable
commit messages. The key found two. The baseline counted three from
hosted PR text. Trajectory counted one from bounded commit subjects.
Trajectory also returned Unknown for the counts of named requirements
and retained review receipts. The key found neither in its defined
populations. The OpenSpec tree was absent at the observed revision.
This result says nothing about evidence held elsewhere.

[Inferred] The score uses retained tracker review receipts as the proxy
for verification evidence, as in the earlier runs. Other forms of evidence
remain [Unknown]. Giving Trajectory credit for that uncertainty alone
would raise its score to 8/10 against 9/10. Dropping that question gives
7/9 against 8/9. The scored capture preceded the working-set check.
A later matching export can corroborate its contents but cannot establish
the working-set state at the earlier instant.

[Inferred] Stop version 1 under the win rule. The faster arm lost accuracy.
Both arms found no eligible item. The run measured time for each whole
arm, so it establishes no faster individual answer on which to narrow
scope. The POC requirements stay in force. No successor, version tag,
new recovery requirement or implementation authority follows. Preserve
the goals above for reconsideration if a future comparison establishes a
win. A positive coordinator choice and G3 propagation remain [Unknown].
