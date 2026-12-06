# Committed-profile flamegraphs acceptance coverage

| Behavior | Verification |
| --- | --- |
| Bounded parsing of collapsed stacks, pprof text, and speedscope JSON (valid, oversize, malformed, depth/frame caps) | Unit tests in `packages/polaris-dossier/src/profile-flamegraphs.test.ts` with literal fixture inputs and exact expected frame geometry, module slots, and refusal reasons. |
| Fail-closed SEC-5 screening (secret paths unread/unnamed, excluded/redacted bodies withheld, secret frame names withheld, private object-id redaction) | Unit tests in `packages/polaris-dossier/src/profile-flamegraphs.test.ts` and integration tests in `packages/polaris-dossier/src/render.test.ts` asserting zero figures and zero leaked secret paths/bytes in HTML and `machine.json`. |
| Static inert SVG grammar, style-token discipline, and zero-script rendering | `apps/three-surface-poc/src/polaris-generation/svg-inert.test.ts`, `dossier-style-tokens.test.ts`, `dossier-reading.test.ts`, and `scripts/dossier_site_to_text.py --selftest`. |
| End-to-end `performance-and-cost` home placement (section home and pillar fallback), omission reasons, and no-read optimization | Integration test in `packages/polaris-dossier/src/render.test.ts`. |
| Figure-fit at 1440 and 390 CSS px and WCAG AA contrast (4.5:1 text, 3:1 borders) in both light and dark themes | Real headless Chrome e2e test in `apps/three-surface-poc/src/polaris-generation/profile-flamegraphs.browser.test.ts`. |
| Unchanged provider mode golden and earlier schemas | `apps/three-surface-poc/src/polaris-generation/dossier-render-provider-golden.test.ts` (zero golden edits) and full `npm run check:all`. |
