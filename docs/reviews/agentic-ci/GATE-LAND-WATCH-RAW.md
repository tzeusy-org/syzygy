Verdict: REVISE
Reviewed commit: 3fb3931020810c0e920e618d126f303c2c1c4d6e
Scope: `scripts/agentic_ci/*`, `watch-main.yml`, the runner and config edits, and `test_agentic_ci.py`, judged against CC-LAND-1 to CC-LAND-7, the agentic-CI standard, and what `node-ci.yml` and `governance-docs.yml` check today.
Method: Read the commit's bytes; ran the commit's real `gate.py`, `land.py` and `watch.py` on synthetic repositories; ran Vitest on small fixtures; mutated the tooling and re-ran its own tests; read existing gate logs. Nothing was written to a real worktree and GitHub was not contacted.

`land` pushes exactly the commit it gated; I found no way to break that. The weak points are:
- The watcher, which is the only backstop after cutover, misses most of what it claims to notice.
- Several ways a check can pass without proving anything.
- `gate.py`'s core has almost no tests.

"Demonstrated" means I ran it on a synthetic repository, unless another source is named. The subject worktree moved during the review (a later commit `744dcc181` and uncommitted edits). Everything below is about 3fb3931 only.

## Revise

### R1. The watcher does not notice a push that went around `land`
`scripts/agentic_ci/watch.py:50-82`, `.github/workflows/watch-main.yml:4`. **Demonstrated.**

- **What is wrong:** CC-LAND's preamble says anyone with push access can bypass `land`, "and the post-landing watch (CC-LAND-7) is what notices". The workflow header repeats the claim. `watch.py` checks only ancestry and the head's own gate.
- **Scenario:** I put a direct commit with no `Review:` trailer and a two-parent merge commit on `main`. The result was `WATCH PASS`, with no report.
- **Fix:** For each commit in `last_seen..head`, require one parent and run `land.check_trailers` against that parent. Otherwise, remove the claim from the policy and the workflow.

### R2. The watcher accepts a gate that does nothing
`watch.py:62-73`. **Demonstrated.**

- **What is wrong:** `land` requires exit 0 and the marker (CC-LAND-3). The watcher requires only exit 0.
- **Scenario:** With the head's `gate.py` replaced by `pass`, `watch.py` printed `WATCH PASS`. A truncated gate that reaches `main` outside `land` stays green indefinitely.
- **Fix:** Before judging, remove any marker for the tree. Afterwards, require `common.read_marker(repo, tree)`.

### R3. Broken commits are reported as host failures, so the watcher never opens an issue
`gate.py:379-388`, `common.py:225-241`, `watch.py:63-67`, `watch-main.yml:55`. **Demonstrated**, except the workflow-step behaviour, which is reasoned.

CC-LAND-3 reserves exit 2 for a host that could not judge. These repository defects do not produce a report:

| Defect at the head | Result |
|---|---|
| `package.json` does not match `package-lock.json` | Exit 2, "run `npm ci` once online", no report |
| `checks.json` lacks a key | `KeyError`, exit 2, no report |
| `scripts/agentic_ci/` was deleted | The workflow's own command exits 2 because Python cannot open the file |
| Same, using a surviving copy of `watch.py` | Exit 1, but no report file is written |

- In the workflow, a drifted lockfile fails even earlier, at the `npm ci` step, so `status` is never set.
- `main` stays broken with a red scheduled run and no issue. The hosted `npm ci` step treats lockfile drift as a commit failure.
- **Fix:**
  - Compare the lockfile with the manifests before installing, and raise `RepositoryFailure` on a mismatch.
  - Treat a malformed `checks.json` or lockfile the same way.
  - Have `watch.py` write a report whenever it exits 1.
  - Have the workflow open an issue after repeated runs that could not judge.

### R4. A rewritten history is missed if the first run to see it fails early
`watch-main.yml:58-66`. The `watch.py` half is **demonstrated**; the workflow half is reasoned.

- **What is wrong:** "Last seen" is the `head_sha` of the previous run, whatever its outcome. That run may have died in `apt-get`, `npm ci` or the API call, or been cancelled while queued.
- **Scenario:** `main` is rewritten from A to B. Run N starts on B and fails while installing packages. Run N+1 gets `--last-seen B`, and the rewrite is never reported. `watch.py --last-seen A` reports it; `--last-seen B` prints `WATCH PASS`.
- **Fix:** Use the last run whose "judge the head" step finished with status 0 or 1, or keep the last judged head in a dedicated record.

### R5. Checks share a writable snapshot that is never re-verified
`gate.py:241` (`--bind` of the snapshot), `gate.py:441-451`. **Demonstrated.**

