# Semantic delta 0.2.9 — U-4 after the separating arm and a version 5 not adopted

**Artifact(s):**         `openspec/changes/polaris-explanation-rewrite/specs/polaris-explanation/spec.md`
**Stable IDs affected:**  Unknown U-4. No requirement, scenario, reader note or other identifier.
**Change class:**         Normative, conservatively, as 0.2.8 was (`SEMANTIC-DELTA-0.2.8.md`): no obligation moves and the "Design profile" note is unchanged, but what an open question records as known changes. The class is a reviewable claim.
**Author:**               an agent session (Claude Opus 5.5, sprint worker), for syzygy-x0j4.38
**Date:**                 2026-12-09

Adopted by agent adoption A-474 (`.syzygy/governance/decisions/AGENT-ADOPTIONS.md`), with the tag
`polaris-explanation-v0.2.9` on the merge commit on main. Predecessor: 0.2.8, adopted by A-472, tag
`polaris-explanation-v0.2.8`. A-473 (syzygy-x0j4.37, recipe version 9) changed no specification text.

## Current meaning

U-4, at 0.2.8, quoted in `SEMANTIC-DELTA-0.2.8.md`, "Proposed meaning". The sentences this delta replaces:

> [...]; the trial does not establish it, because version 4 changed both the cases and the cap's wording and no arm separates the two. Its sibling-block rule did not move the coach: a condition told only in the next block of the same step was not capped in either run, so this coach may leave a step-1 omission of that kind uncapped whatever the cases correct. No run of an adequate case filed a qualification trust failure, where five of six version 3 runs had. Every trial so far is calibration on those cases, never confirmation

and its route column's tail:

> [...] and `docs/evidence/syzygy-x0j4-34/V4-TRIAL-RECORD.json`; an arm that separates the corrected cases from the reworded cap, and whether the sibling-block rule is kept, reworded or dropped, need a further profile version and its trial (syzygy-x0j4.38), and milestone 3's confirmation needs fresh cases; a changed profile is a new version and a new recipe identity

## Proposed meaning

U-4, at 0.2.9: every sentence before the replaced text is kept word for word. The replaced text reads:

> [...]; version 4's trial alone did not establish it, because version 4 changed both the cases and the cap's wording. A separating arm on version 4's own bytes capped the uncorrected case at 2 in both runs, each run naming the step 1 branches the cases had shared, so version 4's coach does cap that omission, and, `[Inferred]`, the adequate cases' 3s are consistent with their corrections rather than with a coach that fires less. Its sibling-block rule did not move the coach: a condition told only in another block of the same step was not capped in either run. No run of an adequate case filed a qualification trust failure, where five of six version 3 runs had. A version 5, which kept that rule and told the coach to list every branch of a statement's cited lines and look for each in the statement's block, was tried on the same cases with every figure edge marked, two runs each, and not adopted: it capped every planted condition in every run, one told only in the next block included, whether an error branch or not, and it also capped the adequate case in both runs, at three statements: one whose condition is told only in the previous block, which the hand check had exempted; one that names its condition but not the error it raises; and one narrower than its lines; so no separation held. `[Inferred]` The first of those caps is version 4's own sibling-block rule applied as written, and the same block stood in version 4's adequate case, which version 4 scored 3, so version 4's separation may partly owe to its coach not applying its own rule. The design profile stays version 4. Every trial so far is calibration on cases of the subject milestone 3 measures, never confirmation

Its route column's tail reads:

> [...], `docs/evidence/syzygy-x0j4-34/V4-TRIAL-RECORD.json` and `docs/evidence/syzygy-x0j4-38/V5-TRIAL-RECORD.json` (the separating arm and version 5); a profile that caps a condition told only in the next block without capping a statement narrower than its lines, and adequate cases that keep each condition in the statement's own block, need a further version and its trial, on cases not written from this subject, and a visual score on a real capture waits on syzygy-iqx2 (no capture can be made on the development host); milestone 3's confirmation needs fresh cases; a changed profile is a new version and a new recipe identity

