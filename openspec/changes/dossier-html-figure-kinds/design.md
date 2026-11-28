# Design — HTML figure kinds (version 2.62)

[Inferred] This is version 2.62 of REQ-polaris-generation-034, for syzygy-3efd.62.

- It is drafted on `agent/syzygy-3efd.62-spec` over hero Poles 2.59 (`dossier-hero-poles`, row A-353, tag `polaris-dossier-hero-poles-v2.59`), which is unlanded on `agent/syzygy-3efd.61-spec` at `5d8770921`. This branch started there.
- Its code goes on `agent/syzygy-3efd.62`, from main.

## D1. The version label, the predecessor and the numbers

- [Observed] On 2026-11-29 a sweep of every origin ref for a spec preamble "Candidate version 2.59" or later found 2.59 on `agent/syzygy-3efd.61-spec`, 2.60 on `agent/syzygy-5dhm.116` and 2.61 on `agent/syzygy-5dhm.47`, and none for 2.62. The highest adoption row on any ref was A-353, and the highest draft schema defined was v19 (on `agent/syzygy-3efd.61`).
  - So this change takes 2.62, row A-354, tag `polaris-dossier-html-figure-kinds-v2.62`, draft schema v20 and brief v28.
- [Observed] The predecessor hashes to `2b94624f82b6f7b188110d38c55499f98434bc405c93d52288103a808409d0a5`. If 2.59 is rebound, this version is rebound the same way: the build script's four predecessor constants, the delta script's `PRED`, the checker's `HFIG_SUBJECTS` digest, `hfig_binding` and `hfig_delta`, and the counter's chain.
- [Observed] REQ-034 goes from 357 scenarios to 364, and Polaris from 681 to 688.
- [Inferred] Placement: the five paragraphs follow the last paragraph of 2.59's hero Poles, the paragraphs of the latest draft schema, so each schema's paragraphs stay in schema order.

## D2. Four diagram kinds, not a new element family

- [Inferred] The four are new members of the diagram `kind` union, as 2.5 and 2.23 added theirs, so each keeps a diagram's `id`, `title`, `home`, `relationship` and `disposition`, and every rule for a figure (its place, its fragment, its list, the reading ledger, withholding, review reach) holds with no new wording. A rich paragraph element (a table) has none of those: no home, no figure list, no machine structure.
- [Inferred] Every element is a claim as a node is, with its own citations and mark. A matrix cell is its own claim, since "Postgres: many writers" is a fact that needs its own source; a column and a row are claims too (the things compared and the criterion).
- [Inferred] Not graph kinds: hero, walk, view, base map, zoom links and regions all require one of the six graph kinds already, so the four are excluded by the existing sentences; D2's paragraph says so in one sentence instead of amending each.
- [Inferred] Figure advice stays out: its thin and duplicate rules are written for drawings (a chain of three nodes is a sentence), and a list of two layers is not a thin picture. A later version can add it.
- [Inferred] A figure plan entry may name one of the four as its `kind` (added at implementation, 2026-11-29): a plan answers a place's question with the figure that answers it, and a comparison matrix or a timeline is such an answer. Without the sentence the v19 rule would read an entry naming `matrix` as malformed, leaving the author only `omitted` for a place whose figure is a matrix.
- [Observed] The matrix scenario's tally counts five elements (two columns, one row, two cells); the first text said six, which no count of that fixture gives. Corrected at implementation, 2026-11-29.

## D3. The members and bounds

- [Inferred] `record`: `fields` 1 to 32, first to last. A size or offset is part of the label, so the figure claims nothing about widths the renderer would draw; proportional widths are a non-goal.
- [Inferred] `stack`: `layers` 2 to 12, top first. `timeline`: `events` 2 to 30, each with `when`, a short label under the short-label rule, part of the event's claim (screened and withheld with its label).
- [Inferred] `matrix`: `columns` 2 to 5, `rows` 1 to 20, `cells` 2 to 5 per row. Five columns is what a 966 px column holds as a readable table; the narrow form handles any count.

## D4. The findings

- [Inferred] The `figure-kind` rule, extended as 2.23 and 2.24 extended it: each kind takes its own members and no other kind's.
- [Inferred] `figure-matrix` is new: a cell count differing from the column count is not a schema shape (the schema bounds each list alone) and leaves a cell without a column. It runs only where both lists are schema-clean, so a bad count is one finding.
- [Inferred] Earlier schemas: `field-version` at the kind and each member, after 2.24's `model`/`view` ones, in place of the schema finding, as every schema field of this requirement does.

## D5. The render: page text, no drawing

- [Inferred] One form at every width, so no `figure-forms` box, no phone form and no inertness notice: the form is Syzygy's fixed tags around escaped text. No Mermaid source, since Mermaid has no record, stack or matrix form and the figure is already text.
- [Inferred] Ordered lists for record, stack and timeline (list semantics, the bead's accessibility ask); a table for the matrix with `scope` on its header cells.
- [Inferred] The narrow matrix: below 480 px of box, by a container query, one block per row, each cell led by its column's name (`matrix-column`, aria-hidden, since the header association already gives it to a screen reader). Changing a table's `display` drops its semantics in some browsers, so every part carries its ARIA role; the head row is clipped, not removed, for the same reason. 480 px is two columns' worth of readable cells beside a row header; at 390 px the column is 261, so a phone always gets blocks.
- [Inferred] The figure's collapsed list stays, because it carries each element's claim, citations and tokens; the forms carry none, as the phone forms carry none.

## D6. Figure fit and the machine form

- [Inferred] Figure fit takes the form as filling its box at 13 px, as 2.5 takes a phone form, so the four never have an entry. The lint of syzygy-3efd.20 measures SVG layout and has nothing to measure here; the spec says fit is a property of the construction, and the code's browser tests measure that no box scrolls sideways at 1440 and 390 px (the bead's "extend it or state the gap").
- [Inferred] `figureStructures` gains one entry per figure, identities only, with no `laidOutPx`, since an HTML form has no laid-out width.

## D7. Brief v28, earlier schemas and the scenarios

- [Inferred] Brief v28 is brief v27 with one paragraph after the regions paragraph, as each schema's brief adds one.
- [Inferred] A v19 or earlier draft checks and renders as 2.59 does, apart from the `field-version` findings; a v20 draft with none of the four checks and renders as v19.
- [Inferred] Seven scenarios: the three lists with literal markup and tallies; the matrix's literal table and its accessibility tree; the reflow at both widths; the matrix count refusal; the members refusal with the hero and walk exclusions; the earlier schema; brief v28.

## D8. Composition, bytes and code

- [Inferred] 2.59: no sentence changed.
- [Inferred] Bytes: against main the code moves the pages that home a figure of the four kinds (the figure, its style rules), `machine.json`'s `figureStructures` for a render holding one, and check's findings for such a draft. No page, record or `machine.json` byte of a draft with none moves beyond its schema name and digest; the provider golden is unchanged. The draft schema gains v20 and the brief v28.
- [Inferred] Delivery: one code PR. The four kinds share the schema, the findings, the list and the figure frame, so splitting by kind would leave a schema admitting kinds nothing renders; the code is built in commits by kind.
