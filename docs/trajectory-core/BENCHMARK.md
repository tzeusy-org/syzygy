# Trajectory Core CLI — Benchmark Report

[Observed] Measured on Node `v24.6.0` using `packages/trajectory-core/bin/trajectory.mjs benchmark --synthetic --repos ...` (read-only `bd --readonly --sandbox` with independent `bd count` cross-check + isolated `git --no-optional-locks --no-replace-objects`; metadata mode without per-item `bd history` loops). Single-run wall-clock observations on live local checkouts; wall-clock timings vary significantly with shared host CPU load (recorded below). Each Current real-repository row is bound below to its observed Git HEAD prefix and canonical content SHA-256 prefix (the earlier Baseline capture predates per-row `Rev / Digest` columns). All size units in both tables use binary divisors (`KiB = bytes / 1024`, `MiB = bytes / 1024^2`). On `--tracker git-only` benchmark runs, unavailable tracker-derived metrics (`Items`, `Live`, `Blocked`, `Cycles`, and commit-to-item matches) emit `null` in JSON and `Unknown` in Markdown (`VIS-2`).

## Baseline (historical pre-compaction capture, `2026-12-26`, prior to `0fe50fd0c` compaction)

| Subject | Kind | Items | Live | Blocked (unlinked) | Cycles | Commits (items matched)* | Withheld* | Collect ms | Graph ms | Render ms | Stage Total ms | HTML KiB | Gzip KiB | Cur RSS MiB | Issues | Static Scan |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| synthetic-100 | synthetic | 100 | 31 | 2 (1) | 1 | 0 (0) | 1 | 0 | 0.44 | 1.29 | 4.53 | 143.0 | 31.3 | 74.3 | 0 | PASS |
| synthetic-1000 | synthetic | 1000 | 286 | 26 (14) | 1 | 0 (0) | 1 | 0 | 0.95 | 5.96 | 12.71 | 593.1 | 64.3 | 83.5 | 0 | PASS |
| synthetic-5000 | synthetic | 5000 | 1406 | 127 (72) | 1 | 0 (0) | 1 | 0 | 2.93 | 31.32 | 50.35 | 2614.4 | 196.8 | 122.2 | 0 | PASS |
| ontological | real-repo | 1309 | 113 | 20 (15) | 0 | 1325 (915) | 56 | 2076.08 | 0.48 | 20.29 | 2101.87 | 3041.1 | 856.7 | 216.1 | 0 | PASS |
| syzygy | real-repo | 1997 | 152 | 37 (33) | 0 | 7475 (1000) | 234 | 5371.92 | 0.57 | 57.74 | 5437.27 | 10137.4 | 3076.0 | 346.2 | 0 | PASS |
| butlers | real-repo | 11915 | 76 | 12 (12) | 0 | 9131 (4873) | 1448 | 20468.96 | 3.12 | 224.45 | 20737.74 | 38317.8 | 11165.0 | 604.7 | 0 | PASS |
| homelab | real-repo | 297 | 88 | 7 (6) | 0 | 1133 (58) | 5 | 817.77 | 0.20 | 3.38 | 822.70 | 746.9 | 218.8 | 612.4 | 0 | PASS |

*\*Baseline notes: the historical baseline counted tracker-marked `status === 'blocked'` only (excluding open waiting items), counted items with commit references under the commit-match column, double-counted withheld titles inside `withheldFields`, and did not emit `Rev / Digest` columns. Real-repository populations also evolved between the baseline date (`2026-12-26`) and the Current run (`2026-12-27`), so historical size differences reflect both HTML compaction and repository growth.*

## Payload profile that motivated compaction (measured on `2026-12-26` baseline checkouts)

- `ontological`: 1,309 items (0 closed >30d) — `items` 505 KiB, `details` 2,271 KiB, `gitrefs` 168 KiB
- `syzygy`: 1,997 items (1,153 closed >30d) — `items` 1,010 KiB, `details` 7,876 KiB (**4,092 KiB** from >30d closed prose), `gitrefs` 1,147 KiB
- `butlers`: 11,915 items (10,374 closed >30d) — `items` 4,454 KiB, `details` 32,695 KiB (**25,761 KiB** from >30d closed prose), `gitrefs` 1,014 KiB

