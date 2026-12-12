# Dossier benchmark scorecard — version 2.106

[Inferred] Candidate agent-decided change under VIS-4 as amended by GOVERNANCE-SIMPLIFICATION-D10, built over dossier prose measures 2.105.

## Why

- [Observed] Move bead `syzygy-5dhm.1` (R1, pursuit 2026-11-21b) and slice bead `syzygy-5dhm.85` (R1 S5) require a benchmark scorecard section on the review page (`review.html`) reading stored benchmark records, keyed per mechanism version and compared run over run, with absent or unreadable records rendered explicitly as `Unknown` and never zero (VIS-2).
- [Observed] Surfacing the stored benchmark scorecard and its run-over-run delta directly on `review.html` gives reviewers and operators immediate visibility into how each mechanism version moved benchmark dimensions and metrics without running any model or mutating stored run directories.

## What changes

[Observed] One MODIFIED requirement, REQ-polaris-generation-034 ("Agent brief and mechanically checked draft"), with its complete text in `proposed/polaris-generation/spec.md`. Two paragraphs and three scenarios are added after the prose-measures paragraphs of version 2.105:

- atomic no-follow bounded regular-file reading (`O_NOFOLLOW`), strict UTF-8 decoding, closed key sets, `-0` normalization, and strict validation of `<runDir>/benchmark-scorecard.json` (`polaris-benchmark-scorecard-record/1`, max 1,048,576 bytes);
- `review.html` renders the `Benchmark scorecard` group (`id="review-benchmark-scorecard"`) immediately after `review-prose-measures` and immediately before `review-design` with current mechanism version, verdict, five dimensions, six metrics, and run-over-run comparison against the latest compatible earlier run matching `(repositoryId, opponent, protocolSha256)` in the state root;
- free-text `mechanismVersion` and `protocolVersion` fields pass secret screening (`screen.screenBody`) fail-closed to withheld text (SEC-5); absent, unreadable, or malformed records, absent metrics, and absent compatible prior runs render explicitly as `Unknown` (never zero, VIS-2); all dynamic strings are HTML-escaped, no `<script>` is added, and provider mode is unchanged.

REQ-034 goes from 613 to 616 scenarios, and Polaris from 971 to 974 scenarios.

## Non-goals

[Inferred] Left out:
- any modification to frozen benchmark protocol files (`protocol-freeze-v3.json`, `protocol-freeze-v4-r5.json`, `tightening-schedule-freeze-v1.json`);
- any model execution, network I/O, or writes to stored run directories during render;
- any change to provider mode or to the provider golden.
