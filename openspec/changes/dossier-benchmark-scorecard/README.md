# dossier-benchmark-scorecard

[Inferred] Version 2.106 of the dossier specification line: one MODIFIED REQ-polaris-generation-034 for bead `syzygy-5dhm.85` (pursuit 2026-11-21b, R1 slice 5).

- At render time, `syzygy dossier render` reads any stored benchmark scorecard record at `<runDir>/benchmark-scorecard.json` (`polaris-benchmark-scorecard-record/1`) using a bounded regular-file read (1,048,576 bytes, rejecting symlinks, non-regular files, non-plain objects, NaN/non-finite numbers, out-of-range shares/rates, negative or non-integer token counts, and missing or malformed fields).
- Renders a `Benchmark scorecard` group (`id="review-benchmark-scorecard"`) on `review.html`, immediately before `review-design`, keyed per `mechanismVersion`, showing verdict, all five benchmark dimensions (`truth`, `answer-economy`, `comprehension`, `depth`, `cost`), and six reported metrics (`comprehensionShare`, `depthShare`, `tasksShare`, `claimErrorRate`, `polarisTokens`, `opponentTokens`).
- Compares run-over-run against the latest earlier run of the same repository identity in the state root (`recordedAt` strictly earlier, tie-break by greatest `runId` by code unit), never opening `run-*.agents/` directories and counting every unreadable sibling run or unreadable benchmark record.
- Absent, unreadable, or malformed records (and absent metrics or absent earlier runs) render explicitly as `Unknown` and never zero (VIS-2).
- All dynamic strings are HTML-escaped, no `<script>` is added, stored run directories remain read-only, and provider mode is unchanged.

REQ-034 gains three scenarios (613 to 616; Polaris 971 to 974).

| File | What it holds |
|---|---|
| `proposal.md` | Why, what changes, non-goals |
| `design.md` | Stored record schema, bounded reading, sibling-run comparison, review page group |
| `SEMANTIC-DELTA.md` | Exactly what changes against the version 2.105 text (prose measures) |
| `proposed/polaris-generation/spec.md` | The complete MODIFIED requirement |
| `GOVERNING-DEPENDENCIES.json` | The union of its warrants; version 2.105's, unchanged |
| `tasks.md` | Delivery |

[Observed] `scripts/check_spec_reconciliation.py` composes this version after 2.105 only once two conditions hold: one seven-column ledger row in `.syzygy/governance/decisions/AGENT-ADOPTIONS.md` carries its tag, names the installing commit, links the spec at that commit and gives a revert; and the spec still hashes to the bytes the row binds.
