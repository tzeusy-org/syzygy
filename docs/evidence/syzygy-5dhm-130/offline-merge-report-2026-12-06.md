# Offline Merge Report — `syzygy-5dhm.130` (R28 S1)

Status: Not authority. Offline deterministic merge experiment over stored Redis drafts (`498ecd0d6d007db11ddb3aea9428552598a78622`). No new dossier run, no session, no provider call.

## 1. Pre-Registered Threshold Evaluation

The variance threshold was committed in `docs/evidence/syzygy-5dhm-130/variance-threshold-2026-12-06.md` (commit `f5f242e90`) **before** inspecting `syzygy-5dhm.127` (`docs/evidence/syzygy-5dhm-127/stored-run-measures.json`).

| Pre-registered criterion | Threshold | R27 `[Observed]` value | Outcome |
|---|---:|---:|---|
| Mean pairwise cited-path Jaccard | <= 0.70 | `0.613` | Met |
| Second-run marginal cluster gain (or single-run share <= 0.75 of pooled ceiling) | >= 0.25 (<= 0.75) | median `0.722` across 30 ordered pairs at strict `0.5`; single-run share of 3819 supported cited lines `0.236`–`0.454` | Met |

Both pre-registered criteria are met on the stored Redis runs, so R28 S1 proceeded to build the offline deterministic merge module (`packages/polaris-dossier/src/draft-merge.ts`) and measure coverage gain and conflicts.

## 2. Offline Merge Measurements (`[Observed]`)

Produced by `scripts/measure_offline_draft_merge.mjs` over read-only stored Redis runs; full machine-readable record with SHA-256 input digests (21 input files across all 6 cohort runs + R27 record) in `docs/evidence/syzygy-5dhm-130/offline-merge-measurement-2026-12-06.json`. Determinism (`deterministic: true`) and exact block conservation (`secondary === secondaryOnly + conflictingPairs + identicalDeduplicated` and `totalMergedBlocks === primary + secondaryOnly + conflictingPairs`) are verified on every pair and population.

### Population-Matched 6-Run Pooled Ceilings (`2ecdcab0`, `36df95fa`, `4465d22f`, `658f2f90`, `d9411d26`, `ffe579c7`)

