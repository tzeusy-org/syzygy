# Design — term order (version 2.78)

[Inferred] This is version 2.78 of REQ-polaris-generation-034, for syzygy-3efd.52. It was drafted on `agent/syzygy-3efd.52` over glossary terms 2.76 (`dossier-glossary-terms`, row A-374, tag `polaris-dossier-glossary-terms-v2.76`), the newest effective REQ-034 version on main at `19c2dac61` (#1105), and rebuilt over deployment view 2.77 (`dossier-deployment-view`, row A-375, tag `polaris-dossier-deployment-view-v2.77`) once it landed at `a88d38c32` (#1106), as D7 planned. It was repaired after spec review R-TERMORDER-SPEC-1 and corrected after code review R52-CODE (Review, below).

## D1. The version label, the predecessor and the numbers

- [Observed] The team lead reserved REQ-034 2.78, row A-376, draft schema v27 and brief v35 for this change. 2.77, with schema v26 and brief v34, belongs to syzygy-3efd.42.
- [Observed] On 2026-12-01, after a fetch, a sweep of every ref under `refs/remotes/origin` and `refs/tags` (690 refs) looked under `openspec/`, `.syzygy/`, `packages/`, `apps/` and `scripts/`.
  - It searched with `git grep -F` for four literals: `version 2.78`, `A-376`, `local-draft-v27` and `brief-v35`. None of the 690 refs holds any of them.
  - Control: the same sweep for `A-374` or `local-draft-v26` finds 6 refs.
- [Observed] REQ-034 goes from 510 to 522 scenarios over 2.77. Polaris goes from 840 to 852 once adopted. Both were re-derived by `scripts/count_polaris_effective_scenarios.py` after the rebuild over 2.77 (D7); over 2.76 they were 499 to 511 and 829 to 841.

## D2. The introduction is declared, never derived

- [Inferred] Syzygy could take a term's first use as its introduction. Then no use could ever come before the introduction, and the advice could never fire.
- [Inferred] The introduction is the block whose text explains the term, which only the author knows. So the author declares it, in an optional `introducedIn` on each terminology item.
  - It is optional so that a v27 draft can name only some introductions. `declared` counts the entries that name one.

## D3. A block, never a place

- [Inferred] `introducedIn` names a block's `id`. The block may be:
  - the introduction;
  - an entry of some `paragraphs` list;
  - a subsection's `answer` (review note 5);
  - a block nested in one of those: a child, or a paragraph of a rich element.
- [Inferred] Naming a section would not do. A section has one place in the reading order but several depths, and the depth decides whether a reader who stops early meets the introduction.
- [Inferred] A nested block resolves to itself (team lead ruling on note 4).
  - It takes its top-level block's place in the reading order and that block's depth, because it renders inside that block.
  - `unused` reads the nested block's own words, because those are the words the author named.
  - The top-level block that holds the introducing block is never an early use of that entry.
- [Inferred] The member is any string. A value that names no block read is listed in `unresolved`, and it takes no finding.

## D4. The reading order and the depths are the ones already stated

- [Inferred] The reading order is the reading ledger's (version 2.3): its pages in order, and its units in order within each page. Within a unit, a section's subsections come after its own paragraphs, as version 2.16 renders them.
  - The rule adds no order of its own.
- [Inferred] A top-level block's depth is the depth at which the reading ledger places its words by the draft alone (version 2.65; team lead ruling on review B2).
  - That includes the promotions check already makes: a block the draft labels Unknown, or one that holds a child so labelled, and a worth-knowing block, are all at depth 1.
  - The first draft said "never a promotion, which the render alone decides". That was wrong for these draft-labelled promotions, and it would have given one draft two check-time depth models.
  - Only the promotions that render-time screening and fidelity make stay outside the rule (R1).
- [Inferred] A use is early in two cases:
  - it comes before the introduction in the reading order (`before`);
  - it comes after the introduction but at a smaller depth (`shallower`).
- [Inferred] `shallower` is this change's reading of the bead's acceptance criterion 1, "the advisory fires only for a use before the introduction point" (team lead ruling on note 8; the lead records it on the bead).
  - For a reader who stops at the use's depth, the use comes before an introduction that reader never meets.
  - So the advice fires only for a use that comes before the introduction at some depth a reader may stop at. The rule's text says so.

## D5. Uses are matched exactly as the render matches them

- [Inferred] The bead asks for the term matching that `dossier-site.ts` already uses. Version 2.76 states that matching as clauses, and the rule applies them exactly (team lead ruling on review B3):
  - the text is escaped first, as the render escapes it;
  - every linked entry's forms compete together in one pass: the longest form wins, then the form listed first, and a shared form belongs to the first entry in draft order;
  - the text is read in pieces, split at each removed quotation and each code span, so no match runs across either.
- [Inferred] The entries matched are those the render links: Inferred items that are not withheld items and whose term and aliases pass the screen.
  - A declared Unknown item links nothing in the render, so it is counted in `notLinked` and read no further. This replaces the first draft's residual R3.
  - A withheld item (version 1.5: every span it cites is withheld, or it relies on a quotation from a withheld span) is left out of the glossary, so it links nothing either. A declared one is counted in `notLinked` (code review note 1).
    - Check reads it by the predicate the render's glossary and the review reach read (`isWithheldElement`), so the two cannot disagree.
- [Inferred] A block's words leave out what the render never links in: tables, and the own text of a non-normative block (team lead ruling on note 7, which preferred matching the render).
  - The schema's non-normative form admits `children`, each a claim form with its own label, and the render links each block by its own label. So a block nested in a non-normative block is read by its own label (code review note 2).
  - Presentation labels (captions, titles, a definitions list's terms) are not at members named `text`, so they are never read.
  - So every use the advice names is a match the render makes. The render links only the first match of an entry in each scope; the rule counts every match.
- [Inferred] The text read is the author's own words, as rule `glossary-coverage` reads them: quotations are taken out. A quoted use is the repository's text, not the argument's.
- [Inferred] The output holds no term, alias or prose. It names the entry's `id`, the block's `id` and the page path. It lists an `introducedIn` value only where it names a block read.
- [Inferred] Each item's term and aliases pass the secret detectors first (fail closed, SEC-5).
  - If a detector matches, or screening cannot decide, a declared item is counted in `withheld`.
  - The forms of a withheld item are never matched.

## D6. Advice only

- [Inferred] The rule adds no finding. The member is on check's report alone, never in the check record, a page or `machine.json`. Its value changes no finding, outcome or exit code.
- [Inferred] Two scenarios pin this, each comparing like with like (team lead ruling on review B1):
  - the findings, outcome and exit code of a draft are those of the same draft without `introducedIn`;
    - the first draft also claimed the same record bytes, which cannot hold: the record carries the draft's digest and size;
  - a check whose computation fails writes the same record bytes, findings, outcome and exit code as a check of the same draft bytes whose computation succeeds, so the member reaches no byte of the record.
- [Inferred] Two findings come from the schema, not from the rule:
  - a non-string `introducedIn` is a `schema` finding, as any member of the wrong type is;
  - `introducedIn` in an earlier draft is a `field-version` finding, as every new member has been since version 2.3.
- [Inferred] `introducedIn` is the author's scaffolding, as `pageType` is (version 2.74): the renderer is handed the draft without it. So no page and no `machine.json` changes, and the provider golden does not move.

## D7. Composition and landing order

- [Inferred] An anchored script builds the text over 2.76: `docs/evidence/syzygy-3efd-52/term_order_build_spec.py`. Its one anchor is the first words of the brief v33 paragraph.
- [Inferred] 2.77 (syzygy-3efd.42, schema v26, brief v34) lands first. When it does, the text is rebuilt over it.
  - v27 becomes "a schema-v26 draft plus `introducedIn`".
  - Brief v35 becomes "brief v34 changed in three places".
  - A script-derived proof shows that the rebuild moves only the names of the predecessor.
- [Observed] Done after 2.77 landed: the build script's predecessor, anchor (`Brief v34 SHALL issue schema v26;`) and fourteen predecessor names moved one version on. `docs/evidence/syzygy-3efd-52/term_order_rebuild_proof_over_2_77.py` compares the lines 2.78 adds over 2.76 and over 2.77 and finds them equal apart from those fourteen substitutions, each applied exactly once, with both negative controls refused (record `term-order-rebuild-proof-over-2.77-2026-12-01.json` beside it). The reconciliation wiring was replayed over 2.77's by `term_order_wire_reconciliation.py`.

## Residuals

- R1. The rule reads the ledger's check-time depths. Some blocks only the render promotes to depth 1: those that screening withholds or whose quotation it withholds, and those that the fidelity review does not support. Such a block shows at more depths than the rule assumes, so a `shallower` early use can be a false alarm.
- R2. Some text is not read.
  - Task routes render on the find-by-task page, not in the reading order.
  - The hero omission, the one other unit the ledger places on the landing page, is not read, and an `introducedIn` naming it is `unresolved` (code review note 3; the rule's text says so).
  - The worth-knowing callout is not read as a place of its own. A block it renders is read at its section's place, at depth 1, though the callout may sit earlier on the page.
- R3. Withdrawn. A declared Unknown item is now counted in `notLinked` (D5).
- R4. Blocks the render withholds or marks Unknown are read as written (review note 6): a block holding a withheld quotation, a block a secret detector matches, and a block the counted fidelity review does not support.
  - An introducing block the render withholds introduces nothing on the page, but the rule counts it as resolved.
  - The render links nothing in a withheld block, but the rule counts uses there.
  - Check cannot see either case: it does not run render-time screening or review.

## Review

[Observed] Spec review R-TERMORDER-SPEC-1 returned `REVISE` at `098d1781c`, with three blocking findings and eight notes (raw: `docs/reviews/syzygy-3efd-52/R-TERMORDER-SPEC-1-RAW.md`). The team lead ruled on each finding, and those rulings are agent decisions, recorded here.

| Finding | Ruling and repair |
|---|---|
| B1 record bytes with and without the member | The failed-computation scenario compares two checks of the same draft bytes, record byte for byte. The first scenario compares findings, outcome and exit code only (D6) |
| B2 depth promotions | Depths are the ledger's check-time depths, Unknown and worth-knowing promotions included. R1 keeps only render-time promotions (D4) |
| B3 matching semantics | 2.76's clauses exactly: escaped pieces, every linked entry's forms competing together, a split at each quotation and code span. A scenario covers `file` inside `append-only file` (D5) |
| N4 a nested block's id | It resolves to itself, at its top-level block's place and depth, and `unused` reads its own words (D3) |
| N5 a subsection answer | Added to the v27 list and the brief |
| N6 render-time withholding | Residual R4 |
| N7 table cells | Dropped from the rule's reading, as the render links none; non-normative blocks too (D5) |
| N8 `shallower` and acceptance 1 | Kept. The rule's text and D4 explain it as a define-before-use failure at the use's depth; the lead records the reading on the bead |
| N9 the withheld scenario's reach | It now requires a draft that otherwise passes check, and its THEN is limited to `termOrderAdvice` |
| N10 `rdb`'s term | Stated: `RDB` |
| N11 unbounded lists | `unresolved` and `unused` are bounded at 50, with `unresolvedNotListed` and `unusedNotListed` |

[Observed] Code review R52-CODE returned `CONFIRM WITH EXCEPTIONS` at `fb1395d16`, with no blocking finding and six notes (raw: `docs/reviews/syzygy-3efd-52/R52-CODE-RAW.md`). The team lead ruled on each note, and those rulings are agent decisions, recorded here.

| Note | Ruling and repair |
|---|---|
| 1 a withheld item still linked | Not linked: counted in `notLinked` when declared, and given no form when not. The rule's text names it (D5) |
| 2 a non-normative block's children | The schema admits them (its non-normative form takes `children`); each is read by its own label, as the render links it (D5) |
| 3 the hero omission | Named as not read in the rule's text and R2 |
| 4 adoption before merge | A-376 and the version tag land with the rebuild over 2.77 (D7) |
| 5 the render differential | A check-level case now compares the rule's used entries with the render's links through entry selection: a longer form, a held alias, an Unknown and a withheld entry, a quotation, a table and a non-normative block |
| 6 the module | `term-order.ts`, not `reader-advice.ts`; the lead records the deviation on the bead |
