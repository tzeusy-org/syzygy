## Delivery

- [x] Read 2.57's REQ-034 on walks (2.40, 2.50, 2.51, 2.53) and bead syzygy-3efd.34; observe the walk layer, the walk style rules and the edge label placement on main.
- [x] Draft the complete MODIFIED REQ-polaris-generation-034 on the version 2.57 text (identity screening) by an anchored script (`docs/evidence/syzygy-3efd-34/walk_coverage_build_spec.py`), and generate its semantic delta from the bytes (`walk_coverage_delta.py`).
- [x] Wire the overlay into `scripts/check_spec_reconciliation.py` (pending until its row) and `scripts/count_polaris_effective_scenarios.py`, with selftest cases (`wcov_cases`).
- [x] Append the agent-adoption row naming the installing commit, with its revert command (A-351).
- [ ] Implement on `agent/syzygy-3efd.34`: the rules, the edge boxes and `walkCoverage`, with a browser test both ways, a coverage unit test with literals and a keyboard sweep.
- [ ] Create the version tag `polaris-dossier-walk-coverage-v2.58` at the installing commit once it is on the default branch.
- [ ] One independent fresh-context review (CC-REV-4), arranged by the lead; raw retained, findings dispositioned in `design.md` and repaired.
