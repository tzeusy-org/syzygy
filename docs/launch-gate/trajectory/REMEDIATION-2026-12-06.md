# Trajectory launch-gate remediation after administration 2

[Observed] The independent assessment at
`022ba094bc557cb99ebbc20a11ec3f41594b703a` returned **NOT READY**. E2
and E3 were Not met. The original raw record SHA-256 is
`5160aaab2dbd7b84fae9ca5168c8e7da4cf32e92dd309636532fdd89a72b4d34`.
The scoped correction SHA-256 is
`3f1e87650843fa3fa3a9609a9c6a5d36dc7ab08bb8d5115b24ab6d0aacc4a71c`.
It records B4 and P4 as Met. The quotations resolve at the assessed commit.
[Raw administration](../../reviews/trajectory-launch-gate/LG-2026-12-06-022ba094-RAW.md)
[Scoped correction](../../reviews/trajectory-launch-gate/LG-2026-12-06-022ba094-CORRECTION-RAW.md)

## Settle the three shape questions before specifying

1. **Stage G4's capture and display obligations (E2, E3 R1).** [Observed]
   G4 treats durable execution records as part of the V0 charter.
   RFC8-20 sets V0 to facts supplied by derivation-first adapters and
   reserves structured post-hoc telemetry for V1. Specify the V0
   record inputs, which fields the running and cost answers may derive,
   and when those answers show Unknown. Set separate acceptance for
   capture and display so each observable consequence has its own proof.
   [Charter](CHARTER.md)
   [RFC8-20](../../../.syzygy/governance/contracts/rfcs/RFC-0008/state-vocabulary-and-cost.md)
2. **Place the fleet-day account (E2, E3 R2).** [Observed] RFC8-2(c) needs a
   past-window account at the supported fidelity. RFC8-23 pins
   Unknown-provenance in that account. The charter sequences the
   reconciliation verdict and leaves the account's delivery implicit.
   Decide what the first spec must cover and name the later stage and
   prerequisite for any deferred account. Preserve pinning on any
   qualifying fleet-day view.
   [RFC8-2](../../../.syzygy/governance/contracts/rfcs/RFC-0008/identity-authority-materialization.md)
   [RFC8-23](../../../.syzygy/governance/contracts/rfcs/RFC-0008/accounting-reconciliation-and-release.md)
3. **Specify the no-signal liveness outcome (E3 R3).** [Observed] A declared
   staleness bound and a scheduler claim can coexist with no admissible
   progress signal or last-signal instant. RFC8-13 and RFC8-16 require
   truthful absence and leave the normalized result underspecified at that
   input. Define the existing value and reason, or scope normalization out
   of the first spec while retaining the claim and Unknown liveness.
   Verify this case and the expired-signal comparison in both channels.
   [RFC8-13 and RFC8-16](../../../.syzygy/governance/contracts/rfcs/RFC-0008/state-vocabulary-and-cost.md)

## Repair the charter and its default reading path

- **State G3’s stop and resumption conditions (B2).** [Observed] The
  charter preserves G1 if G2 is rejected and gives G4 its own schema
  prerequisite. G3’s end-to-end proof depends on G2. Name the unmet V0
  acceptance criterion and the evidence and event that resume G3 after
  the G2 dependency is satisfied.
  [Charter](CHARTER.md)
- **Align decision ownership and current status (C1, C3, C4, D4, F4).**
  [Observed] RFC8-16 and RFC8-32 still use owner-act wording for the
  effective staleness bound and reviewed N/A. The RFC index also uses
  owner-act-only wording. Apply the VIS-4 allocation to the specific
  lower clauses and their index. Correct the pending-Overview wording in
  README and project status, the authority and evidence descriptions on
  the front door, and the present-tense predecessor policy version.
  Mark any historical wording retained at the sentence where it appears.
  [VIS-4](../../../.syzygy/governance/doctrine/vision.md)
  [RFC-0008 index](../../../.syzygy/governance/contracts/rfcs/RFC-0008/README.md)
  [README](../../../README.md) [Project status](../../../PROJECT-STATUS.md)
  [Overview](../../../.syzygy/intent/OVERVIEW.md)
- **Make commission findable (D3).** [Observed] The default POC
  walkthrough calls the scheduler effect materialization. The installed
  contract calls it commission and reserves materialization for the
  worker. Correct the reading route and label the bounded predecessor
  behavior where it still applies.
  [POC walkthrough](../../THREE-SURFACE-POC.md)
  [RFC1-29](../../../.syzygy/governance/contracts/rfcs/RFC-0001-project-graph-identity-state-planes.md)
- **Put the telemetry entry criterion in the charter’s sequence.**
  [Observed] RFC-0008 names telemetry as the entry criterion for deferred
  live streaming, intervention, and control. The charter acknowledges
  the deferral in its non-goals. Carry the existing condition into the
  roadmap’s sequence under Vision’s live fleet observability obligation
  and retain the durable evidence boundary in RFC8-20.
  [Vision](../../../.syzygy/governance/doctrine/vision.md)
  [RFC-0008 state vocabulary and cost](../../../.syzygy/governance/contracts/rfcs/RFC-0008/state-vocabulary-and-cost.md)

## Recheck readiness

[Unknown] The time and cost envelope (A6), convergence and corpus
proportion (F1 and F2), and firsthand comprehension of a bounded relevant
owner packet (F3) remain unresolved. Preserve the reasons and the evidence
that would settle them in the next run.

[Inferred] The prior proposals on stage coherence, consistent terms across
layers and predecessor overlap, plus the current proposals on cross-version
consumer continuity and recovery after a partial write, belong in any
subsequent instrument review. Keep this comparison on the same questions
and retain the proposals in their original records.

[Inferred] Repair the shape questions first, then correct the charter and
reading path. Review those repairs together and re-administer the full
instrument at the repaired protected commit before
`trajectory-work-surface` specification authoring.
[Previous remediation](REMEDIATION.md)
