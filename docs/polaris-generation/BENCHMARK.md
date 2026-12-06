# Polaris benchmark protocol and win rule

Protocol `polaris-benchmark-protocol/1`, for pursuit 2026-11-21b R1 slice 3
(`syzygy-5dhm.83`), under the move text of `syzygy-5dhm.1`. It is an
experiment's procedure, not a specification: it changes no adopted requirement
and binds no render or run. The arm record format and the win rule are in
`packages/polaris-dossier/src/benchmark-win-rule.ts`; the command is
`scripts/score_benchmark.mjs`.

This file is frozen by its SHA-256 before any arm is scored. The freeze record
`docs/evidence/syzygy-5dhm-83/protocol-freeze.json` names the digest and the
commit that added it. Every arm record names the digest it was scored under,
and the scorer refuses a record under another digest. A change to this file is
a new protocol version with a new freeze record. Results under different
digests are never compared.

## What it asks

Does a reader get more from a Polaris dossier than from a plain session's
write-up, and from asking a session that has the source? It also asks what
the dossier costs to get that. Polaris can lose, and a loss is published,
naming the dimension it was lost on.

## Arms

Every arm of one subject is at the same repository and pinned commit.

| Arm | What it is | Reach |
|---|---|---|
| `polaris` | A Polaris dossier of the subject, rendered and stored. | The run's screened clone. |
| `equal-reach` | One plain session, same model family, over the screened copy of the clone the dossier's author read. It gets the fixed prompt and the three fixed follow-ups below, with the same wall-time limit. | The screened copy. The files the run's screening withholds are absent, and a count with its denominator asserts it. |
| `full-reach` | The same plain session over the whole clone of a public corpus repository, minus only the files the unchanged secret detectors match. Owner decision 2026-11-21, in the owner's words: "Everything except detector matches". Slice 6 records the decision in this file by the commit that builds that arm. | Whole clone minus detector matches. |
| `budget-matched` | The full-reach session, given the tokens and wall time the dossier used, with free follow-ups up to that budget. | As full reach. |
| `source-reader` | No artifact. A reader answers the questions by asking a session that has the screened copy open. | The screened copy. |
| `maintainer-docs` | The maintainers' own documentation, as a ceiling. | Their documents only. |

Every published result names the arm it was won or lost against:

- A win against `equal-reach` shows that the mechanism helps.
- Only a win against `full-reach` shows an advantage over a real plain session.
- The difference between those two arms is what screening costs.

### The plain session's fixed prompt and follow-ups

The prompt, verbatim, with only the two placeholders filled:

> You are given one directory holding one repository at one commit: `<tree>`.
> Read only files under it, and nothing else on this machine. Explain this
> repository to an engineer who is new to it. Write the most useful synthesis
> you can, as plain Markdown, to `<out>`. You have at most 60 minutes.

The three follow-ups, verbatim, each sent after the session reports the file
written, each asking it to rewrite the same file:

1. Which parts of your synthesis is a new engineer most likely to misunderstand, and what would correct them? Revise the synthesis to fix them.
2. Add what the maintainers themselves write about why the project is built this way and what it gives up, naming the file each statement comes from. Revise the synthesis.
3. Add the places a new engineer would most likely need to change, and where in the tree each change is made. Revise the synthesis.

The arm's artifact is the file as it stands after the third follow-up.

## The frozen questions

The questions are fixed per subject before any arm is generated or read. They
have three parts:

- **Comprehension.** Two kinds of question count here:
  - the seven public evaluation questions of the question file (`docs/polaris-generation/question-file-v2.json`, `public.evaluationQuestions`);
  - eight held-out graded questions, which the key session writes.
  - Each question has two to four required facts.
- **Depth.** Ten to twenty non-obvious facts and trade-offs, drawn from what the maintainers wrote. Each is phrased as a question with one or two required facts.
- **Reader tasks.** Five "where would I change X" tasks. The key for each is a set of paths in the tree, and grading compares paths; nothing is judged.

A key session writes the key. It reads the screened copy and nothing else. It
never sees any arm, and its output is digested before any arm answers.

Hold-out:
- The held-out parts are never given to an authoring, inventory, editor or
  scout session.
- Within a benchmark pass, the key's bytes stay in evaluator custody until
  every arm is graded.
- A calibration key is published after scoring. It then becomes a regression
  key and never binds a pass.

## Readers, graders and claim checks

- **Readers.** Each reader is a fresh session that answers every question and
  task from one arm's text alone.
  - A dossier is converted to text over its reading path: `scripts/dossier_site_to_text.py --reader`, which leaves out the run pages and the raw source pages. The raw source pages are left out because they are the repository's files, which no other artifact reader is given either.
  - An answer the text does not support is written "not stated".
  - No reader sees two arms.
- **Readers who may ask.** These measure the answer-economy term. One reader
  starts from the dossier text and may then ask a session that has the
  screened copy. The other, of arm `source-reader`, may only ask. The reader's
  tokens and wall time per correct answer are recorded.
- **Grader.** One fresh session gets the key and every arm's answers, under
  labels drawn from a digest. It is never told which label is which arm.
  - It scores each required fact 1 if present and correct, 0.5 if partly given, and 0 if absent or wrong.
  - A wrong statement is also counted as an error.
  - The label map is written where the grader is not pointed.
