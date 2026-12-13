# First-draft experiments · development procedure 1

[Inferred] A source index may help an author find the deciding condition.
Planning from evidence may improve attribution. Searching for a
counterexample may help a reader spot where a rule stops working. Test
each addition alone before combining them. These experiments replace
manual prompt assembly on synthetic Python examples. Review or retire
by 2027-01-11. Keep them outside the shipped recipe and the held-out
transfer trial (VIS-1, VIS-2, PEX NG-1).

## Reproduce the author inputs

**FD-1.** Given a local admitted-only preparation record, its independently
retained SHA-256 and a JSON object mapping admitted paths to their exact
UTF-8 text on stdin, `python3 scripts/polaris_drafts.py RECORD SHA256`
emits deterministic JSON to stdout. Use only small, already screened
synthetic development fixtures. Obtain the record from the built command
with an empty stand-in and `--admitted-only`. A missing author is expected.
Retain the printed digest separately. Never pass a raw tree, an answer key
or a provider credential. The tool cannot authenticate its operator.

Require a matching digest, a pinned commit, known screening identity,
no raw view or actual send, and exactly the admitted paths and content
digests. Reject duplicates, unparseable Python and mismatches with exit 2
without emitting source text or a partial packet. No execution or imports
from the subject, directory traversal, provider calls or repository writes.

**FD-2.** The output identifies the pin and admitted bytes and provides
four supplements. Give each fresh author only its assigned supplement,
the same v14 recipe, handover, source and brief. The baseline adds nothing.
The index locates Python definitions and branching or return lines in
stable path and source order. It establishes no semantics. The plan asks
the author to locate evidence before drafting. The counterexample prompt
asks for a minimal change that breaks a tempting generalization. Neither
requires a new output format or another session.

## Decide what merits another experiment

**FD-3.** Freeze the subject, prompts, task and answer digests, order,
output limit and decision rule before generation. Use two independent
draws per arm. Capture each first submission exactly once. A missing,
oversized or refused submission stays in its denominator. Publish recorded
drafts through the unchanged command with stand-ins. Report refusals,
failed and unrun checks separately. A missing coach cannot certify a draft.

Compare comprehension on the published page text with answers and links
to underlying source withheld. Keep the text equivalent. Use a fresh
model reader per artifact for the same six questions and one shared control reader with
no explanation. Exclude control passes equally across both blocks and every arm.
Missing control or eligible grades leave the comparison Unknown. Have two independent graders
apply the fixed answer key to anonymized responses. Count only joint
passes. Record disagreements. Credit no passes per request for a rejected
page and mark the read absent. Missing measurements stay Unknown.

[Inferred] Advance a supplement to broader development only if both draws
beat their corresponding baseline by at least one eligible answer, lose
no prior pass, and introduce no new publication failure. Require at least
four eligible questions including the boundary case. An incomplete pair
or missing baseline read cannot establish improvement. Keep ties and
mixed results experimental. Require an independent check of material claims
and qualifications against the admitted source before advancement. A known
material falsehood blocks advancement. Missing verification leaves benefit
Unknown. This screen measures one synthetic case
and text-only reading. It cannot establish cost, human comprehension,
visual quality or generality. These independent drafts do not share a
repair checkpoint and cannot be scored as repairs by [PB-2](BENCHMARK.md).

## Isolate statement paths

**FD-4.** On the same admitted synthetic inputs, add `--paths` to FD-1
to request a single `paths` supplement instead of the four FD-2 choices.
Without the flag the original packet must replay byte for byte. Use the
same FD-3 comparison and advancement rules in a new trial. Keep the
original frozen trial separate.

Map normal statement flow within each top-level synchronous Python
function in path and line order. Follow `entry` to a statement's starting
line, then `true` or `false` for an if, `item` or `exhausted` for a for
loop, and `next` for an assignment or augmented assignment. Entering a for
loop evaluates the iterable. An edge back from its body advances the
current iterator. For example, with one loop over rows and another over
values in each row, each new row starts the inner loop again. The inner
body returns to its own header for the next value. A return ends the route.
Falling off the function ends at `implicit-return`. Never infer whether a
path runs. Expressions (including filters), call targets, effects and
exceptions remain unknown. Check the source for each claim.

Reject the entire request as in FD-1 for unsupported statements, generators,
async control, decorated functions or ambiguous same-line nodes. Module
imports are inert. Limit this experiment to 64 KiB of Python text, 512
statements across files (including imports and function definitions),
16 nested control statements and 256,000 bytes of encoded map.
Store edges once, without unrolling loops.

