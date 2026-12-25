# What was done about the gate, land and watch review

The review is `GATE-LAND-WATCH-RAW.md`, verdict `REVISE`, bound to commit
`3fb3931020810c0e920e618d126f303c2c1c4d6e`. It was one round. The fixes below came after it and have not been reviewed again.

| Findings | Repair |
|---|---|
| Watcher misses a push around `land`, a gate that does nothing, or a head no run judged | `watch.py` checks every commit since the last judged head and requires a fresh marker; the workflow finds the last run that reached a verdict |
| Repository defects reported as the host's fault | the gate compares the lockfile with every `package.json` and reads `checks.json` strictly before it installs |
| A check could change the files it judges | the snapshot is compared with the commit after each phase |
| Tests could be hidden or muted | `lint.py` refuses stray test names, retries and skips |
| `land` could misread a push, follow tags, or overwrite an ignored file | the remote's `main` decides, tags are never followed, and the local branch stays put when a file is in the way |
| Unpublished tags could change a verdict | `land` gives the gate the published tags only |
| A second try could turn a failure into a pass | failures are remembered per tree and reported as `FLAKY` |
| Assertions on wall-clock time | removed from `session-runner.test.ts` and `site-audit.test.ts` |
| Deliberate breakages of the gate survived its tests | `scripts/agentic_ci/selftest.py` runs the real gate on synthetic repositories |

[Observed] 26 deliberate breakages of `gate.py`, `land.py` and `watch.py` were
each caught by at least one test on 2026-12-25. Three survived the first run
and were caught after their tests were sharpened.

[Unknown] The scheduled workflow has not run on GitHub yet.
