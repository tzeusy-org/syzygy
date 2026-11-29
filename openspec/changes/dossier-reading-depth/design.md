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
- [Inferred] A wrapper, not an attribute on the block's element: a block with children renders as two sibling elements (`<p>` and `<ul class="block-children">`), and a figure may render several, so an attribute would need a rule per shape. One `<div class="depth">` around each keeps the inner bytes those of the v20 render, which the first scenario pins.
- [Inferred] The first block is `paragraphs[0]` wherever it renders. A worth-knowing block (2.26) renders in the page's callout, which shows at every depth, so it is not wrapped, and the next block is still depth 2: depth is the draft's order, not what happens to render first.

## D4. Promotion

- [Inferred] "An Unknown that qualifies a claim" needs a rule a check can compute from the draft. In a section, the claims a reader sees at depth 1 are the first block and the subsection answers; each deeper block of that section or subsection is part of the case for them. So an Unknown block there qualifies them, and renders at depth 1. A block with an Unknown child is promoted whole, since the child cannot leave its parent.
- [Inferred] A figure that is not produced renders as a notice, which is an Unknown disclosure; it is promoted too.
- [Inferred] A block inside a presentation element (a callout, a table cell) is not promoted alone: it qualifies that element's own claims, which are shown or hidden together with it. Moving one cell out of its table would break the table.
- [Inferred] Withholding does not promote. Depth must be computable from the draft's bytes so that check's ledger and the render agree, and screening happens at render. A withheld block shows the depth its place and label give it; a withheld Unknown is still promoted. A withheld block states no claim of its own for a reader to be misled by.

## D5. The switch

- [Inferred] `:target` on two empty spans in the reading legend, the mechanism the evidence view already uses (`main:has(#evidence-view:target)`), so the page adds no new technique and no script. The rule hides by `display:none`; every element stays in the document.
- [Inferred] Everything is the default: with no fragment nothing is hidden, so a page opened from a link, a search or the contents list shows all of itself. Any other fragment also shows everything, so following a citation or a contents link to a block hidden at the current depth shows it rather than landing on nothing. The evidence view shows everything for the same reason.
- [Inferred] "Everything" links to `#content`, the target the legend's "Back to the reading view" already uses.
- [Inferred] The paragraph and rule are carried only by a page that holds a depth wrapper, as 2.16's subsection rules are, so a deep-dive page and every v20 page keep their bytes.
- [Inferred] The bead's "strict superset": each depth shows a superset of the one before by construction (the rule hides depth > d), and strictly so wherever the page holds an element of the deeper depth. A page with no subsection paragraphs shows the same at 5 minutes and everything; the spec states that instead of inventing content.

## D6. The reading ledger

- [Inferred] The bead asks check to report words and reading time per depth. The ledger already counts each page's words and minutes; `depths` splits that count by the depth each part renders at, cumulative, so depth 3 equals the entry's own `proseWords`. A deep dive's words count at depth 1 because its page carries no switch.
- [Inferred] The member is carried for a v21 draft only and read by no difference, so `readingDifference` between a v20 and a v21 run compares the same numbers, and every earlier record keeps its bytes.

## D7. Brief v29 and the earlier schemas

- [Inferred] Brief v29 is brief v28 with one paragraph after the HTML figure kinds paragraph, as each schema's brief adds one. It tells the author what each depth shows and that an Unknown shows at 30 seconds, so the first paragraph and each answer are written to stand alone.
- [Inferred] A v20 or earlier draft checks and renders as 2.64 does. A v21 draft checks as v20 apart from the ledger's `depths`, and renders as v20 apart from the wrappers, the switch and its rule; `machine.json` gains nothing.

## D8. Scenarios

- [Inferred] Six: the depth of each part, with the inner bytes equal to v20's and the unwrapped parts named; promotion of an Unknown block, a block with an Unknown child and a figure's notice, a table holding an Unknown cell staying at its place's depth, and a withheld block at its labelled depth; the switch in a browser at 1440 and 390 px with scripts off, including a followed link and the evidence view, the element count and the superset; the ledger's literal numbers; the earlier schema with the provider golden; brief v29.
- [Observed] The ledger scenario's numbers: depth 1 is 10 + 30 + 40 + 12 = 92 words, depth 2 adds 50 to give 142, depth 3 adds 300 to give 442; at 200 words a minute, rounded up, 1, 1 and 3 minutes. The draft adds the deep dive's 100 at every depth: 192, 242 and 542 words, 1, 2 and 3 minutes.

## D9. Composition, bytes and code

- [Inferred] 2.64: no sentence changed.
- [Inferred] Bytes: against 2.64's code the change moves the pages that render a produced section of a v21 draft and that draft's check record (its ledger). No page, record or `machine.json` byte of a v20 or earlier draft moves; the provider golden is unchanged.
- [Inferred] Delivery: one code PR on `agent/syzygy-3efd.51`, with render tests for each depth, a test that a qualifying Unknown is at depth 1, ledger tests, and the browser tier for the switch.
