# Review: syzygy-bvtl D11 raw-read disclosure delivery and policy 6.0.0
Verdict: CONFIRM WITH EXCEPTIONS
Reviewed commit: efda3b1eb
Reviewer: fresh-context general-purpose agent, 2026-12-07

Subject: `git diff 9df2c146f efda3b1eb` (59 files). Governing references read: REQ-polaris-generation-033 and -036 at 2.17
(`openspec/changes/dossier-raw-read-disclosure/proposed/polaris-generation/spec.md`, lines 35, 39, 103-104, 122-126, 145),
REQ-polaris-generation-046 at 2.112 via `REQUIREMENTS.diff`, and the 2.113 successor spec, proposal, design and semantic delta.
Doctrine was not edited by the diff (`git diff --stat 9df2c146f efda3b1eb -- .syzygy/governance/doctrine/` is empty).

Checks run at efda3b1eb:
- vitest unit+integration: `raw-read-disclosure`, `screen-d11-policy-v6`, `brief`, `status`, `start-gates`,
  `screen-source-readmission-v3`, `screen-decision-records-v5`: 7 files, 415 tests passed. `render`, `state-figures`,
  `running-example`: 3 files, 269 tests passed. [Observed]
- `build_policy_v6.py --check` (sha256 2a8cf221...) and `build_spec.py --check` (sha256 bc9cb7d1...) both reproduce. [Observed]
- `scripts/check_spec_reconciliation.py --check`: 8 of 8 predicates without FAIL. [Observed]
- Independent Python structural diff of policies v4, v5, v6 (my own script, not the builder). [Observed]
- Mutation record `docs/evidence/syzygy-bvtl/mutants-2026-12-07.json`: 42 mutants, each with `old`/`new`, all `killed`,
  commit `db7186fa7` named; spans all nine changed implementation files. Not re-run. [Observed]

## Findings

