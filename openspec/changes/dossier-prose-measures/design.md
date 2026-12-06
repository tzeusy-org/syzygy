# Design — dossier prose measures (version 2.105)

## Pure metrics module

`packages/polaris-dossier/src/prose-measures.ts` is pure (zero I/O, zero network imports) and publishes every phrase list, allowlist, and regular expression as named exported constants (`APPARATUS_PHRASES`, `APPARATUS_PHRASE_PATTERN`, `QUOTATION_LEAD_IN_PHRASES`, `QUOTATION_LEAD_IN_PATTERN`, `OPENING_NON_ANSWER_PHRASES`, `OPENING_NON_ANSWER_PATTERN`, `OPENING_QUESTION_PATTERN`, `EXAMPLE_PHRASES`, `EXAMPLE_PHRASE_PATTERN`, `NUMBER_PATTERN`, `SENTENCE_SPLIT_PATTERN`, `WORD_SPLIT_PATTERN`, `IDENTIFIER_*_PATTERN`, `IDENTIFIER_PRODUCT_ALLOWLIST`).

## Storage and backward compatibility

- `readingLedger` in `packages/polaris-dossier/src/reading-ledger.ts` stores `proseMeasures` on every page in `pages` and on `draft`.
- `storedLedger` accepts pre-2.105 check records where `proseMeasures` is absent, and rejects malformed `proseMeasures` when present (counting the record unreadable).
- `proseMeasuresDifference` scans the state root using the same previous-run selection rule as `readingDifference`; if no earlier run exists or the previous run's ledger predates `proseMeasures`, it returns `state: 'unknown'` with an explicit reason (never zero, VIS-2).

## Author exclusion and readiness invariance

- `packages/polaris-dossier/src/check.ts` strips `proseMeasures` via `withoutProseMeasures(ledger)` before returning `report.readingLedger`, and `compareLedgers`/`readingDifference` omits `proseMeasures`, so the author's check output contains none of them.
- Check `outcome`, `findings`, and review readiness do not read `proseMeasures`.

## Review report, design reviewer, and editor

- `packages/polaris-dossier/src/render.ts` computes current-run prose measures directly from `figureDoc`, computes `proseMeasuresDifference`, and adds the `review-prose-measures` group to `review.html` before `review-design`.
- Because `review.html` is part of the rendered site outside the review-status region, `buildDesignPacket` carries it to the rendered-design reviewer unchanged.
- No draft prose is copied into the group (only counts, rates, booleans, page paths, and fixed labels), preserving SEC-5, and no `<script>` is added.
- `ProseMeasuresReport` and `proseMeasuresDifference` are exported for the editor handoff.
