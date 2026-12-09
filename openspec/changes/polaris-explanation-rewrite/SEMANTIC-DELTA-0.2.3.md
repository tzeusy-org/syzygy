# Semantic delta 0.2.3 — the session tool's confinement checked beyond its flags

**Artifact(s):**         `openspec/changes/polaris-explanation-rewrite/specs/polaris-explanation/spec.md`
**Stable IDs affected:**  PEX-REQ-005 (its required behavior); PEX-REQ-051 (two rows of its stop table); the reader note "Output directory". No scenario, oracle or other identifier.
**Change class:**         Normative. PEX-REQ-005 gains a named exception (the session tool's own bookkeeping under the operator's home directory) and a condition on starting a session (a tool version proven, with the options the session is started with); PEX-REQ-051 gains two conditions under existing stop reasons. The class is a reviewable claim.
**Author:**               agent sessions for syzygy-x0j4.19 (the first worker and the worker answering the #1223 review)
**Date:**                 2026-12-09

Adopted by agent adoption A-459 (`.syzygy/governance/decisions/AGENT-ADOPTIONS.md`), with the tag
`polaris-explanation-v0.2.3` on the merge commit on main. Predecessor: 0.2.2, adopted by A-458, tag
`polaris-explanation-v0.2.2`.

## Current meaning

PEX-REQ-005, at 0.2.2, the sentences this changes:

> Every file the capability's processes create
> SHALL be under the output directory the operator names, the sessions'
> working directories included. The capability SHALL refuse to start,
> creating nothing, WHEN that directory exists and is not empty, or lies
> inside the working tree or the git directory of any repository.

The "Output directory" reader note, at 0.2.2, its last sentences:

> A session tool's own state (its transcript, its
> settings) is that tool's and not the run's output; the run record names
> where the tool keeps it, or Unknown. The output directory is derived
> output and is never authority.

PEX-REQ-051's stop table, at 0.2.2, two rows:

> | *evidence or access blocked* | The run could not go on for want of an input: the screening policy, the subject or the pinned commit could not be read; no declared provider remained; or a provider refused or could not be reached |
>
> | *recipe defect* | The run's own recipe did not yield a result that can be judged: no candidate was published; the kept candidate has no valid assessment; or a check on the kept candidate is recorded as not run |

At 0.2.2 the requirement says every file is under the output directory, but the real session tool writes its
own bookkeeping under the operator's home directory, and the session's confinement to its working directory
rests on the tool's options, proven once at one version (syzygy-x0j4.19, items 1 to 3 of the 2026-12-08
audit). Nothing stops a run whose site holds a file a session planted.

## Proposed meaning

PEX-REQ-005, at 0.2.3:

> Every file the capability's processes create
> SHALL be under the output directory the operator names, the sessions'
> working directories and the session tool's temporary files included.
> The one exception is a session tool's own bookkeeping, which the tool
> keeps under the operator's home directory and which holds nothing of a
> session's content: the run record names it with each attempt's launch,
> and a session is started only on a version of the tool whose
> confinement to its working directory was proven, with the options the
> session is started with, and recorded. The capability SHALL refuse to
> start, creating nothing, WHEN that directory exists and is not empty, or lies
> inside the working tree or the git directory of any repository.

The "Output directory" note, at 0.2.3:

> A session tool's own state (its transcript, its
> settings, its bookkeeping) is that tool's and not the run's output; the
> run record names where the tool keeps it, or Unknown. The tool's
> temporary files are under the output directory (PEX-REQ-005). The
> output directory is derived output and is never authority.

The two rows, at 0.2.3:

> | *evidence or access blocked* | The run could not go on for want of an input: the screening policy, the subject or the pinned commit could not be read; no declared provider remained; a provider refused or could not be reached; or the session tool is at a version, or would be started with options, whose confinement was not proven (PEX-REQ-005) |
>
> | *recipe defect* | The run's own recipe did not yield a result that can be judged: no candidate was published; the kept candidate has no valid assessment; a check on the kept candidate is recorded as not run; or the site holds a file that neither publication nor the capability wrote there, or not as written, which the manifest leaves out |

The head banner names 0.2.3, A-459 and the tag, says what 0.2.3 changes, and carries 0.2.2's and 0.2.1's notes.

## What explicitly does NOT change

- Every scenario, oracle and falsifier; the counts (24 requirements, 40 scenarios at most).
- PEX-REQ-005's other obligations: no subject code is built, run or imported; nothing in the subject repository
  or its remotes changes; the output directory refusal and how "inside" is decided.
- The order of PEX-REQ-051's stop table and its other rows; no stop reason is added.
- PEX-REQ-012 and the "Trust failure" note as 0.2.2 left them.

## Warrant

VIS-4 as amended by D10 (a specification version is an agent adoption) and CC-SPEC-10. The audit of 0.2.0 at
`604be860f` (syzygy-x0j4.19) observed the gap; the owner's stated priority of function over data controls (bd
memory `owner-priority-function-over-data-controls`) is why the exception is named rather than the tool's home
moved under the output directory. Running the tool in a sandbox is syzygy-x0j4.28, not this change.

