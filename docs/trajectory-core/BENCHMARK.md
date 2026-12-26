# Trajectory Core CLI — Benchmark Report

[Observed] Measured on `2026-12-26` on Node `v24.6.0` using `packages/trajectory-core/bin/trajectory.mjs benchmark --synthetic --repos ...` (read-only `bd --readonly --sandbox` with independent `bd count` cross-check + isolated `git --no-optional-locks --no-replace-objects`; metadata mode without per-item `bd history` loops). Single-run wall-clock observations on live local checkouts; each real-repository row is bound below to its observed Git HEAD prefix and content SHA-256 prefix. All size units in both tables use binary divisors (`KiB = bytes / 1024`, `MiB = bytes / 1024^2`).

## Baseline (before compact HTML, SCC-bitset reach & screener deduplication)

| Subject | Kind | Items | Live | Blocked (unlinked) | Cycles | Commits (items matched)* | Withheld* | Collect ms | Graph ms | Render ms | Stage Total ms | HTML KiB | Gzip KiB | Cur RSS MiB | Issues | Static Scan |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| synthetic-100 | synthetic | 100 | 31 | 2 (1) | 1 | 0 (0) | 1 | 0 | 0.44 | 1.29 | 4.53 | 143.0 | 31.3 | 74.3 | 0 | PASS |
| synthetic-1000 | synthetic | 1000 | 286 | 26 (14) | 1 | 0 (0) | 1 | 0 | 0.95 | 5.96 | 12.71 | 593.1 | 64.3 | 83.5 | 0 | PASS |
| synthetic-5000 | synthetic | 5000 | 1406 | 127 (72) | 1 | 0 (0) | 1 | 0 | 2.93 | 31.32 | 50.35 | 2614.4 | 196.8 | 122.2 | 0 | PASS |
| ontological | real-repo | 1309 | 113 | 20 (15) | 0 | 1325 (915) | 56 | 2076.08 | 0.48 | 20.29 | 2101.87 | 3041.1 | 856.7 | 216.1 | 0 | PASS |
| syzygy | real-repo | 1997 | 152 | 37 (33) | 0 | 7475 (1000) | 234 | 5371.92 | 0.57 | 57.74 | 5437.27 | 10137.4 | 3076.0 | 346.2 | 0 | PASS |
| butlers | real-repo | 11915 | 76 | 12 (12) | 0 | 9131 (4873) | 1448 | 20468.96 | 3.12 | 224.45 | 20737.74 | 38317.8 | 11165.0 | 604.7 | 0 | PASS |
| homelab | real-repo | 297 | 88 | 7 (6) | 0 | 1133 (58) | 5 | 817.77 | 0.20 | 3.38 | 822.70 | 746.9 | 218.8 | 612.4 | 0 | PASS |

*\*Baseline notes: the baseline table counted items with commit references under the commit-match column and double-counted withheld titles inside `withheldFields`. Both are corrected in Current below. Historical baseline numbers are unchanged; column labels are standardized to KiB/MiB to match the actual `1024` divisors.*

## Payload profile that motivated compaction

- `ontological`: 1,309 items (0 closed >30d) — `items` 505 KiB, `details` 2,271 KiB, `gitrefs` 168 KiB
- `syzygy`: 1,997 items (1,153 closed >30d) — `items` 1,010 KiB, `details` 7,876 KiB (**4,092 KiB** from >30d closed prose), `gitrefs` 1,147 KiB
- `butlers`: 11,915 items (10,374 closed >30d) — `items` 4,454 KiB, `details` 32,695 KiB (**25,761 KiB** from >30d closed prose), `gitrefs` 1,014 KiB

## Current (compact-closed HTML + active-vertex SCC-bitset reach + `bd count` cross-check + SEC-5 subject screening)

