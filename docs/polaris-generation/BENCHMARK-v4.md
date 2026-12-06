# Polaris benchmark protocol and win rule, version 4

Protocol `polaris-benchmark-protocol/4`, for pursuit 2026-11-21b R1 slice 5
(`syzygy-5dhm.144`). It follows version 3 (`BENCHMARK-v3.md`, frozen by
`docs/evidence/syzygy-5dhm-143/protocol-freeze-v3.json`) and repairs what
version 3's Redis calibration found. It is an experiment's procedure, not a
specification: it changes no adopted requirement and binds no render or run.

Everything version 3 says holds for version 4 unless this file changes it.
Where this file is silent, read `BENCHMARK-v3.md`; where they differ, this
file holds. Results under different versions are never compared, and version
3's Redis result (a loss on both runs) stays its own result.

This file is frozen by its SHA-256 before any key is written. So are the files
it names as its parts:
- the win rule, `packages/polaris-dossier/src/benchmark-win-rule-v4.ts`, with the version 1 helpers it imports (`benchmark-win-rule.ts`);
- the scrub, claim draw, checker input and claim tally, `scripts/benchmark_claim_sample_v4.py`;
- the share and task scoring, `scripts/benchmark_v4_tally.py`;
- the session runner, `scripts/benchmark_session_v4.mjs`;
- the scorer command, `scripts/score_benchmark_v4.mjs`;
- the shared clone, `scripts/benchmark_screened_clone_v4.py`, and the counts the checker gets, `scripts/benchmark_tree_facts_v4.py`;
- what shapes the Polaris arm's text and the screened tree: `scripts/dossier_site_to_text.py`, `scripts/dossier_page_classes.json` and `scripts/dossier_pilot_screened_tree.mjs`;
- every session prompt, under `docs/polaris-generation/benchmark-v4/`.

The freeze record `docs/evidence/syzygy-5dhm-147/protocol-freeze-v4-r5.json`
names each digest (see "Freeze history" for the four earlier records). The commit that adds it is the freeze. A record scored
under another digest is refused, and a change to any part is a new version, with one exception: a session-runner fix that changes
only what a turn's log records, and no rule, prompt, sample, score or what a session is given, is a refreeze of this version,
recorded under "Freeze history" (the fifth freeze is one). That exception is itself a change to this
version's versioning rule, adopted with the fifth freeze (`AGENT-ADOPTIONS.md`, the `syzygy-5dhm.147` row), not by this sentence alone:
it moves no figure a score reads, since a refreeze changes no rule, prompt, sample, score or session input, and every score still names
the freeze it ran under.

## What changed from version 3, and why

