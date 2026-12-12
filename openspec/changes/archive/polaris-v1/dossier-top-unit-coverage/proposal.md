# Advise when a top-ranked unit is cited nowhere, and count top-ten coverage on the review page

## Why

[Observed] Pursuit move R19 (`docs/pursuits/2026-11-21b-vision-pursuit.md`) asks that check advise when one of the top units has no Pole, section or atlas card that cites it, that the review page show coverage of the top ten as a count, and that the author may decline a unit with a reason; it never forces prose. Coverage today is measured against an inventory a session wrote, so the author and the inventory can miss the same important thing; the salience ranking (version 2.80, the move's first slice) is computed from the pinned tree alone. This is the move's second slice (syzygy-5dhm.78).

## Change

[Inferred] Amend REQ-polaris-generation-034 in full. Rule `top-unit-coverage` version 1 takes the first ten units of a salience ranking and marks each `covered` where a citation in the draft's reading content names a path under it, `declined` where the draft's discovery lists the unit among its excluded or deferred paths with a reason, `unknown` where the ranking measured none of its terms, and `uncovered` otherwise. Check reports, as advice only, each uncovered top unit by name, over a ranking it computes from what it derived itself; a declined unit is not advised again. Each operator-agent render states the coverage as a count on the review page, over its own `salience` member. No finding, gate, outcome, schema, brief or provider-mode byte changes. REQ-polaris-generation-033 and REQ-polaris-generation-035 are not amended.
