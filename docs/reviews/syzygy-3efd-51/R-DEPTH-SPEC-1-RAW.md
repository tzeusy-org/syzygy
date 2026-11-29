# Review: syzygy-3efd.51 reading depth spec (REQ-034 2.65)
Verdict: REVISE
Reviewed commit: c28920398df0509f15dcde7bfe69cb4a94bc6a91
Reviewer: fresh-context general-purpose agent, 2026-11-29

Subject: branch `agent/syzygy-3efd.51-spec` at the commit above; spec commit `c4e4f5a15af843d9051c04a4c7e269fb5b8c3164`; package `openspec/changes/dossier-reading-depth/`; row A-358. Proposed spec sha256 `c962d847410780885ba8a9e198097e926f62a23237d05400d07ae48e5cdbde89` [Observed]. Line numbers below are in `openspec/changes/dossier-reading-depth/proposed/polaris-generation/spec.md` (abbreviated `spec.md`) unless another file is named. The code read is the code in this commit's tree, which carries main's dossier render.

## Findings

1. **Blocking.** spec.md:370 ("A block's depth is computed from the draft's bytes alone; screening changes how a block renders and never its depth"), spec.md:2589 (scenario 2, AND clause), design.md D4 (line 121 of the package's design.md).
   Problem: the promotion rule uses the label the *draft* gives a block, but the page shows the marking the *render* gives it, and the render turns many blocks the draft labels Inferred into Unknown:
   - a block whose quoted spans are all withheld becomes a withheld item with `marking: 'unknown'`, `unknownReason: 'excluded-content'` (`packages/polaris-dossier/src/render.ts:808-811`) [Observed];
   - a block with any withheld quotation, or one that a secret detector matches, becomes Unknown `excluded-content` (render.ts:847-850) [Observed];
   - a block that the counted fidelity review does not judge supported becomes Unknown `missing-evidence`, and so does every block when no fidelity review counts for the draft (render.ts:851-858) [Observed];
   - a code excerpt whose quotation is withheld renders as an Unknown `figure` (`apps/three-surface-poc/src/polaris-generation/dossier-site.ts:729-732`) [Observed].
   Each of these renders `data-epistemic="unknown"`, which in the reading view opens with "Not established." (dossier-site.ts:661), and stays at depth 2 or 3. So it is `display:none` at 30 seconds. Scenario 2 makes this a requirement: "where screening withholds every span `p4` cites, `p4` renders as a withheld item inside `<div class="depth" data-depth="3">`". The spec says this is so that "a reader who stops at 30 seconds still sees each caveat the section states" (spec.md:370), but this case breaks that guarantee directly. The design gives the reason as "A withheld block states no claim of its own for a reader to be misled by" (D4). That is true of the block's text, but its rendered state is an Unknown disclosure, the same kind of thing as the notice of a figure that is not produced, which this spec *does* promote. [Inferred] Of the six cases the brief lists, this is the largest hole. In a run whose fidelity review does not count, it hides most of the page's Unknowns at 30 seconds.
   Repair: promote by the rendered marking, not the draft label. One CSS-only form keeps one rule and moves nothing: `main:has(#depth-1:target) [data-depth="2"]:not(:has([data-epistemic="unknown"])), …`. Or the render can set `data-depth="1"` on any wrapper whose rendered subtree holds a claim that renders Unknown. Then state that the ledger's `depths` places words by the draft's labels (check runs before screening and review), so its depth-1 count is a lower bound of what the render shows. Replace scenario 2's AND clause with literals that show a withheld `p4` inside `data-depth="1"`. Add a scenario in which a block the fidelity review judges unsupported renders at depth 1.

2. **Blocking.** spec.md:370 ("A block inside a presentation element is not promoted on its own: it qualifies that element's claims, which show at the element's depth"), spec.md:2588 (scenario 2 THEN: "`t1` … inside `<div class="depth" data-depth="3">`"), design.md D4 line 120.
   Problem: an Unknown inside a presentation element or inside a produced figure is hidden at 30 seconds, with no count at all:
   - an Unknown table cell, a definition, a card, a step, an item of a callout, or a claim inside a `details` element (whose own "(N Unknown)" summary count, dossier-site.ts:716-723, is hidden along with it);
   - an Unknown node or edge of a produced figure, or an element of a 2.64 record, stack, timeline or matrix;
   - an Unknown that a produced figure states in its legend's tally.
   This contradicts the requirement's own carried rule at spec.md:34: "A collapsible section's summary SHALL show the count of Unknown claims it contains even while collapsed". It also contradicts the scenario "Collapsed section discloses Unknown claims" (spec.md:566). A depth switch is a collapse, and this one shows no count. [Inferred] D4's reason ("Moving one cell out of its table would break the table") does not apply: promotion moves nothing, because the wrapper stays in place and only its `data-depth` value changes. So the whole element can be promoted. D4's own argument for blocks ("each deeper block of that section or subsection is part of the case for them") applies to the element just as much. A partial mitigation is the page-level count of Unknown claims in the run sentence (dossier-site.ts:1240), which shows at every depth, but it does not say where the hidden ones are [Observed/Inferred].
   Repair: promote the wrapper of any block or figure whose rendered subtree holds an Unknown claim, as a whole element, so `t1` goes to depth 1. Change scenario 2 to match, and add a produced figure with one Unknown node. Or, if hiding is kept on purpose, require at each depth a visible count of the Unknown claims hidden in each section, as the collapsed-section rule does, and pin it with literals.

3. **Blocking.** spec.md:2593 (scenario 3 WHEN: "then at `#depth-1` followed by activating the link of `p3`'s citation mark's target"), spec.md:2594 ("after following the link … none has it"), spec.md:372 ("following any link to an element of the page, a citation or a contents item among them").
   Problem: the step cannot be carried out and checks nothing:
   - At `#depth-1`, `p3` (depth 3) is `display:none`, so its citation mark cannot be activated.
   - An operator-agent citation mark links to a source page, `href(from, target, lineFragment(...))` (dossier-site.ts:547) [Observed], not to an element of the same page. Following it leaves `index.html`, and the claim that "none has it" is then judged on a page that holds no wrapper, so it is vacuously true.
   - For the same reason, the spec's example of "a citation" as a link to an element of the page is wrong. The real in-page and incoming fragment links are the on-page contents items (`#subsection-<id>`), the `block-<id>` / `element-<id>` targets that the site index and the source pages link to, walk steps and zoom links.
   Repair: in scenario 3, at `#depth-1`, activate the on-page contents item of `q1`, then load `index.html#block-p3`. Assert that `p3`'s wrapper has a computed `display` other than `none` in both states. In spec.md:372, name the contents item and a `block-` link, not "a citation".

4. **Blocking.** spec.md:374.
   Problem: two sentences of the same SHALL give different numbers. `depths[d].proseWords` is defined as "the words counted in the entry's own `proseWords` that its pages show at that depth or a shallower one". The paragraph then says "A block counts at its depth wherever it renders, in its section or in the worth-knowing callout". A block lifted into the worth-knowing callout is not wrapped (spec.md:370), so it has no depth, and it shows at every depth. By the first sentence its words belong at depth 1. By the second they belong at the depth of its place, which is 2 for any own block but the first. A literal test cannot satisfy both.
   Repair: say that a block rendered in the callout counts at depth 1, because it shows at every depth. Or drop the definition by visibility and define `depths` purely by place, saying it is not what the page shows. Add one ledger scenario with a lifted worth-knowing block.

5. **Note.** spec.md:370 ("so a reader who stops at 30 seconds still sees each caveat the section states"), spec.md:376 (brief: "shows at 30 seconds wherever it stands").
   Problem: an overclaim. A caveat stated in an Inferred or Observed block (for example "this holds only on Linux") is not promoted. Even after findings 1 and 2, "caveat" means "Unknown". The brief's "wherever it stands" is false today for a paragraph inside a presentation element (finding 2).
   Repair: write "each Unknown the section states". In the brief, add one sentence telling the author to put a limit that qualifies the first paragraph *in* that paragraph or in the answer, since only Unknowns are promoted.

6. **Note.** spec.md:372.
   Problem: the hidden state is not stated on the page:
   - No marker shows which depth is chosen, and none shows where content is hidden.
   - `display:none` takes the hidden wrappers out of the accessibility tree, so a screen reader neither reads them nor learns that they exist.
   - Activating "30 seconds" moves the fragment to an empty `<span id="depth-1">`, so assistive technology announces nothing.
   - A link to `#depth-1` that someone shares opens a reduced page. The only cue is the legend, and the legend reads the same in every state.
   [Inferred] Against VIS-2's spirit of rendering the gap honestly, the page should state that it is a subset. Hiding is fine; hiding with no statement is weak.
   Repair: require in the legend, shown only under the matching `:target` by the same `:has` mechanism, a pre-rendered sentence such as "Showing the 30-second read: N paragraphs and M figures are hidden; choose everything to show them". Its counts are computed, and it is in the DOM at every depth. Also require the chosen link to be marked by shape, not colour alone.

7. **Note.** spec.md:372; `apps/three-surface-poc/src/polaris-generation/dossier-walk.ts:11` (`.walk-node:target`), dossier-site.ts:245-246 (evidence view).
   Problem: a depth cannot stay chosen. Every fragment change resets the page to everything: a contents item (the main way to move through a skim), a walk step, a zoom link, the evidence view, a source page's back-link to a block. The evidence view and a depth also cannot be combined. A reader at 5 minutes who walks a depth-2 figure sees every subsection paragraph reappear, and the page reflows. The spec chooses this on purpose and states it, and with one `:target` and no script it cannot be avoided. Nothing tells the reader. [Inferred] The browser scenario does not check the walk step.
   Repair: say in the brief paragraph and the legend that following a link shows everything. Add a walk-step state to scenario 3, or state why it is left out.

8. **Note.** spec.md:372.
   Problem: printing is not addressed. The dossier CSS has no `@media print` rule [Observed: no match in dossier-site.ts]. Printing at `#depth-1` gives a 30-second subset, and nothing on paper says it is one.
   Repair: require that print shows every depth (`@media print{[data-depth]{display:block!important}}`), or that it prints finding 6's state sentence.

9. **Note.** spec.md:374.
   Problem: the ledger's list of units leaves one out. The ledger counts a hero-omission block on `index.html` beside the introduction (`packages/polaris-dossier/src/reading-ledger.ts:105-116`) [Observed], and that block renders in the overview, outside any section, so it has no depth. The unit-placement list names the introduction, a section's parts and a deep dive, but never the hero omission.
   Repair: add "the hero omission's at 1".

10. **Note.** design.md D3; `openspec/changes/dossier-page-subsections/design.md:31`.
    Problem: two attribute vocabularies on one page. Version 2.16's design deferred to this bead the decision about `data-reading-level` ("reading depths are syzygy-3efd.51, which will decide whether an answer is level 0"). The page already carries `data-reading-level` 0 to 3 on regions (dossier-site.ts, 14 sites) [Observed]. 2.65 adds a second vocabulary, `data-depth` 1 to 3, which never mentions the first and numbers differently. A reader of the markup, or a later bead, cannot tell how they relate.
    Repair: add a design line that states the relation and closes 2.16's deferral (answers carry no depth; `data-reading-level` stays a region attribute and does not change).

11. **Note.** `.syzygy/governance/decisions/AGENT-ADOPTIONS.md` row A-358 ("A-357; 694 to 700 scenarios"); `PROJECT-STATUS.md:451` ("694 to 700 scenarios").
    Problem: the row and the status page break the convention of A-357 and earlier rows ("362 to 370 scenarios"), which give REQ-034's own counts. 694 and 700 are Polaris totals. REQ-034 itself goes from 370 to 376 (`^#### Scenario:` counts of the two spec files) [Observed].
    Repair: write "370 to 376 scenarios" in both places, keeping 700 as the Polaris total sentence.

12. **Note.** spec.md:374 ("after `proseWords` and `readingMinutes`").
    Problem: page entries also carry `figures`, `advisories` and `figureFit` (reading-ledger.ts:61), so the member's position is ambiguous. The ledger's `format` string stays the same while its shape grows. The parser tolerates the extra member (reading-ledger.ts:234-245) [Observed], but the spec does not say the format is kept.
    Repair: write "immediately after `readingMinutes`", and state that the ledger format identifier is unchanged.

13. **Note.** design.md D1 (lines 89, 98); `reading_depth_build_spec.py` constants; row A-358; PROJECT-STATUS.md counts.
    Problem: the base is stale (expected, and not a defect of the delta). I ran the build script over the 2.64 spec at `4b7bc0c6d`, whose sha256 is `1d0d59b21a8b20772f4ba7d31ff764ca3d7c2967a1a913a81fc8e753ea9b46e8` where D1 names `d1b0cc69…`. All of its anchors held ("ok 2669 2717 12296"). The output inserts 50 lines and changes only the 2 head lines, taking REQ-034 from 386 to 392 scenarios [Observed]. The new base still defines no draft schema past v20 and no brief past v28, so v21 and v29 stay free.
    Repair: when 2.64 lands, rebind as D1 lists: predecessor sha, the checker's subjects and the counter's chain, the row's commit and counts (REQ-034 386 to 392; the Polaris total from the new census).

## Acceptance criteria checked

- AC1 (promotion): holes at findings 1 (withheld, screened, secret, fidelity-unsupported, withheld code excerpt), 2 (presentation elements, `details` counts, Unknowns at figure level and within figures) and 5 (Inferred caveats).
  - A later Unknown block that qualifies an earlier claim *is* covered: every Unknown claim block in the section's own list or a subsection's list goes to depth 1 [Observed spec.md:370].
  - A citation's own state is mostly covered by finding 1: a withheld quotation turns the block Unknown at render. Redaction marks (`†N`, `redaction-note`) are not Unknown claims, and they hide with their block [Observed dossier-site.ts:538,547; Inferred].
  - An Unknown in a deep dive is no new hole: the deep-dive page carries no depth, and the section's deep-dive links show at every depth. The section shows no count for the deep dive, but that was already true [Inferred].
- AC2 (`:target`): findings 3, 6, 7 and 8.
  - The two depth spans sit in the reading legend's `<aside>`, which is put before the main content of narrative pages (`legended`, dossier-site.ts:1262) and is in no `<details>`, so the AGENTS.md rule about fragment targets inside `<details>` is not broken [Observed].
  - Wrappers are not nested, and no other `data-depth` attribute or `.depth` class exists in the dossier renderer (the `depth-nav` hits are in `polaris.ts`, a different surface) [Observed].
  - A link to a depth-3 block while depth 1 is chosen does show the block, because the fragment changes [Inferred from the rule]. The scenario meant to test this cannot (finding 3).
- AC3 (nothing removed): no element leaves the DOM, and the scenario counts elements in every state [Observed spec.md:2595]. Rendered Unknowns are hidden at depth 1 with no local disclosure (findings 1 and 2), and the hidden state is not stated (finding 6).
- AC4 (literals, versions):
  - Scenarios 1, 2, 4, 5 and 6 are literal. Scenario 3 is not testable as written (finding 3).
  - The ledger arithmetic checks out, `ceil(words/200)`: 92→1, 142→1, 442→3, 192→1, 242→2, 542→3 [Observed reading-ledger.ts:22,49].
  - Version sweep over the 476 origin refs (excluding the 3efd.51 refs) of `openspec`, `packages/polaris-dossier/src` and the adoption ledger [Observed]:
    - `local-draft-v21` appears only as the unsupported-schema test value in six test files on `agent/syzygy-3efd.62`, as D1 says;
    - `brief-v29`, "version 2.65" and `reading-depth-v2.65` match nothing;
    - `A-358` appears in the adoption ledger, PROJECT-STATUS.md and openspec/README.md on no ref;
    - no tag holds `v2.65`.
- AC5 (mechanics):
  - The delta adds only: 2560 of 2560 predecessor lines are kept, 48 are inserted and the head's 2 lines change; 370 scenarios become 376 [Observed].
  - `reading_depth_build_spec.py . <out>` reproduces the spec byte for byte (`cmp` equal). `reading_depth_delta.py .` regenerates SEMANTIC-DELTA.md with no diff (`git status` clean).
  - The row, the openspec/README.md row and the PROJECT-STATUS paragraph agree on A-358, the tag `polaris-dossier-reading-depth-v2.65`, the spec commit and the revert. The one exception is the count convention (finding 11). The counter prints "TOTAL: 39 requirements, 700 scenarios", which matches PROJECT-STATUS [Observed].
- AC6 (battery, in the worktree at the reviewed commit, no `--selftest`) [Observed]:
  - `check_spec_reconciliation.py --check`: "7 of 7 predicates without FAIL; PASS" (R6 WARN carried from before, the PWB pins);
  - `check_governance.py`: "22 OK, 17 WARN, 0 FAIL (39 checks)";
  - `check_docs_review_campaign_partition.py --check`: "partition PASS: denominator=1109; … unmatched=0; overlaps=0".

Counts: 13 findings, 4 blocking (1-4) and 9 notes (5-13).
