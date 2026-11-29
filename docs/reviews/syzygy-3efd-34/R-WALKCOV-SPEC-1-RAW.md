# Review: syzygy-3efd.34 walk coverage spec (REQ-034 2.58)
Verdict: REVISE
Reviewed commit: 7a22204cdaccf6d12195f2ca42e5edb013793737
Reviewer: fresh-context general-purpose agent, 2026-11-29

Subject: `openspec/changes/dossier-walk-coverage/` on `agent/syzygy-3efd.34-spec` at the commit above (spec sha256 `2164887046e4b9dfb5124315869c20f3e500bd54615ec8c7cccd98c9a6cde5d4`). It is checked against the code on local `agent/syzygy-3efd.34` at `cb81de1f8` (over `ba05075ca`), read only from git objects. The working tree of that worktree had an uncommitted edit (`dossier-walk.ts` modified, and `check.ts` reading `computeWalkCoverage(walked, [], …)`), which looks like a mutation run in progress, so I read nothing from it.

## Findings

1. **Blocking.** `openspec/changes/dossier-walk-coverage/proposed/polaris-generation/spec.md:328`, the sentence "A box holds the focus where its `walk-source` link does, and a box with no such link is outlined from its item and outlines its item under the pointer alone."
   - [Observed] The box-to-item rules select `.walk-node[id$="-<n>"]:is(:hover,:focus-within)` (`dossier-walk.ts`, `WALK_PAIRING_CSS`).
   - [Observed] A walked figure's step box can also hold the zoom link of version 2.50. `dossier-site.ts` `walkOf` writes `${badge}${sourceLink(n)}${zoomAt(box.id)}` inside the same `<span class="walk-node">`.
   - [Observed] Its own comment says "A v17 figure drawing an element with a zoom target (version 2.50) carries the same layer, each such element's box holding its zoom link after any badge and source link".
   - [Inferred] So `:focus-within` also holds while the zoom link has the focus. A step box with a zoom link outlines its item from the keyboard through that link. That includes a box with no `walk-source` link (a withheld or base-less-citation node with a zoom target), which the sentence says outlines its item "under the pointer alone".
   - [Inferred] `zoomInput(true)` in `dossier-reading.testkit.ts` is such a figure: step 1 is node `b`, and `b` zooms to `parts`. No test in the diff covers it.
   - Repair: state the code. For example: "A box holds the focus where a link it holds does: its `walk-source` link, and any zoom link of version 2.50; a box that holds no link outlines its item under the pointer alone." Alternatively, narrow the code to `:has(.walk-source:focus)` and keep the sentence. Either way, add a test over `zoomInput(true)` that focuses the zoom link.

2. **Blocking.** The scenario "A walk step and its element mark each other under the pointer and the focus" (`spec.md:2431`–`2435`) matches no test, and `openspec/changes/dossier-walk-coverage/design.md:38` (D5) says it does.
   - [Observed] D5 says "The first is the browser test's draft: two steps over three nodes, one cited edge between the stepped nodes".
   - [Observed] The browser test (`walk.browser.test.ts`, the new `ties each step and its box both ways…` case) renders `walkInput()`: three steps (`b`, `e`, `d`) over five nodes `a`–`e`, four cited edges, and node `d` withheld. `dossier-walk.test.ts` expects four `walk-edge` boxes on the same input.
   - [Observed] No fixture in the diff has two steps over three nodes and one edge. The scenario can be built and tested, but criterion 3 ("matches a test") fails, and D5 is a false sentence.
   - Repair: restate the scenario's WHEN and AND to the fixture: three steps over five nodes, four edges each carrying a citation with a source page, `walk-edge` boxes after the five node boxes. Or add the stated fixture to the browser test. Then correct D5.

3. **Note.** `.syzygy/governance/decisions/AGENT-ADOPTIONS.md:146`, revert cell.
   - [Observed] I ran the row's command (`git revert 53945de90…`, then `git revert db4fa1be6…`) in my scratch worktree. `check_spec_reconciliation.py --check` then FAILs R5: "`openspec/README.md`: row for untracked `dossier-walk-coverage`". The `PROJECT-STATUS.md` 677 sentence also stays, though nothing checks it.
   - [Observed] Package `README.md:26` step 3 covers this ("Revert the census, status and index changes of the row's own commit"). A-350 uses the same convention, so this is not a regression.
   - Repair (optional): add to the row's revert cell "then revert the status and index lines of `2af8ae52a`/`7a22204cd` (README step 3)", so the command alone returns a green tree.

4. **Note.** `openspec/changes/dossier-walk-coverage/README.md:7` says "its steps and the elements its figure draws".
   - [Observed] The spec (`spec.md:330`) and `walk-coverage.ts` count the elements a step may name. For a view, that is the model elements it selects that exist, plus the base elements it shows. That is not what the figure draws.
   - Repair: "the elements a step may name in its figure (version 2.40)".

