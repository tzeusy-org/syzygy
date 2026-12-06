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

The freeze record `docs/evidence/syzygy-5dhm-144/protocol-freeze-v4.json`
names each digest. The commit that adds it is the freeze. A record scored
under another digest is refused, and a change to any part is a new version.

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
2. `scripts/benchmark_screened_clone_v4.py` makes the shared clone from that tree: one commit, fixed author and date, every blob byte-identical to the tree.
3. `scripts/benchmark_tree_facts_v4.py` writes the counts file from the shared clone.

| Arm | What it is | Reach |
|---|---|---|
| `polaris` | A fresh launched dossier run, `syzygy polaris --clone <shared clone> <url>`, at the run limits below. Its reader text is converted with `scripts/dossier_site_to_text.py --reader`. | The shared clone. The run screens it again, as a private repository (its commit is not the remote's trunk), so the dossier may see fewer files than the plain arm, never more. The run's own screen counts are recorded. |
| `equal-reach` | One plain session over the shared clone, given `plain-author.txt` and then `plain-revise.txt`, with `--keep` on its output. | The shared clone. |
| sensitivity | The `equal-reach` session's first-turn text, kept by `--keep` before the revision. Read alone and claim-checked like an arm; reported, never judged. | As `equal-reach`. |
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
version 4 templates, with `--keep`. Its enforcement, logging and limits are
version 3's.

**Models.** Each benchmark session's turn log names every model the agent
tool reported for it. The dossier run declares its model in `run.json`
(`--model claude-opus-5-5`), and its close record's `sessionUsage` counts each
role's tokens; by its specification that member carries only numbers, closed
labels and fixed reasons, so it names no model. A record's `models.polaris`
is therefore the declared model, and the per-session model of a dossier run
is Unknown (`no-per-session-model`), stated in the calibration or pass result. Recording it needs
an amendment of the session-usage requirement, which this protocol does not
make.

**Budgets, in counted tokens.** A counted token is one of the four kinds the
agent tool reports and both sides sum: input, output, cache creation and cache
read. Cache reads dominate (version 3's runs: most of 61.4M and 45.8M).
- per dossier run: 100,000,000 declared; a run over it is reported as over, never stopped by the benchmark;
- per subject, benchmark sessions: at most 40,000,000 (version 3's Redis sessions counted about 21M);
- a corpus pass (eleven subjects, two runs each): 11 × (2 × 100,000,000 + 40,000,000) = 2,640,000,000 counted tokens. A pass that reaches it stops starting new subjects, and every subject not run is counted as not won.
Every calibration or pass result reports each side's four kinds beside the totals the rule judges.

## Claims

The population, draw and tally are `benchmark_claim_sample_v4.py`'s, whose
docstring holds the rules exactly. In words:
- pages are joined with a page break, which ends every table and scope;
- a heading is a Markdown heading (one to six `#` and a space); `#define X 1` is text;
- a table row is drawn as one sentence with its header's column names and its heading; the header row is not drawn, nor a rule row;
- a derivation note (`Evidence:`, with `Derived by Syzygy` or a bracketed label before it, to the first `revision <commit>.`) is cut from its line and kept as the basis of the sentence it follows;
- a paragraph opening `Computed by Syzygy` or `Derived by Syzygy` that names a revision is a scope basis for its own sentences and for every table row after it, to the next heading at its level or above. Prose after it does not take it;
- the checker input holds only neutral ids and sentences, as in version 3: no basis reaches the checker.

The checker (`claim-checker.txt`) gets the shared clone and the counts file.

**The derived-shown rule.** A counted sentence the checker marks `not-found`
is tallied `derivedShown`, not `notFound`, when one of its bases:
1. names a rule and its version;
2. names `revision <the shared clone's commit>`, the revision the run read;
3. names only paths that exist in the shared clone.

A `contradicted` sentence stays an error whatever its basis. `derivedShown`
counts among the 80 sampled claims and is neither supported nor an error, so
a text that leans on it has fewer claims checked against the tree; its count
is reported for every arm. The rule is the same for every arm: a plain text
that wrote such a note would earn it too.

## The win rule

`benchmark-win-rule-v4.ts` keeps version 3's terms, thresholds, the weaker-run
rule and the subject rule, and changes two things:
- each claim tally carries `derivedShown`, and its five counts must sum to `sampled`;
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
- [Observed] The shared clone's commit is not the subject's upstream commit; its tree is the screened tree of that commit. The dossier names the shared clone's commit as its revision.
- [Inferred] The dossier run screens the shared clone again as a private repository; any file it withholds that the plain arm reads narrows the dossier's reach, and the record reports the two counts.
- [Observed] File modes are not kept: every file of the shared clone is mode 100644, so the dossier cannot see which files were executable.
- [Inferred] `derivedShown` exempts a not-found claim on the evidence that the dossier says how it derived it, not that the derivation is right; a wrong derived figure the checker can test is still `contradicted`. The counts file lets the checker test most counting claims, so the exemption is meant for what it cannot reach, such as what Syzygy's own sessions read.
- [Inferred] The scrub is a fixed word list, as in version 3, and unbracketed epistemic words may still mark the Polaris arm.
- [Observed] The session view enforces what a benchmark session can read; its network is left open, as in version 3.

## Repairs of version 3's calibration findings

Each item of `syzygy-5dhm.144`, and what version 4 does:
1. Statistics rows: drawn with their headers, checkable against the counts file, and a not-found claim that shows its derivation is `derivedShown` by a fixed rule, reported, never silently dropped.
2. Equal reach: one shared clone for every session, the dossier run's included.
3. Budgets: stated in counted tokens; the run budget is 100M, and the corpus budget is recomputed above.
4. Model ids: named per benchmark session; for the dossier's sessions, Unknown with a stated reason until the session-usage requirement records them.
5. The sampler's selftest scrubs a bare "Polaris", and a scrub replacement is capitalized only where a sentence starts.
