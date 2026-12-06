# Polaris benchmark figure-ablation measure per figure kind (R1 slice 7)

Additive procedure, schema, and fail-closed guards for pursuit 2026-11-21b R1
slice 7 (`syzygy-5dhm.112`). It implements R1's figure-ablation requirement
(`syzygy-5dhm.1`) without altering any frozen version 3 or version 4 protocol
part and without changing provider-mode rendered bytes. It is an experiment's
procedure, not a specification: it changes no adopted requirement and binds no
normal dossier render.

## Basis

- **Move R1 (`syzygy-5dhm.1`):** tag the frozen questions each figure is meant
  to answer, have fresh readers answer them from the dossier with figures and
  from a no-figures variant with figures replaced by their text alternatives,
  store the measured gain per figure kind for each corpus repository, and list
  every measured figure kind with no positive gain (`gain <= 0`) for **R22**.
- **VIS-2 epistemic discipline:** missing or unscored samples and figure kinds
  with no tagged questions are recorded `Unknown` (`gain: null`,
  `noGainForR22: false`), never `0`. Model-graded reader scores remain
  `Inferred`.
- **SEC-5 fail-closed boundary:** a no-figures ablation variant can never be
  closed, re-rendered, or shared as a dossier; any unreadable, malformed,
  non-regular, or symlinked marker or site path fails closed, and stamped
  no-figures HTML pages are refused even if the JSON marker file is removed.

## Closed figure-kind taxonomy

`ABLATION_FIGURE_KINDS` in
`packages/polaris-dossier/src/benchmark-figure-ablation.ts` re-uses the
repository's exact closed figure-kind constants (17 kinds total):

- Graph diagrams (`DIAGRAM_KINDS`): `flow`, `lifecycle`, `state-machine`,
  `boundary`, `dependency`, `placement`
- Sequence and swimlane (`FIGURE_KINDS`): `sequence`, `swimlane`
- Containment (`CONTAINMENT_KIND`): `containment`
- HTML figures (`HTML_FIGURE_KINDS`): `record`, `stack`, `timeline`, `matrix`
- State (`STATE_KIND`): `state`
- Quantitative charts (`CHART_KINDS`): `bar`, `stacked-bar`, `line`

Any unknown figure kind is refused by `figureAblationInputRefusals` and
`repositoryFigureAblationReportRefusals`.

## No-figures ablation variant and fail-closed guards

`buildNoFiguresVariant` validates every input page path with
`isDossierPagePath`, rejects reserved `figure-ablation-variant.json` paths,
requires at least one `.html` page, and refuses any transformed HTML page
containing a `<script` tag. For each HTML page, `replaceFiguresWithTextAlternatives`:

- Leaves `<figure class="code-excerpt">` verified source-code quotations
  untouched and excludes them from `figuresReplaced`.
- Replaces every other `<figure>...</figure>` block with its inert, HTML-escaped
  structured text alternative: `<figcaption>`, optional `.diagram-relationship`,
  and the renderer's external structured text alternative (`#chart-details-*`,
  `#flamegraph-details-*`, `#diagram-text-*`, `.chart-values`,
  `.figure-stepper`, `.figure-outline`, `.map-list`, `.deployment-list`,
  `<details>`, `<img alt>`, or non-SVG HTML figure text), falling back to SVG
  `<title>`/`<desc>`/`<text>` labels only when no external structured text
  alternative exists, or emitting `text alternative unavailable` if none exists.
- Stamps every transformed HTML page with:
  1. `<meta name="polaris-figure-ablation" content="no-figures; not-a-shareable-dossier">`
     and `data-polaris-figure-ablation="no-figures"` plus a visible disclosure
     banner; and
  2. A machine-readable marker file `figure-ablation-variant.json`
     (`polaris-dossier-figure-ablation-variant/1`, `variant: "no-figures"`,
     `shareable: false`, `closable: false`) bound to the corpus subject and
     source/variant digests.

Defense-in-depth fail-closed guards protect every dossier lifecycle boundary:

- `checkFigureAblationCloseGuard` (invoked by both
  `packages/polaris-dossier/src/close.ts` and
  `packages/polaris-dossier/src/render.ts` with refusal stage
  `"ablation-variant"`):
  - Inspects `<run>/figure-ablation-variant.json` and
    `<run>/site/figure-ablation-variant.json` with `{ followLink: false }`.
  - Fails closed if `site/` is a symbolic link or non-directory.
  - Recursively walks `site/` under explicit entry (`20,000`), depth (`16`),
    and HTML byte (`64 MiB` total / `8 MiB` per file) caps, failing closed on
    any symbolic link, non-regular entry, unreadable/non-UTF-8 file, any
    `figure-ablation-variant.json` at any depth, or any `.html` file matching
    `isNoFiguresVariantHtml` (so deleting the marker JSON cannot bypass close
    or render refusal).
- `readLatestSite` in `packages/polaris-dossier/src/design-review.ts` likewise
  refuses symlinked `site`/`site/<n>` directories, `figure-ablation-variant.json`
  markers, symlinked entries (`{ followLink: false }`), and stamped no-figures
  HTML pages.

## Per-repository evaluation and corpus storage

- **Exact micro-unit arithmetic:** all `awarded` scores are validated and
  quantized to exact integer micro-units (`SCORE_MICRO_SCALE = 1_000_000`,
  matching `benchmark-loss-report.ts`), accumulated in exact `BigInt` units so
  fractional sums such as `0.1 + 0.2` vs `0.3` have zero IEEE-754 drift, `-0`
  is normalized to `0`, and `noGainForR22` is decided by exact integer
  comparison (`withMicros <= withoutMicros`).
- **Input (`polaris-benchmark-figure-ablation-input/1`):** binds one corpus
  subject (`corpusId`, `repository`, 40-hex `commit`), `questionFileSha256`,
  a verified `variantMarker` for the same subject, `questionTags` (unique
  frozen `questionId`s tagged with one or more kinds from
  `ABLATION_FIGURE_KINDS`), and paired `withFigures` / `withoutFigures`
  question scores.
- **Strict refusals (`figureAblationInputRefusals`):** refuses unknown figure
  kinds, missing/malformed or corpus-mismatched subject identity, mixed
  repositories (`variantMarker.subject !== input.subject`), unpaired
  with-figures vs no-figures scores, mismatched `possible` denominators,
  untagged question IDs, and negative, `NaN`, infinite, non-micro-unit, or
  out-of-range scores.
- **Per-repository report (`polaris-benchmark-figure-ablation-report/1`):**
  stores exact `withFigures` and `withoutFigures` `{ awarded, possible, rate }`,
  `gain`, and `awardedDelta` for every measured figure kind; records `Unknown`
  (`gain: null`) when a kind has no tagged questions or any unscored tagged
  question; lists every measured kind with `gain <= 0` in `noGainKindsForR22`.
- **Corpus store (`polaris-benchmark-figure-ablation-store/1`):**
  `buildCorpusFigureAblationStore` strictly validates every report with
  `repositoryFigureAblationReportRefusals` (enforcing closed `byFigureKind`
  keys, valid `state`, bounded scores, consistent rates/gains/deltas/R22 flags,
  and summary-array agreement), refuses duplicate or mixed repositories, and
  reports per-kind `pooledGain`, `meanGain`, `measuredRepositories`,
  `unknownRepositories`, `noGainRepositories`, and corpus-level
  `noGainKindsForR22`.
