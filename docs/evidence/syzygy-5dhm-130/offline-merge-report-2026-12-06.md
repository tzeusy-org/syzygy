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

Produced by `scripts/measure_offline_draft_merge.mjs` over read-only stored Redis runs; full machine-readable record with SHA-256 input digests in `docs/evidence/syzygy-5dhm-130/offline-merge-measurement-2026-12-06.json`. Determinism verified byte-for-byte (`deterministic: true` on both pairs).

R27 6-run pooled ceiling reference: `39` distinct paths, `3819` supported cited lines, `80` clusters (`any`), `545` clusters (`strict`, Jaccard >= 0.5).

### Pair 1: Latest `draft-v4` pair (`658f2f90` brief-v7 + `ffe579c7` brief-v4)

- **Outline choice**: `658f2f90` chosen by `inventory-thesis-coverage` (`7` vs `4` inventory entries covered by thesis).
- **Fidelity-supported blocks** (`112` primary, `139` secondary -> `247` merged blocks):
  - Distinct cited paths: `18 -> 19` (`+1`, `+5.6%`; ceiling share `46.2% -> 48.7%`, `+2.5pp`).
  - Distinct cited lines: `1486 -> 1794` (`+308`, `+20.7%`; ceiling share `38.9% -> 47.0%`, `+8.1pp`).
  - Claim clusters (`any`): `29 -> 45` (`+16`, `+55.2%`; ceiling share `36.3% -> 56.3%`, `+20.0pp`).
  - Claim clusters (`strict >= 0.5`): `100 -> 178` (`+78`, `+78.0%`; ceiling share `18.3% -> 32.7%`, `+14.4pp`).
  - Conflicts listed for editor (never silently picked): `119` (`20` same-span divergent claim, `99` overlapping-span different-evidence; mean overlap Jaccard `0.485`); `2` identical deduplications; `16` secondary-only additions.
- **All cited blocks** (`153` primary, `214` secondary -> `361` merged blocks):
  - Distinct cited paths: `19 -> 21` (`+2`, `+10.5%`; ceiling share `48.7% -> 53.8%`).
  - Distinct cited lines: `1518 -> 1831` (`+313`, `+20.6%`; ceiling share `39.7% -> 47.9%`).
  - Claim clusters (`any`): `37 -> 64` (`+27`, `+73.0%`); (`strict >= 0.5`): `128 -> 239` (`+111`, `+86.7%`).
  - Conflicts listed: `181` (`32` same-span, `149` different-evidence).

### Pair 2: Same-brief `draft-v2` pair (`36df95fa` brief-v1 + `4465d22f` brief-v1)

- **Outline choice**: `36df95fa` chosen by `inventory-thesis-coverage` (`7` vs `5` inventory entries covered by thesis).
- **Fidelity-supported blocks** (`97` primary, `80` secondary -> `177` merged blocks):
  - Distinct cited paths: `28 -> 29` (`+1`, `+3.6%`; ceiling share `71.8% -> 74.4%`, `+2.6pp`).
  - Distinct cited lines: `1709 -> 2002` (`+293`, `+17.1%`; ceiling share `44.7% -> 52.4%`, `+7.7pp`).
  - Claim clusters (`any`): `34 -> 40` (`+6`, `+17.6%`; ceiling share `42.5% -> 50.0%`, `+7.5pp`).
  - Claim clusters (`strict >= 0.5`): `90 -> 138` (`+48`, `+53.3%`; ceiling share `16.5% -> 25.3%`, `+8.8pp`).
  - Conflicts listed for editor: `74` (`19` same-span divergent claim, `55` overlapping-span different-evidence; mean overlap Jaccard `0.492`); `0` identical deduplications; `6` secondary-only additions.

## 3. Implication for R28 S2 (`[Inferred]`)

- Offline merging recovers `+7.7pp` to `+8.1pp` of the 6-run pooled cited-line ceiling (`+8.8pp` to `+14.4pp` of strict claim clusters) from a second draft, with `0` silent conflict drops.
- Because independent authors phrase overlapping claims differently rather than emitting verbatim duplicates, deterministic span alignment surfaces `74`–`119` conflicting pairs on fidelity-supported blocks (`~80%` citing overlapping-but-distinct evidence) for editor reconciliation.
- Consistent with `syzygy-5dhm.111`, the two-author run mode (`syzygy-5dhm.131`, R28 S2) remains gated on two fresh runs at the current brief and schema version adding >= 25% supported-claim clusters under both clustering rules (`any` and `strict`).