## Current (post-Round-3 hardening, `A-543` on `Tzeusy/trajectory`)

Measured `2026-12-27T05:50:35.254Z` on Node `v24.6.0` (solo run against `Harden @syzygy/trajectory-core after 3-harness ASR Round 3 (A-543)`; observed shared-host `/proc/loadavg`: `35.30 / 45.41 / 48.35` — host contention limits single-run timing comparability across runs, and the isolated timing contribution of implementation changes is `[Unknown]` without repeated comparable runs under matched load):
- `Tracker (complete)`: observed `coverage.trackerStatus` and `coverage.populationComplete` (on real Beads repos, independently cross-checked against `bd --readonly --sandbox --json count`). On `butlers`, `partial (yes)` honestly reflects 5 real historical closed items carrying multiple `parent-child` edges (`parent` omitted deterministically; full 11,947-item population and all blocking dependencies verified complete).
- `Blocked (unlinked)`: live items matching the shared `isBlocked(item, index)` predicate (`status === 'blocked'` or confirmed open local prerequisites; unresolved external links and unknown-status local prerequisites are tracked separately via `hasUnresolvedDependency` rather than counted as observed blockers); parenthesized count is the unlinked subset (`status === 'blocked'` with zero confirmed pending local links and zero unresolved/unknown links). When structured dependencies are unsupported (e.g. GitHub), the column renders `N marked` instead of an unqualified blocking count.
- `Rev / Digest`: pinned Git HEAD SHA prefix and canonical content SHA-256 prefix for each measured snapshot.
- `Commits (matched / items / withheld)`: scanned commit subjects, distinct admitted commits matching `>= 1` item ID, distinct items with `>= 1` commit mention, and directly observed commit subjects matching an item ID that were excluded fail-closed by SEC-5 screening (`coverage.withheldCommitSubjects`). When Git is unreadable/absent, the entire column renders `Unknown`; when tracker data is unavailable (`--tracker git-only`) on a readable Git repo, match counts report `Unknown`.
- `Cur/Max RSS MiB`: current `process.memoryUsage().rss` vs OS `process.resourceUsage().maxRSS` (cumulative across sequential rows in one process; on Linux `ru_maxrss` also reflects the parent process fork floor until exceeded).
- `Stage Total ms`: sum of `collect + areas + graph + validate + siteExport + render` reusing one prepared `DependencyIndex` (excludes gzip compression and disk writes; single-run wall clock varies with host load).
- `Checks`: enforces `collectionOk` (tracker runs require readable/partial tracker with verified `populationComplete === true` and complete Beads blocking dependencies; explicit `--tracker git-only` requires readable/partial Git), `0` validation issues, exact reach assertions (`3999 / 1999 / 0`) on `live-chain-4000`, `0` external static asset URLs outside the JSON payload, and exact `</script>` tag count (`2`). Static scanning is a narrow regression check, not a complete XSS proof.

