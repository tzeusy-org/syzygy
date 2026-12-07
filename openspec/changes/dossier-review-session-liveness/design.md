# Design: review-session liveness (version 2.122)

## Pure module

`packages/polaris-dossier/src/session-liveness.ts` holds every decision and no I/O: `parsePaneState` reads tmux's `list-panes -F '#{pane_dead} #{pane_dead_status}'` answer; `owedVerdicts` derives the owed packet per role from the loop's progress and the successful-delivery record; `reviewStall` ends a step only when the previous poll left the same sighting (packet and window word); `ReviewSessionWatch` keeps the sightings across polls with an injected observer.

## Supervisor wiring

`packages/polaris-dossier/src/polaris.ts` records successful deliveries (`recordReviewDelivery`), runs `pollReviewLiveness` after the close check so a validated verdict closes first, records the stall (`recordReviewEnded`) and breaks to the loop's common end, which ends every role session. `newWindowArgs` opens a review window and sets `remain-on-exit` on it in one tmux command (`;`), so the server keeps it before it can see the process exit; author and inventory windows are not kept, so a message typed into a dead author pane fails as before rather than reading as sent. Nothing under `run-*.agents/` or `run-*.sessions/` is read; the broker call time is the supervisor's own in-memory observation.

## Two polls

A verdict written just before its session exits is read by the poll between the two sightings, so it is never lost to the race.
