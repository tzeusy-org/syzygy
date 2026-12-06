# dossier-prose-measures

[Inferred] Version 2.105 of the dossier specification line: one MODIFIED REQ-polaris-generation-034 for bead `syzygy-5dhm.40` (pursuit 2026-11-21b, R7 slice 4).

- Model-free prose measures (`prose-measures` v1) are computed per narrative page and for the whole draft: sentence-length spread, apparatus phrases, quotation lead-ins, identifiers per hundred words, whether the opening is an answer, examples and numbers per section, and counts of judgements and worth-knowing marks.
- Every phrase list and regular expression is published as a named constant in `packages/polaris-dossier/src/prose-measures.ts`.
- Measures are stored per page and on `draft` inside the check record's `readingLedger`, omitted from the author's `check` output (`report.readingLedger` and `report.readingDifference`), and never set or alter check outcome, findings, or review readiness.
- Rendered on `review.html` (`id="review-prose-measures"`, before `review-design`) with their run-over-run difference against the previous run of the same repository (or `Unknown` with reason when no earlier run carries `proseMeasures`), reaching the design reviewer via the design packet and exported for the editor handoff.
- Pre-version-2.105 reading ledgers without `proseMeasures` remain readable; provider mode is unchanged.

REQ-034 gains three scenarios (610 to 613; Polaris 968 to 971).

| File | What it holds |
|---|---|
| `proposal.md` | Why, what changes, non-goals |
| `design.md` | Measure definitions, storage, author exclusion, review report and comparison |
| `SEMANTIC-DELTA.md` | Exactly what changes against the version 2.104 text (house style) |
| `proposed/polaris-generation/spec.md` | The complete MODIFIED requirement |
| `GOVERNING-DEPENDENCIES.json` | The union of its warrants; version 2.104's, unchanged |
| `tasks.md` | Delivery |

[Observed] `scripts/check_spec_reconciliation.py` composes this version after 2.104 only once two conditions hold: one seven-column ledger row in `.syzygy/governance/decisions/AGENT-ADOPTIONS.md` carries its tag, names the installing commit, links the spec at that commit and gives a revert; and the spec still hashes to the bytes the row binds.