| Version 3 | Version 4 | Why |
|---|---|---|
| The dossier author and inventory read the whole one-commit clone; the plain arm, readers and checker read the screened copy (Redis: 1,861 files against 1,643). | One shared clone: a one-commit Git repository holding exactly the screened tree. The dossier run is started on it (`--clone`), and every other session reads it. | Reach was not equal. Giving the plain arm and checker the raw clone instead would send files the secret screen withholds to new sessions; version 4 narrows the author instead. |
| A table row was sampled as a bare line of cells (`\| tests/ \| 3 \| 57661 \|`), and most not-found errors were such rows (Redis: 6 of 8 and 9 of 15). | A row is drawn with its table's header and heading: `Table under "Partition": Part: tests/; Files: 3; Bytes: 57661`. The checker also gets a counts file over the same tree. | A bare row states nothing a checker can test. Dropping statistics rows would hide them; pairing them with their header makes them checkable. |
| A Syzygy derivation note was sampled as a claim of its own, and stripped of nothing. | A derivation note is cut out of the text and kept, never shown to the checker, as the basis of the sentence it follows. A `not-found` sentence whose basis shows its derivation completely is tallied `derivedShown`, not as an error. | A claim the checker cannot confirm from the same reach is an error unless it is derived and shows how. The rule is mechanical, applies to every arm alike, and its count is reported. |
| `--token-budget 30000000` was declared, and the runs counted 61.4M and 45.8M. | Every budget is stated in counted tokens (input + output + cache creation + cache read, as the run's session usage counts them), `--token-budget 100000000`, and the corpus budget is recomputed. | The budget is shown to the author and never enforced, and it was stated in a unit nothing counted. |
| Session models were recorded in `run.json` and in each benchmark turn. | The same, with the gap named: see "Models". | The dossier's per-session usage carries no model id by its specification. |
| The plain arm's text was the revised text alone. | The plain arm's first-turn text is kept and read as the sensitivity arm, reported and never judged. | To show what the one revision turn adds. |
| The sampler's selftest had no bare "Polaris" case, and a mutant of that pattern survived. | The selftest has it, and a scrub replacement is capitalized only where a sentence starts. | Rule 6. |

## Arms and the shared clone

For each subject, before any session of it starts:
1. The screened tree of the pinned commit is built by `scripts/dossier_pilot_screened_tree.mjs`, with a manifest naming the subject, the commit, and the dossier run's own screening policy (`.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v3.json`, `dossier-declared-source/3.0.0`, the policy `packages/polaris-dossier/src/policy-snapshot.ts` binds), configured `projectDocumentation: true, visibility: public`. The first run writes nothing and reports the counts; they go into the manifest, and the second run writes the tree and must reproduce them.
2. `scripts/benchmark_screened_clone_v4.py` makes the shared clone from that tree and the JSON the build printed: one commit, fixed author and date, every blob byte-identical to the tree. It refuses a tree whose file count or bytes differ from what the build wrote, so a raw clone passed by mistake is refused.
3. `scripts/benchmark_tree_facts_v4.py` writes the counts file from the shared clone.

| Arm | What it is | Reach |
|---|---|---|
| `polaris` | A fresh launched dossier run, `syzygy polaris --clone <shared clone> <url>`, at the run limits below. Its reader text is converted with `scripts/dossier_site_to_text.py --reader`. | The shared clone. The run screens it again, as a private repository (its commit is not the remote's trunk), so the dossier may see fewer files than the plain arm, never more. The run's own screen counts are recorded. |
| `equal-reach` | One plain session over the shared clone, given `plain-author.txt` and then `plain-revise.txt`, with `--keep` on its output. | The shared clone. |
| sensitivity | The `equal-reach` session's first-turn text, kept by `--keep` before the revision. Read alone, graded and claim-checked like an arm, but by its own grader and its own claim checker, so that no checker or grader sees two near-identical texts side by side; reported, never judged. | As `equal-reach`. |
| `source-reader` | A reader session given the shared clone and the questions, and no text. | The shared clone. |
| may-ask reader | One per dossier run: the reader text and the shared clone. | The text and the shared clone. |

`full-reach`, `budget-matched` and `maintainer-docs` are as in version 1; none
is run in a calibration.

**Follow-ups, by design.** The plain arm gets one fixed, hint-free revision
turn (`plain-revise.txt`) and nothing that tracks the questions; the dossier
gets its own review loop, which is part of what Polaris is. No reader is given
the key's kinds. The sensitivity arm shows how much the plain arm's one
revision moves its own figures.

Run limits for every dossier run of a pass:
- `--deadline PT6H`;
- `--repair-cycles 6`;
- `--questions 0`;
- `--token-budget 100000000`, in counted tokens; declared to the author and not enforced (the brief says Syzygy cannot observe or enforce it);
- `--turn-budget 1000`;
- `--model claude-opus-5-5`;
- `--audience "An engineer who is new to this repository and needs to understand and change it."`;
- `--clone <the shared clone>`; no `--revision`; no `--author-skip-permissions`.

An agent may start the run on a public repository. A run that asks for any
consent, or anything a person must answer, is stopped and reported, never
answered.

## Sessions, models and budgets

Every session but the dossier run's own is started by
`scripts/benchmark_session_v4.mjs`, which is version 3's runner reading the
version 4 templates, with `--keep`. Its enforcement and limits are version 3's.
Its logging is version 3's until the fifth freeze, which adds what a failed
turn records: the sandbox's exit code and signal (bubblewrap's process status),
any spawn error code, the agent tool's error flag, a cause (`usage-limit` when
stderr, or the result of a reply flagged as an error, uses the agent tool's
usage-limit wording, else `Unknown`, or `timed-out`, `no-reply`,
`credential-copy-deleted`), the screened tails of the reply's `result`, of
stderr and, when stdout held no reply, of stdout, and `usage: Unknown` with a
reason when no usage was reported. A turn that exits non-zero fails, as
before, whatever the reply says.

