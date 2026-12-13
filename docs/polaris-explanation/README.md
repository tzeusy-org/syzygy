# Generate a Polaris explanation

Recipe v15 gives you one draft and its assessment by default. The coach
can identify gaps and propose repairs. The command stops before spending
on an escalation or a second draft.

## Read a wide diagram or table

In v15, use Tab to focus a diagram or table, then the left and right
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

The [development procedure](FIRST-DRAFT.md) compares three independent
additions to the v14 author instructions. Use small screened synthetic
Python examples. From a built checkout, supply the preparation record,
its separately retained printed digest and an object mapping admitted
paths to exact UTF-8 text. Both inputs are limited to 2,000,000 bytes
each. The location list must fit in 256,000 serialized bytes and contain
a Python definition, branch, loop or return.

```sh
python3 scripts/polaris_drafts.py "$RECORD" "$DIGEST" < "$TEXTS"
```

Give each author just one entry from `supplements`. The empty baseline
keeps the common brief. Keep questions and answers outside the author
packet. For a worked fixture and the reader evidence, inspect
`git cat-file tag evidence/polaris-lockers-v1`.

[Observed] On the synthetic Parcel Desk fixture, eight first submissions
published with no refusals. Across those submissions 1,673 mechanical
checks passed, 0 failed and 0 were unrun. Coach assessment was absent.
A separate model reader answered the same six questions from
each page's text, including the figure equivalent. Two blind graders
agreed on 52 of 54 decisions including the shared no-site control.
Readers and graders saw no arm labels.

| Supplement | Joint passes in draw 1 | Joint passes in draw 2 |
|---|---:|---:|
| None (v14) | 5/6 | 4/6 |
| Python source index | 5/6 | 5/6 |
| Evidence-first plan | 4/6 | 4/6 |
| Counterexample | 5/6 | 5/6 |

[Inferred] Keep v14 unchanged. Index and counterexample tied the first
baseline. In the second draw they gained two answers but lost one.
Seven readers predicted the right locker but omitted the exact-capacity
condition from their reasoning. Both grading disagreements involved
uncertainty about concurrent claims. Question 5 asked for a file and function while the key also required the
precise slice. Crediting the requested location alone gives every draft
5/6 in a separate sensitivity check. In the next study, ask explicitly
for each scored reason and the expression to edit. Test a case where
several plausible source locations compete.

[Unknown] These are model judgments on one short fixture. Native author
sessions supplied recorded first drafts to the real publisher. The runs
had no coach and stopped at evidence or access blocked. The study leaves
live cost, human comprehension and visual effectiveness open.

## Can the benchmark catch a misleading explanation?

[Observed] We tested the questions and grading key on Relay, a synthetic
dispatcher with two plausible places to edit. Both dispatch and the
dashboard preview take the first two jobs. Only dispatch limits callback
attempts. Q5 explicitly asks for the file, function, exact slice and why
editing the preview would be ineffective. Both graders accepted the short
answer “dispatch.py, dispatch, [:2]. Preview has its own independent limit.”
They rejected the same answer with the slice omitted.

[Observed] Five model readers answered six questions each. Both graders
rejected each answer from the shared control, so six questions qualified.

| Material supplied | Joint passes | Missed questions |
|---|---:|---|
| Questions alone | 0/6 | Q1–Q6 |
| Correct explanation | 6/6 | None |
| Same text, fresh reader | 6/6 | None |
| Equality excluded at the due tick | 5/6 | Q1 predicted B instead of A |
| Citation points to the dashboard | 5/6 | Q4 pointed to the preview |

[Observed] The four readers given explanations copied the displayed
locator correctly. Q4 measures where the explanation sends a reader.
The wrong citation led to `dashboard.py:2`. Two additional readers with
numbered source judged support correctly (2/2). One verified that
`select` includes equality at `routing.py:2`. The other identified that
`preview` excludes equality and cannot support the stated rule.