- **What is wrong:** CC-LAND-2 says the gate judges the committed tree only. The tree is compared with the commit once, before any check runs.
- **Scenario:** The commit holds `generated.txt` = `BAD`. A phase-1 check rewrites it to `GOOD`, and a phase-2 test requires `GOOD`. The result was `GATE PASS` and a marker, for a commit that fails from a clean checkout. A build step that regenerates a stale tracked file does the same.
- **Fix:** After each phase, run `git status --porcelain --untracked-files=all` and `git rev-parse HEAD` in the snapshot. Fail if anything tracked changed or a non-ignored file appeared.

### R6. Tests can be switched off, retried or never collected while the gate stays green
`vitest.tiers.ts:134-156`, `run_tests.mjs:62`, `checks.json:12`. **Demonstrated.**

CC-LAND-3 says a run fails if it skips an unnamed test, and that retries and muting do not exist. Each of these passes:

- **Uncollected names:** `testFiles` sees only `*.test.ts` under a workspace's `src/`. In a synthetic tree, `two.spec.ts`, `three.test.tsx`, `five.test.mts`, `four.test.ts.disabled` and `packages/a/six.test.ts` were all ignored with no problem reported. The second discovery method, `vitest list`, uses the same pattern, so it cannot disagree. No such file exists today.
- **Per-test retry:** `it('…', {retry: 3}, …)` overrides `--retry=0`. A test that failed twice was reported as `passed`, and `judge` found no problem.
- **`it.fails`:** A known-broken test counts as `passed`.
- **Python tests:** The governance check runs `unittest discover` with no reconciliation. A `@unittest.skip` test and an undiscovered `x_test.py` both passed. No skip markers exist under `scripts/` today.

**Fix:** Add one static guard that fails on any test-like filename outside the tiers and on `retry` or `.fails` in test files. Run the Python suite through a small wrapper that compares files and fails on skips.

### R7. A dependency nested under a workspace breaks the gate, or is silently left out
`gate.py:125`, `verify_install.mjs:31`. **Demonstrated.**

- **What is wrong:** Both filters accept only lockfile paths that start with `node_modules/`. npm writes `packages/a/node_modules/x` when two workspaces need different versions.
- **Scenario, required dependency:** The archive was in the user's cache, but the gate exited 2 with "run `npm ci` once online". That advice can never help.
- **Scenario, optional dependency:** It was not installed, `verify-install` printed `1 locked, 1 installed, … 0 failed`, and the gate passed.
- The current lockfile has no such entry, so this is latent.
- **Fix:** Select entries whose path contains `node_modules/` and that are not links, in both files.

### R8. `Review: none` is accepted for parts of the test runner
`land.py:31-36`. **Demonstrated.**

- **What is wrong:** CC-LAND-5 refuses `Review: none` when the change touches "the test runner or its configuration". `HIGH_RISK` omits:
  - `scripts/check_read_census.mjs`, which `run_tests.mjs` runs
  - `ci-selection.ts` and `read-census-canaries.ts`, which that script imports
  - `package-lock.json`, which decides the Vitest and TypeScript versions
  - the per-package `tsconfig.json` files used by the build
- **Scenario:** One commit replaced the census with `process.exit(0)` and also changed `ci-selection.ts`, `package-lock.json` and a package `tsconfig.json`. It landed with `Review: none — small`.
- **Fix:** Add these paths, and add a test that every script reachable from `checks.json` is covered.

### R9. `land` can push to a different repository, and can push extra refs
`land.py:174`. **Demonstrated.**

- **Different repository:** With `remote.origin.pushurl` set to a fork, `land` fetched from origin, pushed to the fork, printed `LANDED … on main` and moved the local branch. Origin's `main` did not move.
- **Extra refs:** With `push.followTags=true`, `land` also published a local annotated tag, `private-note`.
- **Fix:** Pass `--no-follow-tags`. After the push, fetch `main` and require that it contains the commit before printing `LANDED`.

### R10. A landing that succeeded can be reported as refused or failed
`land.py:172-190`, `land.py:223-226`. **Demonstrated.**

- **Lost response:** The push reached the remote, then the connection dropped. `land` said "main moved during the gate", retried, and exited 1 with `REFUSED: nothing to land`. The commit was on `main`, and the local branch had not moved.
- **Local lock:** `.git/index.lock` existed when the branch was advanced. The push had succeeded, but `land` exited 2 with a raw git error and never printed `LANDED`.
- An agent will read either result as "not landed".
- **Fix:** After a failed push, fetch and treat the push as successful if `main` contains the commit. Print `LANDED` before advancing the branch, and turn a failed advance into a warning.

