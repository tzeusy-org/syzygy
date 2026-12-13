# Tasks — polaris-explanation

> Implementation targets [version 0.2.15](specs/polaris-explanation/spec.md)
> under VIS-4 and CC-SPEC-10. Task numbers are identifiers, not an order: within a
> milestone, do 1.0 first. Tasks are keyed to requirements and
> grouped by the five milestones in `design.md`. A milestone ends with
> what was observed, not with a claim that the capability works. Each
> milestone carries its acceptance contract, and the last section says
> what "0.2.0 achieved" means.

## Second audit · 0.2.15 (syzygy-x0j4.54)

[Observed] These are acceptance checks for the amendment. Earlier
milestone results describe earlier bytes. Apply AC-1 through AC-11
to the existing conformance suites, including failure mutations.

- [ ] 3.8 Verify screening and launch boundaries (PEX-REQ-002,
  PEX-REQ-003, PEX-REQ-005). Use a malformed policy, denied reads,
  an empty mask, extra directories and mode drift. Observe actual
  mount probes and provider destinations independently on a capable
  host. A declaration or stand-in alone cannot establish live behavior.
- [ ] 3.9 Verify PEX-REQ-010, PEX-REQ-012, PEX-REQ-013, PEX-REQ-020,
  PEX-REQ-022, PEX-REQ-031, PEX-REQ-032 and PEX-REQ-034. Contrast
  unsafe names with refused bodies and non-pages, early with late
  refusal, and a failed shell with a refused authored page. Independently
  decode HTML and verify whole-file exclusion on NUL. Try blank equivalents, drawings
  inside them, sibling row groups, unnamed gaps, duplicate inputs and
  onward versus return links. Compare static results with visible
  keyboard focus, hidden stops and clipped text in the offline browser.
- [ ] 3.10 Verify PEX-REQ-040 and PEX-REQ-050 through PEX-REQ-052.
  Compare a sum field with screened prose. Cross the step ceiling
  within budget, then exceed budget with valid and invalid coach
  results. Check retention, no handoff, trust pair counts, a challenger
  with a check not run, final shell links, planted files and lineage.
  Compare the manifest and record with independently digested files.

## Follow-up to milestone 3 · one assessed draft (0.2.14)

The checked milestones below describe the original rewrite. The following
task is new and subject to AC-1 through AC-11.

- [x] 3.7 Make the default one assessed draft. Update the shipped recipe,
  command help and run record together. Verify PEX-REQ-042, PEX-REQ-050,
  PEX-REQ-051 and PEX-REQ-052 in their existing conformance files. Pin
  the older comparison cases to a two-round recipe. Switch between
  explicit and default recipes in both directions and check that a new
  pin starts fresh (PEX-REQ-053). Compare boundary sends and launches
  with the pre-send record and its final digest. Include a refused or
  failed session, an interrupted run, a rejected repair and a legacy
  record without a limit. Mutate the default, cap, assessment, handoff,
  escalation, stop precedence and record timing separately. Retain the
  evidence under the current evidence policy (A-484). A passing fixture
  says nothing about reader benefit. See syzygy-cmfa.2 for the v14
  conformance runs and mutation record at `56095e745`.

## The acceptance contract every milestone carries

Drawn from the craft-and-care policies
(`.syzygy/governance/policies/craft-and-care/`). Clauses are cited by
identifier; the clause text is the authority and is not restated here.
`[Inferred]` Each clause was matched to its row from its heading and
opening statement. Review R2 read the openings of the cited clauses and
found one mismatch of subject, since removed; no one has read the
clauses in full against these rows.

| # | A task is done when | Bar |
|---|---|---|
| AC-1 | Each requirement it names has a conformance test whose name carries the identifier (`PEX-REQ-NNN`), one test file per requirement | CC-TEST-5, CC-BAR-2 |
| AC-2 | Every expected value in a conformance test is a literal written in the test. No test imports an expectation, a constant or a fixture's expected output from the module under test; fixtures supply inputs only | `[Inferred]` Craft is silent; the practice of `packages/cap1-conformance` |
| AC-3 | Each test observes only what the requirement's own Observable line names: the published files, the run record and the network boundary, and, where that line says so, the command's exit and output, the checker's scratch area, a fixture repository's git state or a working directory. It reads no internal state | CC-SPEC-4 (oracle independence) |
| AC-4 | Each falsifier the requirement lists has one mutation that makes its test fail. The evidence record stores each mutant's `old` and `new` fragment, the commit it ran at, the subject file's digest and the outcome; a mutant that reports zero tests counts as survived | Verification rules 6 and 11; CC-TEST-2 |
| AC-5 | Unknown and absence paths have their own tests: missing usage, a missing policy, an unobserved dimension, an empty admitted set | CC-TEST-6, CC-PROV-5 |
| AC-6 | The tests run offline, with stand-in sessions, twice with identical results; a test that cannot is quarantined and named, never retried to green | CC-TEST-4 |
| AC-7 | The egress check and the screening call are each reached by a test that removes them and sees the conformance test fail | CC-SEC-2, CC-SEC-5 |
| AC-8 | No record, fixture or log holds a real secret or an excluded body; a refused payload appears by digest. Planted secret-shaped strings in fixtures are synthetic, and are marked as such where they are defined | CC-SEC-6 |
| AC-9 | The guard test of `design.md` ("Where it lives") passes: the core imports only `packages/support`, the command reaches the Three-Surface POC core by its `screening` entry alone, and nothing imports the core but the command | `[Inferred]` Craft is silent; the practice of `packages/support/src/support-purity.test.ts` |
| AC-10 | `npm run check` passes while working and `npm run check:all` before the pull request; the change gets its independent review where its class requires one | CC-BAR-2, CC-BAR-4, CC-REV-1 |
| AC-11 | The milestone's evidence record under `docs/evidence/` names the commit, the subject and the subject's digest, and says what was not checked | CC-TEST-2, CC-OBS-3 |

