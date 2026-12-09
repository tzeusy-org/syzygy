# Semantic delta 0.2.8 — design profile version 4

**Artifact(s):**         `openspec/changes/polaris-explanation-rewrite/specs/polaris-explanation/spec.md`
**Stable IDs affected:**  the reader note "Design profile"; Unknown U-4. No requirement, scenario or other identifier.
**Change class:**         Normative, conservatively, as 0.2.1 and 0.2.4 were (`SEMANTIC-DELTA-0.2.4.md`): no requirement's obligation moves, and the note says no oracle reads the profile, but what the note states (which profile version the recipe carries) changes. The class is a reviewable claim.
**Author:**               an agent session (Claude Opus 5.5, sprint worker), for syzygy-x0j4.34
**Date:**                 2026-12-09

Adopted by agent adoption A-472 (`.syzygy/governance/decisions/AGENT-ADOPTIONS.md`), with the tag
`polaris-explanation-v0.2.8` on the merge commit on main. Predecessor: 0.2.7, adopted by A-467, tag
`polaris-explanation-v0.2.7`. None of 0.2.5, 0.2.6 or 0.2.7 changed the "Design profile" note or U-4: U-4's line is
byte for byte the same at the tags `polaris-explanation-v0.2.4` through `-v0.2.7` (one sha256 over the line at each),
where 0.2.4 (A-463) last changed them.

## Current meaning

The "Design profile" reader note, at 0.2.7 (as 0.2.4 left it):

> - **Design profile.** The recipe's design profile is version 3,
>   `docs/polaris-explanation/DESIGN-PROFILE.md`: [...]

U-4, at 0.2.7 (as 0.2.4 left it), quoted in full in `SEMANTIC-DELTA-0.2.4.md`, "Proposed meaning". Its last sentences:
"Two readings stand, and one trial on these cases cannot tell them apart: the cases share a real defect, or the cap
reaches too far (any omitted branch of a cited range caps the page). [...]" and, in its route column, "syzygy-x0j4.34
decides between the two readings of the information-structure cap".

## Proposed meaning

The "Design profile" reader note, at 0.2.8: the same sentence naming version 4. Its other sentences are unchanged.

U-4, at 0.2.8: its first two sentences, through version 2's trial, are kept word for word. Its third sentence, on version
3's trial, keeps its opening and has its tail reworded. At 0.2.7 it read:

> Version 3 names the navigation cap's stops (the opening and the journey's steps) and adds an information-structure cap for a lost condition; tried on six of the same cases, one run each, it separates the missing way on and keeps the two visual separations, but its new cap fires on every case: the cases share a journey step whose cited lines state a condition the step leaves out, so the planted lost condition is not separated.

At 0.2.8 it reads:

> Version 3 names the navigation cap's stops (the opening and the journey's steps) and adds an information-structure cap for a lost condition; tried on six of the same cases, one run each, it separates the missing way on and keeps the two visual separations, but its new cap fires on every case, at a journey step whose cited lines hold a condition all six leave out.

