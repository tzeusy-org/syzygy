# Hero Poles 2.59 specification review 1: dispositions

Review: `R-HEROPOLES-SPEC-1-RAW.md` in this directory, verdict `REVISE` (line 2), over `5d8770921`. The spec it read hashes to `2b94624f82b6f7b188110d38c55499f98434bc405c93d52288103a808409d0a5`. It has 4 blocking findings and 11 notes. This is one round, and no confirmation review follows it (D10).

The repairs are on `agent/syzygy-3efd.61-spec`:

- the spec commit `facf27fc6`, which changes the build script, the rebuilt spec, the package prose and the checker's bound digest, and the commit `7f54cbf00`, which landed this file and moved the census from 681 to 685;
- the merge `fa007f25d`, which brings in walk coverage 2.58 as repaired under its own review 1;
- the spec commit `a652ef3a8`, which rebuilds the repaired 2.59 over that 2.58 and rewires it;
- the commit that rebinds row A-353 to `a652ef3a8`;
- the spec commit `63c6c8343`, found while aligning the code, and the commit that rebinds A-353 to it. The scenario for a why-only Pole wrote its address as `#section-why`, but the paragraph defers to the Pole map, which writes `index.html#section-why`. The scenario and the paragraph now both name the map's form.

Every repaired sentence is in `docs/evidence/syzygy-3efd-61/hero_poles_build_spec.py`, and the spec is rebuilt from it. The code on `agent/syzygy-3efd.61` is aligned to this text in a later commit there (findings 3, 4 and 12, and the six tests of 13).

## 1. Blocking: the kinds of the four region findings

Repaired. The paragraph no longer gives a default kind. Each finding is written with its kind:

| Finding | Kind |
|---|---|
| An element the hero does not draw | `unresolved-reference` |
| A second region for an element | `hero` |
| A label no Pole carries | `unresolved-reference` |
| A label two or more Poles carry | `hero` |

The malformed-list finding keeps the kind `hero`. The paragraph, the scenarios and design D3 now agree, and so does the code, which already used these kinds.

## 2. Blocking: the finding order

Repaired. The text says: "for each region in order, its `element` finding, if it has one, then its `pole` finding, if it has one, before the next region's". This is what the code does. The element-checks scenario now pins the order with three regions: region 0 has both an element finding and a Pole finding, and region 2 has an element finding. Its THEN lists the three findings in that order.

## 3. Blocking: the region findings against 2.57's screening findings

Repaired, as the review suggested. "These findings follow every finding version 2.58 reports for the draft but the identity-screening findings of version 2.57, which stay last, after them." The element-checks scenario says the same.

[Observed] Today the code on `agent/syzygy-3efd.61` pushes the region findings after every other finding. That branch was cut from `main`, which does not yet carry 2.57's screening. The alignment commit puts them before the screening findings where both are present.

## 4. Blocking: the Pole name and the zoom link in one corner

Repaired. The Pole name sits at the box's top left. That corner is free: 2.50 keeps the zoom link at the top right, and a hero has no walk badge. So a box holding both shows both. A new scenario, "A hero box with both a Pole link and a zoom link", covers that box at 1280 px.

[Observed] The code on `agent/syzygy-3efd.61` put the name at the top right and moved the zoom link to the bottom. The alignment commit moves the name to the top left and drops that move.

## 5. Note: the pass-through override

Repaired. The render paragraph states it: inside the `zoom-only` wrapper, the `hero-pole` link's rules override the 2.50 rules that pass the pointer through the layer and its boxes and suppress a box's outline. The override applies to that link and its box's outline. Design D4 says the same.

## 6. Note: the keyboard order in scenario 1

Repaired, by the review's second option. The scenario now says the focus reaches the `log` and `replica` links "in the order the drawing draws those two nodes", before the hero's list. It no longer fixes a literal order that the layout decides.

## 7. Note: a literal shared-label case

Repaired. The case now gives `regions` as `[{"element": "log", "pole": "Storage"}]` with two Poles labelled `Storage`. It asserts one `hero` finding at `$.hero.regions[0].pole` with the detail `` `hero.regions[0].pole` names more than one Pole ``.

## 8. Note: branches without a scenario

Repaired. Three scenarios are added:

