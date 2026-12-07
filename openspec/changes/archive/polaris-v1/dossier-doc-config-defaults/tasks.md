# Tasks: Dossier configuration keys and defaults reconciliation

1. Add closed, versioned rule `DOC_DEFAULT` (`doc-default` v1) in `packages/polaris-dossier/src/derive-rules.ts`.
2. Implement pure lexical recognizer and canonical literal comparator in `packages/polaris-dossier/src/doc-config-recognize.ts` and pure bidirectional reconciler + standalone driver in `packages/polaris-dossier/src/doc-config.ts`.
3. Wire `configurationDefaults` through `doc-references.ts`, `render.ts`, `local-render.ts`, `live.ts`, and `dossier-docs-and-code.ts` with zero extra blob reads and draft-independent anti-hiding.
4. Add unit tests, page tests, end-to-end `renderRun` anti-hiding test, and commit-bound rule-6 mutation evidence (`docs/evidence/syzygy-5dhm-120/`).
5. Author `openspec/changes/dossier-doc-config-defaults/` (`REQ-polaris-generation-034 v2.116`), commit + locally tag `polaris-dossier-doc-config-defaults-v2.116`, and adopt via row `A-434` with full reconciliation and governance checks.