The rest of U-4's description, the two readings and the qualification sentence, is replaced by what version 4's trial
found, worded as consistent with one reading, not as settling it (the #1236 review's S1):

> Version 4 bounds that cap by the statement's cited lines and counts a condition in any other block, the next block of the same step included, as missing from the statement's. Tried on corrected cases that keep their conditions, two runs each, its cap separates the planted lost condition (2 in both runs, against 3 in every run of the three adequate cases) and does not fire on a branch outside a statement's cited lines. That is consistent with version 3's cap on every case having come from an omission the cases shared rather than from a cap that reaches too far, and the basis for that reading is version 3's own runs, five of six of which named the cited lines' `status_code == 0` branch as the lost condition, and a hand check finding no lost condition in the adequate cases under version 4's cap; the trial does not establish it, because version 4 changed both the cases and the cap's wording and no arm separates the two. Its sibling-block rule did not move the coach: a condition told only in the next block of the same step was not capped in either run, so this coach may leave a step-1 omission of that kind uncapped whatever the cases correct. No run of an adequate case filed a qualification trust failure, where five of six version 3 runs had. Every trial so far is calibration on those cases, never confirmation

Its route column reads:

> `docs/evidence/syzygy-x0j4-5-2/calibration/CALIBRATION-RECORD.json`, `docs/evidence/syzygy-x0j4-5-2/calibration-v2/V2-TRIAL-RECORD.json`, `docs/evidence/syzygy-x0j4-26/V3-TRIAL-RECORD.json` and `docs/evidence/syzygy-x0j4-34/V4-TRIAL-RECORD.json`; an arm that separates the corrected cases from the reworded cap, and whether the sibling-block rule is kept, reworded or dropped, need a further profile version and its trial (syzygy-x0j4.38), and milestone 3's confirmation needs fresh cases; a changed profile is a new version and a new recipe identity

The head banner names 0.2.8, A-472 and the tag, and says what 0.2.8 changes.

## What the profile itself changes (working guidance, named here for the reader)

`docs/polaris-explanation/DESIGN-PROFILE.md`, "What changed from version 3", states each change; in short:

- Information structure, the cap's reach: the cap reads only the statement's cited lines, so a branch outside them is
  left to explanation and useful depth; and a condition stated anywhere but the statement's own block (another block of
  the same step, even the next one, another step, a link's words, a heading, another page) is missing from it. That is
  the block PEX-REQ-034's per-block qualification and the coach's `qualification` trust failure read. An author meets
  the cap by writing the condition into the block, or by citing only the lines the block describes.
- The opening note sends a reader to U-4 for every trial's result, so it cannot go stale when a trial runs (version 3's
  named where its trial was to run).
- Version 3's note that the assessment intake did not check which capture a visual score rests on is retired: the
  intake now refuses a visual explanation score above 0 when no capture the scope names shows a figure (syzygy-x0j4.33,
  in the same change; PEX-REQ-041's validity rules, unchanged in wording).

`coach.md` carries the cap's reach and, aligned with the profile's visual explanation evidence, says that a capture of
the opening, or of a page with the figure out of view, does not show the figure, even when the scope names it. The
recipe's instruction headings say recipe version 8.

## Behaviour changes beside the profile (implementation, adopted in the same row)

**A behaviour change beside the profile: which drawing a capture shows.** Since the #1236 review (N1), a layout capture
marks an element carrying `data-pex-figure` (`markedFigure`, `apps/syzygy/src/explain/layout-capture.ts`), and the
intake counts an `svg` in a capture's view as a figure's drawing only within such an element (`holdsDrawing`,
`packages/polaris-explanation/src/coach.ts`). Before it, any `svg` in view counted, so a capture of the opening with a
drawing in view was taken as showing a figure, which `coach.md` and the profile say it does not. The trialed texts are
not edited: they already say "the figure's drawing", and no trial capture existed for either reading to rest on. A
coach is not told of the new `markedFigure` field in `coach.md`'s format list, which is trialed; naming it there is for
the next recipe version (syzygy-x0j4.38).

**A behaviour change beside the profile: where a figure is captured.**

`captureTargets` (`packages/polaris-explanation/src/coach.ts`) captured a figure that has a text equivalent at the text
equivalent's anchor, `pages/<name>#pex-text-<n>`, which sits below the drawing; at the capture viewport the drawing could
be out of view, and the intake rule above would then refuse a score above 0 resting on a sound figure's capture. The
coach step now captures that figure at the shell's figure anchor of the same number, `pages/<name>#pex-figure-<n>`, at
the figure's open, so the capture's view names the figure. A figure stop with no text equivalent was already captured
there. Rows: `coach.test.ts` (captureTargets) and `coach-packet.test.ts` (the step's capture request names
`#pex-figure-1`); rule-6 record `docs/evidence/syzygy-x0j4-34/mutants-capture-target.json`, 4 of 4 killed at
`4de7295d0`.

## What explicitly does NOT change

- Every requirement, scenario, oracle and falsifier; PEX-REQ-040's six dimensions; the counts (24 requirements, 40
  scenarios at most). PEX-REQ-041's text: syzygy-x0j4.33's intake rule is a reading of its "a dimension whose required
  evidence was not inspected" invalidity, tested by conformance rows, not a new clause.
