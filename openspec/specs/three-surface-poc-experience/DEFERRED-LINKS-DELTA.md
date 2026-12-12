# Trajectory deferred links amendment v1.0 · syzygy-oc91.1

[Observed] The unscored Butlers capture recorded on syzygy-oj20.4 at
Dolt `kqil3rk8gj99n2bsdu0lf1aqk40g5b3q` had five local pairs from two
deferred items. Both eligibility presentations hid all five. At base
`090376c47` POC-REQ-062 only required links for blocked items.

[Inferred] This changes behavior under [POC-REQ-062](spec.md#requirement-poc-req-062--trajectory-derives-eligibility-from-revision-bound-dependencies).
It implements a part of A-498's roadmap in the existing card view.
A card names up to three neighbors per direction to bound added list
cost while retaining both branches of the observed case. The response
ceiling still applies. A high-degree graph can exceed it. Existing
blocked lists retain their separate size concern (syzygy-262m).

## CC-SPEC-11 amendment scope

| Obligation | Disposition |
| --- | --- |
| Preserve known deferred edges through partial uncertainty, withhold unproven edges | Covered by POC-REQ-062, deferral case and existing refusal cases |
| Follow each displayed link without affecting dispatch, with round trips for mutually visible pairs | Covered by POC-REQ-062, deferral and junction cases |
| Share complete identities and pages, disclose bounded card lists and omissions | Covered by POC-REQ-062, junction case |

[Inferred] Three declared obligations, three covered. Carry the existing
[clause map](CONTRACT-COVERAGE.md) forward with RFC8-13 updated.
RFC4-15's inputs and RFC8-17's blocked causes stay fixed. Neither
normalized state nor the rest of the successor is adopted here.

## Impact and reversal

[Observed] At the base, a case-insensitive sweep of 136 OpenSpec spec.md
files (420 requirement headings) for POC-REQ-062, tracker-deferred,
derived eligibility, known blocker, dependency metadata and blocked cause
found the current POC, successor draft and historical material. Reviewed
the title list rule separately. [Inferred] POC-REQ-042 already consumes
062 for grouping. Keep its parent semantics and default page order.
Apply 063's list policy without adding a circular parent warrant.
Keep 044's opening and 020's shared-model rule. Candidate Trajectory 004
and 009 must retain the distinction between links and readiness.
No new source, permission, persisted record, or evaluation. Regenerate
the [union](GOVERNING-DEPENDENCIES.md) for the changed source digest.
Revert projection, rendering, checks and specification together using the
adoption row. The offline study and archived specifications stay intact.

[Observed] [Independent review](../../../docs/reviews/TRAJECTORY-DEFERRED-LINKS-RAW.md)
returned REVISE on `2b97d7fb0`. The amended junction case and guide
limit round trips to mutually visible pairs. The test follows the fourth
dependent back to the hub and checks the inverse omission independently.
The projection and renderer are unchanged since review.