5. **Note.** Some SHALL clauses in `spec.md:330` have no test in `ba05075ca..cb81de1f8`.
   - [Observed] Untested: a failure to compute coverage leaves the member out and does not fail check (the `try/catch` in `check.ts`); a check of an inventory carries no member; through `checkSubject`, a v16–v18 draft with a `schema` finding carries none (only the unit test covers it).
   - [Inferred] I did not open the mutation record `walk-coverage-code-mutation-round1-2026-11-29.json` to see whether it kills mutants of these.
   - Repair: add one `checked(...)` case for the inventory command and one for a schema finding. Alternatively, write the absence in the delta's review notes as an accepted gap.

## Checks run and what they showed (not findings)

- **Coverage definition** (criterion 1). [Observed]
  - The member `{"figures":[{"at","figure","steps","elements"}]}` matches `walk-coverage.ts` and its literal tests. `elements` is `null` for a base map that is not established.
  - Skip rules match the code: a finding at or under the walk's path (`under` takes `.` and `[` continuations, and `walkers` is not under `walk`); v16–v18 drafts only, via `hasWalkForm`; a schema finding gives no member.
  - The spec's claim that no element is named twice in a finding-free walk rests on the `WALK_DETAIL.repeated` finding in `walk.ts:167`.
  - No ratio is emitted, so no rounding rule is needed. The spec leaves the share to the reader ("`steps` of `elements`"). That is consistent with the code.
  - The report-only placement and "gates nothing" match `check.ts`: the member is added after the outcome is computed, and the walk.test.ts sweep finds no file in the run containing `walkCoverage`.
- **Selectors** (criterion 1). [Observed]
  - The rules in both directions are `figure:has(.figure-walk>li:nth-child(n):is(:hover,:focus-within)) .walk-node[id$="-n"]` and the reverse, for n = 1–12.
  - The outline is `dashed var(--ink)` with an offset, the same as the 2.40 `:target` rule. Being dashed, it is a shape, not colour alone.
  - The rules come after `WALK_FIGURE_CSS`, and `:target` is unchanged as the fallback. `[id$="-1"]` does not match `-11`.
- **Edge boxes** (criterion 1). [Observed]
  - Boxes are made only for walked figures, never for `zoom-only` layers. They follow the node boxes, in edge order.
  - An edge gets no box if it is base, withheld, has no first citation, or that citation has no source page. The href is resolved as a node box's is.
  - Each box sits at the label `rect` geometry from the shared `edgeLabelPlacement`, so the box and the drawing cannot drift apart. The hidden text uses the same labels as the list line (`dossier-site.ts:1006`).
  - Hover and `:focus-within` give a solid accent outline, as node hover does. There is no background (the browser test reads `rgba(0, 0, 0, 0)`). The page has no script.
- **Accessibility** (criterion 2). [Observed]
  - Tab order is stated (node box links, then edge links, then the list) and tested by the keyboard sweep: 14 stops, fewer than 200 presses, no navigation.
  - The new markup adds no `id` and no fragment target, so the details-fragment guardrail is not engaged. The edge links lead to source pages.
  - The only conflict found is finding 1.
- **Composition** (criterion 4). [Observed]
  - The base `528c9c50b` equals `origin/agent/syzygy-3efd.95-spec`. The predecessor's sha256 `25ce8f30…` matches the delta.
  - `diff` shows only lines 1 and 3 (title and preamble) changed, plus inserts at 328–331 (4 lines) and 2430–2441 (12 lines): 16 inserted, 0 amended, 0 removed. Scenario headings go from 351 to 353.
  - `GOVERNING-DEPENDENCIES.json` is byte-identical to 2.57's.
  - `walk_coverage_build_spec.py` reproduces `spec.md` (cmp equal). `walk_coverage_delta.py` rewrote `SEMANTIC-DELTA.md` with no diff in git status.
  - Wiring: `WCOV_SUBJECTS` names the spec digest, and the tag is `polaris-dossier-walk-coverage-v2.58`. The tag does not exist yet locally or on origin, which agrees with the open task in `tasks.md`.
- **Census.** [Observed] 675 to 677, confirmed two ways:
  - `count_polaris_effective_scenarios.py` gives 675 at `528c9c50b` and 677 at the reviewed commit, and `PROJECT-STATUS.md` asserts the same at each;
  - the REQ-034 scenario headings go from 351 to 353 (+2).
- **Batteries** (criterion 5), run in the review worktree at the reviewed commit. [Observed]
  - `check_spec_reconciliation.py --check`: 7 of 7 without FAIL. R6 WARN is two pre-existing PWB pins.
  - `check_governance.py`: 22 OK, 17 WARN, 0 FAIL. No warning names this package.
  - `check_docs_review_campaign_partition.py --check`: PASS (1099/1099, unmatched 0).

Counts: 2 blocking, 3 notes.
