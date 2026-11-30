## Delivery

- [x] Read the effective REQ-034 (2.68 over 2.84): the derived structure and its rules `vendored-path`, `generated-path` and `top-level-unit`, the discovery account, the salience and top-unit coverage paragraphs, and the policy's code-structure rule for private repositories.
- [x] Draft the complete MODIFIED REQ-polaris-generation-034 on the version 2.68 text by an anchored script (`docs/evidence/syzygy-3efd-47/size_coverage_build_spec.py`), and generate its semantic delta from the bytes (`size_coverage_delta.py`).
- [x] Wire the overlay into `scripts/check_spec_reconciliation.py` (pending until its row) and `scripts/count_polaris_effective_scenarios.py`, with selftest cases.
- [x] Append the agent-adoption row naming the installing commit, with its revert command (A-366).
- [ ] Create the version tag `polaris-dossier-size-coverage-v2.70` at the installing commit once it is on the default branch.
- [x] One independent fresh-context review (CC-REV-4), arranged by the lead; raw retained (`docs/reviews/syzygy-3efd-47/R-SIZECOV-SPEC-1-RAW.md`), findings dispositioned in `design.md` and repaired.
- [ ] The code, on `agent/syzygy-3efd.47`, after the review.
- [x] Rebuild over CLI and library packs 2.69 once it landed on main (2026-11-30): the build script's predecessor constants alone, the semantic delta regenerated, the overlay rewired after 2.69, census 448 and 778.
