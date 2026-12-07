# Proposal: a launched run ends a review step whose session exited without a verdict (version 2.122)

## Why

[Observed] In psf/requests run-27945a31 (2026-12-06) the design-review packet was delivered, no design verdict returned, and the run waited 5h15m until its PT6H deadline ended it with no dossier, while its view showed the design window `running`.

[Inferred] Before this version the view printed `running` only when tmux reported the pane's process alive, so in that incident the design process was most likely alive (an interactive session waiting at a usage-limit message), not exited. This version does not detect that case: a session tmux reports alive is never ended, and the same run would still wait out its deadline; the view now shows that the session owes a verdict and how long since its last broker call. What this version covers is the other half: a review session whose process has exited, or whose window is gone, can never return its verdict, so the run ends that step with a named cause instead of waiting, and the view never calls a window running when tmux does not say its process is alive (VIS-2). The alive-but-silent case is left for a follow-on (a silence bound or a nudge).

## What changes

- The supervisor records which review packets it delivered with success, and which packet each review role owes a verdict for.
- Each poll asks tmux about each review window; two consecutive matching sightings of an owed packet and a window whose process exited, or which is gone, end the step with `session-ended-without-verdict` or Unknown. An unreadable tmux answer ends nothing.
- Review windows are kept after their process exits (`remain-on-exit`, set in the same tmux command that opens them), so the exit and its status stay observable; the author's and inventory's windows are not kept.
- The view words windows from tmux's answer (`running`, `exited (<status>)`, `gone`, `Unknown`) and shows a live owing reviewer's broker silence.
