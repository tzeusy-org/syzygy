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

*\*Baseline notes: the baseline table counted tracker-marked `status === 'blocked'` only (excluding open waiting items), counted items with commit references under the commit-match column, and double-counted withheld titles inside `withheldFields`. All three are corrected in Current below. Historical baseline numbers are unchanged; column labels are standardized to KiB/MiB to match the actual `1024` divisors.*

## Payload profile that motivated compaction

- `ontological`: 1,309 items (0 closed >30d) — `items` 505 KiB, `details` 2,271 KiB, `gitrefs` 168 KiB
- `syzygy`: 1,997 items (1,153 closed >30d) — `items` 1,010 KiB, `details` 7,876 KiB (**4,092 KiB** from >30d closed prose), `gitrefs` 1,147 KiB
- `butlers`: 11,915 items (10,374 closed >30d) — `items` 4,454 KiB, `details` 32,695 KiB (**25,761 KiB** from >30d closed prose), `gitrefs` 1,014 KiB

## Current (compact-closed HTML + active-vertex SCC-bitset reach + `bd count` cross-check + unified `isBlocked` & `collectionOk`)

Measured `2026-12-26T09:19:54.986Z` on Node `v24.6.0` (solo uncontended run):
- `Tracker (complete)`: observed `coverage.trackerStatus` and `coverage.populationComplete` (on real Beads repos, independently cross-checked against `bd --readonly --sandbox --json count`).
- `Blocked (unlinked)`: live items matching the shared application `isBlocked(item, index)` predicate (`status === 'blocked'`, pending local prerequisites, or unresolved blocking links); parenthesized count is the unlinked subset (`status === 'blocked'` with zero pending local links and zero unresolved links).
- `Rev / Digest`: pinned Git HEAD SHA prefix and canonical content SHA-256 prefix for each measured snapshot.
- `Commits (matched / items / withheld)`: scanned commit subjects, distinct admitted commits matching `>= 1` item ID, distinct items with `>= 1` commit mention, and directly observed commit subjects matching an item ID that were excluded fail-closed by SEC-5 screening (`coverage.withheldCommitSubjects`).
- `Cur/Max RSS MiB`: current `process.memoryUsage().rss` vs OS `process.resourceUsage().maxRSS` (cumulative across sequential rows in one process; on Linux `ru_maxrss` also reflects the parent process fork floor until exceeded).
- `Stage Total ms`: sum of `collect + areas + graph + validate + siteExport + render` reusing one prepared `DependencyIndex` (excludes gzip compression and disk writes; single-run wall clock varies with host load).
- `Checks`: enforces `collectionOk` (tracker runs require `trackerStatus === 'read' && populationComplete === true`; explicit `--tracker git-only` requires readable/partial Git), `0` validation issues, exact reach assertions (`3999 / 1999 / 0`) on `live-chain-4000`, `0` external static asset URLs outside the JSON payload, and exact `</script>` tag count (`2`). Static scanning is a narrow regression check, not a complete XSS proof.

| Subject | Kind | Tracker (complete) | Rev / Digest | Items | Live | Blocked (unlinked) | Cycles | Commits (matched / items / withheld) | Withheld (fields+titles) | Collect ms | Graph ms | Render ms | Stage Total ms | HTML KiB | Gzip KiB | Cur/Max RSS MiB | Checks |
|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| synthetic-100 | synthetic | read (yes) | `000000000000` / `synthetic` | 100 | 31 | 13 (1) | 1 | 0 (0 / 0 / 0) | 1 (1+0) | 0 | 1.00 | 1.99 | 7.05 | 186.3 | 41.3 | 71.6/432.4 | PASS |
| synthetic-1000 | synthetic | read (yes) | `000000000000` / `synthetic` | 1000 | 286 | 134 (14) | 1 | 0 (0 / 0 / 0) | 1 (1+0) | 0 | 1.21 | 6.69 | 19.67 | 699.4 | 77.3 | 80.3/432.4 | PASS |
| synthetic-5000 | synthetic | read (yes) | `000000000000` / `synthetic` | 5000 | 1406 | 673 (72) | 1 | 0 (0 / 0 / 0) | 1 (1+0) | 0 | 7.39 | 54.15 | 116.94 | 3009.5 | 229.0 | 115.6/432.4 | PASS |
| live-chain-4000 | synthetic | read (yes) | `000000000000` / `synthetic` | 4000 | 4000 | 3999 (0) | 0 | 0 (0 / 0 / 0) | 0 (0+0) | 0 | 14.97 | 17.94 | 67.14 | 2177.0 | 184.9 | 134.6/432.4 | PASS |
| homelab | real-repo | read (yes) | `28b8f1fa3431` / `c569180c7232` | 297 | 88 | 14 (6) | 0 | 1133 (129 / 58 / 0) | 4 (4+0) | 998.79 | 0.53 | 5.52 | 1008.90 | 814.6 | 233.2 | 158.6/432.4 | PASS |
| ontological | real-repo | read (yes) | `b4cc4cb1eac7` / `e5ae7f3b5996` | 1315 | 106 | 33 (12) | 0 | 1325 (918 / 914 / 0) | 54 (53+1) | 1963.62 | 0.65 | 22.52 | 2000.33 | 3229.2 | 918.9 | 227.8/432.4 | PASS |
| syzygy | real-repo | read (yes) | `2fbe09d5bc37` / `00df877073ac` | 1998 | 149 | 44 (33) | 0 | 7475 (5825 / 1001 / 6) | 228 (221+7) | 4600.28 | 1.00 | 47.94 | 4672.47 | 6526.2 | 1874.9 | 315.4/432.4 | PASS |
| butlers | real-repo | read (yes) | `18524a7cf657` / `52576d81bac2` | 11922 | 61 | 25 (11) | 0 | 9144 (5295 / 4830 / 54) | 1374 (1294+80) | 23918.16 | 5.67 | 211.49 | 24251.32 | 15605.5 | 3896.7 | 471.1/563.9 | PASS |