1. **exception** — A companion that says `not-reached` is rendered on every page as "Syzygy issued no brief" even though render
   only runs on a briefed run. [Inferred from code] `render.ts:203` gates only on the companion reading and matching runId and
   provider (`raw-read-disclosure.ts:114-125`); `rawReadItem` (`render.ts:1667`) then renders whatever `authorHandoff` says, and
   the `not-reached` sentence (`raw-read-disclosure.ts:54`) asserts "Syzygy issued no brief, so no session read the clone for it".
   `openRun` refuses an unbriefed run before that (`run-dir.ts:65`, stage `not-briefed`), so at render a `not-reached`
   companion is always inconsistent with the run's own state. The module states the file lies within the agent sessions'
   write reach (operator-started author sessions run as the same user; `raw-read-disclosure.ts` header). A rewritten or
   restored `not-reached` therefore produces a false Inferred claim on every page's machine form and the appendix, which is
   the opposite of the risk statement D11 requires. Repair: treat `not-reached` with an issued brief as a mismatched
   companion (refuse, per 2.17's "mismatched companion SHALL refuse") or render the handoff as Unknown; add a literal test.

2. **exception** — The status text for an absent companion asserts a cause it cannot know. [Observed]
   `raw-read-disclosure.ts:66-67` says "the run was initialised before Syzygy recorded the D11 raw-read disclosure" for every
   `absent` read. A run whose `run.json` binds 6.0.0 was necessarily initialised by this code (init writes the companion,
   `init.ts:133-135`, `state-directory.ts:138-140`), so an absent companion there was deleted or lost, not historical. The
   label is Unknown, but the sentence is a stated fact (VIS-2). Repair: say the companion is absent and that a historical run
   carries none, or distinguish by the bound policy version.

3. **note** — The inventory and review briefs neither gate on nor update the companion. [Observed] design.md says so
   ("The handoff is the brief alone"). 2.17 line 39 refuses "any new authoring handoff"; the inventory session also reads the
   clone (`session-view.ts:71`, clone read-only). Since render still refuses without a valid companion, no page can ship
   without the disclosure, so this is a scope reading, not a gap in delivery. [Inferred]

4. **note** — 2.113's URL-overlay paragraph (spec line 25) still says the overlay is read over "version 4.0.0 for a run that
   bound it", while the 046 paragraph above it now says no initialization bound 4.0.0 and a record naming it is refused. Not a
   contradiction (the clause is vacuous), but it reads as if such runs exist. No URL-overlay implementation exists in
   `packages/` or `apps/` to check it against (grep for `URL-ORIGIN-SPECIES`, `basePolicy`, `reviewedSha256`: no hit). [Observed]

5. **note** — The live scorecard admits policies v2, v3 and v4 only (`scripts/dossier_live_scorecard.json:13-29`), so every run
   bound to 5.0.0 (pre-existing since 2.112) and now 6.0.0 is listed `policy-not-admitted` (`live-scorecard.ts:230-232`). Its
   synthetic fixtures still carry v4 execution records (commit `ffff...`). Pre-existing and outside this diff, but 6.0.0 now
   makes every new run unscorable there. [Observed]

6. **note** — `screen-d11-policy-v6.test.ts:152` is titled "each secret-shaped, active or undecodable body", but `BODIES`
   holds no undecodable body. The title over-claims its population. [Observed]

7. **note** — `AGENT_SESSIONS_D11` acceptance (`source-visibility.ts:74`) is keyed on `twoStage` and the digest only, not on the
   policy version, so v4 bytes now load through `readSourceVisibility` (the test asserts this). v4 is still unreachable as a
   binding: it is absent from `DOSSIER_POLICY_PATHS` (`policy-snapshot.ts:43`) and refused in `run-record.ts`. Design.md's
   "the screen refused it until this change" is accurate as history. [Observed]

## Criterion answers

**Criterion 1 — the disclosure on every run.** Yes, including a run with no rendered page. [Observed] `initRun` passes
`rawReadDisclosure` to `createRunDirectory` (`init.ts:133-135`), which writes `raw-read-disclosure.json` with
`authorHandoff: not-reached` immediately after `run.json` (`state-directory.ts:138-140`); `start-gates.test.ts` asserts the
exact bytes of an init-only run. `init` is the only production caller of `createRunDirectory` that writes a `/2` run record
(the other caller, `scripted-benchmark-fixture.ts:74`, writes a fixture-format record and never briefs or renders). Render
refuses before building anything without a valid companion (`render.ts:203`) and places the item in `disclosureItems`
(`render.ts:1689`), which feeds every page's `data-disclosure-ids`, `machine.json`'s `disclosure` and the appendix;
`render.test.ts` asserts it once per HTML page, once in `machine.json` and in the appendix text. Caveat: finding 1 (the handoff
sentence can be false).

**Criterion 2 — fields, states, refusal, historical.** Matches 2.17 line 39. [Observed] Exactly four keys, the schema literal,
runId by `RUN_ID`, provider non-empty and bounded, handoff in the closed three-word set, exact-bytes form, 4096-byte cap,
regular file only, strict UTF-8. Transitions: init `not-reached`; brief writes `unknown` before the brief files and `reached`
after (`brief.ts:584-647`), atomically by temp-and-rename; a failed write leaves `unknown` (tested). Brief and render refuse a
missing, malformed, other-run or other-provider companion, naming REQ-polaris-generation-033 and "start a new run with
dossier init", with tests asserting no file changes. `status` reads it without writing and reports absent or unreadable as
Unknown with the D11 risk as current policy. Exceptions: findings 1 and 2.

**Criterion 3 — policy 6.0.0 and SEC-5.** [Observed] My independent structural diff: v5 to v6 differs only at `policyVersion`,
`successor.predecessor.{path,policyVersion,relation,sha256}`, `publicSourceScope.sourceVisibility.agentSessions` and
`publicSourceScope.rawBodyHandling.rule`; both texts are byte-equal to v4's; the predecessor sha256 equals v5's file sha256
(`0f52bfba...`). The differential test restores those fields and asserts deep and serialized equality with v5, then runs
the v5 and v6 screens over a tree, eleven bodies (eight secret-detector forms, two active-content, one inert) at six paths,
and four quoted agent texts, under both visibilities, against literal expectations.
**Does anything weaken SEC-5's fail-closed rule or any secret detector? No.** [Observed] No detector, denied path,
active-content rule, redaction or classification list changed (structural diff above); no screen code branches on the
policy version (grep over `polaris-dossier/src` and `polaris-generation-core/src`); `rawBodyHandling.rule` is read by no code
(only comments in `class-gate.ts` and `policy-snapshot.ts`). The `source-visibility.ts` change adds a second accepted digest
for one pinned member (`agentSessions`) only under `twoStage`; that text is a pin check that no screening outcome reads, any
other text in that member or the D11 text in any other member still refuses (tested), and the one-stage path still refuses
the D11 text (tested). It widens what policy text loads, not what content is admitted. [Inferred for "no outcome reads
it": a grep for `agentSessions` across non-test sources finds only the pin table.]

**Criterion 4 — 4.0.0 refused, 5.0.0 still exact.** Sound. [Observed] `git log -G` finds no commit where `DOSSIER_POLICY_PATH`
named v4, and before this change v4 was not in `DOSSIER_POLICY_PATHS`, so a v4 record was already unreadable; the change
only adds a named refusal with a restart route (`run-record.ts:211-212`). It is fail-closed and no weaker than before. v5 is
added to `EARLIER_POLICIES` (`policy-snapshot.ts:37`), parses as an exact binding (tested), and its loader refuses with the
restart explanation on drift (tested).

**Criterion 5 — literal expectations.** Met. [Observed] Disclosure texts, companion bytes, refusal strings, digests and
screen outcomes are literals; the v5 screen is used only as a cross-check beside literal expectations, except the per-path
`answers` comparison (`it.each(AT)`), which compares v6 to v5 directly and carries no literal. The policy-level equality
test makes that acceptable.

**Criterion 6 — no script, no code in governed plane, doctrine untouched.** Met. [Observed] The only added `<script` is a
fixture body expected to be excluded as active content; the changed files under `openspec/**` and `.syzygy/**` are all
`.md`, `.json`, `.yaml` or `.diff`; doctrine diff empty.

**Criterion 7 — 2.113 delta accuracy.** Accurate to the code, with findings 4 and 7 as wording notes. [Observed] The
builder reproduces the spec, and REQUIREMENTS.diff matches the code's bindings, refusal and differential. SEMANTIC-DELTA's
claim that 033 and 036 are unchanged holds: they live in 2.17 and the code implements them.