Measured `2026-12-26T08:58:07.632Z` on Node `v24.6.0` (solo uncontended run):
- `Tracker (complete)`: observed `coverage.trackerStatus` and `coverage.populationComplete` (on real Beads repos, independently cross-checked against `bd --readonly --sandbox --json count`).
- `Rev / Digest`: pinned Git HEAD SHA prefix and canonical content SHA-256 prefix for each measured snapshot.
- `Commits (matched / items / withheld)`: scanned commit subjects, distinct admitted commits matching `>= 1` item ID, distinct items with `>= 1` commit mention, and directly observed commit subjects matching an item ID that were excluded fail-closed by SEC-5 screening (`coverage.withheldCommitSubjects`).
- `Cur/Max RSS MiB`: current `process.memoryUsage().rss` vs OS `process.resourceUsage().maxRSS` (cumulative across sequential rows in one process; on Linux `ru_maxrss` also reflects the parent process fork floor until exceeded).
- `Stage Total ms`: sum of `collect + areas + graph + validate + siteExport + render` reusing one prepared `DependencyIndex` (excludes gzip compression and disk writes; single-run wall clock varies with host load).
- `Checks`: requires `collectionOk` (`trackerStatus === 'read'` and `populationComplete === true`), `0` validation issues, exact reach assertions (`3999 / 1999 / 0`) on `live-chain-4000`, `0` external static asset URLs outside the JSON payload, and exact `</script>` tag count (`2`). Static scanning is a narrow regression check, not a complete XSS proof.

| Subject | Kind | Tracker (complete) | Rev / Digest | Items | Live | Blocked (unlinked) | Cycles | Commits (matched / items / withheld) | Withheld (fields+titles) | Collect ms | Graph ms | Render ms | Stage Total ms | HTML KiB | Gzip KiB | Cur/Max RSS MiB | Checks |
|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| synthetic-100 | synthetic | read (yes) | `000000000000` / `synthetic` | 100 | 31 | 2 (1) | 1 | 0 (0 / 0 / 0) | 1 (1+0) | 0 | 4.94 | 4.45 | 19.38 | 180.2 | 39.9 | 72.3/432.4 | PASS |
| synthetic-1000 | synthetic | read (yes) | `000000000000` / `synthetic` | 1000 | 286 | 26 (14) | 1 | 0 (0 / 0 / 0) | 1 (1+0) | 0 | 3.00 | 19.58 | 59.52 | 678.2 | 73.5 | 81.1/432.4 | PASS |
| synthetic-5000 | synthetic | read (yes) | `000000000000` / `synthetic` | 5000 | 1406 | 127 (72) | 1 | 0 (0 / 0 / 0) | 1 (1+0) | 0 | 10.93 | 111.00 | 262.38 | 2914.6 | 207.6 | 116.4/432.4 | PASS |
| live-chain-4000 | synthetic | read (yes) | `000000000000` / `synthetic` | 4000 | 4000 | 3999 (0) | 0 | 0 (0 / 0 / 0) | 0 (0+0) | 0 | 58.07 | 58.18 | 228.03 | 2117.6 | 175.0 | 132.1/432.4 | PASS |
| homelab | real-repo | read (yes) | `28b8f1fa3431` / `c569180c7232` | 297 | 88 | 7 (6) | 0 | 1133 (129 / 58 / 0) | 4 (4+0) | 1703.92 | 7.99 | 30.25 | 1765.95 | 804.8 | 230.9 | 156.8/432.4 | PASS |
| ontological | real-repo | read (yes) | `b4cc4cb1eac7` / `4b4414502530` | 1315 | 107 | 17 (12) | 0 | 1325 (918 / 914 / 0) | 54 (53+1) | 2776.23 | 0.92 | 52.71 | 2855.99 | 3195.3 | 912.6 | 232.3/432.4 | PASS |
| syzygy | real-repo | read (yes) | `2fbe09d5bc37` / `c9db1eeb3d9c` | 1998 | 150 | 37 (33) | 0 | 7475 (5825 / 1001 / 6) | 228 (221+7) | 9137.20 | 2.27 | 107.28 | 9302.04 | 6462.7 | 1866.4 | 309.0/432.4 | PASS |
| butlers | real-repo | read (yes) | `7fdbf7feb4af` / `2df4c04094ba` | 11922 | 62 | 11 (11) | 0 | 9138 (5289 / 4823 / 54) | 1374 (1294+80) | 31912.54 | 7.20 | 368.95 | 32529.19 | 15315.8 | 3808.2 | 474.0/567.6 | PASS |

