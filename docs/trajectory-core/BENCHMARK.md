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

## Current (fresh 3-harness ASR Round 1 hardening, `A-546` on `Tzeusy/trajectory`)

**Measurement provenance (`[Observed]`):**
- **Implementation under test:** `@syzygy/trajectory-core` at branch commit `Harden @syzygy/trajectory-core after fresh 3-harness ASR Round 1 (A-546)` on `Tzeusy/trajectory` (built with `npm run build` on Node `v24.6.0`).
- **Observed repositories & measurement time:** measured `2026-12-27T08:12:05.667Z` (solo run) against four live local checkouts whose observed Git HEAD prefixes and canonical snapshot content SHA-256 prefixes are recorded per row under `Rev / Digest` below.
- **Host load:** observed shared-host `/proc/loadavg` immediately prior to the solo run was `40.90 / 39.18 / 46.66` — host contention limits single-run wall-clock comparability across runs, and the isolated timing contribution of implementation changes is `[Unknown]` without repeated comparable runs under matched load.

Column definitions:
- `Tracker (complete)`: observed `coverage.trackerStatus` and `coverage.populationComplete` (on real Beads repos, independently cross-checked against `bd --readonly --sandbox --json count`). On `butlers`, `partial (yes)` honestly reflects 5 real historical closed items carrying multiple `parent-child` edges (`parent` omitted deterministically; full 11,948-item population and all blocking dependencies verified complete).
- `Blocked (unlinked)` & `Cycles`: live items matching the shared `isBlocked(item, index)` predicate (`status === 'blocked'` or confirmed non-closed, non-unknown local prerequisites; unresolved external links and unknown-status local prerequisites/dependents are tracked separately via `hasUnresolvedDependency`/`unknownChildrenById`/`unknownDownstreamIds`, and deferred dependents are excluded from confirmed open `clears`/`reach` counts while preserved for inspection); parenthesized count is the unlinked subset (`status === 'blocked'` with zero confirmed pending local links and zero unresolved/unknown links). When structured dependencies are unsupported (e.g. GitHub), `Blocked` renders `N marked` and `Cycles` renders `Unknown`; on partial dependency coverage, `Cycles` renders `N (partial)`.
- `Rev / Digest`: pinned observed repository Git HEAD SHA prefix and key-order-independent canonical content SHA-256 prefix for each measured snapshot (distinct from the implementation commit above).
- `Commits (matched / items / withheld)`: scanned commit subjects, distinct admitted commits matching `>= 1` item ID, distinct items with `>= 1` commit mention, and directly observed commit subjects matching an item ID that were excluded fail-closed by SEC-5 screening (`coverage.withheldCommitSubjects`). When Git is unreadable/absent, the entire column renders `Unknown`; when tracker data is unavailable (`--tracker git-only`) on a readable Git repo, match counts report `Unknown`.
- `Cur/Max RSS MiB`: current `process.memoryUsage().rss` vs OS `process.resourceUsage().maxRSS` (cumulative across sequential rows in one process; on Linux `ru_maxrss` also reflects the parent process fork floor until exceeded).
- `Stage Total ms`: sum of `collect + areas + graph + validate + siteExport + render` reusing one prepared `DependencyIndex` (excludes gzip compression and disk writes; single-run wall clock varies with host load).
- `Checks`: enforces `collectionOk` (tracker runs require readable/partial tracker with verified `populationComplete === true` and complete Beads blocking dependencies; explicit `--tracker git-only` requires readable/partial Git), `0` validation issues, exact reach assertions (`3999 / 1999 / 0`) on `live-chain-4000`, `0` external static asset URLs outside the JSON payload, and exact `</script>` tag count (`2`). Static scanning is a narrow regression check, not a complete XSS proof.

