[Observed] At `fda9c8ba91ccd9aa67b210ca4d42af1e18dad00e`, requirements 001–010 match the proposed V0 subjects. 011 is `post-v1`.

[Inferred] **Narrow the exclusions before adoption.**

- RFC8-12/13 permit deferring verdict production and its positive projection when V0 admits no qualifying verdict. Specify that input boundary explicitly. RFC8-13 says “Where the chain supports normalized `reconciled` with its required tier and evaluation identity, apply the RFC8-12 projection.” Test covered and unmapped merges independently.
- RFC8-20 reserves “structured, post-hoc execution telemetry” for V1. Preserve admissible Execution Record evidence, runs, source references, fidelity and partial cost coverage in 003/007/008. Excluding every record detail would contradict those scenarios.
- RFC8-28 makes the six chain states “first-class Trajectory states, queryable and filterable on the durable identity.” Defer computing verdicts only. Keep the vocabulary, separate fields, distinguishable marks, counts, filters and handoffs in 006/008. RFC8-29 expressly reserves the computed navigable gap for V1. Keep V0 pending absence separate from claim Unknowns, with its identity, merge, warranted revision and resolution route. A broken warrant cannot invent pending.
- [Observed] The matrix currently routes five consequences to 011 and disclaims reviewed N/A. CC-SPEC-8 requires per-consequence reasons linked to the specification’s adoption row and fresh review of the matrix. Check adjacent contracts and coordinate the POC delta. CC-SPEC-11 also requires a counted scope-obligation table partitioned into covered, excluded by named non-goal, and unresolved with resolution. The RFC8 matrix alone cannot establish that coverage.

[Unknown] Adoption readiness beyond these scope checks. This review covers baseline bytes only.
