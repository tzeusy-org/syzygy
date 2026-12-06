# Polaris benchmark figure-ablation measure per figure kind (R1 slice 7)

Additive procedure, schema, and close guard for pursuit 2026-11-21b R1 slice 7
(`syzygy-5dhm.112`). It implements R1's figure-ablation requirement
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
  closed or shared as a dossier; any unreadable, malformed, non-regular, or
  symlinked ablation marker fails closed.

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

Any unknown figure kind is refused by `figureAblationInputRefusals`.

## No-figures ablation variant and close guard

`buildNoFiguresVariant` replaces every `<figure>...</figure>` block in rendered
HTML pages with its inert text alternative (caption, SVG `<title>`/`<desc>`/
`<text>` labels, `<img alt>`, or HTML-figure visible text; or an explicit
`text alternative unavailable` disclosure when none exists), escapes extracted
text, emits no `<script>` tag, and stamps the output with:

1. HTML `<meta name="polaris-figure-ablation" content="no-figures; not-a-shareable-dossier">`
   and `data-polaris-figure-ablation="no-figures"` plus a visible disclosure
   banner; and
2. A machine-readable marker file `figure-ablation-variant.json`
   (`polaris-dossier-figure-ablation-variant/1`, `variant: "no-figures"`,
   `shareable: false`, `closable: false`) bound to the corpus subject and
   source/variant digests.

`packages/polaris-dossier/src/close.ts` invokes `checkFigureAblationCloseGuard`
on every `syzygy dossier close` call before writing `record.json`:

- A normal dossier run with no ablation marker closes as before.
- A run carrying `figure-ablation-variant.json` at the run directory root or
  inside any rendered `site/<n>/` directory is refused with
  `stage: "ablation-variant"` and writes no `record.json`.
- A symbolic link, non-regular file, oversized file (> 65,536 bytes),
  unreadable file, or malformed JSON at the marker path fails closed with
  `stage: "ablation-variant"` and writes no `record.json`.

## Per-repository evaluation and corpus storage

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
  untagged question IDs, and negative, `NaN`, infinite, or out-of-range scores.
- **Per-repository report (`polaris-benchmark-figure-ablation-report/1`):**
  stores exact `withFigures` and `withoutFigures` `{ awarded, possible, rate }`,
  `gain` (`withFigures.rate - withoutFigures.rate`), and `awardedDelta` for
  every measured figure kind; records `Unknown` (`gain: null`) when a kind has
  no tagged questions or any unscored tagged question; lists every measured
  kind with `gain <= 0` in `noGainKindsForR22`.
- **Corpus store (`polaris-benchmark-figure-ablation-store/1`):**
  `buildCorpusFigureAblationStore` aggregates per-repository reports sorted by
  `corpusId`, refuses duplicate or mixed repositories, and reports per-kind
  `pooledGain`, `meanGain`, `measuredRepositories`, `unknownRepositories`,
  `noGainRepositories`, and corpus-level `noGainKindsForR22`.
