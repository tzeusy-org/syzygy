# Tasks: Dossier R9 Pole strips, dated rationale cards, and derived-row citations

1. Author `openspec/changes/dossier-r9-pole-strips-rationale-cards/` (`REQ-polaris-generation-034 v2.111`) and commit + locally tag `polaris-dossier-r9-pole-strips-v2.111`.
2. Extend `changelog-recognize.ts`, `changelog-timeline.ts`, `local-render.ts`, and `dossier-changelog-timeline.ts` with `changelog-rationale` v1 and `#how-it-got-here` rationale cards.
3. Add `apps/three-surface-poc/src/polaris-generation/dossier-pole-test-strip.ts`, wire it into `dossier-site.ts` on Pole pages, and add `id="test-name-<id>"` anchors in `dossier-test-names.ts`.
4. Add `packages/polaris-dossier/src/derived-row-citation.ts`, bump brief to `polaris-dossier-brief-v41`, add optional `derivedRow` on `citation` in `draft-schema.ts`, wire `derivedRowCitationFindings` in `check.ts`, and register the new file in `cli.test.ts`.
5. Add unit and integration tests for literal strip membership, dated rationale cards, and derived-row citation verification; update governance/reconciliation files (`A-428`) and verify all checks pass.
