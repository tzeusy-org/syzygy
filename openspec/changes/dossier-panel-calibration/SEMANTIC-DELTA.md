# Version 2.107 semantic delta

[Inferred] Candidate agent-decided amendment under VIS-4. This file states what changes against version 2.106 (`NORMATIVE-CHANGE-WORKFLOW.md`).

## Change class

Normative: one MODIFIED requirement, REQ-polaris-generation-034, in one home (the specification). Two paragraphs and three scenarios are added after the benchmark-scorecard paragraphs of version 2.106: a stored `benchmark-scorecard.json` (`polaris-benchmark-scorecard-record/1`) MAY carry an optional `panelCalibration` summary (`polaris-benchmark-panel-calibration/1`) validated against closed key sets and recomputed via exact `BigInt` rational arithmetic against the frozen pre-sitting constants (`minSample = 20`, `agreementBound = 4/5`) for the four model-graded measures (`comprehension`, `depth`, `tasks`, `truth`); `review.html` renders per-measure agreement both with familiar samples (`allSamples`) and without familiar samples (`withoutFamiliar`), labels human answers `Observed` and model answers `Inferred`, displays `calibrating` with no numeric agreement figure below 20 pooled items, marks measures below `4/5` as `uncalibrated`, enforces the fail-closed win-rule calibration gate (demoting any tentative `win` resting on absent, `calibrating`, or `uncalibrated` calibration to `unresolved` while preserving `loss`), and displays pooled panel minutes on the scorecard cost line (`Unknown` when absent, never zero, VIS-2); pre-version-2.107 scorecards without `panelCalibration` remain readable, `passIds` pass secret screening fail-closed (SEC-5), all dynamic strings are HTML-escaped, no `<script>` is added, and provider mode is unchanged.

## Composition

[Observed] The predecessor is the MODIFIED text in `openspec/changes/dossier-benchmark-scorecard/proposed/polaris-generation/spec.md` (dossier benchmark scorecard version 2.106, row A-423, tag `polaris-dossier-benchmark-scorecard-v2.106`; sha256 `7e9202ee2ddbe7916b6930fd421a9debfc6ea7d8bfba755c3e4dafe2f8e5ddfc`). [Inferred] Once adopted, this version's complete MODIFIED REQ-polaris-generation-034 (`openspec/changes/dossier-panel-calibration/proposed/polaris-generation/spec.md`, sha256 `c99c2f0b31d5fb6cc13665acd34414db917bc9304394aec45a5a303de26f0988`) replaces that text, composed after version 2.106. Its ID, Source line, Scope line, name and warrants block are unchanged, so `GOVERNING-DEPENDENCIES.json` is version 2.106's, byte for byte.

## Carried unchanged

[Observed] Of the predecessor requirement's 4354 lines, all requirement lines and all 616 predecessor scenarios are carried unchanged and in order; 2 normative paragraphs and 3 scenarios (22 net lines) are inserted.

## Added

[Observed] 2 paragraphs and 3 scenarios are inserted:
- "Scorecard renders pooled human-panel agreement with and without familiar samples and panel minutes on the cost line"
- "Calibrating or uncalibrated measures cannot carry a win verdict"
- "Forged panel calibration fails closed while pre-version-2.107 scorecards stay readable and provider mode is unchanged"

## Removed

[Observed] 0 lines are removed.

## Effect on bytes

[Observed] Adds `docs/polaris-generation/BENCHMARK-PANEL-CALIBRATION-v1.md`, `docs/evidence/syzygy-5dhm-102/panel-calibration-freeze-v1.json`, `packages/polaris-dossier/src/benchmark-panel-calibration.ts`, and `packages/polaris-dossier/src/benchmark-panel-calibration.test.ts`; extends `packages/polaris-dossier/src/benchmark-scorecard.ts` to validate optional `panelCalibration`, apply `applyCalibrationToVerdict`, render per-measure calibration items, and show panel minutes on the cost line. When `benchmark-scorecard.json` is absent, rendered bytes are unchanged; every narrative page, map, reference page, source page, existing frozen protocol manifest, and provider-mode golden byte is unchanged.
