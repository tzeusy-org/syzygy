# Proposal: Human-panel calibration agreement figures, win-rule gate, and panel minutes on `review.html` (version 2.107)

## Why

Pursuit 2026-11-21b R21 (`syzygy-5dhm.98`, slice 2 `syzygy-5dhm.102`) requires that every model-graded measure on the benchmark scorecard show its agreement with human panel readers on the sampled repositories (reported both with and without familiar samples, marking human answers `Observed` and model answers `Inferred`), show `calibrating` with no agreement figure until a fixed minimum pooled sample is reached, mark measures below a pre-sitting agreement bound as `uncalibrated`, prohibit any `win` verdict from resting on a `calibrating` or `uncalibrated` measure, and place panel minutes on the scorecard cost line.

## What changes

- Freeze `docs/polaris-generation/BENCHMARK-PANEL-CALIBRATION-v1.md` and `packages/polaris-dossier/src/benchmark-panel-calibration.ts` in `docs/evidence/syzygy-5dhm-102/panel-calibration-freeze-v1.json` without modifying any existing frozen manifest.
- Allow optional `panelCalibration` (`polaris-benchmark-panel-calibration/1`) on stored `benchmark-scorecard.json` records, validated against closed key sets and recomputed via exact `BigInt` rational arithmetic (`minSample = 20`, `agreementBound = 4/5`).
- Render per-measure calibration items, the fail-closed win-rule gate (`applyCalibrationToVerdict`), and pooled panel minutes (`Unknown` when absent, never zero) inside `review-benchmark-scorecard` on `review.html`.
- Keep full backward compatibility with pre-version-2.107 scorecards and leave provider mode byte-identical.
