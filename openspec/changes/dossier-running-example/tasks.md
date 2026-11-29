## Delivery

- [x] Read 2.65's REQ-034 on presentation elements, short labels, block identities (2.15), walks (2.40), the reading ledger's pages, identity screening (2.56, 2.57) and reading depth, and bead syzygy-3efd.54; observe the page layout, the reading legend and the element render on 2.64's code.
- [x] Draft the complete MODIFIED REQ-polaris-generation-034 on the version 2.65 text (reading depth) by an anchored script (`docs/evidence/syzygy-3efd-54/running_example_build_spec.py`), and generate its semantic delta from the bytes (`running_example_delta.py`).
- [x] Wire the overlay into `scripts/check_spec_reconciliation.py` (pending until its row) and `scripts/count_polaris_effective_scenarios.py`, with selftest cases.
- [x] Append the agent-adoption row naming the installing commit, with its revert command (A-359).
- [ ] Implement on `agent/syzygy-3efd.54`, based on the 2.65 code (`agent/syzygy-3efd.51`, not yet on any origin ref on 2026-11-29) and landing after it, moving any test that uses `polaris-dossier-local-draft-v22` as an unknown schema to v23 (D1): schema v22 and brief v30, `steps` in the identity screen, the `analogy` and `example` findings (`passesBy` among them), the packet sentences, the ribbon and the analogy element, with literal-markup render tests, finding tests with literal details, and browser tests of the ribbon at 1440 and 390 px with scripts off.
- [ ] Create the version tag `polaris-dossier-running-example-v2.66` at the installing commit once it is on the default branch.
- [x] One independent fresh-context review (CC-REV-4), arranged by the lead: R-EXAMPLE-SPEC-1, REVISE (3 blocking, 9 notes); raw retained in `docs/reviews/syzygy-3efd-54/`, every finding dispositioned in `design.md` ("Review") and repaired.
