# Version 2.109 semantic delta

[Inferred] Candidate agent-decided amendment under VIS-4. This file states what changes against version 2.108 (`NORMATIVE-CHANGE-WORKFLOW.md`).

## Change class

Normative: one MODIFIED requirement, REQ-polaris-generation-034, in one home (the specification). Two paragraphs and three scenarios are added after the shape-vocabulary paragraphs of version 2.108: a stored `benchmark-scorecard.json` (`polaris-benchmark-scorecard-record/1`) MAY carry an optional `panelCalibration` summary (`polaris-benchmark-panel-calibration/1`) validated against closed key sets and recomputed via exact `BigInt` rational arithmetic against the frozen pre-sitting constants (`minSample = 20`, `agreementBound = 4/5`) for the four model-graded measures (`comprehension`, `depth`, `tasks`, `truth`); `review.html` renders per-measure agreement both with familiar samples (`allSamples`) and without familiar samples (`withoutFamiliar`), labels human answers `Observed` and model answers `Inferred`, displays `calibrating` with no numeric agreement figure below 20 pooled items, marks measures below `4/5` as `uncalibrated`, enforces the fail-closed win-rule calibration gate (demoting any tentative `win` resting on absent, `calibrating`, or `uncalibrated` calibration to `unresolved` while preserving `loss`), and displays pooled panel minutes on the scorecard cost line (`Unknown` when absent, never zero, VIS-2); pre-version-2.109 scorecards without `panelCalibration` remain readable, `passIds` pass secret screening fail-closed (SEC-5), all dynamic strings are HTML-escaped, no `<script>` is added, and provider mode is unchanged.

## Composition

[Observed] The predecessor is the MODIFIED text in `openspec/changes/dossier-shape-vocabulary/proposed/polaris-generation/spec.md` (dossier shape vocabulary version 2.108, row A-425, commit `997201b0faa7a7049998ab6598cfabe8c2c1bc9c`, tag `polaris-dossier-shape-vocabulary-v2.108`; sha256 `013795acdb3610bca4377a7dfb8cae67946cd4a4c08440e943ded7d4f4a1509e`). [Inferred] Once adopted, this version's complete MODIFIED REQ-polaris-generation-034 (`openspec/changes/dossier-panel-calibration/proposed/polaris-generation/spec.md`, sha256 `d017eb6a0f4ac04f54b1226dc793a7e4333e77a4306bfee081d1cf3b51211572`) replaces that text, composed after version 2.108. Its ID, Source line, Scope line, name and warrants block are unchanged, so `GOVERNING-DEPENDENCIES.json` is version 2.108's, byte for byte.

## Carried unchanged

[Observed] Of the predecessor requirement's 4384 lines, all requirement lines and all 621 predecessor scenarios are carried unchanged and in order; 2 normative paragraphs and 3 scenarios (22 net lines) are inserted (`621 -> 624` in REQ-polaris-generation-034, `979 -> 982` total).

## Added

[Observed] 2 paragraphs and 3 scenarios are inserted:
- "Scorecard renders pooled human-panel agreement with and without familiar samples and panel minutes on the cost line"
- "Calibrating or uncalibrated measures cannot carry a win verdict"
- "Forged panel calibration fails closed while pre-version-2.109 scorecards stay readable and provider mode is unchanged"

## Removed

[Observed] 0 lines are removed.

## Effect on bytes

[Observed] Adds `docs/polaris-generation/BENCHMARK-PANEL-CALIBRATION-v1.md`, `docs/evidence/syzygy-5dhm-102/panel-calibration-freeze-v1.json`, `packages/polaris-dossier/src/benchmark-panel-calibration.ts`, and `packages/polaris-dossier/src/benchmark-panel-calibration.test.ts`; extends `packages/polaris-dossier/src/benchmark-scorecard.ts` to validate optional `panelCalibration`, apply `applyCalibrationToVerdict`, render per-measure calibration items, and show panel minutes on the cost line. When `benchmark-scorecard.json` is absent, rendered bytes are unchanged; every narrative page, map, reference page, source page, existing frozen protocol manifest, and provider-mode golden byte is unchanged.
