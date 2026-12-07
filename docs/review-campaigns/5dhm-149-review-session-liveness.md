# Dossier review-session liveness 2.122

## Patterns

- `syzygy-5dhm\.149/LIVENESS-REVIEW-RAW\.md`

## What was under review

[Observed] The launched run's review-session liveness (`packages/polaris-dossier/src/session-liveness.ts`, the supervisor wiring in `polaris.ts`, their tests) and the MODIFIED REQ-polaris-generation-034 version 2.122 (reviewed as 2.111 over the v2.109 panel calibration member), in `openspec/changes/dossier-review-session-liveness/`, at commit `f8cb622a2b7056ac95b1be5738a7887b49abcb26` (PR #1175's first head), proposed spec SHA-256 `936cdc17e7a84e4e5dacb981b35eff30414554125983f9193ac22563131f278c`. That head was rebuilt after the review (repairs, then main's 2.110 merged in, so the spec now builds over the v2.118 REQ-034 member), so the reviewed commit is reachable only from the local backup branch `backup/5dhm149-pr1`; the spec digest is the anchor.

## Last verdict of record, and where the findings landed

[Observed] Review 1 records `CONFIRM WITH EXCEPTIONS` (`syzygy-5dhm.149/LIVENESS-REVIEW-RAW.md:3`) with four should-fix findings and five notes.

- F1 (should-fix; the motivating incident is the alive-but-silent case this change does not detect): `proposal.md`, `README.md`, the requirement paragraph, the third scenario, the adoption row and `PROJECT-STATUS.md` now say that a reviewer whose process stays alive (for instance at a usage-limit message) is still not detected and the run waits as before; a follow-on (silence bound or nudge) is left to the coordinator to file.
- F2 (should-fix; keeping every window made a dead author pane swallow a coverage notice as sent): only the fidelity and design windows are kept (`newWindowArgs`); author and inventory windows vanish on exit as before. Unit tests pin both forms, and the real-tmux test pins that an unkept window reads `gone`.
- F3 (should-fix; an unreadable tmux answer ended a run whose process may be alive): `unknown` is no longer a sighting; it ends nothing and the view words it `Unknown`. Only an exited process or a gone window (or tmux session) ends a step. The spec's head, requirement paragraph and second scenario, the module comment and the phase text say the same.
- F4 (should-fix; the loop wiring was pinned by source text only, and nothing drove real tmux): the per-poll decision is `pollReviewLiveness`, unit-tested with a fake watch; the remaining source pin covers only the loop's call and break. An integration test drives real tmux on a private socket with the launch form (`newWindowArgs`) and asserts `exited (3)`, `gone` for an unkept window, `gone` after `kill-window` and not `running` after `kill-server`; it skips where tmux is not installed. Mutants re-run: 30 of 30 killed (`docs/evidence/syzygy-5dhm-149/detection-mutants-repaired-2026-12-07.json`).
- F5 (note; the separate `set-option` call raced a fast exit): `remain-on-exit` is set in the same tmux command as `new-window` (`;`), and the command's status is the launch's status.
- F6 (note; ending the whole loop, and resume re-delivery): kept as is. Ending the loop is the run's common end; whether a resumed reviewer finds its earlier packet is not tested here.
- F7 (note; `can't find session` read `unknown`): it reads `gone`; the unproven alternative wordings are dropped.
- F8 (note; the broker stamp at call start): the stamp is set at start and on return, and the spec says "started or returned".
- F9 (note; the row's revert names the spec commit only): the row now says that the revert removes the requirement text and that the behaviour is in the PR's code commits. The ledger's revert column keeps its one-commit form.

[Observed] The spec was rebuilt by its script after the repairs and over main's v2.110, so the adopted digest differs from the reviewed one, and no review has read the repaired bytes.
