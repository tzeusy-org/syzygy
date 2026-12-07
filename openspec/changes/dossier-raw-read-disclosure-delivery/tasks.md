# Tasks: raw-read disclosure delivery and declared-source policy 6.0.0 (version 2.113)

- [x] Build `POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v6.json` with `docs/evidence/syzygy-bvtl/build_policy_v6.py` (`--check` reproduces it).
- [x] Build the version 2.113 requirement with `docs/evidence/syzygy-bvtl/build_spec.py` (`--check` reproduces the spec, `REQUIREMENTS.diff` and `SEMANTIC-DELTA.md`).
- [x] Deliver REQ-polaris-generation-033's companion, gate and disclosure in `packages/polaris-dossier/` and bind 6.0.0 in `policy-snapshot.ts`.
- [x] Tests with literal expectations: `raw-read-disclosure.test.ts`, `screen-d11-policy-v6.test.ts`, the D11 blocks in `render.test.ts` and `brief.test.ts`.
- [x] Mutate each changed predicate and record the kills in `docs/evidence/syzygy-bvtl/`.
- [ ] Fresh-context review; retain the raw under `docs/reviews/syzygy-bvtl/` and dispose it.
- [x] Register the version in `scripts/check_spec_reconciliation.py` and `scripts/count_polaris_effective_scenarios.py`.
- [ ] Adopt with an `AGENT-ADOPTIONS.md` row and the tag `polaris-dossier-raw-read-disclosure-delivery-v2.113`; update `PROJECT-STATUS.md` and `openspec/README.md`.
