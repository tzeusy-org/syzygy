# Running example code review 1: dispositions

Review: `R54-CODE-REVIEW-RAW.md` in this directory, verdict `REVISE` (line 2), over `4d89062fa`, with two blocking findings and seven notes. One round; no confirmation review follows (D10).
The repairs are in `0dd70c032` on `agent/syzygy-3efd.54`. The mutation record for them is `docs/evidence/syzygy-3efd-54/running-example-mutation-r3-2026-11-29.json`, run at `0dd70c032`: 11 mutants, 9 killed, the two survivors argued equivalent in the record.

## 1. Blocking: an analogy's halves are read as claim blocks in any version

Repaired. `contentClaims` takes an `analogies` flag, and `collectBlocks` passes `hasExampleForm` of the draft's version, so an analogy's likeness and limit are claim blocks only in a v22 draft. In an earlier draft the entry is the `schema` finding alone, as version 2.80 reports it.

- The test "reads an analogy in a v8 or v21 draft as a schema finding alone, its halves no claim block (version 2.80's findings)" uses an Inferred likeness with no citation, the reviewer's probe, and asserts exactly `['schema']` at the entry's path for both versions.
- Round 3 kills `cd-analogy-claims-any-version` (the case unguarded) and `cd-analogies-always` (the flag forced on).

## 2. Blocking: the `re-analogy-any-version` mutant is not equivalent

Repaired, and the record corrected. The round 2 argument was wrong: in a v7 draft `subsections` is a `field-version` finding and nothing below it is read, so an analogy in a subsection has no `schema` finding.

- The test "reports no analogy finding for a v7 draft, whose subsections are a field-version finding read no further" pins the `field-version` finding alone.
- Round 3 kills `re-analogy-any-version`. The round 2 record is not edited; round 3's record carries the correction and no longer lists it as equivalent.

## 3. Note: the withheld-layer equivalence argument names one caller

Repaired in round 3's record. The argument now covers both callers of `ribbon(path)`: `legended`, reached only for a narrative page, and `draw`'s stylesheet expression, where with the draft layer withheld no step is drawn, so the ribbon is empty. The mutant still survives, as argued.

## 4. Note: the folded-target argument

No repair needed, as the review says. Round 3 re-runs the mutant; it survives, and the argument stands unchanged.

## 5. Note: the claim list changes for every v22 draft

Answered. The code follows spec line 400 ("SHALL also name an analogy's likeness and limit"). Line 412 does not name that change among a v22 packet's differences; spec86 folds the correction of line 412 into its 2.68 errata. The PR body says so.

## 6. Note: removing `analogy` from the presentation kinds survives

Repaired. The test "never lets a walk step name an analogy: a place's walkable paragraphs leave it out" reads `paragraphsOf` over a place holding an analogy between two paragraphs and pins the two paragraph ids alone. Round 3 kills `ds-analogy-not-presentation`.

## 7. Note: a `passesBy` reason reaches the packet unscreened

Repaired, failing closed. The fidelity packet screens each reason with `screenBody`, as agent-written text is screened. A reason screening does not admit, or one that is not a string, goes in Syzygy's words: "Withheld item: screening does not admit this reason, so the packet does not carry it."

- The test in `review.test.ts` builds a packet whose first reason holds a secret-shaped token: the token is in no packet byte, that reason is withheld and the second is carried.
- Round 3 kills `rp-reason-unscreened`.

## 8. Note: no test lifts a step into the worth-knowing callout; a residual unstated

Repaired. The test "keeps a step lifted into its page's worth-knowing callout: its link lands there, and the ribbon is unchanged" lifts step `e2` on its pole page: the ribbon is byte-identical, `block-e2` occurs once and sits in the callout. The PR body now states the residual: one step whose section draws nowhere removes every page's ribbon, with no sentence.

## 9. Note: the browser test was not re-run by the review

Answered. The author's run passed, at 1440 and 390 pixels; the PR body restates that result, and the fresh-clone `check:all` over the repaired head runs the e2e tier with Chromium.
