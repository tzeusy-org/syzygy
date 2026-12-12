# Tasks: Dossier panel calibration (version 2.109)

1. Author `docs/polaris-generation/BENCHMARK-PANEL-CALIBRATION-v1.md` and `packages/polaris-dossier/src/benchmark-panel-calibration.ts`, and freeze both in `docs/evidence/syzygy-5dhm-102/panel-calibration-freeze-v1.json`.
2. Wire optional `panelCalibration`, fail-closed win-rule gate, and panel minutes into `packages/polaris-dossier/src/benchmark-scorecard.ts`.
3. Add unit and integration tests in `benchmark-panel-calibration.test.ts`, `benchmark-scorecard.test.ts`, `render.test.ts`, and update `cli.test.ts`.
4. Commit the version 2.109 spec delta (over v2.108 `dossier-shape-vocabulary`), create local annotated tag `polaris-dossier-panel-calibration-v2.109`, record adoption row `A-426` in `AGENT-ADOPTIONS.md`, and update `PROJECT-STATUS.md`, `openspec/README.md`, `scripts/count_polaris_effective_scenarios.py`, and `scripts/check_spec_reconciliation.py`.
5. Run `npm run check`, `npm run test:tiers`, targeted integration tests, `read-census`, `count_polaris_effective_scenarios.py --check`, `check_spec_reconciliation.py --check`, and `check_governance.py`.
