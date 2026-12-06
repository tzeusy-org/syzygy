# Verify committed-profile flamegraphs

- [x] Implement core types and bounds in `packages/polaris-generation-core/src/profile-flamegraph.ts`.
- [x] Implement pure bounded parsers (`profile-parse.ts`) and SEC-5 screened derivation (`profile-flamegraphs.ts`) in `packages/polaris-dossier/`.
- [x] Implement static inert SVG icicle renderer (`dossier-flamegraph.ts`), `svg-inert.ts` allowlist, `dossier-site.ts` wiring, and `scripts/dossier_site_to_text.py` export.
- [x] Verify unit, integration, Chrome figure-fit/AA-contrast e2e tests, and unchanged provider golden.
- [x] Reconcile `REQ-polaris-generation-034` v2.99 against v2.97 (`dossier-review-reports`), record adoption row `A-413`, update `openspec/README.md`, `PROJECT-STATUS.md`, and reconciliation scripts.
- [x] Run scoped and full verification gates cleanly before finalizing PR #1153.
