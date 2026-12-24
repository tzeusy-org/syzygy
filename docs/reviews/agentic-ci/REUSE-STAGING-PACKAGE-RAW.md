Verdict: REVISE
Reviewed commit: 347b72e707da5e2e0722097355f8b45f97e3971c
Scope: the last two commits of `agent/syzygy-fb0m.6` (816ca0dc5 reuse, 347b72e70 staging, compatibility and packaging), judged against CC-LAND-2, 3, 6 and 8 and the two agentic-CI references.
Method: throwaway clone in `/var/tmp`. I ran counterexamples on the gate's synthetic repositories, and six judged real-gate runs. The real runs used a derived commit that accepts Chrome 120 and drops the `browser` check.

I found no broken commit that passes through workspace narrowing. Two defects block: the gate condemns good commits after a host fault, and one of those verdicts spreads to unrelated commits. A third defect reuses a pass after a program changed.

## High

**H1. A reused `build` leaves no `dist/`, so a retry after a host fault fails a good commit.** `scripts/agentic_ci/gate.py:462-465, 709-714`; `checks.json` `build`
- **What goes wrong:** [Observed] `build` passes and is stored, but its output lives only in that run's snapshot. The next run skips `build` in a fresh snapshot. `staging`, `compatibility`, `package` and `system` need `dist/`.
- **Case on the real repository:**
  1. I killed the `integration@whole` sandbox process with SIGKILL. The gate correctly gave no verdict (`HOST:`).
  2. I gated the same commit again. It printed `same build`, then failed all four checks: `Cannot find module '/mnt/work/packages/three-surface-poc-core/dist/index.js'` and `holds no built product; run npm run build`. `system` had 41 failed tests.
- **It sticks:** [Observed] on a synthetic repository, a following `--no-reuse` run rebuilt, passed, and was still refused as `FLAKY`.
- **Reach:** [Inferred] any run that stores phase 1 and then ends without a verdict triggers this. Rerunning `land` does too if `main` has not moved, because the key holds only parents, message, tree, tags and tools.
- **Why the self-test misses it:** no self-test case has one check use another's output.
- **Smallest repair:** mark `build` in `checks.json` as producing output and never reuse it (it took 6 s). Add a self-test with a producer, a consumer and a killed first run.

**H2. A test runner killed by the host is recorded as the commit's failure, and now condemns other commits.** `scripts/agentic_ci/run_tests.mjs:75, 169`; `gate.py:400-402, 446, 466-469`
- **What goes wrong:** [Observed] the gate recognizes SIGKILL only on the check's top process. `run_tests.mjs` sees `signal SIGKILL` from Vitest and exits 1.
- **Case on the real repository:**
  1. I killed Vitest inside `unit@cap1-conformance`. The gate printed `GATE FAIL`, not exit 2.
  2. I committed a change to `docs/README.md` only. That unit passed, and the gate refused the commit: `FLAKY: it passed now, but with these very inputs it failed before (exit 1; ran no test)`.
- **What is new:** the lost signal predates these commits. Per-key records now spread it to every tree with the same inputs. This contradicts CC-LAND-3, "A check the host killed counts as exit 2", and soundness rule 4.
- **Prose:** `CONTRIBUTING.md:210-211` says "a change to the tree clears the record". This case shows it does not.
- **Smallest repair:** have `run_tests.mjs` exit 137 when Vitest died by SIGKILL, which `killed()` already reads. Do the same in other wrappers that start children. Correct the `CONTRIBUTING.md` sentence and say how to clear a record proven to be the host's.

## Medium

**M1. A pass is reused after npm changed.** `gate.py:88-89, 105-110`; `host-tools.json` `note`; CC-LAND-8
- **What goes wrong:** [Observed] only the `node` binary is hashed. `npm` runs `build` and `typecheck`, and `npm`, `npx` and `corepack` sit in node's directory unhashed.
- **Case:** in a private copy of node, I broke npm's `run` command after a pass. The gate said `same probe` and `GATE PASS`. With `--no-reuse` it failed.
- **False claim:** the note says each program's bytes, including "what node ships", "are part of every reuse key".
- **Smallest repair:** add a digest of `lib/node_modules/npm` and node's `bin` entries to the node tool.

