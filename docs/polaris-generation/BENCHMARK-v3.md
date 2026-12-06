# Polaris benchmark protocol and win rule, version 3

Protocol `polaris-benchmark-protocol/3`, for pursuit 2026-11-21b R1 slice 4
(`syzygy-5dhm.143`). It follows version 1 (`BENCHMARK.md`, frozen at
`993c633e…`, `syzygy-5dhm.83`) and repairs what its Redis calibration and
review found. It is an experiment's procedure, not a specification: it changes
no adopted requirement and binds no render or run.

Version 2 (`BENCHMARK-v2.md` and its parts at commit `43c7e44e9`, frozen by
`docs/evidence/syzygy-5dhm-143/protocol-freeze.json`) was reviewed before any
arm was scored. The review
(`docs/reviews/syzygy-5dhm-143/01-REVIEW-RAW.md`, REVISE) found among other
things that its session runner left the copied agent credential readable by
the session. Version 3 is version 2 with that review's repairs, listed at the
end of this file. Version 2 scored nothing: the sessions run under it are
spent, kept only as usage records, and never compared with a version 3
result.

This file is frozen by its SHA-256 before any key is written. So are the files
it names as its parts:
- the win rule, `packages/polaris-dossier/src/benchmark-win-rule-v3.ts`, with the version 1 helpers it imports;
- the scrub, claim draw, checker input and claim tally, `scripts/benchmark_claim_sample_v3.py`;
- the share and task scoring, `scripts/benchmark_v3_tally.py`;
- the session runner, `scripts/benchmark_session.mjs`;
- the scorer command, `scripts/score_benchmark_v3.mjs`;
- what shapes the Polaris arm's text and every session's tree: `scripts/dossier_site_to_text.py`, `scripts/dossier_page_classes.json` and `scripts/dossier_pilot_screened_tree.mjs`;
- every session prompt, under `docs/polaris-generation/benchmark-v3/`.

The freeze record `docs/evidence/syzygy-5dhm-143/protocol-freeze-v3.json`
names each digest. The commit that adds it is the freeze. A record scored under another
digest is refused. A change to any part is a new protocol version. Results
under different versions are never compared. Version 1 stays as it was
frozen, and its calibration stays its own result.

## What changed from version 1, and why

| Version 1 | Version 2 | Why |
|---|---|---|
| The grader and the claim checker saw each arm's own words for itself, its label markup and its run banners. | Every answer and sentence is scrubbed before a grader or checker sees it, and run chrome is dropped from the claim population. One checker session marks every arm's sentences, interleaved under neutral ids. | The review found the arms identifiable, so the grading was not blind in practice. |
| Claims were drawn by a fixed step that stopped at 80 sentences. | Claims are drawn over the whole text in a digest-keyed order. Navigation pages, citation brackets and evidence-label text are left out. | The step drew only the head of each text. The dossier gave 26 claims of 80, under the floor. |
| Each session's usage was partly unrecorded. | Every turn of every session records its model, four token counts, wall time and operator minutes. | Version 1 could not decide cost or economy. |
| The dossier arm was one stored run with no usage. | Fresh dossier runs that record usage. At least two runs per subject, and the verdict is the weaker run's. | One run is one draw. A stored run recorded no usage. |
| No source-reader or may-ask reader was run. | Both are run. | Without them the main term is always unknown. |
| The plain arm got three follow-ups. Two of them tracked the question kinds, and the plain arm did not get the public questions. | The plain arm gets the seven public questions in its prompt, as the dossier's brief does, and one neutral revision. | The follow-ups coached the plain arm towards the key. Leaving out the public questions handicapped it. |
| Truth passed whenever the dossier's rate was no higher, at 40 claims. It was lost only at Fisher p ≤ 0.05. | Truth is a non-inferiority test at 80 claims per arm. | The old pass needed no evidence, while a loss needed five errors against none. |
| Answer economy was a loss when neither reader answered correctly. Cost was a loss when the opponent recorded 0 tokens. | Both cases are `unresolved` or `unknown`, and a zero token or seconds figure in economy is `unknown` too. | Neither case is evidence about the dossier. |
| A task scored 1 if any named path matched. | A task is scored by F1 over paths, with precision counted. A top-level directory earns nothing, and a task is correct only above 0.5. | A long path list could not lose. |
| "Same model family". | Every session of a record, the key, readers, grader and checker included, names the protocol's one model, and the scorer refuses any other. | A family is not a control. |

## What it asks

It asks the same question as version 1. Does a reader get more from a Polaris
dossier than from a plain session's explanation, and from asking a session
that has the source? It also asks what the dossier costs. Polaris can lose,
and a loss is published, naming the dimension it was lost on.

## Arms

