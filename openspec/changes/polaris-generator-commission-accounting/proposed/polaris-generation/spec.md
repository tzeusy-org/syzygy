# Polaris generator commission and provenance accounting

> Candidate version unallocated.

## MODIFIED Requirements

### Requirement: Safe resume and duplicate requests

A resumed run SHALL reuse only verified checkpoints whose input identity, permissions, policy and artifact digests remain applicable. The authoritative lifecycle adapter SHALL durably and atomically reserve budget and grant exclusive dispatch ownership before each provider effect, checking current run disposition and deadline. Duplicate starts for the same request identity SHALL not duplicate provider effects or spend the same allowance. An uncertain attempt SHALL continue to reserve its maximum charge until trusted effect-and-usage resolution; missing receipts or expired leases SHALL not permit redispatch. When prior dispatch completion is uncertain, the run SHALL expose that uncertainty and require an explicit bounded retry decision rather than silently redispatching. Each dispatch admission SHALL obtain a new identified scheduler observation and validate the immutable commission record's join and execution warrant at that admission evaluation. Missing, withdrawn, superseded, ineligible, unavailable, future-dated or expired required state SHALL refuse admission; cached permissive state SHALL NOT substitute. The local transaction SHALL bind the observation within its declared freshness bound while atomically checking execution-control revision, disposition, budget and deadline. This SHALL establish eligibility at that evaluation, not unchanged scheduler state through physical transmission or provider completion. Transitions to ready and authored-write commitment SHALL also obtain a new scheduler observation under the same eligibility and freshness check. Subsequently observed withdrawal or supersession SHALL block further admissions, readiness and not-yet-committed finalization, attempt supported cancellation and preserve actual outcomes and usage; an existing authored-write commitment SHALL retain its separately defined ordering semantics. Provider/content consent SHALL remain a separate effect-boundary predicate.

ID: REQ-polaris-generation-008
Source: VIS-2; governing warrants below.
Scope: v1-mandatory


#### Scenario: Resume valid work

- **WHEN** a stopped run has valid completed checkpoints and effective permissions
- **THEN** resume reuses those stages and records which work was reused and newly dispatched
- **AND** the remaining original budget is respected

#### Scenario: Duplicate or ambiguous dispatch

- **WHEN** a duplicate start arrives or a crash leaves dispatch completion uncertain
- **THEN** the system reuses or rejects the request explicitly without an unrecorded duplicate effect
- **AND** different run identities cannot overwrite each other's artifacts

#### Scenario: Concurrent starts share one remaining allowance

- **WHEN** two workers attempt the same stage or compete for the run's last admissible provider allowance
- **THEN** only a successful atomic lifecycle reservation and exclusive dispatch claim can contact the provider
- **AND** the other worker receives the existing attempt or a conflict without spending that allowance

#### Scenario: Crash after dispatch claim but before receipt

- **WHEN** a process disappears after the durable dispatch claim and no trustworthy receipt establishes the effect
- **THEN** the attempt remains uncertain and its maximum charge remains reserved
- **AND** recovery neither redispatches it nor treats its missing response as zero usage

#### Scenario: Scheduler unavailable at admission

- **WHEN** a fresh scheduler read fails while an older observation shows the work eligible
- **THEN** dispatch is refused with the source failure visible and the provider receives no send request
- **AND** the old observation remains historical or visibly stale evidence, never current execution authority

#### Scenario: External withdrawal races with admitted transmission

- **WHEN** the scheduler withdraws work after the captured admission observation and the provider attempt has acquired dispatch admission
- **THEN** the run reports eligibility only at that observation and preserves any resulting effect and usage
- **AND** the next observation of withdrawal stops further admissions, readiness and not-yet-committed finalization without claiming the earlier effect was prevented

#### Scenario: Reservation outlives its scheduler observation

- **WHEN** a reserved attempt resumes or its admission observation exceeds the declared freshness bound
- **THEN** dispatch needs a new scheduler observation and current authority evaluation
- **AND** an old permissive capture or remaining budget cannot authorize the send

Form: lifecycle transition.

- **Case:** Run the named scenarios using controlled input snapshots, provider outcomes and lifecycle events.
- **Observable:** Inspect human/machine state, recorded artifacts and independently captured dispatch/write effects.
- **Oracle:** Compare each scenario's observations with its explicit required outcomes; missing evidence is unproven. Where a requirement calls for human review, verify the bound review record and verdict, not an automated claim of understanding.
- **Oracle independence:** Expected outcomes, source facts and injected events are defined outside the generator under test.
- **Falsifier:** A prohibited effect occurs, a required disclosure is absent, or a state advances without its required evidence.

```yaml
warrants:
  primary: VIS-2
  doctrine: [VIS-2, SEC-2]
  contracts: [RFC4-5, RFC4-15, RFC7-20, RFC7-22, RFC7-24, RFC8-7, RFC8-9, RFC8-10]
  policies: [CC-SPEC-2, CC-SPEC-4]
  decisions: []
  topology: []
  parent_requirements: []
```

### Requirement: Rejection and retention

A rejected draft SHALL leave the intent surface entirely in accordance with RFC7-22, with rejection recorded on its authoritative work item. Retention SHALL distinguish draft projections and expirable raw detail from RFC8-26's preservation set: structured run summaries, work warrants, decisions, commission mappings, known cost/token totals, evidence identities and hashes, and reconciliation outcomes SHALL survive every compaction. Draft/raw-detail cleanup SHALL NOT delete that set or authored composition. Compaction SHALL produce an identified, durable record. A claim whose only substantiation expired SHALL render Unknown citing the compaction or retention event, never absence or a confident restatement from its summary. Preserved summaries SHALL retain their recorded tiers. Missing artifacts SHALL render broken references and affect tier through the next identified evaluation, without rewriting immutable historical conclusions or upgrading tiers. Provider expiry SHALL NOT erase retained confirmation captures; later authorized re-confirmation SHALL produce a new observation and evaluation. A preserved hash without a required capture or another satisfied RFC4-13 route SHALL be visibly capped at report-fact, never gate-backed. No records found SHALL remain visually and queryably distinguishable from nothing happened. Retention, deletion and export SHALL expose what is affected, preserve attribution and obey existing consent and artifact-retention boundaries. They SHALL NOT silently overwrite authored content, expose retained history as an adoptable rejected draft, or authorize additional source reads, provider calls or remote publication.

ID: REQ-polaris-generation-011
Source: RFC7-22; governing warrants below.
Scope: v1-mandatory


#### Scenario: Reject a draft

- **WHEN** the owner rejects a candidate
- **THEN** it is removed from Polaris reading, search and adoption surfaces and its lifecycle records the rejection
- **AND** retained execution evidence cannot present it as an adoptable draft

#### Scenario: Export or cleanup

- **WHEN** an operator requests export or retention cleanup
- **THEN** only the authorized destination/content and declared retention operation are affected
- **AND** the operation preserves attribution and does not silently replace an authored artifact

#### Scenario: Compact a rejected run

- **WHEN** declared policy expires a rejected draft and its raw transcript
- **THEN** the draft stays absent from reading, search and adoption surfaces while each applicable preservation-set record survives with an identified durable compaction record
- **AND** known usage totals survive and retained history neither reconstructs adoptable prose nor changes unknown usage into zero

#### Scenario: Only substantiation expires

- **WHEN** permitted retention removes a claim's only substantiating material
- **THEN** the claim renders Unknown citing that event and its missing reference renders broken under the evaluation rules
- **AND** a preserved summary neither substantiates the lost detail nor changes its recorded tier or an immutable historical evaluation
- **AND** human and machine views distinguish missing records from no activity

#### Scenario: Provider history expires after capture

- **WHEN** an external provider expires records whose confirmation capture remains in the identified snapshot
- **THEN** the historical evaluation retains its recorded tier and retention triggers no additional external read
- **AND** later authorized re-confirmation produces a new observation and evaluation rather than changing that stored conclusion

#### Scenario: Only an evidence hash survives

- **WHEN** an evaluation has a preserved hash but no required confirmation capture and no other satisfied RFC4-13 route
- **THEN** the artifact cannot establish gate-backed evidence and its report-fact cap is visible
- **AND** claims whose only substantiation is gone remain Unknown rather than gaining support from the hash

Form: lifecycle transition.

- **Case:** Run the named scenarios using controlled input snapshots, provider outcomes and lifecycle events.
- **Observable:** Inspect human/machine state, recorded artifacts and independently captured dispatch/write effects.
- **Oracle:** Compare each scenario's observations with its explicit required outcomes; missing evidence is unproven. Where a requirement calls for human review, verify the bound review record and verdict, not an automated claim of understanding.
- **Oracle independence:** Expected outcomes, source facts and injected events are defined outside the generator under test.
- **Falsifier:** A prohibited effect occurs, a required disclosure is absent, or a state advances without its required evidence.

```yaml
warrants:
  primary: RFC7-22
  doctrine: [VIS-6, SEC-2, SEC-4, SEC-5]
  contracts: [RFC4-13, RFC7-7, RFC7-20, RFC7-22, RFC7-24, RFC8-6, RFC8-26, RFC8-27]
  policies: [CC-SPEC-2, CC-SPEC-4]
  decisions: []
  topology: []
  parent_requirements: []
```

### Requirement: Shared drafting lifecycle

Trajectory SHALL own drafting-queue presentation relative to Polaris, not relative to the work scheduler. Polaris SHALL expose contextual draft review and authorship and read queue state without maintaining a competing queue. After commission, current work lifecycle SHALL be read from the scheduler at the answering evaluation; neither surface nor the generator SHALL maintain a second editable copy of scheduler-owned fields or append lifecycle changes to the immutable commission record. Offered scheduler mutations SHALL use a synchronous attributed typed-adapter operation followed by a re-read, never local mutation with later synchronization. Generator stage progress, budget reservations, dispatch claims and finalization receipts SHALL be explicitly typed execution-control records, distinct from scheduler lifecycle, editorial state and the intent-reconciliation chain. These records SHALL NOT mint kernel states, stand in for scheduler completion or imply satisfied intent. These control records SHALL be subordinate metadata of the existing Execution run and Execution Record identities, not new kernel entities. The owning schemas, fields, adapters and retention rules SHALL be declared and reviewed before implementation. Human and machine views SHALL agree on record identity, governing source, evaluation and supported state; captured historical transitions SHALL remain immutable observations, never current scheduler state. Each enumerated scheduler work item SHALL be checked against the immutable commission record's join: Proposal identity, work-item identity set and pinned warranted intent revision, with the commission evaluation rendered alongside. When no record matches and scheduler history attributes creation to Syzygy's adapter identity, the work item SHALL produce the unfilterable orphaned-work Contradiction under RFC8-8, route only to owner adjudication, and render the affected conclusion Unknown with reason contradicted-pending-adjudication and suspended tier. No missing record SHALL be silently backfilled. When no record matches and scheduler history identifies another creator, the item SHALL render as Unknown-provenance under RFC8-23, even if it carries a substrate warrant pointer. If the creator cannot be determined, the item SHALL render as Unknown-provenance, disclosing and counting separately that orphan status is Unknown. Authorized recommissioning of an adjudicated orphan SHALL cite and supersede the orphan finding in the new record. Reservation and dispatch SHALL independently require this valid join and warranted execution authority; skipping work enumeration SHALL NOT bypass that admission gate. Wherever normalized work state is rendered, queried or handed off, its separately identified intent-reconciliation chain state SHALL accompany it under RFC8-28; execution progress SHALL NOT supply that verdict.

ID: REQ-polaris-generation-013
Source: RFC7-24; governing warrants below.
Scope: v1-mandatory


#### Scenario: Observe the same run

- **WHEN** the owner inspects a run in Polaris and Trajectory and a machine queries it
- **THEN** all views identify the same lifecycle record and supported state
- **AND** a stale projection is visibly stale rather than a competing truth

#### Scenario: Transition race

- **WHEN** cancellation, rejection and a late completion race
- **THEN** the resolved authoritative lifecycle is reflected consistently and no draft with accepted rejection/cancellation becomes adoptable
- **AND** the event record explains the applied transition

#### Scenario: Scheduler changes after materialization