**Models.** Each benchmark session's turn log names every model the agent
tool reported for it. The dossier run declares its model in `run.json`
(`--model claude-opus-5-5`), and its close record's `sessionUsage` counts each
role's tokens; by its specification that member carries only numbers, closed
labels and fixed reasons, so it names no model. The models each role's
session actually used are in the transcripts in the run's private agent homes,
which also hold the copied agent credential; this project keeps agent
sessions out of those homes, so the benchmark does not read them. A record's
`models.polaris` is therefore the declared model, and the per-session model of
a dossier run is Unknown (`no-per-session-model`), stated in the calibration or
pass result. Recording it needs an amendment of the session-usage requirement
(a closed label per role), which this protocol does not make.

**The Syzygy commit.** Which claims are derived-shown depends on the notes the
Syzygy renderer writes, and the renderer is not frozen here. Every calibration
or pass result names the Syzygy commit each dossier run used, and a pass does
not aggregate runs made at different Syzygy commits.

**Budgets, in counted tokens.** A counted token is one of the four kinds the
agent tool reports and both sides sum: input, output, cache creation and cache
read. Cache reads dominate: [Observed] 96.9% of 61,425,872 and 96.8% of 45,842,536 in version 3's two Redis runs (the `sessionUsage` of each run's `record.json`, summed over the four roles).
- per dossier run: 100,000,000 declared; a run over it is reported as over, never stopped by the benchmark. The figure is above the largest run version 3 measured (61.4M on Redis), so it declares what such runs spend rather than a cut the author would have to meet; the brief shows it as a token count with no unit, and the author is not told it counts cache reads;
- per subject, benchmark sessions: at most 40,000,000 (version 3's Redis sessions counted about 21M);
- a corpus pass (eleven subjects, two runs each): 11 × (2 × 100,000,000 + 40,000,000) = 2,640,000,000 counted tokens. A pass that reaches it stops starting new subjects, and every subject not run is counted as not won.
Every calibration or pass result reports each side's four kinds beside the totals the rule judges. No script keeps the running total: the operator sums the turn logs and each run's `sessionUsage` before starting each subject.

## Claims

The population, draw and tally are `benchmark_claim_sample_v4.py`'s, whose
docstring holds the rules exactly. In words:
- pages are joined with a page break, which ends every table, scope and open code fence;
- a heading is a Markdown heading (one to six `#` and a space); `#define X 1` is text, and a setext heading (a line of `=` or `-` under text) is read as prose in every arm;
- a table row is drawn as one sentence with its header's column names and its heading; the header row is not drawn, nor a rule row. A row with another number of cells than the header starts a new table. Two tables of the same width with only blank lines between them are read as one; the converter marks no table end. A heading naming Syzygy is written as `""`;
- a derivation note is `Derived by Syzygy` (and an optional bracketed label) or a bracketed label, then `Evidence:`; a bare `Evidence:` is not one. It is cut from its line up to the first `revision <commit>.` within its sentence, or else to its first sentence end, and kept as the basis of the sentence it follows. Each sample records how many notes were cut from its text and their words;
- a paragraph opening `Computed by Syzygy` or `Derived by Syzygy` that names a revision is a scope basis for its own sentences and for every table row after it, to the next heading at its level or above (to the first heading, for one before any heading). Prose after it does not take it;
- the checker input holds only neutral ids and sentences, as in version 3: no basis reaches the checker.

The checker (`claim-checker.txt`) gets the shared clone and the counts file.

**The derived-shown rule.** A counted sentence the checker marks `not-found`
is tallied `derivedShown`, not `notFound`, when one of its bases:
1. names a rule and its version, as Syzygy writes them: `by rule <name> version <n>`, a list of such, or `by rule <name>, each at version <n>`, a rule name being lower-case words joined by hyphens;
2. names `revision <the shared clone's commit>`, the revision the run read;
3. names, in any of five phrasings (`source path X;`, `declared in X,`, `file text of X at`, `line N of X,`, `lists a file at X;`), only paths that exist in the shared clone outside its `.git`. A path in another phrasing is not checked, and a basis that names no path, as every scope basis does, meets this condition.

A `contradicted` sentence stays an error whatever its basis. In the truth
term a `derivedShown` claim counts exactly as a `supported` one does: it is
one of the 80 counted claims and not an error. The tally splits it by an own
note or a scope basis alone, and the verdict reports `truthIfDerivedCounted`,
the truth term as it would be with every derived-shown claim counted as an
error, beside the judged term.

What this rule is and is not:
- [Observed] It was designed after version 3's Redis errors were seen, to answer them. [Inferred] Replayed over version 3's Redis tallies with every table-row and derived not-found exempt (the review's replay, `docs/reviews/syzygy-5dhm.144/01-REVIEW-RAW.md` finding 3), run 1 would go from 8/80 (a truth loss) to 2/80 (no loss) and run 2 from 15/80 to 5/80 (still a loss). That is why the counted-as-errors term is reported beside it.
- It is the same text rule for every arm, but in practice only the Polaris arm can earn it: no plain prompt tells the plain arm the note's form or the shared clone's commit.
- It is a text pattern, not provenance. A sentence the dossier's author wrote with such a note, or a table the author wrote below a Syzygy scope paragraph within its section, earns it as Syzygy's own would.
- It exempts a claim because the dossier says how it was derived, not because the derivation is right. A derived figure the checker can test against the tree or the counts file and finds wrong is still `contradicted`.

## The win rule

`benchmark-win-rule-v4.ts` keeps version 3's terms, thresholds, the weaker-run
rule and the subject rule, and changes three things:
- each claim tally carries `derivedShown`, and its five counts must sum to `sampled`; the verdict reports it per arm, and `truthIfDerivedCounted`;
- a record may carry `sensitivity` (the first-turn text's artifact-alone figures and claim tally), reported in the verdict and never judged.

## Calibration

The third calibration (the first under version 4) is on `psf/requests`
(`https://github.com/psf/requests` at
`6e83187b8feb273ed4c6cdab5efd8d54901dfab3`, corpus entry `C02`): a Python
library of 129 files, a different shape and language from Redis, so the
protocol is not tuned to one repository. It runs:
- two fresh dossier runs on the shared clone;
- one `equal-reach` plain session, its first-turn text kept as the sensitivity arm;
- one key, one source reader, the may-ask and artifact-alone readers, one grader and one claim checker.

Every session of it, the dossier runs included, starts after this version is
frozen. Its record and every session's usage go to
`docs/evidence/syzygy-5dhm-144/`. A calibration supports no claim that Polaris
wins; it reports the claims its rates would need, each arm's measured cost,
and what to repair before the corpus pass.

## Limits

- [Inferred] Every rating, grade and claim check is a model's judgment, by the same model that wrote the arms.
- [Inferred] The shared clone's commit is not the subject's upstream commit; its tree is the screened tree of that commit. The dossier names the shared clone's commit as its revision (`packages/polaris-dossier/src/polaris.ts`, `setUp`, takes the clone's HEAD); the calibration records which it named.
- [Inferred] The dossier run screens the shared clone again as a private repository; any file it withholds that the plain arm reads narrows the dossier's reach, and the record reports the two counts.
- [Inferred] File modes are not kept: the clone builder writes every file as mode 100644 (`benchmark_screened_clone_v4.py`; its selftest's pinned tree id holds the modes), so no session can see which files were executable.
- [Inferred] `derivedShown` exempts a not-found claim on the evidence that the dossier says how it derived it, not that the derivation is right; a wrong derived figure the checker can test is still `contradicted`. The counts file lets the checker test most counting claims, so the exemption is meant for what it cannot reach, such as what Syzygy's own sessions read.
- [Inferred] The scrub is a fixed word list, as in version 3, and unbracketed epistemic words may still mark the Polaris arm.
- [Observed] The session view enforces what a benchmark session can read; its network is left open, as in version 3.

## Repairs of version 3's calibration findings

Each item of `syzygy-5dhm.144`, and what version 4 does:
1. Statistics rows: drawn with their headers, checkable against the counts file, and a not-found claim that shows its derivation is `derivedShown` by a fixed rule, reported, never silently dropped.
2. Equal reach: one shared clone for every session, the dossier run's included.
3. Budgets: stated in counted tokens; the run budget is 100M, and the corpus budget is recomputed above.
4. Model ids: named per benchmark session; for the dossier's sessions, Unknown with a stated reason (their only record is in the agent homes, which the benchmark does not open) until the session-usage requirement records them.
5. The sampler's selftest scrubs a bare "Polaris", and a scrub replacement is capitalized only where a sentence starts.

## Repairs from the version 4 review

Each finding of `docs/reviews/syzygy-5dhm.144/01-REVIEW-RAW.md` (REVISE, over
`9a5e01d09`), by number, and what was done before the freeze:
1. Scope boundaries: selftest cases now fail when a scope crosses a same-level heading, a page break or (for a scope before any heading) the first heading; a scope before any heading now closes there. The scope still reaches author tables in its section; that is disclosed under the rule, and the tally splits scope exemptions from own-note ones.
2. A note needs its `Derived by Syzygy` or bracketed-label prefix, and one with no revision ends at its first sentence end; the protocol states the rule as the code applies it, and each sample counts the notes cut and their words.
3. The protocol says a derived-shown claim counts as a non-error inside the 80, discloses that the rule was designed after the version 3 errors, and the verdict reports the truth term with them counted as errors.
4. Condition 3 is stated exactly; `.git` is excluded; each of the five phrasings has a selftest case; a rule name must be hyphenated and follow `by`, so prose about "a rule of thumb" does not pass.
5. The practical asymmetry and the text-pattern nature of the rule are disclosed; the tally reports derived-shown by kind. Provenance through the converter is not done: the converter is a frozen version 3 part.
6. A row of another width starts a new table, with a selftest case; same-width adjacent tables remain one, disclosed.
7. The dossier's per-session models stay Unknown: they are in the agent homes, which hold the copied credential and which the benchmark does not open.
8. Both claims are relabelled [Inferred] with their anchors, and the cache-read figure cites its records.
9. The clone builder takes the build's JSON and refuses a tree whose counts differ, pins literal commit and tree ids computed independently, passes paths as `./<path>` and the index NUL-terminated, and refuses an empty directory.
10. The reason for 100M and the brief's missing unit are stated; no ledger script is added, and the operator sums before each subject.
11. A heading naming Syzygy is not written into a row; the sensitivity arm gets its own checker and grader.
12. The win rule's tests refuse a sensitivity share above its possible points and a negative word count.
13. Results name each run's Syzygy commit, and a pass does not aggregate across Syzygy commits.
14. A page break closes an open fence; setext headings are disclosed; the integration test's comment no longer says every selftest runs mutations.

## Freeze history

- [Observed] The first freeze, `docs/evidence/syzygy-5dhm-144/protocol-freeze-v4.json` at commit `807071712`, bound nothing: no key, session or dossier run of this version was started under it. Building the calibration's shared clone under it was refused by the clone builder itself (`the commit does not list exactly the tree's files`): it compared Git's byte-ordered path list with its own path-ordered walk, which differ whenever a name such as `docs-x` sorts beside a directory `docs/`. Its partial output was removed.
- The builder now compares the two path lists as sets and builds under a working name that it renames only once verified; its selftest holds a file that sorts differently in the two orders. Every part was then frozen again, in `protocol-freeze-v4-r2.json` at commit `c57c373a4`. The first record is kept unedited.
- [Observed] The second freeze bound nothing either. Both calibration dossier runs were started under it, and both stopped at the run's `init`, before any session or key, with `HEAD is not detached at 2dd795016eef…; the clone must hold the consented commit alone`: the builder's clone carried a branch ref and `.git/info/attributes`, which `packages/polaris-dossier/src/clone-shape.ts` refuses. No session was started.
- The builder now hands over the form `init` admits: a repository made with an empty template, the one commit fetched into it alone and checked out detached, every file then rewritten from the committed bytes and hashed again. The integration test builds a clone and passes it through `cloneGitDirShape` and `cloneStoreShape`, the two checks `init` runs. Every part was frozen a third time, in `protocol-freeze-v4-r3.json` at commit `1f2a54e44`.
- [Observed] The third freeze bound nothing either: PR review before any version 4 run found a destructive refusal when a pre-existing `.final` directory existed, a `.final` cleanup gap in the selftest, unencoded `file://` fetch paths on `%`, a missed `sub/.git` regular-file check, and revisionless derivation notes scanning past sentence boundaries. Every defect was repaired and pinned by tests, and every part was frozen a fourth time, in `protocol-freeze-v4-r4.json`. All three earlier records are kept unedited.
  - *Corrected 2026-12-07 (`syzygy-5dhm.147`): the sentence above says the third freeze "bound nothing" and was reviewed "before any version 4 run", and `protocol-freeze-v4-r4.json` and row A-416 say of the earlier freezes "no session or key ran". [Observed] Both are wrong for the third freeze; the record is `docs/evidence/syzygy-5dhm-147/calibration-r3-usage.json` (the runner's turn log, unchanged, with its SHA-256, and both runs' identifiers and ends).* The psf/requests calibration was started under the third freeze (Syzygy `1f2a54e44`): two dossier runs (`run-27945a31…`, which ended at its deadline in its fidelity step, and `run-7de9ded9…`, which closed), and the key, plain, source-reader and artifact-alone r2 sessions, which ended ok. The artifact-alone plain and sensitivity sessions, the may-ask r2 session and the sensitivity claim checker failed; the graders, the main checker and the r1 readers never ran. No term was scored, and none of it is a result: the fourth freeze changed the sampler, so its samples and question set are not inputs of this version as frozen since. The third freeze's rule-6 record, 32 of 32 mutants killed at `e680d22ae` (the commit the third freeze followed), is `docs/evidence/syzygy-5dhm-144/rule-6-mutants-r3.json`.
- [Observed] The four failed sessions above logged `ok: false`, exit 1, the agent tool's subtype `success` and an empty stderr tail (`calibration-r3-usage.json`). Their cause is Unknown and stays so: the runner did not log the reply's `result` or error flag. [Observed] A probe with an unknown model gave exit 1, `is_error: true`, subtype `success`, the reason in `result` on stdout and one tagged line on stderr; [Inferred] `claude -p --output-format json` reports a refused turn that way generally, which is why the stderr tails were empty. The runner now records the error flag, a cause, and the screened `result` and stderr tails, and usage `Unknown` with a reason (`syzygy-5dhm.147`; 23 of 23 rule-6 mutants killed at `f96715d84`, `docs/evidence/syzygy-5dhm-147/rule-6-mutants.json`). It changes no rule, prompt, sample, score or session input, so every part was frozen a fifth time, in `docs/evidence/syzygy-5dhm-147/protocol-freeze-v4-r5.json`, which the scorer reads. [Inferred] Nothing was run under the fourth freeze by the operator that ran the third's calibration; whether another session started one is Unknown, and a run under it would be scored under the fourth freeze's digests, which the scorer now refuses.