Three changes of substance, each from `docs/evidence/syzygy-x0j4-38/V5-TRIAL-RECORD.json` and its `reading.json`:

- **The confound is answered for one arm.** 0.2.8 said no arm separates the corrected cases from the reworded cap. The
  separating arm ran version 4's own bytes (10843e098, recipe version 8) on A1m, the milestone 2 case A1 uncorrected,
  with only the journey part marks added. It was capped at 2 in both runs, each why naming step 1's first block and
  both branches its cited lines hold (the pre-registered *sharedOmission* reading, by score and by reason). Version 3's
  bytes were not run on the corrected cases, so U-4 does not say version 3's cap reached no further.
- **The sibling-block sentence is narrowed.** 0.2.8 said "the next block of the same step"; version 4's Bsib told the
  condition two blocks later. It now says "another block of the same step". Its clause "so this coach may leave a
  step-1 omission of that kind uncapped whatever the cases correct" is dropped: the separating arm shows version 4's
  coach capping a step 1 omission when the block states neither branch.
- **Version 5 is recorded as tried and not adopted.** It kept the sibling-block rule and added a procedure: list every
  branch of the cited lines, an error branch included, and look for each in the statement's own block. Every run of
  the three planted cases (D3e, Bsib-e, D3sib) was capped naming the planted branch. [Inferred] So the rule as worded
  is one the coach applies: a conclusion from the expect-side reading recorded beside the pre-registered one after the
  runs, on a coach that also capped the control, not from the pre-registered reading, which reads whole items and says
  "neither". Both runs of the adequate A1e were capped too (and Bout-e once), so none of the three separations held,
  and its verdict rule (expected-v5.json) says version 5 does not stand. A1e's three capped statements are not alike:
  the hand check calls one narrower than its lines (utils.py L586-L591), exempted one because its condition is told in
  the previous block (step 3's second block), and called one a block whose condition is present, the error it raises
  unstated (step 1's first). Two readings, neither measured:
  - [Inferred] The inventory turned "reads wider than its cited lines" into "names every branch of its cited range".
    It fits A1e's second run.
  - [Inferred] A1e's first run applied version 4's own sibling-block rule as written: step 3's second block, read
    alone, says the encoding stays None, which its lines make false when one was set, and its condition is told only
    in the block before. The same block is byte-identical in version 4's A1c, which version 4 scored 3 in both runs, so
    version 4's separation may partly owe to its coach not applying its own rule (the #1240 review, S1;
    `reading.json`'s dated notes). Then A1e is not adequate under the rule recipe version 10 ships.

## What the profile and the recipe change (working guidance, named here for the reader)

Nothing in the profile. `docs/polaris-explanation/DESIGN-PROFILE.md` and `packages/polaris-explanation/recipe/profile.json`
are version 4's bytes, as at 0.2.8. Version 5's bytes were trialed at `d9e702e82904b15f870d4c9a12069feb74203a3c` and
stay there and in the trial record's digests; they are not on main.

Recipe version 10 (over A-473's version 9) changes no anchor:

- `coach.md`'s account of a layout capture names `markedFigure` (an HTML element carrying `data-pex-figure`, within
  which an `svg` is a figure's drawing; added to the capture by the #1236 review's N1, not named to a coach since) and
  `leftOut` (written when a view holds more visible entries than a capture keeps). A row in
  `layout-capture.test.ts` pins that the account names every member a capture or its entries carry. Its cap bullet is
  version 4's words.
- `constructs.json`'s note names the title and aria refusals recipe version 9 made (#1237), which its note did not.
- Every instruction heading says recipe version 10.

What a coach reads under the shipped recipe was not trialed as a whole by either arm. A coach is handed `coach.md`,
`reader-tasks.md` and `conventions.md` (`COACH_RECIPE_FILES` in `packages/polaris-explanation/src/coach.ts`) and the
pinned profile; `constructs.json`, `author.md`, `repair.md`, `settings.json` and `profile.json` do not reach it.
`docs/evidence/syzygy-x0j4-38/recipe-bytes.json` holds every file's sha256 at each trial's commit and at the shipped
one, written by `tools/compare_recipe_bytes.py` from git:

- Against the separating arm and version 4's own trial (recipe version 8, identical bytes): the profile is the same;
  three coach-facing files differ. `coach.md` gains the capture account's `markedFigure` and `leftOut` lines;
  `conventions.md` gains recipe version 9's title and aria refusal paragraph (#1237); all three headings say version 10.
- Against version 5's trial (recipe version 10 as trialed): `reader-tasks.md` is the same; the profile and `coach.md`'s
  cap bullet are version 4's, not version 5's, and `conventions.md` carries #1237's paragraph, which the trialed one did
  not.

Neither difference against version 4's trial touches the cap or the sibling-block rule the arms measured; that they move
no coach's score is [Inferred], not measured. Nothing shipped claims a trial.

## Behaviour changes beside the specification (implementation, adopted in the same row)

**The route stop of a drawing outside a marked figure.** Publication made such a drawing a stop of the reading route
at its failed text-equivalent check's mark, `pages/<name>#pex-check-<k>`, which it places after the drawing, so a
view scrolled to the stop had the drawing above it: the class #1236 fixed for text equivalents (the #1236 review's S1
carry). The stop is now `pages/<name>#pex-drawing-<n>`, an anchor the shell places before the drawing; the failed
marks and the subjects the run record names stay after it, unchanged. `pex-drawing-` is under the shell's reserved
`pex-` prefix, which admission already refuses in authored ids. Rows: `publication.test.ts`; rule-6 record
`docs/evidence/syzygy-x0j4-38/mutants.json`.

## What explicitly does NOT change

- Every requirement, scenario, oracle and falsifier; every reader note, the "Design profile" note among them (version
  4); the counts (24 requirements, 40 scenarios at most).
- Every other Unknown, non-goal and open question.
- The run record's format. Each trial run's build is bound by the trial's harness (`tools/coach_run_v5.sh`, a
  `binding.json` per run: the checkout's commit, a clean flag, a digest over the built dist), not by
  `polaris-explanation/run-record/1`: the command cannot name its own commit at run time without a build stamp.
- Capture. The command keeps Chrome's sandbox on, so on the development host every capture is Unknown with that
  reason (syzygy-iqx2, an owner decision). The trial named the browser, so its runs record the true reason.

## Warrant

VIS-4 as amended by D10 (a specification version is an agent adoption) and CC-SPEC-10. U-4's route at 0.2.8: "an arm
that separates the corrected cases from the reworded cap, and whether the sibling-block rule is kept, reworded or
dropped, need a further profile version and its trial (syzygy-x0j4.38)". The pre-registered verdict rule
(`docs/evidence/syzygy-x0j4-38/expected-v5.json`, verdict): version 5 stands only when every item holds.

## Evidence or decision basis

- `docs/evidence/syzygy-x0j4-38/V5-TRIAL-RECORD.json`, rebuilt byte for byte by `tools/make_v5_trial_record.py` from
  the retained runs: the separating arm's reading by score *sharedOmission* (A1m 2 and 2); held V5-A1e-nav,
  V5-edges-marked, V5-visual-unobserved, V5-captures-unknown; not held V5-D3e, V5-Bsib-e and V5-D3sib (each on its
  against side; each expect side held), V5-A1e-info (2 and 2), V5-Bout-e-info (unstable, 3 then 2) and
  V5-no-qualification. Twelve Sonnet 5.5 coach runs, all valid, 8 or 9 turns each; reported cost 4.76 US dollars
  (Inferred).
- `docs/evidence/syzygy-x0j4-38/expected-v5.json`, committed at `d9e702e82904b15f870d4c9a12069feb74203a3c` and pushed at
  2026-12-09T09:58:50Z, before the first session at 09:59:03Z; with the cases (`tools/make_cases_v5.py`), the hand check
  (`hand-check.json`, `tools/hand_check_v5.py`) and the session script.
- `docs/evidence/syzygy-x0j4-38/reading.json`: the calibrating session's reading (Inferred).
- `docs/evidence/syzygy-x0j4-38/mutants.json`: rule-6, the stray drawing's stop and the capture account, 6 of 6
  killed.

All are tracked in this repository.

## Terms introduced / retired

None.

## Downstream impact

**Method.** Two sweeps over the paths tracked in this change's worktree after it merged `main` at
`e6421e70b`, 12,770 paths less this file, read with this change's edits, for the literals `U-4`,
`polaris-explanation 0.2.8`, `` `polaris-explanation` 0.2.8 ``, `version 0.2.8`, `recipe version 8`, `recipe version 9`,
`A-472`, `A-473`, `design profile version` and `DESIGN-PROFILE` (case-sensitive, fixed strings): `git grep -l -I -F`,
58 files, and a Python read of each tracked file that decodes as UTF-8, testing `in`, 58 files. 34 are under
`docs/evidence/` or `docs/reviews/`: records of the version and recipe they ran at, history, not edited. The others:

| Dependent | Disposition |
|---|---|
| `spec.md` (U-4, the head banner) | Changed here |
| `GOVERNING-DEPENDENCIES.md` (spec digest) | Regenerated (`scripts/build_polaris_explanation_spec_dependencies.py`) |
| `CAPABILITY-COVERAGE.md`, `CONTRACT-COVERAGE.md` (version banners) | Name 0.2.9; no obligation or row changes |
| `design.md` (head; "Design bar" and "Design profile" rows) | Head names 0.2.9; the rows say version 4, still true |
| `tasks.md` (head; 2.5's note) | Name 0.2.9; 2.5 records the separating arm and version 5 |
| `FUNNEL-SUMMARY.md` | Its stale mark (0.2.1) already routes to U-4 for what stands; not edited |
| `AGENTS.md`, `PROJECT-STATUS.md` | Name 0.2.9 and A-474 |
| `AGENT-ADOPTIONS.md` | Row A-474; earlier rows are history |
| `docs/polaris-explanation/DESIGN-PROFILE.md`, `recipe/profile.json` | Version 4, unchanged from 0.2.8 |
| The recipe's instruction headings | Recipe version 10 (version 9 at A-473) |
| `coach-packet.test.ts` | Pins version 4 by digest, unchanged |
| `coach.test.ts`, `pex-req-005.test.ts`, `pex-req-041.test.ts`, `assessment.ts` | Name the profile file or the version that set a rule; still true, unchanged |
| `publication.test.ts` | Names recipe version 9 for the rule it set (A-473); still true, unchanged |
| `SEMANTIC-DELTA-0.2.1.md` to `SEMANTIC-DELTA-0.2.8.md` | Earlier versions' deltas; history, not edited. 0.2.8's "Migration" names this package's follow-ons, which this delta answers |

## Migration / supersession plan

Everything above lands in one change, the merge of the syzygy-x0j4.38 PR. 0.2.8 stays reachable at its tag. No
digest-bound artifact is touched. Follow-ons, for the lead to file: a profile version that keeps the cap's question
(does the block read alone say something its lines make false) without a branch inventory, tried on cases not written
from the milestone 3 subject; and the visual trial on real captures once syzygy-iqx2 is decided. Each trial item rests
on two runs per case.

## Review

**Required class:**  one independent review (CC-REV-4 as amended 2026-11-21), gating nothing.
**Reviewer:**        to be named on the PR.
**Verdict:**         pending.
