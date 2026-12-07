# Question-kind coverage acceptance coverage

| Behavior | Verification |
| --- | --- |
| The kinds table (pillars, page types, diagram kinds and homes, element kinds and callout tones, task routes, introduction and `whySection`), reach by citations inside a place, the bounded path prefix, no reading of `questionKinds`, the written and reading forms, and Unknown before v24, for an unlisted tree and on a throw | Unit tests in `packages/polaris-dossier/src/question-kind-coverage.test.ts` with literal expected values. |
| Check's report member, with no finding, outcome or stored record moved | `packages/polaris-dossier/src/check.test.ts` ("question-kind coverage per major unit (version 2.110)"). |
| The review page group after `review-top-units` | `packages/polaris-dossier/src/render.test.ts` and `question-kind-coverage.test.ts`. |
| Rule-6 mutants over the rule, check's and render's wiring, and the reconciler wiring | `docs/evidence/syzygy-5dhm-132/rule-6-mutants.json` (by `question_kind_mutation.mjs`) and `docs/evidence/syzygy-5dhm-132/wiring-mutants.json`. |
| Gaps over stored runs | `docs/evidence/syzygy-5dhm-132/question-kind-gaps-2026-12-06.json` (two Redis runs and two psf/requests runs, read-only). |
| Unchanged provider mode golden | `apps/three-surface-poc/src/polaris-generation/dossier-render-provider-golden.test.ts` (zero golden edits). |