### R11. The gate judges with local tags that `main` may not have
`gate.py:112`, `common.py:183-185`. **Demonstrated.**

- **What is wrong:** The snapshot keeps every tag in the developer's clone, including unpushed ones. `land` pushes only the commit.
- **Scenario:** A check required tag `spec-v2`, which existed only locally. The gate passed and the commit landed. The remote had no such tag, so a fresh clone fails. The hosted checkout would have failed it.
- Today only an orientation command in the battery lists tags, so current exposure is small. The policy does tell agents to tag spec versions.
- **Fix:** In `land`, compare local tags with `git ls-remote --tags origin`, and refuse or drop tags the remote lacks.

### R12. The tooling's tests do not cover the gate's core rules
`scripts/tests/test_agentic_ci.py`. **Demonstrated by mutation.**

The suite never calls `judge`, `run_check`, `run_phase`, `sandbox_command`, `install_dependencies` or `gate.main`. The unmodified suite passed (34 tests). I ran 12 mutants, and **11 survived**:

| File | Surviving mutant |
|---|---|
| `gate.py` | A check's non-zero exit status is ignored |
| `gate.py` | A failed check still yields a pass and a marker |
| `gate.py` | The sandbox keeps the network |
| `gate.py` | Unsandboxed checks inherit the caller's environment |
| `gate.py` | Reuse ignores both the context and `--no-reuse` |
| `gate.py` | An incomplete install is accepted |
| `gate.py` | A timed-out check counts as a pass |
| `gate.py` | A dirty worktree is accepted |
| `gate.py` | `judge` never refuses submodules |
| `watch.py` | The watcher reuses earlier passes |
| `land.py` | Trailers are not rechecked after integration |

Only "no landing lock" was killed. `test_nothing_of_the_callers_environment_reaches_a_check` tests the dictionary, not the environment the process receives.

**Fix:** Add end-to-end tests that run the real `gate.py` on a synthetic repository with a one-package lockfile and a custom `checks.json`. My runs took 1 to 6 seconds each. The test should supply its own small archive instead of reading the user's cache.

### R13. This commit cannot pass its own gate
`checks.json:24`, `apps/three-surface-poc/src/polaris-opening-index.browser.test.ts:417`. **Demonstrated**, from the parent commit's gate log and a Vitest fixture.

- **What is wrong:** That test skips unless `SYZYGY_P98_PAGE` is set. Nothing sets it, and `allowed_skips` is empty.
- **Evidence:** The gate log for the parent commit 57160d6ba shows `FAIL did not run (skipped): … a captured /polaris page meets the oracle at both viewports`. Neither the test nor `allowed_skips` changed in 3fb3931.
- This fails safe, but nothing can land. An uncommitted edit adding the entry was already in the worktree when I looked.
- **Fix:** Commit that allowed-skip entry with its reason.

## Notes

### N1. Wall-clock assertions remain in the gated suite
`apps/syzygy/src/explain/session-runner.test.ts:576, 603, 626, 672`; `site-audit.test.ts:95`. **Observed in an existing log.**

CC-LAND-3 says time is "reported, never asserted". The gate log for 57160d6ba shows `expected 13514 to be less than 12000` and `expected 9307 to be less than 9000`. On this shared host, load is therefore reported as a failed commit. My search covered common elapsed-time patterns, so there may be others. Fix: assert ordering or counted events instead.

### N2. Other host problems are reported as commit failures
`gate.py:314-326`, `host-tools.json`. The time limit is **demonstrated**; the rest is reasoned.

- A check that hits `limit_s` exits 1. A check killed for lack of memory would too. In the watcher, either opens a `red-main` issue.
- `node-ci.yml` checks for Landlock ABI 6 and for writable `/run/lock` and `/var/tmp` before the session-runner tests. The gate and the watcher dropped this, so a host without them fails the commit.
- Fix: add the Landlock and path checks as host prerequisites (exit 2), and report time-outs and kills distinctly.

### N3. A long gate log can stop the issue from being opened
`watch.py:69`. The oversized report is **demonstrated**; GitHub's refusal is reasoned from its 65,536-character body limit.

The report is capped at 80 lines, not by size. One long line produced a 70,165-character report. Fix: cap the report at about 60,000 characters.

### N4. A 60-minute job limit can blind the watcher
`watch-main.yml:26`. **Reasoned.**

On a 4-processor runner the gate's budget is 2 processors, so most groups get one worker. If the run exceeds 60 minutes, `status` is never set and no issue opens, every time. Fix: time one dispatched run before cutover, and cover this case with the repeated-failure issue from R3.

### N5. Five checks are judged by exit status alone
`checks.json:6, 7, 9, 18`; `gate.py:260-261`. **Demonstrated**: a check that runs `true` passes.

