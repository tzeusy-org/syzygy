## Purpose

Candidate V0 behavior for choosing what to advance. The scope field
refers to the first version of this capability. The product stage remains
V0. These examples convey no implementation authority.

## ADDED Requirements

### Requirement: Direction remains visible when work runs out
Trajectory SHALL open on the strategic atlas with declared outcomes, their recorded plans and the next unresolved choices at the selected evaluation, keeping the five execution answers reachable together.

ID: REQ-trajectory-work-surface-001
Source: VIS-1, VIS-2, RFC8-1, RFC8-8, TRAJECTORY-DIRECTION.md
Scope: v1-mandatory

#### Scenario: An empty scheduler still has a destination
- **WHEN** an adopted outcome requires seven days of unattended operation, the scheduler is observed empty and no qualifying observation is available
- **THEN** the opening shows the outcome with its source and the observed empty scheduler
- **AND** it labels fulfillment Unknown and points to the missing observation
- **AND** it offers the five execution answers without claiming completion

#### Scenario: Only work is visible
- **WHEN** the intent source cannot be read and three scheduler items are observed
- **THEN** the destination is Unknown with the reason and a route to resolve it
- **AND** the three items remain visible without a goal inferred from their titles

#### Scenario: Follow one selection through the roadmap and workbench
- **WHEN** a reader selects a work item under a destination in the atlas, opens its roadmap, inspects a hypothetical change in the workbench and returns
- **THEN** each view identifies the same destination, item, evaluation and scenario context
- **AND** the roadmap distinguishes direct prerequisites from dependents and shows no invented dates
- **AND** the atlas labels the active assumption separately from the recorded state until the reader clears it
- **AND** the text and machine answers distinguish the same recorded and conditional consequences

#### Scenario: A comparison cannot follow a different evaluation silently
- **WHEN** the reader changes evaluations during a local blocker comparison
- **THEN** the atlas discloses the new evaluation and reset of the comparison
- **AND** no consequence from the earlier calculation appears as a current fact

### Requirement: Remaining work distinguishes authority and lifecycle
Trajectory SHALL enumerate uncovered adopted claims, approved execution proposals awaiting commission and open commissioned items separately by durable identity, with drafts and unattributed items disclosed separately.

ID: REQ-trajectory-work-surface-002
Source: RFC8-7, RFC8-8, RFC8-10, RFC8-23
Scope: v1-mandatory

#### Scenario: Queue order does not schedule work
- **WHEN** complete inputs show one uncovered requirement, one approved proposal with a recorded queue act for another requirement, one draft and two open items commissioned from a third proposal
- **THEN** the three populations count one claim, one proposal and two items respectively
- **AND** the proposal shows its queue position without a scheduled date
- **AND** the draft appears as unadopted outside those counts

#### Scenario: Missing commission records have different meanings
- **WHEN** a complete search finds no matching Commission for one Syzygy-created item and one independently created item
- **THEN** the first renders a Contradiction with its adjudication route and the second renders Unknown provenance
- **AND** neither counts as a confirmed commission

#### Scenario: An unreadable proposal set
- **WHEN** the proposal source is unavailable for an adopted requirement
- **THEN** proposal coverage is Unknown with a reason and resolution route
- **AND** the requirement is visible without asserting that it lacks a plan

### Requirement: A path can be followed from either end
Trajectory SHALL expose the recorded relation, authority and revision at each step between a declared outcome and its work, preserving broken joins and separating architectural prerequisites from scheduler blockers.

ID: REQ-trajectory-work-surface-003
Source: RFC8-4, RFC8-21, RFC8-22, SDR-18
Scope: v1-mandatory

#### Scenario: Reverse a recorded path
- **WHEN** a requirement refines capability A, motivates proposal P and a Commission links P to work item W
- **THEN** following A reaches W through those records and following W back reaches the same requirement revision and A
- **AND** a declared architectural dependency of A on B does not add a scheduler blocker to W

#### Scenario: A citation outlives its target
- **WHEN** W mentions a requirement whose cited revision cannot be resolved
- **THEN** the path ends at that missing revision with Unknown, its cause and a resolution route
- **AND** a similarly titled requirement at another revision cannot complete the path

### Requirement: A choice exposes the limits of its effect
Trajectory SHALL show which direct dependents would lose a named blocker and which known blockers would remain, separately from live eligibility, priority and permission to dispatch.

ID: REQ-trajectory-work-surface-004
Source: RFC8-17, RFC8-31, POC-REQ-062, VIS-2
Scope: v1-mandatory

#### Scenario: Only one of two dependents loses its last known blocker
- **WHEN** X depends on R and D, Y depends on R alone and the owner inspects the effect of removing R
- **THEN** the explanation names X and Y once each and identifies D as remaining for X
- **AND** Y would have no known blockers in this comparison
- **AND** the current scheduler facts stay unchanged and no work is dispatched

