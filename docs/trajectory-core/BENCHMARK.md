# Trajectory Core CLI — Benchmark Report

[Observed] Measured on `2026-12-26` on Node `v24.6.0` using `packages/trajectory-core/bin/trajectory.mjs benchmark --synthetic --repos ...` (read-only `bd --readonly --sandbox` + `git --no-optional-locks`; metadata mode without per-item `bd history` loops).

## Baseline (before compact HTML, O(1) dependents map & screener deduplication)

| Subject | Kind | Items | Live | Blocked (unlinked) | Cycles | Commits (matched) | Withheld | Collect ms | Graph ms | Render ms | Total ms | HTML KB | Gzip KB | RSS MB | Issues | Offline |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| synthetic-100 | synthetic | 100 | 31 | 2 (1) | 1 | 0 (0) | 1 | 0 | 0.44 | 1.29 | 4.53 | 143.0 | 31.3 | 74.3 | 0 | PASS |
| synthetic-1000 | synthetic | 1000 | 286 | 26 (14) | 1 | 0 (0) | 1 | 0 | 0.95 | 5.96 | 12.71 | 593.1 | 64.3 | 83.5 | 0 | PASS |
| synthetic-5000 | synthetic | 5000 | 1406 | 127 (72) | 1 | 0 (0) | 1 | 0 | 2.93 | 31.32 | 50.35 | 2614.4 | 196.8 | 122.2 | 0 | PASS |
| ontological | real-repo | 1309 | 113 | 20 (15) | 0 | 1325 (915) | 56 | 2076.08 | 0.48 | 20.29 | 2101.87 | 3041.1 | 856.7 | 216.1 | 0 | PASS |
| syzygy | real-repo | 1997 | 152 | 37 (33) | 0 | 7475 (1000) | 234 | 5371.92 | 0.57 | 57.74 | 5437.27 | 10137.4 | 3076.0 | 346.2 | 0 | PASS |
| butlers | real-repo | 11915 | 76 | 12 (12) | 0 | 9131 (4873) | 1448 | 20468.96 | 3.12 | 224.45 | 20737.74 | 38317.8 | 11165.0 | 604.7 | 0 | PASS |
| homelab | real-repo | 297 | 88 | 7 (6) | 0 | 1133 (58) | 5 | 817.77 | 0.2 | 3.38 | 822.7 | 746.9 | 218.8 | 612.4 | 0 | PASS |

## Payload profile that motivated compaction

- `ontological`: 1,309 items (0 closed >30d) — `items` 505 KB, `details` 2,271 KB, `gitrefs` 168 KB
- `syzygy`: 1,997 items (1,153 closed >30d) — `items` 1,010 KB, `details` 7,876 KB (**4,092 KB** from >30d closed prose), `gitrefs` 1,147 KB
- `butlers`: 11,915 items (10,374 closed >30d) — `items` 4,454 KB, `details` 32,695 KB (**25,761 KB** from >30d closed prose), `gitrefs` 1,014 KB

## Current (compact-closed HTML + O(1) `allDependentsMap` + `screen.ts` hot-path deduplication + disjoint withheld counts)

Measured `2026-12-26T07:03:33Z` on Node `v24.6.0` (note: `Withheld = withheldFields + withheldTitles` with disjoint counting; RSS is process-cumulative high-water mark):

| Subject | Kind | Items | Live | Blocked (unlinked) | Cycles | Commits (matched) | Withheld (fields+titles) | Collect ms | Graph ms | Render ms | Total ms | HTML KB | Gzip KB | RSS MB | Issues | Offline |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| synthetic-100 | synthetic | 100 | 31 | 2 (1) | 1 | 0 (0) | 1 (1+0) | 0 | 0.47 | 1.32 | 4.50 | 147.4 | 32.5 | 74.3 | 0 | PASS |
| synthetic-1000 | synthetic | 1000 | 286 | 26 (14) | 1 | 0 (0) | 1 (1+0) | 0 | 0.88 | 6.04 | 11.44 | 597.5 | 65.5 | 83.1 | 0 | PASS |
| synthetic-5000 | synthetic | 5000 | 1406 | 127 (72) | 1 | 0 (0) | 1 (1+0) | 0 | 3.81 | 27.94 | 48.72 | 2618.8 | 195.7 | 118.7 | 0 | PASS |
| homelab | real-repo | 297 | 88 | 7 (6) | 0 | 1133 (58) | 5 (5+0) | 760.62 | 0.29 | 3.86 | 766.63 | 751.4 | 221.6 | 133.9 | 0 | PASS |
| ontological | real-repo | 1312 | 112 | 17 (12) | 0 | 1325 (915) | 55 (54+1) | 1443.44 | 0.38 | 14.03 | 1463.70 | 3049.8 | 897.1 | 229.8 | 0 | PASS |
| syzygy | real-repo | 1997 | 151 | 37 (33) | 0 | 7475 (1000) | 228 (221+7) | 5354.62 | 1.03 | 37.83 | 5401.58 | 6266.2 | 1849.1 | 313.5 | 0 | PASS |
| butlers | real-repo | 11915 | 75 | 11 (11) | 0 | 9131 (4873) | 1369 (1290+79) | 14476.05 | 3.38 | 119.82 | 14641.01 | 14267.9 | 3757.6 | 448.4 | 0 | PASS |

## Key Measured Deltas (Baseline → Current)

- **`butlers` (11,915 items):**
  - Collection: `20,469 → 14,476 ms` (**−29.3%** via `screen.ts` deduplication of identical `[value, normalized, flattened]` variants)
  - HTML payload: `38.3 → 14.3 MB` (**−62.8%**), Gzip: `11.2 → 3.8 MB` (**−66.4%**)
  - Render: `224.5 → 119.8 ms` (**−46.6%**), RSS: `604.7 → 448.4 MB` (**−25.8%**)
- **`syzygy` (1,997 items):** HTML `10.1 → 6.3 MB` (**−38.2%**), Gzip `3.1 → 1.8 MB` (**−40.0%**), Render `57.7 → 37.8 ms` (**−34.5%**).
- **`ontological` (1,312 items):** Collection `2,076 → 1,443 ms` (**−30.5%**), Render `20.3 → 14.0 ms` (**−30.9%**).
- **Graph analysis:** `≤ 3.8 ms` at 5,000 synthetic items and `3.38 ms` at **11,915 real items** (O(V+E) adjacency maps + timestamped reach traversal; `Cycles` counts iterative DFS back-edges).
- **Headless Chromium E2E load times (`chromium-1260`, 1440×900 & 390×844):** `homelab` `92 ms`, `ontological` `102 ms`, `syzygy` `153 ms`, `butlers` (11,915 items) `283 ms`, `homelab-git-only` `57 ms` — all with `0` console/page errors, `0` external network requests, `0` horizontal overflow, and verified live `--serve` advisory feedback save/reload on loopback.
- **Pass criteria:** All 7 benchmark subjects pass `0` validation issues, `0` `</script>` breakouts, and `0` external network URLs.

## Reproduce

```sh
node packages/trajectory-core/bin/trajectory.mjs benchmark --synthetic --repos /path/to/repo1,/path/to/repo2
```
