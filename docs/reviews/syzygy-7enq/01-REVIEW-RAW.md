# Review: syzygy-7enq launched-run credential removal
Verdict: CONFIRM WITH EXCEPTIONS
Reviewed commit: 36e819b8c
Reviewer: fresh-context subagent

Scope: `git show 36e819b8c` (parent 137f3f5a7): packages/polaris-dossier/src/agent-credential.ts (new),
agent-credential.test.ts (new), benchmark-session-runner.test.ts (new), polaris.ts, vitest.tiers.ts. The runner script was read
at `origin/agent/syzygy-5dhm.143:scripts/benchmark_session.mjs` (99e821e8b). Governing clause read:
REQ-polaris-generation-048, the paragraph beginning "The existing run core, marker and local supervisor state" and the one after it.

Run: `npx vitest run packages/polaris-dossier/src/agent-credential.test.ts` at 36e819b8c, TMPDIR=/home/orca/.tmp/w-syzygy-7enq-review:
[Observed] 1 file, 7 tests, all passed. The runner test was reviewed by reading only (the script is absent from this tree).

Exit-path sweep of polaris.ts [Observed, by reading]: `stop` (280), the `onExit` signal handler (337), the launch `catch`/rethrow
(357), the launch-refusal path (360) and the loop's end (977, reached by every `break` in `loop`; `loop` has no other `return`
before it) each call `endRoleSessions`. Credentials are copied only in `prepareAgentHome`, called only from `launchSession`, so the
pre-launch `fail`/`refuse` returns in `supervise` have nothing to remove. `--resume` re-copies through `prepareAgentHome` (copy only
when absent). `--stop` calls `endRoleSessions` whether or not the tmux session is alive, so it also cleans a run whose supervisor died.
No path removes the file while its role window is still meant to run: every call kills the four role windows first. Close and status
read only `projects/` transcripts (session-usage.ts:153-165), which stay.

## Findings

1. **non-blocking (landing condition)** — vitest.tiers.ts:86, packages/polaris-dossier/src/benchmark-session-runner.test.ts:16.
   Evidence: the test is placed in INTEGRATION_TESTS and spawns `scripts/benchmark_session.mjs`, which `git ls-tree origin/main`
   shows is not on main; `.github/workflows/node-ci.yml:171-173` runs `npm run test:integration` in CI. Until PR #1143 lands, every
   case fails (node exits 1 with a module-not-found, so `probes` is empty and `status` is not 0).
   Repair: land this after #1143 (or stack the branch on it); do not add a skip, which would let the pin pass vacuously.

2. **non-blocking** — packages/polaris-dossier/src/agent-credential.ts:36-42 with polaris.ts:279-280 and 336-337.
   Evidence: `stop` runs `tmux kill-session`, which SIGHUPs the supervisor; its `onExit` runs `endRoleSessions` concurrently with
   `stop`'s own call. If the supervisor unlinks between `stop`'s `lstatSync(file)` and `unlinkSync(file)`, `unlinkSync` throws
   ENOENT and `stop` prints `NOT removed: <role> (... cannot be removed (ENOENT))` for a file that is gone. This errs toward failure
   (never a false "removed", so VIS-2 holds), but it is a false alarm on the most common stop route; and when the supervisor wins the
   race outright, `stop` reports "no agent credential copy was left to remove", which is true but hides that a copy was removed.
   Repair: map ENOENT from `unlinkSync` to `absent`; add a unit case (lstat a file, delete it, then unlink, via an injectable unlink
   or by asserting the ENOENT branch).

3. **non-blocking** — polaris.ts:336-337.
   Evidence: `onExit` discards the `CredentialRemoval[]`. When the operator ends a run with `tmux kill-session` (the stop route the
   start message itself advertises, polaris.ts:194), a failed removal is reported nowhere: not on screen (the window is dying), not
   on stdout, not in state. Nothing is misreported, but a copy left behind is silent, against the bead's "failures are reported".
   Repair: on a failure, write the `credentialRemovalLine` to stderr and/or record the failed roles in the saved state, so a later
   `--stop`/`--resume`/status can surface it; alternatively state the limitation in the docstring at polaris.ts:570-575.

