# Review: Polaris benchmark protocol v2 (syzygy-5dhm.143)
Reviewed commit: 43c7e44e9fea0fb36940c16d9111d604fc248586
Verdict: REVISE
Reviewer: fresh-context subagent

Scope and checks run (read-only, at the bound commit; the artifact files in the working tree are byte-identical to 43c7e44e9, `git diff --stat 43c7e44e9` over them shows only an unrelated redis-key-freeze.json):
- [Observed] All 16 digests in protocol-freeze.json match `git show 43c7e44e9:<path>` (scripted sha256, 16 of 16).
- [Observed] `python3 scripts/benchmark_claim_sample_v2.py --selftest` -> "selftest PASS"; `python3 scripts/benchmark_v2_tally.py --selftest` -> "selftest PASS"; `npx vitest run packages/polaris-dossier/src/benchmark-win-rule-v2.test.ts` -> 8 of 8 passed.
- [Observed] Newcombe formula checked against an independent published value: at z = 1.96 the same formula gives (0.0524, 0.3339) for 56/70 vs 48/80, which is Newcombe (1998) method 10's published interval. With z = 1.6448536 (one-sided 95%) it reproduces every test literal: 0.063353, 0.032713, 0.054102, 0.050602, 0.157081. Fisher one-sided p re-derived with math.comb: (4,80,0,80) 0.0601, (5,80,0,80) 0.0293, (8,80,1,80) 0.0169. claimsForMargin(0.025, 0) = 206 reproduced (fractional counts).

Findings

