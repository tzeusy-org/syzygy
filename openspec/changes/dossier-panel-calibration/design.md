# Design: Panel calibration agreement, win-rule gate, and panel minutes (version 2.109)

## Pure frozen module

`packages/polaris-dossier/src/benchmark-panel-calibration.ts` is pure (no filesystem, network, or subprocess I/O) and `deepFreeze`s all outputs:

- Closed model-graded measures: `comprehension`, `depth`, `tasks`, `truth`.
- Fixed pre-sitting constants: `PANEL_CALIBRATION_MIN_SAMPLE = 20`, `PANEL_CALIBRATION_AGREEMENT_BOUND = { numerator: 4, denominator: 5 }`.
- Exact rational threshold via `BigInt` cross-multiplication (`BigInt(agreed) * 5n >= 4n * BigInt(total)`), eliminating IEEE-754 floating-point drift.
- Familiarity stratification: `allSamples` pools all sittings; `withoutFamiliar` pools sittings with `familiarity !== 'familiar'`. Overall measure status is `uncalibrated` if either stratum is `uncalibrated`, else `calibrating` if either is `calibrating`, else `calibrated`.
- Fail-closed win-rule gate (`applyCalibrationToVerdict`): preserves `loss` and `unresolved`; demotes tentative `win` to `unresolved` whenever calibration is absent or any model-graded measure is `calibrating` or `uncalibrated`.
- Strict stored-record parser (`parsePanelCalibrationSummary`): enforces plain objects, closed key sets (`Object.hasOwn`, rejecting unknown keys and `__proto__`), sitting-count ↔ stratum-count consistency, `totalPanelMinutes <= sittingsCount * PANEL_MAX_MINUTES`, and recomputes every stratum's `status` and `agreementRate` from its exact integer counts so forged records fail closed.

## Scorecard and `review.html` integration

- `parseBenchmarkScorecardRecord` accepts optional `panelCalibration`, preserving full backward compatibility with pre-version-2.109 records.
- `benchmarkScorecardGroup` and `compareBenchmarkScorecards` apply `applyCalibrationToVerdict` fail-closed, render panel minutes on the cost line (`Unknown` when absent, never zero), render the four per-measure calibration items, pass `passIds` through fail-closed secret screening (SEC-5), escape all dynamic strings, and emit no `<script>`.
- When `benchmark-scorecard.json` is absent, rendered output is unchanged; provider-mode output is unchanged.
