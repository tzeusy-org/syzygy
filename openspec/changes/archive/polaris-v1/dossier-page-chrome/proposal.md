# Dossier page chrome cleanup (v2.99)

The owner's review of the Butlers Polaris dossier flagged three page-chrome defects: `contents.html` duplicates the persistent navigation, coloured dots (`data-hue`) appear on only some sidebar navigation items and read as status indicators, and `.review-status` boxes stack an oversized top gap.

Amend REQ-polaris-generation-004, REQ-polaris-generation-034 and REQ-polaris-generation-035 for operator-agent mode: remove `contents.html` and its navigation entry, link the computed maps on `index.html` below the overview figures / system map, remove `data-hue` and its dot rule from navigation items, set `.review-status`'s top margin to the section-break token (`1.5rem`, with `0` top margin on its `h2`), and update design review criteria to flag status-like colour on navigation. Provider mode is unchanged (syzygy-ea4w.9).
