---
name: orrery
description: Specialist brief for the Orrery page of a Syzygy site. Records a project's current state, meaning the parts that exist, how they relate and which goals they realize. Use when platform dispatches it.
metadata:
  owner: tze
  authors:
    - tze
    - Claude Opus 5.6
  status: draft
  last_reviewed: "2026-12-26"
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

**Where to look:** the tracked file tree at the pinned revision (or a validated
`map-snapshot/1.0` snapshot aligned to the pinned revision), workspace and
package manifests, static imports, and commit history for last-change dates.
The tree shows what exists. A document only shows what someone said exists.

**What counts as a part.** A unit the project itself separates: a package, app,
service, module or top-level directory. Choose parts coarse enough to take in
at once, usually 5 to 60. A directory that only holds units, such as
`packages/`, is replaced by those units. Any other top-level directory, hidden
ones included, is one part. Files directly in the root belong to `part:.`.
Every counted regular file belongs to exactly one part, and the file counts of
all parts add up to the tracked total (or `unknown` for a part containing an
unreadable subdirectory). Withhold credential paths without opening them, screen
path-derived identities, roles, and diagnostics for secrets, and leave
unmeasured, binary, vault, or oversized line counts as `unknown` rather than
estimating or reporting `0`.

| Fact | Meaning |
|---|---|
| `kind` | `app`, `package`, `service`, `docs`, `config`, `tests`, `examples`, `assets`, `tooling` or `other` |
| `role` | One sentence on what it does |
| `files`, `lines` | Counted by a command, never estimated; `unknown` when unmeasured or partially unreadable |
| `tests` | Whether test files exist, or `unknown`. Existing is not passing |
| `lastChanged` | Date of the last commit that touched it, or `unknown` |

Relation inside Orrery: `depends-on`, from a part to a part it imports or
declares as a dependency. Ignore imports inside comments and string literals.

## Link stage

Write `realizes` from a part to an active goal (`outcome` or `capability`, not
`retired`) only on affirmative declared evidence:

1. A snapshot capability mapping (`observed` when backed by a declared map,
   `inferred` with a part-specific `why` when backed by a header citation;
   ignore `unmapped` entries).
2. An explicit in-part declaration (`observed`): a goal whose declared source
   file lies inside the part's own directory (such as a component manifesto) or
   whose declaration explicitly names the part's path.

Tests, documentation, config, examples, and assets do not qualify unless the
goal is explicitly about them. Skip `purpose`, `limit`, and retired goals.
Never guess a `realizes` link from matching names, bare directory slugs, or
shared prose words alone; if no affirmative evidence supports a link, leave the
part unlinked.

## Page stage

**Never** give health or completion a color without a measurement behind it.
Present means present, not working.

1. The map, with each part in one place. When Polaris has read sources, a part
   that realizes one active goal stands in that goal's group, one that realizes
   several stands in "Shared", and one that realizes none in "No goal
   recorded"; active goals without a part keep an empty group. When Polaris is
   absent or unread, show "Goal mapping unknown". Order groups and parts by id
   so positions hold across runs.
2. One measure at a time (counted lines) on a neutral monochromatic scale with
   its legend. Unknown lines have their own distinct hatched look, separate from
   zero. Never place red, amber, or green health colors on part tiles.
3. The same facts as an equal text table.
4. Each part: role, facts, dependencies, then the goals it realizes and the
   work that touches it (rendering `unknown` when a sibling surface is unread).

## Provider

Check `surfaces.orrery` in [providers.json](../../references/providers.json)
and follow the provider rules in
[site-contract.md](../../references/site-contract.md#surface-providers). Run the
registered `adapter` for the stages it covers (see `--help` on the declared
command for snapshot, fallback, and comparison flags), or a `helper` snapshot
generator when available in the active checkout without starting any live
server. If no provider is available, record it in `sources` and count directly
with Git and ordinary commands.
