# Review: syzygy-3efd.98 temp-dir leak fix (PR #1089)
Verdict: REVISE
Reviewed commit: 6e9a369fa9ab33ff33240564952a7adb97c27335
Reviewer: fresh-context general-purpose agent, 2026-11-29

Base: `git merge-base origin/main 6e9a369fa` = f858204df25fae29d74df6decd00b3feb35d5d5c; 12 files changed (+446/-11).
Worktree /home/orca/.tmp/review-98, `npm ci`, TMPDIR=/home/orca/.tmp/review-98tmp (28 bytes) unless stated.

## Runs

- [Observed] `npm run check`: exit 0; 263 files, 6224 passed, 1 skipped; check_unit_tmpdir census `leftovers: []`.
- [Observed] `npx vitest run --project integration apps/three-surface-poc/src/run-tmpdir.test.ts`: 5/5 passed; TMPDIR held no new entry afterwards (only the pre-existing `node-compile-cache`, which `npx` makes there itself).
- [Observed] Deliberate leak, a temporary unit test doing `mkdtempSync(join(tmpdir(), 'review-leak-'))`: the run exited 1 with `Error: the run left 1 temp entry behind, removed at exit: review-leak-wrwlYG/`, and TMPDIR was clean afterwards. Probe removed; `git status --porcelain` empty.
- [Observed] Same probe with the prefix `review-leak-xx-` (15 bytes, so the name is 21 characters): the run exited 0 and reported nothing. See finding 1.
- [Observed] `python3 scripts/run_status_battery.py --selftest`: PASS, 140 commands.
- [Observed] Signal probe (scratch config with the two calls, test hangs after a mkdtemp, main signalled): SIGINT gave exit 130, root removed; SIGTERM gave exit 143, root removed; SIGHUP gave exit 129, root `sz-p467973-n4026531836-f73pC4` left behind. See finding 4.
- [Observed] `coverage-hold-flow.test.ts` (integration): passed at TMPDIR=/home/orca/.tmp/review-98tmp; failed with `listen EINVAL ... /home/orca/.tmp/review-98tmp/longer-path-x/sz-p458619-n4026531836-AFolk6/dossier-hold-broker-iSbBYf/broker.sock` at TMPDIR=/home/orca/.tmp/review-98tmp/longer-path-x (43 bytes). See finding 2.
- [Observed] Mutation record: all 10 `old` fragments occur exactly once in the files at 6e9a369fa. `git diff --stat 20d6b719c 6e9a369fa` over the five mutated files is empty, so the record's commit and the reviewed bytes agree on them. Counts: 10/10 killed; three controls exited 0.
- [Observed] SUCCESSOR_TOOL_SHA pin: `scripts/readability_successor.py` and `scripts/record_polaris_understanding_adoption.py` are unchanged from the merge base. `sha256sum scripts/readability_successor.py` = f9e24b65…57df7, which equals `SUCCESSOR_TOOL_SHA` (record_polaris_understanding_adoption.py:35). The pin comment (lines 31-33) does say "A tool change needs a new pin here, and so a new history review", so the reason given for the exemption is quoted honestly.
- [Observed] Secrets and sandbox: none of the 12 changed files is a screening, detector, consent or sandbox module. No observed code is run, and no screen is touched.

## Reaper safety (no finding; evidence)

- [Observed] fixture-directories.ts:62-83. A root is removed only when all of these hold: its name matches `^sz-p(\d+)-n(\d+)-`; its namespace equals this process's `/proc/self/ns/pid` inode; `kill(pid, 0)` answers ESRCH; `lstat` says it is a directory; and its uid is the sweeper's. With no namespace reading, nothing is swept.
- [Inferred] Pid reuse can only keep a dead root, never remove a live one: a live owner answers kill-0 with success, or with EPERM for another user, and either keeps the root.
- [Inferred] Another user's root is kept, by EPERM and by the uid check.
- [Inferred] A concurrent run in another checkout on this machine has a live owner, so its root is kept.
- [Inferred] A root made in another PID namespace is kept on the namespace mismatch.
- [Inferred] A root with no owner segment, or with `n0`, is never matched, so it is never reaped. It leaks, but it is never wrongly deleted.
- [Inferred] Two runs starting together each make their root with mkdtemp. Each may see the other's root, which has a live owner and is kept. Both may rm the same dead root; `force` plus the try/catch absorbs that race.
- [Inferred] The one window: the owner is SIGKILLed while orphaned grandchildren still write into its root, and the next run deletes it under them. That is the intended semantics.

