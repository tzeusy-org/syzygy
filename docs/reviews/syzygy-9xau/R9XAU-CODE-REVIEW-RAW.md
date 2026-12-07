# R9XAU-CODE review of syzygy-9xau (live scorecard instrument v2)
Verdict: REVISE
Reviewed commit: 1e9714124
Diff: a48b8a027..1e9714124

Reviewer: fresh-context code and instrument review. Worktree `.worktrees/parallel-agents/syzygy-9xau`, HEAD `1e72dae35` (the
mutation-record commit on top of the subject; `git diff --stat 1e9714124 1e72dae35` touches only
`docs/evidence/syzygy-9xau/mutants-2026-12-07.json`) [Observed]. No repository file was edited.

## What was checked

- [Observed] `scripts/dossier_live_scorecard.json` is unchanged over the diff (`git diff --quiet a48b8a027 1e9714124 -- <file>` exit 0);
  its SHA-256 at 1e9714124 is `c48232561be2…bf6b95`, the literal the tests pin. Version 2's bytes hash to `76c158a17428…0da2aba`, the
  literal in `live-scorecard-v2.test.ts:22`.
- [Observed] Criterion 1, by differential: I copied `live-scorecard.ts` at `a48b8a027` to a scratch directory (outside the repo, imports
  rewritten to the worktree's unchanged siblings) and scored version 1 with both the base and the new module over four input sets (the six
  committed fixture records with all four fixture grades; five synthetic records over 2.0.0, 3.0.0 and 4.0.0 with one other-pin run and four
  grades; both together; empty). `JSON.stringify` of the two results was identical in 4 of 4 cases (lengths 3715, 3856, 5536, 1865). So
  version 1's members, order and values are unchanged for these inputs. The one v1-visible change is the refusal text for a document of
  neither format (`live-scorecard.ts:369`, test updated at `live-scorecard.test.ts:79`); that is a reading refusal, not scoring output.
- [Observed] Criterion 2: the four admitted rows of version 2 (`dossier_live_scorecard-v2.json:14-35`) match `git show 1e9714124:` sha256 of
  the v2, v3, v5 and v6 policy files; the test at `live-scorecard-v2.test.ts:67-71` re-hashes the committed bytes. Admission still matches
  path, version and SHA-256 together (`live-scorecard.ts:457-458`, unchanged).
- [Observed] Policy bytes, leaf-by-leaf (Python walk of every JSON leaf, `successor` and `policyVersion` set aside): v3→v4 differs only in
  `publicSourceScope.sourceVisibility.agentSessions` and `publicSourceScope.rawBodyHandling.rule`; v5→v6 differs only in the same two;
  v3→v5 differs only in `withheldTokens` (decision, decisions removed), `withheldStems` (decision removed),
  `rules[5].governanceTextTokens` (decision, decisions added) and `contentClassification.indeterminate`; v2→v3 is appended extensions,
  file names and prefixes (the readmission). So the comparability text's "6.0.0's classification and screening lists are 5.0.0's member for
  member" and its account of the decision-token move are accurate against the bytes.
