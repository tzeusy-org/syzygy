# Syzygy Work Ontology v0.2 • proposal for Trajectory

**[Inferred] Candidate profile for discussion and fixture validation.**
The [study](../CONTRACT.md) still accepts profile 1. The [product direction](../../../.syzygy/governance/decisions/TRAJECTORY-DIRECTION.md)
and [exploratory work surface](../../../openspec/changes/trajectory-work-surface/proposal.md)
motivate this experiment. It grants no implementation, scheduling or source access authority.

**What could put self-service activation at risk?** In [the second capture](after.ttl),
account provisioning is planned to finish May 18. Launch depends on it and
targets May 15. Launch is required for activation. Show that path and its
three-calendar-day plan conflict. Address verification is a candidate for
the same goal. Its delay establishes no required-path conflict.

```mermaid
flowchart LR
  A["Provision accounts · May 18"] -->|blocks| B["Launch · May 15"]
  B -->|required for| C["Self-service activation"]
  D["Verify addresses"] -. candidate .-> C
  style A fill:#ffedd5,stroke:#c2410c,color:#431407
  style B fill:#fee2e2,stroke:#b91c1c,color:#450a0a
  style C fill:#ccfbf1,stroke:#0f766e,color:#042f2e
```

## Division of responsibility

- Producers offer screened RDF and identify the namespace that issues each
  key. They declare the meaning of local links and states. Trajectory needs
  no Jira, Linear or Beads reader.
- Ontological owns key derivation, key bindings and support for assertions.
  The capture activity uses its core provenance terms for source and revision.
  The producer of a portfolio can differ from each issuer.
- Syzygy owns the [domain vocabulary](vocabulary.ttl), [shapes](shapes.ttl)
  and proposed [key rules](rules.json). Trajectory computes paths and views
  from admitted observations in a selected capture and context.

