## Delivery

- [x] Read 2.65's (then 2.80's, 2.66's and 2.67's) REQ-034 on claim blocks, citations, quotations, the judgement mark and figure epistemics, the R6 section of the pursuit, and beads syzygy-5dhm.6 and syzygy-5dhm.35.
- [x] Draft the complete MODIFIED REQ-polaris-generation-034 on the version 2.67 text (state figures; first drafted on 2.65, reading depth, then rebuilt on 2.80, salience ranking, and 2.66, running example) by an anchored script (`docs/evidence/syzygy-5dhm-35/claim_ledger_build_spec.py`), and generate its semantic delta from the bytes (`claim_ledger_delta.py`).
- [x] Implement `packages/polaris-dossier/src/claim-ledger.ts` over check's own block reader, re-exported from `check.ts`, with one mutation test per ledger field and the equal cases (`claim-ledger.test.ts`), and read 2.66's analogy and running example (design D8).
- [x] Wire the overlay into `scripts/check_spec_reconciliation.py` (pending until its row) and `scripts/count_polaris_effective_scenarios.py`, with selftest cases.
- [x] Append the agent-adoption row naming the installing commit, with its revert command.
- [x] One independent fresh-context review (CC-REV-4); raw retained, findings dispositioned in `design.md` ("Review") and repaired.
- [ ] Create the version tag `polaris-dossier-claim-ledger-equality-v2.83` at the installing commit once it is on the default branch.
