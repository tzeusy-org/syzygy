# What was done about the review of the switch to local landing

The review is `CUTOVER-RAW.md`, verdict `REVISE`, bound to commit
`c6b0214c65625946e682e86b70b2fd3085dc9f8f`. It was one round. The fixes below came after it and have not been reviewed again.

| Finding | Repair |
|---|---|
| H1: the governance battery could be dropped from the gate unnoticed | the gate's self-test requires the battery, and CG-26 requires the self-test |
| H2: CG-26 accepted a battery that runs almost nothing | it requires the exact command, and `--stage` and `--list` are among its failing fixtures |
| H3: `AGENTS.md` still ordered a direct push | "Session Completion" says to land, and the landing paragraph outside the managed block overrides it |
| M1: `SECURITY.md` called unsandboxed checks sandboxed | it names the four and says what they can reach |
| M2: the revert deleted the file its next step needs | the row reads the ruleset from history |
| M3: the row claimed every hosted check | the gate's unit tests must leave their temporary directory empty, as the hosted ones had to; the row names the version differences |
| L1: live text described the old route | reworded, except `openspec/changes/polaris-explanation-rewrite/tasks.md`: changing an adopted specification is its own adoption |
| L2: `CONTRIBUTING.md` listed too little | completed |
| L3: the adoption preflight cannot read the ledger | older than this change; the section says so, and `syzygy-m08j` tracks the repair |
