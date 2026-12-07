# Tasks — polaris-explanation

> Tasks for `polaris-explanation` 0.2.0. The specification is adopted by
> agent row (A-443, 2026-12-08), and the adoption authorizes its
> implementation (VIS-4, CC-SPEC-10). Tasks are keyed to requirements and
> grouped by the five milestones in `design.md`. A milestone ends with
> what was observed, not with a claim that the capability works. Each
> milestone carries its acceptance contract, and the last section says
> what "0.2.0 achieved" means.

## The acceptance contract every milestone carries

Drawn from the craft-and-care policies
(`.syzygy/governance/policies/craft-and-care/`). Clauses are cited by
identifier; the clause text is the authority and is not restated here.
`[Inferred]` Each clause was matched to its row from its heading and
opening statement, and no review has read the matching.

| # | A task is done when | Bar |
|---|---|---|
| AC-1 | Each requirement it names has a conformance test whose name carries the identifier (`PEX-REQ-NNN`), one test file per requirement | CC-TEST-5, CC-BAR-2 |
| AC-2 | Every expected value in a conformance test is a literal written in the test. No test imports an expectation, a constant or a fixture's expected output from the module under test; fixtures supply inputs only | `[Inferred]` Craft is silent; the practice of `packages/cap1-conformance` |
| AC-3 | Each test observes only the requirement's three observation points: the published files, the run record, the network boundary. It reads no internal state | CC-SPEC-4 (oracle independence) |
| AC-4 | Each falsifier the requirement lists has one mutation that makes its test fail. The evidence record stores each mutant's `old` and `new` fragment, the commit it ran at, the subject file's digest and the outcome; a mutant that reports zero tests counts as survived | Verification rules 6 and 11; CC-TEST-2 |
| AC-5 | Unknown and absence paths have their own tests: missing usage, a missing policy, an unobserved dimension, an empty admitted set | CC-TEST-6, CC-PROV-5 |
| AC-6 | The tests run offline, with stand-in sessions, twice with identical results; a test that cannot is quarantined and named, never retried to green | CC-TEST-4 |
| AC-7 | The egress check and the screening call are each reached by a test that removes them and sees the conformance test fail | CC-SEC-2, CC-SEC-5 |
| AC-8 | No record, fixture or log holds a secret-shaped value or an excluded body; a refused payload appears by digest | CC-SEC-6 |
| AC-9 | The guard test of `design.md` ("Where it lives") passes: the core imports only `packages/support`, and nothing imports the core but the command | `[Inferred]` Craft is silent; the practice of `packages/support/src/support-purity.test.ts` |
| AC-10 | `npm run check` passes while working and `npm run check:all` before the pull request; the change gets its independent review where its class requires one | CC-BAR-2, CC-BAR-4, CC-REV-1 |
| AC-11 | The milestone's evidence record under `docs/evidence/` names the commit, the subject and the subject's digest, and says what was not checked | CC-TEST-2, CC-OBS-3 |

Tests place in the tiers of `vitest.tiers.ts`: conformance tests over
fixtures in the hermetic unit tier; a run of the built command over a
fixture subject in the integration tier; nothing in the default tiers
reaches a provider or the network.

## 0. Before adoption

- [x] 0.1 Draft the specification within the ceiling of 24 requirements
  and 40 scenarios.
- [x] 0.2 Sweep RFC 0001 to 0009 clause by clause against the scope
  statement (`CONTRACT-COVERAGE.md`, CC-SPEC-8).
- [x] 0.3 Account for every declared obligation
  (`CAPABILITY-COVERAGE.md`, CC-SPEC-11).
- [x] 0.4 Generate the dependency union (`GOVERNING-DEPENDENCIES.md`).
- [x] 0.5 One fresh-reader review of the specification and both coverage
  files (VIS-3, CC-SPEC-9): R1 at commit `09ec1444b`, repaired once;
  `docs/reviews/syzygy-x0j4/PEX-SPEC-R1-DISPOSITION.md`. No confirmation
  round follows.
