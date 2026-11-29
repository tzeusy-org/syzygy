# REQ-polaris-generation-034 top-unit coverage semantic delta

## Predecessor

[Observed] REQ-polaris-generation-034 v2.83, the claim-ledger equality (syzygy-5dhm.35, A-361), at `5b40e6c699ce2d043d014119b3219d7c3b6bdfff`, `openspec/changes/dossier-claim-ledger-equality/proposed/polaris-generation/spec.md`, SHA-256 `4096b72f8e793bbb5e85151a0f2ccce3187af7489acc3c10c05668044b35b2f1`, 425 scenario headings. It is the effective REQ-034 on `origin/main` at `9eb6d8b13`, over v2.67 (the state figures, A-362) and v2.66 (the running example, A-359). This change was first built and reviewed over v2.80, the salience ranking; main took v2.66, v2.67 and v2.83 over v2.80 first, so it was rebuilt by its script over the claim-ledger equality, its additions unchanged.

## Amended in place

- The title and the banner paragraph name version 2.84, its predecessor and its tag.
- The event-response form's Observable, Oracle and Falsifier lines each gain one sentence for the top-unit coverage; their predecessor bytes are kept as each line's prefix.

## Added

- Two paragraphs immediately after the salience page paragraph: rule `top-unit-coverage` version 1, its four states and their order, the reading parts that cover a unit, the decline through discovery's excluded or deferred paths, and check's `topUnitAdvice` member over a ranking check computes from what it derived; and the review page's `review-top-units` group, its count sentence, its details and its Unknown form.
- Seven scenarios immediately after the last scenario: an uncovered unit named in the advice; a declined unit not advised again; an unmeasured unit Unknown, never covered; only the first ten units and only the reading content; the count on the review page; the coverage Unknown with the ranking; and no other byte changing. The proposed requirement has 432 scenarios; the 425 predecessor scenarios are byte-identical.

## Carried and reversed

[Observed] `docs/evidence/syzygy-5dhm-78/top_units_build_spec.py` builds the proposed text from the predecessor's bytes; `docs/evidence/syzygy-5dhm-78/top_units_inverse.py` removes its additions, restores the title and banner and recovers the predecessor exactly. The warrants are the predecessor's. No finding, outcome, brief, schema, gate or provider-mode byte changes; an operator-agent render gains one group on `review.html`, and check's report one advice member. Check now reads the candidate test files the render reads, for its own ranking; the salience ranking's structure input also accepts the facts check derives, its rule unchanged. REQ-polaris-generation-033 and REQ-polaris-generation-035 are not amended.