- The note's other sentences: the profile is working guidance, read by no oracle; another profile version meets every
  requirement and changes the recipe identity.
- Every other Unknown, non-goal and open question.
- The sibling-block rule as trialed. V4-Bsib did not hold, and the pre-registration
  (`docs/evidence/syzygy-x0j4-34/expected-v4.json`) forbids changing the trialed bytes on this branch. Two readings
  stand (`reading.json`, V4-Bsib): the coach reads the raise told in the next block, a statement of its own, as told
  beside the first block's statement rather than lost from it; or it reads the first block's claim as not made wider by
  a branch that raises instead of reading. Two agreeing runs cannot tell them apart.
- The shell. The reading route still lists a figure with a text equivalent at its `#pex-text-N` stop; only the coach
  step's capture of that figure moves ("Behaviour changes beside the profile", above).
- Any trialed byte or trial result. The trial's sessions named no browser, so every capture outcome is unknown and
  neither the intake rule nor the capture target was exercised by real captures (`reading.json`, captures, which also
  corrects the pre-registration's "cannot be" to "was not"). The capture-target change ("Behaviour changes beside the profile", above) landed after the trial
  (`4de7295d0`) and touches no recipe file, so the recipe identity the runs name is unchanged.

## Warrant

VIS-4 as amended by D10 (a specification version is an agent adoption) and CC-SPEC-10. The note's own rule (a changed
anchor is a new profile version, `tasks.md` 2.5) and U-4's route at 0.2.7: "syzygy-x0j4.34 decides between the two
readings of the information-structure cap".

## Evidence or decision basis

- `docs/evidence/syzygy-x0j4-34/V4-TRIAL-RECORD.json`, rebuilt byte for byte by
  `docs/evidence/syzygy-x0j4-34/tools/make_v4_trial_record.py`: held V4-D3c, V4-A1c-info, V4-A2c-info, V4-Bout-info,
  V4-A1c-nav, V4-no-qualification and V4-scored-above-0; did not hold V4-Bsib (3 and 3) and V4-A-visual (unstable: A2c
  0 then null, both runs naming an unplanted edge of the A2 figure). Its expectations `expected-v4.json` were committed
  at `3f0c79e3ca005754afa83dcad950d3f1b5c3fb0c` and pushed before the first session; `reading.json` is the calibrating
  session's reading (Inferred). Ten Sonnet 5.5 coach runs, all valid, one recipe identity.
- `docs/evidence/syzygy-x0j4-34/hand-check.json`, from `tools/hand_check_v4.py`: every case's 21 opening and journey
  statements checked against version 4's cap before pre-registration; missing conditions A1c 0, A2c 0, Bout 0, D3c 1,
  Bsib 1.
- `docs/evidence/syzygy-x0j4-34/tools/make_cases_v4.py`: the five cases, built from A1 and A2 at
  `ff6b46806c0d47615afccd1f0fa2c756379d9b13` with each correction and planted defect named.
- Rule-6 records: `docs/evidence/syzygy-x0j4-34/mutants-profile-pin.json` (the version 4 pin, 3 of 3 killed at
  `3f0c79e3c`); `docs/evidence/syzygy-x0j4-33/mutants-2026-12-09.json` (the intake rule, 10 of 10 killed at
  `073026363`) and `docs/evidence/syzygy-x0j4-33/mutants-2026-12-09-r2.json` (the intake rule with the marked figure and
  the scope's position, 17 of 17 killed at `1a534d33938bdf26d114be2e69a4fc7717a855e8`, after the #1236 review's N1, N3
  and N4), and `docs/evidence/syzygy-x0j4-33/mutants-2026-12-09-r3.json` (the same 17, all killed at
  `1200cd7a1f59c7b7f28347569bf97c63f836770e`, which rewrote the marked-figure walk without a computed index for the core's
  purity guard); `docs/evidence/syzygy-x0j4-34/mutants-capture-target.json` (the capture target, 4 of 4 killed at
  `4de7295d0`).
