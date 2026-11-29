# Design — HTML figure kinds (version 2.64)

[Inferred] This is version 2.64 of REQ-polaris-generation-034, for syzygy-3efd.62. It was drafted as 2.62 with row A-354, and moved to 2.64 with row A-357 when main took 2.62 (D1).

- It is drafted on `agent/syzygy-3efd.62-spec` over hero Poles 2.59 (`dossier-hero-poles`, row A-353, tag `polaris-dossier-hero-poles-v2.59`), which is unlanded on `agent/syzygy-3efd.61-spec`. This branch started there at `5d8770921` and merged its rebound head `664fc0c8e` at the review repair.
- Its code goes on `agent/syzygy-3efd.62`, based on `agent/syzygy-3efd.61` (the 2.59 code), and lands after it.

## D1. The version label, the predecessor and the numbers

- [Observed] On 2026-11-29 a sweep of every origin ref for a spec preamble "Candidate version 2.59" or later found 2.59 on `agent/syzygy-3efd.61-spec`, 2.60 on `agent/syzygy-5dhm.116` and 2.61 on `agent/syzygy-5dhm.47`, and none for 2.62. The highest adoption row on any ref was A-353, and the highest draft schema defined was v19 (on `agent/syzygy-3efd.61`).
  - So this change took 2.62, row A-354, draft schema v20 and brief v28, at first.
