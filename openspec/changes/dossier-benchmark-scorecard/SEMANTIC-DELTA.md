# Version 2.106 semantic delta

[Inferred] Candidate agent-decided amendment under VIS-4. This file states what changes against version 2.105 (`NORMATIVE-CHANGE-WORKFLOW.md`).

## Change class

Normative: one MODIFIED requirement, REQ-polaris-generation-034, in one home (the specification). Two paragraphs and three scenarios are added after the prose-measures paragraphs of version 2.105: `review.html` carries a `Benchmark scorecard` group (`id="review-benchmark-scorecard"`, immediately after `review-prose-measures` and immediately before `review-design`) reading stored benchmark scorecard records (`benchmark-scorecard.json`, `polaris-benchmark-scorecard-record/1`) via atomic no-follow bounded regular-file reads and strict UTF-8 decoding with closed key sets and `-0` normalization, keyed per mechanism version and compared run over run against the latest compatible earlier run matching `(repositoryId, opponent, protocolSha256)` in the state root; free-text `mechanismVersion` and `protocolVersion` fields pass secret screening fail-closed (SEC-5); absent, unreadable, or malformed records (and absent metrics or absent compatible prior runs) render explicitly as `Unknown` and never zero (VIS-2); all dynamic strings are HTML-escaped, no `<script>` is added, stored run directories stay read-only, and provider mode is unchanged.

## Composition

[Observed] The predecessor is the MODIFIED text in `openspec/changes/dossier-prose-measures/proposed/polaris-generation/spec.md` (dossier prose measures version 2.105, row A-422, tag `polaris-dossier-prose-measures-v2.105`; sha256 `dfd7c335fbadb957ea18e0231f4d2d1ccdf9e9a050ed6228fa250bf78e516213`). [Inferred] Once adopted, this version's complete MODIFIED REQ-polaris-generation-034 (`openspec/changes/dossier-benchmark-scorecard/proposed/polaris-generation/spec.md`, sha256 `7e9202ee2ddbe7916b6930fd421a9debfc6ea7d8bfba755c3e4dafe2f8e5ddfc`) replaces that text, composed after version 2.105. Its ID, Source line, Scope line, name and warrants block are unchanged, so `GOVERNING-DEPENDENCIES.json` is version 2.105's, byte for byte.

## Carried unchanged

[Observed] Of the predecessor requirement's 4332 lines, all requirement lines and all 613 predecessor scenarios are carried unchanged and in order; 2 normative paragraphs and 3 scenarios (22 net lines) are inserted.

## Added

[Observed] 2 paragraphs and 3 scenarios are inserted:
- "Review page renders stored benchmark scorecard and run-over-run difference per mechanism version"
- "Absent or unreadable benchmark scorecard record renders Unknown and never zero"
- "Benchmark scorecard adds no script, escapes all dynamic fields, and leaves provider mode unchanged"

## Removed

[Observed] 0 lines are removed.

## Effect on bytes

[Observed] Adds `packages/polaris-dossier/src/benchmark-scorecard.ts` and `benchmark-scorecard.test.ts`; adds `benchmarkScorecard` to `RUN_LAYOUT` (`state-directory.ts`) and `RUN_TREE_BOUNDS` (`run-tree-read.ts`); adds the `review-benchmark-scorecard` group to `review.html` (and therefore to `machine.json` and `size-report.{html,json}`). Every narrative page, map, reference page, source page, frozen protocol file, and provider-mode golden byte is unchanged.
