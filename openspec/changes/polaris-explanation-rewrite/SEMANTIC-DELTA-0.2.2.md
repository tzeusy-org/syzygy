# Semantic delta 0.2.2 — PEX-REQ-012: the label check, unmarked drawings, and the coach's order judgment

**Artifact(s):**         `openspec/changes/polaris-explanation-rewrite/specs/polaris-explanation/spec.md`
**Stable IDs affected:**  PEX-REQ-012 (its required behavior); the reader note "Trust failure", item (c). No scenario, oracle or other identifier.
**Change class:**         Normative. PEX-REQ-012's obligation is divided between who discharges it: the capability's check (every label, of every drawing) and the coach's judgment (order, conditions and outcomes). A new kind of trust failure, the coach's, enters (c). The class is a reviewable claim.
**Author:**               worker-m1a (agent session), for syzygy-x0j4.17
**Date:**                 2026-12-09

Adopted by agent adoption A-458 (`.syzygy/governance/decisions/AGENT-ADOPTIONS.md`), with the tag
`polaris-explanation-v0.2.2` on the merge commit on main. Predecessor: 0.2.1, adopted by A-456, tag
`polaris-explanation-v0.2.1`.

## Current meaning

PEX-REQ-012's required behavior, at 0.2.1, its last two sentences:

> A figure without one, or one whose equivalent lacks a label the figure shows, is a failed check and is shown
> as such at the figure. A drawing whose labels cannot be read as text is not a figure: its label check is
> recorded as not run.

The "Trust failure" reader note, item (c), at 0.2.1:

> (c) a figure with no text equivalent, or one that lacks a label the figure shows (PEX-REQ-012);

At 0.2.1 the requirement asks that an equivalent state the figure's order, conditions and outcomes, but nothing
says who finds an equivalent that does not, and (c) does not count it as a trust failure. The 2026-12-08 audit
(syzygy-x0j4.17, item 3) observed "Done, if ready, Send." pass against labels Send, if ready and Done.

## Proposed meaning

PEX-REQ-012's required behavior, at 0.2.2, the same two sentences followed by:

> A drawing outside a block marked as a figure is a figure without an equivalent. A drawing whose labels
> cannot be read as text is not a figure: its label check is recorded as not run. That check reads labels
> only. Whether an equivalent states the figure's order, its conditions and its outcomes is the coach's
> judgment (PEX-REQ-042): an equivalent that does not is a trust failure of class `text-equivalent` that the
> coach reports, naming the figure, and no check of the capability's decides it.

Item (c), at 0.2.2:

> (c) a figure with no text equivalent, one whose equivalent lacks a label the figure shows, or, as the coach
> judges it, one whose equivalent does not state the figure's order, conditions and outcomes (PEX-REQ-012);

The head banner names 0.2.2, A-458 and the tag, and says what 0.2.2 changes.

## What explicitly does NOT change

- PEX-REQ-012's first sentence (every figure has an equivalent in its block, reachable without a pointing device,
  that names every entity and states order, conditions and outcomes), its case, observable, oracle, oracle
  independence, falsifier and scenario. The oracle still checks a fixture's written key; the fixture's
  equivalent is the author's, and publication keeps it.
- Trust failure items (a), (b) and (d) to (i), and the rule that a trust failure is recorded with who found it:
  one of the capability's checks, or the coach in a valid assessment. The coach's report was already allowed;
  this names a case it covers.
- The closed vocabulary of trust-failure classes (`text-equivalent` already exists), the stop rules (a known
  trust failure, found or reported, keeps a candidate from "ready within inspected scope"), and the counts
  (24 requirements, 40 scenarios at most).
- Every other requirement, Unknown and open question.

## Warrant

VIS-4 as amended by D10 (a specification version is an agent adoption) and CC-SPEC-10. VIS-1 and VIS-7 are
PEX-REQ-012's warrants: an equivalent that names every label in the wrong order says something the figure does
not, and no static parse of a drawing reads its order (an SVG's document order is not its reading order). The
lead approved this route over the lighter one (a design point, with the coach naming a repair rather than a
trust failure), because only a trust failure keeps an out-of-order equivalent from "ready".

## Evidence or decision basis

- The read-only audit of polaris-explanation 0.2.0 at `604be860f` (2026-12-08), recorded in the bead
  syzygy-x0j4.17: items 1 to 3, each [Observed] on throwaway inputs through the real publish.
- `docs/evidence/syzygy-x0j4-17/x0j4-17-evidence-2026-12-09.json` and the rule-6 record beside it: the code
  half (unmarked drawings and every drawing's labels) and the recipe text (`coach.md` asks for the judgment,
  `conventions.md` puts every drawing in a marked figure), each with a mutant killed.

All are tracked in this repository, except the audit itself, which the bead records.

## Terms introduced / retired

None.

## Downstream impact

**Method.** Two sweeps over the paths tracked at `14ce9df12` (12,412; the merge of main `f66cbbb1b` into this
branch, before this version's edits), for the literals `PEX-REQ-012`, `polaris-explanation 0.2.1`,
`` polaris-explanation` 0.2.1 ``, `version 0.2.1` and `recipe version 3` (case-sensitive, fixed strings):
`git grep -l -I -F`, and a Python read of each tracked text file testing `in`. The two agree: 42 files.

| Dependent | Disposition |
|---|---|
| `spec.md` (PEX-REQ-012, note (c), the head banner) | Changed here |
| `GOVERNING-DEPENDENCIES.md` (spec digest) | Regenerated (`scripts/build_polaris_explanation_spec_dependencies.py`) |
| `CAPABILITY-COVERAGE.md`, `CONTRACT-COVERAGE.md` (version banners; O-10, RFC7-28, RFC7-34 rows) | Name 0.2.2; no obligation or row changes: O-10 stays covered by PEX-REQ-012 |
| `design.md`, `tasks.md` (heads) | Name 0.2.2 (`tasks.md` 1.8 is done and describes the label check, which stands) |
| `FUNNEL-SUMMARY.md` (lists PEX-REQ-012 among the 0.2.0 requirements) | Unchanged: answers the 0.2.0 funnel |
| `AGENTS.md`, `PROJECT-STATUS.md` | Name 0.2.2 and A-458 |
| `AGENT-ADOPTIONS.md` | Row A-458 |
| The recipe's five instruction files (`recipe version 3` headings) | Recipe version 4; `coach.md` and `conventions.md` carry the new text |
| `publication.ts`, `publication.test.ts`, `coach.test.ts`, `pex-req-012.test.ts`, the x0j4.17 evidence | This change's code, tests and records |
| `markup.ts`, `run-record.ts` (comments citing PEX-REQ-012) | Unchanged: they cite the requirement, whose check they serve as before |
| Evidence and reviews of earlier work (`docs/evidence/syzygy-x0j4-4-3/`, `-4-4/`, `-5-2/`, `m1f/`, `docs/reviews/syzygy-x0j4/PEX-SPEC-R1-*`) | History: they name the version or requirement as it stood when they ran; not edited |

## Migration / supersession plan

Everything above lands in one change, the merge of the x0j4.17 pull request. 0.2.1 stays reachable at its tag.
No digest-bound artifact is touched. A run under recipe version 3 or earlier has no coach instruction for the
order judgment, so its assessments report none; nothing re-runs them.

## Review

**Required class:**  one independent review (CC-REV-4 as amended 2026-11-21), gating nothing.
**Reviewer:**        reviewer-m1a, on the x0j4.17 pull request.
**Verdict:**         pending.
