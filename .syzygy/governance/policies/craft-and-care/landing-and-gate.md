> **In force** — adopted by an agent under VIS-4 on the owner's decision of 2026-12-25 to land locally without a required GitHub check. **This directory (`.syzygy/governance/policies/craft-and-care/`) is the canonical home of these policies.**
>
> **Not yet switched on:** until the commit that removes the hosted test workflows, changes still reach `main` by pull request with the hosted checks green.

# Landing and gate

How a change reaches `main`: one local gate judges the exact commit, one
landing command pushes it, and an independent scheduled run checks `main`
afterwards. The commands live in `scripts/agentic_ci/`.

- **Baseline, applied by reference:** the th-projects agentic-CI posture. This
  file states Syzygy's choices and the clauses its tooling tests cite.
- **Production sensitivity:** Syzygy is **not production-sensitive**. It is a
  bounded, non-release proof of concept, and `main` deploys nothing. The
  landing branch is therefore `main` itself. A release, a deployment or
  multi-user use is an owner class (VIS-4) and reopens this verdict.
- **Owner decision, 2026-12-25:** the owner chose local landing with no
  required GitHub check. GitHub refuses only force-pushes to `main` and its
  deletion.
- **What this does not stop:** local landing guards against accidents, not
  deliberate tampering. Anyone with push access can bypass it, and the
  post-landing watch (CC-LAND-7) is what notices.

## CC-LAND-1 — One gate, one landing route

`npm run gate` is the only verdict on whether a commit may land, and
`npm run land` is the only development route to `main`.

- Nobody pushes to `main` around `land`, force-pushes it, or creates a merge
  commit on it.
- The landing agent decides readiness. No pull request, approval click or
  hosted check is part of the route.
- *Violation:* pushing a "trivial" documentation fix straight to `main`.

## CC-LAND-2 — The gate judges the committed tree only

The gate reads the commit from git objects into a fresh snapshot and never
reads the caller's files, git configuration, hooks, replace refs, home
directory or environment.

- It refuses a dirty worktree, untracked files included, and a tree that
  holds a submodule.
- The gate's own code and its list of checks come from the judged commit.
- After each phase it compares the snapshot with the commit. A check that
  changed a tracked file or left a new one fails the commit.
- `land` judges with only the tags the remote also has.
- Dependencies install offline. Each archive must match the lockfile's
  hash, and a missing or corrupt archive stops the gate. A lockfile that
  disagrees with a `package.json` fails the commit.
- `scripts/agentic_ci/host-tools.json` names every host program: Node at one
  exact version, the others within a tested range. A version outside it stops
  the gate, which never downloads one.
- A check finds by name only the programs that file declares. One check may
  search all of `/usr/bin`, because the namespace its tests build hides the
  gate's own directory; `checks.json` marks it `system_path`.
- Checks run with no network and an empty home. A check that needs its own
  nested sandbox (Chrome, bubblewrap) runs outside the gate's sandbox, with
  the same clean environment, and `checks.json` states why.

## CC-LAND-3 — A pass is evidence, never an exit status alone

A check passes when its exit status is 0 **and** its one summary line agrees.

- A test run fails when it executes no file, misses a file its tier lists,
  or skips a test that `checks.json` does not name with a reason.
- A passing gate writes a marker for the commit's tree. A failing gate writes
  none. `land` requires both the exit status and the marker.
- A failure is remembered. If the same tree later passes with the same tools,
  the gate reports `FLAKY` and still fails it.
- Exit 1 means the commit failed. Exit 2 means the host could not judge it,
  which is never reported as a failure of the commit or as a pass. A check the
  host killed counts as exit 2.
- Retries, quarantine and muting do not exist in the gate (CC-TEST-4). The
  linter refuses them, and any test-named file that no runner reads.
- Wall-clock time is reported, never asserted. Time limits only stop hangs.

## CC-LAND-4 — Landing puts one judged commit on top of `main`

`land` combines the branch with the latest `main`, squashes it into one
commit, gates that commit and pushes it as a plain fast-forward.

- It refuses to run on `main`, on a detached head, or with any uncommitted or
  untracked file.
- A conflict stops the landing and leaves the branch and worktree untouched.
- Landings from one clone queue on a lock.
- If `main` moves during the gate, `land` starts again from the new tip, at
  most five times. A push refused while `main` stood still is an error.
- The remote's `main` decides whether the push arrived, not the push's exit
  status.
- The local branch moves to the landed commit only after the push succeeds,
  and only if it gained no commits meanwhile and no local file is in the way.
- A branch must not cite its own commit hashes, because the squash replaces
  them. An adoption row names its commit as `This commit (<subject>)`.

## CC-LAND-5 — The tip commit records its review

The branch tip carries `Review: none — <reason>` or
`Review: <N> round(s) — <summary>`.

- `Review: none` is refused when the change touches anything under `scripts/`,
  a workflow, the lockfile, a `package.json`, or a test-runner or compiler
  configuration, or when it deletes or moves a test file.
- A change that adds a requirement carries `Scope-Review:`. A change that
  removes one carries `Removes-Requirements:` naming every removed
  requirement by identifier, or by title when it has none.
- The trailer records that a review happened. CC-REV-1 and CC-REV-4 still say
  who reviews what, and a review still blocks nothing by its verdict.

## CC-LAND-6 — A red `main` comes first

A failing `main`, a flaky test or an escaped defect outranks other work.

- Look for an existing issue and worktree before starting.
- Fix forward only when the fix is obvious and small. Otherwise revert the
  landing at once; any agent may.
- Close the escape with a test that fails on the broken behavior.

## CC-LAND-7 — `main` is judged again, independently

A scheduled run judges the head of `main` from its own clone with no caches.

- It reports a head that does not descend from the last one it judged.
- It reports a commit `land` would not have pushed: one with several parents,
  or without the trailers of CC-LAND-5.
- A failure of the repository opens a `red-main` issue. A failure of the host
  is retried later. The third in a row opens a `watch-blind` issue.

## CC-LAND-8 — A pass is reused only for the same inputs

The gate may skip work it has already proven, and nothing else.

- **What a key names:** the check's command and limits, the gate's own code,
  the bytes of every declared program, the host's list of installed packages,
  and every committed file the check can see. A change to any of them runs the check again.
- **Whole tree by default:** a check sees the whole tree and its history. Only
  tests may be narrowed, to one workspace, the workspaces its `package.json`
  names and the shared files `checks.json` lists.
- **Narrowed tests run in a copy that holds nothing else,** so reading an
  undeclared file fails. A test that finds the repository root or lists a
  directory above its own always sees the whole tree.
- **Failures stay:** a key that failed and now passes is `FLAKY` and fails the
  commit, in every tree that holds the same inputs. A tree that passed earlier
  on such a key is judged again. A record nobody used for 30 days is dropped.
- **A check that makes files for later ones always runs,** as `build` does.
- **Installed packages are never trusted from an earlier run.** Each gate
  installs them again from archives checked against the lockfile.
- `--no-reuse` runs everything and still records failures. The scheduled watch
  always uses it.
- *Residual:* a check outside the sandbox runs as the same user and could
  write to the store, and no key covers a hand-edited file under `/etc` or
  `/usr`. The watch's cold run is what would show either.
