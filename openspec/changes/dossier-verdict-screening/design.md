# Design — dossier verdict screening, version 2.63

## Decisions

1. **Every string and member name, not a member list.** [Observed] The first form of the code screened the strings at nine identity members only; R96 found prose, enumerated members and unknown members reaching the frozen verdict. Screening every string makes the set of members irrelevant to safety, and a verdict schema that grows a member needs no change here.
2. **Detectors alone.** A verdict's strings are not repository paths, so the path rules of the screening policy are not asked; the run's secret detectors are, under the screen the run binds (its policy digest and declared visibility). A detector that throws is undecided, and undecided withholds.
3. **A fixed document in the verdict's place.** [Observed] Rewriting the verdict's own member names with the fixed words merged colliding names and, when the detectors could not decide, rewrote the check record's own member names (R96 note 3). A withheld verdict never counts, so nothing later needs its content; Syzygy freezes a fixed document in its own words and the record names that document's digest.
4. **Identifiers `null`, never the fixed words.** The record's `session.sessionId` and `verdict.packetSha256Named` are `null` where withheld, so a reader comparing identifiers (the continuing-reviewer disclosure) cannot take the fixed words for one (R96 note 4).
5. **The record's skeleton is Syzygy's.** Only a problem's path and detail are scrubbed; the record's own member names and Syzygy-written values are never rewritten. The scrub is 2.57's replacement rule (equality; word boundaries for a matched value; the JSON-quoted and member path spellings) without 2.57's location rule: a review problem's `at` is Syzygy's path into the verdict, and a withheld run in it reads `withheld-identity`.
6. **Text where there are no strings.** [Observed] Spec review R-VERDICTSCR-SPEC-1 finding 1: a verdict that failed to parse (invalid JSON, a non-object, past the depth or node bound) was frozen as written, a token nested 21 deep included. Its decoded text is now screened whole; a match, an undecided case or bytes that are not UTF-8 freeze the fixed document. A not-JSON verdict the detectors admit is still frozen as written, so an operator can see what failed to parse.
7. **Screen before Syzygy writes.** [Observed] Finding 2: on `await --submit --stdin` Syzygy itself writes the round's `verdict.json` in the session directory. It now screens the submission (text whole, then strings and member names) before the rename and writes the fixed document in its place where anything is withheld, refusing at the stage `screen` and checking nothing.
8. **Detectors alone, unlike 2.57's locations.** 2.57 screens a location's member names against the denied paths as well as the detectors; a verdict's names are not repository paths, so only the detectors are asked. 2.57's pointer that `blockIds` and `spanIds` are left to syzygy-3efd.96 is discharged here.

## Code

[Observed] On `agent/syzygy-3efd.96` (row A-352): `packages/polaris-dossier/src/verdict-screen.ts` (`withheldVerdictValues`, `withheldVerdictText`, `withheldVerdictSubmission`, `detectorsOnly`, `WITHHELD_VERDICT_BYTES`), its wiring in `review.ts` (`reviewCheck`) and in `waiting-sessions.ts` (`writeFromStdin`). The code lands on its own branch and row; this version states its rule.

## Residuals

- [Inferred] A detector that misses a secret shape misses it here as everywhere; this version adds no detector.
- [Observed] A `verdict.json` the session writes itself into its session directory holds what the session wrote; Syzygy neither publishes nor sends it. The file Syzygy writes there on the `await --submit --stdin` path is screened (decision 7).
- [Inferred] The text screen asks the detectors over a not-JSON verdict whole, up to the byte bound; a detector that only matches a bounded window misses what it misses on any body.
