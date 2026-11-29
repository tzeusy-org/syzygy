# Design — reading depth (version 2.65)

[Inferred] This is version 2.65 of REQ-polaris-generation-034, for syzygy-3efd.51.

- It is drafted on `agent/syzygy-3efd.51-spec` over HTML figure kinds 2.64 (`dossier-html-figure-kinds`, row A-357, tag `polaris-dossier-html-figure-kinds-v2.64`), which is unlanded on `agent/syzygy-3efd.62-spec`. This branch started there at `acc164877` and merged the 2.64 rebuilt over main's 2.59 at `4b7bc0c6d` (PR #1074), over which this version is rebuilt.
- Its code goes on `agent/syzygy-3efd.51`, based on `agent/syzygy-3efd.62` (the 2.64 code), and lands after it.

## D1. The version label, the predecessor and the numbers

- [Observed] On 2026-11-29 a sweep of the 475 origin refs found no spec text naming "version 2.65" or "v2.65", and found A-357 as the highest adoption row on any ref (2.64's, on `agent/syzygy-3efd.62-spec`). The highest draft schema a spec defines is v20 and the highest brief v28, both 2.64's.
  - So this change takes 2.65, row A-358 and tag `polaris-dossier-reading-depth-v2.65`, draft schema v21 and brief v29.
- [Observed] 2.63 is the REQ-035 side version (row A-355, `agent/syzygy-3efd.96-spec`); it names no draft schema or brief and touches no sentence this version reads.
- [Observed] The 2.64 code uses `polaris-dossier-local-draft-v21` as its unsupported-schema value in tests (it moved them there from v20). Once v21 is defined those tests no longer test an unknown schema, so this version's code moves each to v22.
- [Observed] The predecessor, as rebuilt at `097ecacab`, hashes to `1d0d59b21a8b20772f4ba7d31ff764ca3d7c2967a1a913a81fc8e753ea9b46e8` (it was `d1b0cc69213266fdf6c705a5ed540809b9dbb76343ea9286c4273393ab798381` at `1eb36ff9d` when this version was drafted). If 2.64 is rebound, this version is rebound the same way: the build script's four predecessor constants, the delta script's `PRED`, the checker's subjects digest, binding and delta, and the counter's chain.
- [Inferred] Placement: the six paragraphs follow 2.64's earlier-schemas paragraph, the last paragraph of the latest draft schema, so each schema's paragraphs stay in schema order.

## D2. A schema with no new member

- [Inferred] Depth changes the bytes of every page that renders a produced section, and every earlier schema's bytes are pinned by its "checked and rendered exactly as" sentence. So depth needs a schema of its own, as each render change since 2.2 has had, even though it adds no member: the schema is the draft's opt-in, and the brief that issues it tells the author how depth reads.
- [Inferred] No draft member sets a depth. The bead's outcome is that a block's place is its depth; a member would let an author put a caveat deeper than its claim, the failure the promotion rule exists to prevent.

## D3. Depth by place

- [Inferred] Three depths, from the tree version 2.16 gave a section:
  - depth 1, 30 seconds: the section's first own block, and each subsection's heading and answer, which carry no wrapper and so show at every depth. 2.16 already requires the answer to be one sentence that answers its question; the first block is the section's opening, which the brief asks to state its point.
  - depth 2, 5 minutes: the section's other own blocks and its produced figures. A figure is a read of minutes, not seconds, and a 30-second read on a phone should not be a drawing.
  - depth 3, everything: each subsection's paragraphs.
- [Inferred] Everything outside a section's content, and a section's heading and deep-dive links, shows at every depth: a reader at 30 seconds still sees the page's outline and where to go next. A section without subsections reads at depth 1 as its heading and first block.
- [Inferred] `data-depth` and `data-reading-level` (review note 10): the reading level stays what it is, a region attribute (0 the header, 1 a section or region, 2 a deep dive, 3 a source page), unchanged; a depth orders the parts within one region and appears only inside sections. Version 2.16's design left this bead to decide whether a subsection's answer is level 0: it is not, since an answer carries neither attribute and shows at every depth.
- [Inferred] A wrapper, not an attribute on the block's element: a block with children renders as two sibling elements (`<p>` and `<ul class="block-children">`), and a figure may render several, so an attribute would need a rule per shape. One `<div class="depth">` around each keeps the inner bytes those of the v20 render, which the first scenario pins.
- [Inferred] The first block is `paragraphs[0]` wherever it renders. A worth-knowing block (2.26) renders in the page's callout, which shows at every depth, so it is not wrapped, and the next block is still depth 2: depth is the draft's order, not what happens to render first.

## D4. Promotion

- [Inferred] "An Unknown that qualifies a claim": in a section, the claims a reader sees at depth 1 are the first block and the subsection answers, and each deeper part of that section or subsection is part of the case for them. So an Unknown there qualifies them and is promoted to depth 1.
- [Inferred] Promotion reads the rendered marking, not the draft's label (review finding 1). The render turns blocks the draft labels Inferred into Unknown: a withheld item, a withheld quotation or a secret-detector match, a block the counted fidelity review does not judge supported (every block, where no review counts), and a code excerpt withheld at render. Each is an Unknown disclosure the reader would otherwise miss at 30 seconds. The rule is one predicate over the rendered wrapper: it holds an element carrying `data-epistemic="unknown"`, or it is a figure's notice (which carries no `data-epistemic`).
- [Inferred] The whole part is promoted (review finding 2): a table with one Unknown cell, a callout or `details` holding one, a produced figure with one Unknown node or one Unknown element of the 2.64 kinds. Promotion moves nothing, since only the wrapper's `data-depth` changes, so nothing breaks the element; and it keeps the carried rule that a collapsed section shows its Unknown count, since a depth switch is a collapse.
- [Inferred] Only Unknowns move (review note 5): a limit stated in an Inferred or Observed block keeps its block's depth, and the brief tells the author to put a limit on a section's point in its first paragraph or answer.
- [Inferred] So the render's depth needs the render's markings, and check's ledger, which runs before screening and review, places words by the draft's labels: its depth-1 count is a lower bound of what the page shows at depth 1 (D6).

## D5. The switch

- [Inferred] `:target` on two empty spans in the reading legend, the mechanism the evidence view already uses (`main:has(#evidence-view:target)`), so the page adds no new technique and no script. The rule hides by `display:none`; every element stays in the document.
- [Inferred] Everything is the default: with no fragment nothing is hidden, so a page opened from a link, a search or the contents list shows all of itself. Any other fragment also shows everything, so following an on-page contents item, a `block-<id>` link, a walk step or a zoom link to a part hidden at the current depth shows it rather than landing on nothing (review finding 3: a citation mark links to a source page, not to an element of the page, so the browser scenario now follows the contents item and loads `#block-p3`).
- [Inferred] The chosen depth does not survive a link (review note 7). With one `:target` and no script it cannot: the fragment is the state. The spec states this as a residual, and the switch's own sentence ("Following any link shows everything.") and the brief say so. A walk step is one such link; the browser scenario's contents item and `block-` link already pin the rule for every fragment, so it carries no walk of its own.
- [Inferred] The hidden state is stated (review note 6): a state sentence per depth, displayed only under its target, names the depth and counts the hidden blocks and figures. It follows the two target spans, so a screen reader continuing from the chosen target reads it next; without script nothing can be announced, which the spec leaves as stated. The chosen link carries an outline, a shape and not a colour alone.
- [Inferred] Print shows every depth (review note 8), and prints no state sentence, so paper is never a silent subset.
- [Inferred] "Everything" links to `#content`, the target the legend's "Back to the reading view" already uses.
- [Inferred] The paragraphs and rules are carried only by a page that holds a depth wrapper, as 2.16's subsection rules are, so a deep-dive page and every v20 page keep their bytes.
- [Inferred] The bead's "strict superset": each depth shows a superset of the one before by construction, and strictly so wherever the page holds an element of the deeper depth. A page with no subsection paragraphs shows the same at 5 minutes and everything; the spec states that instead of inventing content.

## D6. The reading ledger

- [Inferred] The bead asks check to report words and reading time per depth. The ledger already counts each page's words and minutes; `depths`, immediately after `readingMinutes`, splits that count by the depth the draft places each part at, cumulative, so depth 3 equals the entry's own `proseWords` (review note 12: position stated).
- [Inferred] Placement is by the draft alone, since check runs before screening and review: depth 1 takes the introduction, the hero omission (review note 9), a section's first own block, each answer, each block the worth-knowing callout shows (it shows at every depth; review finding 4 chose this over its place's depth), each block labelled Unknown or holding an Unknown child, and every deep dive (its page carries no switch). The render promotes more at depth 1, so the ledger's depth 1 is a lower bound, and the spec says so.
- [Inferred] The format identifier stays `polaris-dossier-reading-ledger/1`: the member is carried for a v21 draft only and read by no difference, so `readingDifference` between a v20 and a v21 run compares the same numbers, and every member an earlier reader read stays where it was.

