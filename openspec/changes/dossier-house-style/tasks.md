## Delivery

- [x] Read 2.83's (then 2.84's) REQ-034 on the brief, its voice rules and its readability guidance, the R6 section of the pursuit, and beads syzygy-5dhm.6 and syzygy-5dhm.36; check that slice 2 (syzygy-5dhm.87) is not a prerequisite.
- [x] Write the twelve pairs from the brief's rules over a made-up project, as `packages/polaris-dossier/src/house-style.ts` and `house-style/v1.json`, with tests (`house-style.test.ts`): the file and its digest, twelve distinct pairs, the printed form, no registered repository named, every replaced rule stood for, and the word count against the rules it replaces.
- [x] Draft the complete MODIFIED REQ-polaris-generation-034 on the version 2.84 text (top-unit coverage; first drafted on 2.83, claim-ledger equality) by an anchored script (`docs/evidence/syzygy-5dhm-36/house_style_build_spec.py`), and generate its semantic delta from the bytes (`house_style_delta.py`).
- [x] Wire the overlay into `scripts/check_spec_reconciliation.py` (pending until its row) and `scripts/count_polaris_effective_scenarios.py`, with selftest cases and its own counter label.
- [ ] Append the agent-adoption row naming the installing commit, with its revert command.
- [x] One independent fresh-context review (CC-REV-4); raw retained, findings dispositioned in `design.md` ("Review") and repaired.
- [ ] Create the version tag `polaris-dossier-house-style-v2.85` at the installing commit once it is on the default branch.
- [ ] Follow-up, after the brief v30 and v31 code lands: issue brief v32 from `brief.ts`, drop the voice rules and readability rules 1, 3 and 4 and the titling sentence, and record the issued brief's word count before and after.
