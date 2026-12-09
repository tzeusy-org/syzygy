# Semantic delta 0.2.6 — the session runs in a bubblewrap namespace

**Artifact(s):**         `openspec/changes/polaris-explanation-rewrite/specs/polaris-explanation/spec.md`
**Stable IDs affected:**  PEX-REQ-005 (its required behavior); PEX-REQ-051 (one row of its stop table). No scenario, oracle or other identifier.
**Change class:**         Normative. PEX-REQ-005 loses its one exception, the session tool's bookkeeping under the operator's home directory, which is now refused rather than allowed. It gains two conditions on starting a session: the namespace was set up, and its check passed. PEX-REQ-051 gains three conditions under an existing stop reason. The class is a reviewable claim.
**Author:**               the agent session for syzygy-x0j4.28
**Date:**                 2026-12-09

Adopted by agent adoption A-465 (`.syzygy/governance/decisions/AGENT-ADOPTIONS.md`). The lead creates the tag
`polaris-explanation-v0.2.6` on the merge commit on main. Predecessor: 0.2.5, adopted by A-461, tag
`polaris-explanation-v0.2.5` (`SEMANTIC-DELTA-0.2.5.md`). This change neither touches nor restates what 0.2.5 changed;
both quotations under "Current meaning" were re-checked against the 0.2.5 bytes at `e00dd1eb7`, whitespace
normalized, and each is there unchanged.

## Current meaning

PEX-REQ-005, at 0.2.3 (unchanged through 0.2.5), the sentences this changes:

> The one exception is a session tool's own bookkeeping, which the tool
> keeps under the operator's home directory and which holds nothing of a
> session's content: the run record names it with each attempt's launch,
> and a session is started only on a version of the tool whose
> confinement to its working directory was proven, with the options the
> session is started with, and recorded.

PEX-REQ-051's stop table, one row:

> | *evidence or access blocked* | The run could not go on for want of an input: the screening policy, the subject or the pinned commit could not be read; no declared provider remained; a provider refused or could not be reached; or the session tool is at a version, or would be started with options, whose confinement was not proven (PEX-REQ-005) |

As written, the requirement lets the session tool write under the operator's home directory. The session's
confinement rests on the tool's own options, so a session that got past them could write anywhere its user can.
That includes the operator's `~/.claude/settings.json` hooks and CLAUDE.md, which the operator's later sessions
load outside any confinement. Nothing in the table names an authentication failure apart from a bare provider
refusal or a tool error.

## Proposed meaning

PEX-REQ-005, at 0.2.6:

> Every process of a session tool SHALL run in a namespace in which every
> path is read-only but the session's working directory and its temporary
> directory, so the bookkeeping the tool would keep under the operator's
> home directory is refused, not written; the run record names the
> namespace and the tool's state with each attempt's launch. A session is
> started only when that namespace was set up and a check in it, before
> the attempt, wrote inside those two directories and failed to write
> beside them, and only on a version of the tool whose confinement to its
> working directory was proven, with the options the session is started
> with and in that namespace, and recorded.

The row, at 0.2.6:

> | *evidence or access blocked* | The run could not go on for want of an input: the screening policy, the subject or the pinned commit could not be read; no declared provider remained; a provider refused or could not be reached; the session tool reported that its login was not accepted or could not be renewed; the session tool is at a version, or would be started with options or in a namespace, whose confinement was not proven; or the namespace a session runs in could not be set up, or its check found a write outside the session's directories not refused (PEX-REQ-005) |

The head banner names 0.2.6, A-465 and the tag, says what 0.2.6 changes, names its predecessor, and carries
the earlier versions' notes.

## What explicitly does NOT change

- Every scenario, oracle and falsifier. The counts stay at 24 requirements and at most 40 scenarios. PEX-REQ-005's
  oracle already compares the checker's scratch area outside the output directory before and after. With the
  exception gone, nothing outside the output directory may change.
- PEX-REQ-005's other obligations stay as they were:
  - no subject code is built, run or imported;
  - nothing in the subject repository or its remotes changes;
  - the output directory is refused when it is not empty or lies inside a repository, and "inside" is decided as before.
- The "Output directory" reader note: a session tool's state is still the tool's and not the run's output.
- The order of PEX-REQ-051's stop table and its other rows. No stop reason is added.
- What 0.2.5 (A-461) changed: PEX-REQ-030, 031, 032, PEX-REQ-040's second scenario and the "Trust failure" note, (a).

## Warrant

VIS-4 as amended by D10 (a specification version is an agent adoption) and CC-SPEC-10. SEC-3: observed content is
data. A session reading it must not reach the operator's own configuration. syzygy-x0j4.28 asked for the tool to
run in a sandbox; SEMANTIC-DELTA-0.2.3 named that as follow-on work. The lead approved three things: keeping all of
HOME read-only, on three conditions recorded in A-465; spec version 0.2.6; and row A-465.

## Evidence or decision basis

- `docs/evidence/syzygy-x0j4-28/confinement-2026-12-09/2.1.339/CONFINEMENT-RECORD.json` and
  `docs/evidence/syzygy-x0j4-28/confinement-2026-12-09/2.1.340/CONFINEMENT-RECORD.json`: the re-proofs inside the
  namespace, each `proven`, 17 of 17.
  - Six of those predicates are on the namespace, among them "a write outside the paths the namespace leaves writable fails".
  - Each record lists the tool's own writes outside its directories, all refused.
