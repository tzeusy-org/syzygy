## Delivery

- [x] Read the effective REQ-034 (2.70, then 2.71, 2.72 and 2.73): the figure plan (2.33), the hero (2.20), the state figure and its schema v23 and brief v31 (2.67), the figure kinds and the field-version precedent.
- [x] Draft the complete MODIFIED REQ-polaris-generation-034 on the version 2.70 text, rebuilt over 2.71, 2.72 and then 2.73, by an anchored script (`docs/evidence/syzygy-3efd-41/page_views_build_spec.py`), and generate its semantic delta from the bytes (`page_views_delta.py`).
- [x] Wire the overlay into `scripts/check_spec_reconciliation.py` (pending until its row) and `scripts/count_polaris_effective_scenarios.py`, with selftest cases.
- [ ] Append the agent-adoption row (A-372, reserved by the lead) naming the installing commit, with its revert command.
- [ ] Create the version tag `polaris-dossier-page-views-v2.74` at the installing commit once it is on the default branch.
- [x] One independent fresh-context review (CC-REV-4), arranged by the lead: R-VIEWS-SPEC-1, REVISE over `1e2cc7d74`, raw retained, findings dispositioned in `design.md` and repaired.
- [ ] The code, on `agent/syzygy-3efd.41`, after the review.
- [x] Rebuild over 2.71 once it landed on main (2026-11-30): the build script's predecessor constants alone, the semantic delta regenerated, the overlay rewired after 2.71.
- [x] Rebuild over 2.72 once it landed on main (2026-11-30), the same way, before the review.
- [x] Rebuild over 2.73 once it landed on main (2026-11-30), the same way, before the review on main: the build script's predecessor constants alone, the semantic delta regenerated, the overlay rewired.
