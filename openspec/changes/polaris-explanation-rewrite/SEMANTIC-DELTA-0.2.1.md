# Semantic delta 0.2.1 — design profile version 2

**Artifact(s):**         `openspec/changes/polaris-explanation-rewrite/specs/polaris-explanation/spec.md`
**Stable IDs affected:**  the reader note "Design profile"; Unknown U-4. No requirement, scenario or other identifier.
**Change class:**         Normative, conservatively. No requirement's obligation moves: the note itself says no oracle reads the profile and "a run under another profile version meets every requirement". But the note is binding on how the file is read, and what it states (which profile version the recipe carries) changes, so neither Editorial (no meaning changes) nor Clarifying (the statement made harder to misread) fits. The class is a reviewable claim (rule 1 of the template's classes).
**Author:**               worker-m1c (agent session), for syzygy-x0j4.5.2 part 3
**Date:**                 2026-12-09

Adopted by agent adoption A-456 (`.syzygy/governance/decisions/AGENT-ADOPTIONS.md`), with the tag
`polaris-explanation-v0.2.1` on the merge commit on main. Predecessor: 0.2.0, adopted by A-444, tag
`polaris-explanation-v0.2.0`.

## Current meaning

The "Design profile" reader note, at 0.2.0:

> - **Design profile.** The recipe's design profile is version 1,
>   `docs/polaris-explanation/DESIGN-PROFILE.md`: for each of the six
>   dimensions of PEX-REQ-040, what a score of 0, 2 and 4 looks like and
>   what a coach has to have inspected to give one. It is working guidance
>   for the author and the coach. It is not a requirement, and no oracle
>   in this file reads it: a run under another profile version meets every
>   requirement, and its recipe identity differs.

U-4, at 0.2.0:

> | U-4 | Whether the design profile's anchors separate a good explanation from a poor one. Version 1 is written from the owner's design bar and has been tried on no candidate | The calibration set of milestone 2 in `tasks.md`; a changed profile is a new version and a new recipe identity |

## Proposed meaning

The "Design profile" reader note, at 0.2.1:

> - **Design profile.** The recipe's design profile is version 2,
>   `docs/polaris-explanation/DESIGN-PROFILE.md`: for each of the six
>   dimensions of PEX-REQ-040, what a score of 0, 2 and 4 looks like and
>   what a coach has to have inspected to give one. It is working guidance
>   for the author and the coach. It is not a requirement, and no oracle
>   in this file reads it: a run under another profile version meets every
>   requirement, and its recipe identity differs.

U-4, at 0.2.1:

> | U-4 | Whether the design profile's anchors separate a good explanation from a poor one. Version 1, written from the owner's design bar, was tried on the calibration set of milestone 2 and did not separate three planted defects. Version 2 changed those anchors and was tried on five of the same cases: it separates two of them on visual explanation; it does not separate the planted information-structure defect, and its navigation cap also fires on the shell's own evidence stops, which an author cannot repair | `docs/evidence/syzygy-x0j4-5-2/calibration/CALIBRATION-RECORD.json` and `docs/evidence/syzygy-x0j4-5-2/calibration-v2/V2-TRIAL-RECORD.json`; version 3 (syzygy-x0j4.26) decides both; a changed profile is a new version and a new recipe identity |

The head banner names 0.2.1, A-456 and the tag, and says what 0.2.1 changes.

## What explicitly does NOT change

- Every requirement, scenario, oracle and falsifier, PEX-REQ-040's six dimensions and its rule that a score is
  unobserved without its evidence included; the counts (24 requirements, 40 scenarios at most).
- The note's other sentences: the profile is working guidance, not a requirement, read by no oracle; another
  profile version meets every requirement and changes the recipe identity.
- Every other Unknown (U-1 to U-3, U-5 to U-9), every non-goal and open question.
- The two profile anchors the trial did not support (the navigation cap; the information-structure evidence): they
  ship as version 2 states them. The trial bound version 2's bytes and its pre-registration
  (`docs/evidence/syzygy-x0j4-5-2/calibration-v2/expected-v2.json`) forbids changing them after it, so
  `DESIGN-PROFILE.md` and `coach.md` are not edited here; version 3 decides them.

## Warrant

VIS-4 as amended by D10 (a specification version is an agent adoption) and CC-SPEC-10. The note's own rule
("a changed anchor is a new profile version", `tasks.md` 2.5) and U-4's resolution route (the calibration set of
milestone 2) are what this follows: the calibration found version 1's anchors did not separate D1, D2 and D5.

## Evidence or decision basis

