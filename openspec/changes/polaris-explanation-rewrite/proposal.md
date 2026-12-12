# Polaris explanation rewrite

**Candidate direction. It binds nothing until an agent adoption row adopts a
specification written from it.** It follows
[the owner's direction of 2026-12-07](../../../.syzygy/governance/decisions/OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07.md).
The first-generation specifications are archived under
`openspec/changes/archive/polaris-v1/` and the code at the tag
`polaris-v1-final`; neither is an input a reader of this page needs.

## What Polaris is

Polaris is an evidence-linked visual explanation of one project at one
pinned commit. A reader opens one place and comes away able to say what the
project is for, how its central mechanisms work, what changes under a
different condition, and where each of those statements comes from.

The unit of progress is a mental model the reader can use. A rendered site,
a passed checklist, a higher score from a reviewing agent and a pipeline
that exited cleanly are four different observations, and none of them is
that model.

This serves VIS-1 as written: truth first, comprehension second, and breadth
and fidelity of presentation fourth. In practice: simplify how a thing is
drawn before dropping a drawing the mechanism needs.
[VIS-1](../../../.syzygy/governance/doctrine/vision.md#non-negotiable-rules)

## The baseline it starts from

One capable agent session, given a repository and a general visualization
skill, already produces a readable, illustrated, static explanatory site.
That is the baseline. The first generation spent fourteen to nineteen times
the counted tokens of a plain session on the one frozen comparison it has
and did not win comprehension there.
[Inferred: one model graded one question set; record in
`docs/evidence/syzygy-5dhm-143/redis-calibration/calibration-result.json`]

So the rewrite does not rebuild a pipeline and then try to make it thin. It
takes the baseline as given and adds only what the baseline cannot supply:

| Addition | Why a plain session cannot give it |
|---|---|
| A pinned commit and a recorded admitted source set | A chat answer names no revision and no exclusions |
| Secret screening, fail closed, on everything Syzygy sends, keeps or renders | SEC-5; a skill does not screen its own output |
| Evidence routes that resolve, and quotations that match | A plausible path is not a checked one |
| The three states kept apart: declared intent, observed implementation, work | A code summary silently becomes "the intent" |
| Unknown shown as Unknown, where the reader would otherwise infer | VIS-2 |
| A bounded, measured repair loop over the rendered result | One draw of one draft is luck |
| Regeneration at a new commit without stale certification | An old review does not describe new bytes |

Each addition has to earn its place by a reader benefit somebody observed.
One that cannot show a benefit is removed, not tuned.

## What a reader gets

- **Orient.** The opening states the supported purpose, or says plainly that
  the project declares none. A caveat that changes the opening's meaning is
  in the opening.
- **Understand.** One representative journey from input to outcome, then the
  branches and limits without which that journey misleads. Mechanisms are
  chosen because they explain the main outcome, a consequential change of
  state or responsibility, or the limit of a promise; never because they are
  easy to draw.
- **Investigate.** Every consequential claim, arrow, condition and
  transition has a route to its source at the place the reader meets it.
- **Change and steer.** For a governed project the reader can tell a promise
  from its contract, its observed implementation and the work under way, see
  where they disagree, and reach the owning artifact. The explanation adopts
  nothing and dispatches nothing.

Prose and figures are composed together from the first draft. A figure's
nodes, edges, labels, grouping and timing are claims, held to the same
evidence as sentences. Every figure has a text equivalent that keeps its
entities, order, conditions and outcomes. A relationship the account
explains, that a diagram would explain better, and that the admitted source
supports, has a figure; a missing one is a defect that a good-looking page
cannot offset.

## How one explanation is produced

Four roles, not four services. The first implementation is a small local
runner over files and a few subprocess calls.

1. **Prepare.** Pin the source, apply screening, record what was admitted
   and what was excluded.
2. **Author.** One session composes pages, figures and evidence references.
   It owns narrative and visual design inside a safe static publication
   contract. No schema of record sits between the author and the page.
3. **Publish and check.** A thin adapter renders the authored pages into a
   trusted shell without changing what they claim, and runs the mechanical
   checks: references resolve, quotations match, output is inert, links and
   fragments work.
4. **Assess the draft.** One fresh evaluator reads the rendered
   result against fixed reader tasks and a compact design profile, records
   which required relationships are covered, and names at most three
   repairs. By default the reader gets this first assessed draft and the
   operator can see its gaps in the record. When the operator selects a
   recipe that allows repairs, the controller compares each revision to
   the kept candidate. In either case it records why it stopped.

The loop is bounded: at most two repair rounds, at most one targeted
escalation, a budget set before the run. "Stopped because the budget ran
out" is a correct outcome with its gaps named, never a claim of completion.
A score never turns a failed evidence check green, and an inspection that
did not run is Unknown, not a pass.

## How we find out whether it works

- The first comparison branches one initial draft into an unrepaired copy
  and a looped copy. That isolates what the loop buys.
- Reader value is measured by a fresh reader on the rendered site, against a
  key prepared from the source and hidden from author and coach.
- Cost is counted per usable artifact, failed and abandoned attempts
  included. Zero usable artifacts is reported as zero, not left out.
- A cheaper artifact of comparable usefulness is a good result. Strict
  superiority on every measure is not required.

## What is deliberately not here

- No inventory session, fidelity-review session or design-review session as
  standing stages. A specialist review is an escalation for one named
  question.
- No computed reference pages, run-report pages or draft schema versions.
- No generated script, simulation runtime or 3D scene. Orrery's spatial
  mandate is separate and unchanged.
- No reuse of first-generation code by default. A piece is recovered from
  the tag only when a task of the new specification's `tasks.md` names
  it.
- No new provider egress, no exposure beyond the tailnet, no change to
  SEC-5 or to the D11 disclosure. Version 0.2.0 gives no session the
  unscreened clone: the author and the coach read the admitted set only.
  Whether an author session may ever read raw source under the D11
  exception is the owner's question, and a run that had such a read
  would disclose it. (This sentence said until 2026-12-08 that raw reads
  "remain the disclosed exception, on every run"; that presupposed the
  owner's answer and is withdrawn.) *Since 2026-12-09 (0.2.10, A-475;
  amended at 0.2.11, A-477, for safe in-tree tracked symbolic links),
  after the owner's answer: an author attempt reads the pinned commit's
  tracked files unscreened, and every run that gives that read discloses
  it; the coach still reads the admitted set only (`design.md`, "The
  author's view").*

[Design](design.md) sets the boundaries the specification will be written
against and lists what is still open.
