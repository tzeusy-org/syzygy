Reviewed commit f9f8ef5d40dd02d70e44a7cc49e8da66cf8a3b5e

Verdict [Inferred] REVISE before adoption. The exploratory scope is clear.

[Observed] The map contains 73 rows spanning RFC8-1 through RFC8-32. Clause presence overstates demonstrated coverage in three places.

1. [Observed] REQ-009 gives a commissioned open dependent normalized `planned`. The design retains POC-REQ-062, which gives the same item eligibility `blocked` when its known blocker set is nonempty. [Inferred] Require a single fixture displaying raw `open`, eligibility `blocked`, normalized `planned` and the blocker identity together across channels and counts. Remove the blocker hypothetically and verify that neither recorded field changes. Otherwise a reader could mistake a conditional result for permission to dispatch.

2. [Observed] REQ-006’s active-claim scenario expects a pending absence expandable to a warranted revision without supplying a Commission. REQ-003 separately removes C and expects degraded provenance. RFC8-10 requires “the pinned warranted intent revision” and RFC2-19(a) carries that revision in the absence disclosure. [Inferred] Supply C in the positive fixture. Repeat with C missing, distinguishing an adapter-created orphan from externally created work. Preserve the merge, expose the broken warrant and forbid an invented revision or satisfaction claim.

3. [Observed] REQ-005 rejects joint selection and tests return navigation. REQ-004 tests local edge removal. Neither exercises the direction decision’s “which assumptions differ from the recorded state” for two separately selectable plans. [Inferred] Compare P and Q against one base, with different prerequisites, a shared unresolved constraint and an unchanged active task. Require each path’s exact affected identities, surviving constraint and evidence limits, then restore Base. Reject any claim that activity advanced the destination or choosing a proposal granted authority.
