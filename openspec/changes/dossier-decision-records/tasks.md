# Tasks: decision records as governance text (version 2.111)

1. Build `POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v5.json` with `docs/evidence/syzygy-3efd-102/build_policy_v5.py` (`--check` reproduces it).
2. Build the version 2.111 requirement with `docs/evidence/syzygy-3efd-102/build_spec.py` (`--check` reproduces the spec and `REQUIREMENTS.diff`).
3. Bind 5.0.0 for new runs in `packages/polaris-dossier/src/policy-snapshot.ts`; update the restart explanation and new-run binding literals in the tests.
4. Add `screen-decision-records-v5.test.ts` (classification, policy differential, secret differential, harvester) and the init assertion in `start-gates.test.ts`.
5. Mutate each changed predicate and record the kills in `docs/evidence/syzygy-3efd-102/`.
6. Fresh-context review; retain the raw under `docs/reviews/syzygy-3efd-102/` and dispose it.
7. Register the version in `scripts/check_spec_reconciliation.py` and `scripts/count_polaris_effective_scenarios.py`. Run their checks, `check_governance.py`, the review campaign partition check and `npm run check`.
8. Adopt with an `AGENT-ADOPTIONS.md` row and the tag `polaris-dossier-decision-records-v2.111`; update `PROJECT-STATUS.md` and `openspec/README.md`.
9. Follow-ups outside this version: the live scorecard's version 2 instrument admitting 5.0.0, and the F-3 runtime delivery of 4.0.0's D11 texts.
