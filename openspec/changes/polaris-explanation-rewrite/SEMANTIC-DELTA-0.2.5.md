# Semantic delta 0.2.5 — PEX-REQ-030, 031, 032 and 040: where the opening starts, what a step is, which edges a check reads, and an unassessed relationship

**Artifact(s):**         `openspec/changes/polaris-explanation-rewrite/specs/polaris-explanation/spec.md`
**Stable IDs affected:**  PEX-REQ-030 (required behavior, observable); PEX-REQ-031 (required behavior: its first, second and last sentences); PEX-REQ-032 (required behavior); PEX-REQ-040 (its second scenario's THEN); the reader note "Trust failure", item (a). No other scenario, oracle, falsifier or identifier.
**Change class:**         Normative. PEX-REQ-030 and PEX-REQ-031 are made exact where two readings stood; PEX-REQ-032 divides its edge obligation between the capability's check (marked edges) and the coach's judgment (unmarked shapes); PEX-REQ-040's scenario is brought into line with PEX-REQ-032's Unknown disposition. The class is a reviewable claim.
**Author:**               worker (agent session), for syzygy-x0j4.6.1 (M3-A)
**Date:**                 2026-12-09

Adopted by agent adoption A-461 (`.syzygy/governance/decisions/AGENT-ADOPTIONS.md`), with the tag
`polaris-explanation-v0.2.5`, created on the merge commit on main. Predecessor: 0.2.4, adopted by A-463 (design profile
version 3, syzygy-x0j4.26), tag `polaris-explanation-v0.2.4`. The row number A-461 was assigned before A-462 and A-463 and
is kept.

## Current meaning

PEX-REQ-030's required behavior opens:

> WHEN a reader opens the site's entry page, the first block SHALL be one of two things:

and its observable is "the entry page's first block; the check results." The site's entry page is the shell's contents page
(`index.html`), whose first block is the shell's own heading, never an authored block; and an opening usually begins with a
framing heading. Read literally, no candidate passes.

PEX-REQ-031's required behavior holds two sentences about a step:

> … at least two ordered steps between them, each step a block that carries a kind. … A site with neither, or a journey step
> with neither kind nor framing mark, is a failed journey check.

The first fails a framing step; the second does not. Its second sentence asks for "at least one block marked as a branch or a
limit" after the journey, on any page and of any kind, framing included; and the input and outcome need only be "named".

PEX-REQ-032's required behavior says:

> Every edge, condition and transition a figure shows SHALL carry an evidence reference.

but nothing says how a check finds an edge. An SVG shape is a line, a path or a polygon whether or not it draws an edge, so
no parse of a drawing tells an edge from an arrowhead, a box or a decoration.

PEX-REQ-040's second scenario ends:

> **THEN** that assessment is recorded as invalid, and the relationship is listed as missing

while PEX-REQ-032 says a relationship that no valid assessment of the candidate judged is Unknown, *not assessed for this
candidate*, and not drawn. The scenario's assessment is invalid, so it judged nothing.

The "Trust failure" note, item (a):

> (a) an evidence reference that fails, or an edge, condition or transition of a figure that carries none (PEX-REQ-020,
> PEX-REQ-032);

## Proposed meaning

PEX-REQ-030's required behavior opens:

> WHEN a reader opens the site's entry page, the first block of the opening that is not framing, the opening being the first
> stop of the primary reading route that the entry page lists, SHALL be one of two things:

and its observable is "the opening's first block that is not framing; the check results."

PEX-REQ-031's required behavior:

> WHEN a reader follows the primary reading route from the opening, the site SHALL present one journey: a named starting
> input, a named outcome, and at least two ordered steps between them, each of them a block that carries a kind. After the
> journey, where that reader reaches it, the site SHALL hold at least one block that carries a kind marked as a branch or a
> limit of it, or the fixed form saying the author identified none. Where the author gives no journey, the site SHALL hold in
> its place a block of kind *Unknown* with its reason. A site with neither, or an input, step, outcome, branch or limit that
> carries no kind (a framing block carries none), is a failed journey check.

Three readings are made exact here, each stricter than the words it replaces. A step carries a kind, so a framing step fails
(the stricter of the two sentences). The input and outcome carry a kind too, as each step does, so a framing input or outcome
fails. A branch or limit carries a kind, so a framing one fails: the recipe's own example gives the limit a kind, and a framing
limit escapes every evidence check, since no check asks a framing block for a reference (#1230 review S1, decided by the lead).
"Where that reader reaches it" means after the outcome on the journey's page, or on a page a reader reaches by links from the
opening's page; a branch, limit or fixed form on a page no link reaches does not count (#1230 N1). The checks also read
"named", "states" and "a block" as holding text: an empty declares block, input, step, outcome, branch or limit fails. That is
a reading of the existing words, not a new obligation.

PEX-REQ-032, after "Every edge, condition and transition a figure shows SHALL carry an evidence reference.":

> An edge, condition or transition is an element the conventions mark as one, and the capability's check reads those. Whether
> a shape the author left unmarked draws one is the coach's judgment: one that does is a trust failure of class *reference*
> that the coach reports, naming the figure, and no check of the capability's decides it.

PEX-REQ-040's second scenario:

> **THEN** that assessment is recorded as invalid, and the relationship is not recorded as drawn for that candidate: it is
> Unknown, *not assessed for this candidate*

Item (a):

> (a) an evidence reference that fails, or an edge, condition or transition of a figure that carries none, as the conventions
> mark it or, for one left unmarked, as the coach judges it (PEX-REQ-020, PEX-REQ-032);

The head banner names 0.2.5, A-461 and the tag, and says what 0.2.5 changes.

## What explicitly does NOT change

- PEX-REQ-030's two forms (a *declares* block with a resolving reference, or the fixed no-declared-purpose form), that an
  inference does not satisfy the first, its case, oracle, falsifier and scenarios, and U-2.
- PEX-REQ-031's journey (a named input, a named outcome, two or more ordered steps, a branch or limit or the fixed form after
  it, or an Unknown with its reason in its place), its case, oracle, falsifier and scenario.
- PEX-REQ-032's dispositions (drawn naming the figure, missing, or Unknown *not assessed for this candidate*), that the
  capability never removes an edge, that leaving one out is the author's act said in a gap statement, the gap statement's
  placement check, its case, oracle, falsifier and scenarios. The end-to-end two-candidate case of PEX-REQ-040 belongs to M3-B
  (syzygy-x0j4.6.2), where a run makes a second candidate.
- PEX-REQ-040's dimensions, its first scenario, and the rule that the deleted figure's dimension may not turn not-applicable.
- Trust failure items (b) to (i), the closed vocabulary of classes, the stop rules and the counts (24 requirements, 40
  scenarios at most). Every other requirement, Unknown and open question.

## Warrant

VIS-4 as amended by D10 (a specification version is an agent adoption) and CC-SPEC-10. VIS-1 and VIS-2 are the warrants of
PEX-REQ-030 to 032: a check that cannot pass any candidate, or that reads two meanings into one sentence, says nothing true
about a site; and a check that claimed to find every edge in an SVG would report a judgment as a fact. The edge sentence
follows 0.2.2's division for PEX-REQ-012 (labels by check, order by the coach).

## Evidence or decision basis

- The approved M3-A plan for syzygy-x0j4.6.1 (lead approval, 2026-12-08), items 1 to 3, and the lead's confirmation of the
  stricter reading of a journey step.
- The opening and journey checks (`packages/polaris-explanation/src/reader-contract.ts`), the edge check in publication, and
  the relationship dispositions (`relationships.ts`), with their conformance files `pex-req-030.test.ts` to
  `pex-req-032.test.ts` and the rule-6 record of this change.

## Terms introduced / retired

None. "Opening" and "primary reading route" are the specification's own terms.

## Downstream impact

**Method.** Run at commit `35e4be69d7824593b4c1794c717fbb2daf88a1f6` (the branch after the #1230 review's fixes; main
`1a3a6db0d` merged), over the 12,534 paths that commit tracks less this delta itself, so 12,533, for eight literals:
`PEX-REQ-030`, `PEX-REQ-031`, `PEX-REQ-032`, `PEX-REQ-040`, ``polaris-explanation` 0.2.4``, `polaris-explanation 0.2.4`,
`polaris-explanation-v0.2.4` and `recipe version 5` (case-sensitive, fixed strings), by `git grep -l -I -F <literal>
<commit> -- ':!<this delta>'` and by a Python read of each blob at that commit that holds no NUL in its first 8,000 bytes.
The two agree on every literal: 18, 15, 25, 25, 0, 1, 3 and 1 files, 40 in their union. By place: one in `.syzygy` (the
adoption log: A-461 and earlier rows), seven under `apps/syzygy/src` and thirteen under `packages/polaris-explanation/src`
(this change's code and tests, or citations whose meaning is unchanged), four under `docs/evidence/syzygy-x0j4-5-1` and four
under `docs/reviews/syzygy-x0j4` (records and raw reviews: history, not edited), two under `docs/evidence/syzygy-x0j4-6-1`
(this change's mutants runner and record), `docs/polaris-explanation/DESIGN-PROFILE.md` (cites PEX-REQ-040's refusal of an
assessment, unchanged), and eight under the change directory, dispositioned below; `FUNNEL-SUMMARY.md` and the earlier
deltas are history. A second sweep at the same commit, for the replaced wording ("entry page's first block", "neither kind
nor framing", "listed as missing") outside `openspec/changes/archive/`, `docs/reviews/`, `docs/evidence/` and
`.syzygy/governance/contracts/candidates/three-surface-poc-governedby-reference-amendment/` (an archived capability's
wording quoted in impact records), finds it once: A-461's own reason column, which quotes it as the predecessor's
wording. The spec's remaining "relationship is missing" (PEX-REQ-051's scenario) is a relationship the kept candidate's valid
assessment judged missing, which is unchanged.

| Dependent | Disposition |
|---|---|
| `spec.md` (the four requirements, note (a), the head banner) | Changed here |
| `GOVERNING-DEPENDENCIES.md` (spec digest) | Regenerated |
| `CAPABILITY-COVERAGE.md`, `CONTRACT-COVERAGE.md` (version banners) | Name 0.2.5 |
| `design.md`, `tasks.md` (heads; tasks 3.1 and 3.2) | Name 0.2.5; 3.1 and 3.2 ticked |
| `AGENTS.md`, `PROJECT-STATUS.md` | Name 0.2.5 and A-461 |
| `AGENT-ADOPTIONS.md` | Row A-461 |
| The recipe's instruction files (`recipe version 5` headings) | Recipe version 6: `conventions.md` gives the opening, journey, edge and gap markup; `author.md` and `coach.md` one sentence each; `constructs.json` admits the new marks |
| Code, tests and records of syzygy-x0j4.6.1 | This change's |
| Evidence and reviews of earlier work | History: not edited |

## Migration / supersession plan

Everything above lands in one change, the merge of the syzygy-x0j4.6.1 pull request. The predecessor stays reachable at its
tag. No digest-bound artifact is touched. A site authored under recipe version 5 or earlier carries no journey or edge marks,
so its journey check fails and its figures have no marked edge; nothing re-runs them.

## Review

**Required class:**  one independent review (CC-REV-4 as amended 2026-11-21), gating nothing.
**Reviewer:**        named on the syzygy-x0j4.6.1 pull request.
**Verdict:**         pending.
