## Delivery

- [x] Read bead syzygy-3efd.46, the declarative recognizers 2.72 package and paragraphs, and the bound dossier screening policy's governance-text rules (`dossier-declared-source/3.0.0`: the root names and `governance-text-by-name`, its tokens and `withheldTokens`).
- [x] Draft the complete MODIFIED REQ-polaris-generation-034 on the version 2.72 text with an anchored script (`docs/evidence/syzygy-3efd-46/decision_harvest_build_spec.py`), and generate its semantic delta from the bytes (`decision_harvest_delta.py`).
- [x] Wire the overlay into `scripts/check_spec_reconciliation.py` (pending until its row) and `scripts/count_polaris_effective_scenarios.py`, with selftest cases, by replaying 2.72's wiring one version on (`decision_harvest_wire_reconciliation.py`).
- [x] One independent fresh-context review (CC-REV-4) of the spec, R-HARVEST-SPEC-1 (REVISE); raw retained in `docs/reviews/syzygy-3efd-46/`, findings dispositioned in `design.md`.
- [x] Implement the fourth format, the two harvesters beside `reference-tables.ts` and the report member, proven with fixture packs over an ADR folder and a navigation file, with a recorded mutation run; one fresh-context code review (R46-CODE, REVISE; repaired, design "Code review R46-CODE"; mutation rounds 1 to 3 in `docs/evidence/syzygy-3efd-46/`).
- [x] Rebuild over 2.73 (done 2026-11-30, proof `decision-harvest-rebuild-proof-over-2.73-2026-11-30.json`) and 2.74 (done 2026-11-30, proof `decision-harvest-rebuild-proof-over-2.74-2026-11-30.json`) if they land first, as each predecessor's rebuild was done, with a scripted proof.
- [x] Append the agent-adoption row A-373 naming the installing commit, with its revert command (done 2026-11-30 over 2.73; re-pinned 2026-11-30 to the spec rebuilt over 2.74).
- [ ] Create the version tag `polaris-dossier-decision-harvest-v2.75` at the installing commit once it is on the default branch.