4. **note** — polaris.ts:576-583, agent-credential.ts:26-42.
   Evidence: `killWindow` is fire-and-forget (`spawnSync('tmux', ['kill-window' …])`, status ignored); tmux sends SIGHUP and returns
   without waiting for the pane's process to exit. So "each window is killed before the copies go" is a requested kill, not an
   observed termination. A session process that outlives the SIGHUP for a moment (a) could rewrite `.credentials.json` after removal
   (the agent tool writes that file when it refreshes its token), leaving a copy the line has reported removed, and (b) holds write
   access to its home and could swap `.claude` for a symbolic link between the `lstatSync(dir)` check and `unlinkSync(file)`, so
   the unlink resolves through the link (e.g. to another `.credentials.json` reachable by host path, including the operator's own).
   (b) is a deletion, never a disclosure, and needs a hostile, still-running session winning a sub-millisecond race. The docstring's
   "Links are not followed" holds only for a quiescent home.
   Repair (either): wait for each recorded pane pid (`state.launches[].pid`) to exit, with a bound, before removing, and report
   Unknown when it does not; and/or re-`lstat` the file after unlink and report `failed` if anything stands there again. Recording
   the residual in the docstring is the minimum.

5. **note** — polaris.ts:570-578 versus acceptance criterion 1 ("when the session ends").
   Evidence: removal happens when the *run* ends, not when an individual role's session ends; a role whose agent exits mid-run
   (windows use `remain-on-exit on`, polaris.ts:192) keeps its copy until the run ends. A supervisor killed by SIGKILL, an OOM kill
   or a host reboot runs no handler, so copies stay until the operator runs `--stop`. Both are reasonable bounds for this change.
   Repair: say so in the bead close / PR text as residuals (nothing sweeps a crashed run's copies except `--stop`).

6. **note** — packages/polaris-dossier/src/agent-credential.test.ts:115-137 (source pin).
   Evidence: the pin checks call counts (stop 1, loop 1, supervise 3) and three regexes. It would catch deleting any call, the old
   loop line returning, or the catch losing its call. It would not catch: moving the loop's call inside the `while` body (removal
   before close reads anything; transcripts are kept, so harmless today), narrowing the `try` so a later launch is outside it, or
   registering the signal handlers after the launches. Given `supervise` is not unit-drivable, a text pin is acceptable.
   Repair (optional): assert in `body('loop')` that the `endRoleSessions(` index is after the last `break;` and before `run ended`;
   assert in `body('supervise')` that `process.on('SIGHUP'` precedes `try {`, and that `for (const plan of state.sessions)` lies
   between `try {` and `} catch (cause)`.

7. **note (test strength, positive)** — agent-credential.test.ts:39-112; benchmark-session-runner.test.ts:76-116.
   Evidence: each removeAgentCredential case would fail on a plausible bug: following a home or `.claude` link (target file
   checked unchanged), following a link at the credential path (target checked unchanged), removing transcripts or seed (existence
   and byte-identical `sessionUsage` JSON), reporting `removed` twice (second call must be `absent`), and killing after removal
   (the kill callback asserts all four copies still stand). The runner test drives the frozen script unchanged through a stand-in
   `bwrap` on PATH and a fixture HOME; it pins home placement (`<work>.home`, outside --work and every --read), modes 0700/0700/0600,
   the copy's digest, HOME/CLAUDE_CONFIG_DIR, the five deny rules, the purge (nested file deleted, sibling kept, log
   `credentialCopiesDeleted: 1`, exit 1, synthetic secret absent from log and stdout) and home removal for ok/leak/fail, plus the
   operator file's digest unchanged. Stdout, not stderr, is checked for the secret; the script's `stderrTail` goes into the log,
   which is checked. All directories are `tempDir` fixtures [Observed]; no real `run-*.agents` path is opened.

8. **note (pre-existing, out of scope)** — polaris.ts:283.
   Evidence: `--stop` prints "every session it started has ended" without observing any termination (kill status unchecked).
   REQ-polaris-generation-048 says "The supervisor SHALL report only the terminations for which it observed adequate evidence,
   including during automatic cleanup." The change did not introduce this sentence but now places the credential line beside it.
   Repair: file a bead; not for this change.

9. **note (specification question)** — openspec/changes/dossier-url-supervisor-alignment/proposed/polaris-generation/spec.md,
   the two named paragraphs.
   Evidence: neither paragraph, nor any other line of that spec matching `credential` (swept: 16 hits), states that a role's home
   holds a copy of the operator's agent-tool credential, or its lifetime; the clause pins lifecycle semantics (stop/resume/attach),
   honest reporting ("Failed or unchecked termination remains failed or Unknown, with its reason"; "Missing or inconsistent evidence
   SHALL NOT be presented as successful cleanup") and "report … without copying credential or withheld content". The change removes
   an unstated local file, never prints its value, reports `removed` only after a successful unlink and every failure with its reason,
   and leaves resume semantics as stated (re-copy on relaunch). [Inferred] No amendment is needed: the behaviour is within the
   clause and honours its reporting sentences. Whether it is a "behavior-changing fix" needing an `AGENT-ADOPTIONS.md` row
   (AGENTS.md Orientation) is a judgement the PR should state; no row is in the commit (`grep -rln 7enq .syzygy openspec docs`
   finds none). Suggest one sentence in the PR saying why none is needed (local hardening, no specified output changed), or a row.

10. **note (criteria 4)** — Evidence: no secret screening code is touched (diff is limited to the five files above); no code path
    reads the credential file's bytes (`lstat`/`unlink` only); reports carry role names, paths and errno codes only.

## Summary

All five exits that can follow a credential copy call `endRoleSessions`, which kills the role windows and then unlinks only the
credential file, leaving the transcripts session usage reads; reporting never turns a failure into "removed". Exceptions: the
runner test cannot pass in CI until #1143 lands (1); a `--stop`/supervisor race can report a false ENOENT failure (2); signal-path
failures are silent (3); and kill is unobserved, leaving a narrow re-copy/TOCTOU window for a session that survives SIGHUP (4).
No specification amendment is needed.