**M2. Checks can find undeclared programs by name.** `gate.py:304, 344`; CC-LAND-2, "A check finds by name only the programs that file declares"
- **Case:** [Observed] a sandboxed check found `/mnt/node/bin/openspec`, a global npm install on this host. It is neither declared nor hashed. A check could therefore pass here and fail elsewhere.
- **Second exception:** `integration-nested` searches all of `/usr/bin` (`system_path`). `checks.json` states this, but the policy does not.
- **Smallest repair:** link only `node`, `npm`, `npx` and `corepack` into the tool directory and drop node's `bin` from `PATH`. Name the `system_path` exception in the policy.

**M3. A failure does not withdraw another tree's pass.** `gate.py:679-682, 651-654`; CC-LAND-8, "in every tree that holds the same inputs"
- **Case:** [Observed]
  1. Tree 1 passed.
  2. Tree 2 shared a unit with it, and that unit failed under `--no-reuse`.
  3. Gating tree 1 again answered `GATE PASS … already passed`.
- **Smallest repair:** store the unit keys in the tree marker, and refuse the marker when any of them has a `.fail`.

**M4. The compatibility check misses lost entries.** `scripts/staging/compatibility.mjs:26-40`; `compatibility/README.md`, "Every place in an old output still exists"
- **Case:** [Observed] I fed the file's own `missing` function a run record whose `files` map was cut from 7 entries to 1, and one whose `admitted` list was cut to one item. Each gave 0 complaints. The case is titled "the run record still holds everything the old one held".
- **Smallest repair:** the inputs are fixed, so compare the entry count and the map's keys. Otherwise narrow the README and the case title to field names and types.

## Low

- **L1. Failure records expire.** `reuse.py`, `prune`. The module says a failure "is never cleared". [Observed] A `.fail` dated 31 days back was dropped and the unit then passed. Using a record does not renew it: one aged 29 days was still 29 days old after a `FLAKY` verdict. Repair: touch `.fail` on use and state the 30-day limit.
- **L2. The package verifier claims more than it checks.** `verify_package.py:4-7, 27, 65`. It says it reports "a path of a host in any content". [Observed] It accepted `/srv/ci/checkout/x.ts`, `/data/u/x.ts`, `/workspace/x.ts`, `/build/agent7/x.ts` and `/var/lib/jenkins/x.ts`. It also accepted `/home/someone/secret` hidden in a tar entry's padding. Repair: check that padding is zero, and say which roots are searched.
- **L3. The packager says "no path of this host can reach the output".** `package.py:6-8`. [Observed] The sandbox sets `HOME` to the user's real home path. Both builds in the self-test share it, so comparing them cannot reveal a leak. The verifier would catch one under `/home`, but not a home elsewhere. Repair: use a fixed `HOME` for the build.
- **L4. A staging file can prove nothing and pass.** `scripts/staging/run.mjs:34`. [Observed] Expectations such as `{"bodyContains": []}` passed on `/no-such-route` and on `--bogus`. The committed file's first operations hold real values; I did not audit all 28. Repair: refuse empty lists and an empty `json`.
- **L5. An interrupted `package` check leaves its work behind.** [Observed] After the host-fault run, 473 MB stayed in `~/.cache/syzygy-gate/package-*`. I found no code that removes it. Repair: delete old `run-*` and `package-*` directories when no gate owns them.
- **L6. Any failing log that mentions `ENOSPC` becomes a host fault.** `gate.py:448`. [Observed] A check that printed `FAIL handles ENOSPC from the store` and exited 1 gave exit 2. This predates neither commit. It cannot land a bad commit, but it misplaces the blame. No test in the tree mentions `ENOSPC` today.

## What held up [Observed]

- **Narrowing:** I ran all 138 workspace-scoped unit and integration test files in the full tree. I recorded their in-process reads, listings, existence checks and stats. None touched anything its narrowed copy lacks.
- **Real gate:** without `browser`, two derived commits passed in 131 s and 132 s. After a document-only change, the narrowed units were reused and `whole` ran again.
- **Self-test:** `selftest.py` passed 22 of 22.
- **Package:** the two builds from different sandbox paths matched, and the unpacked package passed staging.
- **Staging safety:** it refused to overwrite a standing instance, left a directory it had not made alone, rejected `../x` as a name, and cleaned up after SIGINT.

## Not checked

- The `browser` check, and `land` or `watch` end to end.
- Reads made by child processes or worker threads in the narrowed tests.
- Reproducibility across two hosts or two users.
- Two gates racing on one key.
- Changes to system libraries, Python's standard library or `/etc`. [Inferred] No key covers them, and the policy's residual note does not say so.

I removed my clones and the leftover package directory. The repository, its branches and GitHub are unchanged.
