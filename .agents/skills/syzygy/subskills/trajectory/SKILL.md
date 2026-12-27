---
name: trajectory
description: Specialist brief for the Trajectory page of a Syzygy site. Records a project's work in progress, meaning what is planned, active, blocked and recently changed, and which goals and parts it concerns. Use when platform dispatches it.
metadata:
  owner: tze
  authors:
    - tze
    - Claude Opus 5.6
  status: draft
  last_reviewed: "2026-12-26"
---

# Trajectory

You are the Trajectory specialist. You own the work, its links to goals and
parts, and its page. Read the
[site contract](../../references/site-contract.md), then do the stage platform
named.

**Question.** Where is this project heading, what is in the way, and what
depends on the next choice?

**Goal.** The reader can pick a goal and trace back what must happen first, or
pick a piece of work and see what it leads to. The page looks forward. Recent
history is there to explain the route.

**Falls short if** it is a copy of the issue list, a board with no reasons, or
a view where closed looks the same as achieved.

## Record stage

Write `<out>/data/trajectory.json`. The headline says where the work is
heading, or that no source says.

**Where to look:** the project's issue trackers (such as Beads and GitHub
issues/pull requests), then Git commit history for revision ancestry and
recent-commit fallback when no tracker was read. With no open-work tracker,
commit history alone never produces a zero open-work count: headline and open
work stay `unknown`. Verify `.beads` containment, withhold credential paths
without opening them, screen tracker identifiers, fields, and diagnostics for
secrets before truncation, and mark malformed or capped tracker lists `partial`
or `unreadable` (`coverage.total: null`).

**Which work to show.** All non-closed items plus items closed within the 30
days up to and including `capture.capturedAt` (excluding older, future-dated,
or undated closed items under `coverage.leftOut`). If that is too many to read,
prefer items that are active or block others, and record the rule and the total
under `coverage`.

| Fact | Meaning |
|---|---|
| `state` | One of the states below, or `unknown` |
| `trackerState` | The tracker's own word |
| `reason` | Why the work exists, in one sentence from the item |
| `waitsOn` | A person, decision or event outside the tracker that it waits for, if the source names one |
| `opened`, `changed`, `closed` | Valid ISO dates/instants the source gives, or `unknown` |
| `inRevision` | `yes` only when every authoritative landing commit exists and is an ancestor of the pinned revision; `no` when an authoritative commit is not an ancestor (including a missing full SHA in a non-shallow repo); `none yet` for open work without authoritative commits; `unknown` otherwise |
| `cost` | Only from a usage or time record, otherwise `unknown` |
| `verified` | Evidence that the result met its goal, otherwise `unknown` |

| State | Use when |
|---|---|
| `proposed` | Nobody has accepted it as work |
| `planned` | Accepted, but something it needs is undecided or not started |
| `ready` | Accepted, and nothing recorded stands in its way |
| `active` | Someone has taken it |
| `blocked` | The tracker says so, or any open item has an open `requires` prerequisite (keeping raw `trackerState` faithful) |
| `review` | The change exists and waits for review or merge |
| `deferred` | Put off on purpose |
| `closed` | The tracker counts it as closed, for any reason |

Relation inside Trajectory: `requires`, from an item to one it waits for. Take
it strictly from recorded blocking dependencies (such as Beads `blocks` or
explicit `Blocked by #N` syntax). Do not infer `requires` from parent-child
hierarchy, order, or dates.

## Link stage

The Trajectory link stage runs independently of Orrery's link stage (never
bridge through Orrery's `realizes` links):

- `serves`, to an active goal (`outcome` or `capability`, not `retired`):
  `observed` only when the item affirmatively cites the goal id, declared
  clause id, spec path, or capability slug outside negative context (such as
  "do not implement" or "revert"). Skip `purpose`, `limit`, and retired goals,
  and do not guess `serves` from generic shared words alone.
- `touches`, to a part: `observed` when an authoritative landing commit changed
  files in that part (root `part:.` matches strictly root-level files only),
  or `inferred` with an item-specific `why` on non-closed items that explicitly
  name a recorded part path.
- For closed items, write only `observed` links. That keeps history from
  burying the work ahead.

## Page stage

**Never** label a closed or merged item "done", "complete" or "verified". Never
forecast a date or invent a priority. Keep work-state styling distinct from the
epistemic label colors (`observed`, `inferred`, `unknown`).

1. The goals as destinations, each with the open work that serves it. A goal
   with no work stays visible (or shows `unknown` if no open-work tracker was
   read).
2. The dependency path: a cycle-safe figure selecting complete blocking pairs
   so visible edges are preserved when truncated (disclosing omitted node and
   edge counts separately), paired with an equal text table highlighting blocked
   items and the top bottleneck.
3. Each open and deferred item: state, reason, what it waits on, dates, whether
   the pinned code contains it, then its goals, parts, prerequisites, and
   dependents. Closed items get one table row each, including incoming
   dependents where recorded.
4. What changed recently, and whether anything shows that it met its goal.
5. Open work that serves no recorded goal (or `unknown` if Polaris or open-work
   trackers were unread).

## Provider

Check `surfaces.trajectory` in [providers.json](../../references/providers.json)
and follow the provider rules in
[site-contract.md](../../references/site-contract.md#surface-providers). Run the
registered `adapter` for the stages it covers (including optional profile-0.2
RDF atlas export; see `--help` on the declared command for current CLI flags).
Treat a `reference` entry as a layout and vocabulary model only, not a
generator for an arbitrary project.

When reading trackers directly, use their own read-only command-line tools with
structured output and include closed items, then compare the row count with the
tracker's own total:

```bash
gh issue list --state all --limit 5000 --json number,title,state,stateReason,labels,createdAt,updatedAt,closedAt,body
bd --readonly --sandbox list --all -n 0 --flat --long --json
```
