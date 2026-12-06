# First specification charter: Trajectory, the work surface

This charter states what Trajectory's first specification of record is
meant to cover. It is the `FIRST_SPEC_CANDIDATE` of the launch gate whose
parameters are in `PARAMETERS.md` beside it. It is a draft for the gate to
judge, not a specification and not an adoption.

Words: **materialize** is used here only in doctrine's sense, a worker acting
on scheduled work and producing the change (vision.md, architecture.md).
Syzygy's own act of writing a record of work it dispatched is called
**recording the dispatch**.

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
- **Coverage:** every clause of RFC-0008 maps either to a requirement or
  scenario in this change, or to a reviewed not-applicable judgment recorded
  as an adoption row (RFC8-32).

## Prerequisites

Each must be settled, by an adoption row or an amended contract, before the
specification is written. The remediation brief beside this file tracks
them.

1. One owner for the `.syzygy/work/**` record schemas (needed by G2).
2. The queue for approved intent not yet dispatched (RFC8 §8 q2), or a
   recorded decision that the first spec has no such queue.
3. Whether Unknown-provenance work shows by default (RFC8 §8 q4).
4. One home for the mapping from tracker statuses to Trajectory's status
   vocabulary.
5. A distinct contract word for recording a dispatch, so "materialize" keeps
   doctrine's meaning.

## Goals, in order

Each goal is accepted or rejected on its own; a later goal never decides an
earlier one.

- **G1 — Five answers for every observed project.** What remains, what is
  running, what changed, what it cost, and whether the result was verified
  against intent. Each answer is a counted fact or an Unknown with its reason
  and the route that would settle it (VIS-2), in the human page and the
  machine endpoint alike. At V0 the fifth answer says what verification
  evidence exists and that no verdict is computed. Depends on nothing new.
- **G2 — Dispatched work carries its intent.** When work is dispatched from
  an adopted spec delta, the dispatch is recorded under `.syzygy/work/` with
  the requirement and the specification revision that warranted it, so the
  "why" of that item is Observed rather than Unknown. Work no record explains
  renders by the stated rule of prerequisite 3. Depends on prerequisites 1,
  2, 3 and 5. *Fallback if G2 is rejected:* G1 stands, with every item's
  intent Unknown, as today.
- **G3 — The V0 work-axis slice, end to end.** From one adopted spec delta,
  one work item is dispatched and recorded (G2), a worker materializes it,
  and Trajectory shows the item, its warrant, its commits and the
  verification evidence that exists, with no verdict. This is v1.md's
  propagation proof-of-concept on the work axis. Depends on G2. *Fallback
  if G2 slips:* none; G3 waits for G2 and is never faked by a hand-written
  record.
- **G4 — "Running" and "cost" come from records.** Agent sessions that do
  the work are captured as durable execution records, so the running and
  cost answers rest on identified artifacts, not on live output. Depends on
  prerequisite 1. *Fallback if G4 is rejected:* the running and cost answers
  stay Unknown with their routes, as today.

**Sequenced after this specification (V1, not in scope):** a reconciliation
verdict for the slice's requirement, computed from its evidence, under the
V1 contract that RFC2-19 calls for. It is named here so it is not dropped.

## Riskiest assumption, tested first

The thesis this surface serves fails if real fleet work cannot carry a
recorded warrant without daily effort from the owner. G2 and G3 test that
assumption on the proving ground first, before G4 and before any further
presentation work. If dispatches made by agent sessions do not record their
warrant in normal use, that finding goes to the owner as evidence against
the approach, not as a defect to patch around.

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
- Live fleet monitoring as a stream (deferred, v1.md; G4 records sessions
  only once captured).
- Editing or dispatching work from the Trajectory page itself.
- Mission Control and the deferred waves C1, C2, D1 and D2.
- Multi-user use.