Every arm of one subject is at the same repository and pinned commit. Every
session of every arm uses the same model. In this version that model is
`claude-opus-5-5`, which is also the launched run's default.

| Arm | What it is | Reach |
|---|---|---|
| `polaris` | A fresh launched dossier run, `syzygy polaris <url> --revision <pinned commit>`, at the run limits below. Its reader text is converted with `scripts/dossier_site_to_text.py --reader`. | The run's screened clone. |
| `equal-reach` | One plain session over the screened copy (`scripts/dossier_pilot_screened_tree.mjs`), given `plain-author.txt` and then `plain-revise.txt`. | The screened copy only, enforced by the session view. |
| `full-reach`, `budget-matched`, `maintainer-docs` | As in version 1. | As in version 1. |
| `source-reader` | A reader session given the screened copy and the questions, and no text (`source-reader.txt`). | The screened copy. |
| may-ask reader | One per dossier run: a reader session given the reader text and the screened copy (`reader-may-ask.txt`). It is told to read the text first. | The text and the screened copy. |

Run limits for every dossier run of a pass:
- `--deadline PT6H`;
- `--repair-cycles 6`;
- `--questions 0`;
- `--token-budget 30000000`;
- `--turn-budget 1000`;
- `--model claude-opus-5-5`;
- `--audience "An engineer who is new to this repository and needs to understand and change it."`;
- no `--author-skip-permissions`.

An agent may start the run. A run that asks for any consent, or that asks
anything a person must answer, is stopped and reported. It is never answered.

### Sessions and what they record

Every session except the dossier run's own is started by
`scripts/benchmark_session.mjs`:
- It runs `claude -p` under `claude-opus-5-5` in a bubblewrap view holding only the paths the session is given, read-only, and its own working directory.
- It fills each frozen prompt itself and logs the template's digest and the digest of the prompt it sent.
- It allows only these tools, fixed in the runner: `Read`, `Glob`, `Grep`, `Write` and `Edit`. There is no Bash, so no session runs observed code. It starts no MCP server.
- It gives the session a private home holding a copy of the agent credential:
  - the home lies outside the session's directory and outside every path it reads;
  - every tool is denied on the home by path;
  - the home is deleted when the session ends;
  - after each turn, every file the session wrote is compared with the credential's strings without printing them, and a file holding one is deleted and fails the session.
- It refuses a working directory inside a Git work tree.

For every turn it writes one JSON line with the following:
- each model id the agent tool reports, with its four token counts, and the total over all of them, which is the session's tokens;
- the wall time it measured;
- the tool's own duration;
- operator minutes, which is 0 because an agent started the session and no person attended it.

The dossier run records its own session usage in its close record. Its tokens
are the sum of the four counts over every session. A figure that was not
recorded is Unknown, never zero.

Session wall-time limits, one per turn:
- plain author: 60 minutes, then 30 for the revision;
- key: 60 minutes;
- claim checker: 90 minutes, since it marks every arm's sample;
- grader: 60 minutes;
- reader from the text alone: 30 minutes;
- may-ask reader and source reader: 60 minutes.

A session that ends in an error or passes its limit has no artifact. Its
figures are Unknown.

## The frozen questions

The key session gets `key.txt` with the screened copy. It writes three parts:
- the seven public evaluation questions;
- eight held-out graded questions;
- twelve depth questions and five tasks.

The key's digest is recorded before any reader starts. A key that does not
hold the counts asked for is kept as written and the difference is disclosed:
its digest binds it. The questions file the
readers get is the key without its facts, paths and support. Its digest is
recorded too. Hold-out and custody are as in version 1. A calibration key is
published after scoring and never binds a pass.

## Readers, graders and claim checks

- **Artifact-alone readers.** One per artifact. Each gets `reader-alone.txt`
  and that artifact's text, and nothing else.
- **Readers who may ask.** One may-ask reader per dossier run, and one source
  reader. Each one's tokens and wall seconds are its session's totals.
- **Scrub.** Every reader answer is scrubbed before grading, by
  `benchmark_claim_sample_v3.py scrub-answers`. The patterns, case-insensitive, as the code holds them:
  - `\[(Inferred|Observed|Unknown)\]\s*` is removed;
  - `\b(?:(?:the|a|an|this|our)\s+)?(?:Polaris\s+)?(?:dossiers?|synthes[ie]s|write-?ups?)\b` and `\b(?:(?:the|a|an|this|our)\s+)?Polaris\b` become "the text";
  - each of `\breview(s|er|ers|ed)?\b`, `\bverdicts?\b`, `\bscreen(ed|ing)?\b`, `\bwithheld\b`, `\bredact`, `\bevidence view\b`, `\bstale-packet\b`, `\bcitations?\b`, `\bthe run\b` and `\bauthoring\b` becomes `[...]` in an answer, and drops a sentence from the claim population.
