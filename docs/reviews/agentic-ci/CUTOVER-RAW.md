Verdict: REVISE
Reviewed commit: c6b0214c65625946e682e86b70b2fd3085dc9f8f
Scope: the cutover commit (20 files, base `origin/main` 5f054e409): deleted workflows, CG-26, documents, adoption row A-535 and first landing. The gate and `land` were read only where this commit relies on them.
Method: fresh throwaway clone; step-by-step comparison of both workflows with the gate; mutations of CG-26; two real gate runs and one full trial landing to a throwaway local remote; the adoption row's revert command run for real; wording sweeps; read-only GitHub queries.

The commit lands correctly and nearly every hosted check survives. I say REVISE because the governance battery can now be dropped from the gate unnoticed, `AGENTS.md` still orders a direct push, and two added statements are false.

## High

**H1. The battery can be removed from the gate and nothing fails.**
`scripts/agentic_ci/checks.json` (phase 2), `scripts/governance_checks/battery_and_boundaries.py:114`
- **What goes wrong:** CG-26 is the only check that the gate runs the battery, and it runs inside that battery. Removing the `governance` entry removes its own guard. `scripts/tests/test_agentic_ci.py` goes too, because the battery runs it.
- **Case [Observed]:** I ran the real gate twice, with Chrome 120 allowed and four workers. One run was the commit; the other also had the `governance` phase deleted. Both failed on the same two checks, `browser@whole` and `browser@syzygy`, and nothing reported the missing battery. CG-26 run by hand does fail on that mutant.
- **[Inferred]** On a host with a suitable Chrome the mutant would land. `watch-main` would pass it too, because it runs the head's own list. Under the old ruleset, a missing `checks` result blocked the merge.
- **Repair:** assert outside the battery that the list runs it, for example in `gate.py`'s `validate_checks` or in `selftest.py`. If it goes in `validate_checks`, the synthetic lists in the tests need to allow for it.

**H2. CG-26 accepts a battery that runs almost nothing.**
`battery_and_boundaries.py:114`
- **What goes wrong:** the test is `startswith("python3 scripts/run_battery.py -j")`, so anything may follow `-j`. The old check required the exact command.
- **Cases [Observed]:** each of these left CG-26 at OK:

| Added to the gate's command | What happens |
|---|---|
| `--stage orientation` | Runs only `git tag --list`. Prints `battery: 1 ok, 0 failed, 1 commands (0 checks, 1 orientation)`, exits 0 and matches the gate's `summary` pattern. |
| `--stage core-governance` | Runs 3 of 17 commands, exits 0 and matches the pattern. CG-26 itself runs here and still passes. |
| `--list`, with `summary` loosened | Runs no command and exits 0. |

- **Repair:** require exactly `python3 scripts/run_battery.py -j {workers}`, pin the `summary` pattern, and add the `--stage` mutant as a fixture.

**H3. `AGENTS.md` still orders the push that CC-LAND-1 forbids.**
`AGENTS.md:125-138`, against `AGENTS.md:81`
- **What goes wrong [Observed]:** "Session Completion" still says "MANDATORY — work is NOT complete until `git push` succeeds" and "`git pull --rebase && git push`". It ends "If push fails, resolve and retry until it succeeds." The new paragraph 44 lines above says never to push to `main` directly.
- **Case [Inferred]:** an agent on `main` that follows this pushes ungated work, and the new ruleset allows it. On a work branch, it pushes the branch and believes the work is delivered.
- **Repair:** replace step 3 and the closing lines with "land with `npm run land`; work is complete when it prints `LANDED`". The section sits inside the managed Beads block, so move the rule outside it or check that `bd` will not restore the old text.

## Medium

**M1. `SECURITY.md` says code is sandboxed when it is not.**
`SECURITY.md:47-50`
- **What it says:** the gate runs project code "in a sandbox with no network, except the browser and bubblewrap tests, which bring their own".
- **What is true [Observed]:** four checks have `sandbox: false`: `integration-nested`, `gate-selftest`, `package` and `browser`. `gate.py:443` runs their commands directly on the host. A probe run through `run_check` with `sandbox: false` listed 109 entries in the real home directory and connected to github.com. The same probe in the sandbox saw 0 entries and no network.
- Chrome or bubblewrap isolates only what it starts itself, not the test process around it.
- **Repair:** name the four checks and say they run as the user, with network and home-directory access.

**M2. The revert command deletes the file its second step needs.**
`AGENT-ADOPTIONS.md:330`
- **Case [Observed]:** the `git revert` finds the right commit and restores both workflows. It also deletes `docs/evidence/agentic-ci/ruleset-26342156-before-2026-12-25.json`, which this commit added. "Then restore the saved ruleset" then points at a missing file.
- **Also [Observed]:** once a later row follows A-535, the revert conflicts in `AGENT-ADOPTIONS.md`. Any appended row has this problem.
- **Repair:** give the full restore step, reading the file from history: `git show <landing commit>:docs/evidence/…`. State that the ruleset is restored after the revert is on `main`.

