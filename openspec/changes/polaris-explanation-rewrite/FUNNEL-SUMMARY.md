# Funnel summary — polaris-explanation 0.2.0

> **A report, never authority.** It answers the gates of the `th-projects`
> feature-request funnel (skill `project-feature-request`, last reviewed
> 2026-07-13) for one request, and points at the files that hold each
> answer. The repository's canon outranks the skill's default paths: there
> is no `about/` tree here, and adoption is by agent row (VIS-4), not by a
> signature the skill would ask for. Labels follow the repository:
> `[Observed]`, `[Inferred]`, `[Unknown]`.

## Feature request: an evidence-linked explanation of one repository

**Size: Large.** A new capability and a new workspace package; it crosses
the secrets boundary (provider egress, the D11 raw-read disclosure) and
replaces an archived generation. Large asks for one funnel owner and an
independent specification review before sign-off. That review is done:
R2, verdict `REVISE`, over commit `763555677`, repaired once
(`docs/reviews/syzygy-x0j4/PEX-SPEC-R2-DISPOSITION.md`). No confirmation
round follows (D10); "The review, and what no review has read" below
says what the repair changed.

**The request.** The owner, 2026-12-07: rewrite Polaris from a high
baseline, specifications first
(`.syzygy/governance/decisions/OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07.md`).
The owner, 2026-12-08, as relayed by the lead session: "Please work
towards having a comprehensive v0.2.0 specification that we can target
based on our new strategy. Follow /th-projects project shape and planning
processes". `[Inferred]` The lead reads 0.2.0 as this specification's
version and "comprehensive" as every gate answered with nothing a builder
needs left open, not as more scenarios.

**Baseline.** `[Observed]` Branch head `520b0b50d`
(`agent/polaris-explanation-spec`) before the repair of review R2; the
review read `763555677`. Doctrine last changed at `3e1fb04b5`
(2026-11-22). Version 0.2.0 is adopted by agent adoption A-444, with the
tag `polaris-explanation-v0.2.0`; the row names the commit.

## Gates

| Gate | Outcome | Evidence |
|---|---|---|
| 0 Baseline | All five pillars are present and all constrain the request | Table below |
| 1 Motif | Concrete: one newcomer, one repository, one pinned commit; success is observable in the published site and the run record | `proposal.md`; the specification's `## Purpose` and `## Scope` |
| 2 Doctrine | Aligned. The one owner question (Q-1) is answered and is not used in this version: no session is given the unscreened clone. *Stale since 2026-12-09 (0.2.10, A-475; amended at 0.2.11, A-477, for safe in-tree tracked symbolic links): an author attempt now reads the pinned commit's tracked files unscreened, disclosed; `design.md`, "The author's view".* | Table below |
| 3 Topology | Lives in a new package `packages/polaris-explanation` and an `explain` command on `apps/syzygy`, reached through a dispatcher; talks to `packages/support` only; changes no contract | `design.md`, "Where it lives" and "The command"; topology page 03 |
| 4 Design | Sketched: the command's inputs; the recipe; the sessions and how they are launched and limited; the run's state machine with five stop reasons; storage and its VIS-6 reading; the RFC 0007 boundary; design profile version 1 | `design.md`; `docs/polaris-explanation/DESIGN-PROFILE.md` |
| 5 Specification | 24 requirements and 39 scenarios under the ceiling of 24 and 40; 34 scope obligations, 31 covered and 3 out of scope, none unresolved; 14 contract clauses mapped in 51 rows, 45 covered and 6 not applicable | `specs/polaris-explanation/spec.md`; `CAPABILITY-COVERAGE.md`; `CONTRACT-COVERAGE.md` |
| 6 Engineering bar | Eleven acceptance rows for every milestone, drawn from craft-and-care, and a decidable definition of "0.2.0 achieved": the suite on fixtures, one real run on the pinned reference subject, the evidence retained | `tasks.md` |

