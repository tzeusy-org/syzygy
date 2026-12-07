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
independent specification review before sign-off; the review of what
0.2.0 changed is still owed (task 0.9, and "What the next review must
read" below).

**The request.** The owner, 2026-12-07: rewrite Polaris from a high
baseline, specifications first
(`.syzygy/governance/decisions/OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07.md`).
The owner, 2026-12-08, as relayed by the lead session: "Please work
towards having a comprehensive v0.2.0 specification that we can target
based on our new strategy. Follow /th-projects project shape and planning
processes". `[Inferred]` The lead reads 0.2.0 as this specification's
version and "comprehensive" as every gate answered with nothing a builder
needs left open, not as more scenarios.

**Baseline.** `[Observed]` Branch head `474a4919a`
(`agent/polaris-explanation-spec`) before this change. Doctrine last
changed at `3e1fb04b5` (2026-11-22). The specification baseline is the
form agent adoption A-443 adopted, at `dac930bfd`.

## Gates

| Gate | Outcome | Evidence |
|---|---|---|
| 0 Baseline | All five pillars are present and all constrain the request | Table below |
| 1 Motif | Concrete: one newcomer, one repository, one pinned commit; success is observable in the published site and the run record | `proposal.md`; the specification's `## Purpose` and `## Scope` |
| 2 Doctrine | Aligned, with one owner question open (Q-1) that no requirement presupposes | Table below |
| 3 Topology | Lives in a new package `packages/polaris-explanation` and an `explain` command on `apps/syzygy`; talks to `packages/support` only; changes no contract | `design.md`, "Where it lives" |
| 4 Design | Sketched: the run's state machine with five stop reasons; storage; the RFC 0007 boundary; design profile version 1 | `design.md`; `docs/polaris-explanation/DESIGN-PROFILE.md` |
| 5 Specification | 24 requirements and 39 scenarios under the ceiling of 24 and 40; 34 scope obligations, 31 covered and 3 out of scope, none unresolved | `specs/polaris-explanation/spec.md`; `CAPABILITY-COVERAGE.md`; `CONTRACT-COVERAGE.md` |
| 6 Engineering bar | Eleven acceptance rows for every milestone, drawn from craft-and-care, and a definition of "0.2.0 achieved" on a pinned public subject | `tasks.md` |

### Gate 0 — baseline

| Pillar | Here | Constrains this request |
|---|---|---|
| Doctrine | `.syzygy/governance/doctrine/` (VIS-1 to 7, SEC-1 to 5) | Yes: VIS-1, VIS-2, VIS-5, SEC-1 to SEC-5 and the D11 exception |
| Decisions and contracts | `.syzygy/governance/decisions/`, `.syzygy/governance/contracts/` (RFC 0001 to 0009 accepted) | Yes: 14 clauses mapped, 5 phase rules discharged by the matrix, 306 judged not applicable |
| Topology | `.syzygy/map/topology-candidates/` (candidate) | Partly: one section places the first generation and is out of date |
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
- **Instance.** `psf/requests` at a pinned commit is the reference subject
  (`tasks.md`, "What 0.2.0 achieved means").

### Gate 2 — doctrine

| Rule | How the request serves it | Where |
|---|---|---|
| VIS-1 | Truth before comprehension before presentation: no score offsets a trust failure | PEX-REQ-051 |
| VIS-2 | No evidence renders Unknown with a reason; an authored statement is never labelled Observed | PEX-REQ-033, PEX-REQ-052 |
| VIS-5 | The explanation is presentation and never authority; nothing is adopted or dispatched | NG-6, NG-13 |
| SEC-3, SEC-4 | The subject's code is never run and no repository is written | PEX-REQ-005 |
| SEC-5 | Screening fails closed on everything sent, kept or rendered | PEX-REQ-002 |
| SEC-2 and the D11 exception | An unscreened read is disclosed wherever one occurs; whether the exception covers this capability's author session is Q-1, the owner's | PEX-REQ-004 |

Verdict: **aligned**. No doctrine file changes. No owner-class decision
is taken: nothing is exposed beyond the machine's declared provider, no
repository is written, and secret detection is not weakened.

### Gate 3 — topology

Lives in `packages/polaris-explanation` (pure core) and an `explain`
command on the existing `apps/syzygy` binary (composition root). The core
imports `packages/support` and nothing from Capability 1, the
Three-Surface POC or the PWB pipeline; they import nothing from it. Output
goes to the operator's output directory, outside every repository. No
contract changes. Nothing is recovered from the tag `polaris-v1-final`
except by a task that names the module.

`[Observed]` The one topology page that places an intent-surface
generator, `.syzygy/map/topology-candidates/03-kernel-and-surfaces.md`
("Polaris dossier placement"), still routes to the archived
`packages/polaris-dossier`. `design.md` cites it and says how this
placement differs. The bundle is not edited here.

### Gate 4 — design

- The run's state machine, as a diagram and two tables (`design.md`, "A
  run's states").
- Storage: derived output in the operator's directory; never in the
  subject or a governed plane (`design.md`, "Where an explanation is
  kept"). One trade-off recorded and rejected: committing sites.
- Not an RFC 0007 narrative artifact, with the three changes that would
  make it one (`design.md`; NG-14).
- Design profile version 1, from the `th-design` skill's `design-bar`
  subskill with `information-design` and `accessibility`
  (`docs/polaris-explanation/DESIGN-PROFILE.md`). It is working guidance,
  not a requirement and not an oracle. `[Inferred]` It is uncalibrated
  (U-4).
- Experience expectations that are observable became requirements before
  this version: offline and keyboard use (PEX-REQ-013), text equivalents
  (PEX-REQ-012), failures shown at the claim (PEX-REQ-022).

### Gate 5 — specification

What 0.2.0 changed in the requirements:

| Identifier | Change |
|---|---|
| PEX-REQ-005 | Amended in place. It now also requires output only under the operator's output directory, and a refused start when that directory is inside a repository. One scenario added. Its `contracts` warrant gains RFC5-25 |
| The other 23 | Unchanged |

Around the requirements: reader notes gain *Design profile* and *Output
directory*; scope O-32 is restated and O-34 added; NG-8 names a task, not
a requirement, as what recovers a module; NG-13 and NG-14 are new; U-4 and
U-6 are restated as what is still unknown; Q-2 and Q-3 are settled.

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
"What 0.2.0 achieved means": three stages on `psf/requests` at a pinned
commit, fixture-first. `[Inferred]` Two acceptance rows rest on project
practice where craft-and-care is silent, and the clause matching has been
read by no review.

## Open questions

| # | Question | Whose | Blocks a builder |
|---|---|---|---|
| Q-1 | Whether the D11 exception covers this capability's author session | The owner (secrets class) | No. It holds back only a real author session on a subject that is not public (`tasks.md` 1.4). Nothing presupposes an answer |

Settled in this version, by agents: Q-2 (storage), Q-3 (RFC 0007), and
where declared intent is read (NG-12). Still Unknown, each with what would
settle it: U-1 to U-8 in the specification. None of them is a question a
builder has to ask before starting.

## What the next review must read

One fresh-reader review, one round (task 0.9). Its population:

1. The nine N/A rows of `CONTRACT-COVERAGE.md` Part A, which no review has
   read:

   | Clause | Row |
   |---|---|
   | RFC1-3 | A recorded consent before a repository is observed |
   | RFC1-22 | Execution-plane state never satisfies a desired-state claim |
   | RFC3-8 | Dependent claims render Unknown at the next evaluation, and served renders carry the withdrawal label |
   | RFC5-11 | Every later served render of a dependent claim carries the withdrawal label |
   | RFC5-13 | A withdrawn provider's overlays are not recomputed and admit no new challenge |
   | RFC5-15 | Enforcement is one choke point, not several |
   | RFC5-25 | The record names a credential or session identity and an exposure mode |
   | RFC5-25 | Records are integrity-verifiable evidence, outside untrusted write reach |
   | RFC6-27 | Nothing derived from excluded content appears |

   The eighth was rewritten at 0.2.0 and is the one the author is least
   sure of: it may be a gap, not an inapplicability.
2. PEX-REQ-005 as amended, its new scenario, and the new covered row
   under RFC5-25.
3. NG-13 and NG-14, and scope rows O-32 and O-34.
4. The keep rule and the stop-reason table of PEX-REQ-051, unreviewed
   since they were rewritten after review R1.
5. Design profile version 1, as guidance: whether its anchors can be told
   apart.
6. The acceptance rows of `tasks.md` against the craft clauses they cite.

## Sign-off and handoff

Sign-off: _left for the lead session to record; the owner's approval is
the owner's to give, and an agent adoption is a row in
`AGENT-ADOPTIONS.md`_

Recommended handoff: adoption by agent row, then the review of task 0.9,
then sequencing of milestone 1 under the bead epic `syzygy-x0j4`.
