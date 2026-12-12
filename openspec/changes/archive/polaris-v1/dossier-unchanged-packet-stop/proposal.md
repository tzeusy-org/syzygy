# Proposal: Dossier unchanged-packet stop (REQ-polaris-generation-035 v2.113)

## Motivation

Pursuit 2026-11-21b move R5 (`syzygy-5dhm.5`, slice 1 `syzygy-5dhm.31`): a review binds to the exact bytes of its packet, so dispatching a fresh review session or waiting-session round over an identical packet digest buys nothing when a valid previous verdict already stands for those exact bytes. Adding an unchanged-packet stop before review dispatch acts as a fail-closed guard across `fidelity`, `design` (notably region-only rerenders), and `newcomer` reviews, while preserving full review provenance (A-384) and preparing the clean boundary for R5 slice 2 (`syzygy-5dhm.32`).

## Proposed change

1. **Exact digest comparison before dispatch (`unchangedPacketVerdict`):** Before issuing a review session or delivering a waiting-session round for `fidelity`, `design`, or `newcomer`, rebuild the packet and compare its 64-hex SHA-256 digest with the latest validated verdict of the same review kind, verifying intact frozen bytes, exact validator pass against the rebuilt packet, valid prompt/launch-form/session-statement bindings, no newer session of that kind, and no later or unreadable delivery record naming another digest.
2. **Stop dispatch and record one explicit line:** When all predicates hold, dispatch no session or round, write no new session/round/delivery/verdict files, append one `steps.jsonl` row with `outcome: "unchanged"` and `recordLine: "unchanged, previous verdict stands"`, and return `outcome: "unchanged"`, `dispatched: false`, Observed digest equality, and the standing verdict's exact Inferred provenance (`syzygy-launched` launchForm Observed).
3. **URL supervisor integration (`polaris.ts`):** Persist carried-verdict provenance by exact packet digest and verdict number in `SupervisorState.unchangedReviews`, emit an event line naming `unchanged, previous verdict stands`, resolve carried ready/blocking states honestly in `supervisorVerdictState`, notify once on carried blocking verdicts, and keep `stepMeasures` counting only actually dispatched rounds.