### Gate 0 — baseline

| Pillar | Here | Constrains this request |
|---|---|---|
| Doctrine | `.syzygy/governance/doctrine/` (VIS-1 to 7, SEC-1 to 5) | Yes: VIS-1, VIS-2, VIS-5, SEC-1 to SEC-5 and the D11 exception |
| Decisions and contracts | `.syzygy/governance/decisions/`, `.syzygy/governance/contracts/` (RFC 0001 to 0009 accepted) | Yes: 14 clauses mapped, 5 phase rules discharged by the matrix, 306 judged not applicable |
| Topology | `.syzygy/map/topology-candidates/` (candidate) | Yes: page 03 places this capability as a target, since `520b0b50d` |
| Specifications | `openspec/` | Yes: the specification bar CC-SPEC-1 to 11 |
| Engineering bar | `.syzygy/governance/policies/craft-and-care/` | Yes: Gate 6 |

### Gate 1 — the motif

- **Problem.** A person new to a repository cannot say what it is for or
  how its central mechanism works without reading source. The first
  generation spent many times a plain session's tokens and did not win
  comprehension on its one frozen comparison (`proposal.md`, "The
  baseline it starts from"; `[Inferred]` there).
- **Who.** A reader new to the subject; and the operator who runs the
  capability and has to trust what it sent, checked and spent.
- **Success, observable.** A static site whose statements lead to their
  source at the pinned commit; failures shown at the claim; a run record
  with one stop reason and counted usage. Each is a requirement with an
  oracle. Whether the reader in fact understood is deliberately not a
  success criterion of this capability (NG-1); the evaluation protocol
  measures it.
- **Motif.** Honest explanation of a body of source: add to a capable
  session only what it cannot supply itself (screening, pinning, checked
  references, a bounded loop, a truthful record).
- **Instance.** `psf/requests` at `76dfda3dbbe33933fa68700320ad889a3b97aa6a`,
  the commit of the retained plain-session baseline, is the reference subject
  (`tasks.md`, "What 0.2.0 achieved means").

### Gate 2 — doctrine

| Rule | How the request serves it | Where |
|---|---|---|
| VIS-1 | Truth before comprehension before presentation: no score offsets a trust failure | PEX-REQ-051 |
| VIS-2 | No evidence renders Unknown with a reason; an authored statement is never labelled Observed | PEX-REQ-033, PEX-REQ-052 |
| VIS-5 | The explanation is presentation and never authority; nothing is adopted or dispatched | NG-6, NG-13 |
| SEC-3, SEC-4 | The subject's code is never run and no repository is written | PEX-REQ-005 |
| SEC-5 | Screening fails closed on everything sent, kept or rendered | PEX-REQ-002 |
| SEC-2 and the D11 exception | A session reads only a working directory built from content that passed the egress check, public subject or not. An unscreened read, were one ever configured, is disclosed everywhere; whether one may be is Q-1, the owner's. *Stale since 2026-12-09 (0.2.10, A-475; amended at 0.2.11, A-477, for safe in-tree tracked symbolic links): an author attempt now reads the pinned commit's tracked files unscreened, disclosed; `design.md`, "The author's view".* | PEX-REQ-003, PEX-REQ-004 |
| VIS-6 | `[Inferred]` Read as not reaching an explanation: it is presentation handed to the operator, not content Syzygy authors about a project or a fact Syzygy holds. The reading is written out and is open to the owner | `design.md`, "Where an explanation is kept"; NG-13 |

Verdict: **aligned**. No doctrine file changes. No owner-class decision
is taken: nothing is exposed beyond the machine's declared provider, no
repository is written, and secret detection is not weakened.

### Gate 3 — topology

Lives in `packages/polaris-explanation` (pure core) and an `explain`
command on the existing `apps/syzygy` binary (composition root), reached
through `main.ts` as a dispatcher. The core imports `packages/support`
and nothing from Capability 1, the Three-Surface POC or the PWB pipeline;
they import nothing from it. Output goes to the operator's output
directory, outside every repository. No contract changes. Nothing is
recovered from the tag `polaris-v1-final` except by a task that names the
module.

`[Observed]` The one topology page that places an intent-surface
generator, `.syzygy/map/topology-candidates/03-kernel-and-surfaces.md`
("Polaris explanation placement"), places this capability as a target
since commit `520b0b50d`.

### Gate 4 — design

- The command's inputs and the output directory's layout (`design.md`,
  "The command", "Where an explanation is kept").
- The recipe, part by part, and the sessions: the agent tool, the working
  directory that holds only the admitted set, the tools a session has
  and lacks, what each session returns, where usage is read, and what a
  stalled or expired session does to its step (`design.md`, "The
  recipe", "The sessions"). `[Inferred]` The tool's exact options are
  confirmed by the task that builds the runner.
- The run's state machine, as a diagram and two tables (`design.md`, "A
  run's states"), with the refused start outside the run, the escalation
  and the four loop ends.
- Storage: derived output in the operator's directory; never in the
  subject or a governed plane; the VIS-6 reading written out. One
  trade-off recorded and rejected: committing sites.
- Not an RFC 0007 narrative artifact, with the three changes that would
  make it one (`design.md`; NG-14).
- Design profile version 1, from the `th-design` skill's `design-bar`
  subskill with `information-design` and `accessibility`
  (`docs/polaris-explanation/DESIGN-PROFILE.md`). It is working guidance,
  not a requirement and not an oracle. `[Inferred]` It is uncalibrated
  (U-4). *Stale since 2026-12-09 (0.2.1, A-456): version 1 was tried on
  the calibration set and replaced by version 2, itself tried on five
  cases with a mixed result; U-4 in `spec.md` says what stands.*
- Experience expectations that are observable are requirements: offline
  and keyboard use (PEX-REQ-013), text equivalents (PEX-REQ-012),
  failures shown at the claim (PEX-REQ-022).

### Gate 5 — specification

What 0.2.0 changed in the requirements, against the first candidate
(`dac930bfd`). Every change amends a requirement in place; none is added,
retired or renumbered.
The warrant identifier `POLARIS-DIR-2026-12-07`, changed in every
requirement at `474a4919a`, is left out of the comparison.

| Identifier | Change |
|---|---|
| PEX-REQ-001 | The subject is read from a local clone the operator names; nothing is fetched |
| PEX-REQ-003 | A session receives the subject only as a working directory of checked content, recorded as a send before it starts; the declaration is read before every send and a withdrawal is recorded with its instant |
| PEX-REQ-004 | Says its configured fixtures use a stand-in author; the conditional is unchanged |
| PEX-REQ-005 | Output only under the operator's output directory; a refused start, with its detection rule, is not a run. One scenario added |
| PEX-REQ-013 | A failed offline or keyboard check is recorded and is a trust failure |
| PEX-REQ-032 | A third disposition: Unknown, not assessed for this candidate |
| PEX-REQ-042 | The assessment's list is the coach's; check results travel beside it |
| PEX-REQ-050 | The budget is in one usage measure; no attempt is tried again |
| PEX-REQ-051 | A candidate with no valid assessment is never kept; trust is compared by count per class; the loop also ends when the kept candidate has no valid assessment; an interrupted run records no stop reason |
| PEX-REQ-052 | The record is incomplete until a stop; no session can write it; it holds file digests and the command prints its digest |
| PEX-REQ-002, 020 | Warrants only: one contract clause each, where the matrix already cited them |
| The other 12 | Unchanged |

Around the requirements: reader notes gain *Design profile*, *Output
directory*, *Fixed forms and required sentences*, the working directory,
session attempt, step and escalation, and trust-failure class (i); scope
O-4 and O-32 are restated and O-34 added; NG-8 names a task; NG-13 and
NG-14 are new; U-3, U-4, U-6, U-7 and U-8 are restated and U-9 is new;
Q-2 and Q-3 are settled.

**Format.** The specification follows the repository's bar (CC-SPEC-1 to
11): identifiers `PEX-REQ-NNN`, five forms, a warrants block.
`[Observed]` The skill's generic checker (`spec-trace-check.py`, run with
`--authoring`) expects `REQ-<spec>-NNN` with `ID`/`Source`/`Scope` lines
and a fixed heading set. Run on this tree it reports 241 errors across
five changes, 53 of them here, all of those format classes (heading set,
the three metadata lines, their placement). The same classes fail on the
adopted Capability 1 and Three-Surface POC specifications. The identifiers
are not renamed to satisfy it. The repository's own check is
`scripts/check_polaris_explanation_spec.py`.