## D7. Brief v29 and the earlier schemas

- [Inferred] Brief v29 is brief v28 with one paragraph after the HTML figure kinds paragraph, as each schema's brief adds one. It tells the author what each depth shows and that an Unknown shows at 30 seconds, so the first paragraph and each answer are written to stand alone.
- [Inferred] A v20 or earlier draft checks and renders as 2.64 does. A v21 draft checks as v20 apart from the ledger's `depths`, and renders as v20 apart from the wrappers, the switch and its rule; `machine.json` gains nothing.

## D8. Scenarios

- [Inferred] Six: the depth of each part, with the inner bytes equal to v20's and the unwrapped parts named, under a counted review that judges every block supported; promotion of an Unknown block, a block with an Unknown child, a block the review does not judge supported, a figure's notice, a figure with an Unknown node and a table with an Unknown cell, and a withheld block promoted from depth 3; the switch in a browser at 1440 and 390 px with scripts off, with both state sentences' literals, the chosen link's outline, a followed contents item, a loaded `#block-p3`, the evidence view and print, the element count and the superset; the ledger's literal numbers with a hero omission and a worth-knowing block; the earlier schema with the provider golden; brief v29.
- [Observed] The ledger scenario's numbers: depth 1 is 10 + 8 + 30 + 40 + 50 + 12 = 150 words (introduction, hero omission, first block, Unknown block, worth-knowing block, answer), depth 2 adds 20 to give 170, depth 3 adds 300 to give 470; at 200 words a minute, rounded up, 1, 1 and 3 minutes. The draft adds the deep dive's 100 at every depth: 250, 270 and 570 words, 2, 2 and 3 minutes.
- [Observed] The switch scenario's counts: on the first scenario's page, depth 1 hides `p2` and `f1` (depth 2) and `p3` (depth 3), so 2 blocks and 1 figure; depth 2 hides `p3`, so 1 block and 0 figures.

