# Trajectory · consequence map for the strategic atlas

**Review material at baseline d93b0fdf7.** [Observed] RFC8-32 says
“This contract schedules nothing.” CC-SPEC-8 requires “rows are per
observable consequence”. The source modules cover
[identity](../../../.syzygy/governance/contracts/rfcs/RFC-0008/identity-authority-materialization.md),
[state](../../../.syzygy/governance/contracts/rfcs/RFC-0008/state-vocabulary-and-cost.md)
and [accounting](../../../.syzygy/governance/contracts/rfcs/RFC-0008/accounting-reconciliation-and-release.md).

[Inferred] Numbers refer to [draft requirements](specs/trajectory-work-surface/spec.md)
by suffix, e.g. 003 means REQ-trajectory-work-surface-003. Each row gives
an observation that would distinguish the behavior. A target is a proposed
test, never a pass. **Open** marks outstanding scope or evidence. The
[predecessor map](../../specs/three-surface-poc-experience/CONTRACT-COVERAGE.md)
binds only its own scope. No reviewed N/A is claimed here.

| Clause | Observation or counterexample | Target |
|---|---|---|
| RFC8-1 | Desired, execution and observed items keep distinct labels | 001 |
| RFC8-1 | Unknown plane remains counted with a route | 001 |
| RFC8-2 | A refused action leaves no editable scheduler copy | 005 |
| RFC8-2 | Closure cannot mark progress as satisfaction | 006 |
| RFC8-2 | A selected fleet day accounts for scope, changes, cost and authority | 007 |
| RFC8-3 | Rebuild from identical captured inputs reproduces each answer | 005 |
| RFC8-3 | A write uses the authority synchronously, attributes it and rereads | 005 |
| RFC8-4 | Child plans retain proposal identities and commissioned sets retain scheduler IDs | 002, 003 |
| RFC8-4 | A review lane and PR evidence remain distinct from execution and verification runs | 003, 009 |
| RFC8-4 | A warrant traces to a relation or Decision and a verdict to its evaluation | 003, 006 |
| RFC8-5 | Personal ideas and milestones contribute no work or authority | 001 |
| RFC8-5 | Intake resolves to a capability before acquiring status | 001 |
| RFC8-5 | A dismissal names its Decision and a Contradiction blocks a conclusion without auto-scheduling | 001, 002 |
| RFC8-6 | Retention record K identifies summarized, discarded and queryable detail without changing status | 010 |
| RFC8-7 | Draft, review, approval, recorded queue act and Commission stay distinguishable | 002, 003 |
| RFC8-7 | After Commission only scheduler history supplies withdrawal and supersession | 005 |
| RFC8-7 | Immutable transition evidence survives without appending live fields to C | 005 |
| RFC8-8 | Claims without approved coverage, uncommissioned intent and open commissioned work have separate populations | 002 |
| RFC8-8 | Drafts excluded and exclusive choices counted once, with separate contexts | 002, 005 |
| RFC8-8 | Known adapter creator and missing C create a pinned Contradiction and suspend conclusion | 002 |
| RFC8-8 | Other creator and unknown creator differ on orphan-check certainty | 002 |
| RFC8-8 | Independent adjudication and a superseding reference are required after partial failure | 002 |
| RFC8-8 | Merge without Commission preserves external versus orphan routing | 006 |
| RFC8-9 | Polaris and Trajectory agree on the plan, but only Polaris adopts intent | 005 |
| RFC8-10 | One immutable proposal, item set and intent revision join with commissioning evaluation alongside | 003 |
| RFC8-10 | Missing or incomplete record supplies no Commission or evidence of worker action | 002, 003 |
| RFC8-11 | Edited pointer is annotated at T, then reasserted without a false Contradiction | 005 |
| RFC8-11 | Divergent scheduler history never rewrites the record | 005 |
| RFC8-12 | Snapshot mapping, version and adoption control one qualified value alongside chain state | 006, 009 |
| RFC8-12 | Local absences stay outside claim totals. Draft and dismissal stay outside normalized values | 001, 002, 009 |
| RFC8-12 | Verdict-backed normalized reconciled requires chain tier and evaluation | 011 · V1 |
| RFC8-13 | Approved alternatives appear as selectable futures, never as parallel delivery | 002, 009 |
| RFC8-13 | Freeze, unmet dependency, eligibility and missing input yield distinct disclosures | 009 |
| RFC8-13 | Explicit block retains the cause set and review binds to an exact head | 004, 009 |
| RFC8-13 | Admitted same-identity merge outranks reviewer, claim and blocking evidence | 006, 009 |
| RFC8-13 | Unmapped raw values outrank merges only in the normalized field | 006, 009 |
| RFC8-13 | Reopen retains merge, separate run and missing verdict. Namesake cannot inherit | 006 |
| RFC8-13 | Missing, stale, boundary and future signals use the effective bound | 009 |
| RFC8-13 | Terminal closure preserves incomplete merge coverage | 006 |
| RFC8-13 | Projection from a qualifying reconciled verdict | 011 · V1 |
| RFC8-13 | Raw open, eligibility blocked and normalized planned coexist at one evaluation | 009 |
| RFC8-14 | Raw spelling remains queryable and uncovered rows route to a mapping remedy | 006, 009 |
| RFC8-15 | Covered negative, unresolved merge and joined merge preserve closure separately | 006 |
| RFC8-16 | No effective bound and no qualifying signal have different routes | 009 |
| RFC8-16 | Expired progress is distinct from worker death. Claim, lock and heartbeat cannot refresh it | 009 |
| RFC8-16 | A winning merge retains activity limitations | 009 |
| RFC8-17 | All four resolving causes survive filtering. Unknown alone represents an empty set | 004 |
| RFC8-17 | A comparison removes only selected edges and counts a dependent once | 004 |
| RFC8-17 | Two exclusive overlays affect disjoint dependents and keep the same unresolved constraint | 005 |
| RFC8-18 | Declared estimates and derived cost retain different evidence classes | 007 |
| RFC8-18 | Elapsed, active and blocked time differ. Multi-cause intervals are counted once | 007 |
| RFC8-18 | Tokens, costs, attempts, review, CI, rework and touched scope cannot become one score | 007 |
| RFC8-19 | Measured zero differs from missing. Each subtotal shows its own coverage | 007 |
| RFC8-20 | V0 derives from retained inputs. Boundaries and claims do not simulate telemetry | 007, 009 |
| RFC8-20 | Execution Record telemetry and parent-child run views | 011 · V1 |
| RFC8-21 | Walk each recorded relation both ways, including exact-token reduced fidelity | 003 |
| RFC8-22 | Broken join names its reason and degrades downstream provenance without inference | 003 |
| RFC8-23 | Unattributed items, runs and merges stay visible by population in the day | 002, 007 |
| RFC8-23 | Ordinary filters disclose hidden counts and supply a route to each item | 007 |
| RFC8-23 | Orphans override attribution badges. Warrant pointer edits are annotations | 002, 005 |
| RFC8-24 | Expand primary reason counts with routes separately from chain and state absences | 010 |
| RFC8-24 | A missing inter-pass limit or expired history visibly limits the day account | 007, 010 |
| RFC8-25 | Only in-scope changes within a declared threshold inherit as worker-asserted sub-entries | 007 |
| RFC8-25 | No policy, exceeded bound, out-of-scope touch or unjoined hunk cannot gain parent authority | 007 |
| RFC8-26 | Retained record set survives log expiry | 010 |
| RFC8-27 | Expiry-dependent answer cites K. Loss cannot establish nothing happened | 010 |
| RFC8-27 | Captured confirmation keeps its tier. Hash alone, later degradation and a broken reference differ | 010 |
| RFC8-28 | Normalized and chain fields coexist on every rendering, filter, count and handoff | 006, 008 |
| RFC8-28 | Six distinct chain values remain queryable. Only the later evaluator supplies verdicts | 006, 008, 011 · V1 |
| RFC8-29 | Pending absence identifies the item, merge and intent and routes to reconciliation | 006, 010 |
| RFC8-29 | Computed navigable gap | 011 · V1 |
| RFC8-30 | No closure-based success in prose or counts. Merged progress discloses composition | 006 |
| RFC8-31 | Kernel identities, one drawer and explicit context survive every URL, query and return | 005, 008 |
| RFC8-31 | Each selection returns one of nine outcomes with the corresponding disclosure | 008 |
| RFC8-31 | Text preserves every tuple. Keyboard reaches the chain, runs and evidence | 008 |
| RFC8-31 | Whole-project Base is the default selection in both channels | 008 |
| RFC8-32 | Authoring boundary. Confirm approved coverage or reviewed, adopted N/A for each consequence before implementation | Open · adoption |

