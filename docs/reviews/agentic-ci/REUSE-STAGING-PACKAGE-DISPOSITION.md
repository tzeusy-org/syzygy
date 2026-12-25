# What was done about the reuse, staging and packaging review

The review is `REUSE-STAGING-PACKAGE-RAW.md`, verdict `REVISE`, bound to commit
`347b72e707da5e2e0722097355f8b45f97e3971c`. It was one round. The fixes below came after it and have not been reviewed again.

| Finding | Repair |
|---|---|
| H1: a reused `build` left no files for later checks | a check marked `makes_files` always runs |
| H2: a test runner the host killed counted as the commit's failure | `run_tests.mjs`, `clean_build.mjs` and `run_battery.py` pass the kill on as exit 137; a failure during which the host ran out of memory gives no verdict; `CONTRIBUTING.md` says how to clear a record |
| M1: a pass was reused after npm changed | npm, corepack and the host's list of installed packages are part of every key |
| M2: checks found undeclared programs by name | node's own `bin` directory is off the path; the policy names the one exception |
| M3: a failure did not withdraw another tree's pass | a tree's pass names its keys and does not hold once one of them has failed |
| L1: failure records expired silently | use renews a record, and the policy states the 30 days |
| L5: an interrupted run left its work behind | the next run removes a work directory whose owner is gone |
| L6: any log that named `ENOSPC` blamed the host | only the system's own message does |
| M4: the compatibility check missed lost entries | a shorter list or a vanished map entry fails it |
| L2: the package verifier claimed more than it checked | it refuses any byte that is neither content nor a plain header, and says which directories it searches for |
| L3: the build saw the user's home path | the build has a fixed home, so the self-test's two builds differ in it too |
| L4: a staging file could prove nothing and pass | empty expectations are refused |

[Observed] Each repair in `gate.py` was broken on purpose on 2026-12-25, eight
breakages in all, and the self-test caught every one. A Vitest process killed
by hand gave exit 137.
