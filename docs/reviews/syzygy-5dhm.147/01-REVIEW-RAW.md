# Review: syzygy-5dhm.147 runner failure honesty
Reviewed commit: 5ca6ff6ea
Verdict: CONFIRM WITH EXCEPTIONS
Findings: 9

Scope: `git diff origin/main...5ca6ff6ea` (three commits: 2472d5743, 553bc9b32, 5ca6ff6ea).

**Test run.** [Observed] I ran `TMPDIR=/home/orca/.tmp/w-syzygy-5dhm.147 npx vitest run --project integration packages/polaris-dossier/src/benchmark-session-v4-runner.test.ts`. Result: 1 file, 8 of 8 tests passed.

**Criteria**
1. Met [Observed]. `ok` requires exit 0. The `exit-only` test fails a non-zero exit whose reply says no error, and the runner then exits 1.
2. Mostly met [Observed]. A failed turn records `exit`, `signal`, `isError`, `cause`, `resultTail` and `stderrTail`, and usage `'Unknown'` with `usageUnknownReason`. The cause pattern has false positives (finding 1).
3. Met in the code. The doc states more than one probe shows (finding 7).
4. Met for exact credential strings [Observed]. The whole text is screened before the 400-character tail is cut, so a credential at offset 391 was still withheld. Encoded or partial forms are not caught (finding 5).
5. Partly met. It ships as a refreeze and argues that the runner fix is not a rule change. But the exception clause is itself an unrecorded change to the frozen versioning rule (finding 3).
6. Met [Observed]. The test starts the child with `spawn` and a promise; there is no `spawnSync`.
7. Not fully met (findings 2 and 7).

**Other checks** [Observed]
- `rule-6-mutants-r3.json` holds 32 mutants, all `KILLED`. Each `old` fragment occurs exactly once in its file at `e680d22ae`.
- `e680d22ae` is the parent of `1f2a54e44`.
- `protocol-freeze-v4-r4.json` does say "no session or key ran", as the correction states.

## Findings

1. **Medium. `scripts/benchmark_session_v4.mjs:58`: the usage-limit pattern has false positives and a false negative.**
   - [Observed] by probe: `Context limit reached`, `output token limit exceeded`, `see the rate limit section` and `session limit of 30 minutes` all match, so each would be labelled `usage-limit`.
   - The pattern is tested against any failed turn's `result`. That includes an ordinary model answer on a turn that failed for another reason, such as a non-zero exit or missing usage. [Inferred] An answer about psf/requests could plausibly mention rate limits.
   - [Observed] It misses `rate_limit_error`, because of the underscores.
   - Change: drop the bare `limit (reached|exceeded)` and `session limit` alternatives, or tie them to the CLI's own wording (`usage limit reached`, `hit your limit`, `5-hour limit`, `out of extra usage`).
   - Test `result` only when `is_error === true`.
   - Add negative tests: a context-limit message, and an ok-shaped answer that mentions rate limits on an exit-only failure.

2. **Medium. `docs/polaris-generation/BENCHMARK-v4.md:221` cites a file that does not exist.**
   - The doc says "13 of 13 rule-6 mutants killed, `docs/evidence/syzygy-5dhm-147/rule-6-mutants.json`". [Observed] At 5ca6ff6ea there is no `docs/evidence/syzygy-5dhm-147/` directory.
   - The brief excused only the planned freeze record, not this file.
   - Change: commit the mutant record with the r5 freeze, giving each mutant's `old`/`new` and the commit it ran at. Otherwise, mark the figure as pending.

3. **Medium. `docs/polaris-generation/BENCHMARK-v4.md:25-29`: the fifth freeze authorizes itself, and no adoption row records it.**
   - The new exception clause amends the frozen versioning rule ("a change to any part is a new version"). The same commit then uses it ("the fifth freeze is one").
   - The doc argues that the runner fix is not a rule change. It never argues that adding the exception is not one.
   - [Observed] No `AGENT-ADOPTIONS.md` row is in the diff. Row A-416 still says the earlier freezes "ran no session or key", which the new correction calls wrong.
   - Change: add an adoption row covering the refreeze and the exception clause, with a revert command. In that row, note that A-416's statement is superseded for r3. The log is append-only, so do not edit A-416.