## Key Measured Deltas

- **`butlers` (11,922 items):** HTML `38,317.8 → 15,315.8 KiB` (`37.42 → 14.96 MiB`, **−60.0%**), Gzip `11,165.0 → 3,808.2 KiB` (`10.90 → 3.72 MiB`, **−65.9%**).
- **`syzygy` (1,998 items):** HTML `10,137.4 → 6,462.7 KiB` (`9.90 → 6.31 MiB`, **−36.2%**), Gzip `3,076.0 → 1,866.4 KiB` (`3.00 → 1.82 MiB`, **−39.3%**).
- **Sparse vs dense reach (`active-vertex` SCC condensation + striped 32-bit bitset DP):** `synthetic-5000` graph build ran in `10.93 ms`, `butlers` in `7.20 ms`, and the worst-case 4,000-node single blocking chain (`live-chain-4000`) computed and asserted exact transitive reach (`3999`, `1999`, `0`) in `58.07 ms`.
- **Direct SEC-5 commit-subject accounting:** direct `coverage.withheldCommitSubjects` counting observed `0` withheld matching commit subjects on `homelab` and `ontological`, `6` on `syzygy`, and `54` on `butlers`. Because withheld matching subjects could reference items with `0` admitted mentions, `toSiteContract()` marks zero-mention items `commitMentions: 'unknown'` whenever `withheldCommitSubjects > 0` (`VIS-2`).
- **Remaining bottleneck:** Collection (`bd list --all` + SEC-5 secret/active-content screening over 11.9k items) dominates wall-clock time on large repos.
- **Pass criteria:** All 8 benchmark subjects passed `collectionOk`, `0` validation issues, exact chain reach assertions, `0` `</script>` breakouts, and `0` external static asset URLs.

## Headless Chromium E2E Verification

Reproducible via `packages/trajectory-core/scripts/verify-browser.mjs` (prerequisites: `playwright-core` on `NODE_PATH` or `PLAYWRIGHT_CORE_PATH`, and Chromium under `~/.cache/ms-playwright` or `CHROMIUM_PATH`):
- `homelab`, `ontological`, `syzygy`, `butlers` (11,922 items, `613 ms` load), and `homelab-git-only`: `0` console/page errors, `0` external network requests, `0` horizontal overflow on **all 4 tabs** at both desktop (`1440×900`) and mobile (`390×844`), verified exact `${repoUrl}/commit/<sha>` `href` destinations (`2`/`1`/`2`/`3`/`15`), verified dark mode persistence across page reload (`data-dark`), verified keyboard tab focus restoration across all 4 tabs on `hashchange` (`.tabs a.active`), and verified `/` browse modal.
- Live loopback `--serve` authenticated bootstrap & feedback retry idempotency test (`live-serve-retry-idempotency`): verified unauthenticated `GET /` returns `401` (`unauthBlocked: true`), tokenized URL `/?token=<hex>` sets `HttpOnly; SameSite=Strict` session cookie and strips `?token=` from the browser URL bar (`urlStripped: true`), dropped first `POST /feedback` confirmation after server persistence, and verified retry reused the identical 32-hex `request` ID and persisted exactly `1` note across reload (`serveErrors: []`).

## Reproduce

```sh
node packages/trajectory-core/bin/trajectory.mjs benchmark --synthetic --repos /path/to/repo1,/path/to/repo2
PLAYWRIGHT_CORE_PATH=/path/to/playwright-core node packages/trajectory-core/scripts/verify-browser.mjs /path/to/repo1 /path/to/repo2
```