`build`, `typecheck`, `node-segment-rules` and `tmpdir-guard` declare no `summary`, and `install` has none either. CC-LAND-3 requires one agreeing summary line for every check. `tsc` printing nothing looks the same as `tsc` covering nothing. Fix: add summaries, or make `validate_checks` require a summary or a stated reason.

### N6. Requirements without an identifier escape the trailer rules
`land.py:39`. **Demonstrated.**

Eleven `### Requirement:` headings in `openspec/changes/trajectory-work-surface/` have no identifier. A change that added such a requirement landed without `Scope-Review:`. Fix: fall back to the heading text as the identifier.

### N7. Editing while `land` waits or retries is reported as a gate failure
`gate.py:475`, `land.py:157-167`. **Demonstrated.**

I created a file while `land` was queued on the lock. It ended with `REFUSED: the gate failed (exit 1)`, although nothing had been judged. Fix: skip the clean-worktree check when `land` calls the gate, because the gate reads only git objects. An interrupted gate (exit 130) is also reported as a gate failure.

### N8. Advancing the branch can overwrite an ignored local file
`land.py:187`. **Demonstrated.**

`main` had gained a tracked file at a path that was ignored locally. After landing, `git reset --keep` replaced the local content without warning. `git pull` behaves the same way, but `land` promises care with local work. Fix: before advancing, check whether any path added by the landed commit already exists untracked, and if so leave the branch alone.

### N9. Some caller state still reaches the gate process
`common.py:49-54`, `gate.py:482`. **Demonstrated** for `PYTHONPATH` and `.git/info/exclude`.

- A `sitecustomize.py` on the caller's `PYTHONPATH` ran inside both gate processes. CC-LAND-2 says the caller's environment is never read. The checks themselves are clean.
- `git` for reading objects comes from the caller's `PATH`, not the pinned `/usr/bin/git`.
- An untracked file hidden by `.git/info/exclude` is not refused, although CC-LAND-2 and CC-LAND-4 say untracked files are.
- Fix: run Python with `-I`, use the pinned git, and list untracked files with only the repository's own ignore rules.

### N10. Tool versions are ranges, not pins
`host-tools.json`. **Reasoned.**

Only Node is exact. Python accepts 3.12 and above, git 2.40 and above, and Chrome 120 to 199. CC-LAND-2 says "a different version stops the gate". Fix: pin the versions or change the wording.

### N11. A failed gate leaves no memory
`gate.py:447`. **Reasoned.**

Running `land` again after a flaky failure can pass, with nothing recorded. This is retry-until-green by hand. The standard places sticky failures with per-test reuse, which is still to come, so until then the policy should say this gap exists.

## Coverage the gate drops compared with the hosted workflows

- The Landlock and writable-path prerequisites (N2).
- Python 3.11: governance runs there today, while the gate requires 3.12 or later. The pinned PyYAML install is also gone, but I found no YAML import in any Python file under `scripts/` or `.syzygy/`.
- Node 24 at its latest patch release. The gate uses exactly 24.6.0.
- Dependency install scripts, which the gate disables.
- Failing the commit on lockfile drift (R3).

Every other hosted check has an equivalent: the build, typecheck, tier partition, segment rules, unit, integration, browser and system tiers, fresh-clone test, read census with canaries, temp-directory self-test and the full governance battery.

## Checked and found sound

- **Exact commit pushed:** `land` pushes the same commit object it gated, as a plain fast-forward onto the base it was built on.
- **Pass markers:** They are keyed by tree, parents, message, tags and tool versions. Since the tree includes the gate, another gate's pass cannot be reused. A failure removes the marker.
- **Snapshot:** It is built from git objects with isolated configuration. Filters, replace refs, local branches and untracked files do not enter it.
- **Summary lines:** Exactly one full-line match is required, along with exit 0. A test that prints a fake line causes a failure.
- **Test reconciliation:** Missing, extra, empty, duplicated and skipped Vitest files are all caught within the names it collects.
- **Dependency integrity:** Archives are hashed against the lockfile, and a corrupt one stops the gate.
- **Landing lock:** It works across worktrees, and removing it is caught by a test.
- **Conflicts, refused pushes, new local commits:** These leave the branch and worktree as documented.
- **Workflow security:** Permissions are minimal, checkout does not persist credentials, the write token is in a separate job that runs no repository code, and values reach the shell through environment variables. I found no injection path.

## Not verified

- No complete gate pass exists for this commit in the logs I could read. The parent commit's run failed in `browser` and `integration-nested`.
- I did not run the workflow on GitHub. The points marked reasoned in R3, R4, N3 and N4 rest on reading it.
