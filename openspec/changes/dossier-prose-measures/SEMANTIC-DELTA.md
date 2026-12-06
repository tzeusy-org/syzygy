# Version 2.105 semantic delta

[Inferred] Candidate agent-decided amendment under VIS-4. This file states what changes against version 2.104 (`NORMATIVE-CHANGE-WORKFLOW.md`).

## Change class

Normative: one MODIFIED requirement, REQ-polaris-generation-034, in one home (the specification). Two paragraphs and three scenarios are added after the house-style paragraphs of version 2.104: model-free prose measures (`prose-measures` v1) stored per page and on `draft` in the check record's `readingLedger`, omitted from author-facing `check` output, never setting readiness, and shown on `review.html` (`id="review-prose-measures"`) with their run-over-run difference against the previous run of the same repository (reaching the design reviewer through the design packet and exported for the editor). Pre-2.105 reading ledgers stay readable, and provider mode is unchanged.

## Composition

[Observed] The predecessor is the MODIFIED text in `openspec/changes/dossier-house-style/proposed/polaris-generation/spec.md` (dossier house style version 2.104, row A-421, tag `polaris-dossier-house-style-v2.104`; sha256 `268c247e72c75a6e9b3b90f4c982afb692935857474b630d5983560d93b09cfb`). [Inferred] Once adopted, this version's complete MODIFIED REQ-polaris-generation-034 (`openspec/changes/dossier-prose-measures/proposed/polaris-generation/spec.md`, sha256 `dfd7c335fbadb957ea18e0231f4d2d1ccdf9e9a050ed6228fa250bf78e516213`) replaces that text, composed after version 2.104. Its ID, Source line, Scope line, name and warrants block are unchanged, so `GOVERNING-DEPENDENCIES.json` is version 2.104's, byte for byte.

## Carried unchanged

[Observed] Of the predecessor requirement's 4310 lines, all requirement lines and all 610 predecessor scenarios are carried unchanged and in order; 2 normative paragraphs and 3 scenarios (22 net lines) are inserted.

## Added

[Observed] 2 paragraphs and 3 scenarios are inserted:
- "Prose measures are stored in the check record and hidden from the author"
- "Review report shows per-page prose measures and run-over-run difference"
- "Prior ledgers without prose measures stay readable and provider mode is unchanged"

## Removed

[Observed] 0 lines are removed.

## Effect on bytes

[Observed] Adds `packages/polaris-dossier/src/prose-measures.ts` and `prose-measures.test.ts`; stores `proseMeasures` in `readingLedger` inside `checks/rev-<n>.json` while stripping it from `check`'s author report; adds the `review-prose-measures` group to `review.html` (and therefore to `machine.json` and `size-report.{html,json}`). Every narrative page, map, reference page, source page, and provider-mode golden byte is unchanged.
