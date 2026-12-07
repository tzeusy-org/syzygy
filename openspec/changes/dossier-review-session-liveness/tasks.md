# Tasks: Dossier review-session liveness (version 2.122)

1. Add `packages/polaris-dossier/src/session-liveness.ts` and wire it into the launched run's loop in `polaris.ts`.
2. Add unit tests (`session-liveness.test.ts`, `polaris-review-liveness.test.ts`) and the integration test with asynchronously spawned fake sessions (`session-liveness-spawn.test.ts`); run rule-6 mutants on the detection path.
3. Commit the version 2.122 spec delta over version 2.118 (`dossier-doc-commands-and-drift`), record adoption row `A-442` with tag `polaris-dossier-review-session-liveness-v2.122`, and update `PROJECT-STATUS.md`, `openspec/README.md`, `scripts/count_polaris_effective_scenarios.py` and `scripts/check_spec_reconciliation.py`.
4. Run `npm run check`, the integration tier for the dossier package, `count_polaris_effective_scenarios.py --check`, `check_spec_reconciliation.py --check` and `check_governance.py`.
