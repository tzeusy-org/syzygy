# Tasks: Dossier CLI commands and flags, Pole disagreement callouts, and R1 planted-drift scoring

1. Add closed, versioned rule `DOC_COMMAND_FLAG` (`doc-command-flag` v1) in `packages/polaris-dossier/src/derive-rules.ts`.
2. Implement pure lexical CLI command and flag recognizer (`doc-commands-recognize.ts`) and bidirectional reconciler + standalone driver (`doc-commands.ts`), and wire optional `commandsAndFlags` through `doc-references.ts`, `render.ts`, `local-render.ts`, `live.ts`, and `dossier-docs-and-code.ts`.
3. Implement non-suppressible Pole disagreement callouts (`pole-disagreements` v1, `dossier-pole-disagreements.ts`) and wire into `dossier-site.ts` without altering non-disagreement Pole pages or provider-mode golden bytes.
4. Implement additive synthetic planted-drift fixture (`PLANTED_DRIFT_FIXTURE`, 10 drift rows + 6 controls) and R1 scorer (`benchmark-planted-drift.ts`) without modifying any file in the five frozen protocol manifests or `synthetic-shapes.testkit.ts`.
5. Add unit tests, integration tests, and commit-bound rule-6 mutation proof (`docs/evidence/syzygy-5dhm-121/doc-commands-mutants-2026-12-07.json`, 58/58 killed).
6. Author `openspec/changes/dossier-doc-commands-and-drift/` (`REQ-polaris-generation-034 v2.118`), commit + locally tag `polaris-dossier-doc-commands-and-drift-v2.118`, and adopt via row `A-438` with full reconciliation, scenario count, and governance checks.