#### Scenario: A dependency source is partial
- **WHEN** one target for Y is unresolvable while R is a known blocker
- **THEN** Y remains in the affected population and the unresolved cause stays visible
- **AND** the comparison cannot claim R is the last blocker or Y can start

### Requirement: Proposal exploration is isolated
Trajectory SHALL keep one explicit scenario context per selection, separate proposals from base facts and preserve that context through links, queries and return navigation without writes.

ID: REQ-trajectory-work-surface-005
Source: RFC1-27, RFC6-24, RFC6-25, RFC8-3
Scope: v1-mandatory

#### Scenario: Two competing approaches
- **WHEN** a selection requests two proposals in one exclusivity group or a pair with undeclared compatibility
- **THEN** resolution returns `incompatible-scenario` and offers each alternative separately
- **AND** the base evaluation and scheduler remain unchanged

#### Scenario: Return from proposed structure
- **WHEN** the owner follows a compatible proposal from Trajectory to Orrery and returns
- **THEN** each selection names the original evaluation and proposal set and marks proposed structure as proposed
- **AND** switching explicitly to Base removes the overlay without changing the underlying evidence or adopting the proposal

### Requirement: Merged work keeps its evidence limits
Trajectory SHALL retain the raw scheduler state, mapping, merge evidence and chain state separately from the normalized work state and the declared destination.

ID: REQ-trajectory-work-surface-006
Source: RFC8-13, RFC8-14, RFC8-28, RFC8-29, RFC8-30
Scope: v1-mandatory

#### Scenario: Active claim and admitted merge coincide
- **WHEN** an in-progress claim with a covered mapping, assignee and current progress signal also has an admitted same-item merge and lacks reconciliation evidence
- **THEN** the normalized state is `merged` while the tracker claim and signal remain inspectable
- **AND** the chain discloses missing reconciliation evidence as Unknown with its route and the destination receives no satisfaction verdict

#### Scenario: Unmapped status with the same merge
- **WHEN** the effective mapping omits the item's raw status and its admitted merge is available
- **THEN** the normalized state is `state-undetermined` with the raw value and mapping route
- **AND** the merge remains visible independently

### Requirement: History explains a decision at a named time
Trajectory SHALL provide a bounded fleet-day account for the selected tracker with the evaluation, source bounds, covered population, changed work, separate cost measures and warrant coverage.

ID: REQ-trajectory-work-surface-007
Source: RFC8-2(c), RFC8-18, RFC8-19, RFC8-23, SDR-6
Scope: v1-mandatory

#### Scenario: A filtered board leads to a mixed day
- **WHEN** the 24 hours ending at the evaluation contain one warranted change and one change of Unknown provenance hidden by an ordinary board filter
- **THEN** the board discloses one hidden change and the day account pins the unattributed change alongside the warranted one
- **AND** the day names the window, source revision bounds and coverage for both changes
- **AND** recorded elapsed time remains visible while unavailable compute cost is Unknown with its reason and recovery route

### Requirement: Owners and agents can inspect the same choice
Trajectory SHALL expose each preceding answer in the visual view, keyboard-accessible text and machine query with equal identities, evaluation, context, relations, evidence labels, counts, limitations and resolution routes.

ID: REQ-trajectory-work-surface-008
Source: RFC8-31, RFC6-14, RFC6-15, RFC6-17, SEC-5
Scope: v1-mandatory

#### Scenario: One trace with withheld detail
- **WHEN** a coordinator queries the same path a reader expands by keyboard and a supporting detail is excluded by policy
- **THEN** both answers match the visual selection at the same evaluation and report the same exclusion count and permitted reason
- **AND** no channel exposes the excluded content or derives a relationship from it

#### Scenario: A previous evaluation is reopened
- **WHEN** the same work item has a different status now and a historical selection is reopened
- **THEN** the page, text and query show the historical evaluation's status with visible staleness and historical context
- **AND** the current status remains separately reachable

## Source References

- [Trajectory direction](../../../../../.syzygy/governance/decisions/TRAJECTORY-DIRECTION.md) defines the reader decision and the boundaries of V0.
- [Graph identity and planes](../../../../../.syzygy/governance/contracts/rfcs/RFC-0001-project-graph-identity-state-planes.md) and [selection](../../../../../.syzygy/governance/contracts/rfcs/RFC-0006-cross-surface-selection-query-drawer.md) govern proposal compatibility and navigation.
- [Trajectory contract](../../../../../.syzygy/governance/contracts/rfcs/RFC-0008/README.md) governs the work populations, state vocabulary, evidence and parity.
- [Design and predecessor impact](../../design.md) identifies the proposed change to POC-REQ-044 and the remaining coverage work.
