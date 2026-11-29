# REQ-polaris-generation-034 top-unit coverage semantic delta

## Predecessor

[Observed] REQ-polaris-generation-034 v2.66, the running example (syzygy-3efd.54, A-359), at `7a1ffaff8844d43c557ebdd5d48a8963040d9533`, `openspec/changes/dossier-running-example/proposed/polaris-generation/spec.md`, SHA-256 `f4f5a281856155e70aeb003afec687a1f0d310fa4a6d4e6166a79a7f7b074251`, 409 scenario headings. It is the effective REQ-034 on `origin/main` at `6eac01a65`. This change was first built and reviewed over v2.80, the salience ranking; main took v2.66 over v2.80 first, so it was rebuilt by its script over the running example, its additions unchanged.

## Amended in place

- The title and the banner paragraph name version 2.84, its predecessor and its tag.
- The event-response form's Observable, Oracle and Falsifier lines each gain one sentence for the top-unit coverage; their predecessor bytes are kept as each line's prefix.

## Added

- Two paragraphs immediately after the salience page paragraph: rule `top-unit-coverage` version 1, its four states and their order, the reading parts that cover a unit, the decline through discovery's excluded or deferred paths, and check's `topUnitAdvice` member over a ranking check computes from what it derived; and the review page's `review-top-units` group, its count sentence, its details and its Unknown form.
- Seven scenarios immediately after the last scenario: an uncovered unit named in the advice; a declined unit not advised again; an unmeasured unit Unknown, never covered; only the first ten units and only the reading content; the count on the review page; the coverage Unknown with the ranking; and no other byte changing. The proposed requirement has 416 scenarios; the 409 predecessor scenarios are byte-identical.

## Carried and reversed

[Observed] `docs/evidence/syzygy-5dhm-78/top_units_build_spec.py` builds the proposed text from the predecessor's bytes; `docs/evidence/syzygy-5dhm-78/top_units_inverse.py` removes its additions, restores the title and banner and recovers the predecessor exactly. The warrants are the predecessor's. No finding, outcome, brief, schema, gate or provider-mode byte changes; an operator-agent render gains one group on `review.html`, and check's report one advice member. Check now reads the candidate test files the render reads, for its own ranking; the salience ranking's structure input also accepts the facts check derives, its rule unchanged. REQ-polaris-generation-033 and REQ-polaris-generation-035 are not amended.
