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