Tests place in the tiers of `vitest.tiers.ts`: conformance tests over
fixtures in the hermetic unit tier; a run of the built command over a
fixture subject in the integration tier; PEX-REQ-013's test, which
drives a headless browser, in the e2e tier; nothing in any tier reaches
a provider or the network.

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
- [x] 0.6 Ask the owner Q-1 (whether the D11 exception covers this
  capability's author session). Answered yes on 2026-12-08
  (`OWNER-RULING-POLARIS-AUTHOR-RAW-READ-2026-12-08`). No task below uses
  the answer: this version gives no session the unscreened clone.
  *Stale since 2026-12-09 (0.2.10, A-475): PEX-REQ-003 gives an author
  attempt the author's view, the pinned commit's tracked files
  unscreened (`design.md`, "The author's view"), and task 1.19 uses the
  answer.*
- [x] 0.8 Take the specification through the feature-request funnel for
  version 0.2.0: `FUNNEL-SUMMARY.md`, the placement and the run's state
  machine in `design.md`, design profile version 1, storage and the
  RFC 0007 question settled (NG-13, NG-14).
- [x] 0.9 One fresh-reader review of what 0.2.0 changed, the nine N/A
  rows of `CONTRACT-COVERAGE.md` Part A among it: R2 at commit
  `763555677`, repaired once;
  `docs/reviews/syzygy-x0j4/PEX-SPEC-R2-DISPOSITION.md`. No confirmation
  round follows (D10).
- [x] 0.10 Bring the topology section that places an intent-surface
  generator up to date: done by commit `520b0b50d`
  (`.syzygy/map/topology-candidates/03-kernel-and-surfaces.md`).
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

- [x] 1.1 Source preparation: pin, admitted set, exclusions by digest,
  the site's commit and exclusion counts (PEX-REQ-001).
- [x] 1.2 Screening over everything sent, kept or rendered, generated
  text and publication metadata included; missing policy stops the run
  (PEX-REQ-002). The core takes its detectors as an input; the command
  supplies the maintained set through
  `@syzygy/three-surface-poc-core/screening` (`design.md`, "Decided").
  None is recovered from the tag and none is weakened.
  Done by syzygy-x0j4.4.2: the command compiles every detector of
  `.syzygy/governance/policies/POLARIS-BUTLERS-SECRET-CLASSIFICATION-POLICY-CANDIDATE.json`
  (its own and its public-source scope's) through that entry (A-445);
  that one file is both the screening and the classification policy
  (U-8, A-447). Generated text is screened where the run keeps it
  (`candidates/`), each item (a file's body, a file name) withheld
  whole on any match with the marker where it stood; span redaction
  is not used. A stand-in author's result handed in by `--stand-in` is
  screened the same way before publication (1.6) keeps or renders any
  of it, so the publish step reads screened files only.
- [x] 1.3 The egress check and the send record (PEX-REQ-003). Done by
  syzygy-x0j4.4.2 as the choke point a session step calls; the runner
  that calls it is 1.17.
- [x] 1.4 The raw-read disclosure in the run record, the site and each
  page's machine form (PEX-REQ-004). The configured fixtures run with
  a stand-in author only: no input of the command gives a session
  started on a provider the unscreened clone, for any subject. Done by
  syzygy-x0j4.4.2: the access is a field of the stand-in's recorded
  configuration only. *Stale since 2026-12-09 (0.2.10, A-475): the
  command gives the real author the view by default (1.19); a stand-in's
  configuration still decides the statement in stand-in mode.*
- [x] 1.0 Create the workspace package `packages/polaris-explanation`
  and the `explain` command on `apps/syzygy`: `main.ts` becomes the
  dispatcher and the daemon entry moves to its own module unchanged
  (`design.md`, "Where it lives" and "The command"), with the guard
  test. Run `npm ci` in every checkout that builds from the tree
  afterwards.
- [x] 1.5 The trap fixture: build, test and hook markers; subject
  unchanged; the six refused starts; nothing written outside the output
  directory (PEX-REQ-005). Done by syzygy-x0j4.4.2; the sweep of the
  instructions a run issues waits for the recipe (1.16).
- [x] 1.6 Publication: the inert allow-list, written and tested for this
  capability, with visible refusal (PEX-REQ-010). Done on fixture
  candidates by syzygy-x0j4.4.3; the list is
  `packages/polaris-explanation/recipe/constructs.json`, which 1.16 extends.
- [x] 1.7 Publication preserves authored content; the shell is
  identifiable (PEX-REQ-011). Done by syzygy-x0j4.4.3; the failure marks
  at a failing reference are 1.12's.
- [x] 1.8 Figure text equivalents and their check (PEX-REQ-012). Done by
  syzygy-x0j4.4.3.
- [x] 1.9 Offline and keyboard checks of the primary reading route
  (PEX-REQ-013). Done by syzygy-x0j4.4.3 for the stops a candidate marks;
  the disclosure's stop is 1.4's.
- [x] 1.10 Reference resolution and quotation matching (PEX-REQ-020).
  Done by syzygy-x0j4.4.4, against the source the run admitted at the
  pin; the conventions are in `recipe/conventions.md`.
- [x] 1.11 Internal link and fragment check; external links marked
  (PEX-REQ-021). Done by syzygy-x0j4.4.4.
- [x] 1.12 Failure marks at the claim; the wording sweep for check
  results (PEX-REQ-022). Done by syzygy-x0j4.4.4.
- [x] 1.13 Statement kinds, Unknown with a reason, the authorship
  statement, and qualifications in their blocks (PEX-REQ-033,
  PEX-REQ-034). Done by syzygy-x0j4.4.4 on stand-in candidates, whose
  authorship statement names the declaration's first provider; a
  session's own provider is named by the session runner (1.17, 1.18).
- [x] 1.14 A minimal run record for a run with no loop: written as the
  run goes, incomplete until a stop, unwritable by a session, with the
  file digests and the printed record digest (PEX-REQ-052). Done for a
  run with no loop (syzygy-x0j4.4.1); a session's attempt to write the
  record or a page is tested with the session runner (1.17).
- [x] 1.15 The command's inputs and the output directory's layout as
  `design.md` gives them ("The command", "Where an explanation is
  kept"), the declaration file re-read before every send included.
  Done by syzygy-x0j4.4.1 for every input; the re-read before a send is
  the session runner's to call (1.17), since a run of this version
  sends nothing.
- [x] 1.16 Recipe version 1, first half (`design.md`, "The recipe"): the
  markup conventions in their one named place, the admitted constructs,
  the settings, and the author and repair instructions. Record which
  skill and version the retained baseline session ran under, and start
  the author instructions from it. Done: the conventions and constructs
  by syzygy-x0j4.4.3; `author.md`, `repair.md`, `reader-tasks.md` and
  `settings.json` by syzygy-x0j4.4.5, the baseline's skill recorded in
  `docs/evidence/syzygy-x0j4-4-5/baseline-skill-2026-12-08.json`.
- [x] 1.17 The session runner, stand-in mode: builds a working directory
  that holds only the admitted set, writes the send record before the
  start, reads the result from `out/` only (`design.md`, "The
  sessions"; PEX-REQ-003). Done by syzygy-x0j4.4.5
  (`apps/syzygy/src/explain/session-runner.ts`): the run publishes the
  result as intake kept it, screened, never the files the session
  wrote.
- [x] 1.18 The session runner, real mode: one child process per attempt
  of the agent tool, confined to the working directory, with no
  execution, web or connector tool; the wall-clock and turn limits; usage
  read from the tool's final result. Confirm each option against the
  installed tool and record what was confirmed. One real author attempt
  on the reference subject for one mechanism ends milestone 1. Runner
  done by syzygy-x0j4.4.5, the options confirmed against the installed
  tool and one real author attempt proved on a synthetic public-shaped
  subject (`docs/evidence/syzygy-x0j4-4-5/real-mode-proof-2026-12-08.json`).
  The attempt on the reference subject ran in syzygy-x0j4.4.6 on request
  preparation, since the policy withholds the transport files (owner
  question syzygy-08i9): a site published, one of its five pages withheld
  by screening, the run stopped "recipe defect" for want of a coach
  (syzygy-x0j4.11). Milestone 1's acceptance is decided item by item in
  `docs/evidence/syzygy-x0j4/m1f/m1f-evidence-2026-12-08.json`.
  The working-directory listing the acceptance below asks for is done by
  syzygy-x0j4.14 (#1231): each attempt's record lists its working
  directory at the hand-over and at the step's end, and
  `apps/syzygy/src/explain/working-directory-check-main.ts` checks it.
  The M1-F record predates the listings.
- [x] 1.19 The author's view (PEX-REQ-003, PEX-REQ-004, PEX-REQ-005;
  `design.md`, "The author's view"; A-475): the read-only bind of the
  clone at `subject/` with `.git` hidden, for author attempts (the first
  and each live repair, `session-runner.ts` and `loop-step.ts`) only; the
  clone checks before and after each author attempt and their stop;
  `--admitted-only`; the send record's view flag; the disclosure wired
  to the run's configuration; the author's and the coach's namespaces
  each proven, 2.1.339 and 2.1.340 re-proven in the author's with the
  four new predicates; `author.md`, `repair.md` and `repairHandover`
  (`rounds.ts`) told that `subject/` is data and that only `source/` is
  quoted or cited (a new recipe version, 11); PEX-REQ-003's fifth
  fixture. Milestone 3's paired run (M3-C) measures this configuration,
  so it waits for this task.
- [x] 1.20 Safe in-tree tracked symbolic links in the author's view
  (PEX-REQ-003, PEX-REQ-051; `design.md`, "The author's view"; A-477;
  syzygy-x0j4.41): amend `viewOfClone` (`apps/syzygy/src/explain/git-source.ts`)
  so tracked symbolic links (`120000`) are admitted when strictly
  relative, byte-equal to their pinned git blob on disk, and resolving
  step by step inside the pinned tree and outside `.git` without
  dangling, leaving the tree even transiently, or cycling, while
  refusing every unsafe or untracked symbolic link. Unblocks M3-C on
  `psf/requests@76dfda3d` without touching `CLAUDE_CODE.namespace`,
  PEX-REQ-002 screening, PEX-REQ-004 disclosure or PEX-REQ-005.
- [x] 1.21 Source-file span-level redaction (`redacted-span`, RFC5-17)
  under `OWNER-RULING-POLARIS-SPAN-REDACTION-2026-12-11` (`syzygy-08i9`,
  option (c); PEX-REQ-001, PEX-REQ-002, PEX-REQ-020; A-481;
  syzygy-x0j4.44): add dedicated declared policy
  `.syzygy/governance/policies/POLARIS-EXPLANATION-SECRET-CLASSIFICATION-POLICY-v1.json`
  (preserving PWB's pre-D10 act-bound policy untouched, keeping all eight
  detectors unchanged, setting `secretRedaction.redactedClasses` to
  `["project-documentation", "code-content"]`); implement overlapping
  span matching and fail-closed line-preserving `redacted-span` screening
  in `screening-policy.ts`, `screening.ts`, `source-preparation.ts`,
  `shell-pages.ts`, `evidence.ts`, `publication.ts`, and `command.ts`
  while keeping `wholeArtifactDetectors`, `wholeArtifactLinePattern`,
  `wholeArtifactFragments`, denied paths, path matches, binary/unclassifiable
  files and all generated content withheld whole; reject citations
  overlapping withheld lines or matching detectors on re-screen with
  `excluded-content` and disclose withheld line counts on `evidence.html`.

**Acceptance, milestone 1.** AC-1 to AC-11 for PEX-REQ-001 to 005, 010
to 013, 020 to 022, 033, 034 and 052. Beyond them: the allow-list test
holds one refused fixture per refusal class the run record names and
one admitted fixture per construct inside the closed list; the keyboard and
offline checks run in a headless browser with focus emulation on and
the network disabled, and the record says which browser build
(CC-TEST-2); the secret fixtures use synthetic secret-shaped strings
only (CC-SEC-5). Observed at the end: one fixture candidate published
for one mechanism of the reference subject, every check result
recorded, no provider reached; then one real author attempt (1.18)
whose working directory, listed by the checker, holds no file outside
the admitted set and the recipe, and whose process was seen to reach no
destination but the declared provider (CC-SEC-2).

## 2. Calibrate one coach

- [x] 2.1 Assessment intake: six dimensions, reasoned nulls, no total,
  invalid assessments recorded and not corrected (PEX-REQ-040).
- [x] 2.2 Candidate identity and inspected scope on every assessment
  (PEX-REQ-041).
- [x] 2.3 Repairs: at most three, seven parts each, with relationship
  coverage and trust failures in full beside them (PEX-REQ-042).
- [x] 2.6 Recipe version 1, second half: the coach instructions, the
  five fixed reader tasks and the shape of `assessment.json`
  (`design.md`, "The recipe" and "The sessions").
- [x] 2.7 The coach's packet: pages as text, at most three captures, the
  check results and the earlier relationship lists; and the escalation
  session with its one question and one answer (PEX-REQ-050).
- [x] 2.4 A calibration set of candidates with known defects, and a
  record of what one coach finds on it. This settles part of U-5; it is
  not a requirement.
- [x] 2.5 Try design profile version 1
  (`docs/polaris-explanation/DESIGN-PROFILE.md`) on the calibration set
  and record where its anchors failed to separate candidates (U-4). A
  changed anchor is a new profile version.
  Tried; anchors did not separate (D1, D2, D5); v2 follows in
  syzygy-x0j4.5.2 part 3
  (`docs/evidence/syzygy-x0j4-5-2/calibration/CALIBRATION-RECORD.json`).
  Version 2 (part 3) separates D1 and D2 on visual explanation. V2-D5
  did not hold: the navigation cap caps D5, and caps A1 too, at an
  evidence entry of the contents route; `[Inferred]` that stop is the
  shell's, not the case's. V2-D3 did not hold: D3 scores as A1 on
  information structure
  (`docs/evidence/syzygy-x0j4-5-2/calibration-v2/V2-TRIAL-RECORD.json`).
  Version 2 ships with both. Its navigation cap fires on the shell's own
  evidence stops, which syzygy-x0j4.24 moved to the end of the route but
  left on it, so a candidate with two or more references has a capped
  stop its author cannot repair. Version 3 (syzygy-x0j4.26) must decide
  both. Version 3 (0.2.4) names the navigation cap's stops, the opening
  and the journey's steps, and adds an information-structure cap for a
  lost condition. Tried on six of the same cases, as calibration and
  never confirmation: V3-D5 holds (D5 capped, A1 not), and D1 and D2
  still separate. V3-D3 does not: the new cap caps D3 at its planted
  step 3, but caps every case, A1 and A2 included, at an unplanted lost
  condition all the cases share in step 1
  (`docs/evidence/syzygy-x0j4-26/V3-TRIAL-RECORD.json`).
  Version 4 (0.2.8, syzygy-x0j4.34) bounds that cap by a statement's
  cited lines and counts a condition in any other block, the next block
  of the same step included, as missing. Tried on corrected cases that
  keep their conditions, two runs each, as calibration: V4-D3c holds
  (D3c 2 and 2, the adequate cases 3 in every run), and a branch outside
  the cited lines does not cap (Bout). V4-Bsib does not hold: a
  condition told only in the next block was not capped in either run
  (`docs/evidence/syzygy-x0j4-34/V4-TRIAL-RECORD.json`).
  syzygy-x0j4.38 (0.2.9) ran version 4's own bytes on the uncorrected
  A1, which was capped at 2 in both runs at the step 1 branches the
  cases had shared, and tried a version 5 that told the coach to list
  every branch of a statement's cited lines: it capped every planted
  condition, one in the next block included, and the adequate case too,
  in both runs, so it was not adopted and the profile stays version 4
  (`docs/evidence/syzygy-x0j4-38/V5-TRIAL-RECORD.json`).
  Version 6 (0.2.12, syzygy-x0j4.39, recipe version 12, A-478) replaces
  version 5's branch inventory with the widening question as a filter and
  adds narrow-citation guidance to `author.md` and `repair.md`. Tried on
  six fresh cases across `pallets/markupsafe` and `sindresorhus/p-limit`,
  two Sonnet 5.5 runs each on proven Claude Code `2.1.341`, all eight
  substantive criteria held (4/4 adequate uncapped with zero qualification
  trust failures, 4/4 lost-condition capped with reason, 3/4 sibling-block
  capped across both subjects with `ms-sibling-block` 1/2 and
  `pl-sibling-block` 2/2, 0 figure reference failures; two pre-registered
  host-incapacity items did not hold solely because 36/36 real sandboxed
  Chromium-1255 captures succeeded under `/etc/apparmor.d/agy`), and
  version 6 stands (`docs/evidence/syzygy-x0j4-39/V6-TRIAL-RECORD.json`).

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

- [x] 3.1 The opening and the journey, with their checks (PEX-REQ-030,
  PEX-REQ-031). Publication runs both checks over the pages it will
  publish (`reader-contract.ts`, `publication.ts`); recipe version 6
  gives the markup (syzygy-x0j4.6.1, 0.2.5).
- [x] 3.2 Required relationships: the recorded list, the disposition of
  each, omitted edges with their gap statements (PEX-REQ-032). The
  dispositions (`relationships.ts`), the marked-edge check, the gap
  statement's placement, and a drawn relationship naming a figure the
  candidate holds (syzygy-x0j4.6.1, 0.2.5). The two-candidate run of
  PEX-REQ-040's second scenario runs through the loop (syzygy-x0j4.6.2,
  A-469).
- [x] 3.3 The loop's bounds and the budget fixed before the first send
  (PEX-REQ-050). A step starts only when its ceiling fits, and an overrun
  ends the run at once (`loop.ts`, A-468); at most two repair rounds of
  at most three repairs, and one escalation, asked on the way to a round
  (`rounds.ts`, `loop-step.ts`, A-469; syzygy-x0j4.6.2).
- [x] 3.4 Keeping the better candidate; the five stop reasons; the
  conditions for ready (PEX-REQ-051). The five stop reasons are chosen in
  one place, `decideStop` (A-468); the ordered comparison and the loop's
  end are decided in `rounds.ts` and recorded with their facts, and the
  kept candidate's site is the one published (A-469).
- [x] 3.5 The full run record: every attempt's usage, Unknown where
  unreported, coverage on totals (PEX-REQ-052). The totals per measure,
  the dollars apart and Inferred, and the spend (`loop.ts`, A-468).
- [x] 3.6 Record the hash of the evaluation protocol
  (`docs/polaris-explanation/EVALUATION.md`, protocol 1), then branch
  one initial draft into an unrepaired copy and a looped copy. Done by
  syzygy-x0j4.6.3 at `polaris-explanation` 0.2.12 (A-478, recipe v12,
  design profile v6, proven Claude Code `2.1.341` in `bubblewrap 0.11.1`):
  protocol 1 blob hash `2a7f5c78b95e447a26dbeb1b0caafc3d93b21c88` frozen
  before any run (`docs/evidence/syzygy-x0j4/m3c/plan-2026-12-10.json`,
  commit `0565a12848667103c7292f098e912753e7895408`), then two independent
  first drafts on `psf/requests@76dfda3dbbe33933fa68700320ad889a3b97aa6a`
  each branched into byte-identical Unrepaired and Looped copies
  (`docs/evidence/syzygy-x0j4/m3c/m3c-evidence-2026-12-10.json`). Pair 1
  Looped (strace-captured) published a 0-trust-failure site (772 checks,
  3/3 Chromium-1255 captures) and stopped *recipe defect* after `coach-1`
  hit `turn-limit` (15 turns, 0 repair rounds); Pair 2 Looped published
  visible `unlisted-construct` refusal notices (`style.css`
  `background-color: transparent`), ran 1 repair round that closed 0
  defects, kept draft 1, and stopped *plateau*. The loop did not help on
  either pair; no reader-comprehension claim is made here (milestone 4).
  Conditions A, B and C of "What '0.2.0 achieved' means" below all hold.

**Acceptance, milestone 3.** AC-1 to AC-11 for PEX-REQ-030 to 032, 050,
051 and the full PEX-REQ-052. Beyond them: the keep rule and the
stop-reason table are each tested as a literal table of cases, one row
per branch of the ordered comparison and one per stop reason, with a
case in which two rows apply and the earlier one is recorded
(CC-TEST-5); every budget path is tested with usage reported, usage
missing and usage over the ceiling (CC-PROV-5, CC-TEST-6); a stalled
and an expired attempt each end their step, charged and not tried again
(PEX-REQ-050); a run killed between steps leaves a record that reads as
incomplete, with no stop reason (PEX-REQ-052, CC-OBS-4).

## 4. Reader confirmation

- [x] 4.1 Run the frozen protocol's held-out reader tasks on both copies
  and record the result, including cost per usable artifact with failed
  attempts counted. No requirement is implemented here (NG-1); U-2, U-3
  and U-5 are what it informs. Done by syzygy-x0j4.7 under frozen
  evaluation protocol 1 (`2a7f5c78b95e447a26dbeb1b0caafc3d93b21c88`;
  pre-run freeze `docs/evidence/syzygy-x0j4/m4/m4-plan-and-key-2026-12-10.json`,
  commit `f15b4689c`; result record
  `docs/evidence/syzygy-x0j4/m4/m4-evidence-2026-12-10.json`): blind
  source-derived 6-task set (`T1`–`T6`) on `psf/requests@76dfda3d`, 54
  isolated `claude-sonnet-5-5` reader sessions (6 `no-artifact` + 24
  `site-only` + 24 `site-with-source-links`) across 2 baseline runs
  (`run-c`, `run-d`) and 2 M3-C pairs (`pair-1` published, `pair-2`
  refused; authored candidates byte-identical between Unrepaired and
  Looped), graded by 2 independent blind passes (108 `[Inferred]` grades;
  `52/54` = `96.3%` exact agreement; human/owner reading `[Unknown]`).
  `no-artifact` passed `T2` and `T3` (flagged weak evidence); on the 4
  non-weak tasks (`T1`, `T4`, `T5`, `T6`), M3-C Pair 1 matched baseline on
  `site-only` (`2/4` strict both-pass, beating both baselines on `T4` and
  `T5`, vs `1/4` `run-c` and `2/4` `run-d`) and scored `3/4` on
  `site-with-source-links` (`3/3` on admitted tasks `T4`–`T6`, missing
  only SEC-5-withheld `T1`, vs `4/4` on both baselines), while Pair 2
  scored `0/4` (`0/6`) and is disqualified (all 5 authored pages refused).
  Cost per usable artifact (`[Inferred]` USD, all requests and failed
  attempts counted): Baseline `$7.96` (`2/2` usable; `$15.92` at `1/2`
  under strict bare-basename sensitivity; `claude-fable-5-2`, no SEC-5
  screening); Unrepaired `$9.80` (`1/2` usable, `0/2` ready -> cost per
  ready undefined); Looped `$12.30` (`1/2` usable, `0/2` ready -> cost per
  ready undefined; `+$2.50` extra over Unrepaired for `0` defects closed).
  Provisional decision: prefer Unrepaired operationally over the unfixed
  v12 loop, stop adding requirements, and keep U-2/U-3 open pending
  post-fix pairs (`syzygy-x0j4.42`, `syzygy-x0j4.43`).
- [x] 4.2 Remove any addition that showed no reader benefit, by a
  specification change that retires its requirement in place. Decided by
  syzygy-x0j4.7 (`docs/evidence/syzygy-x0j4/m4/m4-evidence-2026-12-10.json`):
  `0` requirements retired in this pass (`polaris-explanation` 0.2.12 stays
  at 24 requirements / 39 scenarios and Recipe v12 `dea4d87f...` stays
  byte-identical for Milestone 5), because neither M3-C pair ran a
  functional coach/repair cycle (`syzygy-x0j4.42` coach turn limit on
  Pair 1; `syzygy-x0j4.43` omitted refusal construct detail on Pair 2),
  SEC-5 withholding of `sessions.py` (`T1`) is an owner-class boundary
  (`syzygy-08i9`), and no individual requirement was isolated as showing
  zero reader benefit.

**Acceptance, milestone 4.** No requirement is implemented here, so AC-1
to AC-9 do not apply. AC-11 applies to the protocol's result record,
which also names the protocol's frozen digest, both candidates, each
reader task and its outcome, and every failed attempt with its cost
(CC-TEST-2, CC-PROV-5). A result is reported with its sample size and
as Inferred where a model stood in for a reader (CC-OBS-2).

## 5. An unfamiliar repository and a source-change regeneration

- [x] 5.1 Run the unchanged recipe on a repository not studied before,
  and record what the checks and the coach found. Done by syzygy-x0j4.8
  at `polaris-explanation` 0.2.12 (A-478, A-479; pre-run freeze
  `docs/evidence/syzygy-x0j4/m5/plan-2026-12-10.json`, commit
  `329c5f97d`; result record
  `docs/evidence/syzygy-x0j4/m5/m5-evidence-2026-12-10.json`): unchanged
  shipped Recipe v12 (`dea4d87f...`, byte-identical to M3-C; 0 bytes
  changed under `packages/` or `apps/`) ran on unfamiliar Go radix-tree
  router `go-chi/chi` at `C1` (`v5.5.0`,
  `3a33ba578e0dd93444e0ff386cc26e665d92e31e`, 93 admitted / 16 excluded,
  default author's view, Chromium-1255 captures, strace-wrapped).
  `author-1` completed in 20 turns (5 HTML pages, 4 figures / 4 SVGs,
  120 resolving Go citations); publication passed all 554/554 mechanical
  checks (0 refused pages, 0 redactions, 0 trust failures) with 3/3
  offline captures and 0 `working-directory-check` findings; `coach-1`
  ended `turn-limit` at 15 turns (`settings.json` `maxTurns=15`,
  reproducing `syzygy-x0j4.42`), stopping *recipe defect* with kept
  candidate `8eecd2c5ef95...` unassessed (`$3.4638488` `[Inferred]` USD,
  60,302 output tokens).
- [x] 5.2 Regenerate at a new commit of a subject already explained: new
  lineage, no inherited assessment, no stale ready (PEX-REQ-053). The
  conformance test runs on a fixture subject with two commits
  (`pex-req-053.test.ts`, syzygy-x0j4.6.2; re-verified 4/4 twice offline
  at HEAD; retained mutant record
  `docs/evidence/syzygy-x0j4-6-2/mutants-2026-12-10-b2-review2.json`,
  58/58 killed, 0 survived, with Rule 10 note for `publication.ts`
  post-A-479). Done on the real unfamiliar subject by syzygy-x0j4.8 at
  `C2` (`7a71d40988a63728d8a700c0667325ed29fd3933`, 13 upstream commits
  after `C1`, modifying 10 admitted files including `tree.go` and 4
  middleware implementations and adding 3 admitted test files; 96
  admitted / 17 excluded; unchanged Recipe v12 `dea4d87f...`,
  strace-wrapped with `close`). `author-1` produced candidate 1
  (`e2cd7528572e...`, 4 refused pages / 6 trust failures on an unlisted
  attribute on `<g>`); with A-479 refusal diagnostics on `main`,
  `coach-1` completed in 10 turns (`valid: true`, 3 Go-chi required
  relationships, 1 qualification trust failure on Recoverer, 3 repairs)
  and `repair-1` repaired all 3 targeted pages into candidate 2
  (`42a68d056128...`, refused pages 4->1, trust failures 6->2, opening &
  journey passed, 150 resolving Go citations, 3/3 captures), after which
  `coach-2` hit `turn-limit` at 15 turns (`syzygy-x0j4.42`), so
  PEX-REQ-051 refused to keep unassessed candidate 2, kept candidate 1
  and stopped *plateau* (`$7.130404` `[Inferred]` USD, 133,528 output
  tokens, 0 `working-directory-check` findings). Cross-lineage sweep
  over all 67 files of C2's output confirmed 0 occurrences of C1's
  commit or candidate identity, 0 inherited assessments or checks, and
  no stale *ready*. On C2's strace (`close` traced), Chromium
  NetworkService's IPv6 probe to `2001:4860:4860::8888:443` was directly
  `[Observed]` as `socket(AF_INET6, SOCK_DGRAM)` -> `connect()` ->
  `close()` with 0 `sendto`/`sendmsg` bytes before close; session
  processes had 0 undeclared inet connects on both runs.
- [x] 5.3 Record whether any operator needed an explanation under
  version control (U-6) or declared intent read from a governed plane
  (U-1). The requirement count is at its ceiling, so O-33 and O-34 can
  arrive only by amending a requirement in place, or after one is
  retired or merged. Recorded by syzygy-x0j4.8
  (`docs/evidence/syzygy-x0j4/m5/m5-evidence-2026-12-10.json`): across
  milestones 1–5 no operator recorded a need for either U-6 (keeping
  explanations out of every repository under NG-13/Q-2 sufficed) or U-1
  (reading declared intent from admitted repository documentation under
  NG-12 sufficed); `polaris-explanation` 0.2.12 stays at its 24/24
  requirement ceiling (39/40 scenarios) with 0 requirements added or
  amended.

**Acceptance, milestone 5.** AC-1 to AC-11 for PEX-REQ-053. Beyond them:
the unfamiliar-repository run (5.1) changes no byte of the recipe, and
its record shows the recipe identity equal to the reference run's
(CC-TEST-2); the regeneration test asserts that the new lineage holds
no assessment and no stop reason from the old one (CC-TEST-6).

## What "0.2.0 achieved" means

Version 0.2.0 is called implemented when A, B and C below all hold at one
commit. Until then the status is "specified, not implemented", whatever
passes.

**The reference subject.** `psf/requests` at commit
`76dfda3dbbe33933fa68700320ad889a3b97aa6a`, in a clone the operator
supplies. It is the commit of the retained plain-session baseline
(`docs/evidence/syzygy-x0j4/baseline/`), so the run and the baseline
describe the same bytes. The run only reads the subject. The author session and
the coach are given the admitted set and nothing else (`design.md`, "The
sessions"), as for any subject.

| | Must hold | Decided by |
|---|---|---|
| A. The conformance suite | Every one of the 24 requirements has its conformance test passing on fixtures with stand-in sessions, and every falsifier a requirement lists is exercised by a mutation that makes that test fail (AC-1 to AC-9). PEX-REQ-053 is shown on a fixture subject with two commits, a fixture candidate and a stand-in coach at each | The suite's result at the commit, and the mutation record |
| B. One real run | One run of the built command on the reference subject, with a real author session and a real coach on a declared provider, ends with exactly one recorded stop reason, a published site and a complete run record. On that run the checker's own reading of the site, the run record and the boundary capture finds no falsifier of any of the 24 requirements | The run's output directory, read by the checker |
| C. Evidence retained | The suite's result, the mutation record and the output directory of the run in B are retained under `docs/evidence/syzygy-x0j4/`, in a record that names the commit, the subject and its pin, the recipe identity and the record's printed digest | The files, at the commit |

How B is read:

- **Any of the five stop reasons counts.** A run that stops *plateau*,
  *budget exhausted* or *recipe defect* with a published site still
  meets B. "Achieved" says the procedure was bounded, recorded and
  honest on a real subject. It does not say the candidate was *ready*,
  and the evidence record states the stop reason first.
- **A published site is required.** A run that stops before any candidate
  is published (for example *evidence or access blocked* at
  preparation) does not meet B. It is kept in the evidence record as an
  attempt, with its cost, and B is tried again.
- **B does not exercise every requirement, and does not have to.** The
  planted cases (a secret, an undeclared destination, a refused
  construct, an overrun) are A's. For B the evidence record lists, per
  requirement, *no falsifier observed* or *not exercised on this run*
  with the reason. Neither is written as "passed"; A is where a
  requirement passes.
- **The baseline is recorded beside it.** The evidence record names the
  baseline artifact at the same pin and its counted usage next to the
  run's, as an observation. It is not a pass condition.

Not part of "achieved": milestone 4's reader result, milestone 5's
unfamiliar repository, any cost target, and any score. They inform
U-2 to U-5 and the next version.