**Out of scope:** NG-1 to NG-14 in the specification.

### Gate 6 — engineering bar

`tasks.md` carries AC-1 to AC-11 for every milestone (conformance tests
named by requirement, literal expected values, no expectation imported
from the module under test, one mutation per falsifier with a re-runnable
record, Unknown paths tested, offline and deterministic, the egress and
screening calls each proven reached), then what each milestone adds, then
"What 0.2.0 achieved means": (A) the suite passes for all 24 on fixtures
with every falsifier exercised; (B) one real run on `psf/requests` at
`76dfda3d…` ends with one stop reason, any of the five, a published site
and a complete record; (C) both are retained as evidence. A stop reason
other than *ready* still counts. `[Inferred]` Two acceptance rows rest on
project practice where craft-and-care is silent.

## Open questions

| # | Question | Whose | Blocks a builder |
|---|---|---|---|
| Q-1 | Whether the D11 exception covers this capability's author session | The owner (secrets class); answered yes on 2026-12-08 (`OWNER-RULING-POLARIS-AUTHOR-RAW-READ-2026-12-08`) | No. This version gives no session the unscreened clone. A specification change that configures such a read is now an agent's to adopt. *Stale since 2026-12-09 (0.2.10, A-475; amended at 0.2.11, A-477, for safe in-tree tracked symbolic links): an author attempt reads the pinned commit's tracked files unscreened, disclosed; `design.md`, "The author's view".* |

