# Dossier prose measures — version 2.105

[Inferred] Candidate agent-decided change under VIS-4 as amended by GOVERNANCE-SIMPLIFICATION-D10, built over dossier house style 2.104.

## Why

- [Observed] Move bead `syzygy-5dhm.7` (R7, pursuit 2026-11-21b) specifies that each run stores model-free prose measures per page (sentence-length spread, apparatus phrases, quotation lead-ins, identifiers per hundred words, whether the opening is an answer, examples and numbers per section, counts of judgements and worth-knowing marks), shows them on the review report compared with the previous run, sends them to the editor and design reviewer, never shows them to the author, and never lets them set readiness.
- [Observed] Keeping prose measures out of the author's check output avoids turning them into a Goodhart target for the authoring session while giving the review report, design reviewer, and editor objective run-over-run visibility.

## What changes

[Observed] One MODIFIED requirement, REQ-polaris-generation-034 ("Agent brief and mechanically checked draft"), with its complete text in `proposed/polaris-generation/spec.md`. Two paragraphs and three scenarios are added after the house-style paragraphs of version 2.104:

- `proseMeasures` stored per page and on `draft` inside the check record's `readingLedger`, with backward-compatible loading of pre-2.105 ledgers;
- author-facing `check` output strips `proseMeasures` completely and readiness is unchanged;
- `review.html` renders the `Prose measures` group (`id="review-prose-measures"`) before `review-design` with run-over-run deltas (or `Unknown` when no prior run carries `proseMeasures`), reaching the design reviewer via the design packet and exported for the editor.

REQ-034 goes from 610 to 613 scenarios, and Polaris from 968 to 971 scenarios.

## Non-goals

[Inferred] Left out:
- any LLM-evaluated prose score; all seven measures are pure and model-free;
- any gate or readiness condition based on prose measures;
- any change to provider mode or to the provider golden.