- **WHEN** the scheduler withdraws or supersedes commissioned drafting work while a cached generator projection still shows it running
- **THEN** the next answering evaluation reads and renders the scheduler lifecycle and exposes stale projection evidence without rewriting the commission record
- **AND** any captured prior transition is identified as historical evidence rather than a competing current lifecycle

#### Scenario: Work has no materialization join

- **WHEN** scheduler history attributes an enumerated work item to Syzygy's adapter identity and no commission record matches
- **THEN** it produces an unfilterable orphaned-work Contradiction with owner adjudication as its only exit and suspends the affected conclusion as Unknown
- **AND** neither a generator request nor a scheduler success response is used to fabricate the missing record

#### Scenario: Direct dispatch bypasses surface enumeration

- **WHEN** a generation request attempts reservation without a valid commission join or warranted execution authority
- **THEN** admission refuses reservation and provider dispatch even if no surface has enumerated the work item
- **AND** only an item the scheduler history attributes to Syzygy's adapter identity follows the orphan-finding and owner-adjudication path when its commission record is absent; the request cannot synthesize a record or establish its creator

#### Scenario: Generation succeeds while intent remains unevaluated

- **WHEN** a generation stage finishes or a delivery acknowledgment is recovered
- **THEN** its execution result is recorded in the matching control record without setting scheduler closure or an intent-reconciliation verdict
- **AND** human and machine views distinguish that result from editorial readiness and satisfied intent

#### Scenario: Creator evidence distinguishes unjoined work

- **WHEN** two unjoined work items appear in one evaluation, scheduler history identifies another creator for one, and creator evidence is unavailable for the other
- **THEN** both render as Unknown-provenance, with the undecided orphan check on the second disclosed and counted separately
- **AND** a substrate warrant pointer on either item changes neither its classification nor dispatch eligibility, and neither is adjudicated as an established orphan

Form: state projection/query.

- **Case:** Run the named scenarios using controlled input snapshots, provider outcomes and lifecycle events.
- **Observable:** Inspect human/machine state, recorded artifacts and independently captured dispatch/write effects.
- **Oracle:** Compare each scenario's observations with its explicit required outcomes; missing evidence is unproven. Where a requirement calls for human review, verify the bound review record and verdict, not an automated claim of understanding.
- **Oracle independence:** Expected outcomes, source facts and injected events are defined outside the generator under test.
- **Falsifier:** A prohibited effect occurs, a required disclosure is absent, or a state advances without its required evidence.

```yaml
warrants:
  primary: RFC7-24
  doctrine: [VIS-2, VIS-6]
  contracts: [RFC1-29, RFC4-5, RFC4-15, RFC7-22, RFC7-23, RFC7-24, RFC8-2, RFC8-3, RFC8-4, RFC8-7, RFC8-8, RFC8-9, RFC8-10, RFC8-23, RFC8-28]
  policies: [CC-SPEC-2, CC-SPEC-4]
  decisions: []
  topology: []
  parent_requirements: []
```

### Requirement: Guided start and materialization

The owner SHALL be able to request generation or regeneration from project context without manually assembling governance or scheduler records. The application SHALL resolve the project's declared governance root and authorized work/artifact homes rather than infer write locations from an observed source path, showing missing/conflicting prerequisites explicitly. It SHALL prepare a bounded effect plan from admitted metadata, owner selections and effective presets without provider calls or additional body reads to authorize its own start; persistence SHALL require effective write authority. Existing work SHALL be reused only when its actual warrant, immutable commission join, current scheduler eligibility, pinned intent and remaining authorized allowance cover the request. Ambiguous, exclusive or undeclared-compatible candidates SHALL NOT be silently selected or merged. Otherwise the application SHALL prepare the execution-intent Proposal and concrete missing-approval context; preparation or a generic Start action SHALL NOT confer approval, and children SHALL inherit approval only when the approving Decision explicitly permits it. Approval SHALL preserve Proposal identity. Where the approved Proposal carries a recorded queued-for-commission act, the application SHALL present it as a work-plane fact on that Proposal. The existing Proposal identity and lifecycle authority SHALL remain unchanged. The application SHALL continue the same identified request once missing authority is effective without re-requesting unchanged approvals. Authorized scheduler creation SHALL use a stable operation identity and exclusive durable creation claim before the effect; duplicates SHALL return the same outcome or a conflict, and uncertain creation SHALL NOT be retried blindly. Only the written immutable commission record binding Proposal, complete scheduler work-item identity set and pinned warranted intent revision SHALL transition authority to the scheduler. Before that record, the Proposal SHALL remain authoritative and provider dispatch SHALL be refused. An observed scheduler item attributed by scheduler history to Syzygy's adapter identity without its matching commission record SHALL produce the unfilterable orphan Contradiction and Unknown/suspended conclusion even during attempted commission; it SHALL NOT be silently filled in or deleted. Recovery SHALL follow owner adjudication and authorized recommissioning SHALL cite and supersede the finding. Ordinary editorial stages SHALL remain subordinate run metadata rather than requiring a new Proposal/work item for each model call. Existing dispatch, cancellation, retention, review and per-block authorship gates SHALL remain distinct from start-flow success.

ID: REQ-polaris-generation-020
Source: RFC1-29; governing warrants below.
Scope: v1-mandatory

#### Scenario: First request needs approval

- **WHEN** no eligible warranted work covers the owner's requested manifesto
- **THEN** the application prepares the Proposal and bounded effect plan from admitted metadata, names missing approvals and lets the owner complete the existing gates without assembling records manually
- **AND** neither a provider call nor an unconsented persistent write is used to bootstrap that approval

#### Scenario: Exact reusable work remains eligible

- **WHEN** existing work and effective permissions cover the request, its pinned warrant and remaining allowance
- **THEN** the application reuses that validated binding and continues without asking for the same approvals again
- **AND** a matching title, earlier successful run or exhausted/narrower authorization is insufficient

#### Scenario: Concurrent preparation reaches scheduler creation

- **WHEN** two callers continue the same approved request toward commission
- **THEN** only the holder of the durable creation claim can issue the scheduler operation and the other caller gets the existing outcome or a conflict
- **AND** an uncertain result cannot be replayed merely because a local commission record is missing

#### Scenario: Scheduler creation succeeds but recording fails

- **WHEN** the scheduler has issued a work item attributable to Syzygy's adapter identity and the immutable commission record cannot be written
- **THEN** the Proposal remains authoritative, provider dispatch stays refused and observed orphan work is visible as a Contradiction with its Unknown/suspended conclusion
- **AND** recovery neither silently backfills nor deletes the item; authorized recommissioning cites and supersedes the owner-adjudicated finding

#### Scenario: Approval and stage identity remain distinct

- **WHEN** a prepared Proposal is approved and the subsequent run performs several editorial stages
- **THEN** approval preserves Proposal identity, the written commission record alone transfers lifecycle authority, and stages remain subordinate execution metadata
- **AND** a child Proposal receives no inherited approval unless the approving Decision expressly grants it

#### Scenario: Recorded queue act precedes commission

- **WHEN** the approved Proposal has a recorded queued-for-commission act and an answering evaluation occurs before a valid commission record exists
- **THEN** human and machine answers associate the queue fact with the same approved Proposal identity and identify that Proposal as the current lifecycle authority
- **AND** the queue fact does not mint a kernel state, present work as scheduled or commissioned, or permit provider dispatch

Form: lifecycle transition.

- **Case:** Walk first-time, reusable, ambiguous, concurrent and partially failed requests using controlled approval/scheduler outcomes.
- **Observable:** Prepared effects, owner-facing next step, Proposal identity, creation claims, scheduler calls, immutable joins, orphan findings and provider calls.
- **Oracle:** Independently supplied scope/act records and scheduler receipts, never a title match or the preparation stage's approval assertion.
- **Falsifier:** Manual record assembly is required, a missing gate is inferred from Start, duplicate creation occurs, or a provider call precedes valid commission.

```yaml
warrants:
  primary: RFC1-29
  doctrine: [VIS-2, VIS-3, VIS-4, VIS-5, VIS-6, SEC-2, SEC-4]
  contracts: [RFC1-1, RFC1-27, RFC1-28, RFC1-29, RFC1-30, RFC1-31, RFC3-16, RFC3-19, RFC4-5, RFC4-15, RFC8-7, RFC8-8, RFC8-9, RFC8-10]
  policies: [CC-SPEC-2, CC-SPEC-4]
  decisions: []
  topology: []
  parent_requirements: []
```

### Requirement: Evidence-derived work state and liveness

Recorded generator stages and provider/artifact receipts SHALL remain distinct from normalized work state and worker liveness. Normalization SHALL be a per-evaluation projection under an effective, versioned mapping captured as RFC2-1 item 7, never an editable scheduler mirror or a new Claim/observation-record member. It SHALL use the exact RFC8-12 thirteen-value vocabulary and RFC8-13 predicates, carrying qualified raw substrate values read from the tool's declared vocabulary. Unknown raw mappings SHALL remain state-undetermined with their mapping route, never dropped or force-fitted. Every rendering, filter, count, export and machine answer of drafting work SHALL carry separately qualified normalized and chain fields, including normalized reconciled; that value SHALL additionally retain the underlying verdict's tier/evaluation and SHALL NOT appear without its required support. State-local absence values SHALL NOT enter claim Unknown-reason counts. Ready SHALL derive only from the answering snapshot's captured work/dependency inputs, never a live scheduler readiness call. New dispatch SHALL use its separately fresh admission evaluation without rewriting historical readiness. Worker activity SHALL use only RFC4-23's qualifying branch-tip/commit/PR signal, actual instant and effectively declared bound; provider receipts, draft saves, coordinator heartbeats, locks and worktree presence SHALL NOT substitute. Missing/ineffective bounds and expired signals SHALL retain their specified absence behavior, while between-signal liveness SHALL remain Unknown. Blocked SHALL carry every derived dependency/pr-wait/external/decision cause in all views/filters/counts/answers, with cause-Unknown only for the empty set. Future/planned/review/merged/terminal states SHALL preserve their approval, exclusivity, dependency, exact-head and VCS predicates; closure alone SHALL NOT imply completion or satisfied intent. Where no current predicate defines a normalized value, the system SHALL expose the unsupported derivation with valid raw/progress facts and liveness Unknown, without inventing a value or claiming complete normalized-state conformance. Another state SHALL apply only through its own independently satisfied predicate. Phase applicability SHALL follow EXECUTION-PHASES.md: Phase A introduces no live work-state consumer or effect, while Phase B's drafting-work drawer, Trajectory work rows, work filters/counts, work exports and machine work answers SHALL implement these projections. Stage receipts and narrative assets SHALL NOT become work items or substitute for the owning drafting lifecycle. The generator SHALL NOT infer a worker bound from provider timeout, run deadline or receipt cadence, and SHALL NOT discard an effective bound to select an absence case. A selected live profile requiring an unsupported normalized derivation SHALL fail admission before commission or provider dispatch until its mapping/required act is effective; a different profile SHALL require explicit selection. Pure mechanics, honest refusal or a successful supported-profile run SHALL NOT establish support for an unimplemented predicate or completion of the full generator objective.

ID: REQ-polaris-generation-028
Source: RFC8-12; governing warrants below.
Scope: v1-mandatory

#### Scenario: Displayed ready and later admission differ

- **WHEN** readiness is queried at evaluation E and a later dispatch captures changed scheduler data
- **THEN** E replays from its captured work/dependency inputs while dispatch uses the new identified admission evaluation
- **AND** neither a live ready command nor the later result overwrites E's answer

#### Scenario: Generation activity lacks a qualifying worker signal

- **WHEN** provider responses or saved drafts exist without a captured qualifying branch-tip, commit or PR signal
- **THEN** those generation facts remain visible without asserting worker liveness or normalized active
- **AND** if the next requested live run selects a profile requiring a bound-but-no-signal case with no accepted predicate, admission refuses before commission or provider dispatch, preserves the unsupported-case finding and names its mapping/act route
- **AND** neither silent profile substitution nor completing pure fixture mechanics satisfies that required support

#### Scenario: Mechanics do not introduce a live work projection

- **WHEN** the authorized mechanics phase validates, generates fixture assets or renders a synthetic preview
- **THEN** it produces no live scheduler mutation, provider call or owner effect control and identifies its evidence as mechanics-only
- **AND** integration requirements remain unmet until their actual consumers/effects and final owner experience are implemented and verified

