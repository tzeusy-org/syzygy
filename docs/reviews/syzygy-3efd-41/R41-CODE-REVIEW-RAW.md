# Review: syzygy-3efd.41 page views code
Verdict: CONFIRM WITH EXCEPTIONS
Reviewed commit: 4d8185f298dd7f8392f787588bb7387530425e8b
Reviewer: fresh-context general-purpose agent, 2026-11-30

Subject: `origin/agent/syzygy-3efd.41` at `4d8185f298dd7f8392f787588bb7387530425e8b`, diffed against merge base `e8f3152b3d525c9e2a295f9c58da7f6edaf5b30e`. Spec: `openspec/changes/dossier-page-views/` at `8cc3dad9d3e396cad2200138414873d7699a642d`. [Observed] `git diff 8cc3dad9d HEAD -- openspec` is empty, so the code branch carries the reviewed spec bytes unchanged.

Counts: 0 blocking, 4 notes.

## Findings

1. **Note.** `packages/polaris-dossier/src/brief.ts:108-110`. [Observed] The new `PAGE_VIEW_PARAGRAPH` and its doc comment were inserted between `STATE_PARAGRAPH` and the comment that documents it ("The paragraph brief v31 adds immediately after the running-example paragraph…"). That comment now sits above the v32 comment and `PAGE_VIEW_PARAGRAPH`, and `STATE_PARAGRAPH` has no doc comment. The bytes are unchanged, but the comment is misleading. Repair: move the v31 comment back onto `STATE_PARAGRAPH` and place the v32 constant after it.

2. **Note.** `packages/polaris-dossier/src/page-views.test.ts` (no site). [Observed] No test covers the schema sentence that a `pageType` or `viewOmitted` on the draft's root, its `hero`, a subsection or a Pole, or a `question` on any object but a diagram, "stays a `schema` finding at its path". [Inferred] The code meets it, because `withPageViews` (`draft-schema.ts`) adds the members only to the diagram arms and the section and deep-dive items, and `withoutPageScaffolding` strips only `sections[]`/`deepDives[]` items. Repair: add one literal case (for example `pageType` on a subsection and `question` on a section) that expects the `schema` finding at that path and no `page-view` finding.

3. **Note.** `page-views.test.ts:238-279` against the spec's "Each page type owes its view" scenario (spec.md:3261). [Observed] The scenario's second AND is never run with the exact fixture it names: a `flow` on a building-blocks page, a `dependency` on a deployment page and a `record` on an alternatives page, with the three missing-view details in order. The wrong-kind path is covered by a different fixture (a `matrix` on a runtime page, line 257), and the detail text for all five types is pinned literally at lines 244-250. So the behaviour is covered, but not the scenario as written. Repair: add the scenario's fixture as one case.

4. **Note.** `packages/polaris-dossier/src/rerender-measure.ts:119`. [Observed] Neither mutation round (r1 or r2) mutates this strip site: the r2 record's 90 mutants cover page-views.ts (53), dossier-site.ts (16), render.ts (7), draft-schema.ts (5), check.ts (4), check-derive.ts (3) and brief.ts (2), and none covers rerender-measure.ts or review-packet.ts. My M4 below shows the review-packet test catches a weakened strip. [Inferred] Removing the rerender-measure strip is probably equivalent, for the same reason as `ck-unstripped`: the v24 check schema admits any string. Repair: record it as an equivalent mutant with its argument, or pin it.

## Clause-by-clause (check 1)

- [Observed] Page = section or deep dive. `pagesOf` (page-views.ts:55) enumerates `sections` then `deepDives`. A figure counts only where `home.kind` equals the page's own home kind and `home.target` equals its id (lines 101-105). A section that no Pole lists, in a draft with `poles`, owes nothing (line 100). Tests: lines 269-296.
- [Observed] `PAGE_VIEW_TABLE` (lines 19-26) matches spec.md:468 for all six types, every kind and its order, and is frozen. The missing-view detail joins the kinds with ", " and puts " or " before the last (line 40). All five literals are pinned at test:244-250.
- [Observed] The reasoned omission is bounded at 1-300 code points by `[...value]`, with white space defined as U+0009-U+000D and U+0020 only. Test 373 pins astral characters, NBSP and the control characters. The three spec details are verbatim (lines 43-48 against spec.md:470). The drawn and owes-none details are pinned literally (test:336-340).
- [Observed] Malformed-diagram suppression (lines 74-76, 106) matches both of the spec's arms: a `schema`/`figure-kind` finding at or below a diagram homed on the page, and any finding at or below any diagram's `home`. Tests: 298-318.
- [Observed] Question grammar and screening: render.ts reads the question through `title()` (`clean`), and uses `WITHHELD_LABEL` where the title is withheld. `questionSpan` escapes the text (dossier-site.ts). Tests: 493-505 (detector match and `Withheld item`), and 440-459 (`&lt;store&gt;`).
- [Observed] The fixed questions are gated on `hasPageViewForm` → `figureQuestions` (render.ts:1375). All five literals match spec.md:472. They are wired into both code-excerpt captions, the derived figure and the directory, units and CI maps. The infrastructure map draws no figure. A sweep of `figcaption` in the non-test sources finds no other dossier caption site, except `draft-preview.ts`, which is the provider preview.
- [Observed] The CSS rule is emitted once, only where the markup holds the span, after `figureKindsCss`/`htmlFiguresCss` and before `BASE_FIGURE_CSS`.
- [Observed] Order: `pageViewFindings` runs after the premise findings and before `withheldIdentityFindings` (check.ts:442-446). For v23 and earlier, the `field-version` findings follow the state findings on both `figureStructure` paths (check-derive.ts:482, 494), and their paths join `subsectionPaths`, which reaches every version's `reported` test.