4. **Low. `scripts/benchmark_session_v4.mjs:215`: some turns are mislabelled `timed-out`.**
   - `timedOut` is true for any `SIGTERM`.
   - `spawnSync` also sends `killSignal` (`SIGTERM`) when output exceeds `maxBuffer` (`error.code === 'ENOBUFS'`). A `SIGTERM` from outside gets the same label.
   - Before this change only the `timedOut` flag was wrong in these cases. Now `cause` is wrong too.
   - Change: set `timedOut` only when `run.error?.code === 'ETIMEDOUT'`. Give `ENOBUFS` and `ENOENT` their own cause, or set the cause to `Unknown` and log `run.error.code`.

5. **Low. `scripts/benchmark_session_v4.mjs:61-66` and `:131`: encoded or partial credentials pass the screen.**
   - [Observed] by probe: a JSON `-`-escaped copy of the credential is not screened. The `\` breaks the 32-character token run.
   - [Observed] A truncated prefix shorter than 32 characters passes: `Bearer sk-ant-oat01-AAAAbbbbCC…`.
   - Credential values under 20 characters are never collected for screening.
   - [Inferred] The practical risk is low: OAuth tokens use only base64url characters, which `JSON.stringify` does not escape.
   - Change: also screen each value's JSON-escaped and percent-encoded forms. Consider masking any run of 12 or more characters that is a substring of a credential.
   - [Observed] Side effect: long paths without spaces are masked as tokens (`ENOENT: open [withheld: long token]`), which hides diagnostic text. Document this in the header comment.

6. **Low. `scripts/benchmark_session_v4.mjs:207`: non-JSON stdout is lost.**
   - When stdout is not JSON, `reply` is null, `resultTail` is `''`, and nothing of stdout is kept. This happens with a plain-text CLI error, or with output cut off by `maxBuffer`.
   - The cause `no-reply` is honest, but the diagnosis is lost.
   - Change: when `reply === null`, record a screened `stdoutTail`.

7. **Low. `docs/polaris-generation/BENCHMARK-v4.md:220-221` labels its claims too strongly.**
   - The sentence "`claude -p --output-format json` reports a refused turn that way" generalizes from one probe with an unknown model. The general claim is [Inferred]; only the probe itself is [Observed].
   - The doc never says that the four failed calibration sessions' own cause remains Unknown, since their `result` was never logged (VIS-2).
   - The [Observed] calibration claims name no record a reader could re-check (rule 11). These claims include the runs `run-27945a31…` and `run-7de9ded9…`, and which sessions failed.

8. **Nit. `scripts/benchmark_session_v4.mjs:35`, `:234`, and the "Sessions, models and budgets" paragraph of BENCHMARK-v4.md.**
   - `exit` and `signal` are bwrap's process status, not the agent tool's.
   - [Inferred] For a kill inside the sandbox, `signal` is therefore null in practice.
   - Change: say "the sandbox's exit code and signal".

9. **Nit. `packages/polaris-dossier/src/benchmark-session-v4-runner.test.ts`: coverage gaps.**
   - No case covers `timed-out`, `credential-copy-deleted`, or a non-null `signal`.
   - No negative case exists for the usage-limit pattern (see finding 1).
   - No case places a credential across the 400-character boundary. The code handles it, but nothing pins it.
   - Change: add a boundary case. For the timeout, add a stand-in that sleeps past a fractional `--turn` limit, such as `=0.01`.

I edited nothing in the worktree. My probe files are in `/home/orca/.tmp/w-syzygy-5dhm.147/rev/`.