[Inferred] A useful mechanical check on the archived Relay development
subject is whether an author can follow the success, failure, retry and
exhaustion edges from the supplement alone. Compare explicit edges and
packet size with the index. Only a fresh blind trial can measure whether
those extra bytes help readers.

### Relay development check

[Observed] From `git cat-file tag evidence/polaris-relay-fd1-results`,
verify the length and SHA-256 in the two embedded section headers
“texts.json” and “clean/packet.json”. For an offline regression fixture, use the synthetic
stand-in record shape in [the packet tests](../../scripts/tests/test_polaris_drafts.py)
with the latter packet's commit, policy and admitted digests. This
reconstructs the input fields the tool uses and cannot attest to an
original run. With those inputs, the default command reproduced the
1,980-byte clean packet exactly. Two `--paths` invocations agreed byte
for byte. Compare the UTF-8 size of each decoded supplement, since the
default packet contains three other choices.

| Supplement | Bytes | Explicit statement transitions in `dispatch.py` |
|---|---:|---:|
| Index | 778 | 0 |
| Paths | 1,010 | 6 |

The map starts at line 5. An item leads to 6 and exhaustion to 10.
A true test leads to 7. False leads to 8, then 9, then 5 to advance.
Both returns stop. The index identifies the loop, test and returns but
omits the two update locations. Neither supplement establishes the
selection rule inside `routing.py`'s comprehension.

[Unknown] Whether those 232 extra bytes improve an explanation or a
reader's answers. Keep this option experimental.

## Separate a decision from its spelling

**FD-5 · Relay development only.** Keep FD-3’s six-point scale and the
earlier trials’ recorded grades. Replace Q5 for new trials. Give the
reader the rendered article without the underlying source. Two blind
graders independently assess the following parts.

- **Location.** Identify the file and function controlling the attempt
  limit. A line range alone does not establish the function.
- **Behavior.** Explain which jobs can be tried, when attempts stop and
  why editing the preview alone cannot change dispatch.

Award one core point only if both graders pass both parts. Report them
separately as well. Never require quoting source to earn this point.

Record **availability** independently from the answer by inspecting
exactly what the reader saw. Distinguish a displayed dispatch slice, a
single-line citation, a range alone and no relevant evidence. A preview
slice or a link to unseen source does not display the dispatch slice.
Ask the reader whether the literal is shown. Collect the exact bracketed
slice only if shown. Report recognition of availability for every read
and transcription only over reads where the dispatch literal is present.
A correctly guessed string cannot earn transcription credit. If nothing
is displayed, the transcription rate is undefined. Missing evidence is
Unknown. Check visible, range-only and absent controls before generation.

Use a separate fresh reader for the input swap, with no core questions.
Keep its score separate from the six points. Freeze the decision rule,
prompts, control keys and reader assignments before collecting drafts.
This experiment changes neither the held-out protocol nor the recipe.

## Explain the limits of stable ordering

**FD-6.** On FD-1 inputs, `--ordering` requests only the experimental
`supplements.ordering` string. Use it separately from `--paths`. Preserve
the original and FD-4 packets byte for byte. Keep the experiment outside
the shipped recipe and apply FD-3 before considering advancement.

Accept one Python module containing only an undecorated synchronous
function with plain positional parameters and a single return of
`sorted(source, key=lambda item: item.field)`. The key may also be a
nonempty tuple of direct fields in priority order. A single unary minus
on a field means descending under ordinary order-reversing numeric
negation. The source must be a parameter or a filtered list comprehension
yielding its loop variable directly from a parameter. Allow simple filters
over parameters, the loop variable, direct attributes and literals using
comparisons, boolean operators and `not`. Other Python modules may
include unrelated functions and imports. Reject additional visible
`sorted` or `sort` references, shadowing in the selected module,
unsupported forms and missing evidence as in FD-1. This syntactic check
cannot resolve dynamic aliases. Bound Python text to 64 KiB in aggregate,
keys to 16 fields and encoded evidence to 256,000 bytes.

Give the path, function and source lines for the call, input and ordered
fields. Explain that if Python's built-in runs successfully on ordinary
totally ordered values, later fields decide partial ties. Only equal full
keys preserve the relative iteration order of retained items by stability.
The actual input order, callers, runtime bindings and outcomes stay
Unknown. Never infer a deterministic input sequence from a parameter.

