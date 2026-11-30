## Delivery

- [x] Read the effective REQ-034 (2.70 over 2.69): the derived structure and rule `top-level-unit`, the declared manifest facts and the unit map, the import facts, the size tier and bands of 2.70, and the policy's code-structure rule for private repositories.
- [x] Draft the complete MODIFIED REQ-polaris-generation-034 on the version 2.70 text by an anchored script (`docs/evidence/syzygy-3efd-48/atlas_pages_build_spec.py`), and generate its semantic delta from the bytes (`atlas_pages_delta.py`).
- [x] Wire the overlay into `scripts/check_spec_reconciliation.py` (pending until its row) and `scripts/count_polaris_effective_scenarios.py`, with selftest cases.
- [x] Append the agent-adoption row naming the installing commit, with its revert command (A-371).
- [ ] Create the version tag `polaris-dossier-atlas-pages-v2.73` at the installing commit once it is on the default branch.
- [x] One independent fresh-context review (CC-REV-4), arranged by the lead; raw retained, findings dispositioned in `design.md` and repaired.
- [x] The code, on `agent/syzygy-3efd.48`, after the review; its code review (R48-CODE-REVIEW) retained in `docs/reviews/syzygy-3efd-48/` and dispositioned there.
- [x] Rebuild over declarative recognizers 2.72 once 2.71 and 2.72 land on main (design D10): the build script's predecessor constants alone, the semantic delta regenerated, the overlay rewired, with a script-derived proof that the rebuild is mechanical.
