## Delivery

- [x] Read the effective REQ-034 (2.76): the glossary and term-linking clauses, rule `glossary-coverage`, the reading ledger's pages and units, the reading depths of version 2.65, and the brief v33 paragraph.
- [x] Draft the complete MODIFIED REQ-polaris-generation-034 on the version 2.76 text by an anchored script (`docs/evidence/syzygy-3efd-52/term_order_build_spec.py`), and generate its semantic delta from the bytes (`term_order_delta.py`).
- [x] Wire the overlay into `scripts/check_spec_reconciliation.py` (pending until its row) and `scripts/count_polaris_effective_scenarios.py`, with selftest cases.
- [x] One independent fresh-context review (CC-REV-4), arranged by the lead (R-TERMORDER-SPEC-1, REVISE); raw retained, findings dispositioned in `design.md` and repaired.
- [x] The code, on `agent/syzygy-3efd.52`, after the review: schema v27, the field-version findings, rule `term-order`, brief v35; a mutation run.
- [ ] Append the agent-adoption row naming the installing commit, with its revert command (A-376).
- [x] Rebuild over 2.77 when it lands (design D7), with a script-derived proof that the rebuild is mechanical (`docs/evidence/syzygy-3efd-52/term_order_rebuild_proof_over_2_77.py`).
- [ ] Create the version tag `polaris-dossier-term-order-v2.78` at the spec commit the row names.