[Observed] Two blind graders agreed on 44/44 decisions across 30 primary
answers, 12 grading probes and two source checks. They accepted six of
six minimal answers and rejected six of six near misses. One grader
flagged “A outranks B” as shorthand for higher priority and accepted it.

[Inferred] Relay met the predeclared criteria. Try these questions on
independently generated drafts where similar code paths compete. Keep
source verification separate from finding a citation. The repeat checks
stability on one text and adds no independent draft.

[Unknown] This exercise leaves human comprehension, visual usefulness,
generation quality and cost unmeasured. Parcel Desk scores and v14 stand.

Inspect the frozen procedure, then the answers and individual grades.

```sh
git cat-file tag evidence/polaris-relay-v1-freeze
git cat-file tag evidence/polaris-relay-v1-results
```

## What did the generated Relay pages leave out?

[Observed] Every model reader could explain why two earlier jobs kept a
third out. None of the eight could establish which of those two went
first when both priority and due time tied. The sort in `routing.py:3`
preserves input order for equal keys. That decides which callback runs
first and can change which job succeeds before dispatch stops.

| First-draft supplement | Joint passes in draw 1 | Joint passes in draw 2 |
|---|---:|---:|
| None (v14) | 5/6 | 5/6 |
| Python source index | 4/6 | 3/6 |
| Evidence-first plan | 5/6 | 5/6 |
| Counterexample | 4/6 | 4/6 |

[Observed] Two blind graders agreed on 54/54 answers including the
questions-only control (0/6). An independent audit found support for
the due comparison on eight pages. Four cited the exact line. A fifth
reader inferred it from a range and received credit. Three reported a
range and missed Q4. A correct answer can overstate citation precision.

[Observed] Eight first submissions published without refusal. The 1,350
mechanical checks passed. The initial cached CLI used an older screening
policy. Replaying the same submissions on a clean build with the active
policy reproduced the admitted files, author supplements, reader text and
check results. The policy identity changed. No coach ran.

[Observed] After wrapping shell text, horizontal overflow at 390 CSS pixels
fell from 40/40 page views to 2/40 in offline Chromium. Both remaining
articles overflowed by the same amount with shell labels removed.
At 1280 pixels both builds fit 40/40 views. Selected hashes matched the recorded identities.