## Exit ordering (no finding; evidence)

- [Observed] vitest 3.2.7 cli-api.DVe0nWUx.js:5621-5623 registers `process.once("SIGINT"|"SIGTERM"|"exit", onExit)`. Its `onExit` calls `process.exit()`. That re-enters exit with the 'exit' event already emitting, so listeners after it are skipped.
- [Observed] `prependOnceListener` (vitest.run-tmpdir.ts:40) puts the removal before it. No `prependListener` occurs in vitest's dist.
- [Observed] The SIGINT and SIGTERM probes above removed the root.
- [Observed] Default pool is forks (no `pool` key in either config). The census runs in `close()` before `pool.close()` (cli-api:9911-9916), after every project's tests.

## Findings

1. **blocking**: vitest.run-tmpdir.ts:21 (`BY_DESIGN`), used by `runRootLeftovers` at :61.
   - Problem: the census exempts every name of exactly 21 characters from `[A-Za-z0-9_-]`. Node's `mkdtemp(prefix)` appends 6 characters from that set, so any fixture whose prefix is 15 bytes is exempt and never fails the run.
   - [Observed] The `review-leak-xx-` probe leaked and the run exited 0.
   - [Observed] A Python `re` sweep of mkdtemp/tempDir/prefix literals over `git ls-files '*.ts' '*.mjs' '*.py'` found 635 sites and 496 distinct prefixes. 35 of those prefixes are exactly 15 bytes, among them `dossier-choice-`, `syzygy-dossier-`, `dossier-screen-`, `dossier-status-`, `dossier-config-`, `syzygy-poc-git-`, `polaris-source-` and `verbatim-route-`.
   - The bead itself lists "21-character vite-style ids" as a leak class. [Inferred] The root's removal at exit still protects the host. But the PR's claim that the guard "fails the run when tests leave any entry" is false for these prefixes, and a leak in them stays silent.
   - Repair: exempt Vitest's project directories by exact path, not by shape. Vitest 3 passes the `TestProject` to a global setup, and `project.tmpDir` is `join(tmpdir(), nanoid())` (cli-api:6945). Collect `project.vitest.projects.map(p => basename(p.tmpDir))` in the setup and exempt only those names. Add a rule-6 mutant that leaks a 15-byte-prefix directory.

2. **blocking**: fixture-directories.ts:40-42 together with vitest.run-tmpdir.ts:34.
   - Problem: the run root adds about 31 bytes (`/sz-p<pid>-n<10-digit inode>-XXXXXX`) to every socket path made under the temp directory. That eats the `sun_path` headroom.
   - [Observed] At a 43-byte TMPDIR the integration test `coverage-hold-flow.test.ts` fails with `listen EINVAL`. Without the root, its socket path would be 43 + 39 = 82 bytes, which fits.
   - [Inferred] The Chrome case is computed, not run: at the reviewer's 28-byte TMPDIR the SingletonSocket path is 105 of 107 bytes. Lanes whose TMPDIR is longer than about 30 bytes will see browser e2e failures that look unrelated to this change. A unit run nested under check_unit_tmpdir's `ut-XXXXXX/` adds 10 more bytes.
   - Repair, any of:
     - (a) shorten the name, for example the pid and namespace in base36 (`sz-<pid36>-<ns36>-XXXXXX`, about 9 bytes saved);
     - (b) in `enterRunRoot`, compute `root.length` plus the longest known socket suffix and fail fast, naming TMPDIR and the 107-byte limit, rather than letting a socket test fail obscurely;
     - (c) note the TMPDIR length budget in CONTRIBUTING.

   Add a test that pins whichever is chosen.