| Subject | Kind | Tracker (complete) | Rev / Digest | Items | Live | Blocked (unlinked) | Cycles | Commits (matched / items / withheld) | Withheld (fields+titles) | Collect ms | Graph ms | Render ms | Stage Total ms | HTML KiB | Gzip KiB | Cur/Max RSS MiB | Checks |
|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| synthetic-100 | synthetic | read (yes) | `000000000000` / `synthetic` | 100 | 31 | 13 (1) | 1 | 0 (0 / 0 / 0) | 1 (1+0) | 0 | 4.51 | 9.1 | 37.44 | 195.7 | 43.6 | 73.7/491.3 | PASS |
| synthetic-1000 | synthetic | read (yes) | `000000000000` / `synthetic` | 1000 | 286 | 134 (14) | 1 | 0 (0 / 0 / 0) | 1 (1+0) | 0 | 4.31 | 67 | 129.79 | 708.7 | 79.1 | 87.5/491.3 | PASS |
| synthetic-5000 | synthetic | read (yes) | `000000000000` / `synthetic` | 5000 | 1406 | 673 (72) | 1 | 0 (0 / 0 / 0) | 1 (1+0) | 0 | 36.29 | 216.64 | 494.91 | 3018.8 | 231.4 | 127.5/491.3 | PASS |
| live-chain-4000 | synthetic | read (yes) | `000000000000` / `synthetic` | 4000 | 4000 | 3999 (0) | 0 | 0 (0 / 0 / 0) | 0 (0+0) | 0 | 243.04 | 110.28 | 600.79 | 2186.5 | 187.2 | 167/491.3 | PASS |
| homelab | real-repo | read (yes) | `28b8f1fa3431` / `4cc817033c5a` | 297 | 88 | 14 (6) | 0 | 1133 (129 / 58 / 0) | 4 (4+0) | 1525.79 | 0.52 | 29.12 | 1582.35 | 823.8 | 235.6 | 177.4/491.3 | PASS |
| ontological | real-repo | read (yes) | `4b7e1485f19b` / `1633618e43ff` | 1427 | 113 | 33 (12) | 0 | 1396 (984 / 979 / 1) | 56 (55+1) | 3134.58 | 2.35 | 124.37 | 3418.45 | 3459.8 | 987.0 | 276.2/491.3 | PASS |
| syzygy | real-repo | read (yes) | `2fbe09d5bc37` / `d5eea8639cb4` | 2000 | 138 | 40 (33) | 0 | 7475 (5825 / 1001 / 6) | 230 (223+7) | 7829.34 | 2.43 | 148.26 | 8071.7 | 6375.7 | 1876.4 | 303/491.3 | PASS |
| butlers | real-repo | partial (yes) | `6bc5df0e0f5b` / `2dda6507bf01` | 11947 | 55 | 21 (11) | 0 | 9159 (5310 / 4844 / 54) | 1427 (1322+105) | 30708.98 | 18.75 | 427.13 | 31661.65 | 15554.1 | 3903.6 | 615.3/703.4 | PASS |

## Key Measured Observations

- **`butlers` (`11,915 → 11,947` items across the two measurement dates):** HTML `38,317.8 → 15,554.1 KiB` (`37.42 → 15.19 MiB`, **−59.4%**), Gzip `11,165.0 → 3,903.6 KiB` (`10.90 → 3.81 MiB`, **−65.0%**).
- **`syzygy` (`1,997 → 2,000` items across the two measurement dates):** HTML `10,137.4 → 6,375.7 KiB` (`9.90 → 6.23 MiB`, **−37.1%**), Gzip `3,076.0 → 1,876.4 KiB` (`3.00 → 1.83 MiB`, **−39.0%**).
- **Active-vertex SCC condensation + striped 32-bit bitset DP:** restricts Tarjan condensation and bitset propagation to vertices participating in `>= 1` edge (scaling with active vertices, condensed edges, and 32-bit bitset stripes), asserting exact reach (`3999 / 1999 / 0`) on `live-chain-4000`.
- **Direct SEC-5 commit-subject & suffixed credential screening:** direct `coverage.withheldCommitSubjects` counting observed `0` withheld matching commit subjects on `homelab`, `1` on `ontological`, `6` on `syzygy`, and `54` on `butlers`. Because withheld or capped/shallow Git scans can miss references, `toSiteContract()` marks zero-mention items `commitMentions: 'unknown'` whenever `gitStatus === 'partial'` or `withheldCommitSubjects > 0` (`VIS-2`).
- **Remaining bottleneck:** Collection (`bd list --all` + SEC-5 secret/active-content screening over 11.9k items) dominates wall-clock time on large repos.
- **Pass criteria:** All 8 benchmark subjects passed `collectionOk`, `0` validation issues, exact chain reach assertions, `0` `</script>` breakouts, and `0` external static asset URLs.

## Headless Chromium E2E Verification (`7/7 PASS`)