## D9. Composition, bytes and code

- [Inferred] 2.64: no sentence changed.
- [Inferred] Bytes: against 2.64's code the change moves the pages that render a produced section of a v21 draft and that draft's check record (its ledger). No page, record or `machine.json` byte of a v20 or earlier draft moves; the provider golden is unchanged.
- [Inferred] Delivery: one code PR on `agent/syzygy-3efd.51`, with render tests for each depth, a test that a qualifying Unknown is at depth 1, ledger tests, and the browser tier for the switch.

## Review

[Observed] One fresh-context review, `R-DEPTH-SPEC-1` (raw byte-identical at `docs/reviews/syzygy-3efd-51/R-DEPTH-SPEC-1-RAW.md`), read the package at `c28920398` (spec sha256 `c962d847410780885ba8a9e198097e926f62a23237d05400d07ae48e5cdbde89`) and recorded `REVISE` (raw line 2): 4 blocking findings and 9 notes. All thirteen are repaired below in one round, in the build script (`docs/evidence/syzygy-3efd-51/reading_depth_build_spec.py`), from which the spec is rebuilt over 2.64 as landed on main, and in this package; no confirmation round follows (D10).

| # | Kind | Finding | Disposition |
|---|---|---|---|
| 1 | Blocking | Promotion read the draft label, so what the render turns Unknown stayed hidden at 30 seconds | Repaired: a part is promoted where its rendered content holds an element carrying `data-epistemic="unknown"` or is a figure's notice; the promotion scenario adds a block the review does not judge supported and moves the withheld `p4` to depth 1; the ledger is stated as a lower bound (D4, D6) |
| 2 | Blocking | An Unknown inside a presentation element or a figure was hidden with no count | Repaired: the whole element or figure is promoted; the scenario puts `t1` and a figure with one Unknown node at depth 1 (D4) |
| 3 | Blocking | The followed-link step could not be performed and checked nothing | Repaired: the scenario follows the on-page contents item of `q1` and loads `#block-p3`; the paragraph names a contents item, a `block-<id>` link, a walk step and a zoom link, not a citation (D5) |
| 4 | Blocking | The ledger placed a callout-lifted block by visibility and by place at once | Repaired: such a block counts at depth 1, since it shows at every depth; the ledger scenario carries one (D6) |
| 5 | Note | "Each caveat" overclaimed | Repaired: "each Unknown the section states", and an Inferred limit is said not to move; the brief tells the author where to put a limit (D4) |
| 6 | Note | The hidden state was not stated | Repaired: a state sentence per depth with computed counts, shown under its target after the two spans, and an outline on the chosen link (D5) |
| 7 | Note | A chosen depth does not survive a link, unsaid | Repaired: stated as the switch's residual, in the paragraph, the switch's sentence and the brief; the walk step is covered by the general rule (D5) |
| 8 | Note | Print unaddressed | Repaired: `@media print` shows every depth and no state sentence (D5) |
| 9 | Note | The ledger's units left out the hero omission | Repaired: the hero omission's words count at depth 1; the ledger scenario carries one (D6) |
| 10 | Note | `data-depth` and `data-reading-level` unrelated | Repaired: the reading level stays a region attribute; an answer carries neither and is not level 0, settling 2.16's deferral (D3) |
| 11 | Note | The row and status gave Polaris totals as REQ-034's counts | Repaired: both give REQ-034's 386 to 392, with the Polaris total in its own sentence |
| 12 | Note | `depths`' position and the format identifier unstated | Repaired: immediately after `readingMinutes`; the identifier is unchanged, and the ledger scenario pins it (D6) |
| 13 | Note | Stale base | Repaired: rebuilt over 2.64 as landed on main (predecessor sha `1d0d59b2…`), the checker's subject, the counter's chain and the row rebound (D1) |