#### Scenario: Missing bound or expired real signal

- **WHEN** the liveness bound is absent/ineffective or a real qualifying signal is older than the effective bound
- **THEN** the corresponding activity-undetermined or stale-or-dead behavior is preserved with available claim/signal instants and the governing resolution route
- **AND** a heartbeat, lock or worktree cannot make active renderable

#### Scenario: Several blocked causes resolve

- **WHEN** declared derivations establish dependency and review-wait causes for the same item
- **THEN** every consumer carries the full dependency/pr-wait set rather than choosing one cause
- **AND** cause-Unknown is reserved for no resolving cause and never mixed into that nonempty set

#### Scenario: Closure or reconciled projection is inspected

- **WHEN** closure lacks merge evidence, or normalized reconciled is requested without the verdict's tier/evaluation
- **THEN** closure remains closed-unmerged with its actual/absent reason and unsupported reconciled is not emitted
- **AND** separate chain/raw/evaluation fields remain available and no normalized value becomes independent satisfaction evidence

Form: state projection/query.

- **Case:** Vary raw vocabulary, effective mapping/bounds, snapshot inputs, progress signals, blocked sets and merge/verdict evidence independently.
- **Observable:** Qualified normalized/raw/chain values, liveness, provenance, counts/filters and unsupported-case findings.
- **Oracle:** Accepted state predicates and captured source facts, never generation-stage labels or a current scheduler command outside the snapshot.
- **Falsifier:** A stage becomes worker liveness, absent evidence produces a fabricated state/time, or a state/count consumer drops its paired chain field.

```yaml
warrants:
  primary: RFC8-12
  doctrine: [VIS-1, VIS-2, VIS-6, VIS-7]
  contracts: [RFC4-15, RFC4-23, RFC8-7, RFC8-8, RFC8-12, RFC8-13, RFC8-14, RFC8-15, RFC8-16, RFC8-17, RFC8-28, RFC8-29, RFC8-30, RFC8-31]
  policies: [CC-SPEC-2, CC-SPEC-4]
  decisions: []
  topology: []
  parent_requirements: []
```

### Requirement: Captured work history and traceable accounting

Every scheduler-resident fact on which a durable generator record depends SHALL be captured into owned Execution/observation evidence before the declared retention horizon. Effective policy SHALL declare that horizon and a maximum inter-pass interval tied to it; missing/ineffective declarations SHALL leave dependent history claims Unknown under no-currency-bound-declared mechanics. Capture SHALL remain within ordinary human-triggered observation, without inventing autonomous polling authority. Missed capture and lost history SHALL remain visible with the retention event, never interpreted as no work existing. Substrate pins SHALL be supplementary rather than the primary durability guarantee. Compaction records SHALL identify summarized, discarded and externally queryable populations without changing claim meaning. Historical telemetry SHALL derive exclusively from captured Execution Records with unavailable fields Unknown; V0 SHALL not simulate it, and optional enrichment SHALL remain optional. Consumed joins from warrant through Proposal, commission record, work item, run, change, merge fact and reconciliation verdict SHALL be traversable both ways with their recorded-identity/naming-convention basis and fidelity. Missing joins SHALL show the break, actual reason and downstream degradation without similarity-based invention. Reduced-fidelity facts SHALL carry structured declared granularity, unavailable granularity, an RFC4-24 cause and upgrade path. The cause vocabulary SHALL remain post-merge-history-unreachable, replace-in-place-source, retention-horizon-passed, derived-from-convention, approximated-boundary, terminal-report-only or indistinguishable-runs. Finer-granularity questions SHALL render Unknown with their governing reason instead of interpolation, without erasing the coarser fact's otherwise-earned authority at its declared granularity; fidelity causes SHALL NOT become new claim Unknown reasons. A complete weak chain SHALL remain complete and weak, not incomplete solely for absent optional instrumentation. Any consumed accounting answer SHALL identify its evaluation, declared selection and whether it is the fleet-day account or a general activity view in the rendering and corresponding machine answer. Unknown-provenance work items, runs and merged changes SHALL be counted separately from warranted work and remain admitted. In a fleet-day account, every such item in the authorized account population SHALL remain visible and counted with every presentation filter. In a general activity view, a filter MAY hide Unknown-provenance entries; when it does, the rendering and machine answer SHALL disclose the exact count hidden from the same authorized evaluation and selection before that filter. An item remaining visible under the orphan route SHALL NOT count as hidden. An orphan Contradiction SHALL retain its stronger unfilterable owner-adjudication route in either view, including when the same item also has Unknown provenance. Native edits to derived warrant pointers SHALL render as annotations and the authoritative pointer SHALL be reasserted at the next evaluation without rewriting the commission record. Measures SHALL remain independent: estimates/complexity declared-only with accuracy Unknown, derived cost Inferred, attempt counts from records, overlapping blocked-cause intervals disclosed and touched components resolved through declared mapping. Missing measures and partial totals SHALL retain Unknown and coverage rather than a synthetic effort score. No observed-fleet live streaming/control, unsupported reconciliation computation or inherited mutation beyond its own warrant SHALL be introduced by this accounting.

ID: REQ-polaris-generation-029
Source: RFC4-16; governing warrants below.
Scope: v1-mandatory

#### Scenario: Retention declaration or timely capture is missing

- **WHEN** the effective retention/interval declaration is absent or a required scheduler fact is lost before capture
- **THEN** the dependent history claim is Unknown with its actual declaration or retention-event explanation
- **AND** a substrate pin or empty current export cannot prove no work existed

#### Scenario: Compaction retains its account

- **WHEN** permitted raw history is compacted
- **THEN** the compaction identifies what was summarized, discarded and remains queryable while protected structured history survives
- **AND** historical telemetry and claim meanings are not reconstructed or upgraded from summaries

#### Scenario: A chain is weak or broken

- **WHEN** one join has a declared naming-convention basis and another cannot be established
- **THEN** the first retains its reduced-fidelity basis while the second exposes the break and downstream degradation
- **AND** optional instrumentation absence does not make a complete weak chain incomplete, and similarity cannot fabricate a missing join

#### Scenario: Unwarranted history or edited pointer appears

- **WHEN** observed work lacks a traceable warrant or a substrate-side warrant pointer is edited
- **THEN** untraceable history remains separately identified and counted and the pointer edit is an annotation with authoritative reassertion at the next evaluation
- **AND** an orphan remains its unfilterable Contradiction rather than disappearing behind the provenance label or a rewritten join

#### Scenario: Independent measures and captured telemetry

- **WHEN** usage, estimates, blocked intervals and touched-component measures are rendered
- **THEN** each retains its source/class, overlapping causes and declared mapping, with partial coverage and no composite effort score
- **AND** recorded generation stages or simulated values cannot fill missing historical telemetry

#### Scenario: Requested detail exceeds preserved granularity

- **WHEN** a captured fact supports PR-level history but a query asks for unavailable per-commit detail
- **THEN** its structured fidelity label names supported/unavailable granularity, the governing cause and an upgrade path, while the finer answer is Unknown with its own governing reason
- **AND** the coarser fact is neither discarded nor interpolated into stronger detail, and the fidelity cause does not enter claim-reason counts

#### Scenario: Fleet-day account pins the unknown-provenance population

- **WHEN** the fleet-day account's authorized selection includes warranted entries and Unknown-provenance work items, runs and merged changes, and the reader applies any presentation filter that would ordinarily narrow them
- **THEN** each Unknown-provenance entry remains visible and counted separately from warranted work for every supported filter
- **AND** the human rendering and machine answer identify the fleet-day account and agree on evaluation, selection, visible membership and the Unknown-provenance count

#### Scenario: General activity discloses the hidden population

- **WHEN** a general activity filter excludes Unknown-provenance entries that the authorized evaluation and selection would otherwise show, and the same selection also includes an orphan Contradiction
- **THEN** the human rendering and machine answer identify general activity and report the exact number of Unknown-provenance entries the filter actually hides, keeping remaining Unknown-provenance separate from warranted work
- **AND** the orphan Contradiction remains visible and is excluded from the hidden count

Form: invariant.

- **Case:** Vary capture history, effective interval policies, compaction records, join evidence and measure coverage over an identified window.
- **Observable:** Durable source captures, history/chain traversal, provenance/fidelity, pointer effects, measure composition and matching view designation, visible membership and counts in human and machine answers.
- **Oracle:** Captured records, governing bounds and declared joins/mappings. For filtering, independently enumerate the authorized evaluation and selection before presentation filtering and compare membership and the hidden count over the same selection in both answers.
- **Falsifier:** A lost event becomes absence, a pointer edit changes authority, weak evidence is strengthened, independent measures become synthetic certainty, a fleet-day filter hides a pinned entry, or matched activity answers miscount the hidden population.

```yaml
warrants:
  primary: RFC4-16
  doctrine: [VIS-1, VIS-2, VIS-6, VIS-7]
  contracts: [RFC4-16, RFC4-20, RFC4-21, RFC4-22, RFC4-24, RFC8-6, RFC8-7, RFC8-11, RFC8-18, RFC8-19, RFC8-20, RFC8-21, RFC8-22, RFC8-23, RFC8-24, RFC8-26, RFC8-27, RFC8-31]
  policies: [CC-SPEC-2, CC-SPEC-4]
  decisions: []
  topology: []
  parent_requirements: []
```

### Requirement: Operator-agent authoring mode

A run SHALL record one immutable authoring mode before admitting a draft. In operator-started agent mode, Syzygy SHALL make no model-provider call or provider dispatch. In the attended URL run described by REQ-polaris-generation-048, Syzygy SHALL launch the declared local agent CLI and disclose that launch. The CLI remains the inference client, sending its own provider requests. Syzygy SHALL use no provider SDK or independent inference engine for either agent form. The run SHALL explicitly declare its agent tool/version, provider, model/version where available, attributed initiator and finite limits before issuing a brief; absent or invalid declarations SHALL refuse. Declarations and actual transmission are distinguished: a declaration is Inferred, never an observed provider receipt. Only the declared provider may receive content under SEC-2. No observation consent, registry adoption, policy act, drawer statement, provider statement, D9 bind act or RFC7-20 reading act is required for this mode. Governed and non-governed subjects receive the same admission rules.

Syzygy SHALL record the repository's normalized credential-free locator and identity, the clone's real read location, and the full commit selected for the local run. It SHALL pin that commit for the run, require the local entry's HEAD to match any explicitly selected full commit, and never silently change the pin at a later step. Every commit, tree and blob used SHALL be read by identifier from that pinned commit and rehashed before use. Replacements, grafts, hooks, alternates and repository configuration SHALL confer no read authority or alter object identity. An unreadable, missing, wrongly typed, malformed or nonmatching object SHALL refuse the dependent step with a bounded human and machine reason and none of its content used. Existing object-reader resource limits and clone-form checks remain unchanged by this amendment. An attended URL run SHALL use the clone at the full commit acquired or verified under REQ-polaris-generation-047 as the input to the same strict local admission. A direct local entry remains pinned to its existing HEAD and SHALL make no network request; URL defaults do not select a trunk for that entry.

Every body Syzygy uses or renders SHALL be classified and screened under the committed policy bytes named in the run. A run SHALL bind policy identity, version and digest; missing, malformed or changed policy SHALL refuse the dependent step rather than silently changing a running policy. No act chain grants classification: a well-formed policy rule defines its class. Unknown classes, denied paths, invalid text and secret matches retain their existing exclusions. Every Syzygy ingest and transmission remains subject to REQ-polaris-generation-025 and SEC-5. The raw clone is input only to the dossier authoring session under the D11 exception disclosed below. All other roles receive only their admitted inputs under REQ-polaris-generation-035 and, for an attended URL run, REQ-polaris-generation-048. Agent artifacts remain screened. A known screened class requires no statement grant to appear in an artifact for the declared provider. Pinned quotations, withheld content, resource limits, packet reconstruction and review invalidation retain their existing obligations.

