# Polaris benchmark human-panel calibration rule, version 1

Protocol addendum `polaris-benchmark-panel-calibration/1`, for pursuit
2026-11-21b R21 slice 2 (`syzygy-5dhm.102`), moving R21 (`syzygy-5dhm.98`):

> The scorecard then shows, for every model-graded measure, its agreement with
> the people on that sample. A measure whose agreement is below a bound written
> in advance is marked uncalibrated and cannot carry a win. Human answers are
> Observed evidence of those readers; model answers stay Inferred. Answers are
> pooled across passes, and no agreement figure is shown until a minimum sample
> fixed in the protocol is reached; until then the measure reads 'calibrating',
> which also cannot carry a win. Panel minutes go on R3's cost line. ... Each
> sitting records how familiar the owner already is with the sampled repository,
> on a three-point scale, because a reader who knows the project is not the
> newcomer the measure is about; agreement is reported with and without familiar
> samples.

This addendum binds over `docs/polaris-generation/BENCHMARK-v4.md` (protocol
`polaris-benchmark-protocol/4`, SHA-256
`1b5d29ef3733a25f7091c7f07a06f9c09d4e8498d8f6503a359d9da97885693b`, frozen by
`docs/evidence/syzygy-5dhm-147/protocol-freeze-v4-r5.json`, SHA-256
`0fb0a498ce51cb3686a8403b152fa1fd95220048e680bdf4e55becbcf6e63b34`). It is an
experiment's procedure addendum, not a specification: it changes no adopted
requirement, binds no render or run on its own, and modifies no file frozen by
`protocol-freeze-v3.json`, `protocol-freeze-v4-r5.json`,
`tightening-schedule-freeze-v1.json`, or `budget-aggregation-freeze-v1.json`.

## Freeze commitment

This file and its pure evaluator and calibration gate,
`packages/polaris-dossier/src/benchmark-panel-calibration.ts`, are frozen by
their SHA-256 digests in
`docs/evidence/syzygy-5dhm-102/panel-calibration-freeze-v1.json` before the
first human-panel sitting is scored. The commit that adds that record is the
freeze. A change to either part is a new version with a new freeze record;
calibration results scored under different freeze digests are never compared.

## Model-graded measures subject to calibration

Four closed model-graded measures are subject to human-panel calibration
(`MODEL_GRADED_MEASURES`):

1. `comprehension` — model-graded comprehension question scoring (governs the
   `comprehension` and `answer-economy` benchmark dimensions).
2. `depth` — model-graded depth question scoring (governs the `depth` and
   `answer-economy` benchmark dimensions).
3. `tasks` — model-graded task question scoring (reported on the scorecard).
4. `truth` — model-checked claim verification (governs the `truth` benchmark
   dimension).

The `cost` dimension rests on counted tokens and is not model-graded.

## Epistemic discipline (VIS-2)

- Human panel answers, ratings, and preferences recorded in local sitting
  records (`benchmark-human-panel.ts`) are labelled **`Observed`** evidence of
  those readers (`humanEpistemicLabel: "Observed"`).
- Model grader answers and claim-checker outputs stay labelled **`Inferred`**
  (`modelEpistemicLabel: "Inferred"`).
- Agreement figures compare `Observed` human judgements against `Inferred`
  model judgements over the same sampled items; an agreement figure is therefore
  `Inferred`, and an unreached or absent calibration state is `Unknown`, never
  zero.

## Pooling across passes and familiarity stratification

Each admitted panel sitting comparison record (`PanelSittingCalibrationInput`)
carries:

- `sittingId`: safe non-empty identifier (`^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$`),
  unique across all pooled sittings (duplicate `sittingId` values are refused so
  no sitting can be double-counted);
- `passId`: safe non-empty pass identifier;
- `repository`: non-empty clean string without control characters;
- `familiarity`: one of the closed three-point scale values from
  `benchmark-human-panel.ts`: `'unfamiliar'`, `'somewhat-familiar'`, or
  `'familiar'`;
