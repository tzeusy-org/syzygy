# First specification charter: Trajectory, the work surface

This charter states what Trajectory's first specification of record is
meant to cover. It is the `FIRST_SPEC_CANDIDATE` of the launch gate whose
parameters are in `PARAMETERS.md` beside it. It is a draft for the gate to
judge, not a specification and not an adoption.

## What the specification is

- **Name and home:** one OpenSpec change, `openspec/changes/trajectory-work-surface/`,
  with proposal, design, one capability spec and a contract coverage map.
  Later changes to Trajectory amend this one change in place, under new
  versions; they do not open new change directories per feature.
- **Binding:** an agent adoption row in
  `.syzygy/governance/decisions/AGENT-ADOPTIONS.md` and a version tag
  (VIS-4, CC-SPEC-10).
- **Base:** it takes over, as its starting requirements, the Trajectory
  requirements of the Three-Surface POC specification (POC-REQ-013, 014, 040
  to 045, 060, 062, 063, 065), restated where needed, so that Trajectory
  has one home.
- **Coverage:** every clause of RFC-0008 maps either to a requirement or
  scenario in this change, or to a reviewed not-applicable judgment recorded
  as an adoption row (RFC8-32).

## Goals

- **G1 — Five answers for every observed project.** What remains, what is
  running, what changed, what it cost, and whether the result was verified
  against intent. Each answer is a counted fact or an Unknown with its reason
  and the route that would settle it (VIS-2), in the human page and the
  machine endpoint alike.
- **G2 — Work items carry their intent.** Work that Syzygy dispatches is
  recorded with the requirement and revision that warranted it, in a durable
  record under `.syzygy/work/`, so the "why" of an item is Observed rather
  than Unknown. Work no record explains renders by a stated rule.
- **G3 — One real reconciliation, end to end.** At least one requirement is
  carried from an adopted spec delta through dispatched work, merge and
  verification evidence to a reconciliation verdict that Trajectory shows.
  This is the V0 work-axis propagation slice (v1.md).
- **G4 — "Running" and "cost" come from records.** Agent sessions that do
  the work are captured as durable execution records, so the running and
  cost answers rest on identified artifacts, not on live output.

## Non-goals

- Computing gaps between intent and observed state (V1, v1.md).
- Live fleet monitoring as a stream (deferred, v1.md; G4 records sessions
  only once captured).
- Editing or dispatching work from the Trajectory page itself.
- Mission Control and the deferred waves C1, C2, D1 and D2.
- Multi-user use.

## Projects observed

- The owner's proving-ground project (Butlers), as the Three-Surface POC
  already observes it.
- Syzygy's own repository as a second project, for G2 and G3, since its
  work is dispatched by agent sessions this repository records.
