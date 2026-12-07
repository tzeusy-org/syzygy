# Design: Dossier purpose and limits per major unit

## Invariants

1. **The brief names no unit.** `PURPOSE_LIMITS_PARAGRAPH` is Syzygy's fixed text; the units reach the author through check's `questionKindCoverageAdvice`. It is placed in the current brief only, so the historical brief v35 keeps its bytes.
2. **Brief v42 binds schema v32**, as v41 does, and carries every reverify flag v41 carries (`quantitativeBrief`, `subsystemBrief`, `derivedRowBrief`). Retained v39, v40 and v41 runs reverify as before.
3. **The criterion is conditional on the rendered group**, read as the attribute `id="review-question-kinds"` on `review.html` alone (`statesQuestionKindCoverage`), the id the version 2.110 group renders from `QUESTION_KIND_GROUP_ID`. A packet without it keeps every criterion byte, so its digest and any verdict bound to it stand.
4. **Advisory only.** The criterion forbids a blocking question-kind finding and files nothing for an Unknown coverage (VIS-2). No verdict schema, verdict rule, screen or check outcome changes.
5. **The provider golden is unchanged**: neither the brief nor the design criteria reach provider mode.