## V0 boundaries after [scope review](SCOPE-REVIEW-RAW.md)

[Inferred] The following limits qualify the five rows that reference
011. Review corrected an overbroad exclusion for chain states. These are
proposed phase boundaries. A versioned decision would have to adopt each
applicable N/A before it could justify successor implementation.

| Consequence | Evidence that stays in V0 | What would cross the boundary |
|---|---|---|
| RFC8-12 qualified positive state | 006 preserves the mapped merge and separates pending from a broken warrant | A verdict at a named tier and evaluation becomes admissible |
| RFC8-13 projection | 006 and 009 exercise both covered and unmapped raw values with the same merge | An admitted qualifying verdict would require positive projection |
| RFC8-20 telemetry | 003, 007 and 008 retain available run references, source fidelity and partial costs | A structured execution tree with per-attempt telemetry |
| RFC8-28 verdict distinctions | 006 and 008 preserve the closed vocabulary, rendering, filters and handoffs, including separate gap and contradiction counts | Computing a verdict from the warranted revision |
| RFC8-29 computed gap | 006 and 010 explain pending evidence by item, merge, revision and reconciliation route | Computing a navigable gap from a reconciliation evaluation |

## What would falsify readiness

[Unknown] The rows above cannot establish adoption, served conformance or
complete coverage of other applicable contracts. The later-stage cases are
reserved. Their stage is insufficient for an N/A judgment. Before
scheduling a successor, resolve them in approved requirements or record
specific reviewed decisions, check adjacent contracts and reconcile the POC
in the same logical change. The [design](design.md) identifies that seam.