1. BLOCKING. Criterion 7 (and 6). The session can read the copied agent credential, and nothing stops it reaching an output or the network.
   - File: scripts/benchmark_session.mjs:67-79 (prepareHome), 55-64 (viewArgs), 93 (claudeArgs).
   - [Observed] The credential is copied to `<work>/.home/.claude/.credentials.json`. `<work>` is the session's writable cwd (`--bind work work`, `--chdir work`), and the session is allowed `Read`, `Write` and `Edit` with no path scope. So the model's own Read tool can open the file, and Write can copy it into the session's <OUT> artifact (plain text, answers, key), which is the kind of file that later lands in docs/evidence/.
   - [Observed] The network is shared (`--share-net`), and the corpus is eleven public repositories whose files the sessions read. [Inferred] A prompt-injection string in an observed repository is therefore a path to printing, committing or sending the credential.
   - [Observed] The home is removed in a `finally`; a SIGKILL of the node process leaves the credential in `<work>`, and the script does not refuse a `<work>` inside a git checkout.
   - [Observed] The header (lines 10-12) and BENCHMARK-v2.md:76-78 present the private home as a protection and do not say the session can read the credential copy.
   - Change: put the home outside `<work>` (its own 0700 temp dir bound at its own path), add path-scoped permission rules (deny `Read`/`Glob`/`Grep` on the home's `.claude` directory; allow Read only under the --read paths and `<work>`), refuse a `<work>` inside any git work tree, and after each session scan `<work>` for the credential's bytes by a script that compares without printing (fail the session if found). State the residual risk in Limits.

2. SHOULD-FIX. Criterion 6. "No Bash" is not enforced by the runner; it is whatever the operator passes.
   - File: scripts/benchmark_session.mjs:32, 92-93; BENCHMARK-v2.md:78.
   - [Observed] `--tools` is a required free-form flag, passed straight to `--tools` and `--allowedTools`. Nothing refuses `Bash`, `WebFetch`, `WebSearch` or `Task`. The protocol says the runner "allows only these tools: Read, Glob, Grep, Write and Edit".
   - Change: hard-code the allowlist (or refuse any tool outside it), and log the tool list per turn.

3. SHOULD-FIX. Criterion 6 and 1. Per-turn wall limits in the protocol cannot be expressed by the runner, and prompt instantiation is outside the freeze.
   - File: scripts/benchmark_session.mjs:38, 98; BENCHMARK-v2.md:91-96.
   - [Observed] One `--minutes` applies to every turn, so the plain author's "60 minutes, then 30 for the revision" is not what a two-turn invocation enforces (it gives 60 and 60).
   - [Observed] Every frozen prompt carries placeholders (`<TREE>`, `<OUT>`, `<TEXT>`, `<QUESTIONS>`, `<INPUT>`, `<PUBLIC_QUESTIONS>`). The runner reads the prompt file verbatim (line 91) and logs only its basename (line 111). Who substitutes, how, and the digest of the prompt actually sent are not recorded, so a session cannot be checked against the frozen template.
   - Change: accept `--minutes` per prompt file; either do the substitution in the runner from named arguments or log the sha256 of each instantiated prompt and of the template it came from.

4. SHOULD-FIX. Criterion 6. Model ids and token counts per turn may not mean what the protocol and win rule assume.
   - File: scripts/benchmark_session.mjs:103-115; benchmark-win-rule-v2.ts:156-168.
   - [Inferred] `models` is the key set of `modelUsage`, which in `claude -p` output can include a helper model used internally by the agent tool. If it does, every record built honestly from these logs names two models and is refused by `modelRefusals`, or the operator must drop an id by hand.
   - [Unknown] Whether the result's top-level `usage` covers every API call of the turn (and every model), or only part of it, and whether a `--resume` turn reports per-invocation or cumulative usage. The token totals the cost and economy terms rest on depend on it.
   - Change: record per-model counts from `modelUsage` (all four fields), sum them for the total, and pin the behaviour with one recorded dry turn before the calibration; say in the protocol which model ids count as "the session's model".

5. SHOULD-FIX. Criterion 4 and 1. "Every session of a record names one model" is not what the scorer checks.
   - File: benchmark-win-rule-v2.ts:156-168; BENCHMARK-v2.md:36, 47-49.
   - [Observed] `mayAsk` and `sourceReader` may be empty lists, and are accepted even when `withAsking` is present. The key, grader, claim-checker and artifact-alone reader sessions have no field at all. The model is not checked against `claude-opus-5-5`, which the protocol names. `subjectVerdict` does not check that the runs' records name the same model.
   - [Observed] There is no record builder: the record is assembled by hand from the usage logs, so the check covers only what the operator transcribes.
   - Change: require a non-empty list for every session that ran (including key, grader, checkers and readers), require it to equal the protocol's model, and refuse a subject whose runs differ; or narrow the table row to what is checked.

6. SHOULD-FIX. Criterion 4. Zero tokens or zero seconds pass answer economy, against the reasoning used for cost.
   - File: benchmark-win-rule-v2.ts:118-126.
   - [Observed] `costTerm` makes a zero token total `unknown` ("not a measurement of a session that ran"), but `economyTerm` accepts `tokens: 0` or `seconds: 0` for a reader with correct answers and computes 0 per correct answer, which passes. The protocol's "It is unknown when a figure is missing" (BENCHMARK-v2.md:165) and table row 34 imply the same treatment.
   - Change: treat a zero token or seconds figure as `unknown` in economy too, with a test.

7. SHOULD-FIX. Criterion 1 and 8. A single broad directory still earns a "correct" task.
   - File: scripts/benchmark_v2_tally.py:61-76; BENCHMARK-v2.md:131-138.
   - [Observed] `task_score(['src'], ['src/server.c'])` = 0.5 and `task_score(['src'], ['src/server.c','src/networking.c','src/ae.c'])` = 0.5 (run this session). 0.5 is exactly the "correct answer" threshold, so naming the top directory that holds every key path counts as a correct task in the economy term. For Redis, nearly every key path is under `src/`.
   - [Inferred] The repair of v1 finding 10 ("a long list could not lose") holds for long lists, but a one-word answer now scores as correct.
   - Change: make the directory credit depend on depth (or zero for a top-level directory), or set the task "correct" threshold strictly above 0.5.

8. SHOULD-FIX. Criterion 1. "Navigation ... text is left out" is not what the pipeline does.
   - File: BENCHMARK-v2.md:28; scripts/benchmark_claim_sample_v2.py:79-101; scripts/dossier_site_to_text.py:199-201 (at the bound commit).
   - [Observed] The sampler drops only fenced lines, heading lines, citation brackets, label markup and sentences matching LEAKS. It has no navigation rule. `dossier_site_to_text.py --reader` leaves out only `run` pages; `navigation`-class pages (e.g. contents.html) and sources/index.html are kept and enter the population.
   - Change: drop navigation-class pages in the reader text the sampler reads (or in the sampler), or correct the row.

9. SHOULD-FIX. Criterion 1 and 8. Inputs that shape the Polaris arm's text are not frozen.
   - File: docs/evidence/syzygy-5dhm-143/protocol-freeze.json; BENCHMARK-v2.md:9-15, 53-54.
   - [Observed] `scripts/dossier_site_to_text.py`, `scripts/dossier_page_classes.json` and `scripts/dossier_pilot_screened_tree.mjs` decide what text the readers, the sampler and the checker see and what tree every session reads, but none is a frozen part. A later change to them changes the arms without a new protocol version.
   - Change: add them to the freeze record and to the protocol's list of parts.

10. SHOULD-FIX. Criterion 6. The scorer verifies the frozen source and runs a different file.
    - File: scripts/score_benchmark_v2.mjs:20, 53-61 (file lines; RULE and the freeze check).
    - [Observed] It hashes `packages/polaris-dossier/src/benchmark-win-rule-v2.ts` against the freeze, then imports `packages/polaris-dossier/dist/benchmark-win-rule-v2.js`. A stale or altered dist (the repository's own notes record that ignored build outputs are executable inputs) is scored under a freeze check that passed.
    - Change: build into a fresh directory before scoring, or compare the dist against a fresh build, or load the source via the `source` condition.

11. SHOULD-FIX. Criterion 4 and 8. The non-inferiority pass region at 80 claims is far narrower than the protocol conveys.
    - File: benchmark-win-rule-v2.ts:108-111; BENCHMARK-v2.md:33, 156-160, 235.
    - [Observed] Scripted over error counts 0-14 at 80 vs 80: with the opponent at 0 errors the dossier passes only at 0; at 1 or 2 opponent errors only at 0-1; equal counts of 2 or more never pass (2 vs 2 gives an upper bound of 0.0506, unresolved). Since a win needs every term to pass, [Inferred] almost any realistic claim error rate leaves truth, and so the verdict, `unresolved` at 80 claims.
    - [Observed] Limits says only that the margin is a choice and a stricter one needs more claims.
    - Change: state in the protocol which error counts pass at 80 vs 80 (the table above), so a reader knows the term is effectively "no more than one error, and none if the opponent has none", or size the count from the calibration before the corpus pass.

12. SHOULD-FIX. Process (AGENTS.md, "adopt it and add a row"; v1 review finding 4 repeated).
    - [Observed] AGENT-ADOPTIONS.md at 43c7e44e9 (198 lines) has no row naming `5dhm.143` or version 2; its three `benchmark` rows are A-212, A-307 and A-400 (A-400 is version 1 at 4f475282).
    - Change: add the adoption row with its revert command.

13. NOTE. Criterion 2. The protocol's published scrub list differs from the code.
    - File: BENCHMARK-v2.md:121-123; benchmark_claim_sample_v2.py:56-58.
    - [Observed] LEAKS also matches `stale-packet`, `screen`/`screening` and `reviews/reviewer/reviewed`, which the protocol's list does not name. Limits (line 234) says the list is published so a reader can check it. Publish the regexes as written.

14. NOTE. Criterion 2. What the claim checker receives besides sentences can identify an arm.
    - File: benchmark_claim_sample_v2.py:104-109, 212.
    - [Observed] The sample file carries the operator-chosen `--label`, `textSha256`, `population` and each item's `sentenceIndex`. The population size differs strongly between a multi-page dossier and one Markdown file. The protocol says the checker gets the sample "under a neutral name" but no step produces a checker input with only id and text.
    - [Inferred] Unbracketed epistemic vocabulary ("is Unknown", "Inferred from") and dossier-specific phrasing survive the scrub and mark the Polaris arm; Limits discloses this class of leak in general terms only.
    - Change: add a `checker-input` command that writes only ids and texts.

15. NOTE. Criterion 3. The tally accepts an incomplete check list without saying so.
    - File: benchmark_claim_sample_v2.py:127-147.
    - [Observed] Order is enforced as a prefix, but a checker that stops early (or a truncated file) yields `sampled < 80` and truth `unresolved` with no distinction from a genuinely short text. The protocol says the checker "marks every sentence". Refuse checks shorter than the sample unless 80 claims were reached, and report `checked` against `size`.
    - [Observed] The draw itself covers the whole text (key-ordered over all indices; the selftest reaches both ends) and the tally counts the first 80 non-`not-a-claim` checks in sample order, as stated.

16. NOTE. Criterion 4. The record checks allow what the tally cannot produce.
    - File: benchmark-win-rule-v2.ts:101, 194-197.
    - [Observed] A tally with `sampled` above 80 is accepted and scored over all of it, while the protocol counts the first 80. Refuse `sampled > CLAIM_COUNT` or say why it is allowed.

17. NOTE. Criterion 4. Weaker-run ordering depends on argument order.
    - File: benchmark-win-rule-v2.ts:264-281; score_benchmark_v2.mjs (`--subject` takes files in command-line order).
    - [Observed] "Runs are listed by run id" (BENCHMARK-v2.md:185) is not enforced; a tie goes to whichever record was passed first. The three comparison steps and their order, and the null handling (Unknown comprehension is weaker, Unknown error rate is weaker), match the text. The subject output names only the weaker run's lost terms, not every run's.
    - Change: sort by run id inside `subjectVerdict`.

18. NOTE. Criterion 1. Missing grades are scored as 0, and grade values are unchecked.
    - File: benchmark_v2_tally.py:92.
    - [Observed] A fact id the grader omitted scores 0 (`.get(f['id'], 0)`), and values outside {0, 0.5, 1} are accepted. A grader omission becomes a wrong answer rather than Unknown (VIS-2). Refuse a missing fact grade or an out-of-range value.

19. NOTE. Criterion 1. The record format still has no wall time or operator minutes.
    - File: benchmark-win-rule-v2.ts:44; BENCHMARK-v2.md:29.
    - [Observed] The table says every turn records wall time and operator minutes, and the logs do, but `cost` holds only `polarisTokens` and `opponentTokens`. V1 review finding 5 asked for these in the v2 record format. Either add them (reported, not scored) or say they stay in the logs.

20. NOTE. Criterion 8. Each arm's claims are checked by a different checker session.
    - File: BENCHMARK-v2.md:142.
    - [Inferred] One checker per artifact confounds checker strictness with the arm, which the 1-error pass region (finding 11) magnifies. Disclose it in Limits, or check both samples interleaved in one session under neutral ids.

21. NOTE. Labelling (v1 review finding 7 repeated).
    - File: protocol-freeze.json `statement`; BENCHMARK-v2.md:17-18.
    - [Observed] The statement labels as [Observed] that no key, arm or session "existed" before the commit; git shows only what was committed. The protocol says the freeze record names "the commit that added it", but the record has no commit field (the statement says the adding commit is the freeze). Relabel [Inferred] and reword line 17.

Prompts (criterion 8): [Observed] The plain author and the dossier both get the seven public questions; the plain revision prompt is neutral; the three reader prompts are parallel in wording and limits, the may-ask and source readers both told their tokens and time are measured. I found nothing in the frozen prompts that favours one arm beyond what the protocol discloses (the dossier's larger run limits are priced by the cost term).

Summary. The win rule's arithmetic is right: the Newcombe hybrid score bound reproduces a published reference value and every test literal, the Fisher values re-derive, and the edge cases for both-zero economy, zero cost tokens and under-count samples behave as the text says. The scrub and draw are applied by one function to every arm, the draw covers the whole text, and the tally counts the first 80 claims in sample order. The freeze digests all match. The verdict is REVISE because the session runner leaves the copied credential readable by the session it protects, inside its writable working directory, with the network open and untrusted repository text in context (finding 1). Several protocol claims about enforcement are operator conventions rather than code: no Bash, one model, per-turn limits, navigation left out, and prompt instantiation (findings 2-5, 8). The scorer runs a dist the freeze does not cover (finding 10). Single-directory task answers count as correct (finding 7), and at 80 claims the truth term passes only with at most one error, which the protocol does not say (finding 11). The adoption row is missing again (finding 12). Findings 13-21 are smaller corrections to the published scrub list, the checker input, the record checks and the labels.
