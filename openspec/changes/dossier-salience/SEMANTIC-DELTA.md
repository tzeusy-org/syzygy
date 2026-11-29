# REQ-polaris-generation-034 salience ranking semantic delta

## Predecessor

[Observed] REQ-polaris-generation-034 v2.64, the HTML figure kinds (syzygy-3efd.62, A-357), at `097ecacab9b66bafe59fb8071b8767adf9f5535d`, `openspec/changes/dossier-html-figure-kinds/proposed/polaris-generation/spec.md`, SHA-256 `1d0d59b21a8b20772f4ba7d31ff764ca3d7c2967a1a913a81fc8e753ea9b46e8`, 386 scenario headings. It is the effective REQ-034 on `origin/main` at `1588cbdac`. This change was first built and reviewed as 2.63 over the v2.56 code excerpts errata; main took versions 2.57 to 2.64 first, and 2.63 went to REQ-polaris-generation-035, so it was rebuilt by its script as 2.80 over the HTML figure kinds, its additions unchanged but for the page's place after the release timeline and cliffs pages.

## Amended in place

- The title and the banner paragraph name version 2.80, its predecessor and its tag.
- The event-response form's Observable, Oracle and Falsifier lines each gain one sentence for the salience ranking; their predecessor bytes are kept as each line's prefix.

## Added

- Three paragraphs immediately after the release timeline page paragraph: rule `salience-rank` version 1, its three signals, the formula in words, each term's `complete`, `partial` and `unknown` states, the tie-break and the Inferred label; the render's `salience` member; and the reference page `reference/salience.html`, its formula line, its `Not established.` sentences for terms that are not complete, its ranking table with each row's sum as evidence, and the machine view's `salience` member.
- Seven scenarios immediately after the last scenario: a literal ranking; one edge changing the order; ties; an Unknown term never counted as 0; the page rendered; the member Unknown; and no page without the member. The proposed requirement has 393 scenarios; the 386 predecessor scenarios are byte-identical.

## Carried and reversed

[Observed] One fresh-context review (R-SALIENCE-1, `docs/reviews/syzygy-5dhm-77/R-SALIENCE-1-RAW.md`) read the first build; its repairs were made in the builder and the text rebuilt (`docs/review-campaigns/salience.md`). `docs/evidence/syzygy-5dhm-77/salience_build_spec.py` builds the proposed text from the predecessor's bytes; `docs/evidence/syzygy-5dhm-77/salience_inverse.py` removes its additions, restores the title and banner and recovers the predecessor exactly. The warrants are the predecessor's. No finding, brief, schema, gate or provider-mode byte changes; an operator-agent render that holds the member gains one page, its item on `contents.html`, its link in the reading order on every page, and one machine member. The record reader `importFactsOfRecord` gains one field, `scanned` (the member's own count of candidate files scanned), read by the ranking alone; the import-witness rows that read the same member are unchanged. REQ-polaris-generation-033 and REQ-polaris-generation-035 are not amended.
