# First-screen rating and recall

## Patterns

- `syzygy-5dhm-76/R-FIRST-SCREEN-.*-RAW\.md`

## What was under review

[Observed] The change for bead syzygy-5dhm.76 (pursuit 2026-11-21b R17 slice 1) at commit `60a266ddabe15da4b1f1421e51ec2909334a4748`. It covers the protocol `docs/polaris-generation/FIRST-SCREEN-RATING-PROTOCOL.md`, the record format and scorer `packages/polaris-dossier/src/first-screen-rating.ts` with its unit tests, and the command `scripts/score_first_screen_ratings.mjs`. No specification changed and no adoption row was written.

## Last verdict of record, and where the findings landed

[Observed] Review 1 records `CONFIRM WITH EXCEPTIONS` (`syzygy-5dhm-76/R-FIRST-SCREEN-1-RAW.md:3`) with seven non-blocking findings. The repair commit follows the reviewed one on the same branch:

- F1: a calibrated group hid a contradicting check. The score now counts each check's `agrees`, `disagrees` and `not-run` beside the calibration state.
- F2: the protocol claimed no label enters the record. It now says the record is never shown to a reader and blinding rests on what the administrator presents.
- F3: relative scoring was not placed. The protocol now says slice 2 scores the dossier relative to the reference arm and this slice's figures are its inputs.
- F4: recall before ratings was undisclosed. The protocol now gives the reason.
- F5: Pole recall read the union of parts. It now reads part by part, like parts-on-key.
- F6: (a) the reason message now claims one line, not one sentence; (b) a term, name or alias with no letter or digit, and a repeated Pole name, are refused; (c) the fixed ten-second exposure is kept and disclosed as a recorded constant.
- F7: the command now decodes with the shared `decodeUtf8`. Its exit codes stay untested by a unit test (it needs a build and a child process); they were checked by hand on three records.

No confirmation round was run (one non-gating review under D10), so no review has read the repaired bytes.
