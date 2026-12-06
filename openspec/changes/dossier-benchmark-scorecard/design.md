# Design — dossier benchmark scorecard (version 2.106)

## Stored record format and bounded reading

- `RUN_LAYOUT.benchmarkScorecard = 'benchmark-scorecard.json'` in `packages/polaris-dossier/src/state-directory.ts`.
- `RUN_TREE_BOUNDS.benchmarkScorecard = 1_048_576` (1 MiB) in `packages/polaris-dossier/src/run-tree-read.ts`.
- `packages/polaris-dossier/src/benchmark-scorecard.ts` reads `<runDir>/benchmark-scorecard.json` via `readBoundedText` (which uses `readBoundedFile`, rejecting symlinks, directories, FIFOs, and oversized files) and parses with strict JSON and schema checks:
  - `format === 'polaris-benchmark-scorecard-record/1'`
  - non-empty `mechanismVersion` (string, trimmed length 1..256)
  - UTC ISO-8601 `recordedAt` (`YYYY-MM-DDTHH:MM:SS.sssZ`)
  - non-empty `protocolVersion` and 64-lowercase-hex `protocolSha256`
  - `opponent` in `['equal-reach', 'full-reach', 'budget-matched']`
  - `verdict` in `['win', 'loss', 'unresolved']`
  - `dimensions`: plain object with all five keys (`truth`, `answer-economy`, `comprehension`, `depth`, `cost`), each in `['pass', 'loss', 'unresolved', 'unknown']`
  - `metrics`: plain object with `comprehensionShare`, `depthShare`, `tasksShare`, `claimErrorRate` (each a finite number in `[0, 1]` or `null`), and `polarisTokens`, `opponentTokens` (each a non-negative safe integer or `null`).
- Any non-plain object, NaN, Infinity, out-of-range value, missing field, or unreadable file fails closed (`state: 'unreadable'` with explicit reason) and renders as `Unknown`, never zero.

## Run-over-run comparison per mechanism version

- `readRunBenchmarkScorecard(runDir, repositoryId)` scans sibling directories in `path.dirname(runDir)` whose names match `RUN_ID` (never opening `run-*.agents/`), checks `run.json` for matching `repositoryId`, and reads `<siblingDir>/benchmark-scorecard.json` under the same bounded regular-file reader and validator.
- Selects the latest earlier valid record (`recordedAt < current.recordedAt`, tie-breaking by greatest `runId` by code unit). Unreadable sibling runs and unreadable benchmark records are counted and disclosed.
- `compareBenchmarkScorecards(before, after)` computes exact transitions for `mechanismVersion`, `opponent`, `verdict`, all five dimensions, and all six metrics (where a `null` metric on either side produces `null` / `Unknown` delta, never zero).

## Review page wiring and safety

- `packages/polaris-dossier/src/render.ts` calls `readRunBenchmarkScorecard(run, subject.repository.repositoryId)` and adds the `review-benchmark-scorecard` group to `review.html` immediately before `review-design` via `withBenchmarkScorecard`.
- All group/item fields flow through `LocalPageGroup` / `LocalPageItem`, which `dossier-site.ts` and `dossier-report.ts` escape with `escapeHtml`; no `<script>` is emitted.
- Provider mode is untouched.
