# Tasks — dossier benchmark scorecard (version 2.106, syzygy-5dhm.85)

1. Commit spec delta `REQ-034 v2.106` under `openspec/changes/dossier-benchmark-scorecard/`, record adoption row `A-423` in `.syzygy/governance/decisions/AGENT-ADOPTIONS.md`, update `PROJECT-STATUS.md`, `openspec/README.md`, `scripts/count_polaris_effective_scenarios.py`, and `scripts/check_spec_reconciliation.py`, and create local annotated tag `polaris-dossier-benchmark-scorecard-v2.106`.
2. Add `benchmarkScorecard` to `RUN_LAYOUT` (`state-directory.ts`) and `RUN_TREE_BOUNDS` (`run-tree-read.ts`).
3. Implement `packages/polaris-dossier/src/benchmark-scorecard.ts` with bounded regular-file reads, strict fail-closed validation, sibling-run scanning per repository identity (never opening `run-*.agents/`), run-over-run comparison per mechanism version, and `withBenchmarkScorecard` for `review.html`.
4. Wire `withBenchmarkScorecard` in `packages/polaris-dossier/src/render.ts`.
5. Add unit and render tests (`benchmark-scorecard.test.ts`, `render.test.ts`, `cli.test.ts`) and update pinned hashes in `state-figures.test.ts` and `running-example.test.ts`.
6. Run full verification (`npm run check`, `npm run test:tiers`, targeted vitest runs, governance/scenario/reconciliation checks) and confirm all three frozen protocol manifests and provider golden are untouched.