[Inferred] Showing which items remain tied may help readers distinguish
a later field deciding a tie from stable preservation of iteration order.

## Can readers distinguish the two kinds of tie?

**FD-7 · prospective synthetic development only.** Select this rule
explicitly before generation. Keep FD-3 except for the comparison below.
Keep Lantern L1, the held-out benchmark and recipe v15 unchanged.

Use a new subject with a primary and secondary key. Keep FD-5's split Q5
and separate display checks. Require Q3 to predict and explain both a
secondary decision and a full tie. Give two additional fresh readers per
page one swap each. Use the same two eligible items, primary key and
first-success stopping rule. Change only whether the secondary values
differ (partial) or match (exact). Require both input orders, the deciding
rule and the stopping reason. Measure each swap separately outside the
six core points. Give each questionnaire its own no-page control.

For each subject and supplement, freeze two matched draws in order.
Count gains and losses over eligible core points and the two swaps.
Q5 parts are diagnostic. Only the combined point counts for retention.
Exclude joint core control passes from both arms. Require at least four
eligible questions including Q1, Q3 and Q5. Control disagreement, mismatched
Q5 control parts, a passed control swap, missing reads or unverified audits
leave the result inconclusive. A failed candidate publication or a material
falsehood blocks advancement. Never infer improvement from missing data.

- On a perfect eligible core baseline, require retention of every pass.
  Report retention separately. It contributes no gain.
- On **each** imperfect baseline require a strict core gain without losing
  a pass. Require a new pass on Q3 or either swap in that same draw.
  A Q2 gain alone cannot establish better understanding of ordering.
- Require Q3 and both swaps on every candidate. A regression or failed
  requirement blocks advancement even at ceiling. With two retained
  perfect baselines, report inconclusive. Advance only to wider development
  with at least one qualifying imperfect pair. Never pool away a failure.

### Spindle calibration

Before a new author trial, test the questions on controlled excerpts.
The synthetic source is fixed below. Do not execute it.

```python
def choose(bids, take):
    for bid in sorted(bids, key=lambda b: (b.delay, -b.quality)):
        if take(bid.label):
            return bid.label
    return None
```

Each excerpt starts with “Consider bids by increasing delay. Call take
with one label at a time in that order. Stop at the first success and
return its label, or return None after exhaustion.” Add either, both or
neither sentence below. Use neither only as a diagnostic if desired.

- At equal delay, higher quality comes first.
- When delay and quality both match, preserve input order.

Ask “For bids (label, delay, quality) Pine (Pine, 3, 4) and Oak (Oak, 3, 9),
compare [Pine, Oak] and [Oak, Pine]. Each call succeeds without mutation.
Give calls and return for each order and explain why.” For exact, replace
9 with 4. Require only Oak both times for partial, Pine then Oak across
the two exact runs, with the corresponding rule and early stop. Use
ordinary integers. A guessed result or conditional without a decision fails.
Expect the complete excerpt to pass both, each one-rule excerpt to pass
only its own probe, and no-page controls to fail both. Freeze inputs and
two blind grading orders. Report deviations without retries. This calibrates
the probes only and cannot qualify a supplement.

### Replay a comparison

Run `python3 scripts/polaris_ties.py trial.json`. This arithmetic check
trusts the operator to bind the frozen design by SHA-256, match the two
draws, check source and publication records, and retain FD-5 display
measurements. It cannot authenticate those inputs. This constructed
example improves Q3 and the exact swap once and retains one perfect core.

```json
{
  "design": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "control": ["000000000", "000000000"],
  "draws": [
    {
      "baseline":  {"published": true, "audit": true, "grades": ["110111110", "110111110"]},
      "candidate": {"published": true, "audit": true, "grades": ["111111111", "111111111"]}
    },
    {
      "baseline":  {"published": true, "audit": true, "grades": ["111111111", "111111111"]},
      "candidate": {"published": true, "audit": true, "grades": ["111111111", "111111111"]}
    }
  ]
}
```

Each grader supplies one binary string per page or combined control in
order Q1, Q2, Q3, Q4, Q5 location, Q5 behavior, Q6, partial, exact. Only
joint passes count. Use JSON null for an unknown flag or an incomplete
grade pair. Set audit true for verified claims, false for a material
falsehood. Set publication false for a known failure including a missing
submission. With no published page, leave audit and grades null. A known
block takes precedence over an inconclusive companion draw. Inspect
`decision` in the report. Successful calculation alone never implies a gain.
