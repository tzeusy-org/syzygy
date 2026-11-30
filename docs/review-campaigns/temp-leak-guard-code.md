# Temp-directory leak guard, code

## Patterns

- `syzygy-3efd-98/R98-CODE-REVIEW-RAW\.md`

## What was under review

[Observed] The temp-directory leak fix of syzygy-3efd.98 (PR #1089): one temp root per Vitest run (`vitest.run-tmpdir.ts`, its global setup, `fixture-directories.ts`), the battery's per-command temp directory (`scripts/run_status_battery.py`), the browser scenarios' cleanup, and the guard test `apps/three-surface-poc/src/run-tmpdir.test.ts`, on branch `agent/syzygy-3efd.98` at `6e9a369fa`. Test hygiene: no specification and no adoption row.

## Last verdict of record, and where the findings landed

[Observed] Code review 1 records `REVISE` (`syzygy-3efd-98/R98-CODE-REVIEW-RAW.md:2`) with two blocking findings and seven notes, repaired in one round at `0f21d9f91` (no confirmation round under D10):

- 1 (21-character exemption, blocking): the census now exempts each Vitest project directory by its exact name, read from `project.vitest.projects` and the root project's `tmpDir`, plus `node-compile-cache`; a `dossier-choice-` leak (15-byte prefix, 21-character name) fails the run (case `leak15`, mutant `census-by-shape`).
- 2 (socket budget, blocking): the root is `sz-<pid>-<namespace>` in base 36 with no random part, at most 16 bytes, so it costs 17 bytes of a socket path instead of 31; a name already taken is a dead process's (a live pid is unique in its namespace) and is replaced. Each tier's global setup refuses to start when its longest known socket (the broker's for integration, Chrome's SingletonSocket for e2e and live) would pass 107 bytes, naming the TMPDIR budget. `coverage-hold-flow.test.ts` passes at a 43-byte TMPDIR.
- 3 (stale exemption): a KNOWN_LEAKS command that passes and leaves nothing fails with exit 71, naming the exemption to remove.
- 4 (SIGHUP): `enterRunRoot` makes SIGHUP exit with 129, so the exit listener removes the root; the header names SIGINT, SIGTERM and SIGHUP.
- 5 (nested-Vitest comment): it states both cases, an inherited `VITEST_WORKER_ID` (no root, the outer census) and a stripped one (its own root and census).
- 6 (compile cache in the battery): the battery ignores `node-compile-cache`, the Vitest census's one by-design name.
- 7 (empty sweep): the fixture global setup now sweeps the root's parent (`SYZYGY_VITEST_RUN_PARENT`), and `enterRunRoot` sweeps only dead run roots; a test pins the parent.
- 8 (cases): a live run's root survives a concurrent run's sweep and goes once that run is killed outright; SIGINT, SIGTERM and SIGHUP each remove the root.
- 9 (mutation evidence): round 2 stores each mutant's failing tests or assertion lines, and counts a mutant killed only when they match the guard's own test or message.
