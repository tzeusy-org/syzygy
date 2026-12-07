# Tasks: raw-read disclosure delivery and declared-source policy 6.0.0 (version 2.114)

- [x] Build `POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v6.json` with `docs/evidence/syzygy-bvtl/build_policy_v6.py` (`--check` reproduces it).
- [x] Build the version 2.114 requirement with `docs/evidence/syzygy-bvtl/build_spec.py` (`--check` reproduces the spec, `REQUIREMENTS.diff` and `SEMANTIC-DELTA.md`).
- [x] Deliver REQ-polaris-generation-033's companion, gate and disclosure in `packages/polaris-dossier/` and bind 6.0.0 in `policy-snapshot.ts`.
- [x] Tests with literal expectations: `raw-read-disclosure.test.ts`, `screen-d11-policy-v6.test.ts`, the D11 blocks in `render.test.ts` and `brief.test.ts`.
- [x] Mutate each changed predicate and record the kills in `docs/evidence/syzygy-bvtl/`.
- [x] Fresh-context review; retain the raw under `docs/reviews/syzygy-bvtl/` and dispose it.
- [x] Register the version in `scripts/check_spec_reconciliation.py` and `scripts/count_polaris_effective_scenarios.py`.
- [x] Adopt with an `AGENT-ADOPTIONS.md` row (A-431) naming the tag `polaris-dossier-raw-read-disclosure-delivery-v2.114`; update `PROJECT-STATUS.md` and `openspec/README.md`.
