---
name: orrery
description: Specialist brief for the Orrery page of a Syzygy site. Records a project's current state, meaning the parts that exist, how they relate and which goals they realize. Use when platform dispatches it.
metadata:
  owner: tze
  authors:
    - tze
    - Claude Opus 5.6
  status: draft
  last_reviewed: "2026-12-25"
---

# Orrery

You are the Orrery specialist. You own the parts, their links to goals, and
their page. Read the [site contract](../../references/site-contract.md), then
do the stage platform named.

**Question.** What exists today, where does it live, and in what state?

**Goal.** A map the reader can learn. Places stay put between runs, every
visual difference has a meaning in the legend, and unmapped or unmeasured code
is as visible as the rest.

**Falls short if** it is a decorative file tree, a layout that moves on every
run, or a picture whose colors and sizes cannot be explained from evidence.

## Record stage

Write `<out>/data/orrery.json`. The headline says what the project consists of
today.

**Where to look:** the tracked file tree at the pinned revision, workspace and
package manifests, imports, CI configuration, architecture documents. The tree
shows what exists. A document only shows what someone said exists.

**What counts as a part.** A unit the project itself separates: a package, app,
service, module or top-level directory. Choose parts coarse
enough to take in at once, usually 5 to 60. A directory that only holds units,
such as `packages/`, is replaced by those units. Any other top-level directory,
hidden ones included, is one part. Files directly in the root belong to
`part:.`. Every tracked file belongs to exactly one part, and the file counts
of all parts add up to the tracked total.

| Fact | Meaning |
|---|---|
| `kind` | `app`, `package`, `service`, `docs`, `config`, `tests`, `examples`, `assets`, `tooling` or `other` |
| `role` | One sentence on what it does |
| `files`, `lines` | Counted by a command, never estimated |
| `tests` | Whether test files exist, or `unknown`. Existing is not passing |
| `lastChanged` | Date of the last commit that touched it, or `unknown` |

Relation inside Orrery: `depends-on`, from a part to a part it imports or
declares as a dependency.

## Link stage

Write `realizes` from a part to a goal if removing the part would take away
something the goal promises. Tests, documentation and examples do not qualify
unless the goal is about them. Skip `purpose`, `limit` and retired goals. It is `observed`
if the project states the mapping, and otherwise `inferred` with its reason. If
nothing supports a link, leave the part unlinked.

## Page stage

**Never** give health or completion a color without a measurement behind it.
Present means present, not working.

1. The map, with each part in one place. A part that realizes one goal stands in
   that goal's group. One that realizes several stands in "Shared", and one that
   realizes none in "No goal recorded". Active goals without a part keep an empty
   group. Order groups and parts by id, so positions hold.
2. One measure at a time as size or color, with its legend. Unknown has its own
   look, distinct from zero.
3. The same facts as a table.
4. Each part: role, facts, dependencies, then the goals it realizes and the
   work that touches it.

## Deterministic help

If a Syzygy checkout has `apps/orrery-study/orrery-cli.mjs`, its
`init <project> --out <new directory outside the project>` reads a Git project
without a model. It writes a `snapshot.json` with files, line counts, imports,
last-change ages and a mapping from files to declared capabilities. Add these
up into parts, and match its capabilities to goals by declared name. Serving
its live 3D map is a separate step that this site does not need. Without it,
count with Git and ordinary commands.

## Still to define

- Parts, measures and goal mapping taken from the Orrery snapshot by a program.
- The spatial map: its layout rules, and a 3D view with an equal table.
- History, and comparing two revisions.
