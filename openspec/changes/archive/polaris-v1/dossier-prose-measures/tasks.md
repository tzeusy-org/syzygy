# Tasks — dossier prose measures (version 2.105, syzygy-5dhm.40)

1. Implement pure `packages/polaris-dossier/src/prose-measures.ts` with all phrase lists and regular expressions exported as named constants.
2. Store `proseMeasures` per page and on `draft` in `readingLedger` (`reading-ledger.ts`), keep `storedLedger` backward-compatible with pre-2.105 ledgers, and add `proseMeasuresDifference`.
3. Strip `proseMeasures` from the author-facing `check` output (`check.ts`) and ensure readiness is unchanged.
4. Render the `review-prose-measures` group on `review.html` (`render.ts`), carrying it into the design review packet.
5. Add unit and integration tests (`prose-measures.test.ts`, `reading-ledger.test.ts`, `check.test.ts`, `render.test.ts`, `cli.test.ts`).
6. Commit spec delta `REQ-034 v2.105`, record adoption row `A-422` in `.syzygy/governance/decisions/AGENT-ADOPTIONS.md`, and create local annotated tag `polaris-dossier-prose-measures-v2.105`.
