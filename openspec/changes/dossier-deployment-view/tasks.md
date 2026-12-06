## Delivery

- [x] Read the effective REQ-034 (2.74): the infrastructure map and its recognizers (2.14), the computed-map figure and its bound (2.9), the page-view table and its findings (2.74), and the fixed questions (2.74).
- [x] Draft the complete MODIFIED REQ-polaris-generation-034 on the version 2.74 text, with an anchored script (`docs/evidence/syzygy-3efd-42/deployment_view_build_spec.py`). Generate its semantic delta from the bytes (`deployment_view_delta.py`).
- [x] Wire the overlay into `scripts/check_spec_reconciliation.py` (pending until its row) and `scripts/count_polaris_effective_scenarios.py`.
- [x] Rebuild over 2.75 (`10759ec70`): the build script's predecessor constants only, the delta regenerated, the overlay rewired to follow the decision-record harvest.
- [x] Rebuild over 2.76 (`19c2dac61`) the same way, with a scripted proof (`deployment_view_rebuild_proof.py`, record `docs/evidence/syzygy-3efd-42/deployment-view-rebuild-2-76-proof.json`).
- [x] One independent fresh-context review (CC-REV-4), arranged by the lead: R-DEPLOY-SPEC-1 (REVISE), repaired in design D9.
- [x] The code, on `agent/syzygy-3efd.42`, after the review; code review R42-CODE (CONFIRM WITH EXCEPTIONS), repaired in design D10.
- [x] Append the agent-adoption row (A-375, reserved by the lead) naming the installing commit, with its revert command.
- [ ] Create the version tag `polaris-dossier-deployment-view-v2.77` at the installing commit once it is on the default branch.
