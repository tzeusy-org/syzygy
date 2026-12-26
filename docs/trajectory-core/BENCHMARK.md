# Trajectory Core CLI — Benchmark Report

[Observed] Measured on `2026-12-26` on Node `v24.6.0` using `packages/trajectory-core/bin/trajectory.mjs benchmark --synthetic --repos ...` (read-only `bd --readonly --sandbox` + isolated `git --no-optional-locks --no-replace-objects`; metadata mode without per-item `bd history` loops). Single-run wall-clock observations on live local checkouts (exact repo counts moved slightly between Baseline and Current as local checkouts changed).

## Baseline (before compact HTML, SCC-bitset reach & screener deduplication)

| Subject | Kind | Items | Live | Blocked (unlinked) | Cycles | Commits (items matched)* | Withheld* | Collect ms | Graph ms | Render ms | Stage Total ms | HTML KB | Gzip KB | Cur RSS MB | Issues | Static Assets |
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

## Current (compact-closed HTML + SCC-bitset reach + precomputed client graph + disjoint withheld counts)

Measured `2026-12-26T07:34:19Z` on Node `v24.6.0`:
- `Commits (matched / items)`: scanned commit subjects, distinct commits matching `>= 1` item ID, and distinct items with `>= 1` commit mention.
- `Cur/Max RSS MB`: current `process.memoryUsage().rss` vs true OS process high-water mark (`process.resourceUsage().maxRSS`, cumulative across sequential rows in one process).
- `Stage Total ms`: sum of `collect + areas + graph + validate + siteExport + render` (excludes gzip compression and disk writes).
- `Static Assets`: scans rendered HTML, CSS, and client JS (excluding the embedded JSON data block) for external asset URLs (`src`/`href`/`url()`), plus exact `<\/script>` tag count (`2`).

| Subject | Kind | Items | Live | Blocked (unlinked) | Cycles | Commits (matched / items) | Withheld (fields+titles) | Collect ms | Graph ms | Render ms | Stage Total ms | HTML KB | Gzip KB | Cur/Max RSS MB | Issues | Static Assets |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| synthetic-100 | synthetic | 100 | 31 | 2 (1) | 1 | 0 (0 / 0) | 1 (1+0) | 0 | 0.64 | 1.43 | 4.38 | 166.3 | 36.5 | 71.9/71.9 | 0 | PASS |
| synthetic-1000 | synthetic | 1000 | 286 | 26 (14) | 1 | 0 (0 / 0) | 1 (1+0) | 0 | 0.78 | 5.76 | 13.86 | 659.8 | 69.8 | 82.9/82.9 | 0 | PASS |
| synthetic-5000 | synthetic | 5000 | 1406 | 127 (72) | 1 | 0 (0 / 0) | 1 (1+0) | 0 | 2.12 | 28.37 | 61.03 | 2875.9 | 202.3 | 123.7/123.7 | 0 | PASS |
| live-chain-4000 | synthetic | 4000 | 4000 | 3999 (0) | 0 | 0 (0 / 0) | 0 (0+0) | 0 | 10.24 | 21.66 | 63.23 | 2081.0 | 171.7 | 158.2/158.2 | 0 | PASS |
| homelab | real-repo | 297 | 88 | 7 (6) | 0 | 1133 (69 / 49) | 4 (4+0) | 653.65 | 0.25 | 4.53 | 660.63 | 767.0 | 221.4 | 177.1/177.1 | 0 | PASS |
| ontological | real-repo | 1312 | 111 | 17 (12) | 0 | 1325 (918 / 914) | 54 (53+1) | 1254.74 | 0.45 | 16.45 | 1278.63 | 3122.0 | 902.8 | 246.0/246.0 | 0 | PASS |
| syzygy | real-repo | 1998 | 151 | 37 (33) | 0 | 7475 (4925 / 964) | 228 (221+7) | 3490.31 | 0.75 | 38.37 | 3542.19 | 6174.0 | 1796.4 | 301.9/332.9 | 0 | PASS |
| butlers | real-repo | 11915 | 63 | 11 (11) | 0 | 9131 (5327 / 4871) | 1373 (1293+80) | 19265.00 | 4.49 | 146.34 | 19495.78 | 14798.9 | 3772.7 | 466.3/558.3 | 0 | PASS |

## Key Measured Deltas

- **`butlers` (11,915 items):** HTML `38.3 → 14.8 MB` (**−61.4%**), Gzip `11.2 → 3.8 MB` (**−66.2%**), Render `224.5 → 146.3 ms` (**−34.8%**).
- **`syzygy` (1,998 items):** HTML `10.1 → 6.2 MB` (**−39.1%**), Gzip `3.1 → 1.8 MB` (**−41.6%**), Render `57.7 → 38.4 ms` (**−33.5%**).
- **Deep live chain (`live-chain-4000`, 4,000 live items in a single blocking chain):** iterative Tarjan SCC condensation + striped 32-bit bitset DP computes exact transitive reach for all 4,000 nodes in **`10.24 ms`** (vs ~310 ms with per-node DFS traversal).
- **Remaining bottleneck:** Collection (`bd list --all` + SEC-5 secret/active-content screening over 11.9k items) dominates wall-clock time on large repos (`~19.3 s` on `butlers`, `~3.5 s` on `syzygy`).
- **Pass criteria:** All 8 benchmark subjects pass `0` validation issues, `0` `</script>` breakouts, and `0` external static asset URLs.

## Headless Chromium E2E Verification

Reproducible via `packages/trajectory-core/scripts/verify-browser.mjs` (tested with Playwright Chromium on desktop `1440×900` and mobile `390×844`):
- `homelab` (`75 ms`), `ontological` (`99 ms`), `syzygy` (`156 ms`), `butlers` (11,915 items, `280 ms`), `homelab-git-only` (`57 ms`): `0` console/page errors, `0` external network requests, `0` horizontal overflow, valid commit `href`s, dark mode + `/` browse modal verified.
- Live loopback `--serve` retry idempotency test (`live-serve-retry-idempotency`): dropped first `POST /feedback` confirmation after server persistence, verified retry reused the identical 32-hex `request` ID and persisted exactly `1` note across reload.

## Reproduce

```sh
node packages/trajectory-core/bin/trajectory.mjs benchmark --synthetic --repos /path/to/repo1,/path/to/repo2
node packages/trajectory-core/scripts/verify-browser.mjs /path/to/repo1 /path/to/repo2
```
