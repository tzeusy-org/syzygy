# Polaris paired benchmark · operator specification 1

[Inferred] An operator comparing a plain visualization session, an assessed
draft and a repair needs to know which reader answers changed and what
each procedure cost. This is an offline calculation after blind grading.
It implements the arithmetic of the frozen procedure, with no authority to
change the procedure or choose a product default. See [Protocol 1](EVALUATION.md)
and `git cat-file tag evidence/polaris-protocol-2-2e0c1eb09` for Protocol 2.

The boundary follows VIS-1, VIS-2 and the [explanation specification](../../openspec/changes/polaris-explanation-rewrite/specs/polaris-explanation/spec.md)
NG-1. The operator supplies screened observations. The calculator reads
JSON and writes JSON. It never runs a subject, calls a provider, reads a
key, grades prose or changes the generation controller. Revisit by
2027-01-11 and retire the experiment unless it replaces manual comparison.

## Run and verify

From the repository root, with Python 3.11 or later, try the synthetic
example. Keep trial files outside repositories. Set tool to an absolute path if changing directories.

```sh
tool="$PWD/scripts/polaris_benchmark.py"
cd "$(mktemp -d)" || exit 1
python3 "$tool" example > trial.json
python3 "$tool" score trial.json > report.json
python3 "$tool" replay trial.json report.json
```

**PB-1 · Reproducibility.** When given the same trial bytes and calculator,
score emits identical sorted JSON including SHA-256 of both inputs (trial
and script). Replay recomputes and checks the exact report bytes. Success
exits 0. A mismatch, including a damaged report, exits 1. Malformed trials, duplicate keys, bad field sets
or unreadable files exit 2 without a report or input contents in diagnostics.
Unknown is a valid measurement outcome. The hashes detect drift against a
retained report, not forgery of both files. Keep the original evidence
separately. Use the original calculator revision to replay.

## Record format

Use the example for exact field names. `version` is 1. `kind` is
`synthetic` or `recorded`. The generated example is invented arithmetic,
never reader evidence. `manifest` is the SHA-256 of the separately sealed
execution manifest. Before a real trial, commit the randomized order,
blinding map digest, source pin and admitted blobs, software and model
versions, budgets, policy, proof, prompts, key and grading rubric as
Protocol 2 specifies. Keep the mapping and key private. Use lowercase
64-character hex digests. Do not put answers, paths, prompts or credentials
in this file.

**PB-2 · Matched requests.** Two ordered blocks each hold one `baseline`,
one `assessed` and one `repair`. Supply distinct `request` digests for the
four independent draws. Within a block the repair shares the assessed
request, starting `draft` and first `assessment` digests. Each arm names
the same `admitted` digest as the trial. When these identities differ,
reject the record. `paired` attests that the branch preserved the remaining
budget and presentation apart from intended repairs. Only true permits
a repair comparison. `verified` attests to the remaining protocol conditions,
including independent draws, screening, confinement, blinding, inspection
and access separation. False or null leaves both comparisons Unknown.
The operator verifies these claims against original receipts before scoring.
The calculator checks consistency only.

**PB-3 · Reader evidence.** For `controls`, `site` and `source` supply six
grade pairs in this order — prediction, boundary, transfer, evidence route,
change location and justified uncertainty. Site means site only. Source
means site with admitted evidence. Each pair holds two independent integer
grades (0, 1 or 2), or replace the pair with null if evidence is missing.
Only [2, 2] passes. When a no-site control passes, exclude that task from
thresholds and vetoes. Require four remaining tasks including prediction
and at least one of boundary or transfer. Round 75% up. Missing controls,
insufficient task mix or missing eligible grades leave the affected result
Unknown. Report both grades, disagreement counts and per-mode passes.

Each arm has a `status` of usable, disqualified or unknown. A usable site
has a rendered `artifact` digest and both grade lists. Reuse the same
grades for identical rendered bytes and disclose reuse. Contradictory
reads are invalid. Disqualified or unknown arms carry null modes and
may lack an artifact (null). A disqualification contributes no passes
per request and still incurs full cost. No reader was tested. An unknown
site contributes unknown results. The operator separately retains stop
reasons, usage by token type, elapsed times and grounds for disqualification.

**PB-4 · Useful first drafts.** When both assessed drafts are usable,
each meets the threshold in both modes, and their pooled passes at least
match baseline in each mode, the reader criterion holds unless the assessed
arm loses a baseline boundary pass in both blocks. Count a loss in either mode within each block, even if the modes differ across blocks. A weak boundary
cannot veto. Report the two modes independently.

**PB-5 · Incremental repair.** When each paired draft gains a non-weak site-only
pass, loses no eligible pass in either mode, retains usable yield and
introduces no new trust failure, the reader and trust criterion holds.
Report gained and lost tasks for each block. Record `newTrustFailure` per
repair as true, false or null. An unverified pairing, missing trust judgment
or unavailable starting site cannot establish benefit. A tie is insufficient.

**PB-6 · Economics and interpretation.** `cost` is a nonnegative integer
in one common pricing unit, or null. Include failures. For repair enter
only incremental cost. Charge the full assessed request to the repair
procedure too. For each arm report total cost, usable count out of two and
exact cost per usable site as a fraction. Compare with 1.5 times baseline
for assessed, and 1.5 times assessed for repair. Missing costs, incomparable
prices (`comparable` other than true), unknown yield or no usable sites
leave the affected economic test Unknown. When a required observation
is unavailable, the combined result is Unknown. Otherwise both the
reader and cost criteria must hold. Results concern this sample only.
Human understanding remains Unknown. A favorable pilot calls for a new
subject. Keep repair explicit pending independent evidence.
