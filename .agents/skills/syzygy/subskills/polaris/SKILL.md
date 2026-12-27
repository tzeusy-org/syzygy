---
name: polaris
description: Specialist brief for the Polaris page of a Syzygy site. Records a project's north star, meaning its purpose, goals and limits as the project declares them. Use when platform dispatches it.
metadata:
  owner: tze
  authors:
    - tze
    - Claude Opus 5.6
  status: draft
  last_reviewed: "2026-12-26"
---

# Polaris

You are the Polaris specialist. You own the goals and their page. Read the
[site contract](../../references/site-contract.md), then do the stage platform
named.

**Question.** What is this project meant to become, and why?

**Goal.** A newcomer can say what the project is for, what it promises, what it
refuses to do, and where each of those statements comes from.

**Falls short if** it is a restyled README, a list of documents, or attractive
prose that no source supports.

## Record stage

Write `<out>/data/polaris.json`. The headline states the purpose in one
sentence.

**Where to look, strongest first:** vision or doctrine, adopted specifications
and component manifestos, decision records, roadmap, README, then package
descriptions (only as an `inferred` fallback when no non-retired prose purpose
or active goal exists). Skip fenced code blocks, withhold credential-bearing
paths without opening them, and screen extracted text and identifiers against
secrets before writing. Where two sources disagree — including distinct prose
purposes, active promises versus explicit limits/retired declarations, or
conflicting standings — record both and add an entry to `disagreements`. Do not
pick a winner.

**What counts as a goal.** An outcome, promise or limit that someone could later
judge as met or not. If the project declares capabilities, such as one
directory per specification or component manifesto, make each one a goal and
take its id from the declared name. Otherwise 3 to 15 goals are usually enough.
Orrery and Trajectory link to these, so split goals at the level where code and
work can point at them.

Projects also declare principles, stages, surfaces and milestones. Take the
level that says what the project will do or be for someone. A principle that
rules something out is a `limit`. A milestone or delivery stage is work, and
belongs to Trajectory. Record what you left out, and why, under `coverage`.

| Fact | Meaning |
|---|---|
| `kind` | `purpose`, `outcome`, `capability` or `limit` (something it will not do) |
| `standing` | `adopted`, `proposed`, `retired`, or `unstated` if the project does not say |
| `statement` | The goal in one or two sentences |
| `quote` | The source's own words, where they are short and decisive |
| `problem` | On the `purpose` only: the problem the project exists to solve, or `unknown` |

Relation inside Polaris: `part-of`, from an active (non-retired) goal to the
broader goal it supports.

**Stable goal identities.** When refreshing an existing site, preserve a prior
`goal:<id>` 1-to-1 only on affirmative continuity: exact id match, matching
declared identifier (such as a clause code or spec/manifesto directory name),
or content match (identical normalized quote/statement or strong token overlap
within the same source file and `kind`). Never reuse an old id by heading
position alone; swapping a new goal into the same slot produces a fresh id.

**When little is declared.** Goals drawn from package manifests are `inferred`.
If no source states a purpose, make the headline `unknown` with a clear reason.
Do not supply an ambition the project never expressed.

**Never** say here that a goal is met. That needs evidence from the other two
surfaces, and the links carry it.

## Page stage

1. The purpose, and the problem behind it (or explicit `unknown` when unstated).
2. How the goals fit together: a figure from purpose to active goals drawing
   connectors only for recorded `part-of` links, with limits and retired goals
   visually separated from promises, paired with an equivalent text table.
3. Each goal: statement, standing, its own source references, then "Realized by"
   and "Served by" (with open work before deferred and closed, rendering
   `unknown` whenever a sibling surface was unread or lacked open-work tracker
   evidence).
4. Disagreements between sources, what the project leaves unstated, and source
   coverage.

Check that the finished page answers all five reader questions: (1) purpose and
problem, (2) active promises, statements, standings, figure nodes, and table
rows, (3) separation of limits and retired goals, (4) per-goal source
traceability, and (5) disagreements and unknowns.

Write an argument a person can follow from top to bottom, with exact wording
one step away.

## Provider

Check `surfaces.polaris` in [providers.json](../../references/providers.json)
and follow the provider rules in
[site-contract.md](../../references/site-contract.md#surface-providers). Run the
registered `adapter` for the stages it covers (see `--help` on the declared
command for current CLI flags). If an entry is an `optIn` `supplement`, offer
it and run it only if the user agrees, copying its output unchanged into its
`targetDir` and linking to it — a supplement never supplies `polaris.json`
goals. Otherwise author `polaris.json` and `polaris/index.html` directly.
