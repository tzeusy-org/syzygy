# Proposal: Dossier purpose and limits per major unit (REQ-polaris-generation-034 v2.121)

## Motivation

[Observed] Version 2.110's question-kind coverage, run over the two stored Redis runs and the two stored psf/requests runs (`docs/evidence/syzygy-5dhm-132/question-kind-gaps-2026-12-06.json`), finds 21 gaps over 18 unit-run pairs, all in secondary major directories (Redis `deps/` and `tests/`, psf/requests `tests/` and `.github/`): 8 `purpose`, 6 `limits`, 3 `mechanism`, 2 `change`, 1 `structure`, 1 `rationale`. The whole repository, `src/` and `docs/` have none.

## Proposed change

1. **Brief v42 (`brief.ts`, `pillars.ts`, `reverify.ts`):** one paragraph after the question-kinds paragraph asks, in the section that covers the `purpose` pillar, for one Inferred sentence per major unit that `questionKindCoverageAdvice` lists: what the unit is for and what not to do there, citing one file inside it, with a vendored-code form. Under rule `question-kind-coverage` version 1 such a sentence answers both `purpose` and `limits` for that unit. Draft schema stays v32; retained v39, v40 and v41 runs still reverify.
2. **The rendered-design review acts on the gaps (`design-review.ts`):** a design packet whose `review.html` holds the `review-question-kinds` section carries one more criterion asking for an advisory finding per `purpose` or `limits` gap, against `index.html`, deficient subject `understanding`, message beginning `question-kind gap:`. Other packets keep their bytes and digests.

Both are report-only. That they close the 14 purpose and limits gaps is Inferred until a benchmark run measures it; the gap becomes a check finding only by a later version, after a benchmark shows the sentences are not boilerplate.
