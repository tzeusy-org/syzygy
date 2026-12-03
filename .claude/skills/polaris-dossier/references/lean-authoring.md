# Author the bound Lean form

Use this guidance after the installed Syzygy runner issues a brief for
`polaris-dossier-local-lean/1` and verifies its matching run identity and
schema digest. [REQ-polaris-generation-034](../../../../openspec/changes/polaris-lean-dossier-successor/proposed/polaris-generation/spec.md)
sets these terms. Follow the issued execution and source admission rules.

## Plan the reading

Start from the reader, the pinned and admitted evidence, and the questions
that evidence can answer. The next useful action and the mechanism behind it
often suffice for a compact project. A distinct purpose, boundary or decision
can earn another page. Use a map for a supported relationship across admitted
units that matters to the reader. A figure can answer one question within a
page, including a mechanism in a single-file project.

For a planning suggestion, run
[the reading-plan helper](../../../../scripts/polaris_reading_plan.py)
from the Syzygy checkout with one metadata object on standard input.
Set file and unit counts to null if unknown. The audience is
`newcomer`, `maintainer`, or `operator`. For each of `usage`, `mechanism`,
`overview`, `deep-dive` and `map`, record your evidence assessment as
`supported`, `unknown`, or `withheld`.

```bash
python3 scripts/polaris_reading_plan.py <<'JSON'
{"fileCount":14,"unitCount":1,"audience":"newcomer","support":{"usage":"supported","mechanism":"supported","overview":"unknown","deep-dive":"unknown","map":"unknown"}}
JSON
```

The suggestions are advisory. Inspect what admitted evidence answers each
chosen question and load only its linked page guide from the routing table.
Use a distinct reader question and admitted support for a question outside
the five suggested kinds. Preserve material Unknowns and safe omissions in
the relevant reading and evidence routes.

## Draft and check

Use the issued schema to record ordered pages, stable slugs and declared
questions. Give each page and addressed section a visible question, the start
of an answer, and a usable next action and evidence. Attach each
load-bearing claim to its covering checked reference or record its applicable
epistemic treatment. A quote carries the pinned commit, admitted path, exact
byte range and digest. Syzygy verifies the admitted bytes. The fidelity
reviewer judges whether those bytes support the precise claim.

Keep linked evidence reachable by keyboard. Place the screened supporting
records in the declared evidence destinations and linked run appendix.
When a figure or chart serves a particular question, keep its presentational
and evidence states in the issued schema.

Run the checks the brief specifies. Submit the frozen screened claims and
evidence for independent fidelity review. The separate independent design
review uses the rendered site, all emitted routes and every declared
question. Use the runner's terminal command and report its disposition.
