# Generate a Polaris explanation

Recipe v14 gives you one draft and its assessment by default. The coach
can identify gaps and propose repairs. The command stops before spending
on an escalation or a second draft.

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