## Key Measured Deltas

- **`butlers` (11,922 items):** HTML `38,317.8 → 15,605.5 KiB` (`37.42 → 15.24 MiB`, **−59.3%**), Gzip `11,165.0 → 3,896.7 KiB` (`10.90 → 3.81 MiB`, **−65.1%**).
- **`syzygy` (1,998 items):** HTML `10,137.4 → 6,526.2 KiB` (`9.90 → 6.37 MiB`, **−35.6%**), Gzip `3,076.0 → 1,874.9 KiB` (`3.00 → 1.83 MiB`, **−39.0%**).
- **Active-vertex SCC condensation + striped 32-bit bitset DP:** restricts Tarjan condensation and bitset propagation to vertices participating in `>= 1` edge (scaling with active vertices, condensed edges, and 32-bit bitset stripes). Measured graph build times on this run: `synthetic-5000` `7.39 ms`, `butlers` `5.67 ms`, and the 4,000-node deep-chain stress case (`live-chain-4000`, asserting exact reach `3999 / 1999 / 0`) `14.97 ms`.
- **Direct SEC-5 commit-subject accounting:** direct `coverage.withheldCommitSubjects` counting observed `0` withheld matching commit subjects on `homelab` and `ontological`, `6` on `syzygy`, and `54` on `butlers`. Because withheld matching subjects could reference items with `0` admitted mentions, `toSiteContract()` marks zero-mention items `commitMentions: 'unknown'` whenever `withheldCommitSubjects > 0` (`VIS-2`).
- **Remaining bottleneck:** Collection (`bd list --all` + SEC-5 secret/active-content screening over 11.9k items) dominates wall-clock time on large repos.
- **Pass criteria:** All 8 benchmark subjects passed `collectionOk`, `0` validation issues, exact chain reach assertions, `0` `</script>` breakouts, and `0` external static asset URLs.

## Headless Chromium E2E Verification

Reproducible via `packages/trajectory-core/scripts/verify-browser.mjs` (prerequisites: `playwright-core` on `NODE_PATH` or `PLAYWRIGHT_CORE_PATH`, and Chromium under `~/.cache/ms-playwright` or `CHROMIUM_PATH`):
- `homelab`, `ontological`, `syzygy`, `butlers` (11,922 items, `794 ms` load), and `homelab-git-only`: `0` console/page errors, `0` external network requests, `0` horizontal overflow on **all 4 tabs** at both desktop (`1440×900`) and mobile (`390×844`), verified every rendered `a.commit` `href` matches exact `${repoUrl}/commit/<sha>` against the snapshot's actual commit SHA set (`2`/`1`/`2`/`1`/`15`), verified dark mode persistence across page reload (`data-dark`), verified keyboard tab focus restoration across all 4 tabs on `hashchange` (`.tabs a.active`), and verified `/` browse modal.
- Live loopback `--serve` zero-cookie dual-port isolation & feedback retry idempotency test (`live-serve-retry-idempotency`): verified unauthenticated `GET /` carries zero project markers and zero cookies, unauthenticated `GET /app` returns `401` (`unauthBlocked: true`), opened **two concurrent previews on separate loopback ports in one shared browser context** via `#auth=<pageToken>`, verified `#auth=` was stripped (`urlStripped: true`), verified zero browser cookies (`noCookies: true`), verified both reloaded cleanly without cross-port interference (`dualPortIsolated: true`), dropped first `POST /feedback` confirmation after server persistence, and verified retry reused the identical 32-hex `request` ID and persisted exactly `1` note across reload (`serveErrors: []`).

## Reproduce

```sh
node packages/trajectory-core/bin/trajectory.mjs benchmark --synthetic --repos /path/to/repo1,/path/to/repo2
PLAYWRIGHT_CORE_PATH=/path/to/playwright-core node packages/trajectory-core/scripts/verify-browser.mjs /path/to/repo1 /path/to/repo2
```
