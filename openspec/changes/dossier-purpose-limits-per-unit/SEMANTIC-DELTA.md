# Version 2.121 semantic delta

[Inferred] Candidate agent-decided amendment under VIS-4. This file states what changes against version 2.120 (version chain) and against version 2.118 (predecessor text of REQ-polaris-generation-034) (`NORMATIVE-CHANGE-WORKFLOW.md`). [Exact wording diff](REQUIREMENTS.diff). [Replacement requirement](proposed/polaris-generation/spec.md).

## Change class

Normative: one MODIFIED requirement, REQ-polaris-generation-034, in one home (the specification). Two normative paragraphs, three scenarios and one `Case, oracle and falsifier` line are added:
1. Brief v42: brief v41 with one purpose-and-limits paragraph after the question-kinds paragraph, in the current brief only, issuing schema v32; retained v39, v40 and v41 runs still reverify.
2. The rendered-design review packet carries one advisory question-kind gap criterion exactly when its `review.html` holds the `review-question-kinds` section; every other packet keeps its bytes and digest.

## Composition

[Observed] The version-chain predecessor is `openspec/changes/dossier-rationale-scout/proposed/polaris-generation/spec.md` (version 2.120, row A-440, commit `5d23c964d50ed00dc89722d1addd55f45cb705ea`, tag `polaris-dossier-rationale-scout-v2.120`; sha256 `89eb7f66e452752763ff39bc10eb15c10d50e1fe5ad9087eb0cbab69a1e9e788`, modifying `REQ-polaris-generation-035`). The predecessor text of REQ-polaris-generation-034 is `openspec/changes/dossier-doc-commands-and-drift/proposed/polaris-generation/spec.md` (version 2.118, row A-438, commit `d25be6439f7c77268ccaefb19a36590a2ea7a884`, tag `polaris-dossier-doc-commands-and-drift-v2.118`; sha256 `6da398e847c2c0f1e8892a612cf22a5cdb4b52e8b429c0ba615accf430d7aaa1`). This candidate's sha256 is `6c23732306ac26a218c68d72d1f02974ba75bc921c816f54660224d4979a1a63`.

## Carried unchanged

[Observed] Of the predecessor REQ-polaris-generation-034's 4545 lines and 643 scenarios, all predecessor requirement lines and all 643 scenarios are carried unchanged and in order; 2 normative paragraphs, 3 scenarios and 1 case line are inserted (`643 -> 646` in REQ-polaris-generation-034, `1024 -> 1027` total effective scenarios across 41 requirements).

## Added

[Observed] 2 normative paragraphs, 1 case line and 3 scenarios are inserted:
- "Brief v42 asks for one purpose-and-limits sentence per major unit"
- "The design review is asked to file question-kind gaps only when the review page states them"
- "A question-kind gap never blocks and an Unknown coverage files nothing"

## Removed

[Observed] 0 lines are removed.

## Effect on bytes

[Observed] Changes `packages/polaris-dossier/src/brief.ts`, `pillars.ts`, `reverify.ts`, `design-review.ts` and `question-kind-coverage.ts` (the group id as a named constant, same bytes), and their tests; adds `docs/evidence/syzygy-5dhm-150/`. Every issued brief changes (v41 to v42); a design packet changes only where its review page states the group. No provider-mode byte, check outcome, finding or stored record changes; the provider golden is unchanged.
