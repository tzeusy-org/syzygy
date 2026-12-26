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

**Where to look:** the project's issue tracker, open pull requests, plan and
roadmap documents, then commit history for what changed. With no tracker, plans
and commits still give a page. Say what it is missing.

**Which work to show.** All open items, meaning every item the tracker does not
count as closed, plus those closed in the 30 days before the capture. If that is too many to read, prefer items that are active or block
others, and record the rule and the total under `coverage`.

| Fact | Meaning |
|---|---|
| `state` | One of the states below, or `unknown` |
| `trackerState` | The tracker's own word |
| `reason` | Why the work exists, in one sentence from the item |
| `waitsOn` | A person, decision or event outside the tracker that it waits for, if the source names one |
| `opened`, `changed`, `closed` | Dates the source gives |
| `inRevision` | `yes` if its merged commits are ancestors of the pinned revision, `no` if they are not, `none yet` if it has no merged change, `unknown` if the item names no commit or pull request |
| `cost` | Only from a usage or time record, otherwise `unknown` |
| `verified` | Evidence that the result met its goal, otherwise `unknown` |

| State | Use when |
|---|---|
| `proposed` | Nobody has accepted it as work |
| `planned` | Accepted, but something it needs is undecided or not started |
| `ready` | Accepted, and nothing recorded stands in its way |
| `active` | Someone has taken it |
| `blocked` | The tracker says so, or an item it requires is open |
| `review` | The change exists and waits for review or merge |
| `deferred` | Put off on purpose |
| `closed` | The tracker counts it as closed, for any reason |

Relation inside Trajectory: `requires`, from an item to one it waits for. Take
it from recorded links. Do not infer it from order or dates.

## Link stage

- `serves`, to a goal: the item, once finished, would bring the goal closer.
  Merely respecting a goal does not count. `observed` if the item says it is for
  that goal, otherwise `inferred`. Skip `purpose`, `limit` and retired goals.
- `touches`, to a part: `observed` if a commit or pull request for the item
  changed files there, `inferred` if the item only describes it.
- Take each `why` from the item itself. One sentence reused for every item under
  a goal is not a reason.
- For closed items, write only `observed` links. That keeps history from
  burying the work ahead.

## Page stage

**Never** label a closed or merged item "done", "complete" or "verified". Never
forecast a date or invent a priority.

1. The goals as destinations, each with the open work that serves it. A goal
   with no work stays visible.
2. The path: what requires what, with blocked items and the item that the most
   others wait for.
3. Each open item: state, reason, what it waits on, dates, whether the pinned
   code contains it, then its goals, parts and prerequisites. Closed items get
   one table row each.
4. What changed recently, and whether anything shows that it met its goal.
5. Work that serves no recorded goal.

## Provider

Check `surfaces.trajectory` in [providers.json](../../references/providers.json)
and follow the provider rules in
[site-contract.md](../../references/site-contract.md#surface-providers). Run an
`adapter` or `helper` for the stages it covers; treat a `reference` entry as a
layout and vocabulary model only, not a generator for an arbitrary project.

When reading trackers directly, use their own read-only command-line tools with
structured output. Their defaults hide items, so raise the limit and include
closed ones, then compare the number of rows with the tracker's own count. For
example:

```bash
gh issue list --state all --limit 5000 --json number,title,state,labels,createdAt,updatedAt,closedAt
bd --readonly --sandbox list --all -n 0 --flat --json
```

## Still to define

- One importer per tracker that writes this record without a model.
- Comparing possible next moves without changing the project.
- Cost and verification evidence.