## Security (check 2)

- [Observed] The question is escaped (`questionSpan` → `escape`), and the fixed questions are literals. No `viewOmitted` text reaches any renderer.
- [Observed] Test 440 asserts that the page holding the five figures has no `<script`. [Inferred] The caption change adds only fixed tags and escaped text.
- [Observed] `withoutPageScaffolding` is applied in check.ts:237, render.ts:202, review-packet.ts:127 and rerender-measure.ts:119. My probe rendered a v24 draft whose s1 `viewOmitted` held a `ghp_`-shaped token, with a 300-code-point omission on the deep dive. Across all 42 run files, the token, `pageType` and `viewOmitted` appear only in `brief.md`, `draft.schema.json`, `drafts/next.json` and `drafts/rev-0.json`. They appear in no `site/` file and not in the check report.
- [Observed] Finding details carry only `handleOr`/`isHandle` identities, member names and table literals. `agent-texts.test.ts:190` classifies `findings` as `paths`. The suite passes.

## Stored bytes (check 3)

- [Observed] `git diff e8f3152b3 HEAD -- apps/three-surface-poc/src/polaris-generation/dossier-render-provider-golden.test.ts` is empty, and the golden passes in `npm run check`.
- [Observed] The moved test pins are exactly D7's population. Five v24→v25 sites, each confirmed by `git show 1e2cc7d74:` at the stated lines (check.test.ts:2401, 2664; code-marks.test.ts:341; system-model.test.ts:858; walk.test.ts:599). Then the brief/schema version lists (brief, draft-schema, check, containment-figure and system-model tests), the `question` member lists (html-figures, state-figures) and the cli.test.ts source list. The other changed test files are additions only: page-views.test.ts (new) and dossier-computed-maps.test.ts (+30, no deletions).

## Tests and mutants (check 4)

- [Observed] Every spec scenario has a test with literal expected values. Scenario 1's second AND is the exception (note 3).
- [Observed] The record shows r2 at 87 killed of 90, with `survivedNotEquivalent: []`.
- Equivalent-mutant claims, probed by re-running a dump test under each mutant (the probe draft is described under Security):
  - `ck-unstripped`, sound [Observed]: no output differed from the unmutated run except `render.json`'s `packetSha256` and `brief.json`. Those two also differ between two unmutated runs, so they are per-run noise, not signal.
  - `rd-unstripped`, sound [Observed]: same result.
  - `rd-question-any-version`, sound [Observed]: a v23 draft with a `question` gets outcome `findings` at check, and `renderRun` returns `ok: false` under the mutant.
- My four mutants, each run against page-views.test.ts and dossier-computed-maps.test.ts, all killed [Observed]:
  - **M1, omission gate** (page-views.ts:107). `old` `if (owes && !has && !omits && !unread)`, `new` `if (owes && !has && !unread)`. Killed by 3 tests, among them "takes a reason on a page that owes a view…".
  - **M2a, suppression removed** (line 106). `old` `const unread = homeUnread || homedHere.some(({ i }) => malformed(i));`, `new` `const unread = false;`. Killed by the note-7 test.
  - **M2b, home arm removed**. `new` `const unread = homedHere.some(({ i }) => malformed(i));`. Killed by the note-7 test.
  - **M2c, malformed arm removed**. `new` `const unread = homeUnread;`. Killed by the note-7 test.
  - **M3, v24 gate on fixed questions** (render.ts:1375). `old` `...(hasPageViewForm(doc['schemaVersion']) ? { figureQuestions: true as const } : {}),`, `new` `...({ figureQuestions: true as const }),`. Killed by "renders a v23 draft with no question span or rule" and the B1 test.
  - **M4, strip weakened** (page-views.ts:121). `old` `(key === PAGE_TYPE_FIELD || key === VIEW_OMITTED_FIELD) && typeof value`, `new` `key === PAGE_TYPE_FIELD && typeof value`. Killed by the review-packet test.
  - The strip call site in render is the claimed-equivalent `rd-unstripped`, probed above.
  - All mutants ran at `4d8185f29`, and the tree was clean afterwards.

## Battery (check 5)

- [Observed] `npm ci`: exit 0.
- [Observed] `npm run check`: exit 0, 270 test files passed, 6433 tests passed and 1 skipped.
- [Observed] `python3 scripts/check_spec_reconciliation.py --check`: exit 0, "7 of 7 predicates without FAIL; PASS". R6 reports 2 report-only WARNs, for stale PWB pins under syzygy-2g0d.
- [Observed] `python3 scripts/check_governance.py`: exit 0, 22 OK, 17 WARN, 0 FAIL (39 checks).

## Not verified

- `npm run check:all` (the integration and e2e tiers, and the PROJECT-STATUS battery) was not run.
- I did not check the case of a diagram that is missing `home`, under the `oneOf` arms. [Inferred] A missing member is reported at `<at>.home` (closed-schema.ts:174), which would suppress the missing-view finding as the spec's second arm intends. Under `oneOf` the finding might instead land at the diagram's own path. Then a page could be told to "draw one" while an unhomed diagram exists, which the spec's literal text allows.
- I did not re-run mutation rounds r1 or r2. I read the r2 record and probed only its three equivalent claims.
- I did not check `SEMANTIC-DELTA.md` or the spec counts (480 scenarios), the adoption row or the tag, beyond the reconciliation checker passing.
- I did not read the brief golden byte for byte. brief.test.ts passes and inserts the paragraph after `STATE_PARAGRAPH`.