- **"A Pole of the why section alone, and a Pole after the sixth".** The why-only Pole's box and list link use `#section-why`. The seventh Pole has no `data-hue`, a neutral border and the page `poles/7.html`.
- **"A hero box with both a Pole link and a zoom link".** One wrapper and one layer. The Pole link comes before the zoom link. The two corners do not overlap, and a long name is cut (finding 12).
- **"A hero shown only as its list keeps the Pole links".** A hero not produced, or at 1048 px, has no `hero-pole` element, no layer and no `hero-pole` rules. Its list keeps the `pole-text` links.

With finding 9's scenario, REQ-034 goes from 357 to 361 scenarios and Polaris from 681 to 685 (362 and 686 with the graph-kind scenario added after the review; see the end). The status line, the row and the checker's count move together, and `count_polaris_effective_scenarios.py` agrees (685).

## 9. Note: no brief v27 scenario

Repaired. "Brief v27 asks for hero regions" is added in the v26 form.

## 10. Note: how `<identity>` is written

Repaired. The detail now reads "`<identity>` being the diagram's identity written as version 2.56 writes a draft identity in a detail".

## 11. Note: the v10 to v18 predicate

Repaired, as the review suggested. The `field-version` finding is for "a `hero` object whose members are exactly `figure` and `regions`". "A `hero` object of any other shape keeps the `hero` finding of version 2.20 and draws no `field-version` finding." The earlier-schema scenario's AND covers a hero with `omitted` or a further member.

## 12. Note: long Pole names

Repaired. The name shows "on one line no wider than the box, cut with an ellipsis where it does not fit". The link's text and accessible name keep the whole name. So a long label never covers another node, and the full name stays in the link and in the list's "Explained in" text. The both-links scenario asserts it.

## 13. Note: six tests use v19 as an unknown version

Repaired. Design D7 lists them: `check.test.ts` (two), `code-marks.test.ts`, `system-model.test.ts`, `view-level.test.ts` and `walk.test.ts`. They move to v20. [Observed] The code branch already moved all six when it made v19 known.

## 14. Note: "the code is on `agent/syzygy-3efd.61`"

Answered, with no change to the row's wording. [Observed] The branch did not exist on the remote when the review read the package. It was pushed afterwards, at `54bb6cb6a`. So the sentence is true now. Design.md says the branch was pushed after the review and is aligned in a later commit.

## 15. Note: label equality

Repaired. A label matches "code unit for code unit with no normalization". This is stated in the schema paragraph and again in the no-Pole finding. Design D3 says it is deliberate.

## What the review held

The review held four things, and the repairs keep each of them:

- the additions-only delta;
- the reproduction by both scripts;
- the free version numbers;
- the revert.

The delta now inserts eight scenarios and the five paragraphs over 2.58. No 2.58 line is changed: the delta script reports 0 changed and 2,436 kept, over the 2.58 merged at `fa007f25d` as over the one the review read.

The merge `fa007f25d` resets both scripts to 2.58's bytes, and `a652ef3a8` re-adds the wiring. After the review, `84363d04f` adds one paragraph and its scenario, outside the findings above: the hero's graph-kind finding of 2.20 reads the diagram's `kind` alone (design D8). The code branch found that check read the members, so every v12 or later graph hero was refused. REQ-034 goes to 362 and Polaris to 686.

So the revert is `git revert 84363d04f`, then `git revert 63c6c8343`, then `git revert a652ef3a8`, then the `git rm -r` of the package and evidence.

## Rebuild over cliffs 2.62 (2026-11-29, after the review)

[Observed] Main landed changelog timeline 2.61 (A-341) and cliffs 2.62 (A-343), both over walk coverage 2.58 in the REQ-034 chain. The branch merged main, and `15f51abb7` rebuilds this version over cliffs 2.62. Neither adds a check finding, schema or brief, so the four sentences that named version 2.58's findings now name 2.62's, which are the same set; no other sentence changed. REQ-034 goes from 369 to 378 scenarios, and Polaris from 693 to 702. The figures and the revert in the sections above describe the text as reviewed. Row A-353 now names `15f51abb7`, and its revert is `git revert 15f51abb7`, followed by `git revert -m 1` of the landing merge once this branch is on main; the older reverts no longer apply over the main merges.
