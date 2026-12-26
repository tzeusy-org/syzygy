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

## Provider

Check `surfaces.orrery` in [providers.json](../../references/providers.json)
and follow the provider rules in
[site-contract.md](../../references/site-contract.md#surface-providers). Run an
`adapter` for the stages it covers, or a `helper` when available in the active
checkout and project its snapshot into parts, measures, and goal links without
starting any live server. If no provider is available, record it in `sources`
and count directly with Git and ordinary commands.

## Deterministic projection (`map-snapshot/1.0` and Git-tree fallback)

Without calling a model, `syzygy site orrery record <project> --out <dir>`
verifies `<project>` against `<out>/data/capture.json` and writes
`<out>/data/orrery.json`:

1. **Snapshot mode (`--snapshot <path>`)** — validates the path via
   `resolvePathIntent`, refuses credential-bearing raw or resolved paths
   without opening them, enforces a regular file up to 32 MiB, checks
   `schemaVersion === "map-snapshot/1.0"` and `Array.isArray(files)`, and
   verifies revision alignment against `capture.revision` (exact or prefix
   match on `evaluation.snapshotRevision`). Partitions `files[]` into coarse
   parts (`part:<container>/<unit>` under `apps/`, `packages/`, `services/`,
   `crates/`, `roster/`, `libs/`, `modules/`, `plugins/`, `cmd/`,
   `part:<top-dir>` for other top-level directories, and `part:.` for root
   files, percent-encoding characters outside `[A-Za-z0-9._~/:-]`). Collapsed
   vault parcels (`resourceKind === "vault"`) add `vaultMemberCount` to `files`
   and keep `lines: "unknown"` whenever any entry has `lineCount === null`
   (never treating `null` as `0`). Non-zero or below-threshold
   `secretExclusions` record a `withheld` source (`orrery-secret-exclusions`)
   and an unknown; `suppressedBelowThreshold: true` sets `coverage.total` to
   `null`. File-level `imports[]` project into deduplicated `observed`
   `depends-on` links (`from !== to`).
2. **Built-in Git-tree and folder fallback (when `--snapshot` is omitted)** —
   in Git mode enumerates tracked regular blobs via
   `git ls-tree -r -z --full-tree <revision>` (recording tracked `120000`
   symlinks and `160000` submodules separately without misreading them as text
   blobs) so `sum(part.facts.files) === trackedTotal` always holds. Counts text
   lines in a single async `git cat-file --batch` stream, skipping credential
   paths without opening them (`status: "withheld"`), binary/non-UTF-8 files,
   and files over 2 MiB (marking affected parts `lines: "unknown"` rather than
   estimating). Extracts `depends-on` links from `package.json`, `Cargo.toml`,
   `pyproject.toml`, and static relative imports, and maps `lastChanged` in one
   batched `git log -n 500 --format=%x1e%aI --name-only -z <revision>` pass. In
   folder mode lists files with symlink containment, withholds credential paths,
   attaches `sha256` digests to read manifest sources, sets `coverage.total` to
   `null` when directories are unreadable, and reports `lastChanged: "unknown"`.
3. **Deterministic linking (`syzygy site orrery link <project> --out <dir>`)**
   — preserves internal `depends-on` links and idempotently recomputes
   `realizes` links against active Polaris goals (`outcome` or `capability`,
   not `retired`), skipping `docs`, `tests`, `examples`, `config`, and `assets`
   unless an active goal explicitly targets them. Applies snapshot capability
   mappings first (`observed` for `declared-map`, `inferred` with part-specific
   `why` for `header-citation`), then exact declared unit-slug or
   directory-locator matches (`observed`), then `>= 2` distinctive shared
   tokens for product parts (`inferred` with part-specific `why`), screening
   roles and rationales fail-closed under SEC-5.

## Deterministic spatial map layout rules

`syzygy site orrery page <out>` renders `<out>/orrery/index.html` using the
shared page shell and a deterministic inline SVG spatial map paired with an
equal text table (`data-orrery-table="parts-map"`):

- **Stable grouping by id:** When Polaris has read sources, each active goal
  gets its own group (ordered by `goal.id`) holding parts that realize only
  that goal, keeping an explicit empty group (`"No part recorded realizing this
  goal"`) when no part realizes it. Parts realizing two or more active goals
  stand in `"Shared"`; parts realizing none stand in `"No goal recorded"`.
  Within every group, parts are strictly ordered by `part.id`. When Polaris is
  absent or unread, all parts stand in `"Goal mapping unknown"` with an
  explicit `unknown` disclosure.
- **One measure at a time, never health colors:** Tiles encode counted lines
  using a five-step neutral monochromatic slate scale (`#f1f5f9` through
  `#64748b` with WCAG-AA contrasting text). Parts with `lines: "unknown"` use a
  warm hatched/dashed swatch distinct from `0 lines`. Red, amber, and green
  health or completion colors are never placed on part tiles.
- **Accessible markup and static offline scope:** The inline `<svg>` never
  carries `id="part:..."` attributes (each `part:*` entity renders once as
  `<article class="entity" id="part:...">` outside any closed `<details>`),
  and the paired table carries every part's id, kind, map group, files, lines,
  tests, `lastChanged`, realized goals count, and dependencies count. An
  interactive 3D view remains outside static offline HTML and stays separate
  from the contract site.

## Comparing two captures

To compare two Orrery captures across revisions or runs, run
`syzygy site diff <outA> <outB> [--json]`. It validates both sites, reports
added, removed, and changed parts (including `files`, `lines`, `tests`,
`lastChanged`, and `depends-on` / `realizes` link deltas), and computes gap
deltas without turning `unknown` into `0`.
