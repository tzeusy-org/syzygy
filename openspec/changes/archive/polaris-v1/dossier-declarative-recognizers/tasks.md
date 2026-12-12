## Delivery

- [x] Read REQ-034's shape-pack and manifest-fact paragraphs (versions 2.4, 2.7, 2.14 and 2.69), `shape-packs.ts`, `manifest-facts.ts`, `manifest-model.ts`, the JSON, TOML and YAML readers, the Redis-shaped synthetic fixture, and bead syzygy-3efd.45.
- [x] Draft the complete MODIFIED REQ-polaris-generation-034 on the version 2.69 text, rebuilt on the 2.71 text, by an anchored script (`docs/evidence/syzygy-3efd-45/declarative_recognizers_build_spec.py`), and generate its semantic delta from the bytes (`declarative_recognizers_delta.py`).
- [x] Wire the overlay into `scripts/check_spec_reconciliation.py` (pending until its row) and `scripts/count_polaris_effective_scenarios.py`, with selftest cases, by replaying #1092's wiring one version on (`declarative_recognizers_wire_reconciliation.py`), then rewired over 2.71 by replaying its wiring one version on (`declarative_recognizers_wire_over_2_71.py`).
- [x] One independent fresh-context review (CC-REV-4) of the spec; raw retained in `docs/reviews/syzygy-3efd-45/`, findings dispositioned in `design.md`.
- [x] Implement the third format, the interpreter beside `derive.ts` and the report member, proven on the Redis-shaped synthetic fixture with a fixture pack, with a recorded mutation run; one fresh-context code review.
- [x] Append the agent-adoption row naming the installing commit, with its revert command.
- [ ] Create the version tag `polaris-dossier-declarative-recognizers-v2.72` at the installing commit once it is on the default branch.
