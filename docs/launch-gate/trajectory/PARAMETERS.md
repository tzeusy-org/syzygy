# Launch-gate parameter block: Trajectory

This is the parameter block for the pre-specification launch gate scoped to
Trajectory, Syzygy's work surface. It binds the th-projects launch-gate
instrument (th-projects skill, project-direction subskill, reference file
launch-gate.md, v1.1, sha256
97b1fd3a7b778679a1bb492ff737699ec1c5d098741dc8f7e5e9c8464fd47d73) to this
subject. The instrument lives in the agent's skill package, outside this
repository; the digest binds the bytes the administration used. It is a process input: no verdict reached under it adopts, accepts or
approves anything (VIS-4).

The gate asks one question: are Trajectory's goals and requirements settled
well enough that its first specification of record can be written from them?

**Instrument choice.** Capability 1's local instrument is
`launch-gate-pre-specifications.md`, successor policy v2.5 with schema 2.1.
Trajectory uses the pinned th-projects instrument as its VIS-4 review
practice. Its records live under `docs/launch-gate/` and
`docs/reviews/trajectory-launch-gate/`. The record of the Capability 1
policy approval explains the retained candidate-era source banner.
[Capability 1 policy record](../../../.syzygy/governance/decisions/LAUNCH-GATE-V2.5-AUTHORITY-DECISION.md).

[Observed] The readiness repair corrects the policy description and
record routes in the instrument-choice paragraph. The pinned instrument,
parameter table and scored question text carry forward from the
administration at `022ba094bc557cb99ebbc20a11ec3f41594b703a`.

The [G] questions below were written from doctrine and the charter's goals
only, before the administration, without reading RFC-0008 or the
Three-Surface POC specification. They are never changed to suit a verdict.

| Parameter | Binding |
|---|---|
| `PROJECT` | Syzygy, scoped to Trajectory (the work surface, `work/`) |
| `GOAL_STATEMENT` | `.syzygy/governance/doctrine/` (vision.md, v1.md, architecture.md, trust-and-evidence.md, security.md; glossary in README.md) |
| `ENTRY_DOCUMENT` | `README.md`, `.syzygy/intent/OVERVIEW.md` (presentation, never authority) |
| `CURRENT_STATE` | `PROJECT-STATUS.md` |
| `SHAPE_CORPUS` | `.syzygy/governance/contracts/rfcs/RFC-0008/` (Trajectory) and the RFCs it depends on (RFC-0001 to RFC-0007), the topology bundle `.syzygy/map/topology-candidates/`, and the Trajectory requirements of `openspec/changes/three-surface-poc-experience/` (POC-REQ-013, 014, 040 to 045, 060, 062, 063, 065) with its `CONTRACT-COVERAGE.md`. Readable for answering; never used to derive questions |
| `SPEC_MEDIUM` | `openspec/` per `contracts/candidates/HOW-TO-AUTHOR-A-SYZYGY-SPEC.md`; bound by an agent adoption row in `.syzygy/governance/decisions/AGENT-ADOPTIONS.md` plus a version tag (VIS-4, CC-SPEC-10) |
| `FIRST_SPEC_CANDIDATE` | `docs/launch-gate/trajectory/CHARTER.md` at the administered commit |
| `HUMAN_DECIDER` | The owner decides four classes only (doctrine, secrets, writes to repositories the owner does not own, exposure beyond the tailnet and release); agents decide everything else and record each adoption as one `AGENT-ADOPTIONS.md` row, open to the owner's veto (VIS-4, D10) |
| `EPISTEMIC_LABELS` | [Observed] / [Inferred] / [Unknown]; no evidence is Unknown, never green or zero (VIS-2) |
| `THESIS_CHECKPOINTS` | vision.md "Success": the owner reaches for Syzygy first and ends orchestration days with an evidence-linked account of what changed and why; judged by the owner at each stage gate. For Trajectory the checkpoints are the v1.md stage tests "Agent consumption" (V0) and "Fleet account" (V1), each with its declared evidence artifact. Falsifier: after sustained real use across the proving ground, the owner still cannot account for a fleet day from Syzygy alone |
| `RESOURCE_ENVELOPE` | One owner, part-time attention, reachable asynchronously. Agent sessions (Claude Code) do the authoring, implementation and review. No money budget and no calendar are stated anywhere: [Unknown]. Stop condition: any work that would need a second human, a hosted service beyond the tailnet, or a paid provider not already in use stops and goes to the owner |
| `D2_ROUTINE_TASK` | Change the wording of the notice Trajectory shows beside closed work items |
| `D2_AUTHORITY_TASK` | Change which work-state values Trajectory may show as its status columns |
| `D2_SEAM_TASK` | Make a Trajectory work item show the specification requirement that warrants it, so that a reader can follow it to that requirement on Polaris |