The run SHALL record visibility as an attributed Inferred declaration, never infer public visibility from a host, scheme, user name or credential use. Missing or ambiguous visibility SHALL receive private treatment; malformed values SHALL refuse. Public and private effective screening retain their predecessor behavior: private detector matches exclude the whole body in every class and excluded or withheld private object identifiers and sizes are never rendered or exposed outside the permitted local records. Removing authorization records SHALL NOT relax detector, exclusion, active-content or private metadata rules.

Syzygy SHALL issue no credential authenticating to Syzygy to either operator-agent form, and SHALL write only its existing authorized local state and, where it acquires its own clone, acquisition paths. A supplied clone remains outside those write permissions and SHALL remain read-only. Syzygy executes no observed code. Execution instructions SHALL follow current SEC-3: sandbox execution requires an agent-selected and recorded execution profile before the instruction; outside-sandbox instructions require the actual owner conditions. A declared-source admission alone establishes neither. This version enables no new execution arm. Every reported execution remains self-reported, Inferred and attributed, with its commands shown beside dependent claims.

The run configuration SHALL declare, before the brief is issued, the operator, the agent tool and its version, the agent's model provider, the model identity and, where the tool shows one, the model version, and these limits: a positive wall-clock deadline; at least one of a positive token budget or a positive turn budget for the agent sessions; and a repair-cycle limit and a clarification-question limit, each a nonnegative integer, 0 allowed. A configuration that lacks any of these, or that states an unlimited, negative or non-integer value, or zero for the deadline or for a stated token or turn budget, SHALL be refused; there is no default. Syzygy SHALL record each declared value as attributed Inferred configuration; operator-entered values remain operator-declared, while a URL selected supported-default model/profile SHALL name its actual default-selection origin rather than fabricate an operator assertion. Syzygy SHALL distinguish declared model/version from any supported captured provider-reported value; an unavailable served model/version remains Unknown, never inferred from the configured model (REQ-polaris-generation-003). Syzygy SHALL enforce the limits that bind its own steps: it SHALL refuse a check or review check beyond the repair-cycle limit and any step after the deadline, measured on its own clock from the issue of the brief, and SHALL record the instants of its own steps. For operator-started runs Syzygy cannot observe or enforce the agent sessions' usage. For attended URL runs stored session usage follows the close and disclosure rules below. Omitted quantities and uncaptured send counts stay Unknown. Agent/operator usage reports SHALL remain attributed Inferred figures and SHALL NOT replace missing capture; where no figure or supported capture is available the run SHALL say usage was not recorded; it SHALL NOT be presented as Observed, as a provider receipt, or as zero.

Syzygy SHALL hold the run record and every record on which a check result, a limit or readiness rests in its own state directory for the run, outside the clone, and SHALL NOT claim that the compatible core history alone is outside the agent sessions' write reach; operator-started state retains that limitation. An attended URL run SHALL attribute stored supervisor history separately, without assuming it is current verification or protected audit. Syzygy SHALL NOT rest an Observed label on a record it stored. At render, and at each check, Syzygy SHALL re-derive from objects it verifies at that step: every rendered quotation, by locating the quotation again in the verified blob rather than trusting a recorded byte range; every check result; and every verdict's binding, by rebuilding the review packet from the frozen subject and comparing its digest to the one the verdict names. Every value Syzygy shows that it cannot re-derive at that step SHALL be labelled Inferred, including the repair-cycle count, the instants of earlier steps, the run record's own history, which revision the run was pinned to, the brief's text and the execution rule it carried, the owner's execution choice and who entered it, the operator's declaration that the owner started and attends the authoring session on the owner's own host, the declared session identifiers and launch forms, and the record of objects read in earlier steps. No presentable bearer/adapter secret authenticating to Syzygy SHALL enter the clone, brief, review packet, role or ordinary run artifact directory.

Since version 2.18 every reader of a run file this requirement states SHALL read it by the following reader rule, under a bound stated here, since the run directory lies within the agent sessions' write reach: it opens the path once, without blocking and following a symbolic link; refuses, without reading any byte of it, anything whose opened descriptor is not a regular file (a directory, a device or a FIFO) or gives a size larger than the bound; and reads from that descriptor at most one byte more than the bound, a file of which it reads more than the bound being past it. The files and their bounds are: the run record, `run.json`, 65,536 bytes; the step log, `steps.jsonl`, and the adapter-credential breach log, `credential-breaches.jsonl`, 16,777,216 bytes each; the credential list the run's credential probe reads, 65,536 bytes; the owner's execution choice, `execution-choice.json`, 8,192 bytes; and the close record, `record.json`, 16,777,216 bytes. Each is a bound of the readers, not one derived from the file's writer: every reader of `run.json`, of the execution choice and of the close record already parses it under that bound, so a larger file is already none it can use, and the probe already refuses a credential list past it from its size; the two logs gain a line at every step and every breach with no cap, and their one reader, close, carries at most their first 10,000 lines. Every reader of `run.json` reads it so: each step's reverification and its step-log append, check, render, `syzygy dossier status`, the recheck of a session's declared provider, the reading ledger reading the other runs of its state root, and the URL supervisor taking the run's repair-cycle limit. A reader takes a file that is not a regular file or is past its bound as a file it cannot read, and gives the outcome it gives today for a file at that path that cannot be read. Where the outcome a reader gives today for a file at that path that cannot be read names the failed read's error code, it names `not a regular file` or `larger than <bound> bytes` in its place, `<bound>` being the file's bound in digits without separators. So the reverification refuses with `record-invalid` and `<run> holds no readable run.json (not a regular file)` or `<run> holds no readable run.json (larger than 65536 bytes)`, and `syzygy dossier status` with the same words, `<run>` being the run directory as each names it today; the execution-rule reader refuses the choice with `execution-choice.json cannot be read (not a regular file)` or `execution-choice.json cannot be read (larger than 8192 bytes)`; the credential probe refuses the list with its existing words, `<file> is not a regular file` or `<file> is larger than 65536 bytes`, now also for a list grown after its size was taken; close records a step log or a breach log that stands at its path but that it cannot read (one that is not a regular file, is past its bound, or fails to open or read for any reason but its absence) as Unknown, never as an empty log: its `steps` member has the label `Unknown`, no entries, an `unreadable` count of 0 and a `why` of `steps.jsonl cannot be read (<cause>)`, and its `credential.breaches` holds exactly one entry, `{"unreadable": true, "why": "credential-breaches.jsonl cannot be read (<cause>)", "label": "Unknown"}`, `<cause>` being `not a regular file`, `larger than 16777216 bytes` or the failed read's error code, while a log that is absent stays an empty log as before; status gives the agent usage of such a close record as `not recorded; the Execution Record cannot be read`; the reading ledger counts such a run among `unreadableRuns`; a step appends no step-log entry, as when it cannot read the run record today; and the URL supervisor takes such a run record as declaring no repair-cycle limit, as it takes one that does not parse, while the reverification refuses every step it runs on that run. No reader of these files blocks on its path, reads more than one byte past its bound, or exhausts its memory on a device. A regular file within its bound is read exactly as before, so version 2.18 changes no byte that any step writes or renders for one; it changes only the outcomes and words above, for a file that is not a regular file, is past its bound, or grows past it while it is read, and the close record's `steps` and `credential.breaches` members for a log that stands at its path and cannot be read.

The predecessor 033 readings of REQ-polaris-generation-005 (declared finite limits, step instants, self-reported usage and inspectable inputs), 017 (no provider operation for operator-started runs; attended URL CLI launch is disclosed under REQ-polaris-generation-048, without a Syzygy SDK or separate inference engine; the single Git-object reader remains), 018 (identified local Execution Record whose immutability/integrity is Inferred), 020 (no Proposal/approval/scheduler/commission effect), and 022 (operator-started same-user local audit history is Inferred and not trustworthy recovery evidence; stored supervisor history likewise does not establish current truth) SHALL continue unchanged, as do its corresponding INTERFACES.md, OWNER-FLOW.md and SECURITY-CONTRACT.md readings. For 001 and RFC7-20, a declared tool/provider, disclosed editorial provenance and byte-verified quotations admit the operator-computed editorial draft without a reading act; absence of a declaration cannot produce a computed inferred layer. Provider-mode operations retain their own contract subject to SEC-2. Prompt and transcript bodies SHALL NOT enter the Execution Record; every ingest remains screened, and no credential authenticating to Syzygy is injectable into observed-project execution.

New runs SHALL write polaris-dossier-run/2 with the declared source/pin/visibility/policy facts and the exact legacy eligible repository-body classes code-content, project-documentation and governance-text (not an account of actual transmissions). The attended URL run SHALL carry its launched marker under REQ-polaris-generation-048. The eligible classes do not describe the actual sent population in either form. No consentRecord, startGates or providerStatement is required. A /1 continuation SHALL refuse with a specific restart explanation without changing its files; no silent migration or current authorization claim is permitted. Strict bounded JSON, exact required fields and locator normalization SHALL apply to /2. Provider/tool or subject/pin disagreement with a bound brief or packet SHALL refuse; changed packets retire prior verdicts.

Stored run values and history remain Inferred because the agent can write the state directory. At each check/render, quotations, object integrity, checks and packet bindings SHALL be rederived from the current frozen subject and verified pinned objects before receiving an Observed label. Existing finite deadline, repair/question/usage limits, Unknown usage, independent inventory/review and no prompt/transcript body in execution records remain. The run has no scheduler work item: an operator-started run makes no provider dispatch or scheduler effect, and an attended URL run launches its local CLI without using a scheduler adapter; its absence and mode-specific reason SHALL be rendered. Every rendered page and close record SHALL disclose the declared provider, pinned verification and policy binding without claiming consent verification that did not occur.

Operator-started local dossier commands SHALL serve no route, accept no network request and issue no credential authenticating to Syzygy. The attended URL run SHALL use its role-local command boundary as REQ-polaris-generation-048 states. The attributed operator, session identities and mode SHALL be recorded to the extent they are available. Missing identity, history or transmission evidence SHALL remain Unknown with its reason and SHALL neither grant authority nor stand for zero work, transmissions or usage. The absent scheduler work-item identity SHALL carry its mode-specific reason, and the run SHALL render as unattributed execution under RFC4-19.

`syzygy dossier verify <run> --text <file> [--out <file>]` SHALL check a free-form Markdown text about the run's pinned repository, whoever wrote it (a plain session's answer, a dossier page as text, a pasted note), and SHALL write nothing into the run directory or its session directories: no revision, record or step-log line. It SHALL verify the pinned revision again as `check` does and refuse when that fails, load the screen bound to the run, and read only objects at the pinned revision from the clone the run record names, re-hashed from the pinned commit. It SHALL split the text into claims, each paragraph, list item and table row outside fenced code (a table's header row excepted, and a line inside an open quotation staying in its claim), and extract from each claim its repository path references, with or without line ranges (`path:N`, `path:N-M`, `path#LN-LM`, `path, lines N-M`), and its double-quoted spans, straight or curly, outside code spans, each holding at least one letter or digit and free to wrap across the claim's lines; a quotation holding the lead-in `The project states:` SHALL count as not found. An absolute path, a URL, a host, a glob, a name that is only an extension, and a slashed name with neither an extension nor lines SHALL NOT be read as references; a bare name without a slash SHALL be one only when it carries a source or document extension the command discloses, lines, or (for a dotfile) code-span marks. A written path SHALL name the blob at that path or, failing that, the one blob whose path ends with `/` and the written path; with none or several it stays unresolved. Every reference and quotation SHALL be checked by the derivation `check` applies to a draft's citations and quotations under REQ-polaris-generation-034: the same tree listing, screen, retained text of a redacted body, range rule and quotation normalisation and location, never a second filter. A path the path screen excludes SHALL be reported withheld and its body never read; a body content screening excludes SHALL be reported withheld and its bytes used for nothing but that screening. A quotation resting on withheld lines SHALL be withheld, and so SHALL a quotation located in no resolving file of its claim when the claim names a withheld path, since it may rest on what no reader can see. A written or resolved path a secret detector matches SHALL never be named in the report or in the text the annotated copy adds, whether or not a blob has it, as check names no such path in any finding. Each claim SHALL receive exactly one outcome, in this precedence: `path-missing` (a reference names no blob, or an invalid range or lines past the file's end), `quotation-not-found` (a quotation is no contiguous run, after normalisation, of any range of any resolving file the claim names, and the claim names no withheld path), `withheld`, `quotation-verified` (every quotation located), `reference-unverified` (every reference resolves and the claim quotes nothing) and `unanchored` (the claim names no file; its quotations are counted, never checked or searched for). The report SHALL carry the count of claims for each of the six outcomes, zero included, the unanchored count as the claims that cannot be checked at all, the reference and quotation counts by state, and the disclosure that the checker measures whether a claim can be checked and whether its quotation is real, never whether an unquoted claim is true. With `--out`, Syzygy SHALL write an annotated copy once, to a new file outside the run directory and its session directories, any other run directory and its session directories, and the records root, its real location decided with symbolic links resolved: the text, each line keeping its terminator, with a marker naming each claim's outcome at the claim's last line, and a closing section with the tally and the results, by reference and quotation, of each claim that names a file or quotes. The exit status SHALL be 0 when the text was checked, whatever its outcomes, and 1 when refused; a malformed invocation is a usage error under the command family's convention; no outcome is a finding, a gate, a verdict or a readiness input.

