# Tasks: Dossier purpose and limits per major unit

1. Add `PURPOSE_LIMITS_BRIEF_VERSION` (brief v42) and `PURPOSE_LIMITS_PARAGRAPH`, placed after the question-kinds paragraph in the current brief only; bind v42 to schema v32 in reverify.
2. Add `QUESTION_KIND_GAP_CRITERION` and `statesQuestionKindCoverage` to `design-review.ts`, carried by `buildDesignPacket` only when the review page states the group.
3. Unit tests with literal expected text; rule-6 mutants over the brief, reverify and review-loop wiring (`docs/evidence/syzygy-5dhm-150/`).
4. Author this change over version 2.118's REQ-034, wire it into the reconciler and census after the rationale scout, and adopt it with an `AGENT-ADOPTIONS.md` row naming tag `polaris-dossier-purpose-limits-per-unit-v2.121`.
