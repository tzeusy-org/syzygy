# Trajectory makes the project's future legible

**Product decision · 2026-12-12 · agent adoption under VIS-4.** This
extends the [surface charter](SURFACE-DECISION-RECORD.md#2-lean-surface-charter)
for Trajectory. It defines the goal against which to judge a successor.
Implementation still requires an adopted specification.

## The decision the owner should be able to make

Which direction should I advance next, and what depends on that choice?

[Observed] The owner explained the missing experience on 2026-12-12.

> I don't like the idea of Trajectory turning into a retrospective platform; a big part of my vision is being able to see where a project is headed.

The owner endorsed the forward-looking direction and asked to ground it
in the project shape and explore specifications. The choices below are
agent interpretations of that direction. The [vision](../doctrine/vision.md)
already gives the owner the ability to steer at every level of the
vision–spec–code hierarchy. This decision changes no doctrine.

## The work surface

[Inferred] Start with a destination the project declares. Show the route
the project has actually chosen, where it ends, and which other routes
are still proposals. Let the reader start at either end.

- From a goal, follow it back to its prerequisites, decisions, queued plans
  and work. A goal survives an empty backlog. A missing plan is itself
  useful information.
- From current work, follow what depends on it and which declared outcomes
  it serves. Expose work whose purpose cannot be traced. An active task
  does not establish that its goal is getting closer.
- At a choice, compare the available proposals and their assumptions.
  Make clear which consequences follow from recorded relations and where
  the evidence runs out. Trying a choice leaves the project unchanged.
- Use execution and history to explain the route, including what changed,
  what it cost, who authorized it and what evidence survives. Keep the
  bounded day account and its visible unattributed work (RFC8-2(c), RFC8-23).

Polaris owns the meaning and adoption of intent. Trajectory owns the
drafting queue and work lifecycle experience (SDR-18). Orrery locates
the affected structure. One selection carries its identity, evaluation
and context between them. The scheduler remains authoritative after
commission. The agent deciding what to take next can query the same
reasons the owner sees. Ordinary development records supply the evidence
without a separate roadmap for the owner to maintain.

## Limits on the claim

[Observed] RFC8-8 asks what remains across “three planes, each labeled”.
RFC8-3 calls Trajectory a “rebuildable projection”. RFC6-24 says
“a proposed context never turns anything green, closes a gap, or anchors
the map.” These rules govern both the picture and the machine answer.

[Inferred] Preserve three separate questions about each statement. Who
establishes it? What evidence supports it? Which time or proposed future
does it concern? A goal can be firmly adopted while its delivery date
and eventual realization remain Unknown. Explanations may summarize
evidence. They cannot invent a dependency, priority, forecast or warrant.
A reader may deliberately take a proposal to the existing authoring and
dispatch workflows. Exploring a future never starts work.

At V0, navigate recorded relationships and expose absences. A named
work-axis proof still follows one adopted change through commission and
worker materialization. V1 owns computed gaps, reconciliation and full
propagation. Live fleet monitoring follows durable, attributed execution
telemetry (SDR-5). Streams alone confer no status.

## What changes for specification work

[Observed] The [first charter](../../../docs/launch-gate/trajectory/CHARTER.md#version-1-disposition)
stopped its version 1 under A-443, A-488 and A-489. The third comparison
favored the tools on accuracy and Trajectory on time. That result stands.

[Inferred] The successor tests whether a reader can choose and explain
a next move. Keep the original comparison as a factual regression test.
It cannot decide this new question alone. Replace automatic inheritance
of the old opening, eleven requirements and 38-plus-22 scenario budget
with an explicit decision on each predecessor and an observable reason
for each new scenario. Keep the existing POC in force until a reviewed
successor explicitly changes it. No fourth launch administration.

## Strategic atlas as the opening · 2026-12-12

[Observed] A-494 originally left the layout open. After the
[offline pilot](../../../apps/trajectory-study/README.md) under A-495,
the owner directed us to proceed with the recommendation to make the
strategic atlas primary, with the roadmap and workbench as supporting
views. This settles the product direction. The plain list also supported
the factual answers. Comparative benefit remains Unknown.

[Inferred] Start at a destination and the next unresolved choice. Keep
the destination in view as the reader moves between three questions.

- **Atlas** — Which outcomes matter, what work might serve them, and
  where does the evidence stop? Distinguish a declared link from an
  inferred association, even when both explain the same destination.
- **Roadmap** — What does the selected work depend on and what depends
  on it? Expose direct links and remaining blockers without converting
  dependency order into dates or a commitment.
- **Workbench** — What would change if we chose this path? Show exactly
  which assumptions differ from the recorded state and which constraints
  survive. Give the reader an explicit return to recorded evidence.

Keep the same selection, evaluation and context through a round trip.
Keep the text equivalent alongside the visual experience. The
[successor requirements](../../../openspec/changes/trajectory-work-surface/proposal.md)
remain candidates. This decision leaves POC-REQ-044, Commission authority,
the previous stop and the work holds intact.

## RDF input and the strategic atlas

[Observed] The owner chose an RDF contract for Trajectory, Ontological's
core vocabulary and storage, and a Syzygy domain ontology. Projects
supply observations. A new tracker should require no Trajectory importer.

[Inferred] Accept an identified graph at a named source revision. Validate
the offered facts before storage and compute from the stored graph. Keep
source identity and revision in Ontological's core provenance vocabulary.
Keep outcomes, work, facets and dependency direction in Syzygy's namespace.
A recorded dependency can connect candidates without proving that the
project approved a plan. Unknown stays visible when fields are absent.

Use available space for the work list, directed flow and inspection together.
Filter across owners, tags, status and other supplied dimensions. Keep
filtered-out prerequisites in the evidence and label their exclusion.
Scenario changes stay local. No filter or experiment writes a tracker.

This decision scopes the [study](../../../apps/trajectory-study/README.md).
The SQLite test backend exercises the storage boundary. Neither an
Ontological production backend nor a change to the POC's sources or
the successor's adoption follows from this choice.