- [ ] 0.6 Ask the owner Q-1 (whether the D11 exception covers this
  capability's author session). It is the owner's class; nothing here
  answers it.
- [x] 0.8 Take the specification through the feature-request funnel for
  version 0.2.0: `FUNNEL-SUMMARY.md`, the placement and the run's state
  machine in `design.md`, design profile version 1, storage and the
  RFC 0007 question settled (NG-13, NG-14).
- [ ] 0.9 One fresh-reader review of what 0.2.0 changed, the nine N/A
  rows of `CONTRACT-COVERAGE.md` Part A among it (`FUNNEL-SUMMARY.md`
  lists them). One round; no confirmation round follows.
- [x] 0.7 Adopt: one row in `AGENT-ADOPTIONS.md`, with a version tag.
  Register the two scripts in the verification battery in that same
  commit, not before. The row carries three things the warrants cannot:
  the N/A rows of `CONTRACT-COVERAGE.md`; the version-one answer that
  declared intent is read from the admitted set only (NG-12); and that
  the bounds of two rounds, three repairs and one escalation are an
  agent's design choice under VIS-4.

## 1. One mechanism end to end

One mechanism of one small public repository: a static figure, prose, a
text equivalent and evidence routes, from a fixture candidate first and
an author session second.

- [ ] 1.1 Source preparation: pin, admitted set, exclusions by digest,
  the site's commit and exclusion counts (PEX-REQ-001).
- [ ] 1.2 Screening over everything sent, kept or rendered, generated
  text and publication metadata included; missing policy stops the run
  (PEX-REQ-002). Which first-generation detector is recovered from the
  tag is decided here, by a change that names it; none is weakened.
- [ ] 1.3 The egress check and the send record (PEX-REQ-003).
- [ ] 1.4 The raw-read disclosure in the run record, the site and each
  page's machine form (PEX-REQ-004). Until the owner answers Q-1 (0.6),
  no run gives a real author session the unscreened clone of a subject
  that is not public; fixture candidates and stand-ins need no answer.
- [ ] 1.0 Create the workspace package `packages/polaris-explanation`
  and the `explain` command on `apps/syzygy`, with the guard test of
  `design.md` ("Where it lives"). Run `npm ci` in every checkout that
  builds from the tree afterwards.
- [ ] 1.5 The trap fixture: build, test and hook markers; subject
  unchanged; an output directory inside a repository refused; nothing
  written outside the output directory (PEX-REQ-005).
- [ ] 1.6 Publication: the inert allow-list, written and tested for this
  capability, with visible refusal (PEX-REQ-010).
- [ ] 1.7 Publication preserves authored content; the shell is
  identifiable (PEX-REQ-011).
- [ ] 1.8 Figure text equivalents and their check (PEX-REQ-012).
- [ ] 1.9 Offline and keyboard checks of the primary reading route
  (PEX-REQ-013).
- [ ] 1.10 Reference resolution and quotation matching (PEX-REQ-020).
- [ ] 1.11 Internal link and fragment check; external links marked
  (PEX-REQ-021).
- [ ] 1.12 Failure marks at the claim; the wording sweep for check
  results (PEX-REQ-022).
- [ ] 1.13 Statement kinds, Unknown with a reason, the authorship
  statement, and qualifications in their blocks (PEX-REQ-033,
  PEX-REQ-034).
- [ ] 1.14 A minimal run record for a run with no loop (PEX-REQ-052).

**Acceptance, milestone 1.** AC-1 to AC-11 for PEX-REQ-001 to 005, 010
to 013, 020 to 022, 033, 034 and 052. Beyond them: the allow-list test
holds one refused fixture per construct outside the closed list and one
admitted fixture per construct inside it (CC-SEC-1); the keyboard and
offline checks run in a headless browser with focus emulation on and
the network disabled, and the record says which browser build
(CC-TEST-2); the secret fixtures use synthetic secret-shaped strings
only (CC-SEC-5). Observed at the end: one fixture candidate published
for one mechanism of the reference subject, every check result
recorded, no provider reached.

## 2. Calibrate one coach

- [ ] 2.1 Assessment intake: six dimensions, reasoned nulls, no total,
  invalid assessments recorded and not corrected (PEX-REQ-040).
- [ ] 2.2 Candidate identity and inspected scope on every assessment
  (PEX-REQ-041).
- [ ] 2.3 Repairs: at most three, seven parts each, with relationship
  coverage and trust failures in full beside them (PEX-REQ-042).
- [ ] 2.4 A calibration set of candidates with known defects, and a
  record of what one coach finds on it. This settles part of U-5; it is
  not a requirement.
- [ ] 2.5 Try design profile version 1
  (`docs/polaris-explanation/DESIGN-PROFILE.md`) on the calibration set
  and record where its anchors failed to separate candidates (U-4). A
  changed anchor is a new profile version.

**Acceptance, milestone 2.** AC-1 to AC-11 for PEX-REQ-040 to 042. Beyond
them: intake is tested with recorded stand-in coach outputs, one per
invalidity the requirement names, and the capability corrects none
(CC-OBS-2); the calibration record (2.4) states the coach, the profile
version, each planted defect and whether it was found, with misses
counted and never dropped (CC-VIZ-3, CC-PROV-5). The calibration record
is evidence about one coach; it passes or fails no requirement.

## 3. Paired unrepaired and looped drafts

The whole-project account, and the loop over it. The comparison itself
belongs to the evaluation protocol (NG-1); these tasks build what it
needs.

- [ ] 3.1 The opening and the journey, with their checks (PEX-REQ-030,
  PEX-REQ-031).
- [ ] 3.2 Required relationships: the recorded list, the disposition of
  each, omitted edges with their gap statements (PEX-REQ-032).
- [ ] 3.3 The loop's bounds and the budget fixed before the first send
  (PEX-REQ-050).
- [ ] 3.4 Keeping the better candidate; the five stop reasons; the
  conditions for ready (PEX-REQ-051).
- [ ] 3.5 The full run record: every attempt's usage, Unknown where
  unreported, coverage on totals (PEX-REQ-052).
- [ ] 3.6 Freeze the evaluation protocol as its own document, then branch
  one initial draft into an unrepaired copy and a looped copy.

**Acceptance, milestone 3.** AC-1 to AC-11 for PEX-REQ-030 to 032, 050,
051 and the full PEX-REQ-052. Beyond them: the keep rule and the
stop-reason table are each tested as a literal table of cases, one row
per branch of the ordered comparison and one per stop reason, with a
case in which two rows apply and the earlier one is recorded
(CC-TEST-5); every budget path is tested with usage reported, usage
missing and usage over the ceiling (CC-PROV-5, CC-TEST-6); a run killed
between steps leaves a record that says so (CC-OBS-4).

## 4. Reader confirmation

- [ ] 4.1 Run the frozen protocol's held-out reader tasks on both copies
  and record the result, including cost per usable artifact with failed
  attempts counted. No requirement is implemented here (NG-1); U-2, U-3
  and U-5 are what it informs.
- [ ] 4.2 Remove any addition that showed no reader benefit, by a
  specification change that retires its requirement in place.

**Acceptance, milestone 4.** No requirement is implemented here, so AC-1
to AC-9 do not apply. AC-11 applies to the protocol's result record,
which also names the protocol's frozen digest, both candidates, each
reader task and its outcome, and every failed attempt with its cost
(CC-TEST-2, CC-PROV-5). A result is reported with its sample size and
as Inferred where a model stood in for a reader (CC-OBS-2).

## 5. An unfamiliar repository and a source-change regeneration

- [ ] 5.1 Run the unchanged recipe on a repository not studied before,
  and record what the checks and the coach found.
- [ ] 5.2 Regenerate at a new commit of a subject already explained: new
  lineage, no inherited assessment, no stale ready (PEX-REQ-053).
- [ ] 5.3 Record whether any operator needed an explanation under
  version control (U-6) or declared intent read from a governed plane
  (U-1). The requirement count is at its ceiling, so O-33 and O-34 can
  arrive only by amending a requirement in place, or after one is
  retired or merged.

**Acceptance, milestone 5.** AC-1 to AC-11 for PEX-REQ-053. Beyond them:
the unfamiliar-repository run (5.1) changes no byte of the recipe, and
its record shows the recipe identity equal to the reference run's
(CC-TEST-2); the regeneration test asserts that the new lineage holds
no assessment and no stop reason from the old one (CC-TEST-6).

## What "0.2.0 achieved" means

Version 0.2.0 is called implemented when all of this is observed at one
commit, and recorded in one evidence record that names it. Until then
the status is "specified, not implemented", whatever passes.

**The reference subject.** `psf/requests` at commit
`b25c87d7cb8d6a18a37fa12442b5f883f9e41741` (the tag `v2.32.5`, read from
the public remote on 2026-12-08). It is small, public and unowned by
this project, so the run only reads it. A run on it is not held back by
Q-1, which concerns subjects that are not public (task 1.4).

| Stage | Subject and sessions | Requirements that must pass | Shows |
|---|---|---|---|
| A. Fixtures | Fixture subjects and fixture candidates; stand-in author and coach; no provider | All 24, by their conformance tests under AC-1 to AC-9 | Every oracle and every falsifier, mechanically |
| B. Reference subject, fixture-first | The reference subject at its pin; a fixture candidate written by hand for one mechanism (how a request becomes a response through a session and an adapter); stand-in coach; no provider | PEX-REQ-001, 002, 005, 010 to 013, 020 to 022, 033, 034, 052 | Preparation, publication and the checks hold on real source, before any model is involved |
| C. Reference subject, authored | The same pin; a real author session and a real coach over the whole-project account; declared provider | All 24 on this one run, each read from the published site, the run record and the egress record | The whole procedure, once, with its stop reason and counted usage |

Conditions on stage C:

- Any of the five stop reasons is an acceptable outcome. "Achieved"
  means the run was bounded, recorded and honest, not that the candidate
  was *ready*.
- PEX-REQ-053 is shown by a second preparation at the tag `v2.32.4`
  (`021dc729f0b71a3030cefdbec7fb57a0e80a6cfd`): a new lineage with no
  inherited assessment. It needs no second author session.
- PEX-REQ-033's marked-disagreement limb has no instance in a subject
  that declares no governed intent; it passes on stage A's fixture and
  is recorded as not exercised in stage C.
- A requirement that stage C could not exercise is listed as not
  exercised, with the reason. It is never counted as passed.

Not part of "achieved": milestone 4's reader result, milestone 5's
unfamiliar repository, any cost target, and any score. They inform
U-2 to U-5 and the next version.
