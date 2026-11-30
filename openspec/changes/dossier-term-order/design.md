# Design — term order (version 2.78)

[Inferred] This is version 2.78 of REQ-polaris-generation-034, for syzygy-3efd.52. It is drafted on `agent/syzygy-3efd.52` over glossary terms 2.76 (`dossier-glossary-terms`, row A-374, tag `polaris-dossier-glossary-terms-v2.76`), the newest effective REQ-034 version on main at `19c2dac61` (#1105).

## D1. The version label, the predecessor and the numbers

- [Observed] The team lead reserved REQ-034 2.78, row A-376, draft schema v27 and brief v35 for this change. 2.77, with schema v26 and brief v34, belongs to syzygy-3efd.42.
- [Observed] On 2026-12-01, after a fetch, a sweep of every ref under `refs/remotes/origin` and `refs/tags` (690 refs) looked under `openspec/`, `.syzygy/`, `packages/`, `apps/` and `scripts/`.
  - It searched with `git grep -F` for four literals: `version 2.78`, `A-376`, `local-draft-v27` and `brief-v35`. None of the 690 refs holds any of them.
  - Control: the same sweep for `A-374` or `local-draft-v26` finds 6 refs.
- [Observed] REQ-034 goes from 499 to 510 scenarios over 2.76. Polaris goes from 829 to 840 once adopted. Both figures move when the change is rebuilt over 2.77 (D7).

## D2. The introduction is declared, never derived

- [Inferred] Syzygy could take a term's first use as its introduction. Then no use could ever come before the introduction, and the advice could never fire.
- [Inferred] The introduction is the block whose text explains the term, which only the author knows. So the author declares it, in an optional `introducedIn` on each terminology item.
  - It is optional so that a v27 draft can name only some introductions. `declared` counts the entries that name one.

## D3. A block, never a place

- [Inferred] `introducedIn` names a block's `id`: the introduction or a block of some `paragraphs` list.
  - Naming a section would not do. A section has one place in the reading order but several depths, and the depth decides whether a reader who stops early meets the introduction.
  - A child block names its parent's place, because a child renders inside its parent.
- [Inferred] The member is any string.
  - A value that names no block is listed in `unresolved`, and it takes no finding.

## D4. The reading order and the depths are the ones already stated

- [Inferred] The reading order is the reading ledger's (version 2.3): its pages in order, and its units in order within each page. Within a unit, a section's subsections come after its own paragraphs, as version 2.16 renders them.
  - The rule adds no order of its own.
- [Inferred] A block's depth is its place's depth (version 2.65).
  - The introduction, a subsection's answer and a deep dive's blocks show at every depth, so they are read at depth 1.
  - A promotion to depth 1 depends on render-time screening, which check does not run, so the rule reads place depths only (residual R1).
- [Inferred] A use is early in two cases:
  - it comes before the introduction in the reading order (`before`);
  - it comes after the introduction but at a shallower depth (`shallower`): a reader who stops at the use's depth sees the use and never the introduction.

## D5. Uses are matched exactly as the render links them

- [Inferred] The bead asks for the term matching that `dossier-site.ts` already uses. Version 2.76 states that matching as clauses: five forms for each name, escaped, case for case, under the stated boundaries, with the longest form first.
  - The rule reuses those clauses, so a use the advice names is one the render would link.
- [Inferred] The text read is the author's own words, as rule `glossary-coverage` reads them: quotations are taken out and code spans are not read. A quoted use is the repository's text, not the argument's.
- [Inferred] The output holds no term, alias or prose. It names the entry's `id`, the block's `id` and the page path.
- [Inferred] Each declared entry's term and aliases still pass the secret detectors first. If a detector matches, or screening cannot decide, the entry is counted in `withheld` and is not matched (fail closed, SEC-5).
  - This keeps the rule from depending on a secret's position in the text.

## D6. Advice only

- [Inferred] The rule adds no finding.
  - The member is on check's report alone, never in the check record, a page or `machine.json`.
  - Its value changes no finding, outcome or exit code.
  - A scenario pins this: the same draft without `introducedIn` gets the same findings, outcome and record bytes.
- [Inferred] Two findings come from the schema, not from the rule:
  - a non-string `introducedIn` is a `schema` finding, as any member of the wrong type is;
  - `introducedIn` in an earlier draft is a `field-version` finding, as every new member has been since version 2.3.
- [Inferred] `introducedIn` is the author's scaffolding, as `pageType` is (version 2.74): the renderer is handed the draft without it. So no page and no `machine.json` changes, and the provider golden does not move.

## D7. Composition and landing order

- [Inferred] The text is built over 2.76 by an anchored script (`docs/evidence/syzygy-3efd-52/term_order_build_spec.py`). Its one anchor is the first words of the brief v33 paragraph.
- [Inferred] 2.77 (syzygy-3efd.42, schema v26, brief v34) lands first. When it does, the text is rebuilt over it: v27 becomes "a schema-v26 draft plus `introducedIn`" and brief v35 becomes "brief v34 changed in three places". A script-derived proof will show that the rebuild moves only the predecessor names.

## Residuals

- R1. The rule reads place depths. A block the render promotes to depth 1, such as an Unknown introducing block, shows earlier than the rule assumes, so a `shallower` early use can be a false alarm.
- R2. Some text is not read: task routes, which render on the find-by-task page and not in the reading order, and the worth-knowing callout. A block in that callout is read at its section's place.
- R3. An Unknown entry links nothing in the render, but it is still read here. Its term can still lean on an introduction.