**M3. "The gate runs every check the two workflows ran" is not quite true.**
`AGENT-ADOPTIONS.md:330`, marked [Observed] there
- **Unit-run leak check [Observed]:** the hosted unit job ran `check_unit_tmpdir.mjs`, which wraps the whole run in a private temp directory and fails on anything left behind. The gate runs only that script's self-test and calls Vitest directly for the unit tier. A unit test that wrote a file beside Vitest's run root exited 1 under the hosted command and 0 under the gate's.
- **Versions [Observed]:** the battery ran on Python 3.11 and the Node jobs on the latest Node 24. The gate requires Python 3.12 or later and exactly Node 24.6.0. The first review of the gate already listed these.
- **Repair:** wrap the gate's unit run in the same leak check, or list the differences in the row.

## Low

**L1. Live text still describes the old route [Observed].**
- `AGENT-ADOPTIONS.md:5` says the report is "the pull request or session summary".
- `AGENT-ADOPTIONS.md:13` says to land the change first and then append a row naming the commit. CC-LAND-4 requires the row inside the landed commit, as `This commit (<subject>)`.
- `PROCESS-LESSONS.md:581` gives `gh pr checks` and `--match-head-commit` as current advice.
- `docs/README.md:18` points to "the delivery PR".
- `openspec/changes/polaris-explanation-rewrite/tasks.md:77` says "before the pull request".
- Comments in `scripts/run_ci_tier.mjs:1`, `scripts/check_unit_tmpdir.mjs:232`, `vitest.read-census.setup.ts:2` and `ci-selection.test.ts:8,23` still say pull request.
- **Repair:** reword each. The two ledger lines matter most.

**L2. `CONTRIBUTING.md:179` lists too little.** It says `check:all` leaves the lint, the node-segment-rules check, the snapshot and the sandbox to the gate. It also leaves out staging, compatibility, package, the gate self-test and the read census [Observed]. **Repair:** add them.

**L3. The adoption preflight cannot work.** `CONTRIBUTING.md:235` now tells people to run it before landing.
- **[Observed]** On this commit it exits 2, `unavailable`, "malformed adoption table row". It did the same at d2d315467, so the fault is older than this branch.
- **[Observed]** `ROW_COMMITS` (`scripts/check_adoption_collisions.py:28`) also rejects the `This commit (…)` form that CC-LAND-4 requires.
- **Repair:** fix the parser, or say in the section that the tool is broken.

## First landing
- **[Observed]** The tip as it stands is refused because it has no `Review:` trailer. `Review: none` is refused too, because the commit touches workflows and scripts.
- **[Observed]** The trailer must be in the message's last paragraph. A blank line between `Review:` and `Co-Authored-By:` gets it refused.
- The subject must become the one A-535 quotes.
- **[Observed]** On this host, `land` exits 2 naming Chrome and pushes nothing.

## What held up
- **Trial landing [Observed]:** with Chrome 120 allowed, four workers and the browser check removed, `npm run land` passed the gate in 164 s. It pushed one squashed commit to the throwaway remote and moved the local branch.
- **Gate on this commit [Observed]:** everything passed except three browser tests in `pex-req-010` and `pex-req-013`. I attribute them to Chrome 120 [Inferred]. The file counts match the tiers: 150 unit, 85 integration, 25 e2e.
- **Workflow steps with an equivalent in the gate:**
  - build, typecheck, tier partition and segment rules
  - all test tiers, and the read census with canaries
  - `SYZYGY_FRESH_CLONE=1` and `CI=true`
  - the strace, Chrome, bubblewrap, Landlock and writable-directory prerequisites
  - full history, and all 17 battery commands
- **PyYAML:** the hosted install has no equivalent, and I found no tracked Python script that imports it.
- **CG-26 [Observed]:** it fails on a replaced command, a removed entry and a missing `phases` key.
- **Governance battery [Observed]:** 17 of 17 passed in the clone.
- **GitHub [Observed]:** the ruleset now blocks only deletion and force-pushes, with no bypass. The token has the `workflow` scope that pushing workflow changes needs.
- **Watcher [Observed]:** it skips the cutover commit and reports a later direct push that lacks trailers.

## Not checked
- The browser tier on Chrome 150 or later.
- `watch-main` on GitHub after the cutover; I only saw one earlier successful manual run.
- Restoring the old ruleset through the API.
- The gate's and `land`'s internals beyond what is above.
- Wording in historical records, retained reviews and archived specifications.

My clones are removed. I changed nothing in the repository or on GitHub.
