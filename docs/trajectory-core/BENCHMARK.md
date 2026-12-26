# Trajectory Core CLI — Benchmark Report

[Observed] Measured on `2026-12-26` on Node `v24.6.0` using `packages/trajectory-core/bin/trajectory.mjs benchmark --synthetic --repos ...` (read-only `bd --readonly --sandbox` + isolated `git --no-optional-locks --no-replace-objects`; metadata mode without per-item `bd history` loops). Single-run wall-clock observations on live local checkouts; each real-repository row is bound below to its observed Git HEAD prefix and content SHA-256 prefix.

## Baseline (before compact HTML, SCC-bitset reach & screener deduplication)

| Subject | Kind | Items | Live | Blocked (unlinked) | Cycles | Commits (items matched)* | Withheld* | Collect ms | Graph ms | Render ms | Stage Total ms | HTML KB | Gzip KB | Cur RSS MB | Issues | Static Scan |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| synthetic-100 | synthetic | 100 | 31 | 2 (1) | 1 | 0 (0) | 1 | 0 | 0.44 | 1.29 | 4.53 | 143.0 | 31.3 | 74.3 | 0 | PASS |
| synthetic-1000 | synthetic | 1000 | 286 | 26 (14) | 1 | 0 (0) | 1 | 0 | 0.95 | 5.96 | 12.71 | 593.1 | 64.3 | 83.5 | 0 | PASS |
| synthetic-5000 | synthetic | 5000 | 1406 | 127 (72) | 1 | 0 (0) | 1 | 0 | 2.93 | 31.32 | 50.35 | 2614.4 | 196.8 | 122.2 | 0 | PASS |
| ontological | real-repo | 1309 | 113 | 20 (15) | 0 | 1325 (915) | 56 | 2076.08 | 0.48 | 20.29 | 2101.87 | 3041.1 | 856.7 | 216.1 | 0 | PASS |
| syzygy | real-repo | 1997 | 152 | 37 (33) | 0 | 7475 (1000) | 234 | 5371.92 | 0.57 | 57.74 | 5437.27 | 10137.4 | 3076.0 | 346.2 | 0 | PASS |
| butlers | real-repo | 11915 | 76 | 12 (12) | 0 | 9131 (4873) | 1448 | 20468.96 | 3.12 | 224.45 | 20737.74 | 38317.8 | 11165.0 | 604.7 | 0 | PASS |
| homelab | real-repo | 297 | 88 | 7 (6) | 0 | 1133 (58) | 5 | 817.77 | 0.20 | 3.38 | 822.70 | 746.9 | 218.8 | 612.4 | 0 | PASS |

*\*Baseline notes: the baseline table counted items with commit references under the commit-match column and double-counted withheld titles inside `withheldFields`. Both are corrected in Current below.*

## Payload profile that motivated compaction

- `ontological`: 1,309 items (0 closed >30d) — `items` 505 KB, `details` 2,271 KB, `gitrefs` 168 KB
- `syzygy`: 1,997 items (1,153 closed >30d) — `items` 1,010 KB, `details` 7,876 KB (**4,092 KB** from >30d closed prose), `gitrefs` 1,147 KB
- `butlers`: 11,915 items (10,374 closed >30d) — `items` 4,454 KB, `details` 32,695 KB (**25,761 KB** from >30d closed prose), `gitrefs` 1,014 KB

## Current (compact-closed HTML + SCC-bitset reach + single prepared DependencyIndex + SEC-5 subject screening)

Measured `2026-12-26T08:18:02.801Z` on Node `v24.6.0`:
- `Rev / Digest`: pinned Git HEAD SHA prefix and canonical content SHA-256 prefix for each measured snapshot.
- `Commits (matched / items)`: scanned commit subjects, distinct admitted commits matching `>= 1` item ID (after SEC-5 screening and slash/colon token matching), and distinct items with `>= 1` commit mention.
- `Cur/Max RSS MB`: current `process.memoryUsage().rss` vs OS `process.resourceUsage().maxRSS` (cumulative across sequential rows in one process; on Linux `ru_maxrss` also reflects the parent process fork floor until exceeded).
- `Stage Total ms`: sum of `collect + areas + graph + validate + siteExport + render` reusing one prepared `DependencyIndex` (excludes gzip compression and disk writes; single-run wall clock varies with host load).
- `Checks`: requires `0` validation issues, exact reach assertions (`3999 / 1999 / 0`) on `live-chain-4000`, `0` external static asset URLs outside the JSON payload, and exact `</script>` tag count (`2`). Static scanning is a narrow regression check, not a complete XSS proof.

