REVISE

Subject: commit a678d3389fef0a802bf74c6679b348c05c24459e

Findings, blocking first

1. BLOCKING. The report gets the frozen rule wrong. docs/pursuits/2026-11-21b-vision-pursuit.md:963-965 says "Neither arm made a claim error in its sample, so the truth term will stay unresolved at feasible sample sizes until the rates differ."
   - [Observed] Under the frozen rule (benchmark-win-rule.ts:115-119), two samples of at least 40 claims with Polaris's rate no higher give `pass`. This calibration's truth term is unresolved only because the Polaris sample held 26 claims, which is under the floor of 40.
   - [Observed] I ran the built dist on the calibration record with the Polaris tally set to 0/40. The truth term came back `pass` ("claim error rate 0/40 is no higher than 0/40").
   - [Inferred] The sentence misstates the rule, and it hides the rule's asymmetry. Any observed rate no higher than the plain arm's is a pass with no test. A higher rate is a loss only when Fisher p ≤ 0.05. At 40 claims against a plain arm with 0 errors, the dossier needs 5 errors before a loss (p=0.0274); 4 errors gives p=0.0578.
   - Repair: rewrite the bullet to say that, with zero errors on both sides, a sample of 40 or more passes the truth term. State the asymmetry as a limit, and decide in protocol v2 whether a non-inferiority form is wanted.

2. BLOCKING. The grader was not blind, and the report says it was.
   - [Observed] grader-input.json:169 (answer "A", from answers-polaris.json:9) contains "The dossier itself marks as Unknown which interfaces are guaranteed stable…".
   - [Observed] The pursuit section calls the grader "one blind grader" (pursuit:915) and says nothing about the leak.
   - [Inferred] The claim checker's set X was just as identifiable. Its first sentences were review-status and evidence-label markup (claim-checks.json X 001-005).
   - The move text requires a grader "not told which arm it holds", with every arm shown "in the same neutral page shell".
   - Repair: disclose both leaks in the pursuit section and in the result JSON. Add a v2 finding: scrub self-references to the arm (the word "dossier", run banners, label markup) before grading and claim checking.

3. BLOCKING. The claim draw only reaches the start of the plain text, and the proposed v2 fix makes it worse.
   - [Observed] benchmark_claim_sample.py:55-57 sets step = population // count and stops at `count` sentences, so the tail is never drawn. BENCHMARK.md:108 then counts only "the first forty claims, in sample order".
   - [Observed] Plain arm: 282 sentences, step 3. The 45 checked sentences all have sentenceIndex ≤ 133, so the truth sample covers the first ~47% of the synthesis.
   - [Observed] The sections that follow-ups 2 and 3 added are essentially unsampled: "Where to make the changes" (line 314 on), "Why it is built this way" (line 420) and "Common misreadings" (line 521).
   - [Inferred] The v2 advice "draw at least 160 sentences" (pursuit:957) makes this worse. On this text, step becomes 1, so the 40 counted claims come from roughly the first 45 sentences.
   - Repair: record this as a calibration finding. For v2, spread the draw over the whole population (a fractional step, or count every claim drawn) rather than taking the first 40 in order. Correct the 160-sentence advice.

4. BLOCKING (process). There is no adoption row.
   - [Observed] The bead's Design says "Record the adoption: adopted by an AGENT-ADOPTIONS.md row with its revert command".
   - [Observed] Searching .syzygy/governance/decisions/AGENT-ADOPTIONS.md for `5dhm.83` and for `BENCHMARK` finds nothing, and the diff does not touch that file.
   - Repair: add the row (commit, what, why, revert command) before the PR merges.

5. The cost fields the move requires are missing from the record and the result.
   - [Observed] The move requires tokens, wall time and operator minutes for every arm. BENCHMARK.md:112-116 lists them.
   - [Observed] The record format has only `polarisTokens` and `opponentTokens` (benchmark-win-rule.ts:45).
   - [Observed] redis-calibration-result.json has no operator minutes for either arm, and no wall time for the Polaris arm. Its `recordedStepSpan` says itself that it is not a wall time.
   - [Inferred] A field that is simply absent is neither zero nor Unknown, which falls short of VIS-2 (BENCHMARK.md:116).
   - Repair: add `operatorMinutes` and `wallTime` per arm to the result, each `{value:null,label:"Unknown"}` where not recorded. In v2, add these fields to the record format.

6. The protocol drops or loosens parts of the move.
   - [Observed] The move says "the same model". BENCHMARK.md:31 says "same model family". The result JSON does not record which model wrote run 658f2f90.
   - [Observed] The move fixes "the number of repositories" before the first pass. BENCHMARK.md:160-166 gives no number.
   - [Observed] The move gives a benchmark pass its own budget. BENCHMARK.md has none.
   - [Observed] "Applied to the weaker" (BENCHMARK.md:164) never says by what measure "weaker" is chosen.
   - [Observed] A "correct answer" in the main term (AskingReader.correct) is defined nowhere: not per question, not per fact, and no threshold.
   - [Inferred] The figure ablation (S7) and the R18 schedule (S2) belong to later beads, so their absence here is fine.
   - Repair: list these as v2 items in the pursuit section, and record in the result that the Polaris arm's model is Unknown.

