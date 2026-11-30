## Delivery

- [x] Read the effective REQ-034 (2.73): the understanding record, the v20 terminology paragraph, the Index's terms, the schema v23 and brief v31 paragraphs, and the glossary and prose-link code of the render.
- [x] Draft the complete MODIFIED REQ-polaris-generation-034 on the version 2.73 text by an anchored script (`docs/evidence/syzygy-ea4w-8/glossary_terms_build_spec.py`), and generate its semantic delta from the bytes (`glossary_terms_delta.py`).
- [x] Wire the overlay into `scripts/check_spec_reconciliation.py` (pending until its row) and `scripts/count_polaris_effective_scenarios.py`, with selftest cases.
- [x] One independent fresh-context review (CC-REV-4), arranged by the lead (R-GLOSSARY-SPEC-1, REVISE); raw retained, findings dispositioned in `design.md` and repaired.
- [x] The code, on `agent/syzygy-ea4w.8`, after the review: schema v25, the findings, the rendering, rule `glossary-coverage`, brief v33; a mutation run.
- [ ] Append the agent-adoption row naming the installing commit, with its revert command (A-374).
- [x] Rebuild over 2.74 and 2.75 as they land (design D8), with a script-derived proof that the rebuild is mechanical (`glossary_terms_rebuild_proof_over_2_75.py`), and rewire the checker over 2.75 (`glossary_terms_wire_over_2_75.py`).
- [ ] Create the version tag `polaris-dossier-glossary-terms-v2.76` at the installing commit once it is on the default branch.