Reproducible via `packages/trajectory-core/scripts/verify-browser.mjs` (prerequisites: `playwright-core` on `NODE_PATH` or `PLAYWRIGHT_CORE_PATH`, and Chromium under `~/.cache/ms-playwright` or `CHROMIUM_PATH`):
- `homelab`, `ontological`, `syzygy`, and `butlers` (`11,947` items, `--no-history`): `0` console/page errors, `0` external network requests, `0` horizontal overflow on all 4 tabs at desktop (`1440×900`) and mobile (`390×844`) plus verified non-null internal `<dialog id="modal">` `scrollWidth <= clientWidth + 1` on mobile Work Detail (`mobileModalOverflow: false`), verified exact item-ID membership on Bets posture navigation (`postureParityOk: true`; verifies full set up to the 250-row display cap and unique membership of all 250 rendered rows beyond it) plus `Exclude deferred` visibility parity, verified exact SHA-set equality on rendered `a.commit` links for BOTH an inspected commit-bearing record (`inspectedCommitRecord: true`, `2`/`1`/`2`/`1`) AND a zero-reference record (`0` links), dark mode persistence across reload (`isDark: true`), genuine keyboard `Enter` activation + focus restoration on `.tabs a.active` across all 4 tabs (`tabFocusOk: true`), and `/` browse modal.
- `homelab-git-only`: `0` console/page errors, `0` external network requests, `0` horizontal overflow across all 4 tabs at desktop and mobile, `15` verified recent commit links, dark mode reload persistence, keyboard tab navigation (`tabFocusOk: true`), and tracker-dependent checks (`postureParityOk`, `mobileModalOverflow`) reported as inapplicable (`null`).
- Live loopback `--serve` zero-cookie dual-port isolation & feedback retry idempotency (`live-serve-retry-idempotency`): verified unauthenticated `GET /` carries zero project markers and zero cookies, unauthenticated `GET /app` returns `401` (`unauthBlocked: true`), opened two concurrent previews on separate loopback ports in one shared browser context via `#auth=<pageToken>`, verified `#auth=` stripped (`urlStripped: true`), zero browser cookies (`noCookies: true`), dual-port reload isolation (`dualPortIsolated: true`), authenticated `Open link ↗` across primary click, `Ctrl+Click`, middle-click, and keyboard `Enter` (`openLinkOk: true`), and dropped-confirmation `POST /feedback` retry reusing the identical 32-hex `request` ID with `persistedCount: 1` (`serveErrors: []`).
- Deterministic synthetic edge UI-contract probe (`synthetic-edge-ui-contracts`, `errors: []`): verified all-blocked auto-epic `Work to pursue · 0` (no contradictory `0 of N`), centralized `Ready to start` posture excluding proposed/unresolved/unknown-prereq items, `#qOpenOnly` keyboard focus preservation, `#qHeadTitle` inside `<h3>` preserving heading semantics, Dependency lab `Has open prereq` excluding unresolved-only and unknown-status-prereq items (routed to `Unresolved links`), `Unknown` badge + raw `Tracker readiness` conflict preservation on unresolved-only `ready: true` items, unknown-status local prerequisites keeping `Clears 0`, Dependency lab readiness guidance across deferred/unready/unknown-readiness/proposed/explicitly-ready/partial-Beads/incomplete-inventory enablers, partial-Beads `"What follows"` omitting direct-unblocking claims, `Relationships 1` + `+1 unresolved` on zero-local-link items, Work mix deferred separation and individual multi-assignee filtering surviving >30d compact HTML (`alex` and `sam`), GitHub `Marked blocked` posture labeling, synthetic usage rendering unpriced models as `Unknown (unpriced)` and missing `cacheRead` as `Unknown` cache %, editorial bet deferred/reopened reconciliation, and epic-only Next bets open-count consistency.

## Reproduce

```sh
node packages/trajectory-core/bin/trajectory.mjs benchmark --synthetic --repos /path/to/repo1,/path/to/repo2
PLAYWRIGHT_CORE_PATH=/path/to/playwright-core node packages/trajectory-core/scripts/verify-browser.mjs /path/to/repo1 /path/to/repo2
```
