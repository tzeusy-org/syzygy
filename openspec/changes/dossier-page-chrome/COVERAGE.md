# Page chrome acceptance coverage

| Behavior | Verification |
| --- | --- |
| `contents.html` omitted in operator-agent mode and all sections/deep dives reachable | `apps/three-surface-poc/src/polaris-generation/dossier-reading.test.ts` renders with and without Poles, verifies `contents.html` is absent and unlinked, and sweeps every section and produced deep dive from nav or overview. |
| Computed maps linked on overview below system map | `dossier-computed-maps.test.ts`, `dossier-infrastructure-map.test.ts` and `packages/polaris-dossier/src/render.test.ts` verify `<nav class="overview-computed-maps">` on `index.html` below `<section id="overview-figures">`. |
| No `data-hue` or dot rule on nav items | `dossier-reading.test.ts` verifies no nav item carries `data-hue` and `DOSSIER_THEME_CSS` omits `.contents li[data-hue]`. |
| `.review-status` gap equals section-break token | `dossier-reading.browser.test.ts` checks computed `marginTop` (`24px`, `1.5rem`) and `h2` `marginTop` (`0px`) in Chromium at 1440 and 390 CSS pixels. |
| Design review criteria flag status-like nav colour | `packages/polaris-dossier/src/design-review.test.ts` checks `designCriteria`. |
| Provider mode unchanged | `dossier-render-provider-golden.test.ts` passes with zero golden updates. |