- `panelMinutes`: finite non-negative number `<= 1440` (`-0` normalized to `0`);
- `humanEpistemicLabel`: `'Observed'`;
- `modelEpistemicLabel`: `'Inferred'`;
- `measures`: plain object keyed by the exact four `MODEL_GRADED_MEASURES`, each
  entry a plain object `{ agreed, total }` of non-negative safe integers with
  `0 <= agreed <= total`.

Answers pool additively across passes. For each measure `m`, two strata are
computed independently:

1. **With familiar samples (`allSamples`)**: exact integer sums of `agreed` and
   `total` across all pooled sittings (`unfamiliar`, `somewhat-familiar`, and
   `familiar`).
2. **Without familiar samples (`withoutFamiliar`)**: exact integer sums of
   `agreed` and `total` across all pooled sittings where
   `familiarity !== 'familiar'` (i.e. `unfamiliar` and `somewhat-familiar`
   readers only), because a reader who already knows the project is not the
   newcomer the measure is about.

## Fixed minimum sample size and exact rational agreement bound

Fixed before the first sitting:

- **Minimum pooled sample size (`PANEL_CALIBRATION_MIN_SAMPLE`)**: **`20`**
  paired items per measure per stratum.
- **Minimum agreement bound (`PANEL_CALIBRATION_AGREEMENT_BOUND`)**: exact
  rational **`4/5`** (`numerator = 4`, `denominator = 5`, i.e. `0.8000`).

Exact integer cross-multiplication (`BigInt`) decides the threshold with zero
IEEE-754 floating-point drift:

```text
BigInt(agreed) * BigInt(5) >= BigInt(4) * BigInt(total)
```

For each stratum `(agreed, total)`:

- If `total < 20`: status is **`calibrating`**, and `agreementRate` is `null`
  (no agreement figure is shown until the minimum sample of `20` is reached).
- Else if `BigInt(agreed) * 5n < 4n * BigInt(total)`: status is
  **`uncalibrated`**, and `agreementRate` is shown (`round4(agreed / total)`
  beside the exact integer fraction `agreed/total`).
- Else (`total >= 20` and `BigInt(agreed) * 5n >= 4n * BigInt(total)`): status
  is **`calibrated`**, and `agreementRate` is shown (`round4(agreed / total)`
  beside the exact integer fraction `agreed/total`).

### Overall measure status

For each measure `m`, the overall calibration status combines both strata
fail-closed:

- If either `allSamples` or `withoutFamiliar` is **`uncalibrated`**, the
  measure's overall status is **`uncalibrated`**.
- Else if either `allSamples` or `withoutFamiliar` is **`calibrating`**, the
  measure's overall status is **`calibrating`**.
- Else (both `allSamples` and `withoutFamiliar` are **`calibrated`**), the
  measure's overall status is **`calibrated`**.

Thus, adding `familiar` sittings can never hide low agreement on unfamiliar
readers or satisfy the minimum sample on unfamiliar readers.

## Win-rule calibration gate (fail-closed)

`applyCalibrationToVerdict(tentativeVerdict, calibration)` enforces:

- A tentative `'loss'` stays `'loss'` (calibration never hides a benchmark
  loss).
- A tentative `'unresolved'` stays `'unresolved'`.
- A tentative `'win'` is admitted as `'win'` **ONLY** when a valid calibration
  summary is present **AND** every measure in `MODEL_GRADED_MEASURES` has
  overall status `'calibrated'`.
- If calibration is absent (`null`) or ANY model-graded measure has status
  `'calibrating'` or `'uncalibrated'`, a tentative `'win'` is demoted to
  `'unresolved'`, and `blockedByMeasures` lists every blocking measure in
  canonical order.

A win therefore **never** rests on a `'calibrating'` or `'uncalibrated'`
measure.

## Panel minutes on the cost line

Across all pooled sittings:

- When one or more sittings are pooled, `totalPanelMinutes` is the exact sum of
  each sitting's `panelMinutes` (normalized `-0 -> 0`, rounded to 2 decimal
  places for display).
- When zero sittings are pooled (or calibration is absent), `totalPanelMinutes`
  is `null` and renders on the scorecard's cost line as **`Unknown`**, never
  zero (VIS-2).
