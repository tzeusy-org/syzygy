# dossier-benchmark-scorecard

[Inferred] Version 2.106 of the dossier specification line: one MODIFIED REQ-polaris-generation-034 for bead `syzygy-5dhm.85` (pursuit 2026-11-21b, R1 slice 5).

- At render time, `syzygy dossier render` reads any stored benchmark scorecard record at `<runDir>/benchmark-scorecard.json` (`polaris-benchmark-scorecard-record/1`) using an atomic no-follow bounded regular-file read (`O_NOFOLLOW`, 1,048,576 bytes, strict UTF-8 decoding, rejecting symlinks, non-regular files, non-plain objects, unexpected/missing keys, NaN/non-finite numbers, out-of-range shares/rates, negative or non-integer token counts, and malformed fields, normalizing `-0` to `0`).
- Renders a `Benchmark scorecard` group (`id="review-benchmark-scorecard"`) on `review.html`, immediately after `review-prose-measures` and immediately before `review-design`, keyed per `mechanismVersion`, showing verdict, all five benchmark dimensions (`truth`, `answer-economy`, `comprehension`, `depth`, `cost`), and six reported metrics (`comprehensionShare`, `depthShare`, `tasksShare`, `claimErrorRate`, `polarisTokens`, `opponentTokens`).
- Compares run-over-run against the latest compatible earlier run matching `(repositoryId, opponent, protocolSha256)` in the state root (`recordedAt` strictly earlier, tie-break by greatest `runId` by code unit), never opening `run-*.agents/` directories and counting every unreadable sibling run or unreadable benchmark record.
- Free-text `mechanismVersion` and `protocolVersion` fields pass secret screening (`screen.screenBody`) fail-closed to withheld text before rendering into `review.html`, `machine.json`, or the design packet (SEC-5).
- Absent, unreadable, or malformed records (and absent metrics or absent compatible earlier runs) render explicitly as `Unknown` and never zero (VIS-2).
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