| Subject | Kind | Tracker (complete) | Rev / Digest | Items | Live | Blocked (unlinked) | Cycles | Commits (matched / items / withheld) | Withheld (fields+titles) | Collect ms | Graph ms | Render ms | Stage Total ms | HTML KiB | Gzip KiB | Cur/Max RSS MiB | Checks |
|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| synthetic-100 | synthetic | read (yes) | `000000000000` / `synthetic` | 100 | 31 | 13 (1) | 1 | 0 (0 / 0 / 0) | 1 (1+0) | 0 | 4.47 | 10.56 | 31.9 | 210.5 | 46.4 | 75.2/520.5 | PASS |
| synthetic-1000 | synthetic | read (yes) | `000000000000` / `synthetic` | 1000 | 286 | 134 (14) | 1 | 0 (0 / 0 / 0) | 1 (1+0) | 0 | 9.47 | 68.12 | 115.94 | 741.1 | 82.1 | 92.5/520.5 | PASS |
| synthetic-5000 | synthetic | read (yes) | `000000000000` / `synthetic` | 5000 | 1406 | 673 (72) | 1 | 0 (0 / 0 / 0) | 1 (1+0) | 0 | 66.27 | 348.74 | 652.59 | 3136.8 | 254.0 | 132.7/520.5 | PASS |
| live-chain-4000 | synthetic | read (yes) | `000000000000` / `synthetic` | 4000 | 4000 | 3999 (0) | 0 | 0 (0 / 0 / 0) | 0 (0+0) | 0 | 113.34 | 279.9 | 533.27 | 2309.0 | 208.2 | 177/520.5 | PASS |
| homelab | real-repo | read (yes) | `28b8f1fa3431` / `4e61053b54da` | 297 | 88 | 14 (6) | 0 | 1133 (129 / 58 / 0) | 4 (4+0) | 1833.04 | 4.62 | 51.55 | 1928.98 | 842.6 | 238.8 | 189/520.5 | PASS |
| ontological | real-repo | read (yes) | `cc5cea424bc4` / `a5b934c3064d` | 1432 | 96 | 28 (10) | 0 | 1433 (1021 / 1015 / 1) | 57 (56+1) | 4829.15 | 5.55 | 166.11 | 5100.08 | 3538.1 | 1003.1 | 264.8/520.5 | PASS |
| syzygy | real-repo | read (yes) | `2fbe09d5bc37` / `a8e037efbd13` | 2000 | 138 | 40 (33) | 0 | 7475 (5825 / 1001 / 6) | 230 (223+7) | 11369.75 | 5.55 | 258.02 | 11774.96 | 6436.5 | 1877.5 | 364.4/520.5 | PASS |
| butlers | real-repo | partial (yes) | `de7452357027` / `2594cf719baf` | 11948 | 54 | 20 (11) | 0 | 9163 (5312 / 4846 / 54) | 1428 (1323+105) | 42479.27 | 27.9 | 1298.78 | 44421.8 | 15853.6 | 4001.5 | 487.9/578.7 | PASS |

## Key Measured Observations

- **`butlers` (`11,915 → 11,948` items across the two measurement dates):** HTML `38,317.8 → 15,853.6 KiB` (`37.42 → 15.48 MiB`, **−58.6%**), Gzip `11,165.0 → 4,001.5 KiB` (`10.90 → 3.91 MiB`, **−64.2%**).
- **`syzygy` (`1,997 → 2,000` items across the two measurement dates):** HTML `10,137.4 → 6,436.5 KiB` (`9.90 → 6.29 MiB`, **−36.5%**), Gzip `3,076.0 → 1,877.5 KiB` (`3.00 → 1.83 MiB`, **−39.0%**).
- **Active-vertex SCC condensation + striped 32-bit bitset DP:** restricts Tarjan condensation and bitset propagation to vertices participating in `>= 1` edge (scaling with active vertices, condensed edges, and 32-bit bitset stripes), asserting exact reach (`3999 / 1999 / 0`) on `live-chain-4000`.
- **Monotonic SEC-5 credential & commit-subject screening:** strictly additive Markdown/backtick, CLI flag, and URL authority credential detectors preserved every previously withheld field (`homelab` `4`, `ontological` `57`, `syzygy` `230`) while catching 1 additional credential-shaped field in `butlers` (`1428` total); direct `coverage.withheldCommitSubjects` counting observed `0` withheld matching commit subjects on `homelab`, `1` on `ontological`, `6` on `syzygy`, and `54` on `butlers`. Because withheld or capped/shallow Git scans can miss references, `toSiteContract()` marks zero-mention items `commitMentions: 'unknown'` whenever `gitStatus === 'partial'` or `withheldCommitSubjects > 0` (`VIS-2`).
- **Remaining bottleneck:** Collection (`bd list --all` + SEC-5 secret/active-content screening over 11.9k items) dominates wall-clock time on large repos.
- **Pass criteria:** All 8 benchmark subjects passed `collectionOk`, `0` validation issues, exact chain reach assertions, `0` `</script>` breakouts, and `0` external static asset URLs.

## Headless Chromium E2E Verification (`7/7 PASS`)

