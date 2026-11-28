# Design — dossier verdict screening, version 2.63

## Decisions

1. **Every string and member name, not a member list.** [Observed] The first form of the code screened the strings at nine identity members only; R96 found prose, enumerated members and unknown members reaching the frozen verdict. Screening every string makes the set of members irrelevant to safety, and a verdict schema that grows a member needs no change here.
2. **Detectors alone.** A verdict's strings are not repository paths, so the path rules of the screening policy are not asked; the run's secret detectors are, under the screen the run binds (its policy digest and declared visibility). A detector that throws is undecided, and undecided withholds.
3. **A fixed document in the verdict's place.** [Observed] Rewriting the verdict's own member names with the fixed words merged colliding names and, when the detectors could not decide, rewrote the check record's own member names (R96 note 3). A withheld verdict never counts, so nothing later needs its content; Syzygy freezes a fixed document in its own words and the record names that document's digest.
4. **Identifiers `null`, never the fixed words.** The record's `session.sessionId` and `verdict.packetSha256Named` are `null` where withheld, so a reader comparing identifiers (the continuing-reviewer disclosure) cannot take the fixed words for one (R96 note 4).
5. **The record's skeleton is Syzygy's.** Only a problem's path and detail are scrubbed; the record's own member names and Syzygy-written values are never rewritten.

## Code

[Observed] On `agent/syzygy-3efd.96` (row A-352): `packages/polaris-dossier/src/verdict-screen.ts` (`withheldVerdictValues`, `detectorsOnly`, `WITHHELD_VERDICT_BYTES`) and its wiring in `review.ts` (`reviewCheck`). The code lands on its own branch and row; this version states its rule.

## Residuals

- [Inferred] A detector that misses a secret shape misses it here as everywhere; this version adds no detector.
- [Observed] The session's own `verdict.json` in its session directory holds what the session wrote; Syzygy neither publishes nor sends it.