[Observed] Replaying the eight archived first submissions with v15 in
offline Chromium 159 removed document overflow on both remaining articles
(`h2` and `w4`, previously 341 and 41 CSS pixels). Each article fit at
390 and 1280 CSS pixels. Tab and Right Arrow brought every label and cell
in the two affected articles into its scroll region's view at both widths
(9 and 7 labels, 24 cells each). This checks geometry on desktop Chromium
at two widths. Touch devices and human comprehension remain unmeasured.
The [statement path experiment](FIRST-DRAFT.md#relay-development-check)
compares evidence available to an author separately from these reader grades.

[Inferred] Retain the v14 drafting strategy. No supplement in this first
trial beat its baseline.

[Unknown] Human benefit, cost and transfer remain unmeasured. Inspect
`git cat-file tag evidence/polaris-relay-fd1-freeze` for the design and
`git cat-file tag evidence/polaris-relay-fd1-results` for the evidence.

## Does explaining a tie improve predictions?

[Observed] In the Relay FD2 development trial, **four of four model readers
given an explanation of the tie predicted both cases correctly**. Neither
baseline reader did. When priority and due tick tie, filtering and Python’s
stable sort preserve input order. If both jobs would succeed, swapping
them changes which job dispatch calls. The first success ends the call.

We generated two independent drafts per condition with recipe v15. One
supplement pointed authors to the rule and its source lines. The longer
one also asked for a worked reversal with one failure and one success.
The separate swap question used new names and two potential successes.

| Author input | Extra bytes | Core draw 1 | Core draw 2 | Original tie (Q3) | Swap (Q7) |
|---|---:|---:|---:|---:|---:|
| Ordinary brief | 0 | 4/6 | 5/6 | 0/2 | 0/2 |
| Tie rule | 325 | 5/6 | 5/6 | 2/2 | 2/2 |
| Tie rule and reversal | 585 | 5/6 | 5/6 | 2/2 | 2/2 |

[Observed] The [paired decision rule](FIRST-DRAFT.md#decide-what-merits-another-experiment)
required improvement without losing a prior pass in **both** draws.
Both supplements gained Q3 but lost Q5 in draw 2. Q7 was separate.
The extra example yielded the same scores as the rule alone.

**Why Q5 matters.** Q5 asked where to change the attempt limit and for
the exact slice. Every reader with an article located the limit in
`dispatch.py`’s `dispatch`. None of the six articles showed `[:2]`.
The second baseline reader inferred that expression and explicitly
qualified it. Both graders awarded credit. By contrast, the eligibility
locator on Q4 appeared as an exact citation in each article.

[Inferred] Keep the shipped recipe unchanged. In a future trial, score
finding the decision separately from recovering literal syntax. Ask
whether the page displays the expression, check that against the rendered
text, and test exact transcription only when the evidence is available.
Keep this trial’s grades intact.

[Observed] The six first submissions published without refusal. The 984
mechanical checks passed. No coach ran. A fresh model reader saw each
article’s offline text with text equivalents retained and source withheld.
The questions-only control passed 0/7. Two independently shuffled blind
grading runs agreed on 49/49 answers. A separate source audit found no
material falsehood. Context isolation was by instruction. The same seven
questions were visible together, so Q7 could cue Q3. These are paired
results within FD2, not a comparison to FD1.

[Unknown] Human benefit, transfer and provider cost remain unmeasured.
The byte counts measure added instructions. Inspect the frozen design
and the length-delimited evidence, including the prompts, pages, reader
inputs, grades, scoring script and audit, with these commands.

```sh
git cat-file tag evidence/polaris-relay-fd2-freeze
git cat-file tag evidence/polaris-relay-fd2-results
```

## Repeat with separate location and transcription scores

[Observed] In Relay FD3, both supplements met the threshold for a broader
development trial. Each improved on the ordinary brief in both matched
draws without losing a core answer. The gain common to both was predicting
which of two equally ranked jobs would run first.

| Author input | Added bytes | Core draw 1 | Core draw 2 | Tie (Q3) | Separate swap (Q7) |
|---|---:|---:|---:|---:|---:|
| Ordinary brief | 0 | 5/6 | 4/6 | 0/2 | 0/2 |
| Tie rule | 325 | 6/6 | 5/6 | 2/2 | 2/2 |
| Tie rule and reversal | 585 | 6/6 | 6/6 | 2/2 | 2/2 |

[Observed] We kept FD2’s synthetic inputs, author prompts and recipe v15,
generated six fresh articles and applied [FD-5](FIRST-DRAFT.md#separate-a-decision-from-its-spelling).
Each article had two independent model readers. One answered the core
questions, the other saw only the swap task. Q7 added no core points.
The two questions-only controls earned no credit. The graders agreed on
56/56 judgments, including the two parts of Q5. Earlier grades stand.

- **Q5 location and behavior.** All six core readers named the file and
  function, explained the two-job limit and stopping rule, and distinguished
  the preview. Each earned one point for the two parts together.
- **Availability.** Two articles cited line 5 directly and four cited a
  range containing it. All six readers correctly reported that the slice
  itself was absent. Transcription had no eligible cases. Before generation,
  three calibration readers correctly handled a displayed dispatch slice,
  a range alone and a preview-only slice.
- **Remaining difference.** In draw 2, the ordinary and rule-only readers
  got the retry tick and failure count right but omitted the multiplication
  required by Q2. The worked-example reader showed it. That single point
  accounts for the score difference between the supplements.

[Observed] All six first drafts published without refusal. The 930
mechanical checks passed. No coach ran. An independent source audit found
no material contradiction under the stated assumption that callbacks
return normally without changing jobs. Context separation was by instruction.

[Inferred] Test the shorter rule first on an unfamiliar synthetic subject
where evidence must distinguish preserved input order from an explicit
secondary key. Both prompts gave the author the tie rule. This trial
measured how well explanations conveyed it, not autonomous discovery.
Keep recipe v15 and the held-out procedure unchanged. Human benefit,
transfer and provider cost remain unknown.

The following tags retain the frozen protocol and the results. The latter
includes the scoring code, calibration checks, reader inputs, responses,
blind grading records and audit. Each entry has a byte count and SHA-256.

```sh
git cat-file tag evidence/polaris-relay-fd3-freeze
git cat-file tag evidence/polaris-relay-fd3-results
```

## Can Polaris find the tie rule on unfamiliar source?

[Observed] In Lantern L1, two synthetic projects differ only in the
ranking expression. A ranks by descending weight. B adds ascending
serial. Python's stable sort preserves input order for equal full keys.
The distinction matters when a successful callback stops the search.
In the two-request test both callbacks would succeed. Swapping equally
weighted requests with different serials changes the
winner in A and leaves the winner unchanged in B.

The opt-in [FD-6 extractor](FIRST-DRAFT.md#explain-the-limits-of-stable-ordering)
found the fields, directions, filter and source line twice with identical
bytes per project. It rejected six variants covering shadowing, reverse
sort, a set, a computed key, a generator and multiple sort sites. This
tests recognition of a restricted Python form. The automatic supplement
includes a fixed explanation of stability. The shorter supplied rule
gives the author the answer for that project.

[Observed] Each project had two fresh first drafts per condition. Plain
author inputs totaled 44,237 bytes for A and 44,251 for B. Automatic
evidence added 707 and 771 bytes respectively. The supplied rule added
347 and 358. These are UTF-8 counts across the input files. Reader
contexts saw rendered article text and citations without SVG or source.
Separate readers answered the six core questions and the swap question.

| Condition | A core /6 per draft | B core /6 per draft | Core /24 | Full tie Q3 /4 | Swap Q7 /4 | Draft bytes, A then B |
|---|---|---|---|---|---|---|
| Plain | 6, 4 | 4, 5 | 19 | 1 | 3 | 6071, 6172, 6150, 6443 |
| Automatic | 6, 6 | 6, 6 | 24 | 4 | 4 | 7154, 6688, 6419, 6896 |
| Supplied | 6, 6 | 6, 6 | 24 | 4 | 4 | 6163, 6797, 6842, 6297 |

[Observed] Each supplement gained the same passes and lost none.
A’s first plain draft was already at ceiling. A’s second and B’s first
gained Q2 (whether the request changed) and Q3. B’s second gained Q3.
Both plain B readers understood that serial breaks a weight tie but
could not commit to a winner when serial also tied. Both B swap readers
succeeded because the two serials differed.

Two graders agreed on 112/112 binary decisions, including the same
no-page controls scored against both keys. Neither control earned a pass.
Q5 required both location and behavior. The separate display check was
correct on 12/12 pages. Readers copied `[:3]` on both pages showing it.
Nine other pages cited line 5 directly and one cited a range containing it.

The 12 first drafts published with 1,659 checks passed, none failed
or unrun. No coach ran. Independent audits found the examples consistent
with the questions' assumptions. Some summaries rely on stable names.
The code reads the name again after the callback, which could change it
or raise outside this exercise.

[Inferred] Keep FD-6 experimental. Both supplements improved three of
four matched comparisons. The frozen rule required four strict gains.
For a future trial, predeclare a separate result for preserving a perfect
baseline and require gains on imperfect baselines. Keep full ties and
partial ties separate. A swap alone missed both B failures. These fresh
agent contexts were separated by instruction. Human benefit, provider
cost and transfer beyond these synthetic cases remain unknown. Recipe
v15 and the held-out procedure are unchanged.

The results tag contains byte-counted, SHA-256-bound materials including
the reader inputs, grader maps, audits, `score.py` and `verify.py`.

```sh
git cat-file tag evidence/polaris-lantern-l1-design
git cat-file tag evidence/polaris-lantern-l1-freeze
git cat-file tag evidence/polaris-lantern-l1-results
```

## Can the benchmark distinguish a missing secondary rule from missing stability?

[Observed] Eight fresh readers each saw one [Spindle question](FIRST-DRAFT.md#spindle-calibration)
and at most one controlled excerpt. The two graders received the answers
in different orders without the excerpts. They agreed on 8/8 decisions.

| Information supplied | Partial tie | Exact tie |
|---|---|---|
| Both rules | Pass | Pass |
| Higher quality wins at equal delay | Pass | Fail |
| Equal keys preserve input order | Fail | Pass |
| No excerpt | Fail | Fail |

[Inferred] The two swaps detected different omissions in this calibration.
One reader per cell and instruction-based separation limit this result.
These hand-written excerpts provide no estimate of generated page quality.

[FD-7](FIRST-DRAFT.md#replay-a-comparison) now distinguishes keeping a
perfect core score from improving an imperfect one in prospective trials.
Two perfect baselines cannot demonstrate a gain. Lantern L1 retains its
original verdict. Inspect the frozen questions, grade key, reader answers
and independent grades with the following commands.

```sh
git cat-file tag evidence/polaris-spindle-design
git cat-file tag evidence/polaris-spindle-results
```

## Do generated Marquee pages explain both ties?

[Observed] Marquee M1 used a new synthetic film scheduler. Shorter
eligible films come first. Equal lengths favor higher votes. When both
match, Python’s stable sort preserves input order. Only the first two
candidates can be tried. The poster shows up to two cleared films but skips
the duration check and ranking.

We froze the source, questions, key, author packets and [FD-7 rule](FIRST-DRAFT.md#can-readers-distinguish-the-two-kinds-of-tie)
before collecting two first drafts per condition. The same two plain
drafts anchored both comparisons. Each published page had separate
readers for the core, partial swap and exact swap. Readers saw article
text and citations without SVG or underlying source.

| Condition | Core /6 by draw | Q3 /2 | Partial /2 | Exact /2 | Added input bytes | Draft bytes |
|---|---|---|---|---|---|---|
| Plain | 5, 5 | 0 | 2 | 0 | 0 | 6703, 6281 |
| FD-6 automatic | 6, 6 | 2 | 2 | 2 | 776 | 7479, 6870 |
| Supplied rule | 5, 5 | 2 | 2 | 2 | 356 | 6423, 6957 |

[Observed] **Automatic evidence qualified for wider development.**
Both draws gained Q3 and the exact swap without a loss. Neither baseline
was perfect, so neither comparison earned retention. The supplied rule
gained the same passes but lost Q4 twice. One reader named
`shortlist.py` and `candidates` but could only speculate about the poster.
The other explained the poster mismatch but could not name the function.
The two plain pages omitted full ties. One core reader guessed the right
winner conditional on stability. Both graders withheld credit under the
frozen key. The independent exact swaps also failed on both plain pages.

The graders agreed on 63/63 binary decisions including the no-page
controls. Those earned no passes, leaving six eligible core questions
and both swaps. Q5 location and behavior each passed on 6/6 pages.
Readers recognized slice availability on 6/6 and correctly copied
`[:2]` on 3/3 displays. Two other pages cited line 5 directly and one
cited a range containing it.

[Observed] Plain packets totaled 44,346 UTF-8 bytes each. The extractor
returned identical bytes twice. All six first submissions published with
825 checks passed, none failed or unrun, and no refusals. No coach ran.
The independent audit found the examples and figures consistent with
the source for fixed films and normally returning, nonmutating callbacks.

[Inferred] We treated two qualifications in the supplied drafts as
nonmaterial for these examples. More votes lower the negated key even
when the key is nonnegative. “Booking result” is ambiguous in one source
summary, but the body and diagram specify that success returns the slug.
Outside the exercise, a callback can raise or change the slug before the
second read.

Repeat FD-6 on more varied synthetic subjects before changing v15.
Two draws on one subject with agent contexts separated by instruction
cannot establish human benefit, transfer, cost or why the Q4 losses occurred.
The held-out procedure stays unchanged.

The results tag retains reader inputs, grading maps, audit and both
`polaris_ties.py` trials and reports. Each entry has a byte count and
SHA-256. The design tag binds the source, packets and scoring protocol.

```sh
git cat-file tag evidence/polaris-marquee-design
git cat-file tag evidence/polaris-marquee-results
```

## Does ordering evidence transfer when the limit moves?

[Observed] We ran [FD-7](FIRST-DRAFT.md#can-readers-distinguish-the-two-kinds-of-tie)
separately on two new synthetic workflows. Each had two matched pairs
of v15 first drafts. One author in each pair received the FD-6 supplement.
Both designs were frozen before authors started. Each page had separate
readers for the core questions and the two swaps, plus one shared set
of no-page controls per workflow. Readers saw rendered text and citations
without SVG or underlying source.

- **Orchard** ranks every crate by decreasing ripeness, then increasing
  distance. Only the first two are considered. Skipping a damaged crate
  leaves its place empty.
- **Ferry** filters out inactive routes and those without enough seats
  before ranking by increasing cost, then increasing changes. The first
  three qualify for attempts. Success returns a code and cost pair.

| Workflow | Author input | Core /6 by draw | Partial /2 | Exact /2 | Input bytes per draw | Draft bytes |
|---|---|---|---|---|---|---|
| Orchard | Plain | 6, 6 | 2 | 0 | 44,265 | 6067, 6848 |
| Orchard | Automatic | 6, 6 | 2 | 2 | 45,042 | 7787, 7058 |
| Ferry | Plain | 4, 5 | 2 | 0 | 44,330 | 6748, 7090 |
| Ferry | Automatic | 6, 6 | 2 | 2 | 45,099 | 7290, 7082 |

[Observed] **Orchard was inconclusive.** Both plain pages omitted the
full-tie rule. Both core readers inferred stable sorting and predicted
the winner correctly. Separate readers given only the exact swap
described the right outcomes conditionally but declined to predict a
winner. Both automatic pages explained stability and both exact swaps
passed. FD-7 counts two retained perfect core scores and no core gain.

[Observed] **Ferry qualified for wider development.** Both automatic
drafts gained Q3 and the exact swap without losing a pass. The first
also gained Q2 under joint grading. The plain reader wrote that the
callback left the route unchanged and that no change by the reservation
function was described. Graders split on whether that established the
route stayed unchanged. Giving the baseline credit in a separate
sensitivity check still yielded two improving draws. The recorded
grades stand.

[Observed] Graders agreed on 45/45 binary decisions for Orchard and
44/45 for Ferry, including controls. Neither set of no-page controls
earned a pass. Every page passed source navigation, Q5 location and
behavior, and the callback uncertainty question. All four core readers in
each workflow correctly identified whether the slice appeared. Orchard
readers copied both displayed slices correctly. Ferry pages cited the
exact line without displaying the slice, so transcription is undefined.

Four drafts published per workflow. Orchard passed 687 mechanical checks
and Ferry passed 596, with no refusals, failed checks or unrun checks.
No coach ran. Independent source audits found no material falsehood
under the stated assumptions of ordinary integers, fixed inputs and
normally returning callbacks without mutation. Some diagrams showed
only a single iteration. Readers had the accompanying prose.

[Inferred] The most consistent gain was predicting an exact tie after
reversing the input. A core answer alone can conceal whether the page
explains stability. Keep that swap independent. These trials cannot
separate reliance on the page from prior Python knowledge. Two draws
per condition with agent contexts separated by instruction leave human
benefit and generality unknown. Keep FD-6 experimental and v15 unchanged.

The supplement added 777 UTF-8 bytes on Orchard and 769 on Ferry.
Both preparations per workflow produced identical bytes. Each results
tag retains both packets and hashes, reader and grading records, audit,
trial and scorer report. Inspect each workflow separately.

```sh
git cat-file tag evidence/polaris-orchard-design
git cat-file tag evidence/polaris-orchard-results
git cat-file tag evidence/polaris-ferry-design
git cat-file tag evidence/polaris-ferry-results
```