- **Fidelity-supported blocks** (matching R27's exact `supportedClaim` predicate over each run's last fidelity verdict packet): `39` distinct paths, `3819` distinct cited lines, `80` clusters (`any`), `545` clusters (`strict`, Jaccard >= 0.5).
- **All cited blocks** (each run's latest `drafts/rev-<n>.json`): `39` distinct paths, `3905` distinct cited lines, `93` clusters (`any`), `650` clusters (`strict`, Jaccard >= 0.5).
- **Cluster-ceiling shares**: computed by projecting each pair onto the true 6-run union-find partition (`projectRunsOntoPooledClusters`) so that primary, secondary, and merged pair counts are genuine subsets of the 6-run partition (never dividing 2-run transitive counts by a 6-run scalar). Two-run marginal gains (`secondaryAddsShareOfPrimary`) are reported alongside from the 2-run cluster partition.

### Pair 1: Latest `draft-v4` pair (`658f2f90` brief-v7 + `ffe579c7` brief-v4)

- **Outline choice**: `658f2f90` chosen by `inventory-thesis-coverage` (`7` vs `4` inventory entries covered by thesis, scored against stored run `658f2f90` inventory `rev-1`). Deep dive `mechanism-deep-dive` preserved as its own outline bucket (`19` supported / `16` all-cited blocks).
- **Fidelity-supported blocks** (`112` primary, `139` secondary -> `247` merged blocks; conservation `16 + 119 + 4 = 139`):
  - Distinct cited paths: `18 -> 19` (`+1`, `+5.6%`; 6-run ceiling share `46.2% -> 48.7%`, `+2.5pp`).
  - Distinct cited lines: `1486 -> 1794` (`+308`, `+20.7%`; 6-run ceiling share `38.9% -> 47.0%`, `+8.1pp`).
  - 2-run claim clusters: `any` `29 -> 45` (`+16`, `+55.2%`); `strict >= 0.5` `100 -> 178` (`+78`, `+78.0%`).
  - 6-run pooled cluster projection:
    - `any` (of `80`): `8 -> 12` (`+4`; ceiling share `10.0% -> 15.0%`, `+5.0pp`).
    - `strict >= 0.5` (of `545`): `98 -> 165` (`+67`; ceiling share `18.0% -> 30.3%`, `+12.3pp`).
  - Conflicts listed for editor (never silently picked): `119` (`20` same-span divergent claim, `99` overlapping-span different-evidence; mean overlap Jaccard `0.485`); `4` identical deduplications; `16` secondary-only additions.
- **All cited blocks** (`153` primary, `214` secondary -> `362` merged blocks; conservation `27 + 182 + 5 = 214`):
  - Distinct cited paths: `19 -> 21` (`+2`, `+10.5%`; 6-run ceiling share `48.7% -> 53.8%`, `+5.1pp`).
  - Distinct cited lines: `1518 -> 1831` (`+313`, `+20.6%`; 6-run ceiling share `38.9% -> 46.9%` of `3905`, `+8.0pp`).
  - 2-run claim clusters: `any` `37 -> 64` (`+27`, `+73.0%`); `strict >= 0.5` `128 -> 239` (`+111`, `+86.7%`).
  - 6-run pooled cluster projection:
    - `any` (of `93`): `6 -> 10` (`+4`; ceiling share `6.5% -> 10.8%`, `+4.3pp`).
    - `strict >= 0.5` (of `650`): `118 -> 205` (`+87`; ceiling share `18.2% -> 31.5%`, `+13.3pp`).
  - Conflicts listed: `182` (`32` same-span, `150` different-evidence); `5` identical deduplications; `27` secondary-only additions.

### Pair 2: Same-brief `draft-v2` pair (`36df95fa` brief-v1 + `4465d22f` brief-v1)

- **Outline choice**: `36df95fa` chosen by `inventory-thesis-coverage` (`7` vs `5` inventory entries covered by thesis, scored against stored run `36df95fa` inventory `rev-1`). Deep dive `mechanism-deep-dive` preserved as its own outline bucket (`7` blocks).
- **Fidelity-supported blocks** (`97` primary, `80` secondary -> `177` merged blocks; conservation `6 + 74 + 0 = 80`):
  - Distinct cited paths: `28 -> 29` (`+1`, `+3.6%`; 6-run ceiling share `71.8% -> 74.4%`, `+2.6pp`).
  - Distinct cited lines: `1709 -> 2002` (`+293`, `+17.1%`; 6-run ceiling share `44.7% -> 52.4%`, `+7.7pp`).
  - 2-run claim clusters: `any` `34 -> 40` (`+6`, `+17.6%`); `strict >= 0.5` `90 -> 138` (`+48`, `+53.3%`).
  - 6-run pooled cluster projection:
    - `any` (of `80`): `11 -> 13` (`+2`; ceiling share `13.8% -> 16.3%`, `+2.5pp`).
    - `strict >= 0.5` (of `545`): `89 -> 132` (`+43`; ceiling share `16.3% -> 24.2%`, `+7.9pp`).
  - Conflicts listed for editor: `74` (`19` same-span divergent claim, `55` overlapping-span different-evidence; mean overlap Jaccard `0.492`); `0` identical deduplications; `6` secondary-only additions.
- **All cited blocks** (`126` primary, `98` secondary -> `223` merged blocks; conservation `6 + 91 + 1 = 98`):
  - Distinct cited paths: `28 -> 29` (`+1`, `+3.6%`; 6-run ceiling share `71.8% -> 74.4%`, `+2.6pp`).
  - Distinct cited lines: `1765 -> 2060` (`+295`, `+16.7%`; 6-run ceiling share `45.2% -> 52.8%` of `3905`, `+7.6pp`).
  - 2-run claim clusters: `any` `37 -> 43` (`+6`, `+16.2%`); `strict >= 0.5` `117 -> 173` (`+56`, `+47.9%`).
  - 6-run pooled cluster projection:
    - `any` (of `93`): `12 -> 14` (`+2`; ceiling share `12.9% -> 15.1%`, `+2.2pp`).
    - `strict >= 0.5` (of `650`): `113 -> 164` (`+51`; ceiling share `17.4% -> 25.2%`, `+7.8pp`).
  - Conflicts listed: `91` (`24` same-span, `67` different-evidence); `1` identical deduplication; `6` secondary-only additions.

## 3. Implication for R28 S2 (`[Inferred]`)

- Offline merging recovers `+7.7pp` to `+8.1pp` of the 6-run pooled cited-line ceiling (`+7.9pp` to `+12.3pp` of strict 6-run supported claim clusters, `+2.5pp` to `+5.0pp` of loose 6-run supported clusters) from a second draft, with `0` silent conflict drops.
- Because independent authors phrase overlapping claims differently rather than emitting verbatim duplicates, deterministic span alignment surfaces `74`–`119` conflicting pairs on fidelity-supported blocks (`~75%`–`83%` citing overlapping-but-distinct evidence) for editor reconciliation.
- Consistent with `syzygy-5dhm.111`, the two-author run mode (`syzygy-5dhm.131`, R28 S2) remains gated on two fresh runs at the current brief and schema version adding >= 25% supported-claim clusters under both clustering rules (`any` and `strict`).
