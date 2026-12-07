# Tasks: Dossier portable single-directory bundle with provenance first page

1. Author `openspec/changes/dossier-bundle/` (`REQ-polaris-generation-034 v2.121`), run one fresh-context spec review saving verbatim output to `docs/reviews/syzygy-5dhm-65/RBUNDLE-RAW.md`, commit + locally tag `polaris-dossier-bundle-v2.121`, and adopt via row `A-441` with reconciliation, scenario count, and governance checks.
2. Implement `packages/polaris-dossier/src/bundle.ts` (`bundleRun`, `verifyDossierBundle`, `auditBundleLinks`, `renderProvenancePage`, `computeContentDigest`, `computeManifestDigest`).
3. Register `bundle <run> --out <dir> [--site <n>]` in `packages/polaris-dossier/src/cli.ts` with closed options `['--out', '--site']` and zero network/exposure flags, and update `cli.test.ts`, `cli-table.test.ts`, and `agent-texts.test.ts`.
4. Add comprehensive unit tests (`packages/polaris-dossier/src/bundle.test.ts`) and integration tests (`packages/polaris-dossier/src/bundle-flow.test.ts`, registered in `vitest.tiers.ts`) covering relocated-bundle link verification with denominator, digest recomputation, provenance first page, fast-draft banner propagation, read-only runs, symlink/traversal/tamper refusals, SEC-5 screening, zero scripts, and untouched provider golden output.
5. Run `python3 scripts/check_governance.py`, `npm run check`, and `npm run check:all` until all checks pass.