- [Observed] On 2026-11-29, during the review repair, main took 2.62 for the cliffs change (#1053, row A-343, tag `polaris-dossier-cliffs-v2.62`, over 2.61), and 2.63 is the REQ-035 side version on `agent/syzygy-3efd.96-spec` (row A-355). A sweep of the 473 origin refs then found no spec preamble "Candidate version 2.64" or "2.65", no tag naming `html-figure` or `v2.64`, and A-356 as the highest adoption row (the 2.59 code's graph-kind correction).
  - So this change takes 2.64, row A-357 (the next free row after A-356) and tag `polaris-dossier-html-figure-kinds-v2.64`, keeping draft schema v20 and brief v28. Between the two version notes it was briefly relabelled 2.64 and then 2.62 again; only this branch and its code branch carried either label.
- [Observed] `agent/syzygy-3efd.61` uses `polaris-dossier-local-draft-v20` as its unsupported-schema value in five tests (`check.test.ts`, twice; `code-marks.test.ts`; `system-model.test.ts`; `view-level.test.ts`; `walk.test.ts`). Once v20 is defined those tests no longer test an unknown schema, so the code branch moves each to v21 (review note 10).
- [Observed] 2.61 (`dossier-changelog-timeline`, row A-341) landed on main by #1065, over 2.58. It also uses the word "timeline": a derived `changelogTimeline` member of `machine.json`, a `reference/timeline.html` page titled `Release timeline`, and the class `release-timeline`. The `timeline` figure kind is unrelated to it: 2.61's added text names no draft member, kind or class of this change (none of `record`, `stack`, `timeline` as a kind, `matrix`, `events`, `when`, `figure-html`, `figure-timeline`, `timeline-when` or `data-figure-kind`), and this change names none of 2.61's (`changelogTimeline`, `reference/timeline.html`, `release-timeline`). This version is rebuilt over 2.59 once 2.59 is rebuilt over 2.61, and so carries 2.61's text unchanged (review note 13).
- [Observed] The predecessor, as landed on main by #1072 at `15f51abb7` (rebuilt over 2.62's cliffs), hashes to `df7fb68325e3f0dc37af2717e5464cbc1068002697c76d6506fc5f02aedb0d9a` (it was `2b94624f82b6f7b188110d38c55499f98434bc405c93d52288103a808409d0a5` when this version was drafted, and `a0ca75e07c533dcf7d858772995e0673dec22569ec1f56951fba5e415abb336d` as rebound at `84363d04f`). This version is rebuilt over it, so it carries 2.61's and 2.62's text unchanged. If 2.59 is rebound, this version is rebound the same way: the build script's four predecessor constants, the delta script's `PRED`, the checker's `HFIG_SUBJECTS` digest, `hfig_binding` and `hfig_delta`, and the counter's chain.
- [Observed] REQ-034 goes from 378 scenarios to 386, and Polaris from 702 to 710.
- [Inferred] Placement: the five paragraphs follow the last paragraph of 2.59's hero Poles (since its rebinding, the hero graph-kind paragraph), the paragraphs of the latest draft schema, so each schema's paragraphs stay in schema order.

## D2. Four diagram kinds, not a new element family

- [Inferred] The four are new members of the diagram `kind` union, as 2.5 and 2.23 added theirs, so each keeps a diagram's `id`, `title`, `home`, `relationship` and `disposition`, and every rule for a figure (its place, its fragment, its list, the reading ledger, withholding, review reach) holds with no new wording. A rich paragraph element (a table) has none of those: no home, no figure list, no machine structure.
- [Inferred] Every element is a claim as a node is, with its own citations and mark. A matrix cell is its own claim, since "Postgres: many writers" is a fact that needs its own source; a column and a row are claims too (the things compared and the criterion).
- [Inferred] Not graph kinds: hero, walk, view, base map, zoom links and regions all require one of the six graph kinds already, so the four are excluded by the existing sentences; D2's paragraph says so in one sentence instead of amending each.
- [Inferred] Figure advice stays out: its thin and duplicate rules are written for drawings (a chain of three nodes is a sentence), and a list of two layers is not a thin picture. A later version can add it.
- [Inferred] A figure plan entry may name one of the four as its `kind` (added at implementation, 2026-11-29): a plan answers a place's question with the figure that answers it, and a comparison matrix or a timeline is such an answer. Without the sentence the v19 rule would read an entry naming `matrix` as malformed, leaving the author only `omitted` for a place whose figure is a matrix.
- [Observed] The matrix scenario's tally counts five elements (two columns, one row, two cells); the first text said six, which no count of that fixture gives. Corrected at implementation, 2026-11-29.

## D3. The members and bounds

- [Inferred] `record`: `fields` 1 to 32, first to last. A size or offset is part of the label, so the figure claims nothing about widths the renderer would draw; proportional widths are a non-goal.
- [Inferred] `stack`: `layers` 2 to 12, top first. `timeline`: `events` 2 to 30, each with `when`, claim text held to the rules for the event's `label`, part of the event's claim (screened, cited and withheld with its label). The first text put `when` under the short-label rule, which says a short label states no fact; a date is a fact the event's citations must support (review finding 2).
- [Inferred] `matrix`: `columns` 2 to 5, `rows` 1 to 20, `cells` 2 to 5 per row. Five columns is what a 966 px column holds as a readable table; the narrow form handles any count.

## D4. The findings

- [Inferred] The `figure-kind` rule, extended as 2.23 and 2.24 extended it: each kind takes its own members and no other kind's.
- [Inferred] `figure-matrix` is new: a cell count differing from the column count is not a schema shape (the schema bounds each list alone) and leaves a cell without a column. It runs only where both lists are schema-clean, so a bad count is one finding.
- [Inferred] Earlier schemas: `field-version` at the kind and each member, immediately after 2.24's `model`/`view` ones and so before those of 2.35, 2.40, 2.50, 2.54 and 2.59, in place of the schema finding, as every schema field of this requirement does (review note 9). The `figure-matrix` findings follow every 2.59 finding but 2.57's identity screening, which stays last, as 2.59's own hero region findings do.

## D5. The render: page text, no drawing

- [Inferred] One form at every width, so no `figure-forms` box, no phone form and no inertness notice: the form is Syzygy's fixed tags around escaped text. No Mermaid source, since Mermaid has no record, stack or matrix form and the figure is already text.
- [Inferred] Ordered lists for record, stack and timeline (list semantics, the bead's accessibility ask), each with `role="list"`, since a list styled without markers loses its role in WebKit (review note 7); a table for the matrix with `scope` on its header cells, named by the figure's caption through `aria-labelledby` (review note 8). The caption keeps its `diagram-title-<n>` identity and the list its `diagram-text-<n>` wrapper, as every local figure's do, so the four kinds add no new frame.
- [Inferred] The narrow matrix: below 480 px of box, by a container query, one block per row, each cell led by its column's name (`matrix-column`, aria-hidden, since the header association already gives it to a screen reader). Changing a table's `display` drops its semantics in some browsers, so every part carries its ARIA role; the head row is clipped, not removed, for the same reason. 480 px is two columns' worth of readable cells beside a row header; at 390 px the column is 261, so a phone always gets blocks.
- [Inferred] The figure's collapsed list stays, because it carries each element's claim, citations and tokens; the forms carry none, as the phone forms carry none.

## D6. Figure fit and the machine form

- [Inferred] Figure fit takes the form as filling its box at 13 px, as 2.5 takes a phone form, so the four never have an entry. The lint of syzygy-3efd.20 measures SVG layout and has nothing to measure here; the spec says fit is a property of the construction, and the browser scenario is its only falsifier, so its fixture holds the hard cases: a 120-letter unbroken label and `when`, a 32-field record, and a five-column, 20-row matrix measured with its box at 480 and 479 px as well as at 1440 and 390 (review finding 4; the bead's "extend it or state the gap").
- [Inferred] `figureStructures` gains one entry per figure, identities only, with no `laidOutPx`, since an HTML form has no laid-out width. It is carried wherever 2.59 carries it (a based graph view has an entry since 2.35) and also for a render holding one of the four; the first text closed the set at "seven kinds" and so dropped the based views (review finding 3).

## D7. Brief v28, earlier schemas and the scenarios

- [Inferred] Brief v28 is brief v27 with one paragraph after the regions paragraph, as each schema's brief adds one.
- [Inferred] A v19 or earlier draft checks and renders as 2.59 does, apart from the `field-version` findings; a v20 draft with none of the four checks and renders as v19.
- [Inferred] Eight scenarios: the three lists with literal markup, tallies and machine entries; the matrix's literal table and its accessibility tree; a withheld event (review note 6); the reflow at four widths over the hard fixture; the matrix count refusal; the members refusal with literal details and the hero and walk exclusions; the earlier schema with its finding order; brief v28.

## D8. Composition, bytes and code

- [Inferred] 2.59: no sentence changed.
- [Inferred] Bytes: against main the code moves the pages that home a figure of the four kinds (the figure, its style rules), `machine.json`'s `figureStructures` for a render holding one, and check's findings for such a draft. No page, record or `machine.json` byte of a draft with none moves beyond its schema name and digest; the provider golden is unchanged. The draft schema gains v20 and the brief v28.
- [Inferred] Delivery: one code PR. The four kinds share the schema, the findings, the list and the figure frame, so splitting by kind would leave a schema admitting kinds nothing renders; the code is built in commits by kind.

## Review

[Observed] One fresh-context review, `R-FIGKINDS-SPEC-1` (raw byte-identical at `docs/reviews/syzygy-3efd-62/R-FIGKINDS-SPEC-1-RAW.md`), read the package at `4661def65` (spec sha256 `9cb4acd816d9f350b08d826b6091e55c00697be85a6677e87eeb132a5c012908`) and recorded `REVISE` (raw line 2): 4 blocking findings and 9 notes. All thirteen are repaired below in one round, in the build script (`docs/evidence/syzygy-3efd-62/html_figure_kinds_build_spec.py`), from which the spec is rebuilt, and in this package; no confirmation round follows (D10).

| # | Kind | Finding | Disposition |
|---|---|---|---|
| 1 | Blocking | The matrix tally said 6 inferred; the fixture has 5 elements | Repaired at `b8823c82a`: `0 observed, 5 inferred, 0 unknown.` (D2) |
| 2 | Blocking | `when` sat under the short-label rule, which says a short label states no fact | Repaired: `when` is claim text, held to every rule for the event's `label` and to none for a short label; it states a fact the event's citations must support. The brief paragraph says so; the code drops it from the short-label findings and gives it the label's schema (D3) |
| 3 | Blocking | `figureStructures` "for the seven kinds and only then" dropped based graph views | Repaired: carried wherever 2.59 carries it, and also for a render holding one of the four (D6) |
| 4 | Blocking | The reflow scenario's fixture tested no hard case | Repaired: the scenario adds a 32-field record whose first label is 120 unbroken letters, a timeline whose first `when` is 120 unbroken letters, and a five-column, 20-row matrix, measured at 1440 and 390 px and with the boxes at 480 and 479 px; it is the browser test's fixture (D6) |
| 5 | Note | The revert cell's `git rm` fails after the revert | Repaired: the cell reverts the spec commits newest first, with no `git rm`, and names the status, census and index lines as README rollback step 3; the command was run in a scratch worktree |
| 6 | Note | No literal and no scenario for a withheld element | Repaired: a withheld element is Unknown and reads `Withheld item ?`; a withheld event's list item is the withheld words with no `when`; a new scenario renders one |
| 7 | Note | A list styled without markers can lose its role | Repaired: each of the three `<ol>` forms carries `role="list"` (D5) |
| 8 | Note | The matrix table had no accessible name | Repaired: `aria-labelledby="diagram-title-<n>"`, and the paragraph states the caption identity and the list wrapper the four keep (D5) |
| 9 | Note | The `field-version` order after 2.24 was ambiguous | Repaired: immediately after 2.24's `model` and `view` findings, so before those of 2.35, 2.40, 2.50, 2.54 and 2.59; the earlier-schema scenario pins it against a walk's (D4) |
| 10 | Note | Five tests on `agent/syzygy-3efd.61` use v20 as an unknown schema | Answered in D1: the code moves them to v21 |
| 11 | Note | "The attributes a graph figure on that page carries" was open-ended | Repaired: the attributes a sequence figure carries, `data-visual-provenance="curated"` and `id="figure-<identity>"` |
| 12 | Note | Some expected values were not literals | Repaired: the scenarios give fixture ids, literal `figureStructures` entries, literal `figure-kind` details and the walk finding's kind (`walk`) and the hero's (`hero`, at `$.hero.figure`) |
| 13 | Note | 2.61 also says "timeline" | Answered in D1: unrelated, and no class, member or page name collides |

[Observed] Found while aligning the code, after the repair above: the literal `figure-kind` details that note 12's repair added to the members scenario read `header: a record takes …`, but the rule of version 2.5 names a diagram as `the diagram "header"` in that finding (unlike `figure-matrix` and `field-version`, which name it by its identity alone). The scenario now gives the rule's own words, and the code's test pins them.
