# Dossier page chrome design (v2.99)

1. **Persistent navigation as contents:** In operator-agent mode (`local !== undefined`), `dossier-site.ts` omits `contents.html` from rendered pages, `readingGroups`, `readingOrder`, `dossier.json`, `machine.json` and the size report. Provider mode (`local === undefined`) keeps `contents.html` and its golden bytes unchanged.
2. **Computed maps on the overview:** When `maps !== undefined`, `index.html` renders `<nav class="overview-computed-maps" aria-label="Computed maps">` directly below `overviewFigures` (or `systemMapNotice()` when withheld), linking `COMPUTED_MAPS` in order while keeping `DERIVED_MAPS_LINE` inside `derived-structure` and the navigation entries.
3. **No status-like colour on navigation:** `sidebarItems` emits plain `<li>` elements with no `data-hue`, and `DOSSIER_THEME_CSS` removes `.contents li[data-hue]>a::before`. Pole pages, the overview Pole map, deep dives, worth-knowing items and hero Pole boxes keep their Pole `data-hue`.
4. **Review-status gap:** `LOCAL_CSS` sets `.review-status{margin-top:${tokens.spacing.section}}` (`1.5rem`) and `.review-status h2{margin-top:${tokens.spacing.none}}`.
5. **Design review criteria:** `designCriteria` in `packages/polaris-dossier/src/design-review.ts` instructs the reviewer to flag status-like colour on navigation items.
