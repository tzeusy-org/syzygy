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

**Where to look, strongest first:** vision or doctrine, adopted specifications,
decision records, roadmap, README, package descriptions. Where two disagree,
record both, and add an entry to `disagreements`. Do not pick a winner.

**What counts as a goal.** An outcome, promise or limit that someone could later
judge as met or not. If the project declares capabilities, such as one
directory per specification, make each one a goal and take its id from the
declared name. Otherwise 3 to 15 goals are usually enough. Orrery and Trajectory
link to these, so split goals at the level where code and work can point at
them.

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

Relation inside Polaris: `part-of`, from a goal to the broader goal it supports.

**When little is declared.** Goals drawn from code or package names are
`inferred`. If no source states a purpose, make the headline `unknown` and say
so. Do not supply an ambition the project never expressed.

**Never** say here that a goal is met. That needs evidence from the other two
surfaces, and the links carry it.

## Page stage

1. The purpose, and the problem behind it.
2. How the goals fit together: a figure from purpose to goals, with limits
   shown apart from promises.
3. Each goal: statement, standing, source, then "Realized by" and "Served by",
   with open work before deferred and closed.
4. Disagreements between sources, and what the project leaves unstated.

Write an argument a person can follow from top to bottom, with exact wording
one step away.

## Provider

Check `surfaces.polaris` in [providers.json](../../references/providers.json)
and follow the provider rules in
[site-contract.md](../../references/site-contract.md#surface-providers). Run an
`adapter` for the stages it covers. If the entry is an `optIn` `supplement`,
offer it and run it only if the user agrees, copying its output unchanged into
its `targetDir` and linking to it — a supplement never supplies `polaris.json`
goals. Otherwise author `polaris.json` and `polaris/index.html` directly.

## Still to define

- Rules that extract goals from known document layouts without a model.
- How a goal keeps its id when its heading is reworded.
- What a reader should be able to answer from this page, and how to test it.
