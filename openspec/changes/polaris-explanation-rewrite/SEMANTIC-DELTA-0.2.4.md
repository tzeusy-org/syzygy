# Semantic delta 0.2.4 — design profile version 3

**Artifact(s):**         `openspec/changes/polaris-explanation-rewrite/specs/polaris-explanation/spec.md`
**Stable IDs affected:**  the reader note "Design profile"; Unknown U-4. No requirement, scenario or other identifier.
**Change class:**         Normative, conservatively, as 0.2.1 was (`SEMANTIC-DELTA-0.2.1.md`): no requirement's obligation moves, and the note says no oracle reads the profile, but what the note states (which profile version the recipe carries) changes. The class is a reviewable claim.
**Author:**               an agent session (Claude Opus 5.5, sprint worker), for syzygy-x0j4.26
**Date:**                 2026-12-09

Adopted by agent adoption A-463 (`.syzygy/governance/decisions/AGENT-ADOPTIONS.md`), with the tag
`polaris-explanation-v0.2.4` on the merge commit on main. Predecessor: 0.2.3, adopted by A-459, tag
`polaris-explanation-v0.2.3`. Neither 0.2.2 nor 0.2.3 changed the "Design profile" note or U-4: their text at 0.2.3 is
byte for byte their text at 0.2.1, where 0.2.1 (A-456) last changed them.

## Current meaning

The "Design profile" reader note, at 0.2.3 (as 0.2.1 left it):

> - **Design profile.** The recipe's design profile is version 2,
>   `docs/polaris-explanation/DESIGN-PROFILE.md`: [...]

U-4, at 0.2.3 (as 0.2.1 left it):

> | U-4 | Whether the design profile's anchors separate a good explanation from a poor one. Version 1, written from the owner's design bar, was tried on the calibration set of milestone 2 and did not separate three planted defects. Version 2 changed those anchors and was tried on five of the same cases: it separates two of them on visual explanation; it does not separate the planted information-structure defect, and its navigation cap also fires on the shell's own evidence stops, which an author cannot repair | `docs/evidence/syzygy-x0j4-5-2/calibration/CALIBRATION-RECORD.json` and `docs/evidence/syzygy-x0j4-5-2/calibration-v2/V2-TRIAL-RECORD.json`; version 3 (syzygy-x0j4.26) decides both; a changed profile is a new version and a new recipe identity |

## Proposed meaning

The "Design profile" reader note, at 0.2.4: the same sentence naming version 3. Its other sentences are unchanged.

U-4, at 0.2.4:

> | U-4 | Whether the design profile's anchors separate a good explanation from a poor one. Version 1, written from the owner's design bar, was tried on the calibration set of milestone 2 and did not separate three planted defects. Version 2 changed those anchors and was tried on five of the same cases: it separates two of them on visual explanation; it does not separate the planted information-structure defect, and its navigation cap also fires on the shell's own evidence stops, which an author cannot repair. Version 3 names the navigation cap's stops (the opening and the journey's steps) and adds an information-structure cap for a lost condition; tried on six of the same cases, one run each, it separates the missing way on and keeps the two visual separations, but its new cap fires on every case: the cases share a journey step whose cited lines state a condition the step leaves out, so the planted lost condition is not separated. Two readings stand, and one trial on these cases cannot tell them apart: the cases share a real defect, or the cap reaches too far (any omitted branch of a cited range caps the page). Five of the six coaches also filed that omission as a qualification trust failure, which by itself keeps a candidate from *ready within inspected scope* (PEX-REQ-051). Every trial so far is calibration on those cases, never confirmation | `docs/evidence/syzygy-x0j4-5-2/calibration/CALIBRATION-RECORD.json`, `docs/evidence/syzygy-x0j4-5-2/calibration-v2/V2-TRIAL-RECORD.json` and `docs/evidence/syzygy-x0j4-26/V3-TRIAL-RECORD.json`; syzygy-x0j4.34 decides between the two readings of the information-structure cap; a changed profile is a new version and a new recipe identity |

The head banner names 0.2.4, A-463 and the tag, and says what 0.2.4 changes.

## What the profile itself changes (working guidance, named here for the reader)

`docs/polaris-explanation/DESIGN-PROFILE.md`, "What changed from version 2", states each change; in short:

- Information structure: at most 2 when a statement in the opening or a journey step, outside a figure, reads in its own
  block as wider than its cited lines, its limiting condition missing there or standing elsewhere. A figure's text
  equivalent and an Unknown placed elsewhere are left to visual explanation and to explanation.
- Navigation: the cap's stops are the opening and the journey's steps. The figures, text equivalents and the shell's
  evidence entries the contents also lists are not stops for it. No shell change: linking each evidence entry on to the
  next would give a reader a chain of lookups, not a route.
- Visual explanation: the 2 anchor reads "at least one required relationship is drawn" (version 2's "main
  relationship" was undefined: the relationship list has no order), and only a capture of the figure's own view supports
  a score above 0. The assessment intake does not yet check which capture shows a figure.
- The opening note says what version 2's trial found (`DESIGN-PROFILE.md` line 20 at 0.2.1 still read as if it were
  pending).

`coach.md` carries the two caps' stops and statement scope and the capture rule.

## What explicitly does NOT change

- Every requirement, scenario, oracle and falsifier; PEX-REQ-040's six dimensions; the counts (24 requirements, 40
  scenarios at most).
- The note's other sentences: the profile is working guidance, read by no oracle; another profile version meets every
  requirement and changes the recipe identity.
- Every other Unknown, non-goal and open question.
- The shell: the contents' primary reading route still lists the figures, text equivalents and evidence routes
  (`conventions.md`, "The reading route"); only the profile's navigation cap reads a narrower sequence.