[Observed] Jira distinguishes [internal IDs and movable keys](https://support.atlassian.com/jira/kb/how-to-get-issue-id-from-the-jira-user-interface/).
[Linear moves](https://linear.app/docs/creating-issues) can change the visible
identifier and state. [GitLab](https://docs.gitlab.com/api/rest/#id-vs-iid)
scopes local numbers. [GitHub](https://docs.github.com/en/issues/planning-and-tracking-with-projects/automating-your-project/using-the-api-to-manage-projects)
distinguishes project items from content. [Asana](https://developers.asana.com/reference/tasks)
allows several project memberships. [Linear](https://linear.app/docs/project-dependencies)
and [Azure](https://learn.microsoft.com/en-us/azure/devops/boards/plans/track-dependencies?view=azure-devops-2022)
illustrate why a link needs timing semantics before it can identify a plan conflict.

## Keys and cardinality

**[Inferred] Join on the resolved entity IRI.** Source graph subjects are
local handles during admission. Resolve them and their references together
before joining, filtering, persisting selections or applying scenarios.
A captured display key is a searchable alias, including when ambiguous.

| Record | Unique tuple in this proposal | Multiplicity and lifetime |
|---|---|---|
| WorkItem | issuer IRI, nativeKind, nativeId | One of each. Kind is the durable ID family, e.g. issue. Changing bug to story preserves it. |
| Project, Actor, Outcome, Milestone | issuer IRI, nativeId under separate class rules | One pair per entity. Separate issuer namespaces for overlapping ID spaces. |
| Snapshot | capture IRI | One per input graph, one UTC instant, scope, coverage and generating activity. One source identity and revision per activity. |
| Membership | snapshot, work, project, role IRI | Zero or more placements. Role distinguishes placements only when the producer guarantees uniqueness. |
| Observation | snapshot, subject, context | One label, optional display key, status, phase, priority, calendar, planned finish, target start and criterion. Each optional scalar occurs at most once. |
| Assignment | observation, role predicate, actor | Zero or more owners, assignees and reviewers independently. A team can be an actor. |
| Facet | observation, predicate, value IRI | Zero or more tags. Scope option IRIs to their field and workflow. |
| Relation | snapshot, context, from, kind, to, timing or absent | Set semantics. One claim per tuple. Preserve independent support. |

The first two rows describe historical Ontological key rules. The remaining
tuples are capture constraints. The containing snapshot scopes membership
even though it has no explicit snapshot predicate. Reject ambiguous repeat
placements until a membership-ID extension is defined. Each observation
uses the capture scope or a membership of its subject as context. Board
status stays on the placement. Never reconcile concurrent statuses by
choosing the latest. A workflow phase is optional. Cancelled does not imply
completed. Missing values stay Unknown.

### Key resolution

[Observed] Ontological cc3ff46 defines rule arity, prefix and derivation in
the bundle specification and key scope in REQ-entity-resolution-001.
The notes mapping pairs a vault with its note ID. Its bundle supplies
historical and active rules. The [study bridge](../store/bridge.rs) stores
supported triples in separate images.

[Inferred] Use the rules array as a fragment for a future pinned bundle.
Use an IRI term for issuer and exactly preserved xsd:string literals for
remaining terms. No trimming, case folding, numeric coercion or delimiter
concatenation. Require nonempty opaque identifiers. Compare exact keys,
with no fuzzy matching. Keep the rule and prefix stable across releases.
[Three test vectors](vectors.json) give expected entity IRIs for the
bundle's SHA-256 derivation over RFC 8785 canonical key and rule objects.

1. Check scope and issuer authority before admission. A graph cannot
   grant itself authority over a namespace. Screen decoded terms including
   IRIs with the existing detector. Keep existing limits until measured.
2. Resolve one typed key under the rule for each durable entity. Reject
   contradictory bindings or ambiguous handles atomically. A replacement,
   mirror or duplicate link alone cannot merge identities.
3. Compare [before](before.ttl) and [after](after.ttl). The first issuer's
   0042 changes display key from ENG-7 to OPS-19 and changes local RDF
   handle. Keep one identity. The second issuer's 0042 also displays OPS-19.
   Return two choices with issuer labels. Count two distinct work items
   even though the first has two board placements.
4. Reject reused capture IRIs with different validated RDF content.
   Replaying the same capture is idempotent. A partial omission never
   withdraws support. An explicit withdrawal affects that source alone.
   Preserve evidence for conflicting claims.
5. Where persistence is unavailable, a producer may mint a capture-local
   issuer scoped to the snapshot with unique opaque IDs within it.
   Mark that issuer by using the snapshot IRI itself. Forbid continuity
   claims for those keys. For recycled native IDs require a stable
   generation namespace or fall back to capture-local scope.

## Forward computations

[Inferred] Evaluate each path in one snapshot and one compatible context.
Never union snapshots to find a path. A structural edge survives completion.
Compute constraints from the complete offered slice before display filters.

| Relation | Direction and permitted inference |
|---|---|
| Requires | Dependent to prerequisite, each a work item or milestone. Reverse for impact traversal. Count a completed prerequisite as satisfied only with applicable completion evidence. |
| RequiredFor | Work item or milestone to outcome. Necessary, individually insufficient. |
| ContributesTo, Candidate | Work item or milestone to outcome. Declared contribution and inferred possibility respectively. Neither establishes necessity. |
| PartOf | Child to container. Keep hierarchy out of prerequisite traversal. |
| RelatesTo, Duplicates, Supersedes, Mitigates | Association, duplicate report, replacement and risk treatment. No automatic blocking, identity merge or substitution. |

[The reference query](exposure.rq) finds the direct work → milestone →
outcome case. FinishBeforeStart uses day boundaries with same-day handoff
allowed. Report a conflict only when planned finish exceeds target start.
Compare local YYYY-MM-DD dates only when both observations declare the same calendar IRI. Each IRI identifies one civil calendar and day boundary. Count calendar days including weekends. A missing
date, incompatible calendar or unspecified timing leaves exposure by date
Unknown. A planned conflict is neither an observed delay nor a forecast.

For transitive impact, visit each resolved node once per traversal, retain
a witness path per affected outcome and flag cycles. Count distinct affected
entities, even with several paths. A partial capture can establish a
positive witness. Absence of a witness cannot establish readiness.
Complete covers only the declared scope. Scenario edits overlay the same
capture, preserve remaining constraints and never change recorded claims.

## Validation boundaries and next experiments

[Observed] The shapes exercise local cardinalities, vocabulary choices,
duplicate work keys, observation collisions, membership agreement and
timing restrictions. They use SHACL Core plus SPARQL constraints.
The Turtle examples are synthetic fixtures. The query runs outside the
engine. No production wire format or Ontological SHACL support is assumed.

[Inferred] Admission also needs a closed set of typed subjects, one capture
and one activity, endpoint class and reference checks, coverage, tuple
uniqueness, screening, budgets, issuer authorization and cross-capture
binding checks. Reject dangling entity references. Option and role IRIs are
opaque. Do not dereference them. The shapes alone cannot admit a graph.

1. Exercise key claims, replay, conflict rollback and independent support
   withdrawal against one persistent Ontological index across two captures.
2. Keep profile 1 readable. Map its local IDs to display aliases, keep
   original work IRIs where continuity is established, preserve snapshot
   isolation for anonymous owners and retain the structural blocked count.
3. Add explicit external references, per-relation coverage, alternative
   prerequisites, typed custom field definitions and independent date
   kinds in separate experiments. Assess initiatives and iterations as
   planning containers. Measure graph expansion before revising budgets.
4. Promote only after the two historical slices, Orchard and these fixtures
   agree on stable selection, filtered paths and unknown evidence.

Run the [fixture checks](check.py) from this directory with Python 3.12,
RDFLib 7.6.0 and pySHACL 0.40.2 in a disposable environment. They read only
the bundled examples. They are independent of the live atlas build.

[Observed] The [independent review](REVIEW-RAW.md) returned REVISE on
`8e932c032`. The subsequent fixture, shapes and query now carry the calendar
condition. Removing either declaration or changing one identifier suppresses
the conflict witness. The absence of a query row alone cannot distinguish
a compatible schedule from missing evidence.