| Subject | Kind | Rev / Digest | Items | Live | Blocked (unlinked) | Cycles | Commits (matched / items) | Withheld (fields+titles) | Collect ms | Graph ms | Render ms | Stage Total ms | HTML KB | Gzip KB | Cur/Max RSS MB | Checks |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| synthetic-100 | synthetic | `000000000000` / `synthetic` | 100 | 31 | 2 (1) | 1 | 0 (0 / 0) | 1 (1+0) | 0 | 9.97 | 18.81 | 51.12 | 176.1 | 39.0 | 70.4/432.4 | PASS |
| synthetic-1000 | synthetic | `000000000000` / `synthetic` | 1000 | 286 | 26 (14) | 1 | 0 (0 / 0) | 1 (1+0) | 0 | 6.70 | 47.00 | 106.69 | 673.6 | 72.5 | 79.5/432.4 | PASS |
| synthetic-5000 | synthetic | `000000000000` / `synthetic` | 5000 | 1406 | 127 (72) | 1 | 0 (0 / 0) | 1 (1+0) | 0 | 57.74 | 109.36 | 319.59 | 2907.3 | 205.8 | 119.9/432.4 | PASS |
| live-chain-4000 | synthetic | `000000000000` / `synthetic` | 4000 | 4000 | 3999 (0) | 0 | 0 (0 / 0) | 0 (0+0) | 0 | 50.77 | 94.36 | 272.28 | 2113.7 | 174.1 | 143.1/432.4 | PASS |
| homelab | real-repo | `28b8f1fa3431` / `c2dcee8d6743` | 297 | 88 | 7 (6) | 0 | 1133 (129 / 58) | 4 (4+0) | 1763.25 | 6.00 | 27.77 | 1820.68 | 800.7 | 230.0 | 164.4/432.4 | PASS |
| ontological | real-repo | `b4cc4cb1eac7` / `500830665d27` | 1313 | 107 | 17 (12) | 0 | 1325 (918 / 914) | 54 (53+1) | 3548.05 | 0.84 | 70.52 | 3671.90 | 3188.0 | 911.0 | 226.6/432.4 | PASS |
| syzygy | real-repo | `2fbe09d5bc37` / `61d7ef027c2e` | 1998 | 150 | 37 (33) | 0 | 7475 (5825 / 1001) | 228 (221+7) | 8267.01 | 1.36 | 83.53 | 8377.53 | 6458.7 | 1865.9 | 306.9/432.4 | PASS |
| butlers | real-repo | `7fdbf7feb4af` / `c3f2900d28ec` | 11916 | 61 | 11 (11) | 0 | 9138 (5289 / 4823) | 1373 (1293+80) | 32011.94 | 6.98 | 307.24 | 32561.72 | 15305.1 | 3809.6 | 468.3/563.1 | PASS |

## Key Measured Deltas

- **`butlers` (11,916 items):** HTML `38.3 → 15.3 MB` (**−60.1%**), Gzip `11.2 → 3.8 MB` (**−65.9%**).
- **`syzygy` (1,998 items):** HTML `10.1 → 6.5 MB` (**−36.3%**), Gzip `3.1 → 1.9 MB` (**−39.3%**).
- **Deep live chain (`live-chain-4000`, 4,000 live items in a single blocking chain):** iterative Tarjan SCC condensation + striped 32-bit bitset DP computed and asserted exact transitive reach (`3999`, `1999`, `0`) in `50.77 ms` on this run (`6.98 ms` on `butlers`).
- **Commit matching vs SEC-5 screening:** slash/colon token matching increased matched commits on `homelab` (`69 → 129`) and `syzygy` (`4,925 → 5,825`), while screening commit subjects before association excluded `38` withheld commit subjects on `butlers` (`5,327 → 5,289`).
- **Remaining bottleneck:** Collection (`bd list --all` + SEC-5 secret/active-content screening over 11.9k items) dominates wall-clock time on large repos.
- **Pass criteria:** All 8 benchmark subjects passed `0` validation issues, exact chain reach assertions, `0` `</script>` breakouts, and `0` external static asset URLs.

## Headless Chromium E2E Verification

Reproducible via `packages/trajectory-core/scripts/verify-browser.mjs` (prerequisites: `playwright-core` on `NODE_PATH` or `PLAYWRIGHT_CORE_PATH`, and Chromium under `~/.cache/ms-playwright` or `CHROMIUM_PATH`):
- `homelab`, `ontological`, `syzygy`, `butlers` (11,916 items), and `homelab-git-only`: `0` console/page errors, `0` external network requests, `0` horizontal overflow on **all 4 tabs** at both desktop (`1440×900`) and mobile (`390×844`), verified real commit `href`s (`2`/`1`/`2`/`3`/`15`), verified dark mode toggle (`data-dark`), verified keyboard tab focus restoration on `hashchange` (`.tabs a.active`), and verified `/` browse modal.
- Live loopback `--serve` feedback retry idempotency test (`live-serve-retry-idempotency`): authenticated via per-session `X-Trajectory-Token`, dropped first `POST /feedback` confirmation after server persistence, verified retry reused the identical 32-hex `request` ID and persisted exactly `1` note across reload (`serveErrors: []`).

## Reproduce

```sh
node packages/trajectory-core/bin/trajectory.mjs benchmark --synthetic --repos /path/to/repo1,/path/to/repo2
PLAYWRIGHT_CORE_PATH=/path/to/playwright-core node packages/trajectory-core/scripts/verify-browser.mjs /path/to/repo1 /path/to/repo2
```
