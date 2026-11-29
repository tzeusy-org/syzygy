# REQ-polaris-generation-034 top-unit coverage semantic delta

## Predecessor

[Observed] REQ-polaris-generation-034 v2.80, the salience ranking (syzygy-5dhm.77, A-360), at `f34ecedaafaa65a548e4a91ad99115222435ae30`, `openspec/changes/dossier-salience/proposed/polaris-generation/spec.md`, SHA-256 `87274b00d2899055f80499bed94108e85d678612806d2182b3e095c238a572ee`, 399 scenario headings. It is the effective REQ-034 on `origin/main` at `733a6bccc`.

## Amended in place

- The title and the banner paragraph name version 2.84, its predecessor and its tag.
- The event-response form's Observable, Oracle and Falsifier lines each gain one sentence for the top-unit coverage; their predecessor bytes are kept as each line's prefix.

## Added

- Two paragraphs immediately after the salience page paragraph: rule `top-unit-coverage` version 1, its four states and their order, the reading parts that cover a unit, the decline through discovery's excluded or deferred paths, and check's `topUnitAdvice` member over a ranking check computes from what it derived; and the review page's `review-top-units` group, its count sentence, its details and its Unknown form.
- Seven scenarios immediately after the last scenario: an uncovered unit named in the advice; a declined unit not advised again; an unmeasured unit Unknown, never covered; only the first ten units and only the reading content; the count on the review page; the coverage Unknown with the ranking; and no other byte changing. The proposed requirement has 406 scenarios; the 399 predecessor scenarios are byte-identical.

## Carried and reversed

[Observed] `docs/evidence/syzygy-5dhm-78/top_units_build_spec.py` builds the proposed text from the predecessor's bytes; `docs/evidence/syzygy-5dhm-78/top_units_inverse.py` removes its additions, restores the title and banner and recovers the predecessor exactly. The warrants are the predecessor's. No finding, outcome, brief, schema, gate or provider-mode byte changes; an operator-agent render gains one group on `review.html`, and check's report one advice member. Check now reads the candidate test files the render reads, for its own ranking; the salience ranking's structure input also accepts the facts check derives, its rule unchanged. REQ-polaris-generation-033 and REQ-polaris-generation-035 are not amended.