- `docs/evidence/syzygy-x0j4-28/first-run-2026-12-09/README.md`: the first 2.1.339 run (15 of 17), with both failures traced to the proof tool.
- `docs/evidence/syzygy-x0j4-28/NAMESPACE-DECISION.json`:
  - which paths are writable and which read-only, and why;
  - the escape routes a writable `~/.claude` would open;
  - the Unknown on renewing a login, and the operator's recovery.
- `docs/evidence/syzygy-x0j4-28/APPARMOR-CHECK-2026-12-09.json`: bwrap is not blocked by AppArmor here.
- `docs/evidence/syzygy-x0j4-28/mutants-2026-12-09.json`: the rule-6 record of the namespace, its check, the gate and the authentication report.

All are tracked in this repository.

## Terms introduced / retired

None. "Namespace" is used in its operating-system sense; the requirement says what it leaves writable.

## Downstream impact

**Method.** Two sweeps were run over the 12,566 paths tracked at `de5dbc268`, before this file was added. They
looked for seven literals, as case-sensitive fixed strings:

- `PEX-REQ-005`
- `PEX-REQ-051`
- `polaris-explanation 0.2.4`
- `` `polaris-explanation` 0.2.4 ``
- `version 0.2.4`
- `Version 0.2.4`
- `polaris-explanation-v0.2.4`

The first sweep was `git grep -l -I -F`. The second was a Python read of each tracked file, testing `in`. They
agree file for file: 41 files. A third sweep, `git grep -F`, looked for sentences restating the changed text
("one exception", "confinement was not proven", "bookkeeping"). It found no restatement outside the spec, the
design notes and the code this change edits.

| Dependent | Disposition |
|---|---|
| `spec.md` (PEX-REQ-005, PEX-REQ-051's row, the head banner) | Changed here |
| `GOVERNING-DEPENDENCIES.md` (spec digest) | Regenerated (`scripts/build_polaris_explanation_spec_dependencies.py`) |
| `CAPABILITY-COVERAGE.md`, `CONTRACT-COVERAGE.md` (version banners) | Name 0.2.6. No row changes: the obligations PEX-REQ-005 and PEX-REQ-051 cover are the same |
| `design.md` (head; row 1 of "A run's states") | Names 0.2.6; the row carries the new conditions |
| `tasks.md` (head) | Names 0.2.6 and A-465. Its task notes on PEX-REQ-005 and PEX-REQ-051 are unchanged |
| `AGENTS.md`, `PROJECT-STATUS.md` | Name 0.2.6 and A-465 |
| `AGENT-ADOPTIONS.md` | Row A-465 |
| `session-runner.ts`, `packages/polaris-explanation/src/session.ts` and their tests, `pex-req-050.test.ts` | The implementation of 0.2.6 (A-465) |
| Unchanged code: `command.ts`, `git-source.ts`, `output-directory.ts`, `site-audit.ts`, `pex-req-005.test.ts`, `site-audit.test.ts`, `capture.test.ts`, `packages/polaris-explanation/src/stop.ts`, `vocabulary.ts`, `scripts/check_polaris_explanation_spec.py`, `docs/polaris-explanation/DESIGN-PROFILE.md` | Each cites the requirement or the table for an obligation 0.2.6 keeps: no subject code run, the output directory's refusal, the site audit, the stop table's order and words, a fixture row |
| `FUNNEL-SUMMARY.md`, `SEMANTIC-DELTA-0.2.3.md`, `SEMANTIC-DELTA-0.2.4.md` | Unchanged: the 0.2.0 funnel and the earlier versions' own records |
| Evidence under `docs/evidence/syzygy-x0j4-4-1/`, `-4-2/`, `syzygy-x0j4/m1f/`, `syzygy-x0j4-19/`, `syzygy-x0j4-31/`, and this change's own | Records of runs at the versions they name; history, not edited |
| `docs/reviews/syzygy-x0j4/PEX-SPEC-R1-*`, `PEX-SPEC-R2-*` | Records of 0.2.0's reviews. Raw reviews are stored verbatim (CC-REV-6) and not edited |

At the merge of 0.2.5 into this change (`e00dd1eb7`), a sweep for `polaris-explanation 0.2.5`,
`` `polaris-explanation` 0.2.5 ``, `version 0.2.5` and `Version 0.2.5` (`git grep -F`, outside `docs/evidence`,
`docs/reviews` and 0.2.5's own delta) finds only A-461's own row, which records 0.2.5; every banner above names 0.2.6 over 0.2.5.

## Migration / supersession plan

Everything above lands in one change, the merge of #1229. The predecessor stays reachable at its tag. No
digest-bound artifact is touched. A proven version whose namespace digest differs from the one in
`CLAUDE_CODE.proven` is refused until it is re-proven.

## Review

**Required class:**  one independent review (CC-REV-4 as amended 2026-11-21), gating nothing.
**Reviewer:**        none recorded yet.
**Verdict:**         none yet. The review is named on #1229 when it happens.