- The information-structure cap as trialed. V3-D3 did not hold, and the pre-registration
  (`docs/evidence/syzygy-x0j4-26/expected-v3.json`) forbids changing the trialed bytes on this branch. Two readings of
  why stand, as `reading.json` gives them: the calibration cases share a real lost condition in one journey step (the
  cited lines' `status_code == 0` branch, `[Observed]` in the source at `76dfda3`), or the cap reaches too far, since
  any omitted branch of a cited range, however rare, caps the page. One trial on cases that share the omission cannot
  tell them apart; syzygy-x0j4.34 decides. Five of the six runs also filed that omission as a `qualification` trust
  failure, which under PEX-REQ-051 ("no trust failure known anywhere in the candidate") keeps a candidate from *ready
  within inspected scope* whatever the cap does.

## Warrant

VIS-4 as amended by D10 (a specification version is an agent adoption) and CC-SPEC-10. The note's own rule (a changed
anchor is a new profile version, `tasks.md` 2.5) and U-4's route: version 2's trial left V2-D3 and V2-D5 open and named
version 3 to decide them (`SEMANTIC-DELTA-0.2.1.md`, "Migration / supersession plan").

## Evidence or decision basis

- `docs/evidence/syzygy-x0j4-26/V3-TRIAL-RECORD.json`, rebuilt byte for byte by
  `docs/evidence/syzygy-x0j4-26/tools/make_v3_trial_record.py`: held V3-D5, V3-D1, V3-D2, V3-A1-nav, V3-A1-visual and
  V3-scored-above-0; did not hold V3-D3, V3-A1-info and V3-A2. Its expectations `expected-v3.json` were committed and
  pushed at `a4f6bbc92011b6026d9a1e3708b6d68066e5fe6f` before the first session; `reading.json` is the calibrating
  session's reading (Inferred).
- `docs/evidence/syzygy-x0j4-5-2/calibration-v2/` (version 2's trial and reading).
- syzygy-x0j4.26's description and comments (the review of #1222, N1 and N2; #1222's S1 correction; #1225's limits).

All but the bead comments are tracked in this repository.

## Terms introduced / retired

None.

## Downstream impact

**Method.** Two sweeps over the paths tracked in this change's worktree after it merged `main` at
`f85234fb600b72424aabaa89c236dbeb8ffd04f6` (0.2.3), 12,518 paths less this file, read with this change's edits, for the
literals `U-4`, `Design profile`, `DESIGN-PROFILE`, `design profile version`, `profile version`,
`polaris-explanation 0.2.3`, `` `polaris-explanation` 0.2.3 ``, `version 0.2.3`, `recipe version 4` and `A-459`
(case-sensitive, fixed strings): `git grep -l -I -F`, and a Python read of each tracked file testing `in`. They agree,
67 files. 32 match only `profile version`, each of RFC 0005's execution profiles, the archived Polaris v1 or another
capability (read path by path). The other 35 are in the table. (The first sweep, before the merge, used 0.2.1's
literals and found 65 files, 45 of them in this table's rows; the dispositions did not change.)

| Dependent | Disposition |
|---|---|
| `spec.md` (the note, U-4, the head banner) | Changed here |
| `GOVERNING-DEPENDENCIES.md` (spec digest) | Regenerated (`scripts/build_polaris_explanation_spec_dependencies.py`) |
| `CAPABILITY-COVERAGE.md`, `CONTRACT-COVERAGE.md` (version banners) | Name 0.2.4; no obligation or row changes |
| `design.md` (head; "Design bar" and "Design profile" rows) | Name 0.2.4 and version 3 |
| `tasks.md` (head; 2.5's note) | Name 0.2.4; 2.5 records the version 3 trial |
| `FUNNEL-SUMMARY.md` | Its stale mark (0.2.1) already routes to U-4 for what stands; not edited |
| `AGENTS.md`, `PROJECT-STATUS.md` | Name 0.2.4 and A-463 |
| `AGENT-ADOPTIONS.md` | Row A-463; earlier rows are history |
| `docs/polaris-explanation/DESIGN-PROFILE.md`, `packages/polaris-explanation/recipe/profile.json`, `coach.md` | Version 3, and its pin |
| The recipe's five instruction headings | Recipe version 5 (version 4 at 0.2.2, A-458) |
| `coach-packet.test.ts` | Pins version 3 by digest (rule-6 record `docs/evidence/syzygy-x0j4-26/mutants-profile-pin.json`) |
| `coach.test.ts` | Tests the pin's reader with a fixture version; unchanged |
| `pex-req-041.test.ts` | A comment naming version 2 as the version that let a 0 stand without a capture; still true, unchanged |
| `SEMANTIC-DELTA-0.2.1.md`, `SEMANTIC-DELTA-0.2.3.md` | Earlier versions' deltas; history, not edited |
| Evidence under `docs/evidence/` (the M2-B calibration and its evidence record, version 2's trial, x0j4.29's intake rule, this trial) and `docs/reviews/` (0.2.0's review R2) | Records of the version and recipe they ran at; history, not edited |

## Migration / supersession plan

Everything above lands in one change, the merge of the syzygy-x0j4.26 PR. 0.2.1 stays reachable at its tag. No
digest-bound artifact is touched. Two follow-ons are filed: the assessment intake does not check that a capture the scope
names shows a figure (syzygy-x0j4.33), and whether the information-structure cap separates a planted lost condition from
an adequate page, or reaches too far, needs cases that do not share the step 1 lost condition (syzygy-x0j4.34).
Every trial item rests on one run per case; nothing here measures stability.

## Review

**Required class:**  one independent review (CC-REV-4 as amended 2026-11-21), gating nothing.
**Reviewer:**        to be named on the PR.
**Verdict:**         pending.