7. The epistemic labels claim more than the evidence shows.
   - [Observed] protocol-freeze.json's statement is labelled [Observed] and says "no key, answer, grade or claim check existed". Git can show nothing was committed before the freeze, not that nothing existed outside the repository.
   - [Observed] Pursuit:892 says "committed and pushed at 12:45:54". 12:45:54 is the commit date, which the author sets; the push time is not recorded.
   - [Observed] Pursuit:895 claims an [Observed] order of sessions, but no session timestamps are stored except the plain arm's wall time, which the result labels Inferred.
   - [Observed] The timestamps that do exist fit the claimed order: protocol freeze 12:45:54, key freeze 12:50:50, plain prompt 12:50:56, report 13:13:29.
   - Repair: relabel these as [Inferred], or say "committed at" and drop "pushed".

8. The scorer has edge cases, and some branches have no test.
   - [Observed] `economyTerm` (benchmark-win-rule.ts:132-133) returns `loss` when both readers give 0 correct answers; I confirmed this on the dist. It should be `unresolved`.
   - [Observed] `costTerm` with opponent tokens of 0 is a loss for any positive Polaris figure.
   - [Observed] The tests' expected values are independent literals, and I re-derived them: Fisher (12,40,3,40)=0.009879 and (5,40,3,40)=0.355936; needed claims 343 for (0.1, 0.05) and 445 for (5/40, 3/40).
   - [Observed] The tests include published losses that name their dimensions: `truth` in one, and `answer-economy`, `comprehension` and `cost` in another. That meets acceptance 2.
   - [Observed] No test covers a source reader with 0 correct answers, or both readers at 0.
   - Repair: make the both-zero case `unresolved` (protocol v2 if the outcome changes), and add tests for these branches.

9. The dossier text has two different digests, and the text is not stored.
   - [Observed] The result gives `concatenatedSha256` a57f53…, and sample-polaris.json gives `textSha256` 15a4c7…. Neither says how it was computed.
   - [Observed] The text itself is not stored (`stored: false`).
   - Repair: say how each digest is built, so a reader can re-derive it from the stated command (rule 11).

10. Task scoring rewards long path lists. [Inferred] Naming any one key path among many earns 1 (BENCHMARK.md:100-103), so a long list cannot lose. Note path precision as a v2 item.

11. Acceptance 3 ("the bead states what the owner must start, and waits") is not met in the bead.
    - [Observed] The pursuit section says "Owner: nothing to start" (pursuit:966), but the bead has no note saying so.
    - [Inferred] That position is defensible under D10 and the allowance for agent-started public runs.
    - Repair: add the note to the bead when it closes.

What I verified and how

- [Observed] The protocol, rule and sampler digests in protocol-freeze.json match the files at HEAD.
- [Observed] BENCHMARK.md, the rule and the scripts are unchanged between 4f4752822 and HEAD.
- [Observed] Commit order and dates: 4f4752822 at 12:45:54 (protocol freeze), eb05f074b at 12:50:50 (key freeze), a678d3389 at 13:13:29. Both freeze commits are on origin/agent/syzygy-5dhm.83.
- [Observed] key.json matches its frozen digest, and all 24 file digests in redis-calibration-result.json match.
- [Observed] I recomputed every calibration figure with a script from grades.json, grading-labels.json, key.json, the answer files and claim-checks.json. All of them reproduce:

| Figure | Polaris | Plain, equal reach |
|---|---|---|
| Comprehension | 37/50 | 25/50 |
| Evaluation questions only | 23/25 | 15/25 |
| Held-out questions | 14/25 | 10/25 |
| Depth | 3/20 | 1.5/20 |
| Tasks, by path | 3 | 5 |
| "Not stated" | 11 | 13 |
| Wrong statements | 0 | 0 |
| Claim verdicts, all checked | 26 supported, 54 not-a-claim | 37 supported, 3 partly, 5 not-a-claim |
| Claims counted (first 40) | 26 | 40 |

- [Observed] I recomputed the Fisher test and the sample-size formula independently in Python.
- [Observed] `python3 scripts/benchmark_claim_sample.py --selftest` prints PASS.
- [Observed] `node scripts/score_benchmark.mjs --score … --check …` reports that the verdict equals the stored one (unresolved) and exits 0.
- [Observed] I tried edge cases on the dist rule: 0/40 against 0/40, both readers at 0 correct, and opponent tokens of 0.
- [Observed] The plain-author prompt matches BENCHMARK.md:47-50 word for word, with the placeholders filled.
- [Observed] R18's schedule (pursuit:465-468) matches `tolerance` and `mustBeBetter`.
- [Observed] The diff touches no renderer or provider-golden file.
- Not run: vitest and `npm run check:all`, per the brief. No run-*.agents or run-*.sessions directory was opened.