## NEAR_MISSES (A3)

Each is a plausible product a careless reader could take for Trajectory. The
reviewer accepts or rejects each against the goal statement, with a citation.

1. **A rich Beads board.** A kanban and dependency-graph view of the tracker,
   with burndown charts and per-epic progress bars, where an epic whose
   children are all closed shows as complete.
2. **A merge-and-CI dashboard.** A page that lists each work item with its
   merged pull request and its green CI run, and marks an item verified when
   both exist.
3. **A live agent cockpit.** A view of every running agent session, its
   terminal output, current tool call and token spend, refreshed live, with no
   link from a session to the specification or work item that motivated it.

## E4_CANDIDATES (E4)

The reviewer classifies each as shape (doctrine, design contract or topology)
or spec (an OpenSpec requirement or scenario), with the governing artifact.

1. Closed work is never rendered as done, complete or verified unless
   verification evidence exists.
2. WHEN the tracker revision cannot be read THEN the "what remains" answer
   renders Unknown with its reason and its route.
3. Trajectory's default view groups work items under their parent epic.
4. An open work item that matches no materialization record is an
   orphaned-work Contradiction, unless it predates the first materialization
   record, in which case it is Unknown-provenance.
5. A claimed work item with no progress signal for 24 hours renders
   stale-or-dead.

## [G] questions (goal-derived, project namespace P)

- **P1** (vision.md Thesis, "Work is never proof"; VIS-2) Does the shape
  define, for each answer Trajectory gives, which evidence makes it Observed,
  so that no work-record state alone (closed, merged, CI green) can render
  satisfaction of intent?
  *Fails when:* any answer path could render a work-record state as verified,
  or the evidence that would make "verified against intent" Observed is named
  nowhere.
- **P2** (v1.md V0, "Propagation proof-of-concept", work axis) Is the V0
  work-axis slice, from one adopted spec delta to one dispatched work item
  that a worker materializes, specified end to end with the evidence that
  closes it, and either inside the first spec or explicitly sequenced after
  it?
  *Fails when:* no artifact names the slice's start, its dispatch path and
  the evidence that shows it was materialized, or two artifacts place it
  differently.
- **P3** (v1.md "Proving ground") Does the first spec's acceptance rest on at
  least one proving-ground project other than Syzygy itself?
  *Fails when:* Syzygy observing its own repository is the only demonstration
  the first spec's acceptance needs.
- **P4** (vision.md "Eventual mandate: live fleet observability"; v1.md
  Deferred) Is live fleet observability named and sequenced with entry
  criteria, and is its boundary with Trajectory's "what is running" answer
  defined, so that the first spec neither drifts into a live cockpit nor
  drops the mandate?
  *Fails when:* the mandate has no entry criteria anywhere, or "what is
  running" could be satisfied by streaming live output that is not a durable,
  identified artifact.
- **P5** (vision.md "Two first-class consumers"; v1.md "Machine-queryable
  endpoints", "Agent consumption") Does every Trajectory answer have a
  machine-queryable form that agrees with the human one, and is at least one
  real agent workflow named as its consumer?
  *Fails when:* an answer exists only as rendered HTML, or no workflow is
  named that would consume the endpoint in real use.
- **P6** (VIS-5, VIS-6; v1.md "Non-code writes") Is it settled what
  Trajectory may write and where (for example a record of work Syzygy
  dispatched under `.syzygy/**`, or the work scheduler through its typed
  adapter), and what it only derives?
  *Fails when:* the first spec would have to invent a write path, a record
  home or an exception to VIS-6.
- **P7** (vision.md "Success", "what changed and why"; VIS-2) Does the shape
  say how the "why" of a work item is established, including for work that
  existed before Syzygy and work no Syzygy record explains, and how each case
  renders?
  *Fails when:* the first spec would have to decide by itself which
  unexplained items are a fault and which are simply of unknown origin.
