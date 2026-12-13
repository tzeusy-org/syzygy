# Generate a Polaris explanation

Recipe v16 gives you one draft and its assessment by default. The coach
can identify gaps and propose repairs. The command stops before spending
on an escalation or a second draft.

## Read a wide diagram or table

As in v15, use Tab to focus a diagram or table, then the left and right
arrow keys to move across it. On a touch screen, swipe inside the region.
A narrow window should leave the article in place. The drawing retains
its authored size and the table retains its cells. A responsive drawing
can still size itself to the available width. Style drawings and tables
by class. Direct-child selectors such as `figure > svg` no longer match
through the scroll region.

Publication adds the local scroll region to tables and outer SVG drawings
in marked figures. Only the shell can add the focus stop and scrolling
style. Authors remain responsible for legible labels and a text equivalent
(PEX-REQ-010 through PEX-REQ-013). An older recipe without those constructs
retains its previous layout. The version change does not enable repairs.

[Observed] The eight Relay FD1 drafts fit at 390 and 1280 CSS pixels
when replayed with v15 in desktop Chromium. Touch remains unmeasured.

## Run locally

Use a local clone, its commit, a provider declaration and a fresh output
path outside any repository. Keep the declaration outside the output
directory. A real run requires a declared provider and a session tool with
a proven confinement configuration. From a built Syzygy checkout, set
`SUBJECT`, `PIN`, `DECLARATION` and `OUT` to those inputs.

```sh
node apps/syzygy/dist/main.js explain \
  --repo "$SUBJECT" --commit "$PIN" --declaration "$DECLARATION" \
  --out "$OUT" --budget 300000 --admitted-only
```

The example budgets output tokens. It gives the author only admitted
files. Omitting `--admitted-only` also gives the author a read-only view
of the pinned tracked files, including unscreened content. The coach
receives screened material. An unproven tool version blocks a live run.

The default recipe requires 120,000 output tokens available to start
the author and 22,000 remaining to start the coach. Budget 142,000 to
cover both if neither reports usage. These ceilings also price missing
usage. The command charges reported usage in full, even above a ceiling.
If the coach takes the run over budget, the record keeps its screened
assessment or the reason it was invalid. The run stops before comparison,
repair or escalation.

