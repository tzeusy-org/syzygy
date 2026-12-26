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

## Deterministic extraction rules

Without calling a model, the Polaris `record` stage inspects pinned files
(`git show <revision>:<path>` in Git mode, or containment-checked UTF-8 reads
with `sha256` in folder mode) in authority order, skipping fenced code blocks
and refusing credential-bearing paths (`status: "withheld"` without opening;
prose doctrine Markdown files such as `<project>/.syzygy/governance/doctrine/secrets.md`
remain readable):

1. **Vision, doctrine, charter, and manifesto files** —
   `<project>/.syzygy/governance/doctrine/{vision,v1,security,secrets}.md`,
   `VISION.md`, `<project>/docs/vision.md`, `CHARTER.md`, `MANIFESTO.md`,
   `<project>/docs/MANIFESTO.md`, `NORTH-STAR.md`, and
   `<project>/.syzygy/intent/OVERVIEW.md` (secondary). Extracts `purpose` (and
   `problem`, or `"unknown"`), declared clauses (`VIS-1`, `SEC-1`, …), outcome
   promises, and explicit `limit` sections/clauses.
2. **Declared capability specs** — `openspec/specs/<name>/spec.md`,
   `docs/specs/<name>.md`, `docs/specs/<name>/spec.md`, and `<name>/spec.md`
   yield `kind: "capability"` goals whose ids come from `<name>`.
3. **Component and roster manifestos** — `{roster,services,packages}/<name>/MANIFESTO.md`
   yield `kind: "capability"` goals whose ids come from `<name>`.
4. **Roadmap and README** — `ROADMAP.md`, `<project>/docs/ROADMAP.md`, and
   `README.md` fill in `purpose`/`problem` if still unset plus outcome and
   limit headings. Milestone, phase, sprint, and quarterly delivery headings
   are excluded and listed in `coverage.leftOut` because delivery stages belong
   to Trajectory.
5. **Package manifests (fallback)** — `package.json`, `pyproject.toml`,
   `Cargo.toml`, and `go.mod` run only when prose declarations yield no
   purpose or active goal, emitting `inferred` goals without fabricating
   unstated ambitions. When no source declares a purpose, `headline.label` is
   `"unknown"` with a non-empty `reason`.

Every checked layout appears in `sources` with its status (`read`, `absent`,
`withheld`, `unreadable`, or `not-attempted`) and `reason` for non-read items.
When two inspected sources conflict on the same goal or standing (such as
active vs. limit/retired or conflicting declared standings), both entries are
preserved and linked in `disagreements`.

## Stable goal IDs across heading rewrites

New goals take `goal:<declared-id-or-hyphenated-lowercase-slug>` with characters
outside `[A-Za-z0-9._~/:-]` percent-encoded. Before writing `<out>/data/polaris.json`,
the `record` stage reads any valid prior `<out>/data/polaris.json` and matches
candidates 1-to-1 against prior goals (guaranteeing zero duplicate IDs) in
four passes:

1. **Exact id match** (`proposedId === prior.id`).
2. **Matching declared identifier** (for example `VIS-2`, `purpose`, or a
   declared spec/manifesto directory name).
3. **Content match within the same source file and `kind`** — identical
   normalized `quote`, or Jaccard token overlap `>= 0.5` across `statement`
   and `quote`.
4. **Positional match within the same source file and `kind`** — matching
   section anchor or heading ordinal/line position even when both heading and
   prose were reworded.

Matched goals retain their prior `goal:<id>` so existing Orrery `realizes` and
Trajectory `serves` links stay intact; genuinely new goals receive fresh IDs.

## Reader questions and verification

The `page` stage renders `<out>/polaris/index.html` and verifies five reader
questions (`verifyPolarisReaderQuestions`), complemented by the seven-check
site-contract audit (`syzygy site check`):

| ID | Reader question | Verified against `polaris.json` and `polaris/index.html` |
|---|---|---|
| Q1 | What is this project for, and what problem does it solve? | `[data-headline]` text and epistemic label match `polaris.json`; `purpose` and `problem` (or explicit `unknown` label and reason) are rendered. |
| Q2 | What does the project promise, and what is each goal's standing? | Every active `outcome`/`capability` renders once with its `id`, title, kind, and `standing`, backed by an accessible `<svg role="img">` hierarchy figure (with zero `id="goal:..."` inside `<svg>`) and a text-equivalent table. |
| Q3 | What does the project refuse to do, and are limits kept apart from promises? | Limits and retired goals sit in dedicated visual SVG and HTML bands apart from active goals, or an explicit `unknown` disclosure appears when none are declared. |
| Q4 | Where does every statement come from? | Every non-unknown entity cites declared `sources` refs rendered on the page alongside the source coverage table. |
| Q5 | Where do sources disagree, and what remains unknown? | Dedicated disagreements and unknowns sections render every recorded entry, including Polaris's disclosure that goal fulfillment requires Orrery and Trajectory evidence. |
