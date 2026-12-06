# Verify committed-profile flamegraphs

- [x] Implement core types and bounds in `packages/polaris-generation-core/src/profile-flamegraph.ts`.
- [x] Implement pure bounded parsers (`profile-parse.ts`) and SEC-5 screened derivation (`profile-flamegraphs.ts`) in `packages/polaris-dossier/`.
- [x] Implement static inert SVG icicle renderer (`dossier-flamegraph.ts`), `svg-inert.ts` allowlist, and `dossier-site.ts` wiring (`scripts/dossier_site_to_text.py` is frozen under `polaris-benchmark-protocol/3` and left untouched; `dossier-flamegraph.ts` keeps `data-flamegraph-export` ready for future protocol v4).
- [x] Verify unit, integration, Chrome figure-fit/AA-contrast e2e tests, and unchanged provider golden.
- [x] Reconcile `REQ-polaris-generation-034` v2.100 against v2.99 (`dossier-page-chrome`), record adoption row `A-414`, update `openspec/README.md`, `PROJECT-STATUS.md`, and reconciliation scripts.
- [x] Run scoped and full verification gates cleanly before finalizing PR #1153.
