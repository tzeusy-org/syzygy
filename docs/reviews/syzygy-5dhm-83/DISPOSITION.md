# Disposition: benchmark protocol and Redis calibration review (syzygy-5dhm.83)

[Observed] `01-REVIEW-RAW.md` is stored verbatim (CC-REV-6). It is bound to commit `a678d3389fef0a802bf74c6679b348c05c24459e`, and its verdict word is `REVISE` (line 1). One round was run, with no confirmation round (D10).

The protocol, the rule and the sampler are frozen by digest (`docs/evidence/syzygy-5dhm-83/protocol-freeze.json`) and were scored under. None of them is edited in reply to this review. Every change to them is recorded below as an item for protocol version 2.

## Findings and repairs

1. **The report misstated the truth term.** Repaired in the R1 slice 3 section of `docs/pursuits/2026-11-21b-vision-pursuit.md`:
   - With both samples at 40 or more and no errors, the term passes. This calibration's term is unresolved only because the dossier sample held 26 claims.
   - The rule's asymmetry is stated as a limit, with re-derived Fisher figures: 5 errors against 0 gives p 0.027; 4 gives p 0.058.
   - Version 2 decides whether to use a non-inferiority form.
2. **The grader and the claim checker were not blind in practice.** Disclosed in the pursuit section and in `redis-calibration-result.json` (`disclosures`). The section no longer calls them blind. Scrubbing each arm's self-references before grading and checking is a version 2 item. [Observed] The answer the reviewer cites is present: one match in `grader-input.json`.
3. **The claim draw covers only the head of each text.** Disclosed in both places:
   - [Observed] Re-derived: the plain arm's 45 checked sentences all have `sentenceIndex` ≤ 133, out of 282.
   - The advice to draw 160 sentences is withdrawn.
   - Version 2 spreads the draw over the whole population.
4. **No adoption row.** Added in this PR's adoption commit. It binds the freeze commit `4f4752822` with its revert command and no tag.
5. **Cost fields.** The result now records `wallTime` and `operatorMinutes` for both arms, each `{ value: null, label: "Unknown" }` with a reason where they were not recorded. Adding them to the record format is a version 2 item.
6. **Parts of the move that were dropped or loosened.** These are version 2 items in the pursuit section:
   - the number of repositories;
   - the pass budget;
   - which run counts as "weaker";
   - what one correct answer is;
   - "same model" rather than the same family.
   The result records the Polaris arm's model as Unknown.
7. **Labels.** The order of sessions is now `[Inferred]`. The pursuit section says "committed at" and no longer says "pushed". The result JSON discloses that `protocol-freeze.json`'s statement should read Inferred. The file's bytes are left as they were frozen.
8. **Scorer edge cases.** Two branches are wrong:
   - answer economy is a loss when both readers give no correct answer;
   - cost is a loss when the opponent recorded 0 tokens.

   The rule is frozen, so both are disclosed in the result and listed as version 2 corrections. Neither case arose in this calibration. No test was added that would pin the current behaviour.
9. **Two digests for the dossier text.** The result now states how each is built: the concatenation R2's check read, and the sampler's sorted, line-feed-joined text.
10. **Task scoring rewards long path lists.** Scoring path precision is a version 2 item.
11. **The bead does not say what the owner must start.** Reported to the coordinator: the worker does not write to `bd`. The pursuit section says the owner has nothing to start.
