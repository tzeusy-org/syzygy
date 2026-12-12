# Polaris explanation 0.2.14 · assess one draft by default

Agent adoption A-487 under VIS-4 and CC-SPEC-10, 2026-12-12, for
`syzygy-cmfa.1`. This amends [the specification](specs/polaris-explanation/spec.md)
in place from 0.2.13 (A-481, tag `polaris-explanation-v0.2.13`).
The successor tag is `polaris-explanation-v0.2.14`.

## Decision and evidence

[Observed] In the [paired v13 record](https://github.com/tzeusy-org/syzygy/blob/33cbcddff302fc26250e5b3072652a24551edbc8/docs/evidence/syzygy-x0j4/paired-v13/paired-v13-evidence-2026-12-11.json)
the one usable pair passed two of four non-weak site-only model-reader
tasks in both arms. Both arms included the first assessment. In the
other pair, four of five pages were refused. A repair exposed two broken
links and lost the comparison. The source is retained at that commit
following A-484.

[Inferred] Spend on further drafts should be deliberate. Preserve the
first assessment because it records gaps readers might otherwise miss.
No finding here establishes equivalence. [Unknown] Human comprehension,
transfer to other subjects and the effect of skipping assessment.

## Change in meaning

| Subject | At 0.2.13 | At 0.2.14 |
|---|---|---|
| PEX-REQ-042, O-25 | The text couples recording the check results with handing them over. | Record the results beside the findings even if nothing follows. Only a repair attempt receives the handoff. |
| PEX-REQ-050, O-26, NG-10 | The always-requesting scenario expects two rounds. The supplied recipe asks for two. | The shipped recipe must request zero. An explicit recipe can request more. The effective repair limit is the selected count capped at two, fixed before the first send. At zero there is still an assessment but no repair or escalation. |
| PEX-REQ-051 | The stop rule names two rounds explicitly and the budget row refers to any end under PEX-REQ-050. | Stop at the effective limit. Budget exhaustion requires insufficient remaining budget for a required step or an overrun. Readiness still depends on inspected scope, coverage and trust. |
| PEX-REQ-052, O-29 | The record identifies the recipe and accounts for attempts. | Record the effective limit before the first send and distinguish proposed repairs from rounds started. An undetermined limit is Unknown with a reason and permits no send. Absence in a historical record never establishes zero. |

The sessions note and coverage tables follow these changes. The effective
repair limit is the only new term. The default scenario adds one case to
the specification, bringing the total to 40 scenarios across the same
24 requirements. The earlier two-round scenario now exercises the cap.

## Boundaries, migration and review

VIS-1 and VIS-2 still govern what the reader can rely on. The same five
stops, trust comparison, first assessment, usage accounting, step ceilings,
three proposals per round, single escalation and ban on retries remain.
There is no change to the contract warrants, screening, source access,
provider egress, sandbox, repositories, exposure or release. The protocol
and old results keep their original meanings.

[Inferred] The A-486 changes on main remain outside this capability.
The Part B2 reasons now name the specific boundaries for RFC4-23,
RFC7-23/25 and RFC8-12/13/15/16. A local explanation neither projects
Trajectory state nor acts as a governed intent artifact.

[Observed] At the predecessor, the detailed design and the controller in
`packages/polaris-explanation/src/rounds.ts` already honor a lower recipe
limit. The supplied recipe, operator help and run record still need the
implementation in [task 3.7](tasks.md). Use an explicit two-round recipe
to repeat the prior procedure. Preserve historical records on upgrade or
rollback. Reverting after implementation also requires reverting the
matching recipe and controller changes.

Review the changed specification and companions together under CC-REV-2
and CC-REV-6. The earlier review of a planning brief covers none of these
bytes. Bind the review and dispositions to the reviewed commit in the
delivery record for `syzygy-cmfa.1`.