- **Grader.** One fresh session (`grader.txt`) gets the key's facts and every
  answer set.
  - Each answer set is under a label drawn from the key's digest, and the label map is kept where the grader is not pointed.
  - It scores each required fact 1, 0.5 or 0, and counts wrong statements.
- **Shares** (`scripts/benchmark_v3_tally.py`):
  - a part's share is the awarded points over the possible points;
  - a question's points are the mean of its fact scores, so every question weighs 1.
- **Tasks**, scored from paths and never judged:
  - Each named path is matched against the key's paths. It is a hit when it equals a key path. It is a half hit when it is a directory below the top level (it holds a `/` itself) that holds one. A top-level directory such as `src` earns nothing.
  - Recall is the best credit per key path, summed and divided by the key paths.
  - Precision is the credit per named path, summed and divided by the named paths.
  - The task score is the F1 of the two. It is 0 when nothing is named.
- **One correct answer** is one of these:
  - a comprehension or depth question whose points are at least 0.5;
  - a task whose score is above 0.5.
  - The economy term counts correct answers over all three parts.
- **Claims.**
  - Each artifact's population and draw follow `benchmark_claim_sample_v3.py sample`: whole text without navigation pages, 300 sentences at most, in digest-keyed order.
  - `checker-input` merges every arm's sample into one list under neutral ids, interleaved in a digest-keyed order, holding only ids and sentences.
  - One fresh claim checker (`claim-checker.txt`) gets that list and the tree, and marks every sentence. One checker for every arm means a strict or lenient checker is strict or lenient for every arm alike.
  - The tally counts, for each arm in its own sample order, the first 80 sentences that are not `not-a-claim`. A sentence left unmarked before the count is reached refuses the tally.
  - An error is `contradicted` or `not-found`.
  - A sample with fewer than 80 claims leaves truth `unresolved` for that run.
  - The R2 deterministic tally (`syzygy dossier verify`) is reported beside the sample, where it runs.

Every model rating and every model-graded figure is `[Inferred]`. The path
scores, the draw, and the tallies of counts are `[Observed]` over those inputs.

## The win rule

`benchmark-win-rule-v3.ts` applies it to one record: one dossier run, one
named opponent, and the may-ask reader of that run against the source reader.

1. **Truth**, against the named plain arm. Both samples need 80 counted claims, or the term is `unresolved`.
   - The term is a `loss` when the dossier's error rate is higher and a one-sided Fisher exact test gives p ≤ 0.05.
   - It is a `pass` when the one-sided 95% upper bound of the dossier's rate minus the plain rate is at most 0.05. The bound is Newcombe's hybrid score interval.
   - Otherwise it is `unresolved`.
   - The verdict reports the bound, and the claim count at which the observed rates would pass.
   - At 80 claims against 80 the pass region is narrow. Computed from the rule:
     - against 0 opponent errors, the dossier passes only with 0;
     - against 1 or 2, only with 0 or 1;
     - equal counts of 2 or more never pass.
     - In words: truth passes at 80 claims only when the dossier makes at most one error, and none when the plain arm makes none. A calibration reports how many claims its observed rates would need.
2. **Answer economy**, against `source-reader`.
   - It is a `pass` when the may-ask reader spends no more tokens and no more wall seconds per correct answer.
   - It is `unresolved` when neither reader is correct.
   - When only one reader has no correct answer, that reader's side loses.
   - It is `unknown` when a figure is missing or a token or seconds figure is zero.
3. **Comprehension and depth with asking**, against `source-reader`. Each is as in version 1, with R18's tolerance schedule.
4. **Cost**, against the named plain arm.
   - The run's total tokens must be at most 10 times the plain arm's session tokens.
   - The term is `unknown` when either total is missing or zero.

The verdict:
- `loss` when any term is lost. It names each lost term.
- `win` only when every term passes.
- `unresolved` otherwise.

Unknown is never a pass.

Each record also carries, reported and never judged, each side's wall seconds
and operator minutes.

**A subject's verdict** is the weaker of at least two dossier runs scored
against the same opponent (`subjectVerdict`). One run is weaker than another
when, checked in this order:
1. it has the worse verdict;
2. it has the lower artifact-alone comprehension share;
3. it has the higher claim error rate.

A tie goes to the lower run id. The rule sorts the runs by id itself.

## Aggregation and the corpus pass

These are fixed before the first corpus pass (`syzygy-5dhm.91`).

- **The corpus.** Every public entry of `docs/polaris-generation/dossier-corpus-v2.json` (`C01`–`C11`, eleven repositories, eleven shapes), each at its pinned commit.
  - The owned and synthetic entries are left out. Agent-started runs are allowed on public repositories only.
  - A repository whose run is refused, or that fails before rendering, is counted as not won. Its reason is named.