- The basis for reading version 4's result as consistent with a shared omission: five of version 3's six runs named the
  cited lines' `status_code == 0` branch in their information-structure reasons
  (`docs/evidence/syzygy-x0j4-26/runs/`), and `hand-check.json` above. The trial itself cannot separate the corrected
  cases from the reworded cap; that arm is on syzygy-x0j4.38.
- `docs/evidence/syzygy-x0j4-26/` (version 3's trial and reading).

All are tracked in this repository.

## Terms introduced / retired

None.

## Downstream impact

**Method.** Two sweeps over the paths tracked in this change's worktree after it merged `main` at
`d278482afcba38e3695a5c2aa7f05efa976126c7`, 12,680 paths less this file, read with this change's edits, for the
literals `U-4`, `Design profile`, `DESIGN-PROFILE`, `design profile version`, `profile version`,
`polaris-explanation 0.2.7`, `` `polaris-explanation` 0.2.7 ``, `version 0.2.7`, `recipe version 7` and `A-467`
(case-sensitive, fixed strings): `git grep -l -I -F`, 82 files, and a Python read of each tracked file testing `in`, 83
files. The one difference is `docs/evidence/syzygy-bpyt-73/raw/proof-objects.tar.gz`, a binary that `-I` skips, whose
bytes match `U-4` by chance. 32 files match only `profile version`, each of RFC 0005's execution profiles, the archived
Polaris v1 or another capability (read path by path). The others are in the table.

| Dependent | Disposition |
|---|---|
| `spec.md` (the note, U-4, the head banner) | Changed here |
| `GOVERNING-DEPENDENCIES.md` (spec digest) | Regenerated (`scripts/build_polaris_explanation_spec_dependencies.py`) |
| `CAPABILITY-COVERAGE.md`, `CONTRACT-COVERAGE.md` (version banners) | Name 0.2.8; no obligation or row changes |
| `design.md` (head; "Design bar" and "Design profile" rows) | Name 0.2.8 and version 4 |
| `tasks.md` (head; 2.5's note) | Name 0.2.8; 2.5 records the version 4 trial |
| `FUNNEL-SUMMARY.md` | Its stale mark (0.2.1) already routes to U-4 for what stands; not edited |
| `AGENTS.md`, `PROJECT-STATUS.md` | Name 0.2.8 and A-472 |
| `AGENT-ADOPTIONS.md` | Row A-472; earlier rows are history |
| `docs/polaris-explanation/DESIGN-PROFILE.md`, `packages/polaris-explanation/recipe/profile.json`, `coach.md` | Version 4, and its pin |
| The recipe's instruction headings | Recipe version 8 (version 7 at 0.2.7, A-467) |
| `coach-packet.test.ts` | Pins version 4 by digest; carries syzygy-x0j4.33's intake rows |
| `coach.test.ts` | Tests the pin's reader with a fixture version, and `holdsDrawing`; names A-467 for 0.2.7's check results, still true |
| `pex-req-041.test.ts`, `assessment.ts`, `coach.ts` | Comments naming the version that set a rule (version 2 for the 0 without a capture, "version 3 on" for the figure's own capture); still true, unchanged |
| `SEMANTIC-DELTA-0.2.1.md` to `SEMANTIC-DELTA-0.2.7.md` | Earlier versions' deltas; history, not edited |
| Evidence under `docs/evidence/` (the M2-B calibration, versions 2 and 3's trials, x0j4.20 and x0j4.29's mutants, this trial) and `docs/reviews/` (0.2.0's review R2) | Records of the version and recipe they ran at; history, not edited |

## Migration / supersession plan

Everything above lands in one change, the merge of the syzygy-x0j4.34 PR. 0.2.7 stays reachable at its tag. No
digest-bound artifact is touched. Follow-ons, filed by the lead: whether the sibling-block rule is kept, reworded or
dropped (V4-Bsib), on cases whose figures mark their edges; and a trial whose sessions name a browser, so the intake rule
and the capture target meet real captures. Each trial item rests on two runs per case; that measures agreement between
two runs, not stability in general.

## Review

**Required class:**  one independent review (CC-REV-4 as amended 2026-11-21), gating nothing.
**Reviewer:**        to be named on the PR.
**Verdict:**         pending.