Since version 2.27 the run record SHALL name the question file the run was initialised under: `init` SHALL write one `questionFile` member beside the polaris-dossier-run/2 core's other fields, carrying exactly `format` with value `polaris-question-file/1`, a positive integer `version` and the lower-case hexadecimal SHA-256 of the file's bytes. The question file is the one source of a dossier's reader questions. Its public part holds the brief's topics, the provider profile's reader questions and the authoring kit's evaluation questions (the ones the kit's manual reader test asks); the brief and the provider profile read their lists from it, and the provider profile's frozen reader-questions file, which the reader test and the scorecard are given, is derived from it. Its held-out part gives, per comparison subject (repository and commit), for each of its graded questions, depth list and reader tasks either a frozen reference (the evaluator's opaque key identifier, the SHA-256 of its bytes and its item count, the graded list also its required-fact count; a depth list holds ten to twenty items and the task list exactly five) or a not-written state with a reason, and holds none of their text; a subject with any list not written binds no comparison, and a file breaking these counts or carrying a path instead of a key identifier is refused. Before a comparison, actual keys SHALL be frozen in evaluator custody outside the checkouts, mounts and texts available to authoring-side roles. A previously published regression key cannot establish blind evidence. The shipped Redis comparison entry has three unwritten lists. Its digest therefore changes with any public text, order or held-out reference. A reader of a stored run record SHALL accept a record without the member, written before this version, read its question file as Unknown and never refuse or rewrite it, and SHALL refuse a member of any other shape. The recorded value is Inferred like the rest of the record; in this version the binding and its Unknown are carried in the run record only and are not rendered. No held-out text SHALL enter the brief, the inventory brief, the fidelity review's criteria, the provider profile's reader-questions file or the discovery questions, or any other text an authoring (author or editor), inventory, reviewer or scout session is given. The mechanical check takes artificial keys through an evaluator lookup and applies the predicate below to selected fixture-built texts. It also checks the synthesized supervised-view mounts. Actual keys, live packets and live reads remain Unknown.

The scripted benchmark reader path applies only to evaluator-built, program-owned fixture runs with no live role or provider. Within the existing dossier state root Syzygy SHALL store its bounded versioned evaluator companion only under `benchmark/<run-id>/`, a sibling of the mounted operator-run directory. The evaluator SHALL derive the complete physical mount set from the same prepared fixture views for author, inventory, fidelity and design. Each configured bind or overlay of those views counts, along with the source and Syzygy checkouts. Editor and scout SHALL be absent in this fixture path. Incomplete or changed view preparation, unresolved roots or overlap with either the companion directory or any evaluator input SHALL refuse the dependent operation. The companion belongs to this evaluator comparison run. The companion SHALL name the synthetic run ID, normalized repository and pinned commit, the exact frozen question-file and graded evaluator-key digests, the attributed scripted session and script digest, and ordered per-question answered or cannot-answer rows with their screened text. Stored answers and grades remain Inferred. The operation SHALL require a complete comparison binding, shall verify the graded key's bytes and question/fact counts before use, and shall refuse an unknown, changed, incomplete or unclassifiable dependency without divulging its bytes. Reading SHALL use the bounded regular-file rule above under exact inclusive ceilings of 262,144 UTF-8 bytes for the graded key, 1,048,576 for the answer companion and 65,536 for the grade record, and grading SHALL require the reopened bytes to match a SHA-256 receipt issued by the evaluator when it stored the answers. The scripted grader SHALL receive an ordered closed packet with only question positions, answer/refusal state and question-local integer equality tokens for the answers and the key, with the text-to-token table confined to packet construction. It SHALL compare literal, distinct nonempty LF-delimited facts after trimming surrounding ASCII whitespace, using a fresh token space per question and discarding the table before grading. The key's exact whole set grades right, a nonempty proper subset grades partial, an answered row with any unmatched fact or with no facts grades wrong, and a cannot-answer row grades refused. The grade record SHALL bind the exact stored answer bytes and key digest and give each question's outcome and matched and required counts. A run without this companion has benchmark answers Unknown. This path adds no result to ordinary readiness, no packet to any author-facing transport, no provider call, and no rewrite of an earlier run.

The run record and the dossier's appendix SHALL disclose in human form, and every rendered page in machine form: the authoring mode; the agent tool, its version, its provider and the model identity and version, with actual operator/agent/default selection attribution and Inferred declaration status; the D11 disclosure that the dossier authoring session read the raw clone unscreened and that a secret in it may have reached the run's declared provider, with the session’s uncaptured transmissions Unknown in both forms; that the agent's account of what it read is self-reported and Inferred; the execution rule the brief carried, and whether the agent reported building or running the observed project, with every command it reported, labelled Inferred and marked as self-reported; for operator-started runs that Syzygy made no provider call, and for attended URL runs that Syzygy launched its declared inference CLI, without making those CLI requests through a Syzygy relay, SDK or independent inference engine; that compatible core declarations/history and any retained operator-started credential-list source are writable history, and that stored supervisor history is not current object verification or proof of a claim; no retired consent, registry act, policy act or statement was verified; the pinned revision; that every rendered quotation was verified by Syzygy against the Git objects at that revision, with their identifiers recomputed; that every value Syzygy shows from its stored records, rather than re-derives, is Inferred; and the counts of uncited judgement blocks and of withheld items, excerpts and inventory entries. Machine form means the page's machine attributes and the machine narrative of REQ-polaris-generation-003, read together; machine view and machine manifest name the same thing. Every rendered page SHALL state in one sentence of human text that it is a draft written by the named agent tool and model with no human review recorded, with the dossier's count of open questions and Unknowns where there are any, and link to that appendix. The appendix is the last page of the reading order, is reachable from every page without a pointing device, and holds the open questions. Wherever this change says a page states, says or discloses a thing this paragraph lists, that page's machine form and its one sentence with the link discharge it, and the appendix carries the human words; an open question or Unknown that affects a passage also stays explicit at that passage (REQ-polaris-generation-004).

Syzygy SHALL put the D11 disclosure in the run record even if the run stops, refuses a dependent step or otherwise renders no page. If the run stops before launching or handing over to the authoring session, its disclosure SHALL describe the channel and risk that apply to such a session and record that the session was not reached. If the run cannot establish whether it reached the session, it SHALL record that status as Unknown and state the same risk. The disclosure SHALL make no claim of observed read completeness, an actual secret transmission or verification of the agent's account. An uncaptured value remains Unknown. A transmission made by Syzygy remains subject to REQ-polaris-generation-025 and SEC-5. The D11 disclosure SHALL also be carried in each projection of the authoring disclosure named by this requirement. Provider-mode rendering has no dossier authoring session and its disclosures retain their existing contract.

The stored operator-agent run record SHALL include a bounded disclosure companion beside its polaris-dossier-run/2 core. Its exact required fields SHALL be schemaVersion with value polaris-dossier-raw-read-disclosure/1, runId and declaredProvider matching the run's validated declarations, and authorHandoff with value not-reached, reached or unknown. The schema version carries the fixed raw-clone risk statement above, with no inspected path, history, credential or secret value. Syzygy SHALL record the companion at initialization and update authorHandoff at an explicit run transition, before rendering. A historical /2 without the companion remains readable under its historical format. Read-only inspection SHALL report the recorded disclosure as Unknown, explain the D11 channel and risk as current policy, and leave the stored bytes intact. For every stored run, a missing, malformed or mismatched companion SHALL refuse any new authoring handoff or site render without editing the retained files. The refusal SHALL name the disclosure requirement and explain how to start a new run. A run with a valid companion keeps its original screening policy on resume.

An attended URL run SHALL issue only the no-execution arm to the author, inventory and every reviewer. An operator-started authoring session may receive a separately adopted permitting arm only under SEC-3 and its existing execution-choice and credential checks. A retained permitting brief does not bypass its conditional safety checks: before any permitting instruction and at each later check, inventory check, review check, render and close, Syzygy SHALL attempt as the operator user to read every adapter credential in the named list source, disclose that source and its write reach, and refuse issue if any is readable. A later readable credential SHALL produce a disclosed breach finding, tell the agent to run no further observed code and remain in local records. These are operating-system reads, never satisfied by a tool deny rule; the instant check may be Observed but exclusion of between-check or other-route access stays Inferred. In any retained permitting execution account, every reported command remains disclosed, Inferred and self-reported; missing working directory, a directory outside the clone or a reported out-of-scope command SHALL be flagged beside that command, never hidden and never itself a refusal. Outside-sandbox conditions, host/attendance/run scope, lapsed attendance, no process outliving the session and stopping started processes remain SEC-3 obligations of a separately adopted permitting implementation outside this version; this amendment changes neither execution path nor the existing execution-choice command. No D9 act is necessary, and a declaration alone establishes none of those owner conditions.

The retained `polaris-public-git-source-acquisition` observer descriptor and `polaris-dossier/git-object-reader` implementation descriptor SHALL continue to declare their identities, implementation/contract versions, pinned object inputs, fact/identity schemes, per-output determinism, typed failures and read-only authority boundary. The local consolidation changes no configured source/object/tree/byte limit or reader implementation descriptor; a new build-identity fact remains F-4 scope. Descriptor presence or an owner-act stamp is not an admission gate.

Policy capture SHALL name the Syzygy commit, repository-relative policy path, policy identity, version and SHA256 of the exact committed bytes. The worktree entry SHALL be a regular file, not a symlink or special file; special-file validation SHALL return a bounded refusal without waiting for a writer. Both committed and worktree input SHALL be bounded at 2,097,152 bytes, strict UTF-8 and bounded JSON (at most 65,536 nodes and depth 32). Invalid encoding, bounds, JSON, identity or version, missing policy, or worktree bytes differing from the committed bytes SHALL refuse before content use. Continuation SHALL compare path/identity/version/digest, not require the original Syzygy commit when a later unrelated commit contains identical policy bytes. Policy version remains an auditable snapshot input at every evaluation; recording an original commit is historical provenance, not a new adoption gate.

The retained parent contracts apply to the local artifact with these explicit observable consequences. Unknown claims SHALL carry exactly one primary reason and only secondary reasons from the same closed RFC2-24 vocabulary, verbatim in human and machine forms. A condition outside that vocabulary SHALL be a named expandable fact with its resolving action, never an invented reason; an Unknown aggregate SHALL disclose reason counts, expand to its members and route every reason to its resolving action. Editorial draft is a sibling state, never an Unknown reason. Source-unavailable facts SHALL record absence and make dependent claims Unknown; a partial capture SHALL disclose its captured scope, leave uncaptured claims Unknown and never present a full-scope aggregate. An outside-six degradation SHALL be a render fact, never a new degradation state. Missing quantities SHALL remain Unknown and SHALL NOT silently contribute zero to aggregates. This static run maintains no rolling last-good observer store; that one consequence retains its scoped judgment under the adopted2.0 applicability record, not a new N/A or a claim that a refusal supplies last-good fallback.

Under current025, composition SHALL derive the inherited highest embedded class from actual source provenance, carry each embedded classification and origin forward, invent no class ordering or all-class permission union, and visibly refuse indeterminate composite egress. The run states eligible source classes separately from anything established about actual external transmission. Actual agent CLI transmissions outside Syzygy’s own path remain Unknown. Exclusion provenance SHALL contain only the permitted content digest, location reference, policy version and one of the three closed redaction classes: excluded-artifact, redacted-span, unclassifiable-excluded. No excluded body enters any store. Whole and unclassifiable exclusions SHALL make every dependent claim Unknown with excluded-content and count. A surviving redacted-span-supported claim SHALL retain its otherwise-earned tier with the redaction count on that claim; only claims needing removed spans become Unknown. Private excluded/withheld metadata suppression remains in force, so this tuple is not permission to expose private identifiers or sizes.

A declared provider withdrawal or changed/missing declaration SHALL stop dependent continuation and never recompute under that declaration. At the next evaluation dependent claims SHALL become Unknown with unconsented-source-or-provider; every interim or retained rendering Syzygy emits SHALL visibly carry the withdrawal qualification. Immutable historical artifacts remain unchanged; where served again, the current withdrawal disclosure accompanies them. This is not kernel challenge or overlay lifecycle support. Without a declared provider the draft layer SHALL remain uncomputed and visibly Unknown as a policy state in both channels; the deterministic/source-backed view SHALL remain fully readable without generated prose under retained001. Under retained001/004 and034, editorial prose SHALL remain visibly distinct, non-visually recoverable and non-citable: never an anchor target, citation-graph member, evidence satisfying a claim, or green. Its declared model/version/input provenance does not confer authority.

Retained018 supplies the execution envelope: historical time derivation bounds carry reduced-fidelity; unreachable post-squash commit detail is represented at PR granularity with reduced-fidelity; terminal outcomes use substrate-qualified verbatim closed report vocabulary with structured reported blockers. An unverifiable gate origin caps at report-fact even with a retained artifact. Conditional reports of an actual profile-policy violation terminate that run and cap its outputs at report-fact; absent violation knowledge stays Unknown. That positive violation branch is distinct from an out-of-scope command's disclosed non-refusing flag. No execution arm is enabled to exercise it.

The successor reader input declaration SHALL map the declared repository/pin, Git object database, tree entries and blobs to RFC2-1 item1; the committed classification/screening policy to item7; finite resource limits to item8; and effective descriptor/policy adoption provenance to item11. The provider and eligible-class declaration is run provenance, not a consent instance. No observation-consent input survives; neither descriptor nor policy owner-act stamps are read-admission conditions. The retained per-output identity schemes, capture/derivation determinism and typed failure/empty-write boundary remain unchanged.

A specification version is effective after it lands on the default branch with its adoption row and version tag. The committed screening policy and four scoped applicability judgments already adopted with declared-source2.0 SHALL retain that adoption and unchanged scope; this successor neither makes them candidates again nor adopts their bytes anew. Published change-status documentation SHALL distinguish a candidate banner or content stamp from effective adoption, name who adopted (the agent adoption row and reporting PR/session, or the actual owner where an owner class applies), and link the adoption record. A later semantic edit SHALL require a new adoption and specification version tag as applicable; previous artifacts and acts remain history. Doctrine changes, SEC-5 weakening or unsafe outside-sandbox execution, writes to repositories the owner does not own, and exposure/release/deployment/multi-user changes remain owner decisions. Published effective status and applicability effects SHALL follow RFC3-16's owning veto/reverted-adoption and invalid-record predicates: a veto/revert of a later adoption restores the preceding effective adoption, while a missing, mismatched or reverted sole governing record supplies no effective applicability authorization and is disclosed Unknown with its retained record state. A historical reverted row SHALL NOT keep a superseded version or N/A effective; the publisher SHALL disclose the effective predecessor or absence and the veto/revert provenance. This change-status contract is not a command admission gate: no per-repository adoption, consent, statement, registry act or provider act is required before a local read or a send to the declared provider. The six URL-runtime applicability consequences proposed with 2.1 remain outside this change and supply no runtime authority; the adopted 2.0 four-judgment scope retains its existing effective adoption. A new judgment makes only its named scoped consequences effective.

REQ-polaris-generation-036’s raw-read disclosure and attributed self-reported discovery account apply to both agent forms. Neither can establish verified whole-source coverage, an Observed not-read figure, execution permission or actual provider traffic. The render’s presently rehashed-object population remains distinct. Stored supervisor or broker history is additional scoped history, not a replacement for either discovery population. No declaration, typed question, policy refusal or launch receipt is an owner-consent step.

For an attended URL run the launched marker and its validated binding under REQ-polaris-generation-048 distinguish local CLI launch from operator handoff. The reason for the absent scheduler work item is the local supervisor’s lack of a scheduler adapter. An ordinary /2 without a launched marker keeps its operator-started meaning. Missing or unconfirmed knowledge about the author handoff, actual provider sends, capture scope, model, usage or process termination remains Unknown. The appendix, machine narrative, current-authority view, close record and Execution Record readers SHALL use the same mode and attribution without converting stored provenance to current verification. A role’s filesystem view neither authorizes execution nor proves credential exclusion or network isolation.

ID: REQ-polaris-generation-033
Source: VIS-2; SEC-2; SEC-3; SEC-5; GOVERNANCE-SIMPLIFICATION-D10.
Scope: v1-mandatory

When closing an operator-agent run, Syzygy SHALL derive the existing `steps` view and a `stepMeasures` member of `record.json` from the same bounded step-log read, using the first 10,000 nonempty lines in physical order. The existing step view, execution record format and reading of earlier records SHALL retain their meaning. The measures use `polaris-dossier-step/1` rows and valid UTC instants. Report the retained, rejected and omitted row counts when the log is readable. Report the measures as Unknown if the log is absent, unreadable, empty, contains any malformed retained step or exceeded the retained-row limit. For a complete usable log, label the projection Inferred because the operator agent can write that log. Use the first retained instant as the baseline for elapsed milliseconds to the captured close instant, the first recorded draft-check attempt, the first passed draft check, the first passed inventory check and the first successful render. The captured close instant is the existing `closedAt` clock value. It precedes the newly appended close step and supplies no close command duration. Count distinct nonnegative integer revisions in completed passed or findings checks separately for draft and inventory. Missing or unusable evidence for a measure yields a fixed Unknown reason. A selected ending instant earlier than its start yields Unknown for that interval.

For reviewer rounds, tally fidelity and design separately. A review-role prompt with an issued session opens round 1. A delivered prompt opens its recorded round. Each requires positive integer identifiers, unique as a session and round within its kind. An invalid or repeated identity yields Unknown for that kind. The next validated review check of the same kind before a newer opener pairs once with the pending round. A newer prompt replaces the pending opener and the replaced round stays unfinished. An await step or a refused check does not open or pair a round. Report opened, paired and unfinished counts and the sum of valid paired elapsed milliseconds. A missing pair, a backwards paired interval or a sum outside exact integer representation yields Unknown for that sum. Pairing is evidence of the stored sequence without a session or round attestation on the check itself. The measures SHALL carry only their numeric values, closed labels and fixed reasons. They SHALL preserve the existing operator usage declaration and provider disclosure. Token or turn totals attributable to either tool, cache totals, cost and tool runtime remain Unknown when Syzygy has no tool-owned receipt. Before its existing exclusive write, close SHALL verify that its encoded record stays within the existing inclusive 16,777,216 UTF-8 byte bound and the status reader's bounded JSON shape. It may use compact JSON without changing the existing members. If there is insufficient room for the full derived member, retain the existing members and report the measures as Unknown for insufficient record capacity. If even that record cannot satisfy the existing reader bounds, refuse the write with a typed reason and leave no new Execution Record.

Since version 2.45, close SHALL also write a `sessionUsage` member of `record.json`, read by Syzygy at close and never typed by the operator. For a run whose launched marker is absent it SHALL be Unknown as a whole with the fixed reason `operator-started`, and for one whose marker cannot be read with `launched-marker-unreadable`: Syzygy attributes no transcript to a session it did not start. For a launched run it SHALL carry one row for each role the supervisor starts, in the order author, inventory, fidelity, design, read from that role's private home `<state root>/<run id>.agents/<role>/`, where the agent tool keeps the session's transcripts under `.claude/projects/`; the supervisor SHALL derive each home from the run directory by the rule the reader uses. Syzygy SHALL walk that directory without following a symbolic link, at most four levels below it, and read every regular file named `*.jsonl`, at most 256 per role, each by the reader rule under 268,435,456 bytes without following a link. A role's row SHALL be Unknown with one fixed reason when its home is absent (`no-agent-home`), it holds no transcript (`no-transcript`), an entry on the walk is a link or special file (`link-or-special-entry`), the walk finds too many files or levels (`too-many-transcripts`), a file cannot be read (`transcript-unreadable`) or is past its bound (`transcript-over-bound`), a nonempty line other than an unterminated last line does not parse as one JSON object (`transcript-malformed-line`), or a response has no nonempty message identity (`response-without-identity`) or no usage object (`response-without-usage`). A response is an entry of type `assistant` whose message's model is not the tool's `<synthetic>` marker; entries sharing one message identity are one response, each token kind taking the largest value they give. Otherwise the row is Inferred and carries the transcript count, the response count, the sums of input, output, cache-creation and cache-read tokens with their total, and the milliseconds from the first to the last valid UTC instant of any entry; a kind some response does not give as a nonnegative safe integer is Unknown (`field-unreadable`), and so is the total, and a row with no instant has an Unknown span (`no-instant`). The run total sums each figure over the four rows and spans their earliest to their latest instant; any Unknown row makes every total figure Unknown (`session-unknown`), and a kind Unknown in a row keeps that kind and the total Unknown. Money SHALL always be Unknown (`no-price-receipt`). Every figure is Inferred, never Observed, because each session can write its own home; a transcript is no tool-owned receipt, so the step measures' tool-owned usage stays Unknown, and the operator's declared figure keeps its meaning. The member carries only numbers, closed labels and fixed reasons: no transcript text, identifier, path inside a home or instant enters it (SEC-5).

Close's report, `syzygy dossier status` and the review page SHALL each give one cost line built from session usage: the run total's tokens with each kind, the number of sessions, the model responses, the span and money Unknown, any Unknown figure saying so. Where the total is Unknown the line SHALL name each session that makes it so, with its reason, and give the known sessions' token totals; for a run Unknown as a whole it SHALL say that Syzygy did not start the run's sessions, or cannot read its launched marker. Status SHALL take the line from the Execution Record once the run is closed, say `not recorded` for a record without `sessionUsage` and Unknown for one in another form, and before close read the transcripts then and say that it did. Render SHALL read the usage at that render and place the line, labelled, in the review-status region of the review page and of no other page; that region is the only part a later render may change without retiring a rendered-design review, so a changed cost line retires no review. The machine view's region member carries the same item.

Ordinary operator-agent close SHALL store a single `costLedger` row in the same exclusive `record.json` write under the existing inclusive byte and bounded JSON rules. This applies to operator-started and attended URL runs using ordinary close. The row has exactly these members: `runId` and `closedAt`, the corresponding strings of the enclosing record; `label`, the literal `Inferred`; the measurement members `elapsedMs`, `tokens`, `money`, `operatorActions`, `operatorMinutes` and `panelMinutes`; and `pairedReviewRounds`, an object with exactly the measurement members `fidelity` and `design`. A supported measurement is exactly `{label: Inferred, value: <nonnegative safe integer>}`. An unavailable measurement is exactly `{label: Unknown, why: <fixed reason>}`. Money has the constant reason `no-price-receipt`. The three people measurements have the constant reason `no-people-measurement-in-record`. The row carries only the named run identity, close instant, quantities, labels and reasons. It takes no further source input and is part of the one local write.

Elapsed milliseconds and both round counts share a retained step-measure basis. If the `stepMeasures` member is absent all three SHALL be Unknown with `step-measures-not-recorded`. A present member SHALL be an object with format `polaris-dossier-step-measures/1`, label `Inferred`, and a `rows` object with a retained integer from 1 through 10000 inclusive and rejected and omitted counts both equal to zero. If it fails this predicate, including capacity Unknown, all three SHALL be Unknown with `step-measures-unavailable`. With a valid shared basis, take elapsed milliseconds from a `measured` `elapsedMs.toClose` with nonnegative safe integer `ms`; otherwise that interval alone has `elapsed-time-unavailable`. Independently for each review kind, a `counted` round must have nonnegative safe integer opened, paired and unfinished counts, with opened minus paired equal to unfinished and opened plus paired at most the number of retained rows. Take the paired count for a supported kind; otherwise that kind alone has `review-rounds-unavailable`. A measured or counted zero is a supported number.

The token measurement uses the retained `sessionUsage` independently of the step measures. In this order: a missing member SHALL give `session-usage-not-recorded`; a member failing the retained session-usage record format and role/count validation SHALL give `session-usage-unreadable`; a valid whole-usage Unknown SHALL carry its fixed `operator-started` or `launched-marker-unreadable` reason; an Unknown role within valid usage SHALL give `session-unknown`; a valid Unknown run token total SHALL carry its allowed reason, `field-unreadable`, `sum-not-exact-integer` or `session-unknown`. To report a numeric total, the input, output, cache creation and cache read counts SHALL each sum across the retained roles to that count for the run, and those four counts SHALL sum to the role's or run's own total respectively. A missing numeric component or disagreement in those checks SHALL give `session-usage-unreadable`. The resulting number is the stored run total. A role's text, identifier, home path and time remain outside the projection.

If bounded encoding replaces the full step measures with fixed Unknown for record capacity, the row SHALL take its elapsed time and paired-review values from the retained Unknown step-measure state. Close SHALL refuse before creating an Execution Record if the row and the rest of that capacity-reduced record cannot fit. A repeated or losing concurrent close SHALL leave the existing Execution Record and its row intact. There SHALL be no separate ledger write or retrofit of closed records. Status and rendered output continue to use the predecessor cost-line rule.

The offline ledger SHALL read only the operator's explicitly supplied bounded closed Execution Records. It SHALL use the same numeric projection for earlier records without a stored row. For a supplied record with a stored row it SHALL compare exact member sets and value types recursively against the numeric projection, independent of object member order. Strings compare by decoded value. Numbers compare by decoded numeric value, distinguishing signed negative zero from the projected zero. Close and the projection emit zero as `0`. The command SHALL refuse an inconsistent or malformed stored row before emitting a ledger report. The report SHALL continue to contain one row per run ID, combining equivalent projections and refusing conflicting projections for the same run ID. Stored numbers remain Inferred. The ledger supplies no current stage spend or stage-stop authority.

#### Scenario: Local run without retired records

- **WHEN** a controlled local clone, valid declarations and committed policy are supplied without consent, registry-act, drawer or provider-statement records
- **THEN** the run initializes and issues its brief without a terminal question or governance write, recording its full pin and declared provider
- **AND** governance paths in the clone do not add a statement gate

#### Scenario: Pinned objects and policy cannot drift

- **WHEN** a fixture's object bytes are altered after pinning, its policy binding changes, or its declared provider differs from the bound brief
- **THEN** the dependent step refuses with the violated predicate and no invalid content or stale verdict is admitted

#### Scenario: Conservative visibility preserves exclusions

- **WHEN** identical detector-matching fixtures are run as public, private and with no visibility declaration
- **THEN** public effective redaction equals its predecessor behavior and private/absent declarations exclude the whole body and suppress excluded/withheld identifiers and sizes
- **AND** no network or credential operation is made to establish visibility

#### Scenario: Legacy continuation is explicit

- **WHEN** a command receives a retained polaris-dossier-run/1 record
- **THEN** it explains the unsupported legacy continuation and how to start a new run, without modifying any original file or presenting old consent as current verification

#### Scenario: Disclosures name actual evidence

- **WHEN** a /2 fixture is checked, rendered and closed
- **THEN** both channels distinguish declared provider and stored pin history from checks rederived now, record unknown usage honestly, and claim no retired consent or statement was verified

#### Scenario: URL projection does not inherit a false local dispatch reason

- **WHEN** an attended URL /2 record carries a binding to a launched run and the CLI’s provider traffic is uncaptured
- **THEN** its appendix, machine narrative, close record and Execution Record attribute launch to the local supervisor and explain the absent scheduler work item
- **AND** missing send and usage evidence stays Unknown, and an ordinary /2 without a launched marker retains its operator-started meaning

#### Scenario: Raw-read disclosure across a rendered dossier

- **WHEN** an operator-agent dossier renders more than one page and has a declared provider
- **THEN** the run record and human appendix state that the authoring session read the raw clone unscreened and a secret in it may have reached that declared provider
- **AND** every rendered page's machine form carries that disclosure, including pages that show no author-written claims
- **AND** the wording states the risk without identifying a secret or claiming an actual secret transmission

#### Scenario: Raw-read disclosure when there is no site

- **WHEN** an operator-agent run is recorded and stops without rendering a page
- **THEN** the run record still carries the unscreened raw-clone and declared-provider risk disclosure
- **AND** if the run stopped before author handoff it records that the authoring session was not reached, and if handoff cannot be established it records Unknown, with neither case claiming that an actual read occurred
- **AND** a /2 with no companion preserves its bytes on inspection, while absence, a mismatched run identity or a mismatched provider refuses a new handoff or site render and gives a restart explanation

#### Scenario: Run files read under their bounds

- **WHEN** a FIFO, a symbolic link to `/dev/zero`, a directory, a regular file one byte past its bound, or a file grown past its bound after its size was taken stands at a run's `run.json`, `steps.jsonl`, `credential-breaches.jsonl`, credential list, `execution-choice.json` or `record.json`
- **THEN** no reader of it blocks, reads more than one byte past the file's bound, or takes it for a file it read
- **AND** each reader gives the outcome it gives for a file it cannot read, naming `not a regular file` or `larger than <bound> bytes` where it named an error code
- **AND** a regular file exactly at its bound is read as before

#### Scenario: Run record past its bound

- **WHEN** a run's `run.json` takes 65,537 bytes
- **THEN** each step's reverification refuses with `record-invalid` and `<run> holds no readable run.json (larger than 65536 bytes)`
- **AND** the URL supervisor reads no repair-cycle limit from it, and the reading ledger of another run of the same state root counts it among `unreadableRuns`

#### Scenario: Breach log that cannot be read is not recorded as none

- **WHEN** a FIFO, a directory or a file of 16,777,217 bytes stands at a run's `credential-breaches.jsonl` or `steps.jsonl` when it closes
- **THEN** the close record's `credential.breaches` holds one Unknown entry whose `why` is `credential-breaches.jsonl cannot be read (not a regular file)` or `credential-breaches.jsonl cannot be read (larger than 16777216 bytes)`, and its `steps` member is Unknown with `steps.jsonl cannot be read (...)` in the same form
- **AND** only a log absent from the run directory is recorded as holding no breaches or no steps

#### Scenario: Verify gives each claim one of six outcomes

- **WHEN** `verify` checks a text whose claims carry a quotation found in the file and lines they name, a resolving reference with no quotation, a reference to no file, a quotation found in no file the claim names, no reference at all, and a reference to a path the screen excludes
- **THEN** the claims are `quotation-verified`, `reference-unverified`, `path-missing`, `quotation-not-found`, `unanchored` and `withheld` respectively, and the tally counts one of each with every outcome present

#### Scenario: Verify never reads or names a withheld path

- **WHEN** a text names a path the path screen excludes, a path a secret detector matches, a detector-matching path no blob has, and a claim quoting a span found in none of its resolving files while it also names an excluded path
- **THEN** no excluded body is read, the first, second and fourth claims are `withheld`, the third is `path-missing`, and neither detector-matched path is named in the report or in the annotated copy's added text

#### Scenario: Verify's quotation check is check's

- **WHEN** one letter or digit of a verified quotation is replaced by a different letter or digit
- **THEN** the claim becomes `quotation-not-found`, as the same span quoted in a draft's claim block citing the same lines draws a quotation finding from `check`

#### Scenario: Verify writes nothing into a run

- **WHEN** `verify` is given an `--out` inside the run directory, an existing `--out`, or a run whose pinned revision no longer re-verifies
- **THEN** it refuses with exit status 1, and the run directory's files are unchanged

#### Scenario: The run record names the question file

- **WHEN** `init` records a run, and a stored record written before version 2.27 is read
- **THEN** the new record carries `questionFile` with the format `polaris-question-file/1`, the version and the SHA-256 of the question file's bytes, and the earlier record is read with its question file Unknown, its bytes unchanged
- **AND** a `questionFile` with another format, a malformed digest, a non-integer or below-one version, an extra member, or a value that is not an object refuses the read
- **AND** a question file whose depth list holds 9 or 21 items or whose task list holds 4 or 6 is refused, and a subject with a list not written binds no comparison

#### Scenario: Synthetic hold-out checks cover selected packets and supervised mounts

- **WHEN** the fixture brief, inventory brief, fidelity criteria, provider reader-questions file, discovery questions and public question file are built with artificial evaluator keys, and again with an artificial graded question or fact planted plainly or JSON-escaped
- **THEN** no unplanted packet holds any eight consecutive words of a frozen held-out question, required fact, depth item or task (both texts lower-cased, every run of characters other than letters and digits folded to one space, JSON string escapes undone; a paraphrase is outside the predicate), and each planted packet is reported by role, packet and needle identity without repeating the text
- **AND** the author, inventory, fidelity and design fixture views each expose the public checkout, leave a sibling evaluator key outside their mounts and expose a key placed under the checkout in the negative control

#### Scenario: Scripted answers round-trip with their frozen comparison run

- **WHEN** a scripted reader answers four frozen fixture questions and the evaluator reopens the answer companion
- **THEN** the bounded companion yields the ordered answers and binds the same run, repository, pinned commit, question file, graded key, session and script, with the answers labelled Inferred
- **AND** an earlier run without the companion retains Unknown and its original bytes

#### Scenario: The scripted grader receives only the blind fact projection

- **WHEN** the evaluator grades fixture answers with all required facts, a proper subset, an unmatched fact and a cannot-answer row, with distinct arm and rendered chrome canaries
- **THEN** the captured grader packet carries only ordered question positions, answer/refusal state and question-local integer equality tokens for the answer and key, with no arm name, chrome, answer text, prompt, path or session identity
- **AND** changing only arm or chrome labels outside the answer facts leaves the packet byte-identical; replacing one unknown inline cue with another unknown inline cue also leaves the packet byte-identical and the row wrong
- **AND** the resulting rows report right, partial, wrong and refused respectively, their literal matched and required counts and their Inferred label, bound to the reopened companion and frozen key digests

#### Scenario: The scripted benchmark refuses invalid custody or a changed binding

- **WHEN** the key or stored answer changes after its evaluator receipt, a frozen list is missing, the grader key counts disagree, an actual fixture role view is omitted, a planned role mount overlaps the evaluator companion or key, a link or special file is substituted, a key, answer or grade file crosses its stated byte ceiling or answer or key content cannot pass screening
- **THEN** the dependent step refuses or reports Unknown with a closed reason, without publishing a grade, overwriting a previous answer or grade, or reproducing withheld text
- **AND** an unchecked change to an author-facing packet, operator run file or rendered provider byte falsifies this case

#### Scenario: A close record carries bounded step-derived measures

- **WHEN** an ordinary synthetic close reads a complete valid step log with a baseline, repeated draft revisions, passed inventory and render rows, and captures its existing close instant before appending the current close step
- **THEN** the Execution Record gives the literal Inferred intervals and distinct draft and inventory revision counts from that log, including elapsed to the captured close instant
- **AND** the existing steps, stored usage and provider disclosures retain their meaning, and no stored body or extra step fields enter the measures

#### Scenario: Both close projections use the same bounded snapshot

- **WHEN** the regular step-log file is replaced during close after the bounded read used for its step view
- **THEN** the existing steps and the step measures both describe the first retained bytes
- **AND** no late row or derived number from a separate read alters either projection

#### Scenario: Missing or refused observations remain Unknown

- **WHEN** an earlier log is absent, empty, refused, malformed inside the retained prefix or has one nonempty line beyond 10,000, or the complete usable prefix lacks the ending observation for a stage
- **THEN** the new projection gives the corresponding fixed Unknown state for the whole unusable log or that individual measure
- **AND** it preserves the existing step view and never converts a missing measurement into zero
- **WHEN** the encoded close record reaches its inclusive byte ceiling
- **THEN** it preserves existing readable members including the operator declaration, uses compact JSON as needed and gives the full measures or the fixed capacity Unknown as space permits
- **AND** the first byte beyond the bound for the capacity-limited record gives a typed write refusal and creates no new close record

#### Scenario: Review rounds pair only within the observed kind and order

- **WHEN** two fidelity prompts, one design prompt, an await and only one later fidelity validation occur in physical log order
- **THEN** the second fidelity opener pairs once with the validation, the first is unfinished and design remains unfinished without a paired duration
- **AND** refusing a check cannot complete a round, replaying a prompt identity makes that kind Unknown, and a reversed pair cannot supply an elapsed sum

#### Scenario: A launched run's session usage is read from its transcripts

- **WHEN** a launched run's four homes hold transcripts with literal token counts, one response written over two lines, a synthetic notice, a subagent transcript and an unterminated last line
- **THEN** close's `sessionUsage` gives each role's literal sums, response count and span and the literal run total, all Inferred, with money Unknown
- **AND** no transcript text, identifier or instant enters the record, and the step measures' tool-owned usage stays Unknown

#### Scenario: An unreadable session is Unknown, never zero

- **WHEN** one role's home is absent, holds a link, a malformed line or a response without identity or usage, or a response gives no count for one token kind
- **THEN** that row, or that kind, is Unknown with its fixed reason, and every run total figure resting on it is Unknown
- **AND** a run the operator started is Unknown as a whole, whatever homes lie beside it

#### Scenario: One cost line on the review page

- **WHEN** a run is rendered and closed
- **THEN** the review page's review-status region carries the cost line and no other page carries it
- **AND** status gives the closed record's cost line, `not recorded` for a record closed before version 2.45, and before close the line read then

#### Scenario: Ordinary close keeps one bounded cost-ledger row

- **WHEN** ordinary close receives synthetic retained step measures and a valid retained session count, or a fixture with an unavailable measurement, and completes its exclusive Execution Record write
- **THEN** the one Execution Record contains one `costLedger` row keyed by the recorded run and close instant with the literal numeric projections and scoped Unknown reasons, including an Inferred zero from a counted zero
- **AND** a repeated or losing concurrent close leaves the winning record intact, without writing another ledger artifact
- **AND** the row carries no transcript text, session identity, home path or other instant, and the existing provider render output retains its established bytes

#### Scenario: Ledger row follows the close-record capacity decision

- **WHEN** the existing bounds permit only the encoding with capacity-Unknown step measures and the ledger row
- **THEN** the one stored row gives Unknown elapsed time and paired rounds and continues to use the retained session usage
- **AND** if the capacity-reduced record plus the row cannot fit, close refuses without creating a record

#### Scenario: Offline ledger checks persisted rows and reads prior records

- **WHEN** the offline ledger receives explicit bounded closed records, including a prior record without a stored row and a new record with the equivalent projection
- **THEN** it emits one row per run ID using the same numeric and Unknown rules
- **AND** recursively changing object member order leaves the report identical, and a structurally invalid shared step basis yields three Unknown measurements even if the individual stored values are zero
- **AND** corrupting a stored row or supplying conflicting projections for one run ID refuses without emitting a ledger report or echoing the disputed values

Form: event-response.

- **Case:** Controlled public/private/unstated fixture repositories and bounded configurations, with absent legacy records; independently mutate one object, pin, provider, policy, record field or class at a time. Include regular, symlink and writerless-FIFO policy entries; invalid UTF-8, over-bound JSON/bytes and dirty policy; a policy-byte change versus an unrelated commit with identical bytes; composite origin/class loss; whole versus removed-span versus surviving-span support; provider withdrawal and missing-provider fallback; primary/secondary/aggregate reason and envelope conditional branches. For published change status, vary candidate stamps, missing adoption, actual default-branch commit/row/tag and later semantic edits independently; include an adopted A, later adopted B, and B veto/revert with B history retained, plus a reverted sole adoption, a mismatched record and no predecessor; compare status/adopter/record links with literal expected outcomes without creating a per-repository admission gate. Include a no-site refusal before author handoff, an unconfirmed operator-started handoff, a valid historical /2, an invalid disclosure companion, generated pages and a launched run whose provider traffic is uncaptured. Since version 2.18, put a FIFO, a symbolic link to a device, a directory, a file one byte past its bound and a file grown after its size was taken at each run file this requirement bounds, and a regular file exactly at each bound.
- **Observable:** Command reports, state-file byte differences, process/network capture, rendered pages and machine disclosures. For D11, read the run record of a run that produced no site as well as the appendix and machine form of every page in a multi-page run, and compare declared CLI launch with the uncaptured provider-traffic disclosure. For version 2.18, each reader's outcome and words and the number of bytes it read from each path.
- **Oracle:** Literal expected pins, refusal codes and redacted/withheld outcomes prepared independently from fixture bytes; independently recompute object identifiers and compare retained legacy files. Use literal expected policy bindings/bounds and child-process timeout capture; independently prepared composite origins, exclusion tuples/counts, Unknown reasons/routes, withdrawal labels, report-fact ceilings and change-status/adopter/adoption-record bindings, independently literal expected predecessor-effective versus Unknown/no-effective-applicability results after veto/revert; do not import policy capture or rendering helpers. Independently enumerate every render output. Use fixture literals for the declared-provider risk wording, handoff status, binding refusal and mode-specific launch disclosure. For version 2.18, the outcomes and words fixed from the stated bounds before the readers run, and the bytes read counted at the descriptor.
- **Oracle independence:** Expectations and the byte/process capture do not import admission, screening or serialization helpers from the implementation.
- **Falsifier:** A retired gate is called, a retired-record terminal question or unauthorized governance write occurs, invalid content is admitted, a private exclusion leaks metadata, a changed packet reuses a verdict, or a stored declaration is presented as observed transmission; a special policy file blocks, invalid policy bytes enter use, unchanged policy bytes are refused only for a different commit, a composite launders origin/class, surviving support is blanket-degraded, a withdrawal is hidden, a reason is invented, or an editorial draft becomes evidence/green; a candidate stamp or unadopted N/A maps as effective, or change-adoption status is mistaken for a per-repository admission prerequisite; a vetoed B stays effective, a reverted sole record still honors an N/A, or the effective predecessor/absence and retained veto provenance are hidden. A recorded run, appendix or generated machine page lacks the risk disclosure, a refusal before handoff claims a read, a historical read rewrites state, or a Syzygy transmission bypasses screening under 025. Since version 2.18, this is also falsified if a reader of a run file this requirement bounds blocks on a FIFO, reads more than one byte past the file's bound, or takes a file that is not a regular file or is past its bound for one it read, or close records a breach log or step log that stands at its path but cannot be read as holding no breaches or no steps.
- **Case, oracle and falsifier (verify):** A fixture tree and screen with one claim per outcome, a withheld and a detector-matched path, and `--out` targets inside, beside and linked into a run; literal outcomes and tallies written before the run, never imported from the implementation; falsified by a claim whose outcome differs from its literal, a withheld body read, a detector-matched path named, or a file written into a run.
- **Case, oracle and falsifier (question file):** A run record written by `init` and one with the member removed or malformed; a fixture packet per authoring role, unplanted and with a held-out needle planted. The oracle is a digest computed from the question file's JSON copy and accept or refuse per case (one refusal text for every malformed binding: `run.json questionFile must carry exactly the polaris-question-file/1 format, a version and a SHA-256`); the falsifier is a record without the digest after this version, a refused earlier record, a planted needle that is not reported, an unplanted packet reported as carrying held-out text, a finding that repeats held-out text, admitting a checkout-relative reference or incorrect key digest/count, or failing to distinguish a mounted key from custody outside the view.

- **Case, oracle and falsifier (scripted benchmark grading):** A held-out fixture file and private synthetic key bind four scripted answer outcomes, verified from a reopened companion. The oracle is a literal per-question outcome and denominator, independent SHA-256 computations on captured bytes and a closed packet equality check with planted arm, chrome, session and key-prompt canaries, swapped outer labels and substituted unknown inline cues. Write, read or grade refusal is checked independently for changed key, record bytes against their pre-change evaluator receipt, omitted or overlapping actual role mount, path, screening or each inclusive byte ceiling and its first over-limit byte. A changed provider golden or author-facing packet, a leaked canary or a false grade falsifies the case.

- **Case, oracle and falsifier (close step measures):** Use synthetic step logs with literal times and numbers fixed before running the ordinary close path. Compare the exact two projections after a file replacement and independently vary a duplicate revision, absent phase, malformed row, retained-cap excess, refused log, repeated prompt, await, opposite reviewer kind, unused validator and backward time. Check that a historic record stays readable and a synthetic provider golden stays byte-identical. Independently prepare the actual close record at its inclusive UTF-8 byte ceiling with full measures and with the fixed capacity Unknown. Verify the existing status reader reports the same operator declaration in both records. Then add one UTF-8 byte to the latter fixture and require a typed refusal without a new file. A late replacement leaks into a projection, an inferred count becomes Observed, a missing phase becomes zero, a single review check closes multiple prompts, a provider or session claim appears without an owned receipt, or a successful close record cannot be read by status falsifies the case.

- **Case, oracle and falsifier (session usage):** Synthetic agent homes whose transcripts carry token counts and instants fixed as literals before the run, with a launched marker and without one, through the ordinary close, status and render paths, and a canary string in every transcript body. The oracle is the literal per-role and total figures and the exact cost line. Falsified by a figure that differs from its literal, a response counted once per line, a synthetic notice counted, an unreadable role or kind giving zero or a total, the canary or an instant in the record or a page, the cost line on a page other than the review page, or a link followed.

- **Case, oracle and falsifier (ordinary-close cost ledger):** Use independent fixture literals for the full ledger row and every quantity or Unknown reason, including a zero review count and recorded role counts. Check the ordinary close record and the unchanged provider golden. Repeat the close and simulate a winning concurrent write. Count the inclusive UTF-8 write bound and its first over-limit byte independently. Supply an earlier record and an equivalent persisted row to the offline ledger, then reorder a row, replace one value with a canary string and submit conflicting same-run inputs. A second write, a different number or label, a transcript field or canary emitted, stale counts from omitted measures, a changed provider byte, a failed legacy read or any report after inconsistent input falsifies the applicable case.

```yaml
warrants:
  primary: SEC-5
  doctrine: [SEC-1, SEC-2, SEC-3, SEC-5, VIS-1, VIS-2, VIS-4, VIS-7, VIS-5]
  contracts: [RFC5-25, RFC4-21, RFC5-15, RFC5-16, RFC2-24, RFC3-16, RFC4-2, RFC4-19, RFC5-12, RFC7-20, RFC7-33, RFC7-34, RFC2-23, RFC5-14, RFC5-17, RFC1-3, RFC3-7, RFC5-13, RFC5-1, RFC5-2, RFC5-3, RFC5-5, RFC5-6, RFC5-7, RFC3-2, RFC3-15, RFC3-16(a), RFC3-16(b), RFC3-16(d)]
  policies: [CC-SPEC-2, CC-SPEC-4, CC-SPEC-3, CC-REV-2, CC-SPEC-8, CC-SPEC-10]
  decisions: [POLARIS-DOSSIER-LOCAL-AGENT-MODE-2026-10-05, POLARIS-DOSSIER-LOCAL-AGENT-RULINGS-2026-10-05, POLARIS-DOSSIER-LOCAL-AGENT-SCOPE-REVIEW-SIGNOFF-2026-10-05, POLARIS-DOSSIER-LOCAL-AGENT-REVIEW-1-RULINGS-2026-10-05, POLARIS-DOSSIER-LOCAL-AGENT-RECORDS-2026-10-05, GOVERNANCE-SIMPLIFICATION-D10]
  topology: []
  parent_requirements: [REQ-polaris-generation-001, REQ-polaris-generation-003, REQ-polaris-generation-004, REQ-polaris-generation-005, REQ-polaris-generation-017, REQ-polaris-generation-018, REQ-polaris-generation-020, REQ-polaris-generation-021, REQ-polaris-generation-022, REQ-polaris-generation-025, REQ-polaris-generation-048]
```