- `docs/evidence/syzygy-x0j4-5-2/calibration/CALIBRATION-RECORD.json` (version 1's calibration).
- `docs/evidence/syzygy-x0j4-5-2/calibration-v2/V2-TRIAL-RECORD.json` (version 2's trial: V2-D1, V2-D2,
  V2-A1-visual and V2-scored-above-0 held; V2-D5 and V2-D3 did not), its pre-registered expectations
  `expected-v2.json` and the calibrating session's reading `reading.json` (Inferred).
- `docs/polaris-explanation/DESIGN-PROFILE.md`, "What changed from version 1".
- The review of #1222 (reviewer-m1b, CORRECTIONS at `8b0025dd982432336066b5c7e871b359a63eaf3b`), which asked for
  this delta and for the navigation cap's defect to be stated plainly.

All are tracked in this repository.

## Terms introduced / retired

None.

## Downstream impact

**Method.** Two sweeps over the paths tracked at `8b0025dd9` (12,407), read as they stand with this change's edits
and before this file was added, for the
literals `U-4`, `Design profile`, `DESIGN-PROFILE`, `design profile version`, `profile version`,
`polaris-explanation 0.2.0`, `` polaris-explanation` 0.2.0 `` and `version 0.2.0` (case-sensitive, fixed
strings): `git grep -l -I -F`, and a Python read of each tracked file testing `in`. The two agree literal by
literal; together they match 87 files. 32 match only `profile version`, and each of those uses it of RFC 0005's
execution profiles, the archived Polaris v1 or the pre-rewrite generator's evidence, not of this capability
(read path by path). The other 55:

| Dependent | Disposition |
|---|---|
| `spec.md` (the note, U-4, the head banner) | Changed here |
| `GOVERNING-DEPENDENCIES.md` (spec digest) | Regenerated (`scripts/build_polaris_explanation_spec_dependencies.py`) |
| `CAPABILITY-COVERAGE.md`, `CONTRACT-COVERAGE.md` (version banners) | Name 0.2.1; no obligation or row changes |
| `design.md` (head; "Design bar" and "Design profile" rows) | Name 0.2.1 and version 2 |
| `tasks.md` (head; 2.5's note) | Name 0.2.1; 2.5 records both trials and that V2-D5 and V2-D3 did not hold |
| `FUNNEL-SUMMARY.md` ("uncalibrated (U-4)") | Marked stale in place, dated; its gate-4 row ("design profile version 1") answers the 0.2.0 funnel and is not edited |
| `AGENTS.md`, `PROJECT-STATUS.md` | Name 0.2.1 and A-456 |
| `AGENT-ADOPTIONS.md` | Row A-456 |
| `docs/polaris-explanation/DESIGN-PROFILE.md`, `packages/polaris-explanation/recipe/profile.json`, `coach.md` | Version 2, and its pin (part 3) |
| `coach-packet.test.ts`, `coach.test.ts` | Pin version 2 by digest (rule-6 record `calibration-v2/mutants-profile-pin.json`) |
| Evidence under `docs/evidence/syzygy-x0j4-5-2/` | Records of the trials; history, not edited to stay current, except the dated correction in `reading.json` and the trial record rebuilt from it |
| Code, tests and evidence naming `polaris-explanation 0.2.0` (`main.ts`, `command.ts`, `index.ts`, `package.json`, their tests, the milestone-1 and milestone-2 evidence records and mutant tools) | Unchanged: they name the version they implement or were run at, and 0.2.1 changes no requirement they implement |
| `docs/reviews/syzygy-x0j4/PEX-SPEC-R2-*.md`, `docs/review-campaigns/x0j4-polaris-explanation-spec.md`, `OWNER-RULING-POLARIS-AUTHOR-RAW-READ-2026-12-08.md` | Records of 0.2.0's review and of a ruling against it; history, not edited |

## Migration / supersession plan

Everything above lands in one change, the merge of #1222. 0.2.0 stays reachable at its tag. No digest-bound
artifact is touched. `DESIGN-PROFILE.md` line 20 still reads as if version 2's trial were pending, and the 2
anchor's "main relationship" is undefined; both are profile bytes the trial bound, and go to version 3
(syzygy-x0j4.26) with the navigation cap's reach and the information-structure cap.

## Review

**Required class:**  one independent review (CC-REV-4 as amended 2026-11-21), gating nothing.
**Reviewer:**        reviewer-m1b, on #1222.
**Verdict:**         `CORRECTIONS` at `8b0025dd982432336066b5c7e871b359a63eaf3b` (the lead's relay; no blocking findings, four should-fix). This delta answers S3; there is no recheck.