[Observed] Five coach attempts in the paired v13 trials used 8,646 to
21,115 output tokens. The
[first pair](https://github.com/tzeusy-org/syzygy/blob/33cbcddff302fc26250e5b3072652a24551edbc8/docs/evidence/syzygy-x0j4/paired-v13/pair-1/looped/output/run-record.json)
and [second pair](https://github.com/tzeusy-org/syzygy/blob/33cbcddff302fc26250e5b3072652a24551edbc8/docs/evidence/syzygy-x0j4/paired-v13/pair-2/looped/output/run-record.json)
record each attempt’s charge.
[Inferred] Rounding the highest observed count up to 22,000 gives a
reservation for v16. Future usage can exceed it.

Open `site/index.html` under the output directory if a site was published.
Follow a branch to its cited lines, then use the citing page link to return
to the figure. A resolving citation establishes that the text exists.
Whether it supports the explanation requires judgment.

## Try a bounded repair

Copy the whole [recipe](../../packages/polaris-explanation/recipe/) to a
separate directory. In the copy’s `settings.json`, set
`bounds.repairRounds` to 1 or 2. Add `--recipe /path/to/copy` to the
command and use a new output directory. The command caps larger counts
at two. A proposal alone cannot start a round without remaining budget
and a repair step. The comparison can reject a repaired draft.

## Read the outcome

In `run-record.json`, compare `repairLimit` with `assessments[].repairs`
and the rounds actually started in `rounds`. The recorded limit is fixed
before the first send. An unreadable limit is Unknown and prevents a
provider send. A historical record without that field does not establish
the limit. Check `state` before reading `stop.reason`. An incomplete run
has no final verdict. A plateau can still leave a useful site, and
readiness applies only to the inspected scope. Neither measures
[reader comprehension](EVALUATION.md).

## How to judge an improvement

[Inferred] The goal is for an engineer to make a better decision about
unfamiliar code. Start with a capable author using a general visualization
skill on the same admitted files, model and budget. Give the author room
to choose the story and visual form. Keep the evidence and the rules for
choosing a draft reproducible.

For example, a reader who can name the cache has found a component.
A reader who can predict the next lookup after expiry, explain why, find
the condition and identify an unsupported guarantee has a model they can
use. Ask about a case the explanation did not walk through.

### What to replay

Given the same source bytes, policies and tool versions, check the admitted
paths and content digests. Given the same candidates, recorded assessments,
checks, limits and spend, replay the comparison and stopping decisions.
A fresh model judgment is another inference. If a finding disappears on an
unchanged page, check the surrounding evidence and assessment scope before
crediting a repair. A new commit starts a fresh assessment.

See [the specification](../../openspec/changes/polaris-explanation-rewrite/specs/polaris-explanation/spec.md)
for the controller and run record (PEX-REQ-050 through PEX-REQ-053).
The [design profile](DESIGN-PROFILE.md) helps a coach identify friction.
A coach score cannot establish reader benefit.

### Which experiments would change the design?

[Inferred] These are questions for future experiments. The frozen
Protocol 2
keeps its own tasks, thresholds and decision rules. Read its full text
locally with `git cat-file tag evidence/polaris-protocol-2-2e0c1eb09`.

| Decision | Comparison | What would change our mind |
|---|---|---|
| Can we trust the benchmark? | On development examples, reverse a branch or replace a citation with a valid but irrelevant one. Include an unchanged control. | If readers and graders miss the planted error or penalize the control just as often, improve the task before optimizing against it. |
| What helps the first draft? | Try a stronger prompt, then vary one addition at a time, such as a source index or a worked counterexample. | Prefer the simpler approach if it yields equally usable explanations and readers predict unfamiliar cases just as accurately and quickly. |
| When is repair worth paying for? | Compare the same draft and first assessment with and without a targeted repair. Charge each procedure for its complete work, including failures. | Keep repair explicit unless it reliably helps readers without losing prior correct answers, trust or usable yield at the agreed cost. |

Report usable sites per request, correctness by task, time to a correct
answer and cost per usable site separately. A material falsehood
disqualifies the site. Missing evidence leaves the affected judgment
Unknown. Keep held-out answers away from generation, separate site-only
reading from source-assisted reading and report model judgments apart
from human walkthroughs. A result on one repository needs a fresh subject
before it can support a broader claim.

### Score a paired experiment offline

Use the [operator benchmark](BENCHMARK.md) after blind grades are locked.
Run its synthetic example first. In the report, `assessed.result` compares
the first drafts with the plain sessions and `repair.result` compares the
repairs with those drafts. True means the supplied sample met the criteria,
false means it fell short and null means Unknown. Check `boundaryVeto`,
each block's `repairDelta` and the `costs` denominators before interpreting
a result. A matching replay establishes repeatable arithmetic. It cannot
authenticate the operator's inputs or establish human comprehension.

### Isolate a first-draft change

Use the [first-draft procedure](FIRST-DRAFT.md) on screened synthetic
Python only. Start from the admitted-only preparation record, its
separately retained digest and a JSON object mapping admitted paths to
their exact UTF-8 text. Each input is limited to 2,000,000 bytes.

```sh
python3 scripts/polaris_drafts.py "$RECORD" "$DIGEST" < "$TEXTS"
```

Keep the baseline brief unchanged. Give each other author one supplement
and withhold the questions and keys. The default packet offers the
original index, planning and counterexample experiments. The location
list must fit in 256,000 serialized bytes and contain a Python definition,
branch, loop or return. Use `--paths` for [statement flow](FIRST-DRAFT.md#relay-development-check) or
`--ordering` for the [restricted Python sort analysis](FIRST-DRAFT.md#explain-the-limits-of-stable-ordering).
The ordering packet combines extracted fields with guidance on stability.

For a new two-key comparison, freeze [FD-7](FIRST-DRAFT.md#can-readers-distinguish-the-two-kinds-of-tie)
before generation. [Replay the grades](FIRST-DRAFT.md#replay-a-comparison)
per subject. Report core gains, retained perfect scores and both swaps
separately. A perfect baseline leaves no room for a core gain.

## What did the development trials establish?

[Observed] These are agent readings of synthetic examples. A reader can
infer Python behavior even when a page omits it. To test whether the
page explains a full tie, ask a fresh reader to predict the result after
reversing two eligible inputs with identical keys. Also test a partial
tie where a secondary field still decides. In [Spindle](FIRST-DRAFT.md#spindle-calibration), each one-rule
excerpt passed only its own swap. Both graders agreed on 8/8 decisions.

| Earlier test | Finding that matters for the next comparison |
|---|---|
| Parcel Desk | Requiring an unasked expression changed the grades. Ask for each reason the key requires. |
| Relay calibration | Readers followed a misleading citation and a reversed boundary. Keep both error controls. |
| Relay FD1 | The index, plan and counterexample each failed to beat both plain drafts. |
| Relay FD2 and FD3 | Explaining the tie helped prediction. Only the repeat with separate swap readers and [separate display checks](FIRST-DRAFT.md#separate-a-decision-from-its-spelling) qualified both prompts for further trials. |
| Lantern L1 | Automatic and supplied evidence each scored 24/24 against 19/24. Three of four comparisons improved. The fourth tied at ceiling. The original four-gain rule still applies to that trial. |

## Do generated Marquee pages explain both ties?

[Observed] Automatic evidence improved both drafts from 5/6 to 6/6,
gaining the core ordering question and exact swap without a loss.
Supplying the rule also fixed ties but lost source navigation twice.
One reader missed how the poster differed and another could not name
the ranking function. Both supplied drafts stayed at 5/6.

## Does ordering evidence transfer when the limit moves?

[Observed] Orchard ranks before skipping damaged crates. Ferry filters
before ranking. In both, plain and automatic pages passed both partial
swaps. Exact swaps improved from 0/2 to 2/2 in each workflow.

| Workflow | Plain core | Automatic core | Extra input bytes per draft | FD-7 decision |
|---|---|---|---:|---|
| Orchard | 6/6, 6/6 | 6/6, 6/6 | 777 | Inconclusive. Two perfect scores retained. |
| Ferry | 4/6, 5/6 | 6/6, 6/6 | 769 | Advance to wider development. The disputed Q2 does not change the decision. |

[Inferred] Keep ordering experimental. The trials leave open whether
the stability reminder alone explains the gains. Human benefit, visual
quality and live cost remain unknown. Recipe v15 and the held-out
procedure are unchanged.

## Does the extracted index add to a stability reminder?

[Observed] We compared plain v15, a 450-byte Python ordering reminder
and full FD-6 (+774 bytes on Loom, +775 on Harbor, including the reminder).
Each row gives two first drafts in draw order. Core scores are out of six.
The other columns count joint passes out of two.

| Workflow | Prompt | Core | Q3 | Partial swap | Exact swap | FD-7 vs plain |
|---|---|---|---:|---:|---:|---|
| Loom | Plain | 4, 6 | 1 | 2 | 2 | Baseline |
| Loom | Reminder | 5, 5 | 2 | 1 | 1 | Blocked |
| Loom | Full | 5, 6 | 2 | 2 | 2 | Blocked |
| Harbor | Plain | 6, 5 | 1 | 2 | 0 | Baseline |
| Harbor | Reminder | 6, 6 | 2 | 2 | 2 | Advance in development |
| Harbor | Full | 6, 6 | 2 | 2 | 2 | Advance in development |

[Observed] Six first drafts per workflow published without retries.
Loom passed 809 checks and Harbor passed 983. In each workflow both plain
pages omitted the full tie rule. Both supplements made it explicit in
both draws. Neither no-page control earned a point.

[Observed] Full versus reminder was blocked on Loom and inconclusive
on Harbor (two perfect baselines). See this guide at commit `7ae35fa21`
for the disputed grade and conditional answers.

[Observed] Four blind graders each matched 18/18 frozen examples derived
from Loom Q1, Q3 and the exact swap. Two used the original rubric and two
used extra guidance. Saying an order fits leaves exact equality unstated.
A prediction can include an inference. Leaving two winners unresolved or
withholding a requested callback argument fails.

[Inferred] Keep v15 and the existing rubric. Neither extraction nor extra
grading guidance showed an incremental gain here. These synthetic trials
leave human benefit and live cost unknown.

### Inspect a result

Use `git cat-file tag evidence/polaris-ferry-results` with the desired tag
below. For the full write-ups, including failed cases, qualifications
and publication counts, read the guide at the end of the transfer trials
with `git show 48372d090:docs/polaris-explanation/README.md`.

| Study | Frozen inputs and results |
|---|---|
| Parcel Desk | `evidence/polaris-lockers-v1` |
| Relay calibration | `evidence/polaris-relay-v1-freeze`, `evidence/polaris-relay-v1-results` |
| Relay FD1 | `evidence/polaris-relay-fd1-freeze`, `evidence/polaris-relay-fd1-results` |
| Relay FD2 | `evidence/polaris-relay-fd2-freeze`, `evidence/polaris-relay-fd2-results` |
| Relay FD3 | `evidence/polaris-relay-fd3-freeze`, `evidence/polaris-relay-fd3-results` |
| Lantern | `evidence/polaris-lantern-l1-design`, `evidence/polaris-lantern-l1-freeze`, `evidence/polaris-lantern-l1-results` |
| Spindle | `evidence/polaris-spindle-design`, `evidence/polaris-spindle-results` |
| Marquee | `evidence/polaris-marquee-design`, `evidence/polaris-marquee-results` |
| Orchard | `evidence/polaris-orchard-design`, `evidence/polaris-orchard-results` |
| Ferry | `evidence/polaris-ferry-design`, `evidence/polaris-ferry-results` |
| Loom | `evidence/polaris-loom-design`, `evidence/polaris-loom-results` |
| Harbor | `evidence/polaris-harbor-design`, `evidence/polaris-harbor-results` |
| Grading calibration | `evidence/polaris-grading-design`, `evidence/polaris-grading-results` |
