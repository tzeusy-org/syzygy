# Trajectory Core CLI — Benchmark Report

[Observed] Measured on `2026-12-26` on Node `v24.6.0` using `packages/trajectory-core/bin/trajectory.mjs benchmark --synthetic --repos ...` (read-only `bd --readonly --sandbox` + `git --no-optional-locks`; metadata mode without per-item `bd history` loops).

## Baseline (before compact HTML & O(1) dependents map)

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

## After compact-closed HTML (`compactClosedDays: 30` default when `items > 1000`, lossless `snapshot.json`, `null` withheld markers preserved) + O(1) `allDependentsMap`

| Subject | Kind | Items | Live | Blocked (unlinked) | Cycles | Commits (matched) | Withheld | Collect ms | Graph ms | Render ms | Total ms | HTML KB | Gzip KB | RSS MB | Issues | Offline |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| synthetic-100 | synthetic | 100 | 31 | 2 (1) | 1 | 0 (0) | 1 | 0 | 0.54 | 1.44 | 5 | 143.6 | 31.5 | 73.9 | 0 | PASS |
| synthetic-1000 | synthetic | 1000 | 286 | 26 (14) | 1 | 0 (0) | 1 | 0 | 0.6 | 5.75 | 10.66 | 593.7 | 64.5 | 83.5 | 0 | PASS |
| synthetic-5000 | synthetic | 5000 | 1406 | 127 (72) | 1 | 0 (0) | 1 | 0 | 2.87 | 36.87 | 57.34 | 2615.0 | 194.7 | 122.5 | 0 | PASS |
| ontological | real-repo | 1309 | 113 | 20 (15) | 0 | 1325 (915) | 56 | 1585.29 | 0.57 | 17.76 | 1612.03 | 3041.7 | 894.7 | 195.7 | 0 | PASS |
| syzygy | real-repo | 1997 | 152 | 37 (33) | 0 | 7475 (1000) | 234 | 6320.49 | 0.79 | 42.68 | 6372.9 | 6263.8 | 1848.0 | 349.4 | 0 | PASS |
| butlers | real-repo | 11915 | 76 | 12 (12) | 0 | 9131 (4873) | 1448 | 20391.86 | 4.9 | 147.46 | 20609.07 | 14256.1 | 3755.6 | 416.3 | 0 | PASS |
| homelab | real-repo | 297 | 88 | 7 (6) | 0 | 1133 (58) | 5 | 678.77 | 0.24 | 3.58 | 684.38 | 747.4 | 219.0 | 424 | 0 | PASS |

## Key Measured Deltas

- **`butlers` (11,915 items):** HTML `38.3 MB → 14.3 MB` (**−62.8%**), Gzip `11.2 MB → 3.8 MB` (**−66.4%**), Render `224.5 → 147.5 ms` (**−34.3%**), RSS `604.7 → 416.3 MB` (**−31.2%**; note RSS is process-cumulative high-water mark, so `homelab` inherits `butlers`' peak RSS).
- **`syzygy` (1,997 items):** HTML `10.1 MB → 6.3 MB` (**−38.2%**), Gzip `3.1 MB → 1.8 MB` (**−40.0%**), Render `57.7 → 42.7 ms` (**−26.1%**).
- **Graph analysis:** `≤ 4.9 ms` even at **11,915 items** (O(V+E) adjacency maps + timestamped reach traversal; `Cycles` counts DFS back-edges, with 1 intentional cycle detected safely on synthetic benchmarks).
- **Correction after independent review:** Pre-fix `Withheld` counts above double-counted withheld titles inside `withheldFields` (`ontological`: 1 title, `syzygy`: 7 titles, `butlers`: 79 titles); fixed in `src/cli/screen.ts` so `withheldFields` and `withheldTitles` are disjoint, and compact HTML now preserves any comment/event containing a `null` withheld marker.
- **Remaining bottleneck:** Collection (`bd list --all` + SEC-5 secret/active-content screening over 11.9k items) dominates wall-clock time (`20.4 s` on `butlers`, `6.3 s` on `syzygy`, `1.6 s` on `ontological`, `0.7 s` on `homelab`).
- **Pass criteria:** All 7 subjects pass `0` validation issues, `0` `</script>` breakouts, and `0` external network URLs.

## Reproduce

```sh
node packages/trajectory-core/bin/trajectory.mjs benchmark --synthetic --repos /path/to/repo1,/path/to/repo2
```
