## Delivery

- [x] Read the effective REQ-034 (2.70): the figure plan (2.33), the hero (2.20), the state figure and its schema v23 and brief v31 (2.67), the figure kinds and the field-version precedent.
- [x] Draft the complete MODIFIED REQ-polaris-generation-034 on the version 2.70 text by an anchored script (`docs/evidence/syzygy-3efd-41/page_views_build_spec.py`), and generate its semantic delta from the bytes (`page_views_delta.py`).
- [x] Wire the overlay into `scripts/check_spec_reconciliation.py` (pending until its row) and `scripts/count_polaris_effective_scenarios.py`, with selftest cases.
- [ ] Append the agent-adoption row naming the installing commit, with its revert command.
- [ ] Create the version tag `polaris-dossier-page-views-v2.74` at the installing commit once it is on the default branch.
- [ ] One independent fresh-context review (CC-REV-4), arranged by the lead; raw retained, findings dispositioned in `design.md` and repaired.
- [ ] The code, on `agent/syzygy-3efd.41`, after the review.
- [ ] Rebuild over 2.71, 2.72 and 2.73 as each lands on main: the build script's predecessor constants alone, the semantic delta regenerated, the overlay rewired.