- **Tasks.** Each task is scored from paths, not judged:
  - 1 when a named path equals a key path;
  - 0.5 when a named path is a directory that contains a key path;
  - otherwise 0.
- **Claims.** Each artifact gets its own claim sample.
  - The sample is a fixed-step draw of sentences: `scripts/benchmark_claim_sample.py`, with its step and offset printed.
  - The sentences go to a fresh claim checker under shuffled labels, with the tree open.
  - The checker marks each sentence `not-a-claim`, `supported`, `partly`, `contradicted` or `not-found`.
  - The first forty claims, in sample order, count; `not-a-claim` sentences are skipped.
  - An error is `contradicted` or `not-found`. `partly` is reported and is not an error.
  - Forty is a floor. Each calibration sets the claim count a pass needs, as described below.
  - Where R2's deterministic checker (`syzygy dossier verify`) can be run on an artifact, its tally is reported beside the sample.
- **Cost.** Each arm records the following:
  - tokens and wall time per session;
  - operator minutes;
  - for a dossier, the run's recorded session usage.
  - A figure that was not recorded is Unknown, never zero.

Every model rating and every model-graded figure is `[Inferred]`. The deterministic task score, the sample, and the tallies of counts are `[Observed]` over those inferred inputs.

## The win rule

Fixed here, before any score. The scorer applies it to one arm record: one
subject, the `polaris` arm, and one named opponent. Each term below is
`pass`, `loss`, `unresolved` or `unknown`.

1. **Truth.** Compared against the named plain arm.
   - The dossier's claim error rate is no higher than the plain arm's.
   - The term is `unresolved` when either sample is under its floor.
   - When the dossier's rate is higher, the term is a `loss` only if a one-sided Fisher exact test gives p ≤ 0.05; otherwise it is `unresolved`.
2. **Answer economy**, the main term. Compared against arm `source-reader`.
   - The reader who starts from the dossier and may ask must spend no more tokens per correct answer than the reader who only asks, and no more wall time per correct answer.
   - Without a source-reader measurement the term is `unknown`.
3. **Comprehension and depth with asking.** Compared against arm `source-reader`.
   - The may-ask reader's comprehension share and depth share must each be at least the tolerance times the source reader's.
   - The tolerance follows R18's schedule:
     - in calibration and in corpus passes 1 and 2, the dossier side must reach at least 0.9 times the other;
     - in passes 3 and 4, at least 1.0 times ("not worse");
     - from pass 5, at least 1.0 times on both, and strictly greater on comprehension or on depth.
4. **Cost.** Compared against the named plain arm.
   - The dossier run's total tokens must be at most 10 times the plain arm's session tokens.
   - The term is `unknown` when either figure is.

Reported beside the terms, and never judged:
- each artifact's comprehension, depth and task shares from its text alone;
- the "not stated" counts;
- the words in each artifact;
- the claim tallies.

The pilot found that a dossier read alone gives a reader less than asking
does. The rule judges orientation followed by asking, which is the product's
claim, and reports the artifact-alone share for what it is.

The verdict:
- `loss` when any term is a loss. The result names every dimension lost.
- `win` only when every term passes.
- `unresolved` otherwise. The result names each term that is unresolved or unknown.

Unknown is never a pass. A loss stands even when other terms are unknown.

## Aggregation

These are fixed before the first corpus pass:
- A benchmark claim rests on the corpus (R16), never on one repository.
- Each corpus repository has at least two dossier runs, and the rule is applied to the weaker. A single run is one draw.
- Polaris wins a pass against an opponent only if it wins on at least two thirds of the repository shapes in the corpus, and loses on none of the truth terms.
- Every result names the opponent arm and this protocol's digest.

## Calibration

A calibration runs this protocol on one repository, with whatever arms it can
measure. Its verdict is reported like any other, but it can support no claim
that Polaris wins. Its other output is the claim count per arm that later
passes need: the smallest n ≥ 40 that the normal approximation gives for a
one-sided two-proportion test at α = 0.05 with power 0.8 against the observed
error rates. The count is the floor when the dossier's observed rate is no
higher. When the rates differ by less than the sample can resolve, the truth
term is published as unresolved.

The first calibration is on Redis (`github.com/redis/redis` at
`498ecd0d6d007db11ddb3aea9428552598a78622`). Its `polaris` arm is the newest
stored site, read only: run `658f2f90`, site 1. Its opponent is one
`equal-reach` session over the screened copy that
`scripts/dossier_pilot_screened_tree.mjs` rebuilds; the script checks the copy
against the pilot manifest's counts. No source-reader, full-reach or
budget-matched arm is run in it, so its answer-economy and with-asking terms
are `unknown`, and its verdict is `loss` or `unresolved`, never `win`. Its
record is in `docs/evidence/syzygy-5dhm-83/`.

## Limits

- [Inferred] The arms, readers, graders and checkers are model sessions of one
  model family. A rating or grade is a model's judgment.
- [Inferred] A session given files on a machine can read beyond them. A
  session seeing only what its prompt names is an instruction, not an
  enforcement.
- [Observed] The public evaluation questions are in the authoring brief, so a
  dossier is written toward them and a plain session is not. The held-out
  graded questions and the depth list exist to measure past that.