3. **note**: scripts/run_status_battery.py:121-122.
   - Problem: the stale-exemption check only asserts that a KNOWN_LEAKS command is still in the battery. If `readability_successor.py` is fixed, or its command stops leaking, the exemption stays and silently masks any future leak from that command.
   - Repair: in `run_one`, when a KNOWN_LEAKS command leaves nothing, append a line to the output, or fail with a distinct status, so the exemption is retired once the leak is gone. Or have the selftest assert that the exemption still has a leak to exempt.

4. **note**: vitest.run-tmpdir.ts:6-7.
   - Problem: the header says the root goes "on success, failure or interruption". [Observed] SIGHUP, a closed terminal, leaves the root. Vitest registers no SIGHUP handler, so no 'exit' event fires. The next run reaps it, so the outcome is bounded.
   - Repair: say "SIGINT and SIGTERM" rather than "interruption", or add a `process.once('SIGHUP', () => process.exit(129))` beside the exit listener.

5. **note**: vitest.run-tmpdir.ts:23-25.
   - Problem: the comment says a nested Vitest started by a test "makes its own root inside it". [Inferred] A child spawned from a Vitest worker inherits `VITEST_WORKER_ID` unless the test strips it, as run-tmpdir.test.ts does. Such a child returns at line 28, so it makes no root and runs no census of its own. Its leaks still land in the outer root, where the outer census catches them, so the behaviour is safe but the comment is wrong.
   - Repair: describe both cases.

6. **note**: scripts/run_status_battery.py:87 against vitest.run-tmpdir.ts:21.
   - Problem: the Vitest census exempts `node-compile-cache` but the battery census does not. [Observed] `TMPDIR=<fresh> npx --version` creates `node-compile-cache` (npm 11.5.1, node v24.6.0). Any future battery line that runs npm or npx would therefore fail with exit 70 for a by-design entry. None of the 140 lines does today.
   - Repair: share one by-design list, or exempt `node-compile-cache` in the battery too.

7. **note**: apps/three-surface-poc/src/test-fixture-sweep.global-setup.testkit.ts:7-9 (unchanged), still registered first by vitest.config.ts:24.
   - Problem: [Inferred] the global setup runs in the main process after `enterRunRoot` has pointed TMPDIR at the fresh, empty root. Its `removeFixturesOfDeadProcesses()` therefore sweeps only that empty root, and the real sweep of the parent now happens in vitest.run-tmpdir.ts:33. The setup is dead weight, and fixture-directories.test.ts:293-295 now pins it.
   - Repair: drop it from the tier projects, or point it at `runRootParent()`, and update the pin.

8. **note**: apps/three-surface-poc/src/run-tmpdir.test.ts (whole file).
   - Problem: no case shows that a live run's root survives another run's sweep under `RUN_ROOT_WITH_OWNER`. Liveness is covered only through the shared function with the fixture regex, in fixture-directories.test.ts. No case covers SIGINT or SIGTERM either, though the exit-ordering mutant is the reason the listener is prepended.
   - Repair: add a case that starts the `killed` scenario, waits for READY, runs `clean` concurrently, and asserts the first root still exists before killing it. Add a SIGTERM variant that asserts the root is gone.

9. **note**: docs/evidence/syzygy-3efd-98/temp-leak-guard-mutations-driver.py.txt:30-38.
   - Problem: the driver computes the output `tail` but does not store it, so the record holds exit codes only. A mutant "killed" by an unrelated failure is indistinguishable from one killed by the guard. Under finding 2, for example, a long TMPDIR would kill every GUARD mutant for the wrong reason. The driver used `/home/orca/.tmp/code84` (22 bytes), so this did not happen in the recorded run [Inferred].
   - Repair: store the tail, or the matched failure line, per mutant, and assert that it names the guard's message.

## Counts

2 blocking, 7 notes.
