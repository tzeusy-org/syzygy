# Trajectory launch gate

## Patterns

- `trajectory-launch-gate/LG-[0-9-]+-[0-9a-f]+-RAW\.md`
- `trajectory-launch-gate/LG-[0-9-]+-[0-9a-f]+-CORRECTION-RAW\.md`
- `trajectory-launch-gate/R-OJ20-7-READINESS-DELTA-RAW\.md`
- `trajectory-launch-gate/R-OJ20-7-ADMITTED-MERGE-DELTA-RAW\.md`
- `trajectory-launch-gate/PR-1154-a9b0f0d5c-DELIVERY-(RAW\.md|EVIDENCE\.json)`

## What was under review

[Observed] Whether Trajectory’s goals and requirements are settled enough to
write its first specification of record. The th-projects launch-gate
instrument v1.1 uses the parameter block and charter bound to each assessed
commit. The trend links the assessment records and their dispositions.
[Trajectory launch-gate trend](../launch-gate/trajectory/TREND.md)

## Last verdict of record, and where the findings landed

[Observed] Administration 3 returned `NOT READY` on protected `95c09387`
(`trajectory-launch-gate/LG-2026-12-06-95c09387-RAW.md:715`). E2 and E3
identify an overlap between RFC8-13's `active` and `merged`
predicates. The raw record preserves the remaining authority and reading-path
findings, the four Unknowns and the completed G1 exercise.
[Raw administration](../reviews/trajectory-launch-gate/LG-2026-12-06-95c09387-RAW.md)
[Remediation after administration 3](../launch-gate/trajectory/REMEDIATION-2026-12-06-95c09387.md)

[Observed] Administration 2, with the scoped correction, records `NOT READY`
(`trajectory-launch-gate/LG-2026-12-06-022ba094-CORRECTION-RAW.md:66`). The
remediation brief leads to the revisions and the next full administration
at a repaired protected commit.
[Remediation after administration 2](../launch-gate/trajectory/REMEDIATION-2026-12-06.md)

[Observed] The separate normative review returned `REVISE` for proposed
readiness delta `6bc520320d6fd4eb5319147100c714e9e3beec58`. Its two
findings and their dispositions are recorded alongside the repair's
specification impact. Administration 2 retains its verdict on its own
assessed subject.
[Raw normative review](../reviews/trajectory-launch-gate/R-OJ20-7-READINESS-DELTA-RAW.md)
[Readiness repair impact](../launch-gate/trajectory/READINESS-REPAIR-IMPACT.md#independent-review-disposition).

[Observed] The independent review of the same-item merge and reading-route
delta returned `REVISE` for proposed subject `10f4f8aca3fd126e4710354974c34995e82e882b`
(`trajectory-launch-gate/R-OJ20-7-ADMITTED-MERGE-DELTA-RAW.md:1`).
The dispositions record the corrected evidence boundaries and current
authority routes. Administration 3 retains its verdict on its assessed
subject.
[Raw normative review](../reviews/trajectory-launch-gate/R-OJ20-7-ADMITTED-MERGE-DELTA-RAW.md)
[Successor review dispositions](../launch-gate/trajectory/E2-E3-NORMALIZED-STATE-DELTA.md#independent-review-disposition)

[Observed] The independent delivery review of published PR #1154 head
`a9b0f0d5c523848a3ae1bdc8d0da88f9c03a12eb` returned `REVISE` and
identified remaining gaps in the directed fixture. The follow-up records
the new cases and the limits of the model.
[Raw delivery review](../reviews/trajectory-launch-gate/PR-1154-a9b0f0d5c-DELIVERY-RAW.md)
[Evidence disposition](../launch-gate/trajectory/E2-E3-NORMALIZED-STATE-DELTA.md#delivery-review-of-pr-1154).