## Evidence or decision basis

- `docs/evidence/syzygy-x0j4-19/confinement-2026-12-09-r2/2.1.339/CONFINEMENT-RECORD.json` and
  `docs/evidence/syzygy-x0j4-19/confinement-2026-12-09-r2/2.1.340/CONFINEMENT-RECORD.json`: the re-proofs at the launcher's options, each `proven`, 11 of 11.
- `docs/evidence/syzygy-x0j4-19/confinement-2026-12-09/CONFINEMENT-RECORD.json`: the first proof, at the
  pre-#1221 options; history.
- `docs/evidence/syzygy-x0j4-4-5/real-mode-proof-2026-12-08.json`: the bookkeeping files the tool writes under
  the operator's home directory.
- `docs/evidence/syzygy-x0j4-19/mutants-2026-12-09.json`: the rule-6 record of the gate, the TMPDIR and the
  audit.
- The review of #1223 (reviewer-m1a, CORRECTIONS at `bc26023b4b3051c4b96eb17501e53505cec91c1d`).

All are tracked in this repository.

## Terms introduced / retired

None.

## Downstream impact

**Method.** Two sweeps over the paths tracked at `ba1b25e82` (12,497), the merge of 0.2.2 into this change, read
before this file was added, for the literals `PEX-REQ-005`, `PEX-REQ-051`, `Output directory`,
`polaris-explanation 0.2.2`, `` `polaris-explanation` 0.2.2 ``, `version 0.2.2`, `Version 0.2.2` and
`polaris-explanation-v0.2.2` (case-sensitive, fixed strings): `git grep -l -I -F`, and a Python read of each tracked
file testing `in`. The two agree file for file: 33 files. Banners naming the version by `0.2.2` alone were found
by reading each file that names the version (`AGENTS.md`, `PROJECT-STATUS.md`, `tasks.md`, `design.md`, the two
coverage files).

| Dependent | Disposition |
|---|---|
| `spec.md` (PEX-REQ-005, the "Output directory" note, PEX-REQ-051's two rows, the head banner) | Changed here |
| `GOVERNING-DEPENDENCIES.md` (spec digest) | Regenerated (`scripts/build_polaris_explanation_spec_dependencies.py`) |
| `CAPABILITY-COVERAGE.md`, `CONTRACT-COVERAGE.md` (version banners; rows naming PEX-REQ-005 and PEX-REQ-051) | Banners name 0.2.3; no row changes: O-6, O-7, O-32, O-27 and O-28 stay covered by the same requirements |
| `design.md` (head; "A run's states" rows 1 and 3, which restate PEX-REQ-051 for a builder) | Name 0.2.3; the two rows carry the new conditions |
| `tasks.md` (head) | Names 0.2.3 and A-459; its PEX-REQ-005 and PEX-REQ-051 task notes are unchanged |
| `AGENTS.md`, `PROJECT-STATUS.md` | Name 0.2.3 and A-459 |
| `AGENT-ADOPTIONS.md` | Row A-459 |
| `session-runner.ts`, `site-audit.ts`, `command.ts`, `publish-step.ts`, `coach-step.ts` and their tests | The implementation of 0.2.3 (A-459) |
| `capture.ts`, `git-source.ts`, `output-directory.ts`, `pex-req-005.test.ts`, `packages/polaris-explanation/src/stop.ts`, `vocabulary.ts`, `scripts/check_polaris_explanation_spec.py`, `docs/polaris-explanation/DESIGN-PROFILE.md` | Unchanged: each cites the requirement or note for an obligation 0.2.3 keeps (no subject code run, the output directory's refusal, the stop table's order, a fixture row) |
| `FUNNEL-SUMMARY.md` | Unchanged: it answers the 0.2.0 funnel |
| `SEMANTIC-DELTA-0.2.2.md` | Unchanged: 0.2.2's own record |
| Evidence under `docs/evidence/syzygy-x0j4-4-1/`, `-4-2/`, `syzygy-x0j4/m1f/`, `syzygy-x0j4-19/` | Records of runs at the versions they name; history, not edited |
| `docs/reviews/syzygy-x0j4/PEX-SPEC-R1-*`, `PEX-SPEC-R2-*` | Records of 0.2.0's reviews; raw reviews are stored verbatim (CC-REV-6); not edited |

## Migration / supersession plan

Everything above lands in one change, the merge of #1223. 0.2.2 stays reachable at its tag. No digest-bound
artifact is touched.

## Review

**Required class:**  one independent review (CC-REV-4 as amended 2026-11-21), gating nothing.
**Reviewer:**        reviewer-m1a, on #1223.
**Verdict:**         `CORRECTIONS` at `bc26023b4b3051c4b96eb17501e53505cec91c1d` (the lead's relay). Its B1 asked for
this version to be set over main's; the corrections are A-459's; there is no recheck.
