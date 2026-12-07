# Dossier review-session liveness (REQ-polaris-generation-034 version 2.122)

[Inferred] Semantic delta over `openspec/changes/dossier-doc-commands-and-drift` (version 2.118, A-438, `d25be6439f7c77268ccaefb19a36590a2ea7a884`) for pursuit 2026-11-21b (`syzygy-5dhm.149`): a launched run no longer waits out its deadline when a review session's process has exited (or its window is gone) without its verdict. A review session whose process stays alive but stops working is still not detected; only its broker silence is now shown.

## Contents

- `proposed/polaris-generation/spec.md` — complete MODIFIED REQ-polaris-generation-034 (version 2.122).
- `SEMANTIC-DELTA.md` — exact change summary and predecessor digest binding.
- `GOVERNING-DEPENDENCIES.json` — unchanged warrant union from version 2.118.
- `proposal.md`, `design.md`, `tasks.md` — change proposal, design invariants, and verification tasks.
