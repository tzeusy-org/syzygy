# Version 2.122 semantic delta

[Inferred] Candidate agent-decided amendment under VIS-4. This file states what changes against version 2.118 (`NORMATIVE-CHANGE-WORKFLOW.md`).

## Change class

Normative: one MODIFIED requirement, REQ-polaris-generation-034, in one home (the specification). Two paragraphs are added after the last normative paragraph of version 2.118, and three scenarios after its last scenario: a review role of a launched run owes a verdict from a successful packet delivery until a verdict for that packet validates; when two consecutive polls find the same packet owed and the same window whose process is not alive, the supervisor ends the review step with cause `session-ended-without-verdict` (process exited, with its status) or Unknown (window gone, or no readable tmux answer); the run's view words each window from tmux's answer and never says `running` for a window whose process is not known to be alive; a live reviewer owing a verdict shows its broker silence.

## Composition

[Observed] The predecessor is the MODIFIED text in `openspec/changes/dossier-doc-commands-and-drift/proposed/polaris-generation/spec.md` (version 2.118, row A-438, commit `d25be6439f7c77268ccaefb19a36590a2ea7a884`, tag `polaris-dossier-doc-commands-and-drift-v2.118`; sha256 `6da398e847c2c0f1e8892a612cf22a5cdb4b52e8b429c0ba615accf430d7aaa1`). [Inferred] Once adopted, this version's complete MODIFIED REQ-polaris-generation-034 (`openspec/changes/dossier-review-session-liveness/proposed/polaris-generation/spec.md`, sha256 `95a1e944babf26633d526cb34b4e2c13c75bbbd956a5aa32a6b6337011d6d272`) replaces it.

## Carried unchanged

[Observed] Of the predecessor's 4551 lines, all requirement lines and all 643 predecessor scenarios are carried unchanged and in order, except the title line and the version paragraph at line 3; 2 normative paragraphs and 3 scenarios are inserted (4551 -> 4573 lines).

## Added

[Observed] 2 paragraphs and 3 scenarios are inserted:
- "A review session that exited without a verdict ends its step with session-ended-without-verdict"
- "A gone window or an unreadable tmux answer ends the step with cause Unknown, and the view never says running for them"
- "A live, refused or not-owed review session is never ended by liveness"

## Removed

[Observed] 0 requirement lines are removed.

## Not changed

[Inferred] No silence bound: a session tmux reports alive is never ended by this version, however long it is silent (a usage-limited session left waiting at a prompt is not detected; its view shows the broker silence). An answer from tmux that is neither a live pane, an exited one nor a missing target ends nothing. No rendered dossier byte, run-directory record, `syzygy dossier status` output or provider-mode byte changes.

## Effect on bytes

[Observed] Adds `packages/polaris-dossier/src/session-liveness.ts` and its tests (`session-liveness.test.ts` unit, `session-liveness-spawn.test.ts` integration, `polaris-review-liveness.test.ts` unit); changes `packages/polaris-dossier/src/polaris.ts` (supervisor state members `reviewPacketsSent` and `reviewEnded`, `remain-on-exit` on the two review windows set in the tmux command that opens them, the loop's per-poll `pollReviewLiveness` and the view's window words), `cli.test.ts` (the no-network sweep lists the new module) and `vitest.tiers.ts`.
