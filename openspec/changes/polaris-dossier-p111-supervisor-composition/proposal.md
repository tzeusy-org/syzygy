# Attended Polaris operator view

[Inferred] The operator needs to identify what the current URL-run attempt is
waiting for, leave the view, and return without starting duplicate work. An
eligible Author clarification must remain discoverable when terminal focus is
unavailable. The view should name the next action and evidence for it at the
first relevant cue.

This candidate replaces REQ-polaris-generation-048 with version 2.87 over
A-378's exact effective v2.85 member. It carries the six attended scenarios
from the independently reviewed #989 design and requalifies their meanings
against current role, pin, packet and lifecycle rules. The archived P111
offer and the earlier #1022 draft retain their exact sources and reviews.
[Semantic delta](SEMANTIC-DELTA.md)
[Design and acceptance](design.md)

The capability declares six operator-view obligations for the existing
attended URL supervisor.

1. Show one verified interval for a named attempt and keep repeat attach idempotent.
2. Show reasoned Unknown for unverified state, incomplete endpoints and unobserved limits.
3. Distinguish inspection, stop, and checked resume while retaining the original deadline.
4. Give an eligible Author cue with reachable keyboard focus and readable feedback.
5. Distinguish an ordinary wait from an unverified wait in the first plain-text cue.
6. Preserve the eligible Author cue through loss of the view or a usable focus binding.

Implementation, live provider trials, additional agent profiles, source and
output screening changes, alternate answer routes and machine-client
authority are non-goals of this specification. Separate implementation
still follows syzygy-iq01 and syzygy-bc0g.
[Capability coverage and contract consequences](VERIFICATION.md)
