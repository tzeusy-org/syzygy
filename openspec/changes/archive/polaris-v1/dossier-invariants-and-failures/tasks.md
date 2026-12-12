# Tasks: Dossier invariants and failure strings per unit

1. Add closed, versioned per-language rules `ASSERTION_CALL` (`assertion-call` v1) and `FAILURE_STRING` (`failure-string` v1) in `packages/polaris-dossier/src/derive-rules.ts`.
2. Implement pure lexical recognizers in `packages/polaris-dossier/src/invariants-and-failures-recognize.ts` and tree-level SEC-5/VIS-2 harvest `deriveInvariantsAndFailures` in `packages/polaris-dossier/src/invariants-and-failures.ts` (exported via `@syzygy/polaris-dossier/invariants-and-failures`).
3. Wire `LocalInvariantsAndFailures`, `renderInvariantsAndFailures`, `invariantsAndFailuresSection` on `reference/cliffs.html`, and `machine.json` (`invariantsAndFailures`) on v31+ renders while preserving pre-v31 and provider-mode bytes.
4. Add golden recall + precision tests per language, tree-level SEC-5/VIS-2 tests, renderer tests, and commit-bound rule-6 mutation evidence (`docs/evidence/syzygy-5dhm-117/`).
5. Author `openspec/changes/dossier-invariants-and-failures/` (`REQ-polaris-generation-034 v2.115`), commit + locally tag `polaris-dossier-invariants-and-failures-v2.115`, and adopt via row `A-433` with full reconciliation and governance checks.