- **The pass budget.**
  - For each repository:
    - two dossier runs at the run limits above;
    - one plain session per opponent arm;
    - one key session;
    - an artifact-alone reader per artifact;
    - one may-ask reader per run;
    - one source reader;
    - one grader;
    - one claim checker per artifact.
  - A pass's token ceiling for dossier runs is therefore 22 × 30,000,000.
- **Winning a pass.** As in version 1, Polaris wins a pass against an opponent only if both of these hold:
  - it wins on at least two thirds of the repository shapes;
  - it loses no truth term.
- Every result names the opponent arm and this protocol's digest.

## Calibration

A calibration runs this protocol on one repository. It can support no claim
that Polaris wins. Its other outputs are:
- the claim count the observed rates need;
- each arm's measured cost;
- what to repair before the corpus pass.

The second calibration (the first under version 3) is on Redis (`github.com/redis/redis` at
`498ecd0d6d007db11ddb3aea9428552598a78622`, corpus entry `C01`). It runs these
arms:
- two fresh dossier runs;
- one `equal-reach` plain session;
- one source reader;
- the may-ask and artifact-alone readers.

It runs no `full-reach`, `budget-matched` or `maintainer-docs` arm. Its record
and every session's usage are in `docs/evidence/syzygy-5dhm-143/`.

Its two dossier runs were started after version 2 was frozen and before this
version was. Their run limits, model and audience are the ones above, which
version 3 keeps unchanged, and no part of either run reads any file of this
protocol. They are therefore runs of this version's `polaris` arm. Every other
session of the calibration is run under version 3, after its freeze.

## Limits

- [Inferred] Every rating, grade and claim check is a model's judgment, by the same model that wrote the arms.
- [Observed] The session view enforces what a benchmark session can read. Its network is left open, as in a launched run's views, so a session could still reach the web through the agent tool. Nothing records that it did not.
- [Observed] The dossier author's view holds the whole one-commit clone read-only, and screening applies to what the dossier renders and cites. The plain arm reads the screened copy, so `equal-reach` gives the plain arm no more reach than the author had, and possibly less: 1,643 of the 1,861 files at the Redis commit.
- [Inferred] Each session has its own agent-credential copy and the network. The runner denies every tool on the credential's home and purges any copy found in the session's output, but the protection is the agent tool's permission rules, not the operating system.
- [Inferred] Unbracketed epistemic words ("Unknown", "inferred from") and a dossier's own phrasing survive the scrub and may still mark the Polaris arm to a grader or checker.
- [Observed] The dossier's author reads the public questions in its brief, and the plain arm now gets them in its prompt. The held-out and depth questions remain unseen by both.
- [Inferred] The scrub is a fixed word list. An arm that names itself in other words can still be identified, and the list is published so that a reader can check it.
- [Inferred] The non-inferiority margin of 0.05 is a choice, not a finding. A stricter margin needs more claims per arm, and the calibration reports how many.

## Repairs from the version 2 review

Each finding of `docs/reviews/syzygy-5dhm-143/01-REVIEW-RAW.md`, by number, and
what version 3 does about it:

1. The credential copy now lies outside the session's directory. Every tool is denied on it by path. Session output is purged of any copy. A working directory inside a Git work tree is refused. The residual risk is stated in Limits.
2. The tool list is fixed in the runner and logged per turn.
3. Each turn has its own wall-time limit. The runner fills the frozen templates itself and logs both digests.
4. Tokens are summed over every model the tool reports, and each model is logged with its counts. The session's model is the runner's fixed `claude-opus-5-5`.
5. The record names the models of every session, the key, readers, grader and checker included. Each must be `claude-opus-5-5`. A side that ran may not be empty.
6. A zero token or seconds figure makes economy `unknown`.
7. A top-level directory earns no task credit, and a task is correct only above 0.5.
8. Navigation pages are left out of the claim population.
9. The text converter, page classes and screened-tree builder are frozen parts.
10. The scorer bundles the frozen rule source and runs that, not a build output.
11. The pass region at 80 claims is stated in the truth term.
12. The adoption row is added with this version.
13. The scrub patterns are published as the code holds them.
14. The checker gets only ids and sentences, under neutral ids, from a `checker-input` command.
15. A tally refuses a sentence left unmarked before 80 claims are counted, and reports how many it checked against the sample size.
16. A tally above 80 counted claims is refused.
17. The rule sorts runs by id before choosing the weaker.
18. A fact the grader left unscored, or a score other than 0, 0.5 or 1, refuses the score.
19. Wall seconds and operator minutes are carried in the record, reported and never judged.
20. One checker session marks every arm's sentences, interleaved.
21. The freeze record's statement is labelled `[Inferred]`, and it names no commit of its own.