Settled in this version, by agents: Q-2 (storage), Q-3 (RFC 0007), and
where declared intent is read (NG-12). Still Unknown, each with what would
settle it: U-1 to U-8 in the specification. None of them is a question a
builder has to ask before starting.

## The review, and what no review has read

Review R2 read version 0.2.0 at `763555677`: `REVISE`, 5 blocking, 11
should-fix, 4 notes. Each finding has a row in
`docs/reviews/syzygy-x0j4/PEX-SPEC-R2-DISPOSITION.md`. Of the nine N/A
rows of `CONTRACT-COVERAGE.md` Part A it upheld six, which stand, and
did not uphold three, which are now covered rows.

`[Observed]` Written in answer to R2 on 2026-12-08, and read by no
review (one review, one repair; D10):

- the limbs added to PEX-REQ-003, 005, 013, 032, 042, 050, 051 and 052;
- the four covered rows that replace the three N/A rows (RFC5-15 choke
  point; RFC5-25 write reach and integrity; RFC6-27 derived content);
- `design.md` "The command", "The recipe", "The sessions" and the VIS-6
  reading;
- the definition of "0.2.0 achieved" in `tasks.md`.

`[Unknown]` Whether the agent tool can be confined as "The sessions"
says (no execution, web or connector tool; one working directory). Task
1.18 settles it and records what was confirmed.

## Sign-off and handoff

Sign-off: _left for the lead session to record; the owner's approval is
the owner's to give, and an agent adoption is a row in
`AGENT-ADOPTIONS.md`_

Recommended handoff: sequencing of milestone 1 under the bead epic
`syzygy-x0j4`.