- [Observed] "a run record bound to version 4.0.0 is one no init wrote" matches A-431 ("one naming 4.0.0, which no init bound, is refused
  fail-closed") and `policy-snapshot.ts:24` and `:53`.
- [Observed] Partitioning: `partitioned` format requires distinct paths and versions (`live-scorecard.ts:387-390`), admission matches the
  full triple, so keying partitions by `policyVersion` alone (`:540-544`) cannot merge two admitted policies. No share is computed over
  `scored` as a whole in format 2; `runs`, `otherPin`, `notScored`, `supplied` and `gradesUnused` are cross-policy lists and counts, not
  shares.
- [Observed] Tests: `npx vitest run` over both files, 43 passed (27 + 16). Expected values in `live-scorecard-v2.test.ts` are literals
  (digests, policy rows, partition objects); only `readQuestions`/`scoreLiveCorpus` are imported. The partition tests would fail under
  pooling: the 6.0.0 partition expects `scoredRuns: 3` and `questions: 8` with the 3.0.0 run excluded (`:231-247`). The mutation record at
  1e72dae35 stores `old`/`new`, the commit and 16 of 16 `killed: true`, including M07/M08 (partition filter removed) and M12 (a partition
  dropped).
- [Observed] Criterion 4: format 2 output carries `policyVersion` strings, run ids, entry ids, shape slugs and counts; no path, question
  text or record text. Unknown shares carry no question tally beside them (`tallied`, unchanged). Run counts (`scoredRuns`, `gradedRuns`,
  `otherPinRuns`) stand beside an Unknown share as in version 1; that is the inherited design, which the protocol's "carries no count beside
  its Unknown" refers to as the mark tally [Inferred from the v1 tests, which pin the same shape].
- [Observed] Criterion 6: no path under `openspec/**` or `.syzygy/**` is in the diff; no text labels anything owner-approved. "the owner's
  ruling on syzygy-3efd.102, \"Stop withholding them\"" matches v5's `successor.decisionRecords.ownerRuling` and A-429.
- Decision soundness [Inferred]: per-policy partitions with no pooled figure, and 4.0.0 dropped, is sound. Dropping 4.0.0 loses nothing
  real (no init bound it; the runtime refuses such records), and partitioning is the conservative answer to a classification change that
  plausibly moves the when/extending marks. Partitioning 2.0.0 apart from 3.0.0 is stricter than version 1 and is justified by the
  readmission.

## Findings

1. **blocking** — `scripts/dossier_live_scorecard-v2.json:13`, reason (b) of `policy.comparability`, is not accurate against the policy
   bytes, and the file is frozen and digest-bound, so it cannot be corrected after merge without a version 3.
   - [Observed] "5.0.0 and the earlier versions carry the text that briefs require agents to keep screening and exclusion in their own
     reads." 4.0.0 is an earlier version and carries the D11 text (the same paragraph says 6.0.0 "carries 4.0.0's two D11 texts").
   - [Observed] "those two differ in the session's read boundary alone": v5's own `successor.predecessor.relation` says it keeps 3.0.0's
     agentSessions and rawBodyHandling texts "only because the running screen implements them; this retracts nothing of D11 … Where those
     texts differ SEC-2 and SEC-5 as amended by D11 govern, with REQ-polaris-generation-033's D11 disclosure applying whatever policy a run
     binds." So under 5.0.0 the governing session read boundary was already D11's; what changed with 6.0.0 (A-431) is the policy text and
     the runtime's *delivery* of the raw-read disclosure ("which the runtime did not do"), which lands in the run record, the appendix and
     every page's machine form. [Inferred] That delivered disclosure is on the site a grader reads, which is a better-founded reason not to
     pool 5.0.0 with 6.0.0 than a read-boundary difference the 5.0.0 bytes disclaim.
   - The decision (no pooling of 5.0.0 with 6.0.0) stands; only its stated reason is wrong.
   - Repair: before merge, rewrite (b), for example: "6.0.0 carries 4.0.0's two D11 texts and lands with the delivered raw-read disclosure
     (A-431): the run record, the appendix and every page's machine form state that the authoring session read the raw clone unscreened.
     5.0.0, 3.0.0 and 2.0.0 carry the earlier texts; 5.0.0 defers to D11 where they differ (its successor relation), but no 5.0.0 run carried
     the delivered disclosure. 6.0.0's classification and screening lists are 5.0.0's member for member, so the two differ in policy text and
     in the disclosure the site carries; whether that changes what a grader finds is not measured, so they are not pooled either." Then
     update `V2_SHA256` (`live-scorecard-v2.test.ts:22`), the phrase list at `:90-91` if a pinned phrase moves, and re-run and re-record the
     rule-6 round (its `subjectSha256` for the v2 file changes; M14's `old` fragment must still occur once).

2. **note** — `scripts/dossier_live_scorecard-v2.json:13`, reason (a): "Such records often carry what the when and extending questions
   ask" is an unmeasured claim stated without a label, in a file whose other claims are checkable against bytes. Also "a Nygard-named ADR
   that a 2.0.0 or 3.0.0 run withheld" covers only ADRs whose file name carries the word (v5 `decisionRecords.what`: "named like
   0001-record-architecture-decisions.md"); a docs/adr/ record not so named was governance-text already. Repair (in the same edit as
   finding 1, since both change the frozen bytes): "… a Nygard ADR whose name carries decision or decisions …" and "Such records may carry
   what the when and extending questions ask (Inferred, not measured), so …".

3. **note** — `scripts/dossier_live_scorecard.mjs:15` still says `--score` prints "the scorecard (polaris-live-scorecard/1)"; with the new
   default (`:28`) it prints `polaris-live-scorecard/2`. Repair: "print the scorecard (polaris-live-scorecard/2 under the default version 2,
   polaris-live-scorecard/1 under version 1) as JSON".

4. **note** — `packages/polaris-dossier/src/live-scorecard.ts:10` still names only `scripts/dossier_live_scorecard.json` as "the frozen
   questions file", and `:15-17` says a run is scored when it binds "an admitted successor policy" and that one bound to version 1 is not
   scored, without mentioning 4.0.0 under version 2. The new paragraph at `:20-24` covers version 2, so this is wording only. Repair: "the
   frozen questions file (version 1 `scripts/dossier_live_scorecard.json` or version 2 `scripts/dossier_live_scorecard-v2.json`, each bound
   by the SHA-256 of its exact bytes)".

5. **note** — Two governed disclosures now describe a gap this change closes: `openspec/changes/dossier-raw-read-disclosure-delivery/design.md:47`
   ("admits policies up to 4.0.0, so runs bound to 5.0.0 or 6.0.0 are li…") and `openspec/changes/dossier-decision-records/design.md:23`
   ("whose admitted policy list ends at 4.0.0"), plus R-D11-DELIVERY-1 finding 5 (`docs/reviews/syzygy-bvtl/R-D11-DELIVERY-1-RAW.md:51`,
   raw, never edited). AGENTS.md asks that staleness be marked at the stale sentence. Repair: record in the bead (and, if those design files
   are edited, as an ordinary adoption with its row) a dated note at each design.md sentence: "Closed 2026-12-07 by syzygy-9xau:
   scripts/dossier_live_scorecard-v2.json admits 5.0.0 and 6.0.0, scored per policy; version 1 is unchanged." Leave the raw untouched.

Counts: 1 blocking, 4 notes.
