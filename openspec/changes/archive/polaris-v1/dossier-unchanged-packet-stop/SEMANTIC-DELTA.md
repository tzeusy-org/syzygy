# Version 2.113 semantic delta

[Inferred] Candidate agent-decided amendment under VIS-4. This file states what changes against version 2.112 and against the predecessor text of REQ-polaris-generation-035 (`NORMATIVE-CHANGE-WORKFLOW.md`).

## Change class

Normative: one MODIFIED requirement, REQ-polaris-generation-035, in one home (the specification). One normative paragraph, four scenarios, and one `Case, oracle and falsifier` line are added after the version 2.99 page-chrome addition:
1. Before dispatching a review session or delivering a waiting-session round for `fidelity`, `design` or `newcomer`, Syzygy compares the rebuilt packet's 64-hex SHA-256 digest with the standing previous round's validated verdict for the same review kind (verifying exact check-record and frozen-verdict digest match, intact frozen bytes under version 2.18 bounds, exact validation against the rebuilt packet, valid prompt/launch-form/session-statement bindings, no newer session of that kind, and no later or unreadable waiting-session delivery naming another digest).
2. When equal and valid, Syzygy dispatches no review session or waiting-session round, writes no session/round/delivery/verdict files, logs one step-log row with `outcome: "unchanged"` and `recordLine: "unchanged, previous verdict stands"`, and reports `outcome: "unchanged"`, `dispatched: false`, Observed digest equality, and the standing verdict's Inferred provenance (`syzygy-launched` launchForm Observed).
3. Any 1-byte packet change, different review kind, or unverdicted/refused/tampered/uncounted/superseded/unreadable prior round dispatches normally.
4. The URL supervisor records carried verdicts by exact digest and verdict number, emits an event line naming `unchanged, previous verdict stands`, resolves carried ready/blocking states without waiting for a new verdict, notifies once on carried blocking verdicts, and keeps `stepMeasures` counting only actually dispatched rounds.

## Composition

[Observed] The version-chain predecessor is `openspec/changes/dossier-decision-records/proposed/polaris-generation/spec.md` (version 2.112, row A-429, commit `45776b57ef20c92e75c100c3719279ae88fc6fb0`, tag `polaris-dossier-decision-records-v2.112`). The predecessor text of REQ-polaris-generation-035 is in `openspec/changes/dossier-page-chrome/proposed/polaris-generation/spec.md` (version 2.99, row A-413, commit `0c7f6885b0b1f0a3ada3254199d8eeb381c37ced`, tag `polaris-dossier-page-chrome-v2.99`; sha256 `61aecc765bdab2ed06eb192b7955b64a46b7a4f3580df34760869fb7ddd50f61`). [Inferred] Once adopted, this version's complete MODIFIED REQ-polaris-generation-035 (`openspec/changes/dossier-unchanged-packet-stop/proposed/polaris-generation/spec.md`, sha256 `1382afb560fc3c0cf4226755c201747f899dbd2aa9ad6734c06aef494d3e805c`) replaces REQ-polaris-generation-035, composed after version 2.112. Its ID, Source line, Scope line, name and warrants block are unchanged, so `GOVERNING-DEPENDENCIES.json` is REQ-polaris-generation-035's warrant union, byte for byte.

## Carried unchanged

[Observed] Of the predecessor REQ-polaris-generation-035's 352 lines and 48 scenarios, all predecessor requirement lines and all 48 scenarios are carried unchanged and in order; 1 normative paragraph, 4 scenarios, and 1 `Case, oracle and falsifier` line are inserted (`48 -> 52` in REQ-polaris-generation-035, `991 -> 995` total effective scenarios across 41 requirements).

## Added

[Observed] 1 paragraph, 4 scenarios, and 1 `Case, oracle and falsifier` line are inserted:
- "Unchanged review packet stops dispatch and records the standing verdict"
- "A one-byte packet change dispatches a fresh review"
- "Different review kinds do not cross-carry verdicts"
- "Unverdicted, refused, tampered, uncounted or superseded prior rounds still dispatch"

## Removed

[Observed] 0 lines are removed.

## Effect on bytes

[Observed] Updates `packages/polaris-dossier/src/review-model.ts`, `review.ts`, `waiting-sessions.ts`, `session-handover.ts`, and `polaris.ts`, and adds `unchanged-packet.test.ts` (unit) and `unchanged-packet-flow.test.ts` (integration, registered in `vitest.tiers.ts`). `review-packet`, all 5 frozen protocol manifests, rendered pages, and every provider-mode golden byte (`dossier-render-provider-golden.test.ts`) are unchanged.
