## Delivery

- [x] Read REQ-034's shape-pack paragraphs (version 2.4, as carried by 2.84 and 2.68), `shape-packs.ts`, `reader-standards.ts`, the brief's selection record, the structure record's traits, the synthetic shapes of syzygy-3efd.23, and beads syzygy-3efd.43 and syzygy-3efd.44.
- [x] Draft the complete MODIFIED REQ-polaris-generation-034 on the version 2.68 text (state figure errata; first on 2.83, claim-ledger equality, then on 2.84, top-unit coverage) by an anchored script (`docs/evidence/syzygy-3efd-44/cli_library_packs_build_spec.py`), and generate its semantic delta from the bytes (`cli_library_packs_delta.py`).
- [x] Wire the overlay into `scripts/check_spec_reconciliation.py` (pending until its row) and `scripts/count_polaris_effective_scenarios.py`, with selftest cases.
- [x] One independent fresh-context review (CC-REV-4), R-PACKS-SPEC-1, `REVISE`; raw retained in `docs/reviews/syzygy-3efd-44/`, findings dispositioned in `design.md` ("Review") and repaired.
- [x] Implement the two packs, the second format, the two trait rules, the page plan's composition and the record members, with per-pack brief literals and a two-pack composition test, proven on the synthetic shapes (`agent/syzygy-3efd.44`); one fresh-context code review, R44-CODE-REVIEW, `CONFIRM WITH EXCEPTIONS` (0 blocking, 7 notes), raw retained in `docs/reviews/syzygy-3efd-44/`, notes dispositioned in `design.md` ("Code review").
- [x] Append the agent-adoption row naming the installing commit, with its revert command (A-365, naming `ec5cb78e0`).
- [ ] Create the version tag `polaris-dossier-cli-library-packs-v2.69` at the installing commit once it is on the default branch.