Reproducible via `packages/trajectory-core/scripts/verify-browser.mjs` (prerequisites: `playwright-core` on `NODE_PATH` or `PLAYWRIGHT_CORE_PATH`, and Chromium under `~/.cache/ms-playwright` or `CHROMIUM_PATH`):
- `homelab`, `ontological`, `syzygy`, and `butlers` (`11,948` items, `--no-history`): `0` console/page errors, `0` external network requests, `0` horizontal overflow on all 4 tabs at desktop (`1440×900`) and mobile (`390×844`) plus verified non-null internal `<dialog id="modal">` `scrollWidth <= clientWidth + 1` on mobile Work Detail (`mobileModalOverflow: false`), verified exact item-ID membership on Bets posture navigation (`postureParityOk: true`; verifies full set up to the 250-row display cap and unique membership of all 250 rendered rows beyond it) plus `Exclude deferred` visibility parity, verified exact SHA-set equality on rendered `a.commit` links for BOTH an inspected commit-bearing record (`inspectedCommitRecord: true`, `2`/`1`/`2`/`1`) AND a zero-reference record (`0` links), dark mode persistence across reload (`isDark: true`), genuine keyboard `Enter` activation + focus restoration on `.tabs a.active` across all 4 tabs (`tabFocusOk: true`), and `/` browse modal.
- `homelab-git-only`: `0` console/page errors, `0` external network requests, `0` horizontal overflow across all 4 tabs at desktop and mobile, `15` verified recent commit links, dark mode reload persistence, keyboard tab navigation (`tabFocusOk: true`), and tracker-dependent checks (`postureParityOk`, `mobileModalOverflow`) reported as inapplicable (`null`).
- Live loopback `--serve` zero-cookie dual-port isolation & feedback retry idempotency (`live-serve-retry-idempotency`): verified unauthenticated `GET /` carries zero project markers and zero cookies, unauthenticated `GET /app` returns `401` (`unauthBlocked: true`), opened two concurrent previews on separate loopback ports in one shared browser context via `#auth=<pageToken>`, verified `#auth=` stripped (`urlStripped: true`), zero browser cookies (`noCookies: true`), dual-port reload isolation (`dualPortIsolated: true`), authenticated `Open link ↗` across primary click, `Ctrl+Click`, middle-click, and keyboard `Enter` (`openLinkOk: true`), and dropped-confirmation `POST /feedback` retry reusing the identical 32-hex `request` ID with `persistedCount: 1` (`serveErrors: []`).
- Deterministic synthetic edge UI-contract probe (`synthetic-edge-ui-contracts`, `errors: []`): verified unified Dependency lab impact parity across queue rows and detail pills including deferred-bridge transitive unknown chains (`0` / `—` matching `Clears 0 directly` + `Reach Unknown` + `1 deferred downstream`), unknown-status citing-record copy (`live record(s) cite this item` without mislabeling confirmed-open dependents), `Ready to start (non-epic)` and `Excludes decisions` Next bets posture labels, all-blocked auto-epic `Work to pursue · 0`, `#qOpenOnly` keyboard focus preservation and `Exclude deferred & unknown` labeling, `#qHeadTitle` inside `<h3>`, `Has pending prereq` vs `Unresolved links` vs `Has downstream dependents` queue filters, `Unknown readiness` badge + `Tracker readiness` conflict preservation, keyboard-accessible `Browse all 61` (unknown dependents) and `Browse all 301` (Work Detail Relationships >300 children) expansions, dangling Timeline `event.related` rendered as non-clickable `(outside capture)` text, mobile `.directLink` (`Open link ↗`) visibility at `390×844`, unmodeled-only effort formula showing `No modeled records`, withheld/missing synthetic usage tool labels without `"undefined"`, unknown-status-only Change review showing `0` `Unfinished now (+1 unknown)` rather than `1 Unfinished now`, absence of internal governance codes in user-facing UI, Work mix `Unknown status` vs `Unknown readiness` separation and individual multi-assignee filtering surviving >30d compact HTML, GitHub `Marked blocked` posture, editorial bet reconciliation, and sub-millisecond all-history Change review & Timeline ordering.

## Reproduce

```sh
# 4-repository benchmark matching the 8 rows above (4 synthetic + 4 real-repo subjects):
node packages/trajectory-core/bin/trajectory.mjs benchmark --synthetic \
  --repos /path/to/homelab,/path/to/ontological,/path/to/syzygy,/path/to/butlers

# 4-repository Chromium E2E matching the 7 entries above (4 repos + git-only + live --serve + synthetic edges):
PLAYWRIGHT_CORE_PATH=/path/to/playwright-core \
  node packages/trajectory-core/scripts/verify-browser.mjs \
  /path/to/homelab /path/to/ontological /path/to/syzygy /path/to/butlers
```
